// Window: depth from motion parallax. You are carried sideways past two
// sounding posts, as if looking out of a train window. A near post swings
// across you quickly; a far one hardly moves. Loudness is made equal, so the
// only clue to distance is how fast each sound slides past.

import { AU, DEG, clamp, db, voice, blip, noise, mulberry32, newSeed, shuffle, chance, pct, el, slider, check, button, report } from './core.js';

const P = { spread: 1.3, natural: false, speed: 1.5, show: true };
const S = { mode: 'idle', s: 0, posts: [], t: 0, trials: [], i: 0, right: [], answered: false, replayed: false, reveal: false, stepAcc: 0, drag: false };
const N = {};
let ui = null;

// Angles are widened a little and squeezed smoothly towards the sides, where
// left-right hearing stops changing.
function bearing(x, z, s) {
  const a = (P.spread * Math.atan2(x - s, z)) / DEG;
  const m = Math.abs(a);
  return Math.sign(a) * (m <= 55 ? m : 55 + 15 * Math.tanh((m - 55) / 15)) * DEG;
}

async function ensure() {
  await ui.audio();
  if (N.smooth) return;
  const ctx = AU.ctx;
  // Smooth: a flute-like tone with a little breath.
  N.smooth = voice();
  N.sOsc = new OscillatorNode(ctx, { type: 'sine', frequency: 440 });
  N.sOsc2 = new OscillatorNode(ctx, { type: 'sine', frequency: 880 });
  const h2 = new GainNode(ctx, { gain: 0.25 });
  const breath = new AudioBufferSourceNode(ctx, { buffer: noise(2), loop: true });
  const bf = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 5600, Q: 0.8 });
  const bg = new GainNode(ctx, { gain: 0.06 });
  N.sOsc.connect(N.smooth.in);
  N.sOsc2.connect(h2); h2.connect(N.smooth.in);
  breath.connect(bf); bf.connect(bg); bg.connect(N.smooth.in);
  // Buzzy: a reed-like tone that flutters.
  N.buzzy = voice();
  N.bOsc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 659 });
  const bl = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 3000 });
  const flut = new GainNode(ctx, { gain: 0.6 });
  const lfo = new OscillatorNode(ctx, { frequency: 4.3 });
  const depth = new GainNode(ctx, { gain: 0.3 });
  lfo.connect(depth); depth.connect(flut.gain);
  N.bOsc.connect(bl); bl.connect(flut); flut.connect(N.buzzy.in);
  for (const o of [N.sOsc, N.sOsc2, breath, N.bOsc, lfo]) o.start();
}

function quiet() {
  if (!N.smooth) return;
  N.smooth.level(0, 0.03);
  N.buzzy.level(0, 0.03);
}

function setPosts(posts) {
  S.posts = posts;
  for (const p of posts) {
    const f = p.freq;
    if (p.kind === 'smooth') { N.sOsc.frequency.value = f; N.sOsc2.frequency.value = f * 2; } else N.bOsc.frequency.value = f;
  }
}

function place(jump = false) {
  for (const p of S.posts) {
    const v = N[p.kind];
    v.dir(bearing(p.x, p.z, S.s), 0, 3, 0.02, jump);
    const d = Math.hypot(p.x - S.s, p.z);
    const base = (p.kind === 'smooth' ? 0.22 : 0.16) * db(p.rove);
    v.level(P.natural ? (base * 2.5) / Math.max(1, d) : base, 0.05);
    v.cut(P.natural ? 16000 / (1 + d / 6) : 16000);
  }
}

function makeTrials() {
  const r = mulberry32(newSeed());
  const mk = (ratio, nearKind, easy) => {
    const near = easy ? 2 : [2, 3, 4][Math.floor(r() * 3)];
    const freqs = shuffle([440, 523.25, 659.25], r);
    const far = nearKind === 'smooth' ? 'buzzy' : 'smooth';
    return {
      ratio, easy, nearKind,
      posts: [
        { kind: nearKind, x: -2.5 + 5 * r(), z: near, freq: freqs[0], rove: -3 + 6 * r() },
        { kind: far, x: -2.5 + 5 * r(), z: near * ratio, freq: freqs[1], rove: -3 + 6 * r() },
      ],
    };
  };
  const easy = shuffle(['smooth', 'buzzy', 'smooth', 'buzzy'], r).map((k) => mk(4, k, true));
  const main = shuffle([2, 2, 2, 2, 2, 2, 1.5, 1.5, 1.5, 1.5, 1.25, 1.25].map((ratio, i) => [ratio, i % 2 ? 'smooth' : 'buzzy']), r).map(([ratio, k]) => mk(ratio, k, false));
  return [...easy, ...main];
}

