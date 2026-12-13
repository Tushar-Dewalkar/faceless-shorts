import { NextResponse } from 'next/server';
import { isAuthorizedWorker } from '@/lib/auth';
import { listJobs, saveJob } from '@/lib/blob-store';

export async function GET(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const jobs = await listJobs();
  const next = jobs.filter((j) => j.status === 'queued').sort((a, b) => a.createdAt - b.createdAt)[0];
  if (!next) return NextResponse.json({ job: null });

  const claimed = await saveJob({
    ...next,
    status: 'scripting',
    progress: 12,
    stepLabel: 'Claimed by PC worker — generating script...',
  });
  return NextResponse.json({ job: claimed });
}
