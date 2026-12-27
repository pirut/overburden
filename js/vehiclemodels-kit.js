// Shared workshop for the military vehicles: a kit that bevels any convex solid, the paint and mud material,
// and the bits every vehicle wears (wheels, hatches, machine guns, jerry cans). x forward, y up, z right.
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';
import { BKit } from './buildingmodels.js';
import { PAL } from './config.js';

const PI = Math.PI, HP = PI / 2, TAU = PI * 2, { cos, sin, abs, min, max, hypot } = Math;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rawOf = g => { if (g.index) g = g.toNonIndexed(); return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(g.attributes.position.count) }; };
export const sym = P => P.flatMap(([x, y, z]) => z ? [[x, y, z], [x, y, -z]] : [[x, y, 0]]); // mirror points left to right

// Faces of the convex hull of a small point set, coplanar points merged into one polygon.
function convex(P) {
  const F = [], seen = new Set(), n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let N = cross(sub(P[j], P[i]), sub(P[k], P[i])); const l = hypot(...N); if (l < 1e-6) continue; N = N.map(v => v / l); let d = dot(N, P[i]), up = 0, dn = 0; const on = [];
    for (let q = 0; q < n && !(up && dn); q++) { const s = dot(N, P[q]) - d; if (s > 2e-3) up++; else if (s < -2e-3) dn++; else on.push(q); }
    if (up && dn) continue; const key = on.join(); if (seen.has(key)) continue; seen.add(key); if (up) N = N.map(v => -v);
    const c = [0, 1, 2].map(a => on.reduce((s, q) => s + P[q][a], 0) / on.length), u = unit(sub(P[on[0]], c)), v = cross(N, u), an = q => { const r = sub(P[q], c); return Math.atan2(dot(r, v), dot(r, u)); };
    F.push({ N, v: on.sort((a, b) => an(a) - an(b)) });
  }
  return F;
}
export class VKit extends BKit {
  constructor(lod, hue) { super(lod); this.hue = hue; this.space = 'hull'; }
  add(raw, o = {}) { return Kit.prototype.add.call(this, raw, { w: .4, ...o }); }
  skip(o, a, b) { return this.lod > 0 && !o.keep && (o.d || a < .42 || b < .085); }
  box(w, h, d, o = {}) { const s = [w, h, d].sort((a, b) => b - a); if (this.skip(o, s[0], s[1])) return this; return this.lod || o.flat || o.e || s[0] < .15 || s[2] < .016 ? this.add(rawOf(new THREE.BoxGeometry(w, h, d)), o) : Kit.prototype.box.call(this, w, h, d, { ...o, b: o.b ?? min(.03, s[2] * .12 + .003) }); }
  bolts(pts, r = .016, o = {}) { if (!this.lod) for (const at of pts) this.add(BOLT(), { ...this.hue.body, c: o.c ?? this.hue.body.c, w: 1, ...o, at, scale: r }); return this; }
  // Bevelled convex solid through a handful of points: armour plate shapes without modelling each face.
  wedge(P, o = {}) {
    if (this.lod && !o.keep && o.d) return this; const F = convex(P), b = this.lod ? 0 : (o.b ?? .022) * .75, pos = [], nor = [], wear = [];
    const fan = (V, N, w) => { for (let i = 1; i < V.length - 1; i++) { const t = [V[0], V[i], V[i + 1]], c = cross(sub(t[1], t[0]), sub(t[2], t[0])); if (hypot(...c) < 1e-10) continue; if (dot(c, N) < 0) t.reverse(); for (const q of t) { pos.push(...q); nor.push(...N); wear.push(w); } } };
    const E = new Map(), C = new Map();
    for (const f of F) {
      const m = f.v.length, Q = f.v.map(i => P[i]); let e = Infinity; for (let i = 0; i < m; i++) e = min(e, hypot(...sub(Q[i], Q[(i + 1) % m]))); const k = min(b, e * .3);
      f.q = Q.map((p, i) => { if (!k) return p; const u = unit(sub(Q[(i + 1) % m], p)), v = unit(sub(Q[(i + m - 1) % m], p)), s = max(.2, hypot(...cross(u, v))); return [0, 1, 2].map(a => p[a] + (u[a] + v[a]) * k / s); }); fan(f.q, f.N, 0);
      if (k) f.v.forEach((a, i) => { const j = (i + 1) % m, c = f.v[j], key = min(a, c) + '_' + max(a, c); (E.get(key) ?? E.set(key, []).get(key)).push({ N: f.N, A: a < c ? f.q[i] : f.q[j], B: a < c ? f.q[j] : f.q[i] }); (C.get(a) ?? C.set(a, []).get(a)).push({ N: f.N, p: f.q[i] }); });
    }
    for (const e of E.values()) if (e.length === 2) fan([e[0].A, e[0].B, e[1].B, e[1].A], unit([0, 1, 2].map(a => e[0].N[a] + e[1].N[a])), 1);
    for (const c of C.values()) if (c.length > 2) { const N = unit([0, 1, 2].map(a => c.reduce((s, q) => s + q.N[a], 0))), m = [0, 1, 2].map(a => c.reduce((s, q) => s + q.p[a], 0) / c.length), u = unit(sub(c[0].p, m)), v = cross(N, u); fan(c.map(q => q.p).sort((a, b2) => { const A = sub(a, m), B = sub(b2, m); return Math.atan2(dot(A, v), dot(A, u)) - Math.atan2(dot(B, v), dot(B, u)); }), N, 1); }
    return this.add({ pos, nor, wear }, o);
  }
  // Work on a sloped plate: inside pop(), z is the plate's outward normal and y runs up it.
  frame(p, n, up = [0, 1, 0]) { const z = unit(n), x = unit(cross(up, z)), y = cross(z, x), v = a => new THREE.Vector3(...a); this.stack.push(this.base.clone()); this.base.multiply(new THREE.Matrix4().makeBasis(v(x), v(y), v(z)).setPosition(...p)); return this; }
  // Merge everything into one geometry, a few parts per step so loading can spread it over frames.
  *merge() {
    let n = 0, i = 0; for (const p of this.parts) n += p.raw.pos.length / 3; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), S = new Float32Array(n * 4), V = new Float32Array(n * 3), nm = new THREE.Matrix3(), col = new THREE.Color(), hull = this.space === 'hull'; let work = 0;
    for (const { raw, m, o } of this.parts) {
      const e = m.elements, f = nm.getNormalMatrix(m).elements, cnt = raw.pos.length / 3, flip = m.determinant() < 0, w = o.w ?? .5; col.set(o.c ?? 0x888888);
      for (let j = 0; j < cnt; j++) {
        const k = i + (flip ? j - j % 3 + 2 - j % 3 : j), a = k * 3, x = raw.pos[j * 3], y = raw.pos[j * 3 + 1], z = raw.pos[j * 3 + 2], u = raw.nor[j * 3], v = raw.nor[j * 3 + 1], t = raw.nor[j * 3 + 2]; let nx = f[0] * u + f[3] * v + f[6] * t, ny = f[1] * u + f[4] * v + f[7] * t, nz = f[2] * u + f[5] * v + f[8] * t; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
        const Y = e[1] * x + e[5] * y + e[9] * z + e[13]; P[a] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[a + 1] = Y; P[a + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; N[a] = nx; N[a + 1] = ny; N[a + 2] = nz;
        const s = hull && !o.e ? 1 - .45 * max(0, -ny) - (Y < this.belly ? .35 * (1 - Y / this.belly) : 0) : 1; C[a] = col.r * s; C[a + 1] = col.g * s; C[a + 2] = col.b * s; // underside and belly sit in shadow
        S[k * 4] = o.m ?? 0; S[k * 4 + 1] = o.r ?? .55; S[k * 4 + 2] = o.e ?? 0; S[k * 4 + 3] = raw.wear[j] * w + w * .12; V[a] = o.p ?? 0; V[a + 1] = o.mud ?? (hull ? max(0, min(1, (this.mudTop - Y) / (this.mudTop - .35))) ** 1.3 : 0); V[a + 2] = o.ch ?? (o.e ? 1 : 0);
      }
      i += cnt; if ((work += cnt) > 2500) { work = 0; yield; }
    }
    return yield* weld([['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aSurf', S, 4], ['aVeh', V, 3]]);
  }
}
let _bolt; const BOLT = () => _bolt ??= (() => { const g = new THREE.CylinderGeometry(.8, 1, 1, 6, 1), p = rawOf(g), pos = [], nor = [], wear = []; for (let i = 0; i < p.pos.length; i += 9) { if (p.nor[i + 1] < -.9) continue; for (let j = 0; j < 9; j++) { pos.push(p.pos[i + j]); nor.push(p.nor[i + j]); } wear.push(1, 1, 1); } return { pos, nor, wear }; })();
// The kit emits triangle soup; share the vertices of triangle pairs that make a quad.
function* weld(A) {
  const P = A[0][1], N = A[1][1], n = P.length / 3, keep = new Uint32Array(n), index = new Uint32Array(n); let m = 0;
  for (let i = 0; i < n; i++) {
    const t = i - i % 3; let hit = -1; if (t >= 3) for (let j = t - 3; j < t && hit < 0; j++) { const a = i * 3, b = j * 3; if (abs(P[a] - P[b]) < 1e-6 && abs(P[a + 1] - P[b + 1]) < 1e-6 && abs(P[a + 2] - P[b + 2]) < 1e-6 && abs(N[a] - N[b]) < 1e-4 && abs(N[a + 1] - N[b + 1]) < 1e-4 && abs(N[a + 2] - N[b + 2]) < 1e-4) hit = index[j]; }
    if (hit < 0) { hit = m; keep[m++] = i; } index[i] = hit; if (i % 9000 === 8999) yield;
  }
  const o = new THREE.BufferGeometry(); for (const [k, s, z] of A) { const B = new Float32Array(m * z); for (let i = 0; i < m; i++) for (let j = 0, q = keep[i] * z; j < z; j++) B[i * z + j] = s[q + j]; o.setAttribute(k, new THREE.BufferAttribute(B, z)); yield; }
  o.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(index) : index, 1)); o.computeBoundingSphere(); o.computeBoundingBox(); return o;
}

