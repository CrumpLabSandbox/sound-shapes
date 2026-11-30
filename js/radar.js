// Radar lab: beams sweep out from a point inside a flat or solid shape. The
// distance each beam travels to the surface is its pitch, and its sound is
// placed in space where the beam points.

import { SHAPES, buildGeom, svgPath } from './shapes.js';
import { SOLIDS, castSolid } from './solids.js';
import { snapPitch, cutOf, RMAX } from './modes.js';
import { Synth } from './audio.js';
import { buildSynthPanel, pct } from './panel.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const NB = 8; // most beams at once
const METRES = 4; // one unit of the stage is this many metres of audio space
const COLORS = ['#f2b84b', '#5fd0c5', '#e8788a', '#9d8cf0', '#8fd16a', '#f08a4b', '#6ab7f0', '#d7d36a'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const synth = new Synth({ voiceOuts: NB });

const S = {
  dim: '2d',
  shape: SHAPES[0],
  solid: SOLIDS[0],
  size: 1,
  rot: 0,
  rx: 0,
  ry: 0,
  tumble: false,
  tumbleA: 0,
  centre: null, // 2D sweep point; null means the middle of the outline
  geom: null,
  range: [0, RMAX],
  pattern: 'ring',
  elev: 0,
  turns: 8,
  beams: 1,
  arrange: 'around',
  hit: 'outer',
  stretch: false,
  snap: 'none',
  space: { model: 'HRTF', listener: 'inside', width: 1, rolloff: 0.5, wet: 0.25, room: 1.5, heightBright: false },
  dur: 6,
  loop: true,
  playing: false,
  t0: 0,
  lastT: 0,
  view: { yaw: -0.5, pitch: 0.35 },
  hits: [],
  trail: [],
  scoreQueue: [],
  scoreClear: true,
};

// ---------- Geometry ----------

// Object rotation as a 3x3 matrix (turn about the vertical, then tip).
function rotMatrix(rx, ry) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  return [cy, sx * sy, cx * sy, 0, cx, -sx, -sy, sx * cy, cx * cy];
}
const mul = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mulT = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const objMatrix = () => rotMatrix(S.rx * DEG, S.ry * DEG + S.tumbleA);

function centre2d() {
  return S.centre || [S.geom.cx, S.geom.cy];
}

// Distance from the sweep point to the outline along (dx, dy), or 0.
function cast2d(dx, dy) {
  const [cx, cy] = centre2d();
  const outer = S.hit === 'outer';
  let best = 0;
  for (const g of S.geom.segs) {
    const ex = g.x1 - g.x0;
    const ey = g.y1 - g.y0;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((g.x0 - cx) * ey - (g.y0 - cy) * ex) / den;
    const w = ((g.x0 - cx) * dy - (g.y0 - cy) * dx) / den;
    if (t <= 1e-6 || w < -1e-9 || w > 1 + 1e-9) continue;
    if (best === 0 || (outer ? t > best : t < best)) best = t;
  }
  return best;
}

// The nearest and farthest distances the beam can find on this shape, used
// when stretching the shape's range over the whole octave.
function calcRange() {
  let lo = Infinity;
  let hi = 0;
  const see = (r) => {
    if (r <= 0) return;
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  };
  if (S.dim === '2d') {
    for (let i = 0; i < 720; i++) see(cast2d(Math.sin((i / 720) * TAU), Math.cos((i / 720) * TAU)));
  } else {
    const n = 500;
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996323;
      see(castSolid(S.solid, r * Math.cos(a), y, r * Math.sin(a), S.hit === 'outer') * S.size);
    }
  }
  S.range = hi > 0 ? [lo, hi] : [0, RMAX];
}

function rebuild() {
  S.geom = buildGeom(S.shape, S.rot, S.size);
  calcRange();
  S.trail = [];
}

