// Effects director: turns game events and calls into particles, decals, light and projectile bodies.
// Everything is pooled and scheduled on the GPU (see particles.js, decals.js), so every call here only writes a few records.
//
// `fx.scene` holds the transparent systems. post.js draws it after occlusion and before the gun, handing over the scene depth
// through bindDepth(). Lit things (scrap, brass, projectiles, the gunship, 6 pooled lights) live in the main scene.
//
// Beyond the contract:
//   incoming(pos,r,seconds,shadow)  where a shell or grenade will land: a growing shadow and a scuffed circle, no light. shadow 0..1
//   ring(pos,r,color,life)          red with r ≥ 3 = incoming(); orange with r ≥ 3 = signal smoke on the spot; anything else a faint dust ripple
//   muzzle(pos,dir,kind,{vm:true})  pos/dir in vmScene space; world space also works and is re-projected so it lands on the gun
//   glint(pos,strength)             scope flash, laser(a,b,strength) marksman beam, charge(pos,secondsLeft) blinking demolition charge:
//                                   call these every frame while they should show; they last one frame
//   impact(..., 'enemy')            cloth and dust on a person; 'armor' = shield, helmet, plate; the Dredge always counts as armour
//   magazine(pos,vel,part,yaw)      a dropped magazine: part 0 pistol, 1 rifle, 2 marksman, 3 belt box, 4 submachine gun
//   wisp(pos,dir,strength)          a curl of smoke off a hot muzzle, call every ~50 ms
//   explosion(..., kind)            repeated calls for the same spot in the same instant are merged
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';
import { noise3D, smokeAtlas, decalAtlas, isSoftwareGL, rebake } from './fxtex.js';
import { FX, Puffs, Sparks, Chunks, Lines, Flash } from './particles.js';
import { Decals, Ground } from './decals.js';

const R = Math.random, rnd = (a, b) => a + (b - a) * R(), TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, UP = new THREE.Vector3(0, 1, 0);
// Linear albedos
const SNOW = [.78, .84, .92], DUST = [.30, .295, .30], DIRT = [.115, .105, .10], SOOT = [.030, .029, .031], STEAM = [.72, .78, .84], OIL = [.012, .012, .014], CLOTH = [.17, .16, .15], WATER = [.27, .30, .32], MUD = [.050, .044, .036];
const billow = () => R() * 8 | 0, thin = () => 8 + (R() * 4 | 0), grit = () => 12 + (R() * 4 | 0);

/* What the ground throws up. loose = the soft top layer, dust = the fine part that hangs, dirt = what lies under it (linear albedo).
   tint colours marks on that ground. hang = how long dust stays, fling = clods, wet = water comes up too, blades/chips = colour of torn grass or splinters. */
const soilOf = (loose, dust, dirt, o = {}) => ({ loose, dust, dirt, tint: null, hang: 1, fling: 1, wet: false, soft: true, ...o }), hard = { soft: false };
const GROUND = {
  snow: soilOf(SNOW, [.52, .57, .63], DIRT), sand: soilOf([.60, .475, .315], [.57, .475, .355], [.36, .265, .16], { hang: 1.7, fling: .4, tint: [1.12, .98, .82] }), redsand: soilOf([.52, .305, .165], [.45, .295, .195], [.22, .095, .045], { hang: 1.6, fling: .6, tint: [1.14, .92, .76] }),
  dirt: soilOf([.120, .095, .066], [.165, .140, .108], [.080, .055, .032], { hang: 1.1, tint: [1.02, .95, .86] }), grass: soilOf([.115, .090, .058], [.165, .138, .098], [.080, .056, .032], { hang: .8, tint: [1, .95, .84], blades: [.300, .235, .095] }), greengrass: soilOf([.080, .062, .040], [.120, .104, .080], [.060, .042, .025], { hang: .7, blades: [.075, .110, .034] }),
  mud: soilOf(MUD, [.13, .13, .12], [.040, .036, .030], { hang: .5, fling: 1.4, wet: true, tint: [.84, .82, .78] }), ash: soilOf([.080, .077, .078], [.140, .133, .132], [.028, .027, .027], { hang: 1.9, fling: .7, tint: [.86, .86, .86], hotspots: true }), wood: soilOf([.36, .255, .150], [.40, .31, .20], [.17, .115, .065], { ...hard, hang: .7, tint: [1.12, .92, .70], chips: [.46, .33, .19] }),
};
const ROCKS = { frost: soilOf([.30, .30, .31], DUST, [.10, .10, .105], hard), canyon: soilOf([.42, .22, .12], [.45, .27, .165], [.26, .095, .045], hard), forest: soilOf([.24, .24, .215], [.27, .265, .24], [.12, .12, .105], hard), dunes: soilOf([.47, .37, .25], [.50, .405, .28], [.27, .20, .13], hard), steppe: soilOf([.30, .285, .25], [.32, .30, .265], [.15, .14, .12], hard), slate: soilOf([.12, .14, .15], [.17, .185, .19], [.055, .068, .074], { ...hard, wet: false, hang: .6 }), ash: soilOf([.075, .071, .070], [.13, .125, .122], [.030, .028, .028], hard) };
const HOME = { frost: 'snow', canyon: 'redsand', forest: 'dirt', dunes: 'sand', steppe: 'grass', slate: 'mud', ash: 'ash', ochre: 'redsand' };
function soilFor(biome, surface) {
  if (surface === 'sand' && biome === 'canyon') return GROUND.redsand; if (surface === 'grass' && biome !== 'steppe' && biome !== 'dunes') return GROUND.greengrass;
  return surface === 'rock' || surface === 'ore' || surface === 'metal' || surface === 'building' ? ROCKS[biome] ?? ROCKS.frost : GROUND[surface] ?? GROUND[HOME[biome]] ?? GROUND.snow;
}

// Muzzle looks: flash colour (HDR), star size, tongue length and width, spikes 2 = four-way brake, smoke amount, light candela
const MUZZLE = {
  quiet:     { c: [.5, .3, .12], star: .05, len: 0, w: 0, smoke: .8, light: 0, life: .03 },
  sidekick:  { c: [7, 3.6, 1.2], star: .26, len: .34, w: .085, smoke: .6, light: 60, life: .050 },
  kestrel:   { c: [8, 4.0, 1.3], star: .30, len: .56, w: .10, brake: 1, smoke: .6, light: 72, life: .050, sparks: 2 },
  wasp:      { c: [7.5, 3.8, 1.2], star: .28, len: .42, w: .09, smoke: .5, light: 62, life: .046, sparks: 1 },
  brute:     { c: [9, 4.0, 1.1], star: .50, len: .62, w: .16, smoke: 2.2, light: 150, life: .070, sparks: 14 },
  longbow:   { c: [9, 4.8, 1.8], star: .46, len: .80, w: .12, brake: 1, side: 1, smoke: 2.6, light: 180, life: .075, sparks: 8 },
  hailstorm: { c: [8, 4.4, 1.4], star: .40, len: .74, w: .13, brake: 1, smoke: .6, light: 110, life: .046, sparks: 3 },
  anvil:     { c: [9, 4.2, 1.2], star: .62, len: .60, w: .26, smoke: 4, light: 220, life: .09, back: 1, sparks: 8 },
  turret:    { c: [9, 3.6, .8], star: .34, len: .85, w: .13, brake: 1, smoke: .5, light: 46, life: .05 },
  mortar:    { c: [9, 4.0, 1.0], star: .60, len: 1.0, w: .30, smoke: 5, light: 160, life: .10, back: 1 },
  cannon:    { c: [9, 4.4, 1.3], star: 1.25, len: 2.3, w: .55, brake: 1, side: 1, smoke: 9, light: 360, life: .12, sparks: 18 },
  tesla:     { c: [3, 6, 9], star: .5, len: 0, w: 0, smoke: 0, light: 120, life: .08 },
  enemy:        { c: [7.5, 3.5, 1.2], star: .19, len: .40, w: .070, smoke: .12, light: 26, life: .040, lc: 0xffb070 },
  enemy_smg:    { c: [7, 3.4, 1.2], star: .15, len: .24, w: .055, smoke: .08, light: 18, life: .034, lc: 0xffb070 },
  enemy_lmg:    { c: [8, 3.6, 1.2], star: .27, len: .58, w: .095, smoke: .2, light: 36, life: .042, lc: 0xffa860 },
  enemy_sniper: { c: [9, 4.4, 1.6], star: .34, len: .75, w: .11, side: 1, smoke: 2, light: 70, life: .060, sparks: 3, lc: 0xffb070 },
  enemy_mortar: { c: [8, 3.6, 1.1], star: .36, len: .70, w: .19, smoke: 5, light: 70, life: .08, lc: 0xffa860 },
  lobber:       { c: [10, 3.0, .8], star: .7, len: 1.3, w: .34, smoke: 6, light: 150, life: .10, lc: 0xff7a40 },
};
Object.assign(MUZZLE, { runner: MUZZLE.enemy_smg, rifleman: MUZZLE.enemy, marksman: MUZZLE.enemy_sniper, grenadier: MUZZLE.enemy_mortar, sapper: MUZZLE.enemy_smg, lmg: MUZZLE.enemy_lmg, smg: MUZZLE.enemy_smg, sniper: MUZZLE.enemy_sniper, pistol: MUZZLE.sidekick, rifle: MUZZLE.kestrel, shotgun: MUZZLE.brute, heavy: MUZZLE.longbow, rotary: MUZZLE.hailstorm, bolt: MUZZLE.enemy, shell: MUZZLE.lobber, dredge: MUZZLE.lobber, gunship: MUZZLE.turret, autogun: MUZZLE.turret, rocket: MUZZLE.anvil, player: MUZZLE.kestrel });

/* Blast recipes. Counts are for quality 1.
   fire fireballs, heat how bright they start, dust ground-hugging ring, col earth column, tall its height, clods, sparks, rock/metal debris,
   trail burning debris with smoke tails, smoke lingering puffs, ember floating sparks, light candela per m², scorch radius factor */
const BLAST = {
  rocket:   { fire: 8, heat: 1.1, dust: 28, col: 12,  tall: 1.0, clods: 30, sparks: 24, rock: 8,  metal: 0,  trail: 3, smoke: 8, ember: 14, light: 26, lc: 0xffa257, scorch: .62, dark: .7 },
  grenade:  { fire: 3,  heat: 0.95, dust: 30, col: 16, tall: 1.2, clods: 44, sparks: 22, rock: 10, metal: 2,  trail: 1, smoke: 8, ember: 3,  light: 20, lc: 0xffb068, scorch: .55, dark: .35 },
  shell:    { fire: 4, heat: 1.0, dust: 30, col: 20, tall: 1.6, clods: 40, sparks: 14, rock: 14, metal: 0,  trail: 2, smoke: 8, ember: 4, light: 24, lc: 0xffa860, scorch: .70, dark: .9 },
  enemy:    { fire: 7,  heat: 1.10, dust: 6,  col: 0,  tall: .6,  clods: 0,  sparks: 46, rock: 0,  metal: 10, trail: 2, smoke: 4, ember: 10, light: 26, lc: 0xff9a5a, scorch: .5,  dark: 1, oil: 1 },
  building: { fire: 9, heat: 1.10, dust: 24, col: 4,  tall: .7,  clods: 6,  sparks: 40, rock: 0,  metal: 12, trail: 4, smoke: 11, ember: 18, light: 22, lc: 0xffa257, scorch: .75, dark: .9, late: 2 },
  frag:     { fire: 3,  heat: 0.95, dust: 30, col: 16, tall: 1.2, clods: 44, sparks: 22, rock: 10, metal: 2,  trail: 1, smoke: 8, ember: 3,  light: 20, lc: 0xffb068, scorch: .55, dark: .35 },
  charge:   { fire: 5,  heat: 1.05, dust: 28, col: 10, tall: .9,  clods: 34, sparks: 24, rock: 10, metal: 4,  trail: 1, smoke: 8, ember: 5,  light: 26, lc: 0xffa257, scorch: .60, dark: .6 },
  orbital:  { fire: 11, heat: 1.35, dust: 38, col: 20, tall: 2.6, clods: 56, sparks: 24, rock: 14, metal: 0,  trail: 5, smoke: 10, ember: 20, light: 34, lc: 0xffc58a, scorch: .85, dark: .55 },
  arty:     { fire: 5, heat: 1.2, dust: 40, col: 28, tall: 2.3, clods: 70, sparks: 20, rock: 20, metal: 0,  trail: 5, smoke: 14, ember: 6, light: 30, lc: 0xffb070, scorch: .9, dark: .85 },
  boss:     { fire: 26, heat: 1.35, dust: 44, col: 14, tall: 1.8, clods: 30, sparks: 90, rock: 4,  metal: 30, trail: 9, smoke: 14, ember: 40, light: 30, lc: 0xff9a55, scorch: .9,  dark: 1, oil: 1 },
};

