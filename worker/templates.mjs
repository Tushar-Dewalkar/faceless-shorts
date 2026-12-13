// Topic-aware script & animated shot generator for all 6 Faceless Shorts styles.
// Scales narration length to requested duration (20s, 35s, 45s, 60s) and matches
// visual scenes, props, and wrapped titles to the specific topic & each narration line.
import { detectTheme, generateTopicLines, pickInsideOutScene } from './topic-scenes.mjs';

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
    const scenes = script.lines.map((l, i) => pickInsideOutScene(l.text, job.topic, i, script.lines.length));
    const scenesJson = JSON.stringify(scenes);

    return `import { ctx, C, W, H, TAU, clamp, lerp, seg, eo, eio, eob, rnd, rr, circle, ell, line, fillAll, bigText } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';

const BADGES = ${badgesJson};
const SCENES = ${scenesJson};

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

function drawSafeBadge(text, cx, y, sc) {
  if (sc <= 0) return;
  ctx.font = '900 54px Inter';
  let sz = 54;
  while (ctx.measureText(text).width > 780 && sz > 34) {
    sz -= 4;
    ctx.font = \`900 \${sz}px Inter\`;
  }
  K.pill(text, cx, y, sz, C.ink, C.white, sc);
}

function drawBedroom(lt, t) {
  fillAll('#E9E4DA');
  ctx.fillStyle = '#D5CBB8'; ctx.fillRect(-300, 1500, W + 600, 700);
  // Night window with stars & crescent moon
  rr(110, 260, 320, 380, 22); ctx.fillStyle = C.white; ctx.fill();
  rr(130, 280, 280, 340, 12); ctx.fillStyle = C.navy; ctx.fill();
  circle(230, 380, 38, C.yellow); circle(248, 372, 34, C.navy);
  for (let i = 0; i < 6; i++) circle(160 + rnd(i + 1) * 220, 310 + rnd(i + 8) * 240, 3.5, C.white);
  // Cozy bed & big pillow
  rr(120, 1080, 840, 280, 26); ctx.fillStyle = '#8C5E3C'; ctx.fill();
  rr(150, 930, 300, 170, 56); ctx.fillStyle = C.white; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = '#D5CFC3'; ctx.stroke();
  rr(420, 980, 520, 180, 36); ctx.fillStyle = C.shirt; ctx.fill();
  // Floating dust/oil spots pulsing on pillow
  for (let i = 0; i < 5; i++) {
    const px = 210 + i * 44, py = 995 + Math.sin(t * 2 + i) * 14;
    circle(px, py, 10 + Math.sin(t * 4 + i) * 3, 'rgba(214, 40, 57, 0.45)');
  }
  K.man({ x: 740, y: 1120, s: 1.05, arm: K.ARM.mouth, mouth: 'o', eyes: 'wide', brow: 1 });
}

function drawMicrobes(lt, t) {
  fillAll(C.navy);
  // Fabric weave threads under zoom lens
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.14)'; ctx.lineWidth = 22;
  for (let x = -100; x <= W + 100; x += 140) line([[x, -100], [x, H + 100]], 'rgba(244,241,234,0.1)', 22);
  for (let y = -100; y <= H + 100; y += 140) line([[-100, y], [W + 100, y]], 'rgba(244,241,234,0.12)', 22);
  // Magnifying glass ring
  ctx.save(); ctx.beginPath(); ctx.arc(540, 960, 410, 0, TAU); ctx.fillStyle = '#152A44'; ctx.fill();
  ctx.lineWidth = 20; ctx.strokeStyle = C.cyan; ctx.stroke(); ctx.clip();
  for (let i = 0; i < 12; i++) {
    const bx = 250 + rnd(i * 3) * 580 + Math.sin(t * 2.2 + i) * 34;
    const by = 640 + rnd(i * 7) * 620 + Math.cos(t * 1.9 + i * 2) * 34;
    const r = 24 + rnd(i + 11) * 26;
    ell(bx, by, r * 1.25, r * 0.9, i % 3 === 0 ? C.red : C.pink, Math.sin(t + i) * 0.5);
    circle(bx - r * 0.3, by - r * 0.15, 5, C.white);
    circle(bx + r * 0.3, by - r * 0.15, 5, C.white);
  }
  ctx.restore();
  K.warning(840, 620, 0.55 * eob(seg(lt, 0.1, 0.45)));
}

function drawWash(lt, t) {
  fillAll('#DFF5FC');
  // Sparkling clean circle + bubbles
  circle(540, 940, 320, C.white);
  ctx.lineWidth = 14; ctx.strokeStyle = C.cyan; ctx.stroke();
  for (let i = 0; i < 14; i++) {
    const ph = (t * 0.45 + rnd(i)) % 1;
    const x = 160 + rnd(i * 5) * 760 + Math.sin(t * 3 + i) * 22;
    const y = 1380 - ph * 920;
    circle(x, y, 16 + rnd(i + 2) * 24, 'rgba(79, 209, 232, 0.38)');
    circle(x - 5, y - 5, 5, C.white);
  }
  // Big green/cyan check mark
  circle(540, 940, 140, '#2FA86B');
  line([[470, 945], [520, 995], [625, 885]], C.white, 26);
  K.burst(540, 940, 2.2, Math.abs(Math.sin(lt * 3)));
}

function drawYawn(lt, t) {
  K.room();
  const stretch = Math.abs(Math.sin(lt * 2.2));
  const arm = K.armPose(K.ARM.down, K.ARM.wave, eo(seg(lt, 0.1, 0.6)));
  K.man({ x: 540, y: 1180, s: 1.55, arm, mouth: 'o', eyes: stretch > 0.4 ? 'closed' : 'wide', brow: stretch });
  K.shockLines(540, 560, 165, stretch);
  // Cool air stream going into mouth
  for (let i = 0; i < 4; i++) {
    const u = (lt * 0.9 + i * 0.25) % 1;
    circle(lerp(820, 540, u), 780 + Math.sin(u * 6 + i) * 20, 14 * (1 - u * 0.4), C.cyan);
  }
}

function drawLungsXray(lt, t) {
  K.xray(t);
  const breath = 0.5 + 0.5 * Math.sin(lt * 3.2);
  K.man({ x: 540, y: 1140, s: 1.5, xray: true, mouth: 'o', eyes: 'wide', brow: breath });
  // Dark chest mask + glowing expanding lungs overlay over torso
  ctx.save(); ctx.translate(540, 1070);
  rr(-185, -165, 370, 325, 42); ctx.fillStyle = C.xnavy; ctx.fill();
  const sc = 1 + breath * 0.12;
  ctx.scale(sc, sc);
  for (const sd of [-1, 1]) {
    ell(sd * 92, -10, 76, 114, 'rgba(79, 209, 232, 0.32)', sd * 0.14);
    ctx.strokeStyle = C.cyan; ctx.lineWidth = 8; ctx.stroke();
  }
  line([[0, -170], [0, -55]], C.cyan, 16);
  line([[0, -55], [-70, -10]], C.cyan, 12);
  line([[0, -55], [70, -10]], C.cyan, 12);
  ctx.restore();
}

function drawBrain(lt, t) {
  K.xray(t);
  // Stylized brain folds + neural sparks + warm temperature bar
  ctx.save(); ctx.translate(540, 900);
  const pulse = 1 + 0.04 * Math.sin(lt * 6);
  ctx.scale(pulse, pulse);
  ell(-95, -20, 160, 195, C.pink, -0.15);
  ell(95, -20, 160, 195, C.pinkDark, 0.15);
  ell(0, -40, 210, 155, C.pink);
  ctx.strokeStyle = C.pinkLight; ctx.lineWidth = 14; ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2] of [[-120, -60, -20, -20], [120, -60, 20, -20], [-90, 50, -10, 80], [90, 50, 10, 80]]) {
    line([[x1, y1], [x2, y2]], C.pinkLight, 14);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t * 1.4;
    circle(Math.cos(a) * 145, Math.sin(a) * 100 - 20, 14 + Math.sin(t * 7 + i) * 5, i % 2 ? C.yellow : C.cyan);
  }
  ctx.restore();
  // Thermometer / Energy meter
  rr(880, 620, 44, 480, 22); ctx.fillStyle = C.white; ctx.fill();
  const hFill = 180 + Math.abs(Math.sin(lt * 2.5)) * 220;
  rr(888, 1090 - hFill, 28, hFill, 14); ctx.fillStyle = C.red; ctx.fill();
  circle(902, 1105, 42, C.red);
}

function drawHeart(lt, t) {
  fillAll(C.navy);
  // ECG grid + animated pulse wave
  ctx.strokeStyle = 'rgba(79, 209, 232, 0.12)'; ctx.lineWidth = 2;
  for (let y = 500; y <= 1400; y += 80) line([[0, y], [W, y]], 'rgba(79, 209, 232, 0.1)', 2);
  ctx.beginPath();
  for (let x = 0; x <= W; x += 12) {
    const u = ((x / W) * 3 - t * 1.2) % 1;
    const spike = Math.abs(u - 0.5) < 0.06 ? -210 * Math.cos(((u - 0.5) / 0.06) * Math.PI) : 0;
    const y = 1140 + spike;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.strokeStyle = C.cyan; ctx.lineWidth = 10; ctx.stroke();
  const beat = Math.pow(Math.abs(Math.sin(lt * 4.5)), 4);
  K.heart(540, 770, 2.3, beat);
}

function drawScreenNight(lt, t) {
  fillAll(C.navy);
  // Glowing blue phone screen in dark room
  rr(370, 560, 340, 590, 44); ctx.fillStyle = '#1E293B'; ctx.fill();
  ctx.lineWidth = 10; ctx.strokeStyle = '#64748B'; ctx.stroke();
  rr(394, 600, 292, 500, 24); ctx.fillStyle = C.cyan; ctx.fill();
  // Blue light glow aura
  circle(540, 840, 280 + Math.sin(t * 4) * 18, 'rgba(79, 209, 232, 0.18)');
  K.man({ x: 540, y: 1220, s: 1.05, arm: K.ARM.mouth, mouth: 'flat', eyes: 'wide', look: 0 });
}

function drawEyeZoom(lt, t) {
  fillAll('#EAF4F8');
  // Giant eye opening & blinking smoothly
  const blink = (lt % 2.4) < 0.14 ? 0.15 : 1;
  ctx.save(); ctx.translate(540, 920);
  ell(0, 0, 360, 190 * blink, C.white);
  ctx.lineWidth = 14; ctx.strokeStyle = C.ink; ctx.stroke();
  if (blink > 0.3) {
    circle(Math.sin(t * 1.5) * 45, 0, 125, C.shirt);
    circle(Math.sin(t * 1.5) * 45, 0, 60 + Math.sin(t * 3) * 10, C.ink);
    circle(Math.sin(t * 1.5) * 45 + 32, -32, 24, C.white);
  }
  ctx.restore();
}

function drawClockCal(lt, t) {
  fillAll(C.bg);
  K.calendar(340, 900, 0.62, String(Math.min(7, 1 + Math.floor(lt * 2))), 'DAYS', -0.06);
  K.stopwatch(760, 900, 0.72, lt * 3.5);
  K.arrow(540, 620, 260, 0, 1);
}

function drawSpace(lt, t) {
  fillAll('#070B19');
  for (let i = 0; i < 36; i++) {
    circle(rnd(i * 3) * W, 240 + rnd(i * 9) * 1350, 2 + rnd(i) * 4, C.white);
  }
  // Glowing planet / black hole accretion disk
  ell(540, 920, 360, 110, 'rgba(255, 212, 59, 0.25)', -0.2);
  circle(540, 920, 165, C.ink);
  ctx.lineWidth = 14; ctx.strokeStyle = C.yellow; ctx.stroke();
  circle(540 + Math.cos(t * 1.8) * 290, 920 + Math.sin(t * 1.8) * 90, 34, C.cyan);
}

function drawMoney(lt, t) {
  fillAll('#EEF5EC');
  // Ascending coins & trend arrow
  for (let col = 0; col < 4; col++) {
    const x = 250 + col * 190, stacks = 3 + col * 2;
    for (let s = 0; s < stacks; s++) {
      const y = 1260 - s * 46;
      ell(x, y, 72, 26, '#E2A61D');
      ell(x, y - 8, 72, 24, C.yellow);
    }
  }
  line([[180, 1080], [420, 940], [620, 860], [880, 620]], '#1F8E54', 24);
  circle(880, 620, 24, '#1F8E54');
}

function drawMythFact(lt, t) {
  fillAll(C.bg);
  rr(110, 560, 860, 310, 34); ctx.fillStyle = '#FCE8EA'; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = C.red; ctx.stroke();
  bigText('MYTH', 330, 715, 76, C.red, 0, 1);
  K.redX(760, 715, 0.38, 1);

  rr(110, 940, 860, 310, 34); ctx.fillStyle = '#E3F8FA'; ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = C.cyan; ctx.stroke();
  bigText('FACT', 330, 1095, 76, C.navy, 0, 1);
  circle(760, 1095, 86, '#2FA86B');
  line([[715, 1100], [750, 1135], [815, 1060]], C.white, 20);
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
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, kind === 'stomach_acid' || kind === 'bedroom' ? 940 : 900],
      zoom: i % 2 ? 0.12 : 0.07,
      note: badge,
      draw(lt, d, t) {
        if (kind === 'bedroom') drawBedroom(lt, t);
        else if (kind === 'microbes') drawMicrobes(lt, t);
        else if (kind === 'wash') drawWash(lt, t);
        else if (kind === 'yawn') drawYawn(lt, t);
        else if (kind === 'lungs_xray') drawLungsXray(lt, t);
        else if (kind === 'brain') drawBrain(lt, t);
        else if (kind === 'heart') drawHeart(lt, t);
        else if (kind === 'screen_night') drawScreenNight(lt, t);
        else if (kind === 'eye_zoom') drawEyeZoom(lt, t);
        else if (kind === 'clock_cal') drawClockCal(lt, t);
        else if (kind === 'space') drawSpace(lt, t);
        else if (kind === 'money') drawMoney(lt, t);
        else if (kind === 'myth_fact') drawMythFact(lt, t);
        else if (kind === 'food_xray') {
          K.xray(t);
          const pos = K.foodAt(eio(seg(lt, 0.1, Math.max(0.4, d - 0.2))));
          K.man({ x: 540, y: 1120, s: 1.5, xray: true, mouth: 'o', eyes: 'wide', brow: 1, inside: [pos[0], pos[1], lt * 2], pulse: Math.abs(Math.sin(lt * 5)) * 0.4 });
        } else if (kind === 'stomach_acid') {
          K.insideStomach(t, 1);
          K.chomper(380 + Math.sin(lt * 3) * 60, 860, 82, 0.35 + Math.abs(Math.sin(lt * 9)) * 0.45, false);
          K.chomper(700 - Math.sin(lt * 3) * 60, 960, 74, 0.35 + Math.abs(Math.cos(lt * 9)) * 0.45, true);
        } else {
          K.room();
          const arm = K.armPose(K.ARM.down, i === 0 ? K.ARM.point : i === BADGES.length - 1 ? K.ARM.wave : K.ARM.hip, eo(seg(lt, 0.1, 0.55)));
          K.man({ x: 540, y: 1180, s: 1.55, arm, mouth: moods[i % moods.length], eyes: eyes[i % eyes.length], brow: i % 2 });
        }

        if (i === 0) {
          drawWrappedTitle(${titleJson}, 540, 290, 900, 58, C.yellow, eob(seg(lt, 0.05, 0.35)));
        } else {
          drawSafeBadge(badge, 540, 310, eob(seg(lt, 0.06, 0.32)));
        }
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.12, i === BADGES.length - 1 ? 'sparkle' : kind === 'microbes' || kind === 'myth_fact' ? 'thud' : i % 2 ? 'pop' : 'plop', { gain: 0.65 });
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