// Where each beam points at progress u through the pass.
function beamDirs(u) {
  const n = S.beams;
  const out = [];
  for (let k = 0; k < n; k++) {
    if (S.dim === '2d') {
      out.push({ az: (u + k / n) * TAU, el: 0 });
    } else if (S.pattern === 'ring') {
      if (S.arrange === 'around' || n === 1) out.push({ az: (u + k / n) * TAU, el: S.elev * DEG });
      else out.push({ az: u * TAU, el: (((k + 1) / (n + 1)) * 180 - 90) * DEG });
    } else {
      const around = S.arrange === 'around';
      const uu = around ? u : (u + k / n) % 1;
      out.push({ az: uu * S.turns * TAU + (around ? (k / n) * TAU : 0), el: (85 - 170 * uu) * DEG });
    }
  }
  return out;
}

// Cast one beam. Returns the distance, the place it lands in the listener's
// world (x right, y up, z towards the viewer) and in the shape's own frame.
function castBeam(b, M) {
  const listenerInside = S.space.listener === 'inside';
  if (S.dim === '2d') {
    const dx = Math.sin(b.az);
    const dy = Math.cos(b.az);
    const r = cast2d(dx, dy);
    if (!r) return null;
    const [cx, cy] = centre2d();
    // Inside: the page is the floor and up the screen is straight ahead.
    // In front: the page is a picture hanging in front of you.
    const world = listenerInside ? [dx * r, 0, -dy * r] : [cx - 0.5 + dx * r, cy - 0.5 + dy * r, 0];
    return { r, world, local: [cx + dx * r, cy + dy * r], height: cy - 0.5 + dy * r };
  }
  const d = [Math.cos(b.el) * Math.sin(b.az), Math.sin(b.el), -Math.cos(b.el) * Math.cos(b.az)];
  const o = mulT(M, d);
  const r = castSolid(S.solid, o[0], o[1], o[2], S.hit === 'outer') * S.size;
  if (!r) return null;
  const world = [d[0] * r, d[1] * r, d[2] * r];
  return { r, world, local: [o[0] * r, o[1] * r, o[2] * r], height: world[1] };
}

// ---------- Space ----------

const G = {}; // audio graph, built on first play

function makeIR(ctx, seconds) {
  const n = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      // Noise that fades by 60 dB and loses its top end as it goes.
      lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.45 * t);
      d[i] = lp * Math.pow(10, -3 * t) * (i < 200 ? i / 200 : 1);
    }
  }
  return buf;
}

function buildSpace() {
  const ctx = synth.ctx;
  // Placing sounds at a distance makes them quieter, so bring the level back
  // up and catch any peaks with a limiter.
  G.master = ctx.createGain();
  G.master.gain.value = 2.5;
  G.limit = new DynamicsCompressorNode(ctx, { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.2 });
  G.master.connect(G.limit);
  G.limit.connect(ctx.destination);
  G.conv = ctx.createConvolver();
  G.wet = ctx.createGain();
  G.send = ctx.createGain();
  G.send.connect(G.conv);
  G.conv.connect(G.wet);
  G.wet.connect(G.master);
  G.pan = [];
  for (let i = 0; i < NB; i++) {
    const p = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 0.5, maxDistance: 100 });
    synth.node.connect(p, 1 + i, 0);
    synth.node.connect(G.send, 1 + i, 0);
    p.connect(G.master);
    G.pan.push(p);
  }
  // For looking at the output while testing.
  const split = ctx.createChannelSplitter(2);
  G.limit.connect(split);
  G.anL = ctx.createAnalyser();
  G.anR = ctx.createAnalyser();
  split.connect(G.anL, 0);
  split.connect(G.anR, 1);
  applySpace(true);
}

function applySpace(newRoom = false) {
  if (!G.pan) return;
  const sp = S.space;
  for (const p of G.pan) {
    if (p.panningModel !== sp.model) p.panningModel = sp.model;
    p.rolloffFactor = sp.rolloff * 3;
  }
  G.wet.gain.value = sp.wet * 0.9;
  if (newRoom) G.conv.buffer = makeIR(synth.ctx, sp.room);
}

