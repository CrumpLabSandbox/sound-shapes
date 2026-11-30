// Head model: one sound placed anywhere around a listener's head, with the
// sound at each ear worked out from the physics, and tests of how small a
// change in direction, height or distance the listener can hear.
//
// Positions: direction is degrees clockwise from straight ahead seen from
// above (so +90 is to the right), height is degrees above ear level, and
// distance is metres from the middle of the head.

import { makeIR } from './space.js';
import { SOUNDS, soundBuffer } from './head-sounds.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const HEAD = 0.0875, C = 343, R_MIN = 0.12, R_MAX = 100;
const ROOM = { x: 4, z: 5, floor: -1.6, ceil: 1.4 };

const S = {
  sound: 'fly',
  pos: { az: 40, el: 0, r: 1 },
  home: { az: 40, el: 0, r: 1 },
  move: 'still', speed: 1, t: 0, yaw: 0,
  engine: 'hrtf', pinna: true,
  level: true, near: true, air: true, delay: true, env: 'ground', wet: 1,
  ear: { k: 1.5, size: 1 }, mouseTurn: false,
  playing: false, test: null, hideDot: false, trail: [], drag: null, mark: null,
};
const G = { paths: [] };
try { Object.assign(S.ear, JSON.parse(localStorage.getItem('headModelEars')) || {}); } catch { /* defaults */ }
let ctx = null;

// ---------- Geometry ----------

const toVec = (p) => {
  const ce = Math.cos(p.el * DEG);
  return [p.r * ce * Math.sin(p.az * DEG), p.r * Math.sin(p.el * DEG), p.r * ce * Math.cos(p.az * DEG)];
};
const toPos = (v) => {
  const r = Math.hypot(v[0], v[1], v[2]) || 1e-6;
  return { az: Math.atan2(v[0], v[2]) / DEG, el: Math.asin(clamp(v[1] / r, -1, 1)) / DEG, r };
};
// From the world into the head's own frame (x right, y up, z ahead).
const toHead = (v) => {
  const c = Math.cos(S.yaw * DEG), s = Math.sin(S.yaw * DEG);
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
};
// How far the sound travels to each ear of a spherical head: straight if
// the ear can see the source, otherwise to the sphere's edge and round it.
function earPaths(h) {
  const r = Math.max(HEAD + 0.02, Math.hypot(h[0], h[1], h[2]));
  const ux = h[0] / (Math.hypot(h[0], h[1], h[2]) || 1);
  const one = (s) => {
    const cosT = clamp(s * ux, -1, 1);
    return cosT >= HEAD / r ? Math.sqrt(r * r + HEAD * HEAD - 2 * HEAD * r * cosT) : Math.sqrt(r * r - HEAD * HEAD) + HEAD * (Math.acos(cosT) - Math.acos(HEAD / r));
  };
  return { r, left: one(-1), right: one(1) };
}

// The colouring the outer ear and body give a sound from direction u (a
// unit vector in the head's frame), as filter settings. These are the real
// cues to height and to front against behind, drawn from the hearing
// literature, with two things the listener can adjust: how strong they are
// (1 is roughly natural, more is exaggerated), and the size of the ear,
// which slides every frequency up for small ears and down for large ones.
//
//   in front: a sharp notch that climbs from about 6 kHz below you to
//     10 kHz above you, and a little extra presence around 3.5 kHz;
//   above: a lift around 8 kHz (the band that sounds "overhead");
//   below: less treble, as the body gets in the way;
//   behind: less treble, as the ear flap gets in the way, and a little
//     more around 1 kHz.
function earCues(u, ear = S.ear) {
  const k = ear.k, sz = ear.size;
  const sinEl = clamp(u[1], -1, 1), el = Math.asin(sinEl) / DEG;
  const front = Math.max(0, u[2]), back = Math.max(0, -u[2]);
  return {
    notchHz: clamp(8000 * sz * Math.pow(2, (el / 90) * 0.75), 3000, 16000),
    notchDb: -Math.min(24, 11 * k * front * clamp((75 - el) / 25, 0, 1)),
    upHz: clamp(8000 * sz, 4000, 14000),
    upDb: Math.min(15, 8 * k * Math.max(0, sinEl)),
    shelfHz: 3000 * sz,
    shelfDb: -Math.min(30, 8 * k * Math.max(0, -sinEl) + 9 * k * back),
    presHz: 3500 * sz,
    presDb: Math.min(10, 4 * k * front),
    backDb: Math.min(8, 3 * k * back),
  };
}

// ---------- Sound ----------

