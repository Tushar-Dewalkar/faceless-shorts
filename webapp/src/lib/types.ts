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
  | 'uploading'
  | 'ready'
  | 'failed';

export interface RenderJob {
  id: string;
  topic: string;
  duration: ShortDuration;
  style: ShortStyle;
  voice: ShortVoice;
  customLines?: string;
  title?: string;
  status: JobStatus;
  progress: number;
  stepLabel: string;
  createdAt: number;
  updatedAt: number;
  videoUrl?: string;
  coverUrl?: string;
  error?: string;
}

export const STYLE_OPTIONS: { id: ShortStyle; label: string; tag: string; desc: string }[] = [
  { id: 'stick-story', label: 'Stick Story', tag: '2D Fast', desc: 'Step-by-step survival & how-to stick figures' },
  { id: 'inside-out', label: 'Inside Out', tag: '2D Fast', desc: 'Flat 2D x-ray explainers with bold captions' },
  { id: 'paper-atlas', label: 'Paper Atlas', tag: '2D Fast', desc: 'Cut-paper history cards & route maps' },
  { id: 'deep-dive', label: 'Deep Dive 3D', tag: '3D', desc: 'Zack D. Films-like 3D science & body explainers' },
  { id: 'night-file', label: 'Night File 3D', tag: '3D', desc: 'Dark 3D mysteries & case-file inserts' },
  { id: 'tall-tale', label: 'Tall Tale 3D', tag: '3D', desc: 'Cartoon 2D people inside sunny 3D worlds' },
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
