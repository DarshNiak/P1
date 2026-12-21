// ULIDs: 26 characters, sortable by creation time, made on the device (no server needed).
// 10 chars of milliseconds + 16 chars of randomness; within one millisecond the random part counts up,
// so ids made in a loop still sort in creation order.
const ENC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let lastTime = -1;
let lastRand: number[] = [];

function encodeTime(t: number): string {
  let s = '';
  for (let i = 0; i < 10; i++) { s = ENC[t % 32] + s; t = Math.floor(t / 32); }
  return s;
}
function random16(): number[] {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b & 31);
}
function increment(r: number[]): number[] {
  const a = r.slice();
  for (let i = a.length - 1; i >= 0; i--) {
    if (a[i] < 31) { a[i]++; return a; }
    a[i] = 0;
  }
  return random16(); // 32^16 ids in one millisecond: practically never
}

export function ulid(now = Date.now()): string {
  const rand = now === lastTime ? increment(lastRand) : random16();
  lastTime = now; lastRand = rand;
  return encodeTime(now) + rand.map(i => ENC[i]).join('');
}

/** The milliseconds encoded in a ULID. */
export function ulidTime(id: string): number {
  let t = 0;
  for (const c of id.slice(0, 10)) t = t * 32 + ENC.indexOf(c);
  return t;
}

const DEVICE_KEY = 'tc.device';
/** A stable id for this browser (written on each change, used by sync to know who changed what). */
export function deviceId(): string {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d) { d = 'D' + ulid().slice(10); localStorage.setItem(DEVICE_KEY, d); }
    return d;
  } catch { return 'D-nostorage'; }
}