function sweep() {
  const tr = S.trials[S.i];
  setPosts(tr.posts);
  S.s = -4;
  S.t = 0;
  S.mode = 'sweep';
  S.answered = false;
  S.reveal = false;
  place(true);
  ui.say(`<b>${tr.easy ? 'Warm-up' : 'Trial'} ${S.i + 1} of ${S.trials.length}.</b> You are being carried from left to right. Which sound is nearer to you?`);
  ui.answers([['Smooth is nearer', () => answer('smooth')], ['Buzzy is nearer', () => answer('buzzy')], ['Hear again', () => { if (!S.answered && !S.replayed) { S.replayed = true; sweep(); } }]]);
}

function answer(kind) {
  if (S.answered || S.mode === 'idle') return;
  S.answered = true;
  const tr = S.trials[S.i];
  const ok = kind === tr.nearKind;
  S.right.push({ ratio: tr.ratio, ok, replayed: S.replayed });
  S.reveal = true;
  quiet();
  S.mode = 'shown';
  const more = S.i + 1 < S.trials.length;
  ui.say(`${ok ? '<b>Right.</b>' : '<b>No.</b>'} The ${tr.nearKind} one was at ${tr.posts[0].z} m and the other at ${tr.posts[1].z.toFixed(1)} m.`);
  ui.answers(more ? [['Next', () => { S.i++; S.replayed = false; sweep(); }, 'primary']] : [['See the result', finish, 'primary']]);
}

function finish() {
  const by = (ratio) => { const a = S.right.filter((x) => x.ratio === ratio); return [a.filter((x) => x.ok).length, a.length]; };
  const [k2, n2] = by(2), [k15, n15] = by(1.5), [k125, n125] = by(1.25), [k4, n4] = by(4);
  const p = chance(k2, n2, 0.5);
  report.add('window', `Which is nearer: warm-up ${k4}/${n4}, twice as far ${k2}/${n2} (guessing gives this or better ${pct(p)} of the time), 1.5× ${k15}/${n15}, 1.25× ${k125}/${n125}${P.natural ? ' (with natural loudness)' : ''}`, { trials: S.right, natural: P.natural, spread: P.spread });
  ui.say(`<b>Done.</b> Warm-up (4× as far): ${k4}/${n4}. Twice as far: <b>${k2}/${n2}</b>. 1.5×: ${k15}/${n15}. 1.25×: ${k125}/${n125}. By guessing you would get ${k2}/${n2} or better ${pct(p)} of the time.`);
  ui.answers([]);
  S.mode = 'idle';
}

async function startTest() {
  await ensure();
  S.trials = makeTrials();
  S.i = 0;
  S.right = [];
  S.replayed = false;
  sweep();
}

async function startScrub() {
  await ensure();
  const r = mulberry32(newSeed());
  const near = r() < 0.5 ? 'smooth' : 'buzzy';
  setPosts([
    { kind: near, x: -1.5 + 3 * r(), z: 2, freq: 440, rove: 0 },
    { kind: near === 'smooth' ? 'buzzy' : 'smooth', x: -1.5 + 3 * r(), z: 7, freq: 659.25, rove: 0 },
  ]);
  S.mode = 'scrub';
  S.s = 0;
  S.reveal = P.show;
  place(true);
  ui.say('Drag left and right across the picture to move yourself along the track. One sound is 2 m away and the other 7 m. Listen to how differently they slide past.');
  ui.answers([['New positions', startScrub]]);
}

async function demo() {
  await ensure();
  S.mode = 'idle';
  quiet();
  const t = AU.ctx.currentTime;
  N.sOsc.frequency.value = 523.25; N.sOsc2.frequency.value = 1046.5; N.bOsc.frequency.value = 523.25;
  N.smooth.dir(0, 0, 3, 0.01, true); N.buzzy.dir(0, 0, 3, 0.01, true);
  N.smooth.in.gain.setTargetAtTime(0.22, t + 0.05, 0.03); N.smooth.in.gain.setTargetAtTime(0, t + 1.3, 0.05);
  N.buzzy.in.gain.setTargetAtTime(0.16, t + 1.8, 0.03); N.buzzy.in.gain.setTargetAtTime(0, t + 3.1, 0.05);
  ui.say('First the <b>smooth</b> sound, then the <b>buzzy</b> one.');
}

function tick(dt) {
  if (!AU.ctx) return;
  if (S.mode === 'sweep') {
    S.t += dt;
    const before = S.s;
    S.s = Math.min(4, -4 + P.speed * S.t);
    S.stepAcc += S.s - before;
    if (S.stepAcc > 0.65) { S.stepAcc = 0; blip({ dur: 0.05, lp: 700, gain: 0.05 }); }
    place();
    if (S.s >= 4) { quiet(); S.mode = 'wait'; }
  } else if (S.mode === 'scrub') {
    place();
  }
}

