import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isAuthorizedUser } from '@/lib/auth';
import { fetchAndDraftFromUrl } from '@/lib/url-extract';
import type { ShortDuration } from '@/lib/types';

const VALID_DURATIONS = new Set<ShortDuration>([20, 35, 45, 60]);

export async function POST(req: Request) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const startedAt = performance.now();
  const body = (await req.json().catch(() => ({}))) as {
    url?: string;
    duration?: number;
  };
  const rawUrl = (body.url || '').trim();
  if (!rawUrl || rawUrl.length > 2048) {
    return NextResponse.json({ error: 'Please provide a valid URL.' }, { status: 400 });
  }
  const durNum = Number(body.duration) as ShortDuration;
  const duration: ShortDuration = VALID_DURATIONS.has(durNum) ? durNum : 35;

  try {
    const draft = await fetchAndDraftFromUrl(rawUrl, duration);
    metric('url_extract.count', 1, { outcome: 'success', duration: String(duration) });
    return NextResponse.json({ draft });
  } catch (err) {
    metric('url_extract.count', 1, { outcome: 'error', duration: String(duration) });
    const message = err instanceof Error ? err.message : 'Failed to extract content from URL.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    metric('url_extract.duration_ms', performance.now() - startedAt);
  }
}
