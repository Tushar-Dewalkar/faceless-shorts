import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import type {
  PipelineMetrics,
  PublicShowcaseResponse,
  RenderJob,
  StageKey,
} from './types';
import { isActiveStatus } from './types';

export interface WorkerHeartbeat {
  ts: number;
  hostname?: string;
}

const BUCKET = 'shorts-media';
const HEARTBEAT_ONLINE_MS = 75_000;
const STALE_JOB_MS = 15 * 60_000;
const DEFAULT_MAX_ATTEMPTS = 3;
// Conservative blended benchmark for credit-based cloud video + TTS + STT APIs ($/rendered second)
const ESTIMATED_CLOUD_USD_PER_SEC = 0.05;

const STAGE_KEYS: StageKey[] = ['script', 'voice', 'words', 'mix', 'render', 'qa', 'upload'];

let _pool: Pool | null = null;
let _schemaReady: Promise<void> | null = null;
let _supabase: SupabaseClient | null = null;
let _bucketReady: Promise<void> | null = null;

function sanitizeConnString(raw: string): string {
  try {
    const u = new URL(raw);
    u.searchParams.delete('sslmode');
    return u.toString();
  } catch {
    return raw;
  }
}

function getPool(): Pool {
  if (!_pool) {
    const raw =
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_URL_NON_POOLING ||
      process.env.DATABASE_URL ||
      '';
    if (!raw) {
      throw new Error('Missing POSTGRES_URL or DATABASE_URL environment variable.');
    }
    _pool = new Pool({
      connectionString: sanitizeConnString(raw),
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
    attachDatabasePool(_pool);
  }
  return _pool;
}

function getSupabase(): SupabaseClient {
  if (!_supabase) {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
    if (!url || !key) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.');
    }
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _supabase;
}

async function ensureSchema(): Promise<void> {
  if (!_schemaReady) {
    _schemaReady = (async () => {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS studio_jobs (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS studio_heartbeat (
          id INTEGER PRIMARY KEY,
          ts BIGINT NOT NULL,
          hostname TEXT
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_studio_jobs_created_at
        ON studio_jobs (created_at DESC);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_studio_jobs_status
        ON studio_jobs ((data->>'status'));
      `);
    })().catch((err) => {
      _schemaReady = null;
      throw err;
    });
  }
  return _schemaReady;
}

async function ensureBucket(): Promise<void> {
  if (!_bucketReady) {
    _bucketReady = (async () => {
      const sb = getSupabase();
      const { error } = await sb.storage.createBucket(BUCKET, {
        public: true,
        fileSizeLimit: 50 * 1024 * 1024,
      });
      if (error && !/already exists|duplicate/i.test(error.message)) {
        throw new Error(`Supabase bucket error: ${error.message}`);
      }
    })().catch((err) => {
      _bucketReady = null;
      throw err;
    });
  }
  return _bucketReady;
}

export async function saveJob(job: RenderJob): Promise<RenderJob> {
  await ensureSchema();
  const updated: RenderJob = { ...job, updatedAt: Date.now() };
  await getPool().query(
    `
      INSERT INTO studio_jobs (id, data, created_at, updated_at)
      VALUES ($1, $2::jsonb, $3, $4)
      ON CONFLICT (id) DO UPDATE
      SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
    `,
    [updated.id, JSON.stringify(updated), updated.createdAt, updated.updatedAt],
  );
  return updated;
}

export async function getJob(id: string): Promise<RenderJob | null> {
  await ensureSchema();
  const { rows } = await getPool().query<{ data: RenderJob }>(
    `SELECT data FROM studio_jobs WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0]?.data ?? null;
}

export async function listJobs(limit = 50): Promise<RenderJob[]> {
  await ensureSchema();
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const { rows } = await getPool().query<{ data: RenderJob }>(
    `SELECT data FROM studio_jobs ORDER BY created_at DESC LIMIT $1`,
    [safeLimit],
  );
  return rows.map((r) => r.data);
}

/**
 * Re-queues jobs stuck in an in-flight stage past STALE_JOB_MS (e.g. PC sleep or crash),
 * or marks them failed once maxAttempts is reached.
 */
export async function reclaimStaleJobs(now = Date.now()): Promise<number> {
  await ensureSchema();
  const cutoff = now - STALE_JOB_MS;
  const { rows } = await getPool().query<{ data: RenderJob }>(
    `
      SELECT data FROM studio_jobs
      WHERE (data->>'status') IN ('scripting', 'voicing', 'rendering', 'qa', 'uploading')
        AND updated_at < $1
      LIMIT 20
    `,
    [cutoff],
  );

  let reclaimed = 0;
  for (const row of rows) {
    const job = row.data;
    const attempts = job.attempts ?? 1;
    const maxAttempts = job.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

    if (job.cancelRequested) {
      await saveJob({
        ...job,
        status: 'cancelled',
        progress: 100,
        stepLabel: 'Cancelled while worker was unresponsive.',
      });
      reclaimed++;
      continue;
    }

    if (attempts < maxAttempts) {
      await saveJob({
        ...job,
        status: 'queued',
        progress: 5,
        stepLabel: `Recovered from stalled render — retry queued (${attempts + 1}/${maxAttempts})`,
        error: `Previous attempt (${attempts}/${maxAttempts}) timed out after 15 min without progress.`,
      });
    } else {
      await saveJob({
        ...job,
        status: 'failed',
        progress: 100,
        stepLabel: 'Render timed out (max retries reached)',
        error: `Job stalled after ${attempts} attempts (>15 min without progress). Click Retry to run again.`,
      });
    }
    reclaimed++;
  }
  return reclaimed;
}

/**
 * Atomically claims the oldest queued job using PostgreSQL FOR UPDATE SKIP LOCKED
 * so concurrent workers can never double-process the same job.
 */
export async function claimNextJob(workerHostname?: string): Promise<RenderJob | null> {
  await ensureSchema();
  await reclaimStaleJobs();

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string; data: RenderJob }>(
      `
        SELECT id, data
        FROM studio_jobs
        WHERE (data->>'status') = 'queued'
          AND COALESCE((data->>'cancelRequested')::boolean, false) = false
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `,
    );
    const target = rows[0];
    if (!target) {
      await client.query('COMMIT');
      return null;
    }

    const attempts = (target.data.attempts ?? 0) + 1;
    const maxAttempts = target.data.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const now = Date.now();
    const claimed: RenderJob = {
      ...target.data,
      status: 'scripting',
      progress: 10,
      attempts,
      maxAttempts,
      workerHostname: workerHostname || target.data.workerHostname,
      stepLabel: `Claimed by worker${workerHostname ? ` (${workerHostname})` : ''} — attempt ${attempts}/${maxAttempts}`,
      updatedAt: now,
      error: undefined,
    };

    await client.query(
      `UPDATE studio_jobs SET data = $2::jsonb, updated_at = $3 WHERE id = $1`,
      [target.id, JSON.stringify(claimed), now],
    );
    await client.query('COMMIT');
    return claimed;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function retryJob(id: string): Promise<RenderJob | null> {
  const job = await getJob(id);
  if (!job) return null;
  if (job.status !== 'failed' && job.status !== 'cancelled') return job;

  return saveJob({
    ...job,
    status: 'queued',
    progress: 5,
    stepLabel: 'Re-queued manually — waiting for worker...',
    cancelRequested: false,
    error: undefined,
    qa: undefined,
    timings: undefined,
    totalRenderMs: undefined,
    maxAttempts: Math.max(job.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, (job.attempts ?? 0) + 1),
  });
}

export async function cancelJob(id: string): Promise<RenderJob | null> {
  const job = await getJob(id);
  if (!job) return null;
  if (!isActiveStatus(job.status)) return job;

  if (job.status === 'queued') {
    return saveJob({
      ...job,
      status: 'cancelled',
      cancelRequested: true,
      progress: 100,
      stepLabel: 'Cancelled before render started.',
    });
  }

  return saveJob({
    ...job,
    cancelRequested: true,
    stepLabel: 'Cancel requested — stopping after current stage...',
  });
}

export async function setJobFeatured(id: string, isFeatured: boolean): Promise<RenderJob | null> {
  const job = await getJob(id);
  if (!job) return null;
  return saveJob({
    ...job,
    isFeatured: isFeatured && job.status === 'ready' && Boolean(job.videoUrl),
  });
}

export function computePipelineMetrics(jobs: RenderJob[]): PipelineMetrics {
  const ready = jobs.filter((j) => j.status === 'ready');
  const failed = jobs.filter((j) => j.status === 'failed');
  const cancelled = jobs.filter((j) => j.status === 'cancelled');
  const active = jobs.filter((j) => isActiveStatus(j.status));

  const terminalCount = ready.length + failed.length;
  const successRatePct =
    terminalCount > 0 ? Math.round((ready.length / terminalCount) * 1000) / 10 : null;

  const renderTimes = ready
    .map((j) => j.totalRenderMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const avgRenderSec =
    renderTimes.length > 0
      ? Math.round((renderTimes.reduce((a, b) => a + b, 0) / renderTimes.length / 1000) * 10) / 10
      : null;

  const qaScores = ready
    .map((j) => j.qa?.score)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgQaScore =
    qaScores.length > 0
      ? Math.round((qaScores.reduce((a, b) => a + b, 0) / qaScores.length) * 10) / 10
      : null;

  const totalSecondsRendered = Math.round(
    ready.reduce((sum, j) => sum + (j.qa?.durationSec ?? j.duration), 0),
  );
  const estimatedApiSavingsUsd =
    Math.round(totalSecondsRendered * ESTIMATED_CLOUD_USD_PER_SEC * 100) / 100;

  const stageAveragesMs: Partial<Record<StageKey, number>> = {};
  for (const key of STAGE_KEYS) {
    const vals = ready
      .map((j) => j.timings?.[key])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    if (vals.length > 0) {
      stageAveragesMs[key] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
  }

  return {
    totalJobs: jobs.length,
    readyCount: ready.length,
    failedCount: failed.length,
    cancelledCount: cancelled.length,
    activeCount: active.length,
    successRatePct,
    avgRenderSec,
    avgQaScore,
    totalSecondsRendered,
    estimatedApiSavingsUsd,
    stageAveragesMs,
  };
}

export async function getPublicShowcase(): Promise<PublicShowcaseResponse> {
  const [jobs, worker] = await Promise.all([listJobs(200), getHeartbeat()]);
  const metrics = computePipelineMetrics(jobs);
  const featured = jobs
    .filter((j) => j.isFeatured && j.status === 'ready' && j.videoUrl)
    .slice(0, 6)
    .map((j) => ({
      id: j.id,
      title: j.title || j.topic,
      style: j.style,
      duration: j.duration,
      voice: j.voice,
      videoUrl: j.videoUrl as string,
      coverUrl: j.coverUrl,
      qaScore: j.qa?.score,
      qaVerdict: j.qa?.verdict,
      contactSheetUrl: j.qa?.contactSheetUrl,
      totalRenderMs: j.totalRenderMs,
      createdAt: j.createdAt,
    }));

  return {
    metrics,
    worker: { online: worker.online, lastSeen: worker.lastSeen },
    featured,
  };
}

function extractStoragePath(publicUrl: string): string | null {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0]);
}

export async function deleteJobAndMedia(id: string): Promise<void> {
  await ensureSchema();
  const job = await getJob(id);
  const paths: string[] = [];
  for (const maybeUrl of [job?.videoUrl, job?.coverUrl, job?.qa?.contactSheetUrl]) {
    if (!maybeUrl) continue;
    const p = extractStoragePath(maybeUrl);
    if (p) paths.push(p);
  }
  if (paths.length) {
    await ensureBucket();
    await getSupabase().storage.from(BUCKET).remove(paths);
  }
  await getPool().query(`DELETE FROM studio_jobs WHERE id = $1`, [id]);
}

export async function createSignedMediaUpload(
  pathname: string,
): Promise<{ signedUrl: string; publicUrl: string }> {
  await ensureBucket();
  const sb = getSupabase();
  const { data, error } = await sb.storage
    .from(BUCKET)
    .createSignedUploadUrl(pathname, { upsert: true });
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create signed upload URL');
  }
  const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(pathname);
  return {
    signedUrl: data.signedUrl,
    publicUrl: pub.publicUrl,
  };
}

export async function saveHeartbeat(hb: WorkerHeartbeat): Promise<void> {
  await ensureSchema();
  await getPool().query(
    `
      INSERT INTO studio_heartbeat (id, ts, hostname)
      VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE
      SET ts = EXCLUDED.ts, hostname = EXCLUDED.hostname
    `,
    [hb.ts, hb.hostname ?? null],
  );
}

export async function getHeartbeat(): Promise<{
  online: boolean;
  lastSeen: number | null;
  hostname?: string;
}> {
  await ensureSchema();
  const { rows } = await getPool().query<{ ts: string | number; hostname: string | null }>(
    `SELECT ts, hostname FROM studio_heartbeat WHERE id = 1 LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return { online: false, lastSeen: null };
  const ts = Number(row.ts);
  return {
    online: Number.isFinite(ts) && Date.now() - ts < HEARTBEAT_ONLINE_MS,
    lastSeen: Number.isFinite(ts) ? ts : null,
    hostname: row.hostname ?? undefined,
  };
}
