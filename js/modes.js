// The mappings: each one is a different way of spreading a shape out in time
// inside one octave. A mode's tick() is called about 100 times a second with
// the progress u (0..1) through the current pass. It drives the synth voices
// and returns what is sounding, so the page can draw it:
//   dots:  points on the stage that are sounding now
//   notes: {p, b} pitch (0..1 in the octave) and brightness for the score
//   line:  a scan line or ray to draw, if the mode has one

import { pointAt } from './shapes.js';

const TAU = Math.PI * 2;
const CUT_LO = 500;
const CUT_HI = 10000;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const RMAX = 0.6; // distance from the centre that maps to A880
export const cutOf = (y) => CUT_LO * Math.pow(CUT_HI / CUT_LO, clamp01(y));

const SCALES = {
  none: null,
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  major: [0, 2, 4, 5, 7, 9, 11, 12],
  pentatonic: [0, 2, 4, 7, 9, 12],
};

export function snapPitch(p, scale) {
  const steps = SCALES[scale];
  p = clamp01(p);
  if (!steps) return p;
  let best = 0;
  let bd = 9;
  for (const s of steps) {
    const d = Math.abs(p * 12 - s);
    if (d < bd) { bd = d; best = s; }
  }
  return best / 12;
}

// Turn one point into voice settings, according to what y is mapped to.
// Returns [{p, cut, pan, amp}] (two entries for the two-voice mapping).
function mapPoint(pt, o) {
  const p = snapPitch(pt.x, o.snap);
  if (o.yMap === 'duet') {
    return [
      { p, cut: 0, pan: -0.6, amp: 0.8 },
      { p: snapPitch(pt.y, o.snap), cut: 0, pan: 0.6, amp: 0.8 },
    ];
  }
  if (o.yMap === 'pan') return [{ p, cut: 0, pan: 2 * clamp01(pt.y) - 1, amp: 1 }];
  if (o.yMap === 'loud') return [{ p, cut: 0, pan: 0, amp: 0.06 + 0.94 * clamp01(pt.y) ** 2 }];
  return [{ p, cut: cutOf(pt.y), pan: 0, amp: 1 }];
}

const noteOf = (m) => ({ p: m.p, b: m.cut ? Math.log(m.cut / CUT_LO) / Math.log(CUT_HI / CUT_LO) : 0.6 });

// Keeps a set of voices attached to a changing set of target values, so a
// line that the scan follows stays on one voice and glides, while a line that
// appears gets a new voice.
class VoicePool {
  constructor(synth, n = 16) {
    this.synth = synth;
    this.v = Array.from({ length: n }, () => ({ on: false, val: 0, miss: 0 }));
  }

  update(targets, send) {
    const v = this.v;
    const claimed = new Array(v.length).fill(false);
    const rest = [];
    for (const t of targets) {
      let best = -1;
      let bd = 0.06;
      for (let i = 0; i < v.length; i++) {
        if (!v[i].on || claimed[i]) continue;
        const d = Math.abs(v[i].val - t.val);
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) { rest.push(t); continue; }
      claimed[best] = true;
      v[best].val = t.val;
      v[best].miss = 0;
      this.synth.voice(best, { ...send(t), gate: true });
    }
    for (const t of rest) {
      const i = v.findIndex((x, j) => !x.on && !claimed[j]);
      if (i < 0) break;
      claimed[i] = true;
      v[i].on = true;
      v[i].val = t.val;
      v[i].miss = 0;
      this.synth.voice(i, { ...send(t), gate: true, trig: true, snap: true });
    }
    for (let i = 0; i < v.length; i++) {
      if (v[i].on && !claimed[i] && ++v[i].miss > 4) {
        v[i].on = false;
        this.synth.voice(i, { gate: false });
      }
    }
  }
}

function dedupe(targets, eps = 0.012) {
  targets.sort((a, b) => a.val - b.val);
  const out = [];
  for (const t of targets) {
    if (!out.length || t.val - out[out.length - 1].val > eps) out.push(t);
  }
  return out.slice(0, 16);
}

// Shared by Trace and Direction: a pen moving along the outline, lifting
// briefly (a short silence) between separate strokes.
class Pen {
  reset(geom) {
    this.stroke = geom.singleClosed ? 0 : -1;
    this.gap = 0;
  }

  at(geom, u) {
    const pt = pointAt(geom, u * geom.total);
    if (!pt) return null;
    if (pt.stroke !== this.stroke) {
      this.stroke = pt.stroke;
      this.gap = 6;
    }
    if (this.gap > 0) {
      this.gap--;
      return { pt, lifted: true };
    }
    return { pt, lifted: false };
  }
}

