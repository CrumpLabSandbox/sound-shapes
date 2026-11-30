// Out there?: what makes a headphone sound seem to be out in the room and
// not inside your head. The same beeps are built four ways, each adding one
// thing: a plain tone, a rich tone, the room's first echoes, and the room's
// lingering tail. You compare neighbours and say which seemed more outside.

import { AU, DEG, db, voice, noise, mulberry32, newSeed, shuffle, chance, el, slider, button, report } from './core.js';
import { makeIR } from '../space.js';

const ROOM = { w: 8, l: 8, h: 3 };
const EAR = [4, 1.6, 4];
const SPOTS = [{ name: 'near, front left', d: 2.0, az: -35 * DEG }, { name: 'farther, right', d: 3.2, az: 70 * DEG }];
const RECIPES = [
  { id: 'A', name: 'Plain tone' },
  { id: 'B', name: 'Rich tone' },
  { id: 'C', name: 'Rich tone + first echoes' },
  { id: 'D', name: 'Rich tone + first echoes + room tail' },
];
const P = { tail: 0.5, early: 1 };
const S = { test: null, last: null, live: [] };
const N = { early: {} };
let ui = null;

// The room's first echoes for a sound at this spot, as a left and right
// impulse response: every surface once, and every pair of surfaces. Each
// echo arrives later than the direct sound, from its own direction, which
// is given by a small delay and dulling at the far ear.
export function earlyIR(spot, sr) {
  const src = [EAR[0] + spot.d * Math.sin(spot.az), EAR[1], EAR[2] + spot.d * Math.cos(spot.az)];
  const n = Math.floor(sr * 0.07);
  const L = new Float32Array(n), R = new Float32Array(n);
  const axis = (x, len, lo, hi) => [[x, 0, 1], [-x, 1, lo], [2 * len - x, 1, hi], [x + 2 * len, 2, lo * hi], [x - 2 * len, 2, lo * hi]];
  const xs = axis(src[0], ROOM.w, 0.6, 0.6), ys = axis(src[1], ROOM.h, 0.4, 0.6), zs = axis(src[2], ROOM.l, 0.6, 0.6);
  let count = 0;
  for (const [x, ox, gx] of xs) for (const [y, oy, gy] of ys) for (const [z, oz, gz] of zs) {
    const order = ox + oy + oz;
    if (order < 1 || order > 2) continue;
    const dx = x - EAR[0], dy = y - EAR[1], dz = z - EAR[2];
    const path = Math.hypot(dx, dy, dz);
    const delay = (path - spot.d) / 343;
    const gain = gx * gy * gz * (spot.d / path);
    const lat = Math.asin(Math.max(-1, Math.min(1, dx / path)));
    const itd = (0.0875 / 343) * (Math.abs(lat) + Math.sin(Math.abs(lat)));
    const far = 1 - 0.45 * Math.abs(Math.sin(lat));
    const a = 0.9 - 0.65 * Math.abs(Math.sin(lat));
    const near = lat >= 0 ? R : L, other = lat >= 0 ? L : R;
    const i0 = Math.round(delay * sr), i1 = Math.round((delay + itd) * sr);
    if (i1 + 40 >= n) continue;
    near[i0] += gain;
    for (let m = 0; m < 40; m++) other[i1 + m] += gain * far * a * Math.pow(1 - a, m);
    count++;
  }
  return { L, R, count };
}

async function ensure() {
  await ui.audio();
  if (N.tail) return;
  const ctx = AU.ctx;
  SPOTS.forEach((spot, i) => {
    const ir = earlyIR(spot, ctx.sampleRate);
    const buf = ctx.createBuffer(2, ir.L.length, ctx.sampleRate);
    buf.copyToChannel(ir.L, 0);
    buf.copyToChannel(ir.R, 1);
    const c = new ConvolverNode(ctx, { buffer: buf, disableNormalization: true });
    c.connect(AU.bus);
    N.early[i] = c;
  });
  // The tail starts after the first echoes and is the same wherever the
  // sound is, so a farther sound has more room in it.
  const ir = makeIR(ctx, 0.35);
  const off = Math.floor(0.03 * ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < off; i++) d[i] = 0; }
  N.tail = new ConvolverNode(ctx, { buffer: ir });
  N.tailGain = new GainNode(ctx, { gain: 1 });
  N.tail.connect(N.tailGain);
  N.tailGain.connect(AU.bus);
}