// ---- paint -------------------------------------------------------------------------------------------------------
// `body` takes the camouflage; the rest are fixed. a, b = camouflage colours, cover = how much of the body they take.
const common = { dark: { c: 0x1d2022, m: .3, r: .6, w: .3 }, gun: { c: 0x26292c, m: .75, r: .42, w: .55 }, steel: { c: 0x74797d, m: .9, r: .42, w: .4 }, rubber: { c: 0x1b1b1c, r: .93, w: 0 }, pit: { c: 0x070808, r: .95, w: 0 }, glass: { c: 0x2b3a42, m: .85, r: .08, w: 0 }, canvas: { c: 0x6b6248, r: .97, w: 0 }, rust: { c: 0x5e3a26, m: .3, r: .85, w: .4 }, brass: { c: 0xa07c3a, m: .9, r: .4, w: .2 }, wood: { c: 0x7c6446, r: .85, w: 0 }, lamp: { c: 0xfff0d2, e: 3, w: 0, r: .15, ch: 1 }, tail: { c: 0xff2a14, e: 1.6, w: 0, r: .2, ch: 1 } };
const hue = (c, o = {}) => ({ ...common, body: { c, r: .66, w: .42, p: 1 }, trim: { c: o.trim ?? c, r: .66, w: .42, p: o.trim ? 0 : 1 }, accent: { c: o.accent ?? c, r: .62, w: .42, p: o.accent ? 0 : 1 }, mark: o.mark ?? 0x24282b, a: o.a ?? c, b: o.b ?? c, bare: o.bare ?? 0x6f6d67, player: !!o.accent, ...o.x });
export const HUES = {
  technical: { enemy: hue(0xa8916a, { trim: 0x6a5140, a: 0x8d7a5a, b: 0x77493a, bare: 0x7a5a44 }) },
  armcar: { enemy: hue(0x646853, { a: 0x43483a, b: 0x77735c }), player: hue(PAL.bone, { trim: 0x2c3033, accent: PAL.orange }) },
  apc: { enemy: hue(0x5f6455, { a: 0x3c4136, b: 0x7a735b }) },
  tank: { enemy: hue(0x575c43, { a: 0x2d3127, b: 0x6d6047 }), player: hue(PAL.bone, { trim: 0x2c3033, accent: PAL.orange }) },
};
export const vehicleDirt = { value: new THREE.Color(0x6a5a45) }; // colour of the mud and dust; set it to suit the ground
const mats = new Map();
// state: 'on' lamps lit, 'off' lamps dark, 'wreck' burnt out. One material per paint job and state, one program for all.
export function vehicleMaterial(kind, paint, state) {
  const key = kind + paint + state; if (mats.has(key)) return mats.get(key); const h = HUES[kind][paint] ?? HUES[kind].enemy, mt = hullMaterial({ unique: true, scale: 1.6, grime: h.player ? .42 : .5, wearColor: h.bare }), kit = mt.onBeforeCompile;
  const u = { uCamA: { value: new THREE.Color(h.a) }, uCamB: { value: new THREE.Color(h.b) }, uDirt: vehicleDirt, uState: { value: new THREE.Vector3(state === 'on' ? 1 : 0, state === 'wreck' ? 1 : 0, h.a === h.body.c ? 0 : 1) } };
  mt.onBeforeCompile = sh => {
    kit(sh); Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('attribute vec4 aSurf;', 'attribute vec4 aSurf; attribute vec3 aVeh; varying vec3 vVeh;').replace('vSurf = aSurf;', 'vSurf = aSurf; vVeh = aVeh;');
    sh.fragmentShader = sh.fragmentShader.replace('varying vec4 vSurf;', 'varying vec4 vSurf; varying vec3 vVeh; uniform vec3 uCamA, uCamB, uDirt, uState; float vMud, vLit;')
      .replace('vec3 paint = vColor.rgb; float glowing = step(.001, vSurf.z);', `vec3 paint = vColor.rgb; float glowing = step(.001, vSurf.z); vLit = glowing * (vVeh.z > 1.5 ? 1. - uState.y : uState.x); float lens = glowing - vLit;
        vec4 cn = tri(vOP * .21 + 3.1, on), cm = tri(vOP * .27 + 7.7, on); float cu = uState.z * step(.5, vVeh.x), ed = (nf.r - .5) * .10;
        paint = mix(paint, uCamB, cu * smoothstep(.535, .55, cm.a + ed)); paint = mix(paint, uCamA, cu * smoothstep(.505, .52, cn.a + ed)); paint = mix(paint, paint * vec3(.55), lens);`)
      .replace('diffuseColor.rgb = mix(base, vec3(0.02), glowing);', `
        float up = normalize(vWN).y; vMud = smoothstep(.34, .62, vVeh.y * 1.05 + (nz.r - .5) * .9 + (nf.r - .5) * .35 - .06); float dust = clamp(max(vVeh.y * .75, smoothstep(.45, 1., up) * .30) + (nz.a - .5) * .5, 0., .62) * (1. - vSurf.x * .35);
        base = mix(base, uDirt * (.8 + nf.b * .4), dust * (1. - glowing)); base = mix(base, uDirt * (.42 + nf.r * .3), vMud * .9 * (1. - glowing)); hWear *= 1. - vMud * .9;
        float soot = smoothstep(.25, .7, nz.a + (nf.r - .5) * .3); vec3 burnt = mix(mix(vec3(.012, .011, .011), vec3(.062, .030, .019), smoothstep(.46, .74, nz.a * .55 + nf.r * .45) * (.5 + nf.b * .5)), vec3(.13, .125, .12), smoothstep(.35, .95, up) * smoothstep(.40, .62, nf.r * .5 + nz.r * .5) * .65); base = mix(base, mix(burnt, base * .16, (1. - soot) * .30), uState.y);
        diffuseColor.rgb = mix(base, vec3(0.02), vLit);`)
      .replace('hWear = max(hWear,', 'hWear *= smoothstep(.36, .60, tri(vOP * 6.3, on).r); hWear = max(hWear,') // chips along the edges, not long dashes
      .replace('hSnow = uSnow', `float wall = 1. - abs(normalize(vWN).y); paint *= 1. - .22 * wall * smoothstep(.52, .8, tri(vec3(vOP.x * 2.3, vOP.y * .35, vOP.z * 2.3) + 1.7, on).r) * smoothstep(.42, .62, nz.a) * (1. - glowing); // rain streaks
        hSnow = uSnow`).replace('mix(vSurf.x, 1., hWear)', 'mix(vSurf.x, .6, hWear)').replace('smoothstep(.55, .9, nf.g) * .35', 'smoothstep(.6, .95, nf.g) * .16').replace('- nf.g * .35', '- nf.g * .10')
      .replace('roughnessFactor = mix(roughnessFactor, .85, hSnow);', 'roughnessFactor = mix(roughnessFactor, .85, hSnow); roughnessFactor = mix(roughnessFactor, .93, max(vMud * .9, uState.y * .9));')
      .replace('metalnessFactor *= 1. - hSnow;', 'metalnessFactor *= (1. - hSnow) * (1. - max(vMud * .9, uState.y * .8));')
      .replace('vColor.rgb * vSurf.z * uGlow', 'vColor.rgb * vSurf.z * uGlow * vLit');
  };
  mt.customProgramCacheKey = () => 'veh1'; mats.set(key, mt); return mt;
}

