// The seven guns, the knife, the build projector and what a left hand carries. Authored in millimetres
// (x right, y up, z toward the muzzle, origin at the pistol grip) with GunKit; see gunkit.js.
// Present-day finishes: anodised and parkerised blacks, tan polymer. Bare metal only where metal rubs metal.
//
//   gunModel(id)             one merged BufferGeometry, metres, muzzle toward −Z, grip at the origin (light version for avatars)
//   gunModel(id,{full:true}) with screws and engraving
//   gunMuzzle(id), gunHold(id)  muzzle, and where the hands go, in that space
//   gunRig(id)               GunKit with every moving part on its own bone, for the first-person view
//   GUNS[id]                 sight, muzzle, ejection port and lens placement
import * as THREE from 'three';
import { GunKit, slot, rrect, arcPts, smooth, circle, toothed } from './gunkit.js';

// Finishes. w = how readily the edges wear: 0 polymer, ~.3 anodised, .6+ only on true contact edges.
const ANO = { c: 0x27282b, m: .45, r: .45, w: .26 }, PARK = { c: 0x303133, m: .55, r: .56, w: .3 }, NIT = { c: 0x1f2022, m: .75, r: .36, w: .3 }, RUBBED = { ...NIT, w: .78 };
const POLY = { c: 0x222325, r: .72, w: 0 }, FDE = { c: 0x6d5d47, r: .72, w: 0 }, CERA = { c: 0x665742, m: .1, r: .58, w: .2 }, RUB = { c: 0x19191a, r: .84, w: 0 };
const STEEL = { c: 0x74777a, m: 1, r: .34, w: .3 }, BRIGHT = { c: 0xa5a8ab, m: 1, r: .24, w: .2 }, HOLE = { c: 0x060606, r: 1, w: 0 }, HEAT = { c: 0x28292b, m: .7, r: .46, w: .22, e: -1 };
const BRASS = { c: 0xb08d48, m: 1, r: .3, w: 0 }, COPPER = { c: 0xa5643c, m: 1, r: .34, w: 0 }, HULL = { c: 0x6e1c16, r: .5, w: 0 }, GLASS = { c: 0x0b1416, m: .9, r: .06, w: 0 }, WHITE = { c: 0xc9c7be, r: .6, w: 0 }, RED = { c: 0x8c1f18, r: .6, w: 0 }, OD = { c: 0x4a4b36, r: .62, w: .12 };

// Shared pieces ---------------------------------------------------------------------------------
const FRONT = smooth([[37, 46], [29, 33], [25, 18], [23, 4], [18, -12], [14, -28], [11, -44], [9, -60]], 3), BACK = smooth([[-35, -54], [-34, -40], [-29, -22], [-23, -4], [-19, 12], [-19, 26], [-25, 38], [-37, 46]], 3);
function grip(k, { w = 29, c = POLY, panel = null } = {}) { // raked ergonomic grip around the origin
  k.prof([...FRONT, ...BACK], w, { ...c, b: 9, n: 4 }).prof([...smooth([[19, 8], [14, -14], [7, -44]], 3), ...smooth([[-28, -40], [-23, -18], [-14, 8]], 3)], w + 1, { ...c, ...(panel ?? {}), b: 1.2 });
  if (!k.lite) for (let i = 0; i < 15; i++) { const y = 3 - i * 3, z = -.6 - i * .86; k.box(w + 1.9, 1.5, 28 - i * .1, { ...c, ...(panel ?? {}), b: .5, at: [0, y, z - 1.5] }); }
  k.prof([[10, -58], [9, -65], [-34, -60], [-35, -53]], w + .8, { ...c, b: 2 }); return k;
}
function trigger(k, z = 52, y = 44, c = NIT) { k.bone('trigger', [0, y, z]).prof(smooth([[z - 5, y + 2], [z - 5, y - 8], [z - 1, y - 18], [z + 7, y - 25]], 3).concat(smooth([[z + 10, y - 22], [z + 5, y - 14], [z + 3, y - 7], [z + 4, y + 2]], 3)), 7.6, { ...c, b: 1.6, n: 2 }); k.bone('body'); return k; }
function guard(k, z0, z1, y0 = 48, y1 = 6, w = 11, c = ANO) { const o = [[z0, y0], ...smooth([[z0 + 2, y1 + 10], [z0 + 6, y1 + 2], [z0 + 14, y1]], 3), ...smooth([[z1 - 12, y1], [z1 - 3, y1 + 3], [z1 + 1, y1 + 12]], 3), [z1 + 3, y0]], i = [[z0 + 4.5, y0 - 4], ...smooth([[z0 + 6, y1 + 12], [z0 + 9, y1 + 6], [z0 + 15, y1 + 4]], 3), ...smooth([[z1 - 13, y1 + 4], [z1 - 6, y1 + 7], [z1 - 3.4, y1 + 13]], 3), [z1 - 2, y0 - 4]]; return k.prof(o, w, { ...c, b: 1.4, n: 2, holes: [i] }); }
function round(k, x, y, z, l = 44, r = 5) { return k.turn([[0, z], [r * .82, z], [r, z + .8], [r, z + 1.6], [r * .84, z + 2.4], [r * .84, z + 3.6], [r, z + 4.4], [r, z + l * .62], [r * .62, z + l * .72], [r * .62, z + l * .8]], x, y, { ...BRASS, seg: 12 }).turn([[r * .56, z + l * .8], [r * .54, z + l * .86], [r * .3, z + l * .97], [0, z + l]], x, y, { ...COPPER, seg: 12 }); }
const selector = (k, x, y, z, w = 1) => { for (const s of [-1, 1]) k.pin(5.4, 2.4, s * (x + 1), y, z, NIT).prof([[z - 4, y - 4], [z - 4, y + 4], [z + 20, y + 2.6], [z + 22, y - .4], [z + 20, y - 2.6]], 2.8, { ...RUBBED, x: s * (x + 2.6), b: 1 }); if (!k.lite && w) k.pin(1.2, .4, -x - .1, y + 9, z + 13, WHITE).pin(1.2, .4, -x - .1, y + 11, z - 1, RED).pin(1.2, .4, -x - .1, y + 7.6, z - 12, RED).pin(.8, .4, -x - .1, y + 7.6, z - 16, RED); return k; };
// Enclosed red dot on a riser. Returns nothing; optic centre is y + rise.
function dot(k, y, z, rise, { w = 35, h = 32, l = 46, side = 1, own = false } = {}) {
  if (k.fit?.optic && !own) return; // something else is mounted there
  const painted = k.add; if (k.raw) k.add = k.raw; const cy = y + rise, top = cy - h / 2; k.prof([[z - 21, y - 4], [z - 23, y + 5], [z - 17, y + 9], [z - 14, top + 3], [z + 14, top + 3], [z + 17, y + 9], [z + 23, y + 5], [z + 21, y - 4]], 24, { ...ANO, b: 2, n: 2 }).box(31, 8, 34, { ...ANO, at: [0, y + 1, z], b: 2 });
  k.pin(4.4, 6, side * 17.5, y + 1.5, z - 9, RUBBED).pin(4.4, 6, side * 17.5, y + 1.5, z + 9, RUBBED).screw(side * 20.6, y + 1.5, z - 9, 3.4, 'r').screw(side * 20.6, y + 1.5, z + 9, 3.4, 'r');
  k.sec(rrect(w, h, 7, 0, cy, 4), z - l / 2, z + l / 2, { ...ANO, b: 1.8, n: 2, holes: [rrect(w - 9, h - 9.4, 4.2, 0, cy, 4)] }).sec(rrect(w + 1.6, h + 1.6, 7.6, 0, cy, 4), z - l / 2 + 5, z - l / 2 + 11, { ...ANO, b: 1, holes: [rrect(w - 9, h - 9.4, 4.2, 0, cy, 4)] }).sec(rrect(w - 8.6, h - 9, 4, 0, cy, 4), z - l / 2 + 2, z + l / 2 - 2, { ...HOLE, c: 0x0b0b0c, b: .2, holes: [rrect(w - 9.8, h - 10.2, 3.6, 0, cy, 4)] });
  k.box(13, 3, 18, { ...ANO, at: [0, cy + h / 2 + .8, z + 2], b: 1.2 }).cyl(4.6, 4.6, 2.6, { ...ANO, seg: 16, at: [0, cy + h / 2 + 2.8, z + 2] }).chip(6, .4, 1, { ...HOLE, at: [0, cy + h / 2 + 4.2, z + 2] });
  k.pin(7.4, 6, w / 2 + 2.4, cy, z + 5, ANO).chip(.4, 1.2, 8, { ...HOLE, at: [w / 2 + 5.5, cy, z + 5] }).bar(3, 11, z - 9, z + 14, -w / 2 - .9, cy, 1.4, RUB); for (const q of [-3, 8]) k.pin(3.2, 1.4, -w / 2 - 2.6, cy, z + q, { ...RUB, c: 0x2c2c2e }); k.add = painted;
}
const M = (z0, n, pitch, y, h = 6.6, l = 30) => Array.from({ length: n }, (_, i) => slot(z0 + i * pitch, z0 + i * pitch + l, y - h / 2, y + h / 2, 4)); // accessory slots
// Free-floated octagonal tube of slotted plates around the bore.
function handguard(k, z0, z1, y, R, o, { side = 3, pitch = 40, vents = 5 } = {}) {
  const hw = (R + 1.6) * Math.tan(Math.PI / 8) + .3, plate = (a, holes) => k.push([0, y, 0], [0, 0, a * Math.PI / 180]).prof([[z0, -hw], [z1, -hw], [z1, hw], [z0, hw]], 3.2, { ...o, x: R, b: .7, holes }).pop(), L = z1 - z0;
  for (const a of [0, 180, -90]) plate(a, M(z0 + 26, side, pitch, 0)); for (const a of [-45, -135]) plate(a, Array.from({ length: vents }, (_, i) => circle(3.6, 12, z0 + 30 + i * (L - 60) / (vents - 1), 0))); for (const a of [45, 135]) plate(a, M(z0 + 20, Math.floor((L - 30) / 46), 46, 0, 5.4, 34)); plate(90, []);
  k.sec([[-10.6, y + R - 1], [10.6, y + R - 1], [9, y + R + 7], [-9, y + R + 7]], z0, z1, { ...o, b: .8 }); return k;
}
const flider = (k, x, y, z, r, l, slots = 5) => { // slotted flash hider with an open core
  k.rod(r - 2, r, z, z + 4, x, y, PARK).rod(r, r, z + 4, z + l * .34, x, y, { ...PARK, w: .5 }); for (let i = 0; i < slots; i++) { const a = (i + .5) / slots * Math.PI * 2 + .3; k.box(3.6, r * .86, l * .52, { ...PARK, w: .5, b: .8, at: [x + Math.cos(a) * (r - 1.9), y + Math.sin(a) * (r - 1.9), z + l * .58], rot: [0, 0, a] }); }
  k.pipe(r - 4, r, z + l * .82, z + l, x, y, { ...PARK, w: .6, seg: 20 }).turn([[0, z + l * .36], [r - 3, z + l * .36]], x, y, { ...HOLE, seg: 16 }); return k;
};

