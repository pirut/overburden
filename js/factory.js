// The factory: a deterministic 30 Hz simulation with no rendering in it. This file owns the entities, the stock,
// placement, damage, saving and co-op packing; belts.js, machines.js and power.js do the moving parts; grid.js finds things.
//
// One tick runs: power → belts (downstream first) → machines → loader arms → core. Networks and links between
// buildings are worked out only when something is placed, removed or turned (relink).
import { createGrid } from './grid.js';
import { createBelts } from './belts.js';
import { createMachines, accepts, suits, give } from './machines.js';
import { createPower } from './power.js';

const STEP = 1 / 30, BUCKETS = 30, BUCKET_TICKS = 60; // rates look back 30 × 2 s
const MOVERS = new Set(['belt', 'splitter', 'tunnel']), SINKS = new Set(['core', 'chest', 'warehouse', 'furnace', 'assembler', 'refinery', 'hall', 'generator', 'turbine', 'lab', 'turret', 'mortar', 'cannon', 'terminal', 'depot', 'station']);
const MAKERS = new Set(['drill', 'pump', 'furnace', 'assembler', 'refinery', 'hall', 'depot', 'station']), DIGS = new Set(['drill', 'pump']);
const PLURAL = { iron_plate: 'iron plates', copper_plate: 'copper plates', gear: 'gears', circuit: 'circuits', wire: 'wire', steel: 'steel' };
const OK = Object.freeze({ ok: true, reason: '' });

