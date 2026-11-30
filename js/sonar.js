// Bat sonar: fly through a simple 3D world and hear it by echo.
//
// Each call sends a fan of rays out from the bat. Every surface a ray meets
// sends the call back after the time sound takes to get there and return,
// from the direction it was found in. Sound is slowed down so that those
// times, a few thousandths of a second for a real bat, are long enough for a
// person to hear as distance.

import { Synth } from './audio.js';
import { makeOutput, dirFrom } from './space.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const SOUND = 343; // metres per second
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The directions the bat listens in, relative to its head: five across at
// ear level, then the same five above and below.
const AZ = [-50, -25, 0, 25, 50];
const EL = [0, 25, -25];
const BINS = [];
for (const el of EL) for (const az of AZ) BINS.push({ az: az * DEG, el: el * DEG });
const ACTIVE = { 1: [2], 5: [0, 1, 2, 3, 4], 15: BINS.map((_, i) => i) };
const MAT = {
  hard: { gain: 1, color: '#f2b84b' },
  soft: { gain: 0.6, color: '#8fd16a' },
  small: { gain: 0.8, color: '#e8788a' },
};

const synth = new Synth({ voiceOuts: BINS.length });

// ---------- Worlds ----------

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const room = (w, h, l) => ({ t: 'room', min: [-w / 2, 0, -l / 2], max: [w / 2, h, l / 2], mat: 'hard' });
const box = (x0, y0, z0, x1, y1, z1, mat = 'hard') => ({ t: 'box', min: [x0, y0, z0], max: [x1, y1, z1], mat });
const cyl = (x, z, r, y0, y1, mat = 'hard') => ({ t: 'cyl', x, z, r, y0, y1, mat });
const sph = (x, y, z, r, mat = 'hard') => ({ t: 'sph', c: [x, y, z], r, mat });

const SCENES = [
  {
    name: 'Pillars',
    about: 'A hall of stone pillars. Weave between them.',
    make() {
      const r = rng(7);
      const prims = [room(24, 6, 24)];
      for (let i = 0; i < 11; i++) prims.push(cyl(-10 + r() * 20, -9 + r() * 16, 0.35 + r() * 0.5, 0, 6));
      return { prims, start: [0, 1.6, 10.5], yaw: 0 };
    },
  },
  {
    name: 'Doorways',
    about: 'Two walls, each with one gap. Find the gaps.',
    make() {
      return {
        prims: [
          room(16, 5, 30),
          box(-8, 0, 4, -1, 5, 4.6), box(2, 0, 4, 8, 5, 4.6), box(-1, 3, 4, 2, 5, 4.6),
          box(-8, 0, -6, 3, 5, -5.4), box(6, 0, -6, 8, 5, -5.4), box(3, 3, -6, 6, 5, -5.4),
        ],
        start: [-4, 1.6, 13],
        yaw: 0,
      };
    },
  },
  {
    name: 'Tunnel',
    about: 'A passage that bends left and right.',
    make() {
      const prims = [room(10, 4, 40)];
      for (let i = 0; i < 5; i++) {
        const z = 13 - i * 7;
        prims.push(i % 2 ? box(-5, 0, z, 1.5, 4, z + 0.6) : box(-1.5, 0, z, 5, 4, z + 0.6));
      }
      return { prims, start: [0, 1.6, 18.5], yaw: 0 };
    },
  },
  {
    name: 'Trees and a moth',
    about: 'Open ground with trees. Something small is flying about.',
    make() {
      const r = rng(21);
      const prims = [room(44, 14, 44)];
      for (let i = 0; i < 7; i++) {
        const x = -15 + r() * 30;
        const z = -15 + r() * 26;
        const h = 3 + r() * 3;
        prims.push(cyl(x, z, 0.25, 0, h), sph(x, h + 1.2, z, 1.6 + r() * 0.8, 'soft'));
      }
      const moth = sph(0, 2.5, 4, 0.18, 'small');
      prims.push(moth);
      return {
        prims,
        start: [0, 2.2, 16],
        yaw: 0,
        move(t) {
          moth.c[0] = 5 * Math.cos(t * 0.5);
          moth.c[1] = 2.6 + 0.9 * Math.sin(t * 1.3);
          moth.c[2] = 4 + 4 * Math.sin(t * 0.5);
        },
      };
    },
  },
];

