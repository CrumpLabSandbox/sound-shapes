// Sound splats: a scene of soft blobs, each one heard as a short note.
//
// The picture is drawn the way splat scenes are: every blob is a soft-edged
// disc, sorted by depth and blended back to front. The sound follows the same
// idea. Each blob's note is a tone under a bell-shaped envelope, so it is soft
// edged in time as the blob is in space, and it is placed where the blob is.
// "The code" is the set of rules that turn a blob's place, size and colour
// into that note's direction, pitch, length, tone and loudness.

import { SOLIDS } from './solids.js';
import { makeOutput, makeIR, dirFrom } from './space.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const solid = (name) => SOLIDS.find((s) => s.name === name);

// ---------- Scenes ----------

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Scatter n splats over the surface of a solid.
function onSolid(r, name, n, { at = [0, 0, 0], scale = 1, hue = 30, light = 60, size = 0.13, hueSpread = 14 } = {}) {
  const T = solid(name).tris;
  const sc = typeof scale === 'number' ? [scale, scale, scale] : scale;
  const areas = [];
  let total = 0;
  for (let i = 0; i < T.length; i += 9) {
    const ex = T[i + 3] * sc[0], ey = T[i + 4] * sc[1], ez = T[i + 5] * sc[2];
    const fx = T[i + 6] * sc[0], fy = T[i + 7] * sc[1], fz = T[i + 8] * sc[2];
    total += Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx);
    areas.push(total);
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    const pick = r() * total;
    let lo = 0, hi = areas.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (areas[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const i = lo * 9;
    let u = r(), v = r();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    out.push({
      p: [
        at[0] + (T[i] + T[i + 3] * u + T[i + 6] * v) * sc[0],
        at[1] + (T[i + 1] + T[i + 4] * u + T[i + 7] * v) * sc[1],
        at[2] + (T[i + 2] + T[i + 5] * u + T[i + 8] * v) * sc[2],
      ],
      s: size * (0.7 + 0.6 * r()),
      hue: (hue + (r() - 0.5) * hueSpread + 360) % 360,
      light: light + (r() - 0.5) * 12,
      op: 0.55 + 0.45 * r(),
    });
  }
  return out;
}

function patch(r, n, fn, opts) {
  const out = [];
  for (let k = 0; k < n; k++) {
    out.push({
      p: fn(r(), r()),
      s: opts.size * (0.7 + 0.6 * r()),
      hue: (opts.hue + (r() - 0.5) * 16 + 360) % 360,
      light: opts.light + (r() - 0.5) * 10,
      op: 0.4 + 0.4 * r(),
    });
  }
  return out;
}

const SCENES = [
  { name: 'Ball', make: (r) => onSolid(r, 'Sphere', 240, { scale: 2.4, hue: 28 }) },
  { name: 'Cube', make: (r) => onSolid(r, 'Cube', 240, { scale: 2.6, hue: 200 }) },
  { name: 'Ring', make: (r) => onSolid(r, 'Torus', 280, { scale: 3, hue: 290 }) },
  {
    name: 'Two things',
    make: (r) => [
      ...onSolid(r, 'Sphere', 130, { at: [-1.2, 0.5, 0.9], scale: 1.2, hue: 15, light: 68, size: 0.09 }),
      ...onSolid(r, 'Cube', 170, { at: [1.1, -0.3, -1.1], scale: 1.9, hue: 190, light: 48, size: 0.17 }),
    ],
  },
  {
    name: 'Table',
    make: (r) => [
      ...patch(r, 110, (u, v) => [-1.8 + 3.6 * u, -1.15, -1.8 + 3.6 * v], { hue: 110, light: 34, size: 0.24 }),
      ...onSolid(r, 'Cube', 130, { at: [0, -0.15, 0], scale: [2.6, 0.18, 1.7], hue: 32, light: 52 }),
      ...[[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]].flatMap(([x, z]) => patch(r, 12, (u) => [x * 0.62, -0.25 - 0.9 * u, z * 0.62], { hue: 32, light: 44, size: 0.09 })),
      ...onSolid(r, 'Sphere', 80, { at: [0.3, 0.32, 0], scale: 0.8, hue: 355, light: 66, size: 0.08 }),
    ],
  },
  {
    name: 'Spiral',
    make: () => Array.from({ length: 170 }, (_, i) => {
      const t = i / 169;
      const a = t * Math.PI * 5;
      return { p: [1.15 * Math.cos(a), -1.2 + 2.4 * t, 1.15 * Math.sin(a)], s: 0.07 + 0.12 * t, hue: t * 300, light: 45 + 25 * t, op: 0.8 };
    }),
  },
  {
    name: 'Room',
    make: (r) => [
      ...patch(r, 100, (u, v) => [-2 + 4 * u, -1.2, -1.6 + 3.2 * v], { hue: 215, light: 30, size: 0.26 }),
      ...patch(r, 90, (u, v) => [-2 + 4 * u, -1.2 + 2.6 * v, -1.6], { hue: 250, light: 38, size: 0.26 }),
      ...onSolid(r, 'Pyramid', 110, { at: [-0.9, -0.55, 0.2], scale: 1.6, hue: 45, light: 60, size: 0.1 }),
      ...onSolid(r, 'Sphere', 90, { at: [0.95, 0.35, -0.3], scale: 1.0, hue: 330, light: 66, size: 0.08 }),
    ],
  },
];

// ---------- State ----------

const S = {
  scene: SCENES[0],
  splats: [],
  cam: { yaw: 0.5, pitch: 0.25, dist: 4.5 },
  orbit: false,
  showPic: true,
  mystery: false,
  playing: false,
  order: 'sparkle',
  sweep: 2.5,
  rate: 30,
  spot: false,
  ptr: null,
  code: { pitchIs: 'height', lengthIs: 'size', toneIs: 'light', dull: true, rolloff: 0.5, wet: 0.25, model: 'HRTF', widen: 2, vol: 0.7 },
  acc: 0,
  t0: 0,
  phase: 0,
  lastTick: 0,
  played: 0,
};
const G = {};
let ctx = null;

function loadScene(sc, mystery = false) {
  S.scene = sc;
  S.mystery = mystery;
  S.splats = sc.make(rng(5));
  document.querySelectorAll('#scenes button').forEach((b) => b.classList.toggle('on', !mystery && b.dataset.name === sc.name));
  $('shapeName').textContent = mystery ? 'Mystery scene' : `${sc.name} · ${S.splats.length} splats`;
  $('reveal').hidden = !mystery;
}

// Where every splat is from the listener's point of view. The listener is
// the camera: what is on the left of the picture is on your left.
function project(W, H) {
  const { yaw, pitch, dist } = S.cam;
  const pos = [dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch), dist * Math.cos(yaw) * Math.cos(pitch)];
  const f = pos.map((v) => -v / dist);
  const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const focal = W * 1.15;
  let dMin = Infinity, dMax = 0, aMin = Infinity, aMax = -Infinity, eMin = Infinity, eMax = -Infinity;
  for (const s of S.splats) {
    const v = [s.p[0] - pos[0], s.p[1] - pos[1], s.p[2] - pos[2]];
    const x = v[0] * r[0] + v[1] * r[1] + v[2] * r[2];
    const y = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
    const z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    s.z = z;
    s.d = Math.hypot(x, y, z);
    s.az = Math.atan2(x, z);
    s.el = Math.atan2(y, Math.hypot(x, z));
    s.sx = W / 2 + (x / z) * focal;
    s.sy = H / 2 - (y / z) * focal;
    s.sr = (s.s / z) * focal * 1.7;
    if (s.d < dMin) dMin = s.d;
    if (s.d > dMax) dMax = s.d;
    if (s.az < aMin) aMin = s.az;
    if (s.az > aMax) aMax = s.az;
    if (s.el < eMin) eMin = s.el;
    if (s.el > eMax) eMax = s.el;
  }
  S.span = { dMin, dMax, aMin, aMax, eMin, eMax };
}

