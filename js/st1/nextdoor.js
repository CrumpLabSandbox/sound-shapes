// Next door: music in another room. The agents' first choice.
//
// Nothing here is a code to learn. Music behind a closed door is quiet and
// dull and seems to come from the door. When the door opens it gets louder
// and clearer. A wall in the way dulls it and moves it to the wall's end.
// The sound takes the shortest path around walls (a taut string from you to
// the music): its direction is the string's first leg, its loudness the
// string's length, and its dullness how sharply the string bends.

import { AU, DEG, clamp, db, smooth, wrap, voice, reverb, blip, noise, el, slider, check, button, report } from './core.js';

const R_BODY = 0.2;
const P = { doorLoss: 10, shadow: 1, speed: 1.2, gate: true, conflict: false, source: 'party' };

function house(mirror) {
  const m = (x) => (mirror ? 8 - x : x);
  const seg = (a, b, c, d) => [m(a), b, m(c), d];
  return {
    mirror,
    walls: [seg(0, 0, 3, 0), seg(0, 0, 0, 6), seg(0, 6, 3, 6), seg(3, 0, 3, 1), seg(3, 2, 3, 6), seg(3, 0, 8, 0), seg(8, 0, 8, 5), seg(3, 5, 8, 5), seg(3, 2.5, 6.5, 2.5)],
    door: seg(3, 1, 3, 2),
    way: [[m(3), 1.15], [m(3), 1.85], [m(6.65), 2.5]],
    radio: [m(4.5), 4.0],
    start: [m(1.5), 0.5],
  };
}

const cross = (ax, az, bx, bz) => ax * bz - az * bx;
// Does the open segment p-q cross the wall a-b?
function hit(p, q, w) {
  const rx = q[0] - p[0], rz = q[1] - p[1], sx = w[2] - w[0], sz = w[3] - w[1];
  const d = cross(rx, rz, sx, sz);
  if (Math.abs(d) < 1e-9) return false;
  const t = cross(w[0] - p[0], w[1] - p[1], sx, sz) / d;
  const u = cross(w[0] - p[0], w[1] - p[1], rx, rz) / d;
  return t > 1e-6 && t < 1 - 1e-6 && u >= -1e-6 && u <= 1 + 1e-6;
}
const sees = (h, p, q) => !h.walls.some((w) => hit(p, q, w));
const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);

// The taut string from the listener to the music.
export function tautPath(h, L) {
  const nodes = [L, ...h.way, h.radio];
  const n = nodes.length;
  const best = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  best[0] = 0;
  for (let k = 0; k < n; k++) {
    let i = -1;
    for (let j = 0; j < n; j++) if (!done[j] && (i < 0 || best[j] < best[i])) i = j;
    if (i < 0 || best[i] === Infinity) break;
    done[i] = true;
    for (let j = 0; j < n; j++) {
      if (done[j] || !sees(h, nodes[i], nodes[j])) continue;
      const d = best[i] + dist(nodes[i], nodes[j]);
      if (d < best[j]) { best[j] = d; prev[j] = i; }
    }
  }
  if (best[n - 1] === Infinity) return null;
  const idx = [];
  for (let i = n - 1; i >= 0; i = prev[i]) idx.unshift(i);
  const pts = idx.map((i) => nodes[i]);
  let bend = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const b = Math.atan2(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    bend += Math.abs(wrap(b - a)) / DEG;
  }
  let viaDoor = idx.includes(1) || idx.includes(2);
  for (let i = 0; i < pts.length - 1; i++) if (hit(pts[i], pts[i + 1], h.door)) viaDoor = true;
  return { pts, len: best[n - 1], bend, viaDoor, straight: dist(L, h.radio) };
}

