import { isAuthorizedUser } from '@/lib/auth';
import StudioClient from '@/components/StudioClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const authorized = await isAuthorizedUser();
  return <StudioClient initialAuthorized={authorized} />;
}
