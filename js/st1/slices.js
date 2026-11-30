// Slices: a solid read front to back as a two-second bar of music, with no
// placing of sounds around the head at all. The space is a grid 6 wide, 6
// high and 8 deep. Each of the 8 beats is one slice of depth. Within a beat,
// left to right is the stereo position (strummed left to right) and height
// is one of six notes. Only the top and bottom of each column sound.

import { AU, DEG, clamp, mulberry32, newSeed, shuffle, chance, pct, el, slider, check, button, report } from './core.js';

const ROWS = [440, 493.88, 554.37, 587.33, 659.25, 739.99];
const SHAPES = {
  Cube: (x, y, z) => Math.abs(x) < 2 && Math.abs(y) < 2 && Math.abs(z) < 2,
  Ball: (x, y, z) => x * x + y * y + z * z < 9,
  Cone: (x, y, z) => Math.hypot(x, y) < Math.min(3, 0.3 + 0.4 * (z + 4)),
  Pole: (x, y, z) => Math.abs(x) < 1 && Math.abs(z) < 1,
  Wall: (x, y, z) => z >= 0 && z < 1,
};
const NAMES = Object.keys(SHAPES);
const P = { step: 0.25, spin: false, fill: false };
const S = { shape: 'Cube', angle: 0, playing: false, next: 0, k: 0, cells: null, test: null, hidden: false, lit: -1, drag: null };
let ui = null;

// Which cells of the grid the shape fills when turned by `angle` about the
// upright axis through the middle.
export function voxels(name, angle) {
  const inside = SHAPES[name], c = Math.cos(angle), s = Math.sin(angle);
  const out = [];
  for (let k = 0; k < 8; k++) {
    const slice = [];
    for (let i = 0; i < 6; i++) {
      const col = [];
      for (let j = 0; j < 6; j++) {
        const dx = i + 0.5 - 3, dz = k + 0.5 - 4;
        if (inside(dx * c + dz * s, j + 0.5 - 3, -dx * s + dz * c)) col.push(j);
      }
      slice.push(col);
    }
    out.push(slice);
  }
  return out;
}

function note(when, freq, pan, gain) {
  const ctx = AU.ctx;
  const o = new OscillatorNode(ctx, { type: 'triangle', frequency: freq });
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(gain, when + 0.008);
  g.gain.setTargetAtTime(0, when + 0.02, 0.03);
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2500 });
  const p = new StereoPannerNode(ctx, { pan });
  o.connect(g); g.connect(lp); lp.connect(p); p.connect(AU.bus);
  o.start(when);
  o.stop(when + 0.2);
}

function playSlice(slice, when, first) {
  const ctx = AU.ctx;
  if (first) {
    // A soft low thump marks the front of the space.
    const o = new OscillatorNode(ctx, { frequency: 110 });
    o.frequency.exponentialRampToValueAtTime(60, when + 0.08);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.18, when);
    g.gain.setTargetAtTime(0, when + 0.01, 0.03);
    o.connect(g); g.connect(AU.bus);
    o.start(when); o.stop(when + 0.2);
  }
  const notes = [];
  slice.forEach((col, i) => {
    if (!col.length) return;
    const rows = P.fill ? col : [...new Set([col[0], col[col.length - 1]])];
    for (const j of rows) notes.push([i, j]);
  });
  const gain = 0.3 / Math.sqrt(Math.max(1, notes.length));
  for (const [i, j] of notes) note(when + i * 0.018, ROWS[j], -0.9 + (1.8 * i) / 5, gain);
}

function tick(dt) {
  if (!S.playing || !AU.ctx) return;
  if (P.spin && !S.test) S.angle = (S.angle + 12 * DEG * dt) % (2 * Math.PI);
  const now = AU.ctx.currentTime;
  while (S.next < now + 0.1) {
    // The shape is held still for the whole bar, so a turning shape is not
    // smeared from front to back.
    if (S.k === 0) S.cells = voxels(S.shape, S.angle);
    playSlice(S.cells[S.k], S.next, S.k === 0);
    const k = S.k, at = S.next;
    setTimeout(() => { S.lit = k; }, Math.max(0, (at - now) * 1000));
    S.k = (S.k + 1) % 8;
    S.next += P.step;
  }
}

