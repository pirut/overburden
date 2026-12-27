// Railway mathematics and masonry: smooth curves between two places, a line with a gentle gradient through whatever is in the way,
// and one mesh for a finished piece of track (ballast, sleepers, rails, trestles, cuttings and tunnels). No game state in here.
//
//   curve(from, to)   from/to {x, z, h?}   h = heading in radians (atan2(dz, dx)), left out when it does not matter
//                     → {pts: [[x, z], ...] every STEP metres, h0, h1, len} or null when it cannot be done
//   profile(pts, ground[], y0, y1|null)   → {y[], why}     carve(ys, ground) → k[] per point: 0 on the ground, 1 bridge, 2 below ground
//   buildSegment({p: [[x, y, z]...], g[], k[]}) → {base, sleepers} BufferGeometry in hullMaterial's format
import * as THREE from 'three';

export const STEP = 1.5, RMIN = 16, GRADE = .055, STEEPEST = .1, BED = .34, WIDE = 1.55, TUBE = 2.35, ROOF = 5.1;
const { min, max, abs, hypot, atan2, sqrt, cos, sin, PI, floor, ceil, round } = Math, TAU = PI * 2, mod = a => { a = a % TAU; if (a < 0) a += TAU; return a > TAU - 1e-4 ? 0 : a; };

// ---- curves ---------------------------------------------------------------------------------------------
function walk(x, z, h, legs) { // legs: [turn direction, radius, length]
  const L = legs.filter(l => l[2] > 1e-6), len = L.reduce((s, l) => s + l[2], 0), n = max(1, round(len / STEP)), step = len / n, pts = [[x, z]], H = [h]; let i = 0, left = L[0]?.[2] ?? 0;
  for (let k = 1; k <= n; k++) { let go = step; while (go > 1e-9 && i < L.length) { const [s, r, ] = L[i], d = min(go, left); if (s) { const a = d / r * s, q = h + a; x += s * r * (sin(q) - sin(h)); z -= s * r * (cos(q) - cos(h)); h = q; } else { x += cos(h) * d; z += sin(h) * d; } go -= d; left -= d; if (left <= 1e-9) left = L[++i]?.[2] ?? 0; } pts.push([x, z]); H.push(h); }
  return { pts, H, h0: H[0], h1: h, len };
}
const RADII = [110, 80, 60, 45, 34, 26, 20, RMIN];
function toPoint(a, h, b) { // leave a heading h, arrive at b however you like: one bend and a straight
  let best = null; for (const r of RADII) for (const s of [1, -1]) {
    const cx = a.x - sin(h) * r * s, cz = a.z + cos(h) * r * s, D = hypot(b.x - cx, b.z - cz); if (D < r + .01) continue; const T = sqrt(D * D - r * r), al = atan2(b.z - cz, b.x - cx), h1 = al + s * atan2(r, T), turn = mod(s * (h1 - h)); if (turn > 2.7) continue;
    const len = turn * r + T, score = len - min(r, 60) * .12 + turn * 6; if (!best || score < best.score) best = { score, legs: [[s, r, turn * r], [0, 0, T]] };
  } return best && walk(a.x, a.z, h, best.legs);
}
function toPose(a, h0, b, h1) { // bend, straight, bend
  let best = null; for (const r of RADII) for (const s of [1, -1]) for (const t of [1, -1]) {
    const ax = a.x - sin(h0) * r * s, az = a.z + cos(h0) * r * s, bx = b.x - sin(h1) * r * t, bz = b.z + cos(h1) * r * t, D = hypot(bx - ax, bz - az), al = atan2(bz - az, bx - ax); let T, hs;
    if (s === t) { T = D; hs = D < 1e-6 ? h0 : al; } else { if (D < 2 * r + .01) continue; T = sqrt(D * D - 4 * r * r); hs = al + s * atan2(2 * r, T); }
    const u = mod(s * (hs - h0)), v = mod(t * (h1 - hs)); if (u > 2.6 || v > 2.6) continue; const len = (u + v) * r + T, score = len - min(r, 60) * .12 + (u + v) * 6; if (!best || score < best.score) best = { score, legs: [[s, r, u * r], [0, 0, T], [t, r, v * r]] };
  } return best && walk(a.x, a.z, h0, best.legs);
}
const flip = c => c && { pts: c.pts.slice().reverse(), h0: c.h1 + PI, h1: c.h0 + PI, len: c.len };
export function curve(a, b) {
  const D = hypot(b.x - a.x, b.z - a.z); if (D < 2) return null; let c;
  if (a.h === undefined && b.h === undefined) c = walk(a.x, a.z, atan2(b.z - a.z, b.x - a.x), [[0, 0, D]]); else if (b.h === undefined) c = toPoint(a, a.h, b); else if (a.h === undefined) c = flip(toPoint(b, b.h + PI, a)); else c = toPose(a, a.h, b, b.h);
  if (!c || c.len > D * 2.2 + 40) return null; c.pts[c.pts.length - 1] = [b.x, b.z]; return c;
}

