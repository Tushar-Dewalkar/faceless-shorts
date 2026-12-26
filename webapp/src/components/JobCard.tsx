'use client';

import { isActiveStatus, STAGE_LABELS, type RenderJob } from '@/lib/types';

interface JobCardProps {
  job: RenderJob;
  onDelete: (id: string) => void;
  onAction: (id: string, action: 'retry' | 'cancel' | 'feature' | 'unfeature') => void;
  busy?: boolean;
}

function formatMs(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function safeHttpHref(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export default function JobCard({ job, onDelete, onAction, busy = false }: JobCardProps) {
  const active = isActiveStatus(job.status);
  const sourceHref = safeHttpHref(job.sourceUrl);
  const totalStageMs = STAGE_LABELS.reduce((sum, s) => sum + (job.timings?.[s.key] ?? 0), 0);

  return (
    <article className="job-card">
      <div className="job-head">
        <div className="job-head-left">
          <p className="job-title">{job.title || job.topic}</p>
          <div className="job-meta">
            <span>{job.style}</span>
            <span>·</span>
            <span>{job.duration}s</span>
            <span>·</span>
            <span>{job.voice}</span>
            {(job.attempts ?? 0) > 1 ? (
              <>
                <span>·</span>
                <span>
                  Attempt {job.attempts}/{job.maxAttempts ?? 3}
                </span>
              </>
            ) : null}
            {job.totalRenderMs ? (
              <>
                <span>·</span>
                <span>{formatMs(job.totalRenderMs)} total</span>
              </>
            ) : null}
          </div>
          {sourceHref ? (
            <a className="source-pill" href={sourceHref} target="_blank" rel="noopener noreferrer">
              Source URL ↗
            </a>
          ) : null}
        </div>
        <div className="job-badges">
          {job.qa ? (
            <span className={`qa-pill ${job.qa.verdict}`} title="Automated FFmpeg QA Score">
              QA {job.qa.score}/100
            </span>
          ) : null}
          {job.isFeatured ? <span className="featured-pill">Featured</span> : null}
          <span className={`status-tag ${job.status}`}>{job.status}</span>
        </div>
      </div>

      {active ? (
        <>
          <progress max={100} value={job.progress} aria-label={`Progress for ${job.topic}`} />
          <div className="hint" role="status" aria-live="polite">
            {job.stepLabel} ({job.progress}%)
          </div>
        </>
      ) : null}

      {job.status === 'failed' ? (
        <p className="error-msg">{job.error || 'Render failed on worker.'}</p>
      ) : null}

      {job.status === 'cancelled' ? (
        <p className="hint">{job.stepLabel || 'Cancelled.'}</p>
      ) : null}

      {totalStageMs > 0 ? (
        <div className="timing-section">
          <div className="timing-bar" aria-label="Render stage timing breakdown">
            {STAGE_LABELS.map((s) => {
              const val = job.timings?.[s.key] ?? 0;
              if (val <= 0) return null;
              const pct = Math.max(2, (val / totalStageMs) * 100);
              return (
                <span
                  key={s.key}
                  style={{ width: `${pct}%`, background: s.color }}
                  title={`${s.label}: ${formatMs(val)}`}
                />
              );
            })}
          </div>
          <div className="timing-legend">
            {STAGE_LABELS.map((s) => {
              const val = job.timings?.[s.key];
              if (!val || val <= 0) return null;
              return (
                <span key={s.key} className="timing-item">
                  <i style={{ background: s.color }} aria-hidden="true" />
                  {s.label} {formatMs(val)}
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      {job.qa ? (
        <details className="qa-details">
          <summary>
            QA Report · {job.qa.score}/100 ({job.qa.verdict.toUpperCase()}) · {job.qa.width}×
            {job.qa.height} · {job.qa.loudnessLufs ?? '—'} LUFS
          </summary>
          <div className="qa-grid">
            {job.qa.checks.map((c) => (
              <div key={c.id} className={`qa-check-row ${c.status}`}>
                <div className="qa-check-top">
                  <strong>{c.label}</strong>
                  <span className={`qa-mini-status ${c.status}`}>{c.status}</span>
                </div>
                <div className="qa-check-val">{c.value}</div>
                <div className="hint">{c.detail}</div>
              </div>
            ))}
          </div>
          {job.qa.contactSheetUrl ? (
            <div className="qa-sheet-wrap">
              <div className="qa-sheet-head">
                <span className="hint">4×2 Frame Contact Sheet</span>
                <a
                  className="text-link"
                  href={job.qa.contactSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open full size ↗
                </a>
              </div>
              <img
                src={job.qa.contactSheetUrl}
                alt={`QA contact sheet for ${job.title || job.topic}`}
                loading="lazy"
              />
            </div>
          ) : null}
        </details>
      ) : null}

      {job.status === 'ready' && job.videoUrl ? (
        <div className="video-wrap">
          <video controls playsInline preload="metadata" src={job.videoUrl} poster={job.coverUrl} />
          <div className="actions-row">
            <a
              className="btn btn-primary"
              href={job.videoUrl}
              download={`${job.id}-${job.style}.mp4`}
            >
              Download MP4
            </a>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => onAction(job.id, job.isFeatured ? 'unfeature' : 'feature')}
            >
              {job.isFeatured ? 'Unfeature' : 'Feature on Home'}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => onDelete(job.id)}
            >
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="actions-row" style={{ marginTop: '0.6rem' }}>
          {active ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || job.cancelRequested}
              onClick={() => onAction(job.id, 'cancel')}
            >
              {job.cancelRequested ? 'Cancelling...' : 'Cancel'}
            </button>
          ) : null}
          {job.status === 'failed' || job.status === 'cancelled' ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => onAction(job.id, 'retry')}
            >
              Retry Render
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => onDelete(job.id)}
          >
            Remove
          </button>
        </div>
      )}
    </article>
  );
}