// ---------- Rays ----------

function hitPrim(p, o, d) {
  if (p.t === 'room') {
    let t = Infinity;
    for (let a = 0; a < 3; a++) {
      if (d[a] > 1e-9) t = Math.min(t, (p.max[a] - o[a]) / d[a]);
      else if (d[a] < -1e-9) t = Math.min(t, (p.min[a] - o[a]) / d[a]);
    }
    return t > 1e-6 && t < Infinity ? t : 0;
  }
  if (p.t === 'box') {
    let t0 = -Infinity;
    let t1 = Infinity;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) {
        if (o[a] < p.min[a] || o[a] > p.max[a]) return 0;
        continue;
      }
      let a0 = (p.min[a] - o[a]) / d[a];
      let a1 = (p.max[a] - o[a]) / d[a];
      if (a0 > a1) [a0, a1] = [a1, a0];
      if (a0 > t0) t0 = a0;
      if (a1 < t1) t1 = a1;
    }
    return t1 >= t0 && t0 > 1e-6 ? t0 : 0;
  }
  if (p.t === 'sph') {
    const x = o[0] - p.c[0], y = o[1] - p.c[1], z = o[2] - p.c[2];
    const b = x * d[0] + y * d[1] + z * d[2];
    const disc = b * b - (x * x + y * y + z * z - p.r * p.r);
    if (disc < 0) return 0;
    const t = -b - Math.sqrt(disc);
    return t > 1e-6 ? t : 0;
  }
  // Upright cylinder: the side, then the flat ends.
  const ox = o[0] - p.x, oz = o[2] - p.z;
  const a = d[0] * d[0] + d[2] * d[2];
  let best = 0;
  if (a > 1e-12) {
    const b = ox * d[0] + oz * d[2];
    const disc = b * b - a * (ox * ox + oz * oz - p.r * p.r);
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      const y = o[1] + t * d[1];
      if (t > 1e-6 && y >= p.y0 && y <= p.y1) best = t;
    }
  }
  if (Math.abs(d[1]) > 1e-9) {
    for (const yc of [p.y0, p.y1]) {
      const t = (yc - o[1]) / d[1];
      if (t <= 1e-6 || (best && t >= best)) continue;
      const x = ox + t * d[0], z = oz + t * d[2];
      if (x * x + z * z <= p.r * p.r) best = t;
    }
  }
  return best;
}

function cast(o, d) {
  let t = 0;
  let mat = null;
  for (const p of S.world.prims) {
    const h = hitPrim(p, o, d);
    if (h && (!t || h < t)) { t = h; mat = p.mat; }
  }
  return t ? { t, mat } : null;
}

// ---------- State ----------

const S = {
  scene: SCENES[0],
  world: null,
  wire: [],
  pos: [0, 1.6, 0],
  yaw: 0,
  vel: [0, 0, 0],
  keys: {},
  cruise: false,
  speed: 1.5,
  playing: false,
  show: 'world',
  slow: 20,
  mode: 'echo',
  call: 'octave',
  len: 0.05,
  rateMode: 'wait',
  rate: 2,
  doppler: true,
  self: 0.3,
  nearHigh: true,
  bins: 5,
  range: 15,
  atten: 0.5,
  vol: 0.7,
  nextCall: 0,
  lastCall: 0,
  echoes: [],
  dots: [],
  tones: [],
  lastTone: 0,
  lastBump: 0,
  lastTick: 0,
};
const G = {};

const basis = () => {
  const f = [Math.sin(S.yaw), 0, -Math.cos(S.yaw)];
  return { f, r: [Math.cos(S.yaw), 0, Math.sin(S.yaw)] };
};

// A head-relative direction (az right, el up) as a direction in the world.
function worldDir(az, el, b) {
  const [x, y, z] = dirFrom(az, el);
  return [b.r[0] * x - b.f[0] * z, y, b.r[2] * x - b.f[2] * z];
}

function loadScene(sc) {
  S.scene = sc;
  S.world = sc.make();
  S.pos = [...S.world.start];
  S.yaw = S.world.yaw;
  S.dots = [];
  S.echoes = [];
  S.wire = [];
  for (const p of S.world.prims) if (p !== S.world.prims.at(-1) || !S.world.move) S.wire.push(...wireOf(p));
  document.querySelectorAll('#scenes button').forEach((b) => b.classList.toggle('on', b.dataset.name === sc.name));
  $('where').textContent = sc.about;
  $('shapeName').textContent = sc.name;
}

