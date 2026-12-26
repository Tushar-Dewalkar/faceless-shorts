import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runVideoQa } from './qa.mjs';
import { buildScript, buildShotsCode } from './templates.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv(path.join(HERE, '.env'));

const APP_URL = (process.env.VERCEL_APP_URL || '').replace(/\/+$/, '');
const SECRET = process.env.WORKER_SECRET || '';
const PYTHON =
  process.env.FACELESS_PYTHON ||
  path.join(os.homedir(), '.faceless-shorts', 'venv', 'Scripts', 'python.exe');
const WORK_DIR = process.env.FACELESS_PROJECTS_DIR || path.join(os.homedir(), 'faceless-shorts');
const HOSTNAME = os.hostname();

if (!APP_URL || !SECRET) {
  console.error('Missing VERCEL_APP_URL or WORKER_SECRET in worker/.env');
  process.exit(1);
}

// Ensure FFmpeg from winget is in PATH even in older shells
const wingetFfmpeg = path.join(
  os.homedir(),
  'AppData',
  'Local',
  'Microsoft',
  'WinGet',
  'Packages',
  'Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe',
  'ffmpeg-9.1-full_build',
  'bin',
);
if (fs.existsSync(wingetFfmpeg) && !process.env.PATH?.includes(wingetFfmpeg)) {
  process.env.PATH = `${wingetFfmpeg};${process.env.PATH || ''}`;
}

async function api(route, opts = {}, retries = 3) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${APP_URL}${route}`, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          'x-worker-secret': SECRET,
          'x-worker-hostname': HOSTNAME,
          ...(opts.headers || {}),
        },
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`API ${route} failed (${res.status}): ${text}`);
      }
      return res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit', shell: false });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`)),
    );
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