// What the music sounds like from here: level in dB, cutoff in Hz and the
// bearing of the string's first leg (radians, world frame).
export function hear(h, L, u) {
  const p = tautPath(h, L);
  if (!p) return null;
  const eff = p.bend * smooth((p.len - p.straight) / 0.5);
  const door = p.viaDoor ? 1 - u : 0;
  const level = -15 * Math.log10(Math.max(p.len, 1)) - Math.min(8, 0.07 * eff) * P.shadow - P.doorLoss * door;
  const shadowCut = Math.max(600, 14000 / (1 + (eff * P.shadow) / 9));
  const doorCut = p.viaDoor ? 450 * Math.pow(14000 / 450, smooth(u)) : 14000;
  const to = P.conflict ? h.radio : p.pts[1];
  return { ...p, level, cut: Math.min(shadowCut, doorCut), bearing: Math.atan2(to[0] - L[0], to[1] - L[1]), door };
}

// ---------- The music, computed once ----------

function loopBuffer(kind) {
  const ctx = AU.ctx, sr = ctx.sampleRate, n = Math.floor(sr * 8);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const add = (t0, dur, fn) => {
    const i0 = Math.floor(t0 * sr), len = Math.floor(dur * sr);
    for (let i = 0; i < len; i++) d[(i0 + i) % n] += fn(i / sr, i);
  };
  const pole = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / sr);
  const saw = (f, t) => 2 * ((f * t) % 1) - 1;
  if (kind === 'party') {
    const bass = [110, 110, 130.81, 98];
    for (let b = 0; b < 16; b++) {
      const t0 = b * 0.5;
      let ph = 0;
      add(t0, 0.3, (t) => { ph += (2 * Math.PI * (55 + 45 * Math.exp(-t / 0.03))) / sr; return Math.sin(ph) * Math.exp(-t / 0.11) * 0.9 + (t < 0.003 ? (Math.random() - 0.5) * 0.5 : 0); });
      let last = 0;
      add(t0 + 0.25, 0.05, (t) => { const x = Math.random() * 2 - 1; const y = x - last; last = x; return y * Math.exp(-t / 0.01) * 0.2; });
      for (const off of [0, 0.25]) {
        let y = 0;
        const a = pole(400), f = bass[Math.floor(b / 4)];
        add(t0 + off, 0.22, (t) => { y += a * (saw(f, t) - y); return y * 0.5 * Math.min(1, t / 0.005) * Math.min(1, (0.22 - t) / 0.03); });
      }
      if (b % 2 === 1) {
        let y = 0;
        const a = pole(3000);
        add(t0, 0.25, (t) => { y += a * ((saw(440, t) + saw(523.25, t) + saw(659.25, t)) / 3 - y); return y * 0.4 * Math.min(1, t / 0.005) * Math.exp(-t / 0.12); });
      }
    }
  } else {
    // A plain three-note tune and hiss, for comparison with the party music.
    const tune = [440, 554.37, 659.25, 554.37];
    for (let k = 0; k < 16; k++) {
      let y = 0;
      const a = pole(3000), f = tune[k % 4];
      add(k * 0.5, 0.25, (t) => { y += a * (saw(f, t) - y); return y * 0.5 * Math.min(1, t / 0.008) * Math.min(1, (0.25 - t) / 0.04); });
    }
    let y = 0;
    for (let i = 0; i < n; i++) { y += 0.2 * (Math.random() * 2 - 1 - y); d[i] += y * 0.12; }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += d[i] * d[i];
  const k = 0.2 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) d[i] = 0.9 * Math.tanh((d[i] * k) / 0.9);
  return buf;
}

// ---------- State ----------

const S = { mode: 'idle', h: house(false), pos: [1.5, 0.5], yaw: 0, u: 0, t: 0, walked: 0, taut: 0, bumps: 0, trace: [], hidden: false, keys: {}, done: false, reveal: false, stepAcc: 0, lastBump: 0, info: null };
const N = {};
let ui = null;

async function ensure() {
  await ui.audio();
  if (!N.music) {
    N.rev = reverb(0.35);
    N.music = voice({ send: N.rev });
    N.door = voice({ send: N.rev });
    N.bufs = {};
  }
}

function stopSound() {
  if (N.src) { try { N.src.stop(); } catch { /* not started */ } N.src = null; }
  if (N.music) N.music.level(0, 0.03);
}

