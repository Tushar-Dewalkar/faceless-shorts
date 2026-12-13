import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`))));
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
  const isFinal = patch.status === 'ready' || patch.status === 'failed';
  try {
    await api(
      '/api/worker/progress',
      {
        method: 'POST',
        body: JSON.stringify({ id, ...patch }),
      },
      isFinal ? 5 : 2,
    );
  } catch (err) {
    if (isFinal) throw err;
    console.warn(`[worker] non-fatal progress update warning (${patch.status}):`, err.message);
  }
}

async function processJob(job) {
  const projName = `web-${job.id}`;
  const projDir = path.join(WORK_DIR, projName);
  const styleExample = path.join(REPO_ROOT, 'styles', job.style, 'example');

  try {
    if (fs.existsSync(projDir)) fs.rmSync(projDir, { recursive: true, force: true });
    copyDir(styleExample, projDir);
    fs.mkdirSync(path.join(projDir, 'renders'), { recursive: true });
    fs.mkdirSync(path.join(projDir, 'review'), { recursive: true });
    for (const stale of ['narration.wav', 'mix.wav']) {
      const f = path.join(projDir, 'data', stale);
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const script = buildScript(job);
    fs.writeFileSync(path.join(projDir, 'script.json'), JSON.stringify(script, null, 2));
    fs.writeFileSync(path.join(projDir, 'src', 'shots.js'), buildShotsCode(job, script));

    await report(job.id, {
      status: 'voicing',
      progress: 25,
      title: script.title,
      stepLabel: 'Generating Kokoro voiceover & Whisper timings...',
    });
    await run(PYTHON, [path.join(REPO_ROOT, 'scripts', 'voice.py'), projDir], REPO_ROOT);
    await run(PYTHON, [path.join(REPO_ROOT, 'scripts', 'words.py'), projDir], REPO_ROOT);

    await report(job.id, {
      status: 'rendering',
      progress: 50,
      stepLabel: 'Mixing audio & checking animation scenes...',
    });
    await run('node', ['tools/capture.mjs', 'check'], projDir);
    await run('node', ['tools/capture.mjs', 'cues'], projDir);
    await run(PYTHON, ['tools/mix.py', '.'], projDir);

    await report(job.id, {
      status: 'rendering',
      progress: 65,
      stepLabel: 'Rendering animated video frames with Chrome & FFmpeg...',
    });
    const outMp4 = path.join(projDir, 'renders', `${projName}.mp4`);
    await run('node', ['tools/capture.mjs', 'video', outMp4], projDir);

    const coverDir = path.join(projDir, 'review', 'cover');
    await run('node', ['tools/capture.mjs', 'frames', 'review/cover', '1.2'], projDir);
    const coverFiles = fs.existsSync(coverDir) ? fs.readdirSync(coverDir).filter((f) => f.endsWith('.jpg')) : [];

    await report(job.id, {
      status: 'uploading',
      progress: 90,
      stepLabel: 'Uploading MP4 to cloud storage for mobile download...',
    });
    const videoUrl = await uploadToStorage(`videos/${job.id}.mp4`, outMp4, 'video/mp4');
    let coverUrl;
    if (coverFiles.length) {
      coverUrl = await uploadToStorage(`covers/${job.id}.jpg`, path.join(coverDir, coverFiles[0]), 'image/jpeg');
    }

    await report(job.id, {
      status: 'ready',
      progress: 100,
      stepLabel: 'Video ready to watch & download!',
      videoUrl,
      coverUrl,
    });
    console.log(`[worker] Job ${job.id} ready -> ${videoUrl}`);
  } catch (err) {
    console.error(`[worker] Job ${job.id} failed:`, err);
    await report(job.id, {
      status: 'failed',
      progress: 100,
      stepLabel: 'Render failed',
      error: err instanceof Error ? err.message : String(err),
    }).catch(() => {});
  }
}

async function heartbeat() {
  try {
    await api('/api/worker/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ hostname: os.hostname() }),
    });
  } catch (err) {
    console.error('[worker] heartbeat error:', err.message);
  }
}

console.log(`[worker] Faceless Shorts PC Worker polling ${APP_URL}`);
await heartbeat();
setInterval(heartbeat, 30_000);

while (true) {
  try {
    const { job } = await api('/api/worker/next');
    if (job) {
      console.log(`[worker] Claimed job ${job.id}: "${job.topic}" (${job.style}, ${job.duration}s)`);
      await processJob(job);
    }
  } catch (err) {
    console.error('[worker] poll error:', err.message);
  }
  await new Promise((r) => setTimeout(r, 12_000));
}
