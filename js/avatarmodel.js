// The human rig: a 1.82 m person as rigid segments on one skinned mesh, and the contractor built on it.
//
// CONVENTIONS  Every segment is authored in its own joint space: joint at the origin, limbs hanging along -Y, front = -Z.
//   All skeleton inverses are identity, so a bone's matrix is simply where that joint is; bones are a flat list, not a tree.
//   Hands are authored in GUN space: origin on the pistol grip, barrel along -Z.
//
// SHARED, STABLE (use these to build other people, e.g. hostile soldiers)
//   BONES, B            bone names, name -> index ('gun' is the last one: the held weapon)
//   DIM                 joint layout and limb lengths in metres
//   loft(rows, opts)    closed organic body along Y. rows = [y, rx, rz, cx, cz, n]; opts seg, sub, fold, quilt, caps -> raw for Kit.add
//   panel(rows, a0, a1, v0, v1, t, opts)   armour plate hugging a loft between two angles (deg, 0 = front, + = right)
//   segments            the contractor's own parts, {bone: kit => ...}: reuse handL, handR, footL... as they are
//   buildRig(segs)      {bone: kit => ...} -> { g, mask }: one BufferGeometry with position, normal, color, aSurf, skinIndex,
//                       skinWeight. mask = vertices painted TEAM, to recolour. Draw it with hullMaterial().
//   withGun(body, gun)  body + gun geometry as one skinned geometry, gun on bone B.gun (one draw call)
//   TEAM                placeholder colour for recolourable parts
//   solveIK(a, target, l1, l2, pole, mid, bend)   two-bone IK. Pulls target into reach, writes the middle joint and the bend axis
//   aimLimb(bone, from, to, back)   put a limb segment at `from`, hanging toward `to`, its back turned to `back`.
//                       bone is anything with .position and .quaternion, so it also works for instance matrices
// CONTRACTOR  outfit(color, gunId, gunGeo) cached body + gun · bodyGeometry(color) · HOLD hand points per gun ·
//   fallbackGun(id), toolModel(), flatten(obj) for held things
import * as THREE from 'three';
import { Kit } from './kit.js';
import { PAL } from './config.js';

