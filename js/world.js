// The place, without an edge. worldgen.js says what is where, tiles.js builds and remembers it and answers physics,
// terrain.js / props.js / flora.js draw what is near, sky.js lights it, worldmap.js draws the map. This file ties them
// to the game: generate(seed), streaming budgets, ore, moods, the biome you stand in, and saving what you changed.
import * as THREE from 'three';
import { hullUniforms } from './kit.js';
import { installFog, createSky } from './sky.js';
import { TILE, REGION, BIOMES, BIOME_NAME, makeWorld, region, edgesOf, biomeAt, clamp, smooth } from './worldgen.js';
import { Store, makePhysics, audit, oreKey, tkey } from './tiles.js';
import { openHoles, makeTextures, envUniforms as U, oreMaterial, Ground, makeWater, aimLights } from './terrain.js';
import { makeProps, makeScatter } from './props.js';
import { makeYard, isYard } from './yard.js';
import { makeFlora, makeGrass, makeStones, describe } from './flora.js';
import { makeMap } from './worldmap.js';
import { PROPS } from './propdefs.js';
import { LOOKS } from './biomes.js';
const kit = await import('./biomeprops.js').catch(e => { console.error('[world] biomeprops', e); return null; });

const { floor, hypot, min, max, abs, exp } = Math;
installFog(); // must happen before any module compiles a material

