import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import type { RenderJob } from './types';

export interface WorkerHeartbeat {
  ts: number;
  hostname?: string;
}

const BUCKET = 'shorts-media';
const HEARTBEAT_ONLINE_MS = 75_000;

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
        fileSizeLimit: 100 * 1024 * 1024,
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

export async function listJobs(): Promise<RenderJob[]> {
  await ensureSchema();
  const { rows } = await getPool().query<{ data: RenderJob }>(
    `SELECT data FROM studio_jobs ORDER BY created_at DESC LIMIT 50`,
  );
  return rows.map((r) => r.data);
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
  if (job?.videoUrl) {
    const p = extractStoragePath(job.videoUrl);
    if (p) paths.push(p);
  }
  if (job?.coverUrl) {
    const p = extractStoragePath(job.coverUrl);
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

export async function getHeartbeat(): Promise<{ online: boolean; lastSeen: number | null; hostname?: string }> {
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