export const BONES = ['pelvis', 'spine', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'gun'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
// Joint layout in metres for a 1.82 m person standing in boots and helmet.
export const DIM = {
  hipY: .93, hipX: .1, thigh: .43, shin: .41, ankle: .09,       // leg chain
  spine: .07, chest: .2, neck: .335,                            // pelvis→spine, pelvis→chest, chest→neck
  shX: .2, shY: .262, upper: .285, fore: .255,                  // shoulder from the chest joint, arm chain
  wristR: [.012, -.034, .082], wristL: [-.03, -.072, .066],     // wrist from each hand origin, in gun space
};

const cloth = { bone: 0xa39c8b, dark: 0x343a40, darker: 0x22262a, glove: 0x1d2023, boot: 0x1a1b1d };
const C = { ...cloth, shell: PAL.bone, steel: PAL.steel, gun: PAL.gun, black: PAL.black, rubber: PAL.rubber, cool: PAL.lightCool, warm: PAL.lightWarm };
export const TEAM = 0xff00ff; // placeholder, swapped per player

const { sin, cos, abs, sign, pow, PI, max, min } = Math;
const lerp = (a, b, t) => a + (b - a) * t;

// ---- Organic surfaces the Kit has no primitive for ------------------------------------------------------------------
// Body of revolution with a superellipse section. rows: [y, rx, rz, cx, cz, n], front is angle -90 deg (-Z).
function sampler(rows) {
  const ys = rows.map(r => r[0]), full = rows.map(r => [r[0], r[1], r[2], r[3] ?? 0, r[4] ?? 0, r[5] ?? 2.3]);
  const at = v => { // Catmull-Rom through the rows, v 0..1 by row index
    const f = v * (full.length - 1), i = min(full.length - 2, f | 0), t = f - i, p = full[max(0, i - 1)], a = full[i], b = full[i + 1], q = full[min(full.length - 1, i + 2)];
    return a.map((_, k) => k === 0 ? lerp(a[0], b[0], t) : .5 * (2 * a[k] + (b[k] - p[k]) * t + (2 * p[k] - 5 * a[k] + 4 * b[k] - q[k]) * t * t + (3 * a[k] - p[k] - 3 * b[k] + q[k]) * t * t * t));
  };
  return { ys, at, point(a, v, grow = 0) {
    const [y, rx, rz, cx, cz, n] = at(v), c = cos(a), s = sin(a), e = 2 / n;
    return [cx + (rx + grow) * sign(c) * pow(abs(c), e), y, cz + (rz + grow) * sign(s) * pow(abs(s), e)];
  } };
}
// Triangulates a (cols+1)x(rows+1) grid of points with smooth normals.
function grid(P, cols, rows, wrap, wearFn) {
  const pos = [], nor = [], wear = [], N = P.map(() => [0, 0, 0]), id = (i, j) => j * (cols + 1) + i, faces = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1); faces.push([a, d, c], [a, c, b]); }
  const nrm = ([a, b, c]) => { const A = P[a], Bq = P[b], D = P[c], u = [Bq[0] - A[0], Bq[1] - A[1], Bq[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
  for (const f of faces) { const n = nrm(f); for (const k of f) for (let q = 0; q < 3; q++) N[k][q] += n[q]; }
  if (wrap) for (let j = 0; j <= rows; j++) for (let q = 0; q < 3; q++) { const a = id(0, j), b = id(cols, j), s = N[a][q] + N[b][q]; N[a][q] = N[b][q] = s; }
  for (const n of N) { const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
  for (const f of faces) for (const k of f) { pos.push(...P[k]); nor.push(...N[k]); wear.push(wearFn ? wearFn(k % (cols + 1), k / (cols + 1) | 0) : 0); }
  return { pos, nor, wear };
}
function merge(...raws) { const o = { pos: [], nor: [], wear: [] }; for (const r of raws) for (const k in o) for (const v of r[k]) o[k].push(v); return o; }
// Padded cloth or cast shell. fold = [amplitude, wrinkles, seed] makes fabric bunch, more toward the ends;
// quilt = [depth, rows] stitches it into puffy bands.
export function loft(rows, { seg = 14, sub = 3, fold, quilt, caps = 3 } = {}) {
  const S = sampler(rows), R = (rows.length - 1) * sub, P = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= seg; i++) {
    const v = j / R, a = i / seg * PI * 2; let g = 0;
    if (fold) { const [amp, fr, sd = 0] = fold, w = .45 + 1.1 * pow(abs(v * 2 - 1), 1.5); g = amp * w * (sin(v * fr + sin(a + sd) * 1.7) * .65 + sin(v * fr * 1.9 + a * 2 + sd * 3) * .35); }
    if (quilt) g += quilt[0] * (pow(abs(sin(v * PI * quilt[1])), .6) - .75);
    P.push(S.point(a, v, g));
  }
  const parts = [grid(P, seg, R, true)];
  const cap = (j, up) => { const c = [0, 0, 0], ring = P.slice(j * (seg + 1), j * (seg + 1) + seg); for (const p of ring) for (let q = 0; q < 3; q++) c[q] += p[q] / seg; const o = { pos: [], nor: [], wear: [] }; for (let i = 0; i < seg; i++) { const a = ring[i], b = ring[(i + 1) % seg]; o.pos.push(...c, ...(up ? b : a), ...(up ? a : b)); for (let k = 0; k < 3; k++) { o.nor.push(0, up ? 1 : -1, 0); o.wear.push(0); } } return o; };
  if (caps & 1) parts.push(cap(0, rows[0][0] > rows.at(-1)[0])); if (caps & 2) parts.push(cap(R, rows[0][0] < rows.at(-1)[0]));
  const m = merge(...parts); if (rows[0][0] > rows.at(-1)[0]) flip(m, parts[0].pos.length); return m;
}
function flip(m, end) { // rows given top to bottom wind the other way
  for (let i = 0; i < end; i += 9) for (let k = 0; k < 3; k++) { let q = m.pos[i + 3 + k]; m.pos[i + 3 + k] = m.pos[i + 6 + k]; m.pos[i + 6 + k] = q; q = m.nor[i + 3 + k]; m.nor[i + 3 + k] = m.nor[i + 6 + k]; m.nor[i + 6 + k] = q; }
  for (let i = 0; i < end; i++) m.nor[i] = -m.nor[i];
}
// Hard panel that hugs a loft between angles a0..a1 and heights v0..v1, raised by t with a chamfered rim.
// a0/a1 may be functions of v so panels can taper. Angles in degrees, 0 = front (-Z), positive = toward +X.
export function panel(rows, a0, a1, v0, v1, t, { nu = 8, nv = 5, lift = 0, rim = .12 } = {}) {
  const S = sampler(rows), A = (x, v) => typeof x === 'function' ? x(v) : x, us = [0], vs = [0]; for (let i = 0; i <= nu; i++) us.push(rim * .5 + (1 - rim) * i / nu); for (let i = 0; i <= nv; i++) vs.push(rim + (1 - rim * 2) * i / nv); us.push(1); vs.push(1);
  const P = [], cols = us.length - 1, rws = vs.length - 1;
  for (let j = 0; j <= rws; j++) for (let i = 0; i <= cols; i++) { const v = lerp(v0, v1, vs[j]), edge = i === 0 || j === 0 || i === cols || j === rws; P.push(S.point((lerp(A(a0, vs[j]), A(a1, vs[j]), us[i]) - 90) * PI / 180, v, edge ? -.004 : lift + t)); }
  const m = grid(P, cols, rws, false, (i, j) => i < 1 || j < 1 || i > cols - 1 || j > rws - 1 ? 1 : i <= 1 || j <= 1 || i >= cols - 1 || j >= rws - 1 ? .5 : 0);
  // orient outward
  const c = S.at((v0 + v1) / 2), k = (m.nor.length / 2 / 3 | 0) * 3; if ((m.pos[k] - c[3]) * m.nor[k] + (m.pos[k + 2] - c[4]) * m.nor[k + 2] < 0) flip(m, m.pos.length);
  return m;
}

// ---- Segments -------------------------------------------------------------------------------------------------------
const fab = (c, r = .92) => ({ c, r, m: 0, w: 0 });            // cloth: no bare metal showing
const hard = (c, r = .5, w = .3) => ({ c, r, m: .05, w });      // painted armour
const metal = (c = PAL.steel, r = .38) => ({ c, r, m: 1, w: .4 });
const glow = (c, e) => ({ c, e, w: 0 });
const beacon = { c: TEAM, e: 1.5, w: 0 };                       // team-colour marker light, brighter with distance (avatars.js)
const team = o => ({ c: TEAM, r: .5, m: .05, w: .3, ...o });

const CHEST = [[-.085, .15, .106], [-.06, .166, .121], [.04, .188, .137, 0, -.004], [.14, .203, .143, 0, -.004, 2.6], [.225, .198, .132, 0, .004, 2.7], [.285, .15, .108, 0, .01, 2.5], [.33, .086, .086, 0, .008]];
const HELM = [[.012, .072, .08, 0, -.012], [.04, .096, .116, 0, -.014, 2.5], [.085, .115, .14, 0, -.01, 2.5], [.145, .123, .148, 0, -.004, 2.4], [.205, .118, .142, 0, .004, 2.3], [.252, .096, .116, 0, .01, 2.2], [.283, .056, .068, 0, .014], [.292, .008, .01, 0, .014]];
const THIGH = [[.05, .08, .09, 0, .004], [-.04, .092, .103], [-.17, .09, .1, 0, -.004], [-.31, .077, .086, 0, -.004], [-.43, .068, .074, 0, 0], [-.46, .058, .062]];
const SHIN = [[.035, .06, .064, 0, .002], [-.05, .068, .078, 0, .008], [-.14, .069, .08, 0, .012], [-.23, .064, .068, 0, .006], [-.26, .06, .064]];
const UPPER = [[.062, .044, .048], [.035, .068, .07], [-.05, .07, .073], [-.15, .064, .067], [-.24, .058, .06], [-.305, .05, .052]];
const FORE = [[.03, .05, .052], [-.03, .059, .061], [-.1, .058, .06], [-.18, .049, .05], [-.235, .042, .043]];

function pelvis(k) {
  const rows = [[-.14, .13, .115, 0, .004, 2.6], [-.08, .166, .132, 0, .002, 2.6], [0, .17, .13, 0, 0, 2.6], [.07, .162, .118], [.12, .152, .108]];
  k.add(loft([[-.16, .1, .1], [-.08, .16, .126, 0, .002, 2.6], ...rows.slice(2)], { fold: [.004, 11, 1] }), fab(C.dark));
  const hem = [[-.092, .206, .166, 0, .004, 2.6], [-.082, .211, .17, 0, .004, 2.6], [-.03, .199, .155, 0, .002, 2.6], [.05, .172, .126, 0, 0, 2.6]]; // jacket hem
  k.add(loft(hem, { fold: [.004, 7, 4], seg: 20 }), fab(C.bone)).add(loft([[-.096, .206, .166, 0, .004, 2.6], [-.086, .2135, .173, 0, .004, 2.6], [-.076, .2125, .172, 0, .004, 2.6]], { seg: 20, sub: 1, fold: [.004, 0, 4] }), fab(C.dark, .85));
  k.add(loft([[.018, .19, .146, 0, 0, 2.6], [.064, .184, .14, 0, 0, 2.6]], { seg: 18, sub: 1 }), { c: C.black, r: .7, w: .15 }); // belt
  k.box(.062, .046, .02, { at: [0, .042, -.148], ...metal(PAL.steel) }).box(.03, .018, .024, { at: [0, .042, -.151], ...hard(C.black) });
  for (const [x, z, ry, h] of [[-.17, -.105, .8, .105], [.178, -.085, -1.0, .09], [-.212, .035, 1.5, .12]]) k.push([x, -.01, z], [0, ry, 0]).box(.08, h, .044, { b: .01, ...fab(C.darker, .85) }).box(.084, .032, .05, { at: [0, h * .36, -.001], b: .008, ...fab(C.dark, .85) }).box(.016, .012, .006, { at: [0, h * .22, -.026], ...metal() }).pop();
  k.push([.222, -.045, .03]).box(.03, .15, .05, { b: .008, ...hard(C.gun, .55) }).cyl(.014, .014, .12, { at: [.018, .02, 0], ...metal() }).box(.034, .02, .054, { at: [0, .06, 0], ...team() }).pop(); // tool holster
}
function spine(k) {
  k.add(loft([[-.03, .156, .11], [.03, .155, .11], [.085, .149, .105], [.15, .138, .096]], { quilt: [.009, 3], sub: 5, seg: 16 }), fab(C.bone));
  k.add(panel([[-.01, .158, .112], [.06, .16, .114], [.13, .16, .116]], -36, 36, .02, .98, .021, { nv: 3 }), fab(C.dark, .8));
  for (const y of [.02, .06, .1]) k.box(.15, .012, .014, { at: [0, y, -.133], ...hard(C.gun, .6) });
}
function chest(k) {
  k.add(loft(CHEST, { quilt: [.013, 6], sub: 4, seg: 20 }), fab(C.bone));
  // front plate, stepped, with the team stripe running across it
  k.add(panel(CHEST, v => lerp(-40, -50, v), v => lerp(40, 50, v), .2, .73, .03, { nu: 12, nv: 6, rim: .1 }), hard(C.dark, .62, .4));
  k.add(panel(CHEST, -47, 47, .555, .655, .038, { nu: 12, nv: 2, rim: .08 }), team());
  k.add(panel(CHEST, -30, -4, .29, .5, .046, { nu: 4, nv: 3 }), hard(C.darker, .7, .3)).add(panel(CHEST, 4, 30, .29, .5, .046, { nu: 4, nv: 3 }), hard(C.darker, .7, .3));
  k.box(.03, .018, .012, { at: [-.105, .1, -.158], rot: [0, .45, 0], ...glow(C.cool, 2) }).box(.044, .03, .014, { at: [-.105, .1, -.153], rot: [0, .45, 0], ...hard(C.black) });
  k.box(.05, .034, .016, { at: [.1, .098, -.153], rot: [0, -.42, 0], ...hard(C.gun) }).cyl(.006, .006, .06, { at: [.115, .14, -.147], ...metal() });
  // side plates and harness straps over the shoulders
  for (const s of [-1, 1]) {
    k.add(panel(CHEST, s > 0 ? 62 : -118, s > 0 ? 118 : -62, .2, .62, .02, { nu: 6 }), hard(C.dark, .7, .3));
    k.tube([[s * .1, .2, -.142], [s * .118, .268, -.105], [s * .13, .3, -.01], [s * .125, .265, .1], [s * .1, .16, .16]], .019, { scale: [1.35, 1, 1], at: [-s * .035, 0, 0], ...fab(C.darker, .8), seg: 6 });
  }
  // collar and neck seal
  k.add(loft([[.25, .128, .112, 0, .012], [.272, .143, .13, 0, .012, 2.4], [.302, .142, .134, 0, .014, 2.4], [.325, .126, .122, 0, .012, 2.3], [.336, .1, .1, 0, .01]], { seg: 22, sub: 3, fold: [.004, 5, 2] }), fab(C.dark, .9)); // padded storm collar
  k.box(.02, .05, .02, { at: [0, .285, -.122], rot: [.1, 0, 0], ...metal() });
  // backpack: frame, two batteries, status bar, hose, whip antenna
  k.push([0, .075, .215]);
  k.box(.3, .4, .1, { b: .018, ...hard(C.shell, .55, .7) }).box(.24, .33, .075, { at: [0, .01, .068], b: .02, ...hard(C.dark, .6) });
  k.box(.31, .05, .108, { at: [0, .125, .002], b: .008, ...team() });
  for (const s of [-1, 1]) k.cyl(.047, .047, .285, { at: [s * .064, -.012, .098], ...metal(0x565c62, .42) }).cyl(.05, .05, .03, { at: [s * .064, .112, .098], ...hard(C.gun) }).cyl(.05, .05, .034, { at: [s * .064, -.138, .098], ...hard(C.gun) }).box(.012, .15, .008, { at: [s * .064, -.01, .146], ...glow(C.cool, 1.5) });
  k.box(.09, .06, .05, { at: [0, .2, .03], b: .01, ...hard(C.gun) }).box(.05, .012, .01, { at: [0, .21, .057], ...glow(C.cool, 3) });
  k.box(.2, .02, .012, { at: [0, .176, .052], ...beacon }).box(.26, .013, .01, { at: [0, -.2, .04], ...beacon });
  k.box(.34, .035, .035, { at: [0, -.2, .02], b: .008, ...metal(PAL.steel, .5) });
  k.cyl(.004, .006, .3, { at: [-.125, .34, .0], rot: [.1, 0, .06], seg: 6, ...metal(0x30343a, .5) }).cyl(.011, .013, .05, { at: [-.123, .2, 0], ...hard(C.black) });
  k.pop();
  k.tube([[.13, .2, .22], [.175, .27, .16], [.12, .335, .075], [.07, .35, .05]], .013, { ...fab(C.rubber, .7), seg: 6 });
}
function head(k) {
  k.add(loft(HELM, { seg: 26, sub: 3 }), hard(C.shell, .42, .35));
  k.add(loft([[-.05, .07, .078, 0, .01], [.0, .078, .086, 0, .006], [.03, .086, .094, 0, 0]], { seg: 16, sub: 2 }), fab(C.darker, .8)); // neck gaiter
  // visor: dark surround, glass, and the light band behind it
  k.add(panel(HELM, -84, 84, .3, .645, .006, { nu: 16, nv: 6, rim: .07 }), hard(C.black, .5, .1));
  k.add(panel(HELM, -76, 76, .345, .6, .0125, { nu: 16, nv: 5, rim: .07 }), { c: PAL.glass, r: .2, m: .5, w: 0 });
  k.add(panel(HELM, -60, 60, .5, .55, .0165, { nu: 14, nv: 1, rim: .1 }), glow(0x8fd6ff, 1.7));
  // brow and team band, wrapping the back of the shell
  k.add(panel(HELM, -72, 72, .648, .69, .02, { nu: 14, nv: 1 }), hard(C.dark, .5));
  k.add(panel(HELM, 88, 272, .46, .575, .008, { nu: 16, nv: 2, rim: .06 }), team());
  k.add(panel(HELM, -11, 11, .7, .97, .009, { nu: 3, nv: 5 }), team()).add(panel(HELM, 169, 191, .6, .97, .009, { nu: 3, nv: 6 }), team());
  k.add(panel(HELM, 160, 200, .5, .545, .013, { nu: 4, nv: 1, rim: .1 }), beacon);
  // jaw respirator
  k.push([0, .046, -.125], [.16, 0, 0]).box(.1, .062, .05, { b: .014, ...hard(C.dark, .55) }).box(.052, .03, .02, { at: [0, .002, -.026], b: .004, ...hard(C.black, .6) });
  for (let i = -1; i <= 1; i++) k.box(.044, .004, .006, { at: [0, .002 + i * .009, -.036], ...metal(PAL.steel, .5) }); k.pop();
  for (const s of [-1, 1]) {
    k.push([s * .08, .044, -.1], [PI / 2 - .1, 0, s * -.62]).cyl(.031, .034, .04, { seg: 14, ...hard(C.gun, .5) }).cyl(.024, .024, .01, { at: [0, -.022, 0], seg: 14, ...metal(PAL.steel, .5) }).pop();
    k.push([s * .124, .125, .012], [0, 0, PI / 2]).cyl(.043, .047, .026, { seg: 18, ...hard(C.dark, .5) }).cyl(.028, .028, .032, { seg: 16, ...metal(PAL.steel, .45) }).pop(); // ear pods
  }
  k.push([.134, .178, -.07], [0, -.12, 0]).box(.03, .034, .075, { b: .007, ...hard(C.gun) }).cyl(.0125, .0125, .01, { at: [0, 0, -.04], rot: [PI / 2, 0, 0], ...glow(C.warm, 3.4) }).pop(); // head torch
}
function arm(k, s) { // s = +1 right (+X)
  k.add(loft(UPPER, { quilt: [.017, 6], fold: [.002, 9, s], sub: 4, seg: 12 }), fab(C.bone));
  const cap = [[.082, .03, .034, s * .004], [.066, .066, .068, s * .006, 0, 2.5], [.02, .082, .083, s * .006, 0, 2.6], [-.05, .084, .085, s * .008, 0, 2.6], [-.1, .078, .08, s * .008, 0, 2.6]];
  k.add(panel(cap, s > 0 ? 8 : -172, s > 0 ? 172 : -8, .1, .98, .009, { nu: 10, nv: 5, rim: .07 }), s > 0 ? team() : hard(C.shell, .5, .3));
  k.add(panel(cap, s > 0 ? 30 : -150, s > 0 ? 150 : -30, .66, .88, .015, { nu: 8, nv: 1, rim: .1 }), s > 0 ? hard(C.dark, .5) : team());
  k.add(panel(cap, s > 0 ? 34 : -146, s > 0 ? 146 : -34, .52, .6, .017, { nu: 8, nv: 1, rim: .1 }), beacon);
  k.add(loft([[-.232, .063, .066], [-.262, .064, .069, 0, .004], [-.3, .06, .064, 0, .004]], { seg: 12, sub: 2 }), fab(C.dark, .85));
  k.add(panel([[-.23, .064, .068], [-.28, .066, .072, 0, .004], [-.32, .056, .06]], 128, 232, .0, 1, .012, { nu: 5, nv: 4 }), hard(C.gun, .6)); // elbow pad
}
function fore(k, s) {
  k.add(loft(FORE, { quilt: [.013, 5], fold: [.002, 9, s + 2], sub: 4, seg: 12 }), fab(C.bone));
  k.add(panel(FORE, s > 0 ? 20 : -170, s > 0 ? 170 : -20, .3, .86, .011, { nu: 8, nv: 4 }), hard(C.dark, .6, .4));
  k.add(loft([[-.196, .05, .051], [-.222, .053, .054], [-.25, .047, .048]], { seg: 12, sub: 2 }), fab(C.glove, .8)); // glove cuff
  if (s < 0) k.push([-.066, -.125, -.012], [0, 0, 0]).box(.012, .07, .05, { b: .004, ...hard(C.black) }).box(.006, .054, .036, { at: [-.006, 0, 0], ...glow(C.cool, 1.2) }).pop(); // wrist display
}
const fing = (k, pts, r, c = C.glove) => { for (let i = 0; i < pts.length - 1; i++) { const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), d = b.clone().sub(a), q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); k.box(r * 2, d.length() + r * 1.1, r * 2, { at: a.add(b).multiplyScalar(.5).toArray(), rot: [q.x, q.y, q.z], b: r * .55, ...fab(c, .8) }); } };
function handR(k) { // wrapped round a pistol grip
  k.box(.034, .092, .07, { at: [.034, -.006, .018], rot: [-.2, 0, 0], b: .012, ...fab(C.glove, .8) }).box(.012, .07, .05, { at: [.054, -.002, .02], rot: [-.2, 0, 0], b: .005, ...hard(C.dark, .6) });
  k.box(.052, .06, .034, { at: [.012, -.004, .046], rot: [-.2, 0, 0], b: .012, ...fab(C.glove, .8) });
  for (let i = 0; i < 3; i++) { const y = .008 - i * .024, z = i * .006; fing(k, [[.036, y, -.012 + z], [.026, y, -.044 + z], [-.014, y, -.047 + z], [-.03, y, -.02 + z]], .0115); }
  fing(k, [[.036, .034, -.01], [.034, .036, -.05], [.022, .032, -.076]], .0105); // trigger finger
  fing(k, [[.006, .036, .046], [-.026, .036, .02], [-.032, .032, -.014]], .012);
  k.add(loft([[-.03, .036, .034], [.0, .034, .032], [.03, .03, .03]], { seg: 10, sub: 1 }), { at: [.012, -.022, .062], rot: [PI / 2 - .3, 0, 0], ...fab(C.glove, .8) });
}
function handL(k) { // palm up under a handguard
  k.box(.072, .032, .092, { at: [-.006, -.046, .004], b: .012, ...fab(C.glove, .8) }).box(.052, .012, .06, { at: [-.008, -.064, .006], b: .005, ...hard(C.dark, .6) });
  for (let i = 0; i < 4; i++) { const z = -.034 + i * .024; fing(k, [[.022, -.044, z], [.041, -.022, z], [.036, .012, z]], .0112); }
  fing(k, [[-.034, -.04, .02], [-.046, -.012, .004], [-.038, .014, -.012]], .0125);
  k.add(loft([[-.03, .036, .034], [0, .034, .032], [.03, .03, .03]], { seg: 10, sub: 1 }), { at: [-.018, -.058, .048], rot: [PI / 2 - .5, 0, -.2], ...fab(C.glove, .8) });
}
function thigh(k, s) {
  k.add(loft(THIGH, { fold: [.006, 16, s * 2], seg: 14 }), fab(C.dark));
  k.push([s * .096, -.2, .008], [0, 0, s * .1]).box(.034, .15, .11, { b: .012, ...fab(C.darker, .85) }).box(.038, .04, .114, { at: [0, .062, 0], b: .008, ...fab(C.dark, .8) }).box(.006, .012, .02, { at: [s * .02, .046, 0], ...metal() }).pop(); // cargo pocket
  k.add(panel(THIGH, -44, 44, .3, .6, .013, { nu: 6, nv: 4 }), hard(C.dark, .7, .25));
}
function shin(k, s) {
  k.add(loft(SHIN, { fold: [.005, 13, s + 5], seg: 14 }), fab(C.dark));
  const knee = [[.075, .054, .056, 0, -.004], [.05, .07, .074, 0, -.006], [-.01, .076, .083, 0, -.004], [-.06, .07, .078, 0, 0], [-.09, .06, .07, 0, .006]];
  k.add(panel(knee, -64, 64, .02, .98, .012, { nu: 8, nv: 5 }), hard(C.dark, .5, .4)).add(panel(knee, -34, 34, .3, .66, .021, { nu: 4, nv: 2 }), hard(C.gun, .6));
  const shaft = [[-.2, .072, .078, 0, .008], [-.24, .074, .08, 0, .008], [-.33, .064, .072, 0, .004], [-.42, .058, .072, 0, .002]];
  k.add(loft(shaft, { seg: 14, sub: 2 }), { c: C.boot, r: .72, w: .12 });
  k.add(loft([[-.188, .074, .08, 0, .008], [-.204, .078, .084, 0, .008], [-.222, .075, .081, 0, .008]], { seg: 14, sub: 1 }), fab(C.bone)); // gaiter cuff
  k.add(panel([[-.09, .068, .08, 0, .01], [-.2, .072, .078, 0, .008], [-.34, .064, .072, 0, .004]], -38, 38, .05, .95, .014, { nu: 5, nv: 4 }), hard(C.dark, .55, .3));
  for (const y of [-.27, -.335]) k.add(loft([[y - .01, .072, .079, 0, .006], [y + .01, .072, .08, 0, .006]], { seg: 12, sub: 1 }), { c: C.black, r: .6, w: .1 }).box(.02, .024, .012, { at: [s * .074, y, 0], rot: [0, PI / 2, 0], ...metal() });
}
function foot(k, s) { // ankle at the origin, sole at -ankle
  const y0 = -DIM.ankle;
  k.add(loft([[y0 + .028, .046, .128, 0, -.055, 2.8], [y0 + .055, .047, .124, 0, -.052, 2.7], [y0 + .085, .045, .098, 0, -.03, 2.5], [y0 + .118, .048, .07, 0, .0, 2.3], [y0 + .15, .054, .066, 0, .004]], { seg: 16, sub: 2 }), { c: C.boot, r: .72, w: .15 });
  k.add(loft([[y0, .05, .136, 0, -.056, 3.2], [y0 + .012, .054, .141, 0, -.056, 3.2], [y0 + .032, .051, .136, 0, -.056, 3.2]], { seg: 18, sub: 1 }), { c: C.rubber, r: .95, w: 0 });
  k.add(panel([[y0 + .02, .053, .14, 0, -.056, 3], [y0 + .06, .05, .13, 0, -.054, 2.7], [y0 + .09, .044, .1, 0, -.04, 2.5]], -62, 62, .1, .9, .008, { nu: 8, nv: 3 }), hard(C.dark, .55, .35)); // toe cap
  k.box(.09, .022, .05, { at: [0, y0 + .012, .055], b: .004, c: C.rubber, r: .95, w: 0 });
}
export const segments = { pelvis, spine, chest, head, armL: k => arm(k, -1), armR: k => arm(k, 1), foreL: k => fore(k, -1), foreR: k => fore(k, 1), handL, handR, thighL: k => thigh(k, -1), thighR: k => thigh(k, 1), shinL: k => shin(k, -1), shinR: k => shin(k, 1), footL: k => foot(k, -1), footR: k => foot(k, 1) };

