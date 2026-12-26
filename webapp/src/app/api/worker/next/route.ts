import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isAuthorizedWorker } from '@/lib/auth';
import { claimNextJob } from '@/lib/blob-store';

export async function GET(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const hostname = (url.searchParams.get('hostname') || req.headers.get('x-worker-hostname') || '')
    .trim()
    .slice(0, 120) || undefined;

  const claimed = await claimNextJob(hostname);
  if (claimed) {
    metric('worker.claimed', 1, { style: claimed.style, attempt: String(claimed.attempts ?? 1) });
  }
  return NextResponse.json({ job: claimed });
}
