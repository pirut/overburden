// Gloved contractor arms for the first-person view. One skinned mesh per arm: upper arm, forearm, hand
// and three bones per finger, posed procedurally. Authored in millimetres with −z toward the fingertips.
// Hand space (right hand): fingers −z, thumb side +y, palm facing −x. The left hand is its mirror image.
import * as THREE from 'three';
import { GunKit } from './gunkit.js';

const RAD = Math.PI / 180;
export const FORE = .262, UPPER = .29; // bone lengths in metres
const GLOVE = { c: 0x232425, r: .8, w: 0 }, TIP = { c: 0x191a1b, r: .7, w: 0 }, TAN = { c: 0x65563f, r: .84, w: 0 }, RIB = { c: 0x161718, r: .64, w: 0 }, STITCH = { c: 0x4a463d, r: .8, w: 0 };
const JACKET = { c: 0x47472f, r: .95, w: 0 }, HEM = { c: 0x3c3c28, r: .95, w: 0 }, BASE = { c: 0x26282a, r: .95, w: 0 }, STRAP = { c: 0x1a1b1c, r: .82, w: 0 }, CASE = { c: 0x2a2b2d, r: .38, m: .8, w: .35 };
const FINGERS = { i: { at: [2, 27, -90], len: [45, 27, 23], r: 10.6, fan: 4 }, m: { at: [4, 7, -95], len: [49, 31, 24], r: 11, fan: 1 }, r: { at: [3, -13, -91], len: [45, 29, 23], r: 10.5, fan: -3 }, p: { at: [0, -31, -82], len: [35, 22, 21], r: 9.4, fan: -8 } };
const THUMB = { at: [-8, 25, -26], dir: [-.42, .42, -.8], len: [44, 34, 29], r: 12.6 };

// Tube through rings {c:[x,y,z], a, b, u?, v?, skin:[boneA, boneB, wA, wB]}; closed at both ends when a ring has radius 0.
function loft(rings, seg = 12, sq = 2.3) {
  const pos = [], nor = [], skin = [], n = rings.length, P = [], pt = (g, j) => { const t = j / seg * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), k = Math.pow(Math.abs(c) ** sq + Math.abs(s) ** sq, -1 / sq), u = g.u ?? [1, 0, 0], v = g.v ?? [0, 1, 0], A = g.a * c * k, B = g.b * s * k, w = g.f ? 1 + g.f(t) : 1; return new THREE.Vector3(g.c[0] + (u[0] * A + v[0] * B) * w, g.c[1] + (u[1] * A + v[1] * B) * w, g.c[2] + (u[2] * A + v[2] * B) * w); };
  for (const g of rings) P.push(Array.from({ length: seg }, (_, j) => pt(g, j)));
  const c0 = new THREE.Vector3(), N = P.map((row, i) => row.map((p, j) => { const a = P[Math.max(0, i - 1)][j], b = P[Math.min(n - 1, i + 1)][j], l = row[(j + seg - 1) % seg], r = row[(j + 1) % seg], q = new THREE.Vector3().subVectors(r, l).cross(new THREE.Vector3().subVectors(b, a)); c0.set(...rings[i].c); if (q.lengthSq() < 1e-9) q.copy(b).sub(a).multiplyScalar(i ? 1 : -1); q.normalize(); if (rings[i].a > .01 && q.dot(new THREE.Vector3().subVectors(p, c0)) < 0) q.negate(); return q; }));
  const put = (i, j) => { const p = P[i][j], q = N[i][j], s = rings[i].skin; pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); skin.push(...s); };
  // One winding for the whole tube: decided by majority, so folds and flanges never open holes.
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), tris = []; let vote = 0; const face = (a, b, c) => { e1.subVectors(P[b[0]][b[1]], P[a[0]][a[1]]); e2.subVectors(P[c[0]][c[1]], P[a[0]][a[1]]); e1.cross(e2); if (e1.lengthSq() < 1e-8) return; for (const v of [a, b, c]) vote += Math.sign(e1.dot(N[v[0]][v[1]])); tris.push([a, b, c]); };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; face([i, j], [i + 1, j], [i + 1, k]); face([i, j], [i + 1, k], [i, k]); }
  for (const [a, b, c] of tris) { put(...a); if (vote >= 0) { put(...b); put(...c); } else { put(...c); put(...b); } }
  return { pos, nor, wear: new Float32Array(pos.length / 3), skin };
}