// Lines to draw a primitive with.
function wireOf(p) {
  const out = [];
  const seg = (a, b) => out.push({ a, b, mat: p.mat });
  if (p.t === 'room' || p.t === 'box') {
    const [x0, y0, z0] = p.min;
    const [x1, y1, z1] = p.max;
    for (const y of [y0, y1]) {
      seg([x0, y, z0], [x1, y, z0]); seg([x1, y, z0], [x1, y, z1]);
      seg([x1, y, z1], [x0, y, z1]); seg([x0, y, z1], [x0, y, z0]);
    }
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) seg([x, y0, z], [x, y1, z]);
    if (p.t === 'room') {
      // Lines on the floor give a sense of movement.
      for (let x = Math.ceil(x0 / 2) * 2; x < x1; x += 2) out.push({ a: [x, 0, z0], b: [x, 0, z1], mat: 'floor' });
      for (let z = Math.ceil(z0 / 2) * 2; z < z1; z += 2) out.push({ a: [x0, 0, z], b: [x1, 0, z], mat: 'floor' });
    }
  } else if (p.t === 'cyl') {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const p0 = [p.x + p.r * Math.cos(a0), 0, p.z + p.r * Math.sin(a0)];
      const p1 = [p.x + p.r * Math.cos(a1), 0, p.z + p.r * Math.sin(a1)];
      seg([p0[0], p.y0, p0[2]], [p0[0], p.y1, p0[2]]);
      seg([p0[0], p.y0, p0[2]], [p1[0], p.y0, p1[2]]);
      seg([p0[0], p.y1, p0[2]], [p1[0], p.y1, p1[2]]);
    }
  } else {
    const n = 16;
    const [cx, cy, cz] = p.c;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const c0 = Math.cos(a0) * p.r, s0 = Math.sin(a0) * p.r, c1 = Math.cos(a1) * p.r, s1 = Math.sin(a1) * p.r;
      seg([cx + c0, cy + s0, cz], [cx + c1, cy + s1, cz]);
      seg([cx + c0, cy, cz + s0], [cx + c1, cy, cz + s1]);
      seg([cx, cy + c0, cz + s0], [cx, cy + c1, cz + s1]);
    }
  }
  return out;
}

// ---------- Sound ----------

// Build the call, and the versions of it that come back from soft things
// (smeared, as leaves return many small echoes) and small things (thin).
function makeCalls() {
  const ctx = synth.ctx;
  const sr = ctx.sampleRate;
  const kind = S.call;
  const len = kind === 'click' ? 0.004 : S.len;
  const n = Math.max(16, Math.floor(len * sr));
  const x = new Float32Array(n);
  let f0 = 880, f1 = 440;
  if (kind === 'bat') { f0 = 80000 / S.slow; f1 = 40000 / S.slow; }
  if (kind === 'steady') { f0 = 660; f1 = 660; }
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // A smooth rise and fall. The steady tone holds its level in between.
    const edge = kind === 'steady' ? Math.min(1, t * 8, (1 - t) * 8) : 2 * Math.min(t, 1 - t);
    const win = 0.5 - 0.5 * Math.cos(Math.PI * edge);
    if (kind === 'click') {
      x[i] = (Math.random() * 2 - 1) * Math.exp(-6 * t);
      continue;
    }
    const f = f0 * Math.pow(f1 / f0, t);
    ph += (2 * Math.PI * f) / sr;
    // Above what the sound card can carry there is simply nothing to hear.
    x[i] = f < sr * 0.45 ? Math.sin(ph) * win : 0;
  }
  const toBuf = (d) => {
    const b = ctx.createBuffer(1, d.length, sr);
    b.getChannelData(0).set(d);
    return b;
  };
  const tail = Math.floor(0.03 * sr);
  const soft = new Float32Array(n + tail);
  const r = rng(99);
  for (let k = 0; k < 7; k++) {
    const off = Math.floor(r() * tail);
    const g = (0.25 + r() * 0.3) * (k % 2 ? -1 : 1);
    for (let i = 0; i < n; i++) soft[i + off] += x[i] * g;
  }
  const small = new Float32Array(n);
  let lp = 0;
  const a = 1 - Math.exp((-2 * Math.PI * 1500) / sr);
  for (let i = 0; i < n; i++) {
    lp += (x[i] - lp) * a;
    // Small things return only the top of a wide call. The narrow calls
    // have no top to lose, so they come back whole.
    small[i] = (kind === 'bat' || kind === 'click' ? x[i] - lp : x[i]) * 0.9;
  }
  G.buf = { hard: toBuf(x), soft: toBuf(soft), small: toBuf(small) };
}