// One route from the source to the head: the direct sound, or one echo.
class Path {
  constructor(engine) {
    this.engine = engine;
    this.in = new GainNode(ctx, { gain: 0 });
    this.air1 = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 3000, gain: 0 });
    this.air2 = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 9000, gain: 0 });
    this.lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.5 });
    this.delay = new DelayNode(ctx, { maxDelayTime: 1, delayTime: 0 });
    // The outer ear's colouring, made adjustable (see earCues below).
    this.notch = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 8000, Q: 5, gain: 0 });
    this.up = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 8000, Q: 1.2, gain: 0 });
    this.shelf = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 3000, gain: 0 });
    this.pres = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 3500, Q: 1, gain: 0 });
    this.back = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1000, Q: 1.2, gain: 0 });
    const chain = [this.in, this.air1, this.air2, this.lp, this.notch, this.up, this.shelf, this.pres, this.back, this.delay];
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    if (engine === 'hrtf') {
      this.pan = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', rolloffFactor: 0, positionZ: -1 });
      const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
      this.gl = new GainNode(ctx); this.gr = new GainNode(ctx);
      this.delay.connect(this.pan); this.pan.connect(split);
      split.connect(this.gl, 0); split.connect(this.gr, 1);
      this.gl.connect(merge, 0, 0); this.gr.connect(merge, 0, 1);
      this.out = merge;
    } else if (engine === 'sphere') {
      this.node = new AudioWorkletNode(ctx, 'head-path', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit' });
      this.delay.connect(this.node);
      this.out = this.node;
    } else {
      this.sp = new StereoPannerNode(ctx);
      this.delay.connect(this.sp);
      this.out = this.sp;
    }
    this.out.connect(G.mix);
  }

  // h: where this route's sound seems to come from, in the head's frame.
  set(h, amp, cut, tau) {
    const t = ctx.currentTime;
    const e = earPaths(h), r = e.r;
    const to = (param, v, k = tau) => param.setTargetAtTime(v, t, k);
    to(this.in.gain, amp * (S.level ? 1 / Math.max(r, R_MIN) : 1));
    // Air soaks up treble: roughly 0.02 dB a metre at 3 kHz and 0.1 dB a
    // metre at 9 kHz in ordinary indoor air.
    to(this.air1.gain, S.air ? -Math.min(30, 0.02 * r) : 0);
    to(this.air2.gain, S.air ? -Math.min(40, 0.1 * r) : 0);
    to(this.lp.frequency, cut);
    to(this.delay.delayTime, S.delay ? Math.min(0.95, r / C) : 0, Math.max(tau, 0.04));
    const u = [h[0] / r, h[1] / r, h[2] / r];
    const q = earCues(u);
    to(this.notch.frequency, q.notchHz); to(this.notch.gain, q.notchDb);
    to(this.up.frequency, q.upHz); to(this.up.gain, q.upDb);
    to(this.shelf.frequency, q.shelfHz); to(this.shelf.gain, q.shelfDb);
    to(this.pres.frequency, q.presHz); to(this.pres.gain, q.presDb);
    to(this.back.gain, q.backDb);
    if (this.pan) {
      to(this.pan.positionX, u[0]); to(this.pan.positionY, u[1]); to(this.pan.positionZ, -u[2]);
      to(this.gl.gain, S.near ? Math.min(4, r / e.left) : 1);
      to(this.gr.gain, S.near ? Math.min(4, r / e.right) : 1);
    } else if (this.node) {
      const p = this.node.parameters;
      to(p.get('x'), h[0]); to(p.get('y'), h[1]); to(p.get('z'), h[2]);
      p.get('near').value = S.near ? 1 : 0;
      p.get('ears').value = S.pinna ? 1 : 0;
    } else {
      to(this.sp.pan, clamp(u[0], -1, 1));
    }
  }

  off(tau = 0.03) { this.in.gain.setTargetAtTime(0, ctx.currentTime, tau); }
  dispose() { try { this.out.disconnect(); this.in.disconnect(); } catch { /* gone */ } }
}

async function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('js/head-worklet.js');
    G.mix = new GainNode(ctx, { gain: 1 });
    G.vol = new GainNode(ctx, { gain: +$('vol').value });
    // A limiter and a soft ceiling only: nothing that would even out the
    // loudness differences that carry distance.
    const lim = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 2, ratio: 20, attack: 0.001, release: 0.08 });
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = 0.89 * Math.tanh((i / 1024 - 1) / 0.89);
    clip.curve = curve;
    clip.oversample = '2x';
    G.mix.connect(G.vol); G.vol.connect(lim); lim.connect(clip); clip.connect(ctx.destination);
    const split = ctx.createChannelSplitter(2);
    G.vol.connect(split);
    G.anL = new AnalyserNode(ctx, { fftSize: 4096 }); G.anR = new AnalyserNode(ctx, { fftSize: 4096 });
    split.connect(G.anL, 0); split.connect(G.anR, 1);
    G.gate = new GainNode(ctx, { gain: 0 });
    G.conv = new ConvolverNode(ctx, { buffer: makeIR(ctx, 0.6) });
    G.wet = new GainNode(ctx, { gain: 0 });
    G.gate.connect(G.wet); G.wet.connect(G.conv); G.conv.connect(G.mix);
    buildPaths();
  }
  if (ctx.state !== 'running') await ctx.resume();
}

function buildPaths() {
  for (const p of G.paths) p.dispose();
  G.paths = Array.from({ length: 7 }, () => new Path(S.engine));
  for (const p of G.paths) G.gate.connect(p.in);
}

function startSource() {
  if (G.src) { try { G.src.stop(); } catch { /* not started */ } }
  G.src = new AudioBufferSourceNode(ctx, { buffer: soundBuffer(ctx, S.sound), loop: true });
  G.src.connect(G.gate);
  G.src.start();
}

// The source, kept inside the room when there is one.
function worldVec(p = S.pos) {
  const v = toVec(p);
  if (S.env !== 'room') return v;
  return [clamp(v[0], -ROOM.x + 0.15, ROOM.x - 0.15), clamp(v[1], ROOM.floor + 0.1, ROOM.ceil - 0.1), clamp(v[2], -ROOM.z + 0.15, ROOM.z - 0.15)];
}

// Send the current position to every route.
function apply(tau = 0.03, p = S.pos, rove = 1) {
  if (!ctx) return;
  const v = worldVec(p);
  G.paths[0].set(toHead(v), rove, 20000, tau);
  const floor = [v[0], 2 * ROOM.floor - v[1], v[2]];
  if (S.env === 'ground') {
    G.paths[1].set(toHead(floor), 0.6 * rove, 5000, tau);
    for (let i = 2; i < 7; i++) G.paths[i].off();
  } else if (S.env === 'room') {
    const images = [[floor, 0.5], [[v[0], 2 * ROOM.ceil - v[1], v[2]], 0.6], [[2 * ROOM.x - v[0], v[1], v[2]], 0.7], [[-2 * ROOM.x - v[0], v[1], v[2]], 0.7], [[v[0], v[1], 2 * ROOM.z - v[2]], 0.7], [[v[0], v[1], -2 * ROOM.z - v[2]], 0.7]];
    images.forEach(([im, k], i) => G.paths[i + 1].set(toHead(im), k * rove, 6000, tau));
  } else {
    for (let i = 1; i < 7; i++) G.paths[i].off();
  }
  // The room's lingering echo is equally loud wherever the source is, so a
  // far source is mostly echo and a near one mostly direct sound.
  G.wet.gain.setTargetAtTime(S.env === 'room' ? 0.1 * S.wet * rove : 0, ctx.currentTime, 0.05);
}

