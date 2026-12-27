// Prop sets for the seven biomes, the big one-off landmarks, and the raiders' camp kit.
//
//   propSet(id)     scatter these: [{key, geometry, far?, material, depth, radius, h, solid, weight, scale:[min,max], align, cover, lod, group?}]
//   landmarks(id)   same shape, one-offs
//   campKit()       same shape; `count` hints how many a camp wants, `ring` where: 'centre' | 'inner' | 'edge'
//   warmProps(id | 'camp', ms)     builds a few entries per call; true when that set is ready. Use it while the player walks toward a border
//   updateProps(t, windVec, wet)   once a frame: time in seconds, world wind (m/s), rain wetness 0..1
//   propBatch(entries, max)        ready BatchedMesh holding every near and far geometry: {mesh, near:{key:geomId}, far:{key:geomId}}
//
// Everything shares one material and one vertex layout, so a whole view can be a single batch (or one InstancedMesh per
// entry). Instances may carry a colour (white = none) for extra variety. Set mesh.customDepthMaterial = entry.depth or
// leaves throw square shadows. `far` is a card that turns to the camera; swap to it beyond `lod` metres.
// +X is the front of anything with a front. y = 0 is the ground; roots and footings reach a little below it.
import * as THREE from 'three';
import { propMaterial, propUniforms, impostor } from './biomeprops-kit.js';
import * as F from './biomeprops-flora.js';
import * as B from './biomeprops-built.js';
import { TOWN, TWICE, simple } from './biomeprops-town.js';
import { L, need, warmTables } from './biomeprops-tex.js';
export { setPropSun, propUniforms } from './biomeprops-kit.js';

const E = (key, p, o = {}) => {
  const geometry = p.geometry(), b = geometry.boundingBox, mt = propMaterial(), e = { key, geometry, material: mt, depth: mt.userData.depth, radius: o.radius ?? Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2, h: o.h ?? b.max.y, solid: o.solid ?? true, weight: o.weight ?? 1, scale: o.scale ?? [.85, 1.2], align: o.align ?? 'up', cover: o.cover ?? false, lod: o.lod ?? 60, tris: p.tris };
  for (const k of ['group', 'count', 'ring', 'light', 'steam', 'clump', 'near']) if (o[k] !== undefined) e[k] = o[k]; if (o.tree) e.far = impostor(p, { sway: .2 }) ?? undefined; else if (o.far) e.far = o.far.geometry(); return e;
};
const tree = (key, p, weight, o = {}) => E(key, p, { tree: 1, radius: .35, weight, align: 'up', cover: true, lod: 65, group: 'tree', ...o }), herb = (key, p, weight, o = {}) => E(key, p, { solid: false, weight, align: 'ground', lod: 40, group: 'under', ...o }), stone = (key, p, weight, o = {}) => E(key, p, { weight, align: 'ground', cover: true, lod: 90, group: 'rock', ...o });
const MOSS = { cover: .66, type: 'moss' }, SNOW = { cover: .8, type: 'snow' };