function buildAudio() {
  const ctx = synth.ctx;
  const out = makeOutput(ctx, 1);
  G.out = out;
  G.vol = ctx.createGain();
  G.vol.connect(out.input);
  G.self = ctx.createGain();
  G.self.connect(G.vol);
  G.pan = BINS.map((b, i) => {
    const [x, y, z] = dirFrom(b.az, b.el);
    const p = new PannerNode(ctx, { panningModel: 'HRTF', rolloffFactor: 0, positionX: x, positionY: y, positionZ: z });
    p.connect(G.vol);
    synth.node.connect(p, 1 + i, 0);
    return p;
  });
  synth.setParams({ split: true, glide: 45, cutoff: 2600, reso: 0.1, ar: 0.2, aa: 0.02, vol: 0.7 });
  applyAudio();
  makeCalls();
}

function applyAudio() {
  if (!G.vol) return;
  G.vol.gain.value = S.vol * 2;
  G.self.gain.value = S.self;
}

const fade = (d) => Math.pow(1 / (1 + d), 2 * S.atten);

function emit(now) {
  const ctx = synth.ctx;
  const t0 = now + 0.03;
  const c = SOUND / S.slow;
  const b = basis();
  const self = new AudioBufferSourceNode(ctx, { buffer: G.buf.hard });
  self.connect(G.self);
  self.start(t0);

  const active = ACTIVE[S.bins];
  const half = (S.bins === 1 ? 6 : 12.5) * DEG;
  const halfEl = (S.bins === 15 ? 12.5 : 6) * DEG;
  const K = 7;
  S.echoes = [];
  let nearest = Infinity;
  let farthest = 0;
  for (const bi of active) {
    const bin = BINS[bi];
    const hits = [];
    for (let k = 0; k < K; k++) {
      const az = bin.az + (k ? (Math.random() * 2 - 1) * half : 0);
      const el = bin.el + (k ? (Math.random() * 2 - 1) * halfEl : 0);
      const d = worldDir(az, el, b);
      const h = cast(S.pos, d);
      if (h && h.t <= S.range) hits.push({ d: h.t, mat: h.mat, dir: d });
    }
    hits.sort((p, q) => p.d - q.d);
    // Rays that found nearly the same distance are one echo.
    let i = 0;
    while (i < hits.length) {
      let j = i + 1;
      while (j < hits.length && hits[j].d < hits[i].d * 1.05 + 0.05) j++;
      const h = hits[i];
      const delay = (2 * h.d) / c;
      const gain = ((j - i) / K) * MAT[h.mat].gain * fade(h.d);
      const src = new AudioBufferSourceNode(ctx, { buffer: G.buf[h.mat] });
      if (S.doppler) {
        const vr = S.vel[0] * h.dir[0] + S.vel[1] * h.dir[1] + S.vel[2] * h.dir[2];
        src.playbackRate.value = clamp(1 + (2 * vr) / c, 0.5, 2);
      }
      const g = new GainNode(ctx, { gain });
      src.connect(g);
      g.connect(G.pan[bi]);
      src.start(t0 + delay);
      S.echoes.push({ az: bin.az, delay, gain, mat: h.mat });
      for (let k = i; k < j; k++) {
        const q = hits[k];
        S.dots.push({ p: [S.pos[0] + q.dir[0] * q.d, S.pos[1] + q.dir[1] * q.d, S.pos[2] + q.dir[2] * q.d], t: t0 + delay, mat: q.mat });
      }
      nearest = Math.min(nearest, delay);
      farthest = Math.max(farthest, delay);
      i = j;
    }
  }
  S.lastCall = t0;
  const maxDelay = (2 * S.range) / c;
  const len = S.call === 'click' ? 0.004 : S.len;
  if (S.rateMode === 'fixed') S.nextCall = t0 + 1 / S.rate;
  else if (S.rateMode === 'near') S.nextCall = t0 + clamp(nearest * 1.3 + len * 0.5, 0.06, Math.max(0.06, maxDelay));
  else S.nextCall = t0 + (farthest || maxDelay) + len + 0.06;
  if (S.dots.length > 4000) S.dots.splice(0, S.dots.length - 4000);
}

