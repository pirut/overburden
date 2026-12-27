// Rolling stock. Every car is authored facing +X with its middle at the origin and y = 0 at the top of the sleepers (rail tops are at .2).
//   CARS[kind]   {len, hw, top, deck}   half width, roof, and for the ride wagon the floor you stand on
//   HEADS[type]  {y, piv, len}          where a gun's turning head sits, how high it tips from, and how long the barrel is
//   carGeometry(key, lod)   key: loco hopper tanker battery guard flat heap crates, or head_/tube_ + turret | mortar | cannon
import { BKit, CH, bone, orange, steel, gun, dark, rubber, copper, lit, oct } from './buildingmodels.js';
import { PAL } from './config.js';

const PI = Math.PI, HP = PI / 2, warm = lit(CH.ALWAYS, 0xffc27a, 1.6), beamL = lit(CH.ALWAYS, 0xfff1d0, 5), red = lit(CH.ALWAYS, 0xff2a1a, 4);
const olive = (at, rot, x) => ({ c: 0x5c6348, r: .7, at, rot, ...x }), slate = (at, rot, x) => ({ c: 0x4d5a63, r: .6, m: .2, at, rot, ...x }), sand = (at, rot, x) => ({ c: 0xa08d68, r: .97, m: 0, w: .1, at, rot, ...x }), hazard = (at, rot, x) => ({ c: PAL.hazard, r: .6, at, rot, ...x });
export const CARS = { loco: { len: 9.4, hw: 1.35, top: 3.75 }, hopper: { len: 8, hw: 1.35, top: 2.75 }, tanker: { len: 8.4, hw: 1.35, top: 3.45 }, battery: { len: 7.6, hw: 1.35, top: 3.1 }, guard: { len: 8, hw: 1.4, top: 1.22, deck: 1.22, wall: 1 }, flat: { len: 7, hw: 1.35, top: 1.5 } };
export const HEADS = { turret: { y: 1.5, piv: .62, len: 1.75 }, mortar: { y: 1.5, piv: .7, len: 1.1 }, cannon: { y: 1.5, piv: .85, len: 3 } };

const bogie = (k, x) => { for (const s of [-1, 1]) { k.box(2.3, .24, .12, dark([x, .72, s * .98], undefined, { keep: 1 })); k.box(.5, .3, .1, gun([x, .62, s * 1.02])); for (const d of [-.82, .82]) { k.cyl(.44, .44, .12, { ...steel([x + d, .64, s * .76], [HP, 0, 0]), seg: 16, keep: 1 }); k.cyl(.12, .12, .1, { ...gun([x + d, .64, s * 1.05], [HP, 0, 0]), seg: 8 }); } } k.box(.5, .3, 1.9, dark([x, .72, 0])); };
const frame = (k, L, c = dark) => { k.box(L - .5, .3, 2.3, c([0, 1.0, 0], undefined, { keep: 1 })); for (const s of [-1, 1]) { k.box(.16, .36, 2.4, orange([s * (L / 2 - .28), 1.0, 0], undefined, { keep: 1 })); k.box(.5, .16, .2, gun([s * (L / 2 - .02), .92, 0], undefined, { keep: 1 })); } bogie(k, L / 2 - 1.75); bogie(k, 1.75 - L / 2); };

