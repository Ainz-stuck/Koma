import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import robots from '@/app/robots';

describe('app launch metadata', () => {
  it('robots() blocks indexing of private shares, live rooms, and API routes', () => {
    const res = robots();
    const rules = Array.isArray(res.rules) ? res.rules : [res.rules];
    expect(rules[0]).toMatchObject({
      userAgent: '*',
      allow: '/',
    });
    const disallow = rules[0].disallow;
    expect(disallow).toContain('/share/');
    expect(disallow).toContain('/room/');
    expect(disallow).toContain('/api/');
  });

  it('manifest() exposes standalone PWA metadata and brand icons', () => {
    const res = manifest();
    expect(res.name).toBe('Koma Studio');
    expect(res.short_name).toBe('Koma');
    expect(res.start_url).toBe('/');
    expect(res.display).toBe('standalone');
    expect(res.icons?.map((i) => i.src)).toEqual([
      '/icon.svg',
      '/apple-icon.png',
    ]);
  });
});