// ---- gradient -------------------------------------------------------------------------------------------
// Small bumps are filled up to, dips are bridged, and only a real hill is gone through.
export function profile(pts, ground, y0, y1 = null) {
  const n = pts.length, s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = s[n - 1]; let g = GRADE;
  if (y1 === null) { const want = ground[n - 1] + BED; y1 = want - y0 > g * L + ROOF ? y0 : min(y0 + g * L, max(y0 - g * L, want)); } /* still under a hill at the far end: stay level and come out on the other side */ else if (abs(y1 - y0) > STEEPEST * L) return { why: 'Too steep: give it more room' }; else g = max(g, abs(y1 - y0) / L + .004);
  const H = ground.map(v => v + BED), lo = H.slice(); for (let i = 1; i < n; i++) lo[i] = min(lo[i], lo[i - 1] + g * (s[i] - s[i - 1])); lo[0] = min(lo[0], y0); for (let i = n - 2; i >= 0; i--) lo[i] = min(lo[i], lo[i + 1] + g * (s[i + 1] - s[i]));
  for (let i = 0; i < n;) { if (H[i] - lo[i] < .4) { i++; continue; } let j = i, top = 0; while (j < n && H[j] - lo[j] >= .4) top = max(top, H[j] - lo[j++]); if (top > 5.5) for (let k = i; k < j; k++) H[k] = lo[k]; i = j; } // hills worth a tunnel
  const y = H.slice(); for (let i = 1; i < n; i++) y[i] = max(y[i], y[i - 1] - g * (s[i] - s[i - 1])); for (let i = n - 2; i >= 0; i--) y[i] = max(y[i], y[i + 1] - g * (s[i + 1] - s[i]));
  for (let i = 0; i < n; i++) y[i] = min(y0 + g * s[i], y1 + g * (L - s[i]), max(y0 - g * s[i], y1 - g * (L - s[i]), y[i])); y[0] = y0; y[n - 1] = y1;
  for (let p = 0; p < 6; p++) for (let i = 1; i < n - 1; i++) y[i] = y[i] * .5 + (y[i - 1] + y[i + 1]) * .25; // no corners in it
  return { y, len: L, why: '' };
}
export function carve(y, ground) {
  const n = y.length, k = y.map((v, i) => ground[i] > v - .12 ? 2 : v - ground[i] > 2 ? 1 : 0);
  for (let i = 0; i < n;) { if (k[i] !== 2) { i++; continue; } let j = i, deep = 0; while (j < n && k[j] === 2) deep = max(deep, ground[j] - y[j++]); if (deep < .5) for (let q = i; q < j; q++) k[q] = 0; i = j; } // a pebble is not a hill
  for (let i = 0; i < n; i++) if (k[i] === 2) { let j = i + 1; while (j < n && k[j] !== 2) j++; if (j < n && j - i > 1 && j - i < 8) for (let q = i; q < j; q++) k[q] = 2; } // daylight for less than a wagon is not worth stopping the roof for
  return k;
}