// ---------- The code: from a splat to its sound ----------

// az and el are angles from straight ahead (radians), d is distance in
// metres, size is the blob's radius, hue 0..360, light 0..100, op 0..1.
function codeFor({ az, el, d, size, hue, light, op }) {
  const c = S.code;
  const depth = clamp01((d - (S.cam.dist - 1.8)) / 3.6);
  const big = clamp01((size - 0.05) / 0.25);
  let p = 0.5;
  if (c.pitchIs === 'height') p = clamp01(0.5 + el / (40 * DEG));
  else if (c.pitchIs === 'dist') p = 1 - depth;
  else if (c.pitchIs === 'size') p = 1 - big;
  else if (c.pitchIs === 'hue') p = hue / 360;
  const dur = c.lengthIs === 'size' ? 0.03 * Math.pow(0.4 / 0.03, big) : 0.09;
  let type = 'triangle';
  if (c.toneIs === 'light') type = light < 42 ? 'sine' : light < 60 ? 'triangle' : 'sawtooth';
  const a2 = clamp(az * c.widen, -110 * DEG, 110 * DEG);
  const e2 = clamp(el * c.widen, -80 * DEG, 80 * DEG);
  const pos = dirFrom(a2, e2).map((v) => v * d);
  return {
    pos,
    freq: 440 * Math.pow(2, p),
    dur,
    type,
    cutoff: c.dull ? 14000 * Math.pow(1200 / 14000, depth) : 14000,
    amp: op * (type === 'sawtooth' ? 0.35 : type === 'triangle' ? 0.6 : 0.7),
    p,
  };
}

