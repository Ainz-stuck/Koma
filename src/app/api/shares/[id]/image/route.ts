import { NextResponse } from 'next/server';
import { getShareAsset, isValidShareId } from '@/lib/shareStore';

export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!isValidShareId(id)) {
    return NextResponse.json({ error: 'Invalid share ID' }, { status: 400 });
  }

  const url = new URL(request.url);
  const rawFormat = url.searchParams.get('format');
  const format = rawFormat === null || rawFormat === 'png'
    ? 'png'
    : rawFormat === 'gif'
      ? 'gif'
      : null;

  if (!format) {
    return NextResponse.json(
      { error: 'Unsupported format; use png or gif' },
      { status: 400 }
    );
  }

  try {
    const asset = await getShareAsset(id, format);
    if (!asset) {
      return NextResponse.json({ error: 'Share asset not found' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(asset.buffer), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to read share asset' },
      { status: 500 }
    );
  }
}
