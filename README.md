# Faceless Shorts Studio — Autonomous URL-to-Video Engine

Turn any **article, SaaS changelog, docs page, or topic** into a narrated, word-synced **1080×1920 vertical video** with **\$0 in AI video API costs**.

Built as a production-shaped full-stack SaaS architecture: **Next.js 16 + React 19 + TypeScript** control plane, **PostgreSQL (`FOR UPDATE SKIP LOCKED`)** job queue, **Supabase Storage** signed uploads, a **local \$0 AI render worker** (Kokoro-82M TTS + Whisper word timings + headless Chrome 2D/3D + FFmpeg), and an **automated FFmpeg QA Gate** that scores every finished MP4 before delivery.

---

## Architecture

```mermaid
flowchart LR
  U["Browser / Mobile"] --> N["Next.js 16 App (Vercel)"]
  N -->|"Public"| S["Showcase + Interactive Script Previewer"]
  N -->|"SSRF-Guarded"| E["POST /api/extract-url"]
  N -->|"Atomic Queue"| DB[("Postgres (SKIP LOCKED)")]
  W["Local Render Worker (worker.mjs)"] -->|"Claim + Heartbeat"| DB
  W --> V["Kokoro-82M TTS + Whisper Word Sync"]
  V --> R["Headless Chrome (2D / Three.js) + FFmpeg"]
  R --> Q["FFmpeg QA Gate (worker/qa.mjs)"]
  Q -->|"MP4 + Cover + 4x2 Sheet"| ST["Supabase Storage"]
  Q -->|"Score + Stage Timings"| DB
```

---

## Key Engineering Features

### 1. Public Showcase & Interactive Script Previewer
- Unauthenticated visitors land directly on a live showcase (no passcode brick wall): aggregate telemetry, featured rendered MP4s, all 6 optimized style-preview sheets, architecture overview, and a **100% client-side URL-to-Script Beat Previewer** with SaaS changelog, tech blog, and EdTech presets.
- Studio operator routes (creating, extracting URLs, retrying, cancelling, featuring, deleting) remain protected by constant-time passcode auth (`APP_PASSCODE`).

### 2. SSRF-Guarded URL-to-Video Importer (`POST /api/extract-url`)
- Converts blogs, release notes, and documentation pages into duration-scaled narration beats (`20s / 35s / 45s / 60s`).
- Hardened against SSRF: allows only `http:`/`https:`, blocks credentials in URLs, resolves DNS and rejects loopback/private/link-local/CGNAT/IPv6-local addresses, re-validates every redirect hop (max 3), enforces an 8s timeout, 1.5 MB body cap, and strips scripts/nav/footer boilerplate.

