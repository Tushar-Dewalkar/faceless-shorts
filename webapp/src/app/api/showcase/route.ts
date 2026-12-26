import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { getPublicShowcase } from '@/lib/blob-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const startedAt = performance.now();
  try {
    const data = await getPublicShowcase();
    metric('showcase.read', 1, { outcome: 'success' });
    return NextResponse.json(data);
  } catch (err) {
    metric('showcase.read', 1, { outcome: 'error' });
    throw err;
  } finally {
    metric('showcase.read_duration_ms', performance.now() - startedAt);
  }
}
