// Gloved arms for the first-person view. A sleeve and a hand per arm, on the same bones: upper arm, forearm, hand and three per
// finger, posed procedurally. The hand is a real one (handmesh.js) in a glove that is drawn in the shader. Authored in millimetres with −z toward the fingertips.
// Hand space (right hand): fingers −z, thumb side +y, palm facing −x. The left hand is its mirror image.
import * as THREE from 'three';
import { GunKit, gunMaterial } from './gunkit.js';
import { HAND, DATA } from './handmesh.js';

const RAD = Math.PI / 180;
export const FORE = .262, UPPER = .29; // bone lengths in metres
const JACKET = { c: 0x47472f, r: .95, w: 0 }, HEM = { c: 0x3c3c28, r: .95, w: 0 }, BASE = { c: 0x26282a, r: .95, w: 0 }, STRAP = { c: 0x1a1b1c, r: .82, w: 0 }, CASE = { c: 0x2a2b2d, r: .38, m: .8, w: .35 };
const FAN = { i: 3.4, m: .7, r: -2.1, p: -5.6 }; // degrees each finger spreads
export const FINGERS = HAND.fingers;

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

// The hand itself, on the same bones. Its rest pose is a relaxed hand, so every bone carries the turn that straightens it.
let raw = null;
function glove(mesh, material, s) {
  if (!raw) { const b = Uint8Array.from(atob(DATA), c => c.charCodeAt(0)), n = HAND.nv, at = (o, T, c) => new T(b.buffer.slice(o, o + c * T.BYTES_PER_ELEMENT)); raw = { p: at(0, Int16Array, n * 3), g: at(n * 6, Int16Array, n * 3), n: at(n * 12, Int8Array, n * 3), k: at(n * 15, Uint8Array, n), i: at(n * 16, Uint8Array, n * 4), w: at(n * 20, Uint8Array, n * 4), t: at(n * 24, Uint16Array, HAND.nt * 3) }; }
  const n = HAND.nv, g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), Q = new Float32Array(n * 4), C = new Float32Array(n * 3).fill(.1), S = new Float32Array(n * 4), T = raw.t.slice();
  for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { const m = j ? 1 : s; P[i * 3 + j] = raw.p[i * 3 + j] * 1e-5 * m; N[i * 3 + j] = raw.n[i * 3 + j] / 127 * m; Q[i * 4 + j] = raw.g[i * 3 + j] * .01; } Q[i * 4 + 3] = raw.k[i]; S[i * 4 + 1] = .8; }
  if (s < 0) for (let i = 0; i < T.length; i += 3) { const q = T[i]; T[i] = T[i + 1]; T[i + 1] = q; }
  g.setIndex(new THREE.BufferAttribute(T, 1)); for (const [k, a, c] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aSurf', S, 4], ['aG', Q, 4]]) g.setAttribute(k, new THREE.BufferAttribute(a, c)); g.setAttribute('skinIndex', new THREE.BufferAttribute(raw.i, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(raw.w, 4, true));
  const inv = HAND.names.map(b => { const { m, from_, at } = HAND.bones[b], k = (i, j) => m[i * 3 + j] * (i ? 1 : s) * (j ? 1 : s), f = [from_[0] * s, from_[1], from_[2]], rest = b === 'fore' ? [0, 0, FORE * 1000] : [0, 0, 0], a = b === 'fore' ? at : [0, 0, 0], r = [0, 1, 2].map(i => (a[i] - rest[i] - k(i, 0) * f[0] - k(i, 1) * f[1] - k(i, 2) * f[2]) * .001); return new THREE.Matrix4().set(k(0, 0), k(0, 1), k(0, 2), r[0], k(1, 0), k(1, 1), k(1, 2), r[1], k(2, 0), k(2, 1), k(2, 2), r[2], 0, 0, 0, 1); });
  const h = new THREE.SkinnedMesh(g, material); h.bind(new THREE.Skeleton(HAND.names.map(b => mesh.userData.bones[b]), inv), new THREE.Matrix4()); h.frustumCulled = false; h.castShadow = h.receiveShadow = true; return h;
}
// What the glove is made of, drawn in millimetres on the hand: cloth back, suede palm, rubber over the knuckles, seams, creases at the joints, a strap.
export function gloveMaterial(share) {
  const mt = gunMaterial({ arms: true, grime: .3 }), base = mt.onBeforeCompile, u = mt.userData; if (share) for (const k of ['uOcc', 'uOccMin', 'uOccSize', 'uToGun']) u[k] = share.userData[k];
  const L = 'imrpt'.split('').map(f => { const { len, r } = FINGERS[f]; return `vec4(${len[0].toFixed(1)}, ${(len[0] + len[1]).toFixed(1)}, ${(len[0] + len[1] + len[2]).toFixed(1)}, ${((r[0] + r[1]) / 2).toFixed(1)})`; }), K = 'imrp'.split('').map(f => `vec2(${FINGERS[f].at[1].toFixed(1)}, ${(FINGERS[f].at[2] + 3).toFixed(1)})`);
  mt.onBeforeCompile = sh => {
    base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute vec4 aG; varying vec4 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vG = aG;');
    sh.fragmentShader = sh.fragmentShader.replace('float hWear, hSnow, hH;', `float hWear, hSnow, hH;
      varying vec4 vG; float gRough;
      const vec3 CLOTH = vec3(.150, .118, .078), SUEDE = vec3(.034, .031, .028), RUB = vec3(.016, .017, .018), WEB = vec3(.030, .031, .032), KNIT = vec3(.024, .024, .023);
      float box2(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      float ln(float d, float w) { return 1. - smoothstep(w * .4, w, abs(d)); }
      float dash(float s, float l) { return smoothstep(.12, .2, abs(fract(s / l) - .5)) ; }
      void sew(inout vec3 c, inout float h, float d, float s, vec3 thread) { h -= ln(d, .7) * .55; h += (smoothstep(2.6, 1.2, abs(d)) - smoothstep(1.1, .5, abs(d))) * .22; float t = ln(abs(d) - 1.7, .42) * dash(s, 2.7); c = mix(c, thread, t * .75); h += t * .18; }
      void glove(inout vec3 c, inout float h, inout float r) {
        vec3 g = vG.xyz, th = CLOTH * 1.75; int id = int(vG.w + .5); vec3 bn = normalize(vON); c = CLOTH; r = .86; h = 0.;
        float weave = (sin((vOP.y + vOP.x) * 7400.) * sin(vOP.z * 7400.)) * .5 + .5; vec4 grain = tri(vOP * 90., bn); float far = 1. - smoothstep(.9, 2.2, length(fwidth(vOP)) * 7400.), mid = 1. - smoothstep(.35, .9, length(fwidth(vG.xyz)) * 1.); weave = mix(.5, weave, far);
        if (id == 0) {
          float e = g.x + 1. - g.z * .01, pm = smoothstep(.5, -.5, e); c = mix(CLOTH, SUEDE, pm);
          for (int i = 0; i < 3; i++) { float y = i == 0 ? 23. : i == 1 ? 1. : -19.; float k = smoothstep(-66., -58., g.z) * smoothstep(-20., -34., g.z) * (1. - pm); h -= ln(g.y - y * (1. + (g.z + 62.) * -.006), .8) * .4 * k; }
          float d = 9.; vec2 kn[4] = vec2[4](${K.join(', ')}); vec2 rad[4] = vec2[4](vec2(10.5, 12.), vec2(11., 12.5), vec2(10., 11.5), vec2(9., 10.5));
          for (int i = 0; i < 4; i++) d = min(d, length((g.yz - kn[i]) / rad[i])); float gd = smoothstep(.96, .88, d) * smoothstep(1., 4., e); c = mix(c, RUB, gd); r = mix(r, .55, gd); h += gd * .35 - ln(d - .98, .06) * .45 * smoothstep(1., 4., e); h -= gd * (ln(fract(d * 4.) - .5, .16)) * .22;
          sew(c, h, e, g.z, th); r = mix(r, .92, pm * (1. - gd));
          float p1 = box2(vec2(g.z + 34., g.y + 20.), vec2(24., 15.), 9.); float inP = smoothstep(.4, -.4, p1) * pm; c = mix(c, SUEDE * 1.5, inP); if (pm > .5) sew(c, h, p1, atan(g.y + 20., g.z + 34.) * 20., SUEDE * 4.); h += inP * (grain.r - .5) * .4;
          h -= pm * (ln(g.z + 62. + g.y * .25 + sin(g.y * .2) * 1.5, 1.) + ln(g.z + 48. - g.y * .5, 1.)) * .35;
          float cuff = smoothstep(-1.5, -.5, g.z); c = mix(c, KNIT, cuff); r = mix(r, .95, cuff); h = mix(h, .5 * mix(.6, abs(sin(atan(g.y, g.x) * 34.)), mid), cuff); h -= ln(g.z + 1., .8) * .7;
          float st = smoothstep(.5, -.5, box2(vec2(g.z - 13.5, 0.), vec2(11., 400.), .5)); c = mix(c, WEB, st); r = mix(r, .8, st); h = mix(h, .35 + .16 * mid * sin(g.z * 3.4) * sin(atan(g.y, g.x) * 60.), st);
          float tb = box2(vec2(g.z - 13.5, g.y - 3.), vec2(8.6, 17.), 2.2); float tab = smoothstep(.4, -.4, tb) * step(4., g.x); c = mix(c, RUB * 1.25, tab); r = mix(r, .5, tab); h = mix(h, .9, tab); h -= step(4., g.x) * ln(tb, .6) * .5; h -= tab * ln(tb + 1.8, .35) * .35; h += tab * ln(mod(g.y, 3.) - 1.5, .5) * step(-12., g.y) * step(g.y, -4.) * .4;
          float under = smoothstep(32., 33., g.z); c = mix(c, vec3(.020, .021, .022), under); r = mix(r, .95, under); h = mix(h, weave * .2, under);
        } else {
          vec4 l = vec4[5](${L.join(', ')})[id - 1]; float a = atan(g.y, g.x), s = g.z, aa = abs(a), R = l.w, e = (1.72 - aa) * R, pm = smoothstep(.45, -.45, e), bk = smoothstep(1.5, .5, aa); if (id == 5) { e = (1.9 - aa) * R; pm = smoothstep(.45, -.45, e); }
          c = mix(CLOTH, SUEDE, pm); r = mix(r, .92, pm); if (s < l.z - 8.) sew(c, h, e, s, th);
          for (int j = 0; j < 2; j++) { float s0 = j == 0 ? l.x : l.y; for (int q = -2; q <= 2; q++) { float o = float(q); h -= ln(s - s0 - o * 2.5 - sin(a * 5. + o) * .35, .95) * bk * exp(-o * o * .28) * (id == 5 && j == 0 ? .16 : .42); } h -= ln(s - s0, 1.1) * pm * .5; }
          if (id != 5) { float p = box2(vec2(s - l.x * .5 - 6., a * R), vec2(l.x * .5 - 15., 6.4), 3.); float k = smoothstep(.4, -.4, p); c = mix(c, RUB, k); r = mix(r, .56, k); h = mix(h, .55, k) - ln(p, .7) * .4; h -= k * ln(fract((s - l.x * .5 - 6.) / 5.2) - .5, .14) * .35; }
          float cap = l.z - 19.; h -= ln(s - cap, .7) * .5 * (1. - pm); float t = ln(s - cap - 1.6, .4) * dash(a * R, 2.4) * (1. - pm); c = mix(c, th, t * .7); h += t * .15;
          float tip = smoothstep(cap + 3., cap + 4., s) * smoothstep(-1., -2.2, e); c = mix(c, id == 1 || id == 5 ? vec3(.055, .056, .056) : RUB * 1.4, tip); r = mix(r, .72, tip); h += tip * (.3 - .35 * smoothstep(.25, .45, length(fract(vec2(s, a * R) / 1.9) - .5)));
        }
        float cl = step(.85, r); h += cl * (weave * .07 + (grain.g - .5) * .20); c *= 1. + cl * ((weave - .5) * .14 + (grain.r - .5) * .22); c = mix(c, c * 1.35 + .012, smoothstep(.55, .85, tri(vOP * 9., bn).r) * .5); }`);
    sh.fragmentShader = sh.fragmentShader.replace('vec3 paint = vColor.rgb;', 'vec3 gc; float gh; glove(gc, gh, gRough); vec3 paint = gc;').replace('hH = gPoly', 'hH = gh + gPoly').replace('float roughnessFactor = clamp(mix(vSurf.y', 'float roughnessFactor = clamp(mix(gRough');
  };
  mt.customProgramCacheKey = () => 'glove1'; return mt;
}

