// Sound splats 3: the whole visible scene sounding at once, as a field of
// Gabor grains (see gabor-worklet.js for the grain itself).
//
// About ten times a second this page works out, for every patch of the
// view, what its grains should be (pitch, length, richness, glide, place
// between the ears) and what share of the grain budget it should get, and
// sends that table to the synthesiser. The shares are where the
// normalisation happens.

import { createView, GR } from './splat-view.js';
import { MATERIALS } from './world.js';
import { makeOutput, makeIR } from './space.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);

const PRESETS = [
  { id: 'field', name: 'The whole field', blurb: 'Everything in view at once. High is high; near is crisp and rich, far is smooth and pure.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'depth', richIs: 'depth', glide: false, rate: 700, lenMul: 1, adapt: 0.2, edge: 0.3, gaze: 0 },
    about: 'Near things show their texture and far things blur, in sound as in sight: a close wall is a crisp patter of short bright grains, the horizon a smooth band of long pure ones. Height in the view is pitch, so the sound has a top and a bottom like the picture.' },
  { id: 'depth', name: 'Depth field', blurb: 'Pitch is distance. Each direction sounds the depth of what is there.',
    set: { pitchIs: 'depth', registerIs: 'none', lengthIs: 'fixed', richIs: 'none', glide: false, rate: 700, lenMul: 1, adapt: 0.2, edge: 0.2, gaze: 0 },
    about: 'The scene as a map of distances. A flat wall facing you is one pitch right across; a wall running away from you is a slope of pitch from one ear to the other; a doorway is a low note inside a high frame.' },
  { id: 'octaves', name: 'Note and octave', blurb: 'The note is height in the view; the octave is distance.',
    set: { pitchIs: 'height', registerIs: 'depth', lengthIs: 'fixed', richIs: 'none', glide: false, rate: 700, lenMul: 1, adapt: 0.2, edge: 0.3, gaze: 0 },
    about: 'Two things in one pitch. Near things fill the high octaves and far things the bass, and within each octave the five notes say how high in the view the patch is.' },
  { id: 'colour', name: 'Colours', blurb: 'Pitch goes once round the colour wheel; paler is an octave higher.',
    set: { pitchIs: 'hue', registerIs: 'light', lengthIs: 'depth', richIs: 'none', glide: false, rate: 700, lenMul: 1, adapt: 0.2, edge: 0.2, gaze: 0 },
    about: 'Hearing what the picture is painted with. The sea is one chord, the grass another, the red sofa a third. Distance is still there in how crisp or smooth the grains are.' },
  { id: 'slope', name: 'Slopes', blurb: 'Each grain glides: up where the surface runs away above, down where it leans towards you.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'fixed', richIs: 'none', glide: true, rate: 450, lenMul: 1.8, adapt: 0.2, edge: 0, gaze: 0 },
    about: 'A striped patch in a picture has a tilt as well as a place. A grain can have one too: a glide in pitch. Here the glide follows the slope of the surface, so the floor and the sea rise, an upright wall is level, and the underside of a table top falls.' },
  { id: 'change', name: 'Only what changes', blurb: 'Stand still and the scene fades to silence. Move and it lights up.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'depth', richIs: 'depth', glide: false, rate: 1100, lenMul: 1, adapt: 1, edge: 0.2, gaze: 0 },
    about: 'A perfectly steady image fades from sight within seconds; the eye reports change. With this on full, turning your head sweeps sound across the scene, and things nearer to you light up more as you move, because they shift more.' },
  { id: 'edges', name: 'Outlines', blurb: 'The whole budget goes to the edges of things.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'depth', richIs: 'depth', glide: false, rate: 600, lenMul: 1, adapt: 0.1, edge: 1, gaze: 0 },
    about: 'The scene as a line drawing in sound. Open floor, blank wall and empty sea go quiet; door frames, furniture and the skyline carry everything.' },
  { id: 'zoom', name: 'Zoomed in', blurb: 'Thirty grains a second. Each one can be heard by itself.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'depth', richIs: 'depth', glide: false, rate: 30, lenMul: 2, adapt: 0, edge: 0.3, gaze: 0 },
    about: 'Look closely at a splat picture and it falls apart into patches. This is the same field with almost all the grains taken away, so you can hear what one is.' },
  { id: 'flood', name: 'Flood', blurb: 'Two and a half thousand short grains a second. A texture, not notes.',
    set: { pitchIs: 'height', registerIs: 'none', lengthIs: 'depth', richIs: 'depth', glide: false, rate: 2500, lenMul: 0.5, adapt: 0.3, edge: 0.3, gaze: 0 },
    about: 'The other extreme: so many grains that none can be picked out and the scene becomes a coloured hiss, with a shape from left to right and from low to high.' },
];

