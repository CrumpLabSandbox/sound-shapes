import { SHAPES, buildGeom, svgPath } from './shapes.js';
import { MODES } from './modes.js';
import { Synth } from './audio.js';

const $ = (id) => document.getElementById(id);
const synth = new Synth();

// ---------- Synth panel ----------

const WAVES = ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse'];
const DEFAULTS = {
  wave: [2, 2, 2], oct: [0, 0, 0], fine: [0, 7, -7], lvl: [1, 0, 0],
  noise: 0, cutoff: 3000, reso: 0.2, envAmt: 0, key: 0, drive: 0.1,
  fa: 0.005, fd: 0.3, fs: 0.5, fr: 0.2,
  aa: 0.005, ad: 0.2, as: 1, ar: 0.12,
  glide: 12, vol: 0.6,
};
const PRESETS = {
  'Bright saw': {},
  'Pure sine': { wave: [0, 0, 0], cutoff: 12000, reso: 0, drive: 0 },
  'Hollow square': { wave: [3, 3, 3], cutoff: 2200, reso: 0.3 },
  'Three oscillators': { lvl: [1, 0.8, 0.7], oct: [0, 0, -1], cutoff: 2600, reso: 0.25, drive: 0.25 },
  'Resonant pluck': { cutoff: 700, reso: 0.65, envAmt: 3, fd: 0.15, fs: 0.1, ad: 0.25, as: 0.6 },
  'Soft triangle': { wave: [1, 1, 1], lvl: [1, 0.5, 0], cutoff: 5000, reso: 0.05, aa: 0.03, ar: 0.3 },
};
const P = structuredClone(DEFAULTS);

const hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);
const sec = (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
const pct = (v) => `${Math.round(v * 100)}%`;
const time = (key, label) => ({ key, label, min: 0.001, max: 3, log: true, fmt: sec });

const oscGroup = (o) => ({
  title: `Oscillator ${o + 1}`,
  items: [
    { key: 'wave', idx: o, label: 'Wave', choices: WAVES },
    { key: 'oct', idx: o, label: 'Octave', choices: ['-2', '-1', '0', '+1', '+2'], offset: -2 },
    { key: 'fine', idx: o, label: 'Fine tune', min: -50, max: 50, fmt: (v) => `${Math.round(v)} ct` },
    { key: 'lvl', idx: o, label: 'Level', min: 0, max: 1, fmt: pct },
  ],
});

const GROUPS = [
  oscGroup(0), oscGroup(1), oscGroup(2),
  {
    title: 'Mixer',
    items: [
      { key: 'noise', label: 'Noise', min: 0, max: 1, fmt: pct },
      { key: 'drive', label: 'Overload', min: 0, max: 1, fmt: pct },
    ],
  },
  {
    title: 'Filter',
    items: [
      { key: 'cutoff', label: 'Cutoff', min: 100, max: 16000, log: true, fmt: hz },
      { key: 'reso', label: 'Emphasis', min: 0, max: 1, fmt: pct },
      { key: 'envAmt', label: 'Contour amount', min: 0, max: 5, fmt: (v) => `${v.toFixed(1)} oct` },
      { key: 'key', label: 'Follow pitch', min: 0, max: 1, fmt: pct },
    ],
  },
  { title: 'Filter contour', items: [time('fa', 'Attack'), time('fd', 'Decay'), { key: 'fs', label: 'Sustain', min: 0, max: 1, fmt: pct }, time('fr', 'Release')] },
  { title: 'Loudness contour', items: [time('aa', 'Attack'), time('ad', 'Decay'), { key: 'as', label: 'Sustain', min: 0, max: 1, fmt: pct }, time('ar', 'Release')] },
  {
    title: 'Glide and output',
    items: [
      { key: 'glide', label: 'Glide', min: 1, max: 500, log: true, fmt: (v) => `${Math.round(v)} ms` },
      { key: 'vol', label: 'Volume', min: 0, max: 1, fmt: pct },
    ],
  },
];

const getP = (it) => (it.idx === undefined ? P[it.key] : P[it.key][it.idx]);
const setP = (it, v) => {
  if (it.idx === undefined) P[it.key] = v;
  else P[it.key][it.idx] = v;
  synth.setParams(structuredClone(P));
};
const syncers = [];

function buildSynthPanel() {
  const root = $('synth');
  for (const g of GROUPS) {
    const box = document.createElement('div');
    box.className = 'group';
    box.innerHTML = `<h4>${g.title}</h4>`;
    const knobs = document.createElement('div');
    knobs.className = 'knobs';
    for (const it of g.items) {
      const row = document.createElement('label');
      row.className = 'row';
      row.append(it.label + ' ');
      if (it.choices) {
        const sel = document.createElement('select');
        it.choices.forEach((c, i) => sel.add(new Option(c, i + (it.offset || 0))));
        sel.onchange = () => setP(it, Number(sel.value));
        syncers.push(() => { sel.value = getP(it); });
        row.append(sel);
      } else {
        const out = document.createElement('output');
        const inp = document.createElement('input');
        inp.type = 'range';
        inp.min = 0;
        inp.max = 1;
        inp.step = 0.001;
        const toV = (t) => (it.log ? it.min * Math.pow(it.max / it.min, t) : it.min + (it.max - it.min) * t);
        const toT = (v) => (it.log ? Math.log(v / it.min) / Math.log(it.max / it.min) : (v - it.min) / (it.max - it.min));
        inp.oninput = () => {
          const v = toV(Number(inp.value));
          out.textContent = it.fmt(v);
          setP(it, v);
        };
        syncers.push(() => {
          inp.value = toT(getP(it));
          out.textContent = it.fmt(getP(it));
        });
        row.append(out, inp);
      }
      knobs.append(row);
    }
    box.append(knobs);
    root.append(box);
  }
  const sel = $('preset');
  Object.keys(PRESETS).forEach((n) => sel.add(new Option(n, n)));
  sel.onchange = () => {
    Object.assign(P, structuredClone(DEFAULTS), structuredClone(PRESETS[sel.value]));
    synth.setParams(structuredClone(P));
    syncers.forEach((f) => f());
  };
  syncers.forEach((f) => f());
  synth.setParams(structuredClone(P));
}

// ---------- State ----------

const custom = { id: 'custom', name: 'Your drawing', strokes: [] };
const S = {
  shape: SHAPES[0],
  rot: 0,
  scale: 1,
  geom: null,
  mode: MODES[0],
  inst: null,
  playing: false,
  t0: 0,
  prevU: 0,
  dur: 6,
  loop: true,
  mystery: false,
  opts: { yMap: 'bright', snap: 'none', rate: 8, pitch: 0, sweep: false },
  trail: [],
  frame: {},
  scoreQueue: [],
  scoreClear: true,
};

const ctxFor = () => ({ geom: S.geom, synth, opts: S.opts, now: synth.now });

function rebuildGeom() {
  S.geom = buildGeom(S.shape, S.rot, S.scale);
  if (S.playing && S.inst) S.inst.reset(ctxFor());
}

function restartPass() {
  S.t0 = synth.now;
  S.prevU = 0;
  S.trail = [];
  S.scoreClear = true;
  S.frame = {};
  if (S.inst) S.inst.reset(ctxFor());
}

async function play() {
  try {
    await synth.start();
  } catch (err) {
    $('shapeName').textContent = 'Audio could not start in this browser.';
    console.error(err);
    return;
  }
  synth.allOff();
  S.inst = S.mode.make(synth);
  S.playing = true;
  $('play').textContent = 'Stop';
  restartPass();
}

function stop() {
  S.playing = false;
  S.frame = {};
  synth.allOff();
  $('play').textContent = 'Play';
}

function tick() {
  if (!S.playing || !S.geom.total) {
    if (S.playing) synth.allOff();
    return;
  }
  const now = synth.now;
  let u = (now - S.t0) / S.dur;
  if (u >= 1) {
    if (!S.loop && !S.mode.endless) {
      stop();
      return;
    }
    S.t0 += S.dur * Math.floor(u);
    u = (now - S.t0) / S.dur;
    S.scoreClear = true;
    S.scoreQueue = [];
    if (!S.mode.endless) S.inst.reset(ctxFor());
  }
  const f = S.inst.tick(u, S.prevU, ctxFor()) || {};
  S.prevU = u;
  S.frame = f;
  const t = performance.now();
  for (const d of f.dots || []) S.trail.push({ x: d.x, y: d.y, t });
  if (S.trail.length > 5000) S.trail.splice(0, S.trail.length - 5000);
  for (const n of f.notes || []) S.scoreQueue.push({ u, p: n.p, b: n.b });
}

// ---------- Drawing ----------

const stage = $('stage');
const sctx = stage.getContext('2d');
const score = $('score');
const kctx = score.getContext('2d');
const PAD = 0.07;
const Y_LABELS = {
  bright: 'brightness: dull → bright',
  duet: 'second voice  A440 → A880',
  pan: 'stereo: left → right',
  loud: 'loudness: quiet → loud',
};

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
  const pad = PAD * W;
  const X = (x) => pad + x * (W - 2 * pad);
  const Y = (y) => H - pad - y * (H - 2 * pad);
  const c = sctx;
  c.clearRect(0, 0, W, H);
  const mode = S.mode;

  // Frame and semitone grid along whichever axis is pitch.
  c.lineWidth = dpr;
  c.strokeStyle = '#262a32';
  const pitchOnX = mode.id === 'trace' || mode.id === 'points';
  const pitchOnY = mode.id === 'scan' || ((mode.id === 'trace' || mode.id === 'points') && S.opts.yMap === 'duet');
  for (let i = 0; i <= 12; i++) {
    c.beginPath();
    if (pitchOnX) { c.moveTo(X(i / 12), Y(0)); c.lineTo(X(i / 12), Y(1)); }
    if (pitchOnY) { c.moveTo(X(0), Y(i / 12)); c.lineTo(X(1), Y(i / 12)); }
    c.stroke();
  }
  c.strokeStyle = '#3a404b';
  c.strokeRect(X(0), Y(1), X(1) - X(0), Y(0) - Y(1));
  if (mode.id === 'radial' && S.geom.total) {
    c.beginPath();
    c.arc(X(S.geom.cx), Y(S.geom.cy), 0.5 * (W - 2 * pad), 0, 7);
    c.stroke();
    c.fillStyle = '#9aa0aa';
    c.beginPath();
    c.arc(X(S.geom.cx), Y(S.geom.cy), 3 * dpr, 0, 7);
    c.fill();
  }

  // Axis labels
  c.fillStyle = '#7d848f';
  c.font = `${11 * dpr}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.fillText(mode.axes.x, W / 2, H - pad * 0.3);
  const yl = mode.axes.y || (mode.uses.includes('yMap') ? Y_LABELS[S.opts.yMap] : '');
  if (yl) {
    c.save();
    c.translate(pad * 0.45, H / 2);
    c.rotate(-Math.PI / 2);
    c.fillText(yl, 0, 0);
    c.restore();
  }

  const showOutline = $('showOutline').checked;
  const showTrail = $('showTrail').checked;

  if (showOutline) {
    c.strokeStyle = S.playing ? '#4a515e' : '#c9c6bf';
    c.lineWidth = 2 * dpr;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const s of S.geom.strokes) {
      c.beginPath();
      s.pts.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))));
      if (s.closed) c.closePath();
      c.stroke();
    }
  }
  if (S.shape === custom && !custom.strokes.length && !drawing) {
    c.fillStyle = '#9aa0aa';
    c.font = `${14 * dpr}px system-ui, sans-serif`;
    c.fillText('Draw here with the mouse or a finger', W / 2, H / 2);
  }
  if (drawing) {
    c.strokeStyle = '#f2b84b';
    c.lineWidth = 2 * dpr;
    c.beginPath();
    drawing.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))));
    c.stroke();
  }

  if (showTrail) {
    const t = performance.now();
    const life = S.dur * 1000;
    c.fillStyle = '#f2b84b';
    for (const d of S.trail) {
      const a = 1 - (t - d.t) / life;
      if (a <= 0) continue;
      c.globalAlpha = a * 0.8;
      c.beginPath();
      c.arc(X(d.x), Y(d.y), 2.2 * dpr, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;

    if (mode.scope && S.playing) drawScope(c, X, Y, dpr);
  }

  const f = S.frame;
  if (f.line) {
    c.strokeStyle = '#5fd0c5';
    c.lineWidth = 1.5 * dpr;
    c.beginPath();
    c.moveTo(X(f.line.x0), Y(f.line.y0));
    c.lineTo(X(f.line.x1), Y(f.line.y1));
    c.stroke();
  }
  if (showTrail) {
    c.fillStyle = '#fff3d6';
    for (const d of f.dots || []) {
      c.beginPath();
      c.arc(X(d.x), Y(d.y), 5 * dpr, 0, 7);
      c.fill();
    }
  }
}

// Left channel against right channel, scaled to fill the stage.
function drawScope(c, X, Y, dpr) {
  const bufs = synth.scope();
  if (!bufs) return;
  const [l, r] = bufs;
  let peak = 1e-4;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const k = 0.4 / peak;
  c.strokeStyle = '#f2b84b';
  c.lineWidth = 1.5 * dpr;
  c.beginPath();
  for (let i = 0; i < l.length; i++) {
    const x = X(0.5 + l[i] * k);
    const y = Y(0.5 + r[i] * k);
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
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
  const grid = () => {
    c.clearRect(0, 0, W, H);
    c.strokeStyle = '#262a32';
    c.lineWidth = dpr;
    for (let i = 0; i <= 12; i++) {
      c.beginPath();
      c.moveTo(0, Yp(i / 12));
      c.lineTo(W, Yp(i / 12));
      c.stroke();
    }
  };

  if (S.mode.scope && S.playing) {
    // Waveform view: the two channels, a few cycles each.
    grid();
    S.scoreQueue = [];
    const bufs = synth.scope();
    if (!bufs) return;
    const n = 600;
    ['#f2b84b', '#5fd0c5'].forEach((col, ch) => {
      c.strokeStyle = col;
      c.lineWidth = 1.5 * dpr;
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * W;
        const y = (H + top) / 2 - bufs[ch][i] * (H - top) * 0.45;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
    });
    S.scoreClear = true;
    return;
  }

  if (S.scoreClear || resized) {
    grid();
    S.scoreClear = false;
  }
  for (const n of S.scoreQueue) {
    const light = 35 + 45 * Math.max(0, Math.min(1, n.b));
    c.fillStyle = `hsl(40 85% ${light}%)`;
    c.fillRect(n.u * W - dpr, Yp(n.p) - 1.5 * dpr, 2.5 * dpr, 3 * dpr);
  }
  S.scoreQueue = [];
}

function draw() {
  drawStage();
  if ($('showScore').checked) drawScore();
  else S.scoreQueue = [];
  requestAnimationFrame(draw);
}

// ---------- Drawing your own shape ----------

let drawing = null;

function stagePoint(e) {
  const r = stage.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width - PAD) / (1 - 2 * PAD);
  const y = ((r.bottom - e.clientY) / r.height - PAD) / (1 - 2 * PAD);
  return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
}

stage.addEventListener('pointerdown', (e) => {
  if (S.shape !== custom) return;
  stage.setPointerCapture(e.pointerId);
  drawing = [stagePoint(e)];
});
stage.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const p = stagePoint(e);
  const q = drawing[drawing.length - 1];
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.008) drawing.push(p);
});
const endStroke = () => {
  if (!drawing) return;
  if (drawing.length > 1) {
    // Drawn strokes are stored unrotated and unscaled.
    const a = (-S.rot * Math.PI) / 180;
    const pts = drawing.map(([x, y]) => {
      const dx = (x - 0.5) / S.scale;
      const dy = (y - 0.5) / S.scale;
      return [0.5 + dx * Math.cos(a) - dy * Math.sin(a), 0.5 + dx * Math.sin(a) + dy * Math.cos(a)];
    });
    const first = drawing[0];
    const last = drawing[drawing.length - 1];
    const closed = drawing.length > 8 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.04;
    custom.strokes.push({ pts, closed });
    rebuildGeom();
  }
  drawing = null;
};
stage.addEventListener('pointerup', endStroke);
stage.addEventListener('pointercancel', endStroke);

// ---------- Controls ----------

function selectShape(shape, mystery = false) {
  S.shape = shape;
  S.mystery = mystery;
  $('clearDraw').hidden = shape !== custom;
  $('reveal').hidden = !mystery;
  stage.style.cursor = shape === custom ? 'crosshair' : '';
  document.querySelectorAll('.tile').forEach((t) => t.classList.toggle('on', !mystery && t.dataset.id === shape.id));
  $('shapeName').textContent = mystery ? 'Mystery shape' : shape.name;
  rebuildGeom();
  if (S.playing) restartPass();
}

function selectMode(mode) {
  S.mode = mode;
  document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.id === mode.id));
  $('about').textContent = mode.about;
  $('hear').textContent = mode.hear;
  document.querySelectorAll('[data-opt]').forEach((el) => { el.hidden = !mode.uses.includes(el.dataset.opt); });
  $('scoreLabel').textContent = mode.scope
    ? 'Waveform: left channel (x) in amber, right channel (y) in teal'
    : 'Pitch over time (A440 at the bottom, A880 at the top)';
  S.scoreClear = true;
  S.scoreQueue = [];
  if (S.playing) {
    synth.allOff();
    S.inst = mode.make(synth);
    restartPass();
  }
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
    b.onclick = () => selectShape(sh);
    lib.append(b);
  }
  const d = document.createElement('button');
  d.className = 'tile';
  d.dataset.id = 'custom';
  d.title = 'Draw your own';
  d.textContent = 'Draw';
  d.onclick = () => selectShape(custom);
  lib.append(d);

  const modes = $('modes');
  for (const m of MODES) {
    const b = document.createElement('button');
    b.className = 'mode';
    b.dataset.id = m.id;
    b.innerHTML = `<b>${m.name}</b><span>${m.summary}</span>`;
    b.onclick = () => selectMode(m);
    modes.append(b);
  }

  $('play').onclick = () => (S.playing ? stop() : play());
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/^(INPUT|SELECT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) {
      e.preventDefault();
      $('play').click();
    }
  });

  $('rot').oninput = (e) => {
    S.rot = Number(e.target.value);
    $('rotOut').textContent = `${S.rot}°`;
    rebuildGeom();
  };
  $('scale').oninput = (e) => {
    S.scale = Number(e.target.value);
    $('scaleOut').textContent = pct(S.scale);
    rebuildGeom();
  };
  $('dur').oninput = (e) => {
    const u = S.playing ? (synth.now - S.t0) / S.dur : 0;
    S.dur = Number(e.target.value);
    $('durOut').textContent = S.dur;
    if (S.playing) S.t0 = synth.now - u * S.dur;
  };
  $('loop').onchange = (e) => { S.loop = e.target.checked; };
  $('clearDraw').onclick = () => {
    custom.strokes = [];
    synth.allOff();
    rebuildGeom();
  };

  $('mystery').onclick = () => {
    const others = SHAPES.filter((s) => s !== S.shape);
    $('showOutline').checked = false;
    $('showTrail').checked = false;
    $('showScore').checked = false;
    $('scoreWrap').hidden = true;
    selectShape(others[Math.floor(Math.random() * others.length)], true);
    if (!S.playing) play();
  };
  $('reveal').onclick = () => {
    $('showOutline').checked = true;
    $('showTrail').checked = true;
    $('showScore').checked = true;
    $('scoreWrap').hidden = false;
    S.scoreClear = true;
    selectShape(S.shape, false);
  };
  $('showScore').onchange = (e) => {
    $('scoreWrap').hidden = !e.target.checked;
    S.scoreClear = true;
  };

  $('yMap').onchange = (e) => { S.opts.yMap = e.target.value; };
  $('snap').onchange = (e) => { S.opts.snap = e.target.value; };
  $('rate').oninput = (e) => {
    S.opts.rate = Number(e.target.value);
    $('rateOut').textContent = S.opts.rate;
  };
  $('pitch').oninput = (e) => {
    S.opts.pitch = Number(e.target.value);
    $('pitchOut').textContent = `${Math.round(440 * Math.pow(2, S.opts.pitch))} Hz`;
  };
  $('sweep').onchange = (e) => { S.opts.sweep = e.target.checked; };
}

buildSynthPanel();
buildUI();
selectShape(SHAPES[0]);
selectMode(MODES[0]);
setInterval(tick, 10);
requestAnimationFrame(draw);

// For poking at things from the console.
window.soundShapes = { S, synth, MODES, SHAPES };
