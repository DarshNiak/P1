import { describe, expect, it } from 'vitest';
import { cleanUrl, linkLabel, normaliseLinks } from '../../src/core/model/validate';
import { checkDrafts } from '../../src/ui/links';

describe('links', () => {
  it('keeps safe addresses, adds https:// or mailto:, refuses the rest', () => {
    expect(cleanUrl('fiori.example.com/x')).toBe('https://fiori.example.com/x');
    expect(cleanUrl(' https://a.example.com ')).toBe('https://a.example.com');
    expect(cleanUrl('me@example.com')).toBe('mailto:me@example.com');
    expect(cleanUrl('tel:+911234')).toBe('tel:+911234');
    expect(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://x.example.com', '']).toEqual(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://x.example.com', ''].filter(u => !cleanUrl(u)));
  });
  it('labels, stored form, drafts', () => {
    expect(linkLabel({ label: '', url: 'https://wiki.example.com/' })).toBe('wiki.example.com');
    const l = normaliseLinks([{ label: 'A', url: 'a.example.com' }, { label: 'bad', url: 'javascript:x' }]);
    expect(l.map(x => [x.label, x.url])).toEqual([['A', 'https://a.example.com']]);
    expect(l[0].id).toHaveLength(26);
    expect(checkDrafts([{ id: '1', label: '', url: '' }, { id: '2', label: 'X', url: '' }, { id: '3', label: 'Y', url: 'javascript:1' }]).problems).toHaveLength(2);
  });
});