export function createWorld(G) {
  const quality = (G.cfg.QUALITY[G.settings.quality] ?? G.cfg.QUALITY.high).props, tex = makeTextures(), root = new THREE.Group(); root.name = 'world'; root.visible = false; G.scene.add(root);
  U.uGravel.value = tex.gravel; U.uRock.value = tex.rock; U.uSnowT.value = tex.snow; U.uMacro.value = tex.macro;
  const FO = 1024, footData = new Uint8Array(FO * FO), footTex = new THREE.DataTexture(footData, FO, FO, THREE.RedFormat); footTex.wrapS = footTex.wrapT = THREE.RepeatWrapping; footTex.magFilter = footTex.minFilter = THREE.LinearFilter; footTex.needsUpdate = true; U.uFoot.value = footTex; // building footprints, 1 m a texel, repeating
  let st = null, ground = null, sets = null, flora = null, scatter = null, stones = null, run = 0; const props = makeProps(), yard = makeYard(kit, quality), water = makeWater(), grass = makeGrass(quality), sky = createSky(G, tex), phys = makePhysics(() => st), map = makeMap(G, () => st), boss = w => w % G.cfg.WAVES.bossEvery === 0;
  root.add(props, yard.group, water, grass.mesh);
  const gates = [], camps = [], patches = [], landmarks = [], here = { id: 'frost', name: BIOME_NAME.frost, weights: {} }, wv = new Float32Array(BIOMES.length), put = (a, b) => { a.length = 0; a.push(...b); };

  // ---------------------------------------------------------------- ore
  const level = c => c.left <= 0 ? 0 : 1 + floor(c.left / c.full * 5.999); let oreMoved = false, footDirty = false, oreT = 0; const repaint = new Set();
  const cellChanged = c => { oreMoved = true; repaint.add(tkey(floor(c.gx / TILE), floor(c.gz / TILE))); };
  function setFoot(gx, gz, on) { const k = oreKey(gx, gz); if (st.feet.has(k) === on) return; if (on) st.feet.add(k); else st.feet.delete(k); footData[((gz % FO + FO) % FO) * FO + (gx % FO + FO) % FO] = on ? 210 : 0; footDirty = true; const T = st.peek(floor(gx / TILE), floor(gz / TILE)), c = T?.ore.get(k); if (c) { c.cover = on; cellChanged(c); } grass.touch(gx, gz); stones?.touch(gx, gz); }
  let feet = new Map(), scanT = 0; const footprint = (e, on) => { if (e && st) for (let z = e.gz; z < e.gz + e.d; z++) for (let x = e.gx; x < e.gx + e.w; x++) { setFoot(x, z, on); if (on) feet.set(oreKey(x, z), [x, z]); } };
  function rescan() { const E = G.factory?.entities; if (!E?.values || !st) return; const next = new Map(); for (const e of E.values()) for (let z = e.gz; z < e.gz + e.d; z++) for (let x = e.gx; x < e.gx + e.w; x++) next.set(oreKey(x, z), [x, z]); for (const p of G.rails?.cells?.() ?? []) next.set(oreKey(p[0], p[1]), p); for (const [k, p] of feet) if (!next.has(k)) setFoot(p[0], p[1], false); for (const p of next.values()) setFoot(p[0], p[1], true); feet = next; } // catches silent placement, loads and resets
  G.bus.on('place', ({ ent }) => footprint(ent, true)); G.bus.on('remove', ({ ent }) => footprint(ent, false)); G.bus.on('ent:die', ({ ent }) => footprint(ent, false));
  function takeOre(gx, gz, n = 1) { const c = st?.oreCell(gx, gz); if (!c || c.left <= 0) return 0; const got = min(n, c.left), lv = level(c); c.left -= got; st.taken.set(c.key, (st.taken.get(c.key) ?? 0) + got); if (level(c) !== lv) cellChanged(c); if (c.left <= 0) map.spent(gx, gz); return got; }

  // ---------------------------------------------------------------- moods follow the assault clock
  const mood = (n, s) => sky.setMood(n, s); G.bus.on('wave:warn', ({ wave, boss: b, mood: m }) => mood(m === 'night' || (b ?? boss(wave)) ? 'night' : 'overcast', 16)); G.bus.on('wave:start', ({ wave, boss: b, mood: m }) => mood(m ?? (b ?? boss(wave) ? 'night' : 'storm'), 7)); G.bus.on('wave:clear', () => mood('dawn', 14));
  G.bus.on('phase', ({ phase }) => { if (phase === 'build') mood('dawn', 14); else if (phase === 'assault' && sky.mood !== 'night') mood('storm', 7); }); G.bus.on('win', () => mood('dawn', 6)); G.bus.on('camp:clear', ({ id }) => { if (id && st) { st.cleared.add(id); } });
  // What a convoy delivers: a level, a camp back in a place that was cleared, or a camp where there was none.
  G.bus.on('camp:clear', () => setTimeout(poseAll)); G.bus.on('camp:supplied', () => setTimeout(poseAll)); G.bus.on('camp:supplied', ({ id, level = 1, how }) => { if (!id || !st) return; if (how === 'found') st.founded.add(id); if (how !== 'grow') { st.cleared.delete(id); G.enemies?.squads?.cleared.delete(id); } st.lv.set(id, level); growT = 0; });
  // The tents and towers themselves go up while nobody is close enough to watch it happen.
  let growT = 3, growing = null; const strikeAt = new Map(); // a free town takes the garrison's tents down after a little while
  G.bus.on('camp:clear', ({ id }) => strikeAt.set(id, G.time.now + 18));
  function grow(dt) {
    if (growing) { const t0 = performance.now(); while (performance.now() - t0 < 1.2) { let r; try { r = growing.it.next(); } catch (e) { console.error('[world] grow', e); growing = null; return; } if (r.done) { const g = growing; growing = null; if (g.st !== st) return; ground.changes++; const c = r.value.camp; if (!c) { st.founded.delete(g.id); return; } G.enemies?.nav?.forget?.(c.x, c.z, c.r * 1.5 + 12); map.redraw(c.x, c.z, c.r * 1.5 + 10); poseAll(); if (g.strike) { const cam = G.camera.position; g.strike.forEach((p, i) => { if (i % 2 === 0 && hypot(p.x - cam.x, p.z - cam.z) < 130) G.fx?.dust?.({ x: p.x, y: p.y + .3, z: p.z }, 1.6); }); } if (c.level !== g.from) G.bus.emit('camp:grow', { id: c.id, level: c.level, pos: { x: c.x, z: c.z } }); return; } } return; }
    if ((growT -= dt) > 0 || G.state.mode !== 'play') return; growT = 1.5; for (const c of st.C.values()) { const k = c.camp, id = 'c' + c.g.id; if (c.g.town && k && st.cleared.has(id) && !c.struck) { if (G.time.now < (strikeAt.get(id) ?? 0)) continue; growing = { st, id, from: k.level, it: st.regrow(c.g), strike: c.props.filter(p => p.tent) }; return; } if (!k && !st.founded.has(id) || st.cleared.has(id) || k && st.levelOf(c.g) === k.level && !c.struck || G.enemies?.squads?.camps.has(id)) continue; const x = k?.x ?? c.g.x, z = k?.z ?? c.g.z; if ((G.players?.list ?? []).some(p => hypot(p.pos.x - x, p.pos.z - z) < 125)) continue; growing = { st, id, from: k?.level ?? 0, it: st.regrow(c.g) }; return; }
  }

  // ---------------------------------------------------------------- what is drawn
  const at = new THREE.Vector3(1e9, 0, 1e9), eul = new THREE.Euler(0, 0, 0, 'YXZ'); let tact = false, planX = 1e9, planZ = 1e9, seenV = -1, listT = 0, near = [], lamps = [], full = true;
  const ORIGIN = new THREE.Vector3(); let pin = 0; // after a new world is made, look at home until the camera gets there
  const focus = () => { if (pin > 0) { if (hypot(G.camera.position.x, G.camera.position.z) < 260) pin = 0; else { tact = false; return ORIGIN; } } tact = (G.director?.t ?? 0) > .5; const f = G.director?.focus, c = G.camera.position; return tact && f ? f : c; };
  function points() { const f = focus(), P = [{ x: f.x, z: f.z, r: ground.reach + 30 }]; if (tact || G.state.mode !== 'play') P.push({ x: G.player?.pos?.x ?? 0, z: G.player?.pos?.z ?? 0, r: 150 }); if (G.player && !G.player.alive) P.push({ x: 0, z: 0, r: 130 }); for (const p of G.players?.list ?? []) if (!p.local && p.alive) P.push({ x: p.pos.x, z: p.pos.z, r: 130 }); return P; }
  st = null;
  function relist() { // the tiles worth drawing changed: refresh every streamed set
    const f = focus(); near = []; for (const e of ground.fine.values()) near.push(e.T); const all = []; for (const T of near) for (const p of T.props) all.push(p); all.sort((a, b) => hypot(a.x - f.x, a.z - f.z) - (a.rad > 5 ? 200 : 0) - hypot(b.x - f.x, b.z - f.z) + (b.rad > 5 ? 200 : 0)); props.userData.refill(all.filter(p => !isYard(p))); yard.refill(all.filter(isYard)); api.signs = all.filter(p => p.k === 'billboard' || p.k === 'poster'); for (const T of near) if (T.signs) api.signs.push(...T.signs); api.signsAt = (api.signsAt | 0) + 1; lamps = []; for (const T of near) lamps.push(...T.lamps); full = true;
    const P = [], C = [], L = [], X = G.player?.pos?.x ?? 0, Z = G.player?.pos?.z ?? 0; for (const c of st.C.values()) { const home = c.g.home; for (const p of c.patches) if (home || hypot(p.x - X, p.z - Z) < 700) P.push(p); if (c.camp && hypot(c.camp.x - X, c.camp.z - Z) < 800) C.push(c.camp); for (const l of c.landmarks) L.push(l); } const by = (a, b) => hypot(a.x, a.z) - hypot(b.x, b.z); put(patches, P.sort(by)); put(camps, C.sort(by)); put(landmarks, L.sort(by));
  }
  function stream() {
    const f = focus(), cam = G.camera, x = f.x, z = f.z; ground.update(x, z); if (hypot(x - planX, z - planZ) > 18) { planX = x; planZ = z; st.want(points()); ground.plan(x, z); st.evict(); }
    if (seenV !== ground.changes) { seenV = ground.changes; api.debug.relist(); }
    if (oreMoved && (oreT -= G.time?.real ?? .02) <= 0) { oreMoved = false; oreT = .12; scatter.streamOre(near, x, z); for (const k of repaint) ground.repaintKey(k); repaint.clear(); }
    if (full || hypot(x - at.x, z - at.z) > 9) { full = false; at.set(x, 0, z); api.debug.props(x, z); api.debug.rocks(x, z); api.debug.ore(x, z); scatter.shadows(cam.position.y > f.y + 30 && tact); flora.reset(); lamps.sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z)); for (let i = 0; i < 6; i++) { const l = lamps[i]; if (l) { U.uLamps.value[i].set(l.x, l.y, l.z, l.w); if (l.k === 'camp') U.uLampC.value[i].set(1, .74, .52); else U.uLampC.value[i].set(.8, .93, 1); } else U.uLamps.value[i].w = 0; } }
    eul.setFromQuaternion(cam.quaternion, 'YXZ'); const half = Math.atan(Math.tan(cam.fov * .00873) * cam.aspect) + .24, high = cam.position.y - st.height(x, z) > 25 || eul.x < -.7; api.debug.flora(x, z, eul.y, Math.cos(half), high ? 1 : 0); api.debug.grass(x, z); api.debug.stones(x, z); water.position.x = x; water.position.z = z;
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
  async function generate(seed, onProgress = () => {}, gen = 4, cuts = [], cap = null, busy = []) {
    const me = ++run, t0 = performance.now(); let slice = t0; const marks = api.genLog = []; const mark = n => marks.push([n, Math.round(performance.now() - t0)]); const pause = async f => { onProgress(f); if (performance.now() - slice > 40) { await breathe(); slice = performance.now(); } return me === run; };
    if (!sets) { sets = lazySets(); desc = describe(sets); flora = makeFlora(kit, sets, quality); root.add(flora.group); }
    let s = null, why = []; for (let salt = 0; salt < 8; salt++) { s = new Store(makeWorld(seed >>> 0, salt, gen, cap, busy), desc); s.want([{ x: 0, z: 0, r: 60 }]); while (s.pending) { s.work(20); if (!await pause(.16 + .16 * (1 - s.pending / 9))) return false; } mark('tiles ' + salt); why = audit(s); mark('audit'); if (!why.length) break; if (salt === 7) console.warn('[world] settled for', why); }
    if (cuts?.length) { s.setCuts(cuts.filter(c => Array.isArray(c) && c.length === 4 && c.every(Number.isFinite)).slice(0, 2000)); s.T.clear(); } digs.length = 0; dig = null; // the land is chosen as it was, then cut as it is now
    mark('home tiles'); aimLights(s.W.sunA); const first = !ground; if (first) { ground = new Ground(s, quality); root.add(ground.root); scatter = makeScatter(ground.rockMat, { iron_ore: oreMaterial(0), copper_ore: oreMaterial(1), coal: oreMaterial(2), stone: oreMaterial(3), bauxite: oreMaterial(4) }, quality, (T, x, z) => ground.shadeOf(T, x, z)); root.add(scatter.group); stones = makeStones(quality, ground.rockMat, (T, x, z) => ground.shadeOf(T, x, z)); root.add(stones.mesh); ground.onReady = function* (T) { if (!T.inst) { scatter.prepare(T); yield; } if (!T.herbs) yield* flora.prepare(T); }; } else ground.setStore(s);
    st = s; st.onTile = T => { pose(T); try { trim(T); } catch (e) { console.error('[world] trim', e); } }; footData.fill(0); footDirty = true; feet.clear(); grass.forget(); stones.forget(); map.reset(); near = []; planX = 1e9; pin = 3;
    ground.plan(0, 0); ground.queue = ground.queue.filter(j => j.far ? j.d < 520 : j.d < 190); s.want([{ x: 0, z: 0, r: 190 }]); const total = s.pending + ground.queue.length; for (;;) { const a = s.pending, b = ground.queue.length + (ground.cur ? 1 : 0); if (!a && !b) break; if (a) s.work(16); ground.work(16); if (!await pause(.34 + .6 * (1 - (a + b) / total))) return false; }
    mark('land'); const c = s.content(region(s.W, 0, 0)); put(gates, c.gates); api.floorR = floor(c.g.rMin) - 5; api.seed = seed >>> 0; api.gen = gen; map.reveal(0, 0, 150); relist(); whereAmI(true); hullUniforms.uSnow.value = sky.params.frost; root.visible = true; scanT = 0; at.x = 1e9; stream(); yard.now('camp'); if (!await pause(.97)) return false; while (yard.waiting) { yard.update(20); if (!await pause(.98)) return false; } root.updateMatrixWorld(true); mark('first frame'); api.genMs = performance.now() - t0; api.revision++; setTimeout(cookRest, 60); onProgress(1); return true;
  }

  // ---------------------------------------------------------------- saving: only what the player changed
  const serialize = () => ({ v: 1, gen: st?.W.gen ?? 4, cap: st?.W.cap ?? null, ore: st ? [...st.taken] : [], camps: st ? [...st.cleared] : [], seen: map.pack(), lv: st ? [...st.lv] : [], founded: st ? [...st.founded] : [], cuts: st?.W.cuts ?? [] });
  function load(d) { if (!d || !st) return; st.taken = new Map(d.ore ?? []); st.cleared = new Set(d.camps ?? []); st.lv = new Map(d.lv ?? []); st.founded = new Set(d.founded ?? []); growT = 0; for (const c of st.C.values()) for (const o of c.cells.values()) { o.left = max(0, o.full - (st.taken.get(o.key) ?? 0)); cellChanged(o); } map.unpack(d.seen); map.reveal(0, 0, 150); poseAll(); }
  const scanRegions = (x, z, r, f) => { for (let j = floor((z - r) / REGION - .4); j <= Math.ceil((z + r) / REGION + .4); j++) for (let i = floor((x - r) / REGION - .4); i <= Math.ceil((x + r) / REGION + .4); i++) { const g = region(st.W, i, j); if (hypot(g.x - x, g.z - z) < r + g.rMax) f(st.content(g)); } };

  // The president stands on his plinth in every town that he still has.
  // The doors of the palace are shut until somebody sees to them.
  let ajar = false; const doors = open => { ajar = open; poseAll(); };
  const pose = T => { let any = false; if (T.gate) for (const [i, x] of T.gate) T.P.x[i] = ajar ? 1e7 : x; for (const p of T.props) if (p.k === 'palace') api.facing(p); else if (p.k === 'palace_shut' || p.k === 'palace_ajar') { const k = ajar ? 'palace_ajar' : 'palace_shut'; if (p.k !== k) { p.k = k; any = true; } } else if (p.camp) { const k = st.cleared.has(p.camp) ? 'statue_down' : 'statue'; if (p.k !== k) { p.k = k; any = true; } } return any; }, poseAll = () => { if (!st) return; let any = false; for (const T of st.T.values()) if (pose(T)) any = true; if (any) relist(); };
  // Railway lines: rocks, bushes and scrap make way for them, now and whenever that land is made again. Returns whether anything moved.
  function trim(T) {
    const R = G.rails; if (!R?.segs?.size || !T) return false; const N = {}, by = (x, z, far = 3) => { const n = R.nearest(x, z, far, N); return n && n.y - n.g < 5 && n.g - n.y < 5.5; }, x0 = T.x0, z0 = T.z0; let some = false; for (const s of R.segs.values()) { for (let i = 0; i < s.p.length && !some; i += 3) { const q = s.p[i]; some = q[0] > x0 - 6 && q[0] < x0 + TILE + 6 && q[2] > z0 - 6 && q[2] < z0 + TILE + 6; } if (some) break; } if (!some) return false; let n = 0;
    const L = T.rocks; for (let o = 0; o < L.length; o += 14) if (L[o + 3] > 0 && by(L[o], L[o + 2], 2.2 + L[o + 3])) { L[o + 3] = L[o + 4] = L[o + 5] = 0; n++; } const W = T.plants; for (let o = 0; o < W.length; o += 10) if (W[o + 6] > 0 && by(W[o + 2], W[o + 4], 2.8)) { W[o + 6] = 0; n++; }
    const P = T.P; for (let i = T.colN; i < P.kind.length; i++) if (P.x[i] < 1e6 && by(P.x[i], P.z[i], 2.2 + min(2.5, P.rad[i] || .5))) { P.x[i] = 1e7; n++; } const was = T.props.length; T.props = T.props.filter(p => p.rad > 6 || !by(p.x, p.z, 2 + min(3, p.rad))); n += was - T.props.length; if (!n) return false;
    if (T.inst) { const c = T.inst; scatter.prepare(T); if (c.ore) T.inst.ore = null; } if (T.plantM) for (const _ of flora.prepare(T)); return true;
  }
  // Level a box of land (whole metres). Everything within reach is worked out again in slices, then swapped in at once when ready() says so.
  const digs = []; let dig = null; function* excavate(d) {
    const [x0, z0, x1, z1] = d.box, R = 68, cuts = st.W.cuts.filter(c => !(c[0] >= x0 && c[1] >= z0 && c[2] <= x1 && c[3] <= z1)); cuts.push(d.box); const me = st; me.setCuts(cuts); const hitT = (tx, tz) => tx * TILE < x1 + R && tx * TILE + TILE > x0 - R && tz * TILE < z1 + R && tz * TILE + TILE > z0 - R, fresh = [];
    for (const e of ground.fine.values()) if (hitT(e.tx, e.tz)) { fresh.push(yield* me.tileGen(e.tx, e.tz)); yield; } for (const T of fresh) { trim(T); yield; }
    const far = [], FT = 480; for (let j = floor((z0 - R) / FT); j <= floor((z1 + R) / FT); j++) for (let i = floor((x0 - R) / FT); i <= floor((x1 + R) / FT); i++) far.push([i, j]);
    let done = false; yield* ground.relevel(fresh, far, () => { if (done) return true; if (!d.ready()) return false; done = true; for (const [k, T] of [...me.T]) if (hitT(T.tx, T.tz)) me.T.delete(k); for (const T of fresh) me.T.set(tkey(T.tx, T.tz), T); me.last = null; return true; });
    grass.forget(); stones.forget(); flora.reset(); full = true; relist(); scanT = 0; planX = 1e9; map.redraw((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + R); map.reveal((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + 20); d.done?.();
  }
  function digWork(ms) { if (!dig && digs.length) dig = { it: excavate(digs[0]), st }; if (!dig) return; if (dig.st !== st) { dig = null; digs.length = 0; return; } const t0 = performance.now(); while (performance.now() - t0 < ms) { let r; try { r = dig.it.next(); } catch (e) { console.error('[world] level', e); digs.shift()?.done?.(); dig = null; return; } if (r.done) { digs.shift(); dig = null; return; } if (r.value === true) return; } }
  const api = {
    level(box, ready = () => true, done) { if (st) digs.push({ box, ready, done }); }, get cuts() { return st?.W.cuts ?? []; }, get cap() { return st?.W.cap ?? null; }, doors, get ajar() { return ajar; },
    get capital() { return st?.W.cap ? region(st.W, ...st.W.cap) : null; }, seat() { const g = api.capital, c = g && st.C.get(g.key); return c ? c.props.find(p => p.k === 'palace') ?? null : null; }, facing(p) { kit?.propUniforms?.uPSeat.value.set(Math.cos(p.rot), Math.sin(p.rot)); }, // the region, known at once, and the house, once that ground has been made get digging() { return digs.length > 0; },
    holes: { a: U.uHoleA.value, b: U.uHoleB.value, open: openHoles }, trim() { if (!st || !G.rails?.segs?.size) return; let any = false; for (const T of st.T.values()) if (T?.P && trim(T)) any = true; if (any) { full = true; flora?.reset(); api.debug.relist(); } },
    show(x, z, r) { map.reveal(x, z, r); },
    prospect(r) { for (const p of api.patchesNear(0, 0, r)) map.reveal(p.x, p.z, max(26, p.r + 14)); },
    debug: { store: () => st, relist: () => relist(), props: (x, z) => { props.userData.stream(x, z); yard.stream(x, z); }, yard, rocks: (x, z) => scatter.stream(near, x, z), ore: (x, z) => scatter.streamOre(near, x, z), flora: (x, z, yaw, c, h) => flora.stream(near, x, z, yaw, c, h, false), grass: (x, z) => grass.update(st, x, G.camera.position.y, z, sky.wind, G.camera.position.y - st.height(x, z) < 40), stones: (x, z) => stones?.update(st, x, z, G.camera.position.y - st.height(x, z) < 40), where: s => whereAmI(s), map: ms => map.work(ms) },
    half: Infinity, floorR: 55, signs: [], signsAt: 0, corePos: new THREE.Vector3(.5, 0, .5), patches, gates, camps, landmarks, biome: here, sun: sky.sun, wind: sky.wind, sky, root, generate, seed: 0, gen: 4, genMs: 0, revision: 0,
    heightAt: (x, z) => st ? st.height(x, z) : 0, groundAt: phys.groundAt, raycast: phys.raycast, collide: phys.collide, cover: phys.cover, surfaceAt: phys.surfaceAt, setMood: mood, get mood() { return sky.mood; }, get store() { return st; }, get ground() { return ground; },
    // A tank through the woods: takes thin trees out of the way for good (until the ground is made again). Returns how many.
    fell(x, z, r) {
      if (!st) return 0; let n = 0; const t = st.peek(floor(x / TILE), floor(z / TILE)), P = t?.P; if (!P) return 0; const x0 = floor((x - r) / 2), x1 = floor((x + r) / 2), z0 = floor((z - r) / 2), z1 = floor((z + r) / 2), ox = floor(x / TILE) * 60, oz = floor(z / TILE) * 60;
      for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const a = gx - ox, b = gz - oz; if (a < 0 || b < 0 || a > 59 || b > 59) continue; const k = b * 60 + a; for (let q = P.start[k], e = P.start[k + 1]; q < e; q++) { const i = P.items[q]; if (P.kind[i] !== 2 || P.surf[i] !== 2 || P.push[i] > .9 || hypot(P.x[i] - x, P.z[i] - z) > r + P.push[i]) continue; const px = P.x[i], pz = P.z[i]; P.x[i] = 1e7; n++; const L = t.plants; for (let o = 0; o < L.length; o += 10) if (abs(L[o + 2] - px) < .35 && abs(L[o + 4] - pz) < .35) { L[o + 6] = 0; t.plantM?.fill(0, o / 10 * 16, o / 10 * 16 + 16); } } }
      if (n) { flora.reset(); full = true; } return n;
    },
    // Camps, and the open ground where one could be pitched, without building any of it: [{id, x, z, r, level, camp, cleared}]
    posts(x, z, r, out = []) { if (st) for (let j = floor((z - r) / REGION - .4); j <= Math.ceil((z + r) / REGION + .4); j++) for (let i = floor((x - r) / REGION - .4); i <= Math.ceil((x + r) / REGION + .4); i++) { const g = region(st.W, i, j); if (g.home || g.kind === 'lake') continue; const id = 'c' + g.id, k = st.C.get(g.key)?.camp, X = k?.x ?? g.cx ?? g.x, Z = k?.z ?? g.cz ?? g.z; if (hypot(X - x, Z - z) < r) out.push({ id, x: X, z: Z, r: k?.r ?? clamp(g.r * .5, 10, 18), level: st.levelOf(g), town: g.town, camp: st.isCamp(g), cleared: st.cleared.has(id) }); } return out; },
    // Along the roads from one place to another: [[x, z], ...], or null when they do not connect. avoid = keep this far from home.
    roadPath(ax, az, bx, bz, avoid = 0) {
      if (!st || !Number.isFinite(ax + az + bx + bz)) return null; const W = st.W, home = (x, z) => { let b = null, bd = 1e9; const i0 = Math.round(x / REGION), j0 = Math.round(z / REGION); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const g = region(W, i, j), d = hypot(g.x - x, g.z - z); if (d < bd) { bd = d; b = g; } } return b; }, A = home(ax, az), B = home(bx, bz), from = new Map([[A.key, null]]), open = [A];
      for (let n = 0; open.length && n < 160 && !from.has(B.key); n++) { const g = open.shift(); if (avoid && g.home && g !== A) continue; for (const e of edgesOf(W, g.i, g.j)) { const o = e.a === g || e.a.key === g.key ? e.b : e.a; if (!from.has(o.key)) { from.set(o.key, [g, e]); open.push(o); } } }
      if (!from.has(B.key)) return null; const legs = []; for (let g = B; from.get(g.key);) { const [p, e] = from.get(g.key); legs.push(e.a.key === p.key ? e.pts : [...e.pts].reverse()); g = p; } legs.reverse(); let P = legs.flat();
      if (!P.length) { let bd = 18; for (const e of edgesOf(W, A.i, A.j)) for (const q of e.pts) { const d = hypot(q[0] - ax, q[1] - az); if (d < bd) { bd = d; P = e.a.key === A.key ? [...e.pts].reverse() : e.pts; } } } // both ends in the same basin: down whichever of its roads starts beside you
      if (!P.length) return [[ax, az], [bx, bz]];
      const near = (x, z) => { let b = 0, bd = 1e9; P.forEach((p, i) => { const d = hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } }); return b; }; let i0 = near(ax, az), i1 = near(bx, bz); if (i1 < i0) i1 = i0; let R = [[ax, az], ...P.slice(i0, i1 + 1), [bx, bz]]; if (avoid) { const k = R.findIndex(p => hypot(p[0], p[1]) < avoid); if (k >= 0) R = R.slice(0, Math.max(2, k)); } return R;
    },
    biomeAt: (x, z, out) => st ? biomeAt(st.W, x, z, out ?? {}) : here,
    isBlocked: (x, z) => st ? (st.cellMask(floor(x), floor(z)) & 1) === 1 : false, isBuildable: (gx, gz) => st ? (st.cellMask(gx, gz) & 2) === 2 : false,
    oreAt: (gx, gz) => { const c = st?.oreCell(gx, gz); return c && c.left > 0 ? c : null; }, takeOre,
    patchesNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { for (const p of c.patches) if (hypot(p.x - x, p.z - z) < r) out.push(p); }); return out; }, houses(x, z, r, out = []) { // the ones with something above the ground floor: open houses, and flats with a door to the roof
      if (st) scanRegions(x, z, r, c => { if (!c.g?.town) return; c.houses ??= c.props.filter(p => PROPS[p.k]?.open || PROPS[p.k]?.flat || PROPS[p.k]?.palace).map((p, i) => ({ id: c.g.id + ':' + i, k: p.k, x: p.x, y: p.y ?? 0, z: p.z, rot: p.rot, C: Math.cos(p.rot), S: Math.sin(p.rot), open: !!PROPS[p.k].open, flat: PROPS[p.k].flat, palace: PROPS[p.k].palace })); for (const h of c.houses) if (hypot(h.x - x, h.z - z) < r) out.push(h); }); return out; },
    townAt(x, z, r = 40) { let b = null; if (st) scanRegions(x, z, r, c => { if (c.g?.town && (!b || hypot(c.g.x - x, c.g.z - z) < hypot(b.g.x - x, b.g.z - z))) b = c; }); return b; },
    campsNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { if (c.camp && hypot(c.camp.x - x, c.camp.z - z) < r) out.push(c.camp); }); return out; }, landmarksNear(x, z, r, out = []) { if (st) scanRegions(x, z, r, c => { for (const p of c.landmarks) if (hypot(p.x - x, p.z - z) < r) out.push(p); }); return out; },
    mapCanvas: map.canvas, get mapVersion() { return map.version; }, explored: map.explored, mapFinish: map.finish, minimap: () => map.canvas(0, 0, 600, 512), serialize, load,
