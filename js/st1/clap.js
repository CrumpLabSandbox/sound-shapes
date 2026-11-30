// Click and clap: time as distance. You click, and each wall and pillar
// answers after the time sound takes to reach it and return. In a real room
// that is a few thousandths of a second and blurs into one sound. Slowed
// twelve times, each surface becomes its own tick, and an even row of
// pillars becomes an even row of beats. A pillar out of place is a beat out
// of time. No left-right hearing is needed.

import { AU, DEG, clamp, voice, wrap, mulberry32, newSeed, shuffle, chance, pct, el, slider, check, button, report } from './core.js';

const ROOM = { w: 6, l: 10, h: 3, ear: 1.6 };
const PILLARS = [2.5, 4.0, 5.5, 7.0, 8.5];
const P = { slow: 12, walls: true, shift: 0 };
const S = { pos: [3, 0.5], yaw: 0, keys: {}, rings: [], test: null, hidden: false };
let ui = null;

const pillars = (moved) => PILLARS.map((z, i) => ({ x: 2, z: z + (moved && moved.i === i ? moved.d : 0), r: 0.3 }));

// Every echo of one click from where the listener stands: when it comes
// back (seconds, already slowed), how loud, from where and how bright.
export function taps(pos, yaw, slow, walls, moved) {
  const c = 343 / slow;
  const out = [];
  const add = (path, az, el, k, extra) => out.push({ t: path / c, gain: k / Math.sqrt(Math.max(path, 0.5)), az: wrap(az - yaw), el, ...extra });
  if (walls) {
    add(2 * pos[0], -90 * DEG, 0, 0.5, { kind: 'wall' });
    add(2 * (ROOM.w - pos[0]), 90 * DEG, 0, 0.5, { kind: 'wall' });
    add(2 * (ROOM.l - pos[1]), 0, 0, 0.5, { kind: 'wall' });
    add(2 * pos[1], 180 * DEG, 0, 0.25, { kind: 'wall' });
    out.push({ t: (2 * ROOM.ear) / c, gain: 0.5 / Math.sqrt(2 * ROOM.ear), az: 0, el: -80 * DEG, kind: 'floor' });
    out.push({ t: (2 * (ROOM.h - ROOM.ear)) / c, gain: 0.5 / Math.sqrt(2 * (ROOM.h - ROOM.ear)), az: 0, el: 80 * DEG, kind: 'ceiling' });
  }
  for (const p of pillars(moved)) {
    const d = Math.hypot(p.x - pos[0], p.z - pos[1]) - p.r;
    if (d > 0.05) add(2 * d, Math.atan2(p.x - pos[0], p.z - pos[1]), 0, 0.6, { kind: 'pillar' });
  }
  return out;
}

function burst(when, gain, node) {
  const ctx = AU.ctx, n = Math.floor(ctx.sampleRate * 0.004);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.min(1, i / 12, (n - i) / 24);
  const src = new AudioBufferSourceNode(ctx, { buffer: buf });
  const g = new GainNode(ctx, { gain });
  src.connect(g);
  g.connect(node);
  src.start(when);
}

// One click and all its echoes. Returns how long the echoes last.
function click(when, moved = null, pos = S.pos, yaw = S.yaw) {
  const ctx = AU.ctx;
  burst(when, 0.9, AU.bus);
  let end = 0;
  for (const tp of taps(pos, yaw, P.slow, P.walls, moved)) {
    const v = voice();
    v.in.gain.value = 1;
    v.dir(tp.az, tp.el, 2.5, 0.01, true);
    v.lp.frequency.value = tp.kind === 'floor' ? 1500 : tp.kind === 'pillar' ? 2500 : tp.kind === 'ceiling' ? 12000 : 6000;
    burst(when + tp.t, tp.gain * 2.2, v.in);
    end = Math.max(end, tp.t);
    setTimeout(() => { try { v.pan.disconnect(); } catch { /* gone */ } }, (when - ctx.currentTime + tp.t + 0.5) * 1000);
  }
  S.rings.push({ t0: when, pos: [...pos] });
  return end;
}

async function doClick() {
  await ui.audio();
  if (S.test) return;
  click(AU.ctx.currentTime + 0.03, P.shift ? { i: 2, d: P.shift } : null);
}

// ---------- The odd-one-out test ----------

function makeTest() {
  const r = mulberry32(newSeed());
  const cells = shuffle([[1, 1], [1, -1], [2, 1], [2, -1], [3, 1], [3, -1]], r);
  const main = Array.from({ length: 10 }, (_, k) => {
    const walls = k % 2 === 1;
    let [i, sign] = cells[k % cells.length];
    if (walls && i === 1 && sign < 0) sign = 1; // this one would land on a wall's echo
    return { walls, moved: { i, d: 0.3 * sign }, odd: Math.floor(r() * 3), easy: false };
  });
  const easy = [0, 1].map((k) => ({ walls: false, moved: { i: 1 + k, d: 0.6 }, odd: Math.floor(r() * 3), easy: true }));
  return { trials: [...easy, ...main], i: 0, right: [], replayed: false, busy: false };
}