function startMusic() {
  stopSound();
  if (!N.bufs[P.source]) N.bufs[P.source] = loopBuffer(P.source);
  N.src = new AudioBufferSourceNode(AU.ctx, { buffer: N.bufs[P.source], loop: true });
  N.src.connect(N.music.in);
  N.src.start();
}

// The latch, the hinge and the air the door moves, heard at the door.
function doorFoley() {
  const c = [(S.h.door[0] + S.h.door[2]) / 2, 1.5];
  const az = wrap(Math.atan2(c[0] - S.pos[0], c[1] - S.pos[1]) - S.yaw);
  N.door.dir(az, 0, 2, 0.01, true);
  N.door.in.gain.setValueAtTime(1 / Math.max(1, dist(S.pos, c)), AU.ctx.currentTime);
  const t = AU.ctx.currentTime + 0.02;
  blip({ when: t, dur: 0.02, bp: 2500, q: 2, gain: 0.5, dest: N.door.in });
  blip({ when: t, dur: 0.03, freq: 900, gain: 0.25, dest: N.door.in });
  blip({ when: t + 0.05, dur: 0.4, freq: 180, to: 260, type: 'sawtooth', bp: 1200, q: 6, gain: 0.05, dest: N.door.in });
  blip({ when: t + 0.05, dur: 0.9, bp: 500, q: 0.8, gain: 0.06, dest: N.door.in });
}

async function begin(mode) {
  await ensure();
  S.mode = mode;
  S.h = house(mode === 'pic');
  S.pos = [...S.h.start];
  S.yaw = 0;
  S.u = mode === 'free' ? 1 : 0;
  S.t = 0;
  S.walked = 0;
  S.bumps = 0;
  S.trace = [[...S.pos]];
  S.done = false;
  S.reveal = false;
  S.opened = mode === 'free';
  S.hidden = mode === 'passive' || mode === 'ear';
  S.taut = tautPath(S.h, S.pos).len;
  startMusic();
  ui.answers(mode === 'passive' ? [] : [["I can't find it", () => finish(false)]]);
  ui.say({
    passive: 'Just listen. You will be walked along. Nothing to do.',
    pic: 'Walk to the music. You move forward by yourself; steer with ◀ ▶ (or the arrow keys). This house is the mirror image of the one you will walk by ear.',
    ear: 'Now by ear. Walk to the music: turn until it is straight ahead and keep it there.',
    free: 'Walk anywhere. Press O (or the button) to close and open the door. Hold ▼ to stand still.',
  }[mode]);
}

function finish(arrived) {
  if (S.done) return;
  S.done = true;
  const ratio = S.walked / S.taut;
  if (arrived) [0, 0.12, 0.24].forEach((dt, i) => blip({ when: AU.ctx.currentTime + dt, dur: 0.25, freq: [660, 880, 1320][i], gain: 0.12 }));
  setTimeout(stopSound, arrived ? 900 : 0);
  if (S.mode === 'passive') {
    ui.say('<b>In one sentence, what was in that sound?</b> Use your own words. "I don\'t know" is fine.');
    ui.ask('What was in that sound?', (text) => {
      if (text) report.note('nextdoor', 'first', text);
      ui.say('It was meant to be: <b>music in a room behind a closed door. The door opened, and you walked through it and around a wall to the music.</b> Next, try <b>2 · Walk with the picture</b>, then <b>3 · Walk by ear</b>.');
      ui.answers([]);
      S.reveal = true;
      S.hidden = false;
    });
    report.add('nextdoor', 'Listened to the hidden walk');
    return;
  }
  if (S.mode === 'free') return;
  const what = S.mode === 'pic' ? 'With the picture' : 'By ear';
  const extra = `${P.conflict ? ', tricky direction' : ''}${P.source === 'tune' ? ', plain tune' : ''}`;
  const summary = arrived
    ? `${what}${extra}: arrived in ${S.t.toFixed(0)} s, walked ${S.walked.toFixed(1)} m, ${ratio.toFixed(2)}× the shortest path, ${S.bumps} bumps`
    : `${what}${extra}: gave up after ${S.t.toFixed(0)} s and ${S.walked.toFixed(1)} m, ${S.bumps} bumps`;
  report.add('nextdoor', summary, { mode: S.mode, arrived, seconds: +S.t.toFixed(1), walked: +S.walked.toFixed(2), ratio: +ratio.toFixed(2), bumps: S.bumps, conflict: P.conflict, source: P.source, trace: S.trace.filter((_, i) => i % 4 === 0).map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]) });
  S.hidden = false;
  S.reveal = true;
  ui.say(`${arrived ? '<b>You found it.</b>' : 'Stopped.'} You walked ${S.walked.toFixed(1)} m; the shortest way was ${S.taut.toFixed(1)} m (${ratio.toFixed(2)}×). The line on the picture is where you went. The agents' guess: under 1.5× means the walls were heard; over 2.5× means feeling along them.`);
  ui.answers([]);
}