// ---- mesh -----------------------------------------------------------------------------------------------
class Mason { // triangles with colour and surface, nothing clever
  constructor() { this.P = []; this.N = []; this.C = []; this.S = []; }
  quad(a, b, c, d, col, m = 0, r = .9, e = 0, w = .2, to) { if (to) { const px = b[0] - a[0], py = b[1] - a[1], pz = b[2] - a[2], qx = d[0] - a[0], qy = d[1] - a[1], qz = d[2] - a[2]; if ((py * qz - pz * qy) * to[0] + (pz * qx - px * qz) * to[1] + (px * qy - py * qx) * to[2] < 0) [b, d] = [d, b]; } /* to = which way it should face */ const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (const p of [a, b, c, a, c, d]) { this.P.push(p[0], p[1], p[2]); this.N.push(nx, ny, nz); this.C.push(col[0], col[1], col[2]); this.S.push(m, r, e, w); } }
  // box along a frame: centre, tangent, side, half sizes along tangent, up, side
  box(c, t, s, hl, hh, hw, col, m, r, e, w, under = false) { const q = (a, b, d) => [c[0] + t[0] * a * hl + s[0] * d * hw, c[1] + t[1] * a * hl + b * hh, c[2] + t[2] * a * hl + s[2] * d * hw], F = (A, B, C, D) => this.quad(A, B, C, D, col, m, r, e, w);
    F(q(-1, 1, -1), q(-1, 1, 1), q(1, 1, 1), q(1, 1, -1)); F(q(-1, -1, 1), q(1, -1, 1), q(1, 1, 1), q(-1, 1, 1)); F(q(1, -1, -1), q(-1, -1, -1), q(-1, 1, -1), q(1, 1, -1)); F(q(1, -1, 1), q(1, -1, -1), q(1, 1, -1), q(1, 1, 1)); F(q(-1, -1, -1), q(-1, -1, 1), q(-1, 1, 1), q(-1, 1, -1)); if (under) F(q(-1, -1, 1), q(-1, -1, -1), q(1, -1, -1), q(1, -1, 1)); }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.S, 4)); g.computeBoundingSphere(); return g; }
}
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const GRAVEL = [hex(0x6f6a62), hex(0x7d766b), hex(0x625e58)], EARTH = hex(0x7a6a55), STEEL = hex(0x9aa2a8), RUST = hex(0x5f3a28), WOOD = [hex(0x4a3c30), hex(0x54463a), hex(0x413429)], CONC = hex(0xa39f96), DARK = hex(0x5a5853), GIRDER = hex(0x8f3f22), LAMP = hex(0xffc98a), PAINT = hex(0xd8552a);
export function frames(p) { return p.map((q, i) => { const a = p[max(0, i - 1)], b = p[min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = hypot(dx, dy, dz) || 1, f = hypot(dx, dz) || 1; return { t: [dx / l, dy / l, dz / l], s: [-dz / f, 0, dx / f] }; }); }
// Inside of the tube, going round from the left wall foot over the roof to the right one.
const RING = [[-TUBE, -.3], [-TUBE, 3.3], [-1.75, 4.55], [-.65, ROOF], [.65, ROOF], [1.75, 4.55], [TUBE, 3.3], [TUBE, -.3]], SHELL = RING.map(([a, b]) => [a * 1.17, b > 0 ? b + .42 : b - .2]);
export function buildSegment({ p, g, k, station }) {
  const M = new Mason(), Z = new Mason(), n = p.length, F = frames(p), at = (i, side, up) => [p[i][0] + F[i].s[0] * side, p[i][1] + up, p[i][2] + F[i].s[2] * side]; let run = 0;
  for (let i = 0; i < n - 1; i++) {
    const j = i + 1, l = hypot(p[j][0] - p[i][0], p[j][2] - p[i][2]), br = k[i] === 1 && k[j] === 1, tu = k[i] === 2 || k[j] === 2, col = GRAVEL[(floor(p[i][0]) * 7 + floor(p[i][2]) * 13 & 3) % 3];
    // ballast: a flat top and shoulders that reach the ground whatever it does
    const S = F[i].s, up = [0, 1, 0], T_ = F[i].t;
    if (br) {
      M.quad(at(i, 1.45, -.02), at(i, -1.45, -.02), at(j, -1.45, -.02), at(j, 1.45, -.02), col, 0, 1, 0, 0, up);
      for (const s of [-1, 1]) { const out = [S[0] * s, 0, S[2] * s], inn = [-S[0] * s, 0, -S[2] * s], strip = (u0, y0, u1, y1, to, c = CONC, w = .3) => M.quad(at(i, s * u0, y0), at(j, s * u0, y0), at(j, s * u1, y1), at(i, s * u1, y1), c, 0, .9, 0, w, to); strip(1.62, .16, 1.62, -.42, out); strip(1.45, .16, 1.45, -.05, inn); strip(1.62, .16, 1.45, .16, up); }
      M.quad(at(i, -1.62, -.42), at(i, 1.62, -.42), at(j, 1.62, -.42), at(j, -1.62, -.42), DARK, 0, .95, 0, 0, [0, -1, 0]); for (const s of [-.9, .9]) { const a = at(i, s, -.75), b = at(j, s, -.75), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; M.box(c, T_, S, l / 2 + .02, .34, .13, GIRDER, .4, .6, 0, .5, true); }
    } else if (!station) {
      const foot = (q, s) => { const d = k[q] === 2 ? .2 : max(.12, min(2.6, p[q][1] - g[q] + .12)); return at(q, s * (WIDE + d * 1.25), -d); }, low = p[i][1] - g[i] > .9 ? EARTH : col; M.quad(at(i, WIDE, -.02), at(i, -WIDE, -.02), at(j, -WIDE, -.02), at(j, WIDE, -.02), col, 0, 1, 0, 0, up);
      for (const s of [-1, 1]) M.quad(foot(i, s), at(i, s * WIDE, -.02), at(j, s * WIDE, -.02), foot(j, s), low, 0, 1, 0, 0, up);
    }
    // rails
    for (const s of [-.72, .72]) { const a = .04, h = .2, o = .08; M.quad(at(i, s + a, h), at(i, s - a, h), at(j, s - a, h), at(j, s + a, h), STEEL, .95, .2, 0, .5, up); for (const e of [-1, 1]) M.quad(at(i, s + a * e, o), at(i, s + a * e, h), at(j, s + a * e, h), at(j, s + a * e, o), RUST, .5, .75, 0, .1, [S[0] * e, 0, S[2] * e]); }
    // sleepers at their own spacing
    while (run < l) { const f = run / l, c = [p[i][0] + (p[j][0] - p[i][0]) * f, p[i][1] + (p[j][1] - p[i][1]) * f + .03, p[i][2] + (p[j][2] - p[i][2]) * f]; Z.box(c, F[i].t, F[i].s, .125, .07, 1.24, WOOD[(i * 3 + round(run * 7)) % 3], 0, .95, 0, .3); run += .64; } run -= l;
    if (tu) for (let q = 0; q < 7; q++) { const A = RING[q], B = RING[q + 1], C = SHELL[q], D = SHELL[q + 1], wall = q === 0 || q === 6, mu = (A[0] + B[0]) / 2, mv = (A[1] + B[1]) / 2 - 2.4, away = [S[0] * mu, mv, S[2] * mu], back = [-away[0], -mv, -away[2]]; M.quad(at(i, A[0], A[1]), at(j, A[0], A[1]), at(j, B[0], B[1]), at(i, B[0], B[1]), wall ? CONC : DARK, 0, .95, 0, .1, back); M.quad(at(i, C[0], C[1]), at(i, D[0], D[1]), at(j, D[0], D[1]), at(j, C[0], C[1]), CONC, 0, .95, 0, .3, away); }
  }
  // piers, lamps and mouths
  for (let i = 0, since = 9; i < n; i++) {
    if (k[i] === 1 && (i === 0 || i === n - 1 || k[i - 1] !== 1 || k[i + 1] !== 1 || ++since >= 8)) { since = 0; const h = p[i][1] - g[i]; M.box(at(i, 0, -1.25), F[i].t, F[i].s, .3, .2, 1.7, CONC, 0, .9, 0, .4, true); const lean = min(.9, h * .07); for (const s of [-1, 1]) { const a = at(i, s * 1.1, -1.4), b = at(i, s * (1.1 + lean), -h - .8), hy = (a[1] - b[1]) / 2, w = .22, T = F[i].t, S = F[i].s, c = (q, u, v) => [q[0] + T[0] * u * w + S[0] * v * w, q[1], q[2] + T[2] * u * w + S[2] * v * w]; if (hy < .2) continue; for (const [u, v, u2, v2] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) { const n = [T[0] * (u + u2) + S[0] * (v + v2), 0, T[2] * (u + u2) + S[2] * (v + v2)]; M.quad(c(b, u, v), c(b, u2, v2), c(a, u2, v2), c(a, u, v), GIRDER, .4, .65, 0, .5, n); } }
      for (let y = -2.6; y > -h + 1; y -= 3.2) M.box(at(i, 0, y), F[i].t, F[i].s, .09, .09, 1.1 + lean * (-y / h), GIRDER, .4, .65, 0, .5, true); }
    if (k[i] === 2) { if (i % 8 === 4) M.box(at(i, -1.55, 4.4), F[i].t, F[i].s, .3, .05, .1, LAMP, 0, .5, 3.2, 0, true);
      for (const d of [-1, 1]) { const o = k[i + d]; if (o === 2 || o === undefined) continue; const e = i + d, T = F[e].t, big = RING.map(([a, b]) => [a * 1.42, b > 0 ? b + .95 : b - .5]), off = (q, a, b, f) => { const v = at(q, a, b); return [v[0] + T[0] * f * d, v[1] + T[1] * f * d, v[2] + T[2] * f * d]; }; // the mouth: a concrete collar with a painted rim
        const face = [T[0] * d, 0, T[2] * d], S = F[e].s; for (let q = 0; q < 7; q++) { const A = RING[q], B = RING[q + 1], C = big[q], D = big[q + 1], mu = (A[0] + B[0]) / 2, mv = (A[1] + B[1]) / 2 - 2.4, away = [S[0] * mu, mv, S[2] * mu]; M.quad(off(e, A[0], A[1], .1), off(e, C[0], C[1], .1), off(e, D[0], D[1], .1), off(e, B[0], B[1], .1), CONC, 0, .9, 0, .5, face); M.quad(off(e, C[0], C[1], .1), off(e, C[0], C[1], -1.3), off(e, D[0], D[1], -1.3), off(e, D[0], D[1], .1), CONC, 0, .9, 0, .5, away); M.quad(off(e, A[0], A[1], .1), off(e, A[0], A[1], -1.6), off(e, B[0], B[1], -1.6), off(e, B[0], B[1], .1), CONC, 0, .9, 0, .3, [-away[0], -mv, -away[2]]); if (q && q < 6) M.quad(off(e, A[0] * 1.02, A[1] + .05, .13), off(e, A[0] * 1.09, A[1] + .22, .13), off(e, B[0] * 1.09, B[1] + .22, .13), off(e, B[0] * 1.02, B[1] + .05, .13), PAINT, 0, .7, 0, .3, face); } } }
  }
  return { base: M.done(), sleepers: Z.done() };
}
