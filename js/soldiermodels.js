// What the hostiles carry, and the measures of the skeleton that carries it: six guns, their magazines, the sapper's saw,
// the mortar and other loose props. Geometry only; soldierrig.js moves it, enemymodels.js draws it. The people themselves
// are skinned meshes from people.js, drawn by peoplerender.js.
//
// Guns are authored in GUN space: origin on the pistol grip, barrel along -Z. Everything is built twice, fine and coarse.
import * as THREE from 'three';
import { Kit } from './kit.js';

const { sin, cos, PI, max } = Math;

export const SLOTS = ['pelvis', 'spine', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'gun', 'mag', 'extra'];
export const S = Object.fromEntries(SLOTS.map((n, i) => [n, i]));
// Joint layout in metres for a 1.82 m person in boots. A look from people.js brings its own, close to these.
export const DIM = { hipX: .1, thigh: .43, shin: .41, ankle: .09, spine: .07, chest: .2, neck: .335, shX: .2, shY: .262, upper: .285, fore: .255, wristR: [.012, -.034, .082], wristL: [-.03, -.072, .066] };

let coarse = false;
const plainBox = (() => { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(36) }; })();
class Coarse extends Kit {
  box(w, h, d, o = {}) { return this.add(plainBox, { ...o, scale: [w, h, d] }); }
  cyl(a, b, h, o = {}) { return super.cyl(a, b, h, { ...o, b: 0, seg: max(5, Math.round((o.seg ?? 16) * .45)) }); }
  sphere(r, o = {}) { return super.sphere(r, { ...o, seg: max(6, Math.round((o.seg ?? 16) * .5)) }); }
  torus(r, t, o = {}) { return super.torus(r, t, { ...o, tseg: 3, seg: max(7, Math.round((o.seg ?? 20) * .4)) }); }
  tube(p, r, o = {}) { return super.tube(p, r, { ...o, seg: 3, steps: p.length }); }
  lathe(p, o = {}) { return super.lathe(p, { ...o, seg: 6 }); }
}
const kit = () => coarse ? new Coarse() : new Kit();

// ---- paint ------------------------------------------------------------------------------------------------------------
const METAL = { c: 0x4a5056, r: .4, m: 1, w: .4 }, GUN = { c: 0x17191c, r: .46, m: .7, w: .4 }, POLY = { c: 0x101113, r: .75, m: 0, w: .12 }, PLATE = { c: 0x2a2e34, r: .5, m: .35, w: .55 }, SHELL = { c: 0x23262b, r: .55, m: .05, w: .3 };
const POUCH = { c: 0x1f2226, r: .88, m: 0, w: .08 }, WEB = { c: 0x0e0f11, r: .9, m: 0, w: 0 }, RED = { c: 0x7c1209, r: .84, m: 0, w: .1 }, RUSTY = { c: 0x4a3324, r: .8, m: .3, w: .5 }, TAN = { c: 0x4c463a, r: .92, m: 0, w: 0 }, LENS = { c: 0x3a0a06, r: .1, m: .75, w: 0 }, glow = (e, c = 0xff180e) => ({ c, e, w: 0 });

