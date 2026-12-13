import { cookies } from 'next/headers';
import { timingSafeEqual } from 'node:crypto';

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export async function isAuthorizedUser(req?: Request): Promise<boolean> {
  const expected = (process.env.APP_PASSCODE || '').trim();
  if (!expected) return true;
  const headerCode = req?.headers.get('x-app-passcode')?.trim();
  if (headerCode && safeEq(headerCode, expected)) return true;
  const store = await cookies();
  const cookieCode = store.get('fs_pass')?.value?.trim();
  if (cookieCode && safeEq(cookieCode, expected)) return true;
  return false;
}

export function isAuthorizedWorker(req: Request): boolean {
  const expected = (process.env.WORKER_SECRET || '').trim();
  if (!expected) return false;
  const actual = req.headers.get('x-worker-secret')?.trim() || '';
  return safeEq(actual, expected);
}
