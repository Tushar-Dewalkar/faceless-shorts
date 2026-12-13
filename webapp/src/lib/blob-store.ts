import { del, list, put } from '@vercel/blob';
import { getCache } from '@vercel/functions';
import type { RenderJob } from './types';

export interface WorkerHeartbeat {
  ts: number;
  hostname?: string;
}

const CACHE_TTL_SEC = 600;
const HEARTBEAT_TTL_SEC = 90;
const HEARTBEAT_ONLINE_MS = 75_000;
const JOBS_LIST_KEY = 'jobs:list:v1';
const HEARTBEAT_KEY = 'worker:heartbeat:v1';

function cache() {
  return getCache({ namespace: 'fs-studio' });
}

function jobKey(id: string) {
  return `job:${id}:v1`;
}

function upsertJobList(items: RenderJob[], job: RenderJob): RenderJob[] {
  const filtered = items.filter((j) => j.id !== job.id);
  return [job, ...filtered].sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveJob(job: RenderJob): Promise<RenderJob> {
  const updated = { ...job, updatedAt: Date.now() };
  await put(`jobs/${job.id}.json`, JSON.stringify(updated), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });

  const c = cache();
  await c.set(jobKey(updated.id), updated, { ttl: CACHE_TTL_SEC });
  const cachedList = (await c.get(JOBS_LIST_KEY)) as RenderJob[] | null;
  if (Array.isArray(cachedList)) {
    await c.set(JOBS_LIST_KEY, upsertJobList(cachedList, updated), { ttl: CACHE_TTL_SEC });
  }
  return updated;
}

export async function getJob(id: string): Promise<RenderJob | null> {
  const c = cache();
  const cached = (await c.get(jobKey(id))) as RenderJob | null;
  if (cached && cached.id === id) {
    return cached;
  }

  const { blobs } = await list({ prefix: `jobs/${id}.json`, limit: 1 });
  const match = blobs.find((b) => b.pathname === `jobs/${id}.json`);
  if (!match) return null;
  const res = await fetch(match.url, { cache: 'no-store' });
  if (!res.ok) return null;
  const job = (await res.json()) as RenderJob;
  await c.set(jobKey(id), job, { ttl: CACHE_TTL_SEC });
  return job;
}

export async function listJobs(): Promise<RenderJob[]> {
  const c = cache();
  const cachedList = (await c.get(JOBS_LIST_KEY)) as RenderJob[] | null;
  if (Array.isArray(cachedList)) {
    return cachedList;
  }

  const { blobs } = await list({ prefix: 'jobs/', limit: 50 });
  const jsonBlobs = blobs.filter((b) => b.pathname.endsWith('.json'));
  const items = await Promise.all(
    jsonBlobs.map(async (b) => {
      try {
        const res = await fetch(b.url, { cache: 'no-store' });
        if (!res.ok) return null;
        return (await res.json()) as RenderJob;
      } catch {
        return null;
      }
    }),
  );
  const sorted = items
    .filter((j): j is RenderJob => Boolean(j))
    .sort((a, b) => b.createdAt - a.createdAt);

  await c.set(JOBS_LIST_KEY, sorted, { ttl: CACHE_TTL_SEC });
  await Promise.all(sorted.map((j) => c.set(jobKey(j.id), j, { ttl: CACHE_TTL_SEC })));
  return sorted;
}

export async function deleteJobAndMedia(id: string): Promise<void> {
  const job = await getJob(id);
  const { blobs } = await list({ prefix: `jobs/${id}.json`, limit: 1 });
  const urls = [...blobs.map((b) => b.url)];
  if (job?.videoUrl) urls.push(job.videoUrl);
  if (job?.coverUrl) urls.push(job.coverUrl);
  if (urls.length) await del(urls);

  const c = cache();
  await c.delete(jobKey(id));
  const cachedList = (await c.get(JOBS_LIST_KEY)) as RenderJob[] | null;
  if (Array.isArray(cachedList)) {
    await c.set(
      JOBS_LIST_KEY,
      cachedList.filter((j) => j.id !== id),
      { ttl: CACHE_TTL_SEC },
    );
  }
}

export async function saveHeartbeat(hb: WorkerHeartbeat): Promise<void> {
  await cache().set(HEARTBEAT_KEY, hb, { ttl: HEARTBEAT_TTL_SEC });
}

export async function getHeartbeat(): Promise<{ online: boolean; lastSeen: number | null; hostname?: string }> {
  const hb = (await cache().get(HEARTBEAT_KEY)) as WorkerHeartbeat | null;
  if (!hb || typeof hb.ts !== 'number') {
    return { online: false, lastSeen: null };
  }
  return {
    online: Date.now() - hb.ts < HEARTBEAT_ONLINE_MS,
    lastSeen: hb.ts,
    hostname: hb.hostname,
  };
}
