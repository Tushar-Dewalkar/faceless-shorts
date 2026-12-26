'use client';

import { useCallback, useEffect, useState } from 'react';
import JobCard from '@/components/JobCard';
import ShowcaseView from '@/components/ShowcaseView';
import {
  DURATION_OPTIONS,
  isActiveStatus,
  STAGE_LABELS,
  STYLE_OPTIONS,
  VOICE_OPTIONS,
  type PipelineMetrics,
  type PublicShowcaseResponse,
  type RenderJob,
  type ShortDuration,
  type ShortStyle,
  type ShortVoice,
  type WorkerInfo,
} from '@/lib/types';

interface StudioClientProps {
  initialAuthorized: boolean;
  initialShowcase: PublicShowcaseResponse;
}

function formatMs(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export default function StudioClient({
  initialAuthorized,
  initialShowcase,
}: StudioClientProps) {
  const [authorized, setAuthorized] = useState(initialAuthorized);
  const [viewMode, setViewMode] = useState<'studio' | 'showcase'>(
    initialAuthorized ? 'studio' : 'showcase',
  );
  const [showcase, setShowcase] = useState<PublicShowcaseResponse>(initialShowcase);

  const [sourceUrl, setSourceUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractedSource, setExtractedSource] = useState<string | undefined>(undefined);

  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState<ShortDuration>(35);
  const [style, setStyle] = useState<ShortStyle>('inside-out');
  const [voice, setVoice] = useState<ShortVoice>('am_michael');
  const [customLines, setCustomLines] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [worker, setWorker] = useState<WorkerInfo>({
    online: initialShowcase.worker.online,
    lastSeen: initialShowcase.worker.lastSeen,
  });
  const [metrics, setMetrics] = useState<PipelineMetrics>(initialShowcase.metrics);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  const refreshShowcase = useCallback(async () => {
    const res = await fetch('/api/showcase', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as PublicShowcaseResponse;
    setShowcase(data);
  }, []);

  const refreshJobs = useCallback(async () => {
    if (!authorized) return;
    const res = await fetch('/api/jobs', { cache: 'no-store' });
    if (res.status === 401) {
      setAuthorized(false);
      setViewMode('showcase');
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as {
      jobs: RenderJob[];
      worker: WorkerInfo;
      metrics: PipelineMetrics;
    };
    setJobs(data.jobs || []);
    setWorker(data.worker || { online: false, lastSeen: null });
    if (data.metrics) setMetrics(data.metrics);
  }, [authorized]);

  const hasActiveJob = jobs.some((j) => isActiveStatus(j.status));

  useEffect(() => {
    if (!authorized) return;
    refreshJobs();
    const intervalMs = hasActiveJob ? 4000 : 25000;
    const timer = setInterval(() => {
      if (!document.hidden) refreshJobs();
    }, intervalMs);
    const onVis = () => {
      if (!document.hidden) refreshJobs();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authorized, hasActiveJob, refreshJobs]);

  async function handleExtractUrl() {
    setExtractError('');
    setFormError('');
    setStatusMsg('');
    const clean = sourceUrl.trim();
    if (!clean) {
      setExtractError('Paste an http:// or https:// article, docs, or changelog URL.');
      return;
    }
    setExtracting(true);
    try {
      const res = await fetch('/api/extract-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean, duration }),
      });
      const data = (await res.json()) as {
        draft?: { title: string; lines: string[]; sourceUrl: string; estimatedSec: number };
        error?: string;
      };
      if (!res.ok || !data.draft) {
        setExtractError(data.error || 'Could not extract narration from that URL.');
        return;
      }
      setTopic(data.draft.title);
      setCustomLines(data.draft.lines.join('\n'));
      setExtractedSource(data.draft.sourceUrl);
      setStatusMsg(
        `Drafted ${data.draft.lines.length} narration beats (~${data.draft.estimatedSec}s) from URL. Review below and click Generate!`,
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setStatusMsg('');
    const clean = topic.trim();
    if (clean.length < 3) {
      setFormError('Please enter a topic (at least 3 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: clean,
          duration,
          style,
          voice,
          customLines,
          sourceUrl: extractedSource,
        }),
      });
      const data = (await res.json()) as { job?: RenderJob; error?: string };
      if (!res.ok || !data.job) {
        setFormError(data.error || 'Could not queue video job.');
        return;
      }
      setTopic('');
      setCustomLines('');
      setSourceUrl('');
      setExtractedSource(undefined);
      setStatusMsg(`Queued "${data.job.topic}" (${data.job.duration}s, ${data.job.style}).`);
      await refreshJobs();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    setBusyJobId(id);
    try {
      await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
      await Promise.all([refreshJobs(), refreshShowcase()]);
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleJobAction(
    id: string,
    action: 'retry' | 'cancel' | 'feature' | 'unfeature',
  ) {
    setBusyJobId(id);
    try {
      await fetch(`/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      await Promise.all([refreshJobs(), refreshShowcase()]);
    } finally {
      setBusyJobId(null);
    }
  }

  if (!authorized || viewMode === 'showcase') {
    return (
      <ShowcaseView
        showcase={showcase}
        isAuthorized={authorized}
        onOpenStudio={() => setViewMode('studio')}
        onUnlockSuccess={() => {
          setAuthorized(true);
          setViewMode('studio');
        }}
      />
    );
  }

  const avgStagesTotal = STAGE_LABELS.reduce(
    (sum, s) => sum + (metrics.stageAveragesMs[s.key] ?? 0),
    0,
  );

  return (
    <main className="shell shell-wide">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            FS
          </span>
          <div>
            <h1>Faceless Shorts Studio</h1>
            <p className="brand-sub">Production Render Console &amp; QA Observatory</p>
          </div>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => {
              refreshShowcase();
              setViewMode('showcase');
            }}
          >
            Public Showcase
          </button>
          <div className="badge" role="status" aria-live="polite">
            <span className={`dot ${worker.online ? 'online' : 'offline'}`} aria-hidden="true" />
            <span>
              {worker.online
                ? `Online${worker.hostname ? ` · ${worker.hostname}` : ''}`
                : 'Worker Offline'}
            </span>
          </div>
        </div>
      </header>

      <section className="card telemetry-card" aria-label="Pipeline telemetry overview">
        <div className="metrics-grid metrics-grid-5">
          <div className="metric-tile">
            <span className="metric-label">Total Rendered</span>
            <strong className="metric-value">{metrics.readyCount}</strong>
            <span className="metric-sub">{metrics.totalSecondsRendered}s output</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Success Rate</span>
            <strong className="metric-value">
              {metrics.successRatePct !== null ? `${metrics.successRatePct}%` : '—'}
            </strong>
            <span className="metric-sub">
              {metrics.failedCount} failed · {metrics.cancelledCount} cancelled
            </span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Avg QA Score</span>
            <strong className="metric-value metric-green">
              {metrics.avgQaScore !== null ? `${metrics.avgQaScore}/100` : '—'}
            </strong>
            <span className="metric-sub">LUFS + frame checks</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Avg Render</span>
            <strong className="metric-value">
              {metrics.avgRenderSec !== null ? `${metrics.avgRenderSec}s` : '—'}
            </strong>
            <span className="metric-sub">{metrics.activeCount} in flight</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Est. API Saved</span>
            <strong className="metric-value metric-accent">
              ${metrics.estimatedApiSavingsUsd.toFixed(2)}
            </strong>
            <span className="metric-sub">vs $0.05/sec cloud</span>
          </div>
        </div>

        {avgStagesTotal > 0 ? (
          <div className="timing-section" style={{ marginTop: '0.85rem' }}>
            <div className="timing-bar" aria-label="Average duration per pipeline stage">
              {STAGE_LABELS.map((s) => {
                const val = metrics.stageAveragesMs[s.key] ?? 0;
                if (val <= 0) return null;
                return (
                  <span
                    key={s.key}
                    style={{ width: `${Math.max(2, (val / avgStagesTotal) * 100)}%`, background: s.color }}
                    title={`Avg ${s.label}: ${formatMs(val)}`}
                  />
                );
              })}
            </div>
            <div className="timing-legend">
              {STAGE_LABELS.map((s) => {
                const val = metrics.stageAveragesMs[s.key];
                if (!val || val <= 0) return null;
                return (
                  <span key={s.key} className="timing-item">
                    <i style={{ background: s.color }} aria-hidden="true" />
                    {s.label}: {formatMs(val)}
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      <div className="studio-columns">
        <section className="card" aria-labelledby="create-heading">
          <h2 id="create-heading">Create Animated Short</h2>

          <div className="url-import-box">
            <label htmlFor="source-url-input">Import from Article / Changelog / Docs URL</label>
            <div className="url-row">
              <input
                id="source-url-input"
                type="url"
                placeholder="https://your-site.com/blog/launch-post"
                value={sourceUrl}
                onChange={(e) => {
                  setSourceUrl(e.target.value);
                  if (extractError) setExtractError('');
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={extracting}
                onClick={handleExtractUrl}
              >
                {extracting ? 'Fetching...' : 'Draft Script'}
              </button>
            </div>
            <span className="hint">
              SSRF-guarded extractor strips boilerplate and drafts word-synced beats into the form
              below.
            </span>
            {extractError ? (
              <p className="error-msg" role="alert">
                {extractError}
              </p>
            ) : null}
          </div>

          <form onSubmit={handleCreateJob} method="POST" aria-labelledby="create-heading">
            <div className="field">
              <label htmlFor="topic-input">1. Topic or Headline</label>
              <textarea
                id="topic-input"
                name="topic"
                placeholder="e.g. What happens if you never sleep? (or auto-filled from URL above)"
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  if (formError) setFormError('');
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                }}
                maxLength={2000}
                required
              />
            </div>

            <fieldset>
              <legend>2. Video Duration</legend>
              <div className="pill-grid">
                {DURATION_OPTIONS.map((opt) => (
                  <div key={opt.value}>
                    <input
                      className="visually-hidden"
                      type="radio"
                      id={`dur-${opt.value}`}
                      name="duration"
                      value={opt.value}
                      checked={duration === opt.value}
                      onChange={() => setDuration(opt.value)}
                    />
                    <label className="radio-card" htmlFor={`dur-${opt.value}`}>
                      <strong>{opt.label}</strong>
                      <span>{opt.hint}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>3. Animation Style</legend>
              <div className="style-grid">
                {STYLE_OPTIONS.map((opt) => (
                  <div key={opt.id}>
                    <input
                      className="visually-hidden"
                      type="radio"
                      id={`style-${opt.id}`}
                      name="style"
                      value={opt.id}
                      checked={style === opt.id}
                      onChange={() => setStyle(opt.id)}
                    />
                    <label className="radio-card style-radio" htmlFor={`style-${opt.id}`}>
                      <img src={opt.previewImg} alt="" width={72} height={41} loading="lazy" />
                      <div>
                        <strong>
                          {opt.label} · {opt.tag}
                        </strong>
                        <span>{opt.desc}</span>
                      </div>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="voice-select">4. AI Voice (Local Kokoro)</label>
              <select
                id="voice-select"
                name="voice"
                value={voice}
                onChange={(e) => setVoice(e.target.value as ShortVoice)}
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <details className="custom-box" open={Boolean(customLines)}>
              <summary>Narration Lines ({customLines ? 'Editing draft' : 'Optional override'})</summary>
              <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                <label htmlFor="custom-lines">One line per scene cut</label>
                <textarea
                  id="custom-lines"
                  name="customLines"
                  rows={6}
                  placeholder="Leave blank to auto-generate from your topic using built-in templates."
                  value={customLines}
                  onChange={(e) => setCustomLines(e.target.value)}
                />
              </div>
            </details>

            {formError ? (
              <p className="error-msg" role="alert">
                {formError}
              </p>
            ) : null}
            {statusMsg ? (
              <p className="hint" role="status" aria-live="polite" style={{ color: 'var(--green)' }}>
                {statusMsg}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Queuing Render...' : 'Queue Animated Short'}
            </button>
          </form>
        </section>

        <section className="card" aria-labelledby="queue-heading">
          <div className="section-head">
            <h2 id="queue-heading">Render Queue &amp; QA ({jobs.length})</h2>
          </div>
          {jobs.length === 0 ? (
            <p className="hint">
              No videos yet. Import a URL or enter a topic on the left — the worker renders it,
              runs FFmpeg QA, generates a 4×2 contact sheet, and posts the downloadable MP4 here.
            </p>
          ) : (
            jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                busy={busyJobId === job.id}
                onDelete={handleDelete}
                onAction={handleJobAction}
              />
            ))
          )}
        </section>
      </div>
    </main>
  );
}