export const MODES = [
  {
    id: 'trace',
    name: 'Trace',
    summary: 'A pen follows the outline. x is pitch, y is a second quality.',
    about: 'One point travels along the outline at a steady speed, like a finger tracing it. Left to right is A440 to A880. Up and down is whatever you pick below: brightness (filter cutoff), a second voice, stereo position or loudness.',
    hear: 'A circle is a slow sine wave in pitch with the brightness a quarter turn behind. Left-right symmetry means the melody runs back down through the same pitches it climbed. Straight edges are steady glides, corners are sudden changes of direction.',
    uses: ['yMap', 'snap'],
    axes: { x: 'pitch  A440 → A880', y: null },
    make: () => ({
      pen: new Pen(),
      reset(c) { this.pen.reset(c.geom); },
      tick(u, prev, c) {
        const r = this.pen.at(c.geom, u);
        if (!r) return {};
        const ms = mapPoint(r.pt, c.opts);
        if (r.lifted) {
          ms.forEach((m, i) => c.synth.voice(i, { ...m, gate: false, snap: true }));
          return {};
        }
        ms.forEach((m, i) => c.synth.voice(i, { ...m, gate: true }));
        if (ms.length < 2) c.synth.voice(1, { gate: false });
        return { dots: [r.pt], notes: ms.map(noteOf) };
      },
    }),
  },
  {
    id: 'points',
    name: 'Points of light',
    summary: 'Random points on the outline, one short note each.',
    about: 'The shape is never traced. Random points on the outline light up one at a time, and each is a short note: x is its pitch, y is the second quality. The shape builds up from scattered samples, the way a dot-by-dot display would show it.',
    hear: 'There is no order, so you hear the shape as a distribution: which pitches come with which brightnesses. A circle never pairs the highest pitch with the brightest sound; a diagonal line always does.',
    uses: ['yMap', 'snap', 'rate'],
    axes: { x: 'pitch  A440 → A880', y: null },
    endless: true,
    make: () => ({
      reset() { this.acc = 0; this.next = 0; this.offs = []; this.last = null; },
      tick(u, prev, c) {
        const now = c.now;
        const dt = this.last === null ? 0 : now - this.last;
        this.last = now;
        this.offs = this.offs.filter((o) => {
          if (o.t > now) return true;
          c.synth.voice(o.i, { gate: false });
          return false;
        });
        this.acc += dt * c.opts.rate;
        const out = { dots: [], notes: [] };
        while (this.acc >= 1) {
          this.acc -= 1;
          const pt = pointAt(c.geom, Math.random() * c.geom.total);
          if (!pt) break;
          const ms = mapPoint(pt, c.opts);
          const slot = this.next;
          this.next = (this.next + 1) % 6;
          ms.forEach((m, j) => {
            const i = slot + j * 6;
            c.synth.voice(i, { ...m, gate: true, trig: true, snap: true });
            this.offs.push({ i, t: now + 0.07 });
          });
          out.dots.push(pt);
          out.notes.push(...ms.map(noteOf));
        }
        return out;
      },
    }),
  },
  {
    id: 'scan',
    name: 'Scan',
    summary: 'A line sweeps left to right. Height is pitch, like a score.',
    about: 'Time runs left to right, as in a score or a spectrogram. A vertical line sweeps across the square and every place it crosses the outline sounds at once, with height as pitch (bottom A440, top A880). This one needs several voices.',
    hear: 'A circle is two voices that start together, spread apart and close again. Top-bottom symmetry is the two voices mirroring each other around a centre pitch. Left-right symmetry is a palindrome in time. A vertical edge is a brief chord.',
    uses: ['snap'],
    axes: { x: 'time →', y: 'pitch  A440 → A880' },
    make: (synth) => ({
      reset() { this.pool = new VoicePool(synth); },
      tick(u, prev, c) {
        const s0 = prev < u ? prev : 0;
        const s1 = u;
        const targets = [];
        for (const g of c.geom.segs) {
          const xa = Math.min(g.x0, g.x1);
          const xb = Math.max(g.x0, g.x1);
          if (xb < s0 || xa > s1) continue;
          let ya;
          let yb;
          if (xb - xa < 1e-9) {
            ya = g.y0;
            yb = g.y1;
          } else {
            const w0 = (Math.max(s0, xa) - g.x0) / (g.x1 - g.x0);
            const w1 = (Math.min(s1, xb) - g.x0) / (g.x1 - g.x0);
            ya = g.y0 + (g.y1 - g.y0) * w0;
            yb = g.y0 + (g.y1 - g.y0) * w1;
          }
          const span = Math.abs(yb - ya);
          if (span < 0.03) {
            targets.push({ val: yb, x: s1, y: yb });
          } else {
            const n = Math.min(7, Math.ceil(span / 0.07) + 1);
            for (let i = 0; i < n; i++) {
              const y = ya + ((yb - ya) * i) / (n - 1);
              targets.push({ val: y, x: s1, y });
            }
          }
        }
        const ts = dedupe(targets);
        const amp = 0.75 / Math.sqrt(Math.max(1, ts.length));
        this.pool.update(ts, (t) => ({ p: snapPitch(t.val, c.opts.snap), cut: 0, pan: 0, amp }));
        return {
          dots: ts,
          notes: ts.map((t) => ({ p: snapPitch(t.val, c.opts.snap), b: 0.6 })),
          line: { x0: u, y0: 0, x1: u, y1: 1 },
        };
      },
    }),
  },
  {
    id: 'radial',
    name: 'Radar',
    summary: 'A ray turns about the centre. Distance to the outline is pitch.',
    about: 'A ray turns once around the centre of the shape, like a radar sweep. The distance from the centre to the outline is the pitch: A440 at the centre, A880 at the ring drawn on the stage. The sound also moves around the stereo field with the ray.',
    hear: 'A circle is one steady note, because every point is the same distance away. A square is four bumps, a star five tall peaks, an octagon eight ripples: the order of rotational symmetry becomes a count you can hear. Size is transposition.',
    uses: ['snap'],
    axes: { x: 'angle is time', y: 'distance from centre is pitch' },
    make: (synth) => ({
      reset() { this.pool = new VoicePool(synth); },
      tick(u, prev, c) {
        const th = u * TAU;
        const dx = Math.cos(th);
        const dy = Math.sin(th);
        const { cx, cy } = c.geom;
        const targets = [];
        for (const g of c.geom.segs) {
          const ex = g.x1 - g.x0;
          const ey = g.y1 - g.y0;
          const den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const t = ((g.x0 - cx) * ey - (g.y0 - cy) * ex) / den;
          const w = ((g.x0 - cx) * dy - (g.y0 - cy) * dx) / den;
          if (t <= 0 || w < 0 || w > 1) continue;
          targets.push({ val: clamp01(t / RMAX), x: cx + dx * t, y: cy + dy * t });
        }
        const ts = dedupe(targets);
        const amp = 0.75 / Math.sqrt(Math.max(1, ts.length));
        this.pool.update(ts, (t) => ({ p: snapPitch(t.val, c.opts.snap), cut: 0, pan: 0.7 * dx, amp }));
        return {
          dots: ts,
          notes: ts.map((t) => ({ p: snapPitch(t.val, c.opts.snap), b: 0.6 })),
          line: { x0: cx, y0: cy, x1: cx + dx * 0.75, y1: cy + dy * 0.75 },
        };
      },
    }),
  },
  {
    id: 'heading',
    name: 'Direction',
    summary: 'A pen follows the outline. The way it is heading is the pitch.',
    about: 'The pen traces the outline again, but position is ignored. Pitch is the compass direction the pen is moving in, and one full turn is one octave. Since turning all the way round brings you back to the same direction, the tone is built so that A880 blends back into A440 (a Shepard tone, which also uses the octave below).',
    hear: 'Each straight edge is one held note and each corner is a jump. Regular polygons divide the octave equally: a triangle plays three notes a major third apart, a square four notes a minor third apart, a hexagon the whole-tone scale. A circle is an endless rising glide. Moving or resizing the shape changes nothing; rotating it transposes it.',
    uses: ['snap'],
    axes: { x: 'direction of travel is pitch', y: null },
    make: () => ({
      pen: new Pen(),
      reset(c) { this.pen.reset(c.geom); },
      tick(u, prev, c) {
        const r = this.pen.at(c.geom, u);
        if (!r) return {};
        let p = r.pt.ang / TAU;
        p -= Math.floor(p);
        p = snapPitch(p, c.opts.snap) % 1;
        if (r.lifted) {
          c.synth.voice(0, { p, gate: false, snap: true, shep: true });
          return {};
        }
        c.synth.voice(0, { p, cut: 0, pan: 0, amp: 1, gate: true, shep: true });
        return { dots: [r.pt], notes: [{ p, b: 0.6 }] };
      },
    }),
  },
  {
    id: 'wave',
    name: 'Shape as waveform',
    summary: 'The outline is drawn hundreds of times a second and becomes the tone itself.',
    about: 'Here the shape is not spread over seconds. It is traced 440 to 880 times a second, with x sent to the left ear and y to the right. The outline becomes one cycle of the waveform, so the shape is the timbre of a single note. The stage shows the two channels plotted against each other, as an oscilloscope would.',
    hear: 'A circle is a pure sine tone. Corners add high harmonics, so a star is buzzier than an octagon. Turn the filter cutoff down and watch the corners round off as the sound dulls. Headphones help.',
    uses: ['pitch'],
    axes: { x: 'x → left ear', y: 'y → right ear' },
    endless: true,
    scope: true,
    make: (synth) => ({
      reset(c) {
        const N = 2048;
        const x = new Float32Array(N);
        const y = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const pt = pointAt(c.geom, (i / N) * c.geom.total);
          if (pt) {
            x[i] = (pt.x - 0.5) * 2;
            y[i] = (pt.y - 0.5) * 2;
          }
        }
        synth.table(x, y);
        this.started = false;
      },
      tick(u, prev, c) {
        const p = c.opts.sweep ? u : c.opts.pitch;
        c.synth.voice(0, { p, cut: 0, amp: 0.8, wt: true, gate: true, snap: !this.started || (c.opts.sweep && u < prev) });
        this.started = true;
        return { notes: [{ p, b: 0.6 }] };
      },
    }),
  },
];
