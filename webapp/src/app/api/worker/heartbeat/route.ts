import { NextResponse } from 'next/server';
import { isAuthorizedWorker } from '@/lib/auth';
import { saveHeartbeat } from '@/lib/blob-store';

export async function POST(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { hostname?: string };
  await saveHeartbeat({ ts: Date.now(), hostname: body.hostname });
  return NextResponse.json({ ok: true });
}
