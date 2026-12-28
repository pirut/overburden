// The railway. Track is laid freely, not on the building grid: a graph of nodes joined by smooth pieces of line. Stations have a piece of
// their own running through them. A station with somewhere to send things owns one train, which loads, runs the shortest way there,
// unloads and comes back. Nobody sets signals: a train only leaves once every piece of its route is its own, and gives them up as it passes.
//
//   entity fields (station)   e.to  where its train goes, or null (it only receives)    e.trucks  1 when it has a train    e.cars  'ccot'
//                             e.charge  kJ held in the station's own batteries          e.inv / e.out  like a truck depot
//   cars: c cargo  o oil  b battery  t autogun  m mortar  a anti-armour gun             every train also has two locomotives and a riding wagon
//   segs Map id → {id, a, b, st, p: [[x, y, z]], g: [ground], k: [0 ground | 1 bridge | 2 tunnel], s: [metres], len}   nodes Map id → {id, x, y, z, h}
//   trains [{id, a, st: load|wait|out|unload|back|dead, s, v, cars, n, tank, kj, cargo, hp, guns, R}]
// Events: rail:lay {len}  rail:go {id}  rail:lost {x, z}  rail:in {id}  train:kill
import * as THREE from 'three';
import { curve, profile, carve, buildSegment, frames, BED, WIDE, TUBE, ROOF, STEP } from './trackgeo.js';
import { CARS, HEADS, carKeys, carGeometry } from './trainmodels.js';
import { hullMaterial } from './kit.js';

const { min, max, abs, hypot, atan2, sin, cos, sqrt, floor, ceil, round, sign, PI } = Math, TAU = PI * 2, HP = PI / 2;
const WIND = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'], OIL = new Set(['crude', 'fuel']), RAW = new Set(['iron_ore', 'copper_ore', 'coal', 'stone', 'bauxite', 'scrap', 'concrete']);
export const CAR = {
  c: { name: 'Cargo', body: 'hopper', cost: { steel: 14, gear: 8 }, text: 'Carries anything' },
  o: { name: 'Oil', body: 'tanker', cost: { steel: 18, gear: 6, motor: 1 }, text: 'Crude or fuel, three times as much' },
  b: { name: 'Battery', body: 'battery', cost: { steel: 12, circuit: 20, copper_plate: 40 }, text: 'Takes spare power to the other end' },
  t: { name: 'Autogun', body: 'flat', gun: 'turret', cost: { steel: 16, gear: 14, circuit: 8 }, text: 'Shoots people. Uses rifle rounds' },
  m: { name: 'Mortar', body: 'flat', gun: 'mortar', cost: { steel: 22, gear: 14, circuit: 10 }, text: 'Shells groups. Uses rockets' },
  a: { name: 'Anti-armour', body: 'flat', gun: 'cannon', cost: { steel: 30, gear: 14, motor: 3 }, text: 'Stops vehicles. Uses cannon shells' },
};
export const TRAIN = { cost: { steel: 60, gear: 30, motor: 12, circuit: 20 }, hp: 5000, speed: 28, load: 400, tank: 1200, kj: 120000, bank: 360000, slots: 4, back: 40, patience: 40, gap: .9 };
const LAY = { rail: .5, bridge: { concrete: .8, steel: .4 }, tunnel: { concrete: 2 } }, REACH = 90;