// Move a body of radius R_BODY to p, pushed back out of any wall it would
// overlap, so it slides along walls and round their ends.
function settle(p) {
  const walls = S.u < 0.5 ? [...S.h.walls, S.h.door] : S.h.walls;
  const q = [...p];
  for (let pass = 0; pass < 3; pass++) {
    for (const w of walls) {
      const vx = w[2] - w[0], vz = w[3] - w[1];
      const t = clamp(((q[0] - w[0]) * vx + (q[1] - w[1]) * vz) / (vx * vx + vz * vz), 0, 1);
      const nx = q[0] - w[0] - t * vx, nz = q[1] - w[1] - t * vz;
      const d = Math.hypot(nx, nz);
      if (d < R_BODY && d > 1e-6) { q[0] += (nx / d) * (R_BODY - d); q[1] += (nz / d) * (R_BODY - d); }
    }
  }
  return q;
}

function tick(dt) {
  if (S.mode === 'idle' || !AU.ctx) return;
  const now = AU.ctx.currentTime;
  if (!S.done) S.t += dt;

  // The door: closed at first, then it opens over one second.
  const openAt = S.mode === 'passive' ? 4 : 3;
  if (S.mode !== 'free' && !S.opened && S.t >= openAt) { S.opened = true; doorFoley(); }
  const target = S.opened ? 1 : 0;
  S.u = clamp(S.u + Math.sign(target - S.u) * dt, 0, 1);

  let info = hear(S.h, S.pos, S.u);
  if (!info) return;
  let rel = wrap(info.bearing - S.yaw);

  if (!S.done) {
    let go = 0;
    const walkAt = S.mode === 'passive' ? 5 : S.mode === 'free' ? 0 : 3.5;
    if (S.mode === 'passive') {
      // Walked along the string by an autopilot.
      const p = tautPath(S.h, S.pos);
      const want = Math.atan2(p.pts[1][0] - S.pos[0], p.pts[1][1] - S.pos[1]);
      if (S.t >= walkAt) {
        const turn = wrap(want - S.yaw);
        S.yaw += clamp(turn, -120 * DEG * dt, 120 * DEG * dt);
        go = Math.abs(turn) < 40 * DEG ? 1 : 0.2;
      }
    } else {
      const turn = (S.keys.right ? 1 : 0) - (S.keys.left ? 1 : 0);
      S.yaw += turn * 75 * DEG * dt;
      if (S.t >= walkAt && !S.keys.stop) go = P.gate && S.mode !== 'free' ? clamp((90 - Math.abs(rel) / DEG) / 45, 0, 1) : 1;
    }
    if (go > 0) {
      const step = P.speed * go * dt;
      const dx = Math.sin(S.yaw) * step, dz = Math.cos(S.yaw) * step;
      const next = settle([S.pos[0] + dx, S.pos[1] + dz]);
      if (dist(S.pos, next) < 0.5 * step && now - S.lastBump > 0.5) { S.lastBump = now; S.bumps++; blip({ dur: 0.12, freq: 120, to: 70, gain: 0.3 }); }
      {
        const moved = dist(S.pos, next);
        S.walked += moved;
        S.stepAcc += moved;
        S.pos = next;
        if (S.stepAcc > 0.65) {
          S.stepAcc = 0;
          blip({ dur: 0.06, lp: 600, gain: 0.07, send: N.rev, sendGain: 0.5 });
          blip({ dur: 0.05, freq: 100, gain: 0.05 });
          S.trace.push([...S.pos]);
        }
      }
    }
    if (dist(S.pos, S.h.radio) < 0.5) finish(true);
    else if (S.mode !== 'free' && S.t > 90) finish(false);
    info = hear(S.h, S.pos, S.u) || info;
    rel = wrap(info.bearing - S.yaw);
  }

  S.info = info;
  if (N.src) {
    N.music.dir(rel, 0, 2, 0.12);
    N.music.level(3 * db(info.level), 0.05);
    N.music.cut(info.cut, 0.06);
    N.music.wet(0.25 * db(info.level * 0.5) * (1 + info.door));
  }
  ui.status(S.done ? '' : `${S.t.toFixed(0)} s`);
}

