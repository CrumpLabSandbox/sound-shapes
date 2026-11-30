// Shape library. Every shape is a set of strokes (line drawings); each stroke
// is a list of [x, y] points with y pointing up. Library shapes are fitted to
// the middle 80% of the unit square, which is the space the mappings read.

const TAU = Math.PI * 2;

function ngon(n, rot = Math.PI / 2, r = 1) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i * TAU) / n;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return { pts, closed: true };
}

function curve(fn, n = 128, closed = true, t0 = 0, t1 = 1) {
  const pts = [];
  const m = closed ? n : n + 1;
  for (let i = 0; i < m; i++) pts.push(fn(t0 + ((t1 - t0) * i) / n));
  return { pts, closed };
}

function circleAt(cx, cy, r, n = 128) {
  return curve((t) => [cx + r * Math.cos(TAU * t), cy + r * Math.sin(TAU * t)], n);
}

function star(points, inner) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 ? inner : 1;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return { pts, closed: true };
}

function crescent() {
  const d = 0.5;
  const r2 = 0.8;
  const ix = (d * d + 1 - r2 * r2) / (2 * d);
  const iy = Math.sqrt(1 - ix * ix);
  const a1 = Math.atan2(iy, ix);
  const b1 = Math.atan2(iy, ix - d);
  const pts = [];
  const n = 64;
  for (let i = 0; i <= n; i++) {
    const a = a1 + ((TAU - 2 * a1) * i) / n;
    pts.push([Math.cos(a), Math.sin(a)]);
  }
  for (let i = 1; i < n; i++) {
    const a = TAU - b1 - ((TAU - 2 * b1) * i) / n;
    pts.push([d + r2 * Math.cos(a), r2 * Math.sin(a)]);
  }
  return { pts, closed: true };
}

function fish() {
  const pts = [[0, 0.75], [0.25, 0.5]];
  const n = 32;
  for (let i = 1; i <= n; i++) {
    const s = i / n;
    pts.push([0.25 + 0.75 * s, 0.5 + 0.27 * Math.sin(Math.PI * s)]);
  }
  for (let i = 1; i <= n; i++) {
    const s = 1 - i / n;
    pts.push([0.25 + 0.75 * s, 0.5 - 0.27 * Math.sin(Math.PI * s)]);
  }
  pts.push([0, 0.25]);
  return { pts, closed: true };
}

const RAW = [
  { id: 'circle', name: 'Circle', strokes: [circleAt(0, 0, 1)] },
  { id: 'ellipse', name: 'Ellipse', strokes: [curve((t) => [Math.cos(TAU * t), 0.5 * Math.sin(TAU * t)])] },
  { id: 'triangle', name: 'Triangle', strokes: [ngon(3)] },
  { id: 'square', name: 'Square', strokes: [ngon(4, Math.PI / 4)] },
  { id: 'diamond', name: 'Diamond', strokes: [ngon(4)] },
  { id: 'pentagon', name: 'Pentagon', strokes: [ngon(5)] },
  { id: 'hexagon', name: 'Hexagon', strokes: [ngon(6, 0)] },
  { id: 'octagon', name: 'Octagon', strokes: [ngon(8, Math.PI / 8)] },
  { id: 'star', name: 'Star', strokes: [star(5, 0.4)] },
  {
    id: 'cross', name: 'Cross',
    strokes: [{ closed: true, pts: [[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 2], [0, 2], [0, 1], [1, 1]] }],
  },
  {
    id: 'arrow', name: 'Arrow',
    strokes: [{ closed: true, pts: [[0, 0.35], [0.55, 0.35], [0.55, 0.1], [1, 0.5], [0.55, 0.9], [0.55, 0.65], [0, 0.65]] }],
  },
  {
    id: 'heart', name: 'Heart',
    strokes: [curve((t) => {
      const a = TAU * t;
      return [16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)];
    })],
  },
  { id: 'crescent', name: 'Crescent', strokes: [crescent()] },
  {
    id: 'infinity', name: 'Infinity',
    strokes: [curve((t) => [Math.cos(TAU * t), Math.sin(TAU * t) * Math.cos(TAU * t)])],
  },
  {
    id: 'spiral', name: 'Spiral',
    strokes: [curve((t) => {
      const a = TAU * 3 * t;
      const r = 0.06 + 0.94 * t;
      return [r * Math.cos(a), r * Math.sin(a)];
    }, 240, false)],
  },
  { id: 'line', name: 'Diagonal', strokes: [{ closed: false, pts: [[0, 0], [1, 1]] }] },
  {
    id: 'zigzag', name: 'Zigzag',
    strokes: [{ closed: false, pts: [[0, 0], [1, 2], [2, 0], [3, 2], [4, 0], [5, 2], [6, 0]] }],
  },
  { id: 'wave', name: 'Wave', strokes: [curve((t) => [t, 0.22 * Math.sin(TAU * 2 * t)], 128, false)] },
  {
    id: 'bolt', name: 'Bolt',
    strokes: [{ closed: true, pts: [[0.55, 1], [0.15, 0.45], [0.45, 0.45], [0.3, 0], [0.85, 0.6], [0.52, 0.6], [0.75, 1]] }],
  },
  {
    id: 'house', name: 'House',
    strokes: [
      { closed: true, pts: [[0, 0], [1, 0], [1, 0.6], [0.5, 1], [0, 0.6]] },
      { closed: false, pts: [[0.4, 0], [0.4, 0.35], [0.6, 0.35], [0.6, 0]] },
    ],
  },
  { id: 'fish', name: 'Fish', strokes: [fish(), circleAt(0.8, 0.56, 0.03, 16)] },
  {
    id: 'smiley', name: 'Face',
    strokes: [
      circleAt(0, 0, 1),
      circleAt(-0.35, 0.3, 0.1, 20),
      circleAt(0.35, 0.3, 0.1, 20),
      curve((t) => [0.55 * Math.cos(Math.PI * (1.15 + 0.7 * t)), 0.55 * Math.sin(Math.PI * (1.15 + 0.7 * t)) + 0.1], 32, false),
    ],
  },
];