async function play(on) {
  if (on) {
    await ensureAudio();
    startSource();
    apply(0.005);
    G.gate.gain.setTargetAtTime(1, ctx.currentTime + 0.05, 0.02);
  } else if (ctx) {
    G.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
  }
  S.playing = on;
  $('play').textContent = on ? 'Stop' : 'Play';
}

// ---------- Movement ----------

function moveSource(dt) {
  if (S.move === 'still' || S.test) return;
  S.t += dt * S.speed;
  const t = S.t, h = S.home;
  if (S.move === 'wander') {
    const v = [0.5 * Math.sin(0.7 * t) + 0.3 * Math.sin(1.9 * t + 1), 0.25 * Math.sin(0.9 * t + 2) + 0.15 * Math.sin(2.3 * t), 0.5 * Math.sin(0.6 * t + 0.5) + 0.3 * Math.sin(1.7 * t + 3)];
    S.pos = toPos(v);
    S.pos.r = Math.max(S.pos.r, 0.14);
  } else if (S.move === 'orbit') {
    S.pos = { az: wrapDeg(h.az + 60 * t), el: h.el, r: h.r };
  } else if (S.move === 'flyby') {
    const u = (t % 5) / 5;
    S.pos = toPos([0.3, 0.05, 16 - 32 * Math.min(1, u * 1.25)]);
  } else if (S.move === 'approach') {
    const u = (1 - Math.cos(0.5 * t)) / 2;
    S.pos = { az: h.az, el: h.el, r: Math.exp(Math.log(0.15) + u * (Math.log(30) - Math.log(0.15))) };
  } else if (S.move === 'over') {
    const u = ((1 - Math.cos(0.4 * t)) / 2) * 220 - 20;
    S.pos = u <= 90 ? { az: h.az, el: u, r: h.r } : { az: wrapDeg(h.az + 180), el: 180 - u, r: h.r };
  }
  showPos();
}

// ---------- Controls ----------

const distFrom = (v) => R_MIN * Math.pow(R_MAX / R_MIN, v);
const distTo = (r) => Math.log(r / R_MIN) / Math.log(R_MAX / R_MIN);
const fmtDist = (r) => (r < 1 ? `${Math.round(r * 100)} cm` : r < 10 ? `${r.toFixed(1)} m` : `${Math.round(r)} m`);
function fmtAz(a) {
  const d = Math.round(wrapDeg(a));
  return d === 0 ? 'straight ahead' : Math.abs(d) === 180 ? 'behind' : `${Math.abs(d)}° ${d > 0 ? 'right' : 'left'}`;
}
const fmtEl = (e) => (Math.round(e) === 0 ? 'ear level' : `${Math.abs(Math.round(e))}° ${e > 0 ? 'up' : 'down'}`);

function showPos() {
  const p = S.pos;
  $('az').value = wrapDeg(p.az); $('el').value = p.el; $('dist').value = distTo(clamp(p.r, R_MIN, R_MAX));
  $('azOut').textContent = fmtAz(p.az); $('elOut').textContent = fmtEl(p.el); $('distOut').textContent = fmtDist(p.r);
}

function readout() {
  const v = worldVec(), h = toHead(v), e = earPaths(h);
  const itd = ((e.left - e.right) / C) * 1000, near = 20 * Math.log10(e.left / e.right);
  const level = -20 * Math.log10(Math.max(e.r, R_MIN));
  const lines = [
    `<b>${fmtDist(e.r)} away.</b> ${level >= 0 ? `${level.toFixed(0)} dB louder` : `${(-level).toFixed(0)} dB quieter`} than at 1 m.`,
    `Takes ${((e.r / C) * 1000).toFixed(e.r < 3 ? 1 : 0)} thousandths of a second to arrive.`,
    Math.abs(itd) < 0.01 ? 'Reaches both ears together.' : `Reaches the ${itd > 0 ? 'right' : 'left'} ear ${Math.abs(itd).toFixed(2)} thousandths of a second first.`,
    Math.abs(near) > 0.5 ? `Being this close makes it ${Math.abs(near).toFixed(0)} dB louder in the ${near > 0 ? 'right' : 'left'} ear, on top of the head's shadow.` : '',
    e.r > 15 ? `The air has taken ${Math.min(40, 0.1 * e.r).toFixed(0)} dB off the top treble.` : '',
  ];
  $('readout').innerHTML = lines.filter(Boolean).join('<br>');
}

function setPos(p, isHome = true) {
  S.pos = { az: wrapDeg(p.az), el: clamp(p.el, -80, 90), r: clamp(p.r, R_MIN, R_MAX) };
  if (isHome) S.home = { ...S.pos };
  showPos();
  apply();
}

const ENGINE_HINT = {
  hrtf: 'The browser\'s built-in ear filters, measured with microphones in the ears of real people. They are someone else\'s ears, so left and right are good and up, down, front and back are rougher. This page adds the distance physics around them.',
  sphere: 'Worked out from scratch: the head as a ball the sound has to bend round (timing and shadow for each ear, right for any distance), plus five tiny echoes standing in for the outer ear. Simpler than real ears, but every part is physics you can switch off.',
  pan: 'Ordinary stereo panning, for comparison. No timing difference, no shadow, no height, no front or back.',
};

function syncUI() {
  document.querySelectorAll('[data-engine]').forEach((e) => { e.hidden = e.dataset.engine !== S.engine; });
  document.querySelectorAll('[data-env]').forEach((e) => { e.hidden = e.dataset.env !== S.env; });
  $('engineHint').textContent = ENGINE_HINT[S.engine];
  document.querySelectorAll('#sounds button').forEach((b) => b.classList.toggle('on', b.dataset.id === S.sound));
  $('soundHint').textContent = SOUNDS.find((s) => s.id === S.sound).hint;
}