export function buildArm(side, material) { // side +1 right, −1 left
  const k = new GunKit({ flip: false }), s = side, X = p => [p[0] * s, p[1], p[2]];
  k.bones.clear(); k.bone('hand', [0, 0, 0], null).bone('fore', [0, 0, FORE * 1000], null).bone('upper', [0, 0, (FORE + UPPER) * 1000], null);
  const id = n => [...k.bones.keys()].indexOf(n), mix = (a, b, w) => [id(a), id(b), w, 1 - w];

  // fingers: straight in the bind pose, soft bends at the joints, slightly thicker over the knuckles
  for (const f in FINGERS) {
    const F = FINGERS[f], at = X(F.at), b = [f + 1, f + 2, f + 3], [l1, l2, l3] = F.len, z0 = at[2]; k.bone(b[0], at, 'hand').bone(b[1], [at[0], at[1], z0 - l1], b[0]).bone(b[2], [at[0], at[1], z0 - l1 - l2], b[1]);
    const R = F.r, L = l1 + l2 + l3, row = (z, r, sk, flat = 1) => ({ c: [at[0] - s * (1 - flat) * 2, at[1], z0 - z], a: r * flat, b: r * .96, skin: sk });
    k.add(loft([row(-16, R * .9, mix('hand', b[0], 1)), row(-6, R * 1.04, mix('hand', b[0], .8)), row(3, R * 1.1, mix(b[0], 'hand', .7)), row(12, R * 1.02, mix(b[0], b[1], 1)), row(l1 * .55, R * .97, mix(b[0], b[1], 1)), row(l1 - 7, R * 1.0, mix(b[0], b[1], .92)), row(l1, R * 1.03, mix(b[1], b[0], .5)), row(l1 + 7, R * .96, mix(b[1], b[0], .92)), row(l1 + l2 * .55, R * .9, mix(b[1], b[2], 1)), row(l1 + l2 - 5, R * .91, mix(b[1], b[2], .9)), row(l1 + l2, R * .93, mix(b[2], b[1], .5)), row(l1 + l2 + 6, R * .88, mix(b[2], b[1], .92)), row(L - 9, R * .85, mix(b[2], b[1], 1)), row(L - 3.5, R * .7, mix(b[2], b[1], 1)), row(L - .8, R * .4, mix(b[2], b[1], 1)), row(L, 0, mix(b[2], b[1], 1))], 12), GLOVE);
    // low rubber pads on the back, suede inside, a stitched seam down each side
    const pad = (z, x, y, l, o, h = 2.4) => k.sphere(1, { ...o, seg: 8, scale: [h, y, l], at: [at[0] + s * x, at[1], z0 - z] });
    k.bone(b[0]); pad(0, R * .86, 8.4, 12.5, RIB, 4.6); for (let i = 0; i < 3; i++) k.box(1.6, 9.5 - i, 1.8, { ...RIB, b: .6, at: [at[0] + s * (R * .86 + 4.2 - i * i * .22), at[1], z0 - 4 + i * 4.4] }); pad(l1 * .62, R * .82, 6, 9.5, TAN); k.box(1.6, 11, l1 * .5, { ...TAN, b: .7, at: [at[0] - s * R * .9, at[1], z0 - l1 * .55] });
    k.bone(b[1]); pad(l1 + l2 * .5, R * .74, 5.4, l2 * .33, RIB, 2.2); k.box(1.4, 10, l2 * .56, { ...TAN, b: .6, at: [at[0] - s * R * .84, at[1], z0 - l1 - l2 * .5] });
    k.bone(b[2]); pad(l1 + l2 + l3 * .56, -R * .5, R * .62, l3 * .42, TIP, 4.4); if (f === 'i' || f === 'm') pad(l1 + l2 + l3 * .62, R * .44, R * .66, l3 * .36, TIP, 4.8);
    for (const [bn, z, l] of [[b[0], l1 * .56, l1 * .62], [b[1], l1 + l2 * .5, l2 * .6]]) { k.bone(bn); for (const q of [-1, 1]) for (let i = 0; i < 6; i++) k.chip(.5, .5, l / 9, { ...STITCH, at: [at[0] + s * 2.4, at[1] + q * R * .955, z0 - z + (i - 2.5) * l / 6] }); }
  }
  { // thumb
    const T = THUMB, d = new THREE.Vector3(...X(T.dir)).normalize(), at = new THREE.Vector3(...X(T.at)), u = new THREE.Vector3(0, 1, 0).cross(d).normalize(), v = d.clone().cross(u).normalize(), p = t => at.clone().addScaledVector(d, t).toArray(), [l1, l2, l3] = T.len, R = T.r, L = l1 + l2 + l3;
    k.bone('t1', at.toArray(), 'hand').bone('t2', p(l1), 't1').bone('t3', p(l1 + l2), 't2'); const row = (t, r, sk) => ({ c: p(t), a: r, b: r * .95, u: u.toArray(), v: v.toArray(), skin: sk });
    k.add(loft([row(-14, R * .8, mix('hand', 't1', 1)), row(-4, R * 1.2, mix('hand', 't1', .75)), row(8, R * 1.32, mix('t1', 'hand', .7)), row(22, R * 1.2, mix('t1', 'hand', .95)), row(l1 - 8, R * 1.02, mix('t1', 't2', .94)), row(l1, R * 1.03, mix('t2', 't1', .5)), row(l1 + 8, R * .95, mix('t2', 't1', .94)), row(l1 + l2 * .55, R * .9, mix('t2', 't3', 1)), row(l1 + l2 - 6, R * .92, mix('t2', 't3', .92)), row(l1 + l2, R * .95, mix('t3', 't2', .5)), row(l1 + l2 + 7, R * .92, mix('t3', 't2', .93)), row(L - 10, R * .88, mix('t3', 't2', 1)), row(L - 4, R * .7, mix('t3', 't2', 1)), row(L - 1, R * .38, mix('t3', 't2', 1)), row(L, 0, mix('t3', 't2', 1))], 12), GLOVE);
    const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, d)), rot = [e.x, e.y, e.z], off = (t, a, b) => at.clone().addScaledVector(d, t).addScaledVector(u, a).addScaledVector(v, b).toArray();
    k.bone('t2').sphere(1, { ...RIB, seg: 9, scale: [6, 2.2, l2 * .34], at: off(l1 + l2 * .5, 0, R * .8), rot }); for (const q of [-1, 1]) for (let i = 0; i < 6; i++) k.chip(.5, .5, 2.4, { ...STITCH, at: off(l1 + 4 + i * 4.4, q * R * .93, R * .1), rot }); k.bone('t3').sphere(1, { ...TIP, seg: 9, scale: [R * .72, 3.4, l3 * .4], at: off(l1 + l2 + l3 * .6, 0, R * .42), rot }).sphere(1, { ...TIP, seg: 9, scale: [R * .7, 3.6, l3 * .42], at: off(l1 + l2 + l3 * .56, 0, -R * .4), rot });
  }
  // palm, stretch panel over the back of the hand, wrist strap
  k.bone('hand'); const H = mix('hand', 'fore', 1), pr = (z, a, b, x = 0, y = 0, sk = H, f) => ({ c: [x * s, y, z], a, b, f, skin: sk }), back = t => Math.cos(t) * s > .1 ? 0 : -.16; // the panel only surfaces on the outside
  k.add(loft([pr(22, 26, 29.4, 0, 0, mix('fore', 'hand', .75)), pr(12, 25.4, 29.6, 0, 0, mix('fore', 'hand', .55)), pr(2, 24.5, 30, 0, 0, mix('hand', 'fore', .75)), pr(-14, 22, 33, 0, 0), pr(-32, 19.5, 38, 0, 0), pr(-54, 17, 41, 1, -1), pr(-74, 15.5, 41, 2, -2), pr(-88, 13.5, 39, 2.5, -2), pr(-98, 9, 34, 3, -2), pr(-102, 0, 0, 3, -2)], 22, 2.5), GLOVE);
  k.add(loft([pr(-6, 23.4, 30, .8, 0, H, back), pr(-8, 24.6, 30.4, .8, 0, H, back), pr(-30, 21.2, 35.6, .8, 0, H, back), pr(-54, 18.6, 38.4, 1.8, -1, H, back), pr(-72, 17, 38, 2.8, -2, H, back), pr(-79, 15.4, 36, 3, -2, H, back), pr(-80, 13, 34, 3, -2, H, back)], 30, 2.5), TAN);
  k.box(2.6, 44, 48, { ...TAN, b: 1.2, at: [-16.4 * s, -8, -50], rot: [0, -s * .07, 0] }).sphere(1, { ...GLOVE, seg: 9, scale: [7, 13, 24], at: [-14 * s, -22, -42] }); for (let i = 0; i < 4; i++) k.sphere(1, { ...RIB, seg: 10, scale: [2.2, 13 - i * 2, 2.6], at: [(23.4 - i * .5) * s, 1, -26 - i * 7.4], rot: [0, s * .12, 0] });
  k.add(loft([pr(15, 25, 29, 0, 0, mix('fore', 'hand', .62)), pr(14, 28, 32, 0, 0, mix('fore', 'hand', .6)), pr(-4, 26.6, 33.4, 0, 0, mix('hand', 'fore', .88)), pr(-5.4, 24, 31, 0, 0, mix('hand', 'fore', .9))], 24, 2.4), STRAP).box(3.4, 24, 15, { ...TAN, b: 1.4, at: [27.6 * s, 4, 4.6] }).box(2.2, 8, 13, { ...RIB, b: .8, at: [28.6 * s, -9, 4.6] });

  // field jacket: creased cloth gathered into a hemmed, tabbed cuff
  const F = mix('fore', 'hand', 1), ridge = u => Math.pow(1 - Math.abs(Math.sin(u)), 2.6), sl = (z, a, b, f, sk = F) => ({ c: [0, 0, z], a, b, f, skin: sk });
  const crease = (z, q) => t => .055 * ridge(z * .034 + t * .5 + .7 * Math.sin(t + z * .021)) + .05 * ridge(-z * .047 + t * 1.5 + Math.sin(t * 2 + z * .03) * .5 + 1.3) + .035 * ridge(z * .083 + Math.sin(t * 2 - z * .02) * .9 + 2.1) * q - .035;
  k.bone('fore').add(loft([sl(8, 23.6, 26.6), sl(30, 27, 29), sl(60, 30, 32)], 22, 2.1), BASE); // base layer under the cuff
  k.add(loft([sl(37, 28, 30), sl(36, 34.4, 36.6), sl(37.4, 36.2, 38.4), sl(60, 36.8, 39), sl(62.4, 36.4, 38.6), sl(63, 33, 35)], 30, 2.1), HEM); for (const z of [41, 57.6]) k.add(loft([sl(z - .5, 36.4, 38.6), sl(z - .3, 37.1, 39.3), sl(z + .3, 37.1, 39.3), sl(z + .5, 36.4, 38.6)], 30, 2.1), { ...HEM, c: 0x2c2c1d });
  k.box(3, 30, 17, { ...HEM, c: 0x414029, b: 1.2, at: [37 * s, -4, 49] }).cyl(4.6, 4.6, 2.4, { c: 0x2a2920, r: .6, w: 0, seg: 16, at: [38.8 * s, -13, 49], rot: [0, 0, Math.PI / 2] });
  const rows = []; for (let i = 0; i <= 38; i++) { const q = i / 38, z = 59 + q * 226, puff = Math.min(1, q * 9), r = 34 + puff * 6.6 + q * 13, w = z > 246 ? (z - 246) / 40 * .5 : 0; rows.push(sl(z, r, r * 1.03, crease(z, 1.4 - q), mix('fore', 'upper', 1 - w))); }
  k.add(loft(rows, 34, 2.05), JACKET);
  if (s < 0) { // field watch, turned toward the thumb where the wearer can read it
    k.add(loft([sl(16, 25, 28), sl(16.6, 27.6, 30.4), sl(33.4, 27.8, 30.6), sl(34, 25, 28)], 26, 2.2), { ...STRAP, c: 0x3a3a30 }); k.push([0, 0, 25], [0, 0, -34 * RAD]).push([-29.4, 0, 0], [0, 0, Math.PI / 2]);
    k.lathe([[0, -3], [18, -3], [19.4, -1.4], [19.4, 4.4], [18.4, 6.4], [16.6, 7.4], [15.6, 7.4], [15.2, 6.2], [0, 6.2]], { ...CASE, seg: 36 }).lathe([[0, 6.5], [15, 6.5]], { c: 0x0c0d0e, r: .22, w: 0, seg: 30 }); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; k.chip(.8, .5, i % 6 ? 1.4 : 3, { ...CASE, w: .6, at: [Math.sin(a) * 17.6, 7.4, Math.cos(a) * 17.6], rot: [0, a, 0] }); }
    const LUME = { c: 0xb9bfa6, r: .6, w: 0 }; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.chip(i % 3 ? .8 : 1.5, .3, i % 3 ? 2 : 3, { ...LUME, at: [Math.sin(a) * 12.4, 6.8, Math.cos(a) * 12.4], rot: [0, a, 0] }); } for (const [a, l, w] of [[.9, 7, 1.5], [3.9, 10.4, 1.1]]) k.chip(w, .3, l, { ...LUME, at: [Math.sin(a) * l * .5, 7, Math.cos(a) * l * .5], rot: [0, a, 0] }); k.cyl(1.4, 1.4, .8, { ...CASE, seg: 12, at: [0, 7.1, 0] }).cyl(2.4, 2.4, 3.6, { ...CASE, seg: 12, at: [0, 1.6, 20.6], rot: [Math.PI / 2, 0, 0] }); for (const q of [-1, 1]) k.box(4, 4.4, 5, { ...CASE, b: 1.2, at: [q * 18.4, -1, 8] }).box(4, 4.4, 5, { ...CASE, b: 1.2, at: [q * 18.4, -1, -8] }); k.pop().pop();
  }
  const up = []; for (let i = 0; i <= 15; i++) { const q = i / 15, z = 262 + q * 300; up.push(sl(z, 53 + q * 12, 55 + q * 12, crease(z + 90, 1), mix('upper', 'fore', i < 5 ? .5 + i * .1 : 1))); }
  k.bone('upper').add(loft(up, 24, 2.05), JACKET);
  const mesh = k.skinned(material); mesh.userData.side = s; return mesh;
}