// Five 200 ms beeps (or fewer) of one recipe at one spot. Returns the end time.
function play(recipe, spotIndex, when, { beeps = 5, rove = 0 } = {}) {
  const ctx = AU.ctx, spot = SPOTS[spotIndex];
  const v = voice();
  v.dir(spot.az, 0, 2.5, 0.01, true);
  v.in.gain.value = (2 / spot.d) * db(rove);
  const pre = new GainNode(ctx, { gain: 1 });
  pre.connect(v.in);
  if (recipe !== 'A' && recipe !== 'B') {
    const e = new GainNode(ctx, { gain: P.early * (2 / spot.d) * db(rove) });
    pre.connect(e);
    e.connect(N.early[spotIndex]);
  }
  if (recipe === 'D') {
    const t = new GainNode(ctx, { gain: P.tail * 0.9 * db(rove) });
    pre.connect(t);
    t.connect(N.tail);
  }
  for (let k = 0; k < beeps; k++) {
    const t = when + k * 0.6;
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.008);
    env.gain.setValueAtTime(1, t + 0.19);
    env.gain.linearRampToValueAtTime(0, t + 0.2);
    env.connect(pre);
    if (recipe === 'A') {
      const o = new OscillatorNode(ctx, { type: 'sine', frequency: 440 });
      const g = new GainNode(ctx, { gain: 0.3 });
      o.connect(g); g.connect(env);
      o.start(t); o.stop(t + 0.22);
    } else {
      const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 440 });
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000 });
      const g = new GainNode(ctx, { gain: 0.2 });
      o.connect(lp); lp.connect(g); g.connect(env);
      o.start(t); o.stop(t + 0.22);
      // A puff of high noise at the start of each beep, like a real attack.
      const nz = new AudioBufferSourceNode(ctx, { buffer: noise(2) });
      const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 5000, Q: 0.9 });
      const ng = new GainNode(ctx, { gain: 0 });
      ng.gain.setValueAtTime(0.12, t);
      ng.gain.setTargetAtTime(0, t + 0.02, 0.015);
      nz.connect(bp); bp.connect(ng); ng.connect(env);
      nz.start(t, Math.random()); nz.stop(t + 0.1);
    }
  }
  const end = when + beeps * 0.6;
  const live = { kill() { try { v.pan.disconnect(); pre.disconnect(); } catch { /* gone */ } } };
  S.live.push(live);
  setTimeout(() => { live.kill(); S.live = S.live.filter((x) => x !== live); }, (end - ctx.currentTime + 1.2) * 1000);
  return end;
}

async function audition(recipe, spot) {
  await ensure();
  if (S.test) return;
  S.last = { recipe, spot };
  play(recipe, spot, AU.ctx.currentTime + 0.05);
  ui.say(`<b>${RECIPES.find((r) => r.id === recipe).name}</b>, ${SPOTS[spot].name}. Does it sit inside your head, or out in front of you?`);
}

// ---------- The test: which of two seemed more outside your head? ----------

function makeTest() {
  const r = mulberry32(newSeed());
  const trials = [];
  for (const pair of ['AB', 'BC', 'CD']) for (let k = 0; k < 4; k++) trials.push({ pair, richFirst: k % 2 === 0, spot: k < 2 ? 0 : 1 });
  return { trials: shuffle(trials, r), i: 0, picks: [], r, busy: false };
}

function playTrial() {
  const T = S.test, tr = T.trials[T.i];
  const [plain, rich] = tr.pair;
  const order = tr.richFirst ? [rich, plain] : [plain, rich];
  T.answered = false;
  const t0 = AU.ctx.currentTime + 0.2;
  const end = play(order[0], tr.spot, t0, { beeps: 3, rove: -2 + 4 * T.r() });
  play(order[1], tr.spot, end + 0.5, { beeps: 3, rove: -2 + 4 * T.r() });
  ui.say(`<b>Pair ${T.i + 1} of ${T.trials.length}.</b> Two sets of three beeps. Which set sounded more outside your head, out in the room?`);
  ui.answers([['The first (1)', () => answer(0)], ['The second (2)', () => answer(1)], ['No difference (0)', () => answer(-1)], ['Hear again', playTrial]]);
}

function answer(k) {
  const T = S.test;
  if (!T || T.answered) return;
  T.answered = true;
  const tr = T.trials[T.i];
  T.picks.push({ pair: tr.pair, spot: tr.spot, rich: k < 0 ? null : (k === 0) === tr.richFirst });
  if (T.i + 1 < T.trials.length) { T.i++; setTimeout(playTrial, 300); } else finish();
}

function finish() {
  const T = S.test;
  const parts = ['AB', 'BC', 'CD'].map((pair) => {
    const a = T.picks.filter((x) => x.pair === pair && x.rich !== null);
    const k = a.filter((x) => x.rich).length;
    const label = { AB: 'rich tone over plain', BC: 'first echoes over none', CD: 'room tail over none' }[pair];
    return { pair, k, n: a.length, label, p: a.length ? chance(k, a.length, 0.5) : 1 };
  });
  const text = parts.map((x) => `${x.label} ${x.k}/${x.n}`).join('; ');
  report.add('outthere', `More outside the head: ${text} (of 4 each; "no difference" not counted)`, { picks: T.picks, tail: P.tail, early: P.early });
  ui.say(`<b>Done.</b> How often the richer version of each pair seemed more outside your head: ${parts.map((x) => `<br>${x.label}: <b>${x.k}/${x.n}</b>`).join('')}<br>Four of four in a row happens by guessing 6% of the time, so treat this as a hint about what to try next, not a result.`);
  ui.answers([]);
  S.test = null;
}

