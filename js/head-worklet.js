// A computed head: one sound path in, two ears out.
//
// This follows the "structural" model of Brown and Duda (1998), in which
// each part of the listener does one job:
//
//   the head is a rigid sphere. Sound reaches the far ear later because it
//   has to travel round the sphere (the time difference), and with less
//   treble because the sphere casts a shadow (a one-pole, one-zero filter
//   whose treble gain falls from +6 dB facing the ear to -20 dB at 150
//   degrees round, with a small bright spot directly opposite);
//
//   the outer ear adds five tiny echoes within a third of a millisecond.
//   Their timing changes with the height of the source, which moves notches
//   in the treble, and that is the main cue to up and down.
//
// One thing is added to their model. The paths to the two ears are worked
// out for the source's real distance, not for a source far away, so a sound
// a hand's width from one ear is much louder and earlier in that ear than a
// far sound from the same direction. That is the near-field cue.
//
// The source position is given in the head's own frame, in metres:
// x to the right, y up, z straight ahead.

const A = 0.0875; // head radius, m
const C = 343; // speed of sound, m/s
const DEG = Math.PI / 180;

// The ear's echoes: strength, and the three numbers that set each one's
// delay in samples at 44.1 kHz (after Brown and Duda's table; the last
// column differs from person to person in their paper).
const PINNA = [
  [0.5, 1, 2, 1],
  [-1, 5, 4, 0.5],
  [0.5, 5, 7, 0.5],
  [-0.25, 5, 11, 0.5],
  [0.25, 5, 13, 0.5],
];

class HeadPath extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'x', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'y', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'z', defaultValue: 1, automationRate: 'k-rate' },
      { name: 'ears', defaultValue: 1, automationRate: 'k-rate' },
      { name: 'near', defaultValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.w = 0;
    this.ear = [0, 1].map(() => ({ delay: 4, gain: 1, x1: 0, y1: 0, ring: new Float32Array(128), rw: 0, taps: new Float32Array(5).fill(4) }));
    this.scale = sampleRate / 44100;
  }

  process(inputs, outputs, params) {
    const input = inputs[0][0];
    const out = outputs[0];
    if (!out || out.length < 2) return true;
    const n = out[0].length;
    const px = params.x[0], py = params.y[0], pz = params.z[0];
    const r = Math.max(A + 0.02, Math.hypot(px, py, pz));
    const ux = px / (Math.hypot(px, py, pz) || 1), uy = py / (Math.hypot(px, py, pz) || 1), uz = pz / (Math.hypot(px, py, pz) || 1);
    const pinnaOn = params.ears[0] > 0.5, nearOn = params.near[0] > 0.5;

    // Angles for the ear echoes: how far to the side, and how far round the
    // circle that runs front, over the top and behind.
    const side = Math.asin(Math.max(-1, Math.min(1, ux)));
    let polar = Math.atan2(uy, uz) / DEG;
    if (polar < -90) polar += 360;
    const tapScale = Math.cos(side / 2);

    const tau = A / (2 * C), k = 2 * sampleRate;
    const target = [];
    for (let e = 0; e < 2; e++) {
      const s = e === 0 ? -1 : 1;
      const cosT = Math.max(-1, Math.min(1, s * ux));
      const theta = Math.acos(cosT);
      // Straight to the ear if it can see the source, otherwise to the edge
      // of the sphere and round it.
      const d = cosT >= A / r ? Math.sqrt(r * r + A * A - 2 * A * r * cosT) : Math.sqrt(r * r - A * A) + A * (theta - Math.acos(A / r));
      const alpha = 1.05 + 0.95 * Math.cos((theta / DEG / 150) * Math.PI);
      const E = this.ear[e];
      for (let j = 0; j < 5; j++) E.taps[j] = Math.max(1, (PINNA[j][1] * tapScale * Math.sin(PINNA[j][3] * (90 - polar) * DEG) + PINNA[j][2]) * this.scale);
      target.push({
        delay: 2 + ((d - (r - A)) / C) * sampleRate,
        gain: nearOn ? Math.min(4, r / d) : 1,
        b0: 1 + k * alpha * tau, b1: 1 - k * alpha * tau, a0: 1 + k * tau, a1: 1 - k * tau,
      });
    }

    const buf = this.buf, mask = buf.length - 1;
    for (let i = 0; i < n; i++) {
      buf[this.w] = input ? input[i] : 0;
      for (let e = 0; e < 2; e++) {
        const E = this.ear[e], T = target[e];
        E.delay += (T.delay - E.delay) * 0.002;
        E.gain += (T.gain - E.gain) * 0.002;
        const pos = this.w - E.delay;
        const i0 = Math.floor(pos), f = pos - i0;
        const x = buf[i0 & mask] * (1 - f) + buf[(i0 + 1) & mask] * f;
        // Head shadow.
        const y = (T.b0 * x + T.b1 * E.x1 - T.a1 * E.y1) / T.a0;
        E.x1 = x;
        E.y1 = y;
        // Outer ear.
        let o = y;
        if (pinnaOn) {
          E.ring[E.rw] = y;
          for (let j = 0; j < 5; j++) {
            const p = E.rw - E.taps[j];
            const j0 = Math.floor(p), g = p - j0;
            o += PINNA[j][0] * (E.ring[j0 & 127] * (1 - g) + E.ring[(j0 + 1) & 127] * g);
          }
          E.rw = (E.rw + 1) & 127;
          o *= 0.6;
        }
        out[e][i] = o * E.gain;
      }
      this.w = (this.w + 1) & mask;
    }
    return true;
  }
}

registerProcessor('head-path', HeadPath);