function draw(g, W, H, dpr) {
  const pad = 30 * dpr, sc = Math.min((W - 2 * pad) / 8, (H - 2 * pad) / 6);
  const ox = (W - 8 * sc) / 2, oy = (H + 6 * sc) / 2;
  const X = (x) => ox + x * sc, Y = (z) => oy - z * sc;
  ui.label(S.mode === 'idle' ? '' : S.hidden ? 'Picture hidden' : S.h.mirror ? 'Mirrored house' : 'The house');
  if (S.hidden) {
    g.strokeStyle = '#2c313a';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(W / 2, H / 2, Math.min(W, H) * 0.3, 0, 7);
    g.stroke();
    g.fillStyle = '#9aa0aa';
    g.font = `${14 * dpr}px system-ui`;
    g.textAlign = 'center';
    g.fillText('Listening', W / 2, H / 2);
    return;
  }
  g.lineCap = 'round';
  g.strokeStyle = '#9aa0aa';
  g.lineWidth = 3 * dpr;
  for (const w of S.h.walls) { g.beginPath(); g.moveTo(X(w[0]), Y(w[1])); g.lineTo(X(w[2]), Y(w[3])); g.stroke(); }
  // The door swings open about its lower end.
  const d = S.h.door, a = S.u * 80 * DEG * (S.h.mirror ? -1 : 1);
  g.strokeStyle = '#f2b84b';
  g.beginPath();
  g.moveTo(X(d[0]), Y(d[1]));
  g.lineTo(X(d[0] + Math.sin(a)), Y(d[1] + Math.cos(a)));
  g.stroke();
  if (S.info && !S.done && S.mode !== 'ear') {
    g.strokeStyle = 'rgba(95,208,197,0.5)';
    g.lineWidth = 1.5 * dpr;
    g.setLineDash([5 * dpr, 5 * dpr]);
    g.beginPath();
    S.info.pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))));
    g.stroke();
    g.setLineDash([]);
  }
  if (S.trace.length > 1) {
    g.strokeStyle = 'rgba(242,184,75,0.7)';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    S.trace.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))));
    g.lineTo(X(S.pos[0]), Y(S.pos[1]));
    g.stroke();
  }
  g.fillStyle = '#5fd0c5';
  g.fillRect(X(S.h.radio[0]) - 7 * dpr, Y(S.h.radio[1]) - 7 * dpr, 14 * dpr, 14 * dpr);
  g.fillStyle = '#e9e6df';
  g.beginPath();
  g.arc(X(S.pos[0]), Y(S.pos[1]), 7 * dpr, 0, 7);
  g.fill();
  g.strokeStyle = '#e9e6df';
  g.lineWidth = 2 * dpr;
  g.beginPath();
  g.moveTo(X(S.pos[0]), Y(S.pos[1]));
  g.lineTo(X(S.pos[0] + Math.sin(S.yaw) * 0.5), Y(S.pos[1] + Math.cos(S.yaw) * 0.5));
  g.stroke();
}

const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'stop', KeyS: 'stop' };