for (const s of SOUNDS) {
  const b = document.createElement('button');
  b.textContent = s.name;
  b.dataset.id = s.id;
  b.addEventListener('click', async () => { S.sound = s.id; syncUI(); if (S.playing || S.test) { await ensureAudio(); startSource(); } else play(true); });
  $('sounds').append(b);
}

$('az').addEventListener('input', () => { S.move = 'still'; $('move').value = 'still'; setPos({ ...S.pos, az: +$('az').value }); });
$('el').addEventListener('input', () => { S.move = 'still'; $('move').value = 'still'; setPos({ ...S.pos, el: +$('el').value }); });
$('dist').addEventListener('input', () => { S.move = 'still'; $('move').value = 'still'; setPos({ ...S.pos, r: distFrom(+$('dist').value) }); });
$('move').addEventListener('change', () => { S.move = $('move').value; S.t = 0; S.trail = []; if (S.move !== 'still' && !S.playing) play(true); });
$('speed').addEventListener('input', () => { S.speed = +$('speed').value; $('speedOut').textContent = `${S.speed.toFixed(1)}×`; });
$('yaw').addEventListener('input', () => { S.yaw = +$('yaw').value; $('yawOut').textContent = `${S.yaw}°`; apply(); });
$('play').addEventListener('click', () => play(!S.playing));
$('vol').addEventListener('input', () => { $('volOut').textContent = `${Math.round($('vol').value * 100)}%`; if (ctx) G.vol.gain.setTargetAtTime(+$('vol').value, ctx.currentTime, 0.03); });
$('engine').addEventListener('change', () => { S.engine = $('engine').value; syncUI(); if (ctx) { buildPaths(); apply(0.005); } });
$('pinna').addEventListener('change', () => { S.pinna = $('pinna').checked; apply(); });
for (const [id, key] of [['pLevel', 'level'], ['pNear', 'near'], ['pAir', 'air'], ['pDelay', 'delay']]) $(id).addEventListener('change', () => { S[key] = $(id).checked; apply(); });
$('env').addEventListener('change', () => { S.env = $('env').value; syncUI(); apply(); });
$('wet').addEventListener('input', () => { S.wet = +$('wet').value; $('wetOut').textContent = `${Math.round(S.wet * 100)}%`; apply(); });

// ---------- The map ----------

const stage = $('stage');
const g = stage.getContext('2d');
let V = { cx: 0, cy: 0, R: 1, ex: 0, ey: 0, eR: 1, dpr: 1 };
const mapR = (r) => (V.R * Math.log(clamp(r, 0.06, R_MAX) / 0.06)) / Math.log(R_MAX / 0.06);
const mapXY = (az, r) => [V.cx + mapR(r) * Math.sin(az * DEG), V.cy - mapR(r) * Math.cos(az * DEG)];

