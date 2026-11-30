// The world for Sound splats 2: a house with three rooms, a garden, a
// beach and the sea, with mountains, clouds and the sun far off. Everything
// is a cloud of soft blobs ("splats") scattered over the surfaces of things.
// Each splat knows where it is, how big it is, its colour, and which thing
// it belongs to. Each thing has a name and a material.
//
// Metres. y is up and the ground is y = 0. The house is centred on the
// origin; the garden and then the sea lie towards +z.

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

// Materials decide what a thing sounds like when timbre follows material.
export const MATERIALS = ['hard', 'wood', 'soft', 'leaf', 'water', 'earth', 'glass', 'sky'];

export function buildWorld() {
  const r = rng(11);
  const splats = [], things = [];
  const thing = (name, mat) => { things.push({ name, mat }); return things.length - 1; };
  const put = (obj, x, y, z, s, hue, light, sat = 45) => splats.push({ p: [x, y, z], s: s * (0.85 + 0.3 * r()), hue: hue + (r() - 0.5) * 10, light: light + (r() - 0.5) * 8, sat, obj });
  const jit = (step) => (r() - 0.5) * step * 0.6;

  // A flat rectangle of splats in the plane spanned by two axes.
  const patch = (obj, origin, u, v, step, hue, light, sat, skip) => {
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = (i + 0.5) / nu + jit(1 / nu), b = (j + 0.5) / nv + jit(1 / nv);
      if (skip && skip(a * lu, b * lv)) continue;
      put(obj, origin[0] + u[0] * a + v[0] * b, origin[1] + u[1] * a + v[1] * b, origin[2] + u[2] * a + v[2] * b, step * 0.8, hue, light, sat);
    }
  };
  // An upright wall from (x1, z1) to (x2, z2), with optional openings given
  // as [from, to, bottom, top] measured along the wall.
  const wall = (obj, x1, z1, x2, z2, h, hue, light, holes = []) => patch(obj, [x1, 0, z1], [x2 - x1, 0, z2 - z1], [0, h, 0], 0.32, hue, light, 25, (a, b) => holes.some(([f, t, lo, hi]) => a > f && a < t && b > lo && b < hi));
  // A box standing on y0: four sides and a top.
  const box = (obj, cx, y0, cz, sx, sy, sz, step, hue, light, sat = 40) => {
    const x0 = cx - sx / 2, z0 = cz - sz / 2;
    patch(obj, [x0, y0, z0], [sx, 0, 0], [0, sy, 0], step, hue, light, sat);
    patch(obj, [x0, y0, z0 + sz], [sx, 0, 0], [0, sy, 0], step, hue, light, sat);
    patch(obj, [x0, y0, z0], [0, 0, sz], [0, sy, 0], step, hue, light - 6, sat);
    patch(obj, [x0 + sx, y0, z0], [0, 0, sz], [0, sy, 0], step, hue, light - 6, sat);
    patch(obj, [x0, y0 + sy, z0], [sx, 0, 0], [0, 0, sz], step, hue, light + 8, sat);
  };
  const ball = (obj, cx, cy, cz, rad, n, size, hue, light, sat = 50, squash = 1) => {
    for (let i = 0; i < n; i++) {
      const u = 2 * r() - 1, a = 2 * Math.PI * r(), q = Math.sqrt(1 - u * u);
      put(obj, cx + rad * q * Math.cos(a), cy + rad * u * squash, cz + rad * q * Math.sin(a), size, hue, light - 14 * (u < -0.3 ? 1 : 0), sat);
    }
  };
  const pole = (obj, cx, y0, cz, rad, h, step, hue, light, sat = 35) => {
    const n = Math.max(5, Math.round((2 * Math.PI * rad) / step));
    for (let y = step / 2; y < h; y += step) for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * (i + r())) / n;
      put(obj, cx + rad * Math.cos(a), y0 + y, cz + rad * Math.sin(a), Math.max(step * 0.8, rad * 0.9), hue, light, sat);
    }
  };

  // ----- The house: x from -6 to 6, z from -5 to 5, walls 2.8 m high.
  const H = 2.8;
  const outer = thing('house wall', 'hard'), inner = thing('inside wall', 'hard');
  wall(outer, -6, -5, 6, -5, H, 35, 78, [[8.5, 10.5, 1, 2]]); // back, kitchen window
  wall(outer, -6, 5, 6, 5, H, 35, 78, [[3, 4.1, 0, 2.1], [8, 10, 1, 2]]); // front, door and bedroom window
  wall(outer, -6, -5, -6, 5, H, 35, 74, [[3.5, 6.5, 0.9, 2.1]]); // living room window
  wall(outer, 6, -5, 6, 5, H, 35, 74);
  wall(inner, 1, -5, 1, 5, H, 30, 82, [[1.6, 2.6, 0, 2.1], [7, 8, 0, 2.1]]); // doors to kitchen and bedroom
  wall(inner, 1, 0, 6, 0, H, 30, 82);
  patch(thing('living room floor', 'wood'), [-6, 0, -5], [7, 0, 0], [0, 0, 10], 0.4, 28, 42, 45);
  patch(thing('kitchen floor', 'hard'), [1, 0, -5], [5, 0, 0], [0, 0, 5], 0.4, 200, 62, 12);
  patch(thing('bedroom floor', 'soft'), [1, 0, 0], [5, 0, 0], [0, 0, 5], 0.4, 265, 48, 25);
  patch(thing('front door frame', 'wood'), [-3.05, 2.1, 5], [1.2, 0, 0], [0, 0.25, 0], 0.15, 20, 30, 50);
  const glass = thing('window', 'glass');
  for (const [o, u] of [[[-6, 0.9, -1.5], [0, 0, 3]], [[2.5, 1, -5], [2, 0, 0]], [[2, 1, 5], [2, 0, 0]]]) {
    patch(glass, o, u, [0, 0.12, 0], 0.14, 195, 80, 50);
    patch(glass, [o[0], o[1] + (o[1] < 1 ? 1.2 : 1), o[2]], u, [0, 0.12, 0], 0.14, 195, 80, 50);
  }

  // Living room.
  box(thing('sofa', 'soft'), -4.2, 0, -3.6, 2.4, 0.75, 0.95, 0.2, 350, 45, 55);
  box(thing('coffee table', 'wood'), -4.0, 0, -1.9, 1.2, 0.42, 0.7, 0.16, 25, 38, 50);
  patch(thing('rug', 'soft'), [-5.3, 0.02, -2.9], [2.8, 0, 0], [0, 0, 2.2], 0.22, 8, 55, 60);
  box(thing('bookshelf', 'wood'), -0.2, 0, -4.6, 1.8, 2.1, 0.4, 0.2, 22, 32, 45);
  const lamp = thing('floor lamp', 'glass');
  pole(lamp, -5.4, 0, 3.8, 0.03, 1.5, 0.12, 0, 25, 5);
  ball(lamp, -5.4, 1.7, 3.8, 0.28, 60, 0.12, 48, 82, 80);
  const plant = thing('house plant', 'leaf');
  pole(plant, 0.3, 0, 4.2, 0.18, 0.4, 0.13, 20, 40);
  ball(plant, 0.3, 1.0, 4.2, 0.55, 110, 0.16, 125, 38, 55);
  box(thing('armchair', 'soft'), -1.6, 0, 1.6, 0.9, 0.8, 0.9, 0.2, 215, 42, 45);

  // Kitchen.
  box(thing('kitchen counter', 'hard'), 3.9, 0, -4.55, 3.6, 0.9, 0.6, 0.2, 0, 88, 4);
  box(thing('fridge', 'hard'), 5.55, 0, -3.3, 0.7, 1.9, 0.7, 0.2, 210, 85, 10);
  box(thing('kitchen table', 'wood'), 3.4, 0.66, -1.8, 1.4, 0.08, 0.9, 0.16, 30, 50, 50);
  const legs = thing('table legs', 'wood');
  for (const [dx, dz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]]) pole(legs, 3.4 + dx, 0, -1.8 + dz, 0.03, 0.66, 0.13, 30, 40);
  for (const [cx, cz] of [[2.4, -1.8], [4.4, -1.8]]) box(thing('chair', 'wood'), cx, 0, cz, 0.45, 0.48, 0.45, 0.15, 32, 44, 45);

  // Bedroom.
  box(thing('bed', 'soft'), 4.4, 0, 3.5, 2.0, 0.55, 2.4, 0.22, 230, 70, 35);
  box(thing('pillow', 'soft'), 4.4, 0.55, 4.4, 1.4, 0.16, 0.5, 0.15, 0, 95, 2);
  box(thing('wardrobe', 'wood'), 1.5, 0, 1.2, 0.7, 2.1, 1.6, 0.22, 18, 28, 45);
  const bedLamp = thing('bedside lamp', 'glass');
  box(bedLamp, 2.9, 0, 4.5, 0.45, 0.5, 0.45, 0.16, 25, 36, 40);
  ball(bedLamp, 2.9, 0.75, 4.5, 0.17, 35, 0.09, 45, 85, 80);

  // ----- The garden: z from 5 to 20.
  const path = thing('garden path', 'earth');
  patch(path, [-3.2, 0.01, 5], [1.5, 0, 0], [0, 0, 15], 0.35, 35, 62, 20);
  const fence = thing('fence', 'wood');
  for (let x = -12; x <= 12; x += 1) if (Math.abs(x + 2.5) > 1) { pole(fence, x, 0, 20, 0.05, 1.0, 0.16, 30, 70, 20); }
  for (let z = 6; z <= 20; z += 1) { pole(fence, -12, 0, z, 0.05, 1.0, 0.16, 30, 70, 20); pole(fence, 12, 0, z, 0.05, 1.0, 0.16, 30, 70, 20); }
  for (const [x, z, h, cr, hue] of [[-8, 9, 3.2, 1.9, 110], [5, 11, 4.2, 2.4, 125], [9, 16, 2.6, 1.6, 95], [-9.5, 16.5, 3.6, 2.1, 135], [1.5, 17, 2.2, 1.3, 60]]) {
    pole(thing('tree trunk', 'wood'), x, 0, z, 0.22, h, 0.3, 25, 26, 40);
    ball(thing('tree', 'leaf'), x, h + cr * 0.55, z, cr, Math.round(170 * cr), 0.34, hue, 36, 55, 0.85);
  }
  for (const [x, z] of [[-5, 7], [3, 7.5], [7.5, 7], [-10.5, 12]]) ball(thing('bush', 'leaf'), x, 0.5, z, 0.75, 120, 0.2, 140, 32, 50, 0.7);
  const pond = thing('pond', 'water');
  for (let i = 0; i < 260; i++) { const a = 2 * Math.PI * r(), q = 2.2 * Math.sqrt(r()); put(pond, 6 + q * Math.cos(a) * 1.3, 0.03, 14.5 + q * Math.sin(a), 0.3, 200, 55, 60); }
  box(thing('bench', 'wood'), 2.6, 0, 13.6, 1.5, 0.45, 0.45, 0.16, 28, 46, 40);
  const flowers = thing('flowers', 'leaf');
  for (let i = 0; i < 90; i++) put(flowers, -6.5 + r() * 2.5, 0.2 + r() * 0.25, 12 + r() * 3, 0.1, [330, 50, 280, 10][i % 4], 65, 85);

  // ----- Ground, sand and sea. Splats grow with distance so the far
  // ground is as well covered, seen from the house, as the near ground.
  const grass = thing('grass', 'earth'), sand = thing('beach', 'earth'), meadow = thing('meadow', 'earth'), sea = thing('sea', 'water');
  for (let rad = 2; rad < 420; rad *= 1.065) {
    const step = Math.max(0.6, rad * 0.065), n = Math.round((2 * Math.PI * rad) / step);
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * (i + r())) / n, q = rad * (1 + (r() - 0.5) * 0.04);
      const x = q * Math.sin(a), z = 12 + q * Math.cos(a);
      if (Math.abs(x) < 6 && Math.abs(z) < 5) continue;
      if (Math.hypot((x - 6) / 1.3, z - 14.5) < 2.2 || (x > -3.2 && x < -1.7 && z > 5 && z < 20)) continue;
      const wave = 28 + 2.5 * Math.sin(x * 0.07);
      if (z > wave) put(sea, x, 0, z, step * 0.85, 205 + 8 * Math.sin(x * 0.1 + z * 0.05), 45 + 12 * Math.sin(z * 0.3 + x * 0.05), 60);
      else if (z > 20) put(sand, x, 0, z, step * 0.85, 42, 76, 45);
      else if (Math.abs(x) < 12 && z > 5) put(grass, x, 0, z, step * 0.85, 105, 42, 50);
      else put(meadow, x, 0, z, step * 0.85, 85, 48, 40);
    }
  }
  // A boat, a lighthouse on its rock, and rocks on the beach.
  const boat = thing('sailing boat', 'wood');
  box(boat, -18, 0, 62, 5, 1.1, 1.8, 0.5, 15, 40, 50);
  patch(boat, [-18, 1.1, 62], [2.6, 0, 0], [-1.3, 5.5, 0], 0.5, 0, 96, 0, (a, b) => a / 2.6 + b / 5.6 > 1);
  ball(thing('rock', 'hard'), 22, 0.6, 40, 3.2, 220, 0.7, 30, 35, 12, 0.5);
  const light = thing('lighthouse', 'hard');
  pole(light, 22, 1.5, 40, 1.1, 11, 0.7, 0, 92, 5);
  ball(light, 22, 13.2, 40, 1.2, 60, 0.5, 50, 85, 90);
  for (const [x, z, s] of [[-7, 24, 0.9], [-5.5, 25.5, 0.5], [9, 23, 0.7]]) ball(thing('beach rock', 'hard'), x, s * 0.4, z, s, 70, 0.3, 30, 40, 10, 0.6);

  // ----- Far things: mountains inland, clouds and the sun.
  for (const [x, z, rad, h, hue] of [[-120, -190, 90, 85, 230], [40, -230, 120, 110, 240], [190, -150, 80, 70, 225], [-260, -60, 90, 60, 220]]) {
    const m = thing('mountain', 'earth');
    for (let i = 0; i < 420; i++) {
      const t = Math.sqrt(r()), a = 2 * Math.PI * r();
      const y = h * (1 - t) * (0.85 + 0.3 * r());
      put(m, x + rad * t * Math.cos(a), y, z + rad * t * Math.sin(a), 9, y > h * 0.6 ? 0 : hue, y > h * 0.6 ? 92 : 50 + 10 * (1 - t), y > h * 0.6 ? 0 : 25);
    }
  }
  for (const [x, y, z, w] of [[-90, 75, 180, 40], [60, 90, 260, 55], [150, 70, 120, 35], [-200, 85, 40, 50], [30, 100, -200, 60], [-60, 65, 330, 45], [220, 95, -60, 50]]) {
    const c = thing('cloud', 'sky');
    for (let i = 0; i < 70; i++) put(c, x + (r() - 0.5) * w * 2, y + (r() - 0.5) * w * 0.35, z + (r() - 0.5) * w, 11, 210, 94, 12);
  }
  ball(thing('sun', 'sky'), -150, 150, 380, 22, 140, 9, 48, 78, 100);

  return { splats, things };
}