function loco(k) {
  const L = CARS.loco.len; frame(k, L); k.box(2.5, .55, 2.0, slate([0, .62, 0], undefined, { b: .06 })); k.box(L - .7, .1, 2.64, gun([0, 1.19, 0], undefined, { keep: 1 }));
  // long hood with its doors, grilles and fans
  k.box(5.3, 1.75, 1.84, orange([-1.75, 2.1, 0], undefined, { b: .08 })); k.box(5.34, .34, 1.88, bone([-1.75, 1.62, 0], undefined, { flat: 1, keep: 1 })); if (!k.lod) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) k.box(.03, 1.0, .02, dark([-4.0 + i * .6, 2.34, s * .93], undefined, { flat: 1 }));
  for (const s of [-1, 1]) { k.push([-3.4, 2.4, s * .925], [0, s > 0 ? 0 : PI, 0]); k.vent(1.1, .7, 6, { at: [0, 0, 0], frame: gun }); k.pop(); k.stencil('11', .62, { at: [-1.2 + (s > 0 ? 0 : .5), 2.36, s * .94], rot: [0, s > 0 ? 0 : PI, 0] }); }
  for (const x of [-3.6, -2.5]) { k.cyl(.46, .5, .16, { ...gun([x, 3.04, 0]), seg: 16 }); for (let i = 0; i < 3; i++) k.box(.84, .02, .1, steel([x, 3.13, 0], [0, i * PI / 3, 0], { flat: 1 })); } k.box(.7, .3, .3, dark([-.9, 3.1, 0])); k.cyl(.12, .14, .34, { ...gun([-.9, 3.34, 0]), seg: 10 });
  // cab
  k.box(1.9, 2.3, 2.6, bone([1.95, 2.36, 0], undefined, { b: .07 })); k.box(2.1, .16, 2.72, orange([1.95, 3.58, 0], undefined, { b: .04, keep: 1 })); k.box(1.94, .3, 2.64, orange([1.95, 1.62, 0], undefined, { flat: 1, keep: 1 }));
  for (const s of [-1, 1]) { k.box(1.2, .72, .03, warm([1.95, 2.78, s * 1.31], undefined, { e: .7 })); k.box(1.32, .08, .06, gun([1.95, 3.18, s * 1.31])); k.box(.03, .66, .82, warm([2.91, 2.86, s * .62], undefined, { e: .8 })); } k.box(.34, .2, .5, gun([1.5, 3.76, 0]));
  // nose
  k.box(1.5, 1.2, 1.8, orange([3.6, 1.84, 0], undefined, { b: .1 })); k.box(.05, .34, 1.86, bone([4.35, 1.62, 0], undefined, { flat: 1, keep: 1 })); for (const s of [-1, 1]) { k.cyl(.13, .13, .08, { ...beamL([4.37, 2.16, s * .34], [0, 0, HP]), seg: 12, b: 0 }); k.box(.04, .1, .16, red([4.37, 1.86, s * .72])); k.rail([[4.35, s * 1.2], [2.95, s * 1.2]], 1.24, { open: 1 }); k.rail([[.85, s * 1.2], [-4.35, s * 1.2]], 1.24, { open: 1 }); }
  k.push([4.5, 0, 0]); k.extrude([[-.12, .3], [.42, .3], [.1, .95], [-.12, .95]], 2.5, hazard([0, 0, 0], undefined, { b: 0 })); k.pop();
}
function hopper(k) {
  const L = CARS.hopper.len; frame(k, L); const c = 0x6d3a2a, m = (at, rot, x) => ({ c, r: .75, m: .15, w: .6, at, rot, ...x });
  for (const s of [-1, 1]) { k.box(L - .9, 1.42, .1, m([0, 1.96, s * 1.27], undefined, { keep: 1 })); k.box(L - .8, .14, .2, m([0, 2.68, s * 1.27], undefined, { keep: 1 })); for (let i = 0; i < (k.lod ? 4 : 8); i++) k.box(.12, 1.4, .09, m([-3.2 + i * (k.lod ? 2.13 : .914), 1.96, s * 1.35], undefined, { flat: 1, keep: 1 })); k.box(1.3, .5, .02, bone([-2.1, 2.05, s * 1.4], undefined, { flat: 1, keep: 1 })); k.stencil('A11', .34, { at: [-2.5, 1.93, s * 1.415], rot: [0, s > 0 ? 0 : PI, 0] }); }
  for (const s of [-1, 1]) { k.box(.1, 1.42, 2.5, m([s * (L / 2 - .5), 1.96, 0], undefined, { keep: 1 })); k.box(.2, .14, 2.6, m([s * (L / 2 - .5), 2.68, 0], undefined, { keep: 1 })); k.ladder(1.4, { at: [s * (L / 2 - .42), 1.2, .9], rot: [0, s > 0 ? HP : -HP, 0] }); }
  k.box(L - 1.1, .06, 2.45, dark([0, 1.3, 0], undefined, { flat: 1, keep: 1 }));
}
// Crude or fuel, by the tankful.
function tanker(k) {
  const L = CARS.tanker.len; frame(k, L); const c = { c: 0x24272b, m: .45, r: .42, w: .35 }; k.push([0, 2.26, 0], [0, 0, HP]); k.lathe([[0, -3.72], [.62, -3.66], [1.0, -3.42], [1.14, -3.1], [1.14, 3.1], [1.0, 3.42], [.62, 3.66], [0, 3.72]], { ...c, seg: 26 }); for (const y of [-2.5, 0, 2.5]) k.cyl(1.165, 1.165, .1, { ...orange([0, y, 0]), seg: 24, b: 0, keep: 1 }); k.pop();
  for (const x of [-2.6, 2.6]) k.box(.5, .5, 1.9, dark([x, 1.3, 0], undefined, { keep: 1 })); k.cyl(.36, .4, .26, { ...gun([0, 3.4, 0]), seg: 14 }); k.box(3.2, .05, .7, steel([0, 3.42, 0], undefined, { flat: 1 })); k.rail([[-1.6, .36], [1.6, .36]], 3.44, { open: 1 }); k.rail([[-1.6, -.36], [1.6, -.36]], 3.44, { open: 1 });
  for (const s of [-1, 1]) { k.ladder(2.2, { at: [.9, 1.2, s * 1.2], rot: [0, s > 0 ? 0 : PI, 0] }); k.box(1.0, .5, .04, bone([-1.3, 2.26, s * 1.15], undefined, { flat: 1, keep: 1 })); k.box(.34, .34, .02, orange([1.9, 2.26, s * 1.165], [0, 0, PI / 4], { flat: 1, keep: 1 })); k.tube([[-.2, 1.2, s * .5], [-.2, 1.0, s * 1.1], [-.2, .74, s * 1.2]], .07, steel()); }
}
// A bank of cells with cooling fans, and a strip down the side that shows how full it is.
function battery(k) {
  const L = CARS.battery.len; frame(k, L); k.box(L - .8, 1.7, 2.3, bone([0, 2.08, 0], undefined, { b: .06 })); k.box(L - .74, .12, 2.36, orange([0, 2.96, 0], undefined, { keep: 1 })); k.box(L - .7, .14, 2.4, slate([0, 1.3, 0], undefined, { keep: 1 }));
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { k.push([-2.72 + i * 1.36, 2.1, s * 1.16], [0, s > 0 ? 0 : PI, 0]); k.box(1.16, 1.24, .03, slate([0, 0, 0], undefined, { flat: 1, keep: 1 })); k.vent(.8, .5, 5, { at: [0, -.26, .02], frame: gun }); k.box(.8, .07, .03, lit(CH.ALWAYS, 0x4fe08a, 2.4)([0, .36, .02], undefined, { keep: 1 })); k.pop(); } k.stencil('EV', .3, { at: [2.9, 2.62, s * 1.17], rot: [0, s > 0 ? 0 : PI, 0] }); }
  for (const x of [-1.9, 0, 1.9]) k.cyl(.4, .44, .14, { ...gun([x, 3.06, 0]), seg: 14 }); for (const z of [-.5, .5]) k.lathe([[.03, 0], [.13, .05], [.05, .1], [.13, .15], [.05, .2], [.13, .25], [.03, .34]], { c: 0x7a3b22, r: .3, seg: 10, at: [3.1, 2.98, z] }); k.tube([[3.1, 3.3, -.5], [3.1, 3.42, 0], [3.1, 3.3, .5]], .035, copper());
}
// The one you ride: planks, sandbags, a radio nobody has turned off.
function guard(k) {
  const L = CARS.guard.len; frame(k, L); k.box(L - .4, .1, 2.8, { c: 0x5d4a36, r: .95, at: [0, 1.17, 0], keep: 1 }); if (!k.lod) for (let i = 0; i < 24; i++) k.box(.03, .004, 2.78, dark([-3.68 + i * .32, 1.222, 0], undefined, { flat: 1 }));
  for (const s of [-1, 1]) { for (let r = 0; r < 4; r++) for (let i = 0; i < (k.lod ? 6 : 12); i++) { const w = k.lod ? 1.2 : .6; k.box(w * .97, .23, .34, sand([-3.45 + i * w + (r % 2) * .16 + (k.lod ? .3 : 0), 1.34 + r * .225, s * 1.24 + (i * 7 + r * 3) % 3 * .015], [0, ((i * 5 + r) % 5 - 2) * .02, 0], { b: .07, keep: 1 })); } for (const x of [-3.7, 3.7]) k.box(.12, 1.7, .12, orange([x, 1.98, s * 1.3], undefined, { keep: 1 })); }
  for (const x of [-3.76, 3.76]) k.box(.08, .9, 2.5, slate([x, 1.66, 0], undefined, { keep: 1 })); k.box(.8, .45, .5, olive([-2.9, 1.45, .75], [0, .2, 0])); k.box(.8, .4, .5, olive([-2.85, 1.87, .72], [0, .05, 0])); k.box(.5, .36, .34, olive([2.9, 1.4, -.8], [0, -.3, 0])); k.cyl(.012, .012, 1.4, { ...steel([2.75, 2.2, -.9]), seg: 5, keep: 1 }); k.box(.16, .08, .16, warm([-3.7, 2.86, 1.3])); k.box(.16, .08, .16, warm([3.7, 2.86, -1.3]));
}
// Gun wagon: plated sides, ammunition at both ends, a ring in the middle for whatever is bolted to it.
function flat(k) {
  const L = CARS.flat.len; frame(k, L); k.box(L - .5, .16, 2.7, gun([0, 1.24, 0], undefined, { keep: 1 })); for (const s of [-1, 1]) { k.box(L - .6, .8, .08, olive([0, 1.05, s * 1.38], [s * .12, 0, 0], { keep: 1 })); if (!k.lod) for (let i = 0; i < 7; i++) k.box(.05, .8, .03, olive([-2.7 + i * .9, 1.05, s * 1.43], [s * .12, 0, 0], { flat: 1 })); }
  k.prism(oct(1.12, 1.12, .3), 1.3, 1.5, slate()); for (const s of [-1, 1]) { k.box(1.3, .7, 1.9, olive([s * 2.4, 1.66, 0], undefined, { b: .05 })); k.box(1.34, .08, 1.94, orange([s * 2.4, 2.03, 0], undefined, { flat: 1, keep: 1 })); k.box(.3, .1, .04, hazard([s * 2.4, 1.75, .96])); }
}
const HEAD = {
  turret: [k => { k.cyl(.78, .82, .16, { ...orange([0, .08, 0]), seg: 18 }); k.box(1.0, .5, .9, bone([-.1, .42, 0], undefined, { b: .06 })); for (const s of [-1, 1]) k.box(.7, .5, .1, bone([.05, .74, s * .42], undefined, { b: .03 })); k.box(.5, .4, .3, olive([-.35, .8, -.66], undefined, { b: .04 })); },
    k => { k.box(.9, .3, .44, gun([-.1, 0, 0], undefined, { b: .04 })); for (const s of [-1, 1]) { k.cyl(.05, .06, 1.5, { ...gun([.95, 0, s * .14], [0, 0, HP]), seg: 10, keep: 1 }); k.cyl(.075, .075, .2, { ...steel([1.65, 0, s * .14], [0, 0, HP]), seg: 10, keep: 1 }); } k.box(.24, .12, .12, dark([-.1, .22, 0])); }],
  mortar: [k => { k.cyl(.8, .86, .18, { ...orange([0, .09, 0]), seg: 18 }); for (const s of [-1, 1]) k.box(.8, .8, .12, bone([0, .55, s * .56], undefined, { b: .04 })); k.box(.4, .3, .9, olive([-.55, .33, 0], undefined, { b: .04 })); },
    k => { k.box(.9, .62, .96, slate([.1, 0, 0], undefined, { b: .05 })); for (let i = 0; i < 6; i++) k.cyl(.12, .12, 1.0, { ...dark([.3, (i < 3 ? .15 : -.15), (i % 3 - 1) * .29], [0, 0, HP]), seg: 10, keep: 1 }); k.box(.06, .66, 1.0, orange([.56, 0, 0], undefined, { flat: 1, keep: 1 })); }],
  cannon: [k => { k.cyl(.86, .92, .18, { ...orange([0, .09, 0]), seg: 20 }); k.box(1.1, .4, 1.0, bone([-.15, .38, 0], undefined, { b: .05 })); for (const s of [-1, 1]) { k.box(.8, .8, .12, bone([-.1, .78, s * .44], undefined, { b: .04 })); k.box(.08, 1.1, .66, bone([.42, .92, s * .56], [0, s * -.28, 0], { b: .02, keep: 1 })); } },
    k => { k.box(1.2, .38, .42, gun([-.25, 0, 0], undefined, { b: .05 })); k.cyl(.085, .11, 2.5, { ...gun([1.55, 0, 0], [0, 0, -HP]), seg: 12, keep: 1 }); k.box(.4, .2, .26, dark([2.86, 0, 0], undefined, { b: .03, keep: 1 })); k.cyl(.05, .05, 1.0, { ...copper([.6, .18, 0], [0, 0, HP]), seg: 8 }); }],
};
const LOADS = { heap: k => { const R = [[3.25, 1.12], [2.5, .8], [1.3, .35]]; k.loft(R.map(([a, b], i) => ({ p: [[a, -b], [a, b], [-a, b], [-a, -b]], y: [0, .34, .56][i] })), { c: 0xffffff, r: .95, m: 0, w: 0 }); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < (k.lod ? 8 : 40); i++) { const x = (r() - .5) * 5.8, z = (r() - .5) * 1.9, y = .48 - Math.abs(x) * .1 - Math.abs(z) * .16; k.box(.16 + r() * .24, .16 + r() * .14, .16 + r() * .22, { c: 0xffffff, r: .95, m: 0, w: 0, flat: 1, keep: 1, at: [x, y, z], rot: [r() * 3, r() * 3, r() * 3] }); } },
  crates: k => { for (let i = 0; i < 5; i++) for (const z of [-.56, .56]) { const h = .5 + ((i * 3 + (z > 0 ? 1 : 0)) % 3) * .14; k.box(1.18, h, 1.04, { c: 0xffffff, r: .8, m: 0, w: .3, b: .02, keep: 1, at: [-2.6 + i * 1.3, h / 2, z] }); } } };
const ALL = { loco, hopper, tanker, battery, guard, flat, ...LOADS }; for (const t in HEAD) { ALL['head_' + t] = HEAD[t][0]; ALL['tube_' + t] = HEAD[t][1]; }
export const carKeys = Object.keys(ALL), carGeometry = (key, lod = 0) => { const k = new BKit(lod); ALL[key](k); return k.geometry(); };
