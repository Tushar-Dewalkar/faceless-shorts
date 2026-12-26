'use client';

import { useMemo, useState } from 'react';
import {
  buildCaptionPreview,
  draftNarrationFromText,
  SHOWCASE_PRESETS,
} from '@/lib/script-draft';
import {
  DURATION_OPTIONS,
  STYLE_OPTIONS,
  type PublicShowcaseResponse,
  type ShortDuration,
} from '@/lib/types';

interface ShowcaseViewProps {
  showcase: PublicShowcaseResponse;
  onUnlockSuccess?: () => void;
  isAuthorized?: boolean;
  onOpenStudio?: () => void;
}

const ARCH_STEPS = [
  {
    step: '01',
    title: 'Next.js 16 + URL Extractor',
    desc: 'SSRF-guarded article scraper converts blogs, docs, or changelogs into narration beats.',
    tag: 'Web / API',
  },
  {
    step: '02',
    title: 'Postgres SKIP LOCKED Queue',
    desc: 'Atomic job claims, heartbeat watchdogs, auto-retries (3x), cancellation & telemetry.',
    tag: 'Reliability',
  },
  {
    step: '03',
    title: 'Local $0 AI Render Worker',
    desc: 'Kokoro-82M TTS voice, Whisper word timings, headless Chrome (2D/3D) & FFmpeg encode.',
    tag: 'Compute',
  },
  {
    step: '04',
    title: 'FFmpeg QA Gate & Contact Sheet',
    desc: 'Scores 9:16 format, LUFS loudness, peak clipping, dead air, black & freeze frames.',
    tag: 'Quality',
  },
  {
    step: '05',
    title: 'Supabase Storage + Telemetry',
    desc: 'Signed direct uploads for MP4, cover JPG & 4x2 contact sheets with live metrics.',
    tag: 'Delivery',
  },
];

