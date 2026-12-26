import { NextResponse } from 'next/server';
import { metric } from '@vercel/functions';
import { isAuthorizedUser } from '@/lib/auth';
import { cancelJob, deleteJobAndMedia, getJob, retryJob, setJobFeatured } from '@/lib/blob-store';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  const job = await getJob(id);
  if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ job });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as {
    action?: 'retry' | 'cancel' | 'feature' | 'unfeature';
  };

  let updated = null;
  if (body.action === 'retry') updated = await retryJob(id);
  else if (body.action === 'cancel') updated = await cancelJob(id);
  else if (body.action === 'feature') updated = await setJobFeatured(id, true);
  else if (body.action === 'unfeature') updated = await setJobFeatured(id, false);
  else {
    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
  }

  if (!updated) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  metric('jobs.action', 1, { action: body.action });
  return NextResponse.json({ job: updated });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  await deleteJobAndMedia(id);
  metric('jobs.action', 1, { action: 'delete' });
  return NextResponse.json({ ok: true });
}
