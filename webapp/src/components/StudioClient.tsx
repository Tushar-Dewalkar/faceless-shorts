'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DURATION_OPTIONS,
  STYLE_OPTIONS,
  VOICE_OPTIONS,
  type RenderJob,
  type ShortDuration,
  type ShortStyle,
  type ShortVoice,
} from '@/lib/types';

interface WorkerInfo {
  online: boolean;
  lastSeen: number | null;
  hostname?: string;
}

export default function StudioClient({ initialAuthorized }: { initialAuthorized: boolean }) {
  const [authorized, setAuthorized] = useState(initialAuthorized);
  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState('');

  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState<ShortDuration>(35);
  const [style, setStyle] = useState<ShortStyle>('inside-out');
  const [voice, setVoice] = useState<ShortVoice>('am_michael');
  const [customLines, setCustomLines] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [worker, setWorker] = useState<WorkerInfo>({ online: false, lastSeen: null });

  const refreshJobs = useCallback(async () => {
    if (!authorized) return;
    const res = await fetch('/api/jobs', { cache: 'no-store' });
    if (res.status === 401) {
      setAuthorized(false);
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as { jobs: RenderJob[]; worker: WorkerInfo };
    setJobs(data.jobs || []);
    setWorker(data.worker || { online: false, lastSeen: null });
  }, [authorized]);

  const hasActiveJob = jobs.some((j) => j.status !== 'ready' && j.status !== 'failed');

  useEffect(() => {
    if (!authorized) return;
    refreshJobs();
    const intervalMs = hasActiveJob ? 5000 : 30000;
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

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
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
    setAuthorized(true);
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
        body: JSON.stringify({ topic: clean, duration, style, voice, customLines }),
      });
      const data = (await res.json()) as { job?: RenderJob; error?: string };
      if (!res.ok || !data.job) {
        setFormError(data.error || 'Could not queue video job.');
        return;
      }
      setTopic('');
      setCustomLines('');
      setStatusMsg(`Queued "${data.job.topic}" (${data.job.duration}s).`);
      await refreshJobs();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
    await refreshJobs();
  }

  if (!authorized) {
    return (
      <main className="shell">
        <div className="topbar">
          <div className="brand">
            <h1>Faceless Shorts Studio</h1>
          </div>
        </div>
        <section className="card">
          <h2>Enter Studio Passcode</h2>
          <form onSubmit={handleUnlock} method="POST">
            <div className="field">
              <label htmlFor="studio-passcode">Passcode</label>
              <div className="pass-row">
                <input
                  id="studio-passcode"
                  name="passcode"
                  type={showPass ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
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
              </div>
            </div>
            {authError ? (
              <p className="error-msg" role="alert">
                {authError}
              </p>
            ) : null}
            <button type="submit" className="btn btn-primary">
              Unlock Studio
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <h1>Faceless Shorts Studio</h1>
        </div>
        <div className="badge" role="status" aria-live="polite">
          <span className={`dot ${worker.online ? 'online' : 'offline'}`} aria-hidden="true" />
          <span>{worker.online ? `PC Worker Online` : 'PC Worker Offline'}</span>
        </div>
      </header>

      <section className="card" aria-labelledby="create-heading">
        <h2 id="create-heading">Create Animated Short</h2>
        <form onSubmit={handleCreateJob} method="POST" aria-labelledby="create-heading">
          {/* 1. Topic Section */}
          <div className="field">
            <label htmlFor="topic-input">1. Topic</label>
            <textarea
              id="topic-input"
              name="topic"
              placeholder="e.g. What happens if you never sleep? (supports short topics or full prompts up to 2,000 chars)"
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
            <span className="hint">
              Write any curiosity, science, survival, or true-story prompt.
            </span>
          </div>

          {/* 2. Duration Section */}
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

          {/* 3. Animation Style */}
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
                  <label className="radio-card" htmlFor={`style-${opt.id}`}>
                    <strong>
                      {opt.label} · {opt.tag}
                    </strong>
                    <span>{opt.desc}</span>
                  </label>
                </div>
              ))}
            </div>
          </fieldset>

          {/* 4. Voice */}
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

          {/* Optional Custom Script Override */}
          <details className="custom-box">
            <summary>Optional: Write your own narration lines</summary>
            <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              <label htmlFor="custom-lines">One line per scene cut</label>
              <textarea
                id="custom-lines"
                name="customLines"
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
            {submitting ? 'Queuing Render...' : 'Generate Animated Short'}
          </button>
        </form>
      </section>

      <section className="card" aria-labelledby="queue-heading">
        <h2 id="queue-heading">Your Videos ({jobs.length})</h2>
        {jobs.length === 0 ? (
          <p className="hint">
            No videos yet. Enter a topic above—your PC worker renders it and posts the downloadable MP4 here.
          </p>
        ) : (
          jobs.map((job) => (
            <article className="job-card" key={job.id}>
              <div className="job-head">
                <div>
                  <p className="job-title">{job.title || job.topic}</p>
                  <div className="job-meta">
                    {job.style} · {job.duration}s · {job.voice}
                  </div>
                </div>
                <span className={`status-tag ${job.status}`}>{job.status}</span>
              </div>

              {job.status !== 'ready' && job.status !== 'failed' ? (
                <>
                  <progress max={100} value={job.progress} aria-label={`Progress for ${job.topic}`} />
                  <div className="hint" role="status" aria-live="polite">
                    {job.stepLabel} ({job.progress}%)
                  </div>
                </>
              ) : null}

              {job.status === 'failed' ? (
                <p className="error-msg">{job.error || 'Render failed on PC worker.'}</p>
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
                      className="btn btn-danger"
                      onClick={() => handleDelete(job.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions-row" style={{ marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => handleDelete(job.id)}
                  >
                    Remove
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </section>
    </main>
  );
}
