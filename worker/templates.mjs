// Topic-aware script & animated shot generator for all 6 Faceless Shorts styles.
// Scales narration length to requested duration (20s, 35s, 45s, 60s) and matches
// visual scenes, props, and wrapped titles to the specific topic & each narration line.
import { detectTheme, generateTopicLines, pickInsideOutScenes } from './topic-scenes.mjs';

function cleanSubject(topic) {
  let s = topic
    .trim()
    .replace(/^(what happens if|what if|why do we|why do people|why do|why does|how did|how does|the story of)\s+/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
  if (!s || /^(you|we|they|people)\b/i.test(s)) return 'this';
  return s;
}

function makeCaps(lineText, style) {
  const words = lineText.trim().split(/\s+/).filter(Boolean);
  if (style === 'tall-tale') {
    return words.join(' | ');
  }
  const chunks = [];
  for (let i = 0; i < words.length; ) {
    const take = words.length - i === 4 ? 2 : Math.min(3, words.length - i);
    const slice = words.slice(i, i + take);
    const bestIdx = slice.reduce(
      (best, w, idx) => (w.replace(/[^a-z0-9]/gi, '').length > slice[best].replace(/[^a-z0-9]/gi, '').length ? idx : best),
      0,
    );
    chunks.push(slice.map((w, idx) => (idx === bestIdx ? '*' + w : w)).join(' '));
    i += take;
  }
  return chunks.join(' | ');
}

function keyBadge(lineText, fallback) {
  const stop = new Set([
    'what', 'would', 'when', 'that', 'this', 'with', 'from', 'into', 'about', 'they', 'your',
    'just', 'then', 'step', 'first', 'most', 'people', 'really', 'happens', 'because', 'actually',
    'right', 'away', 'every', 'while', 'where', 'there', 'which', 'their', 'these', 'those',
  ]);
  const words = lineText
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()));
  const picked = words[words.length - 1] || words[0] || fallback;
  return picked.toUpperCase().slice(0, 12);
}

function splitPromptToLines(promptText) {
  const byNewline = promptText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byNewline.length >= 3) {
    return byNewline.slice(0, 20);
  }
  const byClause = promptText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+|,\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
  return byClause.slice(0, 20);
}

export function buildScript(job) {
  const rawTopic = job.topic.trim();
  const firstChunk = rawTopic.split(/\r?\n|(?<=[.!?])\s+/)[0].trim();
  const title = (firstChunk.length > 90 ? firstChunk.slice(0, 87) + '...' : firstChunk).replace(/\s+/g, ' ');

  let rawLines;
  if (job.customLines && job.customLines.trim()) {
    rawLines = job.customLines
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
  } else if (rawTopic.includes('\n') || rawTopic.length > 180) {
    rawLines = splitPromptToLines(rawTopic);
  } else {
    rawLines = generateTopicLines(rawTopic, job.duration);
  }

  const lines = rawLines.map((text, idx) => ({
    text,
    caps: makeCaps(text, job.style),
    ...(idx === rawLines.length - 1 ? { gap: 0.3 } : {}),
  }));

  const musicMap = {
    'stick-story': 'bed',
    'inside-out': 'bed',
    'paper-atlas': 'bed',
    'deep-dive': 'pulse',
    'night-file': 'tension',
    'tall-tale': 'bounce',
  };

  return {
    title,
    voice: job.voice || 'am_michael',
    speed: job.duration <= 20 ? 1.07 : 1.03,
    lead: 0.3,
    outro: 0.9,
    gap: 0.2,
    music: musicMap[job.style] || 'bed',
    sources: [`Generated via Faceless Shorts Studio (${detectTheme(rawTopic)}) for: ${title}`],
    lines,
  };
}

