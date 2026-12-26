import { NextResponse } from 'next/server';
import { isAuthorizedWorker } from '@/lib/auth';
import { createSignedMediaUpload } from '@/lib/blob-store';

export async function POST(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    pathname?: string;
    contentType?: string;
  };
  const pathname = (body.pathname || '').replace(/[^a-zA-Z0-9._/-]/g, '');
  const allowed =
    pathname.startsWith('videos/') ||
    pathname.startsWith('covers/') ||
    pathname.startsWith('qa/');
  if (!pathname || !allowed || pathname.includes('..')) {
    return NextResponse.json({ error: 'Invalid pathname' }, { status: 400 });
  }
  const upload = await createSignedMediaUpload(pathname);
  return NextResponse.json(upload);
}
