// A field of sound grains: every visible patch of the scene sounding at once.
//
// The unit is the Gabor grain, a pure tone under a bell-shaped envelope. It
// is the sound counterpart of the Gabor patch in a picture, and Dennis Gabor
// proposed it for hearing first (1947): the smallest packet of sound that
// has both a time and a pitch. A long grain has a definite pitch and a vague
// moment; a short one is a definite moment with a vague pitch.
//
// The page sends a table of "cells", one for each patch of the scene that
// may sound, with the chance of each being chosen. This processor spends a
// fixed budget of grains a second, drawing cells from the table, so the
// total amount of sound stays the same however much is in view. Each grain
// is placed between the ears by the two things that matter most: which ear
// it reaches first, and how much louder it is in the nearer ear (more so
// for high notes, which the head shadows more).

const MAX = 320;
const TABLE = 256;

class GaborField extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bell = new Float32Array(TABLE + 1);
    for (let i = 0; i <= TABLE; i++) { const t = (i / TABLE - 0.5) * 5.2; this.bell[i] = Math.exp(-0.5 * t * t) - Math.exp(-0.5 * 2.6 * 2.6); }
    this.n = 0;
    this.cells = null;
    this.rate = 0;
    this.gain = 0;
    this.gainNow = 0;
    this.acc = 0;
    this.live = 0;
    // One row per grain.
    const f = () => new Float32Array(MAX);
    this.g = { pos: f(), len: f(), c: f(), s: f(), cw: f(), sw: f(), dw: f(), w: f(), aL: f(), aR: f(), dL: f(), dR: f(), cd: f(), sd: f(), rich: f(), on: new Uint8Array(MAX) };
    this.sent = [];
    this.sinceSend = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'cells') { this.cells = m; this.n = m.n; }
      if (m.type === 'params') { this.rate = m.rate; this.gain = m.gain; }
    };
  }

  spawn(offset) {
    const c = this.cells, g = this.g;
    let slot = -1;
    for (let i = 0; i < MAX; i++) if (!g.on[i]) { slot = i; break; }
    if (slot < 0) return;
    // Draw a cell with its chance.
    const r = Math.random();
    let lo = 0, hi = this.n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (c.cum[mid] < r) lo = mid + 1; else hi = mid; }
    const k = lo, freq = Math.min(c.freq[k], sampleRate * 0.45);
    const w = (2 * Math.PI * freq) / sampleRate, len = Math.max(64, c.len[k] * sampleRate);
    const ph = Math.random() * 2 * Math.PI, side = Math.sin(c.az[k]);
    // The far ear hears it up to 0.66 ms later and, for high notes, up to
    // 12 dB quieter.
    const itd = Math.abs(side) * 0.00066 * sampleRate;
    const ild = side * (3 + 9 * Math.max(0, Math.min(1, Math.log2(freq / 400) / 3.5)));
    g.pos[slot] = -offset;
    g.len[slot] = len;
    g.c[slot] = Math.cos(ph); g.s[slot] = Math.sin(ph);
    g.w[slot] = w;
    g.cw[slot] = Math.cos(w); g.sw[slot] = Math.sin(w);
    // A glide of so many octaves from the start of the grain to its end.
    g.dw[slot] = c.glide[k] ? (w * (Math.pow(2, c.glide[k]) - 1)) / len : 0;
    if (g.dw[slot]) { const w0 = w * Math.pow(2, -c.glide[k] / 2); g.w[slot] = w0; g.cw[slot] = Math.cos(w0); g.sw[slot] = Math.sin(w0); }
    g.aL[slot] = c.amp[k] * Math.pow(10, -ild / 40);
    g.aR[slot] = c.amp[k] * Math.pow(10, ild / 40);
    g.dL[slot] = side > 0 ? itd : 0;
    g.dR[slot] = side > 0 ? 0 : itd;
    const d = itd * w;
    g.cd[slot] = Math.cos(d); g.sd[slot] = Math.sin(d);
    g.rich[slot] = freq * 3 < sampleRate * 0.45 ? c.rich[k] : 0;
    g.on[slot] = 1;
    this.live++;
    this.sent.push(c.id[k]);
  }

  process(inputs, outputs) {
    const L = outputs[0][0], R = outputs[0][1], n = L.length, g = this.g, bell = this.bell;
    if (this.cells && this.n > 0 && this.rate > 0) {
      this.acc += (this.rate * n) / sampleRate;
      while (this.acc >= 1) { this.acc -= 1; this.spawn(Math.floor(Math.random() * n)); }
    }
    for (let j = 0; j < MAX; j++) {
      if (!g.on[j]) continue;
      let pos = g.pos[j], c = g.c[j], s = g.s[j], cw = g.cw[j], sw = g.sw[j];
      const len = g.len[j], aL = g.aL[j], aR = g.aR[j], dL = g.dL[j], dR = g.dR[j], cd = g.cd[j], sd = g.sd[j], rich = g.rich[j], dw = g.dw[j];
      const scale = TABLE / len, leftLate = dL > 0;
      for (let i = 0; i < n; i++, pos++) {
        if (pos < 0) continue;
        // The tone, and the same tone a moment earlier for the far ear.
        let v = s, vLate = s * cd - c * sd;
        if (rich > 0) {
          const s2 = 2 * s * c, c2 = c * c - s * s;
          v += rich * (0.5 * s2 + 0.33 * (s2 * c + c2 * s));
          vLate += rich * 0.5 * (2 * vLate * (c * cd + s * sd));
        }
        const eNear = pos < len ? bell[(pos * scale) | 0] : 0;
        const pLate = pos - (leftLate ? dL : dR);
        const eLate = pLate >= 0 && pLate < len ? bell[(pLate * scale) | 0] : 0;
        if (leftLate) { L[i] += aL * eLate * vLate; R[i] += aR * eNear * v; } else { L[i] += aL * eNear * v; R[i] += aR * eLate * vLate; }
        const nc = c * cw - s * sw;
        s = s * cw + c * sw;
        c = nc;
        if (dw && (i & 15) === 15) { g.w[j] += dw * 16; cw = Math.cos(g.w[j]); sw = Math.sin(g.w[j]); }
      }
      // Keep the tone from drifting in size over a long grain.
      const mag = 1 / Math.sqrt(c * c + s * s);
      g.pos[j] = pos; g.c[j] = c * mag; g.s[j] = s * mag; g.cw[j] = cw; g.sw[j] = sw;
      if (pos > len + 40) { g.on[j] = 0; this.live--; }
    }
    // The overall level follows the page's setting smoothly.
    for (let i = 0; i < n; i++) {
      this.gainNow += (this.gain - this.gainNow) * 0.001;
      L[i] *= this.gainNow; R[i] *= this.gainNow;
    }
    this.sinceSend += n;
    if (this.sinceSend > 2400) {
      this.sinceSend = 0;
      this.port.postMessage({ ids: this.sent.length > 300 ? this.sent.slice(0, 300) : this.sent, live: this.live });
      this.sent = [];
    }
    return true;
  }
}

registerProcessor('gabor-field', GaborField);
