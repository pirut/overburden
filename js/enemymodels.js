// Draws everything hostile that is made of rigid parts: guns, the Dredge and loose props. People are in peoplerender.js.
//
// Each kind is ONE instanced draw (two when some are near and some far). Every vertex knows which rigid part it
// belongs to, and a small float texture holds that part's matrix for every one on screen (row = one of them,
// 4 texels per part: three matrix rows, then flash / glow / heat / char-or-fade).
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';
import { ROLES, SLOTS, gunParts, propParts } from './soldiermodels.js';

const PI = Math.PI, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

// ---- paint for the Dredge -----------------------------------------------------------------------
// Near-black gunmetal, with a few dead colours for plates torn off other people's machines.
const D = { c: 0x1a1d21, m: .55, r: .44, w: .5 }, M = { c: 0x30353c, m: .6, r: .4, w: .54 }, B = { c: 0x0c0e10, m: .3, r: .7, w: .25 };
const CH = { c: 0xa9b1b7, m: 1, r: .16, w: 0 }, ST = { c: 0x565d64, m: 1, r: .36, w: .4 }, RB = { c: 0x131416, m: 0, r: .85, w: 0 };
const RU = { c: 0x42281b, m: .4, r: .78, w: .56 }, OR = { c: 0x5a2614, m: .25, r: .66, w: .62 }, BN = { c: 0x5b574e, m: .2, r: .66, w: .62 }, YL = { c: 0x5f480e, m: .25, r: .66, w: .6 };
const LAMP = e => ({ c: 0xffdcae, e, w: 0 }), PANE = { c: 0x0b1115, m: .6, r: .12, w: 0 }; // work lights and armoured glass
const G1 = e => ({ c: 0xff180e, e: e * .55, w: 0 }), HOT = e => ({ c: 0xff2a14, e: e * .62, w: 0 }); // HOT marks what you should shoot


// ---- modelling helpers ------------------------------------------------------------------------
const worn = k => { const p = k.parts.at(-1).raw; for (let i = 0; i < p.wear.length; i++) { const z = Math.abs(p.nor[i * 3 + 2]); if (z > .2 && z < .96) p.wear[i] = 1; } return k; };
const side = (k, pts, width, o = {}) => { k.push(o.at, o.rot).extrude(pts, width, { b: .018, ...o, at: undefined, rot: [0, PI / 2, 0] }); worn(k); return k.pop(); };   // [forward, up] outline, extruded across X
const plan = (k, pts, thick, o = {}) => { k.push(o.at, o.rot).extrude(pts, thick, { b: .018, ...o, at: undefined, rot: [-PI / 2, 0, 0] }); worn(k); return k.pop(); };  // [x, forward] outline, extruded up
const face = (k, pts, depth, o = {}) => { k.push(o.at, o.rot).extrude(pts, depth, { b: .018, ...o, at: undefined, rot: [0, 0, 0] }); worn(k); return k.pop(); };          // [x, up] outline, extruded along Z
const mirror = pts => [...pts, ...pts.slice().reverse().filter(([x]) => Math.abs(x) > 1e-6).map(([x, y]) => [-x, y])];
const axle = (k, r, w, o = {}) => k.cyl(r, r, w, { seg: 12, ...ST, ...o, rot: [0, 0, PI / 2] });
const barrel = (k, rBack, rFront, len, o = {}) => k.cyl(rBack, rFront, len, { seg: 12, ...o, rot: [PI / 2, 0, 0] });
const both = (k, fn) => { fn(1); fn(-1); return k; };
const stripes = (k, w, h, n, o) => { for (let i = 0; i < n; i++) k.box(w / n * .5, h, .012, { ...YL, at: [o.at[0] - w / 2 + (i + .5) * w / n, o.at[1], o.at[2]], rot: [0, 0, .5], b: .003 }); return k; };

// Models are built twice: as written, and coarse (few sides, no bevels) for distance and shadows.
class Coarse extends Kit {
  box(w, h, d, o = {}) { return this.add(plainBox, { ...o, scale: [w, h, d].map((v, i) => v * (Array.isArray(o.scale) ? o.scale[i] : o.scale ?? 1)) }); }
  cyl(a, b, h, o = {}) { return super.cyl(a, b, h, { ...o, b: 0, seg: Math.max(5, Math.round((o.seg ?? 16) * .5)) }); }
  lathe(pts, o = {}) { return super.lathe(pts.length > 5 ? pts.filter((_, i) => i !== 2) : pts, { ...o, seg: Math.max(6, Math.round((o.seg ?? 20) * .5)) }); }
  sphere(r, o = {}) { return super.sphere(r, { ...o, seg: Math.max(6, Math.round((o.seg ?? 16) * .5)) }); }
  torus(r, t, o = {}) { return super.torus(r, t, { ...o, tseg: 3, seg: Math.max(7, Math.round((o.seg ?? 20) * .5)) }); }
  tube(p, r, o = {}) { return super.tube(p, r, { ...o, seg: 3, steps: p.length * 2 }); }
  extrude(p, d, o = {}) { return super.extrude(p, d, { ...o, b: 0 }); }
}

let coarse = false; const kit = () => coarse ? new Coarse() : new Kit();
const plainBox = (() => { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(36) }; })();
// Hydraulic cylinder: sleeve hangs from one anchor, rod from the other, overlapping in between.
function piston(R, r, len) { return { sleeve: kit().sphere(R * 1.15, { ...ST, seg: 7 }).cyl(R, R, len, { ...M, at: [0, -len / 2, 0], seg: 9 }).cyl(R * 1.2, R * 1.2, R, { ...ST, at: [0, -len, 0], seg: 9 }), rod: kit().sphere(r * 1.5, { ...ST, seg: 7 }).cyl(r, r, len, { ...CH, at: [0, -len / 2, 0], seg: 8 }) }; }