// Where you are, in words.
export function placeName(p) {
  if (p[1] > 12) return 'high above';
  if (Math.abs(p[0]) < 6 && Math.abs(p[2]) < 5) return p[0] < 1 ? 'living room' : p[2] < 0 ? 'kitchen' : 'bedroom';
  if (p[2] > 28) return 'over the sea';
  if (p[2] > 20) return 'beach';
  if (Math.abs(p[0]) < 12 && p[2] > 5) return 'garden';
  return 'meadow';
}

// A tour through every kind of place: [x, y, z] to float through, in order.
export const TOUR = [
  [-3.5, 1.5, 1.5], [-3, 1.5, -1.5], [-0.5, 1.5, -2.9], [2.5, 1.5, -2.9], [4, 1.5, -1.2], [2.2, 1.5, -2.9], [-0.5, 1.5, -1],
  [-0.5, 1.5, 2.5], [2.6, 1.5, 2.5], [3.2, 1.5, 2.2], [0, 1.5, 2.5], [-2.5, 1.5, 3.5], [-2.45, 1.5, 6.5], [-2.45, 1.6, 11], [1, 1.6, 13],
  [3.5, 1.6, 15.5], [-2.45, 1.6, 18], [-2.45, 1.6, 23], [-2, 1.8, 29], [-2, 4, 36], [6, 9, 30], [10, 16, 12], [0, 22, -8], [-12, 12, 0], [-9, 3, 4],
];