// Guns ------------------------------------------------------------------------------------------
const build = {
  // Striker-fired polymer pistol, tan frame, black slide
  sidekick(k) {
    grip(k, { w: 27.6, c: FDE });
    k.prof([[-49, 51.5], [-52, 47], ...smooth([[-46, 43], [-36, 40], [-24, 33]], 3), [-4, 26], [30, 38], [84, 41], [90, 33.5], [139, 33.5], [142, 37], [142, 51.5]], 23.6, { ...FDE, b: 2.6, n: 2 });
    guard(k, 28, 82, 42, 9, 11, FDE); trigger(k, 51, 40, NIT); k.bone('trigger').prof([[53, 34], [55, 34], [57.4, 25], [55.6, 24.6]], 3, { ...POLY, b: .4 }).bone('body');
    for (const y of [96, 107, 118]) k.box(25, 2.2, 4.4, { ...HOLE, at: [0, 34.2, y], b: .3 });
    for (const s of [-1, 1]) { k.prof([[8, 48.6], [46, 48.6], [48, 45.4], [34, 43.8], [20, 44.6], [10, 46]], 2.2, { ...RUBBED, x: s * 12.5, b: .7 }).pin(2.3, .9, s * 11.9, 41, 30, NIT).pin(2.3, .9, s * 11.9, 44, 76, NIT).box(1.8, 4.4, 9, { ...NIT, at: [s * 12, 47.4, 74], b: .7 }); k.pin(5, 2.2, s * 13.4, 25, 21, { ...NIT, w: .5 }); }
    if (!k.lite) k.chip(.3, 3.4, 20, { ...PARK, c: 0x4a4b4d, at: [-11.95, 39.5, 112] }).text('B 40817', -12.15, 38.4, 120, 2.2);
    // compact weapon light
    k.bar(25, 20, 90, 118, 0, 22.5, 5, POLY).rod(11.6, 11.6, 116, 140, 0, 21.5, { ...ANO, seg: 22 }).turn([[8.4, 140], [11.6, 140], [12.2, 141], [12.2, 147], [11, 148], [9.6, 148], [8.4, 142]], 0, 21.5, { ...ANO, w: .5, seg: 22 }).turn([[0, 143], [9.4, 145]], 0, 21.5, { ...GLASS, seg: 22 }).turn([[2.4, 141.6], [8.4, 144.6]], 0, 21.5, { c: 0x8d9092, m: 1, r: .16, w: 0, seg: 20 }); for (const s of [-1, 1]) k.box(4, 7, 9, { ...RUB, at: [s * 9, 21, 88], b: 1.4 });
    // barrel, hood and guide rod stay put while the slide runs over them
    k.rod(6.9, 6.9, 48, 146, 0, 66, { ...HEAT, r: .3, seg: 20 }).pipe(4.5, 6.9, 140, 147, 0, 66, { ...NIT, w: .6 }).turn([[0, 142], [4.6, 142]], 0, 66, { ...HOLE, seg: 14 }).bar(17, 17, 10, 50, 0, 68.6, 2.4, { ...NIT, c: 0x3a3b3d, w: .5 }).rod(3.6, 3.6, 60, 140, 0, 54.4, STEEL); if (!k.lite) k.text('9', 8.7, 66, 26, 3.4, 'r');
    k.bone('slide'); const S = [[-12.8, 52], [12.8, 52], [12.8, 74], [9.6, 79], [-9.6, 79], [-12.8, 74]], I = S.map(([x, y]) => [x * .945, y === 52 ? 52 : y - .7]), P = [[-12.8, 52], [12.8, 52], [12.8, 60], [9.4, 60], [9.4, 57], [-9.4, 57], [-9.4, 78], [-9.8, 78.8], [-12.8, 74]], G = { ...ANO, c: 0x232427, m: .6, r: .4, w: .36 };
    k.sec(S, -48, -41, { ...G, b: 1.2 }).sec(I, -42, -11, { ...G, b: .2 }); for (let i = 0; i < 7; i++) k.sec(S, -39.6 + i * 4.2, -37.2 + i * 4.2, { ...G, b: .4 }); k.sec(S, -11.6, 11, { ...G, b: .5 }).sec(P, 11, 50, { ...G, b: .3 }).sec(S, 50, 108, { ...G, b: .5 }).sec(I, 107, 127, { ...G, b: .2 }); for (let i = 0; i < 4; i++) k.sec(S, 109 + i * 4.2, 111.4 + i * 4.2, { ...G, b: .4 }); k.sec(S, 125.6, 138, { ...G, b: .5 }).sec([[-12.4, 60.6], [12.4, 60.6], [12.4, 73], [9.2, 78.4], [-9.2, 78.4], [-12.4, 73]], 137, 143, { ...G, b: 2, n: 2, holes: [circle(7.6, 18, 0, 66)] }).sec([[-9, 52], [9, 52], [9, 61], [-9, 61]], 137, 141.4, { ...G, b: 1, holes: [circle(4.4, 14, 0, 55.2)] });
    k.box(18, 15, 1.4, { ...POLY, at: [0, 63, -48.4], b: .5 }).box(3.2, 4, 15, { ...STEEL, at: [11.8, 70, 4], b: .6 }).line(12, .3, 34, [0, 79.05, -14]).screw(-3.6, 79.1, -24, 1.7, 'u').screw(3.6, 79.1, -24, 1.7, 'u').screw(0, 79.1, 1, 1.7, 'u');
    // three-dot steel sights
    k.prof([[-44, 78], [-44, 81.6], [-30, 81.6], [-28, 79]], 22, { ...NIT, b: .5 }); for (const s of [-1, 1]) k.prof([[-44, 80], [-44, 84], [-41.6, 87.4], [-34, 87.4], [-29.4, 80.4]], 8.8, { ...NIT, x: s * 6.5, b: .5 }).cyl(1.25, 1.25, .5, { ...WHITE, seg: 12, b: 0, at: [s * 6.2, 84.4, -42.9], rot: [1.03, 0, 0] });
    k.prof([[120, 78.6], [133, 78.6], [132, 86.6], [129.6, 87.4], [127.6, 87.4]], 3.6, { ...NIT, b: .5 }).cyl(1.3, 1.3, .5, { ...WHITE, seg: 12, b: 0, at: [0, 84.8, 125.7], rot: [1.03, 0, 0] });
    k.bone('mag', [0, -58, -14]).prof([[19, 34], [3, -57], [-30, -53], [-12, 38]], 20, { ...NIT, b: 1.8, n: 2 }).prof([[13, -61], [12, -70], [-37, -65], [-38, -56]], 27.6, { ...POLY, b: 2.4, n: 2 }); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.pin(1.7, .5, s * 10, 14 - i * 11, -8 - i * 2, BRASS); round(k, 0, 36, -10, 29, 4.7);
  },

  // Gas-operated carbine: black receivers, tan free-float rail and stock, enclosed red dot
  kestrel(k) {
    grip(k); trigger(k); guard(k, 30, 90, 50, 13, 12);
    // lower receiver
    k.prof([[-63, 68], [-63, 57], ...smooth([[-58, 52], [-44, 47], [-34, 44]], 3), [92, 44], [96, 60], [96, 68]], 24, { ...ANO, b: 2.4, n: 2 }).prof([[90, 68], [90, 40], ...smooth([[92, 28], [93, 18], [94, 10]], 2), [168, -1], ...smooth([[168, 12], [166, 28], [164, 44]], 2), [164, 68]], 30.6, { ...ANO, b: 3, n: 3 }).prof([[92, 16], [93, 6], [169, -5], [171, 6]], 33.4, { ...ANO, b: 2.4, n: 2, w: .62 });
    for (const s of [-1, 1]) {
      k.prof([[104, 54], [104, 24], [156, 16], [156, 54]], .9, { ...ANO, x: s * 15.4, b: .4 }).pin(3.8, 1.4, s * 13, 56, -50, { ...NIT, w: .5 }).pin(3.8, 1.4, s * 13.2, 60, 98, { ...NIT, w: .5 }).pin(2.1, .8, s * 12.2, 51, 33, NIT).pin(2.1, .8, s * 12.2, 57, 52, NIT); if (!k.lite) for (let i = 0; i < 5; i++) k.box(1, 1.4, 34, { ...ANO, at: [s * 16, 26 + i * 4.4, 130], rot: [.14, 0, 0], b: .3 });
    }
    selector(k, 12, 56, 4); k.prof([[112, 60], [130, 60], [131, 50], [124, 46], [116, 47], [113, 54]], 3.4, { ...RUBBED, x: -16.4, b: 1, n: 2 }).prof([[98, 64], [118, 64], [118, 52], [98, 50]], 4, { ...ANO, x: 14, b: 1.6, n: 2 }).pin(4.6, 4, 16.8, 57, 108, { ...NIT, w: .6 });
    k.text('SAFE', -12.15, 66, 24, 1.9).text('SN 40817  CAL 6.0', -15.95, 47.4, 154, 2.3).text('MULTI', -15.95, 43.4, 154, 1.9);
    // upper receiver, with a real opening for the ejection port
    const U = [[-13, 60], [13, 60], [17, 64.5], [17.4, 84], [14.6, 94], [10.4, 104.8], [-10.4, 104.8], [-14.6, 94], [-17.4, 84], [-17, 64.5]], O = [[-13, 60], [13, 60], [17, 64.5], [17.2, 70], [8, 70], [8, 88.6], [16.2, 88.6], [14.6, 94], [10.4, 104.8], [-10.4, 104.8], [-14.6, 94], [-17.4, 84], [-17, 64.5]];
    k.sec(U, -62, 41, { ...ANO, b: 1.2, n: 2, soft: .72 }).sec(O, 41, 101, { ...ANO, b: .25, soft: .72 }).sec(U, 101, 152, { ...ANO, b: 1.2, n: 2, soft: .72 }).chip(.8, 18, 60, { ...HOLE, at: [7.4, 79, 71] }).line(35, .5, 156, [0, 67.6, 16]);
    k.push([18.2, 68.6, 71], [0, 0, -.32]).prof([[-29, 0], [29, 0], [29, -13], [-29, -13]], 1.4, { ...NIT, b: .5 }).prof([[-20, -3], [20, -3], [20, -10], [-20, -10]], 2, { ...NIT, x: .3, b: .5 }).pop().rod(1.5, 1.5, 38, 104, 18.2, 69.2, STEEL).prof([[25, 92], [40, 92], [40, 72], ...smooth([[34, 72], [28, 80], [25, 90]], 3)], 7, { ...ANO, x: 17.6, b: 2, n: 2, w: .5 });
    k.box(.7, 6, 74, { ...HOLE, at: [-17.35, 82, 112], b: .1 }).box(1, 1.2, 76, { ...ANO, w: .7, at: [-17.5, 85.8, 112], b: .3 }).box(1, 1.2, 76, { ...ANO, w: .7, at: [-17.5, 78.2, 112], b: .3 });
    k.rail(-60, 150, 104.6); k.rod(17.4, 17.4, 150, 157, 0, 79, { ...ANO, seg: 26 });
    // tan free-float handguard over the barrel, gas block inside
    handguard(k, 156, 396, 78, 20, CERA, { side: 5, vents: 6 }); k.rail(158, 394, 104.6, { ...CERA, w: .3 }).sec(circle(21.6, 8, 0, 78).map(([x, y]) => { const a = Math.atan2(y - 78, x) + Math.PI / 8; return [Math.cos(a) * 21.8, 78 + Math.sin(a) * 21.8]; }), 393.5, 397.5, { ...CERA, b: .8, holes: [circle(15, 20, 0, 78)] });
    k.rod(9.6, 9.2, 150, 300, 0, 78, HEAT).rod(8.2, 8, 300, 466, 0, 78, HEAT).rod(2.8, 2.8, 150, 330, 0, 93, STEEL).bar(19, 27, 316, 340, 0, 83, 4, PARK); flider(k, 0, 78, 462, 10.8, 46);
    k.box(14, 6, 26, { ...ANO, at: [-22.6, 78, 372], b: 1.4 }).pipe(4, 6.6, 366, 378, -28.6, 78, { ...NIT, w: .6 }); // sling socket
    // short angled foregrip
    k.prof([...smooth([[236, 55.4], [240, 40], [248, 24], [259, 15], [272, 16], [288, 27], [312, 42], [344, 55.4]], 4)], 24, { ...POLY, b: 7, n: 3 }); if (!k.lite) for (let i = 0; i < 7; i++) k.box(24.7, 1.6, 7, { ...POLY, at: [0, 23 + i * 3.8, 255 - i * 2.2], b: .5 });
    // buffer tube, castle nut, collapsible stock
    k.rod(14.6, 14.6, -236, -66, 0, 82, ANO).bar(33, 52, -66, -62, 0, 75, 8, { ...PARK, w: .5 }).sec(toothed(18.6, 8, 1.6, 0, 82, .7), -73, -66, { ...PARK, w: .5, b: .6 }).box(11, 6, 160, { ...ANO, at: [0, 66.6, -150], b: 1 }); for (let i = 0; i < 5; i++) k.pin(3, 11.4, 0, 65.6, -100 - i * 17, HOLE);
    k.bar(37, 40, -292, -134, 0, 84, 14, { ...FDE, b: 3, n: 3 }).prof([[-140, 78], [-140, 62], ...smooth([[-160, 56], [-190, 38], [-226, 12], [-256, -8], [-278, -20]], 3), [-296, -20], [-298, 78]], 29, { ...FDE, b: 5, n: 3, holes: [[[-184, 58], [-232, 24], [-268, 0], [-279, 2], [-281, 56], [-274, 61]]] }).prof([[-150, 60], [-166, 44], [-176, 46], [-170, 60]], 15, { ...POLY, b: 2, n: 2 });
    k.sec([[-13, 100], [13, 100], [10, 107], [-10, 107]], -288, -150, { ...FDE, b: 2.4, n: 2 }).prof([[-296, -24], ...smooth([[-307, -20], [-312, 20], [-312, 70], [-307, 104]], 3), [-296, 106]], 34, { ...RUB, b: 5, n: 3 }); for (const s of [-1, 1]) { k.pin(6.4, 1.2, s * 18.2, 80, -276, NIT).pin(4.2, 1.4, s * 18.4, 80, -276, HOLE); if (!k.lite) for (let i = 0; i < 4; i++) k.bar(1.2, 1.8, -262, -160, s * 18.4, 74 + i * 5, .6, FDE); }
    dot(k, 112, 58, 33.6);
    for (const [z, d] of [[-42, 1], [376, -1]]) k.box(23, 7, 24, { ...POLY, at: [0, 113.6, z], b: 1.8 }).box(16, 4, 30, { ...POLY, at: [0, 118, z + d * 8], b: 1.4 }).pin(2, 24, 0, 115, z - d * 8, STEEL); // folded irons
    k.bone('bolt').rod(8.6, 8.6, -24, 92, 0, 79, { ...STEEL, c: 0x4d4f51 }).box(9, 14, 50, { ...STEEL, c: 0x54575a, at: [4.2, 79, 66], b: 1.4 }).box(1, 4, 16, { ...HOLE, at: [8.8, 83, 60], b: .3 }).rod(6.6, 6.6, 92, 101, 0, 78, BRIGHT).box(8, 6, 11, { ...NIT, at: [-20, 82, 142], b: 1.2 });
    k.push([-23, 82, 142], [0, -Math.PI / 2, 0]).sec(toothed(5.6, 12, .6, 0, 0, .6), 0, 20, { ...NIT, w: .7, b: .8 }).pop();
    k.bone('mag', [0, 20, 131]); const mz = (y, f) => { const t = (40 - y) / 138; return (f ? 162 : 103) + t * t * 21 + t * 2; }, L = Array.from({ length: 9 }, (_, i) => 60 - i * 19.6);
    k.prof([...L.map(y => [mz(y, 0), y]), ...[...L].reverse().map(y => [mz(y, 1), y - 7 * (60 - y) / 157])], 22.6, { ...POLY, b: 2.4, n: 2 }); for (let i = 0; i < 6; i++) { const y = 0 - i * 15; k.prof([[mz(y, 0) + 1, y], [mz(y, 0) + 1.6, y - 5], [mz(y, 1) - 22, y - 8.6], [mz(y, 1) - 22, y - 3.4]], 24.4, { ...POLY, b: .8 }); }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const y = 2 - i * 9.6; k.box(1.2, 10.2, 13, { ...HOLE, c: 0x171410, at: [s * 11.2, y - 4, mz(y, 1) - 13.5], rot: [.05 + i * .02, 0, 0], b: .3 }).rod(3.2, 3.2, mz(y, 1) - 19, mz(y, 1) - 8.4, s * 8.9, y - 4, { ...BRASS, seg: 10 }); }
    k.prof([[121, -92], [120, -103], [186, -112], [190, -100], [182, -96]], 27, { ...POLY, b: 2.6, n: 2 }); round(k, 3.4, 62, 106, 52, 4.8); round(k, -3.4, 55, 106, 52, 4.8);
  },

  // Compact submachine gun: black receiver, grey handguard, slim straight magazine, stock on two rods
  wasp(k) {
    const GREY = { c: 0x55585b, m: .1, r: .6, w: .2 }; grip(k, { w: 28.4 }); trigger(k); guard(k, 30, 90, 50, 13, 11.4);
    k.prof([[-58, 66], [-58, 57], ...smooth([[-52, 51], [-42, 47], [-34, 44]], 3), [92, 44], [96, 58], [96, 66]], 23, { ...ANO, b: 2.4, n: 2 }).prof([[90, 66], [90, 40], ...smooth([[93, 28], [95, 20], [96, 14]], 2), [146, 11], ...smooth([[148, 22], [150, 36], [154, 48]], 2), [154, 66]], 27, { ...ANO, b: 3, n: 3 }).prof([[94, 20], [94, 10], [147, 7], [149, 18]], 30.4, { ...ANO, b: 2.6, n: 2, w: .62 });
    for (const s of [-1, 1]) { k.prof([[103, 56], [103, 30], [141, 28], [141, 56]], .9, { ...ANO, x: s * 13.6, b: .4 }).pin(3.6, 1.4, s * 12.6, 55, -46, { ...NIT, w: .5 }).pin(3.6, 1.4, s * 13.4, 60, 147, { ...NIT, w: .5 }).pin(2.1, .8, s * 11.8, 51, 33, NIT).pin(2.1, .8, s * 11.8, 57, 52, NIT); if (!k.lite) for (let i = 0; i < 4; i++) k.box(1, 1.3, 26, { ...ANO, at: [s * 14, 33 + i * 5, 122], b: .3 }); }
    selector(k, 11.6, 55, 4); k.prof([[98, 62], [114, 62], [114, 50], [98, 48]], 4, { ...ANO, x: 13, b: 1.6, n: 2 }).pin(4.4, 4, 15.4, 55.6, 106, { ...NIT, w: .6 }).text('SAFE', -11.75, 65, 24, 1.8).text('W9  40817', -14.2, 47, 138, 2.6).text('9 MM', -14.2, 42.4, 138, 1.9);
    // one-piece upper with a short port
    const U = [[-12, 60], [12, 60], [15.6, 65], [16, 84], [13.6, 94], [10.4, 104.8], [-10.4, 104.8], [-13.6, 94], [-16, 84], [-15.6, 65]], O = [[-12, 60], [12, 60], [15.6, 65], [15.8, 71], [7.4, 71], [7.4, 88], [15, 88], [13.6, 94], [10.4, 104.8], [-10.4, 104.8], [-13.6, 94], [-16, 84], [-15.6, 65]];
    k.sec(U, -60, 48, { ...ANO, b: 1.4, n: 2, soft: .72 }).sec(O, 48, 92, { ...ANO, b: .25, soft: .72 }).sec(U, 92, 168, { ...ANO, b: 1.2, n: 2, soft: .72 }).chip(.8, 16.4, 44, { ...HOLE, at: [6.8, 79.4, 70] }).line(32, .5, 164, [0, 67.8, 34]).rail(-56, 164, 104.6);
    k.prof([[34, 92], [47, 92], [47, 74], ...smooth([[42, 73], [37, 80], [34, 90]], 3)], 6.4, { ...ANO, x: 16.2, b: 2, n: 2, w: .5 }).box(.7, 6, 74, { ...HOLE, at: [-15.95, 82, 112], b: .1 }).box(1, 1.2, 76, { ...ANO, w: .7, at: [-16.1, 85.8, 112], b: .3 }).box(1, 1.2, 76, { ...ANO, w: .7, at: [-16.1, 78.2, 112], b: .3 });
    // short grey handguard with a hand stop
    const R = rrect(42, 45, 11, 0, 79, 4); k.sec(R, 168, 300, { ...GREY, b: 2.4, n: 3, holes: [circle(14, 20, 0, 78)] }).sec(rrect(43.6, 46.6, 11.6, 0, 79, 4), 168, 176, { ...GREY, b: 1.2, holes: [circle(14, 20, 0, 78)] }).rail(170, 298, 104.6, { ...GREY, w: .3 });
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.prof(slot(184 + i * 37, 212 + i * 37, 75.6, 82.4, 4), 1.6, { ...HOLE, x: s * 20.7, b: .2 }); if (!k.lite) for (let i = 0; i < 8; i++) k.box(1.2, 11, 2, { ...GREY, at: [s * 20.8, 64, 186 + i * 13], rot: [.3, 0, 0], b: .4 }); }
    k.prof([[270, 58], ...smooth([[276, 48], [283, 36], [292, 31]], 3), [299, 33], [301, 58]], 24, { ...POLY, b: 4, n: 3 });
    // barrel, collar and brake
    k.rod(9, 8.4, 168, 330, 0, 78, HEAT).pipe(9, 13.4, 298, 306, 0, 78, { ...PARK, w: .5, seg: 22 }); flider(k, 0, 78, 324, 10.4, 34, 4);
    // stock: end plate, two rods, a thin shoulder piece with a pad
    k.bar(32, 50, -68, -58, 0, 82, 7, { ...PARK, w: .45, b: 2 }); for (const s of [-1, 1]) k.rod(4.6, 4.6, -262, -60, s * 12.4, 86, { ...STEEL, c: 0x3b3d3f, w: .4 }).pin(2.6, 1.2, s * 17, 86, -63, NIT); for (let i = 0; i < 4; i++) k.pin(1.6, 1, 17, 86, -110 - i * 24, HOLE);
    k.prof([[-254, 100], [-250, 92], [-250, 74], ...smooth([[-253, 50], [-258, 22], [-262, -6]], 3), [-276, -6], [-276, 100]], 30, { ...POLY, b: 5, n: 3, holes: [[[-260, 62], [-265, 24], [-268, 12], [-270, 14], [-270, 64], [-266, 68]]] }).prof([[-275, -9], ...smooth([[-284, -4], [-288, 30], [-288, 70], [-284, 98]], 3), [-275, 102]], 31, { ...RUB, b: 5, n: 3 }).bar(34, 13, -252, -238, 0, 86, 5, { ...POLY, b: 2.4, n: 2 });
    dot(k, 112, 58, 33.6);
    k.bone('bolt').rod(8, 8, -10, 88, 0, 79, { ...STEEL, c: 0x4d4f51 }).box(8, 14, 40, { ...STEEL, c: 0x54575a, at: [4, 79, 66], b: 1.4 }).box(8, 6, 11, { ...NIT, at: [-18.6, 82, 142], b: 1.2 }); k.push([-21.6, 82, 142], [0, -Math.PI / 2, 0]).sec(toothed(5.4, 12, .6, 0, 0, .6), 0, 19, { ...NIT, w: .7, b: .8 }).pop();
    k.bone('mag', [0, 20, 121]).prof([[105, 64], [106, -30], [110, -132], [140, -136], [137, -30], [136, 58]], 20, { ...PARK, b: 1.8, n: 2 }).prof([[108, -131], [107, -143], [145, -148], [143, -134]], 25, { ...POLY, b: 2.4, n: 2 }); for (const s of [-1, 1]) { k.prof([[112, 0], [116, -122], [119, -122], [115, 0]], 1, { ...PARK, x: s * 10.1, b: .4 }); for (let i = 0; i < 8; i++) k.pin(1.8, .5, s * 10, -8 - i * 14, 127 + i * .5, BRASS); } round(k, 0, 66, 107, 29, 4.7);
  },

  // Fighting knife, held like a hammer: handle on the axis of the pistol grips, blade up, edge forward
  knife(k) {
    k.prof([...smooth([[15, 40], [11, 27], [15, 10], [10, -8], [10, -30], [5, -58]], 4), ...smooth([[-27, -60], [-26, -40], [-24, -16], [-19, 6], [-18, 24], [-17, 40]], 4)], 24, { ...FDE, b: 8, n: 4 }).prof([...smooth([[17, 42], [13, 27], [17, 10], [12, -8], [12, -30], [7, -61]], 4), ...smooth([[-29, -63], [-28, -40], [-26, -16], [-21, 6], [-20, 24], [-19, 42]], 4)], 6, { ...PARK, b: 1.2 });
    if (!k.lite) for (let i = 0; i < 12; i++) { const y = 30 - i * 7; for (const s of [-1, 1]) k.box(1.4, 2, 20 - i * .2, { ...FDE, c: 0x5c4e3a, at: [s * 11.8, y, -1 - i * .9], b: .5 }); } for (const s of [-1, 1]) for (const p of [[-3, 26], [-9, -42]]) k.pin(3, 1.6, s * 11.6, p[1], p[0], { ...NIT, w: .6 });
    k.prof([[-28, 40], [-31, 46], [-28, 50], [24, 50], [31, 47], [33, 42], [26, 41]], 19, { ...PARK, w: .55, b: 2, n: 2 }).prof([[9, -59], [7, -69], [-30, -72], [-32, -61]], 17, { ...PARK, w: .55, b: 2.6, n: 2, holes: [circle(3, 12, -16, -66)] });
    // blade: dark flats, a bright ground edge, a clipped point, serrations at the root of the spine
    const D = { c: 0x2c2e30, m: .7, r: .5, w: .4 }; k.prof([[-12, 50], [-12, 152], ...smooth([[-10, 168], [-4, 186], [6, 206]], 4), [10, 206], [10, 50]], 5, { ...D, b: 1.1 }).prof([[5, 58], [5, 200], [8.6, 215], ...smooth([[15.6, 196], [18.6, 172], [19, 140], [18, 100]], 4), [17, 66], [12, 58]], 3.4, { ...BRIGHT, b: 1.6, n: 1 });
    for (const s of [-1, 1]) k.prof([[-6, 62], [-6, 146], [-2.6, 150], [-2.6, 62]], .7, { ...HOLE, c: 0x1b1c1e, x: s * 2.3, b: .1 }); if (!k.lite) { for (let i = 0; i < 6; i++) k.box(5.4, 2, 2.4, { ...BRIGHT, at: [0, 58 + i * 5, -12], b: .4 }); k.text('TD 11', -2.55, 154, 4, 3.4, 'l', { c: 0x8d9092 }); }
  },

  // Pump shotgun: parkerised steel, tan furniture, ribbed forend, side carrier
  brute(k) {
    grip(k, { w: 31, c: FDE }); trigger(k, 52, 44); guard(k, 30, 92, 48, 12, 14, POLY);
    const y = 86, t = 56, R = [[-17, 46], [17, 46], [20.6, 51], [20.6, 92], [16, 103], [9, 107.6], [-9, 107.6], [-16, 103], [-20.6, 92], [-20.6, 51]], Q = [[-17, 46], [17, 46], [20.6, 51], [20.6, 74], [9, 74], [9, 97], [18.4, 97], [16, 103], [9, 107.6], [-9, 107.6], [-16, 103], [-20.6, 92], [-20.6, 51]];
    k.sec(R, -66, 28, { ...PARK, b: 2, n: 2, soft: .7 }).sec(Q, 28, 100, { ...PARK, b: .3, soft: .7 }).sec(R, 100, 128, { ...PARK, b: 1.4, n: 2, soft: .7 }).chip(.8, 22, 72, { ...HOLE, at: [8.4, 85.5, 64] }).prof([[-24, 48], [-24, 42], [28, 41], [104, 41], [110, 48]], 27, { ...POLY, b: 2, n: 2 }).box(22, 1.4, 64, { ...HOLE, at: [0, 40.6, 70], b: .3 }).box(19, 2, 58, { ...STEEL, at: [0, 42, 72], b: .6 });
    for (const s of [-1, 1]) k.pin(3, 1, s * 20.8, 53, 24, { ...NIT, w: .5 }).pin(3, 1, s * 20.8, 53, 98, { ...NIT, w: .5 }); k.cyl(4.6, 4.6, 4, { ...NIT, seg: 14, at: [0, 45, -10], rot: [0, 0, Math.PI / 2] }).text('12 GA  3 IN', 20.75, 60, 40, 2.6, 'r').text('R 20418', 20.75, 55.6, 40, 2.2, 'r');
    k.rail(-60, 124, 107);
    // side carrier: six shells, brass up
    k.prof([[-8, 98], [-8, 58], [126, 58], [126, 98]], 2.6, { ...ANO, x: -22, b: 1 }).bar(7, 20, -10, 128, -26.4, 74, 2.6, { ...RUB, c: 0x202021 }); for (let i = 0; i < 6; i++) { const z = 4 + i * 22; k.cyl(9.6, 9.6, 50, { ...HULL, seg: 16, b: 1.2, at: [-33, 74, z] }).cyl(10.1, 10.1, 12, { ...BRASS, seg: 16, b: .8, at: [-33, 102, z] }).cyl(10.9, 10.9, 1.8, { ...BRASS, seg: 16, b: .4, at: [-33, 108.4, z] }).cyl(2.8, 2.8, .6, { ...COPPER, seg: 10, b: 0, at: [-33, 109.5, z] }).torus(10.6, 2.4, { ...RUB, c: 0x202021, seg: 14, tseg: 6, arc: Math.PI, scale: [1, 1, 3.6], at: [-33, 74, z], rot: [Math.PI / 2, 0, Math.PI / 2] }); }
    for (const z of [-4, 122]) k.screw(-23.6, 92, z, 3, 'l').screw(-23.6, 64, z, 3, 'l');
    // barrel, magazine tube, clamp
    k.rod(13.4, 12.4, 126, 180, 0, y, PARK).rod(11.4, 11, 178, 610, 0, y, HEAT).pipe(9.2, 11.6, 604, 611, 0, y, { ...PARK, w: .6, seg: 20 }).turn([[0, 603], [9.4, 603]], 0, y, { ...HOLE, seg: 18 }).rod(12.8, 12.8, 124, 536, 0, t, PARK).sec(toothed(14, 16, .8, 0, t, .6), 536, 556, { ...PARK, w: .5, b: 1 }).turn([[0, 556], [10, 556], [13, 553]], 0, t, PARK);
    k.sec([...arcPts(0, y, 14.6, -20, 200, 10), ...arcPts(0, t, 15.8, 160, 380, 10)], 500, 520, { ...PARK, b: 1.2, n: 2 }).screw(15.6, 71, 510, 3.6, 'r').pin(3.6, 34, 0, 71, 510, PARK).pipe(5, 8, 503, 517, -24, 62, { ...NIT, w: .6 });
    // ghost ring and winged front blade; they come off when glass goes on
    if (!k.fit?.optic) { k.bar(20, 8, -58, -34, 0, 116, 2, NIT).prof([[-54, 118], [-51, 124], [-41, 124], [-38, 118]], 12, { ...NIT, b: 1 }).torus(7.6, 1.7, { ...NIT, seg: 24, tseg: 8, scale: [1, 1, 2], at: [0, 129, -46] }).pin(4.4, 5, 12.4, 117, -46, NIT); for (const s of [-1, 1]) k.prof([[-57, 118], [-53, 132], [-46, 135], [-39, 132], [-35, 118]], 2.6, { ...NIT, x: s * 11, b: .8, w: .4 });
    k.prof([[560, 96], [604, 96], [598, 103], [572, 104]], 13, { ...PARK, b: 2, n: 2 }).prof([[578, 102], [594, 102], [588, 128], [584, 129], [581, 127]], 3.2, { ...NIT, b: .6 }).chip(2.4, 6, .5, { ...WHITE, at: [0, 125.6, 580.6] }); for (const s of [-1, 1]) k.prof([[572, 102], [600, 102], [596, 122], [588, 131], [578, 122]], 2.4, { ...PARK, x: s * 7, b: .8, w: .5 }); }
    // stock
    k.prof([[-64, 104], [-64, 60], ...smooth([[-50, 50], [-38, 45]], 2), ...smooth([[-52, 42], [-90, 36], [-140, 14], [-200, -10], [-262, -26]], 3), [-292, -28], [-292, 88], ...smooth([[-280, 95], [-200, 98], [-120, 102]], 3)], 36, { ...FDE, b: 11, n: 4 }).prof([[-291, -31], ...smooth([[-306, -26], [-311, 20], [-311, 60], [-305, 88]], 3), [-291, 91]], 37, { ...RUB, b: 7, n: 3 }).box(37, 118, 3, { ...POLY, at: [0, 30, -291], b: .8 }); if (!k.lite) for (let i = 0; i < 6; i++) k.pin(4, 40, 0, -10 + i * 16, -301, HOLE);
    for (const s of [-1, 1]) k.pin(6.4, 1.4, s * 18, 20, -196, NIT).pin(4.2, 1.6, s * 18.2, 20, -196, HOLE).pin(1.5, 1, s * 18, 78, -262, NIT); if (!k.lite) for (const s of [-1, 1]) for (let i = 0; i < 12; i++) k.prof([[-104 - i * 9, 74], [-106.6 - i * 9, 74], [-118.6 - i * 9, 44 - i * 2.6], [-116 - i * 9, 44 - i * 2.6]], 1.5, { ...FDE, x: s * 17.7, b: .4 });
    k.bone('bolt').bar(15, 21, 28, 98, 1.6, 85.6, 3, { ...STEEL, c: 0x6b6e71 }).box(2, 3, 20, { ...HOLE, at: [9, 88, 78], b: .4 }).chip(1, .5, 60, { ...HOLE, at: [9.1, 80, 62] });
    k.bone('pump', [0, t, 330]); const F = (r, a = 0) => [...arcPts(0, t, r, 200 + a, 340 - a, 10), ...smooth([[r * .95, t + 6], [r * .86, t + 16]], 2), ...smooth([[-r * .86, t + 16], [-r * .95, t + 6]], 2)];
    k.sec(F(22), 252, 262, { ...FDE, b: 2, n: 2, holes: [circle(14, 20, 0, t)] }).sec(F(20.6), 258, 412, { ...FDE, b: .6, holes: [circle(14, 20, 0, t)] }); for (let i = 0; i < 13; i++) k.sec(F(23), 268 + i * 10.6, 274.4 + i * 10.6, { ...FDE, b: 1.6, n: 2, holes: [circle(14, 20, 0, t)] }); k.sec(F(24.4), 404, 416, { ...FDE, b: 2.4, n: 2, holes: [circle(14, 20, 0, t)] }); for (const s of [-1, 1]) k.box(2.6, 7, 140, { ...STEEL, c: 0x5b5e61, w: .7, at: [s * 14.6, 62, 190], b: .7 });
    k.bone('shell', [0, t, 68]).rod(9.6, 9.6, 50, 98, 0, t, { ...HULL, seg: 16 }).rod(10.1, 10.1, 38, 51, 0, t, { ...BRASS, seg: 16 }).rod(10.9, 10.9, 36, 38.2, 0, t, { ...BRASS, seg: 16 }).turn([[0, 100], [3, 98.4], [8.6, 98.4], [9.6, 97]], 0, t, { ...HULL, seg: 16 }).turn([[0, 35.8], [2.8, 35.8]], 0, t, { ...COPPER, seg: 10 });
  },

  // .50 bolt-action: tan chassis, black fluted barrel, bipod, variable scope
  longbow(k) {
    grip(k, { w: 31 }); trigger(k, 52, 44); guard(k, 30, 90, 48, 12, 13, CERA);
    const y = 82; k.prof([[-70, 74], [-70, 58], ...smooth([[-58, 52], [-46, 47], [-36, 44]], 3), [94, 44], [97, 26], [170, 20], ...smooth([[174, 34], [180, 48], [194, 54]], 3), [300, 56], [300, 74]], 37, { ...CERA, b: 3, n: 2 });
    for (const s of [-1, 1]) { k.prof([[106, 60], [106, 34], [160, 30], [160, 60]], 1, { ...CERA, x: s * 18.6, b: .4 }).pin(3, .9, s * 18.6, 51, 33, NIT).pin(3, .9, s * 18.6, 58, 54, NIT); for (const z of [-56, 84, 190, 286]) k.screw(s * 18.9, 64, z, 4, s < 0 ? 'l' : 'r'); k.line(.4, .5, 340, [s * 18.65, 72, 114]); }
    // round-top action with an open port
    const A = [[-19, 74], [19, 74], ...arcPts(0, y + 4, 20, -14, 62, 6), [9.4, 106], [-9.4, 106], ...arcPts(0, y + 4, 20, 118, 194, 6)], P = [[-19, 74], [19, 74], [19.4, 78], [11, 80], [11, 98], [14.6, 99.6], [9.4, 106], [-9.4, 106], ...arcPts(0, y + 4, 20, 118, 194, 6)]; k.sec(A, -78, -2, { ...PARK, b: 1.4, n: 2 }).sec(P, -2, 96, { ...PARK, b: .3 }).sec(A, 96, 232, { ...PARK, b: 1.2, n: 2 }).chip(1, 18, 98, { ...HOLE, at: [10, 89, 47] }); k.rail(-74, 228, 106);
    selector(k, 18, 62, -18, 0); k.text('CAL .50', -18.75, 60, 168, 3).text('NO 00731', -18.75, 55, 168, 2.4);
    // long slotted forend
    handguard(k, 300, 470, y, 21, CERA, { side: 3, pitch: 42, vents: 5 }); k.prof([[228, 103], [228, 58], [302, 58], [302, 103]], 40, { ...CERA, b: 5, n: 2 }).rail(372, 466, 109);
    const flute = Array.from({ length: 48 }, (_, i) => { const q = i % 8, r = 14.4 - [0, 0, .9, 1.9, 2.3, 1.9, .9, 0][q], a = i / 48 * Math.PI * 2; return [Math.cos(a) * r, y + Math.sin(a) * r]; });
    k.rod(18, 15.6, 226, 500, 0, y, HEAT).sec(flute, 500, 800, { ...HEAT, b: .3, soft: .6 }).rod(14.2, 14.2, 798, 868, 0, y, HEAT);
    // two-chamber brake, open at the sides
    k.rod(16.4, 16.4, 860, 880, 0, y, { ...PARK, w: .5 }); for (const [z, w, l] of [[878, 44, 9], [912, 50, 9], [946, 46, 10]]) k.bar(w, 36, z, z + l, 0, y, 9, { ...PARK, w: .55, holes: [circle(8.4, 16, 0, y)] }); for (const s of [-1, 1]) k.bar(24, 6, 880, 954, 0, y + s * 15, 2.4, PARK).prof([[884, y - 14], [884, y + 14], [890, y + 14], [890, y - 14]], 3, { ...PARK, x: s * 12, b: .8 }); k.turn([[0, 883], [8.6, 883]], 0, y, { ...HOLE, seg: 16 });
    // folded bipod
    k.bar(40, 13, 428, 456, 0, 54, 4, { ...ANO, w: .45 }).pin(6, 52, 0, 50, 442, NIT); for (const s of [-1, 1]) { k.rod(7.4, 7.4, 436, 560, s * 21, 46, { ...ANO, w: .4 }).rod(5.4, 5.4, 556, 636, s * 21, 46, { ...STEEL, c: 0x3b3d3f }).sec(toothed(8.6, 12, .8, s * 21, 46), 548, 562, { ...ANO, b: .8 }).rod(8.4, 6.6, 634, 660, s * 21, 46, RUB).box(5, 6, 8, { ...NIT, at: [s * 28.6, 46, 552], b: 1 }); for (let i = 0; i < 4; i++) k.rod(5.9, 5.9, 578 + i * 13, 580 + i * 13, s * 21, 46, HOLE); }
    // scope: 34 mm tube, knurled turrets, two rings
    const v = 152; k.turn([[0, -92], [18.5, -92], [21.6, -90.6], [22.4, -87], [22.4, -78]], 0, v, { ...ANO, seg: 32 }).sec(toothed(23, 28, 1, 0, v, .6), -80, -50, { ...RUB, b: 1 }).turn([[22.4, -50], [22, -46], [18.6, -34], [17, -28], [17, 118], [18, 124], [28, 160], [31.4, 172], [32, 178], [32, 236], [31, 238], [29, 238], [28.6, 206], [0, 206]], 0, v, { ...ANO, seg: 36 }).sec(toothed(18.6, 26, .8, 0, v, .6), -34, -24, { ...ANO, b: .6 });
    k.turn([[0, 209], [16, 208], [28.4, 204]], 0, v, { ...GLASS, c: 0x10201f, seg: 30 }).turn([[0, -92.4], [16.6, -92.4]], 0, v, { ...GLASS, seg: 28 }).pipe(16.8, 22.6, -96, -89, 0, v, { ...RUB, seg: 32 }).turn([[32, 222], [32.9, 223], [32.9, 230], [32, 231]], 0, v, { ...ANO, seg: 36 });
    k.bar(38, 36, 22, 66, 0, v, 8, { ...ANO, b: 3, n: 3 }).cyl(13.6, 14.4, 6, { ...ANO, seg: 28, at: [0, v + 20, 44] }).plan(toothed(13.4, 30, .8, 0, 0, .55), 15, v + 30, { ...ANO, z: 44, b: 1, n: 2, w: .4 }).cyl(9, 9, 1, { ...PARK, seg: 20, at: [0, v + 38, 44] }); for (let i = 0; i < (k.lite ? 0 : 12); i++) { const a = i / 12 * 6.283; k.chip(.4, i % 3 ? 1.4 : 2.6, .4, { ...WHITE, at: [Math.cos(a) * 14.3, v + 20.4, 44 + Math.sin(a) * 14.3], rot: [0, -a, 0] }); }
    for (const [s, l] of [[1, 17], [-1, 13]]) k.push([s * 19, v, 44], [0, s * Math.PI / 2, 0]).sec(toothed(12.6, 28, .8, 0, 0, .55), 2, l, { ...ANO, b: 1, w: .4 }).turn([[0, l + .3], [8, l + .3], [9, l]], 0, 0, { ...PARK, seg: 20 }).pop();
    for (const z of [-8, 100]) { k.pipe(16.8, 21.6, z - 10, z + 10, 0, v, { ...ANO, seg: 30 }).prof([[z - 11, 108], [z - 11, 122], [z - 10, v - 14], [z + 10, v - 14], [z + 11, 122], [z + 11, 108]], 26, { ...ANO, b: 2.4, n: 2 }); for (const s of [-1, 1]) k.box(8, 9, 20, { ...ANO, at: [s * 22.4, v, z], b: 1.6 }).screw(s * 23.4, v + 5, z - 5, 2.4, 'u').screw(s * 23.4, v + 5, z + 5, 2.4, 'u'); k.pin(4, 8, 15, 113, z, NIT).screw(19.2, 113, z, 3.4, 'r'); }
    // chassis stock with cheek rest and recoil pad
    k.prof([[-68, 78], [-68, 58], [-104, 60], [-150, 56], ...smooth([[-176, 40], [-214, 12], [-262, -12], [-300, -22]], 3), [-318, -22], [-318, 88], [-306, 92], [-68, 92]], 30, { ...CERA, b: 4, n: 3, holes: [[[-160, 66], [-190, 46], [-240, 16], [-292, -2], [-302, 4], [-302, 58], [-294, 66]]] }).bar(35, 24, -290, -140, 0, 103, 10, { ...POLY, b: 4, n: 3 }).pin(4.6, 33, 0, 82, -176, NIT).pin(4.6, 33, 0, 82, -260, NIT).prof([[-317, -26], ...smooth([[-332, -20], [-337, 20], [-337, 62], [-331, 92]], 3), [-317, 95]], 36, { ...RUB, b: 6, n: 3 }).box(33, 116, 4, { ...ANO, at: [0, 34, -319], b: 1 }).bar(14, 16, -300, -270, 0, -26, 4, POLY);
    k.bone('mag', [0, 24, 133]).prof([[102, 62], [102, -34], [106, -39], [160, -33], [164, -28], [164, 62]], 26, { ...PARK, b: 2.4, n: 2 }).prof([[101, -34], [100, -45], [168, -36], [167, -26]], 30, { ...POLY, b: 2.4, n: 2 }); for (const s of [-1, 1]) for (const z of [116, 130, 144]) k.prof([[z, 18], [z + 5, 17.6], [z + 5, -28], [z, -28.6]], 1, { ...PARK, x: s * 13.2, b: .4 }); round(k, 0, 64, 104, 58, 7.4);
    k.bone('bolt', [0, y + 7, 0]).rod(9.6, 9.6, -80, 92, 0, y + 7, { ...BRIGHT, seg: 22 }); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + .6; k.box(1.6, 3, 120, { ...HOLE, c: 0x3a3c3e, at: [Math.cos(a) * 9.2, y + 7 + Math.sin(a) * 9.2, 20], rot: [0, 0, a], b: .3 }); } k.box(18, 8, 13, { ...STEEL, at: [16, y + 6, -40], b: 2 }).tube([[20, y + 6, -40], [34, y - 1, -43], [46, y - 11, -48]], 4.4, { ...NIT, w: .5, seg: 12 }).push([46, y - 11, -48], [0, .5, 0]).lathe([[0, -6], [6, -6], [8.6, -2], [10.4, 8], [10, 18], [6, 23], [0, 23]], { ...NIT, w: .5, seg: 20, rot: [0, 0, -2.2] }).pop().rod(12, 13, -104, -78, 0, y + 7, { ...PARK, seg: 22 }).turn([[0, -108], [5, -108], [6, -104], [0, -104]], 0, y + 7, STEEL);
  },

  // Belt-fed machine gun: stamped receiver, side-fed from a slung box, carry handle, folded bipod
  hailstorm(k) {
    const y = 90; grip(k, { w: 30 }); trigger(k, 52, 44); guard(k, 30, 92, 48, 12, 13, PARK);
    k.prof([[-60, 58], [-60, 48], [-38, 44], [94, 44], [98, 58]], 25, { ...PARK, b: 2, n: 2 }).sec([[-25, 54], [25, 54], [27, 57], [27, 102], [25, 106], [-25, 106], [-27, 102], [-27, 57]], -84, 220, { ...PARK, b: 1.4, n: 2 });
    for (const s of [-1, 1]) { k.prof([[-70, 98], [-70, 84], [30, 84], [36, 90], [36, 98]], .9, { ...PARK, x: s * 27.2, b: .4 }).prof([[-60, 74], [-60, 64], [200, 64], [200, 74]], 1.2, { ...PARK, x: s * 27.2, b: .5 }); for (const z of [-74, -30, 14, 58, 206]) k.pin(2.7, 1, s * 27.4, 60, z, { ...PARK, w: .5 }); for (const z of [-74, 206]) k.pin(2.7, 1, s * 27.4, 96, z, { ...PARK, w: .5 }); k.pin(4.4, 1.4, s * 13, 52, -46, { ...NIT, w: .5 }).pin(4.4, 1.4, s * 27.6, 70, 214, { ...NIT, w: .5 }); }
    selector(k, 12.6, 53, 2); k.text('CAL 6.0 LINKED', -27.75, 68, 190, 2.8).text('SN 11906', -27.75, 86.4, 10, 2.4);
    k.box(2, 9, 116, { ...HOLE, at: [27.1, 80, 128], b: .2 }).box(1.4, 26, 50, { ...HOLE, at: [27.2, 90, 146], b: .3 }).prof([[118, 78], [172, 78], [168, 66], [122, 66]], 8, { ...PARK, x: 29, b: 1.6 }); // handle track, ejection port and chute
    k.rail(-78, 22, 106); k.bar(46, 5, 34, 216, 0, 107, 1.5, { ...STEEL, c: 0x55585b }).box(30, 3, 84, { ...HOLE, at: [-6, 109.4, 140], b: .3 }); for (const z of [108, 128, 148, 168]) k.box(38, 2, 3, { ...STEEL, at: [-4, 110.2, z], b: .5 });
    k.prof([[100, 112], [100, 98], [180, 98], [180, 112]], 16, { ...PARK, x: -33, b: 1.6, n: 2 }).box(18, 2, 74, { ...STEEL, c: 0x5b5e61, w: .7, at: [-34, 112, 140], b: .6 }); // feed lip
    // barrel group
    k.pipe(12, 19, 216, 240, 0, y, { ...PARK, w: .4, seg: 26 }).rod(12.4, 11.6, 236, 470, 0, y, { ...HEAT, seg: 22 }).rod(10.4, 9.6, 468, 618, 0, y, { ...HEAT, seg: 20 }).rod(8.6, 8.6, 218, 470, 0, 64, PARK).bar(27, 46, 462, 492, 0, 78, 7, { ...PARK, w: .4, n: 3 }).sec(toothed(8, 8, 1.4, 0, 64), 490, 502, { ...NIT, b: .8 });
    const S = (r0, r1, a, b) => [...arcPts(0, y, r1, a, b, 8), ...arcPts(0, y, r0, b, a, 8)]; for (let i = 0; i < 10; i++) k.sec(S(17.4, 19.2, 14, 166), 244 + i * 21.4, 254 + i * 21.4, { ...PARK, b: .4 }); for (const a of [20, 55, 90, 125, 160]) k.sec(S(17.4, 19.3, a - 8, a + 8), 244, 447, { ...PARK, b: .3 });
    k.pipe(10, 13, 616, 624, 0, y, PARK); flider(k, 0, y, 618, 12.6, 54, 4);
    k.prof([[540, 98], [562, 98], [560, 104], [556, 122], [548, 122], [543, 104]], 13, { ...PARK, b: 1.6, n: 2, holes: [] }).box(3, 12, 4, { ...NIT, at: [0, 127, 552], b: .6 }); for (const s of [-1, 1]) k.prof([[543, 118], [561, 118], [558, 134], [550, 137], [545, 132]], 2, { ...PARK, x: s * 7, b: .6, w: .5 });
    // tan handguard
    k.sec([[-17, 48], [17, 48], [24, 55], [25, 76], [20, 82], [-20, 82], [-25, 76], [-24, 55]], 226, 424, { ...FDE, b: 3, n: 3 }); for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) k.prof(slot(244 + i * 28, 262 + i * 28, 62, 69, 4), 2, { ...HOLE, x: s * 24.4, b: .2 }); if (!k.lite) for (let i = 0; i < 4; i++) k.bar(1.6, 1.8, 236, 414, s * 23.4, 52 + i * 1.6, .7, FDE); } k.box(27, 6, 180, { ...FDE, at: [0, 46.6, 322], b: 2 });
