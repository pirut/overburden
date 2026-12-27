// Your own trucks. A depot that has somewhere to send things loads them, they drive the real roads to the other depot, unload,
// and come back for more. Nobody is told to shoot at them; anybody of his who sees one does.
//
//   entity fields       e.to     id of the depot its trucks go to, or null (it only receives)     e.trucks  how many it should have
//                       e.inv    waiting to go out      e.out  arrived, goes out of the front on a belt, or by loader arm
//   G.freight.depots()  every depot    label(e)  "Home depot", "Depot 3, north-east"    routeOf(e) {len, why}    rate(e) items a minute
//   setTo(e, id)  setTrucks(e, n)  buy() → why not, or ''        toRoad(x, z) metres to the nearest road
//   trucks              [{id, a, b, st: load|out|unload|back|dead, s, n, hp}]   host only; what people see goes through convoys.js
// Events: freight:go {id}   freight:lost {x, z}   freight:in {id, n}
const { min, max, hypot, atan2, abs, floor, round } = Math;
const LOAD = 45, PATIENCE = 22, MOST = 8, SEEN = 300, WIND = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
export const TRUCK = { hp: 700, load: 160, speed: 13, cost: { steel: 8, gear: 10, motor: 2 }, back: 25 };

export function createFreight(G) {
  let trucks = [], uid = 0, routes = new Map(), slow = 0, told = false; const F = () => G.factory, get = id => F().entities.get(id) ?? null, live = () => G.auth !== false;
  const cap = () => round(TRUCK.load * (G.mods.truckLoad ?? 1)), speed = () => TRUCK.speed * (G.mods.truckSpeed ?? 1), depots = () => F().byType('depot');
  const home = e => hypot(e.cx, e.cz) < 110;
  // The road between two depots, there and back the same way. Kept until either of them moves.
  function route(a, b) {
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`; let r = routes.get(key); if (r) return r; const [p, q] = a.id < b.id ? [a, b] : [b, a], mid = G.world.roadPath?.(p.cx, p.cz, q.cx, q.cz);
    r = { from: p.id, pts: [], at: [], len: 0, why: '' }; if (!mid || mid.length < 2) r.why = 'No road between them';
    else { const pts = [[p.cx, p.cz], ...mid, [q.cx, q.cz]].filter((v, i, L) => !i || hypot(v[0] - L[i - 1][0], v[1] - L[i - 1][1]) > .5); r.pts = pts; r.at = pts.map((v, i) => i ? r.len += hypot(v[0] - pts[i - 1][0], v[1] - pts[i - 1][1]) : 0); if (r.len > 6000) r.why = 'Too far by road'; }
    routes.set(key, r); return r;
  }
  const P = { x: 0, z: 0, rot: 0 };
  function place(r, s, back) { // where a truck is, s metres from the lower-numbered depot; it keeps to its own side
    const L = r.at; let i = 1, lo = 1, hi = L.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (L[m] < s) lo = m + 1; else hi = m; } i = lo; const a = r.pts[i - 1], b = r.pts[i], l = L[i] - L[i - 1] || 1, k = max(0, min(1, (s - L[i - 1]) / l)), d = back ? -1 : 1, ux = (b[0] - a[0]) / l * d, uz = (b[1] - a[1]) / l * d, side = 1.9;
    P.x = a[0] + (b[0] - a[0]) * k - uz * side; P.z = a[1] + (b[1] - a[1]) * k + ux * side; P.rot = atan2(-uz, ux); return P;
  }
  const show = t => { const near = G.players.list.some(p => hypot(p.pos.x - t.x, p.pos.z - t.z) < SEEN); if (near && !t.body) { t.body = G.convoys.make(t.x, t.z, t.rot); t.body.mine = true; t.body.hp = t.body.max = TRUCK.hp; } if (t.body) { if (near) { G.convoys.put(t.body, t.x, t.z, t.rot); t.body.hp = t.hp; } else { G.convoys.drop(t.body); t.body = null; } } };
  const gone = t => { if (t.body) { G.convoys.drop(t.body); t.body = null; } };
  function kill(t) { const lost = { x: t.x, z: t.z }; if (t.body) { G.convoys.burn(t.body); t.body = null; } t.st = 'dead'; t.wait = TRUCK.back; t.cargo = {}; t.n = 0; G.bus.emit('freight:lost', lost); }
  // Anybody of his near the road: patrols and demolition teams on it, camps beside it, whoever is on the field.
  function danger(x, z) {
    let d = 0; for (const g of G.command.groups) if (g.kind !== 'convoy' && g.men.length && hypot(g.x - x, g.z - z) < 40) d += g.men.length * 9;
    for (const c of G.world.posts?.(x, z, 90) ?? []) if (c.camp && !c.cleared && hypot(c.x - x, c.z - z) < (c.r ?? 15) + 26) d += 16 + (c.level ?? 1) * 14; return d;
  }
  function drive(t, dt) {
    const a = get(t.a), b = a && get(a.to); if (!a || !b) { gone(t); t.gone = true; return; }
    if (t.st === 'dead') { if ((t.wait -= dt) <= 0) { a.trucks = max(0, a.trucks - 1); t.gone = true; } return; } // what is lost is lost: the depot has one less
    const r = route(a, b); if (r.why) return; const rev = r.from !== a.id;
    if (t.st === 'load') {
      t.hp = min(TRUCK.hp, t.hp + dt * 60); if (a.sat < .1 || trucks.some(q => q !== t && q.a === t.a && q.st === 'load' && q.turn < t.turn)) { stand(t, r, 0, rev); return; }
      t.wait += dt; t.acc = min(3, t.acc + dt * LOAD); while (t.acc >= 1 && t.n < cap()) { let id = null; for (const k in a.inv) if (a.inv[k] > 0) { id = k; break; } if (!id) break; a.inv[id]--; a.count--; t.cargo[id] = (t.cargo[id] ?? 0) + 1; t.n++; t.acc--; }
      if (t.n >= cap() || t.n > 0 && t.wait > PATIENCE) { t.st = 'out'; t.s = 0; t.v = 0; t.turn = 0; if (!told) { told = true; G.bus.emit('freight:go', { id: t.id }); } } stand(t, r, 0, rev); return;
    }
    if (t.st === 'unload') {
      stand(t, r, r.len, rev); if (b.sat < .1) return; t.acc = min(3, t.acc + dt * LOAD); while (t.acc >= 1 && t.n > 0 && b.outN < b.def.capacity) { let id = null; for (const k in t.cargo) if (t.cargo[k] > 0) { id = k; break; } if (!id) { t.n = 0; break; } t.cargo[id]--; t.n--; t.acc--; b.out[id] = (b.out[id] ?? 0) + 1; b.outN++; b.got = (b.got ?? 0) + 1; }
      if (t.n <= 0) { t.st = 'back'; t.s = r.len; t.v = 0; t.cargo = {}; } return;
    }
    const back = t.st === 'back', left = back ? t.s : r.len - t.s, top = speed() * (left < 30 ? max(.25, left / 30) : 1); t.v += max(-9 * dt, min(4 * dt, top - t.v)); t.s += (back ? -1 : 1) * t.v * dt;
    if (left <= .6) { if (back) { t.st = 'load'; t.wait = 0; t.turn = ++uid; t.s = 0; } else { t.st = 'unload'; t.s = r.len; } }
    const q = place(r, rev ? r.len - t.s : t.s, back !== rev); t.x = q.x; t.z = q.z; t.rot = q.rot;
    if ((t.look -= dt) <= 0) { t.look = .5; const d = danger(t.x, t.z); if (d) { t.hp -= d * .5; t.hot = G.time.now; if (t.hp <= 0) { kill(t); return; } } } show(t);
  }
  function stand(t, r, s, rev) { const k = max(4.2, min(r.len - 4.2, s)), q = place(r, rev ? r.len - k : k, false); t.x = q.x; t.z = q.z; t.rot = q.rot; show(t); }
  function muster() { for (const e of depots()) { const mine = trucks.filter(t => t.a === e.id), n = e.to != null && get(e.to) ? e.trucks : 0; for (let i = mine.length; i < n; i++) trucks.push({ id: ++uid, a: e.id, st: 'load', s: 0, v: 0, n: 0, cargo: {}, hp: TRUCK.hp, wait: 0, acc: 0, look: 0, turn: ++uid, x: e.cx, z: e.cz, rot: 0, body: null }); for (const t of mine.slice(n)) { for (const k in t.cargo) if (t.cargo[k] > 0) { e.inv[k] = (e.inv[k] ?? 0) + t.cargo[k]; e.count += t.cargo[k]; } gone(t); t.gone = true; } } }

  const X = {
    get trucks() { return trucks; }, danger, depots, home, TRUCK, most: MOST, cap,
    toRoad: (x, z) => abs(G.world.store?.lat?.(x, z) ?? 0),
    label(e) { if (!e) return ''; const L = depots(), n = L.indexOf(e) + 1; return home(e) ? L.filter(home).length > 1 ? `Home depot ${L.filter(home).indexOf(e) + 1}` : 'Home depot' : `Depot ${n}, ${round(hypot(e.cx, e.cz) / 10) * 10} m ${WIND[(round(atan2(e.cz, e.cx) / (Math.PI / 4)) + 8) % 8]}`; },
    routeOf(e) { const b = get(e?.to); return b ? route(e, b) : null; },
    rate(e) { const r = X.routeOf(e); if (!r || r.why || !e.trucks) return 0; return e.trucks * cap() / (r.len * 2 / speed() + cap() / LOAD * 2 + 10) * 60; },
    setTo(e, id) { if (!e || id === e.id) return false; if (!live()) { G.net.request('depot', { id: e.id, to: id, n: e.trucks }); return true; } e.to = id ?? null; if (id != null) { const b = get(id); if (b?.to === e.id) { b.to = null; } } muster(); return true; },
    setTrucks(e, n) { n = max(0, min(MOST, n | 0)); if (!e || n === e.trucks) return ''; if (!live()) { G.net.request('depot', { id: e.id, to: e.to, n }); return ''; } if (n > e.trucks) { if (!F().spend(TRUCK.cost)) return 'A truck takes 8 steel, 10 gears and 2 motors'; n = e.trucks + 1; } else for (const k in TRUCK.cost) F().add(k, TRUCK.cost[k]); e.trucks = n; muster(); return ''; },
    status(e) { const r = X.routeOf(e); if (e.sat < .02) return ''; if (e.to == null) return depots().some(d => d.to === e.id) ? e.outN >= e.def.capacity ? 'Full: belt it away from the front' : 'Receiving' : 'Press E to choose where its trucks go'; if (!r) return 'Its other end is gone'; if (r.why) return r.why; if (!e.trucks) return 'No trucks. Press E to buy one'; const d = trucks.filter(t => t.a === e.id && t.st === 'dead').length; return d ? `${d === 1 ? 'A truck' : `${d} trucks`} lost` : e.count > 0 || trucks.some(t => t.a === e.id && t.st !== 'load') ? 'Running' : 'Waiting for something to carry'; },
    serialize: () => ({ uid, told, t: trucks.map(t => ({ id: t.id, a: t.a, st: t.st, s: round(t.s), n: t.n, cargo: t.cargo, hp: round(t.hp), wait: round(t.wait), turn: t.turn })) }),
    load(d) { X.reset(); if (!d) return; uid = d.uid | 0; told = !!d.told; for (const q of d.t ?? []) if (get(q.a)) trucks.push({ v: 0, acc: 0, look: 0, x: get(q.a).cx, z: get(q.a).cz, rot: 0, body: null, ...q, cargo: { ...q.cargo } }); muster(); },
    reset() { for (const t of trucks) gone(t); trucks = []; routes.clear(); told = false; },
    update(dt) { if (dt <= 0 || G.state.mode !== 'play' || !live()) return; if ((slow -= dt) <= 0) { slow = 1; muster(); } if (!trucks.length) return; for (const t of trucks) drive(t, dt); if (trucks.some(t => t.gone)) trucks = trucks.filter(t => !t.gone); },
  };
  const moved = ({ ent: e }) => { if (e?.type !== 'depot') return; for (const k of [...routes.keys()]) if (k.split(':').includes(String(e.id))) routes.delete(k); };
  G.bus.on('remove', d => { moved(d); if (d.ent?.type !== 'depot' || d.turned) return; for (const e of depots()) if (e.to === d.ent.id) e.to = null; for (const t of trucks) if (t.a === d.ent.id) { if (live()) for (const k in t.cargo) F().add(k, t.cargo[k]); gone(t); t.gone = true; } }); G.bus.on('place', moved);
  return X;
}