// Bucket-wheel excavator, armoured and crewed: operator in the cab, gunners on the deck, four crawler bogies.
function dredgeParts(low = false) { coarse = low;
  const truss = (k, a, b, w, h, n, o) => { // box truss from z=a to z=b
    for (const sx of [1, -1]) for (const sy of [1, -1]) k.box(.16, .16, Math.abs(b - a), { ...o, at: [sx * w / 2, sy * h / 2, (a + b) / 2], b: .03 });
    const st = (b - a) / n, l = Math.hypot(st, h), q = Math.atan2(h, Math.abs(st)); for (let i = 0; i < n; i++) for (const sx of [1, -1]) k.box(.09, .09, l, { ...ST, at: [sx * w / 2, 0, a + (i + .5) * st], rot: [i % 2 ? q : -q, 0, 0], b: .015 }); for (let i = 0; i <= n; i++) for (const sy of [1, -1]) k.box(w, .1, .1, { ...o, at: [0, sy * h / 2, a + i * st], b: .02 }); return k;
  };
  const chassis = kit();
  plan(chassis, mirror([[1.0, 2.3], [1.9, 1.5], [1.9, -1.5], [1.1, -2.3]]), .8, { ...D, b: .12 }); plan(chassis, mirror([[.8, 1.8], [1.4, 1.2], [1.4, -1.2], [.8, -1.8]]), .4, { ...B, at: [0, -.5, 0], b: .08 }); chassis.cyl(1.35, 1.5, .34, { ...ST, at: [0, .5, .2], seg: 28 }).gear(1.42, .16, 40, { ...M, at: [0, .62, .2], rot: [PI / 2, 0, 0], b: .015 });
  both(chassis, s => { for (const z of [-1.55, 1.55]) chassis.cyl(.55, .55, .7, { ...M, at: [s * 1.75, -.05, z], seg: 14 }).cyl(.4, .4, .84, { ...ST, at: [s * 1.75, -.05, z], seg: 12 }); chassis.box(.1, .3, 1.7, { ...YL, at: [s * 1.93, 0, 0], b: .02 }); for (let i = 0; i < 4; i++) chassis.box(.03, .31, .12, { ...B, at: [s * 1.985, 0, -.6 + i * .4], rot: [.6 * s, 0, 0], b: .004 }); chassis.tube([[s * 1.2, -.2, -1.9], [s * 1.7, -.7, -.9], [s * 1.6, -.6, .4], [s * 1.3, -.2, 1.7]], .1, { ...RB, seg: 7 }); chassis.tube([[s * 1.0, -.3, -1.6], [s * 1.3, -.95, -.2], [s * 1.0, -.4, 1.5]], .07, { ...RB, seg: 6 }); });
  chassis.box(1.5, .5, .14, { ...B, at: [0, -.05, -2.32], b: .03 }); for (let i = 0; i < 5; i++) chassis.sphere(i === 2 ? .15 : .1, { ...LAMP(i === 2 ? 2.2 : 1.6), at: [-.52 + i * .26, -.02, -2.4], seg: 9 }); chassis.box(1.2, .3, .7, { ...M, at: [0, -.75, 0], b: .05 }).box(.9, .06, .5, { ...B, at: [0, -.91, 0], b: .01 });
  const tower = kit(); // origin on the slew ring
  side(tower, [[-1.7, 0], [1.3, 0], [1.55, .5], [1.35, 1.5], [.7, 2.2], [-1.2, 2.2], [-1.9, 1.2]], 2.1, { ...D, b: .1 }); side(tower, [[-1.0, 2.1], [.6, 2.1], [.45, 3.0], [-.5, 3.3], [-.95, 2.9]], 1.3, { ...M, b: .08 });
  both(tower, s => { side(tower, [[-1.4, .3], [1.2, .3], [1.3, 1.3], [.5, 1.9], [-1.3, 1.8]], .16, { ...(s > 0 ? OR : M), at: [s * 1.1, 0, 0], b: .05 }); for (let i = 0; i < 5; i++) tower.box(.05, .1, .9, { ...B, at: [s * 1.2, .6 + i * .2, .3], b: .012 }); tower.cyl(.16, .2, 1.7, { ...RU, at: [s * .62, 3.3, .75], seg: 10 }).cyl(.21, .21, .14, { ...ST, at: [s * .62, 4.1, .75], seg: 10 }).cyl(.13, .13, .03, { ...HOT(2.4), at: [s * .62, 4.17, .75], seg: 10, b: 0 }).tube([[s * .9, 1.6, .8], [s * 1.35, 1.9, .3], [s * 1.2, 1.2, -.9]], .08, { ...RB, seg: 6 }).cyl(.03, .05, 1.5, { ...ST, at: [s * .4, 3.8, -.1], rot: [-.1, 0, -s * .15], seg: 6 }); });
  tower.box(1.0, .5, .2, { ...B, at: [0, 2.72, -.52], b: .03 }).box(.86, .16, .05, { ...PANE, at: [0, 2.8, -.64], b: .01 }); for (let i = 0; i < 4; i++) tower.sphere(.07, { ...LAMP(2), at: [-.3 + i * .2, 2.62, -.62], seg: 7 });
  // vent housings, mast, counterweight and its boom
  tower.box(2.3, .16, .5, { ...M, at: [0, 2.2, -1.08], b: .04 }).box(2.3, .16, .5, { ...M, at: [0, 1.32, -1.42], b: .04 }); for (let i = -1; i <= 1; i++) tower.box(.62, .8, .3, { ...B, at: [i * .73, 1.76, -1.1], rot: [.22, 0, 0], b: .03 }); for (const x of [-1.1, -.365, .365, 1.1]) tower.box(.12, .9, .42, { ...D, at: [x, 1.76, -1.22], rot: [.22, 0, 0], b: .03 });
  both(tower, s => tower.box(.2, 3.0, .24, { ...D, at: [s * .5, 3.5, -.25], rot: [.16, 0, 0], b: .04 })); tower.box(1.2, .2, .24, { ...M, at: [0, 4.9, -.02], b: .04 }).sphere(.12, { ...G1(7), at: [0, 5.1, -.02], seg: 9 }); truss(tower, 1.4, 4.4, 1.2, .7, 4, D); tower.box(1.9, 1.3, 1.2, { ...M, at: [0, -.05, 4.6], b: .1 }).box(1.94, .3, .5, { ...YL, at: [0, .1, 4.6], b: .03 }).box(1.5, 1.0, .1, { ...RU, at: [0, -.05, 5.22], b: .03 }); both(tower, s => tower.tube([[s * .5, 4.85, 0], [s * .55, 2.7, 2.2], [s * .6, .5, 4.4]], .035, { ...ST, seg: 5, tension: 0, steps: 6 }));
  const vent = kit().box(.5, .66, .1, { ...HOT(4), b: .02 }); for (let i = 0; i < 4; i++) vent.box(.52, .035, .06, { ...B, at: [0, -.24 + i * .16, -.05], b: .006 }); // the crit zone
  const lid = kit().box(.6, .42, .08, { ...M, b: .025 }).box(.5, .07, .04, { ...D, at: [0, .08, -.05], b: .01 }).box(.5, .07, .04, { ...D, at: [0, -.08, -.05], b: .01 });
  const boom = kit(); axle(boom, .34, 2.0, { seg: 16 }); truss(boom, -.2, -4.7, 1.15, .85, 6, M); boom.box(.7, .12, 4.4, { ...RB, at: [0, .12, -2.4], b: .02 }); for (let i = 0; i < 7; i++) boom.cyl(.09, .09, .74, { ...ST, at: [0, .05, -.7 - i * .6], rot: [0, 0, PI / 2], seg: 7 }); both(boom, s => { side(boom, [[-.4, -.36], [.5, -.5], [1.5, -.1], [1.5, .16], [.4, .4], [-.5, .36]], .16, { ...D, at: [s * .66, 0, -4.4], b: .04 }); boom.box(.1, .5, 1.6, { ...YL, at: [s * .63, .1, -2.4], b: .02 }); boom.tube([[s * .5, .5, -.2], [s * .8, .7, -2.2], [s * .7, .3, -4.4]], .06, { ...RB, seg: 6 }); }); boom.box(.3, .3, .3, { ...B, at: [0, .62, -3.6], b: .03 }).sphere(.13, { ...LAMP(3), at: [0, .62, -3.78], seg: 9 });
  const wheel = kit().cyl(1.55, 1.55, .5, { ...D, rot: [0, 0, PI / 2], seg: 24, b: .05 }).cyl(1.15, 1.15, .62, { ...M, rot: [0, 0, PI / 2], seg: 20, b: .05 }).cyl(.36, .36, 1.5, { ...ST, rot: [0, 0, PI / 2], seg: 14 }).cyl(.2, .2, 1.6, { ...RU, rot: [0, 0, PI / 2], seg: 10, b: 0 });
  for (let i = 0; i < 10; i++) { const q = i / 10 * PI * 2; wheel.push([0, 0, 0], [q, 0, 0]); side(wheel, [[-.42, -.08], [.34, -.08], [.52, .42], [.4, .52], [.2, .18], [-.34, .16]], .74, { ...(i % 5 === 2 ? OR : RU), at: [0, 1.6, 0], b: .03 }); for (const x of [-.27, 0, .27]) wheel.box(.09, .3, .09, { ...ST, at: [x, 2.1, -.5], rot: [-.5, 0, 0], b: .02 }); wheel.box(.66, 1.0, .1, { ...D, at: [0, .9, 0], b: .02 }).pop(); }
  both(chassis, s => { for (const z of [-2.1, 2.1]) chassis.box(1.3, .5, .62, { ...D, at: [s * 2.0, -.08, z], b: .07 }).box(1.0, .12, .68, { ...YL, at: [s * 1.95, .1, z], b: .02 }); });
  // deck: gunner stations with railings, ladder, armoured skirt
  both(chassis, s => { chassis.box(1.5, .1, 1.3, { ...M, at: [s * 1.6, .44, -1.75], b: .03 }); for (const [x, z, w, d] of [[2.32, -1.75, .05, 1.3], [1.6, -1.12, 1.4, .05]]) for (const y of [.75, 1.1]) chassis.box(w, .045, d, { ...ST, at: [s * x, y, z], b: .01 }); for (const [x, z] of [[2.32, -2.36], [2.32, -1.12], [.92, -1.12]]) chassis.box(.055, .72, .055, { ...ST, at: [s * x, .78, z], b: .01 });
    chassis.box(1.5, .5, .08, { ...D, at: [s * 1.6, .72, -2.42], b: .03 }); stripes(chassis, 1.2, .1, 5, { at: [s * 1.6, .9, -2.465] }); chassis.box(.1, .55, 2.2, { ...D, at: [s * 2.05, -.15, .3], b: .04 }); });
  chassis.box(1.6, .1, 1.0, { ...M, at: [0, .44, 2.3], b: .03 }); for (const y of [.75, 1.1]) chassis.box(1.6, .045, .05, { ...ST, at: [0, y, 2.78], b: .01 }); for (const x of [-.78, .78]) chassis.box(.055, .72, .055, { ...ST, at: [x, .78, 2.78], b: .01 }); for (let i = 0; i < 9; i++) chassis.box(.5, .04, .05, { ...ST, at: [1.35, .3 - i * .3, 2.36], b: .008 }); for (const x of [1.1, 1.6]) chassis.box(.05, 2.9, .05, { ...ST, at: [x, -.95, 2.36], b: .01 });
  // cab: glazed, lit red inside, with the operator at the levers
  tower.push([1.42, .95, -.75]).box(.95, .12, 1.2, { ...D, at: [0, -.62, 0], b: .03 }).box(.98, .14, 1.24, { ...D, at: [0, .66, 0], b: .04 }).box(.95, .3, .08, { ...D, at: [0, -.42, -.58], b: .02 }).box(.08, .3, 1.2, { ...D, at: [.45, -.42, 0], b: .02 }).box(.95, 1.2, .08, { ...D, at: [0, 0, .58], b: .02 }); for (const [x, z] of [[-.45, -.58], [.45, -.58], [.45, .1]]) tower.box(.06, 1.2, .06, { ...ST, at: [x, .02, z], b: .01 }); tower.box(.8, .04, .04, { ...LAMP(1.4), at: [0, .55, -.3], b: .01 }).box(.4, .06, .02, { ...LAMP(.7), at: [0, -.22, -.5], b: .01 });
  tower.box(.36, .5, .26, { ...B, at: [0, -.18, .12], b: .06 }).sphere(.13, { ...M, at: [0, .24, .06], seg: 10 }).box(.2, .06, .1, { ...PANE, at: [0, .24, -.06], b: .02 }).box(.08, .08, .42, { ...B, at: [-.2, -.05, -.16], rot: [.3, .3, 0], b: .02 }).box(.08, .08, .42, { ...B, at: [.2, -.05, -.16], rot: [.3, -.3, 0], b: .02 }).pop();
  const yoke = kit(); yoke.cyl(.42, .42, .7, { ...ST, seg: 14 }); side(yoke, [[-.75, .35], [.75, .35], [.55, -1.0], [.3, -1.75], [-.3, -1.75], [-.55, -1.0]], .7, { ...D, b: .07 }); yoke.box(.8, .5, .5, { ...M, at: [0, -.35, -.62], b: .05 }); axle(yoke, .3, 1.5, { at: [0, -1.65, 0], seg: 14 });
  const pod = kit(); side(pod, [[-1.75, .1], [-1.3, .62], [1.3, .62], [1.75, .1], [1.3, -.5], [-1.3, -.5]], .5, { ...D, b: .06 }); both(pod, s => { side(pod, [[-1.7, .34], [-1.35, .74], [1.35, .74], [1.7, .34], [1.6, .16], [-1.6, .16]], .1, { ...M, at: [s * .62, 0, 0], b: .03 }); for (let i = 0; i < 5; i++) pod.cyl(.26, .26, .16, { ...ST, at: [s * .42, -.36, -1.1 + i * .55], rot: [0, 0, PI / 2], seg: 12 }); for (const z of [-1.42, 1.42]) pod.cyl(.44, .44, .2, { ...M, at: [s * .4, .06, z], rot: [0, 0, PI / 2], seg: 14 }).cyl(.16, .16, .26, { ...RU, at: [s * .4, .06, z], rot: [0, 0, PI / 2], seg: 10 }); }); pod.box(1.2, .06, 2.7, { ...D, at: [0, .76, 0], b: .02 });
  const treadB = kit(), treadT = kit(); for (let i = -4; i <= 4; i++) { treadB.box(1.1, .1, .27, { ...B, at: [0, -.66, i * .3], b: .02 }).box(1.12, .09, .07, { ...ST, at: [0, -.73, i * .3], b: .015 }); treadT.box(1.06, .08, .27, { ...B, at: [0, .55, i * .3], b: .02 }); } for (const z of [-1, 1]) for (let i = 0; i < 5; i++) { const a = -1.15 + i * .5; pod.push([0, -.02, z * 1.42], [z * -a, 0, 0]).box(1.08, .3, .1, { ...B, at: [0, 0, z * .5], b: .02 }).box(1.1, .07, .06, { ...ST, at: [0, 0, z * .56], b: .015 }).pop(); }
  const ram = piston(.13, .08, 1.5); coarse = false;
  return { chassis, tower, boom, wheel, vent, lid, yoke, pod, treadB, treadT, ramS: ram.sleeve, ramR: ram.rod };
}
const DREDGE_SLOTS = ['chassis', 'tower', 'boom', 'wheel', 'ramS', 'ramR', 'ramS', 'ramR', 'vent', 'vent', 'vent', 'lid', 'lid', 'lid', 'lid', 'lid', 'lid', ...[0, 1, 2, 3].flatMap(() => ['yoke', 'pod', 'treadB', 'treadT'])];
export const DREDGE = { y: 2.75, pods: [[2.85, -2.25], [-2.85, -2.25], [2.85, 2.25], [-2.85, 2.25]], stations: [[1.6, .5, -1.62, 0], [-1.6, .5, -1.62, 0], [0, .5, 2.2, PI]] }; // stations: chassis-local x y z, facing