// Where a hit goes in the audio space. Width pulls everything towards a point
// straight ahead at the same distance, so 0% is no spread at all.
function placeVoice(i, world) {
  const sp = S.space;
  let [x, y, z] = world.map((v) => v * METRES);
  if (sp.listener === 'outside') z -= 0.75 * METRES;
  const dist = Math.max(0.05, Math.hypot(x, y, z));
  x *= sp.width;
  y *= sp.width;
  z = -dist + (z + dist) * sp.width;
  const p = G.pan[i];
  const t = synth.ctx.currentTime;
  p.positionX.setTargetAtTime(x, t, 0.02);
  p.positionY.setTargetAtTime(y, t, 0.02);
  p.positionZ.setTargetAtTime(z, t, 0.02);
}

// ---------- Playing ----------

async function play() {
  try {
    await synth.start();
  } catch (err) {
    $('where').textContent = 'Audio could not start in this browser.';
    console.error(err);
    return;
  }
  if (!G.pan) buildSpace();
  synth.allOff();
  S.playing = true;
  S.t0 = synth.now;
  S.lastT = S.t0;
  S.trail = [];
  S.scoreClear = true;
  $('play').textContent = 'Stop';
}

function stop() {
  S.playing = false;
  S.hits = [];
  synth.allOff();
  $('play').textContent = 'Play';
}

function tick() {
  if (!S.playing) return;
  const now = synth.now;
  let u = (now - S.t0) / S.dur;
  if (u >= 1) {
    if (!S.loop) {
      stop();
      return;
    }
    S.t0 += S.dur * Math.floor(u);
    u = (now - S.t0) / S.dur;
    S.scoreClear = true;
    S.scoreQueue = [];
  }
  if (S.tumble && S.dim === '3d') S.tumbleA += (now - S.lastT) * 0.35;
  S.lastT = now;

  const M = objMatrix();
  const dirs = beamDirs(u);
  const [lo, hi] = S.range;
  const amp = 0.85 / Math.sqrt(dirs.length);
  const t = performance.now();
  S.hits = [];
  for (let k = 0; k < NB; k++) {
    const h = k < dirs.length ? castBeam(dirs[k], M) : null;
    if (!h) {
      synth.voice(k, { gate: false });
      if (k < dirs.length) S.hits.push({ k, dir: dirs[k], miss: true });
      continue;
    }
    let p = S.stretch ? (hi - lo > 1e-4 ? (h.r - lo) / (hi - lo) : 0.5) : h.r / RMAX;
    p = snapPitch(p, S.snap);
    const cut = S.space.heightBright ? cutOf(0.5 + h.height) : 0;
    synth.voice(k, { p, cut, amp, gate: true });
    placeVoice(k, h.world);
    S.hits.push({ k, ...h });
    S.trail.push({ k, local: h.local, t });
    S.scoreQueue.push({ u, p, k });
  }
  if (S.trail.length > 6000) S.trail.splice(0, S.trail.length - 6000);
}

// ---------- Drawing ----------

const stage = $('stage');
const sctx = stage.getContext('2d');
const score = $('score');
const kctx = score.getContext('2d');
const PAD = 0.07;

function fitCanvas(c) {
  const r = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
    return true;
  }
  return false;
}

