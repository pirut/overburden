// Low-poly models for everything that rides a belt. About 0.24 m across so four fit on a tile.
// Origin is where factory.itemPos puts them: 0.07 above the belt, travel direction +X.
import * as THREE from 'three';
import { BKit, CH, bone, orange, steel, gun, dark, brass, copper, lit } from './buildingmodels.js';
import { ITEMS } from './config.js';

const PI = Math.PI, HP = PI / 2, F = -.07;
const rock = (r, seed, sy = .8) => { // faceted lump: jittered icosahedron
  const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position, seen = new Map(); let s = seed * 9301 + 49297; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, .72 + rnd() * .5); const f = seen.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * sy, p.getZ(i) * f); }
  g.computeVertexNormals(); return { pos: p.array, nor: g.attributes.normal.array, wear: new Float32Array(p.count).fill(.5) };
};
const lumps = (k, o, seed, second) => { const L = [[-.045, .045, .03, .085], [.06, .035, -.035, .07], [.02, .03, .085, .052], [-.05, .025, -.075, .05]]; L.forEach(([x, y, z, r], i) => { if (k.lod && i > 1) return; k.add(rock(r, seed + i), { ...o, ...(second && i % 2 ? second : null), at: [x, F + y, z], rot: [i, i * 2, 0] }); }); };
const plate = (k, c, m, r) => { for (let i = 0; i < 2; i++) { k.box(.23, .03, .2, { c, m, r, w: .9, b: .009, at: [i * .012 - .006, F + .017 + i * .033, i * -.012], rot: [0, i * .07, 0] }); } if (!k.lod) k.box(.15, .008, .12, { c, m, r: r + .12, w: .3, flat: 1, at: [.006, F + .069, -.012], rot: [0, .07, 0] }); };
const crate = (k, c) => { k.box(.23, .1, .17, { c, m: .3, r: .55, w: .9, b: .012, at: [0, F + .055, 0] }); for (const s of [-1, 1]) k.box(.03, .11, .18, { ...dark([s * .085, F + .055, 0]), flat: 1, keep: 1 }); };