const SETS = {
  forest: () => [
    () => tree('spruce_tall', F.spruce(3, 'tall', { tint: 0xe4efe0 }), 5), () => tree('spruce_broad', F.spruce(8, 'broad', { tint: 0xf2f6e6 }), 3), () => tree('spruce_worn', F.spruce(14, 'worn', { tint: 0xdde8dc }), 2), () => tree('pine', F.pine(5), 3), () => tree('snag', F.snag(19, { H: 8, tint: 0xb5aa9e, cover: .3, type: 'moss', twigs: 0xa59a8c, limbs: 22 }), 1), () => tree('spruce_young', F.spruce(21, 'young', { tint: 0xf6ffe0 }), 4, { radius: .9, lod: 50, scale: [.45, 1.1] }),
    () => herb('fern', F.fern(4), 14, { scale: [.7, 1.3], clump: 5 }), () => herb('fern_small', F.fern(9, { n: 7, tint: 0xeef0b8 }), 8, { scale: [.5, .9], clump: 4 }), () => herb('bilberry', F.cushion(6, 'leafy', { s: .5 }), 16, { scale: [.6, 1.3], clump: 6 }), () => herb('grass', F.tuft(12, 'grass', { s: .55, n: 4, tint: 0xb9c98a }), 10, { clump: 5 }), () => herb('saplings', F.tuft(15, 'bare', { s: 1.3, n: 3, tint: 0xa59684 }), 2),
    () => E('log', F.log(7), { weight: 2, align: 'ground', cover: true, radius: 2.4, h: .55, group: 'wood' }), () => E('log_old', F.log(17, { len: 7.5, r: .36, cover: .86 }), { weight: 1, align: 'ground', cover: true, radius: 3.6, h: .75, group: 'wood' }), () => E('stump', F.stump(9), { weight: 2, align: 'ground', group: 'wood' }),
    () => stone('boulder', F.boulders(31, [[0, 0, 1.15, .85, .95, .4]], MOSS), 3, { scale: [.5, 1.7] }), () => stone('boulders', F.boulders(33, [[0, 0, .95, .62, .8, .2], [1.15, .5, .5, .36, .45, 1], [-.75, .95, .38, .26, .34, 2]], { ...MOSS, detail: 3 }), 2),
  ],
  steppe: () => [
    () => tree('birch', F.birch(4, { tint: 0xdccfa6 }), 5, { clump: 5 }), () => tree('birch_young', F.birch(11, { H: 6.5, tint: 0xe2d6b0 }), 4, { clump: 4, radius: .2 }), () => tree('birch_twin', F.birch(18, { stems: 3, tint: 0xd8ca9e }), 3, { radius: .5 }), () => tree('dead_birch', F.deadTree(24, { H: 6.5, layer: L.birchbark, tint: 0xe8e2d8, gnarl: .2, r: .17 }), 1, { radius: .3 }),
    () => herb('grass_tall', F.tuft(31, 'grass', { s: .95, n: 5, tint: 0xf0dcb0, spread: .35, sway: .16 }), 30, { scale: [.6, 1.25], clump: 8 }), () => herb('grass_dry', F.tuft(32, 'grass', { s: .6, n: 4, tint: 0xf0dcb0, spread: .3, sway: .16 }), 30, { scale: [.6, 1.3], clump: 9 }), () => herb('thistle', F.tuft(33, 'thorn', { s: .8, n: 4, tint: 0xb09a78 }), 5, { clump: 3 }), () => herb('scrub', F.tuft(34, 'scrub', { s: .8, n: 5, tint: 0xd8d0a8, spread: .35 }), 5, { clump: 3 }),
    () => E('hay_round', B.roundBale(41), { weight: 2, align: 'ground', cover: true, radius: .8, clump: 4, group: 'farm', scale: [.95, 1.1] }), () => E('hay_stack', B.squareBales(42), { weight: 1, align: 'ground', cover: true, radius: 1.3, group: 'farm', scale: [1, 1] }), () => E('fence', B.fence(43), { weight: 3, align: 'ground', radius: .15, h: 1.2, solid: false, group: 'line', scale: [1, 1] }), () => E('fence_rail', B.fence(44, 'rail'), { weight: 2, align: 'ground', radius: .15, h: 1.1, solid: false, group: 'line', scale: [1, 1] }),
    () => stone('fieldstone', F.boulders(45, [[0, 0, .62, .42, .5, .3], [.7, .3, .3, .22, .26, 1], [-.35, .6, .22, .16, .2, 2]], { detail: 3, tint: 0xe6dccb, cover: .35, type: 'moss' }), 2),
  ],
};
Object.assign(SETS, {
  frost: () => [
    () => tree('pine_snow', F.spruce(61, 'tall', { snow: .74, tint: 0xd6e2dc }), 4), () => tree('pine_snow_broad', F.spruce(62, 'broad', { snow: .78, tint: 0xd0dcd8 }), 3), () => tree('pine_snow_young', F.spruce(63, 'young', { snow: .80, tint: 0xd6e2dc }), 3, { radius: .9, lod: 50, scale: [.5, 1.1] }), () => tree('dead_pine', F.snag(64, { H: 9, tint: 0x9a9290, cover: .6, type: 'snow', twigs: 0x9a948e, limbs: 22 }), 1),
    () => herb('twigs_snow', F.tuft(65, 'bare', { s: 1.1, n: 4, tint: 0x9b8d84, cover: .55, type: 'snow' }), 5, { clump: 3 }), () => herb('grass_frozen', F.tuft(66, 'grass', { s: .5, n: 4, tint: 0xd9d6cc, cover: .35, type: 'snow' }), 7, { clump: 5 }),
    () => stone('ice_boulder', F.boulders(67, [[0, 0, 1.2, .95, 1.0, .3]], { ...SNOW, tint: 0x9fb0ba, rough: .7 }), 3, { scale: [.5, 1.8] }), () => stone('ice_boulders', F.boulders(68, [[0, 0, .9, .7, .8, .2], [1.2, .4, .55, .42, .5, 1], [-.8, .9, .4, .3, .35, 2]], { ...SNOW, detail: 3, tint: 0xa6b4bc, rough: .7 }), 2), () => stone('ice_shards', F.boulders(69, [[0, 0, .30, 1.0, .24, .2, .2], [.42, .2, .22, .66, .2, 1, -.3], [-.34, .26, .2, .5, .18, 2, .35], [.1, -.36, .26, .42, .2, .6, .5]], { tint: 0xbfe2f0, rough: .3, cover: .45, type: 'snow', detail: 3, cuts: 16, keep: .62, dens: .22 }), 2),
    () => E('log_snow', F.log(70, { cover: .84, type: 'snow', ferns: false, tint: 0x9a8f88 }), { weight: 1, align: 'ground', cover: true, radius: 2.4, h: .55, group: 'wood' }), () => E('stump_snow', F.stump(71, { type: 'snow', cover: .84 }), { weight: 1, align: 'ground', group: 'wood' }), () => E('pipe_stack', B.pipeStack(72), { weight: 1, align: 'ground', cover: true, radius: 1.6, group: 'iron', scale: [1, 1] }),
  ],
  canyon: () => [
    () => tree('dead_juniper', F.deadTree(81, { H: 4.6, tint: 0xe2d2bc, gnarl: .46, levels: 3, twigTint: 0xb9a48a, r: .24 }), 2, { radius: .3 }), () => herb('scrub_sage', F.tuft(82, 'scrub', { s: .95, n: 6, tint: 0xd8d2b4, spread: .4 }), 14, { scale: [.6, 1.4], clump: 3 }), () => herb('scrub_thorn', F.tuft(83, 'thorn', { s: .9, n: 5, tint: 0xc4a47e, spread: .35 }), 9, { clump: 3 }), () => herb('grass_bunch', F.tuft(84, 'grass', { s: .48, n: 5, tint: 0xf0d49a, spread: .16 }), 18, { scale: [.6, 1.3], clump: 5 }),
    () => stone('sandstone_block', F.boulders(85, [[0, 0, 1.5, 1.05, 1.15, .4, .06]], { layer: L.strata, tint: 0xe2bb9c, cuts: 6, blocky: 1, bump: .03, cover: .22, type: 'sand' }), 3, { scale: [.5, 1.7] }), () => stone('sandstone_fall', F.boulders(86, [[0, 0, 1.1, .75, .9, .2, .1], [1.5, .6, .7, .5, .55, 1, -.2], [-1.1, 1.0, .55, .38, .5, 2, .3], [.5, 1.5, .4, .28, .3, .6, .1], [-.6, -1.2, .35, .26, .3, 1.4, 0]], { layer: L.strata, tint: 0xe0b796, cuts: 5, blocky: 1, bump: .03, detail: 4, cover: .25, type: 'sand' }), 3), () => stone('sandstone_slab', F.boulders(87, [[0, 0, 1.8, .34, 1.3, .2, .16], [.3, .2, 1.4, .30, 1.0, .9, -.12]], { layer: L.strata, tint: 0xe6c0a2, cuts: 5, blocky: 1, bump: .03, detail: 4, sink: .1, cover: .3, type: 'sand' }), 2),
    () => E('log_dry', F.log(88, { layer: L.wood, tint: 0xe6d6c0, ferns: false, cover: .2, type: 'sand', len: 3.4, r: .17 }), { weight: 1, align: 'ground', cover: false, radius: 1.7, h: .35, group: 'wood' }),
  ],
  dunes: () => [
    () => herb('marram', F.tuft(91, 'grass', { s: .85, n: 6, tint: 0xd9d0a0, spread: .22, sway: .2 }), 20, { scale: [.6, 1.3], clump: 6 }), () => herb('dune_scrub', F.tuft(92, 'scrub', { s: .8, n: 5, tint: 0xc9c4a4, spread: .4 }), 6, { clump: 3 }), () => herb('dune_twigs', F.tuft(93, 'thorn', { s: .8, n: 4, tint: 0xe0cfb2 }), 5, { clump: 2 }), () => tree('bleached_tree', F.deadTree(94, { H: 5, tint: 0xf4e8d6, gnarl: .36, twigTint: 0xe0d2bc, cover: .06, type: 'sand' }), 1, { radius: .25 }),
    () => E('ruin_wall', B.ruinWall(95), { weight: 1, align: 'ground', cover: true, radius: 2.6, h: 2.2, group: 'ruin', scale: [.9, 1.1] }), () => E('ruin_stub', B.ruinWall(96, { w: 3, h: 1.2, window: false }), { weight: 2, align: 'ground', cover: true, radius: 1.8, h: 1.2, group: 'ruin', scale: [.9, 1.1] }), () => E('ruin_slab', B.ruinSlab(97), { weight: 1, align: 'ground', cover: true, radius: 2.1, h: 1.2, group: 'ruin', scale: [.9, 1.1] }), () => E('driftwood', B.driftwood(98), { weight: 3, align: 'ground', radius: 1.6, h: .4, solid: false, group: 'wood' }),
    () => stone('dune_rock', F.boulders(99, [[0, 0, .9, .5, .7, .3], [.9, .5, .4, .26, .34, 1]], { tint: 0xe6d2b4, cover: .42, type: 'sand', detail: 3 }), 2),
  ],
  slate: () => [
    () => herb('heather', F.cushion(101, 'heather', { s: .62, n: 14 }), 26, { scale: [.6, 1.3], clump: 7 }), () => herb('heather_green', F.cushion(102, 'leafy', { s: .5, n: 11, tint: 0x9a9f78 }), 12, { scale: [.6, 1.2], clump: 5 }), () => herb('bog_grass', F.tuft(103, 'grass', { s: .7, n: 5, tint: 0xb3aa88, spread: .25, sway: .15 }), 18, { scale: [.6, 1.2], clump: 6 }), () => herb('reeds', F.reeds(104), 4, { clump: 4, near: 'water' }), () => herb('bracken', F.fern(105, { tint: 0xc09a70 }), 5, { clump: 4 }),
    () => stone('wet_boulder', F.boulders(106, [[0, 0, 1.25, .85, 1.0, .4]], { tint: 0x7b858a, rough: .55, cover: .46, type: 'moss' }), 3, { scale: [.5, 1.9] }), () => stone('wet_boulders', F.boulders(107, [[0, 0, .95, .6, .8, .2], [1.15, .5, .55, .36, .45, 1], [-.8, .9, .42, .28, .36, 2], [.3, 1.3, .3, .2, .24, .5]], { tint: 0x7b858a, rough: .55, cover: .46, type: 'moss', detail: 3 }), 3), () => stone('slate_slabs', F.boulders(108, [[0, 0, 1.3, .16, .9, .2, .30], [.15, .1, 1.1, .14, .8, .5, .22], [-.2, -.1, .9, .13, .7, 1.1, .36], [1.3, .7, .6, .1, .4, 2, .1]], { tint: 0x6f7a80, rough: .5, cuts: 14, keep: .66, detail: 3, sink: 0, cover: .22, type: 'moss' }), 2), () => stone('standing_stone', B.standingStone(109), 1, { radius: .5, h: 2.3, align: 'up', scale: [.7, 1.15] }), () => tree('thorn_tree', F.deadTree(110, { H: 4.2, layer: L.bark, tint: 0x8f8a80, gnarl: .5, twigTint: 0x8a7f74, cover: .5, type: 'moss' }), 1, { radius: .25 }),
  ],
  ash: () => [
    () => tree('charred_tree', F.snag(121, { H: 9.5 }), 4, { radius: .3 }), () => tree('charred_snag', F.snag(122, { H: 5.2, r: .2, limbs: 16 }), 4, { radius: .3 }), () => E('charred_log', F.log(123, { tint: 0x2a2726, cover: .5, type: 'ash', ferns: false }), { weight: 2, align: 'ground', cover: true, radius: 2.4, h: .5, group: 'wood' }), () => E('charred_stump', F.stump(124, { tint: 0x2a2726, cover: .45, type: 'ash' }), { weight: 2, align: 'ground', group: 'wood' }),
    () => stone('lava_rock', F.boulders(125, [[0, 0, 1.15, .9, 1.0, .3]], { tint: 0x6a6462, bump: .13, cuts: 5, keep: .84, cover: .30, type: 'ash', dens: .6 }), 4, { scale: [.4, 1.9] }), () => stone('lava_rocks', F.boulders(126, [[0, 0, .8, .6, .7, .2], [1.0, .5, .5, .42, .45, 1], [-.75, .8, .4, .3, .36, 2], [.2, 1.2, .26, .2, .24, 1]], { tint: 0x645e5c, bump: .15, cuts: 4, keep: .86, detail: 3, cover: .30, type: 'ash', dens: .6 }), 4), () => stone('obsidian', F.boulders(127, [[0, 0, .42, .5, .36, .2, .2], [.5, .1, .3, .32, .26, 1, -.3], [-.4, .35, .28, .24, .24, 2, .4]], { tint: 0x201f24, rough: .22, cuts: 16, keep: .60, detail: 3, dens: .2 }), 1),
    () => herb('ash_twigs', F.tuft(128, 'bare', { s: .9, n: 3, tint: 0x3a3532 }), 5, { clump: 3 }), () => E('steam_vent', B.ventMound(129), { weight: 1, align: 'ground', radius: 1.5, h: .9, group: 'vent', steam: [0, .9, 0], scale: [.7, 1.4] }),
  ],
});
const BIG = { align: 'ground', cover: true, scale: [1, 1], weight: 1, lod: 160, group: 'landmark' };
const MARKS = {
  forest: () => [() => E('fire_lookout', B.lookout(54), { ...BIG, align: 'up', radius: 2.6, h: 14.6, lod: 260 })],
  frost: () => [() => E('site_hut', B.hut(55), { ...BIG, radius: 2.9, h: 2.9 }), () => E('pipeline', B.pipeline(56), { ...BIG, radius: 4, h: 1.5, weight: 2, group: 'line' })],
  canyon: () => [() => E('pumpjack', B.pumpjack(57), { ...BIG, radius: 3.6, h: 6.2 }), () => E('water_tank', B.tank(58), { ...BIG, radius: 2.2, h: 3.7 })],
  dunes: () => [() => E('ship_ribs', B.shipRibs(59), { ...BIG, radius: 6.5, h: 3.6 }), () => E('ruin_house', B.ruinHouse(60), { ...BIG, radius: 5.4, h: 3.3 })],
  slate: () => [() => E('croft', B.croft(73), { ...BIG, radius: 4.8, h: 4 }), () => E('stone_ring', B.standingStones(74), { ...BIG, align: 'up', radius: 3, h: 2.5 })],
  ash: () => [() => E('fumarole', B.ventMound(75, { r: 4.2, h: 2.6 }), { ...BIG, radius: 3.8, h: 2.6, steam: [0, 2.5, 0] })],
  steppe: () => [() => E('barn', B.barn(51), { ...BIG, radius: 6.2, h: 5.6 }), () => E('tractor', B.tractor(52), { ...BIG, radius: 1.6, h: 1.7, weight: 2 }), () => E('windpump', B.windpump(53), { ...BIG, align: 'up', radius: 1.2, h: 9.6 })],
};
// Sets are lists of recipes. They are cooked on first use, or a few at a time by warmProps so nobody sees a hitch.
const memo = new Map(), LIST = { p: SETS, l: MARKS, c: { camp: () => B.camp(E), town: () => Object.entries(TOWN).map(([k, f]) => () => E(k, f(), { ...BIG, far: TWICE.includes(k) ? simple(f) : undefined })) } };
const USES = { // textures each set wants, painted one per step before any model is built
  pforest: ['bark', 'spruce', 'pine', 'twigs', 'ground', 'rock', 'parts'], psteppe: ['birchbark', 'birch', 'ground', 'twigs', 'scrub', 'straw', 'wood', 'metal', 'planks', 'rock'], pfrost: ['bark', 'spruce', 'twigs', 'ground', 'rock', 'metal', 'parts'], pcanyon: ['wood', 'twigs', 'scrub', 'ground', 'strata'], pdunes: ['ground', 'scrub', 'twigs', 'wood', 'concrete', 'metal', 'soil', 'rock'], pslate: ['twigs', 'ground', 'rock', 'bark', 'cloth'], pash: ['bark', 'rock', 'twigs'],
  lsteppe: ['planks', 'corrugated', 'metal'], lcanyon: ['concrete', 'metal', 'corrugated'], lslate: ['masonry'], lfrost: ['corrugated', 'metal'], lforest: ['planks', 'wood'], ccamp: ['cloth', 'planks', 'wood', 'metal', 'corrugated', 'concrete', 'net', 'straw', 'soil', 'rock', 'bark', 'parts'], ctown: ['plaster', 'rooftile', 'setts', 'concrete', 'planks', 'masonry', 'corrugated', 'metal', 'cloth', 'parts', 'net', 'birch', 'birchbark', 'twigs'],
};
function cook(kind, id, budget = Infinity) { const k = kind + id; let m = memo.get(k); if (!m) memo.set(k, m = { todo: LIST[kind][id]?.() ?? [], out: [], pre: [warmTables, ...(USES[k] ?? []).map(n => () => need(L[n]))] }); const t0 = performance.now(); while (m.pre.length) { if (performance.now() - t0 >= budget) return m; m.pre.shift()(); } while (m.out.length < m.todo.length && performance.now() - t0 < budget) m.out.push(m.todo[m.out.length]()); return m; }
export const propSet = id => cook('p', id).out;
export const landmarks = id => cook('l', id).out;
export const campKit = () => cook('c', 'camp').out;
export const townKit = () => cook('c', 'town').out;
// Call once a frame with a small budget (ms) for the biome ahead (or 'camp') until it returns true. A single item can overrun by a few ms.
export function warmProps(id, budget = 4) { const left = () => performance.now() - t0, t0 = performance.now(); for (const [kind, key] of id === 'camp' || id === 'town' ? [['c', id]] : [['p', id], ['l', id]]) { const m = cook(kind, key, Math.max(.01, budget - left())); if (m.pre.length || m.out.length < m.todo.length) return false; } return true; }
export const BIOME_PROPS = Object.keys(SETS);