export function createFx(G) {
  const soft = isSoftwareGL(G.renderer), noise = noise3D(), atlas = smokeAtlas(G.renderer, noise, soft); FX.n3.value = noise; FX.tA.value = atlas[0]; FX.tB.value = atlas[1];
  const scene = new THREE.Scene(); scene.matrixAutoUpdate = false; scene.matrixWorldAutoUpdate = false;
  G.renderer.domElement.addEventListener('webglcontextrestored', rebake);
  const puffs = new Puffs(4096), sparks = new Sparks(3072), lines = new Lines(1536), live = new Lines(128, 27), flash = new Flash(160), decals = new Decals(decalAtlas(G.renderer, noise, soft)), ground = new Ground(64), hand = new Flash(24, true);
  scene.add(decals.mesh, ground.mesh, puffs.mesh, sparks.mesh, lines.mesh, live.mesh, flash.mesh); G.vmScene.add(hand.mesh);
  const P = G.cfg.PAL, scrap = makeScrap(P), brass = makeBrass(P), mags = makeMags(P); G.scene.add(scrap.mesh, brass.mesh, mags.mesh);

  // ---- pooled lights ----
  const N_LIGHTS = 6, pool = []; for (let i = 0; i < N_LIGHTS; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.position.set(0, -200, 0); G.scene.add(l); pool.push({ l, t: 9, life: 1, i0: 0, now: 0 }); }
  const ref = new THREE.PerspectiveCamera(); // this frame's first-person camera, for placing flashes on the gun (viewmodel.js lights the gun itself)

  const bodies = makeBodies(P), ship = makeGunship(P); G.scene.add(...Object.values(bodies), ship.root);
  let q = G.cfg.QUALITY[G.settings.quality]?.particles ?? 1, now = 0, impacts = 0, attached = false;
  const count01 = v => { const k = v | 0; return k + (R() < v - k ? 1 : 0); }, n = c => count01(c * q);
  const v = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), col = new THREE.Color(), quat = new THREE.Quaternion(), m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), sunCol = new THREE.Color();
  const floorAt = (x, z) => G.world?.heightAt?.(x, z) || 0, eyeDist = p => G.camera.position.distanceTo(p);
  const later = []; // {at, fn}: only for multi-stage deaths
  const recent = []; for (let i = 0; i < 8; i++) recent.push({ x: 0, y: 0, z: 0, t: -9, k: '' });

  const puff = (t, x, y, z, vx, vy, vz, life, s0, s1, C, al, drag, rise, heat, cell, rot = R() * TAU, spin = rnd(-.5, .5)) => puffs.add(t, x, y, z, vx, vy, vz, life, s0, s1, C[0], C[1], C[2], al, drag, rise, heat, cell, rot, spin);
  const hot = (t, x, y, z, vx, vy, vz, life, w, k = 1, r = 9, g = 4.2, bl = 1.2, st = .035, grav = 15) => sparks.add(t, x, y, z, vx, vy, vz, life, r * k, g * k, bl * k, w, grav, floorAt(x, z) + .02, st, 0);
  const clod = (t, x, y, z, vx, vy, vz, life, w, C, k = 1) => sparks.add(t, x, y, z, vx, vy, vz, life, C[0] * k, C[1] * k, C[2] * k, w, 15, floorAt(x, z) + .02, 0, 1);

  let soil = GROUND.snow; const where = {};
  function biomeIdAt(x, z) { const w = G.world; let b = null; if (typeof w?.biomeAt === 'function') b = w.biomeAt(x, z, where); b ??= w?.biome; return (typeof b === 'string' ? b : b?.id ?? b?.name ?? 'frost').toLowerCase(); }
  const readSoil = (x, z, surface) => (soil = soilFor(biomeIdAt(x, z), surface ?? G.world?.surfaceAt?.(x, z)));
  G.bus.on('world:ready', () => F.reset());

  // What the blast stands on: colour of thrown earth and the plane to mark
  const under = { y: 0, n: new THREE.Vector3(0, 1, 0), near: false };
  function probe(p, reach) {
    under.y = floorAt(p.x, p.z); under.n.copy(UP); let surf; a.copy(p); a.y += .6; b.set(0, -1, 0); let h = null; try { h = G.world.raycast?.(a, b, reach + 1.2); } catch { /* world still loading */ }
    if (h?.point) { under.y = h.point.y; if (h.normal) under.n.copy(h.normal); surf = h.surface; } readSoil(p.x, p.z, surf);
    under.near = p.y - under.y < reach; return under;
  }

  function blast(p, radius, kind, o = BLAST[kind] ?? BLAST.rocket, t0 = now) {
    const S = clamp(radius, 1, 14) * .92, dens = clamp(.35 + S * .13, .4, 1.1) * (eyeDist(p) > 70 ? .6 : 1), n = c => count01(c * q * dens), g = probe(p, S * .55), x = p.x, z = p.z, y = g.near ? Math.max(p.y, g.y + S * .10) : p.y, gy = g.y, near = g.near, T = o.tint ?? [1, 1, 1], air = near ? .25 : 1;
    const gs = soil, top = gs.soft ? .6 : .25, earth = () => R() < top ? gs.loose : R() < .5 ? gs.dust : gs.dirt;
    // 1 the instant: a hot core and a ragged star, gone in under a tenth of a second
    flash.add(t0, x, y + S * .1, z, 0, 1, 0, .09, 7 * T[0], 4.2 * T[1], 1.9 * T[2], S * .42, 2); flash.add(t0, x, y + S * .1, z, 0, 1, 0, .065, 7 * T[0], 4 * T[1], 1.8 * T[2], S * .62, 0, 1);
    light(p, o.lc, o.light * S * S * .9, S * 5.5, .16 + S * .055, near ? 1 + S * .16 : 0);
    if (near) {
      // 2 skirt of dust and snow running along the ground
      const ring = n(o.dust), a0 = R(); for (let i = 0; i < ring; i++) { const an = (i + a0 + R() * .7) / ring * TAU, sp = S * rnd(1.4, 5.0), C = earth(); puff(t0 + .015, x + Math.cos(an) * S * .22, gy + S * .05, z + Math.sin(an) * S * .22, Math.cos(an) * sp, S * rnd(.05, .4), Math.sin(an) * sp, rnd(.9, 1.7) + S * .06, S * .08, S * rnd(.22, .46), C, .75, 3.9, .12, 0, R() < .7 ? thin() : billow()); }
      // 3 earth thrown up in spikes
      const cn = n(o.col * 1.5); for (let i = 0; i < cn; i++) { const an = R() * TAU, f = (i + R()) / cn, w = R() * (.42 - f * .25), sp = S * (.7 + 3.2 * f) * o.tall, C = earth(); puff(t0 + .01, x + Math.cos(an) * S * .12, gy + S * .06, z + Math.sin(an) * S * .12, Math.cos(an) * sp * w, sp, Math.sin(an) * sp * w, rnd(.7, 1.3) + S * .05, S * .08, S * rnd(.24, .42) * (1.15 - f * .5), C, .72 - f * .25, 2.8, -.9, 0, R() < .4 ? thin() : billow()); }
      const gn = n(o.col * .45); for (let i = 0; i < gn; i++) puff(t0, x + rnd(-.15, .15) * S, gy + S * .30 * o.tall, z + rnd(-.15, .15) * S, 0, S * 1.5 * o.tall, 0, rnd(.35, .6), S * .25, S * rnd(.6, .95) * Math.sqrt(o.tall), gs.soft && R() < .5 ? gs.loose : gs.dirt, .95, 2.6, -2.5, 0, grit(), rnd(-.45, .45), 0);
      const cl = n(o.clods * gs.fling); for (let i = 0; i < cl; i++) { const an = R() * TAU, up = rnd(.55, 1), sp = rnd(5, 10) + S * rnd(.4, 1.3); clod(t0, x, gy + .15, z, Math.cos(an) * sp * (1.15 - up), sp * up * Math.sqrt(o.tall), Math.sin(an) * sp * (1.15 - up), rnd(.9, 1.9), rnd(.02, .075), earth()); }
      if (gs.wet) { for (let i = 0, m = n(26); i < m; i++) { const an = R() * TAU, u = S * rnd(.5, 1.6); sparks.add(t0, x, gy + .1, z, Math.cos(an) * u, S * rnd(1, 2.4) * Math.sqrt(o.tall), Math.sin(an) * u, rnd(.5, 1.1), WATER[0], WATER[1], WATER[2], rnd(.01, .024), -11, -1e3, rnd(.03, .06), 3); } for (let i = 0, m = n(5); i < m; i++) { const an = R() * TAU; puff(t0 + .02, x, gy + S * .15, z, Math.cos(an) * S * 1.4, S * rnd(.6, 1.8), Math.sin(an) * S * 1.4, rnd(.7, 1.2), S * .12, S * rnd(.4, .6), WATER, .38, 3, -.6, 0, thin()); } }
      if (gs.hang > 1) for (let i = 0, m = n(6 * gs.hang); i < m; i++) { const an = R() * TAU; puff(t0 + rnd(.12, .5), x + Math.cos(an) * S * .5, gy + S * .1, z + Math.sin(an) * S * .5, Math.cos(an) * S * .7, S * rnd(.1, .35), Math.sin(an) * S * .7, rnd(1.6, 2.7) * gs.hang, S * .25, S * rnd(.6, .9), gs.dust, .34, 1.4, .25, 0, thin()); } // fine dust hangs
      if (gs.blades) for (let i = 0, m = n(26); i < m; i++) { const an = R() * TAU, u = S * rnd(.4, 1.2), k = rnd(.6, 1.3); sparks.add(t0, x, gy + .1, z, Math.cos(an) * u, S * rnd(.8, 1.9), Math.sin(an) * u, rnd(.8, 1.5), gs.blades[0] * k, gs.blades[1] * k, gs.blades[2] * k, rnd(.006, .012), -rnd(6, 9), -1e3, rnd(.02, .05), 3); }
      if (gs.hotspots) for (let i = 0, m = n(16); i < m; i++) sparks.add(t0 + R() * .2, x + rnd(-.5, .5) * S, gy + .2, z + rnd(-.5, .5) * S, rnd(-1.5, 1.5), rnd(1, 4), rnd(-1.5, 1.5), rnd(1.2, 2.6), 6, 1.6, .3, rnd(.010, .018), rnd(.1, .5), gy, 0, 2);
      ground.add(t0, v.set(x, gy, z), g.n, S * 1.35, 1, .42 + S * .02, 2.6 * T[0], 1.6 * T[1], .9 * T[2], .24, 1.2);
      if (o.scorch) { decals.add(t0 + .03, v, g.n, S * o.scorch, 3, 60, .95, .9, gs.tint); ground.add(t0 + .05, v, g.n, S * o.scorch * .7, 2, rnd(2, 3.4), 3, 1.1, .3, .8, .8); if (o.tall > 1.3) decals.add(t0, v, g.n, S * .9, 6, 50, .8, .9); }
      if (o.oil) decals.add(t0 + .1, v, g.n, S * .55, 4 + (R() * 2 | 0), 70, .95, .6);
    }
    // 4 fireball, drawn over the earth: fast lobes that brake hard, burn out from the inside and turn to soot
    const fire = n(o.fire), tight = clamp(.30 + o.fire * .06, .45, 1), fat = 1.28 - tight * .28;
    for (let i = 0; i < fire; i++) {
      const an = R() * TAU, el = near ? Math.asin(rnd(-.05, 1)) : Math.asin(rnd(-1, 1)), big = i < fire * .3, sp = S * (big ? rnd(.6, 1.6) : rnd(1.8, 4.3)) * tight, cx = Math.cos(an) * Math.cos(el), cy = Math.sin(el), cz = Math.sin(an) * Math.cos(el), dk = o.dark * rnd(.6, 1.1) + .35;
      puff(t0 + R() * .03, x + cx * S * .08 + rnd(-.16, .16) * S, y + cy * S * .08 + rnd(0, .14) * S, z + cz * S * .08 + rnd(-.16, .16) * S, cx * sp, cy * sp * 1.1, cz * sp, (rnd(.55, 1.05) + S * .05) * (.35 + .65 * tight), S * rnd(.12, .19) * fat, S * (big ? rnd(.46, .60) : rnd(.28, .46)) * fat, [SOOT[0] / dk, SOOT[1] / dk, SOOT[2] / dk], .95, 5.6, 1.6, o.heat * rnd(.8, 1.12), billow());
    }
    // 5 sparks and burning scrap
    const sn = n(o.sparks); for (let i = 0; i < sn; i++) { const an = R() * TAU, el = near ? rnd(.05, 1.45) : rnd(-1.4, 1.4), sp = rnd(7, 22) + S * 1.2; hot(t0, x, y, z, Math.cos(an) * Math.cos(el) * sp, Math.sin(el) * sp * .8, Math.sin(an) * Math.cos(el) * sp, rnd(.3, .9), rnd(.007, .018), rnd(.7, 1.5), 9 * T[0], 4.4 * T[1], 1.4 * T[2], rnd(.02, .05)); }
    throwScrap(t0, x, y, z, n(o.rock), 1, S, null, gy); throwScrap(t0, x, y, z, n(o.metal), 0, S, o.oil ? P.hostile2 : null, gy);
    const tr = n(o.trail); for (let i = 0; i < tr; i++) { // tails are laid along the arc in advance, each puff born when the lump gets there
      const an = R() * TAU, sp = rnd(5, 9) + S * .7, el = rnd(.55, 1.25), vx = Math.cos(an) * Math.cos(el) * sp, vy = Math.sin(el) * sp, vz = Math.sin(an) * Math.cos(el) * sp, end = rnd(.55, 1.1);
      for (let t = .03; t < end; t += .045) { const py = y + vy * t - 7.5 * t * t; if (py < gy) break; const f = t / end; puff(t0 + t, x + vx * t, py, z + vz * t, vx * .08, .4, vz * .08, rnd(.6, 1.3), .09 + S * .012, rnd(.26, .5) + S * .03, SOOT, .6 * (1 - f * .7), 1.5, .5, .75 * (1 - f * 1.3), billow()); }
      sparks.add(t0, x, y, z, vx, vy, vz, end * 1.1, 10, 4, 1, .05, 15, gy, .03, 0);
    }
    // 6 what stays: a dark column the sun can catch, and embers drifting out of it
    const sm = n(o.smoke * 1.6); for (let i = 0; i < sm; i++) { const f = i / sm, an = R() * TAU, k = rnd(.7, 1.6) * (1.25 - o.dark * .45); puff(t0 + .06 + f * .7 * R(), x + Math.cos(an) * S * .22 * (1 - f * .5), y + S * f * .45, z + Math.sin(an) * S * .22 * (1 - f * .5), Math.cos(an) * S * .35 * (1 - f), S * (.10 + f * .75) * rnd(.8, 1.2), Math.sin(an) * S * .35 * (1 - f), rnd(2.6, 4.4) + S * .22, S * rnd(.14, .22), S * rnd(.42, .74), [.090 * k, .087 * k, .090 * k], .9, 1.2, rnd(.25, .8) * (.5 + f), .42 * (1 - f), billow()); }
    const em = n(o.ember); for (let i = 0; i < em; i++) sparks.add(t0 + rnd(.05, .5), x + rnd(-.4, .4) * S, y + rnd(0, .5) * S, z + rnd(-.4, .4) * S, rnd(-1.6, 1.6), rnd(.6, 3), rnd(-1.6, 1.6), rnd(1.2, 3.2), 7, 2.3, .5, rnd(.012, .024), rnd(.1, .6), gy, 0, 2);
    if (o.late) for (let i = 0; i < o.late; i++) later.push({ at: t0 + rnd(.12, .5), x: x + rnd(-.5, .5) * S, y: y + rnd(0, .4) * S, z: z + rnd(-.5, .5) * S, r: radius * .5, k: 'enemy' });
    G.post?.shock?.(p, S * 1.7, clamp(S / 6, .3, 1) * air + .1); const ed = eyeDist(p); if (ed < S * 2.2) G.post?.pulse?.('flash', clamp((1 - ed / (S * 2.2)) * .8, 0, .7));
  }

  function throwScrap(t0, x, y, z, count, rock, S, tint, gy) {
    for (let i = 0; i < count; i++) {
      const an = R() * TAU, el = rnd(.35, 1.35), sp = rnd(4, 9) + S * rnd(.3, .9); if (tint != null) col.set(tint); else if (rock) col.setRGB(2.2, 2.2, 2.2); else col.set(R() < .45 ? P.bone : R() < .5 ? P.orange : P.steel); const k = rnd(.7, 1.1);
      scrap.add(t0, x, y + .1, z, Math.cos(an) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(an) * Math.cos(el) * sp, rnd(3, 6), rock ? 5 + (R() * 3 | 0) : R() * 5 | 0, (rock ? rnd(.4, 1.3) : rnd(.5, 1.25)) * (.55 + S * .11), col.r * k, col.g * k, col.b * k, rnd(6, 18), gy);
    }
  }

  function light(pos, color = 0xffffff, intensity = 20, range = 10, life = .1, lift = 0) {
    let best = pool[0], s = Infinity; for (const e of pool) { const w = e.t >= e.life ? -1 : e.now; if (w < s) { s = w; best = e; } } if (s > intensity) return;
    best.t = 0; best.life = Math.max(life, .02); best.i0 = best.now = intensity; best.l.color.set(color); best.l.distance = range; best.l.position.copy(pos); best.l.position.y += lift; best.l.intensity = intensity;
  }

  const fine = [0, 0, 0], airy = (C, k = 1.45) => { fine[0] = C[0] * k; fine[1] = C[1] * k; fine[2] = C[2] * k; return fine; }; // dust in the air catches more light than the ground it came from
  const IMPACT_SOUND = { armor: 'metal', building: 'metal', shield: 'metal', ground: 'dirt', ice: 'ore', water: 'mud' };
  // Bullets carry only 'enemy'; the crewed Dredge is a vehicle, so hits near it ring like steel
  function onDredge(p) { const L = G.enemies?.list; if (L?.length) for (let i = 0; i < L.length; i++) { const e = L[i]; if (e.def?.boss && Math.abs(e.pos.x - p.x) < 9 && Math.abs(e.pos.z - p.z) < 9) return true; } return false; }
  // Water thrown off wet ground: a crown of droplets and a breath of spray
  function splash(p, size, drops) {
    for (let i = 0; i < drops; i++) { const an = R() * TAU, u = size * rnd(1.2, 3.4); sparks.add(now, p.x, p.y + .03, p.z, Math.cos(an) * u, size * rnd(2.6, 5.4), Math.sin(an) * u, rnd(.3, .6), WATER[0], WATER[1], WATER[2], rnd(.002, .006), -11, -1e3, rnd(.008, .018), 3); }
    puff(now, p.x, p.y + .04, p.z, 0, size * 2.2, 0, rnd(.25, .4), size * .12, size * rnd(.42, .6), WATER, .30, 3, -2, 0, grit(), rnd(-.3, .3), 0); puff(now, p.x, p.y + .05, p.z, 0, size, 0, rnd(.4, .7), size * .15, size * .6, WATER, .13, 3, .1, 0, thin());
  }
  // One-frame marks queued by other modules and drawn in update()
  const marks = []; for (let i = 0; i < 40; i++) marks.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), k: 0, s: 0 }); let nMarks = 0;
  const queue = (kind, p, e, s) => { if (nMarks < marks.length) { const m = marks[nMarks++]; m.k = kind; m.a.copy(p); if (e) m.b.copy(e); m.s = s; } };
  const rings = []; for (let i = 0; i < 12; i++) rings.push({ x: 0, z: 0, end: -9 });

  const shotNo = [0, 0, 0]; let boltNo = 0;
  const trails = new Map(), glints = []; for (let i = 0; i < 48; i++) glints.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, r: 1, g: 1, b: 1, to: null });
  let lastPlaced = -1;

  const F = {
    scene,
    muzzle(pos, dir, kind = 'kestrel', { vm = false } = {}) {
      const M = MUZZLE[kind] ?? MUZZLE.kestrel, sys = vm ? hand : flash, life = M.life * rnd(.85, 1.2), sz = rnd(.85, 1.2); let scale = 1, dim = 1; a.copy(pos); d.copy(dir).normalize(); c.copy(pos); b.copy(d);
      if (vm) { // a = where it is drawn in the gun scene, c/b = where that is in the world
        const vc = G.vmCamera; let cam = G.camera; if (G.view === 'fps' && G.player?.applyCamera) { ref.fov = cam.fov; G.player.applyCamera(ref); cam = ref; } const f = Math.tan(cam.fov * .00872665) / Math.tan(vc.fov * .00872665);
        if (a.distanceTo(cam.position) < a.distanceTo(vc.position)) { vc.updateMatrixWorld(); quat.copy(cam.quaternion).invert(); a.sub(cam.position).applyQuaternion(quat); a.x /= f; a.y /= f; d.applyQuaternion(quat); a.applyMatrix4(vc.matrixWorld); d.transformDirection(vc.matrixWorld); }
        else { vc.updateMatrixWorld(); c.applyMatrix4(vc.matrixWorldInverse); c.x *= f; c.y *= f; c.applyQuaternion(cam.quaternion).add(cam.position); b.transformDirection(vc.matrixWorldInverse).applyQuaternion(cam.quaternion); }
        const ads = G.player?.adsT ?? 0; scale = clamp(a.distanceTo(vc.position) / .75, .45, 1.15) * .72 * (1 - .66 * ads); dim = 1 - .5 * ads; // same look at any muzzle distance, and out of the way when aiming
      }
      const r = M.c[0] * dim, g = M.c[1] * dim, bl = M.c[2] * dim, s = M.star * sz * scale; sys.add(now, a.x, a.y, a.z, d.x, d.y, d.z, life, r, g, bl, s, 0, (M.brake ? 2 : 1) * s, M.brake ? Math.PI / 4 + rnd(-.14, .14) : R() * TAU);
      if (M.len) for (let i = 0; i < (vm ? 1 : 2); i++) sys.add(now, a.x, a.y, a.z, d.x, d.y, d.z, life * 1.1, r, g, bl, M.w * sz * scale, 1, M.len * rnd(.75, 1.2) * scale);
      if (M.side && dim > .7) for (const k of [1, -1]) { v.crossVectors(d, UP).normalize().multiplyScalar(k).addScaledVector(d, -.35).normalize(); sys.add(now, a.x, a.y, a.z, v.x, v.y, v.z, life, r, g, bl, M.w * .8 * scale, 1, M.len * .55 * scale); }
      const far = vm ? 0 : eyeDist(pos); if (far < 45) light(c, M.lc ?? 0xffa860, M.light * sz, vm ? 14 + M.light * .03 : 9 + M.light * .05, vm ? .05 + life * .7 : .05 + life * .5, vm ? .12 : 0);
      if (far > 60) return; const sm = n(M.smoke * (vm ? .8 : 1)), so = vm ? .08 : .30;
      for (let i = 0; i < sm; i++) { const k = rnd(.4, 2.4) * (1 + M.smoke * .18); puff(now + R() * .03, c.x + b.x * so, c.y + b.y * so, c.z + b.z * so, b.x * k + rnd(-.2, .2), b.y * k + rnd(-.1, .3), b.z * k + rnd(-.2, .2), (rnd(.5, 1.1) + M.smoke * .12) * (vm ? .7 : 1), .02 + M.w * .25, rnd(.14, .28) * (1 + M.smoke * .28) * (vm ? .55 : 1), STEAM, (.13 + M.smoke * .03) * (vm ? .55 : 1), 3, .5, 0, R() < .5 ? thin() : billow()); }
      if (M.back) for (let i = 0, k = n(6); i < k; i++) { const u = rnd(3, 9); puff(now, c.x - b.x * 1.1, c.y - b.y * 1.1, c.z - b.z * 1.1, -b.x * u + rnd(-1, 1), -b.y * u + rnd(-.6, 1), -b.z * u + rnd(-1, 1), rnd(.6, 1.3), .1, rnd(.4, .8), STEAM, .4, 4, .5, .4, billow()); }
      if (M.sparks) for (let i = 0, k = n(M.sparks); i < k; i++) { const u = rnd(8, 22); hot(now, c.x + b.x * .1, c.y + b.y * .1, c.z + b.z * .1, b.x * u + rnd(-3, 3), b.y * u + rnd(-2, 3), b.z * u + rnd(-3, 3), rnd(.1, .28), .006, .8); }
    },

    // One round in four (three for the enemy) carries a tracer; the others are a breath of disturbed air you only catch against something dark.
    // A gun shooting at the sky: fat red-hot rounds you can follow all the way up, each going off by itself past the target.
    stream(p, e) {
      const L = p.distanceTo(e); if (L < 3) return; d.copy(e).sub(p).divideScalar(L); const s = Math.min(L * .3, 1.4), T = L / 430; lines.add(now, p.x + d.x * s, p.y + d.y * s, p.z + d.z * s, e.x, e.y, e.z, T + .03, 17, 3.1, .55, .11 + Math.min(.15, L * .0013), 0, 430, 8);
      if (R() < .5) { flash.add(now + T, e.x, e.y, e.z, 0, 1, 0, .09, 7, 4.4, 2.2, rnd(.5, 1.1), 2); if (R() < .4) puff(now + T, e.x, e.y, e.z, rnd(-.5, .5), rnd(-.2, .5), rnd(-.5, .5), rnd(.8, 1.4), .2, rnd(.7, 1.2), [.36, .35, .34], .4, 2, .1, 0, thin()); }
    },
    tracer(p, e, kind = 'player') {
      const L = p.distanceTo(e); if (L < 3) return; d.copy(e).sub(p).divideScalar(L); const s = Math.min(L * .3, 1.6), x = p.x + d.x * s, y = p.y + d.y * s, z = p.z + d.z * s;
      if (kind === 'heavy') { lines.add(now, x, y, z, e.x, e.y, e.z, L / 520 + .03, 4.6, 3.3, 1.7, .020, 0, 520, 5); lines.add(now, x, y, z, e.x, e.y, e.z, .8, .30, 0, 0, .022, 2); return; } // .50: a short trail of vapour
      const foe = kind === 'enemy', lit = shotNo[kind === 'turret' ? 1 : foe ? 2 : 0]++ % (foe ? 3 : 4) === 0;
      if (lit) lines.add(now, x, y, z, e.x, e.y, e.z, L / 340 + .02, 3.6, foe ? 2.0 : 2.25, foe ? .70 : .90, .014, 0, 340, foe ? 2.6 : 3.2); else lines.add(now, x, y, z, e.x, e.y, e.z, L / 420 + .02, .42, .35, .25, .008, 0, 420, 2.4);
    },

    impact(p, nrm, surface = 'rock') {
      const N = nrm ?? UP, x = p.x + N.x * .02, y = p.y + N.y * .02, z = p.z + N.z * .02, far = eyeDist(p); if (far > 150) return; impacts++; const k = (far > 45 ? .4 : 1) * (impacts > 10 ? .4 : 1), sound = surface, Z = (1.55 + Math.min(1.5, Math.max(0, far - 8) / 24)) * F.calibre, lift = Math.sqrt(Z); // a strike 40 m out has to read as clearly as one at your feet
      const jet = (s, w) => { v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(w).add(N).normalize().multiplyScalar(s); return v; };
      const mark = (cell, size, life, tint) => decals.add(now, p, N, size * rnd(.85, 1.2), cell, life, .95, .12, tint), ping = (size, col) => flash.add(now, x, y, z, N.x, N.y, N.z, .055, col?.[0] ?? 8, col?.[1] ?? 5, col?.[2] ?? 2.4, size * rnd(.8, 1.2), 0, 1);
      const spray = (m, lo, hi, w, bright) => { for (let i = 0; i < m; i++) { jet(rnd(lo, hi), w); hot(now, x, y, z, v.x, v.y, v.z, rnd(.16, .5), rnd(.004, .009), rnd(.7, 1.5) * bright); } };
      if (surface === 'enemy' && onDredge(p)) surface = 'armor';
      if (surface === 'enemy') { // a person in heavy gear: dust beaten out of cloth, a few threads, sometimes the plate underneath
        for (let i = 0, m = Math.max(1, n(3 * k)); i < m; i++) { jet(rnd(.7, 2.4), .55); puff(now, x, y, z, v.x, v.y, v.z, rnd(.28, .55), .05, rnd(.16, .30), CLOTH, i ? .5 : .75, 4.6, .1, 0, i ? thin() : billow()); }
        for (let i = 0, m = n(5 * k); i < m; i++) { jet(rnd(.8, 2.6), .9); const c = rnd(.4, 1.3); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.35, .8), .055 * c, .052 * c, .050 * c, rnd(.003, .005), -rnd(3, 6), -1e3, rnd(.02, .045), 3); }
        if (R() < .45) { ping(.05); spray(n(4 * k), 2.5, 8, .8, .9); }
      } else if (surface === 'armor') { // shield, helmet, hull: it rings
        ping(.15, [10, 7, 4]); ping(.07, [12, 10, 7]); spray(n(13 * k), 4, 13, .8, 1.2); if (R() < .5 * k) { jet(rnd(28, 46), .7); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.16, .3), 12, 7, 3, .008, 6, -1e3, .04, 0); }
        puff(now, x, y, z, N.x, N.y, N.z, rnd(.25, .45), .03, .16, STEAM, .3, 4, .4, 0, thin());
      } else if (surface === 'shield') {
        ground.add(now, p, N, .75, 4, .34, 9, 1.8, .9, 1, .5); ping(.16, [9, 3, 1.6]); spray(n(4 * k), 4, 11, 1, 1);
      } else if (surface === 'metal' || surface === 'building') {
        ping(.13 * lift, [10, 6.4, 3.2]); ping(.055, [13, 11, 8]); spray(n(10 * k), 4, 13, .8, 1.25); for (let i = 0, m = n(3 * k); i < m; i++) { jet(rnd(5, 9), .5); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.45, .85), 9, 4.6, 1.5, rnd(.006, .011) * lift, 15, floorAt(x, z) + .02, .028, 0); } if (R() < .34 * k) { jet(rnd(26, 44), .8); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.16, .3), 12, 7, 3, .008, 6, -1e3, .04, 0); }
        puff(now, x, y, z, N.x * .7, N.y * .7, N.z * .7, rnd(.35, .6), .03, .20 * Z, DUST, .38, 3, .5, 0, thin()); mark(1, .055 * F.calibre, 30);
      } else if (surface === 'ice' || surface === 'water') { splash(p, .7, n(10 * k)); for (let i = 0, m = n(6 * k); i < m; i++) { jet(rnd(2, 6), .7); clod(now, x, y, z, v.x, v.y, v.z, rnd(.4, .9), rnd(.006, .018), STEAM, .9); } if (surface === 'ice') mark(6, .22, 30); }
      else {
        const s = readSoil(x, z, surface);
        if (s.wet) { // wet ground: a heavy little crown of mud and water, nothing that hangs
          splash(p, .62 * (k < 1 ? .7 : 1), n(14 * k)); for (let i = 0, m = n(9 * k); i < m; i++) { jet(rnd(1.4, 4.4), .7); clod(now, x, y, z, v.x, v.y, v.z, rnd(.35, .8), rnd(.008, .026), i & 1 ? s.loose : s.dirt); }
          puff(now, x + N.x * .1, y + N.y * .1, z + N.z * .1, N.x * 1.4, N.y * 1.4, N.z * 1.4, .30, .07, rnd(.28, .42), s.loose, .9, 3, -2, 0, grit(), rnd(-.4, .4), 0); mark(2, .10, 24, s.tint);
        } else if (s.soft) { // loose ground: a jet straight up, a skirt, and grains or clods depending on what it is
          const g = Math.sqrt(s.hang); for (let i = 0, m = n(3 * k); i < m; i++) { jet(rnd(1, 3.6), .45); puff(now, x, y, z, v.x * lift, v.y * lift, v.z * lift, rnd(.4, .85) * s.hang, .05, rnd(.20, .40) * g * Z, airy(s.dust, i ? 1.3 : 1.6), i ? .7 : .9, 4.5, s === GROUND.snow ? -.5 : .15, 0, i ? thin() : billow()); }
          puff(now, x + N.x * .1, y + N.y * .1, z + N.z * .1, N.x * 2.3 * g * lift, N.y * 2.3 * g * lift, N.z * 2.3 * g * lift, .36, .09, rnd(.38, .56) * g * Z, airy(s.loose, 1.5), 1, 3, -1.9, 0, grit(), rnd(-.4, .4), 0); puff(now + .015, x + N.x * .16, y + N.y * .16, z + N.z * .16, N.x * 3.4 * lift, N.y * 3.4 * lift, N.z * 3.4 * lift, .30, .05, rnd(.22, .34) * Z, s.dirt, .95, 4, -2.4, 0, grit(), rnd(-.4, .4), 0);
          for (let i = 0, m = n(8 * k * s.fling); i < m; i++) { jet(rnd(1.8, 5.6) * lift, .6); clod(now, x, y, z, v.x, v.y, v.z, rnd(.35, .8), rnd(.008, .024), i & 1 ? s.dirt : s.loose, .9); }
          if (s.blades) for (let i = 0, m = n(7 * k); i < m; i++) { jet(rnd(1.2, 3.4), .8); const c = rnd(.6, 1.4); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.5, 1), s.blades[0] * c, s.blades[1] * c, s.blades[2] * c, rnd(.003, .006), -rnd(4, 7), -1e3, rnd(.012, .03), 3); }
          mark(2, .11, 24, s.tint);
        } else if (s.chips) { // wood: pale splinters along the grain, a breath of sawdust
          for (let i = 0, m = Math.max(2, n(11 * k)); i < m; i++) { jet(rnd(1.5, 6), .8); const c = rnd(.6, 1.3); sparks.add(now, x, y, z, v.x, v.y, v.z, rnd(.35, .8), s.chips[0] * c, s.chips[1] * c, s.chips[2] * c, rnd(.003, .008), -rnd(8, 13), -1e3, rnd(.010, .026), 3); }
          for (let i = 0, m = n(2 * k); i < m; i++) { jet(rnd(.7, 2), .5); puff(now, x, y, z, v.x, v.y, v.z, rnd(.35, .7), .03, rnd(.12, .24), s.dust, .5, 4, .1, 0, thin()); } mark(0, .055, 40, s.tint);
        } else {
          const ore = surface === 'ore'; for (let i = 0, m = n(3 * k); i < m; i++) { jet(rnd(.8, 3), .5); puff(now, x, y, z, v.x * lift, v.y * lift, v.z * lift, rnd(.5, 1.05) * s.hang, .05, rnd(.20, .42) * Z, airy(s.dust, i ? 1.3 : 1.6), .85, 4, .1, 0, i ? thin() : billow()); }
          puff(now, x + N.x * .06, y + N.y * .06, z + N.z * .06, N.x * 3.2 * lift, N.y * 3.2 * lift, N.z * 3.2 * lift, .34, .06, rnd(.28, .42) * Z, airy(s.loose, 1.5), 1, 5, -.8, 0, grit(), rnd(-.4, .4), 0); ping(.05, [5, 3.4, 1.8]);
          for (let i = 0, m = n(9 * k); i < m; i++) { jet(rnd(2.4, 7.5), .7); clod(now, x, y, z, v.x, v.y, v.z, rnd(.45, 1), rnd(.007, .026) * lift, i & 1 ? s.loose : s.dirt, 1.1); }
          for (let i = 0, m = n((ore ? 4 : 2) * k); i < m; i++) { jet(rnd(3, 8), .8); hot(now, x, y, z, v.x, v.y, v.z, rnd(.1, .28), .005, .7); }
          if (ore) for (let i = 0, m = n(4 * k); i < m; i++) { jet(rnd(2, 6), .8); hot(now, x, y, z, v.x, v.y, v.z, rnd(.25, .5), .004, .5, 5, 6, 6.5); } mark(0, .085 * F.calibre, 30, s.tint);
        }
      }
      if (sound !== 'enemy' && far < 40 && now - F._snd > .045) { F._snd = now; G.audio?.play?.('impact_' + (IMPACT_SOUND[sound] ?? sound), { pos: p }); }
    },
    _snd: -9,
    calibre: 1, // how big the round in the air is: weapons.js sets it around its own shots

    explosion(p, radius = 5, kind = 'rocket') {
      for (const r of recent) if (now - r.t < .08 && r.k === kind && (r.x - p.x) ** 2 + (r.y - p.y) ** 2 + (r.z - p.z) ** 2 < 1.5) return; const slot = recent.shift(); slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.t = now; slot.k = kind; recent.push(slot);
      if (kind === 'boss') { // the hull goes at once, the reactor a beat later and higher, then whatever is left cooks off
        const gy = floorAt(p.x, p.z), H = Math.max(3, radius * .7), at = (t, x, y, z, r, k) => later.push({ at: now + t, x: p.x + x, y: gy + y, z: p.z + z, r, k });
        blast(p, radius, 'boss'); ring3(p, radius); at(.24, rnd(-1, 1), H * 1.1, rnd(-1, 1), radius * .75, 'boss'); for (let i = 0; i < 7; i++) at(.5 + i * .19 + R() * .1, rnd(-.8, .8) * radius, rnd(.1, .7) * H, rnd(-.8, .8) * radius, radius * rnd(.22, .4), i % 3 ? 'enemy' : 'building'); return;
      }
      blast(p, radius, kind);
    },

    sparks(p, dir, count = 8) { d.copy(dir ?? UP); if (d.lengthSq() > 1e-6) d.normalize(); for (let i = 0, m = n(count); i < m; i++) { const s = rnd(2.5, 9); hot(now, p.x, p.y, p.z, (d.x + rnd(-.6, .6)) * s, (d.y + rnd(-.5, .7)) * s, (d.z + rnd(-.6, .6)) * s, rnd(.25, .75), rnd(.004, .010), rnd(.7, 1.4)); } },
    smoke(p, size = 1, life = 2, color = 0x3a3a3e) { col.set(color); const m = Math.max(1, n(3)); for (let i = 0; i < m; i++) puff(now + i * .05, p.x + rnd(-.2, .2) * size, p.y + rnd(0, .2) * size, p.z + rnd(-.2, .2) * size, rnd(-.4, .4), rnd(.3, 1) * size * .7, rnd(-.4, .4), life * rnd(.7, 1.15), size * .22, size * rnd(.6, .95), [col.r, col.g, col.b], .55, 1.4, .8, 0, billow()); },
    dust(p, size = 1) { const s = Math.min(size, 6), m = Math.max(2, n(5 * Math.sqrt(s))), C = probe(p, 2) && R() < .5 ? soil.loose : soil.dust; if (soil.wet && s < 1.6) { splash(p, .3 + s * .3, n(4)); return; } for (let i = 0; i < m; i++) { const an = R() * TAU, u = s * rnd(.8, 2.2); puff(now, p.x + Math.cos(an) * s * .15, p.y + .05, p.z + Math.sin(an) * s * .15, Math.cos(an) * u, rnd(.1, .7) * s, Math.sin(an) * u, rnd(.5, 1.1) + s * .1, s * .10, s * rnd(.32, .55), C, .5, 3.6, .1, 0, R() < .7 ? thin() : billow()); } },
    debris(p, count = 6, color = null, force = 6) { const gy = floorAt(p.x, p.z); if (color != null) col.set(color); for (let i = 0, m = n(count); i < m; i++) { const an = R() * TAU, u = force * rnd(.3, 1), k = rnd(.7, 1.1), C = color != null ? col : col.set(P.steel); scrap.add(now, p.x + rnd(-.2, .2), p.y + rnd(0, .3), p.z + rnd(-.2, .2), Math.cos(an) * u * .8, u * rnd(.5, 1.1), Math.sin(an) * u * .8, rnd(2, 5), R() * 5 | 0, rnd(.35, .95), C.r * k, C.g * k, C.b * k, rnd(6, 20), gy); } },

    arc(pts) {
      if (!pts || pts.length < 2) return;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1], L = A.distanceTo(B), seg = clamp(Math.ceil(L / .34), 5, 30);
        for (let s = 0; s < 2; s++) { // two strikes a few frames apart, each its own path: slow wander plus fine jitter
          const t0 = now + s * .07 + i * .025, life = rnd(.10, .17), W = Math.min(.85, L * .09), p1 = R() * 9, p2 = R() * 9, p3 = R() * 9, k1 = rnd(3, 6), k2 = rnd(3, 6); let px = A.x, py = A.y, pz = A.z;
          for (let j = 1; j <= seg; j++) {
            const f = j / seg, e = Math.sin(f * Math.PI), w = j === seg ? 0 : W * (.35 + e * .65), z0 = .32 * w, x = A.x + (B.x - A.x) * f + (Math.sin(f * k1 * 2 + p1) - Math.sin(p1) * (1 - f)) * w * e + rnd(-z0, z0), y = A.y + (B.y - A.y) * f + Math.sin(f * k2 * 2 + p2) * w * e + e * L * .05 + rnd(-z0, z0), z = A.z + (B.z - A.z) * f + Math.sin(f * k1 * 1.7 + p3) * w * e + rnd(-z0, z0);
            lines.add(t0, px, py, pz, x, y, z, life, 2.6, 5.6, 10, s ? .035 : .06, 1);
            if (s === 0 && R() < .16) { let bx = x, by = y, bz = z; const ux = rnd(-.34, .34), uy = rnd(-.4, .12), uz = rnd(-.34, .34); for (let k = 0; k < 4; k++) { const ex = bx + ux + rnd(-.14, .14), ey = by + uy + rnd(-.14, .14), ez = bz + uz + rnd(-.14, .14); lines.add(t0, bx, by, bz, ex, ey, ez, life * .7, 1.8 / (1 + k * .6), 3.8 / (1 + k * .6), 7 / (1 + k * .6), .022, 1); bx = ex; by = ey; bz = ez; } }
            px = x; py = y; pz = z;
          }
        }
        flash.add(now + i * .025, B.x, B.y, B.z, 0, 1, 0, .10, 2.4, 5, 9, .42, 0, 1); for (let k = 0, m = n(7); k < m; k++) { const s = rnd(2, 7), an = R() * TAU; hot(now + i * .025, B.x, B.y, B.z, Math.cos(an) * s, rnd(0, 5), Math.sin(an) * s, rnd(.2, .5), .006, 1, 5, 7, 10); }
        if (i < 2) light(B, 0x9fd0ff, 120, 13, .16);
      }
      flash.add(now, pts[0].x, pts[0].y, pts[0].z, 0, 1, 0, .12, 3, 6, 10, .5, 0, 1); light(pts[0], 0x9fd0ff, 160, 16, .18);
    },

    shell(p, vel, kind = 'kestrel') { const i = kind === 'brute' || kind === 'shells' ? 1 : kind === 'longbow' || kind === 'heavy' ? 2 : 0, s = kind === 'sidekick' || kind === 'pistol' ? .8 : kind === 'turret' ? 1.6 : 1; brass.add(now, p.x, p.y, p.z, vel.x + rnd(-.3, .3), vel.y + rnd(-.3, .3), vel.z + rnd(-.3, .3), rnd(5, 7), i, s, 1, 1, 1, rnd(18, 40), G.world?.groundAt?.(p.x, p.z) ?? floorAt(p.x, p.z), 14, .4); },
    magazine(p, vel, part = 1) { mags.add(now, p.x, p.y, p.z, vel.x, vel.y, vel.z, 14, part, 1, 1, 1, 1, (R() < .5 ? -1 : 1) * rnd(3, 7), G.world?.groundAt?.(p.x, p.z, p.y) ?? floorAt(p.x, p.z), 14, .24); },
    wisp(p, dir, k = 1) { if (q < .3 || k < .05) return; const u = rnd(.12, .4); puff(now, p.x + dir.x * .04, p.y + dir.y * .04, p.z + dir.z * .04, dir.x * u + rnd(-.05, .05), dir.y * u + rnd(.05, .2), dir.z * u + rnd(-.05, .05), rnd(.7, 1.25), .014, rnd(.09, .17), STEAM, .46 * k, 2.2, .6, 0, thin(), R() * TAU, rnd(-1.4, 1.4)); },
    light,
    beam(p, e, color = 0xffd9a0, life = .25) { col.set(color); const { r, g, b: bl } = col; lines.add(now, p.x, p.y, p.z, e.x, e.y, e.z, life, 10 * r, 10 * g, 10 * bl, .32, 3); lines.add(now, p.x, p.y, p.z, e.x, e.y, e.z, life * 2.2, 1.1 * r, 1.1 * g, 1.1 * bl, 1.5, 3); },
    incoming(p, r = 4, seconds = 1.6, shadow = 1) {
      let old = rings[0]; for (const k of rings) { if (k.end > now && (k.x - p.x) ** 2 + (k.z - p.z) ** 2 < 4) return; if (k.end < old.end) old = k; } old.x = p.x; old.z = p.z; old.end = now + seconds * .8;
      const g = readSoil(p.x, p.z), lit = .30 + .26 * Math.min(2.4, FX.uSunCol.value.g) * Math.max(FX.uSun.value.y, .15), C = g === GROUND.snow || g === GROUND.sand ? g.dirt : g.dust, y = floorAt(p.x, p.z); v.set(p.x, y, p.z);
      ground.add(now, v, UP, r, 5, seconds + .12, C[0] * lit, C[1] * lit, C[2] * lit, shadow, 1.6);
      if (shadow > .5) for (let i = 0, m = n(9); i < m; i++) { const an = R() * TAU, u = r * rnd(.3, .95), t = seconds * rnd(.55, 1); puff(now + t, p.x + Math.cos(an) * u, y + .05, p.z + Math.sin(an) * u, Math.cos(an) * .5, rnd(.1, .4), Math.sin(an) * .5, rnd(.5, .9), .08, rnd(.25, .5), g.dust, .28, 3, .1, 0, thin()); }
    },
    ring(p, r = 3, color = 0xffffff, life) {
      col.set(color); if (r >= 3 && col.r > .6 && col.b < .15 && col.g < .30) {
        if (col.g < .1) return F.incoming(p, r, life ?? 2.4, 1); const y = floorAt(p.x, p.z); F.incoming(p, r, life ?? 3.2, 0); // friendly fire mission: orange signal smoke on the spot
        for (let i = 0, m = Math.max(10, n(26)); i < m; i++) { const f = i / m; puff(now + f * 2.6, p.x + rnd(-.1, .1), y + .1, p.z + rnd(-.1, .1), rnd(-.4, .4), rnd(1.2, 2), rnd(-.4, .4), rnd(1.8, 3), .10, rnd(.7, 1.3), [.62, .20, .045], .8, 1.4, .9, 0, billow()); } return;
      }
      ground.add(now, v.copy(p), UP, r, 1, life ?? .35 + r * .05, col.r, col.g, col.b, .45, Math.max(1.2, r * .35));
    },

    glint(p, strength = 1) { if (p && strength > .01) queue(0, p, null, strength); },
    laser(p, e, strength = 1) { if (p && e && strength > .01) queue(1, p, e, strength); },
    charge(p, left = 3) { if (p) queue(2, p, null, left); },
    splash(p, size = 1) { splash(p, size, n(12)); },

    trail(id, p, kind = 'bolt', vel) {
      if (!p) { trails.delete(id); return; } let t = trails.get(id); if (!t) { t = { p: new THREE.Vector3().copy(p), from: new THREE.Vector3().copy(p), v: new THREE.Vector3(), kind, seen: 0, born: now, d: 0 }; trails.set(id, t); }
      if (vel) t.v.copy(vel); else if (t.p.distanceToSquared(p) > 1e-6) t.v.copy(p).sub(t.p).multiplyScalar(1 / Math.max(G.time.dt, .008)); t.p.copy(p); t.kind = kind; t.seen = now;
    },
    emitSteam(p, rate = 4) { const k = rate * Math.min(G.time.dt || 0, .05) * q; if (R() > k) return; puff(now, p.x + rnd(-.06, .06), p.y, p.z + rnd(-.06, .06), rnd(-.25, .25), rnd(.8, 1.6), rnd(-.25, .25), rnd(1.4, 2.6), .10, rnd(.5, .95), STEAM, .34, 1.2, 1.1, 0, R() < .5 ? thin() : billow()); },
    // Building set down: dust squeezed out along its footprint, a few weld sparks, a cool outline ripple
    placed(ent) {
      if (!ent || ent.id === lastPlaced) return; lastPlaced = ent.id; readSoil(ent.cx, ent.cz); const w = ent.w / 2, dd = ent.d / 2, y = floorAt(ent.cx, ent.cz) + .05, small = ent.w * ent.d < 2, m = n(small ? 4 : 5 + (ent.w + ent.d) * 2.2);
      for (let i = 0; i < m; i++) { const s = R() * 4 | 0, t = rnd(-1, 1), ox = s < 2 ? (s ? 1 : -1) : 0, oz = s < 2 ? 0 : s === 2 ? 1 : -1, x = ent.cx + (ox ? ox * w : t * w), z = ent.cz + (oz ? oz * dd : t * dd), u = rnd(1, 2.6); puff(now, x, y, z, ox * u + rnd(-.3, .3), rnd(.1, .6), oz * u + rnd(-.3, .3), rnd(.5, 1), .10, rnd(.32, .6) * (small ? .7 : 1.15), R() < .7 ? soil.loose : soil.dust, .5, 3.4, .1, 0, thin()); }
      if (small) return; for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0, k = n(4); i < k; i++) hot(now + R() * .08, ent.cx + sx * w, y + .1, ent.cz + sz * dd, sx * rnd(.5, 4) + rnd(-1, 1), rnd(1, 4.5), sz * rnd(.5, 4) + rnd(-1, 1), rnd(.25, .6), .007, .9);
    },
    ping(p, color = '#bfe6ff') { col.set(color); ground.add(now, p, UP, 1.7, 3, 6, col.r * 2.2, col.g * 2.2, col.b * 2.2, 1, 1.2); lines.add(now, p.x, p.y, p.z, p.x, p.y + 16, p.z, 6, col.r * 1.5, col.g * 1.5, col.b * 1.5, .30, 4); light(p, col, 40, 9, .5, 1); },

    update(dt) {
      now = G.time.now; FX.uTime.value = now; impacts = 0; if (!attached) attach(); surroundings();
      for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= now) { const s = later.splice(i, 1)[0]; c.set(s.x, s.y, s.z); blast(c, s.r, s.k); G.director?.shake?.(s.k === 'boss' ? .8 : .3, c); }
      // lights
      for (const e of pool) { if (e.t >= e.life) { if (e.l.intensity) e.l.intensity = e.now = 0; continue; } e.t += dt; const u = 1 - Math.min(1, e.t / e.life); e.l.intensity = e.now = e.i0 * u * u; }
      glowUniforms();
      live.begin(); drawProjectiles(dt); drawGlints(dt); drawShip(dt); drawMarks(); live.end(now);
      puffs.ring.flush(puffs.mesh, now); sparks.ring.flush(sparks.mesh, now); lines.ring.flush(lines.mesh, now); flash.ring.flush(flash.mesh, now); hand.ring.flush(hand.mesh, now); decals.ring.flush(decals.mesh, now); ground.ring.flush(ground.mesh, now); scrap.ring.flush(scrap.mesh, now); brass.ring.flush(brass.mesh, now); mags.ring.flush(mags.mesh, now);
    },
    reset() { for (const s of [puffs, sparks, lines, live, flash, hand, decals, ground, scrap, brass, mags]) s.ring.clear(); later.length = 0; nMarks = 0; for (const r of rings) r.end = -9; trails.clear(); for (const g of glints) g.on = false; for (const e of pool) { e.t = 9; e.life = 1; e.l.intensity = e.now = 0; } lastPlaced = -1; },
    setQuality(name) { q = G.cfg.QUALITY[name]?.particles ?? 1; },
    bindDepth(tex, w, h) { FX.tDepth.value = tex; FX.uRes.value.set(w, h); FX.uHasDepth.value = tex ? 1 : 0; for (const s of [puffs, sparks, lines, live, flash]) s.mesh.material.depthTest = !tex; },
    // Shows every system for one frame with nothing in it, so all programs exist before the first shot. Returns a function that ends it.
    warm() { const all = [puffs, sparks, lines, live, flash, hand, decals, ground, scrap, brass, mags]; for (const s of all) { s.mesh.userData.warm = true; s.mesh.visible = true; } for (const k in bodies) { bodies[k].count = 1; bodies[k].setMatrixAt(0, m4.makeScale(0, 0, 0)); bodies[k].visible = true; } ship.root.visible = true; ship.root.position.set(0, -500, 0); return () => { for (const s of all) { s.mesh.userData.warm = false; s.mesh.visible = s.ring.end > now; } for (const k in bodies) { bodies[k].count = 0; bodies[k].visible = false; } ship.root.visible = false; }; },
    systems: { puffs, sparks, lines, live, flash, hand, decals, ground, scrap, brass, mags },
  };

  // A laser in clean air is invisible from the side. You see it when it points nearly at you, or a little of it in haze.
  function drawLaser(m) {
    const p = m.a, e = m.b, eye = G.camera.position, L = e.distanceTo(p) || 1, haze = clamp((FX.uFogD.value - .004) / .012, 0, 1), flick = m.s * (.85 + .15 * Math.sin(now * 47)), N = 7; d.copy(e).sub(p).divideScalar(L);
    for (let i = 0; i < N; i++) {
      const f0 = i / N, f1 = (i + 1) / N; a.copy(p).addScaledVector(d, L * f0); b.copy(p).addScaledVector(d, L * f1); v.copy(eye).sub(a).addScaledVector(d, -L * .5 / N); const q = v.length(); if (q < 2.5) continue; const c0 = v.dot(d) / q, k = clamp((c0 - .972) / .027, 0, 1), I = flick * (.42 * k * k + .05 * haze); if (I < .012) continue;
      live.add(now, a.x, a.y, a.z, b.x, b.y, b.z, .1, 3.4 * I, .22 * I, .10 * I, .0028, 7);
    }
    if (eye.distanceTo(e) >= 2.5) live.add(now, e.x, e.y, e.z, e.x, e.y, e.z, .1, 4 * flick, .22 * flick, .1 * flick, .014, 3); // the dot where it lands
  }
  function drawMarks() {
    for (let i = 0; i < nMarks; i++) {
      const m = marks[i], p = m.a;
      if (m.k === 0) { const tw = .75 + .25 * Math.sin(now * 23 + p.x * 3); live.add(now, p.x, p.y, p.z, p.x, p.y, p.z, .1, 6.5 * m.s, 5.6 * m.s, 4.6 * m.s, .08, 5, Math.min(1.5, m.s) * tw); }
      else if (m.k === 1) drawLaser(m);
      else { const t = Math.max(0, m.s), rate = t < 1 ? 11 : t < 2.2 ? 6 : 3; if ((now * rate) % 1 < .32) { live.add(now, p.x, p.y, p.z, p.x, p.y, p.z, .1, 8, .7, .25, .028, 3); live.add(now, p.x, p.y, p.z, p.x, p.y, p.z, .1, .55, .04, .015, .20, 3); } } // a small red LED
    }
    nMarks = 0;
  }
  const ring3 = (p, r) => { for (let i = 0; i < 2; i++) ground.add(now + i * .16, v.set(p.x, floorAt(p.x, p.z), p.z), UP, r * (1.8 + i * .7), 1, .9, 2.4, 1.3, .7, .35, 2); };

  // Without the real post pipeline nobody draws fx.scene, so its systems move into the main scene and use the depth buffer.
  function attach() { attached = true; if (typeof G.post?.shock !== 'function' || G.post?.stats?.hdr === undefined) { for (const m of [...scene.children]) if (m !== decals.mesh && m !== ground.mesh) G.scene.add(m); } }

  function surroundings() {
    const sun = G.world?.sun, fog = G.scene.fog, cam = G.camera; if (sun?.isLight) { v.copy(sun.position); if (sun.target) v.sub(sun.target.position); if (v.lengthSq() > 0) FX.uSun.value.copy(v.normalize()); sunCol.copy(sun.color).multiplyScalar(sun.intensity); FX.uSunCol.value.copy(sunCol); }
    if (fog?.color) { FX.uFog.value.copy(fog.color); FX.uFogD.value = fog.density ?? 1.2 / Math.max(1, fog.far ?? 200); const e = G.scene.environmentIntensity ?? 1; FX.uAmb.value.copy(fog.color).multiplyScalar(.42 + .5 * Math.min(1.2, e)); FX.uAmb.value.b *= 1.05; } else FX.uFogD.value = 1e-6;
    const w = G.world?.wind; if (w?.isVector3) FX.uWind.value.copy(w).multiplyScalar(.6).clampLength(0, 5); FX.uNF.value.set(cam.near, cam.far); FX.uPix.value = 2 * Math.tan(cam.fov * .00872665) / Math.max(200, FX.uRes.value.y > 1 ? FX.uRes.value.y : innerHeight);
  }
  function glowUniforms() { // the three strongest lights also light the smoke
    for (let k = 0; k < 3; k++) { let best = null; for (const e of pool) if (e.now > 0 && !e.used && (!best || e.now > best.now)) best = e; const P4 = FX.uLP.value[k], C3 = FX.uLC.value[k]; if (best) { best.used = true; P4.set(best.l.position.x, best.l.position.y, best.l.position.z, 1 / Math.max(1, best.l.distance)); C3.set(best.l.color.r, best.l.color.g, best.l.color.b).multiplyScalar(best.now); } else C3.set(0, 0, 0); }
    for (const e of pool) e.used = false;
  }

  function drawProjectiles(dt) {
    let nr = 0, ng = 0, ns = 0; const cap = 16;
    for (const [id, t] of trails) {
      if (now - t.seen > .25) { trails.delete(id); continue; } const p = t.p, sp = t.v.length() || 1; d.copy(t.v).divideScalar(sp); const move = t.from.distanceTo(p);
      if (t.kind === 'bolt') { // rifle round: every third is a tracer, short and pale; the rest only stir the air. A lone heavy shot always shows.
        if (t.lit === undefined) t.lit = sp > 140 ? 2 : boltNo++ % 3 === 0 ? 1 : 0; const L = clamp(sp * (t.lit ? .016 : .010), .7, 2.4); v.copy(p).addScaledVector(d, -L);
        if (t.lit) live.add(now, v.x, v.y, v.z, p.x, p.y, p.z, .1, 4.2, 2.35, .80, t.lit > 1 ? .022 : .016, 6); else live.add(now, v.x, v.y, v.z, p.x, p.y, p.z, .1, .62, .50, .34, .009, 6);
        t.from.copy(p); continue; }
      quat.setFromUnitVectors(FWD, d); const age = now - t.born;
      const pr = t.looked ? null : (t.looked = true, G.combat?.projectiles?.find?.(o => o.id === id)); if (pr) { t.src = pr.src; t.frag = pr.kind === 'frag' || (pr.src === 'enemy' && (pr.type === 'grenade' || pr.splash === 5.01)); }
      const foe = t.kind === 'frag' || t.frag === true, shell = t.kind === 'shell' && !foe;
      if (foe || t.kind === 'grenade') { // thrown grenade: just the body tumbling, with a thread of fuse smoke to follow it by
        quat.setFromAxisAngle(v.set(d.z, .3, -d.x).normalize(), age * Math.min(14, 2 + sp * 1.2)); if (ng < cap) bodies.grenade.setMatrixAt(ng++, m4.compose(p, quat, sc.setScalar(foe ? 1.3 : 1.1)));
        if (move > .30 || (move < .05 && R() < .12)) { puff(now, p.x, p.y + .03, p.z, rnd(-.08, .08), rnd(.15, .35), rnd(-.08, .08), foe ? 1.2 : .8, .025, foe ? .22 : .15, foe ? [.30, .30, .31] : STEAM, foe ? .42 : .24, 2, .35, 0, thin()); t.from.copy(p); } continue; }
      if (shell && !t.seenRing && pr) { t.seenRing = true; if (pr.target) F.incoming(pr.target, (pr.splash || 4) * .8, Math.max(.6, (pr.life ?? 3) - 2), 1); }
      const bodyOut = 1;
      if (shell && move > 1.1) { lines.add(now, t.from.x, t.from.y, t.from.z, p.x, p.y, p.z, 2.4, .30, 0, 0, .06, 2); t.from.copy(p); }
      if (shell) { if (ns < cap) bodies.shell.setMatrixAt(ns++, m4.compose(p, quat, sc.setScalar(bodyOut))); } else if (nr < cap) bodies.rocket.setMatrixAt(nr++, m4.compose(p, quat, sc.setScalar(bodyOut)));
      if (shell) continue;
      const fl = rnd(.7, 1.1) * 1.15, bx = p.x - d.x * .42, by = p.y - d.y * .42, bz = p.z - d.z * .42; live.add(now, bx - d.x * fl, by - d.y * fl, bz - d.z * fl, bx, by, bz, .1, 11, 5.2, 1.6, .11, 3); live.add(now, bx, by, bz, bx, by, bz, .1, 2.4, 1.0, .3, .5, 3);
      const gap = .42, m = Math.min(12, move / gap | 0); if (m > 0) { for (let i = 1; i <= m; i++) { const f = i / (move / gap), x = t.from.x + (p.x - t.from.x) * f - d.x * .5, y = t.from.y + (p.y - t.from.y) * f - d.y * .5, z = t.from.z + (p.z - t.from.z) * f - d.z * .5; if (q < 1 && R() > q) continue; puff(now, x, y, z, -d.x * 1.5 + rnd(-.35, .35), -d.y * 1.5 + rnd(-.2, .4), -d.z * 1.5 + rnd(-.35, .35), rnd(.9, 1.7), .07, rnd(.32, .55), [.42, .42, .43], .42, 2.4, .35, .55, billow()); } t.from.lerp(p, m * gap / move); }
    }
    count(bodies.rocket, nr); count(bodies.grenade, ng); count(bodies.shell, ns);
  }
  const FWD = new THREE.Vector3(0, 0, 1), count = (m, k) => { m.count = k; m.visible = k > 0 || m.userData.warm === true; if (k) m.instanceMatrix.needsUpdate = true; };

  function drawGlints(dt) {
    for (const g of glints) {
      if (!g.on) continue; g.t += dt; const T = g.to === 'player' && G.player?.alive ? c.copy(G.player.pos).setY(G.player.pos.y + 1.15) : c.copy(G.world?.corePos ?? UP).setY(3.4);
      if (g.t < .42) { g.v.y -= 11 * dt; const f = floorAt(g.p.x, g.p.z) + .1; if (g.p.y < f && g.v.y < 0) { g.p.y = f; g.v.y *= -.45; g.v.x *= .6; g.v.z *= .6; } } else { d.copy(T).sub(g.p); const L = d.length() || 1, s = Math.min(46, 5 + (g.t - .42) * 60); g.v.lerp(d.multiplyScalar(s / L), 1 - Math.exp(-dt * 11)); if (L < .7 || g.t > 4) { g.on = false; if (L < 2) flash.add(now, T.x, T.y, T.z, 0, 1, 0, .10, g.r * .5, g.g * .5, g.b * .5, g.to === 'player' ? .12 : .4, 2); continue; } }
      g.p.addScaledVector(g.v, dt); const near = g.to === 'player' && g.t > .42 ? clamp((g.p.distanceTo(T) - 1.6) / 3.5, 0, 1) : 1, k = Math.min(.012, .006 + g.t * .008), tw = near * (.55 + .45 * Math.sin(g.t * 26 + g.p.x * 5)); if (tw > .02) live.add(now, g.p.x - g.v.x * k, g.p.y - g.v.y * k, g.p.z - g.v.z * k, g.p.x, g.p.y, g.p.z, .1, g.r * tw, g.g * tw, g.b * tw, .012, 3); // a flick of brass, gone before it is in your face
    }
  }
  G.bus.on('pickup', ({ item, n: num = 1, pos }) => {
    if (!pos) return; const mine = G.view === 'fps' && G.player?.alive && G.player.pos.distanceTo(pos) < 22; col.set(item === 'scrap' ? 0xffb066 : G.cfg.ITEMS[item]?.hud ?? 0xffffff); let left = clamp(Math.ceil(num * .8), 1, 7);
    for (const g of glints) { if (g.on) continue; if (left-- <= 0) break; g.on = true; g.t = -R() * .14; g.to = mine ? 'player' : 'core'; g.p.set(pos.x + rnd(-.3, .3), pos.y + rnd(.3, .9), pos.z + rnd(-.3, .3)); g.v.set(rnd(-2.6, 2.6), rnd(3, 5.5), rnd(-2.6, 2.6)); g.r = col.r * 1.6 + .2; g.g = col.g * 1.6 + .2; g.b = col.b * 1.6 + .2; }
  });

  let shipK = 0, shipT = 0; const last = new THREE.Vector3(), head = new THREE.Vector3(1, 0, 0);
  function drawShip(dt) {
    const g = G.streaks?.gunship, on = !!g?.pos; shipT += dt; if (on && shipK === 0) last.copy(g.pos); shipK = clamp(shipK + (on ? dt / 1.6 : -dt / 2.2), 0, 1); ship.root.visible = shipK > 0; if (!ship.root.visible) return;
    if (on) { v.copy(g.pos).sub(last); if (v.lengthSq() > 1e-6) head.lerp(v.normalize(), 1 - Math.exp(-dt * 3)).normalize(); last.copy(g.pos); ship.root.position.copy(g.pos); } else ship.root.position.addScaledVector(head, dt * 34);
    const out = 1 - shipK * shipK * (3 - 2 * shipK); ship.root.position.y = (on ? g.pos.y : last.y) + out * 46; const yaw = Math.atan2(-head.x, -head.z); ship.root.rotation.set(-.07 - out * .25, yaw, 0, 'YXZ'); c.copy(G.world?.corePos ?? UP).sub(ship.root.position); const side = Math.sign(c.x * -head.z + c.z * head.x) || 1; ship.root.rotation.z = -side * .30 + Math.sin(shipT * 1.3) * .03; ship.rotors.rotation.set(0, 0, 0); for (const r of ship.rotor) r.rotation.y = shipT * 23 * r.userData.s; ship.root.updateMatrixWorld(true);
    const lamp = (x, y, z, r, gr, bl, w) => { v.set(x, y, z).applyMatrix4(ship.root.matrixWorld); live.add(now, v.x, v.y, v.z, v.x, v.y, v.z, .1, r, gr, bl, w, 3); }, bl = shipT % 1.1;
    lamp(6.6, .55, .4, 1, 8, 2.4, .32); lamp(-6.6, .55, .4, 10, .9, .4, .32); if (bl < .07 || (bl > .16 && bl < .22)) { lamp(0, 2.7, 6.2, 12, 13, 14, .9); lamp(0, -1.3, 1, 12, 13, 14, .7); }
    v.set(0, -1.1, -4.4).applyMatrix4(ship.root.matrixWorld); const cp = G.world?.corePos ?? UP; live.add(now, v.x, v.y, v.z, v.x, v.y, v.z, .1, 7, 8.5, 10, .55, 3); lines.ring.end = Math.max(lines.ring.end, now); a.set(cp.x + Math.sin(shipT * .5) * 14, 0, cp.z + Math.cos(shipT * .37) * 14); live.add(now - .25, v.x, v.y, v.z, a.x, a.y, a.z, 1, .20 * shipK, .24 * shipK, .28 * shipK, 2.6, 4);
  }

  const seen = p => p && eyeDist(p) < 140;
  G.bus.on('place', ({ ent, silent }) => { if (!silent) F.placed(ent); });
  G.bus.on('remove', ({ ent, died, silent }) => { if (ent && !died && !silent && G.state.mode === 'play') { v.set(ent.cx, floorAt(ent.cx, ent.cz), ent.cz); F.dust(v, Math.min(2.4, ent.w * .8)); } });
  G.bus.on('ent:die', ({ ent }) => { if (ent && !ent.silent) { c.set(ent.cx, floorAt(ent.cx, ent.cz) + Math.min(1.4, (ent.def?.height ?? 1) * .4), ent.cz); ent.w * ent.d < 2 && (ent.def?.height ?? 1) < 1 ? (F.debris(c, 4, P.steel, 4), F.sparks(c, UP, 6), F.dust(c, 1)) : F.explosion(c, 1.6 + Math.max(ent.w, ent.d) * .9, 'building'); } });
  G.bus.on('grenade:bounce', ({ pos }) => { if (!pos || !seen(pos)) return; readSoil(pos.x, pos.z); for (let i = 0, m = Math.max(1, n(2)); i < m; i++) puff(now, pos.x, pos.y, pos.z, rnd(-.7, .7), rnd(.3, .8), rnd(-.7, .7), rnd(.35, .6) * soil.hang, .03, rnd(.14, .24), soil.dust, .5, 4, .1, 0, thin()); });
  G.bus.on('ping', ({ pos, by }) => { if (pos) F.ping(pos, G.players?.byId?.(by)?.color ?? '#bfe6ff'); });
  G.bus.on('enemy:hit', ({ weak, point }) => { if (weak && seen(point)) { flash.add(now, point.x, point.y, point.z, 0, 1, 0, .07, 11, 7.5, 4.4, .17, 0, 2); for (let i = 0, m = n(7); i < m; i++) hot(now, point.x, point.y, point.z, rnd(-6, 6), rnd(0, 7), rnd(-6, 6), rnd(.2, .5), .007, 1.4); } });
  G.bus.on('enemy:grenade', ({ target, time }) => { if (target) F.incoming(target, 2.6, time ?? 2.2, 0); });
  return F;
}