const SHAPES = {
  iron_ore: k => lumps(k, { c: 0x66788a, m: .45, r: .5, w: .5 }, 3, { c: 0x8a6a58, m: .1, r: .8 }),
  copper_ore: k => lumps(k, { c: 0xb5552a, m: .4, r: .5, w: .2 }, 11, { c: 0x3f7d6c, m: .1, r: .7, w: 0 }),
  coal: k => lumps(k, { c: 0x1d1e23, m: .15, r: .22, w: .05 }, 23),
  scrap: k => { k.box(.2, .02, .13, { c: 0x5a565f, m: .8, r: .5, w: 1, flat: 1, at: [0, F + .04, 0], rot: [.3, .5, .15] }).box(.12, .02, .17, { c: 0x7a4326, m: .5, r: .8, w: .6, flat: 1, at: [.03, F + .07, .01], rot: [-.3, 1.2, -.3] }).cyl(.03, .03, .16, { ...steel([-.04, F + .075, .02], [HP, 0, .7]), seg: 6, b: 0, keep: 1 }); k.gear(.06, .02, 7, { ...gun([.05, F + .1, -.04], [HP - .4, 0, 0]), b: 0 }); },
  iron_plate: k => plate(k, 0xc3cdd6, .85, .36),
  copper_plate: k => plate(k, 0xe07a3c, .9, .3),
  steel: k => { for (const s of [-1, 1]) k.extrude([[-.05, 0], [.05, 0], [.034, .062], [-.034, .062]], .23, { c: 0x7f93ac, m: .9, r: .34, w: .9, b: k.lod ? 0 : .006, at: [0, F, s * .054], rot: [0, HP, 0] }); k.extrude([[-.05, 0], [.05, 0], [.034, .062], [-.034, .062]], .23, { c: 0x93a7bf, m: .9, r: .3, w: .9, b: k.lod ? 0 : .006, at: [0, F + .064, 0], rot: [0, HP, 0] }); },
  gear: k => { k.gear(.125, .045, 9, { c: 0xb4bcc4, m: .95, r: .34, w: .9, at: [0, F + .045, 0], rot: [HP, 0, 0] }); k.cyl(.05, .05, .07, { ...orange([0, F + .045, 0]), seg: 8 }); },
  wire: k => { k.cyl(.085, .085, .09, { c: 0xe58a45, m: .95, r: .28, w: 0, seg: 14, b: 0, at: [0, F + .1, 0], rot: [HP, 0, 0] }); if (!k.lod) for (const z of [-.028, 0, .028]) k.torus(.086, .009, { c: 0xf2a463, m: .95, r: .25, w: 0, seg: 14, tseg: 4, at: [0, F + .1, z], keep: 1 }); for (const s of [-1, 1]) k.cyl(.1, .1, .018, { ...dark([0, F + .1, s * .058], [HP, 0, 0]), seg: 12, b: 0, keep: 1 }); },
  circuit: k => { k.box(.23, .016, .18, { c: 0x1f7a45, m: .1, r: .4, w: .2, flat: 1, keep: 1, at: [0, F + .03, 0] }); k.box(.085, .024, .085, { ...dark([.01, F + .05, 0]), flat: 1, keep: 1 }); if (!k.lod) { for (let i = 0; i < 5; i++) k.box(.02, .012, .02, { c: 0xe0b64a, m: 1, r: .25, flat: 1, at: [-.1, F + .04, -.07 + i * .035] }); k.box(.03, .03, .05, { c: 0xc9ced2, m: .9, r: .3, flat: 1, at: [.085, F + .05, .05] }).cyl(.014, .014, .035, { c: 0x2a6fd0, r: .4, seg: 6, b: 0, at: [.085, F + .055, -.02] }).cyl(.014, .014, .035, { c: 0x2a6fd0, r: .4, seg: 6, b: 0, at: [.085, F + .055, -.055] }); } k.box(.014, .012, .014, lit(CH.ALWAYS, 0x7dffb0, 5)([-.055, F + .043, .065], undefined, { d: k.lod })); },
  rounds: k => { crate(k, 0x5d6540); for (let i = 0; i < (k.lod ? 0 : 5); i++) { k.cyl(.013, .013, .05, { ...brass([-.05 + i * .025, F + .125, 0]), seg: 6, b: 0, keep: 1 }).cyl(.002, .012, .03, { ...copper([-.05 + i * .025, F + .165, 0]), seg: 6, b: 0, keep: 1 }); } if (k.lod) k.box(.12, .05, .05, { ...brass([0, F + .125, 0]), keep: 1 }); k.box(.1, .05, .002, { c: PALY, r: .6, w: 0, flat: 1, keep: 1, at: [0, F + .055, .087] }).box(.1, .05, .002, { c: PALY, r: .6, w: 0, flat: 1, keep: 1, at: [0, F + .055, -.087] }); },
  shells: k => { k.box(.23, .045, .17, { ...gun([0, F + .025, 0]), b: .008 }); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .066, z = (i < 3 ? -1 : 1) * .038; k.cyl(.027, .027, .085, { c: 0xc22f22, r: .4, w: 0, seg: 7, b: 0, keep: 1, at: [x, F + .11, z] }); if (!k.lod) k.cyl(.0285, .0285, .025, { ...brass([x, F + .055, z]), seg: 7, b: 0, keep: 1 }); } },
  rockets: k => { k.cyl(.045, .045, .18, { c: 0x6a7845, m: .3, r: .5, seg: 9, b: 0, keep: 1, at: [-.02, F + .06, 0], rot: [0, 0, HP] }); k.cyl(.002, .045, .075, { ...orange([.107, F + .06, 0], [0, 0, -HP]), seg: 9, b: 0, keep: 1 }); k.cyl(.047, .047, .02, { c: PALY, r: .5, seg: 9, b: 0, keep: 1, at: [.045, F + .06, 0], rot: [0, 0, HP] }); for (let i = 0; i < 4; i++) k.box(.055, .012, .055, { ...bone([-.1, F + .06 + Math.sin(i * HP + .78) * .045, Math.cos(i * HP + .78) * .045], [-(i * HP + .78) , 0, 0]), flat: 1, keep: 1 }); k.box(.06, .02, .1, { ...dark([.02, F + .01, 0]), flat: 1, d: 1 }); },
};
const PALY = 0xe8b93a;
const flask = c => k => { // conical flask in a steel foot, liquid glows
  k.cyl(.085, .09, .024, { ...gun([0, F + .013, 0]), seg: 10, b: 0, keep: 1 }); const L = lit(CH.ALWAYS, c, 1.7)([0, F, 0]); k.lathe([[.075, .024], [.08, .035], [.034, .12], [0, .12]], { ...L, seg: k.lod ? 10 : 12 }); k.cyl(.026, .03, .05, { c: 0xdfeaf0, r: .1, m: .2, w: 0, seg: 8, b: 0, keep: 1, at: [0, F + .143, 0] }); k.cyl(.031, .031, .024, { ...bone([0, F + .178, 0]), seg: 8, b: 0, keep: 1 });
};
SHAPES.intel = k => { for (let i = 0; i < 2; i++) k.box(.21, .022, .16, { c: i ? 0xc9a86a : 0xa88a50, m: 0, r: .8, w: .2, b: .006, at: [i * .012 - .006, F + .016 + i * .026, i * -.01], rot: [0, i * .12, 0] }); k.box(.05, .006, .05, { c: 0xb3261a, r: .5, m: 0, w: 0, flat: 1, keep: 1, at: [.045, F + .055, .02] }); }; SHAPES.sci_red = flask(0xff3a20); SHAPES.sci_blue = flask(0x2f8dff);

export function buildItem(id, lod = 0) {
  const k = new BKit(lod), f = SHAPES[id]; if (f) f(k); else k.box(.2, .14, .2, { c: ITEMS[id]?.color ?? 0x888888, at: [0, 0, 0] }); return k.geometry();
}
