// Modelling helpers for things seen from 30 cm away: a Kit that is authored in millimetres, tags every
// part with a bone, and can bake itself into one skinned mesh (one draw call, moving parts included).
//
// Author space: x right, y up, z FORWARD (toward the muzzle), millimetres, origin at the grip.
// Output space: metres, muzzle toward −Z.
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';

const PI = Math.PI, ALONG = [PI / 2, 0, 0], SIDE = [0, 0, PI / 2];
const plain = (() => { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(36) }; })();

// Extrude an outline with chamfered (n=1) or rounded (n>1) rims. Loops are [[u,v],...]; put(u,v,w) maps to xyz.
function extrude(outer, holes, depth, b, n, put, soft) {
  const pos = [], nor = [], wear = [], half = depth / 2, area = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  const V = (p, q) => { const o = put(...p), m = put(...q); pos.push(...o); nor.push(...m); };
  const tri = (a, b2, c, na, nb, nc, wr) => { // winding follows the normals
    const A = put(...a), B = put(...b2), C = put(...c), N = put(na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const k = (uy * vz - uz * vy) * N[0] + (uz * vx - ux * vz) * N[1] + (ux * vy - uy * vx) * N[2];
    V(a, na); if (k >= 0) { V(b2, nb); V(c, nc); } else { V(c, nc); V(b2, nb); } wear.push(wr, wr, wr);
  };
  const loops = [outer, ...holes].map((l, i) => (area(l) > 0) === (i === 0) ? l : [...l].reverse()), rings = [];
  for (const l of loops) {
    const L = l.length, en = l.map((p, i) => { const q = l[(i + 1) % L], dx = q[0] - p[0], dy = q[1] - p[1], k = Math.hypot(dx, dy) || 1; return [dy / k, -dx / k]; });
    const at = l.map((p, i) => { const a = en[(i + L - 1) % L], c = en[i], d = Math.max(.35, 1 + a[0] * c[0] + a[1] * c[1]); return [(a[0] + c[0]) / d, (a[1] + c[1]) / d]; });
    const vn = l.map((p, i) => { const a = en[(i + L - 1) % L], c = en[i]; return a[0] * c[0] + a[1] * c[1] > soft ? (k => [(a[0] + c[0]) / k, (a[1] + c[1]) / k])(Math.hypot(a[0] + c[0], a[1] + c[1])) : null; });
    const ring = k => { const t = n ? k / n * PI / 2 : 0, ins = b * (1 - Math.cos(t)), w = half - b + b * Math.sin(t); return { t, w, p: l.map((p, i) => [p[0] - at[i][0] * ins, p[1] - at[i][1] * ins]) }; };
    const R = []; for (let k = 0; k <= (b > 0 ? n : 0); k++) R.push(ring(k)); rings.push(R);
    for (let i = 0; i < L; i++) {
      const j = (i + 1) % L, e = en[i], ni = vn[i] ?? e, nj = vn[j] ?? e, P = R[0].p, w0 = R[0].w;
      tri([...P[i], -w0], [...P[j], -w0], [...P[j], w0], [...ni, 0], [...nj, 0], [...nj, 0], 0); tri([...P[i], -w0], [...P[j], w0], [...P[i], w0], [...ni, 0], [...nj, 0], [...ni, 0], 0);
      for (let k = 0; k < R.length - 1; k++) for (const s of [1, -1]) {
        const a = R[k], c = R[k + 1], ta = n > 1 ? a.t : PI / 4, tc = n > 1 ? c.t : PI / 4, N = (m, t) => [m[0] * Math.cos(t), m[1] * Math.cos(t), s * Math.sin(t)], wr = n > 1 ? .5 : 1;
        tri([...a.p[i], s * a.w], [...a.p[j], s * a.w], [...c.p[j], s * c.w], N(ni, ta), N(nj, ta), N(nj, tc), wr); tri([...a.p[i], s * a.w], [...c.p[j], s * c.w], [...c.p[i], s * c.w], N(ni, ta), N(nj, tc), N(ni, tc), wr);
      }
    }
  }
  const top = rings.map(R => R.at(-1).p.map(p => new THREE.Vector2(p[0], p[1]))), flat = top.flat(), w = rings[0].at(-1).w;
  for (const f of THREE.ShapeUtils.triangulateShape(top[0], top.slice(1))) for (const s of [1, -1]) { const q = f.map(i => [flat[i].x, flat[i].y, s * w]), m = [0, 0, s]; tri(q[0], q[1], q[2], m, m, m, 0); }
  return { pos, nor, wear };
}

// Single-stroke lettering, 4×6 grid. Enough for model names and markings.
const FONT = { A: '00-26-40,12-32', B: '00-06-36-45-34-43-41-30-00,03-33', C: '45-36-16-05-01-10-30-41', D: '00-06-26-44-42-20-00', E: '46-06-00-40,03-33', F: '46-06-00,03-33', G: '45-36-16-05-01-10-30-41-43-23', H: '00-06,40-46,03-43', I: '20-26', K: '00-06,03-46,13-40', L: '06-00-40', M: '00-06-23-46-40', N: '00-06-40-46', O: '10-01-05-16-36-45-41-30-10', P: '00-06-36-45-44-33-03', R: '00-06-36-45-44-33-03,23-40', S: '45-36-16-05-04-13-33-42-41-30-10-01', T: '06-46,26-20', U: '06-01-10-30-41-46', V: '06-20-46', W: '06-10-23-30-46', X: '00-46,06-40', Y: '06-23-46,23-20', Z: '06-46-00-40',
  0: '10-01-05-16-36-45-41-30-10,11-35', 1: '05-26-20', 2: '05-16-36-45-44-00-40', 3: '06-46-23-33-42-41-30-10-01', 4: '30-36-02-42', 5: '46-06-03-33-42-41-30-00', 6: '36-16-05-01-10-30-41-42-33-03', 7: '06-46-10', 8: '13-04-05-16-36-45-44-33-13-02-01-10-30-41-42-33', 9: '10-30-41-45-36-16-05-04-13-43', '-': '13-33', '.': '10-20', '/': '00-46', '>': '15-43-11', '|': '20-26' };

export const arcPts = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
export const slot = (z0, z1, y0, y1, n = 4) => { const r = (y1 - y0) / 2, y = (y0 + y1) / 2; return [...arcPts(z1 - r, y, r, -90, 90, n), ...arcPts(z0 + r, y, r, 90, 270, n)]; };
export const rrect = (w, h, r, cx = 0, cy = 0, n = 3) => [...arcPts(cx + w / 2 - r, cy - h / 2 + r, r, -90, 0, n), ...arcPts(cx + w / 2 - r, cy + h / 2 - r, r, 0, 90, n), ...arcPts(cx - w / 2 + r, cy + h / 2 - r, r, 90, 180, n), ...arcPts(cx - w / 2 + r, cy - h / 2 + r, r, 180, 270, n)];

// Open Catmull-Rom through points, n samples per span: for outlines that a hand has worn smooth.
export function smooth(pts, n = 4) {
  const o = [], P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) { const t = j / n, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); o.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); }
  o.push(pts.at(-1)); return o;
}
export const circle = (r, n = 20, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * PI; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
// Round outline with n teeth or flutes cut `d` deep.
export const toothed = (r, n, d, cx = 0, cy = 0, w = .5) => Array.from({ length: n * 4 }, (_, i) => { const q = i % 4, a = ((i - q) / 4 + [0, w * .5, .5, .5 + w * .5][q]) / n * 2 * PI, k = q < 2 ? r : r - d; return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; });

export class GunKit extends Kit {
  // lite: drop engraving and screws, for guns seen in someone else's hands
  constructor({ lite = false, flip = true } = {}) { super(); this.lite = lite; this.flip = flip; this.push([0, 0, 0], [0, 0, 0], flip ? [.001, .001, -.001] : .001); this.cur = 'body'; this.bones = new Map([['body', { at: [0, 0, 0], parent: null }]]); }
  // Following parts belong to this moving part. at = its pivot in author space.
  bone(name, at = [0, 0, 0], parent = 'body') { if (!this.bones.has(name)) this.bones.set(name, { at, parent }); this.cur = name; return this; }
  add(raw, o) { super.add(raw, o); this.parts.at(-1).bone = this.cur; return this; }
  box(w, h, d, o = {}) { return super.box(w, h, d, { ...o, b: o.b ?? Math.min(1.4, Math.min(w, h, d) * .16) }); }
  chip(w, h, d, o = {}) { return this.add(plain, { w: 0, ...o, scale: [w, h, d] }); }                       // 12 triangles
  // Rounded bar of rounded-rectangle section along the barrel.
  bar(w, h, z0, z1, x, y, r = 3, o = {}) { return this.sec(rrect(w, h, Math.min(r, w * .49, h * .49), x, y, o.rn ?? 3), z0, z1, { b: Math.min(1.4, r * .6), n: 2, ...o }); }
  // Side profile [[z,y],...] extruded across x. o.b chamfer, o.n rounding steps, o.holes, o.x offset.
  prof(pts, width, o = {}) { return this.add(extrude(pts, o.holes ?? [], width, o.b ?? 1, o.n ?? 1, (u, v, w) => [w, v, u], o.soft ?? .8), { ...o, at: o.at ?? [o.x ?? 0, 0, 0] }); }
  // Cross-section [[x,y],...] extruded along the barrel from z0 to z1.
  sec(pts, z0, z1, o = {}) { return this.add(extrude(pts, o.holes ?? [], z1 - z0, o.b ?? 1, o.n ?? 1, (u, v, w) => [u, v, w], o.soft ?? .8), { ...o, at: [o.x ?? 0, o.y ?? 0, (z0 + z1) / 2] }); }
  // Plan view [[x,z],...] extruded vertically around height y.
  plan(pts, h, y, o = {}) { return this.add(extrude(pts, o.holes ?? [], h, o.b ?? 1, o.n ?? 1, (u, v, w) => [u, w, v], o.soft ?? .8), { ...o, at: [o.x ?? 0, y, o.z ?? 0] }); }
  // Round bar along the barrel, r0 at z0 (rear) to r1 at z1 (front).
  rod(r0, r1, z0, z1, x, y, o = {}) { return this.cyl(r1, r0, z1 - z0, { seg: 18, b: Math.min(1, r0 * .15, r1 * .15), ...o, at: [x, y, (z0 + z1) / 2], rot: ALONG }); }
  // Lathe around the barrel axis: [[radius, z],...].
  turn(pts, x, y, o = {}) { return this.lathe(pts, { seg: 20, ...o, at: [x, y, o.z ?? 0], rot: ALONG }); }
  pipe(ri, ro, z0, z1, x, y, o = {}) { const b = Math.min(.8, (ro - ri) * .3); return this.turn([[ri, z0], [ro - b, z0], [ro, z0 + b], [ro, z1 - b], [ro - b, z1], [ri, z1], [ri, z0]], x, y, o); }
  // Pin or knob across x.
  pin(r, w, x, y, z, o = {}) { return this.cyl(r, r, w, { seg: 14, b: Math.min(.7, r * .2), ...o, at: [x, y, z], rot: SIDE }); }
  // Socket-head screw. side: 'l' 'r' 'u' 'd' 'b'(ack) 'f'(ront)
  screw(x, y, z, r = 3, side = 'l', o = {}) {
    if (this.lite) return this; const rot = { l: [0, 0, PI / 2], r: [0, 0, -PI / 2], u: [0, 0, 0], d: [PI, 0, 0], b: [-PI / 2, 0, 0], f: [PI / 2, 0, 0] }[side], h = r * .5;
    return this.lathe([[r, -h], [r, h * .5], [r * .78, h], [r * .55, h], [r * .5, -h * .2], [0, -h * .2]], { seg: 10, c: 0x2c2d2f, m: .8, r: .42, w: .5, ...o, at: [x, y, z], rot });
  }
  // Raised accessory rail along z.
  rail(z0, z1, y, o = {}) {
    const c = { c: 0x26272a, m: .45, r: .46, w: .34, ...o }, p = [[-7.8, 0], [7.8, 0], [10.6, 3.4], [10.6, 4.6], [8.4, 6.6], [-8.4, 6.6], [-10.6, 4.6], [-10.6, 3.4]], x = o.x ?? 0;
    this.box(15.6, 3.6, z1 - z0, { ...c, at: [x, y + 1.6, (z0 + z1) / 2] });
    const pitch = this.lite ? 16 : 10; for (let z = z0 + 3; z < z1 - 2; z += pitch) this.sec(p, z - 2.6, z + 2.6, { ...c, b: .45, x, y: y - .4 }); return this;
  }
  // Engraved or printed line: a hair-thin dark strip proud of the surface.
  line(w, h, d, at, o = {}) { return this.lite ? this : this.chip(w, h, d, { c: 0x0a0b0c, r: .9, at, ...o }); }
  // Lettering on a side ('l','r') or on top ('u'), h = cap height.
  text(str, x, y, z, h, side = 'l', o = {}) {
    if (this.lite) return this; const s = h / 6, t = Math.max(.22, h * .11), dir = (side === 'l' ? -1 : 1) * (this.flip ? 1 : -1); let pen = 0;
    for (const ch of str) {
      if (ch === ' ') { pen += 3.4; continue; } const g = FONT[ch]; if (!g) { pen += 3; continue; }
      for (const poly of g.split(',')) { const q = poly.split('-').map(p => [+p[0], +p[1]]); for (let i = 0; i < q.length - 1; i++) {
        const [ax, ay] = q[i], [bx, by] = q[i + 1], l = Math.hypot(bx - ax, by - ay) * s + t, a = Math.atan2(by - ay, bx - ax), mx = (pen + (ax + bx) / 2) * s, my = (ay + by) / 2 * s;
        if (side === 'u') this.chip(l, .3, t, { c: 0x77756f, r: .8, ...o, at: [x + mx, y, z + my], rot: [0, -a, 0] });
        else this.chip(.3, t, l, { c: 0x77756f, r: .8, ...o, at: [x, y + my, z + dir * mx], rot: [-a * dir, 0, 0] });
      } }
      pen += ch === '.' || ch === 'I' || ch === '1' ? 3.6 : 5.6;
    }
    return this;
  }
  // One merged, unskinned geometry in the bind pose.
  merged() { const g = this.geometry(), s = g.attributes.aSurf.array; for (let i = 2; i < s.length; i += 4) if (s[i] < 0) s[i] = 0; return g; }
  // SkinnedMesh with one bone per moving part. mesh.userData.bones[name].
  // Which vertices belong to a moving part, as [from, to].
  range(name) { const out = []; let i = 0; for (const p of this.parts) { const c = p.raw.pos.length / 3; if (p.bone === name) out.push([i, i + c]); i += c; } return out; }
  skinned(material) {
    const g = this.geometry(), names = [...this.bones.keys()], n = g.attributes.position.count, I = new Uint16Array(n * 4), W = new Float32Array(n * 4); let i = 0;
    for (const p of this.parts) {
      const c = p.raw.pos.length / 3, b = names.indexOf(p.bone), flip = p.m.determinant() < 0;
      for (let j = 0; j < c; j++) {
        const k = (i + (flip ? j - j % 3 + (2 - j % 3) : j)) * 4;
        if (p.raw.skin) for (let q = 0; q < 2; q++) { I[k + q] = p.raw.skin[j * 4 + q]; W[k + q] = p.raw.skin[j * 4 + 2 + q]; } else { I[k] = b; W[k] = 1; }
      }
      i += c;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
    const mesh = new THREE.SkinnedMesh(g, material), bones = {}, list = [], v = new THREE.Vector3(), root = this.base;
    for (const nm of names) { const d = this.bones.get(nm), b = new THREE.Bone(); b.name = nm; b.position.copy(v.set(...d.at).applyMatrix4(root)); if (d.parent) { b.position.sub(v.set(...this.bones.get(d.parent).at).applyMatrix4(root)); bones[d.parent].add(b); } else mesh.add(b); b.userData.rest = b.position.clone(); bones[nm] = b; list.push(b); }
    mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.frustumCulled = false; mesh.userData.bones = bones; return mesh;
  }
}

// Voxel shell of a geometry as a mipmapped 3D texture; the gun shader cone-traces it for contact shading.
const VOX = .004;
// skip = [[from, to]] in vertices: parts that swing away from the rest (a feed cover) and would leave their shadow behind.
export function occupancy(geo, skip = []) {
  const P = geo.attributes.position.array; geo.computeBoundingBox(); const bb = geo.boundingBox, pad = .024, min = bb.min.clone().subScalar(pad), size = bb.max.clone().addScalar(pad).sub(min);
  const nx = Math.min(256, Math.ceil(size.x / VOX / 8) * 8), ny = Math.min(256, Math.ceil(size.y / VOX / 8) * 8), nz = Math.min(384, Math.ceil(size.z / VOX / 8) * 8), d = new Uint8Array(nx * ny * nz); size.set(nx * VOX, ny * VOX, nz * VOX);
  for (let i = 0; i < P.length; i += 9) {
    if (skip.some(([a, b]) => i >= a * 3 && i < b * 3)) continue; const ax = P[i], ay = P[i + 1], az = P[i + 2], ux = P[i + 3] - ax, uy = P[i + 4] - ay, uz = P[i + 5] - az, vx = P[i + 6] - ax, vy = P[i + 7] - ay, vz = P[i + 8] - az;
    const s = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / (VOX * .7)));
    for (let a = 0; a <= s; a++) for (let b = 0; b <= s - a; b++) { const p = a / s, q = b / s, x = (ax + ux * p + vx * q - min.x) / VOX | 0, y = (ay + uy * p + vy * q - min.y) / VOX | 0, z = (az + uz * p + vz * q - min.z) / VOX | 0; if (x < nx && y < ny && z < nz) d[x + nx * (y + ny * z)] = 255; }
  }
  const t = new THREE.Data3DTexture(d, nx, ny, nz); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return { tex: t, min, size };
}

