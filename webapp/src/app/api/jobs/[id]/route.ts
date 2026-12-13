import { NextResponse } from 'next/server';
import { isAuthorizedUser } from '@/lib/auth';
import { deleteJobAndMedia, getJob } from '@/lib/blob-store';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  const job = await getJob(id);
  if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ job });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorizedUser(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  await deleteJobAndMedia(id);
  return NextResponse.json({ ok: true });
}