for (const z of [262, 330, 398]) k.screw(-8, 43.8, z, 3, 'd').screw(8, 43.8, z, 3, 'd');
    // carry handle folded to the left, bipod along the barrel
    k.box(20, 14, 26, { ...PARK, at: [-14, 108, 254], b: 3 }).tube([[-18, 112, 254], [-30, 120, 262], [-34, 122, 288]], 4.4, { ...STEEL, c: 0x3b3d3f, seg: 10 }).push([-34, 122, 0], [0, 0, 0]).rod(9.6, 9.6, 284, 384, 0, 0, { ...POLY, seg: 18 }).pop(); for (let i = 0; i < (k.lite ? 0 : 9); i++) k.torus(9.7, .8, { ...POLY, seg: 18, tseg: 5, at: [-34, 122, 292 + i * 10.6] });
    k.bar(44, 12, 472, 490, 0, 50, 4, PARK).pin(5, 50, 0, 50, 481, NIT); for (const s of [-1, 1]) k.rod(6.6, 6.2, 478, 590, s * 21, 50, { ...PARK, w: .4 }).rod(4.8, 4.8, 586, 652, s * 21, 50, STEEL).bar(18, 9, 650, 664, s * 21, 50, 3, { ...PARK, w: .5 });
    // stock
    k.prof([[-82, 104], [-82, 58], [-110, 56], ...smooth([[-140, 48], [-190, 22], [-240, 0], [-284, -12]], 3), [-300, -12], [-300, 96], [-286, 104]], 34, { ...POLY, b: 8, n: 3, holes: [[[-146, 66], [-200, 40], [-262, 12], [-280, 16], [-280, 64], [-268, 72], [-156, 72]]] }).prof([[-299, -16], ...smooth([[-311, -12], [-315, 24], [-315, 66], [-310, 98]], 3), [-299, 101]], 37, { ...RUB, b: 6, n: 3 }).bar(38, 50, -92, -80, 0, 80, 6, { ...PARK, w: .4 }).pipe(5, 8, -132, -118, -22, 84, { ...NIT, w: .6 });
    dot(k, 113, -26, 38, { w: 39, h: 35, l: 52 });
    k.bone('bolt').box(9, 7, 13, { ...NIT, at: [31, 80, 176], b: 1.4 }).push([34, 80, 176], [0, Math.PI / 2, 0]).sec(toothed(6, 12, .7, 0, 0, .6), 0, 24, { ...NIT, w: .7, b: .9 }).pop();
    k.bone('cover', [0, 108, 212]).sec([[-27, 109], [27, 109], [27, 116], [20, 123], [-20, 123], [-27, 116]], 36, 210, { ...PARK, b: 1.6, n: 2 }).sec([[-13, 121], [13, 121], [10, 126], [-10, 126]], 58, 200, { ...PARK, b: 1 }).box(40, 9, 12, { ...NIT, at: [0, 114, 34], b: 2, w: .6 }).pin(4, 58, 0, 109, 211, NIT); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.bar(3, 3, 66 + i * 44, 100 + i * 44, s * 17, 121.4, 1, PARK);
    // its underside, for whoever reloads: pressed lips and ribs, the feed slide with its two pawls, the lever that drives it
    for (const s of [-1, 1]) k.box(2.4, 7, 168, { ...PARK, at: [s * 25, 106.4, 122], b: .8, w: .5 }).box(9, 4, 17, { ...NIT, at: [s * 9.5, 104.6, 124], rot: [s * .08, 0, 0], b: 1.2, w: .7 }).cyl(2.2, 2.2, 3, { ...STEEL, seg: 12, at: [s * 9.5, 102.6, 118] });
    const ZINC = { c: 0x6f7478, m: .3, r: .55, w: .25 }; k.box(46, 2.6, 172, { ...ZINC, c: 0x54585c, at: [0, 108.4, 122], b: .8 }).box(31, 3.4, 26, { ...ZINC, c: 0x8b9094, at: [0, 106.4, 124], b: 1 }).box(5.5, 3, 112, { ...ZINC, c: 0x9a9ea1, at: [4, 105.4, 92], rot: [0, .1, 0], b: 1 }).cyl(5, 5, 4, { ...NIT, seg: 18, at: [0, 105.2, 186] }).cyl(2.2, 2.2, 5, { ...STEEL, seg: 12, at: [0, 104.6, 186] });
    for (const z of [58, 74, 150, 166, 200]) k.box(45, 2.4, 3.4, { ...ZINC, at: [0, 106.8, z], b: .7 });
    k.bone('mag', [0, -20, 158]).bar(94, 92, 102, 214, -14, -16, 9, { ...FDE, b: 4, n: 3 }).bar(98, 12, 98, 218, -14, 28, 5, { ...POLY, b: 2.4, n: 2 }).bar(97, 8, 99, 217, -14, -58, 4, { ...FDE, b: 2 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.prof([[118 + i * 23, 14], [128 + i * 23, 14], [128 + i * 23, -48], [118 + i * 23, -48]], 1.8, { ...FDE, x: -14 + s * 47.4, b: .7 }); for (let i = 0; i < 4; i++) k.box(9, 58, 1.8, { ...FDE, at: [-46 + i * 21, -18, 101.6], b: .7 }); k.box(16, 18, 5, { ...NIT, at: [-14, 24, 97.4], b: 1.4 }).text('200', -62.5, -36, 190, 9, 'l', { c: 0x2c2820 }).text('6.0 LINKED', -62.5, -44, 190, 3.4, 'l', { c: 0x2c2820 }).box(26, 8, 60, { ...POLY, at: [-40, 36, 150], b: 2 });
    // the visible run of belt: up out of the box, over the lip, into the tray
    k.bone('belt', [-40, 80, 150], 'mag'); const path = smooth([[-46, 34], [-52, 50], [-54, 68], [-52, 86], [-46, 102], [-35, 112], [-22, 115], [-8, 115]], 8), run = []; let d = 0, next = 0; for (let i = 1; i < path.length; i++) { const [ax, ay] = path[i - 1], [bx, by] = path[i], l = Math.hypot(bx - ax, by - ay); for (; next <= d + l; next += 10.5) { const t = (next - d) / l; run.push([ax + (bx - ax) * t, ay + (by - ay) * t]); } d += l; } // one round every 10.5 mm, shoulder to shoulder, however the belt bends
    const LINK = { ...STEEL, c: 0x34363a, r: .42 }; run.forEach(([x, y], i) => { round(k, x, y, 112, 58, 4.9).pipe(4.8, 5.9, 121, 128, x, y, { ...LINK, seg: 12 }).pipe(4.8, 5.9, 134, 141, x, y, { ...LINK, seg: 12 }); const q = run[i + 1]; if (q) { const a = Math.atan2(q[1] - y, q[0] - x), mx = (x + q[0]) / 2, my = (y + q[1]) / 2; k.box(9.4, 1.1, 17, { ...LINK, at: [mx - Math.sin(a) * 4.7, my + Math.cos(a) * 4.7, 131], rot: [0, 0, a], b: .4 }).box(6, 1, 6, { ...LINK, at: [mx + Math.sin(a) * 4.4, my - Math.cos(a) * 4.4, 131], rot: [0, 0, a], b: .3 }); } });
  },

  // Reusable shoulder launcher: composite tube, venturi, optic on the left, rocket loaded from the front
  anvil(k) {
    const y = 112, T = { c: 0x2b2c29, r: .6, w: .1 }; grip(k, { w: 30 }); trigger(k, 52, 44); guard(k, 30, 92, 50, 12, 13, POLY);
    k.prof([[-40, 66], [-40, 50], [96, 48], [104, 66]], 30, { ...POLY, b: 3, n: 2 }).bar(24, 12, -80, 240, 0, 63, 3, ANO); selector(k, 15, 57, 2);
    k.pipe(43, 48.6, -330, 440, 0, y, { ...T, seg: 40 }); for (let i = 0; i < 26; i++) k.lite && i % 2 || k.turn([[48.4, 118 + i * 9], [49.8, 119 + i * 9], [49.8, 124 + i * 9], [48.4, 125 + i * 9]], 0, y, { ...CERA, r: .64, m: 0, w: 0, seg: 36 });
    for (const [z, l] of [[-324, 14], [-96, 22], [66, 22], [352, 14]]) k.turn([[48.4, z], [52, z + 1.4], [52, z + l - 1.4], [48.4, z + l]], 0, y, { ...ANO, seg: 40 }).box(16, 9, l - 3, { ...ANO, at: [0, y - 54, z + l / 2], b: 2 }).screw(-8.6, y - 54, z + l / 2, 3.2, 'l').screw(8.6, y - 54, z + l / 2, 3.2, 'r');
    k.turn([[43, 432], [51, 434], [57, 440], [59.6, 448], [59.6, 468], [57, 472], [50, 472], [43, 452]], 0, y, { ...RUB, seg: 40 }).turn([[44, -318], [48.6, -326], [50, -338], [56, -362], [68, -412], [70.6, -428], [70.6, -434], [67.4, -434], [64, -420], [50, -356], [30, -344], [0, -342]], 0, y, { ...PARK, w: .4, seg: 40 }).turn([[70.6, -426], [72.6, -428], [72.6, -434], [70.6, -436]], 0, y, { ...PARK, w: .6, seg: 40 });
    k.text('ARMED', -49.1, y + 2, 344, 4.4).text('LOT 0418', -49.1, y - 5, 344, 3).chip(.4, 2.4, 52, { ...WHITE, c: 0x8f8a78, at: [-48.9, y + 12, 320] });
    // shoulder rest, front grip, sling and handle
    k.prof([[-258, 66], ...smooth([[-252, 46], [-236, 36], [-214, 38], [-190, 46], [-164, 40], [-150, 46], [-146, 66]], 3)], 58, { ...RUB, b: 11, n: 4 }).box(30, 14, 64, { ...POLY, at: [0, 57, 222], b: 3 });
    k.prof([...smooth([[241, 54], [238, 34], [235, 10], [236, -16], [236, -44]], 3), ...smooth([[206, -44], [207, -16], [206, 10], [205, 34], [203, 54]], 3)], 27, { ...POLY, b: 11, n: 4 }).prof([[237, -42], [237, -51], [205, -51], [205, -42]], 27.8, { ...POLY, b: 3, n: 2 }); if (!k.lite) for (let i = 0; i < 9; i++) k.bar(28.4, 2, 208, 234, 0, 22 - i * 6.6, .9, POLY);
    k.tube([[0, y + 50, -88], [0, y + 70, -76], [0, y + 74, -40], [0, y + 74, 34], [0, y + 70, 66], [0, y + 50, 78]], 6.4, { ...POLY, seg: 12, steps: 26 }); for (const z of [-318, 358]) k.pipe(6, 9, z - 5, z + 5, -52, y - 24, { ...NIT, w: .6 });
    // optic on a side bracket
    const c = 164, X = -88; k.prof([[-24, y + 6], [-24, y + 26], [44, y + 26], [44, y + 6]], 16, { ...ANO, x: -53, b: 2, n: 2 }).box(40, 10, 60, { ...ANO, at: [-70, y + 28, 10], b: 3 }).sec(rrect(57, 50, 11, X, c, 5), -14, 74, { ...ANO, b: 3, n: 3, holes: [rrect(43, 35, 5, X, c, 5)] }).sec(rrect(60, 53, 12, X, c, 5), 58, 72, { ...ANO, b: 1.6, n: 2, holes: [rrect(43, 35, 5, X, c, 5)] }).sec(rrect(55, 47, 12, X, c, 5), -40, -10, { ...RUB, b: 4, n: 3, holes: [rrect(42, 34, 6, X, c, 5)] }).sec(rrect(43.6, 35.6, 5, X, c, 5), -8, 66, { ...HOLE, c: 0x0a0a0b, b: .2, holes: [rrect(42.4, 34.4, 4.6, X, c, 5)] });
    k.cyl(10, 10.6, 5, { ...ANO, seg: 24, at: [X, c + 27, 26] }).plan(toothed(9.6, 24, .7, 0, 0, .55), 9, c + 33, { ...ANO, x: X, z: 26, b: .8, w: .4 }).push([X - 28.5, c, 26], [0, -Math.PI / 2, 0]).sec(toothed(9.6, 24, .7, 0, 0, .55), 0, 11, { ...ANO, b: .8, w: .4 }).pop().bar(3, 12, 36, 58, X - 29, c, 1.4, RUB); for (const z of [-2, 50]) k.screw(X - 28.7, c + 17, z, 2.8, 'l').screw(X - 28.7, c - 17, z, 2.8, 'l');
    k.bone('rocket', [0, y, 300]).turn([[0, 120], [33, 120], [37, 124], [37, 398], [40, 408], [41, 412], [41, 452], [39, 474], [32, 508], [21, 538], [10, 556], [7, 560], [0, 560]], 0, y, { ...OD, seg: 32 }).turn([[41, 424], [41.5, 424.6], [41.5, 431], [41, 431.6]], 0, y, { c: 0x8f7a2c, r: .6, w: 0, seg: 32 }).turn([[7, 559], [8.4, 560.6], [8.4, 566], [5, 574], [0, 576]], 0, y, { ...STEEL, seg: 18 }).turn([[0, 119], [22, 119], [27, 98], [21, 98], [0, 112]], 0, y, { ...PARK, seg: 20 }).turn([[37, 250], [38, 251], [38, 262], [37, 263]], 0, y, { ...PARK, seg: 28 }).text('HE', -41.4, y - 4, 448, 7, 'l', { c: 0x8f7a2c });
  },

  // Field mortar carried like a gun: a 60 mm tube over a trigger box, a spade foot folded back, a level on the side. The bomb goes in at the front.
  stork(k) {
    const y = 96, T = { c: 0x4d5140, r: .58, w: .3, m: .1 }; grip(k, { w: 30 }); trigger(k, 52, 44); guard(k, 30, 92, 50, 12, 13, POLY);
    k.prof([[-56, 66], [-50, 50], [96, 48], [104, 64], [104, 70], [-56, 70]], 32, { ...POLY, b: 3, n: 2 }).bar(26, 12, -70, 262, 0, 62, 3, ANO); selector(k, 16, 57, 2);
    k.pipe(30.5, 35, -60, 450, 0, y, { ...T, seg: 40 }).turn([[30.5, 440], [36, 441], [39, 446], [40, 452], [38, 456], [30.5, 450]], 0, y, { ...PARK, w: .5, seg: 40 }).turn([[0, -92], [18, -92], [26, -86], [35, -74], [37, -66], [37, -46], [35, -44]], 0, y, { ...PARK, w: .5, seg: 36 }); for (const [z, l] of [[-20, 16], [120, 20], [330, 16]]) k.turn([[35, z], [38.6, z + 1.4], [38.6, z + l - 1.4], [35, z + l]], 0, y, { ...ANO, seg: 40 });
    for (let i = 0; i < 12; i++) k.lite && i % 2 || k.turn([[35, 160 + i * 13], [36.6, 161 + i * 13], [36.6, 168 + i * 13], [35, 169 + i * 13]], 0, y, { c: 0x23241f, r: .8, w: 0, seg: 32 });
    k.push([0, y - 6, -92], [.5, 0, 0]).sec(toothed(42, 5, 8, 0, 0, .6), -10, -3, { ...PARK, w: .6, b: 1.6 }).pin(6, 30, 0, 0, 2, NIT); for (const s of [-1, 0, 1]) k.box(5, 26, 12, { ...PARK, w: .6, at: [s * 20, 0, -14], b: 1.4 }); k.pop();
    k.prof([...smooth([[241, 54], [238, 34], [235, 10], [236, -16], [236, -44]], 3), ...smooth([[206, -44], [207, -16], [206, 10], [205, 34], [203, 54]], 3)], 27, { ...POLY, b: 11, n: 4 }).prof([[237, -42], [237, -51], [205, -51], [205, -42]], 27.8, { ...POLY, b: 3, n: 2 }); if (!k.lite) for (let i = 0; i < 9; i++) k.bar(28.4, 2, 208, 234, 0, 22 - i * 6.6, .9, POLY);
    // range arc and level, where the eye finds them
    k.push([-40, y + 6, 40]).box(6, 44, 44, { ...ANO, b: 2 }).prof(arcPts(0, 0, 30, 10, 170, 14).concat([[-28, -2], [28, -2]]), 3, { ...ANO, x: -4, b: .8 }); for (let i = 0; i <= 8; i++) { const a = (18 + i * 18) * Math.PI / 180; k.chip(.4, 1, i % 2 ? 4 : 7, { ...WHITE, at: [-5.8, Math.sin(a) * 24, Math.cos(a) * 24], rot: [-a, 0, 0] }); } k.rod(4, 4, -16, 16, -5, -12, { c: 0xb8f06a, r: .1, e: .35, w: 0, seg: 12 }); k.pop(); k.text('60 MM', -35.3, y + 2, 300, 5).text('MIN 28 M', -35.3, y - 6, 300, 3).chip(.4, 3, 40, { ...WHITE, c: 0xc8a63a, at: [-35.2, y + 14, 300] });
    k.tube([[-39, y, 128], [-52, y - 14, 60], [-54, y - 30, -10], [-39, y - 16, -52]], 3, { ...RUB, seg: 8 });
    k.bone('rocket', [0, y, 330]).turn([[0, 250], [11, 250], [11, 300], [14, 306], [24, 326], [29, 350], [29.6, 382], [27, 420], [18, 452], [9, 466], [0, 468]], 0, y, { ...OD, c: 0x565c3c, seg: 30 }).turn([[29.2, 372], [29.9, 373], [29.9, 379], [29.2, 380]], 0, y, { c: 0xc8a63a, r: .6, w: 0, seg: 30 }).turn([[9, 465], [10, 467], [9, 482], [4, 490], [0, 491]], 0, y, { ...STEEL, seg: 18 }); for (let i = 0; i < 6; i++) k.box(2, 17, 34, { ...PARK, at: [Math.sin(i * 1.047) * 18, y + Math.cos(i * 1.047) * 18, 268], rot: [0, 0, -i * 1.047], b: .5 }); k.bone('body');
  },

  // Guided missile on the shoulder: sealed tube with soft end caps, a big sight box hung on the left, a coolant bottle under it
  heron(k) {
    const y = 118, T = { c: 0x4a4e3c, r: .62, w: .16 }, cap = { c: 0x26282a, r: .86, w: 0 }; grip(k, { w: 30 }); trigger(k, 52, 44); guard(k, 30, 92, 50, 12, 13, POLY); k.prof([[-60, 70], [-54, 50], [96, 48], [106, 70]], 31, { ...POLY, b: 3, n: 2 }).bar(26, 12, -90, 262, 0, 64, 3, ANO); selector(k, 15.6, 57, 2);
    k.pipe(46, 52, -360, 470, 0, y, { ...T, seg: 40 }); for (const [z, l] of [[-352, 26], [-150, 18], [96, 18], [300, 18]]) k.turn([[52, z], [55.4, z + 2], [55.4, z + l - 2], [52, z + l]], 0, y, { ...ANO, seg: 40 });
    k.turn([[46, -350], [58, -356], [63, -364], [64, -412], [60, -424], [0, -424]], 0, y, { ...cap, seg: 8 }).turn([[52, 452], [60, 456], [64, 464], [64, 498], [60, 504], [50, 504], [46, 480]], 0, y, { ...cap, seg: 8 }); for (let i = 0; i < 4; i++) k.box(14, 3, 40, { ...cap, c: 0x32353a, at: [Math.sin(i * 1.571 + .785) * 62, y + Math.cos(i * 1.571 + .785) * 62, -390], rot: [0, 0, -i * 1.571 - .785], b: 1 });
    k.text('GM-4', -52.4, y + 4, 380, 8, 'l', { c: 0xb9b48c }).text('KEEP CLEAR OF REAR', -52.4, y - 10, 380, 3.6, 'l', { c: 0xb9b48c }).chip(.5, 60, 5, { ...WHITE, c: 0xc8a63a, at: [-52.2, y, 414] }).chip(.5, 60, 5, { ...WHITE, c: 0xc8a63a, at: [-52.2, y, -240] });
    k.prof([[-268, 66], ...smooth([[-262, 46], [-246, 36], [-224, 38], [-200, 46], [-174, 40], [-160, 46], [-156, 66]], 3)], 58, { ...RUB, b: 11, n: 4 }).box(30, 14, 64, { ...POLY, at: [0, 57, 222], b: 3 });
    k.prof([...smooth([[241, 54], [238, 34], [235, 10], [236, -16], [236, -44]], 3), ...smooth([[206, -44], [207, -16], [206, 10], [205, 34], [203, 54]], 3)], 27, { ...POLY, b: 11, n: 4 }).prof([[237, -42], [237, -51], [205, -51], [205, -42]], 27.8, { ...POLY, b: 3, n: 2 }); if (!k.lite) for (let i = 0; i < 9; i++) k.bar(28.4, 2, 208, 234, 0, 22 - i * 6.6, .9, POLY);
    k.rod(17, 17, 118, 196, -32, 62, { ...ANO, seg: 22 }).turn([[17, 196], [15, 204], [6, 208], [0, 208]], -32, 62, { ...ANO, seg: 22 });
    // sight box: window in front, hooded screen behind
    const X = -96, c = 168; k.box(26, 34, 70, { ...ANO, at: [-60, y + 22, 6], b: 3 }).sec(rrect(84, 70, 12, X, c, 5), -26, 76, { ...POLY, r: .58, b: 5, n: 3, holes: [rrect(60, 46, 6, X, c, 5)] }).sec(rrect(76, 62, 10, X, c, 5), -62, -24, { ...RUB, r: .58, b: 4, n: 3, holes: [rrect(60, 46, 6, X, c, 5)] }).sec(rrect(60.8, 46.8, 6, X, c, 5), -24, 72, { ...HOLE, c: 0x0a0a0b, b: .2, holes: [rrect(59.4, 45.4, 5.6, X, c, 5)] }).box(40, 14, 60, { ...POLY, at: [X, c + 38, 26], b: 3 }).pipe(12, 17, 60, 82, X - 24, c - 44, { ...ANO, seg: 24 }).turn([[0, 76], [12.4, 77]], X - 24, c - 44, { ...GLASS, seg: 20 }).box(50, 22, 50, { ...POLY, at: [X - 6, c - 44, 38], b: 4 });
    for (let i = 0; i < 3; i++) k.push([X - 42, c + 12 - i * 13, 20], [0, -Math.PI / 2, 0]).sec(toothed(5, 12, .5), 0, 5, { ...RUB, c: i ? 0x2c2c2e : 0x7a2a1c, b: .6 }).pop(); for (const z of [-14, 64]) k.screw(X - 42.4, c + 28, z, 2.8, 'l').screw(X - 42.4, c - 28, z, 2.8, 'l');
    k.bone('rocket', [0, y, 300]).turn([[0, 120], [36, 120], [41, 126], [41, 440], [38, 478], [28, 512], [16, 530], [0, 534]], 0, y, { ...T, c: 0x5b6048, seg: 32 }).turn([[41, 400], [41.6, 401], [41.6, 409], [41, 410]], 0, y, { c: 0xc8a63a, r: .6, w: 0, seg: 32 }).turn([[16, 529], [13, 535], [7, 539], [0, 540]], 0, y, { ...GLASS, c: 0x3a1410, seg: 20 }); for (let i = 0; i < 4; i++) k.box(2, 9, 60, { ...PARK, at: [Math.sin(i * 1.571 + .785) * 43, y + Math.cos(i * 1.571 + .785) * 43, 200], rot: [0, 0, -i * 1.571 - .785], b: .4 }); k.bone('body');
  },

  // Handheld survey projector: rugged black housing, tan side grips, twin lenses under a fold-out plate
  tool(k) {
    grip(k, { w: 28.6 }); trigger(k, 52, 44); guard(k, 30, 88, 48, 12, 12, POLY);
    k.prof([[-54, 94], [-58, 70], [-42, 49], [100, 46], [120, 54], [126, 80], [114, 98], [-24, 102]], 50, { ...POLY, b: 8, n: 3 }); for (const s of [-1, 1]) { k.prof([[-30, 88], [-36, 66], [-24, 56], [92, 54], [108, 64], [104, 86]], 3, { ...FDE, x: s * 25, b: 1.4, n: 2 }); if (!k.lite) for (let i = 0; i < 9; i++) k.prof([[-10 + i * 10, 82], [-7 + i * 10, 82], [-9.4 + i * 10, 62], [-12.4 + i * 10, 62]], 1.4, { ...FDE, x: s * 26.6, b: .5 }); for (const p of [[-22, 80], [92, 80], [90, 60], [-18, 62]]) k.screw(s * 26.6, p[1], p[0], 2.8, s < 0 ? 'l' : 'r'); }
    k.push([0, 96, -44], [-.62, 0, 0]).box(46, 7, 40, { ...POLY, b: 2 }).box(38, 1.4, 28, { ...GLASS, c: 0x0d1416, at: [0, 3.6, 2], b: .4 }); for (let i = 0; i < 3; i++) k.cyl(3, 3, 1.6, { ...RUB, c: 0x2c2c2e, seg: 14, at: [-11 + i * 11, 4, -16] }); k.pop();
    // front optics and the projector plate
    k.bar(46, 34, 112, 134, 0, 74, 9, { ...ANO, b: 2.4, n: 2 }); for (const s of [-1, 1]) k.pipe(8, 11.4, 130, 140, s * 11.6, 74, { ...ANO, w: .4, seg: 24 }).turn([[0, 134], [8.2, 135]], s * 11.6, 74, { ...GLASS, seg: 22 });
    for (const s of [-1, 1]) k.prof([[96, 92], [104, 100], [128, 113], [134, 113], [134, 108], [112, 92]], 5, { ...ANO, x: s * 21, b: 1.4, n: 2, w: .4 }); k.turn([[0, 0], [31, 0], [33.4, 2], [33.4, 7], [31, 9], [24, 9], [22, 6.4], [0, 6.4]], 0, 0, { ...ANO, w: .4, seg: 32, at: [0, 112, 150], rot: [0, 0, 0] }).turn([[0, 0], [21.6, 0]], 0, 0, { ...GLASS, seg: 28, at: [0, 118.8, 150], rot: [0, 0, 0] }).pin(3.6, 48, 0, 104, 108, NIT);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.screw(Math.sin(a) * 27.6, 121, 150 + Math.cos(a) * 27.6, 1.8, 'u'); } k.tube([[16, 58, 118], [22, 62, 140], [16, 84, 156], [8, 108, 152]], 2.6, { ...RUB, seg: 8 }).cyl(4.6, 5.4, 9, { ...POLY, seg: 14, at: [18, 105, 26] }).text('MK 3', -26.9, 66, -12, 3);
  },

  // Left-hand props, gripped at the origin
  grenade(k) {
    k.turn([[0, -33], [12, -32.4], [21, -27], [26.4, -17], [28.4, -4], [27, 10], [22, 21], [14, 28], [10, 30], [0, 30]], 0, 0, { ...OD, seg: 28, rot: [0, 0, 0] }).turn([[28.2, -7], [28.8, -6], [28.8, -4], [28.2, -3]], 0, 0, { ...OD, c: 0x8f7a2c, seg: 28, rot: [0, 0, 0] }).cyl(8, 10, 10, { ...PARK, seg: 18, at: [0, 34, 0] }).box(15, 9, 17, { ...PARK, at: [0, 42, 0], b: 2 });
    k.prof([...smooth([[-6, 48], [8, 48], [20, 42], [28, 28], [31, 8], [30, -14]], 3), ...smooth([[27, -14], [28, 8], [25, 26], [18, 37], [8, 43], [-6, 44]], 3)], 11, { ...PARK, w: .4, b: .6, rot: [0, Math.PI / 2, 0], at: [0, 0, 0] }).torus(10, 1.1, { ...STEEL, seg: 22, tseg: 6, at: [-17, 40, 0], rot: [0, .3, 0] }).pin(1.4, 26, -2, 43, 0, STEEL).text('FRAG', -28.6, -16, 6, 3, 'l', { c: 0x8f7a2c });
  },
  pick(k) { // field hatchet: polymer handle, blackened head with a ground edge
    k.prof([...smooth([[-9, -96], [-8, -50], [-10, -10], [-7, 40], [-7, 110], [-9, 190]], 4), ...smooth([[9, 190], [8, 110], [8, 40], [10, -10], [8, -50], [13, -96]], 4)], 17, { ...FDE, b: 6, n: 3 }).prof([...smooth([[-10, -94], [-9.4, -50], [-11, 24]], 3), ...smooth([[11, 24], [9.4, -50], [13, -94]], 3)], 19.4, { ...POLY, b: 6, n: 3 }); if (!k.lite) for (let i = 0; i < 12; i++) k.bar(20.6, 2, -8, 9, 0, -84 + i * 8.6, .9, POLY);
    k.prof([[-46, 176], [-46, 198], [-12, 204], [16, 204], ...smooth([[44, 206], [66, 214], [74, 218]], 3), ...smooth([[79, 190], [78, 164], [70, 136]], 3), ...smooth([[62, 146], [40, 164], [14, 172]], 3), [-12, 174]], 14, { ...PARK, w: .5, b: 4, n: 2 }).prof([...smooth([[70, 216], [80, 192], [79, 164], [70, 138]], 4), ...smooth([[64, 144], [70, 164], [70, 192], [62, 211]], 4)], 6, { ...BRIGHT, b: 2.8 }).pin(3, 19, 0, 188, -2, NIT);
  },
};