export default {
  id: 'nextdoor',
  name: 'Next door',
  blurb: 'Music behind a door and around a wall. Walk to it.',
  about: `
    <p>The agents' first choice, because it asks for no code to be learned. Everyone already knows what music in the next room sounds like: quiet, dull, coming from the door. When the door opens it gets louder. A wall in the way dulls the sound and makes it seem to come from the wall's end.</p>
    <p>Here the sound takes the shortest way round the walls, like a taut string from you to the music. Its direction is the first stretch of the string, its loudness the string's length, and its dullness how sharply the string bends. So keeping the music straight ahead walks you along the string.</p>
    <p>These cues use only left and right, loudness and dullness, which are the things this kind of headphone sound does well.</p>
    <h3>What they doubted</h3>
    <p>Someone who just follows "louder" also gets there, so arriving does not show which cue you used. The <i>tricky</i> option pulls the two apart: the direction points straight at the music, through the wall, while loudness still follows the path. They also worried the party music makes it too easy; the plain tune is there to compare.</p>`,
  build(root, u) {
    ui = u;
    const steps = el('div', { class: 'buttons' });
    button(steps, '1 · Listen first', () => begin('passive'), 'primary');
    button(steps, '2 · Walk with the picture', () => begin('pic'));
    button(steps, '3 · Walk by ear', () => begin('ear'));
    button(steps, 'Explore freely', () => begin('free'));
    root.append(steps);
    const pad = el('div', { class: 'pad', style: 'margin-bottom:12px' });
    for (const [k, label, name] of [['left', '◀', 'Turn left'], ['stop', '▼', 'Stand still'], ['right', '▶', 'Turn right']]) {
      const b = el('button', { text: label, 'aria-label': name });
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); S.keys[k] = true; });
      for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { S.keys[k] = false; });
      pad.append(b);
    }
    root.append(pad);
    button(root, 'Open or close the door (O)', () => { if (S.mode === 'free') { S.opened = !S.opened; if (S.opened) doorFoley(); } });
    root.append(el('p', { class: 'hint', style: 'margin-top:10px', text: 'You walk forward by yourself. ◀ ▶ or the arrow keys turn you. ▼ stands still.' }));
    const src = el('select', { onchange: () => { P.source = src.value; } }, [el('option', { value: 'party', text: 'Party music' }), el('option', { value: 'tune', text: 'A plain tune and hiss' })]);
    src.value = P.source;
    root.append(el('label', { class: 'row' }, ['The sound is', src]));
    check(root, 'Only walk while facing the sound', P.gate, (v) => { P.gate = v; });
    check(root, 'Tricky: direction points straight at the music, through walls', P.conflict, (v) => { P.conflict = v; });
    slider(root, 'Door thickness', 0, 24, 1, P.doorLoss, (v) => `${v} dB`, (v) => { P.doorLoss = v; });
    slider(root, 'Wall shadow', 0, 2.5, 0.1, P.shadow, (v) => `${v.toFixed(1)}×`, (v) => { P.shadow = v; });
    slider(root, 'Walking speed', 0.5, 2.5, 0.1, P.speed, (v) => `${v.toFixed(1)} m/s`, (v) => { P.speed = v; });
  },
  enter(u) {
    ui = u;
    S.mode = 'idle';
    S.hidden = false;
    S.h = house(false);
    S.pos = [...S.h.start];
    S.yaw = 0;
    S.u = 0;
    S.trace = [];
    S.info = null;
    ui.say('Start with <b>1 · Listen first</b>: a 12 second walk with no picture, then one question. After that, walk it yourself with the picture, and then by ear.');
  },
  leave() { stopSound(); S.mode = 'idle'; S.keys = {}; },
  tick,
  draw,
  key(code, down, repeat) {
    if (code === 'KeyO' && down && !repeat && S.mode === 'free') { S.opened = !S.opened; if (S.opened) doorFoley(); return true; }
    const k = KEYS[code];
    if (!k) return false;
    S.keys[k] = down;
    return true;
  },
  _test: { house, tautPath, hear, S, P },
};