function playTrial() {
  const T = S.test, tr = T.trials[T.i];
  P.walls = tr.walls;
  S.pos = [3, 0.5];
  S.yaw = 0;
  T.busy = true;
  let when = AU.ctx.currentTime + 0.3;
  for (let k = 0; k < 3; k++) {
    const len = click(when, k === tr.odd ? tr.moved : null);
    when += len + 1.0;
  }
  setTimeout(() => { T.busy = false; }, (when - AU.ctx.currentTime - 1) * 1000);
  ui.say(`<b>${tr.easy ? 'Warm-up' : 'Trial'} ${T.i + 1} of ${T.trials.length}</b> (${tr.walls ? 'walls and pillars' : 'pillars only'}). Three clicks, each with its row of echoes. In one of them a pillar has moved. Which one?`);
  ui.answers([['First (1)', () => answer(0)], ['Second (2)', () => answer(1)], ['Third (3)', () => answer(2)], ['Hear again', () => { if (!T.replayed && !T.busy) { T.replayed = true; playTrial(); } }]]);
}

function answer(k) {
  const T = S.test;
  if (!T || T.answered) return;
  const tr = T.trials[T.i];
  T.answered = true;
  const ok = k === tr.odd;
  T.right.push({ ok, walls: tr.walls, easy: tr.easy, shift: tr.moved.d });
  const more = T.i + 1 < T.trials.length;
  ui.say(`${ok ? '<b>Right.</b>' : '<b>No.</b>'} It was number ${tr.odd + 1}: pillar ${tr.moved.i + 1} was ${Math.abs(tr.moved.d) * 100} cm ${tr.moved.d > 0 ? 'farther' : 'nearer'}.`);
  ui.answers(more ? [['Next', () => { T.i++; T.replayed = false; T.answered = false; playTrial(); }, 'primary']] : [['See the result', finish, 'primary']]);
}

function finish() {
  const T = S.test;
  const main = T.right.filter((x) => !x.easy);
  const k = main.filter((x) => x.ok).length, off = main.filter((x) => !x.walls), on = main.filter((x) => x.walls);
  const kOff = off.filter((x) => x.ok).length, kOn = on.filter((x) => x.ok).length, kEasy = T.right.filter((x) => x.easy && x.ok).length;
  const p = chance(k, main.length, 1 / 3);
  report.add('clap', `Moved pillar: ${k}/${main.length} (pillars only ${kOff}/${off.length}, with walls ${kOn}/${on.length}, warm-up ${kEasy}/2) at ${P.slow}× slower; guessing gives this or better ${pct(p)} of the time`, { trials: T.right, slow: P.slow });
  ui.say(`<b>Done.</b> ${k}/${main.length} right: pillars only ${kOff}/${off.length}, with walls ${kOn}/${on.length}. Guessing would do this well ${pct(p)} of the time. The agents' rule for "heard it": 7 of 10, with 4 of 5 in the pillars-only trials.`);
  ui.answers([]);
  S.test = null;
  S.hidden = false;
}

async function startTest() {
  await ui.audio();
  S.test = makeTest();
  S.hidden = true;
  playTrial();
}

function tick(dt) {
  if (S.test) return;
  const turn = (S.keys.right ? 1 : 0) - (S.keys.left ? 1 : 0);
  const go = (S.keys.fwd ? 1 : 0) - (S.keys.back ? 1 : 0);
  S.yaw += turn * 90 * DEG * dt;
  if (go) {
    const nx = clamp(S.pos[0] + Math.sin(S.yaw) * go * 1.5 * dt, 0.3, ROOM.w - 0.3);
    const nz = clamp(S.pos[1] + Math.cos(S.yaw) * go * 1.5 * dt, 0.3, ROOM.l - 0.3);
    if (!pillars(null).some((p) => Math.hypot(p.x - nx, p.z - nz) < p.r + 0.2)) S.pos = [nx, nz];
  }
}