// The other way of hearing: no calls, just one steady voice per direction
// whose pitch is the distance to whatever is there.
function tones(now) {
  const b = basis();
  const active = ACTIVE[S.bins];
  const amp0 = 0.9 / Math.sqrt(active.length);
  const off = S.bins === 1 ? 3 * DEG : 6 * DEG;
  const SUB = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
  S.tones = [];
  for (let i = 0; i < BINS.length; i++) {
    if (!active.includes(i)) {
      synth.voice(i, { gate: false });
      continue;
    }
    let best = null;
    for (const [sa, se] of SUB) {
      const d = worldDir(BINS[i].az + sa * off, BINS[i].el + se * off, b);
      const h = cast(S.pos, d);
      if (h && h.t <= S.range && (!best || h.t < best.t)) best = { ...h, dir: d };
    }
    if (!best) {
      synth.voice(i, { gate: false });
      continue;
    }
    const near = 1 - best.t / S.range;
    const p = S.nearHigh ? near : 1 - near;
    synth.voice(i, { p, amp: amp0 * MAT[best.mat].gain * Math.pow(0.2 + 0.8 * near, 1 + S.atten), gate: true });
    S.tones.push({ az: BINS[i].az, el: BINS[i].el, p, mat: best.mat });
    S.dots.push({ p: [S.pos[0] + best.dir[0] * best.t, S.pos[1] + best.dir[1] * best.t, S.pos[2] + best.dir[2] * best.t], t: now, mat: best.mat });
  }
  if (S.dots.length > 4000) S.dots.splice(0, S.dots.length - 4000);
}

function bump(now) {
  if (now - S.lastBump < 0.5) return;
  S.lastBump = now;
  const ctx = synth.ctx;
  const o = new OscillatorNode(ctx, { frequency: 110 });
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0.5, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  o.frequency.exponentialRampToValueAtTime(50, now + 0.12);
  o.connect(g);
  g.connect(G.vol);
  o.start(now);
  o.stop(now + 0.14);
}

// ---------- Flying ----------

function tick() {
  if (!S.playing) return;
  const now = synth.now;
  const dt = Math.min(0.1, now - S.lastTick);
  S.lastTick = now;
  if (dt <= 0) return;
  if (S.world.move) S.world.move(now);

  const k = S.keys;
  S.yaw += ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * 1.3 * dt;
  const { f } = basis();
  const go = (k.fwd || S.cruise ? 1 : 0) - (k.back ? 1 : 0);
  const lift = (k.up ? 1 : 0) - (k.down ? 1 : 0);
  const m = [f[0] * go * S.speed * dt, lift * S.speed * 0.7 * dt, f[2] * go * S.speed * dt];
  const dist = Math.hypot(m[0], m[1], m[2]);
  S.vel = [0, 0, 0];
  if (dist > 0) {
    const d = [m[0] / dist, m[1] / dist, m[2] / dist];
    const h = cast(S.pos, d);
    if (h && h.t < dist + 0.4) {
      bump(now);
    } else {
      S.pos = [S.pos[0] + m[0], S.pos[1] + m[1], S.pos[2] + m[2]];
      S.vel = [m[0] / dt, m[1] / dt, m[2] / dt];
    }
  }

  if (S.mode === 'echo') {
    if (now >= S.nextCall) emit(now);
  } else if (now - S.lastTone > 0.03) {
    S.lastTone = now;
    tones(now);
  }

  if (S.show !== 'blind') {
    const h = cast(S.pos, f);
    $('status').textContent = h ? `Straight ahead: ${h.t.toFixed(1)} m` : '';
  } else {
    $('status').textContent = '';
  }
}

async function start() {
  try {
    await synth.start();
  } catch (err) {
    $('status').textContent = 'Audio could not start in this browser.';
    console.error(err);
    return;
  }
  if (!G.vol) buildAudio();
  S.playing = true;
  S.lastTick = synth.now;
  S.nextCall = synth.now;
  $('play').textContent = 'Stop';
}

