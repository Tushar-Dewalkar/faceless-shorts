// Built-in $0 script & animated shot template generator for all 6 Faceless Shorts styles.
// Scales narration length to requested duration (20s, 35s, 45s, 60s) and generates
// style-authentic shots.js files synced to voice.py / words.py timings.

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
  const stop = new Set(['what', 'would', 'when', 'that', 'this', 'with', 'from', 'into', 'about', 'they', 'your', 'just', 'then', 'step', 'first', 'most', 'people', 'really', 'happens', 'because', 'actually', 'right', 'away']);
  const words = lineText
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()));
  const picked = words[words.length - 1] || words[0] || fallback;
  return picked.toUpperCase().slice(0, 14);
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
  const title = (firstChunk.length > 100 ? firstChunk.slice(0, 97) + '...' : firstChunk).replace(/\s+/g, ' ');
  const subj = cleanSubject(firstChunk);
  const isQuestion = /\?$/.test(firstChunk) || /^(what|why|how)\b/i.test(firstChunk);
  const hook = isQuestion ? firstChunk.replace(/[?!.]*$/, '?') : `Here is what really happens with ${subj}.`;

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
    const body20 = [
      hook,
      `At first glance, ${subj} seems harmless enough,`,
      `but within seconds the chain reaction starts.`,
      `Your system reacts fast to stay in balance,`,
      `which is why knowing the truth changes everything.`,
    ];
    const body35 = [
      hook,
      `Most people think nothing really happens at first,`,
      `but behind the scenes, things move surprisingly fast.`,
      `Step one: the immediate trigger hits right away,`,
      `and forces a sudden shift you barely notice.`,
      `Step two: pressure and energy build up quickly,`,
      `pushing everything past its normal comfort zone.`,
      `Step three: your built-in safety switch kicks in,`,
      `proving how wild ${subj} actually is.`,
    ];
    const body45 = [
      hook,
      `Most people assume the answer is simple,`,
      `but what actually unfolds happens in clear stages.`,
      `First, the opening moment catches you off guard,`,
      `and sets a hidden chain reaction in motion.`,
      `Second, conditions shift faster than you expect,`,
      `forcing the whole system to adapt under pressure.`,
      `Most folks make the wrong move right here,`,
      `which only makes the problem twice as intense.`,
      `Instead, the smartest move is slowing down,`,
      `working with the physics instead of fighting it,`,
      `and walking away with the surprising win.`,
    ];
    const body60 = [
      hook,
      `It sounds unbelievable when you hear it out loud,`,
      `so let us rewind and look at how it really works.`,
      `At the very start, everything looks totally normal,`,
      `with zero warning of what comes next.`,
      `Step one: the first spark triggers a rapid response,`,
      `sending signals racing from top to bottom.`,
      `Step two: the buildup reaches a tipping point,`,
      `where one tiny detail changes the whole outcome.`,
      `Most people guess the opposite happens here,`,
      `because intuition tricks you under pressure.`,
      `Step three: the hidden safeguard takes over,`,
      `rerouting the force before things break down.`,
      `Step four: the dust settles and the pattern clicks,`,
      `turning a wild question into something you will never forget.`,
    ];

    rawLines =
      job.duration <= 20
        ? body20
        : job.duration <= 35
          ? body35
          : job.duration <= 45
            ? body45
            : body60;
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
    speed: job.duration <= 20 ? 1.08 : 1.04,
    lead: 0.3,
    outro: 0.9,
    gap: 0.2,
    music: musicMap[job.style] || 'bed',
    sources: [`Generated via Faceless Shorts Studio template for: ${title}`],
    lines,
  };
}

