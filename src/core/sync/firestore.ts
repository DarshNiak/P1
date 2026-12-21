// A tiny Firebase client over plain REST (no SDK), as in Rooftop Acres: Email/Password auth + Firestore.
// Only what sync needs: sign up / in, token refresh, get one document, commit (atomic, with preconditions)
// and runQuery (paged by a cursor). Note: batchWrite is admin-only, so end-user clients must use commit.

export interface CloudConfig {
  apiKey: string;
  projectId: string;
  /** Overrides for the local Firebase emulators (tests only). */
  authUrl?: string;
  tokenUrl?: string;
  firestoreUrl?: string;
}

export interface Session { email: string; uid: string; refresh: string }

export type CloudErrorCode =
  | 'offline' | 'wrong-login' | 'exists' | 'signup-off' | 'throttled' | 'signed-out' | 'denied' | 'quota' | 'server' | 'bad-config';

export class CloudError extends Error {
  constructor(readonly code: CloudErrorCode, message: string, readonly status = 0) { super(message); this.name = 'CloudError'; }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// ---- Firestore values
export type FsValue = {
  stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean;
  timestampValue?: string; nullValue?: null; referenceValue?: string;
};
export const fs = {
  str: (v: string): FsValue => ({ stringValue: v }),
  int: (v: number): FsValue => ({ integerValue: String(Math.round(v)) }),
  bool: (v: boolean): FsValue => ({ booleanValue: v }),
};
export const read = {
  str: (v?: FsValue) => v?.stringValue ?? '',
  int: (v?: FsValue) => Number(v?.integerValue ?? v?.doubleValue ?? 0),
  bool: (v?: FsValue) => v?.booleanValue === true,
  time: (v?: FsValue) => v?.timestampValue ?? '',
};

export interface FsDoc { name: string; fields: Record<string, FsValue>; updateTime: string; createTime?: string }

export interface FsWrite {
  update: { name: string; fields: Record<string, FsValue> };
  updateTransforms?: { fieldPath: string; setToServerValue: 'REQUEST_TIME' }[];
  currentDocument?: { exists: boolean } | { updateTime: string };
}

/** A commit's outcome: all writes applied (with their update times) or none, with a google.rpc code
 *  (5 not found, 6 already exists, 9 failed precondition, 10 aborted). Other failures throw CloudError. */
export type CommitResult = { ok: true; updateTimes: string[] } | { ok: false; code: number; message: string };

const RPC: Record<string, number> = { NOT_FOUND: 5, ALREADY_EXISTS: 6, FAILED_PRECONDITION: 9, ABORTED: 10 };

const AUTH = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = 'https://securetoken.googleapis.com/v1';
const FIRESTORE = 'https://firestore.googleapis.com/v1';

function authError(msg: string, status: number): CloudError {
  if (/EMAIL_EXISTS/.test(msg)) return new CloudError('exists', 'There is already a cloud account with this email. Choose "I already have an account".', status);
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(msg)) return new CloudError('wrong-login', 'Email or passphrase is not right.', status);
  if (/OPERATION_NOT_ALLOWED|ADMIN_ONLY_OPERATION|PASSWORD_LOGIN_DISABLED/.test(msg)) return new CloudError('signup-off', 'New cloud accounts are switched off for this app (Firebase console → Authentication).', status);
  if (/TOO_MANY_ATTEMPTS/.test(msg)) return new CloudError('throttled', 'Too many attempts. Wait a few minutes and try again.', status);
  if (/USER_DISABLED|USER_NOT_FOUND|TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|INVALID_ID_TOKEN/.test(msg)) return new CloudError('signed-out', 'Please sign in to the cloud again.', status);
  if (/API_KEY|CONFIGURATION_NOT_FOUND|PROJECT_NOT_FOUND/.test(msg)) return new CloudError('bad-config', 'The app\'s cloud settings are not valid.', status);
  if (/INVALID_EMAIL/.test(msg)) return new CloudError('wrong-login', 'That email address is not valid.', status);
  if (/WEAK_PASSWORD/.test(msg)) return new CloudError('wrong-login', 'The passphrase is too weak.', status);
  return new CloudError('server', `Cloud sign-in failed (${msg || status}).`, status);
}

export class FirestoreClient {
  session: Session | null = null;
  /** Called whenever the saved login changes (store it; null = signed out). */
  onSession: ((s: Session | null) => void) | null = null;
  private idToken = ''; private expires = 0;
  private authUrl: string; private tokenUrl: string;
  readonly root: string;      // projects/<p>/databases/(default)/documents
  private base: string;       // <firestore>/projects/…/documents

  constructor(readonly cfg: CloudConfig, private f: Fetch = (u, i) => fetch(u, i), private now = () => Date.now()) {
    this.authUrl = cfg.authUrl ?? AUTH;
    this.tokenUrl = cfg.tokenUrl ?? TOKEN;
    this.root = `projects/${cfg.projectId}/databases/(default)/documents`;
    this.base = `${cfg.firestoreUrl ?? FIRESTORE}/${this.root}`;
  }