function draw(g, W, H, dpr) {
  const X = (x) => W / 2 + (x / 5) * (W * 0.45), Y = (z) => H * 0.88 - (z / 9.5) * (H * 0.78);
  g.strokeStyle = '#2c313a';
  g.lineWidth = 2 * dpr;
  g.beginPath(); g.moveTo(X(-4), Y(0)); g.lineTo(X(4), Y(0)); g.stroke();
  g.fillStyle = '#9aa0aa';
  g.font = `${12 * dpr}px system-ui`;
  g.textAlign = 'center';
  g.fillText('you are carried along this line, facing up the page', W / 2, Y(0) + 26 * dpr);
  if (S.mode !== 'idle') {
    g.fillStyle = '#e9e6df';
    g.beginPath(); g.arc(X(S.s), Y(0), 7 * dpr, 0, 7); g.fill();
  }
  const show = S.mode === 'scrub' ? P.show : S.reveal;
  ui.label(S.mode === 'idle' ? '' : show ? '' : 'Posts hidden');
  if (!show) return;
  for (const p of S.posts) {
    g.fillStyle = p.kind === 'smooth' ? '#5fd0c5' : '#f2b84b';
    g.beginPath(); g.arc(X(p.x), Y(p.z), 8 * dpr, 0, 7); g.fill();
    g.fillText(`${p.kind} · ${p.z.toFixed(1)} m`, X(p.x), Y(p.z) - 14 * dpr);
    if (S.mode === 'scrub') { g.strokeStyle = 'rgba(154,160,170,0.3)'; g.beginPath(); g.moveTo(X(S.s), Y(0)); g.lineTo(X(p.x), Y(p.z)); g.stroke(); }
  }
}

export default {
  id: 'window',
  name: 'Window',
  blurb: 'Carried sideways past two sounds. Which is nearer?',
  about: `
    <p>Out of a train window, near things rush past and far things barely move. That is motion parallax, and it tells you distance without any other clue. The agents wanted it because every other page here tells distance by loudness or dullness, which are easy to fake and easy to mishear.</p>
    <p>You are carried from left to right past two sounding posts, one smooth and one buzzy. Both are equally loud whatever their distance. The near one swings from your left to your right quickly; the far one drifts. A post 2 m away moves about 29° for every metre you travel, one 8 m away about 7°.</p>
    <h3>What they doubted</h3>
    <p>Whether a person can follow two moving sounds at once and compare their speeds. Their rule: 7 of 8 right when one post is twice as far as the other counts as hearing it. They called it "a bet, not a known winner". Try <i>Move yourself</i> too: they expected your own hand moving you to work better than being carried.</p>`,
  build(root, u) {
    ui = u;
    const b = el('div', { class: 'buttons' });
    button(b, 'Hear the two sounds', demo);
    button(b, 'Move yourself', startScrub);
    button(b, 'Start the test', startTest, 'primary');
    root.append(b);
    root.append(el('p', { class: 'hint', text: 'The test is 4 warm-ups and 12 trials, about 3 minutes. Keys: S for smooth, B for buzzy.' }));
    check(root, 'Show the posts while moving yourself', P.show, (v) => { P.show = v; });
    check(root, 'Natural loudness too (far is quieter and duller)', P.natural, (v) => { P.natural = v; });
    slider(root, 'Widen the angles', 1, 2, 0.1, P.spread, (v) => `${v.toFixed(1)}×`, (v) => { P.spread = v; });
    slider(root, 'Carrying speed', 0.5, 3, 0.1, P.speed, (v) => `${v.toFixed(1)} m/s`, (v) => { P.speed = v; });
  },
  enter(u) { ui = u; S.mode = 'idle'; S.posts = []; ui.say('Hear the two sounds first. Then move yourself past them, and then take the test.'); },
  leave() { quiet(); S.mode = 'idle'; },
  tick,
  draw,
  key(code, down) {
    if (!down || S.mode === 'idle' || S.mode === 'scrub') return false;
    if (code === 'KeyS') { answer('smooth'); return true; }
    if (code === 'KeyB') { answer('buzzy'); return true; }
    return false;
  },
  pointer(kind, nx) {
    if (S.mode !== 'scrub') return;
    if (kind === 'down') S.drag = true;
    if (kind === 'up') S.drag = false;
    if (S.drag) {
      const s = clamp((nx - 0.5) / 0.45 * 5, -4, 4);
      S.stepAcc += Math.abs(s - S.s);
      if (S.stepAcc > 0.65) { S.stepAcc = 0; blip({ dur: 0.05, lp: 700, gain: 0.05 }); }
      S.s = s;
    }
  },
  _test: { S, P, bearing },
};