// Fine models: tiny chamfered boxes become plain ones. Coarse models: drop what is too small to see.
function finish(k, unit, low) {
  const res = new Kit(), v = new THREE.Vector3(), b = new THREE.Box3();
  for (const p of k.parts) {
    b.makeEmpty(); const q = p.raw.pos; for (let i = 0; i < q.length; i += 3) b.expandByPoint(v.set(q[i], q[i + 1], q[i + 2]).applyMatrix4(p.m)); b.getSize(v); const size = v.length(), mid = [v.x, v.y, v.z].sort((a, c) => a - c)[1], tris = q.length / 9;
    if (low) { if (size < unit * .3 || (mid < unit * .07 && size < unit) || ((p.o.e ?? 0) < 1 && tris > 24 && size < unit * .42)) continue; } // lights survive a little smaller
    else if (tris === 44 && size < unit * .36) { let x = 0, y = 0, z = 0; for (let i = 0; i < q.length; i += 3) { x = Math.max(x, q[i]); y = Math.max(y, q[i + 1]); z = Math.max(z, q[i + 2]); } p.raw = { ...plainBox, pos: plainBox.pos.map((c, i) => c * 2 * [x, y, z][i % 3]) }; }
    res.parts.push(p);
  }
  return res;
}

// ---- matrix helpers: a part is 16 floats, 3 rows of a 3x4 matrix then [flash, glow, heat, char] --------
const F = (a, o, x, y, z, yaw, pitch, roll) => { // translate * Ry * Rx * Rz
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
  a[o] = cy * cz + sy * sx * sz; a[o + 1] = -cy * sz + sy * sx * cz; a[o + 2] = sy * cx; a[o + 3] = x;
  a[o + 4] = cx * sz; a[o + 5] = cx * cz; a[o + 6] = -sx; a[o + 7] = y;
  a[o + 8] = -sy * cz + cy * sx * sz; a[o + 9] = sy * sz + cy * sx * cz; a[o + 10] = cy * cx; a[o + 11] = z;
};
const T = new Float64Array(16);
const child = (a, o, p, x, y, z, yaw = 0, pitch = 0, roll = 0) => { // a[o] = a[p] * T * R
  F(T, 0, x, y, z, yaw, pitch, roll);
  for (let r = 0; r < 12; r += 4) { const m0 = a[p + r], m1 = a[p + r + 1], m2 = a[p + r + 2], m3 = a[p + r + 3]; for (let c = 0; c < 4; c++) a[o + r + c] = m0 * T[c] + m1 * T[c + 4] + m2 * T[c + 8] + (c === 3 ? m3 : 0); }
};
const px = (a, o, x, y, z) => a[o] * x + a[o + 1] * y + a[o + 2] * z + a[o + 3], py = (a, o, x, y, z) => a[o + 4] * x + a[o + 5] * y + a[o + 6] * z + a[o + 7], pz = (a, o, x, y, z) => a[o + 8] * x + a[o + 9] * y + a[o + 10] * z + a[o + 11];
// Limb segment from a to b: -Y runs along it, -Z faces the pole direction.
const seg = (m, o, ax, ay, az, bx, by, bz, qx, qy, qz) => {
  let yx = ax - bx, yy = ay - by, yz = az - bz, l = 1 / (Math.sqrt(yx * yx + yy * yy + yz * yz) || 1); yx *= l; yy *= l; yz *= l;
  let xx = qy * yz - qz * yy, xy = qz * yx - qx * yz, xz = qx * yy - qy * yx; l = Math.sqrt(xx * xx + xy * xy + xz * xz); if (l < 1e-4) { xx = 1; xy = 0; xz = 0; l = 1; } xx /= l; xy /= l; xz /= l;
  m[o] = xx; m[o + 1] = yx; m[o + 2] = xy * yz - xz * yy; m[o + 3] = ax; m[o + 4] = xy; m[o + 5] = yy; m[o + 6] = xz * yx - xx * yz; m[o + 7] = ay; m[o + 8] = xz; m[o + 9] = yz; m[o + 10] = xx * yy - xy * yx; m[o + 11] = az;
};

