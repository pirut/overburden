// What flies, and what is pointed at it: your transport helicopter, their gunship, and the twin-barrelled gun they put in camps.
//
//   const o = buildAir('heli'); scene.add(o.group); o.spin(dt, speed 0..1);
//
// Metres, +x forward, +z right, origin on the ground under the middle, like vehiclemodels.js, which hands these kinds on to here.
// Bodies are one draw, rotors one each, and the blur over them one more. Geometry and materials are shared by every one of a kind.
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';
const PI = Math.PI, HP = PI / 2, X = [HP, 0, 0], Zr = [0, 0, HP];

// Same fields as VEHICLES there. air: it leaves the ground. rotor: [x, y, radius]; tail: [x, y, z, radius]. up: how far the gun climbs.
export const AIR = {
  heli: {
    name: 'Pelican', air: true, len: 8.6, wid: 2.9, hgt: 4.2, wheels: [], steer: 0, slump: .2,
    boxes: [[.1, 2.2, 0, 4.1, 1.05, 1.22], [-6.6, 2.75, 0, 3.0, .4, .3]], turret: { at: [3.55, 1.02, 0], boxes: [[0, 0, 0, .25, .2, .25]] }, gun: { at: [.05, -.05, 0], muzzle: 1.05 }, seat: { at: [.7, -.35, 0] }, gunner: { at: [0, 0, 0] },
    weak: [], rotor: [0, 4.72, 6.7], tail: [-9.9, 4.22, -.44, 1.05], hook: [-.1, .55, 0], exits: [[.6, -2.6], [.6, 2.6], [-1.2, -2.8], [-1.2, 2.8]], up: .35,
  },
  gunship: {
    name: 'Shrike', air: true, len: 10.4, wid: 2.4, hgt: 4.4, wheels: [], steer: 0, slump: .3,
    boxes: [[.5, 2.05, 0, 4.6, 1.0, .85], [-.4, 1.95, 0, .9, .35, 2.7], [-7.0, 2.75, 0, 3.2, .42, .3]], turret: { at: [4.15, .92, 0], boxes: [[0, 0, 0, .3, .25, .3]] }, gun: { at: [.12, -.06, 0], muzzle: 1.25 }, seat: { at: [0, 0, 0] }, gunner: { at: [0, 0, 0] },
    weak: [[-.6, 3.05, 0, 1.6, .38, .75], [-10.1, 3.6, 0, .5, .9, .3]], rotor: [0, 4.35, 7.2], tail: [-10.05, 4.0, .4, 1.25], pods: [[.75, 1.62, -2.0], [.75, 1.62, 2.0]], exits: [[-1.5, -2.4], [-1.5, 2.4], [.3, -2.6], [.3, 2.6], [-3, 0]], up: .35,
  },
  aagun: {
    name: 'Anti-air gun', len: 4.2, wid: 3.6, hgt: 2.3, wheels: [], steer: 0, slump: .16,
    boxes: [[0, .45, 0, 1.5, .35, 1.3]], turret: { at: [0, .82, 0], boxes: [[-.1, .55, 0, .85, .6, 1.0]] }, gun: { at: [.1, .72, 0], muzzle: 2.75 }, seat: { at: [0, 1, 0] }, gunner: { at: [0, 0, 0] }, weak: [], exits: [[2, 2]], up: 1.35,
  },
};

Object.assign(AIR, { fieldgun: {
  name: 'Field gun', len: 5.6, wid: 2.9, hgt: 2.2, wheels: [], steer: 0, slump: .2,
  boxes: [[-.6, .55, 0, 1.6, .4, 1.1]], turret: { at: [.1, .95, 0], boxes: [[.1, .35, 0, .7, .7, 1.15]] }, gun: { at: [.15, .32, 0], muzzle: 3.85 }, seat: { at: [0, 1, 0] }, gunner: { at: [0, 0, 0] }, weak: [], exits: [[2, 2]], up: 1.1,
} });