function fit(shape) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shape.strokes) {
    for (const [x, y] of s.pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const k = 0.8 / Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return {
    ...shape,
    strokes: shape.strokes.map((s) => ({
      closed: s.closed,
      pts: s.pts.map(([x, y]) => [0.5 + (x - cx) * k, 0.5 + (y - cy) * k]),
    })),
  };
}

export const SHAPES = RAW.map(fit);

// Flatten a shape into segments measured by arc length, after rotating and
// scaling it about the centre of the square.
export function buildGeom(shape, rotDeg = 0, scale = 1) {
  const a = (rotDeg * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const tf = ([x, y]) => {
    const dx = (x - 0.5) * scale;
    const dy = (y - 0.5) * scale;
    return [0.5 + dx * ca - dy * sa, 0.5 + dx * sa + dy * ca];
  };
  const strokes = shape.strokes.map((s) => ({ closed: s.closed, pts: s.pts.map(tf) }));
  const segs = [];
  let total = 0;
  strokes.forEach((s, si) => {
    const m = s.pts.length;
    const n = s.closed ? m : m - 1;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = s.pts[i];
      const [x1, y1] = s.pts[(i + 1) % m];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-7) continue;
      segs.push({ x0, y0, x1, y1, len, start: total, stroke: si, ang: Math.atan2(y1 - y0, x1 - x0) });
      total += len;
    }
  });
  let cx = 0.5;
  let cy = 0.5;
  if (total > 0) {
    cx = 0;
    cy = 0;
    for (const g of segs) {
      cx += ((g.x0 + g.x1) / 2) * g.len;
      cy += ((g.y0 + g.y1) / 2) * g.len;
    }
    cx /= total;
    cy /= total;
  }
  const singleClosed = strokes.length === 1 && strokes[0].closed;
  return { strokes, segs, total, cx, cy, singleClosed };
}

// The point a distance s along the outline.
export function pointAt(geom, s) {
  const segs = geom.segs;
  if (!segs.length) return null;
  s = Math.max(0, Math.min(geom.total * 0.999999, s));
  let lo = 0;
  let hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].start <= s) lo = mid;
    else hi = mid - 1;
  }
  const g = segs[lo];
  const w = (s - g.start) / g.len;
  return { x: g.x0 + (g.x1 - g.x0) * w, y: g.y0 + (g.y1 - g.y0) * w, stroke: g.stroke, ang: g.ang };
}

export function svgPath(shape) {
  return shape.strokes
    .map((s) => s.pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 100).toFixed(1)} ${((1 - y) * 100).toFixed(1)}`).join('') + (s.closed ? 'Z' : ''))
    .join('');
}
