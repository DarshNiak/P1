import { describe, expect, it } from 'vitest';
import { ulid, ulidTime } from '../../src/core/ids';

describe('ulid', () => {
  it('is 26 Crockford base32 characters and encodes the time', () => {
    const t = Date.UTC(2027, 0, 4, 9, 30);
    const id = ulid(t);
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(ulidTime(id)).toBe(t);
  });
  it('sorts in creation order, also within one millisecond', () => {
    const t = Date.now();
    const ids = Array.from({ length: 200 }, () => ulid(t));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(200);
    expect(ulid(t + 1) > ids[199]).toBe(true);
  });
});
