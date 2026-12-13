import { del, list, put } from '@vercel/blob';
import type { RenderJob } from './types';

export interface WorkerHeartbeat {
  ts: number;
  hostname?: string;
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
  return updated;
}

export async function getJob(id: string): Promise<RenderJob | null> {
  const { blobs } = await list({ prefix: `jobs/${id}.json`, limit: 1 });
  const match = blobs.find((b) => b.pathname === `jobs/${id}.json`);
  if (!match) return null;
  const res = await fetch(match.url, { cache: 'no-store' });
  if (!res.ok) return null;
  return (await res.json()) as RenderJob;
}

export async function listJobs(): Promise<RenderJob[]> {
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
  return items
    .filter((j): j is RenderJob => Boolean(j))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteJobAndMedia(id: string): Promise<void> {
  const job = await getJob(id);
  const targets: string[] = [`jobs/${id}.json`];
  if (job?.videoUrl) targets.push(job.videoUrl);
  if (job?.coverUrl) targets.push(job.coverUrl);
  const { blobs } = await list({ prefix: `jobs/${id}.json`, limit: 1 });
  const urls = [...blobs.map((b) => b.url)];
  if (job?.videoUrl) urls.push(job.videoUrl);
  if (job?.coverUrl) urls.push(job.coverUrl);
  if (urls.length) await del(urls);
}

export async function saveHeartbeat(hb: WorkerHeartbeat): Promise<void> {
  await put('worker/heartbeat.json', JSON.stringify(hb), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });
}

export async function getHeartbeat(): Promise<{ online: boolean; lastSeen: number | null; hostname?: string }> {
  const { blobs } = await list({ prefix: 'worker/heartbeat.json', limit: 1 });
  const match = blobs.find((b) => b.pathname === 'worker/heartbeat.json');
  if (!match) return { online: false, lastSeen: null };
  try {
    const res = await fetch(match.url, { cache: 'no-store' });
    if (!res.ok) return { online: false, lastSeen: null };
    const hb = (await res.json()) as WorkerHeartbeat;
    return {
      online: Date.now() - hb.ts < 45_000,
      lastSeen: hb.ts,
      hostname: hb.hostname,
    };
  } catch {
    return { online: false, lastSeen: null };
  }
}
