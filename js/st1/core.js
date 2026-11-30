// Shared pieces for the Subtext round 1 page: one audio context and output
// chain, voices that can be placed around the head, seeded random numbers,
// small UI builders and the report that collects what the listener did.

import { makeIR, dirFrom } from '../space.js';

export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const db = (d) => Math.pow(10, d / 20);
export const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- Random numbers (seeded, so a run can be repeated) ----------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const newSeed = () => (crypto.getRandomValues(new Uint32Array(1))[0]);
export function shuffle(list, r) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Audio ----------

export const AU = { ctx: null, bus: null, vol: null, conv: {} };

// The agents' output rule: no compressor that would flatten loudness cues,
// only a limiter near the top and a soft clipper that cannot pass full scale.
export async function audio() {
  if (!AU.ctx) {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    AU.ctx = ctx;
    AU.bus = ctx.createGain();
    AU.vol = ctx.createGain();
    AU.vol.gain.value = 0.7;
    const lim = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 2, ratio: 20, attack: 0.001, release: 0.05 });
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = 0.89 * Math.tanh((i / 1024 - 1) / 0.89);
    clip.curve = curve;
    clip.oversample = '2x';
    AU.bus.connect(AU.vol);
    AU.vol.connect(lim);
    lim.connect(clip);
    clip.connect(ctx.destination);
    const split = ctx.createChannelSplitter(2);
    clip.connect(split);
    AU.anL = ctx.createAnalyser();
    AU.anR = ctx.createAnalyser();
    split.connect(AU.anL, 0);
    split.connect(AU.anR, 1);
  }
  if (AU.ctx.state !== 'running') await AU.ctx.resume();
  return AU.ctx;
}

// A room echo with the given decay time, made once and shared.
export function reverb(seconds) {
  const key = seconds.toFixed(2);
  if (!AU.conv[key]) {
    const c = AU.ctx.createConvolver();
    c.buffer = makeIR(AU.ctx, seconds);
    const out = AU.ctx.createGain();
    out.gain.value = 0.5;
    c.connect(out);
    out.connect(AU.bus);
    AU.conv[key] = c;
  }
  return AU.conv[key];
}

const noiseCache = {};
export function noise(seconds = 2) {
  const key = String(seconds);
  if (!noiseCache[key]) {
    const n = Math.floor(seconds * AU.ctx.sampleRate);
    const b = AU.ctx.createBuffer(1, n, AU.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noiseCache[key] = b;
  }
  return noiseCache[key];
}

// A channel with its own loudness, dullness and place around the head.
// Distance is never left to the panner: each page sets loudness itself.
export function voice({ hrtf = true, send = null } = {}) {
  const ctx = AU.ctx;
  const g = new GainNode(ctx, { gain: 0 });
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 16000, Q: 0.5 });
  const pan = new PannerNode(ctx, { panningModel: hrtf ? 'HRTF' : 'equalpower', distanceModel: 'inverse', rolloffFactor: 0, positionZ: -2.5 });
  g.connect(lp);
  lp.connect(pan);
  pan.connect(AU.bus);
  let sendGain = null;
  if (send) {
    sendGain = new GainNode(ctx, { gain: 0 });
    lp.connect(sendGain);
    sendGain.connect(send);
  }
  const v = {
    in: g, lp, pan, sendGain,
    dir(az, el = 0, r = 2.5, tau = 0.015, jump = false) {
      const p = dirFrom(az, el);
      const t = ctx.currentTime;
      ['positionX', 'positionY', 'positionZ'].forEach((k, i) => {
        if (jump) { pan[k].cancelScheduledValues(t); pan[k].setValueAtTime(p[i] * r, t); } else pan[k].setTargetAtTime(p[i] * r, t, tau);
      });
    },
    level(x, tau = 0.02) { g.gain.setTargetAtTime(x, ctx.currentTime, tau); },
    cut(hz, tau = 0.03) { lp.frequency.setTargetAtTime(clamp(hz, 60, 18000), ctx.currentTime, tau); },
    wet(x, tau = 0.05) { if (sendGain) sendGain.gain.setTargetAtTime(x, ctx.currentTime, tau); },
    kill() { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => { try { pan.disconnect(); if (sendGain) sendGain.disconnect(); } catch { /* gone */ } }, 300); },
  };
  return v;
}