function drawStage() {
  fitCanvas(stage);
  const W = stage.width;
  const H = stage.height;
  const dpr = window.devicePixelRatio || 1;
  const c = sctx;
  c.clearRect(0, 0, W, H);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const showOutline = $('showOutline').checked;
  const showTrail = $('showTrail').checked;
  const now = performance.now();
  const life = S.dur * 1000 * (S.dim === '3d' ? 2 : 1);

  if (S.dim === '2d') {
    const pad = PAD * W;
    const X = (x) => pad + x * (W - 2 * pad);
    const Y = (y) => H - pad - y * (H - 2 * pad);
    const [cx, cy] = centre2d();
    c.lineWidth = dpr;
    c.strokeStyle = '#3a404b';
    c.strokeRect(X(0), Y(1), X(1) - X(0), Y(0) - Y(1));
    if (!S.stretch) {
      c.beginPath();
      c.arc(X(cx), Y(cy), RMAX * (W - 2 * pad), 0, 7);
      c.stroke();
    }
    if (showOutline) {
      c.strokeStyle = S.playing ? '#4a515e' : '#c9c6bf';
      c.lineWidth = 2 * dpr;
      for (const s of S.geom.strokes) {
        c.beginPath();
        s.pts.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))));
        if (s.closed) c.closePath();
        c.stroke();
      }
    }
    if (showTrail) {
      for (const d of S.trail) {
        const a = 1 - (now - d.t) / life;
        if (a <= 0) continue;
        c.globalAlpha = a * 0.8;
        c.fillStyle = COLORS[d.k];
        c.beginPath();
        c.arc(X(d.local[0]), Y(d.local[1]), 2.2 * dpr, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
    }
    for (const h of S.hits) {
      c.strokeStyle = COLORS[h.k];
      c.lineWidth = 1.5 * dpr;
      c.beginPath();
      c.moveTo(X(cx), Y(cy));
      if (h.miss) c.lineTo(X(cx + Math.sin(h.dir.az) * 0.3), Y(cy + Math.cos(h.dir.az) * 0.3));
      else c.lineTo(X(h.local[0]), Y(h.local[1]));
      c.stroke();
      if (!h.miss && showTrail) {
        c.fillStyle = '#fff3d6';
        c.beginPath();
        c.arc(X(h.local[0]), Y(h.local[1]), 5 * dpr, 0, 7);
        c.fill();
      }
    }
    // The sweep point, with a tick showing which way is straight ahead.
    c.fillStyle = '#e9e6df';
    c.strokeStyle = '#e9e6df';
    c.lineWidth = 1.5 * dpr;
    c.beginPath();
    c.arc(X(cx), Y(cy), 4 * dpr, 0, 7);
    c.fill();
    if (S.space.listener === 'inside') {
      c.beginPath();
      c.moveTo(X(cx), Y(cy));
      c.lineTo(X(cx), Y(cy) - 12 * dpr);
      c.stroke();
    }
    return;
  }

  // 3D: turn by the view, then a gentle perspective.
  const V = rotMatrix(S.view.pitch, S.view.yaw);
  const M = objMatrix();
  const k = W * 0.78;
  const proj = (w) => {
    const v = mul(V, w);
    const s = k * (1 + v[2] * 0.35);
    return [W / 2 + v[0] * s, H / 2 - v[1] * s, v[2]];
  };
  const fromObj = (o) => proj(mul(M, o));
  const sz = S.size;

  if (showOutline) {
    c.lineWidth = dpr;
    for (const [p, q] of S.solid.wire) {
      const a = fromObj([p[0] * sz, p[1] * sz, p[2] * sz]);
      const b = fromObj([q[0] * sz, q[1] * sz, q[2] * sz]);
      const depth = clamp01(0.5 + (a[2] + b[2]) * 0.9);
      c.strokeStyle = `rgba(${S.playing ? '120,130,150' : '201,198,191'},${0.2 + 0.6 * depth})`;
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.stroke();
    }
  }
  if (showTrail) {
    for (const d of S.trail) {
      const a = 1 - (now - d.t) / life;
      if (a <= 0) continue;
      const p = fromObj(d.local);
      c.globalAlpha = a * (0.35 + 0.6 * clamp01(0.5 + p[2]));
      c.fillStyle = COLORS[d.k];
      c.beginPath();
      c.arc(p[0], p[1], 2.2 * dpr, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  }
  const o = proj([0, 0, 0]);
  for (const h of S.hits) {
    let end;
    if (h.miss) {
      const d = h.dir;
      end = proj([Math.cos(d.el) * Math.sin(d.az) * 0.3, Math.sin(d.el) * 0.3, -Math.cos(d.el) * Math.cos(d.az) * 0.3]);
    } else end = proj(h.world);
    c.strokeStyle = COLORS[h.k];
    c.lineWidth = 1.5 * dpr;
    c.beginPath();
    c.moveTo(o[0], o[1]);
    c.lineTo(end[0], end[1]);
    c.stroke();
    if (!h.miss && showTrail) {
      c.fillStyle = '#fff3d6';
      c.beginPath();
      c.arc(end[0], end[1], 5 * dpr, 0, 7);
      c.fill();
    }
  }
  // The sweep point and the direction that counts as straight ahead.
  c.fillStyle = '#e9e6df';
  c.strokeStyle = '#e9e6df';
  c.lineWidth = 1.5 * dpr;
  c.beginPath();
  c.arc(o[0], o[1], 4 * dpr, 0, 7);
  c.fill();
  const f = proj([0, 0, -0.09]);
  c.beginPath();
  c.moveTo(o[0], o[1]);
  c.lineTo(f[0], f[1]);
  c.stroke();
}

function drawScore() {
  const resized = fitCanvas(score);
  const W = score.width;
  const H = score.height;
  const dpr = window.devicePixelRatio || 1;
  const c = kctx;
  const top = 22 * dpr;
  const bot = 8 * dpr;
  const Yp = (p) => H - bot - p * (H - top - bot);
  if (S.scoreClear || resized) {
    c.clearRect(0, 0, W, H);
    c.strokeStyle = '#262a32';
    c.lineWidth = dpr;
    for (let i = 0; i <= 12; i++) {
      c.beginPath();
      c.moveTo(0, Yp(i / 12));
      c.lineTo(W, Yp(i / 12));
      c.stroke();
    }
    S.scoreClear = false;
  }
  for (const n of S.scoreQueue) {
    c.fillStyle = COLORS[n.k];
    c.fillRect(n.u * W - dpr, Yp(n.p) - 1.5 * dpr, 2.5 * dpr, 3 * dpr);
  }
  S.scoreQueue = [];
}

function draw() {
  drawStage();
  drawScore();
  requestAnimationFrame(draw);
}

// ---------- Pointer: move the sweep point (2D) or the view (3D) ----------

let drag = null;
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY };
  if (S.dim === '2d') moveCentre(e);
});
stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (S.dim === '2d') {
    moveCentre(e);
  } else {
    S.view.yaw += (e.clientX - drag.x) * 0.01;
    S.view.pitch = Math.max(-1.5, Math.min(1.5, S.view.pitch + (e.clientY - drag.y) * 0.01));
    drag = { x: e.clientX, y: e.clientY };
  }
});
const endDrag = () => { drag = null; };
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

