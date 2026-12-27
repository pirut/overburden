// Building geometry. Every machine is authored facing +X with its origin at the footprint centre on
// the ground, as ONE geometry per level of detail. Moving parts are "joints" posed in the vertex
// shader (see factoryview.js), so a drill or a turret is a single draw however many of them there are.
//
// BKit extends Kit with: level of detail (the same function builds both), joints, light channels,
// and hard-surface helpers (ports, hazard stripes, vents, stencils, ladders, rails).
import * as THREE from 'three';
import { Kit } from './kit.js';
import { PAL } from './config.js';

// What an emissive part means. The shader looks these up per instance.
export const CH = { ON: 0, STATUS: 1, HEAT: 2, NIGHT: 3, ALWAYS: 4, CHARGE: 5, TREAD: 6, FILL: 7 };
export const BELT_Y = .35; // top of every conveyor

const PI = Math.PI, HP = PI / 2;
const mk = base => (at, rot, x) => ({ ...base, at, rot, ...x });
export const bone = mk({ c: PAL.bone, r: .6 }), orange = mk({ c: PAL.orange, r: .5 }), deep = mk({ c: PAL.orangeDeep, r: .55 }), steel = mk({ c: PAL.steel, m: .9, r: .4 }), gun = mk({ c: 0x32383d, m: .55, r: .5 }),
  dark = mk({ c: 0x1b1f22, m: .3, r: .62, w: .35 }), rubber = mk({ c: PAL.rubber, r: .88, w: 0 }), copper = mk({ c: PAL.copper, m: .95, r: .32 }), brass = mk({ c: PAL.brass, m: .95, r: .34 }), pit = mk({ c: 0x08090a, r: .95, w: 0 }),
  conc = mk({ c: 0x83827c, r: .9, w: .25 }), ceram = mk({ c: 0x7c3b26, r: .22, w: 0 });
export const lit = (ch, c, e) => (at, rot, x) => ({ c, e, ch, w: 0, at, rot, ...x });
const cool = lit(CH.ON, PAL.lightCool, 2.6), status = lit(CH.STATUS, 0xffffff, 3.6), heat = lit(CH.HEAT, 0xff5a14, 5), core = lit(CH.ALWAYS, PAL.lightCool, 3.2), charge = lit(CH.CHARGE, 0x9fdcff, 5);

const rawOf = g => { if (g.index) g = g.toNonIndexed(); return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(g.attributes.position.count) }; };
// Outline helpers, [x, z] in plan.
export const oct = (sx, sz, c) => [[sx, -sz + c], [sx, sz - c], [sx - c, sz], [-sx + c, sz], [-sx, sz - c], [-sx, -sz + c], [-sx + c, -sz], [sx - c, -sz]];
const rect = (sx, sz) => [[sx, -sz], [sx, sz], [-sx, sz], [-sx, -sz]];
const ngon = (r, n, a0 = PI / n) => Array.from({ length: n }, (_, i) => [Math.cos(a0 + i / n * PI * 2) * r, Math.sin(a0 + i / n * PI * 2) * r]);
const inset = (p, b) => { const r = Math.max(...p.map(q => Math.max(Math.abs(q[0]), Math.abs(q[1])))); return p.map(q => [q[0] * (1 - b / r), q[1] * (1 - b / r)]); };

export class BKit extends Kit {
  constructor(lod = 0) { super(); this.lod = lod; this.joint = 0; }
  on(j) { this.joint = j; return this; }
  add(raw, o = {}) { return super.add(raw, { ...o, w: o.w ?? .42, j: o.j ?? this.joint }); }
  // lod 0 near, 1 far, 2 shadow caster. Small things vanish in the far model unless they glow or are marked keep.
  skip(o, a, b) { if (this.lod > 1) return !!o.e || a < .3 || b < .06; return this.lod > 0 && !o.keep && (o.d || (!o.e && (a < .17 || b < .045))); }
  box(w, h, d, o = {}) {
    const s = [w, h, d].sort((a, b) => b - a); if (this.skip(o, s[0], s[1])) return this;
    return this.lod || o.flat || o.e || s[0] < .09 ? this.add(rawOf(new THREE.BoxGeometry(w, h, d)), o) : super.box(w, h, d, { ...o, b: o.b ?? Math.min(.035, s[2] * .1 + .004) });
  }
  cyl(rt, rb, h, o = {}) {
    if (this.skip(o, Math.max(rt, rb) * 2, Math.min(h, Math.max(rt, rb)) * 1.5) && !(h > .6 && Math.max(rt, rb) > .035)) return this;
    const s = o.seg ?? 14; return this.lod ? super.cyl(rt, rb, h, { ...o, b: 0, seg: this.lod > 1 ? 6 : s <= 8 ? Math.min(s, 6) : Math.max(8, s * .55 | 0) }) : super.cyl(rt, rb, h, { ...o, seg: s, b: o.e ? 0 : o.b ?? Math.min(.03, Math.min(rt, rb, h) * .12) });
  }
  lathe(pts, o = {}) {
    const s = o.seg ?? 20; if (this.lod > 1) { const r = Math.max(...pts.map(p => p[0])), y = pts.map(p => p[1]), a = Math.min(...y), b = Math.max(...y); if (o.e || r < .16 || b - a < .12) return this; pts = pts.length > 5 ? pts.filter((p, i) => i === 0 || i === pts.length - 1 || i % 2) : pts; }
    return super.lathe(pts, { ...o, w: o.w ?? .22, seg: this.lod > 1 ? 8 : this.lod ? Math.max(8, s * .55 | 0) : s });
  }
  sphere(r, o = {}) { if (this.skip(o, r * 2, r)) return this; const s = o.seg ?? 14; return super.sphere(r, { ...o, seg: this.lod ? Math.max(6, s * .5 | 0) : s }); }
  torus(r, t, o = {}) { if (this.skip(o, r * 2, t * 2)) return this; const s = o.seg ?? 18; return super.torus(r, t, { ...o, seg: this.lod > 1 ? 8 : this.lod ? Math.max(8, s * .55 | 0) : s, tseg: this.lod ? 3 : o.tseg ?? 6 }); }
  tube(pts, r, o = {}) { if (this.skip(o, 9, r * 2.4)) return this; return super.tube(pts, r, { seg: this.lod ? 3 : 6, steps: this.lod ? pts.length : pts.length * 3, ...o }); }
  extrude(p, d, o = {}) { return super.extrude(p, d, this.lod ? { ...o, b: 0 } : o); }
  gear(r, t, n, o = {}) { return this.lod ? this.push(o.at, o.rot).cyl(r * .92, r * .92, t, { ...o, seg: 12, at: [0, 0, 0], rot: [HP, 0, 0], keep: 1 }).pop() : super.gear(r, t, n, { b: .008, ...o }); }
  bolts(pts, r = .022, o = {}) { if (!this.lod) for (const at of pts) this.add(rawOf(new THREE.CylinderGeometry(r, r, r * 1.2, 6)), { ...steel(at, o.rot), ...o, at }); return this; }
  // Flat convex polygon in XY facing +Z.
  poly(p, o) { if (this.lod > 1) return this; const pos = [], nor = [], wear = []; for (let i = 1; i < p.length - 1; i++) for (const q of [p[0], p[i], p[i + 1]]) { pos.push(q[0], q[1], 0); nor.push(0, 0, 1); wear.push(0); } return pos.length ? this.add({ pos, nor, wear }, o) : this; }
  // One quad with a given normal; winding is fixed for you. ext = [u,v] per corner.
  quad(a, b, c, d, n, o = {}, ext) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] > 0;
    const q = f ? [a, b, c, a, c, d] : [a, c, b, a, d, c], e = ext && (f ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]), l = Math.hypot(...n), r = { pos: [], nor: [], wear: [], ext: ext ? [] : null };
    q.forEach((p, i) => { r.pos.push(...p); r.nor.push(n[0] / l, n[1] / l, n[2] / l); r.wear.push(0); if (e) r.ext.push(...ext[e[i]]); }); return this.add(r, o);
  }
  // Stack of plan outlines [{p:[[x,z]...], y, edge}] joined by flat facets, capped on top (and below if bottom).
  loft(rings, o = {}) {
    const pos = [], nor = [], wear = [], n = rings[0].p.length, tri = (a, b, c, N, w) => { const x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (const q of x * N[0] + y * N[1] + z * N[2] > 0 ? [a, b, c] : [a, c, b]) { pos.push(...q); nor.push(...N); wear.push(w); } };
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) {
      const A = rings[r], B = rings[r + 1], j = (i + 1) % n, a = [A.p[i][0], A.y, A.p[i][1]], b = [A.p[j][0], A.y, A.p[j][1]], c = [B.p[j][0], B.y, B.p[j][1]], d = [B.p[i][0], B.y, B.p[i][1]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...N); if (l < 1e-9) continue; N = N.map(q => q / l);
      const mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, dy = B.y - A.y; if ((N[0] * mx + N[2] * mz || N[1] * (Math.hypot(...B.p[i]) < Math.hypot(...A.p[i]) ? 1 : -1) * Math.sign(dy || 1)) < -1e-7) N = N.map(q => -q); if (o.inner) N = N.map(q => -q);
      const w = B.edge ? 1 : 0; tri(a, b, c, N, w); tri(a, c, d, N, w);
    }
    const cap = (R, y) => { for (let i = 1; i < n - 1; i++) tri(...[0, i, i + 1].map(q => [R.p[q][0], R.y, R.p[q][1]]), [0, y, 0], 0); };
    if (o.top !== false) cap(rings.at(-1), 1); if (o.bottom) cap(rings[0], -1);
    return this.add({ pos, nor, wear }, o);
  }
  // Straight or tapered block from a plan outline, with a worn bevel on the top edge.
  prism(p, y0, y1, o = {}) { const b = this.lod ? 0 : o.bv ?? .035, t = o.taper ? inset(p, o.taper) : p; return this.loft(b ? [{ p, y: y0 }, { p: t, y: y1 - b }, { p: inset(t, b), y: y1, edge: 1 }] : [{ p, y: y0 }, { p: t, y: y1 }], o); }

  // ---- details -------------------------------------------------------------------------------------
  // Yellow and black diagonal stripes on a w×h plate facing +Z.
  hazard(w, h, o = {}) {
    if (this.lod > 1 || this.lod && h < .07) return this; const p = Math.min(.24, Math.max(h * .9, .1)), cut = (P, x, s) => { const R = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], A = (a[0] - x) * s >= 0, B = (b[0] - x) * s >= 0; if (A) R.push(a); if (A !== B) { const t = (x - a[0]) / (b[0] - a[0]); R.push([x, a[1] + (b[1] - a[1]) * t]); } }); return R; };
    this.push(o.at, o.rot); let k = 0; for (let x = -w / 2 - h; x < w / 2; x += p / 2, k++) { const P = cut(cut([[x, -h / 2], [x + p / 2, -h / 2], [x + p / 2 + h, h / 2], [x + h, h / 2]], -w / 2, 1), w / 2, -1); if (P.length > 2) this.poly(P, { c: k % 2 ? 0x141516 : PAL.hazard, r: .6, w: .5, at: [0, 0, .008] }); }
    return this.pop();
  }
  // Block stencil characters, facing +Z, h tall: chamfered corners, a break in every closed loop.
  stencil(str, h, o = {}) {
    if (this.lod > 1 || this.lod && h < .3) return this; const S = { 0: 'AbcDef', 1: 'i', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'Afgedc', 7: 'abc', 8: 'AbcDefg', 9: 'AbfgcD', A: 'Abcefg', C: 'afed', E: 'afged', F: 'afge', H: 'bcefg', L: 'fed', P: 'Abefg', R: 'Abefgc' }, w = .62, t = .2, c = .13, X = w / 2, Y = .5, g = .055, m = t * .45;
    const bar = s => [[-X + c, Y * s], [X - c, Y * s], [X, (Y - c) * s], [X, (Y - t) * s], [-X, (Y - t) * s], [-X, (Y - c) * s]], half = (s, k) => [[g * k, Y * s], [(X - c) * k, Y * s], [X * k, (Y - c) * s], [X * k, (Y - t) * s], [g * k, (Y - t) * s]], post = (x, a, b) => [[x, a], [x + t, a], [x + t, b], [x, b]];
    const G = { a: [bar(1)], d: [bar(-1)], A: [half(1, 1), half(1, -1)], D: [half(-1, 1), half(-1, -1)], g: [[[-X, -m], [X, -m], [X, m], [-X, m]]], i: [post(-t / 2, -Y, Y)] };
    this.push(o.at, o.rot); [...str].forEach((q, i) => { const x = (i - (str.length - 1) / 2) * w * 1.28; const L = S[q] ?? '', mid = L.includes('g') ? m : 0, U = { f: -X, b: X - t }, D = { e: -X, c: X - t }, foot = /[aA]/.test(L) ? 0 : t, base = /[dD]/.test(L) ? 0 : t; for (const s of L) for (let P of s in U ? [post(U[s], mid, Y - t + foot)] : s in D ? [post(D[s], -Y + t - base, -mid)] : G[s]) { P = P.map(v => [(v[0] + x) * h, v[1] * h]); if ((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) < 0) P.reverse(); this.poly(P, { c: 0x24282b, r: .8, w: .5, at: [0, 0, .007], ...o.mat }); } });
    return this.pop();
  }
  // Recessed louvre panel facing +Z.
  vent(w, h, n, o = {}) {
    if (this.lod > 1) return this; this.push(o.at, o.rot); this.box(w, h, .02, pit([0, 0, .002], undefined, { flat: 1, keep: 1 }));
    if (!this.lod) { for (let i = 0; i < n; i++) this.box(w * .94, h / n * .5, .012, { ...gun([0, h / 2 - (i + .5) * h / n, .025], [.6, 0, 0]), flat: 1, ...o.mat }); const f = o.frame ?? bone; this.box(w + .06, .035, .04, f([0, h / 2 + .015, .012])).box(w + .06, .035, .04, f([0, -h / 2 - .015, .012])).box(.035, h, .04, f([w / 2 + .015, 0, .012])).box(.035, h, .04, f([-w / 2 - .015, 0, .012])); }
    return this.pop();
  }
  // Belt-height hatch facing +X at local z = 0: this is where items go in.
  port(w, x, z, ry, o = {}) {
    const c = o.c ?? orange; this.push([x, 0, z], [0, ry, 0]); if (this.lod > 1) return this.box(.13, .5, w + .2, c([.02, .52, 0])).pop();
    this.box(.03, .36, w, pit([-.01, .5, 0], undefined, { flat: 1, keep: 1 }));
    this.box(.13, .09, w + .2, c([.02, .73, 0])).box(.13, .5, .09, c([.02, .5, w / 2 + .055])).box(.13, .5, .09, c([.02, .5, -w / 2 - .055])).box(.12, .06, w + .1, dark([.02, .29, 0]));
    this.box(.02, .028, w * .82, cool([.088, .735, 0]));
    if (!this.lod) for (let n = Math.round(w / .15), i = 0; i < n; i++) this.box(.012, .2, w / n * .86, rubber([.02, .585, (i + .5) / n * w - w / 2], [0, 0, (i * 37 % 5 - 2) * .05], { flat: 1 }));
    return this.pop();
  }
  ladder(h, o = {}) { this.push(o.at, o.rot); for (const s of [-1, 1]) this.box(.035, h, .035, steel([0, h / 2, s * .16], undefined, { keep: 1 })); if (!this.lod) for (let y = .18; y < h; y += .26) this.box(.026, .026, .32, steel([0, y, 0], undefined, { flat: 1 })); return this.pop(); }
  // Handrail through ground points [[x,z]...] at height y.
  rail(pts, y, o = {}) {
    if (this.lod > 1) return this; const m = o.mat ?? orange, h = o.h ?? .42; for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]; if (i || !o.open) this.box(.035, h, .035, m([x, y + h / 2, z], undefined, { flat: 1 })); else this.box(.035, h, .035, m([x, y + h / 2, z], undefined, { flat: 1 }));
      const q = pts[i + 1] ?? (o.loop ? pts[0] : null); if (!q) continue; const dx = q[0] - x, dz = q[1] - z, l = Math.hypot(dx, dz), a = -Math.atan2(dz, dx);
      this.box(l + .03, .035, .035, m([x + dx / 2, y + h, z + dz / 2], [0, a, 0], { flat: 1, keep: 1 })); this.box(l, .022, .022, steel([x + dx / 2, y + h * .52, z + dz / 2], [0, a, 0], { flat: 1, d: 1 }));
    } return this;
  }
  // Skid feet at the corners of a footprint.
  feet(s, sz = s, h = .1) { for (const x of [-1, 1]) for (const z of [-1, 1]) this.box(.34, h, .34, dark([x * s, h / 2, z * sz])); return this; }
  geometry() {
    const g = super.geometry(), n = g.attributes.position.count, E = new Float32Array(n * 4); let i = 0;
    for (const { raw, o } of this.parts) { const c = raw.pos.length / 3; for (let j = 0; j < c; j++, i++) { E[i * 4] = o.ch ?? 0; E[i * 4 + 1] = o.j ?? 0; if (raw.ext) { E[i * 4 + 2] = raw.ext[j * 2]; E[i * 4 + 3] = raw.ext[j * 2 + 1]; } } }
    g.setAttribute('aExt', new THREE.BufferAttribute(E, 4)); return weld(g);
  }
}
// Kit emits triangle soup; two triangles in a row that share an edge become an indexed quad (a third fewer vertices).
function weld(g) {
  const names = Object.keys(g.attributes), P = g.attributes.position.array, N = g.attributes.normal.array, n = P.length / 3, same = (a, b) => { for (let k = 0; k < 3; k++) if (Math.abs(P[a * 3 + k] - P[b * 3 + k]) > 1e-6 || Math.abs(N[a * 3 + k] - N[b * 3 + k]) > 1e-4) return false; return true; };
  const keep = new Uint32Array(n), index = new Uint32Array(n); let m = 0; const put = i => { keep[m] = i; return m++; };
  for (let i = 0; i < n; i += 3) {
    const a = index[i] = put(i), b = index[i + 1] = put(i + 1), c = index[i + 2] = put(i + 2); if (i + 5 >= n) continue; let hit = 0;
    for (let k = 3; k < 6; k++) { const v = i + k; if (same(v, i)) index[v] = a; else if (same(v, i + 1)) index[v] = b; else if (same(v, i + 2)) index[v] = c; else { index[v] = 0xffffffff; hit++; } }
    if (hit <= 1) { for (let k = 3; k < 6; k++) if (index[i + k] === 0xffffffff) index[i + k] = put(i + k); i += 3; }
  }
  const o = new THREE.BufferGeometry(); for (const k of names) { const s = g.attributes[k], z = s.itemSize, A = new Float32Array(m * z); for (let i = 0; i < m; i++) for (let j = 0; j < z; j++) A[i * z + j] = s.array[keep[i] * z + j]; o.setAttribute(k, new THREE.BufferAttribute(A, z)); }
  o.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(index) : index, 1)); o.computeBoundingSphere(); o.computeBoundingBox(); return o;
}