  private async call(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; json: any }> {
    let r: Response;
    try { r = await this.f(url, init); } catch { throw new CloudError('offline', 'No connection to the cloud.'); }
    return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) };
  }

  private take(email: string, j: { idToken: string; refreshToken: string; expiresIn?: string | number; localId?: string }, uid?: string) {
    this.idToken = j.idToken;
    this.expires = this.now() + (Number(j.expiresIn) || 3600) * 1000 - 60_000;
    this.session = { email, uid: uid ?? j.localId ?? '', refresh: j.refreshToken };
    this.onSession?.(this.session);
  }

  /** Resume a saved login (the token is refreshed on first use). */
  resume(s: Session) { this.session = s; this.idToken = ''; this.expires = 0; }

  signOut() { this.session = null; this.idToken = ''; this.expires = 0; this.onSession?.(null); }

  async signIn(email: string, password: string): Promise<Session> { return this.account('signInWithPassword', email, password); }
  async signUp(email: string, password: string): Promise<Session> { return this.account('signUp', email, password); }

  private async account(op: 'signUp' | 'signInWithPassword', email: string, password: string): Promise<Session> {
    const r = await this.call(`${this.authUrl}/accounts:${op}?key=${encodeURIComponent(this.cfg.apiKey)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    if (!r.ok) throw authError(r.json?.error?.message ?? '', r.status);
    this.take(email, r.json);
    return this.session!;
  }

  /** A valid ID token (refreshing it when needed). */
  async token(): Promise<string> {
    const s = this.session;
    if (!s) throw new CloudError('signed-out', 'Not signed in to the cloud.');
    if (this.idToken && this.now() < this.expires) return this.idToken;
    const r = await this.call(`${this.tokenUrl}/token?key=${encodeURIComponent(this.cfg.apiKey)}`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(s.refresh)}`,
    });
    if (!r.ok) {
      const e = authError(r.json?.error?.message ?? '', r.status);
      if (e.code === 'signed-out' || r.status === 400) { this.signOut(); throw new CloudError('signed-out', 'Please sign in to the cloud again.', r.status); }
      throw e;
    }
    this.take(s.email, { idToken: r.json.id_token, refreshToken: r.json.refresh_token, expiresIn: r.json.expires_in }, r.json.user_id ?? s.uid);
    return this.idToken;
  }

  private async api(url: string, method: string, body?: unknown, softRpc = false): Promise<any> {
    const t = await this.token();
    const r = await this.call(url, {
      method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 404 && method === 'GET') return null;
    if (!r.ok) {
      const e = r.json?.error ?? (Array.isArray(r.json) ? r.json[0]?.error : undefined);
      const msg: string = e?.message ?? '';
      if (softRpc && RPC[e?.status]) return { __rpc: RPC[e.status], message: msg };
      if (r.status === 401) { this.idToken = ''; throw new CloudError('signed-out', 'Please sign in to the cloud again.', 401); }
      if (r.status === 403) throw new CloudError('denied', `The cloud refused access (${msg || 'permission denied'}). Check the Firestore rules.`, 403);
      if (r.status === 429) throw new CloudError('quota', 'The free cloud quota for today is used up. Changes stay on this device and sync tomorrow.', 429);
      throw new CloudError('server', `Cloud error ${r.status}${msg ? `: ${msg}` : ''}`, r.status);
    }
    return r.json;
  }

  /** Full resource name of a document path under the database ("users/u/r/x" → "projects/…/documents/users/u/r/x"). */
  docName(path: string) { return `${this.root}/${path}`; }

  async getDoc(path: string): Promise<FsDoc | null> {
    return this.api(`${this.base}/${path}`, 'GET');
  }

  /** Atomic commit of up to 500 writes. A failed precondition fails the whole commit (nothing is written). */
  async commit(writes: FsWrite[]): Promise<CommitResult> {
    if (!writes.length) return { ok: true, updateTimes: [] };
    const j = await this.api(`${this.base}:commit`, 'POST', { writes }, true);
    if (j?.__rpc) return { ok: false, code: j.__rpc, message: j.message };
    const results: { updateTime?: string }[] = j?.writeResults ?? [];
    return { ok: true, updateTimes: writes.map((_, i) => results[i]?.updateTime ?? j?.commitTime ?? '') };
  }

  /** Run a structured query on a collection under `parent` (a document path, e.g. "users/<uid>"). */
  async runQuery(parent: string, structuredQuery: unknown): Promise<FsDoc[]> {
    const j = await this.api(`${this.base}/${parent}:runQuery`, 'POST', { structuredQuery });
    return (Array.isArray(j) ? j : []).filter((x: any) => x.document).map((x: any) => x.document as FsDoc);
  }
}
