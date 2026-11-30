// Sound splats 2: float through a detailed world and hear what is in view.
//
// The picture is drawn as before, every splat a soft disc, far ones first.
// The sound is made from an "ear's eye view": a coarse grid laid over the
// picture in which each cell keeps only the nearest thing in it. So the ear
// is given the visible surface and nothing behind it, as the eye is.
// A code then turns each cell (its place in the view, its distance, what it
// belongs to, whether it is on an outline) into a short note.

import { buildWorld, placeName, TOUR, MATERIALS } from './world.js';
import { makeOutput, makeIR, dirFrom } from './space.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);

const { splats, things } = buildWorld();
const N = splats.length;
const SX = new Float32Array(N), SY = new Float32Array(N), SR = new Float32Array(N), SZ = new Float32Array(N);
const order = new Uint32Array(N);
const fill = splats.map((s) => `hsl(${Math.round(s.hue)} ${s.sat}% ${Math.round(clamp(s.light, 5, 97))}%)`);

// ---------- The ways of hearing ----------

const PRESETS = [
  { id: 'haze', name: 'Hazy distance', blurb: 'Like looking. High in the view is high in pitch; far things are hazier, never quieter.', set: { what: 'points', order: 'random', pitchIs: 'height', loudIs: 'equal', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'Painters show distance by making far hills paler and bluer. Here far things are duller and more echoing, but just as loud. The kind of sound says what a thing is made of.' },
  { id: 'pitch', name: 'Distance as pitch', blurb: 'Near is high, far is low, over five octaves. The clearest single code for depth.', set: { what: 'points', order: 'random', pitchIs: 'depth', loudIs: 'equal', hazeIs: 'none', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'Pitch is the thing the ear measures best, so it is given to distance. A wall close by is a high cluster; the horizon is a low one. Height in the view is left to where the sound is placed.' },
  { id: 'octaves', name: 'Note and octave', blurb: 'Two things in one pitch: the note is height, the octave is distance.', set: { what: 'points', order: 'random', pitchIs: 'height', loudIs: 'equal', hazeIs: 'none', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'depth' },
    about: 'With the whole range of hearing to use, pitch can carry two things. Which of five notes you hear is how high the thing is in the view. Which octave it is in is how far away: near things are in the top octaves, far things in the bass.' },
  { id: 'natural', name: 'Natural voices', blurb: 'Each material in its own part of the range: ground low, leaves and sky high.', set: { what: 'points', order: 'random', pitchIs: 'height', loudIs: 'equal', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'kind' },
    about: 'Colour lets the eye tell things apart at a glance. Here each material lives in its own octave as well as having its own sound, so ground, water, walls, leaves and sky separate like the sections of an orchestra.' },
  { id: 'rhythm', name: 'Distance as rhythm', blurb: 'Near things tap three times, middling things twice, far things once.', set: { what: 'points', order: 'random', pitchIs: 'height', loudIs: 'equal', hazeIs: 'none', tapsIs: 'depth', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'Three bands of distance, told by counting. Coarse, but it leaves pitch free for height and cannot be mistaken for loudness.' },
  { id: 'sweep', name: 'Near to far', blurb: 'A wave goes out from you every two seconds. Things sound as it reaches them.', set: { what: 'points', order: 'depth', pitchIs: 'height', loudIs: 'equal', hazeIs: 'none', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'Time is distance. A tick starts each sweep; what you hear straight after it is close, and what you hear at the end is far. An empty stretch in the middle is open space.' },
  { id: 'read', name: 'Reading across', blurb: 'The view is read from left to right like a page, over and over.', set: { what: 'points', order: 'lr', pitchIs: 'height', loudIs: 'equal', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'The method of the best-known seeing-by-sound device (the vOICe): time is left to right and pitch is height. Here distance is added as haze.' },
  { id: 'edges', name: 'Outlines', blurb: 'Only the edges of things, where near meets far.', set: { what: 'edges', order: 'random', pitchIs: 'height', loudIs: 'equal', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'The eye spends most of its effort on edges. Flat walls and open floor fall silent, and the shapes of things are drawn in sound: a doorway, a table top, the skyline.' },
  { id: 'things', name: 'Things', blurb: 'One voice for each thing in view, placed where it is.', set: { what: 'things', order: 'random', pitchIs: 'depth', loudIs: 'equal', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'size', timbreIs: 'mat', registerIs: 'kind' },
    about: 'We see objects, not dots. The eight biggest things in view each get one repeating note where they are: its sound is what the thing is made of, its pitch how near it is, its length how much of the view it fills.' },
  { id: 'physics', name: "Sound's own physics", blurb: 'For comparison: far things are quiet, as real sounds are.', set: { what: 'points', order: 'random', pitchIs: 'height', loudIs: 'near', hazeIs: 'depth', tapsIs: 'none', lengthIs: 'fixed', timbreIs: 'mat', registerIs: 'none' },
    about: 'What the Head model page does. Stand on the beach and face the sea: the horizon, the boat and the sun all but vanish, though you can see them plainly.' },
];

const C = { ...PRESETS[0].set, preset: 'haze', range: 'wide', sweep: 2, rate: 24, gaze: false, stretch: true, scale: true, widen: 1.6, vol: 0.7 };
const S = {
  cam: { p: [-3.5, 1.5, 1.5], yaw: 200 * DEG, pitch: 0 },
  keys: {}, tour: false, tourI: 0, playing: false, showPic: true, showEar: false,
  ptr: null, drag: null, phase: 0, acc: 0, lastTick: 0, flashes: [], look: '',
};
const G = {};
let ctx = null;

// ---------- Camera and projection ----------

const stage = $('stage');
const g = stage.getContext('2d');
let W = 600, H = 600, focal = 500;

function basis() {
  const { yaw, pitch } = S.cam, sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return { f: [sy * cp, sp, cy * cp], r: [cy, 0, -sy], u: [-sy * sp, cp, -cy * sp] };
}

function project() {
  const { f, r, u } = basis(), c = S.cam.p;
  for (let i = 0; i < N; i++) {
    const p = splats[i].p, vx = p[0] - c[0], vy = p[1] - c[1], vz = p[2] - c[2];
    const z = vx * f[0] + vy * f[1] + vz * f[2];
    SZ[i] = z;
    if (z < 0.15) continue;
    SX[i] = W / 2 + ((vx * r[0] + vz * r[2]) / z) * focal;
    SY[i] = H / 2 - ((vx * u[0] + vy * u[1] + vz * u[2]) / z) * focal;
    SR[i] = (splats[i].s / z) * focal;
  }
}

// ---------- The ear's eye view ----------

const GR = 48;
const R = { idx: new Int32Array(GR * GR), dep: new Float32Array(GR * GR), edge: new Uint8Array(GR * GR), near: 1, far: 100, cells: [], things: [], at: 0 };

function buildRetina() {
  const cs = W / GR;
  R.idx.fill(-1);
  R.dep.fill(Infinity);
  for (let i = 0; i < N; i++) {
    const z = SZ[i];
    if (z < 0.15) continue;
    const cx = SX[i] / cs, cy = SY[i] / cs, rad = clamp((SR[i] * 1.1) / cs, 0.7, 5);
    if (cx < -rad || cy < -rad || cx > GR + rad || cy > GR + rad) continue;
    const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(GR - 1, Math.floor(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(GR - 1, Math.floor(cy + rad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue;
      const k = y * GR + x;
      if (z < R.dep[k]) { R.dep[k] = z; R.idx[k] = i; }
    }
  }
  // Outlines: a cell is on one if its neighbour is sky, or much farther
  // away, or part of another thing that is somewhat farther away.
  const depths = [];
  for (let y = 0; y < GR; y++) for (let x = 0; x < GR; x++) {
    const k = y * GR + x;
    R.edge[k] = 0;
    if (R.idx[k] < 0) continue;
    depths.push(R.dep[k]);
    const obj = splats[R.idx[k]].obj, d = R.dep[k];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GR || ny >= GR) continue;
      const n = ny * GR + nx;
      if (R.idx[n] < 0 || R.dep[n] > d * 1.35 || (splats[R.idx[n]].obj !== obj && R.dep[n] > d * 1.08)) { R.edge[k] = 1; break; }
    }
  }
  depths.sort((a, b) => a - b);
  if (depths.length > 10 && C.stretch) {
    R.near = depths[Math.floor(depths.length * 0.03)];
    R.far = Math.max(R.near * 1.5, depths[Math.floor(depths.length * 0.97)]);
  } else { R.near = 0.5; R.far = 400; }
  // The cells that may sound, and the things in view.
  R.cells = [];
  const tally = new Map();
  for (let k = 0; k < GR * GR; k++) {
    if (R.idx[k] < 0) continue;
    const x = k % GR, y = (k - x) / GR, u = depthOf(R.dep[k]);
    if (C.what !== 'edges' || R.edge[k]) R.cells.push({ k, x, y, u });
    const obj = splats[R.idx[k]].obj;
    let t = tally.get(obj);
    if (!t) tally.set(obj, (t = { obj, n: 0, x: 0, y: 0, ld: 0, k }));
    t.n++; t.x += x; t.y += y; t.ld += Math.log(R.dep[k]);
  }
  const prev = new Map(R.things.map((t) => [t.obj, t]));
  R.things = [...tally.values()].filter((t) => t.n >= 4).sort((a, b) => b.n - a.n).slice(0, 8).map((t, i) => ({
    obj: t.obj, n: t.n, x: t.x / t.n, y: t.y / t.n, d: Math.exp(t.ld / t.n), k: t.k,
    next: prev.get(t.obj)?.next ?? (ctx ? ctx.currentTime + 0.12 * i : 0),
  }));
  // What is straight ahead, or under the pointer.
  const px = S.ptr && C.gaze ? S.ptr[0] : W / 2, py = S.ptr && C.gaze ? S.ptr[1] : H / 2;
  const kc = clamp(Math.floor(py / cs), 0, GR - 1) * GR + clamp(Math.floor(px / cs), 0, GR - 1);
  S.look = R.idx[kc] < 0 ? 'open sky' : `${things[splats[R.idx[kc]].obj].name}, ${fmtDist(R.dep[kc])}`;
}

// Distance as a number from 0 (nearest) to 1 (farthest), on a scale where
// each doubling of distance is the same step.
const depthOf = (d) => clamp01(Math.log(d / R.near) / Math.log(R.far / R.near));
const fmtDist = (d) => (d < 10 ? `${d.toFixed(1)} m` : d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`);

// ---------- The code: from a cell to a note ----------

const SCALE = [0, 2, 4, 7, 9, 12];
const RANGES = { one: [440, 1], three: [220, 3], wide: [110, 5], full: [55, 7] };
// Where each material sits when the octave follows the material: -2 is the
// bottom of the range in use and +2 the top.
const MAT_REGISTER = { earth: -2, water: -1, soft: -1, hard: 0, wood: 0, leaf: 1, glass: 2, sky: 2 };
const MAT_WORD = { hard: 'a clear ping', wood: 'a knock', soft: 'a soft hum', leaf: 'a rustle', water: 'a wash', earth: 'a dull thud', glass: 'a bell', sky: 'a breath' };

function noteFor({ x, y, d, splat, edge, size }) {
  const s = splats[splat], mat = things[s.obj].mat, u = depthOf(d);
  let p = 0.5;
  if (C.pitchIs === 'height') p = clamp01(1 - (y + 0.5) / GR);
  else if (C.pitchIs === 'depth') p = 1 - u;
  else if (C.pitchIs === 'kind') p = MATERIALS.indexOf(mat) / (MATERIALS.length - 1);
  // The range of pitch in use. With a register, the octave is chosen by one
  // thing (distance or material) and the note within it by another.
  const [low, octaves] = RANGES[C.range];
  const snap = (semi) => (C.scale ? 12 * Math.floor(semi / 12) + SCALE.reduce((a, b) => (Math.abs(b - (semi % 12)) < Math.abs(a - (semi % 12)) ? b : a)) : semi);
  let semis;
  if (C.registerIs === 'none' || octaves < 2) semis = snap(p * 12 * octaves);
  else {
    const top = Math.floor(octaves) - 1;
    const reg = C.registerIs === 'depth' ? Math.round((1 - u) * top) : clamp(Math.round(top / 2 + MAT_REGISTER[mat] * (top / 4)), 0, top);
    semis = 12 * reg + Math.min(snap(p * 11.99), 11);
  }
  const freq = low * Math.pow(2, semis / 12);
  const hazy = C.hazeIs === 'depth' ? u : 0;
  let amp = 1;
  if (C.loudIs === 'edge') amp = edge ? 1.1 : 0.3;
  else if (C.loudIs === 'near') amp = 0.03 + 1.3 * (1 - u) ** 2.5;
  let dur = 0.12;
  if (C.lengthIs === 'depth') dur = 0.32 * Math.pow(0.04 / 0.32, u);
  else if (C.lengthIs === 'size') dur = 0.06 + 0.4 * clamp01(size);
  const taps = C.tapsIs === 'depth' ? (u < 0.34 ? 3 : u < 0.67 ? 2 : 1) : 1;
  const cs = W / GR, ax = Math.atan(((x + 0.5) * cs - W / 2) / focal), ay = Math.atan((H / 2 - (y + 0.5) * cs) / focal);
  const kind = C.timbreIs === 'mat' ? mat : C.timbreIs === 'light' ? (s.light < 42 ? 'soft' : s.light < 66 ? 'wood' : 'glass') : 'soft';
  return {
    freq, hazy, amp: amp * (1 + 0.6 * hazy) * clamp(Math.pow(330 / freq, 0.45), 0.5, 2.4), dur: taps > 1 ? Math.min(dur, 0.07) : dur, taps, kind,
    wet: 0.04 + 0.7 * hazy,
    pos: dirFrom(clamp(ax * C.widen, -115 * DEG, 115 * DEG), clamp(ay * C.widen, -80 * DEG, 80 * DEG)).map((v) => v * 2),
  };
}

// ---------- Sound ----------

const curve = (fn) => { const c = new Float32Array(48); for (let i = 0; i < 48; i++) c[i] = fn(i / 47); c[47] = 0; return c; };
const SHAPES = {
  bell: curve((t) => Math.sin(Math.PI * t) ** 2),
  ping: curve((t) => Math.min(1, t * 30) * Math.exp(-5 * t)),
  swell: curve((t) => Math.sin(Math.PI * Math.pow(t, 0.6)) ** 1.5),
};
// What each material sounds like: its wave or noise, the shape of the
// note, and a level that makes them all about equally loud.
const VOICES = {
  hard: { osc: [['sine', 1, 1], ['sine', 2, 0.25]], shape: 'ping', gain: 0.5, stretch: 1.6 },
  wood: { osc: [['triangle', 1, 1]], click: 0.5, shape: 'ping', gain: 0.5, stretch: 1 },
  soft: { osc: [['sine', 1, 1]], shape: 'bell', gain: 0.45, stretch: 1.4 },
  leaf: { noise: [4, 2.5], shape: 'bell', gain: 2.2, stretch: 1 },
  water: { noise: [2, 1.2], shape: 'swell', gain: 1.4, stretch: 2.2 },
  earth: { osc: [['triangle', 1, 1]], shape: 'bell', gain: 0.75, stretch: 1.2 },
  glass: { osc: [['sine', 1, 1], ['sine', 2.76, 0.4]], shape: 'ping', gain: 0.42, stretch: 2.6 },
  sky: { noise: [6, 7], osc: [['sine', 1, 0.25]], shape: 'swell', gain: 2.4, stretch: 2 },
};

async function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const out = makeOutput(ctx, 1);
    G.out = out;
    G.vol = new GainNode(ctx, { gain: C.vol * 2.4 });
    G.vol.connect(out.input);
    G.conv = new ConvolverNode(ctx, { buffer: makeIR(ctx, 2.2) });
    G.conv.connect(G.vol);
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    G.noise = buf;
    G.slots = Array.from({ length: 30 }, () => {
      const env = new GainNode(ctx, { gain: 0 });
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 13000, Q: 0.5 });
      const pan = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', rolloffFactor: 0 });
      const send = new GainNode(ctx, { gain: 0 });
      env.connect(lp); lp.connect(pan); pan.connect(G.vol); lp.connect(send); send.connect(G.conv);
      return { env, lp, pan, send, busy: 0 };
    });
  }
  if (ctx.state !== 'running') await ctx.resume();
}

function playNote(n, when) {
  const v = VOICES[n.kind];
  for (let t = 0; t < n.taps; t++) {
    const slot = G.slots.find((s) => s.busy < ctx.currentTime);
    if (!slot) return false;
    const at = when + t * 0.085, dur = n.dur * (n.taps > 1 ? 1 : v.stretch);
    slot.busy = at + dur + 0.04;
    slot.pan.positionX.value = n.pos[0]; slot.pan.positionY.value = n.pos[1]; slot.pan.positionZ.value = n.pos[2];
    // Haze dulls a note relative to its own pitch, so a high note far away
    // loses its edge but is never filtered out altogether.
    slot.lp.frequency.value = Math.min(16000, n.freq * (v.noise ? v.noise[0] : 1) * (1.4 + 11 * (1 - n.hazy) ** 2));
    slot.send.gain.value = n.wet;
    const shape = SHAPES[v.shape], c = new Float32Array(48), a = n.amp * v.gain;
    for (let i = 0; i < 48; i++) c[i] = shape[i] * a;
    slot.env.gain.cancelScheduledValues(0);
    slot.env.gain.setValueCurveAtTime(c, at, dur);
    for (const [type, mult, level] of v.osc || []) {
      const o = new OscillatorNode(ctx, { type, frequency: Math.min(15000, n.freq * mult) });
      const og = new GainNode(ctx, { gain: level });
      o.connect(og); og.connect(slot.env);
      o.start(at); o.stop(at + dur + 0.02);
    }
    if (v.noise || v.click) {
      const src = new AudioBufferSourceNode(ctx, { buffer: G.noise });
      const bp = new BiquadFilterNode(ctx, v.noise ? { type: 'bandpass', frequency: clamp(n.freq * v.noise[0], 150, 15000), Q: v.noise[1] } : { type: 'highpass', frequency: 1500 });
      const ng = new GainNode(ctx, { gain: v.noise ? 1 : v.click });
      src.connect(bp); bp.connect(ng); ng.connect(slot.env);
      src.start(at, Math.random() * 1.5, v.noise ? dur + 0.02 : 0.012);
    }
  }
  return true;
}

function tickSound(when) {
  const o = new OscillatorNode(ctx, { frequency: 1700 });
  const e = new GainNode(ctx, { gain: 0 });
  e.gain.setValueAtTime(0.1, when);
  e.gain.exponentialRampToValueAtTime(0.0005, when + 0.03);
  o.connect(e); e.connect(G.vol);
  o.start(when); o.stop(when + 0.04);
}

// How much the pointer lets a cell through when listening where you point.
function gazeWeight(x, y) {
  if (!C.gaze) return 1;
  if (!S.ptr) return 0;
  const cs = W / GR, d = Math.hypot((x + 0.5) * cs - S.ptr[0], (y + 0.5) * cs - S.ptr[1]), sigma = W * 0.1;
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

function playCell(c, when) {
  const n = noteFor({ x: c.x, y: c.y, d: R.dep[c.k], splat: R.idx[c.k], edge: R.edge[c.k], size: 0.15 });
  if (playNote(n, when)) S.flashes.push({ x: c.x, y: c.y, t: performance.now() + (when - ctx.currentTime) * 1000, big: 0 });
}

function soundTick() {
  if (!ctx || !S.playing) return;
  const now = ctx.currentTime, dt = Math.min(0.1, now - S.lastTick);
  S.lastTick = now;
  // One voice for each thing, each on its own beat.
  if (C.what === 'things' || C.what === 'both') {
    for (const t of R.things) {
      if (now < t.next) continue;
      t.next = now + 0.85 + 0.03 * (t.obj % 7);
      const w = gazeWeight(t.x, t.y);
      if (w < 0.15) continue;
      const n = noteFor({ x: t.x, y: t.y, d: t.d, splat: R.idx[t.k], edge: 1, size: t.n / 400 });
      if (C.lengthIs !== 'size') n.dur = 0.2;
      if (playNote(n, now + 0.02)) S.flashes.push({ x: t.x, y: t.y, t: performance.now(), big: 1 });
    }
    if (C.what === 'things') return;
  }
  const cells = R.cells;
  if (!cells.length) return;
  const rate = C.what === 'both' ? C.rate * 0.5 : C.rate;
  if (C.order === 'random') {
    S.acc += dt * rate;
    while (S.acc >= 1) {
      S.acc -= 1;
      for (let tries = 0; tries < 14; tries++) {
        const c = cells[Math.floor(Math.random() * cells.length)];
        if (Math.random() < gazeWeight(c.x, c.y)) { playCell(c, now + 0.01 + Math.random() * 0.03); break; }
      }
    }
    return;
  }
  // A sweep: play the cells the sweep line has just passed.
  const from = S.phase, to = from + dt / C.sweep;
  if (from === 0 || to >= 1) tickSound(now + 0.005);
  const coord = (c) => (C.order === 'lr' ? (c.x + 0.5) / GR : C.order === 'tb' ? (c.y + 0.5) / GR : 0.04 + 0.92 * c.u);
  const band = cells.filter((c) => { const v = coord(c); return v >= from && v < to && Math.random() < gazeWeight(c.x, c.y); });
  S.acc = Math.min(5, S.acc + dt * rate);
  const want = Math.min(Math.floor(S.acc), band.length);
  S.acc -= want;
  for (let i = 0; i < want; i++) {
    const c = band.splice(Math.floor(Math.random() * band.length), 1)[0];
    playCell(c, now + 0.01 + ((coord(c) - from) / (to - from)) * dt);
  }
  S.phase = to >= 1 ? 0 : to;
}

// ---------- Moving ----------

function move(dt) {
  const c = S.cam;
  if (S.tour) {
    const target = TOUR[S.tourI % TOUR.length];
    const v = [target[0] - c.p[0], target[1] - c.p[1], target[2] - c.p[2]], dist = Math.hypot(...v);
    if (dist < 0.4) { S.tourI++; return; }
    const outside = Math.abs(c.p[0]) > 6 || Math.abs(c.p[2]) > 5, speed = outside ? 2.6 + c.p[1] * 0.25 : 1.2;
    for (let i = 0; i < 3; i++) c.p[i] += (v[i] / dist) * Math.min(dist, speed * dt);
    // Look where you are going; from high up, look back at the house.
    const look = c.p[1] > 6 ? [0 - c.p[0], 1 - c.p[1], 2 - c.p[2]] : v;
    const wantYaw = Math.atan2(look[0], look[2]), wantPitch = c.p[1] > 6 ? Math.atan2(look[1], Math.hypot(look[0], look[2])) : clamp(Math.atan2(v[1], Math.hypot(v[0], v[2])) * 0.5, -0.4, 0.4);
    const dy = Math.atan2(Math.sin(wantYaw - c.yaw), Math.cos(wantYaw - c.yaw));
    c.yaw += clamp(dy, -1.1 * dt, 1.1 * dt);
    c.pitch += clamp(wantPitch - c.pitch, -0.6 * dt, 0.6 * dt);
    return;
  }
  const k = S.keys, speed = (k.fast ? 9 : 2.4) * (1 + c.p[1] * 0.08);
  c.yaw += ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * 1.3 * dt;
  const go = (k.fwd ? 1 : 0) - (k.back ? 1 : 0), side = (k.sr ? 1 : 0) - (k.sl ? 1 : 0), rise = (k.up ? 1 : 0) - (k.down ? 1 : 0);
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
  c.p[0] += (sy * go + cy * side) * speed * dt;
  c.p[2] += (cy * go - sy * side) * speed * dt;
  c.p[1] = clamp(c.p[1] + rise * speed * 0.7 * dt, 0.4, 200);
}

const KEYS = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', KeyA: 'sl', KeyD: 'sr', KeyR: 'up', KeyF: 'down', ShiftLeft: 'fast', ShiftRight: 'fast' };
addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (e.code === 'Space') { play(!S.playing); e.preventDefault(); return; }
  const k = KEYS[e.code];
  if (!k) return;
  S.keys[k] = true;
  if (k !== 'fast') { stopTour(); e.preventDefault(); }
});
addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) S.keys[k] = false; });
for (const b of $('pad').querySelectorAll('button')) {
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); S.keys[b.dataset.k] = true; stopTour(); });
  for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { S.keys[b.dataset.k] = false; });
}
function stopTour() { S.tour = false; $('tour').checked = false; }

const ptrXY = (e) => { const r = stage.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); S.drag = { x: e.clientX, y: e.clientY, yaw: S.cam.yaw, pitch: S.cam.pitch }; stopTour(); });
stage.addEventListener('pointermove', (e) => {
  S.ptr = ptrXY(e);
  if (!S.drag) return;
  const r = stage.getBoundingClientRect();
  S.cam.yaw = S.drag.yaw - ((e.clientX - S.drag.x) / r.width) * 2.2;
  S.cam.pitch = clamp(S.drag.pitch + ((e.clientY - S.drag.y) / r.height) * 1.8, -1.4, 1.4);
});
stage.addEventListener('pointerup', () => { S.drag = null; });
stage.addEventListener('pointerleave', () => { if (!S.drag) S.ptr = null; });

// ---------- Drawing ----------

function draw() {
  const rect = stage.getBoundingClientRect(), dpr = 1;
  const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
  if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
  W = w; H = h; focal = W * 0.62;
  project();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (S.showPic) {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#27405e'); sky.addColorStop(1, '#7d9bb5');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    let m = 0;
    for (let i = 0; i < N; i++) if (SZ[i] > 0.15 && SX[i] > -SR[i] && SX[i] < W + SR[i] && SY[i] > -SR[i] && SY[i] < H + SR[i]) order[m++] = i;
    const vis = order.subarray(0, m);
    vis.sort((a, b) => SZ[b] - SZ[a]);
    g.globalAlpha = 0.9;
    for (let j = 0; j < m; j++) {
      const i = vis[j], rad = Math.min(SR[i] * 0.9, W * 0.3);
      g.fillStyle = fill[i];
      if (rad < 1.2) g.fillRect(SX[i] - 1, SY[i] - 1, 2, 2);
      else { g.beginPath(); g.arc(SX[i], SY[i], rad, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  } else {
    g.fillStyle = '#14171c';
    g.fillRect(0, 0, W, H);
  }
  const cs = W / GR;
  if (S.showEar) {
    // The ear's view: paler is nearer, and outlines are picked out.
    for (let k = 0; k < GR * GR; k++) {
      if (R.idx[k] < 0) continue;
      const x = k % GR, y = (k - x) / GR, u = depthOf(R.dep[k]);
      g.fillStyle = R.edge[k] ? 'rgba(242,184,75,0.85)' : `hsla(${190 + 60 * u} 60% ${70 - 45 * u}% / ${S.showPic ? 0.55 : 0.9})`;
      g.fillRect(x * cs + 0.5, y * cs + 0.5, cs - 1, cs - 1);
    }
  }
  const now = performance.now();
  S.flashes = S.flashes.filter((f) => now - f.t < 380);
  for (const f of S.flashes) {
    const age = (now - f.t) / 380;
    if (age < 0) continue;
    g.strokeStyle = `rgba(255,255,255,${0.9 * (1 - age)})`;
    g.lineWidth = (f.big ? 3 : 1.5) * dpr;
    g.beginPath(); g.arc((f.x + 0.5) * cs, (f.y + 0.5) * cs, (f.big ? 14 : 5) * dpr * (0.6 + age), 0, 7); g.stroke();
  }
  if (C.order !== 'random' && S.playing && C.what !== 'things' && C.order !== 'depth') {
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = dpr;
    g.beginPath();
    if (C.order === 'lr') { g.moveTo(S.phase * W, 0); g.lineTo(S.phase * W, H); } else { g.moveTo(0, S.phase * H); g.lineTo(W, S.phase * H); }
    g.stroke();
  }
  if (C.gaze && S.ptr) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = dpr; g.beginPath(); g.arc(S.ptr[0], S.ptr[1], W * 0.1, 0, 7); g.stroke(); }
  $('shapeName').textContent = placeName(S.cam.p);
  $('where').textContent = `${C.gaze && S.ptr ? 'Pointing at' : 'Ahead'}: ${S.look}`;
}

// ---------- Controls ----------

function legend() {
  const lines = [];
  const reg = C.registerIs !== 'none' && RANGES[C.range][1] >= 2;
  lines.push({ height: `<b>${reg ? 'Note' : 'Pitch'}</b>: higher in the view is higher.`, depth: `<b>${reg ? 'Note' : 'Pitch'}</b>: nearer is higher.`, kind: `<b>${reg ? 'Note' : 'Pitch'}</b>: one for each material.`, fixed: '' }[C.pitchIs]);
  if (reg) lines.push(C.registerIs === 'depth' ? '<b>Octave</b>: nearer is in a higher octave.' : '<b>Octave</b>: ground lowest, then water and cloth, walls and wood, leaves, and glass and sky highest.');
  lines.push(`<b>Range</b>: ${{ one: 'one octave, A440 to A880', three: 'three octaves, 220 to 1760 Hz', wide: 'five octaves, 110 to 3520 Hz', full: 'seven octaves, 55 to 7040 Hz' }[C.range]}.`);
  lines.push({ equal: '<b>Loudness</b>: the same for everything.', edge: '<b>Loudness</b>: outlines stand out.', near: '<b>Loudness</b>: nearer is louder.' }[C.loudIs]);
  if (C.hazeIs === 'depth') lines.push('<b>Haze</b>: farther is duller and more echoing.');
  if (C.tapsIs === 'depth') lines.push('<b>Rhythm</b>: three taps near, two in between, one far.');
  if (C.lengthIs !== 'fixed') lines.push(C.lengthIs === 'depth' ? '<b>Length</b>: nearer lasts longer.' : '<b>Length</b>: bigger lasts longer.');
  if (C.order === 'depth') lines.push('<b>Time</b>: after each tick, near things first.');
  if (C.timbreIs === 'mat') lines.push(`<b>Kind of sound</b>: ${Object.entries({ hard: 'walls and stone', wood: 'wood', soft: 'cloth', leaf: 'leaves', water: 'water', earth: 'ground', glass: 'lamps and glass', sky: 'sun and cloud' }).map(([m, w]) => `${w} ${MAT_WORD[m]}`).join(', ')}.`);
  lines.push(`<b>Distance scale</b>: ${C.stretch ? `stretched to this view, ${fmtDist(R.near)} to ${fmtDist(R.far)}` : 'fixed, half a metre to 400 m'}.`);
  $('legend').innerHTML = lines.filter(Boolean).join('<br>');
}

const SELECTS = ['range', 'registerIs', 'what', 'order', 'pitchIs', 'loudIs', 'hazeIs', 'tapsIs', 'lengthIs', 'timbreIs'];
function syncUI() {
  for (const id of SELECTS) $(id).value = C[id];
  document.querySelectorAll('#modes .mode').forEach((b) => b.classList.toggle('on', b.dataset.id === C.preset));
  const p = PRESETS.find((x) => x.id === C.preset);
  $('modeAbout').innerHTML = p ? `<p>${p.about}</p>` : '<p class="hint">Your own mixture.</p>';
  document.querySelectorAll('[data-order]').forEach((e) => { e.hidden = C.order === 'random'; });
}
for (const p of PRESETS) {
  const b = document.createElement('button');
  b.className = 'mode';
  b.dataset.id = p.id;
  b.innerHTML = `<b>${p.name}</b><span>${p.blurb}</span>`;
  b.addEventListener('click', () => { Object.assign(C, p.set, { preset: p.id }); S.phase = 0; syncUI(); if (!S.playing) play(true); });
  $('modes').append(b);
}
for (const id of SELECTS) $(id).addEventListener('change', () => { C[id] = $(id).value; C.preset = ''; S.phase = 0; syncUI(); });
const slider = (id, key, fmt) => $(id).addEventListener('input', () => { C[key] = +$(id).value; $(`${id}Out`).textContent = fmt(C[key]); });
slider('sweep', 'sweep', (v) => v.toFixed(1));
slider('rate', 'rate', (v) => String(v));
slider('widen', 'widen', (v) => `${v.toFixed(1)}×`);
$('vol').addEventListener('input', () => { C.vol = +$('vol').value; $('volOut').textContent = `${Math.round(C.vol * 100)}%`; if (ctx) G.vol.gain.setTargetAtTime(C.vol * 2.4, ctx.currentTime, 0.03); });
for (const id of ['gaze', 'stretch', 'scale']) $(id).addEventListener('change', () => { C[id] = $(id).checked; });
$('showPic').addEventListener('change', () => { S.showPic = $('showPic').checked; });
$('showEar').addEventListener('change', () => { S.showEar = $('showEar').checked; });
$('tour').addEventListener('change', () => {
  S.tour = $('tour').checked;
  if (S.tour) { let best = 0; TOUR.forEach((t, i) => { if (Math.hypot(t[0] - S.cam.p[0], t[1] - S.cam.p[1], t[2] - S.cam.p[2]) < Math.hypot(TOUR[best][0] - S.cam.p[0], TOUR[best][1] - S.cam.p[1], TOUR[best][2] - S.cam.p[2])) best = i; }); S.tourI = best + 1; if (!S.playing) play(true); }
});
$('goto').addEventListener('change', () => {
  if (!$('goto').value) return;
  const [x, y, z, yaw] = $('goto').value.split(',').map(Number);
  stopTour();
  S.cam = { p: [x, y, z], yaw: yaw * DEG, pitch: y > 10 ? -0.9 : 0 };
  $('goto').value = '';
});

async function play(on) {
  if (on) { await ensureAudio(); S.lastTick = ctx.currentTime; S.phase = 0; }
  S.playing = on;
  $('play').textContent = on ? 'Stop' : 'Play';
}
$('play').addEventListener('click', () => play(!S.playing));

// ---------- Go ----------

let last = performance.now(), lastRetina = 0, lastLegend = 0;
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  move(dt);
  draw();
  if (t - lastRetina > 90) { lastRetina = t; buildRetina(); }
  if (t - lastLegend > 500) { lastLegend = t; legend(); $('status').textContent = S.playing ? `${R.cells.length} places in view could sound` : ''; }
  requestAnimationFrame(frame);
}
setInterval(soundTick, 25);
syncUI();
requestAnimationFrame(frame);
window.soundSplats2 = { S, C, R, G, splats, things, PRESETS, noteFor, buildRetina, get ctx() { return ctx; } };