export function buildShotsCode(job, script) {
  const badges = script.lines.map((l, i) => keyBadge(l.text, `BEAT ${i + 1}`));
  const badgesJson = JSON.stringify(badges);
  const titleJson = JSON.stringify(script.title.toUpperCase().slice(0, 32));

  if (job.style === 'inside-out') {
    return `import { ctx, C, W, H, clamp, lerp, seg, eo, eio, eob, rnd, bigText } from './core/lib.js';
import { L, Wd, T } from './core/timing.js';
import * as K from './core/kit.js';

const BADGES = ${badgesJson};
export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const moods = ['smile', 'o', 'frown', 'o', 'smile'];
  const eyes = ['n', 'wide', 'n', 'wide', 'happy'];

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const isXray = i % 3 === 1;
    const isStomach = i % 3 === 2;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, isXray ? 960 : 880],
      zoom: i % 2 ? 0.14 : 0.08,
      note: badge,
      draw(lt, d, t) {
        if (isXray) {
          K.xray(t);
          const pos = K.foodAt(eio(seg(lt, 0.1, Math.max(0.4, d - 0.2))));
          K.man({ x: 540, y: 1120, s: 1.5, xray: true, mouth: 'o', eyes: 'wide', brow: 1, inside: [pos[0], pos[1], lt * 2], pulse: Math.abs(Math.sin(lt * 5)) * 0.4 });
        } else if (isStomach) {
          K.insideStomach(t);
          K.gum(540, 820 + Math.sin(lt * 3) * 18, 2.8, Math.sin(lt * 2) * 0.1);
        } else {
          K.room();
          const arm = K.armPose(K.ARM.down, i === 0 ? K.ARM.point : K.ARM.mouth, eo(seg(lt, 0.1, 0.55)));
          K.man({ x: 540, y: 1180, s: 1.55, arm, mouth: moods[i % moods.length], eyes: eyes[i % eyes.length], brow: i % 2 });
        }
        if (i === 0) {
          bigText(${titleJson}, 540, 320, 56, C.yellow, -0.02, eob(seg(lt, 0.05, 0.35)));
        } else {
          K.tag(badge, 540, 340, 540, 560, 62, eob(seg(lt, 0.08, 0.35)));
        }
      },
    });
    cue(st, 'whoosh', { gain: 0.6 });
    cue(st + 0.12, i === BADGES.length - 1 ? 'sparkle' : i % 2 ? 'pop' : 'plop', { gain: 0.7 });
  });
  return { shots: S, cues: CUES };
}
`;
  }

  if (job.style === 'stick-story') {
    return `import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';
const { P, GROUND } = K;

const BADGES = ${badgesJson};
export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const blink = (t) => ((t % 3.1) < 0.12 ? 1 : 0);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const last = i === BADGES.length - 1;
    const night = !last;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, 1040],
      zoom: 0.08,
      note: badge,
      draw(lt, d, t) {
        if (i % 3 === 1) K.kitchen({ night });
        else if (i % 3 === 2) K.hallway({ night });
        else K.livingRoom({ night, lampOn: i !== 1 });

        const moods = ['worried', 'scared', 'determined', 'worried', 'happy'];
        const mood = last ? 'happy' : moods[i % moods.length];
        const dir = i % 2 === 0 ? 1 : -1;
        K.person({
          glow: night,
          x: i % 2 === 0 ? 480 : 600,
          y: GROUND,
          h: 840,
          dir,
          mood,
          look: [dir * 0.6, -0.2],
          blink: blink(t),
          arms: last ? { L: [135, 20], R: [135, 20] } : { L: [-10, 16], R: [60 + Math.sin(lt * 4) * 20, 20] },
        });
        if (i > 0 && !last && i <= 4) {
          K.stepCard(i, badge, 540, 300, eob(seg(lt, 0.05, 0.3)));
        } else {
          K.counterPill(badge, 540, 300, eob(seg(lt, 0.05, 0.3)));
        }
        if (last) K.check(820, 680, eob(seg(lt, 0.25, 0.55)) * 1.25);
        else if (i === 1) K.cinemaBars(0.55 * eo(seg(lt, 0.1, 0.4)));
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
    return `import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import * as K from './core/kit.js';
const { P, cut: cutPaper, P_rr } = K;

const BADGES = ${badgesJson};
export function buildShots() {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      cam: [540, 960],
      zoom: 0.08,
      note: badge,
      draw(lt) {
        K.parchment(i + 1);
        cutPaper(P_rr(-300, 1420, W + 600, 700, 0), i % 2 ? '#5A4A3A' : '#4A3A2E', { shadow: 0.5, edge: 0 });
        K.figure({ x: lerp(420, 640, eio(seg(lt, 0, 1.5))), y: 1420, h: 560, role: i % 2 ? 'soldier' : 'citizen', dir: i % 2 ? -1 : 1 });
        K.ribbon(badge, 540, 380, eob(seg(lt, 0.05, 0.35)));
        K.slip(${titleJson}, 540, 560, eob(seg(lt, 0.2, 0.45)), (i % 2 ? 1 : -1) * 0.03, 30);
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
    return `import * as THREE from 'three';
import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import { camera } from './core/engine.js';
import { Human } from './core/human.js';
import * as SETS from './core/sets.js';
import { pill } from './core/look2d.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const BADGES = ${badgesJson};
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
    const mode = i % 3;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        if (mode === 0) {
          hero.pose({ head: [Math.sin(lt * 2) * 5, lerp(-6, 6, k), 0], lid: -0.15 });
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
        pill(badge, 540, 330, eob(seg(lt, 0.08, 0.35)), '#FFD43B', 'rgba(12,14,20,0.85)', 64);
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
    return `import * as THREE from 'three';
import { ctx, W, H, clamp, lerp, seg, eo, eio, eob } from './core/lib.js';
import { L } from './core/timing.js';
import { camera } from './core/engine.js';
import { Human } from './core/human.js';
import * as SETS from './core/sets3d.js';
import * as K from './core/kit.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const BADGES = ${badgesJson};
export function buildShots(E) {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.1);
  const cam = camera(34);
  const C = SETS.planeCabin();
  const subj = new Human({ face: false }); subj.setAllMaterial(SETS.subjectMat());
  C.scene.add(subj.group);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        subj.group.position.set(0, 0, lerp(-6.5, -3.2, (i % 2 ? 1 - k : k)));
        subj.walk(lt * 4.5, 0.7);
        cam.position.set(lerp(0.35, -0.25, k), 1.5, lerp(0.8, -0.4, k));
        cam.lookAt(0, 1.15, -5.5);
        E.render(C.scene, cam, { exposure: 1.25, bloom: 0.85, bloomThreshold: 0.55, vignette: 0.6, grain: 0.05, focus: 4.5, aperture: 0.0012 });
        blit();
        if (i === 0) K.dateStamp(${titleJson}, badge, clamp(lt / 1.4), 80, 300);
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
export function buildShots(E) {
  const S = [], CUES = [];
  const add = (o) => (S.push(o), o);
  const cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.06);
  const cam = camera(42);
  const ST = WD.mainStreet(E);
  const hero = new Toon({ body: '#3F6B8F', hat: 'beanie', hatCol: '#2B303A', neck: 'scarf', neckCol: '#D8823A', extra: ['glasses'] });
  ST.scene.add(hero.group);
  const IN = WD.interior(E, { wall: '#2F6B5A', motif: '#3B7D69', signText: ${titleJson} });
  const inHero = new Toon({ body: '#3F6B8F', hat: 'beanie', hatCol: '#2B303A', neck: 'scarf', neckCol: '#D8823A', extra: ['glasses'] });
  const clerk = new Toon({ body: '#E58A6A', hat: 'boater', hatCol: '#E8C77A', neck: 'bowtie', neckCol: '#D8343F' });
  IN.scene.add(inHero.group, clerk.group);

  BADGES.forEach((badge, i) => {
    const st = cut(i);
    const indoor = i % 2 === 1;
    add({
      id: 'S' + String(i + 1).padStart(2, '0'),
      at: st,
      note: badge,
      draw(lt, d, t, blit) {
        const k = eio(clamp(lt / d));
        if (!indoor) {
          ST.sun.key.target.position.set(-4.5, 0, -14);
          hero.at(-4.8, 0.18, -14);
          hero.set({ mood: i === BADGES.length - 1 ? 'laugh' : 'smug', armR: [110, -35], holdR: PROPS.sign(badge.slice(0, 8), '#F2C230'), v: 's' + i, talk: talk(t), blink: blink(t) });
          const from = V3(-1.4, 2.2, -20), to = V3(-2.4, 1.7, -17.4);
          cam.position.copy(mix(from, to, k));
          cam.lookAt(-4.8, 1.45, -14);
          [...ST.people, hero].forEach((p) => p.face(cam));
          E.render(ST.scene, cam, { bloom: 0.16, aperture: 0.001, maxblur: 0.007, focus: cam.position.distanceTo(V3(-4.8, 1.45, -14)) });
        } else {
          inHero.at(1.8, 0, -2.5); clerk.at(3.4, 0, -2.5);
          inHero.set({ mood: i % 4 === 1 ? 'shock' : 'happy', armR: [95, -45], holdR: PROPS.book(badge.slice(0, 8), 1), v: 'b' + i, talk: talk(t) });
          clerk.set({ mood: 'smug', armL: [40, -50], armR: [80, -30], holdR: PROPS.bill, v: 'c' + i });
          const from = V3(-0.2, 1.85, 2.3), to = V3(0.25, 1.8, 1.7);
          cam.position.copy(mix(from, to, k));
          cam.lookAt(2.6, 1.45, -2.5);
          [inHero, clerk].forEach((p) => p.face(cam));
          E.render(IN.scene, cam, { bloom: 0.26, aperture: 0.001, maxblur: 0.007, focus: cam.position.distanceTo(V3(2.6, 1.45, -2.5)) });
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
