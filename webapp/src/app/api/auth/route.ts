import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { passcode?: string };
  const expected = (process.env.APP_PASSCODE || '').trim();
  const provided = (body.passcode || '').trim();

  if (expected && provided !== expected) {
    return NextResponse.json({ error: 'Invalid passcode' }, { status: 401 });
  }

  const store = await cookies();
  store.set('fs_pass', expected, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const store = await cookies();
  store.delete('fs_pass');
  return NextResponse.json({ ok: true });
}