const C = { ...PRESETS[0].set, preset: 'field', range: 'wide', stretch: true, scale: true, widen: 1.8, vol: 0.7 };
const S = { playing: false, showPic: true, showField: true, flashes: [], share: new Float32Array(GR * GR), pitchHue: new Float32Array(GR * GR), live: 0, cells: 0, look: '' };
const G = {};
let ctx = null;

const V = createView($('stage'), { pad: $('pad'), onStopTour: () => { $('tour').checked = false; } });
const g = V.g;

// ---------- From the view to the table of cells ----------

const SCALE = [0, 2, 4, 7, 9, 12];
const RANGES = { one: [440, 1], three: [220, 3], wide: [110, 5], full: [55, 7] };
const MAT_REGISTER = { earth: -2, water: -1, soft: -1, hard: 0, wood: 0, leaf: 1, glass: 2, sky: 2 };
const avgDepth = new Float32Array(GR * GR).fill(NaN);
let lastTable = 0;

function buildTable(now) {
  const R = V.R, n = GR * GR, cs = V.W / GR, dt = Math.min(0.5, (now - lastTable) / 1000);
  lastTable = now;
  const [low, octaves] = RANGES[C.range];
  const snap = (semi) => (C.scale ? 12 * Math.floor(semi / 12) + SCALE.reduce((a, b) => (Math.abs(b - (semi % 12)) < Math.abs(a - (semi % 12)) ? b : a)) : semi);
  const out = { id: [], w: [], freq: [], len: [], amp: [], rich: [], glide: [], az: [] };
  const px = V.ptr ? V.ptr[0] : V.W / 2, py = V.ptr ? V.ptr[1] : V.H / 2, sigma = V.W * 0.11;
  let passing = 0, filled = 0, meanLen = 0;
  for (let k = 0; k < n; k++) {
    if (R.idx[k] < 0) { avgDepth[k] = NaN; S.share[k] = 0; continue; }
    filled++;
    const x = k % GR, y = (k - x) / GR, d = R.dep[k], u = V.depthOf(d), s = V.splats[R.idx[k]], mat = V.things[s.obj].mat;
    // How much this patch has changed lately: the eye's "transient" signal.
    const ld = Math.log(d);
    const change = Number.isNaN(avgDepth[k]) ? 1 : clamp01(Math.abs(ld - avgDepth[k]) / 0.12);
    avgDepth[k] = Number.isNaN(avgDepth[k]) ? ld : avgDepth[k] + (ld - avgDepth[k]) * Math.min(1, dt / 1.2);
    const fresh = 1 - C.adapt + C.adapt * 4 * change;
    passing += Math.min(1, fresh);
    let w = fresh;
    w *= 1 - C.edge + C.edge * (R.edge[k] ? 5 : 0);
    if (C.gaze > 0) { const q = Math.hypot((x + 0.5) * cs - px, (y + 0.5) * cs - py); w *= 1 - C.gaze + C.gaze * 8 * Math.exp(-(q * q) / (2 * sigma * sigma)); }
    if (w < 1e-4) { S.share[k] = 0; continue; }

    let p = 0.5;
    if (C.pitchIs === 'height') p = clamp01(1 - (y + 0.5) / GR);
    else if (C.pitchIs === 'depth') p = 1 - u;
    else if (C.pitchIs === 'hue') p = (((s.hue % 360) + 360) % 360) / 360;
    else if (C.pitchIs === 'kind') p = MATERIALS.indexOf(mat) / (MATERIALS.length - 1);
    let semis;
    if (C.registerIs === 'none' || octaves < 2) semis = snap(p * 12 * octaves);
    else {
      const top = Math.floor(octaves) - 1;
      const reg = C.registerIs === 'depth' ? Math.round((1 - u) * top) : C.registerIs === 'light' ? Math.round(clamp01((s.light - 25) / 65) * top) : clamp(Math.round(top / 2 + MAT_REGISTER[mat] * (top / 4)), 0, top);
      semis = 12 * reg + Math.min(snap(p * 11.99), 11);
    }
    const freq = low * Math.pow(2, semis / 12);
    // Near is crisp (short grains), far is smooth (long ones). No grain is
    // shorter than about four of its own waves, or it would be a click.
    const len = Math.max(4 / freq, clamp((C.lengthIs === 'depth' ? 0.025 * Math.pow(0.3 / 0.025, u) : 0.09) * C.lenMul, 0.008, 0.7));
    const rich = C.richIs === 'depth' ? 0.9 * (1 - u) : C.richIs === 'light' ? clamp01((s.light - 25) / 65) * 0.9 : 0;
    let glide = 0;
    if (C.glide && y > 0 && y < GR - 1 && R.idx[k - GR] >= 0 && R.idx[k + GR] >= 0) glide = clamp(Math.log(R.dep[k - GR] / R.dep[k + GR]) * 2.2, -1.2, 1.2);
    out.id.push(k); out.w.push(w); out.freq.push(freq); out.len.push(len);
    out.amp.push(clamp(Math.pow(330 / freq, 0.45), 0.5, 2.4) / (1 + 0.6 * rich));
    out.rich.push(rich); out.glide.push(glide);
    out.az.push(clamp(Math.atan(((x + 0.5) * cs - V.W / 2) / V.focal) * C.widen, -90 * DEG, 90 * DEG));
    S.share[k] = w;
    S.pitchHue[k] = 260 - (Math.log2(freq / 55) / 7) * 260;
    meanLen += len * w;
  }
  const m = out.id.length;
  let total = 0, max = 0;
  for (const w of out.w) { total += w; if (w > max) max = w; }
  for (let k = 0; k < n; k++) S.share[k] /= max || 1;
  S.cells = m;
  if (!ctx || !G.node) return;
  const cum = new Float32Array(m);
  let run = 0;
  for (let i = 0; i < m; i++) { run += out.w[i] / total; cum[i] = run; }
  if (m) cum[m - 1] = 1;
  G.node.port.postMessage({ type: 'cells', n: m, cum, id: Int32Array.from(out.id), freq: Float32Array.from(out.freq), len: Float32Array.from(out.len), amp: Float32Array.from(out.amp), rich: Float32Array.from(out.rich), glide: Float32Array.from(out.glide), az: Float32Array.from(out.az) });
  // Only fading-what-stays-the-same may thin the stream of grains; every
  // other choice just moves the same budget around. The level is set so
  // that more grains, or longer ones, do not mean more loudness.
  const still = filled ? clamp01((passing / filled) * 1.5) : 0;
  const overlap = Math.max(1, C.rate * (total ? meanLen / total : 0.1));
  G.node.port.postMessage({ type: 'params', rate: S.playing && m ? C.rate * still : 0, gain: 0.5 / Math.sqrt(overlap) });
}

