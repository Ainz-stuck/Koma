import { promises as fs } from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { formatStripDate, type LayoutId } from '@/types/booth';

export const MAX_SHARE_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_TOTAL_SHARE_BYTES = 250 * 1024 * 1024;
export const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const SHARE_ID_RE = /^[A-Za-z0-9_-]{6,24}$/;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const GIF_DATA_URL_PREFIX = 'data:image/gif;base64,';
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const VALID_LAYOUTS = new Set<LayoutId>([
  'strip-1x4',
  'grid-2x2',
  'strip-1x3',
  'polaroid-1x1',
  'newspaper-front',
  'magazine-cover',
]);
const VALID_MODES = new Set<ShareMode>(['solo', 'duo', 'upload']);

export type ShareMode = 'solo' | 'duo' | 'upload';

export interface CreateShareInput {
  pngDataUrl: unknown;
  gifDataUrl?: unknown;
  title?: unknown;
  layout?: unknown;
  dateText?: unknown;
  mode?: unknown;
}

export interface StoredShareMeta {
  id: string;
  title: string;
  layout: LayoutId;
  dateText: string;
  mode: ShareMode;
  createdAt: number;
  hasGif: boolean;
}

export interface ShareMetaResponse extends StoredShareMeta {
  imageUrl: string;
  gifUrl: string | null;
}

export interface CreateShareResult {
  id: string;
  url: string;
  hasGif: boolean;
}

export class ShareValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ShareValidationError';
    this.status = status;
  }
}

export function getSharesDir(): string {
  const configured = process.env.KOMA_SHARES_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), '.koma-shares');
}

export function isValidShareId(id: string): boolean {
  return typeof id === 'string' && SHARE_ID_RE.test(id);
}

function resolveShareFile(id: string, ext: 'json' | 'png' | 'gif'): string {
  if (!isValidShareId(id)) {
    throw new ShareValidationError('Invalid share ID', 400);
  }
  const baseDir = getSharesDir();
  const resolved = path.resolve(baseDir, `${id}.${ext}`);
  if (path.dirname(resolved) !== baseDir) {
    throw new ShareValidationError('Invalid share ID', 400);
  }
  return resolved;
}

function decodeStrictBase64Image(
  value: unknown,
  prefix: string,
  kind: 'PNG' | 'GIF'
): Buffer {
  if (typeof value !== 'string' || !value.startsWith(prefix)) {
    throw new ShareValidationError(`Expected ${kind} base64 data URL`, 400);
  }

  const rawBase64 = value.slice(prefix.length).replace(/\s+/g, '');
  if (rawBase64.length === 0 || rawBase64.length % 4 !== 0 || !BASE64_RE.test(rawBase64)) {
    throw new ShareValidationError(`Malformed ${kind} base64 payload`, 400);
  }

  // Fast pre-decode ceiling check to avoid allocating huge buffers.
  const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
  if (estimatedBytes > MAX_SHARE_BYTES + 4) {
    throw new ShareValidationError('Share payload exceeds 10 MB limit', 413);
  }

  const buf = Buffer.from(rawBase64, 'base64');
  if (buf.byteLength === 0) {
    throw new ShareValidationError(`Empty ${kind} payload`, 400);
  }

  if (kind === 'PNG') {
    if (buf.byteLength < PNG_MAGIC.byteLength || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new ShareValidationError('Payload is not a valid PNG image', 400);
    }
  } else {
    const header = buf.subarray(0, 6).toString('ascii');
    if (header !== 'GIF87a' && header !== 'GIF89a') {
      throw new ShareValidationError('Payload is not a valid GIF image', 400);
    }
  }

  return buf;
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

let shareWriteQueue: Promise<void> = Promise.resolve();

function withShareWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const next = shareWriteQueue.then(task, task);
  shareWriteQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getMaxTotalShareBytes(): number {
  const raw = process.env.KOMA_MAX_SHARES_BYTES?.trim();
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_MAX_TOTAL_SHARE_BYTES;
}

interface ShareDiskEntry {
  bytes: number;
  mtimeMs: number;
}

const diskIndexByDir = new Map<string, Map<string, ShareDiskEntry>>();

async function getDiskIndex(dir: string): Promise<Map<string, ShareDiskEntry>> {
  const existing = diskIndexByDir.get(dir);
  if (existing) return existing;

  const index = new Map<string, ShareDiskEntry>();
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      diskIndexByDir.set(dir, index);
      return index;
    }
    throw err;
  }

  const stats = await Promise.all(
    entries.map(async (name) => {
      try {
        const stat = await fs.stat(path.join(dir, name));
        return stat.isFile() ? { name, size: stat.size, mtimeMs: stat.mtimeMs } : null;
      } catch {
        return null;
      }
    })
  );

  for (const item of stats) {
    if (!item) continue;
    const dotIdx = item.name.lastIndexOf('.');
    const id = dotIdx > 0 ? item.name.slice(0, dotIdx) : '';
    if (!isValidShareId(id)) continue;
    const cur = index.get(id) ?? { bytes: 0, mtimeMs: item.mtimeMs };
    cur.bytes += item.size;
    cur.mtimeMs = Math.min(cur.mtimeMs, item.mtimeMs);
    index.set(id, cur);
  }

  // Keep cache bounded if custom temp dirs are rotated in tests
  if (diskIndexByDir.size >= 16) {
    const oldestDir = diskIndexByDir.keys().next().value;
    if (oldestDir !== undefined) diskIndexByDir.delete(oldestDir);
  }
  diskIndexByDir.set(dir, index);
  return index;
}

