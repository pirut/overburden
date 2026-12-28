// The factory: a deterministic 30 Hz simulation with no rendering in it. This file owns the entities,
// placement, damage, saving and co-op packing; belts.js, machines.js and power.js do the moving parts; grid.js finds things.
//
// One tick runs: power → belts (downstream first) → machines → loader arms. Networks and links between
// buildings are worked out only when something is placed, removed or turned (relink).
// Nothing here owns a common stock. What a building costs, gives back or hands over goes through the backpack of whoever is
// acting (packs.js): F.stock, F.has, F.spend, F.add and F.take all mean that backpack.
import { createGrid } from './grid.js';
import { createBelts } from './belts.js';
import { createMachines, accepts, suits, give } from './machines.js';
import { createPower } from './power.js';

const STEP = 1 / 30, BUCKETS = 30, BUCKET_TICKS = 60; // rates look back 30 × 2 s
const MOVERS = new Set(['belt', 'splitter', 'tunnel']), SINKS = new Set(['core', 'chest', 'warehouse', 'dronehub', 'furnace', 'assembler', 'refinery', 'hall', 'generator', 'turbine', 'lab', 'turret', 'mortar', 'cannon', 'flak', 'howitzer', 'cram', 'terminal', 'depot', 'station', 'locker', 'transmitter']), STORES = new Set(['core', 'chest', 'warehouse', 'dronehub']);
const MAKERS = new Set(['drill', 'pump', 'furnace', 'assembler', 'refinery', 'hall', 'depot', 'station']), DIGS = new Set(['drill', 'pump']);
const OK = Object.freeze({ ok: true, reason: '' });