async function startTest() {
  await ensure();
  S.test = makeTest();
  playTrial();
}

function draw(g, W, H, dpr) {
  const sc = Math.min(W, H) * 0.1;
  const X = (x) => W / 2 + (x - EAR[0]) * sc, Y = (z) => H / 2 - (z - EAR[2]) * sc;
  ui.label(S.test ? 'Positions hidden' : 'Room 8 × 8 × 3 m');
  g.strokeStyle = '#9aa0aa';
  g.lineWidth = 3 * dpr;
  g.strokeRect(X(0), Y(ROOM.l), ROOM.w * sc, ROOM.l * sc);
  g.fillStyle = '#e9e6df';
  g.beginPath(); g.arc(W / 2, H / 2, 7 * dpr, 0, 7); g.fill();
  g.beginPath(); g.moveTo(W / 2 - 5 * dpr, H / 2 - 6 * dpr); g.lineTo(W / 2, H / 2 - 16 * dpr); g.lineTo(W / 2 + 5 * dpr, H / 2 - 6 * dpr); g.fill();
  if (S.test) return;
  g.font = `${12 * dpr}px system-ui`;
  g.textAlign = 'center';
  SPOTS.forEach((s, i) => {
    const x = X(EAR[0] + s.d * Math.sin(s.az)), y = Y(EAR[2] + s.d * Math.cos(s.az));
    g.fillStyle = S.last && S.last.spot === i ? '#f2b84b' : '#5fd0c5';
    g.beginPath(); g.arc(x, y, 8 * dpr, 0, 7); g.fill();
    g.fillStyle = '#9aa0aa';
    g.fillText(`${s.d} m`, x, y - 14 * dpr);
  });
}

export default {
  id: 'outthere',
  name: 'Out there?',
  blurb: 'What makes a sound leave the inside of your head.',
  about: `
    <p>Midway through, the agents noticed a problem with every page on this site: the sounds are pure tones between 440 and 880 Hz. The cues that put a sound outside your head live mostly in higher, broader sound, and in the way a room answers. A pure tone gives the ear almost nothing to work with, so it tends to sit inside the head however carefully it is placed.</p>
    <p>This page tests their fix one step at a time. The same beep at the same pitch is built four ways: a plain tone; a rich tone with a breath of noise at its start; that plus the room's first echoes off the walls, floor and ceiling; and that plus the room's lingering tail. The tail is equally loud wherever the sound is, so a farther sound has more room in it, as in life.</p>
    <p>If one step clearly moves the sound outside for you, every other page should use it.</p>
    <h3>What they doubted</h3>
    <p>Whether this browser's built-in head model can put anything outside the head at all, and whether "more outside" would really be a judgement of loudness or colour. They also left out a fifth step, turning your head, which needs a head tracker.</p>`,
  build(root, u) {
    ui = u;
    root.append(el('p', { class: 'hint', text: 'Listen to each version at each spot.' }));
    for (const r of RECIPES) {
      root.append(el('h3', { text: r.name, style: 'margin-top:6px' }));
      const b = el('div', { class: 'buttons' });
      SPOTS.forEach((s, i) => button(b, i ? 'Farther, right' : 'Near, left', () => audition(r.id, i)));
      root.append(b);
    }
    const t = el('div', { class: 'buttons', style: 'margin-top:12px' });
    button(t, 'Start the test', startTest, 'primary');
    root.append(t);
    root.append(el('p', { class: 'hint', text: '12 pairs, about 2 minutes. Keys 1, 2 and 0 answer.' }));
    slider(root, 'First echoes', 0, 2, 0.1, P.early, (v) => `${v.toFixed(1)}×`, (v) => { P.early = v; });
    slider(root, 'Room tail', 0, 1.5, 0.05, P.tail, (v) => `${Math.round(v * 100)}%`, (v) => { P.tail = v; });
  },
  enter(u) { ui = u; S.test = null; ui.say('Try the four versions on the left, then take the test. You are in the middle of the room, facing up the page.'); },
  leave() { for (const v of S.live) v.kill(); S.test = null; },
  tick() {},
  draw,
  key(code, down) {
    if (!down || !S.test) return false;
    const k = { Digit1: 0, Digit2: 1, Digit0: -1 }[code];
    if (k === undefined) return false;
    answer(k);
    return true;
  },
  _test: { earlyIR, S, P, SPOTS },
};
