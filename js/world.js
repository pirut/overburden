// The place, without an edge. worldgen.js says what is where, tiles.js builds and remembers it and answers physics,
// terrain.js / props.js / flora.js draw what is near, sky.js lights it, worldmap.js draws the map. This file ties them
// to the game: generate(seed), streaming budgets, ore, moods, the biome you stand in, and saving what you changed.
import * as THREE from 'three';
import { hullUniforms } from './kit.js';
import { installFog, createSky } from './sky.js';
import { TILE, REGION, BIOMES, BIOME_NAME, makeWorld, region, biomeAt, clamp, smooth } from './worldgen.js';
import { Store, makePhysics, audit, oreKey, tkey } from './tiles.js';
import { makeTextures, envUniforms as U, oreMaterial, Ground, makeWater, aimLights } from './terrain.js';
import { makeProps, makeScatter } from './props.js';
import { makeYard, isYard } from './yard.js';
import { makeFlora, makeGrass, describe } from './flora.js';
import { makeMap } from './worldmap.js';
import { LOOKS } from './biomes.js';
const kit = await import('./biomeprops.js').catch(e => { console.error('[world] biomeprops', e); return null; });

const { floor, hypot, min, max, abs, exp } = Math;
installFog(); // must happen before any module compiles a material

export function createWorld(G) {
  const quality = (G.cfg.QUALITY[G.settings.quality] ?? G.cfg.QUALITY.high).props, tex = makeTextures(), root = new THREE.Group(); root.name = 'world'; root.visible = false; G.scene.add(root);
  U.uGravel.value = tex.gravel; U.uRock.value = tex.rock; U.uSnowT.value = tex.snow; U.uMacro.value = tex.macro;
  const FO = 1024, footData = new Uint8Array(FO * FO), footTex = new THREE.DataTexture(footData, FO, FO, THREE.RedFormat); footTex.wrapS = footTex.wrapT = THREE.RepeatWrapping; footTex.magFilter = footTex.minFilter = THREE.LinearFilter; footTex.needsUpdate = true; U.uFoot.value = footTex; // building footprints, 1 m a texel, repeating
  let st = null, ground = null, sets = null, flora = null, scatter = null, run = 0; const props = makeProps(), yard = makeYard(kit), water = makeWater(), grass = makeGrass(quality), sky = createSky(G, tex), phys = makePhysics(() => st), map = makeMap(G, () => st), boss = w => w % G.cfg.WAVES.bossEvery === 0;
  root.add(props, yard.group, water, grass.mesh);
  const gates = [], camps = [], patches = [], landmarks = [], here = { id: 'frost', name: BIOME_NAME.frost, weights: {} }, wv = new Float32Array(BIOMES.length), put = (a, b) => { a.length = 0; a.push(...b); };

  // ---------------------------------------------------------------- ore
  const level = c => c.left <= 0 ? 0 : 1 + floor(c.left / c.full * 5.999); let oreMoved = false, footDirty = false, oreT = 0; const repaint = new Set();
  const cellChanged = c => { oreMoved = true; repaint.add(tkey(floor(c.gx / TILE), floor(c.gz / TILE))); };
  function setFoot(gx, gz, on) { const k = oreKey(gx, gz); if (st.feet.has(k) === on) return; if (on) st.feet.add(k); else st.feet.delete(k); footData[((gz % FO + FO) % FO) * FO + (gx % FO + FO) % FO] = on ? 210 : 0; footDirty = true; const T = st.peek(floor(gx / TILE), floor(gz / TILE)), c = T?.ore.get(k); if (c) { c.cover = on; cellChanged(c); } grass.touch(gx, gz); }
  let feet = new Map(), scanT = 0; const footprint = (e, on) => { if (e && st) for (let z = e.gz; z < e.gz + e.d; z++) for (let x = e.gx; x < e.gx + e.w; x++) { setFoot(x, z, on); if (on) feet.set(oreKey(x, z), [x, z]); } };
  function rescan() { const E = G.factory?.entities; if (!E?.values || !st) return; const next = new Map(); for (const e of E.values()) for (let z = e.gz; z < e.gz + e.d; z++) for (let x = e.gx; x < e.gx + e.w; x++) next.set(oreKey(x, z), [x, z]); for (const [k, p] of feet) if (!next.has(k)) setFoot(p[0], p[1], false); for (const p of next.values()) setFoot(p[0], p[1], true); feet = next; } // catches silent placement, loads and resets
  G.bus.on('place', ({ ent }) => footprint(ent, true)); G.bus.on('remove', ({ ent }) => footprint(ent, false)); G.bus.on('ent:die', ({ ent }) => footprint(ent, false));
  function takeOre(gx, gz, n = 1) { const c = st?.oreCell(gx, gz); if (!c || c.left <= 0) return 0; const got = min(n, c.left), lv = level(c); c.left -= got; st.taken.set(c.key, (st.taken.get(c.key) ?? 0) + got); if (level(c) !== lv) cellChanged(c); if (c.left <= 0) map.spent(gx, gz); return got; }

  // ---------------------------------------------------------------- moods follow the assault clock
  const mood = (n, s) => sky.setMood(n, s); G.bus.on('wave:warn', ({ wave, boss: b, mood: m }) => mood(m === 'night' || (b ?? boss(wave)) ? 'night' : 'overcast', 16)); G.bus.on('wave:start', ({ wave, boss: b, mood: m }) => mood(m ?? (b ?? boss(wave) ? 'night' : 'storm'), 7)); G.bus.on('wave:clear', () => mood('dawn', 14));
  G.bus.on('phase', ({ phase }) => { if (phase === 'build') mood('dawn', 14); else if (phase === 'assault' && sky.mood !== 'night') mood('storm', 7); }); G.bus.on('win', () => mood('dawn', 6)); G.bus.on('camp:clear', ({ id }) => { if (id && st) { st.cleared.add(id); } });

  // ---------------------------------------------------------------- what is drawn
  const at = new THREE.Vector3(1e9, 0, 1e9), eul = new THREE.Euler(0, 0, 0, 'YXZ'); let tact = false, planX = 1e9, planZ = 1e9, seenV = -1, listT = 0, near = [], lamps = [], full = true;
  const ORIGIN = new THREE.Vector3(); let pin = 0; // after a new world is made, look at home until the camera gets there
  const focus = () => { if (pin > 0) { if (hypot(G.camera.position.x, G.camera.position.z) < 260) pin = 0; else { tact = false; return ORIGIN; } } tact = (G.director?.t ?? 0) > .5; const f = G.director?.focus, c = G.camera.position; return tact && f ? f : c; };
  function points() { const f = focus(), P = [{ x: f.x, z: f.z, r: ground.reach + 30 }]; if (tact || G.state.mode !== 'play') P.push({ x: G.player?.pos?.x ?? 0, z: G.player?.pos?.z ?? 0, r: 150 }); if (G.player && !G.player.alive) P.push({ x: 0, z: 0, r: 130 }); for (const p of G.players?.list ?? []) if (!p.local && p.alive) P.push({ x: p.pos.x, z: p.pos.z, r: 130 }); return P; }
  st = null;
  function relist() { // the tiles worth drawing changed: refresh every streamed set
    const f = focus(); near = []; for (const e of ground.fine.values()) near.push(e.T); const all = []; for (const T of near) for (const p of T.props) all.push(p); all.sort((a, b) => hypot(a.x - f.x, a.z - f.z) - (a.rad > 5 ? 200 : 0) - hypot(b.x - f.x, b.z - f.z) + (b.rad > 5 ? 200 : 0)); props.userData.refill(all.filter(p => !isYard(p))); yard.refill(all.filter(isYard)); lamps = []; for (const T of near) lamps.push(...T.lamps); full = true;
    const P = [], C = [], L = [], X = G.player?.pos?.x ?? 0, Z = G.player?.pos?.z ?? 0; for (const c of st.C.values()) { const home = c.g.home; for (const p of c.patches) if (home || hypot(p.x - X, p.z - Z) < 700) P.push(p); if (c.camp && hypot(c.camp.x - X, c.camp.z - Z) < 800) C.push(c.camp); for (const l of c.landmarks) L.push(l); } const by = (a, b) => hypot(a.x, a.z) - hypot(b.x, b.z); put(patches, P.sort(by)); put(camps, C.sort(by)); put(landmarks, L.sort(by));
  }
  function stream() {
    const f = focus(), cam = G.camera, x = f.x, z = f.z; ground.update(x, z); if (hypot(x - planX, z - planZ) > 18) { planX = x; planZ = z; st.want(points()); ground.plan(x, z); st.evict(); }
    if (seenV !== ground.changes) { seenV = ground.changes; api.debug.relist(); }
    if (oreMoved && (oreT -= G.time?.real ?? .02) <= 0) { oreMoved = false; oreT = .12; scatter.streamOre(near, x, z); for (const k of repaint) ground.repaintKey(k); repaint.clear(); }
    if (full || hypot(x - at.x, z - at.z) > 9) { full = false; at.set(x, 0, z); api.debug.props(x, z); api.debug.rocks(x, z); api.debug.ore(x, z); scatter.shadows(cam.position.y > f.y + 30 && tact); flora.reset(); lamps.sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z)); for (let i = 0; i < 6; i++) { const l = lamps[i]; if (l) { U.uLamps.value[i].set(l.x, l.y, l.z, l.w); if (l.k === 'camp') U.uLampC.value[i].set(1, .74, .52); else U.uLampC.value[i].set(.8, .93, 1); } else U.uLamps.value[i].w = 0; } }
    eul.setFromQuaternion(cam.quaternion, 'YXZ'); const half = Math.atan(Math.tan(cam.fov * .00873) * cam.aspect) + .24, high = cam.position.y - st.height(x, z) > 25 || eul.x < -.7; api.debug.flora(x, z, eul.y, Math.cos(half), high ? 1 : 0); api.debug.grass(x, z); water.position.x = x; water.position.z = z;
  }
  const missing = f => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = floor(f.x / TILE) + i, b = floor(f.z / TILE) + j; if (hypot(max(0, a * TILE - f.x, f.x - (a + 1) * TILE), max(0, b * TILE - f.z, f.z - (b + 1) * TILE)) < 45 && !ground.fine.has(tkey(a, b))) return true; } return false; };
  function whereAmI(snap) { const p = G.player?.pos, x = tact || G.state.mode === 'menu' || !p ? focus().x : p.x, z = tact || G.state.mode === 'menu' || !p ? focus().z : p.z; const b = biomeAt(st.W, x, z, tmpB); BIOMES.forEach((id, i) => { wv[i] = b.weights[id]; }); if (snap) sky.settle(wv); else sky.follow(wv); if (b.id !== here.id && b.weights[b.id] > .55 || snap) { here.id = b.id; here.name = b.name; if (!snap) G.bus.emit('biome', { id: b.id, name: b.name }); } Object.assign(here.weights, b.weights); }
  const tmpB = {};

  // ---------------------------------------------------------------- generation: only what you can see from home; the rest comes as you walk
  const lung = new MessageChannel(), waiting = []; lung.port1.onmessage = () => waiting.shift()?.(); const breathe = () => new Promise(r => { waiting.push(r); lung.port2.postMessage(0); }); // setTimeout would add 4 ms each time
  // Models of a biome are built when a tile first needs them. Home's come during generate(), the others right after it, one biome at a time.
  let desc = null; const cooked = [], lazySets = () => Object.defineProperties({}, Object.fromEntries(BIOMES.map((id, b) => [b, { get: () => cooked[b] === undefined ? cooked[b] = cook(id) : cooked[b] }])));
  const cook = id => { const t = performance.now(); try { return kit?.propSet?.(id) ?? null; } catch (e) { console.error('[world] props', id, e); return null; } finally { api.genLog?.push(['cook ' + id, Math.round(performance.now() - t)]); } };
  const cookRest = () => { const b = BIOMES.findIndex((id, i) => cooked[i] === undefined); if (b < 0) return; sets[b]; setTimeout(cookRest, 60); };
  async function generate(seed, onProgress = () => {}) {
    const me = ++run, t0 = performance.now(); let slice = t0; const marks = api.genLog = []; const mark = n => marks.push([n, Math.round(performance.now() - t0)]); const pause = async f => { onProgress(f); if (performance.now() - slice > 40) { await breathe(); slice = performance.now(); } return me === run; };
    if (!sets) { sets = lazySets(); desc = describe(sets); flora = makeFlora(kit, sets, quality); root.add(flora.group); }
    let s = null, why = []; for (let salt = 0; salt < 8; salt++) { s = new Store(makeWorld(seed >>> 0, salt), desc); s.want([{ x: 0, z: 0, r: 60 }]); while (s.pending) { s.work(20); if (!await pause(.16 + .16 * (1 - s.pending / 9))) return false; } mark('tiles ' + salt); why = audit(s); mark('audit'); if (!why.length) break; if (salt === 7) console.warn('[world] settled for', why); }
    mark('home tiles'); aimLights(s.W.sunA); const first = !ground; if (first) { ground = new Ground(s, quality); root.add(ground.root); scatter = makeScatter(ground.rockMat, { iron_ore: oreMaterial(0), copper_ore: oreMaterial(1), coal: oreMaterial(2) }, quality, (T, x, z) => ground.shadeOf(T, x, z)); root.add(scatter.group); ground.onReady = function* (T) { if (!T.inst) { scatter.prepare(T); yield; } if (!T.herbs) yield* flora.prepare(T); }; } else ground.setStore(s);
    st = s; st.onTile = null; footData.fill(0); footDirty = true; feet.clear(); grass.forget(); map.reset(); near = []; planX = 1e9; pin = 3;
    ground.plan(0, 0); ground.queue = ground.queue.filter(j => j.far ? j.d < 520 : j.d < 190); s.want([{ x: 0, z: 0, r: 190 }]); const total = s.pending + ground.queue.length; for (;;) { const a = s.pending, b = ground.queue.length + (ground.cur ? 1 : 0); if (!a && !b) break; if (a) s.work(16); ground.work(16); if (!await pause(.34 + .6 * (1 - (a + b) / total))) return false; }
    mark('land'); const c = s.content(region(s.W, 0, 0)); put(gates, c.gates); api.floorR = floor(c.g.rMin) - 5; api.seed = seed >>> 0; map.reveal(0, 0, 150); relist(); whereAmI(true); hullUniforms.uSnow.value = sky.params.frost; root.visible = true; scanT = 0; at.x = 1e9; stream(); yard.now('camp'); if (!await pause(.97)) return false; while (yard.waiting) { yard.update(20); if (!await pause(.98)) return false; } root.updateMatrixWorld(true); mark('first frame'); api.genMs = performance.now() - t0; api.revision++; setTimeout(cookRest, 60); onProgress(1); return true;
  }

  // ---------------------------------------------------------------- saving: only what the player changed
  const serialize = () => ({ v: 1, ore: st ? [...st.taken] : [], camps: st ? [...st.cleared] : [], seen: map.pack() });
  function load(d) { if (!d || !st) return; st.taken = new Map(d.ore ?? []); st.cleared = new Set(d.camps ?? []); for (const c of st.C.values()) for (const o of c.cells.values()) { o.left = max(0, o.full - (st.taken.get(o.key) ?? 0)); cellChanged(o); } map.unpack(d.seen); map.reveal(0, 0, 150); }
  const scanRegions = (x, z, r, f) => { for (let j = floor((z - r) / REGION - .4); j <= Math.ceil((z + r) / REGION + .4); j++) for (let i = floor((x - r) / REGION - .4); i <= Math.ceil((x + r) / REGION + .4); i++) { const g = region(st.W, i, j); if (hypot(g.x - x, g.z - z) < r + g.rMax) f(st.content(g)); } };

  const api = {
    debug: { relist: () => relist(), props: (x, z) => { props.userData.stream(x, z); yard.stream(x, z); }, yard, rocks: (x, z) => scatter.stream(near, x, z), ore: (x, z) => scatter.streamOre(near, x, z), flora: (x, z, yaw, c, h) => flora.stream(near, x, z, yaw, c, h, false), grass: (x, z) => grass.update(st, x, G.camera.position.y, z, sky.wind, G.camera.position.y - st.height(x, z) < 40), where: s => whereAmI(s), map: ms => map.work(ms) },
    half: Infinity, floorR: 55, corePos: new THREE.Vector3(.5, 0, .5), patches, gates, camps, landmarks, biome: here, sun: sky.sun, wind: sky.wind, sky, root, generate, seed: 0, genMs: 0, revision: 0,
    heightAt: (x, z) => st ? st.height(x, z) : 0, groundAt: phys.groundAt, raycast: phys.raycast, collide: phys.collide, cover: phys.cover, surfaceAt: phys.surfaceAt, setMood: mood, get mood() { return sky.mood; }, get store() { return st; }, get ground() { return ground; },
    biomeAt: (x, z, out) => st ? biomeAt(st.W, x, z, out ?? {}) : here,
    isBlocked: (x, z) => st ? (st.cellMask(floor(x), floor(z)) & 1) === 1 : false, isBuildable: (gx, gz) => st ? (st.cellMask(gx, gz) & 2) === 2 : false,
    oreAt: (gx, gz) => { const c = st?.oreCell(gx, gz); return c && c.left > 0 ? c : null; }, takeOre,
    patchesNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { for (const p of c.patches) if (hypot(p.x - x, p.z - z) < r) out.push(p); }); return out; }, campsNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { if (c.camp && hypot(c.camp.x - x, c.camp.z - z) < r) out.push(c.camp); }); return out; }, landmarksNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { for (const p of c.landmarks) if (hypot(p.x - x, p.z - z) < r) out.push(p); }); return out; },
    mapCanvas: map.canvas, get mapVersion() { return map.version; }, explored: map.explored, minimap: () => map.canvas(0, 0, 600, 512), serialize, load,