export const mat4 = { F, child, px, py, pz, seg };
// Two-bone IK in plain numbers. Result in K: middle joint x y z, reached end ex ey ez.
export const K = { x: 0, y: 0, z: 0, ex: 0, ey: 0, ez: 0 };
export function knee(hx, hy, hz, fx, fy, fz, L1, L2, qx, qy, qz) {
  let dx = fx - hx, dy = fy - hy, dz = fz - hz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3; const m = (L1 + L2) * .998, e = d > m ? m : Math.max(d, Math.abs(L1 - L2) + .05); dx /= d; dy /= d; dz /= d;
  const a = (L1 * L1 - L2 * L2 + e * e) / (2 * e), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), dot = qx * dx + qy * dy + qz * dz; let ux = qx - dx * dot, uy = qy - dy * dot, uz = qz - dz * dot; const l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1);
  K.x = hx + dx * a + ux * l * h; K.y = hy + dy * a + uy * l * h; K.z = hz + dz * a + uz * l * h; K.ex = hx + dx * e; K.ey = hy + dy * e; K.ez = hz + dz * e;
}

export const TYPES = [...ROLES, 'dredge', null, 'technical', 'armcar', 'apc', 'tank', 'gunship', 'aagun', 'fieldgun']; // 7 marks a planted charge in a network pack
// Animation states shared by AI, network and rig. Soldiers use the first block, the Dredge the second (both fit 4 bits).
export const ACTS = { MOVE: 0, RELOAD: 1, THROW: 2, PLANT: 3, SAW: 4, MORTAR: 5, VAULT: 6, STAGGER: 7, SLIDE: 8, DOWN: 9, GETUP: 10, SIGNAL: 11, TALK: 12, SQUAT: 13, MOUNT: 14, DEPLOY: 15 };
export const BOSS = { MOVE: 0, WIND: 1, ACT: 2, REST: 3, STAGGER: 7, RISE: 6, VENTS: 9, FIRE: 10, HATCH: 11 };
// Hit volumes: [part, 'ball' | 'box', centre, radius | half size, tag]. tag 1 = headshot, 2 = vent (only when open). Limbs come from the joints.
const BODY_HIT = [[3, 'ball', [0, .115, -.005], .15, 1], [2, 'box', [0, .13, 0], [.2, .21, .17]], [0, 'box', [0, .01, 0], [.19, .16, .15]], [1, 'box', [0, .06, 0], [.16, .1, .13]]];
export const VOLUMES = {
  runner: BODY_HIT, rifleman: BODY_HIT, sapper: [...BODY_HIT, [2, 'box', [0, .1, .28], [.17, .25, .12]]], marksman: BODY_HIT, grenadier: BODY_HIT, heavy: BODY_HIT,
  dredge: [[8, 'box', [0, 0, 0], [.34, .42, .3], 2], [9, 'box', [0, 0, 0], [.34, .42, .3], 2], [10, 'box', [0, 0, 0], [.34, .42, .3], 2], [1, 'box', [0, 1.1, .1], [1.2, 1.15, 1.55]], [1, 'box', [0, 2.7, .1], [.7, .6, .8]], [1, 'box', [0, 0, 3.6], [.95, .65, 1.6]], [0, 'box', [0, -.2, 0], [1.95, .62, 2.35]], [2, 'box', [0, 0, -2.4], [.7, .55, 2.5]], [3, 'ball', [0, 0, 0], 2.05], [18, 'box', [0, 0, 0], [.66, .74, 1.72]], [22, 'box', [0, 0, 0], [.66, .74, 1.72]], [26, 'box', [0, 0, 0], [.66, .74, 1.72]], [30, 'box', [0, 0, 0], [.66, .74, 1.72]]],
};