// ---------- Sound ----------

const BELL = new Float32Array(33);
for (let i = 0; i < 33; i++) BELL[i] = Math.exp(-0.5 * ((i - 16) / 5.2) ** 2) - Math.exp(-0.5 * (16 / 5.2) ** 2);

async function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const out = makeOutput(ctx, 1);
    G.out = out;
    G.vol = ctx.createGain();
    G.vol.connect(out.input);
    G.conv = ctx.createConvolver();
    G.conv.buffer = makeIR(ctx, 1.6);
    G.wet = ctx.createGain();
    G.conv.connect(G.wet);
    G.wet.connect(G.vol);
    // A fixed set of channels, each able to carry one note at a time.
    G.slots = Array.from({ length: 24 }, () => {
      const env = new GainNode(ctx, { gain: 0 });
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 14000, Q: 0.5 });
      const pan = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1, maxDistance: 100 });
      env.connect(lp);
      lp.connect(pan);
      pan.connect(G.vol);
      lp.connect(G.conv);
      return { env, lp, pan, busy: 0 };
    });
    applyCode();
  }
  if (ctx.state !== 'running') await ctx.resume();
}

function applyCode() {
  if (!ctx) return;
  const c = S.code;
  for (const s of G.slots) {
    if (s.pan.panningModel !== c.model) s.pan.panningModel = c.model;
    s.pan.rolloffFactor = c.rolloff * 3;
  }
  G.wet.gain.value = c.wet * 0.5;
  G.vol.gain.value = c.vol * 3;
}