// ---------- Sound ----------

async function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('js/gabor-worklet.js');
    G.out = makeOutput(ctx, 1);
    G.vol = new GainNode(ctx, { gain: C.vol * 1.6 });
    G.vol.connect(G.out.input);
    G.node = new AudioWorkletNode(ctx, 'gabor-field', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    G.node.connect(G.vol);
    // A little room, so the field sits around you and not on your ears.
    G.conv = new ConvolverNode(ctx, { buffer: makeIR(ctx, 1.4) });
    G.wet = new GainNode(ctx, { gain: 0.12 });
    G.node.connect(G.wet); G.wet.connect(G.conv); G.conv.connect(G.vol);
    G.node.port.onmessage = (e) => {
      S.live = e.data.live;
      if (!S.showField) return;
      const t = performance.now();
      for (const k of e.data.ids) S.flashes.push({ k, t });
      if (S.flashes.length > 900) S.flashes.splice(0, S.flashes.length - 900);
    };
  }
  if (ctx.state !== 'running') await ctx.resume();
}

async function play(on) {
  if (on) await ensureAudio();
  S.playing = on;
  $('play').textContent = on ? 'Stop' : 'Play';
  buildTable(performance.now());
}

// ---------- Drawing ----------

function draw() {
  V.render(S.showPic);
  const cs = V.W / GR, now = performance.now();
  if (S.showField) {
    if (S.showPic) { g.fillStyle = 'rgba(10,12,16,0.45)'; g.fillRect(0, 0, V.W, V.H); }
    // Each patch that may sound, coloured by its pitch (violet low, red
    // high) and as bright as its share of the grains.
    for (let k = 0; k < GR * GR; k++) {
      const a = S.share[k];
      if (a < 0.02) continue;
      const x = k % GR, y = (k - x) / GR;
      g.fillStyle = `hsla(${S.pitchHue[k]} 80% 62% / ${0.12 + 0.5 * a})`;
      g.beginPath(); g.arc((x + 0.5) * cs, (y + 0.5) * cs, cs * 0.34, 0, 7); g.fill();
    }
    S.flashes = S.flashes.filter((f) => now - f.t < 260);
    g.fillStyle = '#fff';
    for (const f of S.flashes) {
      const x = f.k % GR, y = (f.k - x) / GR;
      g.globalAlpha = 0.9 * (1 - (now - f.t) / 260);
      g.beginPath(); g.arc((x + 0.5) * cs, (y + 0.5) * cs, cs * 0.5, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (C.gaze > 0 && V.ptr) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(V.ptr[0], V.ptr[1], V.W * 0.11, 0, 7); g.stroke(); }
  $('shapeName').textContent = V.place();
  $('where').textContent = `${C.gaze > 0 && V.ptr ? 'Pointing at' : 'Ahead'}: ${S.look}`;
}

// ---------- Controls ----------

const rateFrom = (v) => Math.round(20 * Math.pow(3000 / 20, v));
const rateTo = (r) => Math.log(r / 20) / Math.log(3000 / 20);
const pct = (v) => (v === 0 ? 'off' : `${Math.round(v * 100)}%`);
const SELECTS = ['range', 'pitchIs', 'registerIs', 'lengthIs', 'richIs'];

function legend() {
  const reg = C.registerIs !== 'none' && RANGES[C.range][1] >= 2, word = reg ? 'Note' : 'Pitch';
  const lines = [
    { height: `<b>${word}</b>: higher in the view is higher.`, depth: `<b>${word}</b>: nearer is higher.`, hue: `<b>${word}</b>: the colour, red at the bottom round to violet at the top.`, kind: `<b>${word}</b>: one for each material.`, fixed: '' }[C.pitchIs],
    reg ? { depth: '<b>Octave</b>: nearer is higher.', kind: '<b>Octave</b>: ground lowest, sky highest.', light: '<b>Octave</b>: paler is higher.' }[C.registerIs] : '',
    C.lengthIs === 'depth' ? '<b>Length</b>: near grains are short and crisp, far ones long and smooth.' : '',
    { depth: '<b>Richness</b>: near grains are buzzy, far ones pure.', light: '<b>Richness</b>: pale things are buzzy, dark ones pure.', none: '' }[C.richIs],
    C.glide ? '<b>Glide</b>: up where the surface runs away above, down where it leans in.' : '',
    '<b>Left and right</b>: where the patch is in the view.',
    `<b>Distance scale</b>: ${C.stretch ? `stretched to this view, ${V.fmtDist(V.R.near)} to ${V.fmtDist(V.R.far)}` : 'fixed, half a metre to 400 m'}.`,
  ];
  $('legend').innerHTML = lines.filter(Boolean).join('<br>');
}

function syncUI() {
  for (const id of SELECTS) $(id).value = C[id];
  $('rate').value = rateTo(C.rate); $('rateOut').textContent = String(C.rate);
  $('lenMul').value = C.lenMul; $('lenMulOut').textContent = `${C.lenMul.toFixed(2)}×`;
  for (const id of ['adapt', 'edge', 'gaze']) { $(id).value = C[id]; $(`${id}Out`).textContent = pct(C[id]); }
  $('widen').value = C.widen; $('widenOut').textContent = `${C.widen.toFixed(1)}×`;
  $('glide').checked = C.glide; $('stretch').checked = C.stretch; $('scale').checked = C.scale;
  document.querySelectorAll('#modes .mode').forEach((b) => b.classList.toggle('on', b.dataset.id === C.preset));
  const p = PRESETS.find((x) => x.id === C.preset);
  $('modeAbout').innerHTML = p ? `<p>${p.about}</p>` : '<p class="hint">Your own mixture.</p>';
}
for (const p of PRESETS) {
  const b = document.createElement('button');
  b.className = 'mode';
  b.dataset.id = p.id;
  b.innerHTML = `<b>${p.name}</b><span>${p.blurb}</span>`;
  b.addEventListener('click', () => { Object.assign(C, p.set, { preset: p.id }); syncUI(); if (!S.playing) play(true); });
  $('modes').append(b);
}
const changed = () => { C.preset = ''; syncUI(); };
for (const id of SELECTS) $(id).addEventListener('change', () => { C[id] = $(id).value; changed(); });
$('rate').addEventListener('input', () => { C.rate = rateFrom(+$('rate').value); changed(); });
for (const id of ['lenMul', 'adapt', 'edge', 'gaze', 'widen']) $(id).addEventListener('input', () => { C[id] = +$(id).value; changed(); });
for (const id of ['glide', 'stretch', 'scale']) $(id).addEventListener('change', () => { C[id] = $(id).checked; changed(); });
$('vol').addEventListener('input', () => { C.vol = +$('vol').value; $('volOut').textContent = `${Math.round(C.vol * 100)}%`; if (ctx) G.vol.gain.setTargetAtTime(C.vol * 1.6, ctx.currentTime, 0.03); });
$('showPic').addEventListener('change', () => { S.showPic = $('showPic').checked; });
$('showField').addEventListener('change', () => { S.showField = $('showField').checked; });
$('tour').addEventListener('change', () => { if ($('tour').checked) { V.startTour(); if (!S.playing) play(true); } else V.stopTour(); });
$('goto').addEventListener('change', () => { if (!$('goto').value) return; V.goto(...$('goto').value.split(',').map(Number)); $('goto').value = ''; });
$('play').addEventListener('click', () => play(!S.playing));
addEventListener('keydown', (e) => { if (e.code === 'Space' && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) { play(!S.playing); e.preventDefault(); } });

// ---------- Go ----------

let last = performance.now(), lastRetina = 0, lastLegend = 0;
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  V.move(dt);
  draw();
  if (t - lastRetina > 90) {
    lastRetina = t;
    V.buildRetina(C.stretch);
    buildTable(t);
    S.look = V.lookAt(C.gaze > 0 && V.ptr ? V.ptr[0] : V.W / 2, C.gaze > 0 && V.ptr ? V.ptr[1] : V.H / 2);
  }
  if (t - lastLegend > 500) { lastLegend = t; legend(); $('status').textContent = S.playing ? `${S.cells} patches sharing ${C.rate} grains a second · ${S.live} sounding now` : ''; }
  requestAnimationFrame(frame);
}
syncUI();
requestAnimationFrame(frame);
window.soundSplats3 = { S, C, V, G, PRESETS, buildTable, get ctx() { return ctx; } };