function stop() {
  S.playing = false;
  S.keys = {};
  synth.allOff();
  $('play').textContent = 'Start';
}

// ---------- Drawing ----------

const stage = $('stage');
const sctx = stage.getContext('2d');
const score = $('score');
const kctx = score.getContext('2d');

function fitCanvas(c) {
  const r = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
}

function drawStage() {
  fitCanvas(stage);
  const W = stage.width, H = stage.height;
  const dpr = window.devicePixelRatio || 1;
  const c = sctx;
  c.clearRect(0, 0, W, H);
  if (S.show === 'blind') {
    c.fillStyle = '#7d848f';
    c.font = `${14 * dpr}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillText('Flying by ear', W / 2, H / 2);
    return;
  }
  const { f, r } = basis();
  const focal = W / 2;
  const cam = (p) => {
    const x = p[0] - S.pos[0], y = p[1] - S.pos[1], z = p[2] - S.pos[2];
    return [x * r[0] + z * r[2], y, x * f[0] + z * f[2]];
  };
  const scr = (v) => [W / 2 + (v[0] / v[2]) * focal, H / 2 - (v[1] / v[2]) * focal];

  if (S.show === 'world') {
    const lines = S.world.move ? S.wire.concat(wireOf(S.world.prims.at(-1))) : S.wire;
    c.lineWidth = dpr;
    for (const s of lines) {
      let a = cam(s.a), b = cam(s.b);
      const near = 0.05;
      if (a[2] < near && b[2] < near) continue;
      if (a[2] < near) a = a.map((v, i) => v + ((near - a[2]) / (b[2] - a[2])) * (b[i] - v));
      else if (b[2] < near) b = b.map((v, i) => v + ((near - b[2]) / (a[2] - b[2])) * (a[i] - v));
      const depth = (a[2] + b[2]) / 2;
      const alpha = clamp(1.1 - depth / 26, 0.08, 0.9) * (s.mat === 'floor' ? 0.35 : 1);
      c.strokeStyle = s.mat === 'floor' ? `rgba(120,130,150,${alpha})` : s.mat === 'soft' ? `rgba(143,209,106,${alpha})` : s.mat === 'small' ? `rgba(232,120,138,${alpha})` : `rgba(201,198,191,${alpha})`;
      const p = scr(a), q = scr(b);
      c.beginPath();
      c.moveTo(p[0], p[1]);
      c.lineTo(q[0], q[1]);
      c.stroke();
    }
  }

  // Each dot is a place an echo came back from, shown when it arrived.
  const now = synth.now;
  const life = S.mode === 'echo' ? 3.5 : 1.2;
  for (const d of S.dots) {
    const age = now - d.t;
    if (age < 0 || age > life) continue;
    const v = cam(d.p);
    if (v[2] < 0.05) continue;
    const p = scr(v);
    c.globalAlpha = (1 - age / life) * 0.9;
    c.fillStyle = MAT[d.mat].color;
    c.beginPath();
    c.arc(p[0], p[1], clamp(9 / v[2], 1.2, 6) * dpr, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;

  if (S.show === 'world') drawMap(c, W, dpr);
}

// A small plan view in the corner.
function drawMap(c, W, dpr) {
  const R = S.world.prims[0];
  const size = 120 * dpr;
  const x0 = 12 * dpr, y0 = 44 * dpr;
  const w = R.max[0] - R.min[0], l = R.max[2] - R.min[2];
  const k = size / Math.max(w, l);
  const X = (x) => x0 + (x - R.min[0]) * k;
  const Z = (z) => y0 + (z - R.min[2]) * k;
  c.fillStyle = 'rgba(18,20,24,0.8)';
  c.fillRect(x0, y0, w * k, l * k);
  c.strokeStyle = '#3a404b';
  c.lineWidth = dpr;
  c.strokeRect(x0, y0, w * k, l * k);
  for (const p of S.world.prims.slice(1)) {
    c.strokeStyle = MAT[p.mat].color;
    c.beginPath();
    if (p.t === 'box') c.rect(X(p.min[0]), Z(p.min[2]), (p.max[0] - p.min[0]) * k, (p.max[2] - p.min[2]) * k);
    else if (p.t === 'cyl') c.arc(X(p.x), Z(p.z), Math.max(1.5 * dpr, p.r * k), 0, 7);
    else c.arc(X(p.c[0]), Z(p.c[2]), Math.max(1.5 * dpr, p.r * k), 0, 7);
    c.stroke();
  }
  const { f } = basis();
  c.strokeStyle = '#fff';
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(X(S.pos[0]), Z(S.pos[2]), 2.5 * dpr, 0, 7);
  c.fill();
  c.beginPath();
  c.moveTo(X(S.pos[0]), Z(S.pos[2]));
  c.lineTo(X(S.pos[0]) + f[0] * 12 * dpr, Z(S.pos[2]) + f[2] * 12 * dpr);
  c.stroke();
}

function drawScore() {
  fitCanvas(score);
  const W = score.width, H = score.height;
  const dpr = window.devicePixelRatio || 1;
  const c = kctx;
  c.clearRect(0, 0, W, H);
  const top = 24 * dpr, bot = 18 * dpr;
  c.font = `${10 * dpr}px system-ui, sans-serif`;
  c.textAlign = 'center';
  if (S.mode === 'echo') {
    // Time since the call runs left to right; each bar is one echo.
    const cs = SOUND / S.slow;
    const maxDelay = (2 * S.range) / cs;
    const step = S.range > 16 ? 5 : S.range > 8 ? 2 : 1;
    for (let m = 0; m <= S.range; m += step) {
      const x = ((2 * m) / cs / maxDelay) * (W - 20 * dpr) + 10 * dpr;
      c.strokeStyle = '#262a32';
      c.beginPath();
      c.moveTo(x, top);
      c.lineTo(x, H - bot);
      c.stroke();
      c.fillStyle = '#7d848f';
      c.fillText(`${m} m`, x, H - 5 * dpr);
    }
    const peak = Math.max(0.05, ...S.echoes.map((e) => e.gain));
    for (const e of S.echoes) {
      const x = (e.delay / maxDelay) * (W - 20 * dpr) + 10 * dpr;
      const h = Math.sqrt(e.gain / peak) * (H - top - bot);
      c.fillStyle = e.az < -0.1 ? '#5fd0c5' : e.az > 0.1 ? '#e8788a' : '#f2b84b';
      c.fillRect(x - 1.5 * dpr + e.az * 4 * dpr, H - bot - h, 3 * dpr, h);
    }
    if (S.playing) {
      const x = ((synth.now - S.lastCall) / maxDelay) * (W - 20 * dpr) + 10 * dpr;
      if (x >= 0 && x <= W) {
        c.strokeStyle = '#fff';
        c.beginPath();
        c.moveTo(x, top);
        c.lineTo(x, H - bot);
        c.stroke();
      }
    }
  } else {
    // One mark per direction: left to right is where, height is pitch.
    for (let i = 0; i <= 12; i++) {
      const y = H - bot - (i / 12) * (H - top - bot);
      c.strokeStyle = '#262a32';
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }
    for (const t of S.tones) {
      const x = W / 2 + (t.az / (60 * DEG)) * (W / 2 - 30 * dpr) + (t.el / (25 * DEG)) * 9 * dpr;
      const y = H - bot - t.p * (H - top - bot);
      c.fillStyle = MAT[t.mat].color;
      c.fillRect(x - 12 * dpr, y - 2 * dpr, 24 * dpr, 4 * dpr);
    }
  }
}

function draw() {
  drawStage();
  drawScore();
  requestAnimationFrame(draw);
}

// ---------- Controls ----------

function readout() {
  const n = S.slow;
  const ms = ((2 / SOUND) * n * 1000).toFixed(0);
  const parts = [
    n === 1
      ? 'Sound at its real speed, 343 m/s. An echo from 1 m away is back in 6 ms, too soon to hear apart from the call.'
      : `Sound travels at ${(SOUND / n).toFixed(0)} m/s here, not 343. An echo from 1 m away takes ${ms} ms to come back, not 6 ms.`,
    `Slowing a bat's 80 to 40 kHz chirp by the same amount puts it at ${(80 / n).toFixed(1)} to ${(40 / n).toFixed(1)} kHz${80 / n > 16 ? ', still too high to hear' : ''}.`,
  ];
  if (S.call !== 'click') parts.push(`Your ${Math.round(S.len * 1000)} ms call stands for one lasting ${((S.len * 1000) / n).toFixed(1)} ms.`);
  $('readout').textContent = parts.join(' ');
}