export function buildArm(side, material, gloveMat = material) { // side +1 right, −1 left
  const k = new GunKit({ flip: false }), s = side, X = p => [p[0] * s, p[1], p[2]];
  k.bones.clear(); k.bone('hand', [0, 0, 0], null).bone('fore', [0, 0, FORE * 1000], null).bone('upper', [0, 0, (FORE + UPPER) * 1000], null);
  const id = n => [...k.bones.keys()].indexOf(n), mix = (a, b, w) => [id(a), id(b), w, 1 - w];

  for (const f in FINGERS) { const F = FINGERS[f], d = f === 't' ? HAND.thumb : [0, 0, -1]; let t = 0; for (let j = 0; j < 3; j++) { k.bone(f + (j + 1), X(F.at.map((v, q) => v + d[q] * t)), j ? f + j : 'hand'); t += F.len[j]; } }

  // field jacket: creased cloth gathered into a hemmed, tabbed cuff
  const F = mix('fore', 'hand', 1), ridge = u => Math.pow(1 - Math.abs(Math.sin(u)), 2.6), sl = (z, a, b, f, sk = F) => ({ c: [0, 0, z], a, b, f, skin: sk });
  const crease = (z, q) => t => .055 * ridge(z * .034 + t * .5 + .7 * Math.sin(t + z * .021)) + .05 * ridge(-z * .047 + t * 1.5 + Math.sin(t * 2 + z * .03) * .5 + 1.3) + .035 * ridge(z * .083 + Math.sin(t * 2 - z * .02) * .9 + 2.1) * q - .035;
  k.bone('fore');
  k.add(loft([sl(44, 27, 29), sl(37, 31, 33), sl(36, 33.4, 35.6), sl(37.4, 35.2, 37.4), sl(60, 36.8, 39), sl(62.4, 36.4, 38.6), sl(63, 33, 35)], 30, 2.1), HEM); for (const z of [41, 57.6]) k.add(loft([sl(z - .5, 36.4, 38.6), sl(z - .3, 37.1, 39.3), sl(z + .3, 37.1, 39.3), sl(z + .5, 36.4, 38.6)], 30, 2.1), { ...HEM, c: 0x2c2c1d });
  k.box(3, 30, 17, { ...HEM, c: 0x414029, b: 1.2, at: [37 * s, -4, 49] }).cyl(4.6, 4.6, 2.4, { c: 0x2a2920, r: .6, w: 0, seg: 16, at: [38.8 * s, -13, 49], rot: [0, 0, Math.PI / 2] });
  const rows = []; for (let i = 0; i <= 38; i++) { const q = i / 38, z = 59 + q * 226, puff = Math.min(1, q * 9), r = 34 + puff * 6.6 + q * 13, w = z > 246 ? (z - 246) / 40 * .5 : 0; rows.push(sl(z, r, r * 1.03, crease(z, 1.4 - q), mix('fore', 'upper', 1 - w))); }
  k.add(loft(rows, 34, 2.05), JACKET);
  if (s < 0) { // field watch, turned toward the thumb where the wearer can read it
    k.add(loft([sl(48, 30, 33), sl(48.6, 38.6, 40.8), sl(63.4, 38.8, 41), sl(64, 30, 33)], 30, 2.1), { ...STRAP, c: 0x3a3a30 }); k.push([0, 0, 56], [0, 0, -34 * RAD]).push([-40, 0, 0], [0, 0, Math.PI / 2]);
    k.lathe([[0, -3], [18, -3], [19.4, -1.4], [19.4, 4.4], [18.4, 6.4], [16.6, 7.4], [15.6, 7.4], [15.2, 6.2], [0, 6.2]], { ...CASE, seg: 36 }).lathe([[0, 6.5], [15, 6.5]], { c: 0x0c0d0e, r: .22, w: 0, seg: 30 }); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; k.chip(.8, .5, i % 6 ? 1.4 : 3, { ...CASE, w: .6, at: [Math.sin(a) * 17.6, 7.4, Math.cos(a) * 17.6], rot: [0, a, 0] }); }
    const LUME = { c: 0xb9bfa6, r: .6, w: 0 }; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.chip(i % 3 ? .8 : 1.5, .3, i % 3 ? 2 : 3, { ...LUME, at: [Math.sin(a) * 12.4, 6.8, Math.cos(a) * 12.4], rot: [0, a, 0] }); } for (const [a, l, w] of [[.9, 7, 1.5], [3.9, 10.4, 1.1]]) k.chip(w, .3, l, { ...LUME, at: [Math.sin(a) * l * .5, 7, Math.cos(a) * l * .5], rot: [0, a, 0] }); k.cyl(1.4, 1.4, .8, { ...CASE, seg: 12, at: [0, 7.1, 0] }).cyl(2.4, 2.4, 3.6, { ...CASE, seg: 12, at: [0, 1.6, 20.6], rot: [Math.PI / 2, 0, 0] }); for (const q of [-1, 1]) k.box(4, 4.4, 5, { ...CASE, b: 1.2, at: [q * 18.4, -1, 8] }).box(4, 4.4, 5, { ...CASE, b: 1.2, at: [q * 18.4, -1, -8] }); k.pop().pop();
  }
  const up = []; for (let i = 0; i <= 15; i++) { const q = i / 15, z = 262 + q * 300; up.push(sl(z, 53 + q * 12, 55 + q * 12, crease(z + 90, 1), mix('upper', 'fore', i < 5 ? .5 + i * .1 : 1))); }
  k.bone('upper').add(loft(up, 24, 2.05), JACKET);
  const mesh = k.skinned(material); mesh.userData.side = s; mesh.userData.glove = glove(mesh, gloveMat, s); mesh.add(mesh.userData.glove); return mesh;
}