// ---- joints ------------------------------------------------------------------------------------------
// {p pivot, a axis, k 'rot'|'slide'|'crank'|'push', c how the four pose channels mix into the value, up parent joint}
const J = (k, p, a, c, up = 0) => ({ k, p, a, c, up });
export const ARM = { h: .56, l1: .74, l2: .7, drop: .27 }; // loader arm link lengths
export const GUN = { turret: { y: 1.86, len: 1.72, side: .19 }, mortar: { y: 1.62, len: .95 }, tesla: { y: 4.86 } };
export const RIGS = {
  inserter: [J('rot', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0]), J('rot', [0, ARM.h, 0], [0, 0, 1], [0, 1, 0, 0], 1), J('rot', [ARM.l1, ARM.h, 0], [0, 0, 1], [0, 0, 1, 0], 2), J('rot', [ARM.l1 + ARM.l2, ARM.h, 0], [0, 0, 1], [0, -1, -1, 0], 3), J('slide', [0, 0, 0], [0, 0, 1], [0, 0, 0, 1], 4), J('slide', [0, 0, 0], [0, 0, -1], [0, 0, 0, 1], 4)],
  drill: [J('slide', [0, 0, 0], [0, 1, 0], [0, 1, 0, 0]), J('rot', [.05, 0, 0], [0, 1, 0], [-1, 0, 0, 0], 1), J('slide', [0, 0, 0], [.6, .5, 1], [0, 0, 1, 0]), J('rot', [-.68, .93, .62], [0, 0, 1], [.7, 0, 0, 0], 3), J('slide', [0, 0, 0], [0, 0, 1], [0, 0, 0, 1])],
  furnace: [J('slide', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0])],
  assembler: [J('slide', [0, 0, 0], [1, 0, 0], [1, 0, 0, 0]), J('slide', [0, 0, 0], [0, 0, 1], [0, 1, 0, 0], 1), J('slide', [0, 0, 0], [0, 1, 0], [0, 0, 1, 0], 2), J('rot', [0, 0, 0], [0, 1, 0], [0, 0, 0, 1], 3), J('rot', [-1.02, 2.42, -.72], [0, 1, 0], [0, 0, 0, .5])],
  generator: [J('rot', [-.02, .98, 0], [0, 0, 1], [-1, 0, 0, 0]), J('crank', [0, 0, 0], [.2, 0, 0], [1, 0, 0, 0]), J('rot', [-.62, 1.32, -.42], [0, 1, 0], [0, 1, 0, 0])],
  lab: [J('rot', [.28, 0, 0], [0, 1, 0], [1, 0, 0, 0]), J('rot', [.28, 0, 0], [0, 1, 0], [0, 1, 0, 0]), J('slide', [0, 0, 0], [0, 1, 0], [0, 0, 1, 0], 2), J('rot', [-1.05, 0, -.72], [0, 1, 0], [0, .35, 0, 0])],
  turret: [J('rot', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0]), J('rot', [0, GUN.turret.y, 0], [0, 0, 1], [0, 1, 0, 0], 1), J('push', [0, 0, 0], [-1, 0, 0], [0, 0, 1, 0], 2), J('push', [0, 0, 0], [-1, 0, 0], [0, 0, -1, 0], 2), J('rot', [-.12, GUN.turret.y - .02, -.55], [0, 0, 1], [0, 0, 0, 1], 2)],
  mortar: [J('rot', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0]), J('rot', [-.1, GUN.mortar.y, 0], [0, 0, 1], [0, 1, 0, 0], 1), J('push', [0, 0, 0], [-1, 0, 0], [0, 0, 1, 0], 2)],
  tesla: [J('rot', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0]), J('rot', [0, 0, 0], [0, 1, 0], [-1.6, 0, 0, 0])],
  splitter: [J('rot', [0, 0, 0], [0, 1, 0], [0, 1, 0, 0])],
  gate: [J('slide', [0, 0, 0], [0, 1, 0], [1, 0, 0, 0])], chest: [], motorpool: [], locker: [J('rot', [.4, 0, .4], [0, 1, 0], [-1, 0, 0, 0]), J('rot', [.4, 0, -.4], [0, 1, 0], [1, 0, 0, 0])],
  core: [J('rot', [-1.05, 0, 1.05], [0, 1, 0], [1, 0, 0, 0]), J('rot', [0, 0, 0], [0, 1, 0], [0, 1, 0, 0]), J('rot', [0, 0, 0], [0, 1, 0], [0, -.7, 0, 0])],
};
export function rigUniforms(type) {
  const P = new Float32Array(32), A = new Float32Array(32), C = new Float32Array(32), K = { rot: 0, slide: 1, crank: 2, push: 3 };
  (RIGS[type] ?? []).forEach((j, i) => { P.set([...j.p, j.up], i * 4 + 4); const l = j.k === 'rot' ? Math.hypot(...j.a) : 1; A.set([j.a[0] / l, j.a[1] / l, j.a[2] / l, K[j.k]], i * 4 + 4); C.set(j.c, i * 4 + 4); });
  return { uJP: { value: P }, uJA: { value: A }, uJC: { value: C } };
}

// ---- models --------------------------------------------------------------------------------------------
const treadMat = { c: 0x1a1b1d, r: .85, w: 0, ch: CH.TREAD };
const tread = (k, x0, x1, y0, y1, w = .84, u0 = x0, u1 = x1) => k.quad([x0, y0, -w / 2], [x0, y0, w / 2], [x1, y1, w / 2], [x1, y1, -w / 2], [-(y1 - y0), x1 - x0, 0], treadMat, [[u0, -1], [u0, 1], [u1, 1], [u1, -1]]);

