import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as postShare } from '@/app/api/shares/route';
import { GET as getShareMetaRoute } from '@/app/api/shares/[id]/route';
import { GET as getShareImageRoute } from '@/app/api/shares/[id]/image/route';
import { generateMetadata as generateShareMetadata } from '@/app/share/[id]/page';
import {
  MAX_SHARE_BYTES,
  cleanupExpiredShares,
  isValidShareId,
} from '@/lib/shareStore';

// Valid minimal 1x1 transparent PNG
const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BYTES.toString('base64')}`;

// Valid minimal 1x1 GIF89a
const VALID_GIF_BYTES = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);
const VALID_GIF_DATA_URL = `data:image/gif;base64,${VALID_GIF_BYTES.toString('base64')}`;

describe('Shares API & ShareStore', () => {
  let tempDir: string;
  const originalEnvDir = process.env.KOMA_SHARES_DIR;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'koma-shares-test-'));
    process.env.KOMA_SHARES_DIR = tempDir;
  });

  afterEach(async () => {
    if (originalEnvDir === undefined) {
      delete process.env.KOMA_SHARES_DIR;
    } else {
      process.env.KOMA_SHARES_DIR = originalEnvDir;
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('persists PNG + optional GIF, serves metadata, and streams image assets with cache headers', async () => {
    const createReq = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pngDataUrl: VALID_PNG_DATA_URL,
        gifDataUrl: VALID_GIF_DATA_URL,
        title: 'Seoul Midnight',
        layout: 'grid-2x2',
        dateText: '2026.12.26',
        mode: 'duo',
      }),
    });

    const createRes = await postShare(createReq);
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      id: string;
      url: string;
      hasGif: boolean;
    };

    expect(isValidShareId(created.id)).toBe(true);
    expect(created.url).toBe(`/share/${created.id}`);
    expect(created.hasGif).toBe(true);

    // Fetch metadata
    const metaRes = await getShareMetaRoute(
      new Request(`http://localhost:3000/api/shares/${created.id}`),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(metaRes.status).toBe(200);
    const meta = (await metaRes.json()) as Record<string, unknown>;
    expect(meta).toMatchObject({
      id: created.id,
      title: 'Seoul Midnight',
      layout: 'grid-2x2',
      dateText: '2026.12.26',
      mode: 'duo',
      hasGif: true,
      imageUrl: `/api/shares/${created.id}/image`,
      gifUrl: `/api/shares/${created.id}/image?format=gif`,
    });
    expect(typeof meta.createdAt).toBe('number');

    // Fetch PNG asset
    const pngRes = await getShareImageRoute(
      new Request(`http://localhost:3000/api/shares/${created.id}/image`),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('Content-Type')).toBe('image/png');
    expect(pngRes.headers.get('Cache-Control')).toBe('private, max-age=3600');
    expect(pngRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    const pngBody = Buffer.from(await pngRes.arrayBuffer());
    expect(pngBody.equals(VALID_PNG_BYTES)).toBe(true);

    // Fetch GIF asset
    const gifRes = await getShareImageRoute(
      new Request(
        `http://localhost:3000/api/shares/${created.id}/image?format=gif`
      ),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(gifRes.status).toBe(200);
    expect(gifRes.headers.get('Content-Type')).toBe('image/gif');
    const gifBody = Buffer.from(await gifRes.arrayBuffer());
    expect(gifBody.equals(VALID_GIF_BYTES)).toBe(true);
  });

  it('rejects path traversal and malformed IDs with 400 and missing shares with 404', async () => {
    const badIds = ['../etc/passwd', '..\\secret', 'abc/def', 'short', 'bad.id!'];

    for (const badId of badIds) {
      const metaRes = await getShareMetaRoute(
        new Request('http://localhost:3000/api/shares/test'),
        { params: Promise.resolve({ id: badId }) }
      );
      expect(metaRes.status).toBe(400);

      const imgRes = await getShareImageRoute(
        new Request('http://localhost:3000/api/shares/test/image'),
        { params: Promise.resolve({ id: badId }) }
      );
      expect(imgRes.status).toBe(400);
    }

    const notFoundMeta = await getShareMetaRoute(
      new Request('http://localhost:3000/api/shares/ValidId999'),
      { params: Promise.resolve({ id: 'ValidId999' }) }
    );
    expect(notFoundMeta.status).toBe(404);

    const notFoundImg = await getShareImageRoute(
      new Request('http://localhost:3000/api/shares/ValidId999/image'),
      { params: Promise.resolve({ id: 'ValidId999' }) }
    );
    expect(notFoundImg.status).toBe(404);
  });

  it('rejects invalid data URLs, spoofed magic headers, malformed JSON, and unsupported image formats', async () => {
    const badJson = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      body: '{not-json',
    });
    expect((await postShare(badJson)).status).toBe(400);

    const wrongMime = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pngDataUrl: `data:image/jpeg;base64,${VALID_PNG_BYTES.toString('base64')}`,
      }),
    });
    expect((await postShare(wrongMime)).status).toBe(400);

    const fakePngHeader = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pngDataUrl: `data:image/png;base64,${Buffer.from('not a png at all').toString('base64')}`,
      }),
    });
    expect((await postShare(fakePngHeader)).status).toBe(400);

    const fakeGifHeader = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pngDataUrl: VALID_PNG_DATA_URL,
        gifDataUrl: `data:image/gif;base64,${Buffer.from('NOTGIF').toString('base64')}`,
      }),
    });
    expect((await postShare(fakeGifHeader)).status).toBe(400);

    // Create PNG-only share and verify GIF request returns 404, invalid format returns 400
    const okRes = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pngDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    const { id } = (await okRes.json()) as { id: string };

    const missingGif = await getShareImageRoute(
      new Request(`http://localhost:3000/api/shares/${id}/image?format=gif`),
      { params: Promise.resolve({ id }) }
    );
    expect(missingGif.status).toBe(404);

    const badFormat = await getShareImageRoute(
      new Request(`http://localhost:3000/api/shares/${id}/image?format=webp`),
      { params: Promise.resolve({ id }) }
    );
    expect(badFormat.status).toBe(400);
  });

  it('enforces the 10 MB total decoded byte cap across PNG and GIF', async () => {
    // 6 MB PNG + 5 MB GIF = 11 MB > 10 MB
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const bigPng = Buffer.alloc(6 * 1024 * 1024);
    pngHeader.copy(bigPng, 0);

    const gifHeader = Buffer.from('GIF89a', 'ascii');
    const bigGif = Buffer.alloc(5 * 1024 * 1024);
    gifHeader.copy(bigGif, 0);

    const combinedRes = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pngDataUrl: `data:image/png;base64,${bigPng.toString('base64')}`,
          gifDataUrl: `data:image/gif;base64,${bigGif.toString('base64')}`,
        }),
      })
    );
    expect(combinedRes.status).toBe(413);

    // Single PNG > 10 MB
    const hugePng = Buffer.alloc(MAX_SHARE_BYTES + 64);
    pngHeader.copy(hugePng, 0);
    const singleRes = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pngDataUrl: `data:image/png;base64,${hugePng.toString('base64')}`,
        }),
      })
    );
    expect(singleRes.status).toBe(413);
  });

  it('cleans up expired shares while keeping fresh ones', async () => {
    const res1 = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pngDataUrl: VALID_PNG_DATA_URL,
          gifDataUrl: VALID_GIF_DATA_URL,
        }),
      })
    );
    const { id: oldId } = (await res1.json()) as { id: string };

    const res2 = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pngDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    const { id: freshId } = (await res2.json()) as { id: string };

    // Backdate oldId metadata
    const oldMetaPath = path.join(tempDir, `${oldId}.json`);
    const oldMeta = JSON.parse(await fs.readFile(oldMetaPath, 'utf8')) as {
      createdAt: number;
    };
    oldMeta.createdAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    await fs.writeFile(oldMetaPath, JSON.stringify(oldMeta), 'utf8');

    const cleaned = await cleanupExpiredShares(7 * 24 * 60 * 60 * 1000);
    expect(cleaned).toBe(1);

    const oldLookup = await getShareMetaRoute(
      new Request(`http://localhost:3000/api/shares/${oldId}`),
      { params: Promise.resolve({ id: oldId }) }
    );
    expect(oldLookup.status).toBe(404);

    const freshLookup = await getShareMetaRoute(
      new Request(`http://localhost:3000/api/shares/${freshId}`),
      { params: Promise.resolve({ id: freshId }) }
    );
    expect(freshLookup.status).toBe(200);
  });

  it('evicts oldest shares under disk budget and ignores spoofed forwarded headers unless TRUST_PROXY=1', async () => {
    const prevMax = process.env.KOMA_MAX_SHARES_BYTES;
    const prevTrust = process.env.TRUST_PROXY;
    try {
      delete process.env.TRUST_PROXY;
      // Allow 850 B total so storing a 195 B share + 728 B share forces oldest eviction
      process.env.KOMA_MAX_SHARES_BYTES = '850';

      const r1 = await postShare(
        new Request('http://localhost:3000/api/shares', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-koma-client-ip': '203.0.113.10',
          },
          body: JSON.stringify({ pngDataUrl: VALID_PNG_DATA_URL }),
        })
      );
      expect(r1.status).toBe(201);
      const { id: firstId } = (await r1.json()) as { id: string };

      const bigEnough = Buffer.alloc(600);
      VALID_PNG_BYTES.copy(bigEnough, 0);
      const r2 = await postShare(
        new Request('http://localhost:3000/api/shares', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-koma-client-ip': '203.0.113.10',
          },
          body: JSON.stringify({
            pngDataUrl: `data:image/png;base64,${bigEnough.toString('base64')}`,
          }),
        })
      );
      expect(r2.status).toBe(201);

      const evicted = await getShareMetaRoute(
        new Request(`http://localhost:3000/api/shares/${firstId}`),
        { params: Promise.resolve({ id: firstId }) }
      );
      expect(evicted.status).toBe(404);
    } finally {
      if (prevMax === undefined) delete process.env.KOMA_MAX_SHARES_BYTES;
      else process.env.KOMA_MAX_SHARES_BYTES = prevMax;
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
    }

    // Rotating fake X-Forwarded-For without TRUST_PROXY=1 must NOT bypass per-IP rate limit
    let got429 = false;
    for (let i = 0; i < 22; i++) {
      const res = await postShare(
        new Request('http://localhost:3000/api/shares', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-koma-client-ip': '198.51.100.77',
            'x-forwarded-for': `10.0.0.${i + 1}`,
          },
          body: JSON.stringify({ pngDataUrl: VALID_PNG_DATA_URL }),
        })
      );
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('rejects oversized raw request bodies before JSON parsing and serializes concurrent writes within budget', async () => {
    const oversizedReq = new Request('http://localhost:3000/api/shares', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'content-length': String(20 * 1024 * 1024),
        'x-koma-client-ip': '198.51.100.88',
      },
      body: '{}',
    });
    expect((await postShare(oversizedReq)).status).toBe(413);

    const prevMax = process.env.KOMA_MAX_SHARES_BYTES;
    try {
      process.env.KOMA_MAX_SHARES_BYTES = '1800';
      const padPng = Buffer.alloc(600);
      VALID_PNG_BYTES.copy(padPng, 0);
      const dataUrl = `data:image/png;base64,${padPng.toString('base64')}`;

      const responses = await Promise.all(
        [0, 1, 2, 3].map((i) =>
          postShare(
            new Request('http://localhost:3000/api/shares', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-koma-client-ip': `198.51.100.${90 + i}`,
              },
              body: JSON.stringify({ pngDataUrl: dataUrl }),
            })
          )
        )
      );
      expect(responses.every((r) => r.status === 201)).toBe(true);

      const files = await fs.readdir(tempDir);
      let totalOnDisk = 0;
      for (const name of files) {
        totalOnDisk += (await fs.stat(path.join(tempDir, name))).size;
      }
      expect(totalOnDisk).toBeLessThanOrEqual(1800);
    } finally {
      if (prevMax === undefined) delete process.env.KOMA_MAX_SHARES_BYTES;
      else process.env.KOMA_MAX_SHARES_BYTES = prevMax;
    }
  });

  it('hides expired and corrupt shares on read and builds SSR OpenGraph metadata', async () => {
    const res = await postShare(
      new Request('http://localhost:3000/api/shares', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-koma-client-ip': '198.51.100.120',
        },
        body: JSON.stringify({
          pngDataUrl: VALID_PNG_DATA_URL,
          title: 'Tokyo Strip',
          mode: 'duo',
        }),
      })
    );
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };

    // Valid share SSR metadata includes title (composed with root template), noindex, and OpenGraph image
    const okMeta = await generateShareMetadata({
      params: Promise.resolve({ id }),
    });
    expect(okMeta.title).toBe('Tokyo Strip');
    expect(okMeta.robots).toEqual({ index: false, follow: false });
    expect(okMeta.openGraph?.title).toBe('Tokyo Strip | Koma Studio');
    expect(okMeta.openGraph?.images).toEqual([
      { url: `/api/shares/${id}/image`, alt: 'Tokyo Strip' },
    ]);

    // Invalid ID SSR metadata returns Not Found safely with noindex
    const badMeta = await generateShareMetadata({
      params: Promise.resolve({ id: '../bad' }),
    });
    expect(badMeta.title).toBe('Strip Not Found');
    expect(badMeta.robots).toEqual({ index: false, follow: false });

    // Backdate past 7-day TTL: both meta & image routes return 404 before sweep runs
    const metaPath = path.join(tempDir, `${id}.json`);
    const parsed = JSON.parse(await fs.readFile(metaPath, 'utf8')) as {
      createdAt: number;
    };
    parsed.createdAt = Date.now() - 8 * 24 * 60 * 60 * 1000;
    await fs.writeFile(metaPath, JSON.stringify(parsed), 'utf8');

    const expiredMeta = await getShareMetaRoute(
      new Request(`http://localhost:3000/api/shares/${id}`),
      { params: Promise.resolve({ id }) }
    );
    expect(expiredMeta.status).toBe(404);

    const expiredImg = await getShareImageRoute(
      new Request(`http://localhost:3000/api/shares/${id}/image`),
      { params: Promise.resolve({ id }) }
    );
    expect(expiredImg.status).toBe(404);

    // Corrupt JSON returns 404 instead of 500 and is reaped by cleanupExpiredShares once expired
    await fs.writeFile(metaPath, '{corrupt-json', 'utf8');
    const corruptMeta = await getShareMetaRoute(
      new Request(`http://localhost:3000/api/shares/${id}`),
      { params: Promise.resolve({ id }) }
    );
    expect(corruptMeta.status).toBe(404);

    const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await fs.utimes(metaPath, oldDate, oldDate);
    expect(await cleanupExpiredShares()).toBe(1);
  });
});
