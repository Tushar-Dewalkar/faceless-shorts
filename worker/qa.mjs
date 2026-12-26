import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function runCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function parseFps(raw) {
  if (!raw || typeof raw !== 'string') return 0;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    return den > 0 ? Math.round((num / den) * 100) / 100 : 0;
  }
  const val = Number(raw);
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
}

function sumDurations(matches) {
  let total = 0;
  for (const m of matches) {
    const v = Number(m[1]);
    if (Number.isFinite(v) && v > 0) total += v;
  }
  return Math.round(total * 100) / 100;
}

function computeScriptStats(scriptData, durationSec) {
  if (!scriptData || !Array.isArray(scriptData.lines) || !scriptData.lines.length) {
    return { wordsPerSec: null, maxCaptionWords: null };
  }
  const totalWords = scriptData.lines
    .map((l) => String(l.text || '').trim().split(/\s+/).filter(Boolean).length)
    .reduce((a, b) => a + b, 0);
  const wordsPerSec =
    durationSec > 0 ? Math.round((totalWords / durationSec) * 100) / 100 : null;

  let maxCaptionWords = 0;
  for (const line of scriptData.lines) {
    const caps = String(line.caps || '');
    for (const seg of caps.split('|')) {
      const wc = seg
        .replace(/\*/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
      if (wc > maxCaptionWords) maxCaptionWords = wc;
    }
  }
  return {
    wordsPerSec,
    maxCaptionWords: maxCaptionWords > 0 ? maxCaptionWords : null,
  };
}

/**
 * Generates a 4x2 contact-sheet JPG sampling frames evenly across the video.
 */
export async function generateContactSheet(videoPath, outPath) {
  const probe = await runCapture('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    videoPath,
  ]);
  const duration = Math.max(0.5, Number(probe.stdout.trim()) || 1);
  const fps = 8 / duration;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const res = await runCapture('ffmpeg', [
    '-y',
    '-loglevel', 'error',
    '-i', videoPath,
    '-vf', `fps=${fps.toFixed(4)},scale=270:480:force_original_aspect_ratio=decrease,pad=270:480:(ow-iw)/2:(oh-ih)/2:color=#0b0f19,tile=4x2`,
    '-frames:v', '1',
    '-q:v', '3',
    outPath,
  ]);
  return res.code === 0 && fs.existsSync(outPath);
}

/**
 * Runs objective technical + social-readiness QA checks on a rendered MP4.
 * Returns a structured QaReport matching webapp/src/lib/types.ts.
 */