function playGrain(g, when) {
  // A channel is free only once its last note has finished by now. Checking
  // against the new note's start time instead would hand a channel that is
  // still waiting to play (or still sounding) to the next note, which wipes
  // out the earlier one.
  const slot = G.slots.find((s) => s.busy < ctx.currentTime);
  if (!slot) return false;
  slot.busy = when + g.dur + 0.03;
  slot.pan.positionX.value = g.pos[0];
  slot.pan.positionY.value = g.pos[1];
  slot.pan.positionZ.value = g.pos[2];
  slot.lp.frequency.value = g.cutoff;
  const curve = new Float32Array(33);
  for (let i = 0; i < 33; i++) curve[i] = BELL[i] * g.amp;
  slot.env.gain.cancelScheduledValues(0);
  slot.env.gain.setValueCurveAtTime(curve, when, g.dur);
  const osc = new OscillatorNode(ctx, { type: g.type, frequency: g.freq });
  osc.connect(slot.env);
  osc.start(when);
  osc.stop(when + g.dur + 0.01);
  S.played++;
  return true;
}

function playSplat(s, when) {
  if (playGrain(codeFor({ az: s.az, el: s.el, d: s.d, size: s.s, hue: s.hue, light: s.light, op: s.op }), when)) s.flash = performance.now() + (when - ctx.currentTime) * 1000;
}

// A quiet tick marks the start of each sweep.
function tickSound(when) {
  const o = new OscillatorNode(ctx, { frequency: 1800 });
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0.12, when);
  g.gain.exponentialRampToValueAtTime(0.0005, when + 0.03);
  o.connect(g);
  g.connect(G.vol);
  o.start(when);
  o.stop(when + 0.04);
}

