// An in-memory stand-in for the Firebase REST endpoints the app uses (Auth + Firestore batchWrite/runQuery/get),
// with the same rule as firestore.rules: each account sees only users/{its uid}/…
// It mimics: preconditions (exists / updateTime), REQUEST_TIME transforms (one time per batch), ordering by
// (u, __name__), startAt cursors, limit, and per-write status codes.
import type { Fetch } from '../../src/core/sync/firestore';

interface Doc { name: string; fields: Record<string, any>; updateTime: string; createTime: string }

export class FakeFirebase {
  users = new Map<string, { uid: string; password: string }>();
  docs = new Map<string, Doc>();
  tokens = new Map<string, string>(); // idToken|refresh → uid
  private t = Date.UTC(2027, 0, 4, 9, 0, 0);
  private n = 0;
  failNext = 0; // simulate being offline for the next N calls
  signUpOff = false;

  private tick() { this.t += 7; return new Date(this.t).toISOString().replace('Z', '') + '123Z'; }

  fetch: Fetch = async (url, init) => {
    if (this.failNext > 0) { this.failNext--; throw new TypeError('Failed to fetch'); }
    const u = new URL(url);
    const body = init?.body ? (String(init.body).startsWith('{') ? JSON.parse(String(init.body)) : String(init.body)) : undefined;
    const json = (status: number, j: unknown) => new Response(JSON.stringify(j), { status, headers: { 'content-type': 'application/json' } });
    const err = (status: number, message: string) => json(status, { error: { code: status, message } });

    if (u.pathname.endsWith('accounts:signUp')) {
      if (this.signUpOff) return err(400, 'ADMIN_ONLY_OPERATION');
      if (this.users.has(body.email)) return err(400, 'EMAIL_EXISTS');
      const uid = `uid${++this.n}`;
      this.users.set(body.email, { uid, password: body.password });
      return json(200, this.issue(uid));
    }
    if (u.pathname.endsWith('accounts:signInWithPassword')) {
      const a = this.users.get(body.email);
      if (!a || a.password !== body.password) return err(400, 'INVALID_LOGIN_CREDENTIALS');
      return json(200, this.issue(a.uid));
    }
    if (u.pathname.endsWith('/token')) {
      const refresh = new URLSearchParams(body).get('refresh_token') ?? '';
      const uid = this.tokens.get(refresh);
      if (!uid) return err(400, 'INVALID_REFRESH_TOKEN');
      const t = this.issue(uid);
      return json(200, { id_token: t.idToken, refresh_token: t.refreshToken, expires_in: '3600', user_id: uid });
    }

    // Firestore
    const auth = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '';
    const uid = this.tokens.get(auth);
    if (!uid) return err(401, 'UNAUTHENTICATED');
    const path = decodeURIComponent(u.pathname).replace(/^.*\/documents\/?/, '');
    const allowed = (p: string) => p.startsWith(`users/${uid}/`);

    if (u.pathname.endsWith(':batchWrite')) return err(403, 'Batch writes require admin authentication.');
    if (u.pathname.endsWith(':commit')) {
      const now = this.tick();
      const rpc = (status: number, s: string) => json(status, { error: { code: status, message: s, status: s } });
      for (const w of body.writes) {
        const p = w.update.name.replace(/^.*\/documents\//, '');
        if (!allowed(p)) return err(403, 'PERMISSION_DENIED');
        const cur = this.docs.get(p), pre = w.currentDocument;
        if (pre && 'exists' in pre && pre.exists === false && cur) return rpc(409, 'ALREADY_EXISTS');
        if (pre && 'updateTime' in pre) {
          if (!cur) return rpc(400, 'FAILED_PRECONDITION'); // as Firestore does
          if (cur.updateTime !== pre.updateTime) return rpc(400, 'FAILED_PRECONDITION');
        }
      }
      const writeResults = body.writes.map((w: any) => {
        const p = w.update.name.replace(/^.*\/documents\//, '');
        const fields = { ...w.update.fields };
        for (const t of w.updateTransforms ?? []) fields[t.fieldPath] = { timestampValue: now };
        this.docs.set(p, { name: w.update.name, fields, updateTime: now, createTime: this.docs.get(p)?.createTime ?? now });
        return { updateTime: now };
      });
      return json(200, { writeResults, commitTime: now });
    }
    if (u.pathname.endsWith(':runQuery')) {
      const parent = path.replace(/:runQuery$/, '');
      if (!allowed(parent + '/')) return err(403, 'PERMISSION_DENIED');
      const q = body.structuredQuery;
      const coll = `${parent}/${q.from[0].collectionId}/`;
      let list = [...this.docs.entries()].filter(([p]) => p.startsWith(coll) && !p.slice(coll.length).includes('/')).map(([, d]) => d);
      const ordered = !!q.orderBy;
      if (ordered) {
        list = list.filter(d => d.fields.u);
        list.sort((a, b) => a.fields.u.timestampValue.localeCompare(b.fields.u.timestampValue) || a.name.localeCompare(b.name));
        if (q.startAt) {
          const [tv, ref] = q.startAt.values;
          const cmp = (d: Doc) => d.fields.u.timestampValue.localeCompare(tv.timestampValue) || (ref ? d.name.localeCompare(ref.referenceValue) : 0);
          list = list.filter(d => (q.startAt.before ? cmp(d) >= 0 : cmp(d) > 0));
        }
      }
      if (q.limit) list = list.slice(0, q.limit);
      const readTime = this.tick();
      return json(200, list.length ? list.map(document => ({ document, readTime })) : [{ readTime }]);
    }
    if ((init?.method ?? 'GET') === 'GET') {
      if (!allowed(path)) return err(403, 'PERMISSION_DENIED');
      const d = this.docs.get(path);
      return d ? json(200, d) : err(404, 'NOT_FOUND');
    }
    return err(400, 'unsupported');
  };

  private issue(uid: string) {
    const idToken = `id-${uid}-${++this.n}`, refreshToken = `rt-${uid}-${++this.n}`;
    this.tokens.set(idToken, uid); this.tokens.set(refreshToken, uid);
    return { idToken, refreshToken, expiresIn: '3600', localId: uid };
  }
}