export function createRails(G) {
  const nodes = new Map(), segs = new Map(), V = () => new THREE.Vector3(), root = new THREE.Group(); root.name = 'rails'; root.matrixAutoUpdate = false; G.scene.add(root);
  let uid = 0, tid = 0, trains = [], rev = 0, routes = new Map(), told = {}, slow = 0, cellsV = -1, cells = new Set(), feet = []; const F = () => G.factory, get = id => F().entities.get(id) ?? null, live = () => G.auth !== false, stations = () => F().byType('station');
  const ground = (x, z) => G.world.heightAt(x, z);

  // ---------------------------------------------------------------- the graph
  const hash = new Map(), hk = (i, j) => i * 73856093 ^ j * 19349663;
  function index(s, on) { for (let i = 0; i < s.p.length; i++) { const k = hk(floor(s.p[i][0] / 8), floor(s.p[i][2] / 8)); let l = hash.get(k); if (on) { if (!l) hash.set(k, l = []); l.push(s, i); } else if (l) { for (let q = l.length - 2; q >= 0; q -= 2) if (l[q] === s) l.splice(q, 2); if (!l.length) hash.delete(k); } } }
  // Closest bit of track: {s, i, f, lat, d, x, y, z, k, g}
  const N0 = {}; function nearest(x, z, far = 4, out = N0, skip = null) {
    let best = far; out.s = null; const a = floor(x / 8), b = floor(z / 8), R = ceil((far + STEP) / 8); for (let i = a - R; i <= a + R; i++) for (let j = b - R; j <= b + R; j++) { const l = hash.get(hk(i, j)); if (!l) continue; for (let q = 0; q < l.length; q += 2) { const s = l[q], n = l[q + 1]; if (s === skip || n >= s.p.length - 1) continue; const A = s.p[n], B = s.p[n + 1], ux = B[0] - A[0], uz = B[2] - A[2], L = ux * ux + uz * uz || 1, f = max(0, min(1, ((x - A[0]) * ux + (z - A[2]) * uz) / L)), px = A[0] + ux * f, pz = A[2] + uz * f, d = hypot(x - px, z - pz); if (d < best) { best = d; out.s = s; out.i = n; out.f = f; out.x = px; out.z = pz; out.y = A[1] + (B[1] - A[1]) * f; out.d = d; out.lat = ((x - A[0]) * -uz + (z - A[2]) * ux) / sqrt(L); out.k = max(s.k[n], s.k[n + 1]) === 2 ? 2 : s.k[n]; out.g = s.g[n] + (s.g[n + 1] - s.g[n]) * f; out.h = atan2(uz, ux); } } }
    return out.s ? out : null;
  }
  function finish(s) { s.s = [0]; for (let i = 1; i < s.p.length; i++) s.s.push(s.s[i - 1] + hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1], s.p[i][2] - s.p[i - 1][2])); s.len = s.s[s.p.length - 1]; return s; }
  const heading = (s, end) => { const p = s.p, n = p.length, [A, B] = end === 'a' ? [p[0], p[1]] : [p[n - 1], p[n - 2]]; return atan2(B[2] - A[2], B[0] - A[0]); }; // which way it leaves that end
  const side = (n, s, end) => cos(heading(s, end) - n.h) >= 0 ? 1 : -1;
  const at = id => { const L = []; for (const s of segs.values()) { if (s.a === id) L.push([s, 'a']); if (s.b === id) L.push([s, 'b']); } return L; };
  function put(s) { finish(s); segs.set(s.id, s); index(s, true); model(s); changed(); return s; }
  function drop(s) { segs.delete(s.id); index(s, false); unmodel(s); changed(); }
  function changed() { rev++; routes.clear(); G.world.trim?.(); }
  const tidy = () => { const used = new Set(); for (const s of segs.values()) { used.add(s.a); used.add(s.b); } for (const id of [...nodes.keys()]) if (!used.has(id)) nodes.delete(id); };
  const node = (x, y, z, h) => { const n = { id: ++uid, x, y, z, h }; nodes.set(n.id, n); return n; };
  function split(s, i) { // cut a piece in two so that something can branch off there
    i = max(2, min(s.p.length - 3, i)); if (s.st || s.p.length < 6) return null; const q = s.p[i], r = s.p[i + 1], o = s.p[i - 1], n = node(q[0], q[1], q[2], atan2(r[2] - o[2], r[0] - o[0])); drop(s);
    const A = put({ id: ++uid, a: s.a, b: n.id, st: 0, p: s.p.slice(0, i + 1), g: s.g.slice(0, i + 1), k: s.k.slice(0, i + 1) }), B = put({ id: ++uid, a: n.id, b: s.b, st: 0, p: s.p.slice(i), g: s.g.slice(i), k: s.k.slice(i) }); return n;
  }
  // The piece inside a station. Joined on straight away to any line end that is waiting outside its doors.
  const dirOf = e => { const d = G.cfg.DIRS[e.rot]; return atan2(d[0], -d[1]); }; // along the platform
  function house(e) {
    if ([...segs.values()].some(s => s.st === e.id)) return; const h = dirOf(e), u = [cos(h), sin(h)], ends = [-1, 1].map(k => { const x = e.cx + u[0] * 3.6 * k, z = e.cz + u[1] * 3.6 * k; for (const n of nodes.values()) if (hypot(n.x - x, n.z - z) < .4 && abs(n.y - BED) < .3) return n; return node(x, BED, z, h); });
    const p = []; for (let i = 0; i <= 5; i++) p.push([ends[0].x + (ends[1].x - ends[0].x) * i / 5, BED, ends[0].z + (ends[1].z - ends[0].z) * i / 5]); put({ id: ++uid, a: ends[0].id, b: ends[1].id, st: e.id, p, g: p.map(() => 0), k: p.map(() => 0) });
  }
  function unhouse(id) { for (const s of [...segs.values()]) if (s.st === id) { drop(s); } tidy(); }

  // ---------------------------------------------------------------- planning a new piece
  // An end is {n: node id} | {s: seg id, i} | {x, z, h?}. What comes back can be drawn, priced and built.
  function resolve(e) { if (!e) return null; if (e.n !== undefined) { const n = nodes.get(e.n); return n && { x: n.x, z: n.z, y: n.y, h: n.h, node: n }; } if (e.s !== undefined) { const s = segs.get(e.s), q = s?.p[e.i]; if (!q || s.st) return null; const r = s.p[min(s.p.length - 1, e.i + 1)], o = s.p[max(0, e.i - 1)]; return { x: q[0], z: q[2], y: q[1], h: atan2(r[2] - o[2], r[0] - o[0]), seg: s, i: e.i }; } return { x: +e.x || 0, z: +e.z || 0, y: null, h: Number.isFinite(e.h) ? e.h : undefined, free: true }; }
  const ways = (o, out) => { if (o.h === undefined) return [undefined]; if (o.free) return [o.h]; const L = o.node ? at(o.node.id) : [], used = [1, -1].map(k => L.some(([s, end]) => side(o.node, s, end) === k)); const A = out ? o.h : o.h + PI, B = A + PI; return used[0] && !used[1] ? [B, A] : [A, B]; };
  function plan(from, to) {
    const a = resolve(from), b = resolve(to); if (!a || !b) return { why: 'Start somewhere else' }; const D = hypot(a.x - b.x, a.z - b.z); if (D < 3) return { why: '' }; if (D > 130) return { why: 'Too far in one go' }; let best = null;
    ways(a, true).forEach((h, i) => ways(b, false).forEach((q, j) => { const c = curve({ x: a.x, z: a.z, h }, { x: b.x, z: b.z, h: q }); if (!c) return; const score = c.len * (1 + i * .5 + j * .5) + (i + j) * 12; if (!best || score < best.score) best = { c, score }; }));
    if (!best) return { why: 'Too tight a bend' }; const pts = best.c.pts, g = pts.map(q => ground(q[0], q[1])), y0 = a.y ?? g[0] + BED, r = profile(pts, g, y0, b.y); if (r.why) return { why: r.why, pts: pts.map((q, i) => [q[0], g[i] + BED, q[1]]) };
    const p = pts.map((q, i) => [q[0], r.y[i], q[1]]), k = carve(r.y, g), out = { p, g, k, from: a, to: b, why: '', len: best.c.len, h1: best.c.h1, bridge: k.filter(v => v === 1).length * STEP, tunnel: k.filter(v => v === 2).length * STEP };
    for (let i = 0; i < p.length; i++) { if (p[i][1] - g[i] > 5.4 || k[i] === 2 && g[i] - p[i][1] > 1) continue; const f = frames(p.slice(max(0, i - 1), i + 2))[i ? 1 : 0].s; for (const o of [-1.7, 0, 1.7]) { const e = F().at(floor(p[i][0] + f[0] * o), floor(p[i][2] + f[2] * o)); if (e && !(e.type === 'station' && (i < 3 || i > p.length - 4))) { out.why = `${e.def.name} in the way`; return out; } } }
    for (let i = 4; i < p.length - 4; i++) { const n = nearest(p[i][0], p[i][2], 2.6, {}); if (n && abs(n.y - p[i][1]) < 5.4 && n.s !== a.seg && n.s !== b.seg && !(near2(p[i], a) || near2(p[i], b))) { out.why = 'Crosses another line. Join it, or go over it'; break; } }
    const c = out.cost = { rail: ceil(out.len * LAY.rail) }; const add = (o, m) => { for (const q in o) c[q] = (c[q] ?? 0) + ceil(o[q] * m); }; if (out.bridge) add(LAY.bridge, out.bridge); if (out.tunnel) add(LAY.tunnel, out.tunnel); return out;
  }
  const near2 = (q, o) => hypot(q[0] - o.x, q[2] - o.z) < 26;
  const lacks = cost => { for (const k in cost) if (!(F().stock[k] >= cost[k])) return k; return null; };
  function lay(from, to, free = false) { // build it: null, or the node at the far end
    const q = plan(from, to); if (q.why || !q.p) return null; if (!free) { if (lacks(q.cost) || !F().spend(q.cost)) return null; } const A = q.from.node ?? (q.from.seg ? split(q.from.seg, q.from.i) : node(q.p[0][0], q.p[0][1], q.p[0][2], heading({ p: q.p }, 'a'))), n = q.p.length;
    let b = q.to; if (b.seg && !segs.has(b.seg.id)) { const r = nearest(b.x, b.z, 1.5, {}); b = r ? { seg: r.s, i: r.i } : b; } const B = b.node ?? (b.seg ? split(b.seg, b.i) : node(q.p[n - 1][0], q.p[n - 1][1], q.p[n - 1][2], q.h1)); if (!A || !B) return null;
    q.p[0] = [A.x, A.y, A.z]; q.p[n - 1] = [B.x, B.y, B.z]; put({ id: ++uid, a: A.id, b: B.id, st: 0, p: q.p, g: q.g, k: q.k }); G.bus.emit('rail:lay', { len: q.len, pos: new THREE.Vector3(B.x, B.y, B.z) }); send(); return B;
  }
  const priceOf = s => { const c = { rail: ceil(s.len * LAY.rail) }, b = s.k.filter(v => v === 1).length * STEP, t = s.k.filter(v => v === 2).length * STEP; for (const [o, m] of [[LAY.bridge, b], [LAY.tunnel, t]]) if (m) for (const k in o) c[k] = (c[k] ?? 0) + ceil(o[k] * m); return c; };
  function lift(id, free = false) { const s = segs.get(id); if (!s || s.st) return false; if (trains.some(t => t.st !== 'dead' && t.R && spans(t).includes(id))) return false; if (!free) { const c = priceOf(s); for (const k in c) F().add(k, c[k]); } drop(s); tidy(); send(); return true; }

  // ---------------------------------------------------------------- the shortest way
  function route(a, b) {
    const key = `${a.id}:${b.id}`; let R = routes.get(key); if (R) return R; R = { why: 'No track between them', legs: [], len: 0 }; routes.set(key, R); const A = [...segs.values()].find(s => s.st === a.id), B = [...segs.values()].find(s => s.st === b.id); if (!A || !B) return R;
    const by = new Map(); for (const s of segs.values()) for (const e of ['a', 'b']) { const n = nodes.get(s[e]); if (!n) continue; if (!by.has(n.id)) by.set(n.id, []); by.get(n.id).push([s, e, side(n, s, e)]); }
    const cost = new Map(), from = new Map(), open = []; const push = (s, d, c, p) => { const k = s.id * d; if (c >= (cost.get(k) ?? 1e12)) return; cost.set(k, c); from.set(k, p); open.push([c, s, d]); }; push(A, 1, 0, null); push(A, -1, 0, null); let end = null;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [c, s, d] = open[m]; open[m] = open[open.length - 1]; open.pop(); if (c > cost.get(s.id * d)) continue; if (s === B) { end = s.id * d; break; } const n = d > 0 ? s.b : s.a, inS = (by.get(n) ?? []).find(q => q[0] === s && q[1] === (d > 0 ? 'b' : 'a'))?.[2]; for (const [o, e, sd] of by.get(n) ?? []) if (o !== s && sd === -inS) push(o, e === 'a' ? 1 : -1, c + o.len + (o.st && o !== B ? 4000 : 0), s.id * d); }
    if (end === null) return R; const legs = []; for (let k = end; k !== null && k !== undefined; k = from.get(k)) legs.unshift([segs.get(abs(k)), sign(k)]);
    R.why = ''; R.p = []; R.s = []; R.k = []; for (const [s, d] of legs) { const L = d > 0 ? s.p : [...s.p].reverse(), K = d > 0 ? s.k : [...s.k].reverse(), s0 = R.len; L.forEach((q, i) => { if (i || !R.p.length) { const o = R.p[R.p.length - 1]; if (o) R.len += hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); R.p.push(q); R.s.push(R.len); R.k.push(K[i]); } }); R.legs.push({ id: s.id, s0, s1: R.len }); } return R;
  }
  const P0 = { x: 0, y: 0, z: 0 }; function along(R, s, o = P0) { const L = R.s; let lo = 1, hi = L.length - 1; if (s <= 0 || s >= R.len) { const i = s <= 0 ? 1 : hi, a = R.p[i - 1], b = R.p[i], k = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); o.x = a[0] + (b[0] - a[0]) * k; o.y = a[1] + (b[1] - a[1]) * max(0, min(1, k)); o.z = a[2] + (b[2] - a[2]) * k; return o; } while (lo < hi) { const m = lo + hi >> 1; if (L[m] < s) lo = m + 1; else hi = m; } const a = R.p[lo - 1], b = R.p[lo], k = (s - L[lo - 1]) / (L[lo] - L[lo - 1] || 1); o.x = a[0] + (b[0] - a[0]) * k; o.y = a[1] + (b[1] - a[1]) * k; o.z = a[2] + (b[2] - a[2]) * k; return o; }

  // ---------------------------------------------------------------- trains
  const slots = () => TRAIN.slots + (G.mods.wagons | 0), hpMax = () => TRAIN.hp * (G.mods.trainHp ?? 1), top = () => TRAIN.speed * (G.mods.trainSpeed ?? 1), wl = () => G.mods.wagonLoad ?? 1;
  function consist(t) { // one locomotive at each end, so it never has to turn round; the riding wagon is behind the first
    const L = [{ kind: 'loco', flip: false }, { kind: 'guard' }, ...[...t.cars].map(c => ({ kind: CAR[c].body, c })), { kind: 'loco', flip: true }]; let o = 0; for (const c of L) { c.len = CARS[c.kind].len; c.off = o + c.len / 2; o += c.len + TRAIN.gap; c.x = c.y = c.z = c.yaw = c.pitch = 0; } t.list = L; t.len = o - TRAIN.gap;
    const old = t.guns ?? []; let g = 0; t.guns = L.filter(c => CAR[c.c]?.gun).map(c => { const type = CAR[c.c].gun, was = old[g++]; return c.gun = { car: c, type, def: G.cfg.BUILDINGS[type], ammo: was?.type === type ? was.ammo : 0, yaw: 0, pitch: 0, cool: 0, think: 0, recoil: 0, side: 1, target: null }; });
  }
  const has = (t, c) => { let n = 0; for (const q of t.cars) if (q === c) n++; return n; }, room = t => has(t, 'c') * TRAIN.load * wl(), tank = t => has(t, 'o') * TRAIN.tank * wl(), cells2 = t => has(t, 'b') * TRAIN.kj * wl();
  const make = e => { const t = { id: ++tid, a: e.id, st: 'load', s: 0, v: 0, cars: e.cars || 'cc', n: 0, tank: 0, kj: 0, cargo: {}, hp: hpMax(), wait: 0, acc: 0, look: 0, puff: 0, stall: 0, R: null, seen: rev }; consist(t); trains.push(t); return t; };
  const spans = t => { const R = t.R; if (!R || R.why) return []; const a = t.s - t.len - 1, b = t.s + 1; return R.legs.filter(l => l.s1 > a && l.s0 < b).map(l => l.id); };
  const held = new Map(); // piece → train
  const claim = (t, ids) => { for (const id of ids) { const o = held.get(id); if (o !== undefined && o !== t.id && trains.some(q => q.id === o)) return false; } for (const id of ids) held.set(id, t.id); return true; };
  const release = (t, keep = []) => { for (const [id, o] of held) if (o === t.id && !keep.includes(id)) held.delete(id); };
  const cargoOut = t => { const e = get(t.a); for (const k in t.cargo) if (t.cargo[k] > 0) { if (e) { e.inv[k] = (e.inv[k] ?? 0) + t.cargo[k]; e.count += t.cargo[k]; } else F().add(k, t.cargo[k]); } t.cargo = {}; t.n = t.tank = 0; };
  function muster() { // a train for every station that has paid for one, and none for any other
    for (const e of stations()) { if (!e.cars) e.cars = 'cc'; let t = trains.find(q => q.a === e.id); if (e.trucks && !t) t = make(e); if (!e.trucks && t) { cargoOut(t); release(t); t.gone = true; } if (t && t.cars !== e.cars && (t.st === 'load' || t.st === 'dead')) { t.cars = e.cars; consist(t); if (t.n > room(t) || t.tank > tank(t)) cargoOut(t); t.kj = min(t.kj, cells2(t)); } }
    for (const t of trains) if (!get(t.a)) { cargoOut(t); release(t); t.gone = true; } if (trains.some(t => t.gone)) { for (const t of trains) if (t.gone && ride?.t === t) ride = null; trains = trains.filter(t => !t.gone); }
  }
  function kill(t) { for (const c of t.list) { const p = new THREE.Vector3(c.x, c.y + 1.4, c.z); G.fx.explosion?.(p, 6, 'rocket'); } G.bus.emit('explosion', { pos: new THREE.Vector3(t.list[0].x, t.list[0].y, t.list[0].z), radius: 8, kind: 'rocket' }); G.bus.emit('rail:lost', { x: round(t.list[0].x), z: round(t.list[0].z) }); t.st = 'dead'; t.wait = TRAIN.back; t.cargo = {}; t.n = t.tank = t.kj = 0; t.v = 0; release(t); }
  const armed = t => t.guns.filter(g => g.ammo > 0).length;
  function stock(t, dt, e) { const box = e.inv[t.guns[0]?.def.ammo] > 0 || e.to != null ? e.inv : e.out; for (const g of t.guns) { const cap = g.def.ammoCap * (G.cfg.AMMO_PER_BOX[g.def.ammo] ?? 1), per = G.cfg.AMMO_PER_BOX[g.def.ammo] ?? 1; if (g.ammo + per <= cap && box[g.def.ammo] >= 1 && (g.fill = (g.fill ?? 0) + dt * 6) >= 1) { g.fill = 0; box[g.def.ammo]--; if (box === e.inv) e.count--; else e.outN--; g.ammo += per; } } } // the guns on a train are loaded from what lies at the station
  function board(t, a, dt) { // goods into wagons
    const C = room(t), O = tank(t), B = cells2(t); t.acc = min(8, t.acc + dt * 150 * (G.mods.stationSpeed ?? 1)); let any = true; while (t.acc >= 1 && any) { any = false; for (const k in a.inv) { if (!(a.inv[k] > 0)) continue; const n = min(a.inv[k], floor(t.acc), 8); if (n < 1) break; if (OIL.has(k) && t.tank < O) { const q = min(n, O - t.tank); a.inv[k] -= q; a.count -= q; t.cargo[k] = (t.cargo[k] ?? 0) + q; t.tank += q; t.acc -= q; any = true; } else if (t.n < C && !(OIL.has(k) && O)) { const q = min(n, C - t.n); a.inv[k] -= q; a.count -= q; t.cargo[k] = (t.cargo[k] ?? 0) + q; t.n += q; t.acc -= q; any = true; } if (t.acc < 1) break; } }
    if (B) { const q = min(a.charge ?? 0, B - t.kj, 24000 * dt); a.charge = (a.charge ?? 0) - q; t.kj += q; }
    const full = t.n >= C && t.tank >= O && t.kj >= B * .98, some = t.n > 0 || t.tank > 0 || t.kj > B * .25 && B || !(C + O + B); return full && t.wait > 3 || some && t.wait > TRAIN.patience;
  }
  function unload(t, b, dt) {
    t.acc = min(8, t.acc + dt * 150 * (G.mods.stationSpeed ?? 1)); while (t.acc >= 1 && t.n + t.tank > 0 && b.outN < b.def.capacity) { let id = null; for (const k in t.cargo) if (t.cargo[k] > 0) { id = k; break; } if (!id) { t.n = t.tank = 0; break; } const q = min(floor(t.acc), t.cargo[id], b.def.capacity - b.outN); t.cargo[id] -= q; if (OIL.has(id) && t.tank > 0) t.tank = max(0, t.tank - q); else t.n = max(0, t.n - q); t.acc -= q; b.out[id] = (b.out[id] ?? 0) + q; b.outN += q; }
    if (t.kj > 0) { const q = min(t.kj, TRAIN.bank - (b.charge ?? 0), 24000 * dt); b.charge = (b.charge ?? 0) + max(0, q); t.kj -= max(0, q); } return t.n + t.tank <= 0 && (t.kj < 1 || t.wait > 45);
  }
  // After somebody has been at the line: carry on along the new way if it runs through where we are, or go home and start again.
  function reroute(t, a, b) { const R = route(a, b); if (R === t.R) return; const was = t.R; t.R = R; t.seen = rev; release(t); if (!was || R.why || t.st === 'load' || t.st === 'dead') { if (t.st !== 'dead') { t.st = 'load'; t.s = 0; t.v = 0; } return; } if (t.st === 'unload') { t.s = R.len - .6; claim(t, spans(t)); return; } const q = along(was, t.s, {}), o = {}; let bs = -1, bd = 3; for (let s = 0; s <= R.len; s += 1.5) { along(R, s, o); const d = hypot(o.x - q.x, o.z - q.z); if (d < bd) { bd = d; bs = s; } } if (bs < 0) { t.st = 'load'; t.s = 0; t.v = 0; } else { t.s = bs; claim(t, R.legs.filter(l => t.st === 'out' ? l.s1 > bs - t.len : l.s0 < bs).map(l => l.id)); } }
  function drive(t, dt) {
    const a = get(t.a), b = a && get(a.to), m = hpMax(); if (!a) return; if (!b) { t.R = null; t.v = 0; if (t.st !== 'dead') { t.st = 'load'; t.s = 0; } return; }
    if (t.st === 'dead') { if ((t.wait -= dt) <= 0) { a.trucks = 0; muster(); } return; }
    if (t.seen !== rev || !t.R) { t.seen = rev; reroute(t, a, b); } const R = t.R; if (!R || R.why || t.len + 8 > R.len) { t.v = 0; return; } const home = t.len + .6, far = R.len - .6;
    if (t.st === 'load') { if (t.s !== home) { t.s = home; } if (!t.at) { t.at = claim(t, spans(t)); if (!t.at && (t.stall += dt) < 60) return; } t.hp = min(m, t.hp + dt * 90); stock(t, dt, a); t.wait += dt; if (a.sat < .1) return; if (board(t, a, dt)) { if (claim(t, R.legs.map(l => l.id)) || (t.stall += dt) > 75) { t.st = 'out'; t.stall = 0; t.v = 0; t.at = false; tell('go', 'rail:go', { id: t.id }); G.bus.emit('train:horn', { t }); } else t.held = true; } else t.held = false; return; }
    if (t.st === 'unload') { t.s = far; t.wait += dt; stock(t, dt, b); t.hp = min(m, t.hp + dt * 40); if (b.sat < .1 && !(t.kj > 0)) return; /* battery cars bring their own power */ if (unload(t, b, dt)) { if (claim(t, R.legs.map(l => l.id)) || (t.stall += dt) > 75) { t.st = 'back'; t.v = 0; t.stall = 0; t.cargo = {}; if (!told.in) tell('in', 'rail:in', { id: b.id }); G.bus.emit('train:horn', { t }); } } return; }
    const back = t.st === 'back', left = back ? t.s - home : far - t.s, want = min(top(), sqrt(max(0, left) * 2 * 3.2) + .4); t.v += max(-7 * dt, min((t.v < 6 ? 2.2 : 3.4) * dt, want - t.v)); t.s += (back ? -1 : 1) * t.v * dt;
    if (left <= .5) { t.v = 0; if (back) { t.st = 'load'; t.s = home; t.wait = 0; } else { t.st = 'unload'; t.s = far; t.wait = 0; } release(t, spans(t)); t.at = true; return; }
    for (const l of R.legs) if (held.get(l.id) === t.id && (back ? l.s0 > t.s + 3 : l.s1 < t.s - t.len - 3)) held.delete(l.id);
    if ((t.look -= dt) <= 0) { t.look = .5; const c = t.list[1], d = G.freight.danger(c.x, c.z); if (d) { const n = armed(t), seen = G.players.list.some(p => hypot(p.pos.x - c.x, p.pos.z - c.z) < 260); if (n && !seen) for (const g of t.guns) g.ammo = max(0, g.ammo - (g.type === 'turret' ? 8 : 1)); t.hp -= d * .5 / (1 + n * .8); t.hot = G.time.now; if (t.hp <= 0) kill(t); } }
  }
  function tell(k, ev, d) { if (told[k]) return; told[k] = 1; G.bus.emit(ev, d); }
  function pose(t) { // where every car stands
    const R = t.R; if (!R || R.why || t.st === 'dead') { t.shown = false; return; } t.shown = true; const A = pa, B = pb; for (const c of t.list) { const m = t.s - c.off, h = c.len * .31; along(R, m + h, A); along(R, m - h, B); c.x = (A.x + B.x) / 2; c.y = (A.y + B.y) / 2; c.z = (A.z + B.z) / 2; const dx = A.x - B.x, dz = A.z - B.z; c.yaw = atan2(-dz, dx); c.pitch = atan2(A.y - B.y, hypot(dx, dz)); }
  }
  const pa = {}, pb = {}, wrap = a => atan2(sin(a), cos(a));
  const local = (c, x, z, o = {}) => { const C = cos(c.yaw), S = sin(c.yaw), dx = x - c.x, dz = z - c.z; o.x = dx * C - dz * S; o.z = dx * S + dz * C; return o; };
  const world = (c, lx, ly, lz, o) => { const C = cos(c.yaw), S = sin(c.yaw); return o.set(c.x + lx * C + lz * S, c.y + ly + lx * Math.tan(c.pitch), c.z - lx * S + lz * C); };

  // ---------------------------------------------------------------- guns on wagons
  const o1 = V(), d1 = V(), q1 = V(), aim = V(), mid = (e, o) => o.set(e.pos.x, e.pos.y + e.height * .55, e.pos.z), aliveE = e => e && !e.dead && e.hp > 0 && e.pos, face = (y, p, o) => o.set(-sin(y) * cos(p), sin(p), -cos(y) * cos(p));
  const sees = (a, b) => { d1.copy(b).sub(a); const l = d1.length(); d1.multiplyScalar(1 / l); const w = G.world.raycast(a, d1, l - .4); return !w || w.dist > l - .6; };
  function gunner(t, g, dt) {
    g.recoil = max(0, g.recoil - dt * (g.type === 'turret' ? 13 : 1.8)); g.cool -= dt; const c = g.car, def = g.def, H = HEADS[g.type]; if (!(g.ammo > 0) || !G.enemies.list.length) { g.target = null; g.yaw += wrap(c.yaw - HP - g.yaw) * min(1, dt); g.pitch *= 1 - min(1, dt * 2); return; } world(c, 0, H.y + H.piv, 0, o1); const rng = def.range * (G.mods.turretRange ?? 1);
    if ((g.think -= dt) <= 0 || g.target && !aliveE(g.target)) { g.think = .25 + G.rng() * .1; const L = []; for (const e of G.enemies.list) { if (!aliveE(e) || e.air) continue; const r = hypot(e.pos.x - o1.x, e.pos.z - o1.z); if (r > rng || r < (def.minRange ?? 0) || g.type === 'turret' && e.type === 'tank') continue; L.push([(g.type === 'cannon' ? e.vehicle || e.def.boss ? 6 : 1 : 1) * (1.2 - r / rng) * (e === g.target ? 1.3 : 1), e]); } L.sort((a, b) => b[0] - a[0]); g.target = null; for (let i = 0; i < min(5, L.length); i++) if (g.type === 'mortar' || sees(o1, mid(L[i][1], q1))) { g.target = L[i][1]; break; } }
    const e = g.target; if (!e) { g.yaw += wrap(c.yaw - HP + sin(G.time.now * .4 + t.id) * .9 - g.yaw) * min(1, dt * 1.5); g.pitch += (0.02 - g.pitch) * min(1, dt * 3); return; } mid(e, aim); let yaw, pitch, T = 0;
    if (g.type === 'mortar') { const r = hypot(aim.x - o1.x, aim.z - o1.z); T = max(1.15, min(2.4, r / 24)); q1.set((e.pos.x + (e.vel?.x ?? 0) * T * .8 - o1.x) / T, (e.pos.y + .3 - o1.y) / T + 14 * T / 2, (e.pos.z + (e.vel?.z ?? 0) * T * .8 - o1.z) / T); yaw = atan2(-q1.x, -q1.z); pitch = atan2(q1.y, hypot(q1.x, q1.z)); }
    else { const f = o1.distanceTo(aim) / (g.type === 'cannon' ? 130 : 260); if (e.vel) aim.addScaledVector(e.vel, f); aim.sub(o1); yaw = atan2(-aim.x, -aim.z); pitch = atan2(aim.y, hypot(aim.x, aim.z)); }
    const turn = (def.turn ?? 3) * 1.4 * dt, a = wrap(yaw - g.yaw); g.yaw += max(-turn, min(turn, a)); g.pitch += max(-turn, min(turn, pitch - g.pitch)); if (abs(wrap(yaw - g.yaw)) + abs(pitch - g.pitch) > .06 || g.cool > 0) return;
    g.cool = 1 / (def.rof * (G.mods.turretRof ?? 1)); g.ammo--; g.recoil = 1; g.side = -g.side; face(g.yaw, g.pitch, d1); const m = o1.clone().addScaledVector(d1, H.len); if (g.type !== 'cannon') { m.x += cos(g.yaw) * .14 * g.side; m.z -= sin(g.yaw) * .14 * g.side; } const close = m.distanceToSquared(G.camera.position) < 14400;
    if (g.type === 'turret') { const v = d1.clone(); v.x += (G.rng() - .5) * .024; v.y += (G.rng() - .5) * .016; v.z += (G.rng() - .5) * .024; v.normalize(); G.combat.bullet({ o: m, d: v, dmg: def.dmg, range: rng + 12, falloff: [def.range * .7, rng + 10, .7], crit: 1.4, src: 'turret', weapon: 'turret', from: m }); if (close) G.fx.muzzle?.(m, v, 'turret'); } else if (g.type === 'mortar') { G.combat.rocket({ pos: m, vel: q1.clone(), dmg: def.dmg, splash: def.splash, src: 'turret', kind: 'rocket', gravity: 14 }); if (close) G.fx.muzzle?.(m, d1, 'rocket'); } else { G.combat.rocket({ pos: m, vel: d1.clone().multiplyScalar(130), dmg: def.dmg, splash: def.splash, src: 'turret', kind: 'cannon' }); if (close) G.fx.muzzle?.(m, d1, 'cannon'); }
    if (g.type === 'cannon') G.audio?.play?.('tank_cannon', { pos: m, vol: .8, pitch: 1.2 }); else G.audio?.play?.(g.type === 'mortar' ? 'mortar' : 'turret', { pos: m });
  }

  // ---------------------------------------------------------------- in the way of it
  const lc = {}; function plough(t, dt) {
    if (t.v < 3) return; const back = t.st === 'back', F0 = back ? t.list[t.list.length - 1] : t.list[0], nose = F0.len / 2; G.enemies.inRadius?.(q1.set(F0.x, F0.y, F0.z), 14, hits); for (const e of hits) { if (!aliveE(e) || abs(e.pos.y - F0.y) > 4) continue; local(F0, e.pos.x, e.pos.z, lc); const r = e.radius ?? .4; if (abs(lc.x) > nose + r + .5 || abs(lc.z) > 1.35 + r) continue; const big = e.vehicle || e.def.boss; if (live()) { d1.set(cos(F0.yaw) * (back ? -1 : 1), .3, -sin(F0.yaw) * (back ? -1 : 1)); if (big) { if (G.time.now < (e.railAt ?? 0)) continue; e.railAt = G.time.now + 1; t.hp -= 500; t.v *= .55; } G.enemies.damage(e, big ? 2600 : 9999, { src: 'train', weapon: 'train', explosive: true, point: mid(e, V()), dir: d1.clone().normalize() }); G.audio?.play?.('impact', { pos: e.pos.clone() }); if (t.hp <= 0) { kill(t); break; } } } hits.length = 0;
  }
  const hits = [];

  // ---------------------------------------------------------------- the player on it, in front of it, under it
  let ride = null, hint = null, lastV = V(); const v2 = V(), rl = {};
  const trainVel = (t, c, o) => { const k = t.st === 'back' ? -t.v : t.st === 'out' ? t.v : 0; return o.set(cos(c.yaw) * k, 0, -sin(c.yaw) * k); };
  const onCar = (c, l, y, slack = 0) => abs(l.x) < c.len / 2 + .5 + slack && abs(l.z) < CARS[c.kind].hw + slack && y > CARS[c.kind].top + c.y - .65;
  function floorCar(x, z, y) { let best = null; for (const t of trains) if (t.shown && t.close) for (const c of t.list) { if (abs(c.x - x) > 7 || abs(c.z - z) > 7) continue; local(c, x, z, lc); const T = c.y + CARS[c.kind].top + lc.x * Math.tan(c.pitch); if (abs(lc.x) < c.len / 2 + .5 && abs(lc.z) < CARS[c.kind].hw && y > T - .7 && (best === null || T > best)) best = T; } return best; }
  function carry(old) { // the wagon has moved: so has whoever stands on it
    const P = G.player; if (!ride) return; const { t, c } = ride; if (!P.alive || P.ride || t.gone || !t.shown || !t.list.includes(c)) { ride = null; return; } const n = world(c, ride.x, 0, ride.z, v2); P.pos.x = n.x; P.pos.z = n.z; P.pos.y = c.y + ride.y + ride.x * Math.tan(c.pitch); const d = wrap(c.yaw - ride.yaw); if (abs(d) < .5) { P.yaw = wrap(P.yaw + d); const k = cos(d), s = sin(d), vx = P.vel.x; P.vel.x = vx * k + P.vel.z * s; P.vel.z = -vx * s + P.vel.z * k; } ride.yaw = c.yaw; }
  // After the player has moved: which car is under the feet, if any.
  function settle() {
    const P = G.player; if (!P.alive || P.ride || G.state.mode !== 'play') { ride = null; return; } let on = null;
    for (const t of trains) if (t.shown && t.close) for (const c of t.list) { if (abs(c.x - P.pos.x) > 7 || abs(c.z - P.pos.z) > 7) continue; local(c, P.pos.x, P.pos.z, rl); const same = ride?.c === c; if (onCar(c, rl, P.pos.y, same ? .5 : 0) && P.pos.y < c.y + CARS[c.kind].top + (ride?.t === t ? 5 : .4)) { if (!on || abs(rl.x) / c.len < on.k) on = { t, c, x: rl.x, z: rl.z, k: abs(rl.x) / c.len }; } }
    if (on) { trainVel(on.t, on.c, v2); if (!ride) { P.vel.x -= v2.x; P.vel.z -= v2.z; } ride = { t: on.t, c: on.c, x: on.x, z: on.z, y: P.pos.y - on.c.y - on.x * Math.tan(on.c.pitch), yaw: on.c.yaw }; } else if (ride) { trainVel(ride.t, ride.c, v2); P.vel.x += v2.x; P.vel.z += v2.z; ride = null; }
  }
  function step(P, free) { // E: up onto the riding wagon, or down beside it
    hint = null; if (!free || P.ride) return; if (ride) { if (ride.t.v < 5) { hint = { text: 'Get off', on: false }; if (G.input.pressed('KeyE') && !G.build.openable) { const c = ride.c, s = rl.z < 0 ? -1 : 1, q = world(c, ride.x, 0, s * (CARS[c.kind].hw + .9), v2); P.pos.set(q.x, max(ground(q.x, q.z), c.y), q.z); P.vel.set(0, 0, 0); ride = null; } } return; }
    let bd = 4.5, best = null; for (const t of trains) if (t.shown && t.close && t.v < 9) for (const c of t.list) { local(c, P.pos.x, P.pos.z, rl); const d = hypot(max(0, abs(rl.x) - c.len / 2), max(0, abs(rl.z) - CARS[c.kind].hw)); if (d < bd) { bd = d; best = t; } } if (!best || G.build.active || G.build.openable) return; hint = { text: 'Climb aboard', on: true };
    if (G.input.pressed('KeyE')) { const c = best.list[1]; local(c, P.pos.x, P.pos.z, rl); const x = max(-3, min(3, rl.x)); world(c, x, CARS.guard.deck + .02, 0, P.pos); P.vel.set(0, 0, 0); ride = { t: best, c, x, z: 0, y: CARS.guard.deck + .02, yaw: c.yaw }; G.audio?.play?.('land', { vol: .6 }); G.bus.emit('rail:board', {}); }
  }
  function block(pos, r) { // walls of wagons, and sandbags round the riding one
    const P = G.player; let hit = false; for (const t of trains) if (t.shown && t.close) for (const c of t.list) {
      if (abs(c.x - pos.x) > 7 || abs(c.z - pos.z) > 7) continue; local(c, pos.x, pos.z, lc); const K = CARS[c.kind], hl = c.len / 2 + .3, T = c.y + K.top + lc.x * Math.tan(c.pitch); if (pos.y > T - .65) { if (c.kind === 'guard' && pos.y < T + .55 && abs(lc.x) < hl && abs(lc.z) < K.hw + .1) { const w = K.hw - .38 - r, x = max(-hl + .5, min(hl - .5, lc.x)), z = max(-w, min(w, lc.z)); if (x !== lc.x || z !== lc.z) { const C = cos(c.yaw), S = sin(c.yaw); pos.x = c.x + x * C + z * S; pos.z = c.z - x * S + z * C; hit = true; } } continue; }
      if (pos.y + 1.8 < c.y + .3) continue; const ex = hl + r - abs(lc.x), ez = K.hw + r - abs(lc.z); if (ex <= 0 || ez <= 0) continue; hit = true; const lead = c === (t.st === 'back' ? t.list[t.list.length - 1] : t.list[0]);
      if (t.v > 4 && lead && ez > .25 && P.alive && !P.ride && pos === P.pos && G.time.now > (t.hitAt ?? 0)) { t.hitAt = G.time.now + 1; P.damage(t.v * 22, v2.set(c.x, c.y + 1, c.z), 'train'); }
      const C = cos(c.yaw), S = sin(c.yaw); let mx = 0, mz = 0; if (ex < ez && !lead) mx = ex * sign(lc.x || 1); else mz = ez * sign(lc.z || 1); pos.x += mx * C + mz * S; pos.z += -mx * S + mz * C;
    }
    const n = tube(pos); if (n) { const w = TUBE - r - .1; if (abs(n.lat) > w) { const k = (w - abs(n.lat)) * sign(n.lat); pos.x += -sin(n.h) * k; pos.z += cos(n.h) * k; hit = true; } } return hit;
  }
  const T0 = {}; function tube(pos) { if (!segs.size) return null; const n = nearest(pos.x, pos.z, TUBE + .4, T0); return n && n.k === 2 && pos.y < n.y + ROOF && pos.y > n.y - 1.5 && n.g > n.y + .3 ? n : null; }
  function floorAt(x, z, y) { // what is underfoot because of us, or null
    if (trains.length) { const c = floorCar(x, z, y); if (c !== null) return c; } if (!segs.size) return null; const n = nearest(x, z, 5, F1); if (!n) return null; const d = abs(n.lat), t = n.y - .02; if (n.k === 2 && d < TUBE + .2 && y < n.y + ROOF) return n.g > n.y - .1 ? t : max(t, n.g); const g = ground(x, z); if (n.k === 1) return d < 1.6 && y > t - .7 ? t : null; const top = d < WIDE ? t : t - (d - WIDE) / 1.25; return top > g && y > top - .8 ? top : null;
  }
  const F1 = {};
  const blocks = (x, z) => { if (!segs.size) return false; const n = nearest(x + .5, z + .5, 2.3, F2); return !!n && !n.s.st && n.k !== 2 && n.y - n.g < 5; }, F2 = {};

  // ---------------------------------------------------------------- the tool
  const T = { start: null, q: null, snap: null, label: '', ok: false, key: '', age: 0, held: 0, del: null };
  const hitGround = V(), ro = V(), rd = V(); function pointer() { G.director.pointerRay(ro, rd); const w = G.world.raycast(ro, rd, 400); if (w) return hitGround.copy(w.point); const t = rd.y < -1e-4 ? -ro.y / rd.y : 1e9; return t < 400 ? hitGround.copy(ro).addScaledVector(rd, t) : null; }
  function snapTo(x, z) { let best = null, bd = 4.5; for (const n of nodes.values()) { const d = hypot(n.x - x, n.z - z), L = at(n.id), open = L.length < 2 ? 0 : 1.5; if (d + open < bd) { bd = d + open; best = { n: n.id }; } } if (best) return best; const r = nearest(x, z, 2.4, {}); return r && !r.s.st && r.s.p.length > 8 ? { s: r.s.id, i: max(3, min(r.s.p.length - 4, r.i + (r.f > .5 ? 1 : 0))) } : null; }
  const names = { rail: 'rails', concrete: 'concrete', steel: 'steel' };
  function tool(I, dt, tac) {
    const at0 = pointer(), P = G.player; T.age += dt; if (!at0 || !tac && hypot(at0.x - P.pos.x, at0.z - P.pos.z) > REACH) { T.q = null; T.snap = null; T.label = at0 ? 'Too far away' : ''; T.ok = false; } else {
      const s = snapTo(at0.x, at0.z), key = `${round(at0.x * 4)},${round(at0.z * 4)},${JSON.stringify(s)},${JSON.stringify(T.start)},${rev}`; if (key !== T.key && T.age > .04 || T.age > .4) { T.key = key; T.age = 0; T.snap = s; T.end = s ?? { x: at0.x, z: at0.z }; T.q = T.start ? plan(T.start, T.end) : null; draw(); const c = T.q?.cost, lack = c && lacks(c); T.ok = !!T.q && !T.q.why && !!T.q.p && !lack;
        T.label = !T.start ? s ? '[LMB] Start from here' : '[LMB] Start the line' : T.q.why ? T.q.why : !T.q.p ? '' : [`${round(T.q.len)} m`, T.q.tunnel > 3 ? `tunnel ${round(T.q.tunnel)} m` : '', T.q.bridge > 3 ? `bridge ${round(T.q.bridge)} m` : '', lack ? `not enough ${names[lack]} (${c[lack]})` : Object.entries(c).map(([k, n]) => `${n} ${names[k]}`).join(', ')].filter(Boolean).join(', '); } }
    if (I.mouse.lp && T.end && at0) { if (!T.start) { T.start = T.snap ?? { x: at0.x, z: at0.z }; T.key = ''; } else if (T.ok) { const last = T.snap; if (!live()) { G.net.request('rail', { op: 'lay', from: T.start, to: T.end }); T.start = last ? null : { x: T.q.p[T.q.p.length - 1][0], z: T.q.p[T.q.p.length - 1][2], h: T.q.h1 }; } else { const B = lay(T.start, T.end); T.start = B && !last ? { n: B.id } : null; } T.key = ''; G.audio?.play?.('place', {}); } else if (T.label) G.bus.emit('build:deny', { reason: T.label.replace(/^\[LMB\] /, '') }); }
    if (T.start?.x !== undefined && !live()) { const s = snapTo(T.start.x, T.start.z); if (s?.n !== undefined) T.start = s; }
    if (I.mouse.r) { T.held += dt; if (T.held > .3 && at0) { const r = nearest(at0.x, at0.z, 3, {}); if (r && !r.s.st) { T.del = r.s.id; if (T.held > .7) { if (live()) { if (!lift(r.s.id)) G.bus.emit('build:deny', { reason: 'A train is standing on it' }); } else G.net.request('rail', { op: 'lift', id: r.s.id }); T.held = 0; G.audio?.play?.('remove', {}); } } } } if (I.mouse.rr) { const tap = T.held < .3; T.held = 0; T.del = null; if (tap) { if (T.start) { T.start = null; T.key = ''; clear(); } else return false; } } return true;
  }
  const inkOk = new THREE.MeshBasicMaterial({ color: 0x5fc4ff, transparent: true, opacity: .8, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), inkNo = inkOk.clone(); inkNo.color.set(0xff4a2a); const veil = new THREE.Mesh(new THREE.BufferGeometry(), inkOk), pin = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 28).rotateX(-HP), inkOk); veil.frustumCulled = false; veil.visible = pin.visible = false; veil.renderOrder = pin.renderOrder = 6; root.add(veil, pin); veil.matrixAutoUpdate = false;
  function draw() { // what the line would look like: rails, every other sleeper, and posts where it leaves the ground
    const q = T.q, s = T.snap && resolve(T.snap); pin.visible = !!s; if (s) { pin.position.set(s.x, (s.y ?? ground(s.x, s.z)) + .3, s.z); pin.updateMatrix(); pin.updateMatrixWorld(true); } const p = q?.p ?? q?.pts; veil.visible = !!p; if (!p) return; const A = [], f = frames(p), quad = (a, b, c, d) => A.push(...a, ...b, ...c, ...a, ...c, ...d), e = (i, u, y) => [p[i][0] + f[i].s[0] * u, p[i][1] + y, p[i][2] + f[i].s[2] * u];
    for (let i = 0; i < p.length - 1; i++) { for (const u of [-.72, .72]) quad(e(i, u - .09, .25), e(i, u + .09, .25), e(i + 1, u + .09, .25), e(i + 1, u - .09, .25)); const o = [f[i].t[0] * .22, 0, f[i].t[2] * .22], a = e(i, -1.2, .2), b = e(i, 1.2, .2); quad(a, b, [b[0] + o[0], b[1], b[2] + o[2]], [a[0] + o[0], a[1], a[2] + o[2]]); if (q.k && i % 5 === 0 && abs(p[i][1] - q.g[i]) > 1.2) { const y = q.g[i] - p[i][1], w = .1; quad(e(i, -w, .2), e(i, w, .2), e(i, w, y), e(i, -w, y)); } }
    veil.geometry.dispose(); veil.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); veil.material = pin.material = T.ok || !q.why && !lacks(q.cost ?? {}) ? inkOk : inkNo;
  }
  const clear = () => { veil.visible = pin.visible = false; T.q = null; T.label = ''; T.key = ''; };

  // ---------------------------------------------------------------- what you see
  const mat = hullMaterial({ snow: true, unique: true, scale: .8, grime: .7 }), carMat = hullMaterial({ snow: true, unique: true, scale: 1.4 }), loadMat = hullMaterial({ unique: true, scale: 2.2, grime: .8 }); mat.side = THREE.FrontSide; const jobs = [];
  function model(s) { s.mesh = null; jobs.push(s); } function unmodel(s) { if (s.mesh) { for (const m of s.mesh) { root.remove(m); m.geometry.dispose(); } s.mesh = null; } const i = jobs.indexOf(s); if (i >= 0) jobs.splice(i, 1); holesDirty = true; }
  function erect(s) { const b = buildSegment({ p: s.p, g: s.g, k: s.k, station: !!s.st }), big = s.k.some(v => v); s.mesh = [b.base, b.sleepers].map((g, i) => { const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = big && !i; root.add(m); return m; }); holesDirty = true; }
  // Openings cut in the land where a tunnel goes in: the ground shader leaves out whatever is inside these boxes.
  let holesDirty = true, holes = [], holeT = 0; const HOLES = 12;
  function drill(dt) {
    const U = G.world.holes; if (!U) return; if (holesDirty) { holesDirty = false; holes = []; for (const s of segs.values()) { const N_ = s.p.length, far_ = new Uint8Array(N_); let c_ = s.k[0] === 2 && s.g[0] - s.p[0][1] > ROOF + 1.2 ? 99 : 0; for (let i = 0; i < N_; i++) { c_ = s.k[i] !== 2 || s.g[i] - s.p[i][1] < ROOF + 1.2 ? 0 : c_ + 1; far_[i] = c_ > 9 ? 1 : 0; } c_ = s.k[N_ - 1] === 2 && s.g[N_ - 1] - s.p[N_ - 1][1] > ROOF + 1.2 ? 99 : 0; for (let i = N_ - 1; i >= 0; i--) { c_ = s.k[i] !== 2 || s.g[i] - s.p[i][1] < ROOF + 1.2 ? 0 : c_ + 1; if (c_ <= 9) far_[i] = 0; } /* the rock face goes some way in */ for (let i = 0; i < N_ - 1;) { if (s.k[i] !== 2 && s.k[i + 1] !== 2 || far_[i] && far_[i + 1]) { i++; continue; } let j = i + 1; while (j < s.p.length - 1 && j - i < 5 && (s.k[j] === 2 || s.k[j + 1] === 2) && !far_[j]) j++; const A = s.p[i], B = s.p[j], l = hypot(B[0] - A[0], B[2] - A[2]) || 1; holes.push([(A[0] + B[0]) / 2, (A[2] + B[2]) / 2, (B[0] - A[0]) / l, (B[2] - A[2]) / l, l / 2 + .5, TUBE * 1.12, min(A[1], B[1]) - .4, max(A[1], B[1]) + ROOF + .3]); i = j; } } holeT = 0; }
    if (holes.length) U.open(); if ((holeT -= dt) > 0) return; holeT = .25; const c = G.camera.position; if (holes.length > HOLES) holes.sort((a, b) => hypot(a[0] - c.x, a[1] - c.z) - hypot(b[0] - c.x, b[1] - c.z)); for (let i = 0; i < HOLES; i++) { const h = holes[i]; if (h) { U.a[i].set(h[0], h[1], h[2], h[3]); U.b[i].set(h[4], h[5], h[6], h[7]); } else U.b[i].set(0, 0, 0, 0); }
  }
  class Herd { constructor(key, lod) { this.key = key; this.lod = lod; this.n = 0; this.cap = 0; } grow(n) { const o = this.m; this.cap = max(8, n * 2); const load = this.key === 'heap' || this.key === 'crates', g = o?.geometry ?? carGeometry(this.key, this.lod), m = this.m = new THREE.InstancedMesh(g, load ? loadMat : carMat, this.cap); m.frustumCulled = false; m.castShadow = !this.lod; m.receiveShadow = true; m.matrixAutoUpdate = false; if (load) m.setColorAt(0, white); m.count = 0; if (o) { root.remove(o); m.instanceMatrix.array.set(o.instanceMatrix.array.subarray(0, min(o.instanceMatrix.array.length, m.instanceMatrix.array.length))); if (load) m.instanceColor.array.set(o.instanceColor.array.subarray(0, min(o.instanceColor.array.length, m.instanceColor.array.length))); o.dispose(); } root.add(m); } add(M, c) { if (this.n >= this.cap) this.grow(this.n + 4); this.m.setMatrixAt(this.n, M); if (c) this.m.setColorAt(this.n, c); this.n++; } end() { if (!this.m) return; this.m.count = this.n; this.m.visible = this.n > 0; if (this.n) { this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; } this.n = 0; } }
  const white = new THREE.Color(1, 1, 1), herds = {}, herd = (k, far) => herds[k + (far ? 1 : 0)] ??= new Herd(k, far ? 1 : 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), S1 = V().set(1, 1, 1), pos = V(), tint = {}, ink = id => tint[id] ??= new THREE.Color(G.cfg.ITEMS[id]?.color ?? 0x888888);
  function show(dt) {
    const cam = G.camera.position; let budget = 2; while (jobs.length && budget-- > 0) { let b = 0, bd = 1e9; for (let i = 0; i < min(jobs.length, 40); i++) { const p = jobs[i].p[0], d = hypot(p[0] - cam.x, p[2] - cam.z); if (d < bd) { bd = d; b = i; } } erect(jobs.splice(b, 1)[0]); }
    for (const s of segs.values()) if (s.mesh) { const c = s.mesh[0].geometry.boundingSphere, d = hypot(c.center.x - cam.x, c.center.z - cam.z) - c.radius; s.mesh[0].visible = d < 1400; s.mesh[1].visible = d < 130; }
    for (const t of trains) { if (!t.shown) continue; let main = null, most = 0; for (const k in t.cargo) if (!OIL.has(k) && t.cargo[k] > most) { most = t.cargo[k]; main = k; } const C = room(t), fill = C ? t.n / C : 0;
      for (const c of t.list) { const d = hypot(c.x - cam.x, c.z - cam.z); if (d > 1500) continue; const far = d > 70; E.set(0, c.yaw + (c.flip ? PI : 0), c.flip ? -c.pitch : c.pitch); Q.setFromEuler(E); M.compose(pos.set(c.x, c.y, c.z), Q, S1); herd(c.kind, far).add(M); if (c.kind === 'hopper' && fill > .02 && main && d < 500) { const raw = RAW.has(main); M.compose(world(c, 0, raw ? 1.35 + fill * 1.05 : 1.33, 0, pos), Q, sc.set(1, raw ? .5 + fill * .5 : max(.3, fill * 1.9), 1)); herd(raw ? 'heap' : 'crates', far).add(M, ink(main)); }
        const g = c.gun; if (g && d < 600) { const H = HEADS[g.type]; E.set(0, g.yaw + HP, 0); Q.setFromEuler(E); M.compose(world(c, 0, H.y, 0, pos), Q, S1); herd('head_' + g.type, far).add(M); E.set(0, g.yaw + HP, g.pitch); Q.setFromEuler(E); pos.y += H.piv; const r = g.recoil * (g.type === 'cannon' ? .5 : .12); pos.x += sin(g.yaw) * r; pos.z += cos(g.yaw) * r; M.compose(pos, Q, S1); herd('tube_' + g.type, far).add(M); } }
      if (dt > 0 && t.v > 1 && (t.puff -= dt) <= 0) { t.puff = .13; const back = t.st === 'back', c = back ? t.list[t.list.length - 1] : t.list[0]; if (hypot(c.x - cam.x, c.z - cam.z) < 260) { G.fx.smoke?.(world(c, back ? .9 : -.9, 3.7, 0, V()), .7, 2.6, 0x3a3a3c); } } }
    for (const k in herds) herds[k].end();
  }
  const sc = V();

  // ---------------------------------------------------------------- talking to the other machines
  const packSeg = s => { const q = s.p, c = v => round(v * 100), d = []; for (let i = 1; i < q.length; i++) d.push(c(q[i][0]) - c(q[i - 1][0]), c(q[i][2]) - c(q[i - 1][2]), c(q[i][1]) - c(q[i - 1][1])); return [s.id, s.a, s.b, s.st, c(q[0][0]), c(q[0][2]), c(q[0][1]), d, s.g.map((v, i) => round((q[i][1] - v) * 10)), s.k.join('')]; };
  const unpackSeg = r => { let x = r[4], z = r[5], y = r[6]; const p = [[x / 100, y / 100, z / 100]], d = r[7]; for (let i = 0; i < d.length; i += 3) { x += d[i]; z += d[i + 1]; y += d[i + 2]; p.push([x / 100, y / 100, z / 100]); } return { id: r[0], a: r[1], b: r[2], st: r[3], p, g: r[8].map((v, i) => p[i][1] - v / 10), k: [...r[9]].map(Number) }; };
  const graph = () => ({ uid, n: [...nodes.values()].map(n => [n.id, round(n.x * 100) / 100, round(n.y * 100) / 100, round(n.z * 100) / 100, round(n.h * 1e4) / 1e4]), s: [...segs.values()].map(packSeg) });
  let sendT = 0; const send = () => { sendT = .15; };
  function take(d) { // the whole line as somebody else has it: keep what has not changed
    if (!d || !Array.isArray(d.s)) return; const want = new Map(d.s.map(r => [r[0], r])); for (const s of [...segs.values()]) if (!want.has(s.id)) drop(s); nodes.clear(); for (const [id, x, y, z, h] of d.n ?? []) nodes.set(id, { id, x, y, z, h }); for (const [id, r] of want) if (!segs.has(id)) { const s = unpackSeg(r); if (s.p.length > 1 && s.p.every(q => q.every(Number.isFinite))) put(s); } uid = max(uid, d.uid | 0);
  }
  const pack = () => trains.map(t => { let m = '', b = 0; for (const k in t.cargo) if (t.cargo[k] > b) { b = t.cargo[k]; m = k; } return [t.id, t.a, t.st, round(t.s * 10) / 10, round(t.v * 10) / 10, t.cars, round(t.n), round(t.tank), round(t.kj), m, round(t.hp), t.guns.map(g => g.ammo)]; });
  function sync(rows) { if (!Array.isArray(rows)) return; const seen = new Set(); for (const [id, a, st, s, v, cars, n, tk, kj, m, hp, am] of rows) { seen.add(id); let t = trains.find(q => q.id === id); if (!t) { t = { id, a, cars: '', cargo: {}, look: 0, puff: 0, s, v }; trains.push(t); } if (t.cars !== cars) { t.cars = String(cars).replace(/[^cobtma]/g, ''); consist(t); } t.a = a; t.st = st; t.ns = s; t.v = v; if (abs(t.s - s) > 25) t.s = s; t.n = n; t.tank = tk; t.kj = kj; t.cargo = m ? { [m]: n + tk } : {}; t.hp = hp; t.guns.forEach((g, i) => { g.ammo = am?.[i] ?? 0; }); } for (const t of trains) if (!seen.has(t.id)) t.gone = true; trains = trains.filter(t => !t.gone); }

  const priceTrain = cars => { const c = { ...TRAIN.cost }; for (const q of cars) for (const k in CAR[q].cost) c[k] = (c[k] ?? 0) + CAR[q].cost[k]; return c; };
  const words = c => Object.entries(c).map(([k, n]) => `${n} ${G.cfg.ITEMS[k].name.toLowerCase()}`).join(', ');
  const X = {
    root, nodes, segs, stations, CAR, TRAIN, tool, clear, plan, lay, lift, nearest, blocks, route, pack, sync, graph, take, slots, priceTrain, words, block, tube, ghost: T,
    get trains() { return trains; }, get riding() { return ride; }, get near() { return hint; }, get rev() { return rev; }, floor: floorAt, inside: p => !!ride || !!tube(p),
    label(e) { if (!e) return ''; const L = stations(), h = q => hypot(q.cx, q.cz) < 110, n = L.indexOf(e) + 1; return h(e) ? L.filter(h).length > 1 ? `Home station ${L.filter(h).indexOf(e) + 1}` : 'Home station' : `Station ${n}, ${round(hypot(e.cx, e.cz) / 10) * 10} m ${WIND[(round(atan2(e.cz, e.cx) / (PI / 4)) + 8) % 8]}`; },
    trainOf: e => trains.find(t => t.a === e?.id) ?? null, routeOf(e) { const b = get(e?.to); return b ? route(e, b) : null; }, unlocked: c => { const g = CAR[c]?.gun; return !g || G.unlocked.has(g); },
    where() { if (!ride) return null; const i = ride.t.list.indexOf(ride.c), r = v => round(v * 100) / 100; return i < 0 ? null : [ride.t.id, i, r(ride.x), r(ride.y), r(ride.z)]; }, spot(id, i, x, y, z, o) { const t = trains.find(q => q.id === id), c = t?.shown && t.list[i]; if (!c || ![x, y, z].every(Number.isFinite)) return false; world(c, max(-6, min(6, x)), y, max(-3, min(3, z)), o); return true; },
    // Wagon loads a minute, if there is enough to carry
    rate(e) { const r = X.routeOf(e); if (!r || r.why || !e.trucks) return null; const t = { cars: e.cars || 'cc' }, C = room(t) + tank(t), trip = (r.len / top() + top() / 5) * 2 + C / (150 * (G.mods.stationSpeed ?? 1)) * 2 + 8; return { items: C / trip * 60, kw: cells2(t) / trip, trip }; },
    setTo(e, id) { if (!e || id === e.id) return; if (!live()) { G.net.request('station', { id: e.id, to: id }); return; } e.to = id ?? null; const b = get(id); if (b) { b.to = null; if (b.trucks) { X.sell(b); } } const t = X.trainOf(e); if (t) { t.R = null; t.seen = -1; if (t.st !== 'dead') { t.st = 'load'; t.s = 0; t.v = 0; } release(t); } },
    buy(e) { if (!e || e.trucks) return ''; if (!live()) { G.net.request('station', { id: e.id, op: 'buy' }); return ''; } const c = priceTrain(e.cars ||= 'cc'); if (lacks(c) || !F().spend(c)) return `A train takes ${words(c)}`; e.trucks = 1; muster(); G.bus.emit('rail:buy', {}); return ''; },
    sell(e) { if (!e?.trucks) return; if (!live()) { G.net.request('station', { id: e.id, op: 'sell' }); return; } const c = priceTrain(e.cars); for (const k in c) F().add(k, c[k]); e.trucks = 0; muster(); },
    // cars: the whole string. Pays for what is new, gives back what went.
    setCars(e, cars) { cars = String(cars).replace(/[^cobtma]/g, '').slice(0, slots()); if (!e || cars === e.cars || [...cars].some(c => !X.unlocked(c))) return ''; if (!live()) { G.net.request('station', { id: e.id, cars }); return ''; } if (e.trucks) { const a = priceTrain(e.cars), b = priceTrain(cars), due = {}, back = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] ?? 0) - (a[k] ?? 0); if (d > 0) due[k] = d; else if (d < 0) back[k] = -d; } if (lacks(due) || Object.keys(due).length && !F().spend(due)) return `That takes ${words(due)}`; for (const k in back) F().add(k, back[k]); } e.cars = cars; muster(); return ''; },
    status(e) { if (e.sat < .02) return ''; if (e.to == null) return stations().some(d => d.to === e.id) ? e.outN >= e.def.capacity ? 'Full: belt it away' : (e.charge ?? 0) > 0 ? `Receiving. Holds ${round(e.charge / 1000)} MJ` : 'Receiving' : 'Press E to choose where its train goes'; const b = get(e.to); if (!b) return 'Its other end is gone'; const r = route(e, b); if (r.why) return r.why; if (!e.trucks) return 'No train. Press E to buy one'; const t = X.trainOf(e); if (!t) return ''; if (t.len + 8 > r.len) return 'Too close together for a train'; return { load: t.held ? 'Waiting for a clear line' : e.count > 0 || t.n + t.tank > 0 ? 'Loading' : 'Waiting for something to carry', out: 'Train on its way', unload: 'Unloading', back: 'Train coming back', dead: 'Train lost' }[t.st] ?? ''; },
    busy: e => trains.some(t => t.st === 'load' && t.a === e.id && t.n + t.tank > 0 || t.st === 'unload' && get(t.a)?.to === e.id),
    // Station batteries: a sending station with battery cars fills from spare power, a receiving one gives when the grid is short.
    bank: e => e.to != null && e.trucks && (e.cars ?? '').includes('b') ? min(TRAIN.bank, has({ cars: e.cars }, 'b') * TRAIN.kj * wl() * 1.2) : 0,
    cells() { if (cellsV !== rev) { cellsV = rev; const S = new Set(); feet = []; for (const s of segs.values()) if (!s.st) s.p.forEach((q, i) => { if (s.k[i] === 2 && s.g[i] - q[1] > 6 || q[1] - s.g[i] > 4) return; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const x = floor(q[0]) + a, z = floor(q[2]) + b, k = x + ',' + z; if (!S.has(k)) { S.add(k); feet.push([x, z]); } } }); } return feet; },
    // The land under a line has changed: work out again where it is a bridge, where a tunnel, and where neither.
    regrade(b) { for (const s of [...segs.values()]) { if (s.st || !s.p.some(q => q[0] > b[0] - 70 && q[0] < b[2] + 70 && q[2] > b[1] - 70 && q[2] < b[3] + 70)) continue; const g = s.p.map(q => ground(q[0], q[2])); if (g.every((v, i) => abs(v - s.g[i]) < .05)) continue; unmodel(s); s.g = g; s.k = carve(s.p.map(q => q[1]), g); model(s); cellsV = -1; } },
    lines: () => [...segs.values()].map(s => s.p), serialize: () => ({ ...graph(), told, tid, t: trains.map(t => ({ id: t.id, a: t.a, st: t.st, s: round(t.s * 10) / 10, n: t.n, tank: t.tank, kj: round(t.kj), cargo: t.cargo, hp: round(t.hp), wait: round(t.wait), am: t.guns.map(g => g.ammo) })) }),
    load(d) { X.reset(); if (d) { take(d); told = d.told ?? {}; } for (const e of stations()) house(e); if (d) for (const q of d.t ?? []) { const e = get(q.a); if (!e?.trucks) continue; const t = make(e); Object.assign(t, { id: q.id, st: q.st, s: q.s, n: q.n | 0, tank: q.tank | 0, kj: q.kj | 0, cargo: { ...q.cargo }, hp: q.hp, wait: q.wait }); t.guns.forEach((g, i) => { g.ammo = q.am?.[i] ?? 0; }); const b = get(e.to); if (b) { t.R = route(e, b); t.seen = rev; if (!t.R.why && t.st !== 'dead') claim(t, t.st === 'load' ? [] : t.R.legs.filter(l => t.st === 'back' ? l.s0 < t.s : l.s1 > t.s - t.len).map(l => l.id)); else if (t.st !== 'dead') { t.st = 'load'; } } } tid = max(d?.tid | 0, tid); muster(); },
    reset() { for (const s of [...segs.values()]) drop(s); nodes.clear(); trains = []; held.clear(); routes.clear(); told = {}; ride = null; T.start = null; clear(); jobs.length = 0; },
    carry(dt) { // before the player moves
      if (!trains.length) { ride = null; hint = null; return; } if (dt > 0 && G.state.mode === 'play') { if (live()) { if ((slow -= dt) <= 0) { slow = 1; muster(); } for (const t of trains) drive(t, dt); } else for (const t of trains) { const a = get(t.a), b = a && get(a.to); t.R = b ? route(a, b) : null; const d = (t.st === 'out' ? t.v : t.st === 'back' ? -t.v : 0) * dt; t.s += d; t.ns = (t.ns ?? t.s) + d; t.s += (t.ns - t.s) * min(1, dt * 2.5); } }
      for (const t of trains) { pose(t); const c = t.list[t.list.length >> 1]; t.close = t.shown && G.player && hypot(c.x - G.player.pos.x, c.z - G.player.pos.z) < 70; } carry();
    },
    update(dt) { // after everything has moved
      if (sendT > 0 && (sendT -= dt) <= 0 && live()) G.net.tellRails?.(); if (dt > 0 && G.state.mode === 'play') { settle(); step(G.player, G.view === 'fps' && !G.ui.blocking && G.player.alive); for (const t of trains) if (t.shown) { for (const g of t.guns) gunner(t, g, dt); plough(t, dt); } } drill(dt || .016); show(dt); const cam = G.camera.position; let k = 0; for (const t of trains) if (t.shown && k < 3) { const c = t.list[0], e = t.list[t.list.length - 1], n = hypot(c.x - cam.x, c.z - cam.z) < hypot(e.x - cam.x, e.z - cam.z) ? c : e; if (hypot(n.x - cam.x, n.z - cam.z) < 160) { k++; G.audio?.loop?.('train' + t.id, 'train_loop', { pos: pos.set(n.x, n.y + 1.5, n.z).clone(), vol: .5 + min(1, t.v / 20) * .7, pitch: .8 + min(1, t.v / 30) * .5 }); } }
    },
  };
  G.bus.on('place', ({ ent: e }) => { if (e?.type !== 'station' || !live()) return; e.cars ||= 'cc'; unhouse(e.id); house(e); send(); });
  G.bus.on('remove', ({ ent: e, turned }) => { if (e?.type !== 'station' || !live()) return; unhouse(e.id); if (!turned) { for (const q of stations()) if (q.to === e.id) q.to = null; const t = trains.find(q => q.a === e.id); if (t) { cargoOut(t); release(t); t.gone = true; if (e.trucks) { const c = priceTrain(e.cars); for (const k in c) F().add(k, c[k]); } trains = trains.filter(q => !q.gone); } } send(); });
  return X;
}