// Finger poses in degrees. i m r p: knuckle, middle, tip flexion. t: three [x,y,z] joints of the thumb (mirrored for the left hand).
export const POSES = {
  grip: { i: [16, 40, 30], m: [42, 82, 46], r: [44, 82, 46], p: [46, 80, 44], t: [[-14, 24, 0], [-8, -26, 0], [-4, -16, 0]] },
  pull: { i: [18, 54, 36], m: [43, 83, 46], r: [45, 83, 46], p: [47, 81, 44], t: [[-14, 24, 0], [-8, -26, 0], [-4, -18, 0]] },
  clamp: { i: [34, 44, 26], m: [40, 50, 30], r: [44, 52, 32], p: [46, 54, 34], t: [[6, 4, 0], [-4, 12, 0], [-2, 14, 0]] },
  post: { i: [46, 74, 40], m: [50, 78, 42], r: [52, 78, 42], p: [54, 76, 40], t: [[-12, 26, 0], [-14, 30, 0], [-8, 24, 0]] },
  wrap: { i: [30, 62, 36], m: [34, 66, 40], r: [38, 66, 40], p: [42, 64, 38], t: [[-10, 8, 0], [-6, 4, 0], [-2, 6, 0]] },
  mag: { i: [34, 58, 30], m: [40, 60, 34], r: [44, 60, 34], p: [48, 60, 34], t: [[-4, 14, 0], [-6, 16, 0], [-4, 14, 0]] },
  pinch: { i: [44, 66, 34], m: [52, 74, 40], r: [58, 80, 42], p: [62, 82, 42], t: [[-16, 34, 0], [-10, 26, 0], [-6, 22, 0]] },
  open: { i: [8, 14, 8], m: [10, 16, 10], r: [14, 18, 12], p: [18, 22, 14], t: [[4, -8, 0], [0, 4, 0], [0, 6, 0]] },
  fist: { i: [70, 92, 50], m: [72, 94, 52], r: [74, 94, 52], p: [76, 92, 50], t: [[-36, 30, 0], [-22, 46, 0], [-8, 42, 0]] },
  ball: { i: [28, 44, 26], m: [32, 48, 30], r: [36, 48, 30], p: [40, 48, 30], t: [[-2, 24, 0], [-6, 26, 0], [-4, 22, 0]] },
};
const FK = ['i', 'm', 'r', 'p'];
// Writes a blend of pose a→b into the finger bones.
export function applyPose(mesh, a, b = a, k = 0) {
  const B = mesh.userData.bones, s = mesh.userData.side, mixv = (x, y) => (x + (y - x) * k) * RAD;
  for (const f of FK) { const A = a[f], Q = b[f], b1 = B[f + 1]; b1.rotation.set(FINGERS[f].fan * RAD * .7, s * mixv(A[0], Q[0]), 0); B[f + 2].rotation.y = s * mixv(A[1], Q[1]); B[f + 3].rotation.y = s * mixv(A[2], Q[2]); }
  for (let j = 0; j < 3; j++) { const A = a.t[j], Q = b.t[j]; B['t' + (j + 1)].rotation.set(mixv(A[0], Q[0]), s * mixv(A[1], Q[1]), s * mixv(A[2], Q[2])); }
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), elbow = new THREE.Vector3(), sh = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
const basis = (bone, from, to, up) => { Z.subVectors(from, to).normalize(); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X); bone.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); };
// Two-bone IK in camera space. wrist position + hand quaternion in, elbow swings toward `pole`.
export function solveArm(mesh, wrist, quat, shoulder, pole) {
  const B = mesh.userData.bones; B.hand.position.copy(wrist); B.hand.quaternion.copy(quat);
  sh.copy(shoulder); v1.subVectors(wrist, sh); let d = v1.length(); const max = (FORE + UPPER) * .985; if (d > max) { sh.addScaledVector(v1, (d - max) / d); d = max; } v1.normalize(); // lean the shoulder in rather than stretch
  const a = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize(); elbow.copy(sh).addScaledVector(v1, a).addScaledVector(v2, h);
  v3.set(0, 1, 0).applyQuaternion(quat); B.fore.position.copy(elbow); basis(B.fore, elbow, wrist, v3); B.upper.position.copy(sh); basis(B.upper, sh, elbow, v3.set(0, 1, 0).applyQuaternion(B.fore.quaternion));
}
