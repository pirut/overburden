// The people who live here. A town is a camp with houses round it: clear the garrison out of the square and the town is free.
// A free town pulls its statue down, costs the president some of his grip, and sends the factory what it makes, every few minutes,
// for as long as it stays free. If a convoy brings soldiers back, that stops until somebody clears them out again.
//   G.towns.free   Map id -> {id, name, city, lake, x, z, good, n, t}     G.towns.makes(camp)   what it would send: {item: n}
// Events: town:free {id, name, city, gives}   town:lost {id, name}   town:gift {id, name, gives}
import { hash2, mix } from './worldgen.js';

const EVERY = 300, GOODS = [['iron_plate', 90], ['copper_plate', 90], ['gear', 50], ['wire', 90], ['circuit', 24], ['steel', 30], ['concrete', 40], ['stone', 90], ['motor', 10], ['plastic', 14]], WET = [['fuel', 24], ['plastic', 14], ['crude', 40], ['stone', 90]];
export function createTowns(G) {
  const free = new Map(), S = G.state; let seen = false, look = 2, first = true;
  const camp = (id, x, z) => (G.world.campsNear?.(x, z, 60, []) ?? []).find(c => c.id === id);
  // Early on a town only has simple things to send. Later the same town sends more of it.
  const makes = c => { const h = mix(G.seed ^ 0x70e5, hash2(17, Math.round(c.x), Math.round(c.z))), L = c.lake ? WET : GOODS, o = {}, k = 1 + Math.min(3, (G.orders?.n ?? 0) * .4 + (S.wave | 0) * .04); for (let i = 0; i < (c.town === 2 ? 3 : 1); i++) { const [item, n] = L[(h + i * 3) % L.length]; o[item] = Math.round(n * k * (c.town === 2 ? 1.4 : 1) / 5) * 5; } return o; };
  const give = t => { const gives = makes(t); for (const k in gives) G.factory.add(k, gives[k]); G.bus.emit('town:gift', { id: t.id, name: t.name, gives }); if (first) { first = false; G.story?.say?.('t_gift', 2); } };
  const say = (id, d) => G.story?.say?.(id, d);
  G.bus.on('camp:clear', ({ id, pos }) => {
    const c = pos && camp(id, pos.x, pos.z); if (!c?.town) return; const t = { id, name: c.name, town: c.town, lake: c.lake, x: c.x, z: c.z, t: EVERY * .5 }; free.set(id, t); G.fx?.dust?.({ x: c.x + 2, y: .4, z: c.z }, 5); G.audio?.play?.('explosion', { pos: { x: c.x, y: 1, z: c.z }, vol: .25 });
    G.bus.emit('town:free', { id, name: t.name, city: t.town === 2, gives: makes(t) }); say(t.town === 2 ? 't_city' : 't_free', 5); if (G.auth) G.story?.shake?.(t.town === 2 ? 5 : 2.4);
  });
  G.bus.on('camp:supplied', ({ id }) => { const t = free.get(id); if (!t) return; free.delete(id); G.bus.emit('town:lost', { id, name: t.name }); say('t_lost', 2); });
  return {
    free, makes, reset() { free.clear(); seen = false; first = true; },
    serialize: () => ({ free: [...free.values()].map(({ id, name, town, lake, x, z, t }) => ({ id, name, town, lake, x, z, t: Math.round(t) })), seen, first }),
    load(d) { free.clear(); for (const t of Array.isArray(d?.free) ? d.free : []) if (t && typeof t.id === 'string' && Number.isFinite(t.x) && Number.isFinite(t.z)) free.set(t.id, { ...t, name: String(t.name ?? 'The town').slice(0, 30), t: Math.max(5, +t.t || 60) }); seen = !!d?.seen; first = d?.first !== false; },
    update(dt) {
      if (S.mode !== 'play') return; if (G.auth) for (const t of free.values()) if ((t.t -= dt) <= 0) { t.t = EVERY; give(t); }
      if (!seen && (look -= dt) <= 0) { look = 1; const p = G.player?.pos, c = p && (G.world.camps ?? []).find(q => q.town && !q.cleared && Math.hypot(q.x - p.x, q.z - p.z) < 85); if (c) { seen = true; say('t_see', .5); } }
    },
  };
}