// Fitted parts. Each is drawn into the gun it is mounted on, so it moves, wears and shades with it.
const MOUNT = { // where things go: under = [y, z] below the handguard for a grip, side = [x, y, z] for a laser, rail = [y, z] on top
  sidekick: { rail: [79.5, -12], small: true }, wasp: { under: [52, 214], side: [26, 78, 222], rail: [112, 58] }, kestrel: { under: [51, 292], side: [27, 78, 318], rail: [112, 58] },
  brute: { rail: [98, 26] }, longbow: {}, hailstorm: { side: [-27, 68, 380], rail: [113, -26], lift: 15 },
};
export const PAINTS = { sand: [0x9a8258, 0x7d6845], olive: [0x4b5338, 0x343a2b], winter: [0xc9ccc8, 0x8e9698], slate: [0x4c5a66, 0x2f3940], rust: [0xb0532a, 0x2b2624] };
const COATED = { [ANO.c]: 0, [PARK.c]: 0, [CERA.c]: 0, [FDE.c]: 1, [POLY.c]: 1 };
const parts = {
  supp(k, id) { const [x, y, z] = GUNS[id].muzzle, r = id === 'longbow' ? 24 : id === 'sidekick' ? 16.5 : 20.5, l = SUPP[id], a = z - (id === 'sidekick' ? 2 : 34); k.turn([[r - 7, a], [r - 1.4, a], [r, a + 2], [r, a + l - 5], [r - 3, a + l], [8, a + l], [7, a + l - 3], [0, a + l - 4]], x, y, { ...PARK, w: .34, seg: 32 }).turn([[r, a + 9], [r + 1.1, a + 10], [r + 1.1, a + 30], [r, a + 31]], x, y, { ...NIT, w: .5, seg: 32 }); for (let i = 0; i < (k.lite ? 0 : 9); i++) k.box(1.6, 2, 17, { ...HOLE, at: [x + Math.cos(i * .698) * (r + .9), y + Math.sin(i * .698) * (r + .9), a + 20], rot: [0, 0, i * .698], b: .3 }); for (const q of [.42, .62, .82]) k.turn([[r + .05, a + l * q], [r - .5, a + l * q + .7], [r - .5, a + l * q + 2.2], [r + .05, a + l * q + 2.9]], x, y, { ...HOLE, c: 0x101112, seg: 32 }); k.text('QD 7', x - r - .2, y - 3, a + l * .57, 5); },
  brake(k, id) { const [x, y, z] = GUNS[id].muzzle, r = id === 'hailstorm' ? 16 : id === 'longbow' ? 21 : 14.5, l = id === 'longbow' ? 74 : 52, a = z - 26; k.sec(rrect(r * 2, r * 1.7, r * .5, x, y, 4), a, a + l, { ...PARK, w: .5, b: 1.6, n: 2 }).turn([[0, a + l + .3], [6, a + l + .3]], x, y, { ...HOLE, seg: 18 }); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) k.box(2.4, r * 1.05, l * .16, { ...HOLE, at: [x + s * r, y, a + l * (.3 + i * .24)], rot: [0, s * .3, 0], b: .4 }); for (const q of [.36, .62]) k.box(r * .9, 2, l * .1, { ...HOLE, at: [x, y + r * .85, a + l * q], b: .3 }); },
  choke(k, id) { const [x, y, z] = GUNS[id].muzzle; k.turn([[8, z - 4], [15, z - 4], [16.5, z], [16.5, z + 30], [15, z + 38], [10.5, z + 38], [9.4, z + 30]], x, y, { ...PARK, w: .5, seg: 28 }); for (let i = 0; i < 8; i++) k.box(1.8, 3, 22, { ...HOLE, at: [x + Math.cos(i * .785) * 16.2, y + Math.sin(i * .785) * 16.2, z + 15], rot: [0, 0, i * .785], b: .3 }); },
  dot(k, id) { const [y, z] = MOUNT[id].rail; if (!MOUNT[id].small) { k.box(22, 8, 52, { ...ANO, at: [0, y, z], b: 1.6 }); dot(k, y, z, 31, { own: true }); return; }
    k.prof([[z - 24, y - 1], [z - 25, y + 6], [z + 17, y + 6], [z + 21, y - 1]], 24, { ...ANO, b: 1.4, n: 2 }).sec(rrect(28, 25, 6, 0, y + 18, 4), z + 5, z + 15, { ...ANO, b: .8, n: 2, holes: [rrect(23, 19.6, 4, 0, y + 18, 4)] }).box(20, 6, 22, { ...ANO, at: [0, y + 8, z - 9], b: 1.6 }).box(6, 2, 8, { ...GLASS, at: [0, y + 11.6, z - 5], b: .5 }); },
  x3(k, id) { // short prism scope: tube, turrets, throw-lever mount
    const [y, z] = MOUNT[id].rail, c = y + 36 + (MOUNT[id].lift ?? 0); k.prof([[z - 26, y - 4], [z - 26, y + 9], [z - 17, c - 18.2], [z + 17, c - 18.2], [z + 26, y + 9], [z + 26, y - 4]], 23, { ...ANO, b: 2, n: 2 }).pin(5, 7, 16, y + 2, z - 12, RUBBED).pin(5, 7, 16, y + 2, z + 12, RUBBED);
    k.turn([[17.6, z - 46], [22.5, z - 46], [23.5, z - 44], [23.5, z - 26], [19.5, z - 20], [19.5, z + 24], [22, z + 32], [22, z + 48], [21, z + 50], [18.4, z + 50], [18.4, z + 40], [17.6, z + 20], [17.6, z - 46]], 0, c, { ...ANO, w: .3, seg: 36 }).turn([[17.7, z - 45.5], [17, z - 45.5], [17, z + 40], [17.7, z + 40]], 0, c, { ...HOLE, seg: 48 }); for (let i = 0; i < (k.lite ? 0 : 16); i++) k.box(1.4, 1.6, 12, { ...RUB, at: [Math.cos(i * .3927) * 23.6, c + Math.sin(i * .3927) * 23.6, z - 35], rot: [0, 0, i * .3927], b: .4 });
    k.box(17, 8, 24, { ...ANO, at: [0, c + 21.6, z], b: 2 }).cyl(8, 8.6, 8, { ...ANO, w: .4, seg: 22, at: [0, c + 27, z] }).push([20, c, z], [0, Math.PI / 2, 0]).sec(toothed(8.4, 20, .8), 0, 9, { ...ANO, w: .4, b: .8 }).pop(); },
  laser(k, id) { const [x, y, z] = MOUNT[id].side, s = Math.sign(x); k.bar(17, 25, z - 38, z + 40, x + s * 8, y, 4, { ...ANO, b: 1.6 }).bar(8, 14, z - 34, z + 34, x, y, 2, ANO).pipe(4.4, 7.4, z + 38, z + 47, x + s * 8, y + 5, { ...ANO, w: .4, seg: 18 }).turn([[0, z + 44], [4.6, z + 44.4]], x + s * 8, y + 5, { c: 0x4dff7a, r: .2, e: 3, w: 0, seg: 16 }).pipe(3, 6, z + 38, z + 43, x + s * 8, y - 7, { ...ANO, seg: 16 }).pin(3.6, 2, x + s * 17.2, y + 4, z - 14, RUBBED).box(1, 5, 14, { ...RUB, at: [x + s * 16.8, y - 5, z + 8], b: .4 }).tube([[x + s * 8, y - 2, z - 38], [x + s * 4, y + 8, z - 66], [s * 15, y + 22, z - 96]], 1.8, { ...RUB, seg: 8 }); },
  grip(k, id) { // raked hand stop, out in front of the hand
    const [y, z] = MOUNT[id].under, a = z + 44; k.box(22, 7, 62, { ...POLY, at: [0, y - 3, a], b: 2 }).prof([[a - 24, y - 4], ...smooth([[a - 21, y - 14], [a - 12, y - 30], [a - 2, y - 52]], 3), ...smooth([[a + 6, y - 58], [a + 18, y - 56]], 2), ...smooth([[a + 22, y - 44], [a + 25, y - 20], [a + 28, y - 4]], 3)], 21, { ...POLY, b: 7, n: 3 }); for (let i = 0; i < (k.lite ? 0 : 6); i++) k.box(22, 1.6, 3, { ...RUB, at: [0, y - 16 - i * 6, a - 17 + i * 3.1], b: .5 }); },
  ext(k, id) { // longer body under the magazine
    const m = { sidekick: [21, 32, -58, -16, -19], wasp: [20, 34, -133, 20, 118], kestrel: [22, 62, -92, 26, 143], longbow: [30, 86, -40, 30, 133] }[id]; k.bone('mag').bar(m[0] + 1.5, m[3] > 0 ? 40 : 26, m[4] - m[1] / 2, m[4] + m[1] / 2, 0, m[2] - (m[3] > 0 ? 18 : 12), 4, { ...POLY, b: 2, n: 2 }).bar(m[0] + 4, 7, m[4] - m[1] / 2 - 2, m[4] + m[1] / 2 + 3, 0, m[2] - (m[3] > 0 ? 38 : 26), 3, { ...FDE, b: 1.6 }); k.bone('body'); },
  quick(k, id) { const m = { wasp: [-150, 118, 34], kestrel: [-118, 128, 62] }[id]; k.bone('mag').torus(17, 3.2, { ...RUB, c: 0x2a2b2c, seg: 20, tseg: 8, at: [0, m[0] - 12, m[1]], rot: [0, Math.PI / 2, 0], scale: [1.3, 1, 1] }).box(24, 9, m[2] * .7, { ...RUB, at: [0, m[0] + 3, m[1]], b: 2 }); k.bone('body'); },
};
const SUPP = { sidekick: 128, wasp: 172, kestrel: 190, longbow: 236 };
// The gun as it is fitted out: fit = {muzzle, optic, laser, grip, mag, paint} by part name.
const fitted = (k, id, fit) => { k.fit = fit; const coat = fit?.paint && PAINTS[fit.paint]; const add = k.raw = k.add; if (coat) { k.add = function (raw, o = {}) { const c = COATED[o.c]; return add.call(this, raw, c === undefined ? o : { ...o, c: coat[c], m: .05, r: .64, w: Math.max(.2, o.w ?? 0) }); }; } build[id](k); k.bone('body'); for (const s in fit ?? {}) if (s !== 'paint' && fit[s] && parts[fit[s]]) { const a = k.add; if (s === 'optic') k.add = add; parts[fit[s]](k, id); k.add = a; } return k; };
// Where the parts move the sights and the muzzle to.
export function gunData(id, fit) {
  const D = { ...GUNS[id] }; if (!fit) return D; const m = MOUNT[id] ?? {}; if (fit.muzzle) { const l = { supp: (SUPP[id] ?? 0) - (id === 'sidekick' ? 2 : 34), brake: id === 'longbow' ? 48 : 26, choke: 38 }[fit.muzzle] ?? 0; D.muzzle = [D.muzzle[0], D.muzzle[1], D.muzzle[2] + l]; }
  if (fit.optic === 'dot') { const [y, z] = m.rail, c = m.small ? y + 18 : y + 31; D.sight = [0, c, m.small ? z + 6 : z]; if (!m.small) D.eye = 235; D.lens = { at: [0, c, m.small ? z + 10 : z + 18], w: m.small ? 23 : 26, h: m.small ? 19.6 : 22.6, r: 4, kind: 0, color: 0xff2414 }; }
  if (fit.optic === 'x3') { const [y, z] = m.rail, c = y + 36 + (m.lift ?? 0); D.sight = [0, c, z]; D.eye = 128; D.lens = { at: [0, c, z + 30], w: 35, h: 35, r: 17, kind: 3, color: 0xff2414 }; }
  if (fit.laser) { const [x, y, z] = m.side; D.laser = [x + Math.sign(x) * 8, y + 5, z + 47]; } return D;
}