// ---------------------------------------------------------------- models
function makeScrap(P) {
  const part = f => { const k = new Kit(); f(k); return k.geometry(); }, w = 0xffffff, s = { c: w, m: .55, r: .45, w: 1 };
  const rock = (r, seed) => { const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position, h = i => { const q = Math.sin(i * 91.7 + seed * 37.3) * 4375.5; return q - Math.floor(q); }; for (let i = 0; i < p.count; i++) { const k = Math.round((p.getX(i) + p.getY(i) * 3.1 + p.getZ(i) * 7.7) * 1000), f = .68 + .55 * h(k); p.setXYZ(i, p.getX(i) * f * 1.25, p.getY(i) * f * .8, p.getZ(i) * f); } g.computeVertexNormals(); return part(k => k.add({ pos: p.array, nor: g.attributes.normal.array, wear: new Float32Array(p.count) }, { c: P.basalt, r: .95, w: 0 })); };
  const parts = [
    part(k => k.extrude([[-.22, -.15], [.06, -.19], [.24, -.05], [.17, .14], [-.05, .10], [-.2, .18]], .03, { ...s, b: .006 }).box(.10, .03, .05, { at: [0, 0, .03], ...s, c: 0x55595e })),
    part(k => k.box(.34, .05, .09, s).box(.05, .16, .09, { at: [.15, .08, 0], ...s })),
    part(k => k.gear(.15, .06, 8, { ...s, b: 0 })),
    part(k => k.cyl(.045, .045, .36, { ...s, seg: 7, b: 0, rot: [0, 0, 1.57] }).cyl(.07, .07, .05, { at: [.14, 0, 0], seg: 7, b: 0, rot: [0, 0, 1.57], ...s })),
    part(k => k.box(.16, .12, .14, { ...s, b: .02 }).box(.10, .03, .10, { at: [0, .07, 0], c: 0x333639 })),
    rock(.13, 1), rock(.16, 5), rock(.11, 9),
  ];
  return new Chunks(parts, hullMaterial({ unique: true, grime: .8, scale: 2 }), 256);
}
function makeBrass(P) {
  const part = f => { const k = new Kit(); f(k); return k.geometry(); }, b = { c: P.brass, m: 1, r: .28, w: .3, seg: 7, b: 0 };
  return new Chunks([part(k => k.cyl(.0055, .0065, .046, b)), part(k => k.cyl(.011, .011, .05, { c: 0xa8301f, r: .5, seg: 8, b: 0 }).cyl(.0125, .0125, .016, { ...b, seg: 8, at: [0, -.026, 0] })), part(k => k.cyl(.009, .012, .10, { ...b, seg: 8 }))], hullMaterial({ unique: true, scale: 3, grime: .2 }), 128, { shrink: .1, lift: .008 });
}
function makeMags(P) { // what falls out of the player's guns, plain enough to be read at your feet
  const part = f => { const k = new Kit(); f(k); return k.geometry(); }, M = { c: 0x1d1f21, m: .2, r: .62, w: .5, b: .002 }, S = { c: 0x3a3c3f, m: .8, r: .42, w: .7, b: .0015 }, B = { c: P.brass, m: 1, r: .3, w: .2, b: 0 };
  const curve = (h, d, bend, n = 6) => { const a = [], b = []; for (let i = 0; i <= n; i++) { const t = i / n, x = bend * t * t; a.push([x - d / 2, -h * t]); b.unshift([x + d / 2 * (1 + t * .06), -h * t]); } return [...a, ...b]; };
  return new Chunks([
    part(k => k.box(.020, .098, .030, S).box(.026, .010, .040, { ...M, at: [0, -.052, .002] }).box(.010, .006, .020, { ...B, at: [0, .051, 0] })),
    part(k => k.extrude(curve(.168, .058, .034), .023, { ...M, b: .003 }).extrude(curve(.13, .034, .02), .027, { ...M, c: 0x26282b, at: [.004, -.014, 0], b: .002 }).box(.066, .013, .030, { ...M, at: [.034, -.172, 0], rot: [0, 0, .28] }).box(.040, .006, .010, { ...B, at: [0, .004, 0] })),
    part(k => k.box(.062, .102, .026, { ...S, c: 0x2c2e30 }).box(.068, .012, .031, { ...M, at: [0, -.055, 0] }).box(.05, .008, .012, { ...B, at: [0, .054, 0] })),
    part(k => k.box(.112, .096, .094, { c: 0x6b5a40, m: .05, r: .75, w: .5, b: .008 }).box(.118, .014, .098, { ...M, at: [0, .045, 0] }).box(.115, .008, .096, { ...M, at: [0, -.044, 0] })),
    part(k => k.extrude(curve(.19, .033, .004), .021, { ...S, c: 0x303234, b: .002 }).box(.040, .013, .026, { ...M, at: [.004, -.192, 0] }).box(.022, .006, .010, { ...B, at: [0, .004, 0] })),
  ], hullMaterial({ unique: true, scale: 3, grime: .5 }), 10, { shrink: .07, lift: .014 });
}
// Projectile bodies point down +Z
function makeBodies(P) {
  const X = [Math.PI / 2, 0, 0], inst = (g, n = 16) => { const m = new THREE.InstancedMesh(g, hullMaterial({ scale: 2 }), n); m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m; };
  const rocket = new Kit().cyl(.055, .055, .5, { rot: X, c: P.bone, seg: 12 }).cyl(.004, .055, .16, { rot: X, at: [0, 0, .33], c: P.orange, seg: 12, b: 0 }).cyl(.058, .058, .05, { rot: X, at: [0, 0, .16], c: P.black, seg: 12, b: 0 }).cyl(.045, .03, .06, { rot: X, at: [0, 0, -.27], c: P.gun, m: 1, seg: 10, b: 0 });
  for (let i = 0; i < 4; i++) rocket.push([0, 0, 0], [0, 0, i * Math.PI / 2]).extrude([[.05, -.06], [.15, -.12], [.15, -.03], [.05, .10]], .01, { rot: [Math.PI / 2, 0, 0], at: [0, 0, -.19], c: P.gun, b: 0 }).pop();
  const grenade = new Kit().lathe([[0, -.055], [.03, -.055], [.042, -.03], [.042, .03], [.03, .05], [0, .05]], { c: 0x3a4028, seg: 12, m: .1, r: .7 }).cyl(.044, .044, .012, { c: 0x9a8a34, seg: 12, b: 0 }).cyl(.016, .016, .03, { at: [0, .062, 0], c: P.steel, m: 1, seg: 8, b: 0 }).box(.014, .07, .01, { at: [.034, .04, 0], rot: [0, 0, -.2], c: P.steel, m: 1 });
  const shell = new Kit().lathe([[0, -.26], [.07, -.26], [.13, -.10], [.13, .08], [.05, .26], [0, .30]], { rot: X, c: 0x3a4030, m: .2, r: .65, seg: 12 }).cyl(.135, .135, .035, { rot: X, c: 0x9a8a34, seg: 12, b: 0 }); for (let i = 0; i < 4; i++) shell.push([0, 0, 0], [0, 0, i * Math.PI / 2 + .78]).box(.012, .14, .16, { at: [0, .13, -.24], c: 0x23261f }).pop();
  return { rocket: inst(rocket.geometry()), grenade: inst(grenade.geometry()), shell: inst(shell.geometry()) };
}
// Overwatch: twin-rotor gunship, nose toward -Z, about 15 m long
function makeGunship(P) {
  const K = { c: P.gun, r: .7, w: .5 }, D = { c: P.black, r: .8 }, X = [Math.PI / 2, 0, 0], k = new Kit();
  k.extrude([[-6, -.7], [-5.2, -1.15], [3.2, -1.15], [7.6, .55], [7.6, 1.0], [2.6, 1.35], [-2.2, 1.35], [-4.4, .55], [-6.1, .05]], 1.9, { rot: [0, Math.PI / 2, 0], ...K, b: .28 }) // hull, profile seen from the side (x → -z)
    .box(1.5, .5, 1.9, { at: [0, .75, -3.3], c: P.glass, r: .12, m: .4, rot: [-.35, 0, 0] }).box(1.2, .7, 1.2, { at: [0, -1.1, -4.1], ...D }).cyl(.09, .09, 2.6, { at: [0, -1.35, -5.4], rot: X, c: P.steel, m: 1, seg: 8 }).cyl(.2, .2, .7, { at: [0, -1.35, -4.6], rot: X, ...D, seg: 8 })
    .box(12.4, .28, 1.5, { at: [0, .95, .4], ...K, b: .1 }).box(3.2, .1, .5, { at: [3.4, 1.12, .2], c: P.orange }).box(3.2, .1, .5, { at: [-3.4, 1.12, .2], c: P.orange });
  for (const s of [1, -1]) k.cyl(.62, .5, 2.2, { at: [s * 6.2, 1.1, .4], ...K, seg: 12 }).cyl(.3, .3, .5, { at: [s * 6.2, 2.35, .4], ...D, seg: 10 }).box(.6, .5, 2.2, { at: [s * 2.5, .45, .5], ...D }).cyl(.28, .28, 2, { at: [s * 2.5, .38, -.2], rot: X, c: P.steel, m: .7, seg: 10 }).box(.16, 2.2, 1.5, { at: [s * 1.7, 1.7, 6.7], rot: [-.3, 0, s * -.35], ...K }).box(.9, .5, 3, { at: [s * 1.15, .1, 1.6], ...K, b: .15 });
  k.box(3.6, .16, 1.3, { at: [0, 1.0, 6.7], ...K }).cyl(.34, .28, .5, { at: [.75, .85, 4.6], rot: X, c: P.rust, m: .8, seg: 10 }).cyl(.34, .28, .5, { at: [-.75, .85, 4.6], rot: X, c: P.rust, m: .8, seg: 10 }).box(.5, .06, 1.6, { at: [0, 1.39, 1], c: P.bone });
  const blades = new Kit(); for (let i = 0; i < 4; i++) blades.push([0, 0, 0], [0, i * Math.PI / 2, 0]).box(4.6, .05, .42, { at: [2.5, 0, 0], rot: [.12, 0, 0], ...D, b: .015 }).box(.5, .055, .44, { at: [4.6, 0, 0], rot: [.12, 0, 0], c: P.hazard, b: .015 }).pop(); blades.cyl(.24, .24, .3, { ...D, seg: 10 });
  const root = new THREE.Group(), mat = hullMaterial({ scale: .5 }), hull = new THREE.Mesh(k.geometry(), mat), bg = blades.geometry(), rotors = new THREE.Group(), rotor = [1, -1].map(s => { const m = new THREE.Mesh(bg, mat); m.position.set(s * 6.2, 2.7, .4); m.userData.s = s; rotors.add(m); return m; }); root.add(hull, rotors); root.scale.setScalar(1.35); root.visible = false; root.traverse(o => { o.frustumCulled = false; }); return { root, rotors, rotor };
}
