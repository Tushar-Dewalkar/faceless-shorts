import { isAuthorizedUser } from '@/lib/auth';
import { getPublicShowcase } from '@/lib/blob-store';
import type { PublicShowcaseResponse } from '@/lib/types';
import StudioClient from '@/components/StudioClient';

export const dynamic = 'force-dynamic';

const EMPTY_SHOWCASE: PublicShowcaseResponse = {
  metrics: {
    totalJobs: 0,
    readyCount: 0,
    failedCount: 0,
    cancelledCount: 0,
    activeCount: 0,
    successRatePct: null,
    avgRenderSec: null,
    avgQaScore: null,
    totalSecondsRendered: 0,
    estimatedApiSavingsUsd: 0,
    stageAveragesMs: {},
  },
  worker: { online: false, lastSeen: null },
  featured: [],
};

export default async function HomePage() {
  const authorized = await isAuthorizedUser();
  let showcase: PublicShowcaseResponse = EMPTY_SHOWCASE;
  try {
    showcase = await getPublicShowcase();
  } catch {
    showcase = EMPTY_SHOWCASE;
  }
  return <StudioClient initialAuthorized={authorized} initialShowcase={showcase} />;
}
