import { describe, expect, it } from 'vitest';
import { MemoryBackend } from '../../src/core/db/backend';
import { Repo } from '../../src/core/db/repo';
import { Commands, ValidationError } from '../../src/core/commands/commands';

async function setup() {
  const backend = new MemoryBackend();
  const repo = new Repo(backend);
  await repo.load();
  let t = Date.UTC(2027, 0, 4, 9);
  const cmd = new Commands(repo, () => 'DTEST', () => new Date(t += 1000));
  return { backend, repo, cmd };
}

describe('commands', () => {
  it('creates a member with defaults, base fields and an outbox entry', async () => {
    const { repo, cmd, backend } = await setup();
    const m = await cmd.create('member', { name: '  Asha Rao ', track: 'sap-experienced' } as any);
    expect(m).toMatchObject({ type: 'member', name: 'Asha Rao', shortName: 'Asha', rev: 1, dev: 'DTEST', src: 'ui', status: 'active', oneOnOneCadenceDays: 14 });
    expect(repo.list('member')).toHaveLength(1);
    expect(await backend.outbox()).toEqual([m.id]);
  });

  it('rejects invalid records and writes nothing', async () => {
    const { repo, cmd } = await setup();
    await expect(cmd.create('member', { name: '  ' } as any)).rejects.toBeInstanceOf(ValidationError);
    await expect(cmd.create('member', { name: 'X', email: 'nope' } as any)).rejects.toThrow('Email does not look right.');
    expect(repo.all()).toHaveLength(0);
  });

  it('updates, bumps rev and undoes step by step', async () => {
    const { repo, cmd } = await setup();
    const m = await cmd.create('member', { name: 'Asha' } as any, 'Added Asha');
    await cmd.update('member', m.id, { role: 'Developer' }, 'Saved Asha');
    expect(repo.find('member', m.id)).toMatchObject({ role: 'Developer', rev: 2 });
    expect(await cmd.undo()).toBe('Saved Asha');
    expect(repo.find('member', m.id)?.role).toBeUndefined();
    expect(repo.find('member', m.id)?.rev).toBe(3); // undo is a new change, so sync sees it
    expect(await cmd.undo()).toBe('Added Asha');
    expect(repo.find('member', m.id)).toBeUndefined();
    expect(repo.get(m.id)?.deletedAt).toBeTruthy(); // tombstone kept
    expect(await cmd.undo()).toBeNull();
    expect(cmd.canUndo.value).toBe(false);
  });

  it('soft-deletes with undo, and purges content without undo', async () => {
    const { repo, cmd } = await setup();
    const m = await cmd.create('member', { name: 'Asha', notes: 'private' } as any);
    await cmd.remove('member', m.id);
    expect(repo.find('member', m.id)).toBeUndefined();
    await cmd.undo();
    expect(repo.find('member', m.id)?.name).toBe('Asha');
    await cmd.purge('member', m.id);
    const t = repo.get(m.id) as any;
    expect(t.deletedAt).toBeTruthy();
    expect(t.name).toBeUndefined();
    expect(t.notes).toBeUndefined();
    await cmd.undo(); // the create's undo must not resurrect it
    expect(repo.find('member', m.id)).toBeUndefined();
  });

  it('applies several changes atomically', async () => {
    const { repo, cmd } = await setup();
    await expect(cmd.apply('Add two', [
      { id: 'A', type: 'member', next: { name: 'One' } },
      { id: 'B', type: 'member', next: { name: '' } },
    ])).rejects.toBeInstanceOf(ValidationError);
    expect(repo.all()).toHaveLength(0);
    await cmd.apply('Add two', [{ id: 'A', type: 'member', next: { name: 'One' } }, { id: 'B', type: 'member', next: { name: 'Two' } }]);
    expect(repo.list('member')).toHaveLength(2);
    await cmd.undo();
    expect(repo.list('member')).toHaveLength(0);
  });

  it('upserts the settings singleton', async () => {
    const { repo, cmd } = await setup();
    await cmd.upsert('settings', 'settings', { teamName: 'BTP Team', workingDays: [5, 1, 2, 3, 4, 4] } as any);
    await cmd.upsert('settings', 'settings', { hoursPerDay: 9 });
    expect(repo.find('settings', 'settings')).toMatchObject({ teamName: 'BTP Team', workingDays: [1, 2, 3, 4, 5], hoursPerDay: 9, weekStart: 1, rev: 2 });
    await expect(cmd.upsert('settings', 'settings', { workingDays: [] })).rejects.toThrow('Pick at least one working day.');
  });

  it('reloads from storage', async () => {
    const { backend, cmd } = await setup();
    await cmd.create('stakeholder', { name: 'My Manager', relation: 'manager' } as any);
    const again = new Repo(backend);
    await again.load();
    expect(again.list('stakeholder')[0].name).toBe('My Manager');
  });
});
