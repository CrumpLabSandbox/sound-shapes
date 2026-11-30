// The sound library for the Head model page. Every sound is computed here,
// with no recordings, as a few seconds that loop without a seam. Most are
// rich in treble on purpose: the ear places a sound by its treble, and a
// pure tone gives it very little to work with. The tone and the owl are
// there to show that.

const TAU = 2 * Math.PI;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A slow random drift between -1 and 1, the same at both ends of the loop.
function drift(r, n, sr, rate, seconds) {
  const terms = [1, 2, 3, 5].map((k) => [Math.max(1, Math.round((rate * k * seconds) / 2)) / seconds, r() * TAU, 1 / k]);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const [f, p, a] of terms) v += a * Math.sin(TAU * f * (i / sr) + p);
    out[i] = v / 1.6;
  }
  return out;
}

// A buzzing wing: a train of sharp pulses whose rate wanders.
function buzz(d, sr, r, { f0, wander, rough, bright, seconds }) {
  const n = d.length;
  const pitch = drift(r, n, sr, 0.9, seconds), am = drift(r, n, sr, 3.1, seconds);
  // The average rate is nudged so a whole number of wingbeats fits the loop.
  let total = 0;
  for (let i = 0; i < n; i++) total += f0 * (1 + wander * pitch[i]);
  const fix = Math.round(total / sr) / (total / sr);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (f0 * fix * (1 + wander * pitch[i])) / sr;
    const p = ph % 1;
    let v = 0;
    for (let h = 1; h <= bright; h++) v += Math.sin(TAU * h * p) / Math.pow(h, 0.7);
    d[i] = v * (1 - rough * 0.5 + rough * 0.5 * am[i]);
  }
}

// Add a ringing ping (a damped sine) starting at t0.
function ping(d, sr, t0, freq, decay, amp, sweep = 0) {
  const i0 = Math.floor(t0 * sr), len = Math.floor(decay * 6 * sr);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    ph += (TAU * (freq + sweep * t)) / sr;
    d[(i0 + i) % d.length] += amp * Math.sin(ph) * Math.exp(-t / decay) * Math.min(1, i / 8);
  }
}

function noiseBurst(d, sr, r, t0, dur, amp, hp = 0) {
  const i0 = Math.floor(t0 * sr), len = Math.floor(dur * sr);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const x = r() * 2 - 1;
    const v = hp ? x - hp * last : x;
    last = x;
    d[(i0 + i) % d.length] += amp * v * Math.min(1, i / 30, (len - i) / 60);
  }
}

