// Shape synth: a small subtractive synth in the mould of a three-oscillator
// monosynth (three oscillators and noise into a mixer, a 24 dB ladder filter,
// a filter contour and a loudness contour, glide). It runs 16 copies of that
// voice so that mappings needing several simultaneous pitches can use it too.
//
// Voice pitch is given in octaves above A440, so 0..1 is A440..A880.

const NV = 16;
const TAU = Math.PI * 2;
const CTRL = 8; // filter and pan coefficients update every CTRL samples

function blep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

function ladder(s, x, G, k) {
  // Four one-pole stages with zero-delay feedback and a saturating input.
  const S = (1 - G) * (G * G * G * s[0] + G * G * s[1] + G * s[2] + s[3]);
  let u = Math.tanh((x - k * S) / (1 + k * G * G * G * G));
  for (let j = 0; j < 4; j++) {
    const v = (u - s[j]) * G;
    u = v + s[j];
    s[j] = u + v;
  }
  return u;
}

function newVoice() {
  return {
    p: 0, pT: 0, cut: 3000, cutT: 0, pan: 0, panT: 0, amp: 1, ampT: 1,
    gate: false, shep: false, wt: false,
    ph: new Float64Array(6), wph: 0,
    aenv: 0, astage: 0, fenv: 0, fstage: 0,
    s: new Float64Array(4), s2: new Float64Array(4),
    G: 0.1, pl: 0.7, pr: 0.7,
  };
}