export function buildShotsCode(job, script) {
  const badges = script.lines.map((l, i) => keyBadge(l.text, `BEAT ${i + 1}`));
  const badgesJson = JSON.stringify(badges);
  const titleUpper = script.title.toUpperCase().slice(0, 72);
  const titleJson = JSON.stringify(titleUpper);
  const shortTitleJson = JSON.stringify(script.title.toUpperCase().slice(0, 26));
  const theme = detectTheme(`${job.topic} ${script.lines.map((l) => l.text).join(' ')}`);

  if (job.style === 'inside-out') {
    const scenes = pickInsideOutScenes(script.lines, job.topic);
    const scenesJson = JSON.stringify(scenes);
    const showGerms = theme === 'pillow_hygiene';
    const isSleepTheme = theme === 'sleep_brain';

    return `import { ctx, C, W, H, TAU, clamp, lerp, seg, eo, eio, eob, rnd, rr, circle, ell, line, fillAll, bigText } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';

const BADGES = ${badgesJson};
const SCENES = ${scenesJson};
const SHOW_GERMS = ${showGerms};
const IS_SLEEP = ${isSleepTheme};

function drawWrappedTitle(text, cx, cy, maxW, baseSize, fill, sc = 1) {
  if (sc <= 0) return;
  const words = text.split(/\\s+/).filter(Boolean);
  let size = baseSize;
  const wrapAt = (sz) => {
    ctx.font = \`900 \${sz}px Inter\`;
    const rows = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW || !cur) cur = test;
      else { rows.push(cur); cur = w; }
    }
    if (cur) rows.push(cur);
    return rows;
  };
  let rows = wrapAt(size);
  while (rows.length > 3 && size > 36) { size -= 4; rows = wrapAt(size); }
  const widest = Math.max(...rows.map((r) => ctx.measureText(r).width));
  if (widest > maxW) size = Math.max(34, Math.floor(size * (maxW / widest)));
  const lh = size * 1.18;
  const startY = cy - ((rows.length - 1) * lh) / 2;
  rows.forEach((row, idx) => bigText(row, cx, startY + idx * lh, size, fill, -0.015, sc));
}

function drawSafeBadge(text, cx, y, sc, tx, ty) {
  if (sc <= 0) return;
  ctx.font = '900 50px Inter';
  let sz = 50;
  while (ctx.measureText(text).width > 760 && sz > 32) {
    sz -= 4;
    ctx.font = \`900 \${sz}px Inter\`;
  }
  if (tx != null && ty != null) K.tag(text, cx, y, tx, ty, sz, sc);
  else K.pill(text, cx, y, sz, C.ink, C.white, sc);
}

function drawBedroom(lt, d, t) {
  fillAll('#E9E4DA');
  ctx.fillStyle = '#D5CBB8'; ctx.fillRect(-300, 1500, W + 600, 700);
  // Night window with stars & swaying crescent moon
  rr(110, 250, 320, 380, 22); ctx.fillStyle = C.white; ctx.fill();
  rr(130, 270, 280, 340, 12); ctx.fillStyle = C.navy; ctx.fill();
  const mx = 230 + Math.sin(t * 0.7) * 8;
  circle(mx, 370, 38, C.yellow); circle(mx + 18, 362, 34, C.navy);
  for (let i = 0; i < 6; i++) {
    const twinkle = 2.5 + 1.8 * Math.abs(Math.sin(t * 3 + i));
    circle(160 + rnd(i + 1) * 220, 300 + rnd(i + 8) * 240, twinkle, C.white);
  }
  // Bed slides in gently + alarm clock bounces on nightstand
  const enter = eob(seg(lt, 0, 0.45));
  const bedX = lerp(-180, 0, eo(seg(lt, 0, 0.38)));
  ctx.save(); ctx.translate(bedX, 0);
  rr(110, 1080, 820, 280, 26); ctx.fillStyle = '#8C5E3C'; ctx.fill();
  rr(140, 930, 300, 170, 56); ctx.fillStyle = C.white; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = '#D5CFC3'; ctx.stroke();
  rr(410, 980, 500, 180, 36); ctx.fillStyle = C.shirt; ctx.fill();
  if (SHOW_GERMS) {
    for (let i = 0; i < 6; i++) {
      const px = 200 + i * 38 + Math.sin(t * 3 + i) * 6, py = 995 + Math.cos(t * 4 + i) * 14;
      circle(px, py, 9 + Math.sin(t * 5 + i) * 4, 'rgba(214, 40, 57, 0.65)');
    }
  } else {
    // Pulsing bedside alarm clock + floating Zzz
    const shake = Math.sin(lt * 40) * 5 * Math.max(0, Math.sin(lt * 5));
    circle(220 + shake, 860, 74 * enter, C.red);
    circle(220 + shake, 860, 56 * enter, C.white);
    line([[220 + shake, 860], [220 + shake, 822]], C.ink, 7);
    line([[220 + shake, 860], [248 + shake, 872]], C.red, 7);
    for (let i = 0; i < 3; i++) {
      const ph = (lt * 0.6 + i * 0.33) % 1;
      ctx.globalAlpha = 1 - ph;
      bigText('Z', 300 + i * 38 + Math.sin(lt * 3 + i) * 12, 820 - ph * 190, 42 + i * 10, C.navy, -0.1, 1);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  const arm = K.armPose(K.ARM.down, K.ARM.mouth, eo(seg(lt, 0.15, 0.65)));
  const yawnBounce = IS_SLEEP && lt > 0.7 ? Math.sin(lt * 6) * 4 : 0;
  K.man({
    x: 730,
    y: 1120 + yawnBounce,
    s: 1.08,
    arm,
    mouth: lt < 0.35 ? 'flat' : 'o',
    eyes: lt > 1.2 && IS_SLEEP ? 'closed' : 'wide',
    brow: eo(seg(lt, 0.25, 0.6)),
    look: Math.sin(lt * 2.5) * 0.7,
  });
  if (lt > 0.4) K.shockLines(730, 720, 125, clamp((lt - 0.4) * 3));
}

function drawMicrobes(lt, d, t) {
  fillAll(C.navy);
  for (let x = -100; x <= W + 100; x += 140) line([[x, -100], [x, H + 100]], 'rgba(244,241,234,0.1)', 22);
  for (let y = -100; y <= H + 100; y += 140) line([[-100, y], [W + 100, y]], 'rgba(244,241,234,0.12)', 22);
  const lensX = lerp(-400, 540, eo(seg(lt, 0, 0.45)));
  const lensY = 920 + Math.sin(lt * 2) * 14;
  ctx.save(); ctx.beginPath(); ctx.arc(lensX, lensY, 390, 0, TAU); ctx.fillStyle = '#152A44'; ctx.fill();
  ctx.lineWidth = 22; ctx.strokeStyle = C.cyan; ctx.stroke(); ctx.clip();
  for (let i = 0; i < 14; i++) {
    const bx = lensX - 280 + rnd(i * 3) * 560 + Math.sin(t * 3.4 + i) * 48;
    const by = lensY - 280 + rnd(i * 7) * 560 + Math.cos(t * 2.9 + i * 2) * 48;
    const grow = lerp(0.5, 1.35, eo(seg(lt, 0.2, Math.max(0.8, d * 0.8))));
    const r = (22 + rnd(i + 11) * 24) * grow;
    ell(bx, by, r * 1.25, r * 0.9, i % 3 === 0 ? C.red : C.pink, Math.sin(t * 2 + i) * 0.6);
    circle(bx - r * 0.3, by - r * 0.15, 5, C.white);
    circle(bx + r * 0.3, by - r * 0.15, 5, C.white);
  }
  ctx.restore();
  K.warning(850, 580, 0.58 * eob(seg(lt, 0.35, 0.65)) * (1 + 0.06 * Math.sin(lt * 10)));
}

function drawWash(lt, d, t) {
  fillAll('#DFF5FC');
  const pop = eob(seg(lt, 0, 0.45));
  ctx.save(); ctx.translate(540, 900); ctx.rotate(lt * 0.4); ctx.scale(pop, pop);
  circle(0, 0, 310, C.white);
  ctx.lineWidth = 14; ctx.strokeStyle = C.cyan; ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    circle(Math.cos(a) * 240, Math.sin(a) * 240, 26, 'rgba(79,209,232,0.28)');
  }
  ctx.restore();
  for (let i = 0; i < 16; i++) {
    const ph = (t * 0.55 + rnd(i)) % 1;
    const x = 140 + rnd(i * 5) * 800 + Math.sin(t * 4 + i) * 28;
    const y = 1360 - ph * 960;
    circle(x, y, 16 + rnd(i + 2) * 24, 'rgba(79, 209, 232, 0.42)');
    circle(x - 5, y - 5, 5, C.white);
  }
  const ck = eob(seg(lt, 0.3, 0.7));
  ctx.save(); ctx.translate(540, 900); ctx.scale(ck, ck);
  circle(0, 0, 140, '#2FA86B');
  line([[-70, 5], [-20, 55], [85, -55]], C.white, 26);
  ctx.restore();
  K.burst(540, 900, 2.3, clamp(seg(lt, 0.35, 0.7) * Math.abs(Math.sin(lt * 4))));
}

function drawYawn(lt, d, t) {
  K.room();
  const stretch = eo(seg(lt, 0.1, 0.75)) * (0.7 + 0.3 * Math.sin(lt * 3));
  const arm = K.armPose(K.ARM.down, K.ARM.wave, eo(seg(lt, 0.08, 0.65)));
  const shake = lt > 0.45 ? Math.sin(lt * 20) * 5 : 0;
  K.man({ x: 540 + shake, y: 1180, s: 1.55, arm, mouth: lt < 0.25 ? 'flat' : 'o', eyes: stretch > 0.45 ? 'closed' : 'wide', brow: stretch });
  K.shockLines(540, 560, 170, clamp(stretch * 1.4));
  for (let i = 0; i < 5; i++) {
    const u = (lt * 1.1 + i * 0.2) % 1;
    circle(lerp(860, 540, u), 780 + Math.sin(u * 6 + i) * 26, 15 * (1 - u * 0.35), C.cyan);
  }
}

function drawLungsXray(lt, d, t) {
  K.xray(t);
  const breath = 0.5 + 0.5 * Math.sin(lt * 3.6);
  const zoomShift = lerp(0.92, 1.04, eo(seg(lt, 0, 0.6)));
  ctx.save(); ctx.translate(540, 1140); ctx.scale(zoomShift, zoomShift); ctx.translate(-540, -1140);
  K.man({ x: 540, y: 1140, s: 1.5, xray: true, mouth: 'o', eyes: 'wide', brow: breath });
  ctx.save(); ctx.translate(540, 1070);
  rr(-185, -165, 370, 325, 42); ctx.fillStyle = C.xnavy; ctx.fill();
  const sc = 1 + breath * 0.14;
  ctx.scale(sc, sc);
  for (const sd of [-1, 1]) {
    ell(sd * 92, -10, 76, 114, 'rgba(79, 209, 232, 0.34)', sd * 0.14);
    ctx.strokeStyle = C.cyan; ctx.lineWidth = 8; ctx.stroke();
  }
  line([[0, -170], [0, -55]], C.cyan, 16);
  line([[0, -55], [-70, -10]], C.cyan, 12);
  line([[0, -55], [70, -10]], C.cyan, 12);
  for (let i = 0; i < 4; i++) {
    const u = (lt * 1.3 + i * 0.25) % 1;
    circle(i % 2 ? -60 * u : 60 * u, lerp(-165, -10, u), 10, C.yellow);
  }
  ctx.restore();
  ctx.restore();
}

function drawBrain(lt, d, t) {
  K.xray(t);
  const pop = eob(seg(lt, 0, 0.45));
  const shake = lt > 0.6 ? Math.sin(lt * 55) * 6 * Math.max(0, 1 - (lt - 0.6) * 1.5) : 0;
  ctx.save(); ctx.translate(500 + shake, 880);
  const pulse = (1 + 0.05 * Math.sin(lt * 7)) * lerp(0.75, 1.06, pop);
  ctx.scale(pulse, pulse);
  ell(-95, -20, 160, 195, C.pink, -0.15);
  ell(95, -20, 160, 195, C.pinkDark, 0.15);
  ell(0, -40, 210, 155, C.pink);
  for (const [x1, y1, x2, y2] of [[-120, -60, -20, -20], [120, -60, 20, -20], [-90, 50, -10, 80], [90, 50, 10, 80]]) {
    line([[x1, y1], [x2, y2]], C.pinkLight, 14);
  }
  // Firing neural sparks jumping around synapses
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 2.2;
    const rad = 120 + Math.sin(lt * 6 + i) * 35;
    circle(Math.cos(a) * rad, Math.sin(a) * (rad * 0.72) - 20, 13 + Math.sin(t * 9 + i) * 6, i % 2 ? C.yellow : C.cyan);
  }
  ctx.restore();
  // Animated thermometer shooting smoothly upward
  const heat = eo(seg(lt, 0.15, Math.max(0.8, d * 0.75)));
  rr(860, 600, 46, 480, 23); ctx.fillStyle = C.white; ctx.fill();
  const hFill = 60 + heat * 360;
  rr(869, 1070 - hFill, 28, hFill, 14); ctx.fillStyle = C.red; ctx.fill();
  circle(883, 1085, 44, C.red);
  if (heat > 0.75) K.burst(883, 600, 1.2, (heat - 0.75) * 4);
}

function drawHeart(lt, d, t) {
  fillAll(C.navy);
  for (let y = 500; y <= 1360; y += 80) line([[0, y], [W, y]], 'rgba(79, 209, 232, 0.1)', 2);
  ctx.beginPath();
  const sweep = eo(seg(lt, 0, 0.7));
  const maxX = W * sweep;
  for (let x = 0; x <= maxX; x += 12) {
    const u = ((x / W) * 3 - t * 1.4) % 1;
    const spike = Math.abs(u - 0.5) < 0.06 ? -210 * Math.cos(((u - 0.5) / 0.06) * Math.PI) : 0;
    const y = 1120 + spike;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.strokeStyle = C.cyan; ctx.lineWidth = 10; ctx.stroke();
  const beat = Math.pow(Math.abs(Math.sin(lt * 5.2)), 4);
  // Expanding pulse ring
  const ringR = 140 + ((lt * 1.6) % 1) * 190;
  ctx.save(); ctx.globalAlpha = 1 - ((lt * 1.6) % 1);
  ctx.beginPath(); ctx.arc(540, 760, ringR, 0, TAU); ctx.strokeStyle = C.red; ctx.lineWidth = 8; ctx.stroke();
  ctx.restore();
  K.heart(540, 760, 2.3 * eob(seg(lt, 0, 0.35)), beat);
}

function drawScreenNight(lt, d, t) {
  fillAll(C.navy);
  const slideUp = lerp(500, 0, eo(seg(lt, 0, 0.45)));
  const aura = 250 + Math.sin(lt * 6) * 32;
  circle(540, 780 + slideUp, aura, 'rgba(79, 209, 232, 0.18)');
  circle(540, 780 + slideUp, aura * 0.7, 'rgba(79, 209, 232, 0.22)');
  rr(370, 500 + slideUp, 340, 560, 44); ctx.fillStyle = '#1E293B'; ctx.fill();
  ctx.lineWidth = 10; ctx.strokeStyle = '#64748B'; ctx.stroke();
  rr(394, 540 + slideUp, 292, 470, 24); ctx.fillStyle = C.cyan; ctx.fill();
  // Animated content lines scrolling on phone screen
  for (let i = 0; i < 4; i++) {
    const sy = 590 + slideUp + ((i * 110 - lt * 140) % 420 + 420) % 420;
    rr(424, sy, 232, 62, 16); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
  }
  const arm = K.armPose(K.ARM.down, K.ARM.mouth, eo(seg(lt, 0.2, 0.7)));
  K.man({ x: 540, y: 1220, s: 1.02, arm, mouth: lt > 0.6 ? 'o' : 'flat', eyes: 'wide', look: Math.sin(lt * 3) * 0.5 });
}

function drawEyeZoom(lt, d, t) {
  fillAll('#EAF4F8');
  const openAmt = eob(seg(lt, 0, 0.4));
  const blink = (lt > 0.7 && (lt % 1.9) < 0.14) ? 0.12 : 1;
  const lookX = Math.sin(lt * 2.4) * 70;
  ctx.save(); ctx.translate(540, 880); ctx.scale(openAmt, openAmt);
  ell(0, 0, 360, 190 * blink, C.white);
  ctx.lineWidth = 14; ctx.strokeStyle = C.ink; ctx.stroke();
  if (blink > 0.25) {
    circle(lookX, 0, 125, C.shirt);
    circle(lookX, 0, 62 + Math.sin(lt * 4) * 12, C.ink);
    circle(lookX + 34, -34, 24, C.white);
  }
  ctx.restore();
  // Blur/strain waves radiating at edges
  for (const sd of [-1, 1]) {
    const wave = Math.sin(lt * 8) * 12;
    K.shockLines(540 + sd * 390, 880 + wave, 40, eo(seg(lt, 0.4, 0.8)));
  }
}

function drawClockCal(lt, d, t) {
  fillAll(C.bg);
  const drop = eob(seg(lt, 0, 0.45));
  const shake = lt > 0.42 && lt < 0.7 ? Math.sin(lt * 80) * 14 * (1 - (lt - 0.42) / 0.28) : 0;
  ctx.save(); ctx.translate(shake, 0);
  const days = Math.min(7, 1 + Math.floor(lt * 3));
  K.calendar(340, lerp(-380, 890, drop), 0.62, String(days), 'DAYS', lerp(-0.22, -0.05, drop));
  const popWatch = eob(seg(lt, 0.2, 0.6));
  K.stopwatch(760, 890, 0.72 * popWatch, lt * 12);
  K.arrow(540, 600, 260, 0, eo(seg(lt, 0.35, 0.7)));
  ctx.restore();
}

function drawSpace(lt, d, t) {
  fillAll('#070B19');
  for (let i = 0; i < 38; i++) {
    const tw = 2 + rnd(i) * 4 + Math.sin(t * 5 + i) * 1.5;
    circle(rnd(i * 3) * W, 240 + rnd(i * 9) * 1350, Math.max(1, tw), C.white);
  }
  const pop = eob(seg(lt, 0, 0.5));
  ell(540, 890, 360 * pop, 110 * pop, 'rgba(255, 212, 59, 0.25)', -0.2);
  circle(540, 890, 165 * pop, C.ink);
  ctx.lineWidth = 14; ctx.strokeStyle = C.yellow; ctx.stroke();
  circle(540 + Math.cos(t * 2.4) * 290, 890 + Math.sin(t * 2.4) * 90, 36, C.cyan);
}

function drawMoney(lt, d, t) {
  fillAll('#EEF5EC');
  for (let col = 0; col < 4; col++) {
    const x = 250 + col * 190, maxS = 3 + col * 2;
    const grow = eo(seg(lt, col * 0.12, col * 0.12 + 0.5));
    const stacks = Math.max(1, Math.round(maxS * grow));
    for (let s = 0; s < stacks; s++) {
      const y = 1220 - s * 46;
      ell(x, y, 72, 26, '#E2A61D');
      ell(x, y - 8, 72, 24, C.yellow);
    }
  }
  const lineProg = eo(seg(lt, 0.3, 0.9));
  const endX = lerp(180, 880, lineProg), endY = lerp(1080, 620, lineProg);
  line([[180, 1080], [endX, endY]], '#1F8E54', 24);
  circle(endX, endY, 24, '#1F8E54');
}

function drawMythFact(lt, d, t) {
  fillAll(C.bg);
  const slam = Math.min(0.8, d * 0.45);
  const shake = lt > slam && lt < slam + 0.3 ? Math.sin(lt * 90) * 16 * (1 - (lt - slam) / 0.3) : 0;
  ctx.save(); ctx.translate(shake, 0);
  const leftSlide = lerp(-900, 0, eo(seg(lt, 0, 0.32)));
  rr(110 + leftSlide, 540, 860, 290, 34); ctx.fillStyle = '#FCE8EA'; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = C.red; ctx.stroke();
  bigText('MYTH', 330 + leftSlide, 685, 76, C.red, 0, 1);
  if (lt > slam) {
    const xp = seg(lt, slam, slam + 0.22);
    K.redX(760, 685, lerp(0.85, 0.38, eo(xp)), clamp(xp * 3));
  }
  const rightSlide = lerp(900, 0, eo(seg(lt, 0.25, 0.6)));
  rr(110 + rightSlide, 900, 860, 290, 34); ctx.fillStyle = '#E3F8FA'; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = C.cyan; ctx.stroke();
  bigText('FACT', 330 + rightSlide, 1045, 76, C.navy, 0, 1);
  if (lt > slam + 0.25) {
    const cp = eob(seg(lt, slam + 0.25, slam + 0.55));
    circle(760, 1045, 86 * cp, '#2FA86B');
    if (cp > 0.5) line([[715, 1050], [750, 1085], [815, 1010]], C.white, 20);
    K.burst(760, 1045, 1.5, clamp((lt - (slam + 0.25)) * 2));
  }
  ctx.restore();
}

export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const moods = ['smile', 'o', 'frown', 'o', 'grin'];
  const eyes = ['n', 'wide', 'n', 'wide', 'n'];

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const kind = SCENES[i] || 'hero_react';
    const isEnd = i === BADGES.length - 1;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, kind === 'stomach_acid' || kind === 'bedroom' ? 920 : 860],
      zoom: i % 2 ? 0.2 : 0.1,
      note: badge + ' (' + kind + ')',
      draw(lt, d, t) {
        if (kind === 'bedroom') drawBedroom(lt, d, t);
        else if (kind === 'microbes') drawMicrobes(lt, d, t);
        else if (kind === 'wash') drawWash(lt, d, t);
        else if (kind === 'yawn') drawYawn(lt, d, t);
        else if (kind === 'lungs_xray') drawLungsXray(lt, d, t);
        else if (kind === 'brain') drawBrain(lt, d, t);
        else if (kind === 'heart') drawHeart(lt, d, t);
        else if (kind === 'screen_night') drawScreenNight(lt, d, t);
        else if (kind === 'eye_zoom') drawEyeZoom(lt, d, t);
        else if (kind === 'clock_cal') drawClockCal(lt, d, t);
        else if (kind === 'space') drawSpace(lt, d, t);
        else if (kind === 'money') drawMoney(lt, d, t);
        else if (kind === 'myth_fact') drawMythFact(lt, d, t);
        else if (kind === 'food_xray') {
          K.xray(t);
          const pos = K.foodAt(eio(seg(lt, 0.1, Math.max(0.4, d - 0.2))));
          K.man({ x: 540, y: 1120, s: 1.5, xray: true, mouth: 'o', eyes: 'wide', brow: 1, inside: [pos[0], pos[1], lt * 2], pulse: Math.abs(Math.sin(lt * 5)) * 0.4 });
        } else if (kind === 'stomach_acid') {
          K.insideStomach(t, 1);
          K.chomper(380 + Math.sin(lt * 4) * 90, 860, 86, 0.35 + Math.abs(Math.sin(lt * 11)) * 0.45, false);
          K.chomper(700 - Math.sin(lt * 4) * 90, 960, 78, 0.35 + Math.abs(Math.cos(lt * 11)) * 0.45, true);
        } else {
          K.room();
          const targetPose = i === 0 ? K.ARM.point : isEnd ? K.ARM.wave : K.ARM.hip;
          const arm = K.armPose(K.ARM.down, targetPose, eo(seg(lt, 0.08, 0.55)));
          const bounce = isEnd ? Math.abs(Math.sin(lt * 5)) * 18 : 0;
          K.man({
            x: 540,
            y: 1180 - bounce,
            s: 1.55,
            arm,
            mouth: isEnd ? 'grin' : moods[i % moods.length],
            eyes: eyes[i % eyes.length],
            brow: i % 2,
            look: Math.sin(lt * 2.5) * 0.6,
          });
          if (isEnd) K.burst(780, 620, 1.5, clamp(seg(lt, 0.35, 0.75) * Math.abs(Math.sin(lt * 4))));
        }

        if (i === 0) {
          drawWrappedTitle(${titleJson}, 540, 290, 900, 58, C.yellow, eob(seg(lt, 0.05, 0.35)));
        } else {
          const targetY = (kind === 'brain' || kind === 'heart' || kind === 'eye_zoom' || kind === 'microbes' || kind === 'wash' || kind === 'space') ? 540 : null;
          drawSafeBadge(badge, 540, 310, eob(seg(lt, 0.06, 0.32)), targetY ? 540 : null, targetY);
        }
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.12, isEnd ? 'sparkle' : kind === 'microbes' || kind === 'myth_fact' || kind === 'clock_cal' ? 'thud' : i % 2 ? 'pop' : 'plop', { gain: 0.65 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  if (job.style === 'stick-story') {
    const props = script.lines.map((l) => {
      const s = l.text.toLowerCase();
      if (/\b(phone|battery|screen|scroll|signal|call)\b/.test(s)) return 'phone';
      if (/\b(dark|night|light|flash|power|blackout)\b/.test(s)) return 'flashlight';
      if (/\b(water|drink|wash|hydrat|thirst)\b/.test(s)) return 'bottle';
      if (/\b(myth|wrong|never|panic|avoid|danger|bacteria|germ)\b/.test(s)) return 'cross';
      if (/\b(pack|bag|gear|supply|shelter)\b/.test(s)) return 'backpack';
      return 'check';
    });
    const propsJson = JSON.stringify(props);

    return `import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';
const { P, GROUND } = K;

const BADGES = ${badgesJson};
const PROPS = ${propsJson};
export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const blink = (t) => ((t % 3.1) < 0.12 ? 1 : 0);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const last = i === BADGES.length - 1;
    const prop = PROPS[i] || 'check';
    const night = !last && (prop === 'flashlight' || i % 2 === 1);
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, 1040],
      zoom: 0.08,
      note: badge,
      draw(lt, d, t) {
        if (i % 3 === 1) K.kitchen({ night });
        else if (i % 3 === 2) K.hallway({ night });
        else K.livingRoom({ night, lampOn: !night });

        const moods = ['worried', 'scared', 'determined', 'worried', 'happy'];
        const mood = last ? 'happy' : moods[i % moods.length];
        const dir = i % 2 === 0 ? 1 : -1;
        K.person({
          glow: night,
          x: i % 2 === 0 ? 440 : 640,
          y: GROUND,
          h: 820,
          dir,
          mood,
          look: [dir * 0.6, -0.2],
          blink: blink(t),
          arms: last ? { L: [135, 20], R: [135, 20] } : { L: [-10, 16], R: [60 + Math.sin(lt * 4) * 20, 20] },
        });

        const px = i % 2 === 0 ? 790 : 290;
        if (prop === 'phone') K.phone(px, 840, 1.35, badge);
        else if (prop === 'flashlight') K.flashlight(px, 860, 1.25, true, dir > 0 ? -0.2 : 2.9);
        else if (prop === 'bottle') K.bottle(px, 880, 1.45);
        else if (prop === 'backpack') K.backpack(px, 920, 1.1);
        else if (prop === 'cross') K.cross(px, 760, eob(seg(lt, 0.15, 0.45)) * 1.1);
        else K.check(px, 760, eob(seg(lt, 0.2, 0.5)) * 1.2);

        if (i > 0 && !last && i <= 4) K.stepCard(i, badge, 540, 300, eob(seg(lt, 0.05, 0.3)));
        else K.counterPill(badge, 540, 300, eob(seg(lt, 0.05, 0.3)));
        if (i === 1) K.cinemaBars(0.55 * eo(seg(lt, 0.1, 0.4)));
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.08, last ? 'sparkle' : 'pop', { gain: 0.7 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  if (job.style === 'paper-atlas') {
    const roles = ['scholar', 'merchant', 'guard', 'sailor', 'king'];
    const rolesJson = JSON.stringify(roles);
    return `import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';
const { P, cut: cutPaper, P_rr } = K;

const BADGES = ${badgesJson};
const ROLES = ${rolesJson};
export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const sceneMode = i % 3;
    const role = ROLES[i % ROLES.length];
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, 960],
      zoom: 0.08,
      note: badge,
      draw(lt, d, t) {
        if (sceneMode === 0) {
          K.parchment(i + 1);
          K.map([[240, 1280], [520, 1020], [820, 740]], 0.25);
          K.dash([[260, 1240], [540, 1000], [800, 760]], eio(seg(lt, 0.15, 0.9)));
          K.compass(860, 1340, 1.0, lt * 0.6);
        } else if (sceneMode === 1) {
          K.harbor(t, lerp(360, 720, eio(seg(lt, 0, Math.max(0.5, d)))));
        } else {
          K.hall();
          K.figure({ x: lerp(420, 620, eio(seg(lt, 0, 1.4))), y: 1380, h: 560, role, dir: i % 2 ? -1 : 1, arm: Math.sin(lt * 3) * 18 });
          K.seal(860, 1220, eob(seg(lt, 0.25, 0.55)), badge[0] || 'A');
        }
        K.ribbon(badge, 540, 360, eob(seg(lt, 0.05, 0.35)), 92);
        K.slip(${shortTitleJson}, 540, 520, eob(seg(lt, 0.2, 0.45)), (i % 2 ? 1 : -1) * 0.03, 44);
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.1, 'pop', { gain: 0.65 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  if (job.style === 'deep-dive') {
    const useBio = theme === 'cardio_caffeine' || theme === 'digestion_water' || theme === 'yawn_breath' || theme === 'sleep_brain';
    return `import * as THREE from 'three';
import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import { camera } from './core/engine.js';
import { Human } from './core/human.js';
import * as SETS from './core/sets.js';
import { pill } from './core/look2d.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const BADGES = ${badgesJson};
const USE_BIO = ${useBio};
export function buildShots(E) {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const cam = camera(30);
  const K = SETS.kitchen(E), hero = new Human({}); hero.group.position.set(0.1, 0, -0.6); K.scene.add(hero.group);
  const X = SETS.xrayStage(E), xh = new Human({}), xmat = SETS.xrayMaterial(); xh.setBodyMaterial(xmat); const I = SETS.insides(); xh.spine.add(I.group); X.scene.add(xh.group);
  const VS = SETS.vessel(E);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const mode = USE_BIO ? (i % 3) : (i % 2);
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        if (mode === 0) {
          hero.pose({ head: [Math.sin(lt * 2) * 5, lerp(-8, 8, k), 0], lid: i === 0 ? -0.15 : 0.1 });
          const a = lerp(0.5, -0.25, k);
          cam.position.set(0.1 + Math.sin(a) * 2.0, 1.5, -0.6 + Math.cos(a) * 2.0);
          cam.lookAt(0.1, 1.35, -0.6);
          E.render(K.scene, cam, { aperture: 0.0025, maxblur: 0.009, bloom: 0.2, focus: 2.0 });
        } else if (mode === 1) {
          xh.pose({ head: [4, Math.sin(lt * 2) * 6, 0] });
          cam.position.set(lerp(0.5, -0.2, k), 1.48, lerp(1.6, 1.15, k));
          cam.lookAt(0, 1.32, 0);
          E.render(X.scene, cam, { aperture: 0.0015, bloom: 0.55, bloomThreshold: 0.4, vignette: 0.45, focus: 1.5 });
        } else {
          VS.update(t, -lt * 1.4, k * 0.6, k * 0.2);
          cam.position.set(Math.sin(lt) * 0.08, 0, -lt * 1.4);
          cam.lookAt(0.1, -0.05, -lt * 1.4 - 5);
          E.render(VS.scene, cam, { aperture: 0.005, maxblur: 0.012, bloom: 0.6, bloomThreshold: 0.5, focus: 3.2 });
        }
        blit();
        pill(badge, 540, 330, eob(seg(lt, 0.08, 0.35)), '#FFD43B', 'rgba(12,14,20,0.85)', 56);
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.1, 'pop', { gain: 0.6 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  if (job.style === 'night-file') {
    const isPlane = /\b(plane|flight|sky|pilot|cabin|airport)\b/i.test(job.topic);
    return `import * as THREE from 'three';
import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import { camera } from './core/engine.js';
import { Human } from './core/human.js';
import * as SETS from './core/sets3d.js';
import * as K from './core/kit.js';

const BADGES = ${badgesJson};
const IS_PLANE = ${isPlane};
export function buildShots(E) {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.1);
  const cam = camera(34);
  const A = IS_PLANE ? SETS.planeCabin() : SETS.corridor();
  const B = SETS.houseNight();
  const subj = new Human({ face: false }); subj.setAllMaterial(SETS.subjectMat());
  const subjB = new Human({ face: false }); subjB.setAllMaterial(SETS.subjectMat());
  A.scene.add(subj.group);
  B.scene.add(subjB.group);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const useHouse = !IS_PLANE && i % 2 === 1;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        if (useHouse) {
          subjB.group.position.set(lerp(-1.2, 0.2, k), 0, -2.5);
          subjB.walk(lt * 4.0, 0.6);
          cam.position.set(lerp(0.6, -0.3, k), 1.6, lerp(2.2, 0.8, k));
          cam.lookAt(0, 1.3, -4.5);
          E.render(B.scene, cam, { exposure: 1.25, bloom: 0.85, bloomThreshold: 0.55, vignette: 0.6, grain: 0.05, focus: 4.5, aperture: 0.0012 });
        } else {
          subj.group.position.set(0, 0, lerp(-6.5, -3.2, (i % 2 ? 1 - k : k)));
          subj.walk(lt * 4.5, 0.7);
          cam.position.set(lerp(0.35, -0.25, k), 1.5, lerp(0.8, -0.4, k));
          cam.lookAt(0, 1.15, -5.5);
          E.render(A.scene, cam, { exposure: 1.25, bloom: 0.85, bloomThreshold: 0.55, vignette: 0.6, grain: 0.05, focus: 4.5, aperture: 0.0012 });
        }
        blit();
        if (i === 0) K.dateStamp(${shortTitleJson}, badge, clamp(lt / 1.4), 80, 300);
        else {
          K.caseFile(540, 420, 0.9, 'FILE #' + (i + 1), 0, -0.02);
          K.dateStamp(badge, '', clamp(lt / 0.8), 260, 440);
        }
      },
    });
    cue(st, 'whoosh', { gain: 0.5 });
    cue(st + 0.15, 'tock', { gain: 0.5 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  // tall-tale
  const propNames = script.lines.map((l) => {
    const s = l.text.toLowerCase();
    if (/\b(bank|money|dollar|cash|rich|fee|debt|loan|budget)\b/.test(s)) return 'cash';
    if (/\b(book|rule|law|study|read|record)\b/.test(s)) return 'book';
    if (/\b(mail|letter|post|parcel|package)\b/.test(s)) return 'letters';
    if (/\b(news|rumor|paper|story)\b/.test(s)) return 'paper';
    if (/\b(ticket|plane|train|travel)\b/.test(s)) return 'ticket';
    return 'sign';
  });
  const propNamesJson = JSON.stringify(propNames);

  return `import * as THREE from 'three';
import { ctx, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import { camera } from './core/engine.js';
import * as WD from './core/world.js';
import { Toon, PROPS } from './core/toon.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, k) => a.clone().lerp(b, k);
const talk = (t) => 0.25 + 0.75 * Math.abs(Math.sin(t * 13));
const blink = (t) => ((t % 3.3) < 0.12 ? 1 : 0);

const BADGES = ${badgesJson};
const PROP_KINDS = ${propNamesJson};
export function buildShots(E) {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.06);
  const cam = camera(42);
  const ST = WD.mainStreet(E);
  const hero = new Toon({ body: '#3F6B8F', hat: 'beanie', hatCol: '#2B303A', neck: 'scarf', neckCol: '#D8823A', extra: ['glasses'] });
  ST.scene.add(hero.group);
  const IN = WD.interior(E, { wall: '#2F6B5A', motif: '#3B7D69', signText: ${shortTitleJson} });
  const inHero = new Toon({ body: '#3F6B8F', hat: 'beanie', hatCol: '#2B303A', neck: 'scarf', neckCol: '#D8823A', extra: ['glasses'] });
  const clerk = new Toon({ body: '#E58A6A', hat: 'boater', hatCol: '#E8C77A', neck: 'bowtie', neckCol: '#D8343F' });
  IN.scene.add(inHero.group, clerk.group);
  const MD = WD.meadow(E, { sunset: true });
  const mdHero = new Toon({ body: '#3F6B8F', hat: 'beanie', hatCol: '#2B303A', neck: 'scarf', neckCol: '#D8823A', extra: ['glasses'] });
  MD.scene.add(mdHero.group);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const mode = i % 3;
    const pk = PROP_KINDS[i] || 'sign';
    const propFn = pk === 'cash' ? PROPS.stack : pk === 'book' ? PROPS.book(badge.slice(0, 8), 1) : pk === 'letters' ? PROPS.letters : pk === 'paper' ? PROPS.paper(badge.slice(0, 8)) : pk === 'ticket' ? PROPS.ticket : PROPS.sign(badge.slice(0, 8), '#F2C230');
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        if (mode === 0) {
          ST.sun.key.target.position.set(-4.5, 0, -14);
          hero.at(-4.8, 0.18, -14);
          hero.set({ mood: i === BADGES.length - 1 ? 'laugh' : 'smug', armR: [110, -35], holdR: propFn, v: 's' + i, talk: talk(t), blink: blink(t) });
          cam.position.copy(mix(V3(-1.4, 2.2, -20), V3(-2.4, 1.7, -17.4), k));
          cam.lookAt(-4.8, 1.45, -14);
          [...ST.people, hero].forEach((p) => p.face(cam));
          E.render(ST.scene, cam, { bloom: 0.16, aperture: 0.001, maxblur: 0.007, focus: cam.position.distanceTo(V3(-4.8, 1.45, -14)) });
        } else if (mode === 1) {
          inHero.at(1.8, 0, -2.5); clerk.at(3.4, 0, -2.5);
          inHero.set({ mood: i % 4 === 1 ? 'shock' : 'happy', armR: [95, -45], holdR: propFn, v: 'b' + i, talk: talk(t) });
          clerk.set({ mood: 'smug', armL: [40, -50], armR: [80, -30], holdR: PROPS.bill, v: 'c' + i });
          cam.position.copy(mix(V3(-0.2, 1.85, 2.3), V3(0.25, 1.8, 1.7), k));
          cam.lookAt(2.6, 1.45, -2.5);
          [inHero, clerk].forEach((p) => p.face(cam));
          E.render(IN.scene, cam, { bloom: 0.26, aperture: 0.001, maxblur: 0.007, focus: cam.position.distanceTo(V3(2.6, 1.45, -2.5)) });
        } else {
          mdHero.at(0, 0, -4);
          mdHero.set({ mood: 'laugh', armR: [115, -30], holdR: propFn, v: 'm' + i, talk: talk(t), blink: blink(t) });
          cam.position.copy(mix(V3(-1.2, 1.8, 1.6), V3(0.8, 1.65, 0.2), k));
          cam.lookAt(0, 1.35, -4);
          mdHero.face(cam);
          E.render(MD.scene, cam, { bloom: 0.2, aperture: 0.001, maxblur: 0.006, focus: cam.position.distanceTo(V3(0, 1.35, -4)) });
        }
        blit();
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.15, i === BADGES.length - 1 ? 'sparkle' : 'pop', { gain: 0.7 });
  });
  return { shots: S, cues: CUES };
}
`;
}