// Merge {bone: kit => ...} into one rigidly skinned geometry.
export function buildRig(segs) {
  const used = BONES.filter(n => segs[n]), parts = used.map(n => { const k = new Kit(); segs[n](k); return k.geometry(); }), N = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const g = new THREE.BufferGeometry(), tm = new THREE.Color(TEAM), mask = []; let o = 0;
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4]]) { const a = new Float32Array(N * size); o = 0; for (const p of parts) { a.set(p.attributes[name].array, o); o += p.attributes[name].array.length; } g.setAttribute(name, new THREE.BufferAttribute(a, size)); }
  const si = new Uint8Array(N * 4), sw = new Uint8Array(N * 4); o = 0; parts.forEach((p, k) => { for (let i = p.attributes.position.count; i--; o++) { si[o * 4] = B[used[k]]; sw[o * 4] = 255; } });
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  const col = g.attributes.color.array; for (let i = 0; i < N; i++) if (abs(col[i * 3] - tm.r) < .01 && col[i * 3 + 1] < .01 && abs(col[i * 3 + 2] - tm.b) < .01) mask.push(i);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.9);
  return { g, mask };
}
let base; // shared vertex data, only colours differ between players
const bodies = new Map();
// Geometry for one team colour (cached; everything but the colour attribute is shared).
export function bodyGeometry(color) {
  const c = new THREE.Color(color), key = c.getHexString(); if (bodies.has(key)) return bodies.get(key);
  base ??= buildRig(segments); const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'aSurf', 'skinIndex', 'skinWeight']) g.setAttribute(n, base.g.attributes[n]);
  const col = base.g.attributes.color.array.slice(); for (const i of base.mask) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.boundingSphere = base.g.boundingSphere.clone(); bodies.set(key, g); return g;
}