function belt(k) {
  tread(k, -.5, .5, BELT_Y, BELT_Y);
  for (const s of [-1, 1]) {
    k.box(1, .1, .075, bone([0, .375, s * .462], undefined, { b: .014 })); k.box(1, .11, .05, gun([0, .27, s * .455], undefined, { flat: 1 }));
    k.box(.07, .3, .06, dark([.25, .13, s * .43], undefined, { flat: 1, keep: 1 })); k.box(.16, .025, .13, dark([.25, .012, s * .43], undefined, { flat: 1 }));
    k.box(.14, .104, .02, orange([-.25, .375, s * .497], undefined, { flat: 1 })); k.bolts([[.12, .27, s * .487], [.38, .27, s * .487]], .018, { rot: [HP, 0, 0] });
  }
  if (!k.lod) { for (const x of [-.36, -.02, .32]) k.cyl(.05, .05, .84, { ...steel([x, .275, 0], [HP, 0, 0]), seg: 7, b: 0 }); k.box(1, .015, .8, rubber([0, .205, 0], undefined, { flat: 1 })); }
  k.box(.05, .05, .84, dark([.25, .2, 0], undefined, { flat: 1 }));
}
// Quarter turn: enters from the side s (-1 left, +1 right of travel), leaves through +X.
function curve(k, s) {
  const n = k.lod ? 5 : 8, C = [.5, s * .5], at = (r, f) => { const a = f * HP; return [C[0] - r * Math.cos(a), C[1] - s * r * Math.sin(a)]; };
  const arc = (r0, r1, y0, y1, o, top = true) => { for (let i = 0; i < n; i++) { const a = at(r0, i / n), b = at(r0, (i + 1) / n), c = at(r1, (i + 1) / n), d = at(r1, i / n), v = (p, y) => [p[0], y, p[1]], m = (i + .5) / n * HP, N = [-Math.cos(m), 0, -s * Math.sin(m)]; if (top) k.quad(v(a, y1), v(b, y1), v(c, y1), v(d, y1), [0, 1, 0], o); k.quad(v(d, y0), v(c, y0), v(c, y1), v(d, y1), N, o); k.quad(v(a, y0), v(b, y0), v(b, y1), v(a, y1), N.map(q => -q), o); } };
  for (let i = 0; i < n; i++) { const f0 = i / n, f1 = (i + 1) / n, a = at(.08, f0), b = at(.92, f0), c = at(.92, f1), d = at(.08, f1); k.quad([a[0], BELT_Y, a[1]], [b[0], BELT_Y, b[1]], [c[0], BELT_Y, c[1]], [d[0], BELT_Y, d[1]], [0, 1, 0], treadMat, [[f0 - .5, -1], [f0 - .5, 1], [f1 - .5, 1], [f1 - .5, -1]]); }
  arc(.925, .999, .325, .425, { ...bone(), w: .9 }); arc(.93, .98, .215, .325, gun(), false); arc(.004, .078, .325, .425, { ...bone(), w: .9 }); arc(.02, .07, .0, .325, gun(), false);
  for (const f of [.2, .5, .8]) { const p = at(.955, f); k.box(.07, .3, .07, dark([p[0], .13, p[1]], [0, f * HP * s, 0], { flat: 1, keep: 1 })); }
  { const p = at(1, .5); k.box(.02, .104, .15, orange([p[0], .375, p[1]], [0, s * HP / 2, 0], { flat: 1 })); }
  if (!k.lod) for (const f of [.12, .37, .62, .87]) { const p = at(.5, f); k.cyl(.045, .045, .82, { ...steel([p[0], .285, p[1]], [HP, 0, s * f * HP + HP]), seg: 6, b: 0 }); }
}
function splitter(k) {
  tread(k, -.5, .5, BELT_Y, BELT_Y); for (const s of [-1, 1]) k.quad([-.42, BELT_Y + .004, 0], [.42, BELT_Y + .004, 0], [.42, BELT_Y + .004, s * .5], [-.42, BELT_Y + .004, s * .5], [0, 1, 0], treadMat, [[0, -1], [0, 1], [.5, 1], [.5, -1]]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box(.13, .6, .13, orange([x * .435, .3, z * .435])); k.box(.17, .05, .17, dark([x * .43, .025, z * .43])); k.box(.1, .02, .1, steel([x * .435, .61, z * .435])); }
  for (const s of [-1, 1]) { k.box(.76, .07, .09, bone([0, .575, s * .44])); k.box(.09, .07, .76, bone([s * .44, .575, 0])); k.box(.76, .1, .04, gun([0, .26, s * .46], undefined, { flat: 1 })); }
  k.box(.86, .045, .1, dark([0, .578, 0])).box(.1, .045, .86, dark([0, .578, 0])); k.cyl(.2, .22, .08, { ...bone([0, .6, 0]), seg: 12 });
  k.on(1); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.2, .03, .07, orange([Math.cos(a) * .12, .655, Math.sin(a) * .12], [0, -a, 0])); } k.cyl(.06, .07, .07, { ...steel([0, .665, 0]), seg: 8 }); k.on(0);
  k.box(.03, .03, .16, status([.485, .575, 0]));
}
function tunnel(k) {
  const dive = x => { const q = Math.max(0, (x + .2) / .7); return BELT_Y - .62 * q * q * (3 - 2 * q); }, N = k.lod ? 3 : 7; tread(k, -.5, -.2, BELT_Y, BELT_Y); for (let i = 0; i < N; i++) { const a = -.2 + i / N * .5, b = -.2 + (i + 1) / N * .5; tread(k, a, b, dive(a), dive(b)); } k.box(.8, .02, .84, pit([.08, .004, 0], undefined, { flat: 1 }));
  for (const s of [-1, 1]) { k.extrude([[-.5, 0], [.5, 0], [.5, .34], [.1, .62], [-.36, .62], [-.36, .4], [-.5, .4]], .1, { ...bone([0, 0, s * .44]), b: .014 }); k.push([-.13, .5, s * .492], [0, s < 0 ? PI : 0, 0]).stencil('14', .14, {}).pop(); k.box(.5, .05, .02, orange([.05, .12, s * .495], undefined, { flat: 1 })); }
  k.quad([.5, .33, -.4], [.5, .33, .4], [.1, .61, .4], [.1, .61, -.4], [.28, .4, 0], { ...orange(), w: .5 }); k.box(.46, .05, .8, orange([-.13, .6, 0])); k.box(.03, .32, .8, dark([.48, .17, 0], undefined, { flat: 1, keep: 1 }));
  k.hazard(.78, .1, { at: [-.375, .575, 0], rot: [0, -HP, 0] }); k.box(.06, .11, .8, dark([-.34, .575, 0]));
  k.push([.3, .485, 0], [0, 0, -.61]); for (const z of [-.24, 0, .24]) k.box(.3, .02, .1, gun([0, .0, z], undefined, { flat: 1, d: 1 })); k.pop();
  k.box(.02, .03, .3, cool([-.41, .505, 0]));
}
function inserter(k) {
  const { h, l1, l2 } = ARM;
  k.prism(oct(.42, .42, .12), 0, .09, dark()); k.prism(oct(.35, .35, .1), .09, .17, bone()); k.bolts([[.33, .1, .33], [-.33, .1, .33], [.33, .1, -.33], [-.33, .1, -.33]], .028); k.box(.16, .015, .3, orange([.27, .176, 0], undefined, { flat: 1, d: 1 }));
  k.cyl(.2, .23, .14, { ...gun([0, .24, 0]), seg: 14 }); k.box(.1, .1, .16, status([-.36, .13, 0], undefined, { scale: [.25, .5, 1] }));
  k.on(1); k.cyl(.19, .2, .1, { ...orange([0, .35, 0]), seg: 14 }); for (const s of [-1, 1]) k.extrude([[-.15, 0], [.15, 0], [.09, .27], [-.09, .27]], .05, { ...orange([0, .38, s * .115]), b: .01 }); k.box(.22, .16, .16, bone([-.2, .47, 0])); k.box(.05, .1, .1, dark([-.32, .47, 0], undefined, { d: 1 }));
  k.on(2); k.cyl(.075, .075, .3, { ...steel([0, h, 0], [HP, 0, 0]), seg: 12 }); for (const s of [-1, 1]) k.extrude([[-.05, -.07], [l1 * .55, -.085], [l1 + .03, -.05], [l1 + .03, .05], [l1 * .5, .1], [-.05, .07]], .035, { ...orange([0, h, s * .06]), b: .008 }); k.box(l1 * .6, .05, .09, dark([l1 * .45, h, 0], undefined, { flat: 1 }));
  k.cyl(.028, .028, .34, { ...bone([l1 * .36, h + .12, 0], [0, 0, HP + .06]), seg: 8 }).cyl(.014, .014, .3, { ...steel([l1 * .68, h + .1, 0], [0, 0, HP + .1]), seg: 6, b: 0 });
  k.on(3); k.cyl(.06, .06, .21, { ...steel([l1, h, 0], [HP, 0, 0]), seg: 12 }); k.box(l2 * .86, .085, .095, bone([l1 + l2 * .5, h, 0], undefined, { b: .02 })); k.box(l2 * .3, .02, .1, orange([l1 + l2 * .45, h + .035, 0], undefined, { d: 1 })); k.tube([[l1 - .02, h + .05, .1], [l1 + .1, h + .13, .085], [l1 + l2 * .5, h + .075, .06], [l1 + l2 * .82, h + .03, .05]], .013, rubber());
  k.on(4); const x = l1 + l2; k.cyl(.05, .05, .17, { ...steel([x, h, 0], [HP, 0, 0]), seg: 10 }); k.cyl(.045, .055, .1, { ...dark([x, h - .07, 0]), seg: 10 }); k.box(.12, .04, .24, orange([x, h - .13, 0]));
  k.on(5); k.box(.09, .15, .022, steel([x, h - .21, .1], undefined, { keep: 1 })).box(.09, .022, .05, rubber([x, h - .28, .085], undefined, { flat: 1 })); k.on(6); k.box(.09, .15, .022, steel([x, h - .21, -.1], undefined, { keep: 1 })).box(.09, .022, .05, rubber([x, h - .28, -.085], undefined, { flat: 1 })); k.on(0);
}
function chest(k) {
  k.box(.9, .08, .9, dark([0, .05, 0])); k.box(.84, .64, .84, bone([0, .42, 0], undefined, { b: .03 }));
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box(.12, .76, .12, orange([x * .4, .42, z * .4], undefined, { b: .016 })); }
  k.box(.9, .09, .9, orange([0, .78, 0], undefined, { b: .025 })); k.box(.72, .05, .72, bone([0, .84, 0], undefined, { b: .02 })); k.box(.5, .02, .1, dark([0, .868, .0], undefined, { flat: 1 }));
  for (let i = 0; i < 4; i++) { const a = i * HP; k.push([0, 0, 0], [0, a, 0]); if (i !== 0) { for (const z of [-.18, 0, .18]) k.box(.03, .46, .06, bone([.425, .42, z], undefined, { flat: 1 })); }
    k.box(.03, .06, .16, steel([.455, .74, 0], undefined, { flat: 1 })); k.pop(); }
  k.push([.425, .42, 0], [0, HP, 0]); k.box(.44, .48, .02, dark([0, 0, 0], undefined, { flat: 1, keep: 1 })); k.quad([-.17, -.19, .014], [-.05, -.19, .014], [-.05, .19, .014], [-.17, .19, .014], [0, 0, 1], { c: PAL.lightCool, e: 2.2, ch: CH.FILL, w: 0 }, [[0, 0], [0, 0], [1, 0], [1, 0]]); k.stencil('02', .165, { at: [.095, .07, .012], mat: { c: PAL.bone } }); k.box(.18, .03, .01, orange([.09, -.13, .014], undefined, { flat: 1, d: 1 })); k.pop();
}
function auger(k, r, core, y0, y1, turns, o) {
  const n = k.lod ? turns * 6 : turns * 14, h = y1 - y0, R = t => r * Math.min(1, .25 + t * 2.1); k.cyl(core, core * .5, h, { ...steel([0, y0 + h / 2, 0]), seg: 8, b: 0 });
  for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, a0 = t0 * turns * PI * 2, a1 = t1 * turns * PI * 2, p = (t, a, q, dy) => [Math.cos(a) * q, y0 + t * h + dy, Math.sin(a) * q], th = .035;
    k.quad(p(t0, a0, core * .6, 0), p(t0, a0, R(t0), 0), p(t1, a1, R(t1), 0), p(t1, a1, core * .6, 0), [0, 1, 0], o); k.quad(p(t0, a0, core * .6, -th), p(t0, a0, R(t0), -th), p(t1, a1, R(t1), -th), p(t1, a1, core * .6, -th), [0, -1, 0], o); if (!k.lod) k.quad(p(t0, a0, R(t0), -th), p(t0, a0, R(t0), 0), p(t1, a1, R(t1), 0), p(t1, a1, R(t1), -th), [Math.cos(a0), 0, Math.sin(a0)], { ...steel(), w: 1 }); }
}
function drill(k) {
  // skid: an open ring so the hole in the ground stays visible
  for (const s of [-1, 1]) { k.box(1.86, .2, .24, gun([0, .2, s * .8])); k.box(.24, .2, 1.4, gun([s * .81, .2, 0])); k.hazard(1.3, .12, { at: [0, .21, s * .925], rot: [0, s > 0 ? 0 : PI, 0] }); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.prism(oct(.17, .17, .05).map(p => [p[0] + x * .8, p[1] + z * .8]), 0, .06, dark(), {}); k.cyl(.055, .055, .26, { ...steel([x * .8, .18, z * .8]), seg: 8 }); k.cyl(.1, .1, .16, { ...orange([x * .8, .38, z * .8]), seg: 10 }); }
  k.cyl(.46, .56, .06, { ...conc([.05, .03, 0]), seg: 11, c: 0x3a3632 }).cyl(.36, .36, .02, { ...pit([.05, .066, 0]), seg: 11, b: 0 });
  // derrick: four raked legs meeting under the crown
  const legs = [[.72, .66], [.72, -.66], [-.52, .66], [-.52, -.66]]; for (const [x, z] of legs) { const tx = .05 + (x - .05) * .3, tz = z * .42, dx = tx - x, dz = tz - z, dy = 1.86, l = Math.hypot(dx, dy, dz); k.push([(x + tx) / 2, .3 + dy / 2, (z + tz) / 2], [Math.atan2(dz, dy), 0, -Math.asin(dx / l)]); k.box(.1, l, .1, orange([0, 0, 0])); k.pop(); }
  const at = f => legs.map(([x, z]) => [x + (.05 + (x - .05) * .3 - x) * f, z + (z * .42 - z) * f]); for (const f of [.36, .68]) { const q = at(f), y = .3 + 1.86 * f; for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3]]) { const l = Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]); k.box(a + b === 2 || a + b === 4 ? l : .05, .05, a + b === 2 || a + b === 4 ? .05 : l, steel([(q[a][0] + q[b][0]) / 2, y, (q[a][1] + q[b][1]) / 2], undefined, { flat: 1, keep: 1 })); } }
  k.prism(oct(.36, .4, .1).map(p => [p[0] + .05, p[1]]), 2.12, 2.42, bone(), {}); k.box(.5, .05, .58, dark([.05, 2.12, 0])); k.cyl(.15, .17, .16, { ...orange([.05, 2.5, 0]), seg: 12 }); k.cyl(.05, .05, .06, { ...status([.05, 2.6, 0]), seg: 8 }); k.stencil('03', .2, { at: [.05, 2.27, .402] }); k.stencil('03', .2, { at: [.05, 2.27, -.402], rot: [0, PI, 0] }); k.vent(.36, .16, 3, { at: [.412, 2.26, 0], rot: [0, HP, 0] });
  // carriage + boring head
  k.on(1); k.box(.42, .26, .5, bone([.05, 1.62, 0])); k.cyl(.13, .13, .22, { ...gun([.05, 1.84, 0]), seg: 10 }); k.cyl(.19, .19, .1, { ...orange([.05, 1.45, 0]), seg: 12 }); k.tube([[-.1, 1.7, .2], [-.4, 1.95, .3], [-.6, 1.5, .35], [-.66, 1.12, .3]], .032, rubber(undefined, undefined, { keep: 1 }));
  k.on(2); k.push([.05, 0, 0]); auger(k, .34, .085, -.12, 1.36, 3, { ...steel(), c: 0x565c62, w: .5 }); k.cyl(.1, .1, .18, { ...steel([0, 1.36, 0]), seg: 6 }); k.pop();
  // engine at the back with a belt drive you can watch turn
  k.on(3); k.box(.42, .58, 1.06, orange([-.72, .62, -.02], undefined, { b: .04 })); k.box(.36, .12, .8, bone([-.72, .97, -.06])); k.vent(.62, .3, 5, { at: [-.935, .66, -.05], rot: [0, -HP, 0], frame: dark }); k.cyl(.045, .045, .44, { ...gun([-.82, 1.22, -.36]), seg: 8 }).cyl(.06, .05, .1, { ...dark([-.82, 1.46, -.36]), seg: 8 }); k.box(.2, .1, .2, dark([-.62, 1.06, .1]));
  k.on(4); k.gear(.2, .06, 10, { ...steel([-.68, .93, .62]) }); k.on(3); k.cyl(.05, .05, .2, { ...steel([-.68, .93, .55], [HP, 0, 0]), seg: 8 });
  // discharge chute out of the front at belt height
  k.on(5); k.push([.68, .56, -.48], [0, 0, -.27]); k.box(.68, .04, .5, steel([0, 0, 0])); for (const s of [-1, 1]) k.box(.68, .18, .05, orange([0, .07, s * .26])); k.pop(); k.box(.1, .16, .6, bone([.94, .36, -.48])); k.box(.02, .03, .44, cool([.995, .395, -.48])); k.hazard(.52, .08, { at: [.992, .33, -.48], rot: [0, HP, 0] }); k.box(.16, .3, .34, gun([.5, .5, -.48])); k.on(0);
}
function furnace(k) {
  k.feet(.78); k.box(1.92, .2, 1.92, gun([0, .19, 0], undefined, { b: .04 })); k.prism(oct(.94, .94, .22), .28, .82, bone(), {});
  k.port(.9, -.93, 0, PI); k.port(.8, .1, .93, -HP); k.port(.8, .1, -.93, HP); k.port(1.56, .93, 0, 0, { c: bone });
  k.lathe([[.8, .8], [.84, .9], [.86, 1.32], [.8, 1.5], [.62, 1.7], [.44, 1.76], [0, 1.76]], { c: 0x3a3f44, m: .6, r: .48, seg: 22 }); for (const [r, y, h] of [[.875, .92, .1], [.89, 1.3, .12]]) k.lathe([[r - .03, y - h / 2], [r, y - h / 2 + .015], [r, y + h / 2 - .015], [r - .03, y + h / 2]], { ...orange(), seg: 22 }); if (!k.lod) for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2 + .13; if (Math.cos(a) < .8) k.box(.05, .3, .05, steel([Math.cos(a) * .865, 1.1, Math.sin(a) * .865], [0, -a, 0], { flat: 1 })); }
  // mouth
  const mouth = [[-.34, 0], [-.34, .3], [-.22, .44], [.22, .44], [.34, .3], [.34, 0]], out = [[-.5, -.08], [-.5, .38], [-.3, .6], [.3, .6], [.5, .38], [.5, -.08]];
  k.push([.8, .84, 0], [0, HP, 0]); k.extrude(out, .32, { ...orange(), holes: [[...mouth].reverse()], b: .02 }); k.poly(mouth, heat([0, 0, -.12])); k.pop(); k.box(.36, .07, .56, dark([.86, .8, 0])); k.box(.3, .02, .34, heat([.88, .845, 0], undefined, { e: 3 }));
  // electrodes through the roof
  k.lathe([[.4, 1.76], [.42, 1.8], [.4, 1.88], [.3, 1.9]], { ...steel(), seg: 16 }); k.cyl(.27, .27, .02, { ...heat([0, 1.9, 0], undefined, { e: 3.4 }), seg: 14 });
  k.on(1); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2 + PI / 3, x = Math.cos(a) * .15, z = Math.sin(a) * .15; k.cyl(.058, .05, .74, { ...dark([x, 2.14, z], undefined, { c: 0x26282b, w: .2 }), seg: 9 }); k.cyl(.08, .08, .07, { ...copper([x, 2.34, z]), seg: 9 }); k.tube([[x, 2.42, z], [x * 1.2, 2.56, z - .12], [-.1 + i * .1, 2.4, -.55], [-.1 + i * .1, 1.85, -.72]], .024, rubber(undefined, undefined, { keep: 1 })); } k.box(.46, .06, .46, gun([0, 2.2, 0]));
  // chimney, duct, transformer
  k.on(0); k.cyl(.17, .2, 1.72, { ...bone([-.66, 1.68, -.64]), seg: 14 }); for (const y of [1.2, 1.75, 2.3]) k.cyl(.195, .195, .07, { ...orange([-.66, y, -.64]), seg: 14 }); k.cyl(.2, .2, .1, { ...dark([-.66, 2.56, -.64]), seg: 14 }).cyl(.14, .14, .02, { ...pit([-.66, 2.615, -.64]), seg: 10, b: 0 }); k.tube([[-.3, 1.62, -.3], [-.42, 1.86, -.42], [-.62, 1.92, -.6]], .11, { ...steel(), keep: 1 });
  k.box(.6, .56, .3, bone([-.58, 1.1, .78], undefined, { b: .03 })); k.box(.52, .05, .24, orange([-.58, 1.4, .78])); k.vent(.34, .34, 4, { at: [-.36, 1.12, .932] });
  k.on(0); k.box(.1, .1, .02, status([-.77, 1.24, .935])); k.box(.12, .16, .02, cool([-.77, 1.06, .935], undefined, { e: 1.2, d: 1 })); k.ladder(1.2, { at: [-.95, .8, .3], rot: [0, 0, -.08] });
}
function assembler(k) {
  k.feet(1.22, 1.22); k.box(2.9, .2, 2.9, gun([0, .19, 0], undefined, { b: .04 })); k.prism(oct(1.43, 1.43, .24), .28, .82, bone()); k.prism(oct(1.3, 1.3, .22), .82, .88, dark());
  for (let i = 0; i < 4; i++) k.port(1.5, [1.43, 0, -1.43, 0][i], [0, 1.43, 0, -1.43][i], -i * HP);
  // work bed
  k.box(1.7, .1, 1.7, steel([.12, .93, 0])); if (!k.lod) for (const z of [-.6, -.3, 0, .3, .6]) k.box(1.6, .012, .035, pit([.12, .984, z], undefined, { flat: 1 })); for (const s of [-1, 1]) { k.box(1.74, .05, .05, orange([.12, .985, s * .86])); k.box(1.5, .02, .02, cool([.12, 1.02, s * .845])); } k.box(.16, .14, .3, gun([.72, 1.03, .4])).box(.16, .14, .3, gun([.72, 1.03, -.4])); k.cyl(.3, .34, .05, { ...dark([.05, 1.0, 0]), seg: 14 });
  // frame
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box(.2, 1.86, .2, bone([x * 1.27, 1.7, z * 1.27], undefined, { b: .03 })); k.box(.26, .2, .26, orange([x * 1.27, .96, z * 1.27])); k.box(.27, .16, .27, orange([x * 1.27, 2.62, z * 1.27])); if (!k.lod) k.push([x * 1.27, 2.36, z * 1.27]).box(.06, .42, .06, steel([-x * .16, .0, 0], [0, 0, x * .8], { flat: 1 })).pop(); }
  for (const s of [-1, 1]) { k.box(2.3, .2, .16, orange([0, 2.58, s * 1.27])); k.box(2.3, .05, .07, steel([0, 2.71, s * 1.27])); k.box(.14, .16, 2.3, gun([s * 1.27, 2.58, 0])); k.box(2, .03, .05, cool([0, 2.465, s * 1.27])); }
  // gantry: bridge, carriage, quill, tool
  k.on(1); k.box(.26, .2, 2.5, bone([0, 2.66, 0], undefined, { b: .025 })); k.box(.28, .05, 2.2, orange([0, 2.78, 0])); for (const s of [-1, 1]) k.box(.42, .22, .2, gun([0, 2.72, s * 1.24])); k.on(2); k.box(.46, .4, .42, orange([0, 2.55, 0], undefined, { b: .03 })); k.box(.3, .2, .3, gun([0, 2.28, 0])); k.stencil('07', .17, { at: [0, 2.55, .212] }); k.box(.02, .06, .2, status([.24, 2.6, 0]));
  k.on(3); k.cyl(.075, .075, .9, { ...steel([0, 2.05, 0]), seg: 10 }); k.cyl(.14, .11, .2, { ...bone([0, 1.62, 0]), seg: 12 }); k.tube([[.12, 2.3, .1], [.3, 2.1, .16], [.16, 1.7, .1]], .022, rubber()); k.on(4); k.cyl(.12, .12, .07, { ...gun([0, 1.49, 0]), seg: 6 }); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.035, .16, .05, steel([Math.cos(a) * .075, 1.38, Math.sin(a) * .075], [0, -a, .25], { keep: 1 })); } k.on(3); k.cyl(.022, .008, .1, { ...heat([0, 1.36, 0], undefined, { e: 9, c: 0xbfe0ff }), seg: 6 });
  // control stack at the back
  k.on(0); k.box(.3, 1.24, 1.5, bone([-1.2, 1.5, .1], undefined, { b: .04 })); k.box(.32, .1, 1.54, orange([-1.2, 2.14, .1])); k.push([-1.045, 1.62, .1], [0, HP, 0]); k.box(.62, .34, .02, dark([.3, .06, 0], undefined, { flat: 1, keep: 1 })); k.box(.54, .26, .02, cool([.3, .06, .012], undefined, { e: .9, c: 0x5fb8d8 })); k.vent(.4, .34, 5, { at: [-.36, .06, 0], frame: gun }); k.pop();
  k.push([-1.355, 1.5, .1], [0, -HP, 0]); k.vent(.9, .5, 6, { at: [.1, .15, 0], frame: orange }); k.stencil('A7', .3, { at: [-.5, .2, 0] }); k.hazard(1.4, .09, { at: [0, -.5, 0] }); k.pop();
  k.box(.62, .14, .62, gun([-1.02, 2.3, -.72])); k.cyl(.25, .25, .08, { ...dark([-1.02, 2.4, -.72]), seg: 14 }); k.on(5); for (let i = 0; i < 4; i++) k.box(.42, .015, .08, steel([-1.02, 2.44, -.72], [0, i * PI / 4, 0], { flat: 1 })); k.on(0);
  for (const s of [-1, 1]) { k.push([-.5, .9, s * 1.12]); k.box(.5, .2, .26, orange([0, .1, 0])).box(.42, .02, .18, pit([0, .2, 0], undefined, { flat: 1 })); if (!k.lod) for (let i = 0; i < 5; i++) k.cyl(.04, .04, .1, { ...(i % 2 ? copper : steel)([-.15 + i * .075, .22, (i % 3 - 1) * .04], [i, 0, i * 2]), seg: 6, b: 0 }); k.pop(); }
  k.tube([[-1.1, 2.1, .6], [-1.0, 2.5, .7], [-.7, 2.86, .5], [-.2, 2.8, .3]], .035, rubber(undefined, undefined, { keep: 1 }));
}
function generator(k) {
  k.feet(.78); k.box(1.92, .2, 1.92, gun([0, .19, 0], undefined, { b: .04 }));
  // boiler, lying along X
  k.push([.06, 1.02, -.36], [0, 0, -HP]); k.lathe([[0, -.78], [.3, -.78], [.46, -.7], [.5, -.6], [.5, .56], [.46, .66], [.32, .72], [0, .72]], { ...orange(), seg: 22 }); for (const y of [-.5, -.05, .4]) k.lathe([[.5, y - .05], [.53, y - .035], [.53, y + .035], [.5, y + .05]], { ...bone(), seg: 22 }); k.pop();
  for (const x of [-.45, .45]) k.box(.16, .5, .84, dark([x, .5, -.36]));
  // firebox and door
  k.box(.42, .74, .86, gun([.72, .64, -.36], undefined, { b: .04 })); k.box(.05, .5, .6, dark([.945, .62, -.36])); for (let i = 0; i < 4; i++) k.box(.02, .055, .44, heat([.972, .48 + i * .1, -.36])); k.box(.06, .05, .08, steel([.97, .86, -.36], undefined, { d: 1 })); k.port(.62, .93, .48, 0, { c: bone }); k.port(1, 0, -.94, HP); k.box(1.2, .5, .12, bone([0, .54, -.86])); k.box(.3, .5, .84, bone([.76, .54, .48], undefined, { b: .03 }));
  // flywheel with crank and piston
  k.on(1); k.push([-.02, .98, .72]); const n = k.lod ? 14 : 26; k.torus(.66, .07, { c: 0x4a5157, m: .7, r: .42, seg: n, tseg: 6 }); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.box(.6, .09, .05, orange([Math.cos(a) * .34, Math.sin(a) * .34, 0], [0, 0, a])); } for (let i = 0; i < 2; i++) k.box(.18, .15, .165, bone([Math.cos(i * PI + .5) * .66, Math.sin(i * PI + .5) * .66, 0], [0, 0, i * PI + .5 + HP])); k.cyl(.14, .14, .22, { ...bone([0, 0, 0], [HP, 0, 0]), seg: 12 }); k.cyl(.05, .05, .1, { ...steel([.2, 0, .1], [HP, 0, 0]), seg: 8 }); k.pop();
  k.on(0); k.cyl(.06, .06, 1.0, { ...steel([-.02, .98, .36], [HP, 0, 0]), seg: 10 }); k.box(.22, .72, .16, gun([-.02, .64, .5])); k.box(.26, .16, .2, orange([-.02, .98, .5]));
  // alternator with copper windings
  k.push([-.62, .62, .36], [HP, 0, 0]); k.cyl(.33, .33, .6, { ...bone(), seg: 16 }); k.cyl(.35, .35, .1, { ...copper([0, .1, 0]), seg: 16 }).cyl(.35, .35, .1, { ...copper([0, -.12, 0]), seg: 16 }); k.cyl(.16, .2, .1, { ...dark([0, .34, 0]), seg: 12 }); k.pop(); k.box(.5, .3, .6, gun([-.62, .4, .36]));
  // stack, hopper, plumbing
  k.cyl(.15, .19, 1.5, { ...gun([-.62, 2.02, -.42]), seg: 14 }); k.cyl(.215, .215, .12, { ...orange([-.62, 1.52, -.42]), seg: 14 }); k.cyl(.19, .19, .1, { ...bone([-.62, 2.3, -.42]), seg: 14 }); k.lathe([[.15, 2.7], [.22, 2.76], [.22, 2.84], [.17, 2.84], [.13, 2.72]], { ...bone([-.62, 0, -.42]), seg: 14 }); k.cyl(.12, .12, .02, { ...heat([-.62, 2.74, -.42], undefined, { e: 1.2 }), seg: 10, at: [-.62, 2.74, -.42] });
  k.push([.36, 0, -.36]); k.loft([{ p: rect(.18, .18), y: 1.46 }, { p: rect(.36, .36), y: 1.86 }, { p: rect(.36, .36), y: 1.98 }], { ...bone(), top: false }); k.loft([{ p: rect(.33, .33), y: 1.8 }, { p: rect(.335, .335), y: 1.98 }], { ...dark(), top: false, inner: 1 }); for (const s of [-1, 1]) { k.box(.76, .05, .05, orange([0, 1.98, s * .36])); k.box(.05, .05, .76, orange([s * .36, 1.98, 0])); } k.box(.66, .02, .66, pit([0, 1.86, 0], undefined, { flat: 1, keep: 1 })); if (!k.lod) for (let i = 0; i < 9; i++) k.add(rawOf(new THREE.IcosahedronGeometry(.13, 0)), { c: 0x141417, r: .35, w: .1, at: [(i % 3 - 1) * .2, 1.88 + (i * 7 % 4) * .02, ((i / 3 | 0) - 1) * .2], rot: [i, i * 2, i * 3] }); k.pop();
  k.tube([[-.2, 1.52, -.36], [-.2, 1.72, -.2], [-.24, 1.6, .2], [-.3, 1.2, .42], [-.5, .98, .42]], .045, { ...copper(), keep: 1 }); k.cyl(.09, .09, .05, { ...bone([.12, 1.62, .06], [HP - .3, 0, 0]), seg: 12 }).cyl(.07, .07, .01, { ...dark([.12, 1.628, .085], [HP - .3, 0, 0]), seg: 12, b: 0 }); k.cyl(.02, .02, .16, { ...brass([.12, 1.53, .0]), seg: 6 });
  k.box(.02, .1, .16, status([.915, .92, .48])); k.stencil('16', .2, { at: [-.94, .62, -.36], rot: [0, -HP, 0] }); k.box(.06, .5, .7, bone([-.92, .6, -.36])); k.push([-.955, .6, -.36], [0, -HP, 0]).stencil('16', .24).pop();
}
function pole(k) {
  k.prism(oct(.32, .32, .1), 0, .24, conc()); k.prism(oct(.2, .2, .06), .24, .36, orange()); k.bolts([[.24, .25, .2], [-.24, .25, .2], [.24, .25, -.2], [-.24, .25, -.2]], .03);
  k.loft([{ p: ngon(.12, 6), y: .34 }, { p: ngon(.062, 6), y: 4.86 }], { ...bone(), c: 0xb9b6ac }); for (const y of [1.7, 1.86]) k.cyl(.108, .112, .09, { ...orange([0, y, 0]), seg: 6, b: 0, keep: 1 }); k.cyl(.09, .095, .5, { ...dark([0, 1.1, 0]), seg: 6, b: 0 });
  if (!k.lod) for (let y = 2.1, i = 0; y < 4.2; y += .3, i++) k.box(.03, .025, .26, steel([0, y, 0], [0, i % 2 ? .4 : -.4, 0], { flat: 1 }));
  k.box(.11, .13, 1.36, gun([0, 4.6, 0], undefined, { b: .02 })); for (const s of [-1, 1]) { k.push([0, 4.4, s * .3], [s * .9, 0, 0]).box(.045, .55, .045, steel([0, 0, 0], undefined, { flat: 1, keep: 1 })).pop(); k.push([0, 4.67, s * .56]); k.lathe([[.03, 0], [.085, .01], [.085, .04], [.04, .055], [.075, .075], [.075, .1], [.035, .115], [.062, .135], [.062, .155], [0, .165]], { ...ceram(), seg: 10 }); k.cyl(.024, .024, .08, { ...steel([0, .19, 0]), seg: 6, b: 0 }); k.pop(); k.box(.13, .15, .05, orange([0, 4.6, s * .67], undefined, { keep: 1 })); }
  k.cyl(.13, .13, .44, { ...bone([.17, 3.72, 0]), seg: 12 }); k.cyl(.137, .137, .05, { ...gun([.17, 3.86, 0]), seg: 12 }).cyl(.137, .137, .05, { ...gun([.17, 3.58, 0]), seg: 12 }); k.tube([[.17, 3.95, 0], [.2, 4.2, .2], [.05, 4.62, .5]], .014, rubber()); k.cyl(.035, .05, .1, { ...status([0, 4.92, 0]), seg: 8 });
}
function lab(k) {
  k.feet(1.2, 1.2); k.box(2.86, .2, 2.86, gun([0, .19, 0], undefined, { b: .04 })); k.prism(oct(1.43, 1.43, .36), .28, .84, bone()); for (let i = 0; i < 4; i++) k.port(1.2, [1.43, 0, -1.43, 0][i], [0, 1.43, 0, -1.43][i], -i * HP); k.prism(oct(1.38, 1.38, .34), .84, .9, dark());
  // dome base
  k.push([.28, 0, 0]); k.lathe([[1.12, .88], [1.13, .98], [1.08, 1.04], [.98, 1.05], [.96, .98]], { ...orange(), seg: 26 }); k.cyl(.95, .95, .02, { ...steel([0, .985, 0]), seg: 24, b: 0, c: 0xb8c0c6 }); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; k.box(.03, .035, .2, cool([Math.cos(a) * 1.125, .93, Math.sin(a) * 1.125], [0, -a, 0])); }
  for (const a of [0, PI / 2]) k.torus(1.035, .028, { ...bone([0, 1.02, 0], [0, a + PI / 4, 0]), arc: PI, seg: 22 }); k.torus(1.0, .024, { ...bone([0, 1.32, 0], [HP, 0, 0]), seg: 24 }); k.cyl(.17, .2, .09, { ...bone([0, 2.05, 0]), seg: 12 });
  // carousel of samples and the scanner
  k.on(1); k.cyl(.62, .62, .05, { ...bone([0, 1.13, 0]), seg: 18 }); k.cyl(.5, .5, .02, { ...dark([0, 1.16, 0]), seg: 18, b: 0 }); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.push([Math.cos(a) * .46, 1.16, Math.sin(a) * .46]); k.cyl(.075, .075, .04, { ...steel([0, .02, 0]), seg: 8 }); k.lathe([[0, .04], [.085, .05], [.085, .1], [.03, .2], [.03, .27], [0, .27]], { ...(i % 2 ? lit(CH.ON, 0x3f9dff, 2.4) : lit(CH.ON, 0xff4a2c, 2.4))(), seg: 8 }); k.pop(); }
  k.on(0); k.cyl(.12, .16, .2, { ...gun([0, 1.08, 0]), seg: 10 }); k.on(2); k.cyl(.07, .07, .5, { ...steel([0, 1.42, 0]), seg: 8 }); k.box(.62, .09, .12, orange([.26, 1.66, 0])); k.on(3); k.cyl(.07, .09, .16, { ...bone([.46, 1.57, 0]), seg: 10 }); k.cyl(.035, .035, .03, { ...heat([.46, 1.48, 0], undefined, { c: PAL.lightCool, e: 8 }), seg: 8 }); k.on(0); k.pop();
  // instrument tower on the back
  k.box(.5, 1.34, 2.1, bone([-1.1, 1.55, 0], undefined, { b: .05 })); k.box(.54, .12, 2.14, orange([-1.1, 2.2, 0])); k.push([-1.36, 1.55, 0], [0, -HP, 0]); k.vent(.6, .5, 6, { at: [.55, .16, 0], frame: gun }); k.stencil('12', .36, { at: [-.45, .18, 0] }); k.hazard(1.9, .08, { at: [0, -.5, 0] }); k.pop(); for (const z of [-.55, 0, .55]) k.box(.02, .16, .36, cool([-.845, 1.9, z], undefined, { e: 1.4 }));
  k.on(4); k.push([-1.05, 2.26, -.72]); k.cyl(.04, .06, .24, { ...steel([0, .12, 0]), seg: 8 }); k.push([.02, .34, 0], [0, 0, -.7]); k.lathe([[0, 0], [.14, .02], [.27, .09], [.36, .2], [.345, .2], [.25, .11], [.13, .045], [0, .03]], { ...bone(), seg: 16 }); k.cyl(.012, .012, .24, { ...steel([0, .14, 0]), seg: 5, b: 0, keep: 1 }); k.sphere(.035, { ...orange([0, .27, 0]), seg: 8 }); k.pop().pop();
  k.on(0); k.cyl(.02, .03, .8, { ...steel([-1.15, 2.62, .74]), seg: 6, b: 0, keep: 1 }); k.box(.03, .03, .34, steel([-1.15, 2.84, .74], undefined, { flat: 1 })); k.cyl(.035, .035, .06, { ...status([-1.15, 3.04, .74]), seg: 8 }); k.box(.36, .16, .5, gun([-1.08, 2.34, .1])); k.tube([[-.86, 1.2, .7], [-.5, 1.4, .95], [-.3, 1.0, 1.0]], .04, rubber(undefined, undefined, { keep: 1 })); k.tube([[-.86, 1.4, -.7], [-.5, 1.5, -.95], [-.3, 1.0, -1.0]], .03, copper());
}
export const labGlass = () => { const g = new THREE.SphereGeometry(1.02, 26, 10, 0, PI * 2, 0, HP); g.translate(.28, 1.03, 0); return g; };
// One pillar per cell, plus a half panel toward every connected side.
function wallcore(k) {
  k.prism(oct(.36, .36, .1), 0, .34, conc(), { bv: .05 }); k.loft([{ p: oct(.24, .24, .06), y: .3 }, { p: oct(.17, .17, .045), y: 1.86 }, { p: oct(.15, .15, .04), y: 1.9, edge: 1 }], gun()); k.prism(oct(.215, .215, .06), 1.62, 2.0, orange()); k.prism(oct(.27, .27, .07), .34, .5, orange()); k.box(.1, .04, .1, dark([0, 2.0, 0])); k.bolts([[.2, .5, .2], [-.2, .5, .2], [.2, .5, -.2], [-.2, .5, -.2]], .03);
}
function wallarm(k) {
  const x = .25; k.push([x, 0, 0]); k.extrude([[-.3, 0], [.3, 0], [.22, .34], [-.22, .34]], .5, { ...conc([0, 0, 0], [0, HP, 0]), b: 0 });
  for (const s of [-1, 1]) { k.extrude([[.19, .34], [.07, .34], [.04, 1.8], [.09, 1.8]], .5, { ...bone([0, 0, 0], [0, s * HP, 0]), b: 0 }); k.push([0, .92, s * .155], [s * -.066, s > 0 ? 0 : PI, 0]); if (!k.lod) { k.box(.4, .5, .03, bone([0, .12, .01], undefined, { b: .012 })); k.box(.42, .05, .04, steel([0, -.3, .02], undefined, { flat: 1 })); } k.hazard(.5, .14, { at: [0, .56, .0] }); k.pop(); }
  k.box(.5, .12, .24, orange([0, 1.86, 0], undefined, { b: .02 })); k.box(.5, .04, .1, steel([0, 1.94, 0], undefined, { flat: 1 })); k.pop();
}
// Reinforced wall: thicker, taller, steel ribs, the same post and panel idea.
function bastcore(k) {
  k.prism(oct(.42, .42, .12), 0, .4, conc(), { bv: .05 }); k.loft([{ p: oct(.32, .32, .08), y: .36 }, { p: oct(.26, .26, .07), y: 2.24 }, { p: oct(.24, .24, .06), y: 2.3, edge: 1 }], { ...gun(), c: 0x3d444a }); k.prism(oct(.3, .3, .08), 1.96, 2.4, orange()); k.prism(oct(.35, .35, .09), .4, .56, orange()); k.bolts([[.28, .56, .28], [-.28, .56, .28], [.28, .56, -.28], [-.28, .56, -.28]], .035);
}
function bastarm(k) {
  k.push([.25, 0, 0]); k.extrude([[-.4, 0], [.4, 0], [.32, .4], [-.32, .4]], .5, { ...conc([0, 0, 0], [0, HP, 0]), b: 0 });
  for (const s of [-1, 1]) { k.extrude([[.29, .4], [.1, .4], [.06, 2.2], [.2, 2.2]], .5, { ...steel([0, 0, 0], [0, s * HP, 0]), c: 0x8b9298, b: 0 }); k.push([0, 1.1, s * .255], [s * -.05, s > 0 ? 0 : PI, 0]); if (!k.lod) { k.box(.06, 1.5, .07, gun([-.13, .1, .02])); k.box(.06, 1.5, .07, gun([.13, .1, .02])); k.bolts([[-.13, .7, .07], [.13, .7, .07], [-.13, -.5, .07], [.13, -.5, .07]], .022, { rot: [HP, 0, 0] }); } k.hazard(.5, .16, { at: [0, .82, .03] }); k.pop(); }
  k.box(.5, .14, .46, orange([0, 2.26, 0], undefined, { b: .02 })); k.box(.5, .05, .2, steel([0, 2.36, 0], undefined, { flat: 1 })); k.pop();
}
const bagAt = (k, x, y, z, yaw, s = 1) => k.box(.46 * s, .2, .3, { c: [0xa99470, 0x9c8762, 0xb29d79][(Math.abs(x * 37 + y * 91 + z * 53) | 0) % 3], r: .95, m: 0, w: 0, b: k.lod ? 0 : .07, keep: 1, at: [x, y, z], rot: [0, yaw, 0] });
function bagcore(k) { for (let r = 0; r < 5; r++) { bagAt(k, 0, .1 + r * .19, .13 - r * .012, r % 2 ? HP : .06, .98); bagAt(k, 0, .1 + r * .19, -.13 + r * .012, r % 2 ? HP : -.05, .98); } }
function bagarm(k) { for (let r = 0; r < 5; r++) for (const z of [-1, 1]) { if (r === 4 && z < 0) continue; bagAt(k, .3 + (r % 2) * .04, .1 + r * .19, z * (.15 - r * .012), (r * 7 % 5 - 2) * .04); } }
function razcore(k) { for (const s of [-1, 1]) k.push([0, .4, 0], [0, 0, s * .5]).box(.05, .95, .05, gun(undefined, undefined, { flat: 1, keep: 1 })).pop(); k.box(.3, .04, .3, gun([0, .02, 0], undefined, { flat: 1 })); }
function razarm(k) {
  const n = k.lod ? 2 : 4; for (let i = 0; i < n; i++) { const x = (i + .5) / n * .5; k.torus(.33, .011, { ...steel([x, .37, 0], [0, HP + (i % 2 ? .22 : -.22), 0]), seg: 16, tseg: 4, keep: 1 }); if (!k.lod) for (let j = 0; j < 6; j++) { const a = j / 6 * PI * 2 + i; k.box(.012, .09, .012, steel([x, .37 + sin2(a) * .33, cos2(a) * .33], [a, .4, 0], { flat: 1, keep: 1 })); } }
  k.tube([[0, .72, 0], [.25, .69, .02], [.5, .72, 0]], .009, steel(undefined, undefined, { keep: 1 }));
}
const sin2 = Math.sin, cos2 = Math.cos;
// Gate: runs along X, a leaf that drops into the ground.
function gate(k) {
  for (const s of [-1, 1]) { k.push([s * .43, 0, 0]); k.prism(oct(.12, .34, .05), 0, .3, conc()); k.box(.16, 1.9, .42, gun([0, 1.05, 0], undefined, { b: .02 })); k.box(.18, .16, .46, orange([0, 1.92, 0], undefined, { b: .02 })); k.box(.02, .34, .05, status([-s * .085, 1.5, .16])); k.box(.02, .34, .05, status([-s * .085, 1.5, -.16])); k.pop(); }
  k.box(.74, .05, .4, dark([0, .02, 0], undefined, { flat: 1, keep: 1 })); k.on(1); k.box(.72, 1.72, .12, bone([0, .9, 0], undefined, { b: .02, keep: 1 })); for (const s of [-1, 1]) { k.push([0, .9, s * .066], [0, s > 0 ? 0 : PI, 0]); k.hazard(.7, .16, { at: [0, .66, .004] }); k.box(.5, .08, .03, orange([0, .1, .01], undefined, { flat: 1 })); if (!k.lod) k.vent(.44, .5, 5, { at: [0, -.4, 0], frame: gun }); k.pop(); } k.on(0);
}
function step(k) {
  for (const x of [-.4, .4]) for (const z of [-.4, .4]) k.box(.09, .74, .09, gun([x, .37, z], undefined, { flat: 1, keep: 1 })); k.box(1, .08, 1, orange([0, .74, 0], undefined, { b: .015 })); k.box(.96, .03, .96, steel([0, .785, 0], undefined, { flat: 1 })); for (const z of [-.3, -.1, .1, .3]) k.box(.94, .012, .04, dark([0, .803, z], undefined, { flat: 1 })); for (const s of [-1, 1]) { k.box(.8, .05, .05, steel([0, .38, s * .42], [0, 0, s * .5], { flat: 1 })); k.box(.05, .05, .8, steel([s * .42, .38, 0], [s * .5, 0, 0], { flat: 1 })); }
}
function mine(k) { k.cyl(.3, .34, .08, { ...gun([0, .04, 0]), seg: 14, keep: 1 }); k.cyl(.2, .22, .05, { ...orange([0, .095, 0]), seg: 12, keep: 1 }); k.cyl(.05, .05, .03, { ...heat([0, .13, 0]), seg: 8 }); for (let i = 0; i < 4; i++) k.box(.06, .03, .14, steel([Math.cos(i * HP) * .3, .05, Math.sin(i * HP) * .3], [0, -i * HP + HP, 0], { flat: 1 })); }
function turret(k) {
  // plinth
  k.prism(oct(.96, .96, .3), 0, .16, dark()); k.loft([{ p: oct(.9, .9, .28), y: .14 }, { p: oct(.72, .72, .24), y: .78 }, { p: oct(.68, .68, .22), y: .83, edge: 1 }], bone()); for (let i = 0; i < 4; i++) { k.push([0, 0, 0], [0, i * HP, 0]); k.push([.835, .46, 0], [0, 0, .27]); k.box(.05, .42, .74, i === 2 ? gun() : bone(), {}); k.pop(); k.pop(); }
  k.push([.86, .46, 0], [0, HP, 0]).push([0, 0, 0], [-.27, 0, 0]).hazard(.7, .13, { at: [0, -.17, .01] }).stencil('09', .22, { at: [0, .05, .01] }).pop().pop(); k.port(.5, -.86, 0, PI); k.port(.5, 0, .86, -HP); k.port(.5, 0, -.86, HP); k.box(.02, .05, .22, status([.79, .74, 0], [0, 0, .27])); for (const s of [-1, 1]) for (const x of [-1, 1]) k.cyl(.06, .06, .12, { ...orange([x * .76, .2, s * .76]), seg: 8 });
  k.cyl(.52, .56, .1, { ...gun([0, .88, 0]), seg: 20 });
  // turntable, fork
  k.on(1); k.cyl(.48, .48, .12, { ...orange([0, .98, 0]), seg: 20 }); const y = GUN.turret.y; for (const s of [-1, 1]) { k.extrude([[-.36, 0], [.34, 0], [.2, y - .96], [.12, y - .82], [-.14, y - .82], [-.24, y - .98]], .1, { ...bone([0, 1.03, s * .4]), b: .016 }); k.cyl(.13, .13, .05, { ...orange([0, y, s * .47], [HP, 0, 0]), seg: 14 }); } k.box(.36, .3, .7, gun([-.1, 1.18, 0])); k.tube([[-.3, 1.1, -.2], [-.52, 1.4, -.3], [-.36, 1.66, -.44]], .04, rubber(undefined, undefined, { keep: 1 }));
  // gun
  k.on(2); k.box(.86, .32, .54, orange([-.06, y, 0], undefined, { b: .045 })); k.box(.5, .1, .4, bone([-.02, y + .2, 0], undefined, { b: .03 })); k.extrude([[-.18, 0], [.16, 0], [.2, .1], [-.14, .16]], .5, { ...bone([.28, y + .13, 0]), b: .015 }); k.box(.2, .24, .46, gun([-.56, y, 0])); k.vent(.34, .16, 3, { at: [-.665, y, 0], rot: [0, -HP, 0], frame: dark }); k.box(.34, .4, .62, bone([.42, y, 0], undefined, { b: .05 }));
  k.box(.12, .1, .14, dark([.42, y + .28, .0])); k.cyl(.045, .045, .04, { ...core([.49, y + .28, 0], [0, 0, HP]), seg: 10 }); k.cyl(.012, .012, .46, { ...steel([-.36, y + .46, .16]), seg: 5, b: 0, keep: 1 });
  for (const s of [-1, 1]) { const z = s * GUN.turret.side, L = GUN.turret.len; k.on(s > 0 ? 3 : 4); k.cyl(.04, .046, L - .75, { ...gun([.42 + (L - .5) / 2, y, z], [0, 0, -HP]), seg: 10 }); k.cyl(.078, .078, .42, { ...gun([.76, y, z], [0, 0, -HP]), seg: 10 }); if (!k.lod) for (const x of [.62, .72, .82, .92]) k.cyl(.09, .09, .035, { ...steel([x, y, z], [0, 0, -HP]), seg: 10, b: 0 }); k.cyl(.068, .06, .2, { ...steel([L - .1, y, z], [0, 0, -HP]), seg: 8 }); k.cyl(.035, .035, .012, { ...pit([L + .004, y, z], [0, 0, -HP]), seg: 8, b: 0 }); }
  // drum
  k.on(5); k.push([-.12, y - .02, -.55], [HP, 0, 0]); k.cyl(.27, .27, .26, { ...bone(), seg: 16 }); k.cyl(.285, .285, .05, { ...orange([0, .1, 0]), seg: 16 }).cyl(.285, .285, .05, { ...orange([0, -.1, 0]), seg: 16 }); if (!k.lod) for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; k.cyl(.035, .035, .02, { ...brass([Math.cos(a) * .18, -.14, Math.sin(a) * .18]), seg: 6, b: 0 }); } k.cyl(.06, .06, .3, { ...steel(), seg: 8 }); k.pop(); k.on(0);
}
function mortar(k) {
  k.prism(oct(.96, .96, .3), 0, .16, dark()); k.prism(oct(.9, .9, .28), .14, .6, bone(), {}); k.port(.62, -.9, 0, PI); k.port(.62, 0, .9, -HP); k.port(.62, 0, -.9, HP); k.push([.905, .4, 0], [0, HP, 0]).hazard(.9, .12, { at: [0, -.12, 0] }).stencil('48', .2, { at: [0, .07, 0] }).pop(); for (const s of [-1, 1]) for (const x of [-1, 1]) { k.push([x * .72, .62, s * .72], [0, -x * s * PI / 4, 0]); k.box(.3, .1, .16, orange()); k.pop(); } k.box(.02, .05, .2, status([.91, .56, 0]));
  k.cyl(.6, .64, .1, { ...gun([0, .66, 0]), seg: 20 });
  k.on(1); k.cyl(.56, .56, .1, { ...orange([0, .76, 0]), seg: 20 }); const y = GUN.mortar.y; for (const s of [-1, 1]) { k.extrude([[-.42, 0], [.3, 0], [.1, y - .7], [-.28, y - .7]], .14, { ...bone([0, .8, s * .62]), b: .02 }); k.cyl(.15, .15, .06, { ...orange([-.1, y, s * .71], [HP, 0, 0]), seg: 14 }); k.cyl(.045, .045, .5, { ...steel([.22, 1.1, s * .5], [0, 0, -.5]), seg: 8 }); } k.box(.5, .24, .9, gun([-.08, .92, 0])); k.box(.2, .34, .3, dark([-.44, .98, 0])); k.cyl(.05, .05, .05, { ...core([.2, .98, .22], [0, 0, HP]), seg: 10 });
  // six-pack
  k.on(2); k.box(1.24, .74, 1.02, bone([.02, y, 0], undefined, { b: .05 })); k.box(.16, .82, 1.1, orange([.5, y, 0], undefined, { b: .03 })); k.box(.12, .8, 1.08, orange([-.46, y, 0], undefined, { b: .03 })); k.box(1.0, .05, .3, gun([0, y + .385, 0])); k.stencil('R6', .3, { at: [.02, y, .512] }); k.stencil('R6', .3, { at: [.02, y, -.512], rot: [0, PI, 0] }); k.box(.6, .09, .16, gun([.05, y + .42, .36]));
  for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { const z = a * .32, q = y + b * .19; k.push([.6, q, z], [0, 0, -HP]); k.lathe([[.115, -.04], [.145, 0], [.145, .06], [.118, .06], [.118, -.02]], { ...steel(), seg: 14 }); k.cyl(.117, .117, .01, { ...pit([0, -.01, 0]), seg: 12, b: 0 }); k.pop(); k.push([-.62, q, z], [0, 0, HP]); k.cyl(.11, .13, .14, { ...dark(), seg: 10 }); k.pop(); }
  k.on(3); for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { k.push([.6, y + b * .19, a * .32], [0, 0, -HP]); k.cyl(.02, .088, .2, { ...orange([0, .09, 0]), seg: 10, b: 0, c: 0xc23b12 }); k.cyl(.09, .09, .05, { ...bone([0, -.02, 0]), seg: 10, b: 0 }); k.pop(); } k.on(0);
}
function tesla(k) {
  k.prism(oct(.96, .96, .3), 0, .18, dark()); k.prism(oct(.86, .86, .28), .16, .74, bone()); for (let i = 0; i < 4; i++) { k.push([0, 0, 0], [0, i * HP, 0]); k.push([.865, .46, 0], [0, HP, 0]); if (i % 2) k.vent(.7, .34, 4, { frame: orange }); else { k.hazard(.8, .11, { at: [0, -.17, 0] }); k.stencil('60', .22, { at: [0, .06, 0] }); } k.pop(); k.pop(); } k.box(.02, .05, .2, status([.87, .68, 0]));
  for (const s of [-1, 1]) for (const x of [-1, 1]) { k.push([x * .6, .74, s * .6]); k.lathe([[.1, 0], [.17, .02], [.17, .07], [.09, .1], [.15, .13], [.15, .18], [.08, .21], [.13, .24], [.13, .29], [.06, .32], [.06, .42]], { ...ceram(), seg: 12 }); k.pop(); } k.prism(oct(.74, .74, .24), 1.14, 1.28, orange()); k.box(.9, .06, .9, gun([0, 1.3, 0]));
  // coil stack
  k.cyl(.17, .3, 3.1, { ...gun([0, 2.85, 0]), seg: 12 }); const n = 8; for (let i = 0; i < n; i++) { const f = i / (n - 1), y = 1.52 + f * 2.5, r = .56 - f * .24; k.torus(r, .068 - f * .02, { ...copper([0, y, 0], [HP, 0, 0]), seg: 18, tseg: 7, keep: 1 }); if (i < n - 1) k.lathe([[r * .72, y + .1], [r * .8, y + .15], [r * .72, y + .2]], { ...charge(undefined, undefined, { e: 3 }), seg: 14 }); } for (let i = 0; i < 4; i++) { const a = i * HP + PI / 4; k.push([Math.cos(a) * .47, 2.7, Math.sin(a) * .47], [0, -a, .098]); k.box(.055, 2.96, .09, bone()); k.pop(); }
  // crown
  k.lathe([[.2, 4.3], [.42, 4.36], [.44, 4.42], [.2, 4.48]], { ...bone(), seg: 18 }); k.push([0, 4.86, 0]); k.torus(.5, .115, { c: 0xb9c2c8, m: 1, r: .2, w: .1, rot: [HP, 0, 0], seg: 24, tseg: 8 }); k.sphere(.2, { ...charge(undefined, undefined, { e: 6 }), seg: 14 }); for (let i = 0; i < 4; i++) k.box(.36, .03, .03, steel([Math.cos(i * HP) * .3, 0, Math.sin(i * HP) * .3], [0, -i * HP, 0], { flat: 1, keep: 1 })); k.cyl(.025, .07, .3, { ...steel([0, .24, 0]), seg: 8, b: 0 }); k.sphere(.045, { ...charge([0, .4, 0]), seg: 8 }); k.pop(); k.cyl(.1, .13, .3, { ...ceram([0, 4.6, 0]), seg: 10 });
  k.on(1); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.16, .11, .2, orange([Math.cos(a) * .66, 2.02, Math.sin(a) * .66], [0, -a, 0])); } k.torus(.66, .022, { ...steel([0, 2.02, 0], [HP, 0, 0]), seg: 22, tseg: 5, keep: 1 }); k.on(2); for (let i = 0; i < 2; i++) { const a = i * PI; k.box(.13, .1, .17, orange([Math.cos(a) * .55, 3.24, Math.sin(a) * .55], [0, -a, 0])); } k.torus(.55, .02, { ...steel([0, 3.24, 0], [HP, 0, 0]), seg: 20, tseg: 5, keep: 1 }); k.on(0);
}
// The foot of the transmitter: slab, plinth, equipment hut and feeder drums. The mast itself is raised by finale.js.
function transmitter(k) {
  k.prism(oct(2.46, 2.46, .5), 0, .2, conc()); k.prism(oct(2.05, 2.05, .42), .2, .5, dark()); k.loft([{ p: oct(1.98, 1.98, .4), y: .48 }, { p: oct(1.86, 1.86, .38), y: 1.5 }, { p: oct(1.8, 1.8, .36), y: 1.58, edge: 1 }], bone());
  for (let i = 0; i < 4; i++) { const a = i * HP; k.push([0, 0, 0], [0, -a, 0]);
    k.push([1.95, .98, 0], [0, HP, 0]); k.hazard(2.4, .13, { at: [0, -.36, .03] }); if (i % 2) k.vent(1.5, .5, 7, { at: [0, .08, .02], frame: gun }); else { k.box(1.6, .5, .05, gun([0, .1, .02])); k.stencil('11', .34, { at: [-.5, .1, .06] }); k.box(.62, .1, .03, core([.36, .18, .06])); k.box(.62, .05, .03, status([.36, .02, .06])); } k.pop();
    k.push([1.78, 1.5, 1.78]); k.box(.62, .32, .62, orange([0, .05, 0], undefined, { b: .04 })); k.box(.36, 1.7, .36, gun([0, .95, 0], undefined, { b: .03 })); k.box(.46, .12, .46, orange([0, 1.66, 0])); k.bolts([[.24, .22, .24], [-.24, .22, .24], [.24, .22, -.24], [-.24, .22, -.24]], .035); k.pop();
    k.box(.14, .14, 3.2, steel([1.78, 2.9, 0], undefined, { b: .02 })); k.pop(); }
  // hut, transformer and feeder on the deck
  k.box(1.5, 1.05, 1.1, bone([-.5, 2.1, .5], undefined, { b: .05 })); k.box(1.56, .12, 1.16, orange([-.5, 2.66, .5])); k.push([.26, 2.1, .5], [0, HP, 0]).vent(.7, .5, 5, { frame: dark }).pop(); k.box(.03, .3, .5, cool([-1.265, 2.15, .5]));
  for (const z of [-.95, -.35]) { k.cyl(.3, .3, .95, { ...orange([.75, 2.05, z]), seg: 14 }); k.lathe([[.08, 0], [.17, .02], [.17, .07], [.09, .1], [.15, .13], [.15, .18], [.06, .24]], { ...ceram([.75, 2.52, z]), seg: 12 }); }
  k.push([-.7, 1.95, -.85], [HP, 0, 0]); k.cyl(.42, .42, .5, { ...copper(), seg: 18 }); for (const s of [-1, 1]) k.cyl(.56, .56, .06, { ...gun([0, s * .29, 0]), seg: 18 }); k.pop(); k.tube([[-.7, 2.35, -.85], [-.2, 2.9, -.6], [.1, 2.5, -.2], [.1, 3.3, .1]], .05, rubber(undefined, undefined, { keep: 1 }));
  k.ladder(1.5, { at: [-2.04, .1, 1.2], rot: [0, 0, 0] });
}
// Radio tower: a braced three-legged mast with two drums, a whip and a lamp. No cable to it; the cabinet runs itself.
function radio(k) {
  const H = 8.6, leg = (i, y) => { const a = i / 3 * PI * 2 + .5, r = .78 - y / H * .56; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  k.prism(oct(.96, .96, .22), 0, .16, conc()); k.prism(oct(.86, .86, .2), .16, .22, orange());
  for (let i = 0; i < 3; i++) { k.tube([leg(i, .2), leg(i, H)], .05, { ...bone(), keep: 1 }); const p = leg(i, .2); k.box(.22, .1, .22, gun([p[0], .27, p[2]])); k.bolts([[p[0] + .07, .33, p[2] + .07], [p[0] - .07, .33, p[2] - .07]], .02); }
  const N = k.lod ? 4 : 8; for (let b = 0; b < N; b++) { const y0 = .5 + (H - .8) * b / N, y1 = .5 + (H - .8) * (b + 1) / N; for (let i = 0; i < 3; i++) { k.tube([leg(i, y0), leg(i + 1, y1)], .02, { ...(b % 2 ? steel() : orange()), keep: 1 }); if (!k.lod) k.tube([leg(i, y1), leg(i + 1, y1)], .017, steel()); } }
  k.push([0, 0, 0], [0, .55, 0]); k.box(.62, 1.05, .46, bone([.1, .78, .1], undefined, { b: .03 })); k.box(.66, .07, .5, orange([.1, 1.33, .1], undefined, { b: .02 })); k.push([.1, .85, .335]).vent(.42, .4, 5, { frame: dark }).pop(); k.box(.3, .06, .02, status([.1, 1.16, .335])); k.pop();
  k.box(.62, .05, .62, gun([0, H, 0], undefined, { b: .01 })); const drum = (y, yaw, r) => { k.push([0, y, 0], [0, yaw, 0]); k.push([.36, 0, 0], [0, 0, -HP]); k.cyl(r, r, .22, { ...bone(), seg: 18 }); k.cyl(r * 1.04, r * 1.04, .05, { ...orange([0, .1, 0]), seg: 18 }); k.pop(); k.box(.3, .06, .06, steel([.16, 0, 0], undefined, { flat: 1 })); k.pop(); };
  drum(H - .75, .3, .34); drum(H - 1.6, 2.5, .27); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.1, .9, .16, bone([Math.cos(a) * .32, H + .45, Math.sin(a) * .32], [0, -a, 0], { b: .02 })); }
  k.cyl(.02, .035, 2.4, { ...bone([0, H + 1.2, 0]), seg: 6, keep: 1 }); for (const y of [.9, 1.5]) k.box(.62 - y * .15, .025, .025, steel([0, H + y, 0], undefined, { flat: 1 })); k.cyl(.06, .075, .14, { ...heat([0, H + 2.45, 0]), seg: 10, keep: 1 });
}
// Motor pool: a slab with a painted bay, a crane over the back edge, tools and tyres down one side.
function motorpool(k) {
  k.prism(oct(2.46, 2.46, .3), 0, .16, conc()); k.box(3.5, .02, 3.0, dark([.45, .17, 0], undefined, { flat: 1 })); for (const s of [-1, 1]) { k.box(3.6, .012, .1, orange([.45, .186, s * 1.5], undefined, { flat: 1 })); for (let i = 0; i < (k.lod ? 3 : 7); i++) k.box(.34, .013, .1, orange([-1.0 + i * .5, .187, s * 1.72], [0, .7 * s, 0], { flat: 1 })); }
  for (const s of [-1, 1]) { k.box(.26, 3.3, .3, bone([-2.05, 1.8, s * 2.05], undefined, { b: .03 })); k.box(.42, .3, .46, gun([-2.05, .3, s * 2.05], undefined, { b: .03 })); k.tube([[-2.05, 2.5, s * 2.05], [-1.2, 3.42, s * 2.05]], .05, { ...steel(), keep: 1 }); k.box(2.9, .24, .2, orange([-.75, 3.5, s * 2.05], undefined, { b: .02 })); k.box(.1, .1, .1, heat([.72, 3.5, s * 2.05])); }
  k.box(.24, .26, 4.5, bone([-.5, 3.74, 0], undefined, { b: .03 })); k.box(.5, .34, .6, gun([-.5, 3.5, .5], undefined, { b: .04 })); k.cyl(.02, .02, 1.1, { ...steel([-.5, 2.8, .5]), seg: 6, keep: 1 }); k.box(.16, .22, .1, orange([-.5, 2.2, .5], undefined, { b: .02 }));
  k.box(.5, 1.05, 1.7, bone([-2.05, .7, 0], undefined, { b: .03 })); k.box(.54, .08, 1.76, orange([-2.05, 1.26, 0], undefined, { b: .02 })); if (!k.lod) for (let i = 0; i < 4; i++) k.box(.02, .18, 1.5, dark([-1.79, .36 + i * .23, 0], undefined, { flat: 1 })); k.box(.02, .06, .5, status([-1.78, 1.18, 0]));
  for (const [x, z, n] of [[-1.35, 2.12, 3], [-.6, 2.2, 2]]) for (let i = 0; i < n; i++) k.cyl(.36, .36, .22, { ...rubber([x, .28 + i * .23, z]), seg: 16 }); k.cyl(.28, .28, .86, { ...orange([.3, .6, 2.14]), seg: 14 }); k.cyl(.28, .28, .86, { ...gun([.95, .6, 2.16]), seg: 14 }); k.ladder(3.1, { at: [-2.24, .2, -1.55], rot: [0, 0, 0] });
}
function locker(k) {
  k.box(.92, .1, .9, dark([0, .05, 0])); k.box(.5, 1.36, .84, bone([-.16, .78, 0], undefined, { b: .03 })); for (const s of [-1, 1]) k.box(.4, 1.36, .05, bone([.2, .78, s * .4])); k.box(.42, .05, .84, bone([.2, .125, 0])); k.box(.9, .1, .9, orange([0, 1.5, 0], undefined, { b: .025 })); k.box(.5, .05, .6, gun([-.1, 1.57, 0]));
  // shelves of ammunition behind the doors
  k.box(.02, 1.24, .76, pit([.1, .8, 0], undefined, { flat: 1, keep: 1 })); for (const y of [.5, .88, 1.22]) k.box(.24, .025, .76, steel([.21, y, 0], undefined, { flat: 1 })); if (!k.lod) { for (let i = 0; i < 7; i++) k.cyl(.036, .036, .2, { ...brass([.25, .62, -.3 + i * .1]), seg: 6, b: 0 }); for (let i = 0; i < 3; i++) k.box(.16, .18, .2, { ...gun([.22, .985, -.24 + i * .24]), c: i % 2 ? 0x59633f : 0xb23a2e }); for (let i = 0; i < 4; i++) k.cyl(.045, .045, .15, { ...orange([.22, 1.31, -.26 + i * .17]), seg: 7, b: 0 }); } k.box(.02, .02, .7, cool([.3, 1.42, 0]));
  for (const s of [1, -1]) { k.on(s > 0 ? 1 : 2); k.box(.05, 1.26, .385, orange([.405, .8, s * .2], undefined, { b: .014 })); k.box(.02, .5, .26, bone([.435, 1.02, s * .2], undefined, { flat: 1, keep: 1 })); k.push([.447, 1.04, s * .2], [0, HP, 0]).stencil(s > 0 ? 'A' : '0', .3).pop(); k.box(.04, .22, .03, steel([.45, .66, s * .05])); k.hazard(.34, .08, { at: [.431, .3, s * .2], rot: [0, HP, 0] }); } k.on(0);
  k.box(.03, .05, .5, status([.455, 1.5, 0])); k.push([0, .85, .422]).vent(.3, .4, 5, { at: [-.2, .1, 0], frame: gun }).pop(); k.push([0, .85, -.422], [0, PI, 0]).vent(.3, .4, 5, { at: [.2, .1, 0], frame: gun }).pop(); k.cyl(.012, .012, .4, { ...steel([-.3, 1.74, -.3]), seg: 5, b: 0 });
}
function lamp(k) {
  k.prism(oct(.34, .34, .1), 0, .2, conc()); k.box(.44, .42, .36, orange([-.1, .4, 0], undefined, { b: .03 })); k.vent(.22, .2, 3, { at: [-.1, .42, .184], frame: dark }); k.box(.02, .06, .14, status([.125, .5, 0])); k.loft([{ p: ngon(.09, 6), y: .2 }, { p: ngon(.05, 6), y: 4.6 }], gun()); for (const y of [1.5, 3]) k.cyl(.1, .1, .1, { ...bone([0, y, 0]), seg: 8, keep: 1 });
  k.push([.12, 4.72, 0], [0, 0, -.62]); k.box(.1, .62, .98, bone([0, 0, 0], undefined, { b: .025 })); k.box(.08, .54, .1, orange([-.06, 0, 0])); for (const z of [-.24, .24]) for (const y of [-.14, .14]) { k.box(.05, .24, .42, dark([.06, y, z], undefined, { flat: 1, keep: 1 })); k.box(.02, .19, .36, lit(CH.NIGHT, 0xfff0d8, 7)([.09, y, z])); } if (!k.lod) for (let i = 0; i < 6; i++) k.box(.09, .5, .02, gun([-.09, 0, -.4 + i * .16], undefined, { flat: 1 })); k.pop(); k.push([.02, 4.6, 0]); for (const s of [-1, 1]) k.box(.24, .05, .04, steel([.04, 0, s * .1], [0, 0, .3])); k.pop();
}
function coreModel(k) {
  // landing legs
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * HP; k.push([0, 0, 0], [0, -a, 0]); k.prism(oct(.46, .46, .16).map(p => [p[0] + 2.78, p[1]]), 0, .14, dark(), {}); k.cyl(.2, .3, .16, { ...gun([2.78, .2, 0]), seg: 12 }); k.push([2.5, 1.18, 0], [0, 0, .3]); k.cyl(.1, .1, 2.0, { ...steel([0, 0, 0]), seg: 12, r: .22 }); k.cyl(.17, .17, 1.1, { ...orange([0, .62, 0]), seg: 12 }); k.pop(); for (const s of [-1, 1]) { k.push([2.2, .95, s * .26], [s * .22, 0, .72]); k.box(.09, 1.9, .09, bone()); k.pop(); } k.box(.5, .2, .9, bone([2.12, 2.02, 0], [0, 0, -.35], { b: .04 })); k.pop(); }
  // lower hull with a hopper on every side
  k.prism(oct(2.1, 2.1, .78), .3, 2.0, gun(), {}); for (let i = 0; i < 4; i++) { const a = i * HP; k.push([0, 0, 0], [0, -a, 0]);
    k.box(.5, 1.0, .22, orange([2.24, .72, 1.52], undefined, { b: .04 })).box(.5, 1.0, .22, orange([2.24, .72, -1.52], undefined, { b: .04 })); k.box(.04, .86, 2.84, pit([2.12, .72, 0], undefined, { flat: 1, keep: 1 })); k.box(.5, .1, 2.84, steel([2.24, .27, 0], [0, 0, .1])); k.push([2.24, 1.3, 0]); k.extrude([[-1.66, -.1], [1.66, -.1], [1.66, .06], [1.44, .34], [-1.44, .34], [-1.66, .06]], .5, { ...bone([0, 0, 0], [0, HP, 0]), b: .025 }); k.pop(); k.box(.03, .05, 2.6, core([2.497, 1.185, 0])); k.hazard(2.9, .12, { at: [2.5, 1.3, 0], rot: [0, HP, 0] }); k.push([2.5, 1.49, 0], [0, HP, 0]).stencil(`0${i + 1}`, .2).pop(); if (!k.lod) for (let j = 0; j < 18; j++) k.box(.015, .5, .14, rubber([2.36, .9, -1.35 + j * .159], [0, 0, (j * 31 % 7 - 3) * .03], { flat: 1 })); k.box(.05, .05, 2.8, steel([2.36, 1.16, 0], undefined, { flat: 1 })); k.box(.02, .035, 2.6, cool([2.15, .34, 0]));
    for (const s of [-1, 1]) { k.box(.08, .5, .4, bone([2.13, 1.75, s * 1.0], undefined, { b: .02 })); k.vent(.6, .3, 4, { at: [2.105, 1.78, s * .4], rot: [0, HP, 0], frame: gun }); } k.pop(); }
  // hull: scorched skirt, tapered panels
  k.lathe([[2.1, 1.98], [2.34, 2.04], [2.36, 2.16], [2.2, 2.26]], { c: 0x17181a, m: .4, r: .7, seg: 24 }); const R = (r, y, edge) => ({ p: ngon(r, 8), y, edge }); k.loft([R(2.26, 2.2), R(2.2, 3.1), R(1.72, 4.36), R(1.66, 4.42, 1)], bone()); k.loft([R(2.275, 2.42), R(2.262, 2.66)], { ...orange(), top: false });
  for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; k.push([0, 0, 0], [0, -a, 0]); const ap = Math.cos(PI / 8); k.push([2.2 * ap - .0, 2.86, 0], [0, 0, .066]); if (i % 2) { k.box(.07, .42, 1.2, bone([.02, 0, 0], undefined, { b: .02 })); if (!k.lod) k.bolts([[.06, .15, .5], [.06, -.15, .5], [.06, .15, -.5], [.06, -.15, -.5]], .03, { rot: [0, 0, HP] }); } else { k.box(.05, .2, .9, dark([.02, .04, 0])); k.box(.03, .1, .78, core([.042, .04, 0], undefined, { e: 2.2 })); } k.pop();
    k.push([1.95 * ap, 3.74, 0], [0, 0, .364]); if (i % 2 === 0) { k.box(.07, .94, 1.06, i % 4 ? bone([.01, 0, 0], undefined, { b: .025 }) : orange([.01, 0, 0], undefined, { b: .025 })); k.push([.05, .1, 0], [0, HP, 0]).stencil(i % 4 ? 'C1' : '07', .42).pop(); } else { k.vent(.7, .6, 6, { at: [.015, .05, 0], rot: [0, HP, 0], frame: gun }); } k.pop(); k.pop(); }
  // tanks and manifolds on two corners, ladder on a third
  for (const a of [PI / 4, PI / 4 + PI]) { k.push([0, 0, 0], [0, -a, 0]); for (const s of [-1, 1]) { k.push([2.3, 3.0, s * .36]); k.lathe([[0, -.62], [.2, -.58], [.27, -.44], [.27, .44], [.2, .58], [0, .62]], { ...orange(), seg: 14 }); k.cyl(.285, .285, .08, { ...steel([0, .2, 0]), seg: 14 }).cyl(.285, .285, .08, { ...steel([0, -.2, 0]), seg: 14 }); k.pop(); } k.tube([[2.3, 3.6, .36], [2.2, 3.85, .3], [1.9, 4.0, .2]], .05, steel()); k.tube([[2.3, 3.6, -.36], [2.2, 3.85, -.3], [1.9, 4.0, -.2]], .05, steel()); k.pop(); }
  k.push([0, 0, 0], [0, -3 * PI / 4, 0]); k.ladder(2.4, { at: [2.42, 2.1, 0], rot: [0, 0, .24] }); k.ladder(2.1, { at: [2.62, .1, 0], rot: [0, 0, .06] }); k.pop();
  // cable masts, one per corner
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.push([x * 1.9, 0, z * 1.9]); k.loft([{ p: ngon(.1, 6), y: 2.0 }, { p: ngon(.06, 6), y: 4.9 }], gun()); k.cyl(.12, .12, .1, { ...orange([0, 3.9, 0]), seg: 8, keep: 1 }); k.lathe([[.035, 4.88], [.1, 4.9], [.1, 4.94], [.045, 4.96], [.09, 4.99], [.09, 5.03], [.04, 5.05], [.07, 5.08], [.07, 5.11], [0, 5.14]], { ...ceram(), seg: 10 }); k.cyl(.025, .025, .1, { ...steel([0, 5.18, 0]), seg: 6, b: 0 }); k.pop(); }
  // deck
  k.lathe([[1.6, 4.36], [2.02, 4.42], [2.04, 4.5], [1.98, 4.54], [0, 4.54]], { ...gun(), seg: 24 }); { const q = []; for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; q.push([Math.cos(a) * 1.94, Math.sin(a) * 1.94]); } k.rail(q, 4.54, { loop: 1, h: .5 }); }
  // uplink column in its cage
  k.cyl(.92, 1.08, .4, { ...bone([0, 4.74, 0]), seg: 16 }); k.cyl(.96, .96, .08, { ...orange([0, 4.98, 0]), seg: 16 }); k.cyl(.36, .36, 2.5, { ...core([0, 6.2, 0], undefined, { e: 2.6 }), seg: 16 }); for (let i = 0; i < 4; i++) { const a = i * HP; k.push([0, 0, 0], [0, -a, 0]); k.box(.16, 2.6, .2, bone([.68, 6.2, 0], undefined, { b: .025 })); k.box(.05, 2.2, .1, gun([.58, 6.2, 0])); k.box(.2, .3, .26, orange([.68, 5.2, 0])).box(.2, .3, .26, orange([.68, 7.3, 0])); k.pop(); } k.on(2); k.torus(.54, .05, { ...steel([0, 5.7, 0], [HP, 0, 0]), seg: 22 }); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.14, .16, .2, orange([Math.cos(a) * .54, 5.7, Math.sin(a) * .54], [0, -a, 0])); } k.on(3); k.torus(.54, .05, { ...steel([0, 6.7, 0], [HP, 0, 0]), seg: 22 }); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.box(.14, .16, .2, orange([Math.cos(a) * .54, 6.7, Math.sin(a) * .54], [0, -a, 0])); }
  k.on(0); k.lathe([[.5, 7.42], [.92, 7.5], [.94, 7.72], [.7, 7.9], [.3, 7.98], [0, 7.98]], { ...bone(), seg: 16 }); k.lathe([[.945, 7.56], [.965, 7.58], [.965, 7.66], [.945, 7.68]], { ...orange(), seg: 16 }); k.cyl(.05, .09, 1.0, { ...steel([0, 8.42, 0]), seg: 8 }); for (const [y, w] of [[8.3, .9], [8.52, .66], [8.74, .42]]) { k.box(.04, .04, w, steel([0, y, 0], undefined, { flat: 1, keep: 1 })); k.box(w, .04, .04, steel([0, y, 0], undefined, { flat: 1, keep: 1 })); } k.cyl(.06, .06, .1, { ...lit(CH.ALWAYS, 0xff5a2a, 6)([0, 8.96, 0]), seg: 8 });
  // dish on a turning mount
  k.on(1); k.push([-1.05, 4.54, 1.05]); k.cyl(.22, .28, .3, { ...gun([0, .15, 0]), seg: 12 }); k.box(.16, .9, .3, bone([0, .7, 0])); k.push([.05, 1.3, 0], [0, 0, -.82]); k.lathe([[0, 0], [.35, .04], [.66, .16], [.88, .34], [.98, .5], [.95, .52], [.84, .38], [.62, .21], [.33, .09], [0, .05]], { ...bone(), seg: 22 }); k.lathe([[.9, .36], [1.0, .49], [1.0, .54], [.94, .53]], { ...orange(), seg: 22 }); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.push([Math.cos(a) * .42, .5, Math.sin(a) * .42], [0, -a, .72]); k.box(.025, .92, .025, steel([0, 0, 0], undefined, { flat: 1, keep: 1 })); k.pop(); } k.cyl(.07, .1, .16, { ...orange([0, .82, 0]), seg: 10 }); k.cyl(.12, .16, .3, { ...gun([0, -.12, 0]), seg: 10 }); k.pop(); k.pop(); k.on(0);
  k.box(.6, .42, .5, orange([1.15, 4.76, -1.05], [0, PI / 4, 0], { b: .04 })); k.box(.34, .3, .34, bone([-1.2, 4.7, -1.0], [0, PI / 4, 0])); k.cyl(.02, .03, 1.6, { ...steel([-1.25, 5.4, -1.02]), seg: 6, b: 0, keep: 1 });
}

export const MODELS = {
  belt, beltL: k => curve(k, -1), beltR: k => curve(k, 1), splitter, tunnel, inserter, chest, drill, furnace, assembler, generator, pole, lab, wallcore, wallarm, bastcore, bastarm, bagcore, bagarm, razcore, razarm, gate, step, mine, radio, motorpool, turret, mortar, tesla, locker, lamp, transmitter, core: coreModel,
};
export function buildModel(key, lod = 0) { const k = new BKit(lod); MODELS[key](k); return k.geometry(); }
// Which rig drives a model key
export const rigOf = key => key;