export function createFactory(G) {
  const { BUILDINGS, ITEMS, RECIPES, DIRS, START_STOCK, REFUND, AMMO_PER_BOX } = G.cfg, IDS = Object.keys(ITEMS), ROW = Object.fromEntries(IDS.map((id, i) => [id, i]));
  const entities = new Map(), types = {}, stock = {}, craftQueue = [], rates = {};
  const S = { G, STEP, tick: 0, alpha: 0, scrapT: 0, savedDem: null, auth: () => G.auth !== false, perBox: id => AMMO_PER_BOX[id] ?? 1 };
  const grid = S.grid = createGrid(S), F = S.F = { entities, stock, craftQueue, rates, core: null, alpha: 0, version: 0, tickMs: 0 };
  for (const t in BUILDINGS) types[t] = [];
  let nextId = 1, acc = 0, dirty = true, hpMul = 1, beltMul = 0, dead = false;
  const runners = [], makers = [], arms = [], hurt = [], mined = new Map();
  const belts = S.belts = createBelts(S), M = createMachines(S), power = createPower(S);
  const emit = (name, data) => G.bus.emit(name, data);

  // ---- counting ------------------------------------------------------------------------------------------
  const ring = new Float64Array(IDS.length * 2 * BUCKETS), sum = new Float64Array(IDS.length * 2), incoming = new Float64Array(IDS.length); let bucket = 0, seen = 0;
  S.note = (id, made, used) => { const i = ROW[id] * 2; if (made) { ring[bucket * sum.length + i] += made; sum[i] += made; } if (used) { ring[bucket * sum.length + i + 1] += used; sum[i + 1] += used; } };
  function stepRates() {
    seen++; if (seen % BUCKET_TICKS === 0) { bucket = (bucket + 1) % BUCKETS; const o = bucket * sum.length; for (let i = 0; i < sum.length; i++) { sum[i] -= ring[o + i]; ring[o + i] = 0; } }
    if (seen % 30) return; const secs = Math.min(BUCKETS * BUCKET_TICKS, Math.max(300, seen)) * STEP;
    for (let i = 0; i < IDS.length; i++) { const a = sum[i * 2] * 60 / secs, b = sum[i * 2 + 1] * 60 / secs, r = rates[IDS[i]]; if (r) { r.made = a; r.used = b; } else if (a || b) rates[IDS[i]] = { made: a, used: b }; }
  }
  // Items reaching the core count at once; the event is batched five times a second.
  S.deliver = (id, n) => { if (S.auth()) stock[id] = (stock[id] ?? 0) + n; incoming[ROW[id]] += n; };
  S.home = (id, n) => { if (S.auth()) stock[id] = (stock[id] ?? 0) + n; };
  S.mined = (x, z, n) => { const k = grid.key(x, z); mined.set(k, (mined.get(k) ?? 0) + n); };
  function flushIncoming() { for (let i = 0; i < IDS.length; i++) if (incoming[i]) { const n = incoming[i]; incoming[i] = 0; emit('deliver', { item: IDS[i], n }); } }

  // ---- stock ---------------------------------------------------------------------------------------------
  F.has = cost => { for (const k in cost) if (!(stock[k] >= cost[k])) return false; return true; };
  F.spend = cost => { if (!S.auth() || !F.has(cost)) return false; for (const k in cost) stock[k] -= cost[k]; return true; };
  F.add = (id, n = 1) => { if (S.auth() && ITEMS[id]) stock[id] = (stock[id] ?? 0) + n; };
  F.take = (id, n = 1) => { if (!S.auth()) return 0; n = Math.max(0, Math.min(n, Math.floor(stock[id] ?? 0))); if (n) stock[id] -= n; return n; };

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
    for (const s of e.items) fn(s.id, 1); if (e.held) fn(e.held, 1); if (e.type === 'core') return;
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
  const lacking = cost => { for (const k in cost) if (!(stock[k] >= cost[k])) return k; return null; };
  const short = k => `Not enough ${PLURAL[k] ?? ITEMS[k].name.toLowerCase()}`;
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
    if (!free) for (const k in def.cost) if (!((stock[k] ?? 0) + (old?.def.cost[k] ?? 0) * REFUND >= def.cost[k])) return no(short(k), { lacks: k });
    return old ? { ok: true, reason: '', replace: old } : OK;
  }
  const def0 = t => BUILDINGS[t];
  F.canPlace = (type, gx, gz, rot, free) => canPlace(type, gx, gz, rot & 3, free);
  F.place = (type, gx, gz, rot = 0, { free = false, recipe = null, silent = false } = {}) => {
    rot &= 3; const c = canPlace(type, gx, gz, rot, free); if (!c.ok) return null;
    if (c.turn) { turn(c.replace, rot, silent); if (recipe && recipe !== c.replace.recipe) F.setRecipe(c.replace, recipe); return c.replace; }
    if (c.replace) F.remove(c.replace, { refund: true, silent: true });
    if (!free) F.spend(BUILDINGS[type].cost);
    const e = make(type, gx, gz, rot); if (def0(type).makes && RECIPES[recipe]?.at === def0(type).makes) { e.recipe = recipe; e.need = M.needOf(recipe); }
    return insert(e, silent);
  };
  F.remove = (e, { refund = true, silent = false } = {}) => {
    if (!e || e.type === 'core' || !entities.has(e.id)) return false;
    contents(e, S.home); if (refund) for (const k in e.def.cost) S.home(k, Math.floor(e.def.cost[k] * REFUND));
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
  F.insertByHand = (e, id, n = 1) => { if (!e || !entities.has(e.id) || !S.auth()) return 0; let k = 0; while (k < n && stock[id] >= 1 && accepts(S, e, id, true, true)) { stock[id]--; if (e.type === 'core') { stock[id]++; break; } give(S, e, id); k++; } return k; };
  F.accepts = (e, id) => accepts(S, e, id, true, true); F.suits = (e, id) => suits(S, e, id);
  F.byHand = id => { const r = RECIPES[id]; return !!r && r.at !== 'hall' && r.at !== 'refinery' && !id.startsWith('x_') && !id.startsWith('sci_') && (!r.tech || G.research?.done.has(r.tech)); }; // the core makes parts, not shipments
  F.handCraft = (id, n = 1) => {
    const r = RECIPES[id]; if (!r || id === 'recycle' || !F.byHand(id) || !(n >= 1) || !S.auth()) return 0; n = Math.floor(n);
    if (!craftQueue.length && !M.affordable(id)) return 0;
    const last = craftQueue.at(-1); if (last?.recipe === id) last.left += n; else craftQueue.push({ recipe: id, left: n, t: 0, on: false }); return n;
  };
  F.cancelCraft = i => { const q = craftQueue[i]; if (!q || !S.auth()) return false; if (q.on) for (const [id, n] of M.RIN[q.recipe]) S.home(id, n); craftQueue.splice(i, 1); return true; };
  F.affordable = M.affordable;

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
    if (F.core && !dead) M.stepCore(F.core);
    for (let i = hurt.length - 1; i >= 0; i--) { const e = hurt[i]; if (e.hp >= e.maxHp) { hurt[i] = hurt[hurt.length - 1]; hurt.pop(); } else if (G.mods.autoRepair > 0 && !dead && e.net && e.net.sat > .1) e.hp = Math.min(e.maxHp, e.hp + G.mods.autoRepair * STEP); }
    if (S.tick % 6 === 0) flushIncoming(); stepRates();
  }
  F.update = dt => {
    if (dirty) relink(); acc += Math.min(Math.max(dt, 0), .3); let n = 0; while (acc >= STEP - 1e-9 && n++ < 10) { tick(); acc -= STEP; } if (acc < 0) acc = 0;
    S.alpha = F.alpha = Math.min(1, acc / STEP);
  };

  // ---- packing: one plain object per building, used by saves (exact) and by co-op (rounded) ------------------
  const r3 = x => Math.round(x * 1000) / 1000, same = x => x, full = o => ({ ...o }), some = o => { const q = {}; for (const k in o) if (o[k] > 0) q[k] = o[k]; return q; };
  function pack(e, exact) {
    const r = exact ? same : r3, bag = exact ? full : some, o = { id: e.id, y: e.type, x: e.gx, z: e.gz, r: e.rot, h: r(e.hp) };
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
    e.hp = Math.min(+o.h || 0, e.maxHp);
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
  F.packGlobals = () => ({ stock: { ...stock }, queue: craftQueue.map(q => [q.recipe, q.left, r3(q.t), q.on ? 1 : 0]), scrap: r3(S.scrapT), rates: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, [r3(v.made), r3(v.used)]])) });
  F.applyGlobals = o => {
    if (!o) return; for (const k of IDS) if (o.stock) stock[k] = +o.stock[k] || 0; if (Number.isFinite(o.scrap)) S.scrapT = o.scrap;
    if (Array.isArray(o.queue)) { craftQueue.length = 0; for (const [recipe, left, t, on] of o.queue) if (RECIPES[recipe]) craftQueue.push({ recipe, left, t, on: !!on }); }
    for (const k in o.rates ?? {}) if (ITEMS[k]) rates[k] = { made: o.rates[k][0], used: o.rates[k][1] };
  };

  // ---- saving ----------------------------------------------------------------------------------------------
  F.serialize = () => {
    F.flush();
    return { v: 1, tick: S.tick, acc, nextId, hpMul, scrapT: S.scrapT, stock: { ...stock }, queue: craftQueue.map(q => ({ ...q })), dem: power.P.nets.map(n => n.dem), mined: [...mined].map(([k, n]) => [grid.unkeyX(k), grid.unkeyZ(k), n]), ents: [...entities.values()].map(e => pack(e, true)) };
  };
  function wipe() {
    for (const e of [...entities.values()]) { erase(e, { silent: true }); empty(e); } grid.clear(); hurt.length = craftQueue.length = 0; for (const k in rates) delete rates[k]; ring.fill(0); sum.fill(0); incoming.fill(0);
    bucket = seen = 0; for (const id of IDS) stock[id] = 0; acc = S.tick = S.scrapT = S.alpha = F.alpha = 0; S.savedDem = null; nextId = 1; hpMul = G.mods.buildHp; dead = false; touch();
  }
  F.load = d => {
    if (!d || d.v !== 1) return F.reset(); const before = new Map(mined); wipe(); mined.clear();
    S.tick = d.tick; hpMul = d.hpMul ?? 1;
    for (const [x, z, n] of d.mined ?? []) { const k = grid.key(x, z), more = n - (before.get(k) ?? 0); mined.set(k, n); if (more > 0) G.world.takeOre(x, z, more); } // dig the pit back out
    for (const o of d.ents) F.applyEnt(o, true); if (!F.core) insert(make('core', -2, -2, 0), true);
    for (const k of IDS) stock[k] = d.stock[k] ?? 0; for (const q of d.queue ?? []) craftQueue.push({ ...q }); acc = d.acc ?? 0; S.scrapT = d.scrapT ?? 0; nextId = d.nextId; S.savedDem = d.dem; relink();
  };
  F.reset = () => { wipe(); mined.clear(); for (const id in START_STOCK) stock[id] = START_STOCK[id]; insert(make('core', -2, -2, 0), true); relink(); };
  F.reset();
  return F;
}