// Finger poses in degrees. i m r p: knuckle, middle, tip flexion, and a fourth for lifting it toward the thumb. t: three [x,y,z] joints of the thumb (mirrored for the left hand).
// thumb(x, y, z, a, b): how the thumb leaves the hand, then how far its two joints bend, the way a thumb bends.
const TD = new THREE.Vector3(...HAND.thumb), TU = new THREE.Vector3(.35, .94, 0); TU.addScaledVector(TD, -TU.dot(TD)).normalize(); const TF = new THREE.Vector3().crossVectors(TU, TD).normalize(), tq = new THREE.Quaternion(), te = new THREE.Euler();
export function thumb(x, y, z, a, b) { const bend = d => { te.setFromQuaternion(tq.setFromAxisAngle(TF, d * RAD)); return [te.x / RAD, te.y / RAD, te.z / RAD].map(v => Math.round(v * 10) / 10); }; return [[x, y, z], bend(a), bend(b)]; }
export const POSES = {
  grip: { i: [16, 40, 30], m: [42, 82, 46], r: [44, 82, 46], p: [46, 80, 44], t: thumb(6, 30, 0, 18, 30) },
  pull: { i: [18, 54, 36], m: [43, 83, 46], r: [45, 83, 46], p: [47, 81, 44], t: thumb(6, 30, 0, 18, 30) },
  clamp: { i: [34, 44, 26], m: [40, 50, 30], r: [44, 52, 32], p: [46, 54, 34], t: thumb(8, -10, 0, 6, 8) },
  post: { i: [46, 74, 40], m: [50, 78, 42], r: [52, 78, 42], p: [54, 76, 40], t: thumb(0, 30, 0, 24, 34) },
  wrap: { i: [30, 62, 36], m: [34, 66, 40], r: [38, 66, 40], p: [42, 64, 38], t: thumb(6, 4, 0, 12, 18) },
  mag: { i: [34, 58, 30], m: [40, 60, 34], r: [44, 60, 34], p: [48, 60, 34], t: thumb(4, 8, 0, 10, 16) },
  pinch: { i: [44, 66, 34], m: [52, 74, 40], r: [58, 80, 42], p: [62, 82, 42], t: thumb(-4, 30, 0, 16, 24) },
  open: { i: [8, 14, 8], m: [10, 16, 10], r: [14, 18, 12], p: [18, 22, 14], t: thumb(8, -8, 0, 4, 6) },
  fist: { i: [70, 92, 50], m: [72, 94, 52], r: [74, 94, 52], p: [76, 92, 50], t: thumb(-8, 34, 0, 40, 46) },
  ball: { i: [28, 44, 26], m: [32, 48, 30], r: [36, 48, 30], p: [40, 48, 30], t: thumb(2, 12, 0, 20, 26) },
};
const FK = ['i', 'm', 'r', 'p'];
// Writes a blend of pose a→b into the finger bones.
export function applyPose(mesh, a, b = a, k = 0) {
  const B = mesh.userData.bones, s = mesh.userData.side, mixv = (x, y) => (x + (y - x) * k) * RAD;
  for (const f of FK) { const A = a[f], Q = b[f], b1 = B[f + 1]; b1.rotation.set(FAN[f] * RAD + mixv(A[3] ?? 0, Q[3] ?? 0), s * mixv(A[0], Q[0]), 0); B[f + 2].rotation.y = s * mixv(A[1], Q[1]); B[f + 3].rotation.y = s * mixv(A[2], Q[2]); }
  for (let j = 0; j < 3; j++) { const A = a.t[j], Q = b.t[j]; B['t' + (j + 1)].rotation.set(mixv(A[0], Q[0]), s * mixv(A[1], Q[1]), s * mixv(A[2], Q[2])); }
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), elbow = new THREE.Vector3(), sh = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
const basis = (bone, from, to, up) => { Z.subVectors(from, to).normalize(); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X); bone.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); };
const WRIST = 26 * RAD;
// Two-bone IK in camera space. wrist position + hand quaternion in, elbow swings toward `pole`.
export function solveArm(mesh, wrist, quat, shoulder, pole) {
  const B = mesh.userData.bones; B.hand.position.copy(wrist); B.hand.quaternion.copy(quat);
  sh.copy(shoulder); v1.subVectors(wrist, sh); let d = v1.length(); const max = (FORE + UPPER) * .985; if (d > max) { sh.addScaledVector(v1, (d - max) / d); d = max; } v1.normalize(); // lean the shoulder in rather than stretch
  const a = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize(); elbow.copy(sh).addScaledVector(v1, a).addScaledVector(v2, h);
  // A wrist only bends so far: past that the elbow comes round behind the hand, and the upper arm follows it.
  v1.subVectors(elbow, wrist).normalize(); v2.set(0, 0, 1).applyQuaternion(quat); const bend = v1.angleTo(v2); if (bend > WRIST) { v3.crossVectors(v1, v2).normalize(); v1.applyAxisAngle(v3, bend - WRIST); const top = Math.min(-.1, Math.max(-.9, (-.19 - wrist.y) / FORE)); if (v1.y > top) { v1.y = 0; v1.setLength(Math.sqrt(1 - top * top)).y = top; } const out = v1.x * mesh.userData.side; if (out < .12) { v1.x = .12 * mesh.userData.side; v1.normalize(); } /* elbows hang below the picture, each on its own side */ elbow.copy(wrist).addScaledVector(v1, FORE); }
  v3.set(0, 1, 0).applyQuaternion(quat); B.fore.position.copy(elbow); basis(B.fore, elbow, wrist, v3); v2.subVectors(sh, elbow).setLength(UPPER).add(elbow); B.upper.position.copy(v2); basis(B.upper, v2, elbow, v3.set(0, 1, 0).applyQuaternion(B.fore.quaternion)); mesh.userData.bend = bend;
}