function draw(g, W, H, dpr) {
  const sc = Math.min((W - 60 * dpr) / ROOM.w, (H - 60 * dpr) / ROOM.l);
  const ox = (W - ROOM.w * sc) / 2, oy = (H + ROOM.l * sc) / 2;
  const X = (x) => ox + x * sc, Y = (z) => oy - z * sc;
  ui.label(S.hidden ? 'Room hidden' : `${P.slow}× slower`);
  const now = AU.ctx ? AU.ctx.currentTime : 0;
  S.rings = S.rings.filter((r) => now - r.t0 < 1.5 * (24 / 343) * P.slow);
  if (S.hidden) {
    g.fillStyle = '#9aa0aa';
    g.font = `${14 * dpr}px system-ui`;
    g.textAlign = 'center';
    g.fillText('Listening', W / 2, H / 2);
    return;
  }
  g.strokeStyle = P.walls ? '#9aa0aa' : '#2c313a';
  g.lineWidth = 3 * dpr;
  g.strokeRect(X(0), Y(ROOM.l), ROOM.w * sc, ROOM.l * sc);
  g.fillStyle = '#f2b84b';
  for (const p of pillars(P.shift ? { i: 2, d: P.shift } : null)) { g.beginPath(); g.arc(X(p.x), Y(p.z), p.r * sc, 0, 7); g.fill(); }
  // The click's wave: when the ring touches something, you hear its echo.
  g.save();
  g.beginPath(); g.rect(X(0), Y(ROOM.l), ROOM.w * sc, ROOM.l * sc); g.clip();
  for (const r of S.rings) {
    const rad = ((now - r.t0) * (343 / P.slow)) / 2;
    if (rad <= 0) continue;
    g.strokeStyle = `rgba(95,208,197,${clamp(1 - rad / 11, 0, 0.8)})`;
    g.lineWidth = 2 * dpr;
    g.beginPath(); g.arc(X(r.pos[0]), Y(r.pos[1]), rad * sc, 0, 7); g.stroke();
  }
  g.restore();
  g.fillStyle = '#e9e6df';
  g.beginPath(); g.arc(X(S.pos[0]), Y(S.pos[1]), 6 * dpr, 0, 7); g.fill();
  g.strokeStyle = '#e9e6df';
  g.lineWidth = 2 * dpr;
  g.beginPath(); g.moveTo(X(S.pos[0]), Y(S.pos[1])); g.lineTo(X(S.pos[0] + Math.sin(S.yaw) * 0.6), Y(S.pos[1] + Math.cos(S.yaw) * 0.6)); g.stroke();
}

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'fwd', KeyW: 'fwd', ArrowDown: 'back', KeyS: 'back' };

export default {
  id: 'clap',
  name: 'Click and clap',
  blurb: 'One click, and the room answers as a rhythm.',
  about: `
    <p>Clap in a hall and the echoes tell you its size. In a room they come back within a few thousandths of a second, too fast to hear apart. The agents' idea: slow sound down twelve times, so each wall and pillar answers with its own tick, later the farther away it is.</p>
    <p>The room has a row of five pillars on your left, evenly spaced, so they answer as an even row of beats. People are very good at hearing a beat that comes early or late. Move one pillar by 30 cm and its beat moves by about 20 thousandths of a second.</p>
    <p>This needs no sense of direction at all, so the agents kept it as the fallback if left-right hearing through these headphones turns out to be poor. One click gives the whole room at once, where the Bat sonar page reports a few directions.</p>
    <h3>What they doubted</h3>
    <p>The wall echoes land among the pillar beats and may hide them, which is why half the test turns the walls off. And slowed twelve times the room may simply sound like an enormous cave.</p>`,
  build(root, u) {
    ui = u;
    const b = el('div', { class: 'buttons' });
    button(b, 'Click (space)', doClick, 'primary');
    button(b, 'Start the test', startTest);
    root.append(b);
    root.append(el('p', { class: 'hint', text: 'Arrow keys or W A S D walk and turn. Click from different places and listen to the rhythm change. The ring on the picture is the click travelling out: you hear each thing as the ring reaches it.' }));
    slider(root, 'Slow sound down', 1, 40, 1, P.slow, (v) => `${v}×`, (v) => { P.slow = v; });
    check(root, 'Walls, floor and ceiling answer too', P.walls, (v) => { P.walls = v; });
    slider(root, 'Move the middle pillar', -1, 1, 0.1, P.shift, (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(0)} cm`, (v) => { P.shift = v; });
    root.append(el('p', { class: 'hint', text: 'The test: 2 warm-ups and 10 trials of three clicks each, about 2 minutes. Keys 1, 2, 3 answer.' }));
  },
  enter(u) { ui = u; S.test = null; S.hidden = false; ui.say('Press <b>Click</b> (or the space bar) and listen to the echoes come back. Try it at 1× to hear how fast a real room answers.'); },
  leave() { S.test = null; S.hidden = false; S.keys = {}; },
  tick,
  draw,
  key(code, down, repeat) {
    if (S.test && down) {
      const k = { Digit1: 0, Digit2: 1, Digit3: 2 }[code];
      if (k !== undefined) { answer(k); return true; }
    }
    if (code === 'Space') { if (down && !repeat) doClick(); return true; }
    const k = KEYS[code];
    if (!k) return false;
    S.keys[k] = down;
    return true;
  },
  _test: { taps, S, P },
};
