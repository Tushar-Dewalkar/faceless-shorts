import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { metric } from '@vercel/functions';
import { isAuthorizedUser } from '@/lib/auth';
import { computePipelineMetrics, getHeartbeat, listJobs, reclaimStaleJobs, saveJob } from '@/lib/blob-store';
import type { RenderJob, ShortDuration, ShortStyle, ShortVoice } from '@/lib/types';

const VALID_STYLES = new Set<ShortStyle>([
  'stick-story',
  'inside-out',
  'deep-dive',
  'night-file',
  'paper-atlas',
  'tall-tale',
]);
const VALID_DURATIONS = new Set<ShortDuration>([20, 35, 45, 60]);
const VALID_VOICES = new Set<ShortVoice>(['am_michael', 'am_puck', 'af_heart', 'bm_george', 'af_bella']);

function sanitizeSourceUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().slice(0, 2048);
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch {
    return undefined;
  }
  return undefined;
}

export async function GET(req: Request) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await reclaimStaleJobs().catch(() => 0);
  const [jobs, worker] = await Promise.all([listJobs(100), getHeartbeat()]);
  const metrics = computePipelineMetrics(jobs);
  return NextResponse.json({ jobs, worker, metrics });
}

export async function POST(req: Request) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const startedAt = performance.now();
  const body = (await req.json().catch(() => ({}))) as {
    topic?: string;
    duration?: number;
    style?: ShortStyle;
    voice?: ShortVoice;
    customLines?: string;
    sourceUrl?: string;
  };

  const topic = (body.topic || '').trim();
  if (topic.length < 3 || topic.length > 2000) {
    return NextResponse.json({ error: 'Topic must be between 3 and 2000 characters.' }, { status: 400 });
  }

  const duration = Number(body.duration) as ShortDuration;
  const safeDuration: ShortDuration = VALID_DURATIONS.has(duration) ? duration : 35;
  const safeStyle: ShortStyle = body.style && VALID_STYLES.has(body.style) ? body.style : 'inside-out';
  const safeVoice: ShortVoice = body.voice && VALID_VOICES.has(body.voice) ? body.voice : 'am_michael';
  const customLines = (body.customLines || '').trim().slice(0, 4000) || undefined;
  const sourceUrl = sanitizeSourceUrl(body.sourceUrl);

  const job: RenderJob = {
    id: randomUUID().slice(0, 8),
    topic,
    duration: safeDuration,
    style: safeStyle,
    voice: safeVoice,
    customLines,
    sourceUrl,
    status: 'queued',
    progress: 5,
    attempts: 0,
    maxAttempts: 3,
    stepLabel: 'Waiting for render worker...',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  try {
    const saved = await saveJob(job);
    metric('jobs.created', 1, { outcome: 'success', style: safeStyle, duration: String(safeDuration) });
    return NextResponse.json({ job: saved }, { status: 201 });
  } catch (err) {
    metric('jobs.created', 1, { outcome: 'error', style: safeStyle, duration: String(safeDuration) });
    throw err;
  } finally {
    metric('jobs.create_duration_ms', performance.now() - startedAt);
  }
}