// A short noise or tone event, for footsteps, bumps, clicks and chimes.
export function blip({ when = 0, dur = 0.06, freq = 0, type = 'sine', to = 0, gain = 0.2, lp = 0, hp = 0, bp = 0, q = 1, pan = 0, dest = null, send = null, sendGain = 0.3 }) {
  const ctx = AU.ctx;
  const t = Math.max(ctx.currentTime, when);
  const env = new GainNode(ctx, { gain: 0 });
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(gain, t + Math.min(0.008, dur / 4));
  env.gain.setTargetAtTime(0, t + dur * 0.3, dur * 0.25);
  let src;
  if (freq) {
    src = new OscillatorNode(ctx, { type, frequency: freq });
    if (to) src.frequency.exponentialRampToValueAtTime(to, t + dur);
  } else {
    src = new AudioBufferSourceNode(ctx, { buffer: noise(2), loop: true });
  }
  let node = src;
  if (lp || hp || bp) {
    const f = new BiquadFilterNode(ctx, { type: lp ? 'lowpass' : hp ? 'highpass' : 'bandpass', frequency: lp || hp || bp, Q: q });
    node.connect(f);
    node = f;
  }
  node.connect(env);
  if (dest) env.connect(dest);
  else {
    const p = new StereoPannerNode(ctx, { pan });
    env.connect(p);
    p.connect(AU.bus);
  }
  if (send) {
    const s = new GainNode(ctx, { gain: sendGain });
    env.connect(s);
    s.connect(send);
  }
  src.start(t, freq ? 0 : Math.random());
  src.stop(t + dur * 2 + 0.05);
}

// ---------- Small UI builders ----------

export function el(tag, props = {}, kids = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(kids)) e.append(c);
  return e;
}

export function slider(root, label, min, max, step, value, fmt, onChange) {
  const out = el('output', { text: fmt(value) });
  const input = el('input', { type: 'range', min, max, step, value });
  input.addEventListener('input', () => { out.textContent = fmt(+input.value); onChange(+input.value); });
  root.append(el('label', { class: 'row' }, [label + ' ', out, input]));
  return input;
}

export function check(root, label, value, onChange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = value;
  input.addEventListener('change', () => onChange(input.checked));
  root.append(el('label', { class: 'check' }, [input, ' ' + label]));
  return input;
}

export function button(root, label, fn, cls = '') {
  const b = el('button', { text: label, class: cls, onclick: fn });
  root.append(b);
  return b;
}

// Chance of k or more right out of n by guessing with probability p.
export function chance(k, n, p) {
  let total = 0;
  for (let i = k; i <= n; i++) {
    let c = 1;
    for (let j = 0; j < i; j++) c = (c * (n - j)) / (j + 1);
    total += c * Math.pow(p, i) * Math.pow(1 - p, n - i);
  }
  return total;
}

export const pct = (p) => (p < 0.01 ? 'under 1%' : `${Math.round(p * 100)}%`);

// ---------- The report ----------

const KEY = 'subtextRound1Report';
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}
export const report = {
  data: load() || { started: new Date().toISOString(), results: [], notes: {} },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* private mode */ } },
  add(page, summary, detail = {}) {
    this.data.results.push({ page, at: new Date().toISOString().slice(0, 16), summary, ...detail });
    this.save();
    document.dispatchEvent(new CustomEvent('report-changed'));
  },
  note(page, field, value) {
    this.data.notes[page] = { ...(this.data.notes[page] || {}), [field]: value };
    this.save();
  },
  clear() {
    this.data = { started: new Date().toISOString(), results: [], notes: {} };
    this.save();
    document.dispatchEvent(new CustomEvent('report-changed'));
  },
  text(names) {
    const d = this.data;
    const lines = ['Sound Shapes · Subtext round 1 · listener report', `Started ${d.started.slice(0, 16)} · ${navigator.userAgent}`, ''];
    for (const [id, name] of Object.entries(names)) {
      const rs = d.results.filter((r) => r.page === id);
      const n = d.notes[id] || {};
      if (!rs.length && !Object.keys(n).length) continue;
      lines.push(`## ${name}`);
      for (const r of rs) lines.push(`- ${r.at} ${r.summary}`);
      if (n.felt) lines.push(`- It felt like: ${n.felt}`);
      if (n.keep) lines.push(`- Would keep listening: ${n.keep}`);
      if (n.first) lines.push(`- First sentence (before being told): ${n.first}`);
      if (n.text) lines.push(`- Notes: ${n.text}`);
      lines.push('');
    }
    if (d.notes.all?.text) lines.push('## Overall', d.notes.all.text, '');
    lines.push('--- details (JSON) ---', JSON.stringify(d.results));
    return lines.join('\n');
  },
};