const ol = { c: 0x59644a, r: .62, m: .1, w: .35 }, dk = { c: 0x22262a, r: .7, w: .3 }, gl = { c: 0x0c1418, r: .06, m: .5, w: 0 }, or = { c: 0xe8590c, r: .55, w: .3 }, stl = { c: 0x7d858a, r: .4, m: .8, w: .3 }, hot = { c: 0x4a3a30, r: .6, m: .7, w: .2 };
const gr = { c: 0x3b4543, r: .6, m: .1, w: .38 }, gl2 = { c: 0x0b1215, r: .05, m: .55, w: 0 }, teal = { c: 0x1d5f5a, r: .5, w: .3 }, gold = { c: 0xc79a3a, r: .42, m: .35, w: .2 }, tan = { c: 0x6f6a4e, r: .7, w: .4 };

const BODY = {
  heli: {
    hull(k) {
      k.push([0, 2.27, 0]);
      k.extrude([[4.35, -.35], [3.7, -.95], [1.2, -1.2], [-2.6, -1.1], [-3.9, -.35], [-3.9, .75], [-2.6, 1.3], [1.7, 1.36], [2.75, 1.1], [3.95, .25]], 2.3, { ...ol, b: .22 }).box(.6, .36, 2.34, { at: [-2.9, .1, 0], ...or, b: .02 });
      k.extrude([[4.02, .16], [3.55, -.35], [2.35, -.35], [2.1, 1.12], [2.72, 1.06]], 2.36, { ...gl, b: .05 }).box(.07, 1.5, 2.4, { at: [2.62, .4, 0], rot: [0, 0, -.22], ...ol }).box(.1, 1.1, .1, { at: [3.42, .62, 0], rot: [0, 0, 1.0], ...ol });
      for (const s of [-1, 1]) {
        k.box(1.75, 1.55, .06, { at: [.55, .05, s * 1.16], c: 0x0a0c0d, r: .95, w: 0, b: .02 }).box(1.7, 1.6, .09, { at: [-1.35, .06, s * 1.21], ...ol, b: .03 }).box(.75, .6, .05, { at: [-1.35, .38, s * 1.26], ...gl, b: .02 }).box(3.9, .07, .08, { at: [-.4, .95, s * 1.25], ...stl }).box(.5, .07, .1, { at: [-1.9, -.1, s * 1.27], ...dk });
        k.tube([[2.6, -2.05, s * 1.28], [2.2, -2.2, s * 1.28], [-1.9, -2.2, s * 1.28], [-2.3, -2.15, s * 1.28]], .07, dk); for (const x of [1.3, -1.1]) k.tube([[x, -1.05, s * .7], [x, -1.6, s * 1.1], [x, -2.2, s * 1.28]], .055, dk); k.box(1.5, .06, .3, { at: [.5, -1.45, s * 1.32], ...stl, b: .01 });
        k.cyl(.34, .3, 2.5, { at: [-1.1, 1.55, s * .62], rot: Zr, ...ol, seg: 14 }).cyl(.25, .25, .5, { at: [-2.5, 1.55, s * .66], rot: Zr, ...hot, seg: 12 }).cyl(.27, .27, .1, { at: [.18, 1.55, s * .62], rot: Zr, ...dk, seg: 12 }).box(.5, .1, .02, { at: [2.0, .78, s * 1.19], ...or }).sphere(.07, { at: [-2.4, .8, s * 1.18], c: s < 0 ? 0xff3a2a : 0x3aff7a, e: 3, seg: 8 });
      }
      k.box(2.6, .5, 1.3, { at: [-.3, 1.55, 0], ...ol, b: .12 }).cyl(.17, .2, .9, { at: [0, 2.0, 0], ...stl, seg: 10 }).cyl(.42, .5, .22, { at: [0, 2.35, 0], ...dk, seg: 14 });
      k.lathe([[.78, 0], [.55, 1.6], [.3, 6.4], [.22, 6.7], [0, 6.72]], { at: [-3.3, .3, 0], rot: [0, 0, HP - .05], ...ol, seg: 16 }).extrude([[-9.2, .3], [-10.5, 2.5], [-9.6, 2.6], [-8.4, .75]], .16, { ...ol, b: .04 }).extrude([[-9.86, 2.05], [-10.36, 2.52], [-9.6, 2.6], [-9.3, 2.05]], .19, { ...or, b: .02 }).box(1.0, .08, 3.4, { at: [-8.7, .72, 0], ...ol, b: .03 }).cyl(.09, .09, .5, { at: [-9.9, 1.95, -.22], rot: X, ...stl, seg: 8 });
      k.sphere(.17, { at: [3.5, -1.0, .55], ...dk, seg: 10 }).box(.5, .16, .5, { at: [2.4, -1.22, 0], ...dk }).box(.5, .22, .5, { at: [-.1, -1.28, 0], ...dk, b: .03 }).torus(.1, .03, { at: [-.1, -1.46, 0], ...stl, seg: 12 }); k.pop();
    },
    turret(k) { k.sphere(.24, { ...dk, seg: 14 }).cyl(.2, .22, .22, { at: [0, .16, 0], ...dk, seg: 14 }); },
    gun(k) { k.box(.5, .16, .2, { at: [.05, 0, 0], ...dk }); for (const z of [-.05, .05]) k.cyl(.028, .028, .95, { at: [.62, 0, z], rot: Zr, ...stl, seg: 8 }); k.cyl(.055, .055, .12, { at: [1.02, 0, 0], rot: Zr, ...dk, seg: 10 }); },
    rotor(k) { for (let i = 0; i < 4; i++) k.push([0, 0, 0], [0, i * HP + .35, 0]).box(6.4, .05, .36, { at: [3.4, 0, 0], rot: [.1, 0, .035], ...dk }).box(.5, .055, .37, { at: [6.3, .1, 0], rot: [.1, 0, .035], c: 0xf0b400, r: .6 }).pop(); k.cyl(.2, .26, .24, { ...stl, seg: 12 }); },
  },
  gunship: {
    hull(k) {
      // a long narrow body with two cockpits, one above and behind the other
      k.extrude([[5.1, 1.35], [4.7, .98], [3.2, .88], [-2.6, .95], [-4.2, 1.7], [-4.2, 2.65], [-2.8, 3.05], [1.0, 3.02], [2.9, 2.35], [4.6, 1.9]], 1.55, { ...gr, b: .24 });
      k.extrude([[4.75, 1.9], [4.45, 2.32], [3.65, 2.6], [3.05, 2.5], [3.0, 1.95]], 1.12, { ...gl2, b: .16 }).extrude([[2.95, 2.45], [2.65, 3.0], [1.75, 3.22], [1.05, 3.1], [1.0, 2.5]], 1.16, { ...gl2, b: .16 });
      for (const [x, y, r] of [[3.95, 2.3, .5], [2.0, 2.85, .35]]) k.box(.07, .95, 1.2, { at: [x, y, 0], rot: [0, 0, r], ...gr, b: .02 }); k.box(1.4, .06, .1, { at: [3.8, 2.56, 0], rot: [0, 0, -.35], ...gr }).box(1.6, .06, .1, { at: [1.95, 3.16, 0], rot: [0, 0, -.1], ...gr });
      k.box(3.7, .62, 1.0, { at: [-.7, 3.12, 0], ...gr, b: .16 }).cyl(.2, .26, 1.0, { at: [0, 3.75, 0], ...stl, seg: 12 }).cyl(.46, .54, .24, { at: [0, 4.0, 0], ...dk, seg: 16 });
      for (const s of [-1, 1]) {
        k.cyl(.36, .33, 2.9, { at: [-.7, 3.1, s * .62], rot: Zr, ...gr, seg: 14 }).cyl(.3, .36, .3, { at: [.85, 3.1, s * .62], rot: Zr, ...dk, seg: 14 }).cyl(.27, .24, .6, { at: [-2.4, 3.14, s * .74], rot: [0, s * .3, HP], ...hot, seg: 12 });
        // stub wing, a rocket pod and a tank under it
        k.extrude([[.7, 0], [-.75, 0], [-.95, .1], [.55, .14]], 1.75, { at: [-.3, 2.08, s * 1.55], rot: [s * .13, 0, 0], ...gr, b: .03 }).box(.7, .28, .1, { at: [-.1, 1.86, s * 2.0], ...dk }).cyl(.29, .29, 1.75, { at: [-.05, 1.62, s * 2.0], rot: Zr, ...gr, seg: 16 }).cyl(.3, .3, .1, { at: [.82, 1.62, s * 2.0], rot: Zr, ...dk, seg: 16 }).cyl(.31, .31, .14, { at: [-.4, 1.62, s * 2.0], rot: Zr, ...teal, seg: 16 }); for (let i = 0; i < 7; i++) { const a = i * 1.047, r = i === 6 ? 0 : .18; k.cyl(.055, .055, .06, { at: [.86, 1.62 + Math.sin(a) * r, s * 2.0 + Math.cos(a) * r], rot: Zr, c: 0x8a3a22, r: .5, seg: 8 }); }
        k.cyl(.17, .05, 1.5, { at: [-.05, 1.72, s * 1.32], rot: Zr, ...tan, seg: 12 }); k.sphere(.07, { at: [-.6, 2.2, s * 2.48], c: s < 0 ? 0xff3a2a : 0x3aff7a, e: 3, seg: 8 });
        // his colours: a teal band edged in gold, and the diamond
        k.box(1.0, 1.15, .03, { at: [-3.05, 2.05, s * .79], ...teal, b: .005 }); for (const x of [-2.5, -3.6]) k.box(.05, 1.15, .035, { at: [x, 2.05, s * .79], ...gold, b: .004 }); k.box(.42, .42, .04, { at: [-3.05, 2.05, s * .795], rot: [0, 0, PI / 4], ...gold, b: .01 }).box(.24, .24, .045, { at: [-3.05, 2.05, s * .8], rot: [0, 0, PI / 4], ...teal, b: .01 });
        k.tube([[1.4, 1.05, s * .5], [1.5, .6, s * .85], [1.5, .34, s * .95]], .07, dk).cyl(.3, .3, .2, { at: [1.5, .31, s * 1.0], rot: X, c: 0x15171a, r: .95, w: 0, seg: 14 }).box(1.3, .8, .04, { at: [-.95, 1.95, s * .8], ...gr, b: .01 }).box(.4, .3, .03, { at: [-.75, 2.12, s * .82], ...gl2 });
      }
      k.tube([[-3.4, 1.3, 0], [-3.6, .7, 0], [-3.6, .3, 0]], .06, dk).cyl(.22, .22, .16, { at: [-3.62, .24, 0], rot: X, c: 0x15171a, r: .95, w: 0, seg: 12 });
      k.lathe([[.62, 0], [.46, 1.4], [.26, 5.6], [.2, 6.1], [0, 6.12]], { at: [-3.9, 2.5, 0], rot: [0, 0, HP - .04], ...gr, seg: 14 }).extrude([[-9.0, 2.6], [-10.6, 4.4], [-9.8, 4.55], [-8.3, 3.05]], .18, { ...gr, b: .05 }).extrude([[-10.05, 3.85], [-10.52, 4.38], [-9.84, 4.5], [-9.45, 3.95]], .21, { ...teal, b: .02 }).box(.8, .08, 3.0, { at: [-8.5, 2.95, 0], ...gr, b: .03 }).cyl(.09, .09, .5, { at: [-10.05, 4.0, .2], rot: X, ...stl, seg: 8 });
      k.sphere(.26, { at: [4.75, 1.18, 0], ...dk, seg: 12 }).cyl(.07, .07, .3, { at: [4.98, 1.2, .06], rot: Zr, ...gl2, seg: 10 }).box(.02, .04, 1.4, { at: [5.0, 1.6, 0], ...stl }).box(.5, .1, .5, { at: [-1.8, 3.5, 0], ...dk }).cyl(.02, .02, .8, { at: [-2.6, 3.6, .2], ...dk, seg: 5 });
    },
    turret(k) { k.cyl(.3, .24, .3, { at: [0, 0, 0], ...dk, seg: 14 }).sphere(.26, { at: [0, -.1, 0], ...dk, seg: 12 }); },
    gun(k) { k.box(.55, .2, .3, { at: [.05, 0, 0], ...dk }); for (const z of [-.08, .08]) k.cyl(.035, .035, 1.1, { at: [.75, 0, z], rot: Zr, ...stl, seg: 8 }).cyl(.055, .055, .16, { at: [1.24, 0, z], rot: Zr, ...dk, seg: 8 }); },
    rotor(k) { for (let i = 0; i < 5; i++) k.push([0, 0, 0], [0, i * PI * .4, 0]).box(6.9, .06, .42, { at: [3.7, 0, 0], rot: [.1, 0, .03], ...dk }).box(.35, .065, .43, { at: [6.95, .1, 0], rot: [.1, 0, .03], ...gold }).box(.5, .12, .3, { at: [.5, 0, 0], ...stl }).pop(); k.cyl(.24, .3, .28, { ...stl, seg: 12 }); },
  },
  fieldgun: {
    hull(k) {
      k.cyl(.09, .09, 2.3, { at: [.1, .62, 0], rot: X, ...dk, seg: 10 }).box(.7, .34, .9, { at: [0, .72, 0], ...tan, b: .04 }); for (const s of [-1, 1]) { k.cyl(.62, .62, .26, { at: [.1, .62, s * 1.18], rot: X, c: 0x15171a, r: .95, w: 0, seg: 22 }).cyl(.36, .36, .28, { at: [.1, .62, s * 1.18], rot: X, ...tan, seg: 16 }).cyl(.1, .1, .32, { at: [.1, .62, s * 1.18], rot: X, ...dk, seg: 10 }); for (let i = 0; i < 6; i++) k.cyl(.03, .03, .3, { at: [.1 + Math.cos(i * 1.047) * .22, .62 + Math.sin(i * 1.047) * .22, s * 1.18], rot: X, ...dk, seg: 6 });
        k.push([-.2, .62, s * .3], [0, s * .42, 0]).box(3.0, .2, .2, { at: [-1.55, -.12, 0], rot: [0, 0, .11], ...tan, b: .03 }).box(.12, .6, .7, { at: [-3.05, -.36, 0], rot: [0, 0, -.35], ...dk, b: .02 }).box(.5, .1, .28, { at: [-2.3, -.06, 0], ...teal }).pop(); }
      k.box(.9, .42, .62, { at: [-2.1, .22, 1.95], rot: [0, .5, 0], ...tan, b: .03 }).box(.92, .06, .64, { at: [-2.1, .45, 1.95], rot: [0, .5, 0], ...teal }).box(.8, .4, .5, { at: [-1.2, .21, 2.3], rot: [0, -.3, 0], ...gr, b: .03 }); for (let i = 0; i < 5; i++) k.cyl(.075, .075, .5, { at: [-1.5 + i * .17, .25, -1.9], ...ol, seg: 10 }).cyl(.01, .074, .2, { at: [-1.5 + i * .17, .6, -1.9], ...stl, seg: 10 });
    },
    turret(k) {
      k.box(.6, .5, .7, { at: [0, .1, 0], ...dk, b: .04 }); for (const s of [-1, 1]) k.box(.5, .6, .1, { at: [.1, .3, s * .34], ...tan, b: .03 });
      for (const s of [-1, 1]) k.push([.55, .35, s * .72], [0, s * -.14, -.14]).box(.05, 1.15, .95, { ...tan, b: .015 }).box(.056, .2, .95, { at: [.002, .3, 0], ...teal }).box(.058, .04, .95, { at: [.003, .42, 0], ...gold }).box(.058, .04, .95, { at: [.003, .18, 0], ...gold }).pop(); k.cyl(.15, .15, .03, { at: [-.2, .3, .5], rot: X, ...dk, seg: 14 });
    },
    gun(k) { k.box(.62, .34, .34, { at: [-.35, 0, 0], ...dk, b: .04 }).box(1.7, .13, .3, { at: [.5, -.19, 0], ...tan, b: .03 }).cyl(.06, .06, 1.5, { at: [.6, .22, 0], rot: Zr, ...stl, seg: 10 }).cyl(.12, .15, 1.2, { at: [.5, 0, 0], rot: Zr, ...tan, seg: 14 }).cyl(.08, .11, 2.3, { at: [2.2, 0, 0], rot: Zr, ...tan, seg: 14 }).cyl(.11, .11, .1, { at: [2.6, 0, 0], rot: Zr, ...teal, seg: 12 }).box(.42, .24, .28, { at: [3.55, 0, 0], ...dk, b: .04 }).cyl(.075, .075, .1, { at: [3.8, 0, 0], rot: Zr, ...dk, seg: 12 }); },
  },
  aagun: {
    hull(k) {
      k.cyl(.95, 1.05, .22, { at: [0, .62, 0], ...tan, seg: 20 }).cyl(.6, .75, .34, { at: [0, .38, 0], ...dk, seg: 16 }); for (let i = 0; i < 4; i++) k.push([0, 0, 0], [0, i * HP + PI / 4, 0]).box(1.5, .18, .24, { at: [1.25, .42, 0], ...tan, b: .03 }).cyl(.05, .05, .5, { at: [1.95, .32, 0], ...stl, seg: 8 }).cyl(.24, .28, .07, { at: [1.95, .05, 0], ...dk, seg: 12 }).pop();
      k.box(.9, .5, .6, { at: [-1.5, .27, 1.35], rot: [0, .3, 0], ...tan, b: .03 }).box(.7, .5, .5, { at: [-1.75, .26, .6], rot: [0, -.2, 0], ...gr, b: .03 }).box(.92, .06, .62, { at: [-1.5, .54, 1.35], rot: [0, .3, 0], ...teal });
    },
    turret(k) {
      k.cyl(.8, .85, .12, { at: [0, .05, 0], ...dk, seg: 18 }).box(1.0, .16, 1.5, { at: [-.1, .16, 0], ...tan, b: .03 }); for (const s of [-1, 1]) k.extrude([[-.35, 0], [.35, 0], [.24, .7], [-.05, .86], [-.25, .7]], .12, { at: [.1, .14, s * .36], ...tan, b: .03 }).cyl(.12, .12, .14, { at: [.1, .72, s * .46], rot: X, ...stl, seg: 12 });
      k.box(.42, .08, .42, { at: [-.75, .42, -.52], ...dk, b: .02 }).box(.08, .5, .42, { at: [-.96, .68, -.52], rot: [0, 0, .12], ...dk, b: .02 }).tube([[-.4, .2, -.52], [-.7, .25, -.52], [-.75, .4, -.52]], .035, stl); k.cyl(.17, .17, .03, { at: [-.28, .66, -.52], rot: [0, 0, HP - .3], ...dk, seg: 14 });
      k.push([.55, .66, 0], [0, 0, -.16]).box(.05, .95, .62, { at: [0, 0, .74], ...tan, b: .015 }).box(.05, .95, .62, { at: [0, 0, -.74], ...tan, b: .015 }).box(.055, .2, .2, { at: [.005, .12, -.74], ...dk }).box(.06, .22, .5, { at: [.004, -.3, .74], ...teal }).box(.062, .15, .15, { at: [.006, -.3, .74], rot: [PI / 4, 0, 0], ...gold }).pop(); k.box(.5, .42, .3, { at: [-.1, .55, .75], ...gr, b: .03 });
    },
    gun(k) { for (const z of [-.17, .17]) { k.box(.9, .18, .15, { at: [-.05, 0, z], ...dk, b: .02 }).cyl(.05, .06, 1.1, { at: [.9, 0, z], rot: Zr, ...dk, seg: 10 }).cyl(.034, .04, 1.1, { at: [1.95, 0, z], rot: Zr, ...stl, seg: 10 }).cyl(.085, .045, .24, { at: [2.6, 0, z], rot: Zr, ...dk, seg: 12 }).box(.3, .26, .1, { at: [-.05, .16, z * 1.6], ...gr, b: .015 }); for (let i = 0; i < 4; i++) k.cyl(.066, .066, .03, { at: [.55 + i * .17, 0, z], rot: Zr, ...stl, seg: 10 }); } k.box(.2, .12, .5, { at: [.35, 0, 0], ...tan }).torus(.16, .012, { at: [.2, .3, -.36], rot: [0, HP, 0], ...stl, seg: 16 }).torus(.08, .01, { at: [.2, .3, -.36], rot: [0, HP, 0], ...stl, seg: 12 }).tube([[.2, .02, -.2], [.2, .12, -.36], [.2, .3, -.36]], .012, stl); },
  },
};