// How much the pointer's spotlight lets a splat through.
function spotWeight(s) {
  if (!S.spot) return 1;
  if (!S.ptr) return 0;
  const d = Math.hypot(s.sx - S.ptr[0], s.sy - S.ptr[1]);
  const sigma = stage.width * 0.09;
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

function tick() {
  if (!ctx) return;
  const now = ctx.currentTime;
  const dt = Math.min(0.1, now - S.lastTick);
  S.lastTick = now;
  if (S.orbit) S.cam.yaw += dt * 0.25;
  if (!S.playing || T.running || !S.splats.length || S.splats[0].d === undefined) return;

  if (S.order === 'sparkle') {
    S.acc += dt * S.rate;
    while (S.acc >= 1) {
      S.acc -= 1;
      for (let tries = 0; tries < 14; tries++) {
        const s = S.splats[Math.floor(Math.random() * S.splats.length)];
        if (Math.random() < s.op * spotWeight(s)) {
          playSplat(s, now + 0.01 + Math.random() * 0.02);
          break;
        }
      }
    }
    return;
  }

  // Sweeps: every splat has a place in the sweep, and sounds as it is passed.
  const sp = S.span;
  const prev = S.phase;
  let ph = ((now - S.t0) / S.sweep) % 1;
  if (ph < prev) {
    tickSound(now + 0.01);
    S.phase = 0;
    ph = Math.max(ph, 1e-6);
  }
  const from = S.phase;
  S.phase = ph;
  const chance = Math.min(1, (S.rate * S.sweep) / S.splats.length);
  for (const s of S.splats) {
    let key;
    if (S.order === 'depth') key = (s.d - sp.dMin) / (sp.dMax - sp.dMin || 1);
    else if (S.order === 'lr') key = (s.az - sp.aMin) / (sp.aMax - sp.aMin || 1);
    else key = (sp.eMax - s.el) / (sp.eMax - sp.eMin || 1);
    key = 0.02 + key * 0.9;
    if (key <= from || key > ph) continue;
    if (Math.random() < chance * spotWeight(s)) playSplat(s, now + 0.01 + ((key - from) / (ph - from)) * dt);
  }
}

// ---------- Drawing ----------

const stage = $('stage');
const sctx = stage.getContext('2d');

function draw() {
  const r = stage.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(1, Math.round(r.width * dpr));
  const H = Math.max(1, Math.round(r.height * dpr));
  if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
  project(W, H);
  const c = sctx;
  c.clearRect(0, 0, W, H);
  const now = performance.now();
  if (S.showPic) {
    const order = S.splats.slice().sort((a, b) => b.z - a.z);
    for (const s of order) {
      if (s.z < 0.2) continue;
      const g = c.createRadialGradient(s.sx, s.sy, 0, s.sx, s.sy, s.sr);
      g.addColorStop(0, `hsla(${s.hue},70%,${s.light}%,${s.op * 0.75})`);
      g.addColorStop(0.5, `hsla(${s.hue},70%,${s.light}%,${s.op * 0.3})`);
      g.addColorStop(1, `hsla(${s.hue},70%,${s.light}%,0)`);
      c.fillStyle = g;
      c.fillRect(s.sx - s.sr, s.sy - s.sr, s.sr * 2, s.sr * 2);
    }
  } else {
    c.fillStyle = '#7d848f';
    c.font = `${14 * dpr}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillText('Picture hidden', W / 2, H / 2);
  }
  // A splat lights up as its note sounds.
  if (S.showPic) {
    for (const s of S.splats) {
      if (!s.flash) continue;
      const age = (now - s.flash) / 280;
      if (age < 0 || age > 1) continue;
      c.globalAlpha = 1 - age;
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(s.sx, s.sy, Math.max(2 * dpr, s.sr * 0.35), 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  }
  if (S.spot && S.ptr) {
    c.strokeStyle = 'rgba(255,255,255,0.5)';
    c.lineWidth = dpr;
    c.beginPath();
    c.arc(S.ptr[0], S.ptr[1], W * 0.09 * 1.5, 0, 7);
    c.stroke();
  }
  requestAnimationFrame(draw);
}

// ---------- Listening test ----------

const DIMS = {
  az: { ask: 'Which was further to the right?', start: 24, unit: '°', max: 60, name: 'Left and right' },
  el: { ask: 'Which was higher up?', start: 24, unit: '°', max: 50, name: 'Up and down' },
  dist: { ask: 'Which was farther away?', start: 80, unit: '% farther', max: 300, name: 'Near and far' },
  size: { ask: 'Which was bigger?', start: 150, unit: '% bigger', max: 400, name: 'Small and big' },
};
const T = { running: false };
let results = [];
try {
  results = JSON.parse(localStorage.getItem('soundSplatResults') || '[]');
} catch (e) {
  results = [];
}

function codeSummary() {
  const c = S.code;
  return [
    `pitch: ${c.pitchIs}`, `length: ${c.lengthIs}`, `tone: ${c.toneIs}`, c.dull ? 'duller far' : null,
    `quieter far ${Math.round(c.rolloff * 100)}%`, `echo ${Math.round(c.wet * 100)}%`,
    c.model === 'HRTF' ? 'around head' : 'left-right', `spread ${c.widen.toFixed(1)}×`,
  ].filter(Boolean).join(', ');
}

function showResults() {
  const t = $('results');
  $('clearResults').hidden = !results.length;
  if (!results.length) { t.innerHTML = ''; return; }
  t.innerHTML = '<tr><th>Test</th><th>Smallest difference heard</th><th>Trials</th><th>Code</th></tr>'
    + results.map((r) => `<tr><td>${r.name}</td><td>${r.thr}</td><td>${r.n} (${r.pc}% right)</td><td>${r.code}</td></tr>`).join('');
}

function newTrial() {
  const d = T.delta;
  const base = { az: (Math.random() * 30 - 15) * DEG, el: (Math.random() * 20 - 10) * DEG, d: S.cam.dist * (0.9 + 0.2 * Math.random()), size: 0.14, hue: 40, light: 55, op: 1 };
  const more = { ...base };
  const less = { ...base };
  if (T.dim === 'az') { more.az += (d / 2) * DEG; less.az -= (d / 2) * DEG; }
  if (T.dim === 'el') { more.el += (d / 2) * DEG; less.el -= (d / 2) * DEG; }
  if (T.dim === 'dist') { const k = Math.sqrt(1 + d / 100); more.d *= k; less.d /= k; }
  if (T.dim === 'size') { const k = Math.sqrt(1 + d / 100); more.size *= k; less.size /= k; }
  T.moreFirst = Math.random() < 0.5;
  T.pair = T.moreFirst ? [more, less] : [less, more];
  T.n++;
  $('trial').innerHTML = `Trial ${T.n}. <b>${DIMS[T.dim].ask}</b>`;
  playPair();
}

function playPair() {
  const t = ctx.currentTime + 0.25;
  playGrain(codeFor(T.pair[0]), t);
  playGrain(codeFor(T.pair[1]), t + 0.8);
}

function answer(first) {
  if (!T.running || T.wait) return;
  const right = first === T.moreFirst;
  const dim = DIMS[T.dim];
  let dir;
  if (right) {
    T.right++;
    T.streak++;
    dir = T.streak >= 2 ? -1 : 0;
    if (dir) T.streak = 0;
  } else {
    T.streak = 0;
    dir = 1;
  }
  if (dir) {
    if (T.lastDir && dir !== T.lastDir) T.rev.push(T.delta);
    T.lastDir = dir;
    T.delta = clamp(dir < 0 ? T.delta / 1.4 : T.delta * 1.4, 0.2, dim.max);
  }
  $('trial').innerHTML = right ? 'Right.' : 'Wrong.';
  if (T.rev.length >= 8 || T.n >= 40) {
    endTest();
    return;
  }
  T.wait = true;
  setTimeout(() => { T.wait = false; if (T.running) newTrial(); }, 550);
}

function endTest() {
  const dim = DIMS[T.dim];
  const last = T.rev.slice(-6);
  const thr = last.length ? Math.exp(last.reduce((a, v) => a + Math.log(v), 0) / last.length) : T.delta;
  const text = `${last.length ? '' : 'under '}${thr < 10 ? thr.toFixed(1) : Math.round(thr)}${dim.unit}`;
  results.unshift({ name: dim.name, thr: text, n: T.n, pc: Math.round((T.right / T.n) * 100), code: codeSummary() });
  try {
    localStorage.setItem('soundSplatResults', JSON.stringify(results));
  } catch (e) { /* results still show for this visit */ }
  T.running = false;
  $('trial').innerHTML = `Done. The smallest difference you could reliably hear was <b>${text}</b>.`;
  testButtons();
  showResults();
}

function testButtons() {
  $('testStart').textContent = T.running ? 'Stop test' : 'Start test';
  $('testDim').disabled = T.running;
  for (const id of ['testA', 'testB', 'testAgain']) $(id).hidden = !T.running;
}

async function toggleTest() {
  if (T.running) {
    T.running = false;
    $('trial').textContent = 'Stopped.';
    testButtons();
    return;
  }
  await ensureAudio();
  const dim = $('testDim').value;
  Object.assign(T, { running: true, dim, delta: DIMS[dim].start, streak: 0, lastDir: 0, rev: [], n: 0, right: 0, wait: false });
  testButtons();
  newTrial();
}

// ---------- Controls ----------

function slider(id, outId, fmt, set, after) {
  $(id).oninput = (e) => {
    const v = Number(e.target.value);
    set(v);
    if (outId) $(outId).textContent = fmt(v);
    if (after) after();
  };
}
const pct = (v) => `${Math.round(v * 100)}%`;

function refresh() {
  document.querySelectorAll('[data-order]').forEach((el) => { el.hidden = S.order === 'sparkle'; });
  $('where').textContent = S.spot ? 'Move the pointer over the picture to listen to that part.' : '';
}

function buildUI() {
  for (const sc of SCENES) {
    const b = document.createElement('button');
    b.dataset.name = sc.name;
    b.textContent = sc.name;
    b.onclick = () => loadScene(sc);
    $('scenes').append(b);
  }
  $('play').onclick = async () => {
    if (S.playing) {
      S.playing = false;
      $('play').textContent = 'Play';
      return;
    }
    try {
      await ensureAudio();
    } catch (err) {
      $('status').textContent = 'Audio could not start in this browser.';
      console.error(err);
      return;
    }
    S.playing = true;
    S.t0 = ctx.currentTime;
    S.phase = 0;
    $('play').textContent = 'Stop';
  };
  $('orbit').onchange = (e) => { S.orbit = e.target.checked; };
  $('showPic').onchange = (e) => { S.showPic = e.target.checked; };
  $('mystery').onclick = () => {
    const others = SCENES.filter((s) => s !== S.scene);
    S.showPic = false;
    $('showPic').checked = false;
    loadScene(others[Math.floor(Math.random() * others.length)], true);
    if (!S.playing) $('play').click();
  };
  $('reveal').onclick = () => {
    S.showPic = true;
    $('showPic').checked = true;
    loadScene(S.scene);
  };
  $('order').onchange = (e) => {
    S.order = e.target.value;
    if (ctx) S.t0 = ctx.currentTime;
    S.phase = 0;
    refresh();
  };
  $('spot').onchange = (e) => { S.spot = e.target.checked; refresh(); };
  slider('sweep', 'sweepOut', (v) => v.toFixed(1), (v) => { S.sweep = v; });
  slider('rate', 'rateOut', String, (v) => { S.rate = v; });
  slider('rolloff', 'rolloffOut', pct, (v) => { S.code.rolloff = v; }, applyCode);
  slider('wet', 'wetOut', pct, (v) => { S.code.wet = v; }, applyCode);
  slider('widen', 'widenOut', (v) => `${v.toFixed(1)}×`, (v) => { S.code.widen = v; });
  slider('vol', 'volOut', pct, (v) => { S.code.vol = v; }, applyCode);
  for (const id of ['pitchIs', 'lengthIs', 'toneIs', 'model']) {
    $(id).onchange = (e) => { S.code[id] = e.target.value; applyCode(); };
  }
  $('dull').onchange = (e) => { S.code.dull = e.target.checked; };

  // Drag to move around the scene, scroll to move closer.
  let drag = null;
  const toCanvas = (e) => {
    const r = stage.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * stage.width, ((e.clientY - r.top) / r.height) * stage.height];
  };
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  });
  stage.addEventListener('pointermove', (e) => {
    S.ptr = toCanvas(e);
    if (!drag) return;
    S.cam.yaw -= (e.clientX - drag[0]) * 0.008;
    S.cam.pitch = clamp(S.cam.pitch + (e.clientY - drag[1]) * 0.008, -1.3, 1.3);
    drag = [e.clientX, e.clientY];
  });
  stage.addEventListener('pointerup', () => { drag = null; });
  stage.addEventListener('pointercancel', () => { drag = null; });
  stage.addEventListener('pointerleave', () => { if (!drag) S.ptr = null; });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    S.cam.dist = clamp(S.cam.dist * Math.exp(e.deltaY * 0.001), 2.6, 9);
  }, { passive: false });
  stage.style.cursor = 'grab';

  $('testStart').onclick = toggleTest;
  $('testA').onclick = () => answer(true);
  $('testB').onclick = () => answer(false);
  $('testAgain').onclick = () => { if (T.running && !T.wait) playPair(); };
  $('clearResults').onclick = () => {
    results = [];
    try {
      localStorage.removeItem('soundSplatResults');
    } catch (e) { /* nothing stored */ }
    showResults();
  };
  document.addEventListener('keydown', (e) => {
    if (!T.running || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === '1') answer(true);
    if (e.key === '2') answer(false);
  });
}

buildUI();
loadScene(SCENES[0]);
refresh();
showResults();
setInterval(tick, 20);
setInterval(() => { if (S.playing && !T.running) $('status').textContent = `${S.played} notes played`; }, 500);
requestAnimationFrame(draw);

// For poking at things from the console.
window.soundSplats = { S, G, T, SCENES, codeFor, answer, get ctx() { return ctx; } };
