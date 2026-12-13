import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isAuthorizedWorker } from '@/lib/auth';
import { getJob, saveJob } from '@/lib/blob-store';
import type { JobStatus } from '@/lib/types';

export async function POST(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    status?: JobStatus;
    progress?: number;
    stepLabel?: string;
    title?: string;
    videoUrl?: string;
    coverUrl?: string;
    error?: string;
  };
  if (!body.id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const existing = await getJob(body.id);
  if (!existing) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

  const updated = await saveJob({
    ...existing,
    status: body.status ?? existing.status,
    progress: body.progress ?? existing.progress,
    stepLabel: body.stepLabel ?? existing.stepLabel,
    title: body.title ?? existing.title,
    videoUrl: body.videoUrl ?? existing.videoUrl,
    coverUrl: body.coverUrl ?? existing.coverUrl,
    error: body.error ?? existing.error,
  });

  if (updated.status === 'ready' || updated.status === 'failed') {
    metric('jobs.completed', 1, {
      outcome: updated.status,
      style: updated.style,
      duration: String(updated.duration),
    });
  }

  return NextResponse.json({ job: updated });
}