// The blur of a turning rotor: smeared blades, a bright edge at the tips.
const DISC = n => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uA: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(0x15191b) }, uTip: { value: new THREE.Color(0xc79a3a) } },
  vertexShader: 'varying vec2 u; void main() { u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 u; uniform float uA, uK; uniform vec3 uC, uTip; void main() { float r = length(u); if (r > 1. || r < .04) discard; float a = atan(u.y, u.x) - uA, b = pow(.5 + .5 * cos(a * ${n.toFixed(1)}), 9.); float tip = smoothstep(.945, .96, r) * (1. - smoothstep(.985, 1., r)); gl_FragColor = vec4(mix(uC, uTip, tip * .7), uK * (.10 + b * .34 + tip * .12) * (1. - smoothstep(.985, 1., r))); }` });
const geos = new Map(), mats = {}, geo = (kind, part) => { const key = kind + part; let g = geos.get(key); if (!g) { const k = new Kit(); BODY[kind][part](k); geos.set(key, g = k.geometry()); } return g; };
const mat = wreck => mats[wreck ? 'wreck' : 'ok'] ??= wreck ? hullMaterial({ scale: .8, unique: true, grime: .9, color: 0x4a4643 }) : hullMaterial({ scale: .8, unique: true });
let discG = null; const tailBlades = () => { let g = geos.get('tailrotor'); if (!g) { const k = new Kit(); for (let i = 0; i < 4; i++) k.push([0, 0, 0], [0, 0, i * HP + .4]).box(1.0, .14, .03, { at: [.55, 0, 0], ...dk }).pop(); k.cyl(.12, .12, .1, { rot: X, ...stl, seg: 10 }); geos.set('tailrotor', g = k.geometry()); } return g; };