// ---- parts every vehicle wears ----------------------------------------------------------------------------------
// Wheel about the z axis, outer face toward +z. style: 'truck' | 'mil' | 'road' (tank road wheel, solid rubber rim)
export function wheel(k, r, w, style = 'mil') {
  const h = k.hue, far = k.lod > 0, s = far ? 10 : style === 'road' ? 18 : 22, T = { ...h.rubber, mud: .27 }, R = { ...(style === 'truck' ? h.steel : h.body), p: 0, mud: .38, c: style === 'truck' ? 0x55585a : h.player ? 0xcfc9bb : h.body.c, m: style === 'truck' ? .6 : .1 }; k.push([0, 0, 0], [HP, 0, 0]); const L = (p, o) => Kit.prototype.lathe.call(k, p, { ...o, seg: o.seg ?? s });
  if (far) { T.mud = R.mud = .25; R.c = new THREE.Color(R.c).multiplyScalar(.55); L([[0, -w * .45], [r * .85, -w * .5]], T); L(style === 'road' ? [[r, -w * .5], [r, w * .5], [r * .8, w * .48]] : [[r * .9, -w * .5], [r, -w * .3], [r, w * .3], [r * .9, w * .5], [r * .6, w * .45]], T); L([[r * (style === 'road' ? .8 : .6), w * .44], [0, w * .30]], R); return k.pop(); }
  L([[0, -w * .12], [r * .24, -w * .30], [r * .28, -w * .16], [r * .82, -w * .40]], { ...h.dark, mud: .6, seg: 14 });
  if (style === 'road') {
    L([[r * .97, -w * .5], [r, -w * .42], [r, -w * .08], [r * .80, -w * .06]], T); L([[r * .97, w * .07], [r, w * .10], [r, w * .42], [r * .97, w * .5], [r * .80, w * .5]], T);
    L([[r * .80, w * .5], [r * .72, w * .47], [r * .62, w * .30], [r * .34, w * .26], [r * .30, w * .44], [r * .24, w * .52], [0, w * .52]], R); if (!far) { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.bolts([[cos(a) * r * .5, w * .285, sin(a) * r * .5]], r * .05, { p: 0, mud: .4 }); } }
  } else {
    const q = style === 'truck' ? .66 : .60; L(far ? [[r * q, w * .42], [r * .94, w * .5], [r, w * .3], [r, -w * .3], [r * .94, -w * .5], [r * q, -w * .42]].reverse() : [[r * q, -w * .40], [r * (q + .06), -w * .5], [r * .84, -w * .52], [r * .93, -w * .47], [r * .965, -w * .34], [r * .965, w * .34], [r * .93, w * .47], [r * .84, w * .52], [r * (q + .06), w * .5], [r * q, w * .40]], T);
    if (!far) { const n = style === 'truck' ? 22 : 18; for (let i = 0; i < n; i++) { const a = i / n * TAU; for (const e of [-1, 1]) { k.push([cos(a + e * PI / n * .5) * r * .965, e * w * .235, sin(a + e * PI / n * .5) * r * .965], [0, -a - e * PI / n * .5, 0]); k.box(r * .085, w * .47, r * TAU / n * .56, { ...T, rot: [e * .32, 0, 0], flat: 1, mud: .30 }); k.pop(); } } }
    L([[r * q, w * .40], [r * (q - .03), w * .46], [r * (q - .07), w * .42], [r * (q - .10), w * .12], [r * .30, w * .20], [r * .26, w * .34], [r * .17, w * .40], [0, w * .40]], R); if (!far) { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.bolts([[cos(a) * r * .33, w * .20, sin(a) * r * .33]], r * .045, { ...h.steel, w: .3, mud: .4 }); } if (style === 'truck') for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * TAU; k.cyl(r * .06, r * .06, .012, { ...h.pit, at: [cos(a) * r * .46, w * .165, sin(a) * r * .46], rot: [0, 0, 0], seg: 8, b: 0 }); } else k.torus(r * (q - .05), r * .014, { ...R, at: [0, w * .46, 0], rot: [HP, 0, 0], seg: 16, tseg: 3 }); }
  } return k.pop();
}
// Belt-fed heavy machine gun, barrel along +x from the pivot at the origin. len = muzzle distance.
export function heavyMG(k, len = 1.35, o = {}) {
  const h = k.hue, g = h.gun, X = HP; k.box(.62, .15, .11, { ...g, at: [-.08, .02, 0], b: .012, keep: 1 }).box(.44, .035, .12, { ...g, at: [-.10, .105, 0], b: .008 }).box(.16, .19, .10, { ...g, at: [-.36, .0, 0], b: .01 });
  k.push([.22, .03, 0], [0, 0, -X]); const L = len - .22; k.cyl(.036, .040, .34, { ...g, at: [0, .17, 0], seg: 12, keep: 1 }); for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) { const a = j / 6 * TAU + i * .5; k.box(.012, .03, .012, { ...h.pit, at: [cos(a) * .036, .06 + i * .058, sin(a) * .036], rot: [0, -a, 0], flat: 1 }); }
  k.cyl(.019, .024, L - .34, { ...g, at: [0, .34 + (L - .34) / 2, 0], seg: 10, keep: 1, b: 0 }); k.cyl(.034, .028, .13, { ...g, at: [0, L - .065, 0], seg: 10 }); k.cyl(.016, .016, .01, { ...h.pit, at: [0, L + .001, 0], seg: 8, b: 0 }); k.pop();
  k.box(.03, .07, .015, { ...g, at: [.20, .13, 0] }).box(.05, .05, .02, { ...g, at: [-.28, .15, 0] }).box(.10, .02, .03, { ...h.steel, at: [-.02, .03, -.075] });
  if (o.spade !== false) for (const s of [-1, 1]) k.tube([[-.43, .07, s * .03], [-.50, .06, s * .09], [-.52, 0, s * .10], [-.50, -.07, s * .09], [-.43, -.07, s * .03]], .014, { ...g, seg: 6, steps: 8 });
  k.box(.30, .20, .16, { ...h.canvas, c: 0x4f5440, at: [.02, -.06, .19], b: .012, keep: 1 }).box(.31, .02, .17, { ...h.dark, at: [.02, .045, .19] }); k.tube([[.02, .06, .16], [.02, .09, .10], [.0, .06, .055]], .022, { ...h.brass, seg: 5, steps: 6 }); return k;
}
export function jerry(k, at, rot = [0, 0, 0], c) { const o = { ...k.hue.trim, p: 0, c: c ?? (k.hue.player ? PAL.orange : 0x4d5239), r: .6 }; k.push(at, rot); if (k.lod) return k.box(.34, .44, .16, { ...o, at: [0, .22, 0], keep: 1 }).pop(); k.extrude([[-.17, 0], [.17, 0], [.17, .36], [.10, .44], [-.17, .44]], .155, { ...o, b: .02 }); k.box(.20, .02, .025, { ...o, at: [-.03, .475, 0] }); for (const x of [-.12, .05]) k.box(.02, .05, .025, { ...o, at: [x, .455, 0] }); k.cyl(.025, .025, .05, { ...k.hue.dark, at: [.14, .43, 0], rot: [0, 0, -.7], seg: 7, b: 0 }); for (const s of [-1, 1]) for (const r of [.72, -.72]) k.box(.32, .02, .008, { ...o, at: [0, .20, s * .078], rot: [0, 0, r], flat: 1 }); return k.pop(); }
// Rolled canvas with straps, lying along z.
export function roll(k, at, len, r = .13, rot = [0, 0, 0], c) { k.push(at, rot).push([0, 0, 0], [HP, 0, 0]); k.cyl(r, r, len, { ...k.hue.canvas, c: c ?? k.hue.canvas.c, seg: 12, b: r * .25, keep: 1 }); if (!k.lod) { for (const y of [-.32, 0, .32]) k.cyl(r * 1.05, r * 1.05, .035, { ...k.hue.dark, at: [0, y * len, 0], seg: 12, b: 0 }); for (const s of [-1, 1]) k.torus(r * .5, r * .07, { ...k.hue.canvas, at: [0, s * len / 2, 0], rot: [HP, 0, 0], seg: 10, tseg: 4 }); } return k.pop().pop(); }
// Vision block facing +x: armoured hood with a dark glass slot.
export function periscope(k, at, yaw = 0, s = 1) { const h = k.hue; k.push(at, [0, yaw, 0], s); k.box(.13, .11, .21, { ...h.trim, at: [0, .05, 0], b: .012 }).box(.012, .06, .16, { ...h.glass, at: [.066, .06, 0], flat: 1 }).box(.15, .015, .22, { ...h.dark, at: [0, .112, 0] }); return k.pop(); }
export function hatch(k, at, r = .30, o = {}) { // round lid lying flat
  const h = k.hue, b = o.m ?? h.body; k.push(at, o.rot); k.cyl(r * 1.12, r * 1.14, .035, { ...h.dark, at: [0, .015, 0], seg: 20 }); k.cyl(r * .94, r, .05, { ...b, at: [0, .05, 0], seg: 20, b: .014, keep: 1 }); k.box(.05, .05, .20, { ...b, at: [-r * 1.02, .05, 0] }); for (const s of [-1, 1]) k.cyl(.02, .02, .10, { ...h.steel, at: [-r * 1.08, .06, s * .10], rot: [HP, 0, 0], seg: 8 }); handle(k, [r * .45, .08, 0], .16, [0, HP, 0]); if (!k.lod) k.bolts(Array.from({ length: 6 }, (_, i) => [cos(i / 6 * TAU + .5) * r * .75, .082, sin(i / 6 * TAU + .5) * r * .75]), .013); return k.pop();
}
export function handle(k, at, len = .2, rot = [0, 0, 0], m) { const o = m ?? k.hue.dark; if (k.lod) return k; k.push(at, rot); k.box(len, .018, .018, { ...o, at: [0, .045, 0], flat: 1 }); for (const s of [-1, 1]) k.box(.018, .05, .018, { ...o, at: [s * len / 2, .022, 0], flat: 1 }); return k.pop(); }
export function antenna(k, at, len = 1.9, lean = .08) { const h = k.hue; k.cyl(.035, .05, .10, { ...h.dark, at: [at[0], at[1] + .05, at[2]], seg: 8 }); k.cyl(.02, .025, .10, { ...h.steel, at: [at[0], at[1] + .14, at[2]], seg: 6 }); k.push([at[0], at[1] + .18, at[2]], [0, 0, lean]).cyl(.0035, .008, len, { ...h.dark, at: [0, len / 2, 0], seg: 4, b: 0, keep: 1 }).pop(); return k; }
// Headlight with a brush guard, facing +x.
export function lamp(k, at, r = .09, o = {}) { const h = k.hue; k.push(at, [0, 0, -HP]); k.cyl(r * 1.12, r * .8, r * 1.1, { ...(o.m ?? h.dark), at: [0, -r * .5, 0], seg: 14, keep: 1 }); k.cyl(r * .95, r * .95, .012, { ...h.lamp, e: o.e ?? h.lamp.e, at: [0, r * .08, 0], seg: 14, b: 0, keep: 1 }); k.pop(); if (o.guard && !k.lod) for (const z of [-.6, 0, .6]) k.tube([[at[0] - r, at[1] + r * 1.3, at[2] + z * r], [at[0] + r * .5, at[1] + r * 1.1, at[2] + z * r], [at[0] + r * .6, at[1], at[2] + z * r], [at[0] + r * .5, at[1] - r * 1.1, at[2] + z * r], [at[0] - r, at[1] - r * 1.3, at[2] + z * r]], .008, { ...h.dark, seg: 4, steps: 10 }); return k; }
export function tail(k, at, w = .09, hh = .07) { return k.box(.03, hh + .03, w + .03, { ...k.hue.dark, at: [at[0] + .01, at[1], at[2]] }).box(.012, hh, w, { ...k.hue.tail, at: [at[0] - .012, at[1], at[2]], keep: 1 }); }
export function shackle(k, at, s = 1) { const h = k.hue; k.box(.06, .11, .05, { ...h.dark, at: [at[0], at[1], at[2]] }); k.torus(.05, .014, { ...h.steel, w: .3, at: [at[0] + s * .05, at[1] - .03, at[2]], rot: [0, 0, 0], seg: 10, tseg: 5 }); return k; }
export function cable(k, pts, r = .016) { return k.tube(pts, r, { ...k.hue.steel, c: 0x4a4c4c, r: .6, w: .2, seg: 5, steps: pts.length * 4 }); }
export function smokePots(k, at, yaw, n = 4) { const h = k.hue; k.push(at, [0, yaw, 0]); k.box(.05, .10, n * .10 + .02, { ...h.dark, at: [-.03, -.02, 0] }); for (let i = 0; i < n; i++) k.push([.03, .02, (i - (n - 1) / 2) * .10], [0, -(i - (n - 1) / 2) * .13, .55]).push([0, 0, 0], [0, 0, -HP]).cyl(.038, .038, .20, { ...h.trim, at: [0, .06, 0], seg: 8, b: 0 }).cyl(.03, .03, .008, { ...h.pit, at: [0, .160, 0], seg: 6, b: 0 }).pop().pop(); return k.pop(); }
export const seam = (k, w, hh, at, rot) => k.box(w, hh, .012, { ...k.hue.pit, c: 0x111213, at, rot, flat: 1 }); // panel gap on a plate facing z
export { PI, HP, TAU };
