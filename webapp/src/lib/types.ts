export type ShortStyle =
  | 'stick-story'
  | 'inside-out'
  | 'deep-dive'
  | 'night-file'
  | 'paper-atlas'
  | 'tall-tale';

export type ShortDuration = 20 | 35 | 45 | 60;

export type ShortVoice =
  | 'am_michael'
  | 'am_puck'
  | 'af_heart'
  | 'bm_george'
  | 'af_bella';

export type JobStatus =
  | 'queued'
  | 'scripting'
  | 'voicing'
  | 'rendering'
  | 'qa'
  | 'uploading'
  | 'ready'
  | 'failed'
  | 'cancelled';

export type StageKey =
  | 'script'
  | 'voice'
  | 'words'
  | 'mix'
  | 'render'
  | 'qa'
  | 'upload';

export type QaStatus = 'pass' | 'warn' | 'fail';

export interface QaCheck {
  id: string;
  label: string;
  status: QaStatus;
  value: string;
  detail: string;
}

export interface QaReport {
  score: number;
  verdict: QaStatus;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  audioCodec?: string;
  sizeBytes: number;
  loudnessLufs: number | null;
  truePeakDb: number | null;
  silenceSec: number;
  blackEvents: number;
  freezeEvents: number;
  wordsPerSec: number | null;
  maxCaptionWords: number | null;
  checks: QaCheck[];
  contactSheetUrl?: string;
  checkedAt: number;
}

export interface RenderJob {
  id: string;
  topic: string;
  duration: ShortDuration;
  style: ShortStyle;
  voice: ShortVoice;
  customLines?: string;
  sourceUrl?: string;
  title?: string;
  status: JobStatus;
  progress: number;
  stepLabel: string;
  createdAt: number;
  updatedAt: number;
  attempts?: number;
  maxAttempts?: number;
  workerHostname?: string;
  cancelRequested?: boolean;
  isFeatured?: boolean;
  timings?: Partial<Record<StageKey, number>>;
  totalRenderMs?: number;
  qa?: QaReport;
  videoUrl?: string;
  coverUrl?: string;
  error?: string;
}

export interface PipelineMetrics {
  totalJobs: number;
  readyCount: number;
  failedCount: number;
  cancelledCount: number;
  activeCount: number;
  successRatePct: number | null;
  avgRenderSec: number | null;
  avgQaScore: number | null;
  totalSecondsRendered: number;
  estimatedApiSavingsUsd: number;
  stageAveragesMs: Partial<Record<StageKey, number>>;
}

export interface WorkerInfo {
  online: boolean;
  lastSeen: number | null;
  hostname?: string;
}

export interface PublicShowcaseJob {
  id: string;
  title: string;
  style: ShortStyle;
  duration: ShortDuration;
  voice: ShortVoice;
  videoUrl: string;
  coverUrl?: string;
  qaScore?: number;
  qaVerdict?: QaStatus;
  contactSheetUrl?: string;
  totalRenderMs?: number;
  createdAt: number;
}

export interface PublicShowcaseResponse {
  metrics: PipelineMetrics;
  worker: { online: boolean; lastSeen: number | null };
  featured: PublicShowcaseJob[];
}

export const STAGE_LABELS: { key: StageKey; label: string; color: string }[] = [
  { key: 'script', label: 'Script', color: '#7ea6ff' },
  { key: 'voice', label: 'Voice (TTS)', color: '#f2b23e' },
  { key: 'words', label: 'Word Sync', color: '#4fd1e8' },
  { key: 'mix', label: 'Audio Mix', color: '#a78bfa' },
  { key: 'render', label: 'Video Render', color: '#fb7185' },
  { key: 'qa', label: 'QA Gate', color: '#45c47c' },
  { key: 'upload', label: 'Upload', color: '#f59e0b' },
];

export const ACTIVE_STATUSES: JobStatus[] = [
  'queued',
  'scripting',
  'voicing',
  'rendering',
  'qa',
  'uploading',
];

export function isActiveStatus(status: JobStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export const STYLE_OPTIONS: {
  id: ShortStyle;
  label: string;
  tag: string;
  desc: string;
  previewImg: string;
}[] = [
  {
    id: 'stick-story',
    label: 'Stick Story',
    tag: '2D Fast',
    desc: 'Step-by-step survival & how-to stick figures',
    previewImg: '/styles/stick-story.jpg',
  },
  {
    id: 'inside-out',
    label: 'Inside Out',
    tag: '2D Fast',
    desc: 'Flat 2D x-ray explainers with bold captions',
    previewImg: '/styles/inside-out.jpg',
  },
  {
    id: 'paper-atlas',
    label: 'Paper Atlas',
    tag: '2D Fast',
    desc: 'Cut-paper history cards & route maps',
    previewImg: '/styles/paper-atlas.jpg',
  },
  {
    id: 'deep-dive',
    label: 'Deep Dive 3D',
    tag: '3D',
    desc: 'Cinematic 3D science & product explainers',
    previewImg: '/styles/deep-dive.jpg',
  },
  {
    id: 'night-file',
    label: 'Night File 3D',
    tag: '3D',
    desc: 'Dark 3D mysteries & case-file inserts',
    previewImg: '/styles/night-file.jpg',
  },
  {
    id: 'tall-tale',
    label: 'Tall Tale 3D',
    tag: '3D',
    desc: 'Cartoon 2D people inside sunny 3D worlds',
    previewImg: '/styles/tall-tale.jpg',
  },
];

export const DURATION_OPTIONS: { value: ShortDuration; label: string; hint: string }[] = [
  { value: 20, label: '20s', hint: 'Quick hook' },
  { value: 35, label: '35s', hint: 'Viral sweet spot' },
  { value: 45, label: '45s', hint: 'Deep explainer' },
  { value: 60, label: '60s', hint: 'Full story' },
];

export const VOICE_OPTIONS: { id: ShortVoice; label: string }[] = [
  { id: 'am_michael', label: 'Michael (US Male · Storyteller)' },
  { id: 'am_puck', label: 'Puck (US Male · Energetic)' },
  { id: 'af_heart', label: 'Heart (US Female · Warm)' },
  { id: 'af_bella', label: 'Bella (US Female · Bright)' },
  { id: 'bm_george', label: 'George (UK Male · Documentary)' },
];