// ---- guns: origin on the grip, barrel along -Z ------------------------------------------------------------------------
// hold: fore = left hand, mag = magazine well, muzzle, butt = how far the stock reaches back.
export const HOLD = {
  runner: { fore: [0, .035, -.2], mag: [0, .03, -.095], muzzle: [0, .068, -.44], butt: .23 }, rifleman: { fore: [0, .036, -.29], mag: [0, .02, -.1], muzzle: [0, .07, -.68], butt: .27 }, sapper: { fore: [0, .035, -.2], mag: [0, .03, -.095], muzzle: [0, .068, -.44], butt: .23 },
  marksman: { fore: [0, .034, -.32], mag: [0, .02, -.12], muzzle: [0, .07, -1.0], butt: .3 }, grenadier: { fore: [0, .036, -.24], mag: [0, .02, -.1], muzzle: [0, .07, -.52], butt: .25 }, heavy: { fore: [0, .05, -.3], mag: [0, -.02, -.12], muzzle: [0, .07, -.78], butt: .26 },
};
const pist = k => k.box(.032, .1, .046, { at: [0, -.018, .006], rot: [-.28, 0, 0], b: .01, ...POLY }).box(.012, .006, .07, { at: [0, -.002, -.045], ...POLY });
const bar = (k, r, z0, z1, o = GUN, y = .07) => k.cyl(r, r, z0 - z1, { at: [0, y, (z0 + z1) / 2], rot: [PI / 2, 0, 0], seg: 8, ...o });
const GUNS = {
  smg(k) { pist(k); k.box(.046, .078, .26, { at: [0, .062, -.08], b: .01, ...GUN }).box(.042, .05, .16, { at: [0, .06, -.24], b: .012, ...POLY }); bar(k, .011, -.3, -.4); bar(k, .019, -.36, -.44, POLY); k.box(.012, .012, .2, { at: [0, .085, .13], ...METAL }).box(.012, .1, .02, { at: [0, .04, .23], b: .005, ...POLY }).box(.026, .036, .05, { at: [0, .122, -.06], b: .006, ...POLY }).box(.03, .04, .04, { at: [0, .03, -.095], b: .005, ...GUN }); },
  rifle(k) { pist(k); k.box(.048, .082, .27, { at: [0, .062, -.08], b: .01, ...GUN }).box(.05, .06, .26, { at: [0, .066, -.33], b: .014, ...POLY }).box(.02, .014, .4, { at: [0, .112, -.22], ...GUN }); bar(k, .011, -.45, -.64); bar(k, .016, -.6, -.68, METAL); k.box(.034, .05, .13, { at: [0, .066, .1], b: .008, ...GUN }).box(.036, .11, .1, { at: [0, .045, .21], b: .012, ...POLY }).box(.032, .044, .09, { at: [0, .144, -.1], b: .008, ...POLY }).cyl(.014, .014, .006, { at: [0, .146, -.147], rot: [PI / 2, 0, 0], seg: 8, b: 0, ...LENS }).box(.03, .06, .05, { at: [0, .02, -.1], b: .005, ...GUN }); },
  carbine(k) { GUNS.rifle(k); },
  long(k) { pist(k); k.box(.05, .085, .34, { at: [0, .062, -.12], b: .01, ...GUN }).box(.046, .05, .3, { at: [0, .05, -.42], b: .014, ...TAN }); bar(k, .013, -.55, -.92); bar(k, .022, -.9, -1.0, METAL); k.box(.04, .06, .16, { at: [0, .06, .12], b: .012, ...TAN }).box(.042, .13, .1, { at: [0, .04, .25], b: .014, ...TAN }).cyl(.02, .02, .3, { at: [0, .145, -.12], rot: [PI / 2, 0, 0], seg: 9, ...POLY }).cyl(.032, .022, .09, { at: [0, .145, -.28], rot: [-PI / 2, 0, 0], seg: 10, ...POLY }).cyl(.026, .026, .006, { at: [0, .145, -.328], rot: [PI / 2, 0, 0], seg: 10, b: 0, ...LENS }).box(.03, .03, .05, { at: [0, .118, -.1], ...METAL }); for (const s of [-1, 1]) k.box(.008, .008, .26, { at: [s * .022, .02, -.6], rot: [.08, s * .05, 0], b: 0, ...METAL }); k.box(.03, .05, .07, { at: [0, .015, -.12], b: .005, ...GUN }); },
  lmg(k) { pist(k); k.box(.066, .1, .36, { at: [0, .062, -.12], b: .012, ...GUN }).box(.07, .02, .2, { at: [0, .122, -.14], b: .005, ...PLATE }).box(.056, .06, .2, { at: [0, .06, -.38], b: .012, ...POLY }); bar(k, .016, -.45, -.76); bar(k, .024, -.7, -.78, METAL); k.box(.05, .1, .2, { at: [0, .05, .16], b: .014, ...POLY }).box(.014, .04, .14, { at: [0, .16, -.1], b: .004, ...METAL }).box(.03, .034, .05, { at: [0, .124, -.27], ...GUN }).cyl(.012, .012, .3, { at: [0, .03, -.55], rot: [PI / 2, 0, 0], seg: 6, ...METAL }); },
};
const MAGS = { smg: k => k.box(.024, .17, .034, { at: [0, -.075, .0], rot: [.06, 0, 0], b: .004, ...GUN }), rifle: k => k.box(.026, .1, .056, { at: [0, -.035, 0], rot: [.08, 0, 0], b: .005, ...POLY }).box(.026, .08, .056, { at: [0, -.11, -.014], rot: [.28, 0, 0], b: .005, ...POLY }), long: k => k.box(.026, .07, .07, { at: [0, -.03, 0], b: .005, ...GUN }), lmg: k => k.box(.1, .12, .14, { at: [-.01, -.065, 0], b: .012, ...SHELL }).box(.104, .03, .144, { at: [-.01, -.03, 0], b: .006, ...METAL }) };
const GUN_OF = { runner: 'smg', sapper: 'smg', rifleman: 'rifle', grenadier: 'carbine', marksman: 'long', heavy: 'lmg' }, MAG_OF = { smg: 'smg', rifle: 'rifle', carbine: 'rifle', long: 'long', lmg: 'lmg' };
const EXTRA = {
  // demolition saw: origin on the rear handle, disc toward -Z
  sapper(k) { k.box(.16, .16, .24, { at: [0, .02, -.1], b: .03, ...RUSTY }).box(.17, .05, .16, { at: [0, .11, -.1], b: .015, ...PLATE }).box(.05, .05, .3, { at: [.07, .02, -.32], b: .012, ...METAL }).cyl(.03, .03, .14, { at: [0, .04, .06], rot: [PI / 2, 0, 0], seg: 8, ...POLY }).tube([[-.08, .1, -.16], [-.02, .19, -.18], [.08, .1, -.16]], .014, { ...POLY, seg: 5 });  coarse ? k.cyl(.17, .17, .01, { at: [.1, .02, -.46], rot: [0, 0, PI / 2], ...METAL }) : k.gear(.17, .008, 20, { at: [.1, .02, -.46], rot: [0, PI / 2, 0], b: 0, ...METAL }); k.cyl(.05, .05, .03, { at: [.1, .02, -.46], rot: [0, 0, PI / 2], seg: 10, ...GUN }); k.push([.1, .02, -.46]); for (let i = 0; i < 4; i++) { const a = .5 + i * .5; k.box(.05, .02, .1, { at: [0, sin(a) * .185, -cos(a) * -.185], rot: [PI / 2 - a + PI, 0, 0], b: .004, ...RED }); } k.pop(); },
  // mortar tube and folded legs, carried across the back
  grenadier(k) { k.cyl(.058, .058, .92, { seg: 12, ...GUN }).cyl(.066, .066, .05, { at: [0, .43, 0], seg: 12, ...METAL }).cyl(.066, .066, .04, { at: [0, .05, 0], seg: 12, ...RED }).cyl(.075, .06, .08, { at: [0, -.46, 0], seg: 10, ...METAL }); for (const s of [-1, 1]) k.cyl(.012, .012, .7, { at: [s * .05, .05, .06], seg: 5, b: 0, ...METAL }); },
};