/* hullMaterial for the gun scene: adds contact shading from a voxel volume, barrel heat glow
   (parts authored with a negative e) and optional cloth weave. Uniforms are in material.userData. */
export function gunMaterial({ occ = null, arms = false, ...o } = {}) {
  const mt = hullMaterial({ scale: 5, grime: .16, unique: true, wearColor: 0x8d8f90, ...o }), base = mt.onBeforeCompile, u = mt.userData;
  Object.assign(u, { uOcc: { value: occ?.tex ?? null }, uOccMin: { value: occ?.min ?? new THREE.Vector3() }, uOccSize: { value: occ?.size ?? new THREE.Vector3(1, 1, 1) }, uHeat: { value: 0 }, uLid: { value: new THREE.Vector2(-1, 0) }, uToGun: { value: new THREE.Matrix4() }, uDust: { value: new THREE.Color(0x6a6154) } });
  const swap = (sh, a, b) => { if (!sh.fragmentShader.includes(a)) console.warn('[gun material] kit.js changed:', a.slice(0, 40)); sh.fragmentShader = sh.fragmentShader.replace(a, b); };
  mt.onBeforeCompile = sh => {
    base(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform mat4 uToGun; uniform vec2 uLid; varying vec3 vGP, vGN; varying float vLid;`).replace('#include <project_vertex>', `#include <project_vertex>
      ${arms ? 'vGP = (uToGun * modelMatrix * vec4(transformed, 1.)).xyz; vGN = mat3(uToGun) * mat3(modelMatrix) * objectNormal;' : 'vGP = position; vGN = normal;'}
      vLid = 0.;
      #ifdef USE_SKINNING
      vLid = uLid.y * step(abs(skinIndex.x - uLid.x), .5); // an open lid is out in the light
      #endif`);
    swap(sh, '#include <common>', `#include <common>
      varying vec3 vGP, vGN; varying float vLid; uniform sampler3D uOcc; uniform vec3 uOccMin, uOccSize, uDust; uniform float uHeat; float gAO, gPoly, gCloth;
      float occAt(vec3 p, float lod) { vec3 q = (p - uOccMin) / uOccSize; vec3 e = step(vec3(0.), q) * step(q, vec3(1.)); return textureLod(uOcc, q, lod).r * e.x * e.y * e.z; }
      float gunAO() { vec3 n = normalize(vGN); float o = 0.;
        o += max(0., occAt(vGP + n * .0055, 0.) - ${arms ? '.05' : '.18'}) * .55; o += max(0., occAt(vGP + n * .011, 1.) - ${arms ? '.0' : '.12'}) * .6; o += max(0., occAt(vGP + n * .022, 2.) - ${arms ? '.0' : '.08'}) * .8; o += max(0., occAt(vGP + n * .042, 3.) - .03) * .9;
        return mix(clamp(1. - o * 1.15, .1, 1.), .92, vLid); }`);
    // a face the sun only just reaches gets no sun at all: that close, its shadow map can only draw noise there
    swap(sh, '#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;)/, '$1 directLight.color *= smoothstep(.03, .3, dot(nonPerturbedNormal, directLight.direction));'));
    // hairline scratches live in the gloss, not in the relief
    swap(sh, 'nf.g * .35 - hWear', 'nf.g * .04 - hWear'); swap(sh, 'smoothstep(.55, .9, nf.g) * .35', 'smoothstep(.86, 1., nf.g) * .10'); swap(sh, 'nz.g * vSurf.w * .5', 'nz.g * vSurf.w * .25'); swap(sh, 'smoothstep(.62, .8, vSurf.w', 'smoothstep(.66, .86, vSurf.w');
    // fine tooth on moulded polymer, twill on cloth, then dust: a film in the recesses and a little on what faces up
    swap(sh, 'hH = (nz.r', `gAO = gunAO(); gPoly = smoothstep(.6, .66, vSurf.y) * step(vSurf.x, .05) * (1. - step(.86, vSurf.y)); gCloth = ${arms ? 'smoothstep(.88, .9, vSurf.y)' : '0.'} * (1. - glowing);
      vec4 fine = tri(vOP * 11. * uScale, on); float dust = clamp((1. - gAO) * .3 * smoothstep(.25, .7, nz.r) + nz.a * nf.b * .04, 0., .2) * (1. - glowing) * (1. - hWear); paint = mix(paint, uDust, dust);
      float ang = atan(vOP.y, vOP.x), tw = sin((vOP.z * 2600. + ang * 58.)) * .5 + .5, rip = max(smoothstep(.93, 1., cos(vOP.z * 1050.)), smoothstep(.93, 1., cos(ang * 42.))); paint *= 1. + gCloth * ((tw - .5) * .16 + rip * .10 + (nz.r - .5) * .22);
      hH = gPoly * (fine.b * .30 + fine.r * .12) + gCloth * (tw * .10 + rip * .07 + nz.r * .2) + (nz.r`);
    swap(sh, 'float roughnessFactor = clamp(mix(vSurf.y + (nz.r - .5) * .35 - nf.g * .12, .34, hWear), .06, 1.);', 'float roughnessFactor = clamp(mix(vSurf.y + (nz.r - .5) * .20 - nf.g * .05 + (1. - gAO) * .16, .36, hWear), .05, 1.);');
    swap(sh, '#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= mix(gAO, gAO * gAO, .6); reflectedLight.directDiffuse *= mix(1., gAO, .45); reflectedLight.directSpecular *= mix(1., gAO, .7);`);
    swap(sh, 'vColor.rgb * vSurf.z * uGlow', 'vColor.rgb * max(0., vSurf.z) * uGlow + (vSurf.z < 0. ? vec3(1., .13, .02) * uHeat * uHeat * -vSurf.z * .5 : vec3(0.))');
  };
  mt.customProgramCacheKey = () => 'gunvm4' + (arms ? 'A' : 'G'); return mt;
}

// Red-dot / holo lens. The mark is drawn by view direction in gun space, like a real collimated sight:
// it sits on the point of aim no matter how the gun sways behind the glass.
export function lensMaterial(kind = 0, color = 0xff3a1c) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    uniforms: { uColor: { value: new THREE.Color(color) }, uKind: { value: kind }, uOn: { value: 1 }, uInv: { value: new THREE.Matrix4() }, uSize: { value: 1 }, uTint: { value: new THREE.Color(0x4a5560) }, uSky: { value: new THREE.Color(0) } },
    vertexShader: `varying vec3 vP; varying vec2 vUv; uniform mat4 uInv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = (uInv * vec4(w.xyz, 0.)).xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    // uInv rotates camera-space directions into gun space; the camera is the origin of the gun scene.
    fragmentShader: `varying vec3 vP; varying vec2 vUv; uniform vec3 uColor, uTint, uSky; uniform float uKind, uOn, uSize;
      float seg(vec2 p, vec2 a, vec2 b, float w) { vec2 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); return 1. - smoothstep(w * .6, w * 1.4, length(q - d * h)); }
      float ring(vec2 p, float r, float w) { return 1. - smoothstep(w * .6, w * 1.4, abs(length(p) - r)); }
      void main() {
        vec2 a = vec2(vP.x, vP.y) / -vP.z * 100. / uSize; float m = 0., g = 0.;
        if (uKind < .5) { m = 1.7 * (1. - smoothstep(.15, .27, length(a))); g = exp(-length(a) * 3.2) * .3; }
        else if (uKind < 1.5) { m = ring(a, 2.6, .07) + 1. - smoothstep(.1, .2, length(a)); m += seg(a, vec2(2.6, 0.), vec2(3.5, 0.), .07) + seg(a, vec2(-2.6, 0.), vec2(-3.5, 0.), .07) + seg(a, vec2(0., -2.6), vec2(0., -3.5), .07); g = exp(-length(a) * 2.) * .12; }
        else if (uKind > 2.5 && uKind < 3.5) { m = seg(a, vec2(0., 0.), vec2(-.5, -.75), .07) + seg(a, vec2(0., 0.), vec2(.5, -.75), .07); for (float i = 1.; i < 4.; i++) m += seg(a, vec2(-.42 + i * .08, -.75 - i * .8), vec2(.42 - i * .08, -.75 - i * .8), .04); m += seg(a, vec2(0., -.8), vec2(0., -3.4), .035); m += (seg(a, vec2(-9., 0.), vec2(-3.4, 0.), .09) + seg(a, vec2(9., 0.), vec2(3.4, 0.), .09)) * .5; }
        else if (uKind > 3.5) { for (float i = -1.; i < 2.; i += 2.) for (float j = -1.; j < 2.; j += 2.) m += seg(a, vec2(i * 5., j * 3.6), vec2(i * 3.6, j * 3.6), .07) + seg(a, vec2(i * 5., j * 3.6), vec2(i * 5., j * 2.4), .07); m += seg(a, vec2(-.8, 0.), vec2(.8, 0.), .05) + seg(a, vec2(0., -.8), vec2(0., .8), .05); }
        else { m = seg(a, vec2(-3., 0.), vec2(-.7, 0.), .06) + seg(a, vec2(.7, 0.), vec2(3., 0.), .06) + seg(a, vec2(0., -.7), vec2(0., -5.), .06) + (1. - smoothstep(.12, .22, length(a)));
          for (float i = 1.; i < 5.; i++) m += seg(a, vec2(-1. + i * .15, -i), vec2(1. - i * .15, -i), .05); m += ring(a, 4.6, .05) * .5; }
        float edge = smoothstep(.62, 1., length(vUv * 2. - 1.)); vec3 c = uColor * (m * 5. + g) * uOn; float al = .05 + edge * .16;
        c += uTint * (.05 + edge * .22 + smoothstep(.5, 0., abs(vUv.x - vUv.y * .5 - .3)) * .06);
        float gz = 1. - abs(normalize(vP).z), re = smoothstep(.03, .26, gz); c += uSky * vec3(.7, .9, 1.1) * re * (.35 + .65 * smoothstep(.2, .95, vUv.y + (vUv.x - .5) * .6)); al += re * .34; // seen from the side, coated glass gives back the sky instead of the dark tube behind it
        gl_FragColor = vec4(c, clamp(al + m * .85 * uOn, 0., 1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