async function start() {
  await ui.audio();
  S.playing = true;
  S.k = 0;
  S.next = AU.ctx.currentTime + 0.1;
}

function show(name) {
  S.shape = name;
  S.test = null;
  S.hidden = false;
  document.querySelectorAll('#sliceShapes button').forEach((b) => b.classList.toggle('on', b.textContent === name));
  ui.say(`<b>${name}.</b> Each bar is the shape read from front to back in 8 beats, after a low thump. Wide slices spread across your ears; tall slices spread in pitch.`);
  ui.answers([]);
  start();
}

// ---------- The test ----------

function nextTrial() {
  const T = S.test;
  const tr = T.trials[T.i];
  S.shape = tr.shape;
  S.angle = tr.angle;
  T.answered = false;
  ui.say(`<b>Trial ${T.i + 1} of ${T.trials.length}.</b> A shape, turned by some amount. Which is it?`);
  ui.answers(NAMES.map((n, i) => [`${n} (${i + 1})`, () => answer(n)]));
  start();
}

function answer(name) {
  const T = S.test;
  if (!T || T.answered) return;
  T.answered = true;
  const tr = T.trials[T.i], ok = name === tr.shape;
  T.right.push({ shape: tr.shape, said: name, angle: Math.round(tr.angle / DEG), ok });
  S.hidden = false;
  const more = T.i + 1 < T.trials.length;
  ui.say(`${ok ? '<b>Right.</b>' : `<b>No</b>, you said ${name}.`} It was the ${tr.shape.toLowerCase()}, turned ${Math.round(tr.angle / DEG)}°. It is still playing, now with the picture.`);
  ui.answers(more ? [['Next', () => { T.i++; S.hidden = true; nextTrial(); }, 'primary']] : [['See the result', finish, 'primary']]);
}

function finish() {
  const T = S.test, k = T.right.filter((x) => x.ok).length, n = T.right.length;
  const p = chance(k, n, 0.2);
  const wrong = T.right.filter((x) => !x.ok).map((x) => `${x.shape}→${x.said}`).join(', ');
  report.add('slices', `Name the shape: ${k}/${n} (guessing gives this or better ${pct(p)} of the time)${wrong ? `; mistakes: ${wrong}` : ''}`, { trials: T.right, fill: P.fill });
  ui.say(`<b>Done.</b> ${k}/${n} right. Guessing among five would do this well ${pct(p)} of the time. The agents' rule for "learned the code": 5 of 10.${wrong ? ` Mistakes: ${wrong}.` : ''}`);
  ui.answers([]);
  S.playing = false;
  S.test = null;
}

function startTest() {
  const r = mulberry32(newSeed());
  const trials = shuffle([...NAMES, ...NAMES], r).map((shape) => ({ shape, angle: Math.floor(r() * 12) * 15 * DEG }));
  S.test = { trials, i: 0, right: [] };
  S.hidden = true;
  nextTrial();
}