async function ensureDiskBudget(dir: string, incomingBytes: number): Promise<void> {
  const limit = getMaxTotalShareBytes();
  const index = await getDiskIndex(dir);

  let totalBytes = 0;
  for (const info of index.values()) {
    totalBytes += info.bytes;
  }

  if (totalBytes + incomingBytes <= limit) return;

  // Evict oldest shares first to stay within disk budget
  const oldest = [...index.entries()].sort(
    (a, b) => a[1].mtimeMs - b[1].mtimeMs
  );
  for (const [id, info] of oldest) {
    if (totalBytes + incomingBytes <= limit) break;
    await Promise.allSettled([
      fs.unlink(resolveShareFile(id, 'json')),
      fs.unlink(resolveShareFile(id, 'png')),
      fs.unlink(resolveShareFile(id, 'gif')),
    ]);
    index.delete(id);
    totalBytes = Math.max(0, totalBytes - info.bytes);
  }

  if (totalBytes + incomingBytes > limit) {
    throw new ShareValidationError('Share storage capacity reached', 507);
  }
}

// shortcut: local filesystem share store (.koma-shares/) with hourly TTL sweep; upgrade to S3/R2 object storage + database metadata for multi-instance deployments.
export async function saveShare(
  input: CreateShareInput
): Promise<CreateShareResult> {
  if (!input || typeof input !== 'object') {
    throw new ShareValidationError('Invalid request body', 400);
  }

  const pngBuf = decodeStrictBase64Image(
    input.pngDataUrl,
    PNG_DATA_URL_PREFIX,
    'PNG'
  );

  let gifBuf: Buffer | null = null;
  if (input.gifDataUrl !== undefined && input.gifDataUrl !== null && input.gifDataUrl !== '') {
    gifBuf = decodeStrictBase64Image(
      input.gifDataUrl,
      GIF_DATA_URL_PREFIX,
      'GIF'
    );
  }

  const totalBytes = pngBuf.byteLength + (gifBuf?.byteLength ?? 0);
  if (totalBytes > MAX_SHARE_BYTES) {
    throw new ShareValidationError('Share payload exceeds 10 MB limit', 413);
  }

  const layout: LayoutId =
    typeof input.layout === 'string' && VALID_LAYOUTS.has(input.layout as LayoutId)
      ? (input.layout as LayoutId)
      : 'strip-1x4';

  const mode: ShareMode =
    typeof input.mode === 'string' && VALID_MODES.has(input.mode as ShareMode)
      ? (input.mode as ShareMode)
      : 'solo';

  const id = nanoid(10);
  const meta: StoredShareMeta = {
    id,
    title: sanitizeText(input.title, 'KOMA STUDIO', 60),
    layout,
    dateText: sanitizeText(input.dateText, formatStripDate(), 32),
    mode,
    createdAt: Date.now(),
    hasGif: gifBuf !== null,
  };

  const metaJson = JSON.stringify(meta);
  const metaBytes = Buffer.byteLength(metaJson, 'utf8');
  const dir = getSharesDir();
  await withShareWriteLock(async () => {
    await fs.mkdir(dir, { recursive: true });
    await ensureDiskBudget(dir, totalBytes + metaBytes);

    // Write binary assets first so metadata (.json) only appears once assets exist on disk.
    const assetWrites: Array<Promise<void>> = [
      fs.writeFile(resolveShareFile(id, 'png'), pngBuf),
    ];
    if (gifBuf) {
      assetWrites.push(fs.writeFile(resolveShareFile(id, 'gif'), gifBuf));
    }
    try {
      await Promise.all(assetWrites);
      await fs.writeFile(resolveShareFile(id, 'json'), metaJson, 'utf8');
      const index = await getDiskIndex(dir);
      index.set(id, { bytes: totalBytes + metaBytes, mtimeMs: meta.createdAt });
    } catch (err) {
      await Promise.allSettled([
        fs.unlink(resolveShareFile(id, 'png')),
        fs.unlink(resolveShareFile(id, 'gif')),
        fs.unlink(resolveShareFile(id, 'json')),
      ]);
      throw err;
    }
  });

  return {
    id,
    url: `/share/${id}`,
    hasGif: meta.hasGif,
  };
}