export async function runVideoQa(videoPath, options = {}) {
  const { contactSheetPath, scriptPath } = options;
  if (!fs.existsSync(videoPath)) {
    throw new Error(`QA target video not found: ${videoPath}`);
  }
  const stat = fs.statSync(videoPath);

  const probeRes = await runCapture('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    videoPath,
  ]);
  if (probeRes.code !== 0) {
    throw new Error(`ffprobe failed: ${probeRes.stderr || 'unknown error'}`);
  }
  const meta = JSON.parse(probeRes.stdout || '{}');
  const streams = Array.isArray(meta.streams) ? meta.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');

  const durationSec = Math.round((Number(meta.format?.duration) || 0) * 100) / 100;
  const width = Number(vStream?.width) || 0;
  const height = Number(vStream?.height) || 0;
  const fps = parseFps(vStream?.avg_frame_rate || vStream?.r_frame_rate);
  const codec = String(vStream?.codec_name || 'unknown');
  const audioCodec = aStream ? String(aStream.codec_name || 'unknown') : undefined;

  // Analyze video black frames & frozen stretches
  const vAnalysis = await runCapture('ffmpeg', [
    '-hide_banner',
    '-nostats',
    '-i', videoPath,
    '-vf', 'blackdetect=d=0.4:pix_th=0.10,freezedetect=n=0.003:d=2.5',
    '-an',
    '-f', 'null',
    '-',
  ]);
  const blackMatches = Array.from(vAnalysis.stderr.matchAll(/black_duration:([0-9.]+)/g));
  const blackEvents = blackMatches.length;
  const freezeMatches = Array.from(vAnalysis.stderr.matchAll(/freeze_duration:\s*([0-9.]+)/g));
  const freezeEvents = freezeMatches.length;

  // Analyze audio integrated loudness, true peak & dead-air silence
  let loudnessLufs = null;
  let truePeakDb = null;
  let silenceSec = 0;

  if (aStream) {
    const aAnalysis = await runCapture('ffmpeg', [
      '-hide_banner',
      '-nostats',
      '-i', videoPath,
      '-af', 'silencedetect=noise=-42dB:d=1.2,ebur128=peak=true',
      '-vn',
      '-f', 'null',
      '-',
    ]);
    const silenceMatches = Array.from(aAnalysis.stderr.matchAll(/silence_duration:\s*([0-9.]+)/g));
    silenceSec = sumDurations(silenceMatches);

    const iMatches = Array.from(aAnalysis.stderr.matchAll(/\bI:\s*(-?[0-9.]+)\s*LUFS/g));
    if (iMatches.length) {
      loudnessLufs = Math.round(Number(iMatches[iMatches.length - 1][1]) * 10) / 10;
    }
    const peakMatches = Array.from(aAnalysis.stderr.matchAll(/\bPeak:\s*(-?[0-9.]+)\s*dBFS/g));
    if (peakMatches.length) {
      truePeakDb = Math.round(Number(peakMatches[peakMatches.length - 1][1]) * 10) / 10;
    }
  }

  let scriptData = null;
  if (scriptPath && fs.existsSync(scriptPath)) {
    try {
      scriptData = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
    } catch {
      scriptData = null;
    }
  }
  const { wordsPerSec, maxCaptionWords } = computeScriptStats(scriptData, durationSec);

  const checks = [];
  let penalty = 0;

  const pushCheck = (id, label, status, value, detail, weight) => {
    checks.push({ id, label, status, value, detail });
    if (status === 'warn') penalty += Math.round(weight * 0.5);
    if (status === 'fail') penalty += weight;
  };

  // 1. Resolution & 9:16 vertical aspect
  const ratio = height > 0 ? width / height : 0;
  const isVertical916 = ratio >= 0.54 && ratio <= 0.59;
  const isFullHd = width >= 1080 && height >= 1920;
  pushCheck(
    'format',
    'Vertical Format (9:16)',
    isVertical916 && isFullHd ? 'pass' : isVertical916 ? 'warn' : 'fail',
    `${width}x${height} (${codec})`,
    isVertical916 && isFullHd
      ? 'Full-HD 9:16 frame ready for Shorts, Reels & TikTok.'
      : isVertical916
        ? 'Correct 9:16 ratio but below 1080x1920.'
        : 'Aspect ratio does not match 9:16 vertical feeds.',
    20,
  );

  // 2. Duration & frame rate
  const fpsOk = fps >= 23.9;
  const durOk = durationSec >= 5 && durationSec <= 90;
  pushCheck(
    'duration_fps',
    'Duration & Frame Rate',
    fpsOk && durOk ? 'pass' : durOk ? 'warn' : 'fail',
    `${durationSec.toFixed(1)}s · ${fps} fps`,
    fpsOk && durOk
      ? 'Within short-form duration sweet spot and smooth frame rate.'
      : 'Check target length (5–90s) and frame rate (>=24 fps).',
    12,
  );

  // 3. Audio stream + loudness (target around -14 LUFS)
  if (!aStream) {
    pushCheck('loudness', 'Audio Loudness (LUFS)', 'fail', 'No audio', 'Video is missing an audio track.', 22);
    pushCheck('peak', 'Clipping / True Peak', 'fail', 'No audio', 'No audio stream available to inspect.', 10);
  } else {
    const lufsOk = loudnessLufs !== null && loudnessLufs >= -18 && loudnessLufs <= -10;
    const lufsWarn = loudnessLufs !== null && loudnessLufs >= -24 && loudnessLufs <= -8;
    pushCheck(
      'loudness',
      'Audio Loudness (LUFS)',
      lufsOk ? 'pass' : lufsWarn ? 'warn' : 'fail',
      loudnessLufs !== null ? `${loudnessLufs} LUFS` : 'Unknown',
      lufsOk
        ? 'Balanced for mobile playback (social target ≈ -14 LUFS).'
        : lufsWarn
          ? 'Slightly off ideal -14 LUFS mobile range.'
          : 'Audio is noticeably too quiet or too loud.',
      16,
    );

    const peakOk = truePeakDb !== null && truePeakDb <= -0.5;
    const peakWarn = truePeakDb !== null && truePeakDb <= 0.2;
    pushCheck(
      'peak',
      'Clipping / True Peak',
      peakOk ? 'pass' : peakWarn ? 'warn' : 'fail',
      truePeakDb !== null ? `${truePeakDb} dBFS` : 'Unknown',
      peakOk
        ? 'Clean headroom — no distortion on phone speakers.'
        : 'Peak approaches or exceeds 0 dBFS clipping threshold.',
      12,
    );
  }

  // 4. Dead-air silence
  const silenceOk = aStream && silenceSec <= 1.2;
  const silenceWarn = aStream && silenceSec <= 3.5;
  pushCheck(
    'silence',
    'Dead-Air Detection',
    silenceOk ? 'pass' : silenceWarn ? 'warn' : 'fail',
    `${silenceSec.toFixed(1)}s silent`,
    silenceOk
      ? 'Tight narration pacing with no awkward gaps.'
      : 'Detected extended silent segment(s) >1.2s.',
    14,
  );

  // 5. Black frames
  pushCheck(
    'black_frames',
    'Blank / Black Frames',
    blackEvents === 0 ? 'pass' : blackEvents <= 1 ? 'warn' : 'fail',
    `${blackEvents} event${blackEvents === 1 ? '' : 's'}`,
    blackEvents === 0
      ? 'No dropped or blank renders detected.'
      : 'Found dark/blank segment(s) >= 0.4s.',
    16,
  );

  // 6. Frozen stretches
  pushCheck(
    'freeze_frames',
    'Motion / Freeze Check',
    freezeEvents === 0 ? 'pass' : freezeEvents === 1 ? 'warn' : 'fail',
    `${freezeEvents} freeze${freezeEvents === 1 ? '' : 's'}`,
    freezeEvents === 0
      ? 'Visuals keep moving without stalled frames.'
      : 'Detected static stretch(es) >= 2.5s.',
    10,
  );

  // 7. Caption density & pacing (when script.json is supplied)
  if (maxCaptionWords !== null || wordsPerSec !== null) {
    const capOk = maxCaptionWords === null || maxCaptionWords <= 5;
    const paceOk = wordsPerSec === null || (wordsPerSec >= 1.6 && wordsPerSec <= 3.8);
    pushCheck(
      'captions_pacing',
      'Caption Safe-Zone & Pacing',
      capOk && paceOk ? 'pass' : 'warn',
      `${wordsPerSec ?? '—'} w/s · max ${maxCaptionWords ?? '—'} w/card`,
      capOk && paceOk
        ? 'Short caption cards keep mobile UI safe-zones clear.'
        : 'Long caption card (>5 words) or unusual narration pace.',
      8,
    );
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  const hasFail = checks.some((c) => c.status === 'fail');
  const verdict = hasFail || score < 60 ? 'fail' : score >= 82 ? 'pass' : 'warn';

  let contactSheetCreated = false;
  if (contactSheetPath) {
    contactSheetCreated = await generateContactSheet(videoPath, contactSheetPath);
  }

  return {
    report: {
      score,
      verdict,
      durationSec,
      width,
      height,
      fps,
      codec,
      audioCodec,
      sizeBytes: stat.size,
      loudnessLufs,
      truePeakDb,
      silenceSec,
      blackEvents,
      freezeEvents,
      wordsPerSec,
      maxCaptionWords,
      checks,
      checkedAt: Date.now(),
    },
    contactSheetCreated,
  };
}

// Allow standalone CLI execution: node worker/qa.mjs <video.mp4> [sheet.jpg] [script.json]
const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const [, , videoArg, sheetArg, scriptArg] = process.argv;
  if (!videoArg) {
    console.error('Usage: node worker/qa.mjs <video.mp4> [contact-sheet.jpg] [script.json]');
    process.exit(1);
  }
  runVideoQa(path.resolve(videoArg), {
    contactSheetPath: sheetArg ? path.resolve(sheetArg) : undefined,
    scriptPath: scriptArg ? path.resolve(scriptArg) : undefined,
  })
    .then(({ report, contactSheetCreated }) => {
      console.log(JSON.stringify({ ...report, contactSheetCreated }, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