// Placement data, author space (mm). sight = point that must sit on the view axis when aiming; eye = distance from the eye to it.
export const GUNS = {
  sidekick: { muzzle: [0, 66, 147], eject: [14, 72, 30], sight: [0, 87.2, -36], eye: 330 },
  kestrel: { muzzle: [0, 78, 508], eject: [22, 80, 74], sight: [0, 145.6, 58], eye: 255, lens: { at: [0, 145.6, 76], w: 26, h: 22.6, r: 4.2, kind: 0, color: 0xff2414 } },
  wasp: { muzzle: [0, 78, 358], eject: [20, 80, 70], sight: [0, 145.6, 58], eye: 250, lens: { at: [0, 145.6, 76], w: 26, h: 22.6, r: 4.2, kind: 0, color: 0xff2414 } },
  knife: { muzzle: [0, 214, 9], sight: [0, 100, 0], eye: 300 },
  brute: { muzzle: [0, 86, 611], eject: [24, 86, 64], sight: [0, 129, -46], eye: 225 },
  longbow: { muzzle: [0, 82, 956], eject: [24, 92, 46], sight: [0, 152, -92], eye: 90 },
  hailstorm: { muzzle: [0, 90, 672], eject: [36, 84, 146], sight: [0, 151, -26], eye: 285, lens: { at: [0, 151, -4], w: 30, h: 25.6, r: 4.2, kind: 1, color: 0xff2414, rear: -50 } },
  stork: { muzzle: [0, 96, 452], eject: [0, 96, -90], sight: [0, 190, 60], eye: 420 },
  heron: { muzzle: [0, 118, 560], eject: [0, 118, -440], sight: [-96, 168, 0], eye: 104, lens: { at: [-96, 168, 40], w: 58, h: 44, r: 5, kind: 4, color: 0x8dffa8 } },
  anvil: { muzzle: [0, 112, 472], eject: [0, 112, -434], sight: [-88, 164, 0], eye: 290, lens: { at: [-88, 164, 60], w: 43, h: 35, r: 5, kind: 2, color: 0xff3a1c } },
  tool: { muzzle: [0, 124, 150], sight: [0, 120, 0], eye: 300 },
};
// Where a third-person body puts its hands: pistol grip, support hand, magazine.
const HOLD = { sidekick: { fore: [-8, -12, -12], mag: [0, -50, -5] }, kestrel: { fore: [0, 62, 262], mag: [0, -20, 130] }, wasp: { fore: [0, 60, 232], mag: [0, -30, 122] }, knife: { fore: [-8, -12, -12], mag: [0, 0, 0] }, brute: { fore: [0, 48, 330], mag: [0, 44, 70] }, longbow: { fore: [0, 60, 320], mag: [0, 0, 133] }, hailstorm: { fore: [0, 50, 345], mag: [-14, -10, 158] }, anvil: { fore: [0, 0, 221], mag: [0, 112, 420] }, stork: { fore: [0, 0, 221], mag: [0, 96, 420] }, heron: { fore: [0, 0, 221], mag: [0, 118, 420] }, tool: { fore: [0, 56, 90], mag: [0, 0, 0] } };

const cache = new Map(), metres = p => new THREE.Vector3(p[0], p[1], -p[2]).multiplyScalar(.001);
export function gunRig(id, fit) { return fitted(new GunKit(), id, fit); }
export function gunModel(id, { full = false } = {}) {
  const key = id + full; if (cache.has(key)) return cache.get(key);
  const k = new GunKit({ lite: !full }); (build[id] ?? build.kestrel)(k); if (k.bones.has('shell')) k.parts = k.parts.filter(p => p.bone !== 'shell');
  const g = k.merged(); cache.set(key, g); return g;
}
export function gunMuzzle(id) { return metres((GUNS[id] ?? GUNS.kestrel).muzzle); }
export function gunHold(id) { const h = HOLD[id]; return h && { grip: metres([0, 0, 0]), fore: metres(h.fore), mag: metres(h.mag) }; }
export const GUN_IDS = ['knife', 'sidekick', 'wasp', 'kestrel', 'brute', 'longbow', 'hailstorm', 'anvil', 'stork', 'heron'];
