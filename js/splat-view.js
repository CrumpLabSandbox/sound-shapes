// The world viewer shared by the later splat pages: the floating camera,
// the picture, and the "ear's eye view" (a grid over the picture where each
// cell keeps only the nearest thing in it).

import { buildWorld, placeName, TOUR } from './world.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const GR = 48;

export function createView(stage, { pad, onStopTour } = {}) {
  const { splats, things } = buildWorld();
  const N = splats.length;
  const SX = new Float32Array(N), SY = new Float32Array(N), SR = new Float32Array(N), SZ = new Float32Array(N);
  const order = new Uint32Array(N);
  const fill = splats.map((s) => `hsl(${Math.round(s.hue)} ${s.sat}% ${Math.round(clamp(s.light, 5, 97))}%)`);
  const g = stage.getContext('2d');
  const V = {
    splats, things, g, W: 600, H: 600, focal: 400,
    cam: { p: [-3.5, 1.5, 1.5], yaw: 200 * DEG, pitch: 0 },
    keys: {}, tour: false, tourI: 0, ptr: null, drag: null, moved: 0,
    R: { idx: new Int32Array(GR * GR), dep: new Float32Array(GR * GR), edge: new Uint8Array(GR * GR), near: 1, far: 100 },
  };

  function project() {
    const { yaw, pitch } = V.cam, sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const f = [sy * cp, sp, cy * cp], r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], c = V.cam.p;
    for (let i = 0; i < N; i++) {
      const p = splats[i].p, vx = p[0] - c[0], vy = p[1] - c[1], vz = p[2] - c[2];
      const z = vx * f[0] + vy * f[1] + vz * f[2];
      SZ[i] = z;
      if (z < 0.15) continue;
      SX[i] = V.W / 2 + ((vx * r[0] + vz * r[2]) / z) * V.focal;
      SY[i] = V.H / 2 - ((vx * u[0] + vy * u[1] + vz * u[2]) / z) * V.focal;
      SR[i] = (splats[i].s / z) * V.focal;
    }
  }

  // Draw the picture (or a dark ground), and leave the canvas ready for
  // the page to draw over it.
  V.render = (showPic) => {
    const rect = stage.getBoundingClientRect();
    const w = Math.max(50, Math.round(rect.width)), h = Math.max(50, Math.round(rect.height));
    if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
    V.W = w; V.H = h; V.focal = w * 0.62;
    project();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!showPic) { g.fillStyle = '#14171c'; g.fillRect(0, 0, w, h); return; }
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#27405e'); sky.addColorStop(1, '#7d9bb5');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    let m = 0;
    for (let i = 0; i < N; i++) if (SZ[i] > 0.15 && SX[i] > -SR[i] && SX[i] < w + SR[i] && SY[i] > -SR[i] && SY[i] < h + SR[i]) order[m++] = i;
    const vis = order.subarray(0, m);
    vis.sort((a, b) => SZ[b] - SZ[a]);
    g.globalAlpha = 0.9;
    for (let j = 0; j < m; j++) {
      const i = vis[j], rad = Math.min(SR[i] * 0.9, w * 0.3);
      g.fillStyle = fill[i];
      if (rad < 1.2) g.fillRect(SX[i] - 1, SY[i] - 1, 2, 2);
      else { g.beginPath(); g.arc(SX[i], SY[i], rad, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  };

  // The ear's eye view. With stretch, the distance scale runs from the
  // nearest to the farthest thing now in view.
  V.buildRetina = (stretch) => {
    const R = V.R, cs = V.W / GR;
    R.idx.fill(-1);
    R.dep.fill(Infinity);
    for (let i = 0; i < N; i++) {
      const z = SZ[i];
      if (z < 0.15) continue;
      const cx = SX[i] / cs, cy = SY[i] / cs, rad = clamp((SR[i] * 1.1) / cs, 0.7, 5);
      if (cx < -rad || cy < -rad || cx > GR + rad || cy > GR + rad) continue;
      const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(GR - 1, Math.floor(cx + rad));
      const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(GR - 1, Math.floor(cy + rad));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue;
        const k = y * GR + x;
        if (z < R.dep[k]) { R.dep[k] = z; R.idx[k] = i; }
      }
    }
    const depths = [];
    for (let y = 0; y < GR; y++) for (let x = 0; x < GR; x++) {
      const k = y * GR + x;
      R.edge[k] = 0;
      if (R.idx[k] < 0) continue;
      depths.push(R.dep[k]);
      const obj = splats[R.idx[k]].obj, d = R.dep[k];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GR || ny >= GR) continue;
        const n = ny * GR + nx;
        if (R.idx[n] < 0 || R.dep[n] > d * 1.35 || (splats[R.idx[n]].obj !== obj && R.dep[n] > d * 1.08)) { R.edge[k] = 1; break; }
      }
    }
    depths.sort((a, b) => a - b);
    if (depths.length > 10 && stretch) {
      R.near = depths[Math.floor(depths.length * 0.03)];
      R.far = Math.max(R.near * 1.5, depths[Math.floor(depths.length * 0.97)]);
    } else { R.near = 0.5; R.far = 400; }
  };

  // Distance from 0 (nearest) to 1 (farthest); each doubling is one step.
  V.depthOf = (d) => clamp(Math.log(d / V.R.near) / Math.log(V.R.far / V.R.near), 0, 1);
  V.fmtDist = (d) => (d < 10 ? `${d.toFixed(1)} m` : d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`);
  V.place = () => placeName(V.cam.p);
  V.lookAt = (px, py) => {
    const cs = V.W / GR, k = clamp(Math.floor(py / cs), 0, GR - 1) * GR + clamp(Math.floor(px / cs), 0, GR - 1);
    return V.R.idx[k] < 0 ? 'open sky' : `${things[splats[V.R.idx[k]].obj].name}, ${V.fmtDist(V.R.dep[k])}`;
  };

  V.stopTour = () => { if (V.tour) { V.tour = false; if (onStopTour) onStopTour(); } };
  V.startTour = () => {
    let best = 0;
    const far = (t) => Math.hypot(t[0] - V.cam.p[0], t[1] - V.cam.p[1], t[2] - V.cam.p[2]);
    TOUR.forEach((t, i) => { if (far(t) < far(TOUR[best])) best = i; });
    V.tourI = best + 1;
    V.tour = true;
  };
  V.goto = (x, y, z, yawDeg) => { V.stopTour(); V.cam = { p: [x, y, z], yaw: yawDeg * DEG, pitch: y > 10 ? -0.9 : 0 }; };

  V.move = (dt) => {
    const c = V.cam, before = [...c.p, c.yaw, c.pitch];
    if (V.tour) {
      const target = TOUR[V.tourI % TOUR.length];
      const v = [target[0] - c.p[0], target[1] - c.p[1], target[2] - c.p[2]], dist = Math.hypot(...v);
      if (dist < 0.4) { V.tourI++; return; }
      const outside = Math.abs(c.p[0]) > 6 || Math.abs(c.p[2]) > 5, speed = outside ? 2.6 + c.p[1] * 0.25 : 1.2;
      for (let i = 0; i < 3; i++) c.p[i] += (v[i] / dist) * Math.min(dist, speed * dt);
      const look = c.p[1] > 6 ? [0 - c.p[0], 1 - c.p[1], 2 - c.p[2]] : v;
      const wantYaw = Math.atan2(look[0], look[2]);
      const wantPitch = c.p[1] > 6 ? Math.atan2(look[1], Math.hypot(look[0], look[2])) : clamp(Math.atan2(v[1], Math.hypot(v[0], v[2])) * 0.5, -0.4, 0.4);
      c.yaw += clamp(Math.atan2(Math.sin(wantYaw - c.yaw), Math.cos(wantYaw - c.yaw)), -1.1 * dt, 1.1 * dt);
      c.pitch += clamp(wantPitch - c.pitch, -0.6 * dt, 0.6 * dt);
    } else {
      const k = V.keys, speed = (k.fast ? 9 : 2.4) * (1 + c.p[1] * 0.08);
      c.yaw += ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * 1.3 * dt;
      const go = (k.fwd ? 1 : 0) - (k.back ? 1 : 0), side = (k.sr ? 1 : 0) - (k.sl ? 1 : 0), rise = (k.up ? 1 : 0) - (k.down ? 1 : 0);
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      c.p[0] += (sy * go + cy * side) * speed * dt;
      c.p[2] += (cy * go - sy * side) * speed * dt;
      c.p[1] = clamp(c.p[1] + rise * speed * 0.7 * dt, 0.4, 200);
    }
    V.moved = Math.hypot(c.p[0] - before[0], c.p[1] - before[1], c.p[2] - before[2]) + Math.abs(c.yaw - before[3]) + Math.abs(c.pitch - before[4]);
  };

  const KEYS = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', KeyA: 'sl', KeyD: 'sr', KeyR: 'up', KeyF: 'down', ShiftLeft: 'fast', ShiftRight: 'fast' };
  addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    const k = KEYS[e.code];
    if (!k) return;
    V.keys[k] = true;
    if (k !== 'fast') { V.stopTour(); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) V.keys[k] = false; });
  if (pad) for (const b of pad.querySelectorAll('button')) {
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); V.keys[b.dataset.k] = true; V.stopTour(); });
    for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { V.keys[b.dataset.k] = false; });
  }
  const ptrXY = (e) => { const r = stage.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * V.W, ((e.clientY - r.top) / r.height) * V.H]; };
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); V.drag = { x: e.clientX, y: e.clientY, yaw: V.cam.yaw, pitch: V.cam.pitch }; V.stopTour(); });
  stage.addEventListener('pointermove', (e) => {
    V.ptr = ptrXY(e);
    if (!V.drag) return;
    const r = stage.getBoundingClientRect();
    V.cam.yaw = V.drag.yaw - ((e.clientX - V.drag.x) / r.width) * 2.2;
    V.cam.pitch = clamp(V.drag.pitch + ((e.clientY - V.drag.y) / r.height) * 1.8, -1.4, 1.4);
  });
  stage.addEventListener('pointerup', () => { V.drag = null; });
  stage.addEventListener('pointerleave', () => { if (!V.drag) V.ptr = null; });
  return V;
}