export function createFactory(G) {
  const { BUILDINGS, ITEMS, RECIPES, DIRS, AMMO_PER_BOX } = G.cfg, IDS = Object.keys(ITEMS), ROW = Object.fromEntries(IDS.map((id, i) => [id, i]));
  const entities = new Map(), types = {}, rates = {}, who = () => G.packs.who;
  const S = { G, STEP, tick: 0, alpha: 0, savedDem: null, auth: () => G.auth !== false, perBox: id => AMMO_PER_BOX[id] ?? 1 };
  const grid = S.grid = createGrid(S), F = S.F = { entities, rates, core: null, alpha: 0, version: 0, tickMs: 0, get stock() { return who().items; }, get craftQueue() { return who().queue; } };
  for (const t in BUILDINGS) types[t] = [];
  let nextId = 1, acc = 0, dirty = true, hpMul = 1, beltMul = 0, dead = false;
  const runners = [], makers = [], arms = [], hurt = [], mined = new Map();
  const belts = S.belts = createBelts(S), M = createMachines(S), power = createPower(S);
  const emit = (name, data) => G.bus.emit(name, data);

  // ---- counting ------------------------------------------------------------------------------------------
  const ring = new Float64Array(IDS.length * 2 * BUCKETS), sum = new Float64Array(IDS.length * 2); let bucket = 0, seen = 0;
  S.note = (id, made, used) => { const i = ROW[id] * 2; if (made) { ring[bucket * sum.length + i] += made; sum[i] += made; } if (used) { ring[bucket * sum.length + i + 1] += used; sum[i + 1] += used; } };
  function stepRates() {
    seen++; if (seen % BUCKET_TICKS === 0) { bucket = (bucket + 1) % BUCKETS; const o = bucket * sum.length; for (let i = 0; i < sum.length; i++) { sum[i] -= ring[o + i]; ring[o + i] = 0; } }
    if (seen % 30) return; const secs = Math.min(BUCKETS * BUCKET_TICKS, Math.max(300, seen)) * STEP;
    for (let i = 0; i < IDS.length; i++) { const a = sum[i * 2] * 60 / secs, b = sum[i * 2 + 1] * 60 / secs, r = rates[IDS[i]]; if (r) { r.made = a; r.used = b; } else if (a || b) rates[IDS[i]] = { made: a, used: b }; }
  }
  F.note = S.note; S.home = (id, n) => { if (S.auth()) who().add(id, n); };
  S.mined = (x, z, n) => { const k = grid.key(x, z); mined.set(k, (mined.get(k) ?? 0) + n); };

  // ---- the acting player's backpack --------------------------------------------------------------------------
  F.has = cost => who().has(cost); F.spend = cost => who().spend(cost); F.add = (id, n = 1) => who().add(id, n); F.take = (id, n = 1) => who().take(id, n);

  // ---- entities ------------------------------------------------------------------------------------------
  function make(type, gx, gz, rot, id = nextId++) {
    const def = BUILDINGS[type], [w, d] = def.size, dir = DIRS[rot], hp = def.hp * hpMul;
    const e = {
      id, type, def, gx, gz, rot, w, d, cx: gx + w / 2, cz: gz + d / 2, hp, maxHp: hp, sat: def.power > 0 ? 0 : 1, active: !(def.power > 0) && !SINKS.has(type), progress: 0, recipe: null, inv: {}, out: {}, born: G.time.now,
      isBelt: MOVERS.has(type), sink: SINKS.has(type),
      // moving cells
      items: [], from: 'back', speed: (def.speed ?? 0) * G.mods.beltSpeed, v: (def.speed ?? 0) * G.mods.beltSpeed * STEP, len: 1, stop: .85, next: null, nf: 0, fi: 0, feeders: [], li: -1, claim: -9, armLast: false, mark: 0,
      outs: [null, null, null], outF: [0, 0, 0], outI: [0, 0, 0], rr: 2, stuck: 0, end: null, pair: null, mate: null,
      // loader arm
      arm: 0, parm: 0, held: null, wait: 0, src: null, dst: null,
      // rules on arms and splitters: only these (null = anything), a splitter's side for them (0 ahead, 1 left, 2 right), and stop at `below` of `item`
      pick: null, side: 1, item: null, below: 100,
      // machines
      need: null, cur: null, outN: 0, count: 0, outTo: null, outCell: [gx, gz], pend: false, want: false, net: null, netD: 99, ore: null, oc: 0, fuel: 0, load: 0,
      // turrets (aimed by turrets.js)
      to: null, trucks: 0, // truck depots (freight.js): where its trucks go, how many it has
      ammo: 0, yaw: Math.atan2(-dir[0], -dir[1]), pitch: 0, targetId: null,
    };
    return e;
  }
  function insert(e, silent) {
    entities.set(e.id, e); types[e.type].push(e); grid.put(e); if (e.type === 'core') F.core = e; if (DIGS.has(e.type)) M.findOre(e);
    if (e.type === 'tunnel' && !e.end) e.end = belts.tunnelEnd(e.gx, e.gz, e.rot, e).end; touch(); emit('place', silent ? { ent: e, silent: true } : { ent: e }); return e;
  }
  const touch = () => { dirty = true; F.version++; };
  // Everything inside a building, as (item, count) calls.
  function contents(e, fn) {
    for (const s of e.items) fn(s.id, 1); if (e.held) fn(e.held, 1); if (e.type === 'transmitter') return;
    for (const k in e.inv) if (e.inv[k] > 0) fn(k, e.inv[k]); for (const k in e.out) if (e.out[k] > 0) fn(k, e.out[k]);
    if (e.cur) { if (e.type === 'lab') fn(e.cur, 1); else for (const [k, n] of M.RIN[e.cur]) fn(k, n); }
    if (e.def.ammo && e.ammo > 0) { const n = Math.floor(e.ammo / S.perBox(e.def.ammo)); if (n) fn(e.def.ammo, n); }
  }
  function empty(e) { for (const s of e.items) belts.free(s); e.items.length = 0; e.held = null; e.inv = {}; e.out = {}; e.outN = e.count = 0; e.cur = null; e.progress = 0; e.pend = false; }
  function erase(e, info) {
    entities.delete(e.id); const l = types[e.type]; l.splice(l.indexOf(e), 1); grid.put(e, null); const i = hurt.indexOf(e); if (i >= 0) hurt.splice(i, 1);
    if (F.core === e) F.core = null; touch(); emit('remove', { ent: e, ...info });
  }
  F.byType = t => types[t] ?? []; // live list: read it, don't keep or change it
  F.at = grid.at;

  // ---- placement -----------------------------------------------------------------------------------------
  const no = (reason, more) => ({ ok: false, reason, ...more });
  function canPlace(type, gx, gz, rot = 0, free = false) {
    const def = BUILDINGS[type]; if (!def || def.hidden || def.tool) return no('Locked'); if (!free && G.unlocked && !G.unlocked.has(type)) return no('Locked: needs research');
    const [w, d] = def.size; let old = null; if (def.single && types[type]?.length) return no('One is enough'); if (def.reach && F.core && Math.hypot(gx + w / 2 - F.core.cx, gz + d / 2 - F.core.cz) > def.reach) return no(`Has to stand within ${def.reach} m of the core`);
    for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) {
      const e = grid.at(x, z);
      if (e) {
        if (e.type === type && e.gx === gx && e.gz === gz) { if (e.rot === rot) return no('Already here', { same: true, ent: e }); old = e; continue; }
        if (e.isBelt && MOVERS.has(type)) { old = e; continue; }
        if (e.isBelt || (e.type === 'inserter' && MOVERS.has(type))) return no(`${e.def.name} in the way: remove it first`, { ent: e });
        return no(e.type === 'core' ? 'Blocked by the core' : `Blocked by ${e.def.name.toLowerCase()}`, { ent: e });
      }
      if (!G.world.isBuildable(x, z)) return no('Too steep'); if (G.rails?.blocks?.(x, z)) return no('Railway line in the way');
    }
    if (old?.type === type) return { ok: true, reason: '', replace: old, turn: true };
    if (DIGS.has(type)) { let ore = 0, wet = 0; for (let i = 0; i < w * d; i++) { const q = G.world.oreAt(gx + i % w, gz + (i / w | 0)); if (q?.left > 0) if (M.digs(def, q.item)) ore++; else wet++; } if (!ore) return no(type === 'pump' ? 'Needs an oil seep underneath' : wet ? 'That is oil: it takes a pump' : 'Needs ore underneath'); }
    if (def.road) { const r = G.freight?.toRoad(gx + w / 2, gz + d / 2) ?? 0; if (r > def.road) return no(`Has to stand within ${def.road} m of a road`); }
    if (def.solid) for (const p of G.players?.list ?? [G.player]) if (p?.alive && p.pos.y < def.height - .05 && Math.abs(p.pos.x - gx - w / 2) < w / 2 + .3 && Math.abs(p.pos.z - gz - d / 2) < d / 2 + .3) return no('Someone is standing here');
    if (!free && !(who().count(type) >= 1)) return no(`No ${def.name.toLowerCase()} in your backpack`, { lacks: type });
    return old ? { ok: true, reason: '', replace: old } : OK;
  }
  const def0 = t => BUILDINGS[t];
  F.canPlace = (type, gx, gz, rot, free) => canPlace(type, gx, gz, rot & 3, free);
  // ---- rules --------------------------------------------------------------------------------------------------
  const RULED = new Set(['inserter', 'splitter']);
  // Anything from outside goes through here. A rule is [picks joined by commas, side, item, below], or null
  F.cleanRule = (type, r) => { if (!RULED.has(type) || !Array.isArray(r)) return null; const p = [...new Set(String(r[0] ?? '').split(','))].filter(k => ITEMS[k] && !ITEMS[k].tool).slice(0, 8), item = type === 'inserter' && ITEMS[r[2]] ? r[2] : '', n = Math.max(1, Math.min(6000, Math.round(+r[3]) || 100)), side = type === 'splitter' ? Math.max(0, Math.min(2, r[1] | 0)) : 1; return p.length || item ? [p.join(','), side, item, n] : null; };
  F.ruleOf = e => RULED.has(e?.type) && (e.pick || e.item) ? [e.pick?.join(',') ?? '', e.side, e.item ?? '', e.below] : null;
  const putRule = (e, r) => { e.pick = r?.[0] ? r[0].split(',') : null; e.side = r ? r[1] : 1; e.item = r?.[2] || null; e.below = r ? r[3] : 100; };
  F.setRule = (e, r) => { if (!e || !entities.has(e.id) || !RULED.has(e.type)) return false; const was = e.side; putRule(e, F.cleanRule(e.type, r)); if (!r && e.type === 'splitter') e.side = was; emit('rule:set', { ent: e }); return true; };
  F.place = (type, gx, gz, rot = 0, { free = false, recipe = null, rule = null, silent = false } = {}) => {
    rot &= 3; const c = canPlace(type, gx, gz, rot, free); if (!c.ok) return null;
    if (c.turn) { turn(c.replace, rot, silent); if (recipe && recipe !== c.replace.recipe) F.setRecipe(c.replace, recipe); if (rule) F.setRule(c.replace, rule); return c.replace; }
    if (c.replace) F.remove(c.replace, { refund: true, silent: true });
    if (!free) who().take(type, 1);
    const e = make(type, gx, gz, rot); if (def0(type).makes && RECIPES[recipe]?.at === def0(type).makes) { e.recipe = recipe; e.need = M.needOf(recipe); } if (rule) putRule(e, F.cleanRule(type, rule));
    return insert(e, silent);
  };
  F.remove = (e, { refund = true, silent = false } = {}) => {
    if (!e || e.type === 'core' || !entities.has(e.id)) return false;
    if (STORES.has(e.type) && e.count > 0 && !silent) { F.takeOut(e, '*'); if (e.count > 0) { G.packs.deny(`Your backpack is full. ${e.count} things are still in there`); return false; } } // a full warehouse does not fit in a backpack
    contents(e, S.home); if (refund && !e.def.hidden) S.home(e.type, 1);
    erase(e, silent ? { silent: true } : { refund }); empty(e); return true;
  };
  // Listeners see a turn as the building leaving and coming back, so nothing needs a special case.
  function turn(e, rot, silent) {
    emit('remove', { ent: e, silent: true, turned: true }); e.rot = rot & 3; if (e.type === 'tunnel') e.end = belts.tunnelEnd(e.gx, e.gz, e.rot, e).end;
    if (e.def.ammo && e.targetId == null) e.yaw = Math.atan2(-DIRS[e.rot][0], -DIRS[e.rot][1]);
    for (const s of e.items) { s.f = 0; s.pt = s.t; } touch(); emit('place', { ent: e, silent: true, turned: true }); if (!silent) emit('rotate', { ent: e });
  }
  F.rotate = (e, by = 1) => { if (!e || e.type === 'core' || !entities.has(e.id)) return false; turn(e, e.rot + by); return true; };
  F.setRecipe = (e, id) => {
    if (!e || !e.def.makes || (id && RECIPES[id]?.at !== e.def.makes)) return false; if (e.recipe === (id ?? null)) return true;
    contents(e, S.home); empty(e); e.recipe = id ?? null; e.need = M.needOf(id); touch(); emit('recipe:set', { ent: e }); return true;
  };
  F.tunnelEnd = (gx, gz, rot) => { const q = grid.at(gx, gz); return belts.tunnelEnd(gx, gz, rot & 3, q); };
  F.outCell = (type, gx, gz, rot, out = [0, 0]) => { // where a building placed like this hands things on, or null
    const def = BUILDINGS[type]; if (MAKERS.has(type)) return M.frontCell(gx, gz, def.size[0], rot & 3, 0, out);
    if (MOVERS.has(type) || type === 'inserter') { out[0] = gx + DIRS[rot & 3][0]; out[1] = gz + DIRS[rot & 3][1]; return out; } return null;
  };
  F.covers = power.covers; F.poleLinks = power.poleLinks;

  // ---- health --------------------------------------------------------------------------------------------
  F.damage = (e, amount, src) => {
    if (!e || !(amount > 0) || !entities.has(e.id) || e.hp <= 0) return false;
    if (!S.auth()) { emit('ent:hurt', { ent: e, amount, src }); return false; }
    if (src === 'enemy' && e.def.frail) amount *= e.def.frail; e.hp = Math.max(0, e.hp - amount); if (!hurt.includes(e)) hurt.push(e); emit('ent:hurt', { ent: e, amount, src });
    if (e.type === 'core') { emit('core:hurt', { hp: e.hp }); if (e.hp <= 0 && !dead) { dead = true; emit('core:die'); } return dead; }
    if (e.hp > 0) return false;
    emit('ent:die', { ent: e, src }); if (entities.has(e.id)) { erase(e, { died: true }); empty(e); } return true;
  };
  F.repair = (e, amount) => { if (!e || !entities.has(e.id) || e.hp <= 0 || e.hp >= e.maxHp) return 0; const n = Math.min(amount, e.maxHp - e.hp); e.hp += n; emit('ent:repair', { ent: e, amount: n }); return n; };

  // ---- by hand -------------------------------------------------------------------------------------------
  F.insertByHand = (e, id, n = 1) => { if (!e || !entities.has(e.id) || !S.auth()) return 0; const p = who(); let k = 0; n = Math.min(n, p.count(id)); while (k < n && accepts(S, e, id, true, true)) { give(S, e, id); k++; } p.take(id, k); return k; };
  F.accepts = (e, id) => accepts(S, e, id, true, true); F.suits = (e, id) => suits(S, e, id);
  // Out of a crate or a machine and into the backpack. id = one kind, or '*' for all of a crate, or for whatever a machine has finished.
  F.takeOut = (e, id = '*', n = 1e9) => {
    if (!e || !entities.has(e.id) || !S.auth()) return 0; const p = who(); let got = 0; const store = STORES.has(e.type), boxes = [];
    const pull = (box, k, made) => { const q = Math.min(Math.floor(box[k] ?? 0), n - got, p.room(k)); if (!(q > 0)) return; box[k] -= q; if (!(box[k] > 0)) delete box[k]; if (made) e.outN -= q; else e.count -= q; p.add(k, q); got += q; boxes.push([k, q]); };
    if (id === '*') { for (const k of Object.keys(store || e.type === 'locker' ? e.inv : e.out)) pull(store || e.type === 'locker' ? e.inv : e.out, k, !(store || e.type === 'locker')); }
    else if (ITEMS[id]) { if (e.out[id] > 0) pull(e.out, id, true); if (e.inv[id] > 0) pull(e.inv, id, false); if (e.def.ammo === id) { const per = S.perBox(id), q = Math.min(Math.floor(e.ammo / per), n, p.room(id)); if (q > 0) { e.ammo -= q * per; p.add(id, q); got += q; boxes.push([id, q]); } } }
    for (const [item, q] of boxes) emit('pack:take', { item, n: q, by: p.id, ent: e }); return got;
  };
  // Off the belts round this one, as long as there is room
  F.gather = e => { if (!e?.isBelt || !entities.has(e.id) || !S.auth()) return 0; const p = who(); let got = 0; for (const b of entities.values()) { if (!b.isBelt || Math.hypot(b.cx - e.cx, b.cz - e.cz) > 2.6) continue; for (let i = b.items.length - 1; i >= 0; i--) { const s = b.items[i]; if (p.room(s.id) < 1) continue; p.add(s.id, 1); emit('pack:take', { item: s.id, n: 1, by: p.id, ent: b }); belts.free(s); belts.drop(b.items, i); got++; } } return got; };
  // Digging by hand: slow, and always possible
  F.dig = (gx, gz) => { const p = who(), t = G.time.now; if (!S.auth() || t - p.dug < G.cfg.PACK.digEvery * .8) return 0; const o = G.world.oreAt(gx, gz); if (!o || o.item === 'crude' || p.room(o.item) < 1 || !(G.world.takeOre(gx, gz, 1) > 0)) return 0; p.dug = t; p.add(o.item, 1); S.mined(gx, gz, 1); S.note(o.item, 1, 0); emit('pack:take', { item: o.item, n: 1, by: p.id }); return 1; };
  F.byHand = G.packs.byHand; F.handCraft = (id, n = 1) => S.auth() ? G.packs.craft(who(), id, n) : 0; F.cancelCraft = i => G.packs.cancel(who(), i); F.affordable = id => G.packs.can(who(), id) > 0;

  // ---- queries for other systems ---------------------------------------------------------------------------
  Object.assign(F, { power: power.P, wires: power.wires, itemPos: belts.itemPos, raycast: grid.raycast, pick: grid.pick, collide: grid.collide, topAt: grid.topAt, beltPush: grid.beltPush, statusOf: M.statusOf });
  Object.defineProperty(F, 'signature', { get: () => power.P.demand, enumerable: true });
  F.armAt = e => e.parm + (e.arm - e.parm) * F.alpha; // smooth loader arm angle, 0 pickup .. 1 drop
  F.contents = (e, fn) => contents(e, fn);

  // ---- the clock -------------------------------------------------------------------------------------------
  function relink() {
    dirty = false; runners.length = makers.length = arms.length = 0;
    for (const e of entities.values()) if (e.isBelt) runners.push(e); else if (MAKERS.has(e.type)) makers.push(e); else if (e.type === 'inserter') arms.push(e);
    belts.relink(runners); M.relink(makers, arms); for (const b of runners) if (b.li >= b.feeders.length) b.li = -1; power.relink();
  }
  F.flush = () => { if (dirty) relink(); };
  function watchMods() {
    if (G.mods.beltSpeed !== beltMul) { beltMul = G.mods.beltSpeed; for (const e of entities.values()) if (e.isBelt) { e.speed = e.def.speed * beltMul; e.v = e.speed * STEP; } }
    if (G.mods.buildHp !== hpMul) { const k = G.mods.buildHp / hpMul; hpMul = G.mods.buildHp; for (const e of entities.values()) { e.maxHp = e.def.hp * hpMul; if (S.auth()) e.hp = Math.min(e.maxHp, e.hp * k); } }
  }
  function tick() {
    S.tick++; if (dirty) relink(); watchMods(); power.step(); belts.step();
    for (let i = 0; i < makers.length; i++) { const m = makers[i]; if (m.type === 'drill' || m.type === 'pump') M.stepDrill(m); else if (m.type === 'depot' || m.type === 'station') { m.want = m.trucks > 0; m.active = m.want && m.sat > .02; if (m.outN > 0) M.pushOut(m); else m.pend = false; } else M.stepCraft(m); }
    const labs = types.lab; for (let i = 0; i < labs.length; i++) M.stepLab(labs[i]);
    for (let i = 0; i < arms.length; i++) M.stepArm(arms[i]);
    for (let i = hurt.length - 1; i >= 0; i--) { const e = hurt[i]; if (e.hp >= e.maxHp) { hurt[i] = hurt[hurt.length - 1]; hurt.pop(); } else if (G.mods.autoRepair > 0 && !dead && e.net && e.net.sat > .1) e.hp = Math.min(e.maxHp, e.hp + G.mods.autoRepair * STEP); }
    stepRates();
  }
  F.update = dt => {
    if (dirty) relink(); acc += Math.min(Math.max(dt, 0), .3); let n = 0; while (acc >= STEP - 1e-9 && n++ < 10) { tick(); acc -= STEP; } if (acc < 0) acc = 0;
    S.alpha = F.alpha = Math.min(1, acc / STEP);
  };

  // ---- packing: one plain object per building, used by saves (exact) and by co-op (rounded) ------------------
  const r3 = x => Math.round(x * 1000) / 1000, same = x => x, full = o => ({ ...o }), some = o => { const q = {}; for (const k in o) if (o[k] > 0) q[k] = o[k]; return q; };
  function pack(e, exact) {
    const r = exact ? same : r3, bag = exact ? full : some, o = { id: e.id, y: e.type, x: e.gx, z: e.gz, r: e.rot, h: r(e.hp) }, ru = F.ruleOf(e); if (ru) o.ru = ru;
    if (e.isBelt) {
      if (e.items.length) { o.it = []; for (const s of e.items) o.it.push(s.id, r(s.t), s.f, s.o); }
      if (e.li >= 0) o.li = e.li; if (e.armLast) o.al = 1; if (e.claim >= S.tick - 1) o.cl = e.claim - S.tick; if (e.type === 'tunnel') o.e = e.end; if (e.type === 'splitter') { o.rr = e.rr; if (e.stuck) o.sk = e.stuck; }
    } else if (e.type === 'inserter') { if (e.arm) o.a = r(e.arm); if (e.held) o.hd = e.held; if (e.wait) o.w = e.wait; if (e.want) o.wn = 1; }
    else {
      for (const k in e.inv) { o.i = bag(e.inv); break; } for (const k in e.out) { o.o = bag(e.out); break; }
      if (e.recipe) o.rc = e.recipe; if (e.cur) o.cu = e.cur; if (e.progress) o.p = r(e.progress); if (e.pend) o.pd = 1; if (e.want) o.wn = 1; if (e.oc) o.oc = e.oc; if (e.fuel) o.fu = r(e.fuel); if (e.def.ammo) o.am = e.ammo; if (e.type === 'depot' || e.type === 'station') { if (e.to != null) o.to = e.to; if (e.trucks) o.tk = e.trucks; if (e.cars) o.cs = e.cars; if (e.charge > 0) o.ch = Math.round(e.charge); }
    }
    return o;
  }
  const total = o => { let n = 0; for (const k in o) n += o[k]; return n; }, clean = o => { const q = {}; for (const k in o ?? {}) if (ITEMS[k] && o[k] >= 0) q[k] = +o[k]; return q; };
  function unpack(e, o) {
    e.hp = Math.min(+o.h || 0, e.maxHp); if (RULED.has(e.type)) putRule(e, F.cleanRule(e.type, o.ru));
    if (e.isBelt) {
      const it = o.it ?? [], n = it.length >> 2; let close = n === e.items.length;
      for (let i = 0; i < n && close; i++) close = e.items[i].id === it[i * 4] && Math.abs(e.items[i].t - it[i * 4 + 1]) < .4 && e.items[i].o === it[i * 4 + 3];
      if (close) for (let i = 0; i < n; i++) { const s = e.items[i], q = (it[i * 4 + 1] - s.t) * .5; s.t += q; s.pt += q; s.f = it[i * 4 + 2]; } // glide towards the host instead of jumping
      else { for (const s of e.items) belts.free(s); e.items.length = 0; for (let i = 0; i < n; i++) if (ITEMS[it[i * 4]]) { const s = belts.make(it[i * 4], +it[i * 4 + 1], it[i * 4 + 2] | 0); s.o = it[i * 4 + 3] | 0; e.items.push(s); } }
      e.li = o.li ?? -1; e.armLast = !!o.al; e.claim = o.cl !== undefined ? S.tick + o.cl : -9; if (e.type === 'tunnel' && o.e && e.end !== o.e) { e.end = o.e; touch(); } if (e.type === 'splitter') { e.rr = o.rr ?? 2; e.stuck = o.sk ?? 0; }
    } else if (e.type === 'inserter') { e.arm = o.a ?? 0; if (Math.abs(e.parm - e.arm) > .3) e.parm = e.arm; e.held = ITEMS[o.hd] ? o.hd : null; e.wait = o.w ?? 0; e.want = !!o.wn; }
    else {
      e.inv = clean(o.i); e.out = clean(o.o); e.count = total(e.inv); e.outN = total(e.out); const rc = RECIPES[o.rc] ? o.rc : null;
      if (rc !== e.recipe) { e.recipe = rc; if (e.def.makes) { e.need = M.needOf(rc); touch(); emit('recipe:set', { ent: e, net: true }); } }
      e.cur = RECIPES[o.cu] || ITEMS[o.cu] ? o.cu : null; e.progress = o.p ?? 0; e.pend = !!o.pd; e.want = !!o.wn; e.oc = o.oc ?? 0; if (DIGS.has(e.type)) M.findOre(e); if (e.type === 'depot' || e.type === 'station') { e.to = o.to ?? null; e.trucks = o.tk ?? 0; if (e.type === 'station') { e.cars = String(o.cs ?? '').replace(/[^cobtma]/g, '').slice(0, 12) || 'cc'; e.charge = +o.ch || 0; } } e.fuel = o.fu ?? 0; if (e.def.ammo) e.ammo = o.am ?? 0;
    }
  }
  F.packEnt = e => pack(e, false);
  F.applyEnt = (o, silent) => {
    if (!o || !Object.hasOwn(BUILDINGS, o.y) || !Number.isInteger(o.id) || !Number.isInteger(o.x) || !Number.isInteger(o.z)) return null; const rot = o.r & 3; let e = entities.get(o.id);
    if (e && (e.type !== o.y || e.gx !== o.x || e.gz !== o.z)) { F.dropEnt(e.id, true); e = null; }
    if (e) { if (e.rot !== rot) turn(e, rot, true); unpack(e, o); if (e.hp < e.maxHp && !hurt.includes(e)) hurt.push(e); return e; }
    const [w, d] = BUILDINGS[o.y].size; for (let x = o.x; x < o.x + w; x++) for (let z = o.z; z < o.z + d; z++) { const q = grid.at(x, z); if (q) F.dropEnt(q.id, true); }
    e = make(o.y, o.x, o.z, rot, o.id); nextId = Math.max(nextId, o.id + 1); if (o.y === 'tunnel') e.end = o.e === 'out' ? 'out' : 'in'; if (silent) e.born -= 10; unpack(e, o); if (e.hp < e.maxHp) hurt.push(e); return insert(e, silent);
  };
  F.dropEnt = (id, silent, die) => { const e = entities.get(id); if (!e) return; if (die) emit('ent:die', { ent: e, net: true }); erase(e, { silent: !!silent, died: !!die }); empty(e); };
  F.packGlobals = () => ({ rates: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, [r3(v.made), r3(v.used)]])) });
  F.applyGlobals = o => {
    if (!o) return;
    for (const k in o.rates ?? {}) if (ITEMS[k]) rates[k] = { made: o.rates[k][0], used: o.rates[k][1] };
  };

  // ---- saving ----------------------------------------------------------------------------------------------
  F.serialize = () => {
    F.flush();
    return { v: 1, tick: S.tick, acc, nextId, hpMul, dem: power.P.nets.map(n => n.dem), mined: [...mined].map(([k, n]) => [grid.unkeyX(k), grid.unkeyZ(k), n]), ents: [...entities.values()].map(e => pack(e, true)) };
  };
  function wipe() {
    for (const e of [...entities.values()]) { erase(e, { silent: true }); empty(e); } grid.clear(); hurt.length = 0; for (const k in rates) delete rates[k]; ring.fill(0); sum.fill(0);
    bucket = seen = 0; acc = S.tick = S.alpha = F.alpha = 0; S.savedDem = null; nextId = 1; hpMul = G.mods.buildHp; dead = false; touch();
  }
  F.load = d => {
    if (!d || d.v !== 1) return F.reset(); const before = new Map(mined); wipe(); mined.clear();
    S.tick = d.tick; hpMul = d.hpMul ?? 1;
    for (const [x, z, n] of d.mined ?? []) { const k = grid.key(x, z), more = n - (before.get(k) ?? 0); mined.set(k, n); if (more > 0) G.world.takeOre(x, z, more); } // dig the pit back out
    for (const o of d.ents) F.applyEnt(o, true); if (!F.core) insert(make('core', -2, -2, 0), true);
    acc = d.acc ?? 0; nextId = d.nextId; S.savedDem = d.dem; relink();
  };
  // A run from when the core had a stock: it keeps what was in it, as a crate would, and you get your pockets filled out of it.
  F.settleOld = d => { const c = F.core, st = clean(d?.stock); if (!c || !Object.keys(st).length) return; const p = G.packs.me; p.items = {}; for (const k in st) { const n = Math.min(Math.floor(st[k]), G.cfg.stackOf(k) * (/_ore$|^(stone|coal|scrap|crude|bauxite)$/.test(k) ? 1 : 2)); if (n > 0) { p.items[k] = n; st[k] = Math.floor(st[k]) - n; } if (!(st[k] > 0)) delete st[k]; } c.inv = st; c.count = total(st); G.bus.emit('stock:old', { left: c.count }); };
  F.reset = () => { wipe(); mined.clear(); insert(make('core', -2, -2, 0), true); relink(); };
  F.reset();
  return F;
}
