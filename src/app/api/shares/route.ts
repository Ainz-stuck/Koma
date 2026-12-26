import { NextResponse } from 'next/server';
import {
  ShareValidationError,
  saveShare,
  type CreateShareInput,
} from '@/lib/shareStore';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<NextResponse> {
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