function moveCentre(e) {
  const r = stage.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width - PAD) / (1 - 2 * PAD);
  const y = ((r.bottom - e.clientY) / r.height - PAD) / (1 - 2 * PAD);
  S.centre = [clamp01(x), clamp01(y)];
  calcRange();
  S.trail = [];
}

// ---------- Controls ----------

function refresh() {
  document.querySelectorAll('#dim button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.dim));
  document.querySelectorAll('[data-dim], [data-pat]').forEach((el) => {
    const okDim = !el.dataset.dim || el.dataset.dim === S.dim;
    const okPat = !el.dataset.pat || el.dataset.pat === S.pattern;
    el.hidden = !(okDim && okPat);
  });
  document.querySelectorAll('.tile').forEach((t) => t.classList.toggle('on', t.dataset.id === S.shape.id));
  document.querySelectorAll('#solids button').forEach((b) => b.classList.toggle('on', b.dataset.name === S.solid.name));
  $('shapeName').textContent = S.dim === '2d' ? S.shape.name : S.solid.name;
  stage.style.cursor = S.dim === '2d' ? 'crosshair' : 'grab';
  const inside = S.space.listener === 'inside';
  if (S.dim === '2d') {
    $('where').textContent = inside
      ? 'You are the white dot, lying flat on the page. Up the screen is straight ahead of you.'
      : 'The page hangs in front of you like a picture.';
  } else {
    $('where').textContent = inside
      ? 'You are the white dot. The short line shows which way you are facing.'
      : 'The shape floats in front of you. You face the way the short line points.';
  }
  const n = S.beams;
  $('beamHint').textContent = n > 1 && (S.dim === '2d' || S.arrange === 'around')
    ? `${n} beams, evenly spaced. If the shape looks the same after 1/${n} of a turn, all ${n} play the same note the whole way round. Otherwise they pull apart into a chord.`
    : 'Add beams to hear several directions at once.';
}

function slider(id, outId, fmt, set, after) {
  $(id).oninput = (e) => {
    const v = Number(e.target.value);
    set(v);
    if (outId) $(outId).textContent = fmt(v);
    if (after) after();
  };
}

function buildUI() {
  const lib = $('library');
  for (const sh of SHAPES) {
    const b = document.createElement('button');
    b.className = 'tile';
    b.dataset.id = sh.id;
    b.title = sh.name;
    b.setAttribute('aria-label', sh.name);
    b.innerHTML = `<svg viewBox="0 0 100 100"><path d="${svgPath(sh)}"/></svg>`;
    b.onclick = () => {
      S.shape = sh;
      S.centre = null;
      rebuild();
      refresh();
    };
    lib.append(b);
  }
  for (const so of SOLIDS) {
    const b = document.createElement('button');
    b.dataset.name = so.name;
    b.textContent = so.name;
    b.onclick = () => {
      S.solid = so;
      rebuild();
      refresh();
    };
    $('solids').append(b);
  }
  document.querySelectorAll('#dim button').forEach((b) => {
    b.onclick = () => {
      S.dim = b.dataset.v;
      S.hits = [];
      S.scoreClear = true;
      rebuild();
      refresh();
    };
  });

  const deg = (v) => `${v}°`;
  slider('size', 'sizeOut', pct, (v) => { S.size = v; }, rebuild);
  slider('rot', 'rotOut', deg, (v) => { S.rot = v; }, rebuild);
  slider('rx', 'rxOut', deg, (v) => { S.rx = v; });
  slider('ry', 'ryOut', deg, (v) => { S.ry = v; });
  slider('elev', 'elevOut', deg, (v) => { S.elev = v; });
  slider('turns', 'turnsOut', String, (v) => { S.turns = v; });
  slider('beams', 'beamsOut', String, (v) => { S.beams = v; }, refresh);
  slider('width', 'widthOut', pct, (v) => { S.space.width = v; });
  slider('rolloff', 'rolloffOut', pct, (v) => { S.space.rolloff = v; }, applySpace);
  slider('wet', 'wetOut', pct, (v) => { S.space.wet = v; }, applySpace);
  $('room').oninput = (e) => {
    S.space.room = Number(e.target.value);
    $('roomOut').textContent = `${S.space.room.toFixed(1)} s`;
  };
  $('room').onchange = () => applySpace(true);
  $('dur').oninput = (e) => {
    const u = S.playing ? (synth.now - S.t0) / S.dur : 0;
    S.dur = Number(e.target.value);
    $('durOut').textContent = S.dur;
    if (S.playing) S.t0 = synth.now - u * S.dur;
  };

  $('tumble').onchange = (e) => { S.tumble = e.target.checked; };
  $('loop').onchange = (e) => { S.loop = e.target.checked; };
  $('pattern').onchange = (e) => { S.pattern = e.target.value; S.scoreClear = true; refresh(); };
  $('arrange').onchange = (e) => { S.arrange = e.target.value; refresh(); };
  $('hit').onchange = (e) => { S.hit = e.target.value; calcRange(); };
  $('stretch').onchange = (e) => { S.stretch = e.target.checked; };
  $('snap').onchange = (e) => { S.snap = e.target.value; };
  $('model').onchange = (e) => { S.space.model = e.target.value; applySpace(); };
  $('listener').onchange = (e) => { S.space.listener = e.target.value; refresh(); };
  $('heightBright').onchange = (e) => { S.space.heightBright = e.target.checked; };
  $('recentre').onclick = () => { S.centre = null; calcRange(); S.trail = []; };

  $('play').onclick = () => (S.playing ? stop() : play());
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/^(INPUT|SELECT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) {
      e.preventDefault();
      $('play').click();
    }
  });
}

buildSynthPanel(synth, $('synth'), $('preset'), { split: true, ar: 0.25 });
buildUI();
rebuild();
refresh();
setInterval(tick, 10);
requestAnimationFrame(draw);

// For poking at things from the console.
window.radarLab = { S, synth, G, SOLIDS };