export const SOUNDS = [
  { id: 'fly', name: 'Fly', seconds: 4, hint: 'A rich buzz. Easy to place.', make: (d, sr, r) => buzz(d, sr, r, { f0: 190, wander: 0.12, rough: 0.7, bright: 40, seconds: 4 }) },
  { id: 'mosquito', name: 'Mosquito', seconds: 4, hint: 'A thin high whine.', make: (d, sr, r) => buzz(d, sr, r, { f0: 620, wander: 0.05, rough: 0.3, bright: 14, seconds: 4 }) },
  { id: 'bee', name: 'Bumblebee', seconds: 4, hint: 'A low, heavy buzz.', make: (d, sr, r) => buzz(d, sr, r, { f0: 150, wander: 0.2, rough: 0.9, bright: 30, seconds: 4 }) },
  {
    id: 'cricket', name: 'Cricket', seconds: 3.6, hint: 'High chirps. Easy left and right, hard front and back.',
    make(d, sr) {
      for (let c = 0; c < 8; c++) for (let p = 0; p < 3; p++) {
        const i0 = Math.floor((c * 0.45 + p * 0.022) * sr), len = Math.floor(0.014 * sr);
        for (let i = 0; i < len; i++) d[i0 + i] += Math.sin(TAU * 4800 * (i / sr)) * Math.sin((Math.PI * i) / len) ** 2;
      }
    },
  },
  {
    id: 'bird', name: 'Songbird', seconds: 4, hint: 'Sweeping whistles.',
    make(d, sr, r) {
      for (let phrase = 0; phrase < 4; phrase++) {
        const notes = 3 + Math.floor(r() * 3);
        for (let k = 0; k < notes; k++) {
          const t0 = phrase + k * 0.11, len = Math.floor(0.08 * sr), f0 = 2600 + r() * 2000, f1 = 2600 + r() * 2500;
          let ph = 0;
          for (let i = 0; i < len; i++) {
            const u = i / len;
            ph += (TAU * (f0 + (f1 - f0) * u)) / sr;
            d[Math.floor(t0 * sr) + i] += (Math.sin(ph) + 0.3 * Math.sin(2 * ph)) * Math.sin(Math.PI * u) ** 1.5;
          }
        }
      }
    },
  },
  {
    id: 'frog', name: 'Frog', seconds: 3.6, hint: 'A croak made of quick knocks.',
    make(d, sr) {
      for (let c = 0; c < 4; c++) for (let p = 0; p < 14; p++) {
        const t = c * 0.9 + p * 0.018, a = Math.sin((Math.PI * (p + 0.5)) / 14);
        ping(d, sr, t, 750, 0.004, a);
        ping(d, sr, t, 1500, 0.003, a * 0.6);
        ping(d, sr, t, 2900, 0.002, a * 0.3);
      }
    },
  },
  {
    id: 'owl', name: 'Owl', seconds: 4, hint: 'A low, pure hoot. Hard to place.',
    make(d, sr) {
      for (const [t0, dur] of [[0.2, 0.35], [0.8, 0.2], [1.1, 0.45], [2.4, 0.35], [3.0, 0.5]]) {
        const len = Math.floor(dur * sr);
        for (let i = 0; i < len; i++) {
          const u = i / len;
          d[Math.floor(t0 * sr) + i] += (Math.sin(TAU * 370 * (i / sr)) + 0.15 * Math.sin(TAU * 740 * (i / sr))) * Math.sin(Math.PI * u) ** 0.7;
        }
      }
    },
  },
  {
    id: 'rattle', name: 'Rattlesnake', seconds: 3, hint: 'A hissing rattle. Very easy to place.',
    make(d, sr, r) { for (let k = 0; k < 150; k++) noiseBurst(d, sr, r, k * 0.02, 0.012, 0.6 + 0.4 * Math.sin(k * 0.21), 0.9); },
  },
  {
    id: 'voice', name: 'Voice', seconds: 3.2, hint: 'A sung "ah". The most familiar sound there is.',
    make(d, sr) {
      for (const [t0, dur, f] of [[0.1, 0.5, 118], [0.75, 0.3, 132], [1.15, 0.7, 110], [2.1, 0.35, 125], [2.55, 0.5, 105]]) {
        const pulses = Math.floor(dur * f);
        for (let p = 0; p < pulses; p++) {
          const t = t0 + p / f, a = Math.sin((Math.PI * (p + 0.5)) / pulses) ** 0.6;
          ping(d, sr, t, 700, 0.004, a);
          ping(d, sr, t, 1200, 0.003, a * 0.5);
          ping(d, sr, t, 2600, 0.002, a * 0.25);
        }
      }
    },
  },
  { id: 'knock', name: 'Knocking', seconds: 2, hint: 'Sharp knocks. The start of a sound is the best clue to its direction.', make(d, sr, r) { for (let k = 0; k < 8; k++) { ping(d, sr, k * 0.25, 900, 0.012, 1); noiseBurst(d, sr, r, k * 0.25, 0.004, 0.8); } } },
  { id: 'noise', name: 'Hiss bursts', seconds: 2, hint: 'Every pitch at once. What laboratories use.', make(d, sr, r) { for (let k = 0; k < 8; k++) noiseBurst(d, sr, r, k * 0.25, 0.15, 1); } },
  { id: 'tone', name: 'Pure tone', seconds: 2, hint: 'A single pitch, A440. The hardest sound to place.', make(d, sr) { for (let i = 0; i < d.length; i++) d[i] = Math.sin(TAU * 440 * (i / sr)) * Math.min(1, Math.max(0, Math.sin(TAU * 2 * (i / sr)) * 4 + 0.5)); } },
];

const cache = new Map();

// The sound as a loop, all at the same average loudness.
export function soundBuffer(ctx, id) {
  if (cache.has(id)) return cache.get(id);
  const s = SOUNDS.find((x) => x.id === id);
  const sr = ctx.sampleRate, n = Math.floor(s.seconds * sr);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  s.make(d, sr, rng(7 + SOUNDS.indexOf(s)));
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) { sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
  const k = Math.min(0.06 / Math.sqrt(sum / n), 0.5 / peak);
  for (let i = 0; i < n; i++) d[i] *= k;
  cache.set(id, buf);
  return buf;
}