function draw(g, W, H, dpr) {
  ui.label(S.hidden ? 'Picture hidden' : S.playing ? `${S.shape} · turned ${Math.round(S.angle / DEG)}°` : '');
  if (S.hidden) {
    g.fillStyle = '#9aa0aa';
    g.font = `${14 * dpr}px system-ui`;
    g.textAlign = 'center';
    g.fillText('Listening', W / 2, H / 2);
    return;
  }
  const cells = S.playing && S.cells ? S.cells : voxels(S.shape, S.angle);
  const u = Math.min(W / 16, H / 22);
  g.font = `${12 * dpr}px system-ui`;
  g.fillStyle = '#9aa0aa';
  g.textAlign = 'left';
  // From above: left-right across, depth up the page (front at the bottom).
  const ax = W / 2 - 3 * u * 1.6, ay = H * 0.06, cu = u * 1.6;
  g.fillText('From above (front at the bottom)', ax, ay - 4 * dpr);
  for (let k = 0; k < 8; k++) for (let i = 0; i < 6; i++) {
    const on = cells[k][i].length > 0;
    g.fillStyle = on ? (k === S.lit && S.playing ? '#f2b84b' : '#5fd0c5') : '#20242b';
    g.fillRect(ax + i * cu + 1, ay + (7 - k) * cu * 0.62 + 1, cu - 2, cu * 0.62 - 2);
  }
  // The slice now sounding, seen from the front.
  const by = ay + 8 * cu * 0.62 + 30 * dpr;
  g.fillStyle = '#9aa0aa';
  g.fillText('This slice from the front (bright cells sound)', ax, by - 4 * dpr);
  const slice = cells[Math.max(0, S.lit)];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const col = slice[i], on = col.includes(j);
    const sounding = on && (P.fill || j === col[0] || j === col[col.length - 1]);
    g.fillStyle = sounding ? '#f2b84b' : on ? '#3d6e69' : '#20242b';
    g.fillRect(ax + i * cu + 1, by + (5 - j) * cu * 0.8 + 1, cu - 2, cu * 0.8 - 2);
  }
}

export default {
  id: 'slices',
  name: 'Slices',
  blurb: 'A solid played front to back as a bar of music.',
  about: `
    <p>The agents' fallback in case sound placed around the head does not work for you. It uses only the three things ordinary stereo is sure to deliver: left and right, pitch, and time.</p>
    <p>The space is cut into 8 slices from front to back, one per beat. In each slice, where something is from left to right is where it sits between your ears, and how high it is is its note (six notes from A440 up). A wall is one full chord on one beat. A pole is a narrow chord held over two beats. A ball swells and shrinks. A cone widens.</p>
    <p>Turning the shape changes the bar: a wall turned edge-on becomes a thin line of notes running through every beat. The agents hoped that hearing a shape turn would make it a solid thing and not a tune.</p>
    <h3>What they doubted</h3>
    <p>They were plain that this is a code to be learned and decoded, not something perceived, and labelled it that way. A cube and a pole may be confusable, and a ball is less a smooth swell than three plateaus because the grid is so coarse.</p>`,
  build(root, u) {
    ui = u;
    const names = el('div', { class: 'names', id: 'sliceShapes' });
    for (const n of NAMES) button(names, n, () => show(n));
    root.append(names);
    const b = el('div', { class: 'buttons' });
    button(b, 'Start the test', startTest, 'primary');
    root.append(b);
    root.append(el('p', { class: 'hint', text: 'Listen to each shape with the picture first, and turn it. The test is 10 shapes at unknown turns, no picture. Keys 1 to 5 answer.' }));
    S.turn = slider(root, 'Turn the shape', 0, 345, 15, Math.round(S.angle / DEG), (v) => `${v}°`, (v) => { S.angle = v * DEG; });
    check(root, 'Keep turning slowly', P.spin, (v) => { P.spin = v; });
    check(root, 'Play every cell, not just top and bottom', P.fill, (v) => { P.fill = v; });
    slider(root, 'Beat length', 0.12, 0.5, 0.01, P.step, (v) => `${Math.round(v * 1000)} ms`, (v) => { P.step = v; });
  },
  enter(u) { ui = u; S.playing = false; S.test = null; S.hidden = false; S.lit = -1; ui.say('Pick a shape to hear it. Drag across the picture, or use the slider, to turn it.'); },
  leave() { S.playing = false; S.test = null; S.hidden = false; },
  tick,
  draw,
  key(code, down) {
    if (!down || !S.test) return false;
    const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(code);
    if (i < 0) return false;
    answer(NAMES[i]);
    return true;
  },
  pointer(kind, nx) {
    if (S.test) return;
    if (kind === 'down') S.drag = { nx, a: S.angle };
    if (kind === 'up') S.drag = null;
    if (S.drag && kind === 'move') {
      S.angle = (((S.drag.a + (nx - S.drag.nx) * Math.PI * 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (S.turn) S.turn.value = Math.round(S.angle / DEG / 15) * 15;
    }
  },
  _test: { voxels, S, P },
};