// The listening post: puts every camp still standing within r metres of home on the map.
    survey(r, x, z) { if (x !== undefined) { if (st) map.reveal(x, z, r); return; } if (st) for (const c of api.campsNear(0, 0, r)) if (!st.cleared.has(c.id)) map.reveal(c.x, c.z, 30); },
    reset() { if (!st) return; st.taken.clear(); st.cleared.clear(); st.lv.clear(); st.founded.clear(); growing = null; growT = .5; for (const c of st.C.values()) for (const o of c.cells.values()) { o.left = o.full; cellChanged(o); } map.unpack([]); map.reveal(0, 0, 150); scanT = 0; sky.setMood('dawn', 0); whereAmI(true); },
    update(dt) {
      if (st) { if ((scanT -= dt) <= 0) { scanT = 1; rescan(); } if (footDirty) { footDirty = false; footTex.needsUpdate = true; }
        pin -= dt; const t = performance.now(), f = focus(), bare = !ground.fine.has(tkey(floor(f.x / TILE), floor(f.z / TILE))), hurry = bare ? 9 : missing(f) ? 2.2 : 1; // land under you first, then around you, then the distance
        st.work(1.1 * hurry); ground.work(max(.3, 1.7 * hurry - (performance.now() - t))); if (performance.now() - t < 1.2) api.debug.map(.6); stream(); if ((listT -= dt) <= 0) { listT = .25; api.debug.where(false); for (const p of G.players?.list ?? []) if (p.alive) map.reveal(p.pos.x, p.pos.z); if (tact) map.reveal(G.director.focus.x, G.director.focus.z, 45); } }
      if (st && !growing) digWork(G.state.mode === 'play' ? 5 : 12); if (st && !dig) grow(dt); yard.update(3); sky.update(dt); const p = sky.params; props.material.userData.uGlow.value = .15 + p.lamps * 1.1; hullUniforms.uSnow.value += (p.frost - hullUniforms.uSnow.value) * min(1, dt * .5); kit?.updateProps?.(G.time.now, sky.wind, U.uRain.value, p.lamps, here.id); const A = U.uHereA.value, q = min(1, dt * 1.5); let r0 = 0, g0 = 0, b0 = 0; for (let i = 0; i < wv.length; i++) { const c = LOOKS[BIOMES[i]].uCvB, w = wv[i]; r0 += c[0] * w; g0 += c[1] * w; b0 += c[2] * w; } A.set(A.x + (r0 - A.x) * q, A.y + (g0 - A.y) * q, A.z + (b0 - A.z) * q, smooth(0, .5, p.frost)); // what settles on machines and props here
    },
  };
  sky.lit = (eye, moon) => { if (!st || !ground) return 1; const T = st.peek(floor(eye.x / TILE), floor(eye.z / TILE)); if (!T) return 1; const s = ground.shadeOf(T, eye.x, eye.z); return clamp((eye.y - s[moon ? 1 : 0] + 1.2) / 2.2); };
  return api;
}
