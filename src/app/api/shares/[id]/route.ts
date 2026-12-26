import { NextResponse } from 'next/server';
import { getShareMeta, isValidShareId } from '@/lib/shareStore';

export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!isValidShareId(id)) {
    return NextResponse.json({ error: 'Invalid share ID' }, { status: 400 });
  }

  try {
    const meta = await getShareMeta(id);
    if (!meta) {
      return NextResponse.json({ error: 'Share not found' }, { status: 404 });
    }
    return NextResponse.json(meta, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Failed to load share metadata' },
      { status: 500 }
    );
  }
}
