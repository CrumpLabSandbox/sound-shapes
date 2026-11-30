// 3D shape library for the Radar lab. Every solid is a triangle mesh centred
// on the origin (y is up), sized to fit inside a sphere of radius 0.45, with a
// lighter set of lines ("wire") for drawing it.

const TAU = Math.PI * 2;
const R = 0.45;

function finish(name, triVerts, wire, scale = [1, 1, 1]) {
  // Fit to radius R, then store each triangle as corner + two edge vectors,
  // which is what the ray test wants.
  let max = 0;
  for (const t of triVerts) for (const v of t) max = Math.max(max, Math.hypot(v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]));
  const k = R / max;
  const sc = (v) => [v[0] * scale[0] * k, v[1] * scale[1] * k, v[2] * scale[2] * k];
  const tris = new Float32Array(triVerts.length * 9);
  triVerts.forEach((t, i) => {
    const [a, b, c] = t.map(sc);
    tris.set([a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]], i * 9);
  });
  return { name, tris, wire: wire.map(([p, q]) => [sc(p), sc(q)]) };
}

function poly(name, verts, faces) {
  const tris = [];
  const wire = [];
  const seen = new Set();
  for (const f of faces) {
    for (let i = 1; i < f.length - 1; i++) tris.push([verts[f[0]], verts[f[i]], verts[f[i + 1]]]);
    for (let i = 0; i < f.length; i++) {
      const a = f[i];
      const b = f[(i + 1) % f.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      wire.push([verts[a], verts[b]]);
    }
  }
  return finish(name, tris, wire);
}

// Spin a profile of [radius, height] points around the vertical axis.
function revolve(name, profile, { seg = 48, closed = false, scale } = {}) {
  const n = profile.length;
  const pt = (i, j) => {
    const a = (i / seg) * TAU;
    const [r, y] = profile[j % n];
    return [r * Math.cos(a), y, r * Math.sin(a)];
  };
  const tris = [];
  const wire = [];
  const m = closed ? n : n - 1;
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < m; j++) {
      const a = pt(i, j);
      const b = pt(i + 1, j);
      const c = pt(i + 1, j + 1);
      const d = pt(i, j + 1);
      tris.push([a, b, c], [a, c, d]);
    }
  }
  const ringStep = n <= 6 ? 1 : Math.round(n / 8);
  for (let j = 0; j < n; j += ringStep) {
    if (profile[j][0] < 1e-6) continue;
    for (let i = 0; i < seg; i++) wire.push([pt(i, j), pt(i + 1, j)]);
  }
  for (let i = 0; i < seg; i += seg / 8) {
    for (let j = 0; j < m; j++) wire.push([pt(i, j), pt(i, j + 1)]);
  }
  return finish(name, tris, wire, scale);
}

const arc = (n) => Array.from({ length: n + 1 }, (_, i) => [Math.sin((Math.PI * i) / n), Math.cos((Math.PI * i) / n)]);
const g = (1 + Math.sqrt(5)) / 2;

export const SOLIDS = [
  revolve('Sphere', arc(32)),
  revolve('Ellipsoid', arc(32), { scale: [1, 0.55, 0.55] }),
  poly('Cube',
    [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]]),
  poly('Tetrahedron',
    [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
    [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]),
  poly('Octahedron',
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]),
  poly('Icosahedron',
    [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]],
    [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]),
  poly('Pyramid',
    [[-1, -0.7, -1], [1, -0.7, -1], [1, -0.7, 1], [-1, -0.7, 1], [0, 1.1, 0]],
    [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]),
  revolve('Cylinder', [[0, 1], [0.8, 1], [0.8, -1], [0, -1]]),
  revolve('Cone', [[0, 1.1], [1, -0.7], [0, -0.7]]),
  revolve('Torus', Array.from({ length: 24 }, (_, i) => [1 + 0.4 * Math.cos((TAU * i) / 24), 0.4 * Math.sin((TAU * i) / 24)]), { closed: true }),
];

// Distance from the origin to the mesh along direction d (unit vector), or 0
// if the ray misses. outer picks the farthest crossing, otherwise the nearest.
export function castSolid(mesh, dx, dy, dz, outer = true) {
  const T = mesh.tris;
  let best = 0;
  for (let i = 0; i < T.length; i += 9) {
    const e1x = T[i + 3], e1y = T[i + 4], e1z = T[i + 5];
    const e2x = T[i + 6], e2y = T[i + 7], e2z = T[i + 8];
    const hx = dy * e2z - dz * e2y;
    const hy = dz * e2x - dx * e2z;
    const hz = dx * e2y - dy * e2x;
    const a = e1x * hx + e1y * hy + e1z * hz;
    if (a > -1e-12 && a < 1e-12) continue;
    const f = 1 / a;
    const sx = -T[i], sy = -T[i + 1], sz = -T[i + 2];
    const u = f * (sx * hx + sy * hy + sz * hz);
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = f * (dx * qx + dy * qy + dz * qz);
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const t = f * (e2x * qx + e2y * qy + e2z * qz);
    if (t < 1e-6) continue;
    if (best === 0 || (outer ? t > best : t < best)) best = t;
  }
  return best;
}