// lamps 0..1: how dark it is. local = the biome underfoot, which decides what lies on the roofs of a town
const FALLS = { frost: [1, 1.5], canyon: [3, .55], dunes: [3, .8], ash: [4, .8], slate: [2, .34], forest: [2, .3], steppe: [2, .12] };
export function updateProps(t, wind, wet = 0, lamps = 0, local) { propUniforms.uPNight.value = lamps; if (FALLS[local]) propUniforms.uPLocal.value.set(...FALLS[local]); propUniforms.uPTime.value = t % 4096; const l = Math.hypot(wind.x, wind.z) || 1; propUniforms.uPWind.value.set(wind.x / l, Math.min(2.2, .18 + l * .13), wind.z / l); propUniforms.uPWet.value = wet; }
export function propBatch(entries, max = 4000) {
  let v = 0, i = 0; for (const e of entries) for (const g of [e.geometry, e.far]) if (g) { v += g.attributes.position.count; i += g.index.count; } const mt = propMaterial(), mesh = new THREE.BatchedMesh(max, v, i, mt), near = {}, far = {}; mesh.customDepthMaterial = mt.userData.depth; mesh.castShadow = mesh.receiveShadow = true;
  for (const e of entries) { near[e.key] = mesh.addGeometry(e.geometry); if (e.far) far[e.key] = mesh.addGeometry(e.far); } return { mesh, near, far };
}
