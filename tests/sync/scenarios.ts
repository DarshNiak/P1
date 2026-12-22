// Two-device sync scenarios, run against the in-memory fake (unit tests) and the real Firebase emulators
// (npm run test:emulator). Each "device" has its own storage, repository, commands and cloud client.
import { expect, it } from 'vitest';
import { Commands } from '../../src/core/commands/commands';
import { MemoryBackend } from '../../src/core/db/backend';
import { Repo } from '../../src/core/db/repo';
import { ulid } from '../../src/core/ids';
import type { Member } from '../../src/core/model/types';
import { connectAccount } from '../../src/core/sync/account';
import { META, SyncEngine, type Conflict } from '../../src/core/sync/engine';
import { CloudError, FirestoreClient, type CloudConfig, type Fetch } from '../../src/core/sync/firestore';

export interface Env { cfg: CloudConfig; fetch: Fetch; email: () => string }

const ITER = 1000; // fast key derivation in tests (the app uses 600,000)

async function device(env: Env, name: string) {
  const backend = new MemoryBackend();
  const repo = new Repo(backend);
  await repo.load();
  const cmd = new Commands(repo, () => name);
  const client = new FirestoreClient(env.cfg, env.fetch);
  let engine: SyncEngine | null = null;
  return {
    backend, repo, cmd, client,
    async connect(email: string, pass: string, mode: 'create' | 'signin') {
      const c = await connectAccount(client, email, pass, mode, ITER);
      engine = new SyncEngine(repo, backend, client, c.key, c.session.uid);
      return c;
    },
    get engine() { if (!engine) throw new Error('not connected'); return engine; },
    sync() { return this.engine.syncOnce(); },
    members() { return repo.list('member').map(m => m.name).sort(); },
  };
}