export function createModels(G) {
  const kinds = {}, uReveal = { value: 0 }, uTime = { value: 0 };
  const FETCH = 'attribute float aPart, aRow; uniform highp sampler2D uParts; vec4 pr(int k) { return texelFetch(uParts, ivec2(int(aPart + .5) * 4 + k, int(aRow + .5)), 0); }';
  const vertex = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n ${FETCH} varying vec4 vFx;`)
      .replace('#include <beginnormal_vertex>', 'vec4 r0 = pr(0), r1 = pr(1), r2 = pr(2); vFx = pr(3); vec3 objectNormal = vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal));')
      .replace('#include <begin_vertex>', `#ifdef DEPTH_ONLY
        vec4 r0 = pr(0), r1 = pr(1), r2 = pr(2); vFx = vec4(0.);
        #endif
        vec4 p4 = vec4(position, 1.); vec3 transformed = vec3(dot(r0, p4), dot(r1, p4), dot(r2, p4));`);
  };
  const ghost = tex => new THREE.ShaderMaterial({
    uniforms: { uParts: { value: tex }, uReveal, uTime }, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    vertexShader: `${FETCH} varying vec3 vN, vV; varying float vY, vC;
      void main() { vec4 r0 = pr(0), r1 = pr(1), r2 = pr(2), p4 = vec4(position, 1.); vec3 p = vec3(dot(r0, p4), dot(r1, p4), dot(r2, p4)); vec4 v = viewMatrix * vec4(p, 1.); vN = mat3(viewMatrix) * vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal)); vV = -v.xyz; vY = p.y; vC = pr(3).w;
        gl_Position = projectionMatrix * v; vec4 q = projectionMatrix * vec4(v.xy, v.z + min(1.4, -v.z * .3), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }`,
    fragmentShader: `uniform float uReveal, uTime; varying vec3 vN, vV; varying float vY, vC;
      void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV))); float s = .75 + .25 * sin(vY * 26. - uTime * 7.); gl_FragColor = vec4(vec3(1., .09, .05) * (.16 + f * f * 1.1) * s * uReveal * step(vC, .01), 1.); }`,
  });

  function add(type, slots, fine, rough, { rows, unit, scale = 1.2, minor = true }) {
    const n = slots.length, geo = {}, box = {}, pack = k => k.geometry();
    for (const k of new Set(slots)) { geo[k] = [pack(minor ? finish(rough[k], unit, true) : rough[k]), pack(minor ? finish(fine[k], unit, false) : fine[k])]; const c = new THREE.Box3(), r = new THREE.Box3(); for (const q of geo[k]) if (q.attributes.position.count) c.union(r.setFromBufferAttribute(q.attributes.position)); if (c.isEmpty()) c.set(new THREE.Vector3(), new THREE.Vector3()); box[k] = c; }
    let count = 0, major = 0; for (let l = 0; l < 2; l++) { for (const s of slots) count += geo[s][l].attributes.position.count; if (!l) major = count; }
    const g = new THREE.InstancedBufferGeometry(), far = new THREE.InstancedBufferGeometry(), out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), aSurf: new Float32Array(count * 4), aPart: new Float32Array(count) }; let at = 0;
    for (let l = 0; l < 2; l++) slots.forEach((s, i) => { const q = geo[s][l], c = q.attributes.position.count; for (const a of ['position', 'normal', 'color', 'aSurf']) out[a].set(q.attributes[a].array, at * q.attributes[a].itemSize); for (let j = 0; j < c; j++) out.aPart[at + j] = i; at += c; });
    const radius = slots.map(s => { const b = box[s], v = b.max.clone().sub(b.min); return [Math.max(.05, Math.min(v.x, v.y, v.z) / 2), (b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2, v.length() / 2]; });
    const rowOf = f => new THREE.InstancedBufferAttribute(Float32Array.from({ length: rows }, (_, i) => f(i)), 1); // near bodies fill the table from the top, far ones from the bottom
    for (const a in out) { const attr = new THREE.BufferAttribute(out[a], a === 'aSurf' ? 4 : a === 'aPart' ? 1 : 3); g.setAttribute(a, attr); far.setAttribute(a, attr); } g.setAttribute('aRow', rowOf(i => i)); far.setAttribute('aRow', rowOf(i => rows - 1 - i)); g.setDrawRange(major, Infinity); far.setDrawRange(0, major); for (const q of [g, far]) { q.instanceCount = 0; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); }
    const data = new Float32Array(n * 16 * rows), tex = new THREE.DataTexture(data, n * 4, rows, THREE.RGBAFormat, THREE.FloatType); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const mat = hullMaterial({ unique: true, grime: .42, wearColor: 0x747c84, scale }), base = mat.onBeforeCompile, u = { uParts: { value: tex }, uReveal, uTime };
    mat.onBeforeCompile = (sh, r) => {
      base(sh, r); Object.assign(sh.uniforms, u); vertex(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec4 vFx; uniform float uReveal, uTime;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vFx.w > 1. && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < vFx.w - 1.) discard;')
        .replace('#include <lights_physical_fragment>', `{ float lit = step(.001, vSurf.z), fr = 1. - abs(dot(normalize(vViewPosition), normal)), burnt = min(vFx.w, 1.) * step(vFx.w, 1.);
          diffuseColor.rgb *= 1. - .75 * burnt; totalEmissiveRadiance = vColor.rgb * vSurf.z * vFx.y * lit; totalEmissiveRadiance += vec3(1., .62, .46) * vFx.x * (.10 + .5 * fr * fr);
          totalEmissiveRadiance += vec3(1., .07, .04) * uReveal * pow(fr, 2.5) * 1.6 * step(vFx.w, .01); }
          #include <lights_physical_fragment>`);
    };
    mat.customProgramCacheKey = () => 'hull-militia1';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.defines = { DEPTH_ONLY: '' }; depth.onBeforeCompile = sh => { sh.uniforms.uParts = u.uParts; vertex(sh); }; depth.customProgramCacheKey = () => 'militia-depth1';
    const mesh = new THREE.Mesh(g, mat), fm = new THREE.Mesh(far, mat), gm = new THREE.Mesh(g, ghost(tex)), gf = new THREE.Mesh(far, gm.material); mesh.onBeforeShadow = () => g.setDrawRange(0, major); mesh.onAfterShadow = () => g.setDrawRange(major, Infinity);
    for (const [m, name] of [[mesh, 'enemy.'], [fm, 'enemy.far.'], [gm, 'reveal.'], [gf, 'reveal.far.']]) { m.name = name + type; m.frustumCulled = false; m.visible = false; if (m === mesh || m === fm) { m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; } else m.renderOrder = 6; G.scene.add(m); }
    kinds[type] = { type, n, slots, rows, data, tex, mesh, far: fm, ghost: gm, ghostFar: gf, geo: g, farGeo: far, used: 0, usedFar: 0, stride: n * 16, radius, hit: VOLUMES[type], tris: (count - major) / 3, farTris: major / 3 };
  }
  const ROWS = { runner: 56, rifleman: 64, sapper: 32, marksman: 32, grenadier: 28, heavy: 24 };
  for (const r of ROLES) add('gun.' + r, ['gun', 'mag', 'extra'], gunParts(r), gunParts(r, true), { rows: ROWS[r], unit: .4, scale: 3 });
  // Soldiers have no mesh here, only the size of the matrix table soldierrig.js fills. Hidden from the loops below.
  for (const r of ROLES) Object.defineProperty(kinds, r, { value: { type: r, n: SLOTS.length, slots: SLOTS, stride: SLOTS.length * 16, hit: VOLUMES[r] } });
  add('dredge', DREDGE_SLOTS, dredgeParts(), dredgeParts(true), { rows: 5, unit: 3, scale: .7 });
  { const a = propParts(), b = propParts(true); for (const [k, rows] of [['charge', 16], ['mortar', 24], ['mount', 12]]) add(k, [k], { [k]: a[k] }, { [k]: b[k] }, { rows, unit: .4, scale: 2, minor: false }); }

  // ---- laser sights and ground warnings ---------------------------------------------------------
  const LN = 48, laserGeo = new THREE.InstancedBufferGeometry(); { const b = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); b.rotateX(PI / 2); b.translate(0, 0, .5); laserGeo.index = b.index; laserGeo.setAttribute('position', b.attributes.position); }
  const la = new THREE.InstancedBufferAttribute(new Float32Array(LN * 4), 4).setUsage(THREE.DynamicDrawUsage), lb = new THREE.InstancedBufferAttribute(new Float32Array(LN * 4), 4).setUsage(THREE.DynamicDrawUsage); laserGeo.setAttribute('a', la); laserGeo.setAttribute('b', lb); laserGeo.instanceCount = 0;
  const laser = new THREE.Mesh(laserGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: `attribute vec4 a, b; varying float vK, vZ; void main() { vec3 d = b.xyz - a.xyz; float l = max(length(d), .01); d /= l; vec3 s = normalize(cross(d, abs(d.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))), t = cross(s, d); vec3 c = a.xyz + d * position.z * l; float w = a.w * clamp(-(viewMatrix * vec4(c, 1.)).z * .055, .08, 1.8); gl_Position = projectionMatrix * viewMatrix * vec4(c + (s * position.x + t * position.y) * w, 1.); vK = b.w; vZ = position.z; }`, fragmentShader: 'varying float vK, vZ; void main() { gl_FragColor = vec4(vec3(3.4, .10, .05) * vK * (1. - vZ * .45), 1.); }' })); laser.frustumCulled = false; laser.visible = false; laser.name = 'enemy.lasers';
  const MN = 32, markGeo = new THREE.InstancedBufferGeometry(); { const b = new THREE.PlaneGeometry(2, 2); b.rotateX(-PI / 2); markGeo.index = b.index; markGeo.setAttribute('position', b.attributes.position); }
  const ma = new THREE.InstancedBufferAttribute(new Float32Array(MN * 4), 4).setUsage(THREE.DynamicDrawUsage), mb = new THREE.InstancedBufferAttribute(new Float32Array(MN * 2), 2).setUsage(THREE.DynamicDrawUsage); markGeo.setAttribute('a', ma); markGeo.setAttribute('b', mb); markGeo.instanceCount = 0;
  const mark = new THREE.Mesh(markGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec4 a; attribute vec2 b; varying vec2 vP, vB; void main() { vP = position.xz; vB = b; gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + position * a.w, 1.); }',
    fragmentShader: `varying vec2 vP, vB; void main() { float r = length(vP), w = fwidth(r) * 1.1 + .006, a = atan(vP.y, vP.x); if (r > 1.) discard;
      float rim = (1. - smoothstep(w, w * 2., abs(r - .97))) * step(.3, fract(a / 6.2832 * 24.)), inner = 1. - smoothstep(w, w * 2., abs(r - .97 * (1. - vB.x))); gl_FragColor = vec4(vec3(.62, .06, .03), (rim * .8 + inner * .55 + smoothstep(.5, 1., r) * .10) * vB.y); }`,
    uniforms: {} })); mark.frustumCulled = false; mark.visible = false; mark.name = 'enemy.marks'; mark.renderOrder = 2;
  G.scene.add(laser, mark);
  // scope glint: a small star that always faces the camera
  const QN = 16, glintGeo = new THREE.InstancedBufferGeometry(); { const b = new THREE.PlaneGeometry(2, 2); glintGeo.index = b.index; glintGeo.setAttribute('position', b.attributes.position); }
  const ga = new THREE.InstancedBufferAttribute(new Float32Array(QN * 4), 4).setUsage(THREE.DynamicDrawUsage), gb = new THREE.InstancedBufferAttribute(new Float32Array(QN), 1).setUsage(THREE.DynamicDrawUsage); glintGeo.setAttribute('a', ga); glintGeo.setAttribute('b', gb); glintGeo.instanceCount = 0;
  const glint = new THREE.Mesh(glintGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'attribute vec4 a; attribute float b; varying vec2 vP; varying float vB; void main() { vP = position.xy; vB = b; vec4 v = viewMatrix * vec4(a.xyz, 1.); v.xy += position.xy * a.w * max(1., -v.z * .035); v.z += .4; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 vP; varying float vB; void main() { vec2 q = abs(vP); float r = length(vP), s = exp(-r * r * 26.) * 3. + max(0., 1. - q.x) * exp(-q.y * 60.) * 1.4 + max(0., .5 - q.y) * exp(-q.x * 90.) * 1.2; gl_FragColor = vec4(vec3(3., 1.5, 1.1) * s * vB * step(r, 1.), 1.); }' })); glint.frustumCulled = false; glint.visible = false; glint.name = 'enemy.glints'; G.scene.add(glint);

  // ---- the Dredge ----------------------------------------------------------------------------------------
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), fx = (P, s, flash, glow) => { const o = s * 16 + 12; P[o] = flash; P[o + 1] = glow; P[o + 2] = 0; };
  let ground = () => 0;
  function poseDredge(e, dt) {
    const P = e.P, t = G.time.now, sp = Math.hypot(e.vel.x, e.vel.z), hurt = e.st === BOSS.STAGGER ? smooth(Math.min(e.stK * 4, (1 - e.stK) * 4)) : 0, sweep = e.st === 1 || e.st === 2, W = e.st === 1 ? smooth(e.stK * 1.3) : 0, A = e.st === 2 ? smooth(e.stK * 1.6) : 0, dig = e.aim, sag = Math.max(e.sag, hurt * .35), run = Math.min(1, sp);
    e.spin = (e.spin + dt * (1.2 + dig * 5 + (W + A) * 7 + e.rage * 2)) % (PI * 2); e.roll += sp * dt; const back = -(e.vel.x * Math.sin(e.yaw) + e.vel.z * Math.cos(e.yaw)) < 0 ? -1 : 1; e.turnV += (clamp(wrap(e.yaw - e.lastYaw) / Math.max(dt, .001), -.5, .5) - e.turnV) * Math.min(1, dt * 3); e.lastYaw = e.yaw;
    F(P, 0, e.pos.x, e.pos.y + e.rise + DREDGE.y + Math.sin(t * 17) * .012 * run + Math.sin(t * .9 + e.id) * .02 - sag * .9, e.pos.z, e.yaw, sag * -.09 + Math.sin(t * 2.1) * .008 * run, sag * .12 + Math.sin(t * 1.3) * .008 * run);
    const slew = clamp(wrap(e.aimY - e.yaw), -1.35, 1.35) + (sweep ? (e.side ?? 1) * mix(-1.05 * W, 1.15, A) : 0); e.slew += (slew - e.slew) * Math.min(1, dt * (sweep ? 7 : 1.6)); child(P, 16, 0, 0, .72, .2, e.slew, 0);
    const bp = (sweep ? -.52 : mix(-.10, -.50, dig)) + sag * -.2 + (e.st === BOSS.VENTS || e.st === BOSS.FIRE ? .34 : 0) + Math.sin(t * .7 + e.id) * .02; e.boom += (bp - e.boom) * Math.min(1, dt * 3.2); child(P, 32, 16, 0, .92, -1.35, 0, e.boom); child(P, 48, 32, 0, 0, -5.75, 0, -e.spin);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, b = (4 + i * 2) * 16, x0 = px(P, 16, s * .75, 2.35, -.75), y0 = py(P, 16, s * .75, 2.35, -.75), z0 = pz(P, 16, s * .75, 2.35, -.75), x1 = px(P, 32, s * .58, .45, -2.3), y1 = py(P, 32, s * .58, .45, -2.3), z1 = pz(P, 32, s * .58, .45, -2.3), qx = P[17], qy = P[21], qz = P[25]; seg(P, b, x0, y0, z0, x1, y1, z1, qx, qy, qz); seg(P, b + 16, x1, y1, z1, x0, y0, z0, qx, qy, qz); }
    const o = e.open; for (let i = 0; i < 3; i++) { const x = (i - 1) * .73; child(P, (8 + i) * 16, 16, x, 1.76, -1.27, 0, .22); child(P, (11 + i * 2) * 16, 16, x, 1.97 + o * .30, -1.34 + o * .06, 0, .22 + o * 1.25); child(P, (12 + i * 2) * 16, 16, x, 1.55 - o * .30, -1.43 - o * .10, 0, .22 - o * 1.25); }
    const off = ((e.roll * back) % .3 + .3) % .3 - .15; for (let i = 0; i < 4; i++) { const [lx, lz] = DREDGE.pods[i], b = (17 + i * 4) * 16, steer = clamp((i < 2 ? 1 : -1) * e.turnV * 1.1, -.4, .4), x = px(P, 0, lx, 0, lz), z = pz(P, 0, lx, 0, lz), g = ground(x, z) + Math.min(0, e.rise) + e.rise * (e.rise > 0 ? 1 : 0); child(P, b, 0, lx - Math.sign(lx) * .28, -.1, lz, steer, 0); F(P, b + 16, x, g + .78, z, e.yaw + steer, 0, 0); child(P, b + 32, b + 16, 0, 0, off); child(P, b + 48, b + 16, 0, 0, -off); }
    for (let i = 0; i < 33; i++) fx(P, i, e.flash, i >= 8 && i <= 10 ? .25 + o * (1.2 + .5 * Math.sin(t * 13 + i * 2) + (e.st === BOSS.VENTS ? e.stK * 1.6 : 0)) : 1);
    e.mz[0] = px(P, 16, 0, 1.8, -1.6); e.mz[1] = py(P, 16, 0, 1.8, -1.6); e.mz[2] = pz(P, 16, 0, 1.8, -1.6);
    for (let i = 0; i < 3; i++) { const [x, y, z] = DREDGE.stations[i]; e.sta[i * 3] = px(P, 0, x, y, z); e.sta[i * 3 + 1] = py(P, 0, x, y, z); e.sta[i * 3 + 2] = pz(P, 0, x, y, z); }
  }

  const prop = new Float32Array(16), M_ = {
    kinds, laser, mark, uReveal, poseDredge, set ground(fn) { ground = fn; },
    begin() { for (const k in kinds) kinds[k].used = kinds[k].usedFar = 0; },
    put(k, P, far) { if (k.used + k.usedFar < k.rows) k.data.set(P, (far ? k.rows - 1 - k.usedFar++ : k.used++) * k.stride); },
    prop(name, x, y, z, yaw, pitch = 0, glow = 1, flash = 0) { F(prop, 0, x, y, z, yaw, pitch, 0); prop[12] = flash; prop[13] = glow; prop[14] = prop[15] = 0; M_.put(kinds[name], prop, false); },
    line(ax, ay, az, bx, by, bz, w, i) { const n = laserGeo.instanceCount; if (n >= LN) return; la.setXYZW(n, ax, ay, az, w); lb.setXYZW(n, bx, by, bz, i); laserGeo.instanceCount = n + 1; },
    ring(x, y, z, r, k, a = 1) { const n = markGeo.instanceCount; if (n >= MN) return; ma.setXYZW(n, x, y + .07, z, r); mb.setXY(n, clamp(k, 0, 1), a); markGeo.instanceCount = n + 1; },
    glint(x, y, z, size, i) { const n = glintGeo.instanceCount; if (n >= QN) return; ga.setXYZW(n, x, y, z, size); gb.setX(n, i); glintGeo.instanceCount = n + 1; },
    clearLines() { laserGeo.instanceCount = markGeo.instanceCount = glintGeo.instanceCount = 0; },
    end(reveal) {
      uReveal.value = reveal; uTime.value = G.time.now % 1000; const on = reveal > .01; for (const t in kinds) { const k = kinds[t]; k.geo.instanceCount = k.used; k.farGeo.instanceCount = k.usedFar; k.mesh.visible = k.used > 0; k.far.visible = k.usedFar > 0; k.ghost.visible = on && k.used > 0; k.ghostFar.visible = on && k.usedFar > 0; if (k.used || k.usedFar) k.tex.needsUpdate = true; }
      laser.visible = laserGeo.instanceCount > 0; mark.visible = markGeo.instanceCount > 0; glint.visible = glintGeo.instanceCount > 0; if (laser.visible) la.needsUpdate = lb.needsUpdate = true; if (mark.visible) ma.needsUpdate = mb.needsUpdate = true; if (glint.visible) ga.needsUpdate = gb.needsUpdate = true;
    },
  };
  return M_;
}