function formatDuration(sec: number | null): string {
  if (sec === null) return '—';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s}s`;
}

export default function ShowcaseView({
  showcase,
  onUnlockSuccess,
  isAuthorized = false,
  onOpenStudio,
}: ShowcaseViewProps) {
  const [presetId, setPresetId] = useState(SHOWCASE_PRESETS[0].id);
  const [previewTitle, setPreviewTitle] = useState(SHOWCASE_PRESETS[0].title);
  const [previewText, setPreviewText] = useState(SHOWCASE_PRESETS[0].text);
  const [previewDuration, setPreviewDuration] = useState<ShortDuration>(35);

  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const draft = useMemo(
    () => draftNarrationFromText(previewTitle, previewText, previewDuration),
    [previewTitle, previewText, previewDuration],
  );

  function selectPreset(id: string) {
    const found = SHOWCASE_PRESETS.find((p) => p.id === id);
    if (!found) return;
    setPresetId(id);
    setPreviewTitle(found.title);
    setPreviewText(found.text);
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setUnlocking(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        setAuthError('Wrong passcode. Check your studio PIN and try again.');
        return;
      }
      setPasscode('');
      onUnlockSuccess?.();
    } finally {
      setUnlocking(false);
    }
  }

  const { metrics, worker, featured } = showcase;

  return (
    <main className="shell shell-wide">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            FS
          </span>
          <div>
            <h1>Faceless Shorts Studio</h1>
            <p className="brand-sub">Autonomous URL-to-Video Engine · $0 API Cost</p>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="badge" role="status" aria-live="polite">
            <span className={`dot ${worker.online ? 'online' : 'offline'}`} aria-hidden="true" />
            <span>{worker.online ? 'Worker Online' : 'Worker Standby'}</span>
          </div>
          {isAuthorized && onOpenStudio ? (
            <button type="button" className="btn btn-primary btn-compact" onClick={onOpenStudio}>
              Back to Studio
            </button>
          ) : (
            <a className="btn btn-secondary btn-compact" href="#unlock">
              Unlock Studio
            </a>
          )}
        </div>
      </header>

      <section className="hero card">
        <div className="hero-copy">
          <span className="eyebrow">Next.js 16 · Postgres Queue · Local AI · FFmpeg QA</span>
          <h2>Turn any article, changelog, or topic into a word-synced vertical video.</h2>
          <p className="hero-desc">
            A full-stack production video pipeline combining SSRF-safe URL extraction, atomic
            PostgreSQL job orchestration, local Kokoro TTS + Whisper timing, procedural 2D/3D
            Chrome rendering, and automated FFmpeg quality gating — with zero per-video API fees.
          </p>
          <div className="hero-cta-row">
            <a className="btn btn-primary btn-compact" href="#sandbox">
              Try Script Previewer
            </a>
            <a className="btn btn-secondary btn-compact" href="#styles">
              Browse 6 Styles
            </a>
            <a className="btn btn-secondary btn-compact" href="#architecture">
              Architecture
            </a>
          </div>
        </div>

        <div className="metrics-grid" aria-label="Live pipeline telemetry">
          <div className="metric-tile">
            <span className="metric-label">Videos Rendered</span>
            <strong className="metric-value">{metrics.readyCount}</strong>
            <span className="metric-sub">{metrics.totalSecondsRendered}s total output</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Success Rate</span>
            <strong className="metric-value">
              {metrics.successRatePct !== null ? `${metrics.successRatePct}%` : '—'}
            </strong>
            <span className="metric-sub">
              {metrics.failedCount} failed · {metrics.activeCount} active
            </span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Avg QA Score</span>
            <strong className="metric-value metric-green">
              {metrics.avgQaScore !== null ? `${metrics.avgQaScore}/100` : '—'}
            </strong>
            <span className="metric-sub">FFmpeg LUFS + frame checks</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Avg Render Time</span>
            <strong className="metric-value">{formatDuration(metrics.avgRenderSec)}</strong>
            <span className="metric-sub">
              Est. ${metrics.estimatedApiSavingsUsd.toFixed(2)} saved*
            </span>
          </div>
        </div>
        <p className="hint metric-footnote">
          *Savings estimate compares local rendering against a $0.05/sec blended cloud video +
          TTS + STT API benchmark.
        </p>
      </section>

      {featured.length > 0 ? (
        <section className="card" aria-labelledby="featured-heading">
          <div className="section-head">
            <div>
              <h2 id="featured-heading">Featured Sample Outputs</h2>
              <p className="hint">Real MP4s rendered &amp; scored by the studio worker.</p>
            </div>
          </div>
          <div className="featured-grid">
            {featured.map((item) => (
              <article key={item.id} className="featured-card">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={item.videoUrl}
                  poster={item.coverUrl}
                />
                <div className="featured-body">
                  <div className="featured-head">
                    <h3>{item.title}</h3>
                    {typeof item.qaScore === 'number' ? (
                      <span className={`qa-pill ${item.qaVerdict || 'pass'}`}>
                        QA {item.qaScore}
                      </span>
                    ) : null}
                  </div>
                  <p className="job-meta">
                    {item.style} · {item.duration}s · {item.voice}
                    {item.totalRenderMs ? ` · ${(item.totalRenderMs / 1000).toFixed(1)}s render` : ''}
                  </p>
                  {item.contactSheetUrl ? (
                    <a
                      className="text-link"
                      href={item.contactSheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Inspect 4×2 QA Contact Sheet →
                    </a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section id="styles" className="card" aria-labelledby="styles-heading">
        <div className="section-head">
          <div>
            <h2 id="styles-heading">6 Procedural Render Engines</h2>
            <p className="hint">
              Deterministic Canvas 2D &amp; Three.js scenes captured via headless Chrome — no stock
              watermarks, no generative video drift.
            </p>
          </div>
        </div>
        <div className="showcase-styles-grid">
          {STYLE_OPTIONS.map((s) => (
            <article key={s.id} className="style-showcase-card">
              <div className="style-thumb-wrap">
                <img
                  src={s.previewImg}
                  alt={`${s.label} style preview sheet`}
                  loading="lazy"
                  width={960}
                  height={540}
                />
                <span className={`style-tag-badge ${s.tag === '3D' ? 'is-3d' : ''}`}>
                  {s.tag}
                </span>
              </div>
              <div className="style-showcase-body">
                <h3>{s.label}</h3>
                <p>{s.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="sandbox" className="card" aria-labelledby="sandbox-heading">
        <div className="section-head">
          <div>
            <h2 id="sandbox-heading">Interactive URL-to-Script Previewer</h2>
            <p className="hint">
              Runs instantaneously in your browser — test how articles, changelogs, or docs become
              word-synced scene beats before queueing a render.
            </p>
          </div>
        </div>

        <div className="preset-row" role="tablist" aria-label="Sample content presets">
          {SHOWCASE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={presetId === p.id}
              className={`preset-chip ${presetId === p.id ? 'active' : ''}`}
              onClick={() => selectPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="sandbox-grid">
          <div>
            <div className="field">
              <label htmlFor="preview-title">Headline / Hook</label>
              <input
                id="preview-title"
                type="text"
                value={previewTitle}
                onChange={(e) => setPreviewTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="preview-text">Article / Changelog Excerpt</label>
              <textarea
                id="preview-text"
                rows={6}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
              />
            </div>
            <fieldset>
              <legend>Target Duration</legend>
              <div className="pill-grid">
                {DURATION_OPTIONS.map((opt) => (
                  <div key={opt.value}>
                    <input
                      className="visually-hidden"
                      type="radio"
                      id={`prev-dur-${opt.value}`}
                      name="preview-duration"
                      value={opt.value}
                      checked={previewDuration === opt.value}
                      onChange={() => setPreviewDuration(opt.value)}
                    />
                    <label className="radio-card" htmlFor={`prev-dur-${opt.value}`}>
                      <strong>{opt.label}</strong>
                      <span>{opt.hint}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="beat-preview-panel">
            <div className="beat-summary">
              <span>{draft.lines.length} scene cuts</span>
              <span>{draft.wordCount} words</span>
              <span>≈ {draft.estimatedSec}s spoken</span>
            </div>
            <ol className="beat-list">
              {draft.lines.map((line, i) => (
                <li key={i} className="beat-item">
                  <span className="beat-num">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <p className="beat-text">{line}</p>
                    <div className="cap-chips">
                      {buildCaptionPreview(line).map((chip, ci) => (
                        <span key={ci} className="cap-chip">
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="architecture" className="card" aria-labelledby="arch-heading">
        <div className="section-head">
          <div>
            <h2 id="arch-heading">Production Pipeline Architecture</h2>
            <p className="hint">
              Designed for zero-double-claim concurrency, resilient retries, and objective media QA.
            </p>
          </div>
        </div>
        <div className="arch-grid">
          {ARCH_STEPS.map((s) => (
            <div key={s.step} className="arch-card">
              <div className="arch-top">
                <span className="arch-step">{s.step}</span>
                <span className="arch-tag">{s.tag}</span>
              </div>
              <h3>{s.title}</h3>
              <p>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {!isAuthorized ? (
        <section id="unlock" className="card unlock-card" aria-labelledby="unlock-heading">
          <div>
            <h2 id="unlock-heading">Studio Operator Access</h2>
            <p className="hint">
              Enter the studio passcode to queue live URL/topic renders, inspect full QA reports,
              retry/cancel jobs, and curate featured videos on this page.
            </p>
          </div>
          <form onSubmit={handleUnlock} method="POST" className="unlock-form">
            <div className="pass-row">
              <label htmlFor="studio-passcode" className="visually-hidden">
                Studio Passcode
              </label>
              <input
                id="studio-passcode"
                name="passcode"
                type={showPass ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                placeholder="Enter studio passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={showPass}
                onClick={() => setShowPass((v) => !v)}
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
              <button type="submit" className="btn btn-primary btn-compact" disabled={unlocking}>
                {unlocking ? 'Checking...' : 'Unlock'}
              </button>
            </div>
            {authError ? (
              <p className="error-msg" role="alert">
                {authError}
              </p>
            ) : null}
          </form>
        </section>
      ) : null}
    </main>
  );
}