export function* warmAir() { for (const k in BODY) for (const p in BODY[k]) { geo(k, p); yield; } tailBlades(); }
export function buildAir(kind) {
  const D = AIR[kind], group = new THREE.Group(), body = new THREE.Group(), turret = new THREE.Group(), gun = new THREE.Group(), meshes = []; group.name = 'air:' + kind;
  const mesh = (part, parent) => { const m = new THREE.Mesh(geo(kind, part), mat(false)); m.castShadow = m.receiveShadow = true; meshes.push(m); parent.add(m); return m; };
  turret.position.set(...D.turret.at); gun.position.set(...D.gun.at); turret.add(gun); body.add(turret); group.add(body); mesh('hull', body); mesh('turret', turret); mesh('gun', gun); let rotor = null, tail = null, disc = null, blades = null, a = Math.random() * 6, wreck = false;
  if (D.rotor) {
    rotor = new THREE.Group(); rotor.position.set(D.rotor[0], D.rotor[1], 0); blades = mesh('rotor', rotor); discG ??= new THREE.CircleGeometry(1, 56).rotateX(-HP); disc = new THREE.Mesh(discG, DISC(kind === 'heli' ? 4 : 5)); disc.scale.setScalar(D.rotor[2]); disc.position.set(D.rotor[0], D.rotor[1] + .12, 0); disc.renderOrder = 3; body.add(rotor, disc);
    tail = new THREE.Mesh(tailBlades(), mat(false)); tail.castShadow = true; meshes.push(tail); tail.position.set(D.tail[0], D.tail[1], D.tail[2]); tail.scale.setScalar(D.tail[3]); body.add(tail);
  }
  return {
    kind, paint: '', data: D, group, body, turret, gun, wheels: [], steer: [], rotor, setTracks() {}, setLights() {},
    // k: how fast the engine turns it, 0 to 1. Fast blades give way to the blur.
    spin(dt, k) { if (!rotor) return; a += dt * k * 34; rotor.rotation.y = a % (PI * 2); tail.rotation.z = a * 3.1; blades.visible = k < .75; disc.visible = k > .25; const u = disc.material.uniforms; u.uA.value = (a * .37) % (PI * 2); u.uK.value = Math.min(1, (k - .25) * 2); },
    setWreck(on) { on = !!on; if (on === wreck) return; wreck = on; for (const m of meshes) m.material = mat(on); body.position.y = on ? -D.slump : 0; body.rotation.set(on ? .12 : 0, 0, on && D.air ? -.07 : 0); if (disc) { disc.visible = false; blades.visible = true; rotor.rotation.z = on ? -.07 : 0; } gun.rotation.z = on ? -.25 : 0; },
    dispose() { group.removeFromParent(); disc?.material.dispose(); },
  };
}
export const airTris = () => Object.fromEntries([...geos].map(([k, g]) => [k, (g.index ? g.index.count : g.attributes.position.count) / 3]));
