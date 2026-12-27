import { NextResponse } from 'next/server';
import {
  ShareValidationError,
  saveShare,
  type CreateShareInput,
} from '@/lib/shareStore';

export const runtime = 'nodejs';

// shortcut: in-memory per-IP + global upload rate window (20/min per IP, 120/min global); upgrade to Redis if running multiple instances.
const SHARE_WINDOW_MS = 60_000;
const SHARE_MAX_PER_WINDOW = 20;
const SHARE_GLOBAL_MAX_PER_WINDOW = 120;
const MAX_TRACKED_CLIENTS = 1000;
const MAX_REQUEST_BODY_BYTES = 15 * 1024 * 1024;
const uploadHits = new Map<string, number[]>();
const globalUploadHits: number[] = [];

function getClientKey(request: Request): string {
  // Only trust proxy forwarding headers when explicitly deployed behind a reverse proxy.
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
      const parts = forwarded
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rightmost = parts[parts.length - 1];
      if (rightmost) return rightmost;
    }
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }
  return request.headers.get('x-koma-client-ip')?.trim() || 'local';
}

function allowUpload(clientKey: string): boolean {
  const now = Date.now();
  while (
    globalUploadHits.length > 0 &&
    now - globalUploadHits[0] > SHARE_WINDOW_MS
  ) {
    globalUploadHits.shift();
  }
  if (globalUploadHits.length >= SHARE_GLOBAL_MAX_PER_WINDOW) {
    return false;
  }

  const hits = uploadHits.get(clientKey) ?? [];
  while (hits.length > 0 && now - hits[0] > SHARE_WINDOW_MS) {
    hits.shift();
  }
  if (hits.length >= SHARE_MAX_PER_WINDOW) {
    uploadHits.set(clientKey, hits);
    return false;
  }

  if (!uploadHits.has(clientKey) && uploadHits.size >= MAX_TRACKED_CLIENTS) {
    for (const [k, list] of uploadHits.entries()) {
      if (list.length === 0 || now - list[list.length - 1] > SHARE_WINDOW_MS) {
        uploadHits.delete(k);
      }
    }
    if (uploadHits.size >= MAX_TRACKED_CLIENTS) {
      const oldestKey = uploadHits.keys().next().value;
      if (oldestKey !== undefined) uploadHits.delete(oldestKey);
    }
  }

  hits.push(now);
  uploadHits.set(clientKey, hits);
  globalUploadHits.push(now);
  return true;
}

async function readJsonWithLimit(
  request: Request,
  maxBytes: number
): Promise<CreateShareInput> {
  const contentLength = request.headers.get('content-length');
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ShareValidationError('Share payload exceeds size limit', 413);
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    const text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new ShareValidationError('Share payload exceeds size limit', 413);
    }
    return JSON.parse(text) as CreateShareInput;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ShareValidationError('Share payload exceeds size limit', 413);
    }
    chunks.push(value);
  }

  const text = Buffer.concat(chunks, total).toString('utf8');
  return JSON.parse(text) as CreateShareInput;
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!allowUpload(getClientKey(request))) {
    return NextResponse.json(
      { error: 'Too many share uploads. Please wait a minute and try again.' },
      { status: 429 }
    );
  }

  let body: CreateShareInput;
  try {
    body = await readJsonWithLimit(request, MAX_REQUEST_BODY_BYTES);
  } catch (err) {
    if (err instanceof ShareValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  try {
    const result = await saveShare(body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof ShareValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Failed to persist share' },
      { status: 500 }
    );
  }
}