class ShapeSynth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.P = {
      wave: [2, 2, 2], oct: [0, 0, 0], fine: [0, 7, -7], lvl: [1, 0, 0],
      noise: 0, cutoff: 3000, reso: 0.2, envAmt: 0, key: 0, drive: 0.1,
      fa: 0.005, fd: 0.3, fs: 0.5, fr: 0.2,
      aa: 0.005, ad: 0.2, as: 1, ar: 0.12,
      glide: 12, vol: 0.6,
    };
    this.ratio = [1, 1, 1];
    this.updateRatios();
    this.v = [];
    for (let i = 0; i < NV; i++) this.v.push(newVoice());
    this.tx = null;
    this.ty = null;
    this.rng = 12345;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  updateRatios() {
    const P = this.P;
    for (let o = 0; o < 3; o++) this.ratio[o] = Math.pow(2, P.oct[o] + P.fine[o] / 1200);
  }

  onMessage(d) {
    if (d.type === 'params') {
      Object.assign(this.P, d.params);
      this.updateRatios();
    } else if (d.type === 'table') {
      this.tx = d.x;
      this.ty = d.y;
    } else if (d.type === 'off') {
      for (const v of this.v) {
        if (v.gate) { v.gate = false; v.astage = 3; v.fstage = 3; }
      }
    } else if (d.type === 'v') {
      const v = this.v[d.i];
      if (!v) return;
      const idle = v.astage === 0;
      if (d.p !== undefined) v.pT = d.p;
      if (d.cut !== undefined) v.cutT = d.cut;
      if (d.pan !== undefined) v.panT = d.pan;
      if (d.amp !== undefined) v.ampT = d.amp;
      if (d.shep !== undefined) v.shep = d.shep;
      if (d.wt !== undefined) v.wt = d.wt;
      if (d.snap || (idle && d.gate)) {
        v.p = v.pT;
        v.pan = v.panT;
        v.amp = v.ampT;
        v.cut = v.cutT > 0 ? v.cutT : this.P.cutoff;
      }
      if (d.gate === true && (!v.gate || d.trig)) { v.astage = 1; v.fstage = 1; }
      if (d.gate === false && v.gate) { v.astage = 3; v.fstage = 3; }
      if (d.gate !== undefined) v.gate = d.gate;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0];
    const R = out[1] || out[0];
    const n = L.length;
    const P = this.P;
    const sr = sampleRate;
    const gl = 1 - Math.exp(-1 / (Math.max(P.glide, 1) * 0.001 * sr));
    const sm = 1 - Math.exp(-1 / (0.008 * sr));
    const aRate = 1 / (Math.max(P.aa, 0.0005) * sr);
    const adC = 1 - Math.exp(-4 / (Math.max(P.ad, 0.002) * sr));
    const arC = 1 - Math.exp(-4 / (Math.max(P.ar, 0.002) * sr));
    const fRate = 1 / (Math.max(P.fa, 0.0005) * sr);
    const fdC = 1 - Math.exp(-4 / (Math.max(P.fd, 0.002) * sr));
    const frC = 1 - Math.exp(-4 / (Math.max(P.fr, 0.002) * sr));
    const k = P.reso * 3.9;
    const pre = (0.5 + P.drive * 3) * (1 + 0.4 * k);
    const post = 1 / (0.6 + P.drive * 1.2);
    const ratio = this.ratio;
    const tx = this.tx;
    const ty = this.ty;
    let rng = this.rng;

    for (let vi = 0; vi < NV; vi++) {
      const v = this.v[vi];
      if (v.astage === 0) continue;
      const ph = v.ph;
      // In split mode each of the first voices goes to its own mono output,
      // unpanned, so the page can place it in space.
      const M = P.split && outputs.length > vi + 1 ? outputs[vi + 1][0] : null;
      for (let i = 0; i < n; i++) {
        // Smoothed controls. Shepard voices glide the short way round the octave.
        if (v.shep) {
          let d = v.pT - v.p;
          d -= Math.round(d);
          v.p += d * gl;
          v.p -= Math.floor(v.p);
        } else {
          v.p += (v.pT - v.p) * gl;
        }
        v.amp += (v.ampT - v.amp) * sm;
        v.pan += (v.panT - v.pan) * sm;
        v.cut += ((v.cutT > 0 ? v.cutT : P.cutoff) - v.cut) * sm;

        // Contours
        if (v.astage === 1) {
          v.aenv += aRate;
          if (v.aenv >= 1) { v.aenv = 1; v.astage = 2; }
        } else if (v.astage === 2) {
          v.aenv += (P.as - v.aenv) * adC;
        } else {
          v.aenv -= v.aenv * arC;
          if (v.aenv < 1e-4) { v.aenv = 0; v.astage = 0; }
        }
        if (v.fstage === 1) {
          v.fenv += fRate;
          if (v.fenv >= 1) { v.fenv = 1; v.fstage = 2; }
        } else if (v.fstage === 2) {
          v.fenv += (P.fs - v.fenv) * fdC;
        } else {
          v.fenv -= v.fenv * frC;
        }

        if (i % CTRL === 0) {
          let fc = v.cut * Math.pow(2, P.envAmt * v.fenv + P.key * (v.p - 0.5));
          if (fc < 20) fc = 20;
          if (fc > 0.45 * sr) fc = 0.45 * sr;
          const g = Math.tan(Math.PI * fc / sr);
          v.G = g / (1 + g);
          const a = (Math.max(-1, Math.min(1, v.pan)) + 1) * Math.PI / 4;
          v.pl = Math.cos(a);
          v.pr = Math.sin(a);
        }

        const f = 440 * Math.pow(2, v.p);
        const e = v.aenv * v.amp;

        if (v.wt) {
          // Shape as waveform: x on the left channel, y on the right.
          if (tx) {
            const N = tx.length;
            const pos = v.wph * N;
            const i0 = pos | 0;
            const fr = pos - i0;
            const i1 = (i0 + 1) % N;
            const xl = tx[i0] + (tx[i1] - tx[i0]) * fr;
            const yr = ty[i0] + (ty[i1] - ty[i0]) * fr;
            L[i] += ladder(v.s, xl * pre, v.G, k) * post * e;
            R[i] += ladder(v.s2, yr * pre, v.G, k) * post * e;
          }
          v.wph += f / sr;
          v.wph -= Math.floor(v.wph);
          if (v.astage === 0) break;
          continue;
        }

        let x = 0;
        const nOsc = v.shep ? 6 : 3;
        let wA = 1;
        let wB = 0;
        if (v.shep) {
          wA = Math.cos(v.p * Math.PI / 2);
          wB = Math.sin(v.p * Math.PI / 2);
        }
        for (let o = 0; o < nOsc; o++) {
          const oi = o % 3;
          const lvl = P.lvl[oi];
          if (lvl <= 0) continue;
          const dt = (o < 3 ? f : f * 0.5) * ratio[oi] / sr;
          let t = ph[o];
          let y;
          const w = P.wave[oi];
          if (w === 0) y = Math.sin(TAU * t);
          else if (w === 1) y = 1 - 4 * Math.abs(t - 0.5);
          else if (w === 2) y = 2 * t - 1 - blep(t, dt);
          else {
            const pw = w === 3 ? 0.5 : 0.22;
            let t2 = t + 1 - pw;
            if (t2 >= 1) t2 -= 1;
            y = (t < pw ? 1 : -1) + blep(t, dt) - blep(t2, dt);
          }
          t += dt;
          if (t >= 1) t -= 1;
          ph[o] = t;
          x += y * lvl * (o < 3 ? wA : wB);
        }
        if (P.noise > 0) {
          rng = (rng * 1664525 + 1013904223) >>> 0;
          x += (rng / 2147483648 - 1) * P.noise;
        }
        const y = ladder(v.s, x * pre, v.G, k) * post * e;
        if (M) M[i] += y;
        else {
          L[i] += y * v.pl;
          R[i] += y * v.pr;
        }
        if (v.astage === 0) break;
      }
    }
    this.rng = rng;

    const vol = P.vol;
    for (let i = 0; i < n; i++) {
      L[i] = Math.tanh(L[i] * vol);
      if (R !== L) R[i] = Math.tanh(R[i] * vol);
    }
    if (P.split) {
      for (let o = 1; o < outputs.length; o++) {
        const b = outputs[o][0];
        for (let i = 0; i < n; i++) b[i] = Math.tanh(b[i] * vol);
      }
    }
    return true;
  }
}

registerProcessor('shape-synth', ShapeSynth);