// Body and gun as one skinned geometry, so an armed person is a single draw.
export function withGun(body, gunGeo) {
  const src = gunGeo.index ? gunGeo.toNonIndexed() : gunGeo, g = new THREE.BufferGeometry(), nb = body.attributes.position.count, ng = src.attributes.position.count;
  for (const n of ['position', 'normal', 'color', 'aSurf']) { const q = body.attributes[n].itemSize, a = new Float32Array((nb + ng) * q), from = src.attributes[n]; a.set(body.attributes[n].array, 0); if (from.itemSize === q && !from.normalized) a.set(from.array.subarray(0, ng * q), nb * q); else for (let i = 0; i < ng; i++) for (let j = 0; j < q; j++) a[(nb + i) * q + j] = from.getComponent(i, j); g.setAttribute(n, new THREE.BufferAttribute(a, q)); }
  const si = new Uint8Array((nb + ng) * 4), sw = new Uint8Array((nb + ng) * 4); si.set(body.attributes.skinIndex.array); sw.set(body.attributes.skinWeight.array); for (let i = nb; i < nb + ng; i++) { si[i * 4] = B.gun; sw[i * 4] = 255; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.boundingSphere = body.boundingSphere.clone(); return g;
}
const outfits = new Map();
export function outfit(color, id, gunGeo) {
  const key = new THREE.Color(color).getHexString() + id + gunGeo.id; if (!outfits.has(key)) outfits.set(key, withGun(bodyGeometry(color), gunGeo)); return outfits.get(key);
}

// ---- Limbs ----------------------------------------------------------------------------------------------------------
const dir = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), m4 = new THREE.Matrix4();
export function solveIK(a, target, l1, l2, pole, mid, bend) {
  dir.copy(target).sub(a); let L = dir.length(); const far = (l1 + l2) * .9985, near = abs(l1 - l2) + .06; if (L < 1e-5) { dir.set(0, -1, 0); L = near; } else dir.multiplyScalar(1 / L);
  if (L > far || L < near) { L = min(far, max(near, L)); target.copy(a).addScaledVector(dir, L); }
  const c = min(1, max(-1, (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L))), s = Math.sqrt(1 - c * c);
  bend.copy(pole).addScaledVector(dir, -pole.dot(dir)); if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(dir, -dir.z); bend.normalize();
  mid.copy(a).addScaledVector(dir, l1 * c).addScaledVector(bend, l1 * s);
}
export function aimLimb(bone, from, to, back) {
  bone.position.copy(from); by.copy(from).sub(to).normalize(); bz.copy(back).addScaledVector(by, -back.dot(by)); if (bz.lengthSq() < 1e-6) bz.set(1, 0, 0).addScaledVector(by, -by.x); bz.normalize(); bx.crossVectors(by, bz);
  bone.quaternion.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}

