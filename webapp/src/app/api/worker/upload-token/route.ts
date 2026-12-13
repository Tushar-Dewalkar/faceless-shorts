import { NextResponse } from 'next/server';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { isAuthorizedWorker } from '@/lib/auth';

export async function POST(req: Request) {
  if (!isAuthorizedWorker(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    pathname?: string;
    contentType?: string;
  };
  const pathname = (body.pathname || '').replace(/[^a-zA-Z0-9._/-]/g, '');
  if (!pathname || (!pathname.startsWith('videos/') && !pathname.startsWith('covers/'))) {
    return NextResponse.json({ error: 'Invalid pathname' }, { status: 400 });
  }
  const clientToken = await generateClientTokenFromReadWriteToken({
    pathname,
    addRandomSuffix: false,
    allowOverwrite: true,
    allowedContentTypes: ['video/mp4', 'image/jpeg'],
    maximumSizeInBytes: 250 * 1024 * 1024,
  });
  return NextResponse.json({ clientToken });
}
