import { NextResponse } from 'next/server';
import {
  ShareValidationError,
  saveShare,
  type CreateShareInput,
} from '@/lib/shareStore';

export const runtime = 'nodejs';

// shortcut: in-memory per-IP upload rate window (20 shares/min); upgrade to Redis if running multiple instances.
const SHARE_WINDOW_MS = 60_000;
const SHARE_MAX_PER_WINDOW = 20;
const uploadHits = new Map<string, number[]>();

function getClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'local';
}

function allowUpload(clientKey: string): boolean {
  const now = Date.now();
  const hits = uploadHits.get(clientKey) ?? [];
  while (hits.length > 0 && now - hits[0] > SHARE_WINDOW_MS) {
    hits.shift();
  }
  if (hits.length >= SHARE_MAX_PER_WINDOW) {
    uploadHits.set(clientKey, hits);
    return false;
  }
  hits.push(now);
  uploadHits.set(clientKey, hits);
  if (uploadHits.size > 500) {
    for (const [k, list] of uploadHits.entries()) {
      if (list.length === 0 || now - list[list.length - 1] > SHARE_WINDOW_MS) {
        uploadHits.delete(k);
      }
    }
  }
  return true;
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
    body = (await request.json()) as CreateShareInput;
  } catch {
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