async function uploadToStorage(pathname, localFile, contentType) {
  const { signedUrl, publicUrl } = await api('/api/worker/upload-token', {
    method: 'POST',
    body: JSON.stringify({ pathname, contentType }),
  });
  const buf = fs.readFileSync(localFile);
  const res = await fetch(signedUrl, {
    method: 'PUT',
    headers: {
      'content-type': contentType,
      'cache-control': 'max-age=31536000',
      'x-upsert': 'true',
    },
    body: buf,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Storage upload failed (${res.status}): ${errText}`);
  }
  return publicUrl;
}

async function report(id, patch) {
  const isFinal =
    patch.status === 'ready' || patch.status === 'failed' || patch.status === 'cancelled';
  try {
    const res = await api(
      '/api/worker/progress',
      {
        method: 'POST',
        body: JSON.stringify({ id, workerHostname: HOSTNAME, ...patch }),
      },
      isFinal ? 5 : 2,
    );
    return Boolean(res?.cancelRequested);
  } catch (err) {
    if (isFinal) throw err;
    console.warn(`[worker] non-fatal progress update warning (${patch.status}):`, err.message);
    return false;
  }
}

async function abortIfCancelled(jobId, cancelled, timings, jobStart) {
  if (!cancelled) return false;
  await report(jobId, {
    status: 'cancelled',
    progress: 100,
    timings,
    totalRenderMs: Date.now() - jobStart,
    stepLabel: 'Render cancelled by user.',
  });
  console.log(`[worker] Job ${jobId} cancelled cleanly.`);
  return true;
}

async function processJob(job) {
  const projName = `web-${job.id}`;
  const projDir = path.join(WORK_DIR, projName);
  const styleExample = path.join(REPO_ROOT, 'styles', job.style, 'example');
  const jobStart = Date.now();
  const timings = {};

  try {
    // Stage 1: Script & Shot generation
    let t0 = Date.now();
    if (fs.existsSync(projDir)) fs.rmSync(projDir, { recursive: true, force: true });
    copyDir(styleExample, projDir);
    fs.mkdirSync(path.join(projDir, 'renders'), { recursive: true });
    fs.mkdirSync(path.join(projDir, 'review'), { recursive: true });
    for (const stale of ['narration.wav', 'mix.wav']) {
      const f = path.join(projDir, 'data', stale);
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const script = buildScript(job);
    if (job.sourceUrl) {
      script.sources = [`Source URL: ${job.sourceUrl}`, ...(script.sources || [])];
    }
    const scriptPath = path.join(projDir, 'script.json');
    fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2));
    fs.writeFileSync(path.join(projDir, 'src', 'shots.js'), buildShotsCode(job, script));
    timings.script = Date.now() - t0;

    // Stage 2: Voice synthesis (Kokoro TTS)
    let cancelled = await report(job.id, {
      status: 'voicing',
      progress: 22,
      title: script.title,
      timings,
      stepLabel: 'Generating local Kokoro voiceover...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    await run(PYTHON, [path.join(REPO_ROOT, 'scripts', 'voice.py'), projDir], REPO_ROOT);
    timings.voice = Date.now() - t0;

    // Stage 3: Word-level timings (Whisper)
    cancelled = await report(job.id, {
      status: 'voicing',
      progress: 38,
      timings,
      stepLabel: 'Extracting word-level timings with Whisper...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    await run(PYTHON, [path.join(REPO_ROOT, 'scripts', 'words.py'), projDir], REPO_ROOT);
    timings.words = Date.now() - t0;

    // Stage 4: Scene check & audio mix
    cancelled = await report(job.id, {
      status: 'rendering',
      progress: 50,
      timings,
      stepLabel: 'Checking scenes & mixing voice + music + SFX...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    await run('node', ['tools/capture.mjs', 'check'], projDir);
    await run('node', ['tools/capture.mjs', 'cues'], projDir);
    await run(PYTHON, ['tools/mix.py', '.'], projDir);
    timings.mix = Date.now() - t0;

    // Stage 5: Frame capture & MP4 encode
    cancelled = await report(job.id, {
      status: 'rendering',
      progress: 64,
      timings,
      stepLabel: 'Rendering animated frames with Chrome & FFmpeg...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    const outMp4 = path.join(projDir, 'renders', `${projName}.mp4`);
    await run('node', ['tools/capture.mjs', 'video', outMp4], projDir);

    const coverDir = path.join(projDir, 'review', 'cover');
    await run('node', ['tools/capture.mjs', 'frames', 'review/cover', '1.2'], projDir);
    const coverFiles = fs.existsSync(coverDir)
      ? fs.readdirSync(coverDir).filter((f) => f.endsWith('.jpg'))
      : [];
    timings.render = Date.now() - t0;

    // Stage 6: Automated Video QA Gate + Contact Sheet
    cancelled = await report(job.id, {
      status: 'qa',
      progress: 82,
      timings,
      stepLabel: 'Running FFmpeg QA checks (LUFS, clipping, blank/freeze frames)...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    const contactSheetPath = path.join(projDir, 'review', 'contact-sheet.jpg');
    let qaReport;
    let hasContactSheet = false;
    try {
      const qaResult = await runVideoQa(outMp4, { contactSheetPath, scriptPath });
      qaReport = qaResult.report;
      hasContactSheet = qaResult.contactSheetCreated;
    } catch (qaErr) {
      console.warn(`[worker] QA check warning for ${job.id}:`, qaErr.message);
    }
    timings.qa = Date.now() - t0;

    // Stage 7: Upload MP4, cover & QA contact sheet
    cancelled = await report(job.id, {
      status: 'uploading',
      progress: 92,
      timings,
      qa: qaReport,
      stepLabel: 'Uploading MP4 & QA contact sheet to storage...',
    });
    if (await abortIfCancelled(job.id, cancelled, timings, jobStart)) return;

    t0 = Date.now();
    const videoUrl = await uploadToStorage(`videos/${job.id}.mp4`, outMp4, 'video/mp4');
    let coverUrl;
    if (coverFiles.length) {
      coverUrl = await uploadToStorage(
        `covers/${job.id}.jpg`,
        path.join(coverDir, coverFiles[0]),
        'image/jpeg',
      );
    }
    if (hasContactSheet && qaReport) {
      const sheetUrl = await uploadToStorage(
        `qa/${job.id}-sheet.jpg`,
        contactSheetPath,
        'image/jpeg',
      );
      qaReport = { ...qaReport, contactSheetUrl: sheetUrl };
    }
    timings.upload = Date.now() - t0;

    const totalRenderMs = Date.now() - jobStart;
    await report(job.id, {
      status: 'ready',
      progress: 100,
      stepLabel: qaReport
        ? `Ready · QA Score ${qaReport.score}/100 (${qaReport.verdict.toUpperCase()})`
        : 'Video ready to watch & download!',
      videoUrl,
      coverUrl,
      qa: qaReport,
      timings,
      totalRenderMs,
    });
    console.log(
      `[worker] Job ${job.id} ready in ${(totalRenderMs / 1000).toFixed(1)}s` +
        (qaReport ? ` | QA ${qaReport.score}/100` : '') +
        ` -> ${videoUrl}`,
    );
  } catch (err) {
    console.error(`[worker] Job ${job.id} failed:`, err);
    await report(job.id, {
      status: 'failed',
      progress: 100,
      timings,
      totalRenderMs: Date.now() - jobStart,
      stepLabel: 'Render failed',
      error: err instanceof Error ? err.message : String(err),
    }).catch(() => {});
  }
}

async function heartbeat() {
  try {
    await api('/api/worker/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ hostname: HOSTNAME }),
    });
  } catch (err) {
    console.error('[worker] heartbeat error:', err.message);
  }
}

console.log(`[worker] Faceless Shorts PC Worker (${HOSTNAME}) polling ${APP_URL}`);
await heartbeat();
setInterval(heartbeat, 30_000);

while (true) {
  try {
    const query = encodeURIComponent(HOSTNAME);
    const { job } = await api(`/api/worker/next?hostname=${query}`);
    if (job) {
      console.log(
        `[worker] Claimed job ${job.id} (attempt ${job.attempts ?? 1}/${job.maxAttempts ?? 3}): "${job.topic}" (${job.style}, ${job.duration}s)`,
      );
      await processJob(job);
    }
  } catch (err) {
    console.error('[worker] poll error:', err.message);
  }
  await new Promise((r) => setTimeout(r, 12_000));
}
