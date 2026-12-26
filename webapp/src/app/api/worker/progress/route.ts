import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isAuthorizedWorker } from '@/lib/auth';
import { getJob, saveJob } from '@/lib/blob-store';
import type { JobStatus, QaReport, StageKey } from '@/lib/types';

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
    timings?: Partial<Record<StageKey, number>>;
    totalRenderMs?: number;
    qa?: QaReport;
    workerHostname?: string;
  };
  if (!body.id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const existing = await getJob(body.id);
  if (!existing) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

  const mergedTimings = body.timings
    ? { ...(existing.timings || {}), ...body.timings }
    : existing.timings;

  const finalStatus: JobStatus =
    existing.cancelRequested && body.status !== 'cancelled' && body.status !== 'failed' && body.status !== 'ready'
      ? existing.status
      : (body.status ?? existing.status);

  const updated = await saveJob({
    ...existing,
    status: finalStatus,
    progress: body.progress ?? existing.progress,
    stepLabel:
      existing.cancelRequested && body.status !== 'cancelled'
        ? 'Cancel requested — stopping after current stage...'
        : (body.stepLabel ?? existing.stepLabel),
    title: body.title ?? existing.title,
    videoUrl: body.videoUrl ?? existing.videoUrl,
    coverUrl: body.coverUrl ?? existing.coverUrl,
    error: body.error ?? existing.error,
    timings: mergedTimings,
    totalRenderMs: body.totalRenderMs ?? existing.totalRenderMs,
    qa: body.qa ?? existing.qa,
    workerHostname: body.workerHostname ?? existing.workerHostname,
  });

  if (updated.status === 'ready' || updated.status === 'failed' || updated.status === 'cancelled') {
    metric('jobs.completed', 1, {
      outcome: updated.status,
      style: updated.style,
      duration: String(updated.duration),
    });
    if (typeof updated.qa?.score === 'number') {
      metric('jobs.qa_score', updated.qa.score, {
        style: updated.style,
        verdict: updated.qa.verdict,
      });
    }
    if (typeof updated.totalRenderMs === 'number') {
      metric('jobs.total_render_ms', updated.totalRenderMs, {
        style: updated.style,
        duration: String(updated.duration),
      });
    }
  }

  return NextResponse.json({
    job: updated,
    cancelRequested: Boolean(updated.cancelRequested),
  });
}