### 3. Resilient Postgres Job Queue & Observability
- **Atomic claiming:** `claimNextJob()` uses PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED` inside a transaction so concurrent workers never double-render a job.
- **Automatic crash recovery:** `reclaimStaleJobs()` detects jobs stalled >15 min and re-queues up to `maxAttempts` (default 3) or marks failed with a clear timeout message.
- **Cancellation & Retry:** Safe `PATCH /api/jobs/[id]` actions (`retry`, `cancel`, `feature`, `unfeature`); worker checks `cancelRequested` between stages and aborts cleanly.
- **Per-stage telemetry:** Records wall-clock durations (`script`, `voice`, `words`, `mix`, `render`, `qa`, `upload`) plus Vercel Custom Metrics (`@vercel/functions` `metric()`).

### 4. Automated FFmpeg QA Gate (`worker/qa.mjs`)
Every rendered MP4 is analyzed before delivery and receives a **0–100 QA score** (`PASS` / `WARN` / `FAIL`) plus a generated **4×2 frame contact sheet**:

| Check | Method | Target |
| :--- | :--- | :--- |
| Vertical Format | `ffprobe` streams | `1080×1920` (9:16), H.264 |
| Duration & FPS | `ffprobe` format/avg rate | `5–90s`, `≥ 24 fps` |
| Audio Loudness | `ffmpeg ebur128` | `-18` to `-10 LUFS` (≈ `-14 LUFS` social target) |
| Clipping / True Peak | `ffmpeg ebur128=peak=true` | `≤ -0.5 dBFS` |
| Dead-Air Silence | `ffmpeg silencedetect` | `≤ 1.2s` silent gaps (`-42 dB`) |
| Blank / Black Frames | `ffmpeg blackdetect` | `0` black events (`≥ 0.4s`) |
| Frozen Stretches | `ffmpeg freezedetect` | `0` freezes (`≥ 2.5s`) |
| Captions & Pacing | `script.json` analyzer | `1.6–3.8 w/s`, `≤ 5 words/card` |

---

## 6 Built-In Render Styles

| Style | Engine | Best For |
| :--- | :--- | :--- |
| **Stick Story** | Canvas 2D | Step-by-step survival, tutorials & how-to guides |
| **Inside Out** | Canvas 2D | Clean x-ray explainers with bold captions |
| **Paper Atlas** | Canvas 2D | Cut-paper history, timelines & route maps |
| **Deep Dive 3D** | Three.js 3D | Science, body & technical product explainers |
| **Night File 3D** | Three.js 3D | Dark 3D mysteries, postmortems & case files |
| **Tall Tale 3D** | Three.js 3D | Stylized 2D characters in sunny 3D worlds |

---

## Layout

- `webapp/` — Next.js 16 + React 19 + TypeScript studio, public showcase, API routes, Postgres queue & telemetry
- `worker/` — Background polling worker (`worker.mjs`), FFmpeg QA engine (`qa.mjs`), QA test suite (`qa.test.mjs`), topic/scene generators (`templates.mjs`, `topic-scenes.mjs`)
- `scripts/` — Local Python/shell pipeline (`setup.sh`, `selftest.sh`, `new_video.sh`, `voice.py`, `words.py`, `estimate.py`)
- `styles/` — Style sheets, guides & complete runnable example projects for all 6 engines
- `docs/` — Project report documents

---

## Verification & Local Commands

### Run Automated QA Gate Tests
Uses `node:test` + synthetic FFmpeg fixtures (verifies a healthy `-14 LUFS` 1080×1920 clip passes with a generated 4×2 contact sheet, and a black/silent/wrong-aspect clip fails):
```bash
node --test worker/qa.test.mjs
```

### Run QA Standalone on Any MP4
```bash
node worker/qa.mjs path/to/video.mp4 path/to/contact-sheet.jpg path/to/script.json
```

### Build & Typecheck Web App
```bash
cd webapp
npm install
npx tsc --noEmit
npm run build
```

### Start Local Render Worker
Configure `worker/.env` (see `worker/.env.example`):
```bash
cd worker
node worker.mjs
# or on Windows PowerShell: .\start-worker.ps1
```

### Local Skill Pipeline (CLI / Claude Code)
Requires Node.js 22+, FFmpeg, Google Chrome, Python 3.10+ (~1 GB models on first run via Git Bash on Windows):
```bash
bash scripts/setup.sh
bash scripts/selftest.sh
```

---

## Security & Privacy Notes
- Public showcase (`GET /api/showcase`) returns **only** aggregate pipeline metrics, worker online state, and videos explicitly marked `isFeatured` by the operator.
- URL extraction (`POST /api/extract-url`) requires auth and validates resolved IPs + redirects to prevent SSRF.
- Worker endpoints require constant-time `x-worker-secret` verification; signed upload paths are restricted to `videos/`, `covers/`, and `qa/` without `..`.

## Licenses
Original code, styles, drawings, and audio are free to use. Inter font: SIL Open Font License 1.1. Downloaded on first run: Kokoro-82M (Apache-2.0) via `kokoro-onnx` (MIT), `faster-whisper` + Whisper `small.en` (MIT), NumPy, SciPy.