export const ROLES = ['runner', 'rifleman', 'sapper', 'marksman', 'grenadier', 'heavy'];
export const SCALE = { runner: .97, rifleman: 1, sapper: 1.03, marksman: .99, grenadier: 1.01, heavy: 1.06 }; // body size by role

// { gun, mag, extra } for one role, fine or coarse. extra = the tool he carries besides, if any.
export function gunParts(role, low = false) {
  coarse = low; const g = GUN_OF[role], gun = kit(), mag = kit(), extra = kit(); GUNS[g](gun); MAGS[MAG_OF[g]](mag); EXTRA[role]?.(extra); coarse = false; return { gun, mag, extra };
}
// Loose props drawn on their own: a satchel charge, an emplaced mortar, a mounted gun.
export function propParts(low = false) {
  coarse = low; const c = kit(), m = kit(), w = kit(); // charge: origin on the ground, 0.3 m wide
  c.box(.3, .2, .16, { at: [0, .1, 0], b: .02, ...POUCH }); for (let i = 0; i < 3; i++) c.cyl(.036, .036, .26, { at: [0, .06 + (i % 2) * .06, -.1 - (i >> 1) * .03], rot: [0, 0, PI / 2], seg: 8, ...RUSTY }); c.box(.05, .22, .3, { at: [-.08, .11, -.02], b: .008, ...RED }).box(.12, .06, .06, { at: [.05, .22, 0], b: .01, ...POLY }).box(.05, .03, .02, { at: [.05, .235, -.032], b: .004, ...glow(6) }).tube([[.08, .24, 0], [.16, .2, -.08], [.1, .1, -.13]], .008, { ...RED, seg: 4 });
  m.cyl(.3, .32, .04, { at: [0, .02, 0], seg: 14, ...PLATE }).push([0, .05, 0], [-.42, 0, 0]).cyl(.058, .058, .92, { at: [0, .48, 0], seg: 12, ...GUN }).cyl(.066, .066, .05, { at: [0, .92, 0], seg: 12, ...METAL }).cyl(.066, .066, .04, { at: [0, .52, 0], seg: 12, ...RED }).pop(); for (const s of [-1, 1]) m.tube([[0, .62, -.26], [s * .26, .02, -.62]], .014, { ...METAL, seg: 5 }); m.box(.08, .06, .06, { at: [.09, .5, -.2], b: .01, ...POLY });
  w.cyl(.05, .07, .5, { at: [0, -.35, 0], seg: 8, ...METAL }).box(.09, .13, .5, { at: [0, .05, -.12], b: .015, ...GUN }).box(.5, .42, .03, { at: [0, .06, -.36], b: .02, ...PLATE }).box(.12, .1, .04, { at: [0, .12, -.36], b: .01, ...WEB }).cyl(.02, .02, .7, { at: [0, .06, -.68], rot: [PI / 2, 0, 0], seg: 8, ...GUN }).cyl(.03, .03, .16, { at: [0, .06, -1.0], rot: [PI / 2, 0, 0], seg: 8, ...METAL }).box(.13, .2, .22, { at: [-.13, 0, -.1], b: .015, ...SHELL }); for (const s of [-1, 1]) w.box(.025, .11, .03, { at: [s * .05, .03, .16], b: .006, ...POLY });
  coarse = false; return { charge: c, mortar: m, mount: w };
}
