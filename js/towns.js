// The people who live here. A town is a camp with houses round it: clear the garrison out of the square and the town is free.
// A free town pulls its statue down, costs the president some of his grip, and gives you what it makes, every few minutes, for as
// long as it stays free. The goods are real: they lie in a crate in the square until somebody fetches them. Build a truck depot or
// a rail station in town that sends somewhere, and the town's own truck brings them there instead. If a convoy brings soldiers
// back, that stops until somebody clears them out again, and what lay in the crate is theirs.
//   G.towns.free   Map id -> {id, name, town, lake, x, z, t, crate}     G.towns.makes(camp)   what it would give: {item: n}
//   G.towns.waiting(id)   how many things lie in its crate               G.towns.owns(entity id)   is this one of those crates?
// Events: town:free {id, name, city, gives, crate}   town:lost {id, name}   town:gift {id, name, gives, crate, to: 'crate' | 'depot' | 'station'}
import { hash2, mix } from './worldgen.js';

const EVERY = 300, SPEED = 9, REACH = { 1: 110, 2: 140 }, GOODS = [['iron_plate', 180], ['copper_plate', 180], ['gear', 100], ['wire', 200], ['circuit', 50], ['steel', 60], ['concrete', 80], ['stone', 180], ['motor', 20], ['plastic', 30]], WET = [['fuel', 50], ['plastic', 30], ['crude', 80], ['stone', 180]], { hypot, atan2, round, max, min } = Math;
export function createTowns(G) {
  const free = new Map(), S = G.state, F = () => G.factory, get = id => F().entities.get(id) ?? null; let seen = false, look = 2, first = true, runs = [];
  const camp = (id, x, z) => (G.world.campsNear?.(x, z, 60, []) ?? []).find(c => c.id === id), say = (id, d) => G.story?.say?.(id, d);
  // Early on a town only has simple things to give. Later the same town gives more of it.
  const makes = c => { const h = mix(G.seed ^ 0x70e5, hash2(17, round(c.x), round(c.z))), L = c.lake ? WET : GOODS, o = {}, k = 1 + min(3, (G.orders?.n ?? 0) * .4 + (S.wave | 0) * .04); for (let i = 0; i < (c.town === 2 ? 3 : 1); i++) { const [item, n] = L[(h + i * 3) % L.length]; o[item] = round(n * k * (c.town === 2 ? 1.4 : 1) / 5) * 5; } return o; };
  function crateOf(t) { // the one in the square, or a new one if it is gone
    const e = get(t.crate); if (e?.type === 'chest') return e; const cx = Math.floor(t.x), cz = Math.floor(t.z); for (let r = 3; r < 15; r++) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + r, x = cx + round(Math.cos(a) * r), z = cz + round(Math.sin(a) * r); if (!F().canPlace('chest', x, z, 0, true).ok) continue; const q = F().place('chest', x, z, 0, { free: true }); if (q) { t.crate = q.id; return q; } } return null;
  }
  // The nearest depot or station in town that sends somewhere and has room
  const depotOf = t => { let best = null, bd = REACH[t.town] ?? 110; for (const type of ['depot', 'station']) for (const e of F().byType(type)) { const d = hypot(e.cx - t.x, e.cz - t.z); if (d < bd && e.to != null && e.count < e.def.capacity) { bd = d; best = e; } } return best; };
  const load = (e, gives) => { for (const k in gives) { const n = min(gives[k], max(0, e.def.capacity - e.count)); if (n > 0) { e.inv[k] = (e.inv[k] ?? 0) + n; e.count += n; F().note?.(k, n, 0); } } };
  function give(t) {
    const gives = makes(t), d = depotOf(t); if (d) { send(t, d, gives); return; } const e = crateOf(t); if (!e) return; load(e, gives); G.bus.emit('town:gift', { id: t.id, name: t.name, gives, crate: e.id, to: 'crate' }); if (first) { first = false; say('t_gift', 3); }
  }
  // The town's own truck: out of the square, along the road, up to your depot
  function send(t, d, gives) { const way = [[t.x, t.z], ...(G.world.roadPath?.(t.x, t.z, d.cx, d.cz) ?? []), [d.cx, d.cz]], at = [0]; for (let i = 1; i < way.length; i++) at.push(at[i - 1] + hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1])); runs.push({ t: t.id, d: d.id, type: d.type, gives, way, at, len: max(1, at.at(-1) - 4), s: 0, i: 1, body: null }); }
  function drive(r, dt) {
    const d = get(r.d), t = free.get(r.t); if (!d || !t) { if (r.body) G.convoys.drop(r.body); if (t) give(t); return false; }
    r.s += dt * SPEED * min(1, max(.3, (r.len - r.s) / 14)); while (r.i < r.way.length - 1 && r.at[r.i] < r.s) r.i++; const a = r.way[r.i - 1], b = r.way[r.i], l = r.at[r.i] - r.at[r.i - 1] || 1, k = min(1, max(0, (r.s - r.at[r.i - 1]) / l)), x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, rot = -atan2(b[1] - a[1], b[0] - a[0]), near = G.players.list.some(p => hypot(p.pos.x - x, p.pos.z - z) < 170);
    if (near && !r.body) { r.body = G.convoys.make(x, z, rot); r.body.mine = true; } if (r.body) { if (near) G.convoys.put(r.body, x, z, rot); else { G.convoys.drop(r.body); r.body = null; } }
    if (r.s < r.len - .3) return true; load(d, r.gives); G.bus.emit('town:gift', { id: t.id, name: t.name, gives: r.gives, to: r.type }); if (r.body) { const q = r.body; q.left = 6; q.st = 'halt'; setTimeout(() => G.convoys.drop(q), 6000); } return false;
  }
  G.bus.on('camp:clear', ({ id, pos }) => {
    const c = pos && camp(id, pos.x, pos.z); if (!c?.town) return; const t = { id, name: c.name, town: c.town, lake: c.lake, x: c.x, z: c.z, t: EVERY, crate: null }; free.set(id, t); G.fx?.dust?.({ x: c.x + 2, y: .4, z: c.z }, 5); G.audio?.play?.('explosion', { pos: { x: c.x, y: 1, z: c.z }, vol: .25 });
    G.bus.emit('town:free', { id, name: t.name, city: t.town === 2, gives: makes(t) }); say(t.town === 2 ? 't_city' : 't_free', 5); say('t_out', 26); if (G.auth) { G.story?.shake?.(t.town === 2 ? 5 : 2.4); t.t = 12; }
  });
  G.bus.on('town:gift', ({ id, crate }) => { const t = free.get(id); if (t && crate) t.crate = crate; });
  G.bus.on('camp:supplied', ({ id }) => { const t = free.get(id); if (!t) return; const e = get(t.crate); if (G.auth && e?.type === 'chest') F().dropEnt(e.id, false, true); free.delete(id); G.bus.emit('town:lost', { id, name: t.name }); say('t_lost', 2); });
  return {
    free, makes, waiting: id => { const e = get(free.get(id)?.crate); return e?.type === 'chest' ? e.count : 0; }, owns: id => { for (const t of free.values()) if (t.crate === id) return true; return false; }, depotOf, get runs() { return runs; },
    reset() { free.clear(); for (const r of runs) if (r.body) G.convoys?.drop?.(r.body); runs = []; seen = false; first = true; },
    serialize: () => ({ free: [...free.values()].map(({ id, name, town, lake, x, z, t, crate }) => ({ id, name, town, lake, x, z, t: runs.some(r => r.t === id) ? 5 : round(t), crate })), seen, first }),
    load(d) { free.clear(); runs = []; for (const t of Array.isArray(d?.free) ? d.free : []) if (t && typeof t.id === 'string' && Number.isFinite(t.x) && Number.isFinite(t.z)) free.set(t.id, { ...t, name: String(t.name ?? 'The town').slice(0, 30), t: max(5, +t.t || 60) }); seen = !!d?.seen; first = d?.first !== false; },
    update(dt) {
      if (S.mode !== 'play') return; if (G.auth) { for (const t of free.values()) if ((t.t -= dt) <= 0) { t.t = EVERY; give(t); } if (runs.length) runs = runs.filter(r => drive(r, dt)); }
      if ((look -= dt) > 0) return; look = 1; const w = G.enemies?.upstairs?.where?.(G.player); if (w?.h && !w.h.palace && w.f === 2) say('t_roof', 2); if (seen && G.enemies.list.some(e => e.up?.perch && !e.dead && e.sq?.alert && e.td < 70)) say('t_up', 1);
      if (!seen) { const p = G.player?.pos, c = p && (G.world.camps ?? []).find(q => q.town && !q.cleared && hypot(q.x - p.x, q.z - p.z) < 85); if (c) { seen = true; say('t_see', .5); } }
    },
  };
}