// The listening post: puts every camp still standing within r metres of home on the map.
    survey(r, x, z) { if (x !== undefined) { if (st) map.reveal(x, z, r); return; } if (st) for (const c of api.campsNear(0, 0, r)) if (!st.cleared.has(c.id)) map.reveal(c.x, c.z, 30); },
    reset() { if (!st) return; st.taken.clear(); st.cleared.clear(); for (const c of st.C.values()) for (const o of c.cells.values()) { o.left = o.full; cellChanged(o); } map.unpack([]); map.reveal(0, 0, 150); scanT = 0; sky.setMood('dawn', 0); whereAmI(true); },
    update(dt) {
      if (st) { if ((scanT -= dt) <= 0) { scanT = 1; rescan(); } if (footDirty) { footDirty = false; footTex.needsUpdate = true; }
        pin -= dt; const t = performance.now(), f = focus(), bare = !ground.fine.has(tkey(floor(f.x / TILE), floor(f.z / TILE))), hurry = bare ? 9 : missing(f) ? 2.2 : 1; // land under you first, then around you, then the distance
        st.work(1.1 * hurry); ground.work(max(.3, 1.7 * hurry - (performance.now() - t))); if (performance.now() - t < 1.2) api.debug.map(.6); stream(); if ((listT -= dt) <= 0) { listT = .25; api.debug.where(false); for (const p of G.players?.list ?? []) if (p.alive) map.reveal(p.pos.x, p.pos.z); if (tact) map.reveal(G.director.focus.x, G.director.focus.z, 45); } }
      yard.update(3); sky.update(dt); const p = sky.params; props.material.userData.uGlow.value = .15 + p.lamps * 1.1; hullUniforms.uSnow.value += (p.frost - hullUniforms.uSnow.value) * min(1, dt * .5); kit?.updateProps?.(G.time.now, sky.wind, U.uRain.value); const A = U.uHereA.value, q = min(1, dt * 1.5); let r0 = 0, g0 = 0, b0 = 0; for (let i = 0; i < wv.length; i++) { const c = LOOKS[BIOMES[i]].uCvB, w = wv[i]; r0 += c[0] * w; g0 += c[1] * w; b0 += c[2] * w; } A.set(A.x + (r0 - A.x) * q, A.y + (g0 - A.y) * q, A.z + (b0 - A.z) * q, smooth(0, .5, p.frost)); // what settles on machines and props here
    },
  };
  sky.lit = (eye, moon) => { if (!st || !ground) return 1; const T = st.peek(floor(eye.x / TILE), floor(eye.z / TILE)); if (!T) return 1; const s = ground.shadeOf(T, eye.x, eye.z); return clamp((eye.y - s[moon ? 1 : 0] + 1.2) / 2.2); };
  return api;
}