function draw() {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = Math.round(rect.width * dpr), H = Math.round(rect.height * dpr);
  if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
  V = { cx: W * 0.44, cy: H * 0.5, R: Math.min(W * 0.4, H * 0.46), ex: W * 0.93, ey: H * 0.5, eR: H * 0.36, dpr };
  g.clearRect(0, 0, W, H);
  g.font = `${11 * dpr}px system-ui`;
  g.textAlign = 'left';
  g.lineWidth = dpr;
  for (const r of [0.3, 1, 3, 10, 30, 100]) {
    g.strokeStyle = r === 1 ? '#3b4250' : '#262b33';
    g.beginPath(); g.arc(V.cx, V.cy, mapR(r), 0, 7); g.stroke();
    g.fillStyle = '#6d737d';
    g.fillText(fmtDist(r), V.cx + 4 * dpr, V.cy - mapR(r) + 12 * dpr);
  }
  g.strokeStyle = '#262b33';
  g.beginPath(); g.moveTo(V.cx - V.R, V.cy); g.lineTo(V.cx + V.R, V.cy); g.moveTo(V.cx, V.cy - V.R); g.lineTo(V.cx, V.cy + V.R); g.stroke();
  if (S.env === 'room') {
    g.strokeStyle = '#5a6170';
    g.beginPath();
    const corners = [[-ROOM.x, -ROOM.z], [ROOM.x, -ROOM.z], [ROOM.x, ROOM.z], [-ROOM.x, ROOM.z], [-ROOM.x, -ROOM.z]];
    for (let c = 0; c < 4; c++) for (let k = 0; k <= 20; k++) {
      const x = corners[c][0] + ((corners[c + 1][0] - corners[c][0]) * k) / 20, z = corners[c][1] + ((corners[c + 1][1] - corners[c][1]) * k) / 20;
      const [px, py] = mapXY(Math.atan2(x, z) / DEG, Math.hypot(x, z));
      if (c === 0 && k === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
  }
  // What the tests have found: the smallest change heard at each spot.
  for (const r of results()) {
    if (r.jnd == null || (r.dim !== 'az' && r.dim !== 'dist')) continue;
    g.strokeStyle = 'rgba(95,208,197,0.9)';
    g.lineWidth = 3 * dpr;
    g.beginPath();
    if (r.dim === 'az') g.arc(V.cx, V.cy, mapR(r.r), (r.az - r.jnd - 90) * DEG, (r.az + r.jnd - 90) * DEG);
    else if (r.dim === 'dist') { const a = mapXY(r.az, r.r / (1 + r.jnd)), b = mapXY(r.az, r.r * (1 + r.jnd)); g.moveTo(...a); g.lineTo(...b); }
    g.stroke();
    g.lineWidth = dpr;
  }
  // The head, seen from above, nose first.
  const hr = mapR(HEAD) + 6 * dpr, y = S.yaw * DEG;
  g.save();
  g.translate(V.cx, V.cy);
  g.rotate(y);
  g.fillStyle = '#e9e6df';
  g.beginPath(); g.moveTo(-hr * 0.25, -hr * 0.9); g.lineTo(0, -hr * 1.45); g.lineTo(hr * 0.25, -hr * 0.9); g.fill();
  g.beginPath(); g.ellipse(-hr, 0, hr * 0.2, hr * 0.38, 0, 0, 7); g.ellipse(hr, 0, hr * 0.2, hr * 0.38, 0, 0, 7); g.fill();
  g.fillStyle = '#3a3f49';
  g.strokeStyle = '#e9e6df';
  g.lineWidth = 1.5 * dpr;
  g.beginPath(); g.arc(0, 0, hr, 0, 7); g.fill(); g.stroke();
  g.restore();
  // Height, on its own scale at the right.
  const elY = (el) => V.ey - (el / 90) * V.eR;
  g.strokeStyle = '#3b4250';
  g.lineWidth = dpr;
  g.beginPath(); g.moveTo(V.ex, elY(90)); g.lineTo(V.ex, elY(-80)); g.stroke();
  g.fillStyle = '#6d737d';
  g.textAlign = 'right';
  for (const [el, text] of [[90, 'overhead'], [45, '45° up'], [0, 'ear level'], [-45, '45° down']]) {
    g.beginPath(); g.moveTo(V.ex - 5 * dpr, elY(el)); g.lineTo(V.ex + 5 * dpr, elY(el)); g.stroke();
    g.fillText(text, V.ex - 9 * dpr, elY(el) + 4 * dpr);
  }
  g.textAlign = 'left';
  $('where').textContent = S.hideDot ? 'The sound is hidden' : `${fmtAz(S.pos.az)} · ${fmtEl(S.pos.el)} · ${fmtDist(S.pos.r)}`;
  if (S.mark) {
    g.strokeStyle = '#5fd0c5';
    g.lineWidth = 2 * dpr;
    for (const [az, col] of S.mark) { const [px, py] = mapXY(az, S.pos.r); g.strokeStyle = col; g.beginPath(); g.arc(px, py, 9 * dpr, 0, 7); g.stroke(); }
  }
  if (S.hideDot) return;
  const p = toPos(worldVec());
  const [sx, sy] = mapXY(p.az, p.r);
  if (S.move !== 'still') {
    S.trail.push([sx, sy]);
    if (S.trail.length > 50) S.trail.shift();
    g.strokeStyle = 'rgba(242,184,75,0.35)';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    S.trail.forEach(([x, yy], i) => (i ? g.lineTo(x, yy) : g.moveTo(x, yy)));
    g.stroke();
  }
  g.fillStyle = '#f2b84b';
  g.beginPath(); g.arc(sx, sy, (7 + 4 * Math.sin(p.el * DEG)) * dpr, 0, 7); g.fill();
  g.beginPath(); g.arc(V.ex, elY(p.el), 7 * dpr, 0, 7); g.fill();
}

function pointerPos(e) {
  const r = stage.getBoundingClientRect();
  return [(e.clientX - r.left) * V.dpr, (e.clientY - r.top) * V.dpr];
}
function dragTo(x, y) {
  if (S.drag === 'el') {
    setPos({ ...S.pos, el: clamp(((V.ey - y) / V.eR) * 90, -80, 90) });
  } else {
    const d = Math.hypot(x - V.cx, y - V.cy);
    const r = 0.06 * Math.pow(R_MAX / 0.06, clamp(d / V.R, 0, 1));
    setPos({ ...S.pos, az: Math.atan2(x - V.cx, V.cy - y) / DEG, r });
  }
}
stage.addEventListener('pointerdown', (e) => {
  const [x, y] = pointerPos(e);
  if (S.test) { if (S.test.click) S.test.click(Math.atan2(x - V.cx, V.cy - y) / DEG); return; }
  stage.setPointerCapture(e.pointerId);
  S.drag = x > V.cx + V.R + 10 * V.dpr ? 'el' : 'map';
  S.move = 'still'; $('move').value = 'still';
  dragTo(x, y);
  if (!S.playing) play(true);
});
stage.addEventListener('pointermove', (e) => {
  if (S.drag) return dragTo(...pointerPos(e));
  if (!S.mouseTurn) return;
  // Moving the mouse across the map turns the head, up to a quarter turn each way.
  S.yaw = Math.round(clamp(((pointerPos(e)[0] - V.cx) / V.R) * 90, -90, 90));
  $('yaw').value = S.yaw; $('yawOut').textContent = `${S.yaw}°`;
  if (S.test && S.test.live) apply(0.02, S.test.live); else if (!S.test) apply(0.02);
});
stage.addEventListener('pointerup', () => { S.drag = null; });

// ---------- Tests ----------

const KEY = 'headModelResults';
function results() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
function saveResult(r) {
  const all = results();
  all.push({ ...r, ears: S.engine, cues: S.ear.k, size: +S.ear.size.toFixed(2), turn: S.mouseTurn, sound: S.sound, place: S.env, at: new Date().toISOString().slice(0, 16) });
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
  showResults();
}
const EARS = { hrtf: 'measured ears', sphere: 'computed head', pan: 'plain stereo' };
const WHAT = { az: 'Direction', el: 'Height', dist: 'Distance', where: 'Where is it?', updown: 'Above or below?', frontback: 'Front or behind?', earsize: 'Ear size' };
const withText = (r) => `${EARS[r.ears]}${r.cues != null ? `, ear cues ${r.cues}×, size ${r.size}` : ''}${r.turn ? ', head turning' : ''}, ${SOUNDS.find((x) => x.id === r.sound).name.toLowerCase()}, ${{ ground: 'outdoors', room: 'room', none: 'no echoes' }[r.place]}`;
const spotText = (r) => r.spot || (r.dim === 'where' ? `all round, ${fmtDist(r.r)}` : `${fmtAz(r.az)}, ${fmtEl(r.el)}, ${fmtDist(r.r)}`);
function showResults() {
  const all = results();
  $('results').innerHTML = all.length
    ? '<tr><th>Test</th><th>At</th><th>Result</th><th>With</th></tr>' + all.slice().reverse().map((r) => `<tr><td>${WHAT[r.dim]}</td><td>${spotText(r)}</td><td>${r.text}</td><td>${withText(r)}</td></tr>`).join('')
    : '';
  $('copyResults').hidden = $('clearResults').hidden = !all.length;
}
$('clearResults').addEventListener('click', () => { localStorage.removeItem(KEY); showResults(); });
$('copyResults').addEventListener('click', async () => {
  const text = results().map((r) => `${r.at}\t${WHAT[r.dim]}\t${spotText(r)}\t${r.text}\t${withText(r)}${r.detail ? `\t${r.detail}` : ''}`).join('\n');
  try { await navigator.clipboard.writeText(text); $('copyResults').textContent = 'Copied'; } catch { $('copyResults').textContent = 'Could not copy'; }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function say(html) { $('trial').innerHTML = html; }
function answers(list) {
  $('answers').innerHTML = '';
  for (const [label, fn] of list) { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', fn); $('answers').append(b); }
}

// Play the sound from one place for a moment, silent before and after.
async function burst(p, dur, roveDb = 0) {
  G.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
  await sleep(60);
  apply(0.003, p, Math.pow(10, roveDb / 20));
  await sleep(120);
  G.gate.gain.setTargetAtTime(1, ctx.currentTime, 0.008);
  await sleep(dur * 1000);
  G.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
  await sleep(80);
}

async function beginTest() {
  await ensureAudio();
  if (!G.src) startSource();
  S.playing = false; $('play').textContent = 'Play';
  S.move = 'still'; $('move').value = 'still';
  if (!S.mouseTurn) { S.yaw = 0; $('yaw').value = 0; $('yawOut').textContent = '0°'; }
  G.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
}
function endTest() {
  S.test = null; S.hideDot = false; S.mark = null;
  answers([]);
  apply();
}

// The words for "the second sound was this way" depend on where you are
// listening: a sound at your side moves forward and back, not left and right.
function labels(dim, ref) {
  if (dim === 'el') return ['Higher', 'Lower'];
  if (dim === 'dist') return ['Farther', 'Nearer'];
  const a = wrapDeg(ref.az);
  if (Math.abs(a) <= 45) return ['To the right', 'To the left'];
  if (Math.abs(a) >= 135) return ['To the left', 'To the right'];
  return a > 0 ? ['Farther back', 'Farther forward'] : ['Farther forward', 'Farther back'];
}

const START = { az: 16, el: 30, dist: 0.6 }, LIMIT = { az: [0.25, 60], el: [0.5, 70], dist: [0.01, 2] };
const fmtDelta = (dim, d) => (dim === 'dist' ? `${Math.round(d * 100)}%` : `${d < 3 ? d.toFixed(1) : Math.round(d)}°`);

// One staircase at one spot. Two right in a row makes it harder, one wrong
// makes it easier, so it settles where you are right about 71% of the time.
function staircase(dim, ref, maxRev) {
  return new Promise((resolve) => {
    const T = { dim, ref, delta: START[dim], streak: 0, lastDir: 0, revs: [], n: 0, stuck: 0 };
    S.test = T;
    S.hideDot = true;
    const [plus, minus] = labels(dim, ref);
    const finish = (jnd) => resolve({ dim, ...ref, jnd, trials: T.n, text: jnd == null ? `could not hear ${fmtDelta(dim, LIMIT[dim][1])}` : fmtDelta(dim, jnd) });
    const trial = async () => {
      if (S.test !== T) return resolve(null);
      T.sign = Math.random() < 0.5 ? 1 : -1;
      const second = { ...ref };
      if (dim === 'az') second.az = ref.az + T.sign * T.delta;
      else if (dim === 'el') {
        if (ref.el + T.sign * T.delta > 88 || ref.el + T.sign * T.delta < -78) T.sign = -T.sign;
        second.el = ref.el + T.sign * T.delta;
      } else {
        if (ref.r * Math.pow(1 + T.delta, T.sign) > R_MAX || ref.r * Math.pow(1 + T.delta, T.sign) < R_MIN) T.sign = -T.sign;
        second.r = ref.r * Math.pow(1 + T.delta, T.sign);
      }
      T.second = second;
      T.open = false;
      say(`Trial ${T.n + 1}. Two sounds, around ${fmtAz(ref.az)}, ${fmtEl(ref.el)}, ${fmtDist(ref.r)}. Where was the <b>second</b> compared with the first?`);
      answers([[`${plus} (1)`, () => answer(1)], [`${minus} (2)`, () => answer(-1)], ['Stop the test', () => { endTest(); say('Stopped.'); resolve(null); }]]);
      const rove = dim === 'dist' && $('rove').checked;
      await burst(ref, 0.5, rove ? Math.random() * 8 - 4 : 0);
      await sleep(250);
      if (S.test !== T) return;
      await burst(second, 0.5, rove ? Math.random() * 8 - 4 : 0);
      T.open = true;
    };
    const answer = (sign) => {
      if (S.test !== T || !T.open) return;
      T.open = false;
      T.n++;
      const ok = sign === T.sign;
      let dir = 0;
      if (ok) { T.streak++; if (T.streak === 2) { T.streak = 0; dir = -1; } } else { T.streak = 0; dir = 1; }
      if (dir) {
        if (T.lastDir && dir !== T.lastDir) T.revs.push(T.delta);
        T.lastDir = dir;
        const step = T.revs.length < 2 ? 2 : 1.4;
        const next = clamp(dir < 0 ? T.delta / step : T.delta * step, ...LIMIT[dim]);
        T.stuck = !ok && next === T.delta ? T.stuck + 1 : 0;
        T.delta = next;
      }
      say(ok ? '<b>Right.</b>' : '<b>Wrong.</b>');
      if (T.stuck >= 3) return finish(null);
      if (T.revs.length >= maxRev || T.n >= 45) {
        const use = T.revs.slice(-(maxRev - 2));
        return finish(use.length ? Math.exp(use.reduce((a, b) => a + Math.log(b), 0) / use.length) : T.delta);
      }
      setTimeout(trial, 450);
    };
    T.answer = answer;
    trial();
  });
}

async function runJnd(dim) {
  await beginTest();
  const ref = { ...S.pos };
  const res = await staircase(dim, ref, 8);
  if (!res) return;
  saveResult(res);
  endTest();
  say(`<b>Done.</b> At ${fmtAz(ref.az)}, ${fmtEl(ref.el)}, ${fmtDist(ref.r)}, the smallest change in ${WHAT[dim].toLowerCase()} you could reliably hear was <b>${res.text}</b>, in ${res.trials} trials.`);
}

async function runRound() {
  await beginTest();
  const base = { ...S.pos }, found = [];
  for (const az of [0, 45, 90, 135, 180]) {
    const res = await staircase('az', { ...base, az }, 6);
    if (!res) return;
    saveResult(res);
    found.push(`${fmtAz(az)}: <b>${res.text}</b>`);
  }
  endTest();
  say(`<b>Done.</b> Smallest change in direction heard, going round the right side of the head: ${found.join('; ')}. The arcs on the map show them.`);
}

// Where is it? The sound comes from somewhere on the circle; click where.
async function runWhere() {
  await beginTest();
  const base = { ...S.pos, el: 0 };
  const T = { n: 0, errs: [], click: null };
  S.test = T;
  S.hideDot = true;
  const order = Array.from({ length: 12 }, (_, i) => -165 + i * 30 + (Math.random() * 20 - 10)).sort(() => Math.random() - 0.5);
  for (const az of order) {
    if (S.test !== T) return;
    S.mark = null;
    say(`Sound ${T.n + 1} of 12. <b>Click on the map</b> in the direction it came from. Your head faces up the page.`);
    answers([['Hear again', () => burst({ ...base, az }, 0.9)], ['Stop the test', () => { endTest(); say('Stopped.'); }]]);
    await burst({ ...base, az }, 0.9);
    const said = await new Promise((resolve) => { T.click = resolve; });
    T.click = null;
    if (S.test !== T) return;
    const err = Math.abs(wrapDeg(said - az)), mirror = Math.abs(wrapDeg(180 - said - az));
    const flip = mirror < err - 15 && Math.abs(Math.abs(wrapDeg(az)) - 90) > 15;
    T.errs.push({ az: Math.round(az), said: Math.round(said), err, mirror, flip });
    T.n++;
    S.mark = [[az, '#f2b84b'], [said, '#5fd0c5']];
    say(`You were ${Math.round(err)}° off${flip ? ', with front and back swapped' : ''}. Orange ring: where it was. Green ring: where you clicked.`);
    await sleep(1300);
  }
  const mean = T.errs.reduce((a, e) => a + e.err, 0) / 12, flips = T.errs.filter((e) => e.flip).length;
  const fixed = T.errs.reduce((a, e) => a + (e.flip ? e.mirror : e.err), 0) / 12;
  saveResult({ dim: 'where', ...base, az: 0, jnd: mean, text: `off by ${Math.round(mean)}° on average; ${flips} of 12 swapped front and back; ${Math.round(fixed)}° once swaps are forgiven`, trials: T.errs });
  endTest();
  say(`<b>Done.</b> On average you were <b>${Math.round(mean)}°</b> off. Front and back were swapped ${flips} times in 12. Forgiving those, ${Math.round(fixed)}° off. Guessing would be about 90° off.`);
}

// A test of one weak direction: one sound, say which kind of place it came
// from. With head turning switched on, the sound stays on until you answer.
async function runChoice(dim, trials, options, spot) {
  await beginTest();
  const T = { n: 0, log: [] };
  S.test = T;
  S.hideDot = true;
  for (const tr of trials) {
    if (S.test !== T) return;
    say(`Sound ${T.n + 1} of ${trials.length}. Where did it come from?${S.mouseTurn ? ' Move the mouse across the map to turn your head.' : ''}`);
    const picked = new Promise((resolve) => { T.pick = resolve; });
    answers([...options.map((o, i) => [`${o} (${i + 1})`, () => T.pick && T.pick(i)]), ['Hear again', () => { if (!S.mouseTurn) burst(tr.pos, 0.8); }], ['Stop the test', () => { endTest(); say('Stopped.'); T.pick && T.pick(-1); }]]);
    T.choose = (i) => T.pick && i < options.length && T.pick(i);
    if (S.mouseTurn) { T.live = tr.pos; apply(0.003, tr.pos); await sleep(120); G.gate.gain.setTargetAtTime(1, ctx.currentTime, 0.01); } else await burst(tr.pos, 0.8);
    const i = await picked;
    T.pick = null; T.live = null;
    G.gate.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    if (i < 0 || S.test !== T) return;
    T.log.push({ want: tr.answer, said: i });
    T.n++;
    say(i === tr.answer ? '<b>Right.</b>' : `<b>No</b>, it was ${options[tr.answer].toLowerCase()}.`);
    await sleep(650);
  }
  const k = T.log.filter((x) => x.want === x.said).length, n = T.log.length;
  const per = options.map((o, i) => `${o.toLowerCase()} ${T.log.filter((x) => x.want === i && x.said === i).length}/${T.log.filter((x) => x.want === i).length}`).join(', ');
  const detail = T.log.map((x) => `${x.want}${x.said}`).join(' ');
  saveResult({ dim, ...S.pos, spot, jnd: null, text: `${k} of ${n} right (${per}); guessing gives ${Math.round(n / options.length)}`, detail });
  endTest();
  say(`<b>Done.</b> ${k} of ${n} right: ${per}. Guessing would get about ${Math.round(n / options.length)}.`);
}

const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
function runUpDown() {
  const trials = shuffled([60, 0, -50].flatMap((el, i) => Array.from({ length: 5 }, () => ({ pos: { az: [-30, 0, 30][Math.floor(Math.random() * 3)], el, r: S.pos.r }, answer: i }))));
  return runChoice('updown', trials, ['Above', 'Ear level', 'Below'], `in front, ${fmtDist(S.pos.r)}`);
}
function runFrontBack() {
  const trials = shuffled([20, 40, -20, -40].flatMap((az) => [0, 1].flatMap(() => [{ pos: { az, el: 0, r: S.pos.r }, answer: 0 }, { pos: { az: wrapDeg(180 - az), el: 0, r: S.pos.r }, answer: 1 }])));
  return runChoice('frontback', trials, ['In front', 'Behind'], `ear level, ${fmtDist(S.pos.r)}`);
}

// Find the ear size that suits this listener: the same overhead sound is
// played through two ear sizes, and the one that sounds higher wins.
async function runEarSize() {
  await beginTest();
  const sizes = [0.72, 0.85, 1.0, 1.18, 1.38], wins = sizes.map(() => 0), before = S.ear.size;
  const T = { n: 0 };
  S.test = T;
  S.hideDot = true;
  const pos = { az: 0, el: 60, r: Math.min(3, Math.max(0.5, S.pos.r)) };
  const pairs = shuffled(sizes.flatMap((_, a) => sizes.slice(a + 1).map((__, j) => (Math.random() < 0.5 ? [a, a + 1 + j] : [a + 1 + j, a]))));
  for (const [a, b] of pairs) {
    if (S.test !== T) { S.ear.size = before; return; }
    say(`Pair ${T.n + 1} of ${pairs.length}. The same sound twice, meant to be above you. <b>Which one sounded higher up?</b>`);
    const picked = new Promise((resolve) => { T.pick = resolve; });
    const playPair = async () => { S.ear.size = sizes[a]; await burst(pos, 0.7); await sleep(200); S.ear.size = sizes[b]; await burst(pos, 0.7); };
    answers([['The first (1)', () => T.pick(0)], ['The second (2)', () => T.pick(1)], ['No difference (3)', () => T.pick(2)], ['Hear again', playPair], ['Stop the test', () => { T.pick(-1); }]]);
    T.choose = (i) => T.pick && i < 3 && T.pick(i);
    await playPair();
    const i = await picked;
    if (i < 0) { S.ear.size = before; endTest(); say('Stopped.'); return; }
    if (i === 2) { wins[a] += 0.5; wins[b] += 0.5; } else wins[i === 0 ? a : b] += 1;
    T.n++;
  }
  const best = wins.indexOf(Math.max(...wins)), flat = Math.max(...wins) - Math.min(...wins) < 1.5;
  setEar({ size: flat ? before : sizes[best] });
  saveResult({ dim: 'earsize', ...pos, spot: 'overhead in front', jnd: null, text: flat ? 'no size stood out' : `size ${sizes[best]} sounded highest`, detail: sizes.map((z, i) => `${z}:${wins[i]}`).join(' ') });
  endTest();
  say(flat ? '<b>Done.</b> No ear size sounded clearly higher than the others, so the setting is unchanged.' : `<b>Done.</b> Ear size <b>${sizes[best]}</b> sounded highest most often (${wins[best]} of 4), so it is now set. Try "Above or below?" again to see if it helped.`);
}

function setEar(change) {
  Object.assign(S.ear, change);
  try { localStorage.setItem('headModelEars', JSON.stringify(S.ear)); } catch { /* private mode */ }
  $('earK').value = S.ear.k; $('earKOut').textContent = S.ear.k === 0 ? 'off' : `${S.ear.k.toFixed(1)}×`;
  $('earSize').value = S.ear.size; $('earSizeOut').textContent = S.ear.size.toFixed(2);
  apply();
}
$('earK').addEventListener('input', () => setEar({ k: +$('earK').value }));
$('earSize').addEventListener('input', () => setEar({ size: +$('earSize').value }));
$('mouseTurn').addEventListener('change', () => { S.mouseTurn = $('mouseTurn').checked; });
$('tUpDown').addEventListener('click', runUpDown);
$('tFB').addEventListener('click', runFrontBack);
$('tEar').addEventListener('click', runEarSize);
setEar({});

$('tAz').addEventListener('click', () => runJnd('az'));
$('tEl').addEventListener('click', () => runJnd('el'));
$('tDist').addEventListener('click', () => runJnd('dist'));
$('tRound').addEventListener('click', runRound);
$('tWhere').addEventListener('click', runWhere);

addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (S.test && S.test.choose && /^Digit[1-3]$/.test(e.code)) { S.test.choose(+e.code.slice(5) - 1); e.preventDefault(); return; }
  if (S.test && S.test.answer && (e.code === 'Digit1' || e.code === 'Digit2')) { S.test.answer(e.code === 'Digit1' ? 1 : -1); e.preventDefault(); return; }
  if (e.code === 'KeyQ' || e.code === 'KeyE') { S.yaw = clamp(S.yaw + (e.code === 'KeyE' ? 5 : -5), -180, 180); $('yaw').value = S.yaw; $('yawOut').textContent = `${S.yaw}°`; apply(); }
  if (e.code === 'Space' && !S.test) { play(!S.playing); e.preventDefault(); }
});

// ---------- Go ----------

let last = performance.now();
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  moveSource(dt);
  if (S.move !== 'still' && !S.test) apply(0.02);
}, 16);
(function frame() { draw(); readout(); requestAnimationFrame(frame); })();

syncUI();
showPos();
showResults();
window.headModel = { S, G, earPaths, apply, results, get ctx() { return ctx; } };