function refresh() {
  document.querySelectorAll('[data-mode]').forEach((el) => { el.hidden = el.dataset.mode !== S.mode; });
  document.querySelectorAll('[data-rate]').forEach((el) => { el.hidden = el.dataset.rate !== S.rateMode; });
  $('modeHint').textContent = S.mode === 'echo'
    ? 'How a bat does it. The gap between your call and an echo is the distance. Louder and fuller echoes are bigger surfaces; leaves come back smeared.'
    : 'How some sonar aids for blind people do it. No waiting: each direction hums at a pitch set by how far away the nearest thing is, from A440 to A880.';
  $('scoreLabel').textContent = S.mode === 'echo'
    ? 'Echoes from the last call, by how far away they came from (teal left, amber ahead, pink right)'
    : 'Pitch in each direction you are listening in (left to right)';
  readout();
}

function slider(id, outId, fmt, set, after) {
  $(id).oninput = (e) => {
    const v = Number(e.target.value);
    set(v);
    if (outId) $(outId).textContent = fmt(v);
    if (after) after();
  };
}
const pct = (v) => `${Math.round(v * 100)}%`;

function buildUI() {
  for (const sc of SCENES) {
    const b = document.createElement('button');
    b.dataset.name = sc.name;
    b.textContent = sc.name;
    b.onclick = () => loadScene(sc);
    $('scenes').append(b);
  }
  $('play').onclick = () => (S.playing ? stop() : start());
  $('show').onchange = (e) => { S.show = e.target.value; };
  $('cruise').onchange = (e) => { S.cruise = e.target.checked; };
  $('mode').onchange = (e) => {
    S.mode = e.target.value;
    synth.allOff();
    S.echoes = [];
    S.tones = [];
    refresh();
  };
  $('call').onchange = (e) => { S.call = e.target.value; if (G.vol) makeCalls(); readout(); };
  $('rateMode').onchange = (e) => { S.rateMode = e.target.value; S.nextCall = 0; refresh(); };
  $('doppler').onchange = (e) => { S.doppler = e.target.checked; };
  $('nearHigh').onchange = (e) => { S.nearHigh = e.target.checked; };
  $('bins').onchange = (e) => { S.bins = Number(e.target.value); };
  slider('speed', 'speedOut', (v) => `${v.toFixed(1)} m/s`, (v) => { S.speed = v; });
  slider('slow', 'slowOut', (v) => `${v}×`, (v) => { S.slow = v; S.nextCall = 0; }, () => { if (G.vol) makeCalls(); readout(); });
  slider('len', 'lenOut', (v) => `${v} ms`, (v) => { S.len = v / 1000; }, () => { if (G.vol) makeCalls(); readout(); });
  slider('rate', 'rateOut', String, (v) => { S.rate = v; });
  slider('self', 'selfOut', pct, (v) => { S.self = v; }, applyAudio);
  slider('range', 'rangeOut', (v) => `${v} m`, (v) => { S.range = v; });
  slider('atten', 'attenOut', pct, (v) => { S.atten = v; });
  slider('vol', 'volOut', pct, (v) => { S.vol = v; }, applyAudio);

  const KEYS = {
    ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', ArrowLeft: 'left', a: 'left',
    ArrowRight: 'right', d: 'right', r: 'up', f: 'down',
  };
  const onKey = (down) => (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = KEYS[e.key] || KEYS[e.key.toLowerCase()];
    if (!k || !S.playing) return;
    e.preventDefault();
    S.keys[k] = down;
  };
  document.addEventListener('keydown', onKey(true));
  document.addEventListener('keyup', onKey(false));
  document.querySelectorAll('#pad button').forEach((b) => {
    const set = (v) => (e) => {
      e.preventDefault();
      if (S.playing) S.keys[b.dataset.k] = v;
    };
    b.addEventListener('pointerdown', set(true));
    b.addEventListener('pointerup', set(false));
    b.addEventListener('pointerleave', set(false));
    b.addEventListener('pointercancel', set(false));
  });
}

buildUI();
loadScene(SCENES[0]);
refresh();
setInterval(tick, 16);
requestAnimationFrame(draw);

// For poking at things from the console.
window.batSonar = { S, synth, G, SCENES, cast };