// ---- Things to hold -------------------------------------------------------------------------------------------------
// How each gun sits in the hands. fore = where the left hand supports it, mag = what it reaches for on a reload, both in
// the gun model's space (origin on the grip, muzzle toward -Z). They match the handguards in gunmodels.js.
export const HOLD = {
  sidekick: { pistol: true, mag: [0, -.05, .005] }, knife: { pistol: true, mag: [0, 0, 0] }, wasp: { fore: [0, .072, -.22], mag: [0, -.03, -.08] }, kestrel: { fore: [0, .074, -.25], mag: [0, -.02, -.085] }, brute: { fore: [0, .05, -.27], mag: [0, .03, -.06] }, longbow: { fore: [0, .066, -.27], mag: [0, 0, -.1] },
  hailstorm: { low: true, fore: [-.07, .055, -.12], mag: [-.04, -.06, -.12] }, anvil: { shoulder: true, fore: [0, .03, -.215], mag: [0, .12, .3] }, tool: { low: true, fore: [0, .06, -.095] },
};
export function fallbackGun(id) {
  const k = new Kit(), g = PAL.gun, p = id === 'sidekick' || id === 'knife';
  if (p) k.box(.028, .036, .19, { at: [0, .05, -.06], c: g, m: .7, r: .4 }).box(.026, .03, .15, { at: [0, .025, -.05], c: 0x33383d }).box(.028, .1, .045, { at: [0, -.02, .0], rot: [-.2, 0, 0], c: PAL.rubber }).cyl(.008, .008, .02, { at: [0, .052, -.16], rot: [PI / 2, 0, 0], c: 0x111111 });
  else {
    const long = { longbow: 1.45, anvil: 1.1, hailstorm: 1.15 }[id] ?? 1, fat = { anvil: 1.9, hailstorm: 1.7, brute: 1.15 }[id] ?? 1;
    k.box(.05 * fat, .085 * fat, .3, { at: [0, .06, -.1], c: g, m: .5, r: .45 }).box(.046 * fat, .06 * fat, .24 * long, { at: [0, .062, -.34 * long], c: 0x3b4147, r: .5 }).box(.03, .11, .046, { at: [0, -.02, 0], rot: [-.25, 0, 0], c: PAL.rubber })
      .box(.03, .15, .062, { at: [0, -.05, -.13], rot: [.15, 0, 0], c: 0x2d3237 }).box(.036, .1, .2, { at: [0, .04, .16], c: g }).cyl(.011 * fat, .011 * fat, .26 * long, { at: [0, .066, -.55 * long], rot: [PI / 2, 0, 0], c: 0x17191b, m: 1, r: .4 }).box(.03, .045, .07, { at: [0, .13, -.12], c: 0x17191b }).box(.02, .016, .22, { at: [0, .09, -.35], c: PAL.orange });
  }
  return { geometry: k.geometry(), muzzle: new THREE.Vector3(0, p ? .052 : .066, p ? -.17 : -.68 * ({ longbow: 1.45, anvil: 1.1, hailstorm: 1.15 }[id] ?? 1)) };
}
// Handheld placement projector, used when the player is building.
export function toolModel() {
  const k = new Kit();
  k.box(.075, .1, .2, { at: [0, .075, -.05], b: .014, c: PAL.orange, r: .5 }).box(.08, .05, .16, { at: [0, .04, -.06], b: .01, c: PAL.gun }).box(.032, .11, .046, { at: [0, -.02, 0], rot: [-.25, 0, 0], c: PAL.rubber, w: 0 });
  k.cyl(.036, .042, .1, { at: [0, .08, -.19], rot: [PI / 2, 0, 0], c: PAL.steel, m: 1, r: .4 }).cyl(.03, .03, .02, { at: [0, .08, -.245], rot: [PI / 2, 0, 0], c: PAL.lightCool, e: 4 });
  for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2 + .5; k.push([Math.cos(a) * .046, .08 + Math.sin(a) * .046, -.23], [0, 0, a]).box(.018, .014, .13, { b: .004, c: 0x33383d }).box(.022, .018, .03, { at: [-.004, 0, -.06], c: PAL.bone }).pop(); }
  k.box(.06, .012, .09, { at: [0, .134, -.03], rot: [.35, 0, 0], c: 0x111315 }).box(.05, .004, .075, { at: [0, .142, -.031], rot: [.35, 0, 0], c: PAL.lightCool, e: 1.6 });
  k.tube([[.03, .1, .05], [.075, .06, .09], [.05, -.03, .06], [.0, -.07, .02]], .007, { c: PAL.rubber, w: 0 }).box(.03, .03, .1, { at: [0, .0, -.17], b: .008, c: 0x2a2e32 }).box(.028, .06, .03, { at: [0, .0, -.2], c: PAL.rubber, w: 0 });
  return { geometry: k.geometry(), muzzle: new THREE.Vector3(0, .08, -.26) };
}
// Flatten whatever gunmodels.js returns (geometry, mesh or group) into one geometry so a gun is one draw call.
export function flatten(src) {
  if (src.isBufferGeometry) return src;
  const geos = []; src.updateMatrixWorld(true); const inv = src.matrixWorld.clone().invert();
  src.traverse(o => { if (!o.isMesh || !o.geometry.attributes.aSurf || o.visible === false) return; let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); geos.push(g); });
  if (!geos.length) return null; if (geos.length === 1) return geos[0];
  const out = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'color', 'aSurf']) { const s = geos[0].attributes[n].itemSize, a = new Float32Array(geos.reduce((t, g) => t + g.attributes[n].count * s, 0)); let o = 0; for (const g of geos) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; } out.setAttribute(n, new THREE.BufferAttribute(a, s)); }
  return out;
}