export async function getShareMeta(
  id: string,
  now = Date.now()
): Promise<ShareMetaResponse | null> {
  const metaPath = resolveShareFile(id, 'json');
  let raw: string;
  try {
    raw = await fs.readFile(metaPath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  let meta: StoredShareMeta;
  try {
    meta = JSON.parse(raw) as StoredShareMeta;
  } catch {
    return null;
  }

  if (
    !meta ||
    typeof meta !== 'object' ||
    typeof meta.createdAt !== 'number' ||
    now - meta.createdAt > SHARE_TTL_MS
  ) {
    return null;
  }

  return {
    ...meta,
    imageUrl: `/api/shares/${id}/image`,
    gifUrl: meta.hasGif ? `/api/shares/${id}/image?format=gif` : null,
  };
}

export async function getShareAsset(
  id: string,
  format: 'png' | 'gif',
  now = Date.now()
): Promise<{ buffer: Buffer; contentType: 'image/png' | 'image/gif' } | null> {
  const meta = await getShareMeta(id, now);
  if (!meta) return null;
  if (format === 'gif' && !meta.hasGif) return null;

  const filePath = resolveShareFile(id, format);
  try {
    const buffer = await fs.readFile(/*turbopackIgnore: true*/ filePath);
    return {
      buffer,
      contentType: format === 'gif' ? 'image/gif' : 'image/png',
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function cleanupExpiredShares(
  maxAgeMs = SHARE_TTL_MS,
  now = Date.now()
): Promise<number> {
  const dir = getSharesDir();
  return withShareWriteLock(async () => {
    let entries: string[];
    try {
      entries = await fs.readdir(/*turbopackIgnore: true*/ dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return 0;
      }
      throw err;
    }

    const jsonFiles = entries.filter((name) => name.endsWith('.json'));
    let removedCount = 0;

    for (const filename of jsonFiles) {
      const id = filename.slice(0, -'.json'.length);
      if (!isValidShareId(id)) continue;

      const metaPath = resolveShareFile(id, 'json');
      let expired = false;
      try {
        const raw = await fs.readFile(metaPath, 'utf8');
        let createdAt: number | undefined;
        try {
          const meta = JSON.parse(raw) as Partial<StoredShareMeta>;
          if (typeof meta?.createdAt === 'number') {
            createdAt = meta.createdAt;
          }
        } catch {
          // Corrupt JSON: fall through to file mtime check below so broken shares don't leak disk space
        }

        if (createdAt !== undefined) {
          expired = now - createdAt > maxAgeMs;
        } else {
          const stat = await fs.stat(metaPath);
          expired = now - stat.mtimeMs > maxAgeMs;
        }
      } catch {
        continue;
      }

      if (expired) {
        await Promise.allSettled([
          fs.unlink(resolveShareFile(id, 'json')),
          fs.unlink(resolveShareFile(id, 'png')),
          fs.unlink(resolveShareFile(id, 'gif')),
        ]);
        diskIndexByDir.get(dir)?.delete(id);
        removedCount += 1;
      }
    }

    return removedCount;
  });
}
