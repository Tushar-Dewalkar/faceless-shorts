import type { ShortDuration } from './types';

export interface DraftScriptResult {
  title: string;
  lines: string[];
  estimatedSec: number;
  wordCount: number;
}

const TARGET_LINES: Record<ShortDuration, number> = {
  20: 5,
  35: 8,
  45: 11,
  60: 14,
};

const TARGET_WORDS: Record<ShortDuration, number> = {
  20: 52,
  35: 88,
  45: 115,
  60: 150,
};

function normalizeSpaces(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function splitSentences(text: string): string[] {
  return normalizeSpaces(text)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 22 && s.length <= 220);
}

function trimToBeat(sentence: string, maxWords = 15): string {
  const words = sentence.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  const sliced = words.slice(0, maxWords).join(' ').replace(/[,;:\-]+$/, '');
  return /[.!?]$/.test(sliced) ? sliced : `${sliced}.`;
}

/**
 * Turns raw article/changelog/docs prose into punchy vertical-video narration beats.
 * Runs identically in Node (API routes) and browser (interactive showcase preview).
 */
export function draftNarrationFromText(
  title: string,
  bodyText: string,
  duration: ShortDuration = 35,
): DraftScriptResult {
  const maxLines = TARGET_LINES[duration] ?? 8;
  const maxWords = TARGET_WORDS[duration] ?? 88;
  const cleanTitle = normalizeSpaces(title || 'Untitled Explainer').slice(0, 90);

  const rawSentences = splitSentences(bodyText);
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const s of rawSentences) {
    const key = s.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!key || seen.has(key)) continue;
    // Skip common boilerplate lines
    if (/(cookie|subscribe|newsletter|all rights reserved|sign up|privacy policy|terms of service)/i.test(s)) {
      continue;
    }
    seen.add(key);
    unique.push(s);
  }

  const lines: string[] = [];
  const hook = /[.!?]$/.test(cleanTitle) ? cleanTitle : `${cleanTitle}.`;
  lines.push(trimToBeat(hook, 14));

  let totalWords = lines[0].split(/\s+/).length;
  for (const s of unique) {
    if (lines.length >= maxLines - 1) break;
    if (totalWords >= maxWords - 12) break;
    const beat = trimToBeat(s, 15);
    const beatWords = beat.split(/\s+/).length;
    if (beatWords < 4) continue;
    if (beat.toLowerCase() === lines[0].toLowerCase()) continue;
    lines.push(beat);
    totalWords += beatWords;
  }

  if (lines.length < 3) {
    const fallbackChunks = normalizeSpaces(bodyText)
      .split(/[,;\n]+/)
      .map((c) => c.trim())
      .filter((c) => c.length >= 16);
    for (const c of fallbackChunks) {
      if (lines.length >= Math.min(4, maxLines - 1)) break;
      const beat = trimToBeat(/[.!?]$/.test(c) ? c : `${c}.`, 14);
      lines.push(beat);
      totalWords += beat.split(/\s+/).length;
    }
  }

  const outro = 'Follow the link to read the full breakdown.';
  if (lines.length < maxLines) {
    lines.push(outro);
    totalWords += outro.split(/\s+/).length;
  }

  return {
    title: cleanTitle,
    lines,
    wordCount: totalWords,
    // ~2.6 spoken words/sec for Kokoro at 1.03x speed + brief scene gaps
    estimatedSec: Math.round((totalWords / 2.6 + lines.length * 0.2 + 1.0) * 10) / 10,
  };
}

/**
 * Preview of word-synced caption chunking (mirrors worker/templates.mjs makeCaps).
 */
export function buildCaptionPreview(lineText: string): string[] {
  const words = lineText.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; ) {
    const take = words.length - i === 4 ? 2 : Math.min(3, words.length - i);
    chunks.push(words.slice(i, i + take).join(' '));
    i += take;
  }
  return chunks;
}

export const SHOWCASE_PRESETS: {
  id: string;
  label: string;
  url: string;
  title: string;
  text: string;
}[] = [
  {
    id: 'changelog',
    label: 'SaaS Release Note',
    url: 'https://example.com/changelog/v2-4-realtime-sync',
    title: 'Introducing Zero-Lag Background Sync in v2.4',
    text:
      'Teams asked for faster imports without locking up their browser tab. Today v2.4 moves every heavy import job onto an isolated Postgres queue with automatic retries. When a worker crashes mid-flight, stale locks recover in seconds instead of stranding customer data. Dashboards now stream per-stage latency histograms so engineers spot bottlenecks immediately. Best of all, existing webhooks and API tokens keep working with zero migration steps.',
  },
  {
    id: 'explainer',
    label: 'Technical Blog',
    url: 'https://example.com/blog/why-ffmpeg-loudness-matters',
    title: 'Why Most Automated Videos Fail Audio Quality Checks',
    text:
      'Viewers swipe away in two seconds when narration is too quiet or peaks clip on phone speakers. Most video generators skip loudness normalization completely after stitching voiceover and background music. Running FFmpeg ebur128 analysis measures integrated loudness against the minus fourteen LUFS social target. Paired with silence and black-frame detection, broken renders get caught automatically before they ever reach a creator feed.',
  },
  {
    id: 'product',
    label: 'Course / EdTech Lesson',
    url: 'https://example.com/docs/skip-locked-queues',
    title: 'How Postgres SKIP LOCKED Prevents Double Rendering',
    text:
      'Running two background workers against a simple SELECT query guarantees duplicate jobs and wasted compute. The problem starts when both workers read the same queued row before either updates its status. Adding FOR UPDATE SKIP LOCKED lets Postgres hand each worker a distinct row inside a single transaction. If a worker dies unexpectedly, a heartbeat timeout releases the lock so the next attempt finishes safely.',
  },
];