export function scenarios(env: Env) {
  it('first device pushes everything; a second device pulls it, decrypted', async () => {
    const email = env.email();
    const a = await device(env, 'A');
    await a.cmd.create('member', { name: 'Asha Rao' } as any);
    await a.cmd.create('member', { name: 'Ben Thomas' } as any);
    const ca = await a.connect(email, 'correct horse battery', 'create');
    expect(ca.createdAccount).toBe(true);
    await a.backend.markAllPending();
    const ra = await a.sync();
    expect(ra.pushed).toBe(2);
    expect(await a.backend.outbox()).toEqual([]);

    const b = await device(env, 'B');
    await b.connect(email, 'correct horse battery', 'signin');
    const rb = await b.sync();
    expect(rb.pulled).toBe(2);
    expect(b.members()).toEqual(['Asha Rao', 'Ben Thomas']);
    // pulled records are not queued for push again
    expect(await b.backend.outbox()).toEqual([]);
    // a second sync with nothing new reads but applies nothing
    expect((await b.sync()).pulled).toBe(0);
  });

  it('changes and deletes travel both ways', async () => {
    const email = env.email();
    const a = await device(env, 'A'), b = await device(env, 'B');
    await a.connect(email, 'correct horse battery', 'create');
    const m = await a.cmd.create('member', { name: 'Asha Rao' } as any);
    await a.sync();
    await b.connect(email, 'correct horse battery', 'signin');
    await b.sync();
    await b.cmd.update('member', m.id, { role: 'ABAP developer' });
    expect((await b.sync()).pushed).toBe(1);
    await a.sync();
    expect(a.repo.find('member', m.id)?.role).toBe('ABAP developer');
    await a.cmd.remove('member', m.id);
    await a.sync();
    await b.sync();
    expect(b.repo.find('member', m.id)).toBeUndefined();
    expect(b.repo.get(m.id)?.deletedAt).toBeTruthy();
  });

  it('a record changed on both devices: the cloud version wins and ours is kept as a conflicted copy', async () => {
    const email = env.email();
    const a = await device(env, 'A'), b = await device(env, 'B');
    await a.connect(email, 'correct horse battery', 'create');
    const m = await a.cmd.create('member', { name: 'Asha Rao' } as any);
    await a.sync();
    await b.connect(email, 'correct horse battery', 'signin');
    await b.sync();
    await a.cmd.update('member', m.id, { role: 'Set on A' });
    await b.cmd.update('member', m.id, { role: 'Set on B' });
    await a.sync();
    const rb = await b.sync();
    expect(rb.conflicts).toBe(1);
    expect(b.repo.find('member', m.id)?.role).toBe('Set on A');
    const conflicts = (await b.backend.getMeta<Conflict[]>(META.conflicts))!;
    expect((conflicts[0].mine as Member).role).toBe('Set on B');
    expect(conflicts[0].fields).toEqual(['role']);
    expect(await b.backend.outbox()).toEqual([]);
    // keeping mine is a normal new change, which then wins everywhere
    await b.cmd.update('member', m.id, { role: 'Set on B' });
    await b.sync();
    await a.sync();
    expect(a.repo.find('member', m.id)?.role).toBe('Set on B');
  });

  it('different fields changed on both devices: merged field by field, no conflict, both changes everywhere', async () => {
    const email = env.email();
    const a = await device(env, 'A'), b = await device(env, 'B');
    await a.connect(email, 'correct horse battery', 'create');
    const m = await a.cmd.create('member', { name: 'Asha Rao', tags: ['abap'] } as any);
    await a.sync();
    await b.connect(email, 'correct horse battery', 'signin');
    await b.sync();
    await a.cmd.update('member', m.id, { role: 'Developer', tags: ['abap', 'rap'] });
    await b.cmd.update('member', m.id, { location: 'Pune', tags: ['abap', 'cap'] });
    // a second change on B before syncing keeps the same base
    await b.cmd.update('member', m.id, { notes: 'Likes demos' });
    await a.sync();
    const rb = await b.sync();
    expect(rb.conflicts).toBe(0);
    expect(rb.merged).toBe(1);
    const mb = b.repo.find('member', m.id)!;
    expect([mb.role, mb.location, mb.notes, mb.tags]).toEqual(['Developer', 'Pune', 'Likes demos', ['abap', 'rap', 'cap']]);
    expect(await b.backend.outbox()).toEqual([]);
    expect((await b.backend.syncBases()).size).toBe(0);
    await a.sync();
    const ma = a.repo.find('member', m.id)!;
    expect([ma.role, ma.location, ma.notes, ma.tags]).toEqual(['Developer', 'Pune', 'Likes demos', ['abap', 'rap', 'cap']]);
    // and the next change on A merges again from the new base
    await a.cmd.update('member', m.id, { role: 'Lead developer' });
    await b.cmd.update('member', m.id, { location: 'Remote' });
    await b.sync(); await a.sync(); await b.sync();
    expect([a.repo.find('member', m.id)!.role, a.repo.find('member', m.id)!.location]).toEqual(['Lead developer', 'Remote']);
    expect([b.repo.find('member', m.id)!.role, b.repo.find('member', m.id)!.location]).toEqual(['Lead developer', 'Remote']);
  });

  it('a stale precondition is retried after a pull (no lost write)', async () => {
    const email = env.email();
    const a = await device(env, 'A'), b = await device(env, 'B');
    await a.connect(email, 'correct horse battery', 'create');
    const m1 = await a.cmd.create('member', { name: 'One' } as any);
    await a.sync();
    await b.connect(email, 'correct horse battery', 'signin');
    await b.sync();
    await a.cmd.update('member', m1.id, { role: 'from A' });
    await a.sync();
    // B never pulled A's change; B changes another record and pushes: only that one goes up
    const m2 = await b.cmd.create('member', { name: 'Two' } as any);
    const rb = await b.sync();
    expect(rb.pushed).toBe(1);
    expect(b.repo.find('member', m1.id)?.role).toBe('from A');
    await a.sync();
    expect(a.repo.find('member', m2.id)?.name).toBe('Two');
  });

  it('pages through more than one batch, including writes that share a server time', async () => {
    const email = env.email();
    const a = await device(env, 'A'), b = await device(env, 'B');
    await a.connect(email, 'correct horse battery', 'create');
    await a.cmd.apply('bulk', Array.from({ length: 620 }, (_, i) => ({ id: ulid(), type: 'member' as const, next: { name: `Person ${String(i).padStart(4, '0')}` } })));
    expect((await a.sync()).pushed).toBe(620);
    await b.connect(email, 'correct horse battery', 'signin');
    expect((await b.sync()).pulled).toBe(620);
    expect(b.repo.list('member')).toHaveLength(620);
  }, 120_000);

  it('the cloud holds only ciphertext', async () => {
    const email = env.email();
    const a = await device(env, 'A');
    const c = await a.connect(email, 'correct horse battery', 'create');
    const m = await a.cmd.create('member', { name: 'Very Secret Name', notes: 'private note' } as any);
    await a.sync();
    const doc = await a.client.getDoc(`users/${c.session.uid}/r/${m.id}`);
    const raw = JSON.stringify(doc);
    expect(raw).not.toContain('Very Secret');
    expect(raw).not.toContain('private note');
    expect(raw).not.toContain('member');
    expect(Object.keys(doc!.fields).sort()).toEqual(['c', 'del', 'dev', 'iv', 'rev', 'sv', 'u']);
  });

  it('wrong passphrase is refused; another account cannot read this one', async () => {
    const email = env.email();
    const a = await device(env, 'A');
    const ca = await a.connect(email, 'correct horse battery', 'create');
    await a.cmd.create('member', { name: 'Asha' } as any);
    await a.sync();
    const b = await device(env, 'B');
    await expect(b.connect(email, 'wrong horse battery', 'signin')).rejects.toMatchObject({ code: 'wrong-login' });
    await expect(b.connect(email, 'correct horse battery', 'create')).rejects.toMatchObject({ code: 'exists' });
    const intruder = await device(env, 'X');
    await intruder.connect(env.email(), 'another long passphrase', 'create');
    await expect(intruder.client.getDoc(`users/${ca.session.uid}/meta/crypto`)).rejects.toBeInstanceOf(CloudError);
    await expect(intruder.client.runQuery(`users/${ca.session.uid}`, { from: [{ collectionId: 'r' }] })).rejects.toMatchObject({ code: 'denied' });
  });

  it('offline: changes wait in the outbox and go up later', async () => {
    const email = env.email();
    const a = await device(env, 'A');
    await a.connect(email, 'correct horse battery', 'create');
    await a.cmd.create('member', { name: 'Asha' } as any);
    const realFetch = (a.client as any).f;
    (a.client as any).f = () => Promise.reject(new TypeError('Failed to fetch'));
    await expect(a.sync()).rejects.toMatchObject({ code: 'offline' });
    expect(await a.backend.outbox()).toHaveLength(1);
    (a.client as any).f = realFetch;
    expect((await a.sync()).pushed).toBe(1);
  });

  it('joining with data on both sides (merge-newer): newer change wins, no conflict copies', async () => {
    const email = env.email();
    const a = await device(env, 'A');
    await a.connect(email, 'correct horse battery', 'create');
    const shared = ulid();
    await a.cmd.create('member', { name: 'Old name' } as any, 'x', { id: shared });
    await a.cmd.create('member', { name: 'Only on A' } as any);
    await a.sync();
    const b = await device(env, 'B');
    await new Promise(r => setTimeout(r, 5));
    await b.cmd.create('member', { name: 'New name' } as any, 'x', { id: shared });
    await b.cmd.create('member', { name: 'Only on B' } as any);
    await b.connect(email, 'correct horse battery', 'signin');
    b.engine.joinMode = 'merge-newer';
    const rb = await b.sync();
    expect(rb.conflicts).toBe(0);
    expect(b.members()).toEqual(['New name', 'Only on A', 'Only on B']);
    await a.sync();
    expect(a.members()).toEqual(['New name', 'Only on A', 'Only on B']);
  });
}

export function lostDocScenario(env: Env, deleteDoc: (uid: string, id: string) => Promise<void>) {
  it('a record whose cloud copy vanished is created again', async () => {
    const a = await device(env, 'A');
    const c = await a.connect(env.email(), 'correct horse battery', 'create');
    const m = await a.cmd.create('member', { name: 'Asha' } as any);
    await a.sync();
    await deleteDoc(c.session.uid, m.id);
    await a.cmd.update('member', m.id, { role: 'Lead' });
    const r = await a.sync();
    expect(r.pushed).toBe(1);
    expect(await a.backend.outbox()).toEqual([]);
    expect(await a.client.getDoc(`users/${c.session.uid}/r/${m.id}`)).not.toBeNull();
  });
}
