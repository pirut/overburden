// The other side's general. squads.js decides how a fireteam fights; this decides where there is a fireteam at all. Nothing here
// happens on a timer alone: somebody sees something, tells somebody, and somebody else turns up.
//
//   the file     how thick the dossier on you is. It only grows: grip he lost, camps you cleared, assaults you held, noise, and
//                every report that got through. It sets `level`, and with it who they send (config.js, COMMAND)
//   convoys      trucks from further out. A camp grows by a level when one arrives, a cleared camp is manned again, a new one is
//                pitched on free ground. Stop the truck and none of that happens
//   patrols      walk the roads. One that sees a building of yours away from home reports it, unless you stop him; what is
//                reported gets a demolition team, and another one later
//   earshot      the bigger the factory, the further off camps hear it. Every camp in earshot sends men to the next assault
//   lessons      what killed them last time decides what they bring next time
//
// A group that nobody is near is only a dot on a road. It becomes people when a player or a target comes close. Host only;
// joined players get `pack()` and call `sync()`.
//
//   G.command.level 0..4, .name, .thick (0..1 to the next step)    .hear metres    .feeding camps in earshot    .muster
//   G.command.known   [{x, z, type}] places they have a report on   .movers  [{id, kind, x, z, a}] what you can see of theirs moving
//   G.command.advice()  {theme: weight} from who has been doing the killing    .weakest(gates)  roads by how few guns look at them
// Events: command:level {level, name}  enemy:call {enemy, id, time}  enemy:backup {time, x, z, n}  patrol:saw {id, type, x, z, time}
//         report {type, x, z}  raid:warn {type, x, z}  convoy:go {how, level, x, z}  convoy:halt {x, z}  convoy:down {how, loot, x, z}
//         camp:supplied {id, level, how: grow | retake | found, x, z}  hunt:warn
import * as THREE from 'three';

const { min, max, hypot, atan2, cos, sin, abs, round } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => atan2(sin(a), cos(a));
const MEN = { // who goes, by errand; the list is cut to size
  patrol: ['rifleman', 'rifleman', 'runner', 'marksman', 'rifleman', 'heavy'], raid: ['sapper', 'rifleman', 'runner', 'sapper', 'rifleman', 'grenadier', 'rifleman', 'sapper', 'heavy'], convoy: ['rifleman', 'runner', 'rifleman', 'heavy', 'rifleman', 'sapper', 'marksman'],
  backup: ['rifleman', 'runner', 'rifleman', 'runner', 'heavy', 'marksman', 'rifleman'], hunt: ['rifleman', 'runner', 'marksman', 'heavy', 'runner'],
};
const TARGETS = { radio: 60, generator: 26, drill: 18, lab: 24, assembler: 16, furnace: 14, turret: 6, mortar: 8, cannon: 9, flak: 10, howitzer: 40, cram: 12, cbradar: 34, helipad: 24, chest: 6, warehouse: 14, pump: 34, refinery: 44, hall: 48, turbine: 60, terminal: 55, depot: 40, station: 46, dronehub: 30, solar: 14, pylon: 18 }, GUNS = ['turret', 'mortar', 'cannon', 'tesla', 'flak'], FAR = 72; // metres from home at which a building stands alone

export function createCommand(G) {
  const C = G.cfg.COMMAND, S = G.state, rnd = () => G.rng(), out = { x: 0, z: 0 }; let level = 0, file = 0, groups = [], known = [], since = new Map(), t = 0, slow = 0, raidT = 0, huntT = 0, patrolT = 0, convoyT = 0, helpT = 0, uid = 0, away = 0, told = {}, by = { player: 0, turret: 0, mine: 0 }, hear = 150, fed = [], lone = [], shadow = null;
  const Q = () => G.enemies.squads, nav = () => G.enemies.nav, now = () => G.time.now, L = () => C.levels[level], gap = () => G.waves.hard?.gap ?? 1, core = () => G.world.corePos ?? { x: 0, z: 0 }, players = () => G.players.list.filter(p => p.alive), distP = (x, z) => min(1e9, ...players().map(p => hypot(p.pos.x - x, p.pos.z - z)));
  const room = n => G.enemies.list.length + n <= G.cfg.WAVES.maxAlive + 14, home = p => hypot(p.x - core().x, p.z - core().z), posts = r => G.world.posts(core().x, core().z, r), clear = q => q.cleared || Q().cleared.has(q.id);
  const standing = (x, z, r, not) => G.world.posts(x, z, r).filter(c => c.camp && !clear(c) && c.id !== not).sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z));
  const say = (id, d) => { if (!told[id]) { told[id] = 1; G.story?.say?.(id, d); } }, emit = (n, d) => G.bus.emit(n, d), weigh = (list, f) => { let s = 0; const w = list.map(q => s += max(0, f(q))), r = rnd() * s; return list[w.findIndex(v => v >= r)] ?? null; };

  // ---- groups on the road ------------------------------------------------------------------------------------------------
  function crew(kind, n) { const K = L(), m = MEN[kind], elite = kind === 'hunt'; return Array.from({ length: n }, (_, i) => ({ type: m[i % m.length], irregular: !(elite || kind === 'backup' && level > 1 || i === 0 && level > 0 || rnd() < K.trained), elite: elite || level >= 3 && i === 1 })); }
  function group(kind, path, men, o = {}) { let len = 0; const at = path.map((p, i) => { if (i) len += hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]); return len; }); const g = { id: ++uid, kind, path, at, len, s: 0, dir: 1, men, sq: null, state: 'go', v: kind === 'patrol' ? C.walk : kind === 'convoy' ? C.drive : C.run, farT: 0, x: path[0][0], z: path[0][1], ...o }; groups.push(g); return g; }
  function point(g, s, o = out) { s = clamp(s, 0, g.len); let i = 1; while (i < g.at.length - 1 && g.at[i] < s) i++; const a = g.path[i - 1], b = g.path[i] ?? a, l = g.at[i] - g.at[i - 1] || 1, k = clamp((s - g.at[i - 1]) / l, 0, 1); o.x = a[0] + (b[0] - a[0]) * k; o.z = a[1] + (b[1] - a[1]) * k; o.ux = (b[0] - a[0]) / l * g.dir; o.uz = (b[1] - a[1]) / l * g.dir; return o; }
  const lengthOf = p => { let s = 0; for (let i = 1; i < p.length; i++) s += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
  function trim(p, most) { let m = 0, k = p.length - 1; while (k > 0 && m < most) { m += hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); k--; } return p.slice(k); } // the last stretch only: they were driven the rest of the way
  function nearest(x, z, r = 800) { let b = null, bl = 1e9; for (const c of standing(x, z, r).slice(0, 5)) { const p = G.world.roadPath(c.x, c.z, x, z); if (!p) continue; const l = lengthOf(p); if (l < bl) { bl = l; b = p; } } return b; }
  function show(g, x, z, ux = 0, uz = 1) { // the dot becomes people
    if (!g.men.length || !room(g.men.length) || !G.enemies.ready) return false; nav().prepare(x, z, 45); if (!nav().has(x, z)) return false;
    const sq = Q().makeSquad(g.kind, 'guard', { home: { x, z, r: g.kind === 'patrol' ? 34 : 60 }, group: g, alert: false }); sq.kind = 'guard'; g.sq = sq; let i = 0; for (const m of g.men) { const a = i++, px = x - ux * a * 2.1 - uz * (a % 2 ? .9 : -.9), pz = z - uz * a * 2.1 + ux * (a % 2 ? .9 : -.9), f = { x: 0, z: 0 }; if (!nav().free(px, pz, f)) continue; const e = G.enemies.spawn(m.type, f.x, f.z, { rise: false, squad: sq, irregular: m.irregular, elite: m.elite, yaw: atan2(-ux, -uz) }); if (!e) continue; e.calm = 1; e.duty = 'march'; e.slot = a; e.post = { x: f.x, z: f.z, yaw: e.yaw }; e.man = m; } if (!sq.members.length) { g.sq = null; return false; } g.ride ??= g.asked ? null : escort(g.kind); g.asked = true; if (g.ride) roll(g, x + ux * 9, z + uz * 9, atan2(-ux, -uz)); return true;
  }
  // What rolls along with them: its own little squad, tied to theirs, so that each knows when the other is in trouble.
  function escort(kind) { const r = rnd(); if (kind === 'patrol') return level >= 1 && r < .2 + level * .1 ? level >= 3 && r < .2 ? 'armcar' : 'technical' : null; if (kind === 'convoy') return level >= 3 && r < .6 ? 'armcar' : level >= 1 && r < .55 ? 'technical' : null; if (kind === 'raid') return level >= 2 && r < .4 ? 'technical' : null; if (kind === 'backup') return level >= 4 && r < .35 ? 'apc' : level >= 3 && r < .7 ? 'armcar' : level >= 1 && r < .5 ? 'technical' : null; return null; }
  function roll(g, x, z, yaw) { if (!g.ride || g.car && !g.car.dead) return; const f = { x: 0, z: 0 }; if (!nav().free(x, z, f)) return; const sq = Q().makeSquad('motor', 'guard', { home: g.sq.home, group: g, alert: g.sq.alert, escort: g.sq }), e = G.enemies.spawn(g.ride, f.x, f.z, { rise: false, squad: sq, yaw, irregular: false }); if (!e) return; if (g.carHp) e.hp = e.maxHp * g.carHp; e.post = { x: f.x, z: f.z, yaw }; e.pace = g.v; g.car = e; }
  const park = g => { const e = g.car; if (!e) return; if (e.dead) { g.ride = null; g.carHp = 0; } else { g.carHp = e.hp / e.maxHp; Q().remove(e); } g.car = null; };
  const left = g => g.sq.members.filter(e => !e.dead);
  function hide(g) { park(g); g.men = left(g).map(e => e.man); for (const e of [...g.sq.members]) Q().remove(e); g.sq = null; g.farT = 0; }
  const drop = g => { const i = groups.indexOf(g); if (i >= 0) groups.splice(i, 1); }, end = g => { if (g.sq) hide(g); for (const t of g.trucks ?? []) t.left = 2; drop(g); };
  const loose = (sq, mind) => { const car = sq.group?.car; if (car && !car.dead) { car.sq.free = true; car.sq.alert = true; car.mind = mind; car.path = null; } sq.free = true; sq.alert = true; sq.mind = mind; for (const e of sq.members) { e.mind = mind; e.calm = 0; e.flankless = false; e.duty = ''; e.post = null; e.navT = 0; e.pickT = 0; } };
  const recall = sq => { const car = sq.group?.car; if (car && !car.dead) { car.sq.free = false; car.sq.alert = false; } sq.free = false; sq.target = null; sq.alert = false; sq.mind = 'guard'; for (const e of sq.members) { e.calm = 1; e.duty = 'march'; e.contact = 0; e.route = null; e.post = { x: e.pos.x, z: e.pos.z, yaw: e.yaw }; } };

  function walk(g, dt) {
    if (g.kind === 'convoy') { drive(g, dt); return; }
    if (g.sq) { g.men = left(g).map(e => e.man); if (!g.men.length) { if (g.car && !g.car.dead) { g.car.sq.free = true; g.car.mind = 'hunt'; g.car.path = null; } drop(g); return; } }
    const p = point(g, g.s), x = p.x, z = p.z, ux = p.ux, uz = p.uz, d = distP(x, z); g.x = x; g.z = z; g.a = atan2(uz, ux);
    if (!g.sq) { // a dot
      g.s += g.v * dt * g.dir; if (d < C.near + 45) nav().prepare(x, z, 45); if (d < C.near && !(d < 55 && players().some(q => hypot(q.pos.x - x, q.pos.z - z) < 55 && nav().sees(q.pos.x, q.pos.y + 1.6, q.pos.z, x, G.world.heightAt(x, z) + 1.5, z)))) show(g, x, z, ux, uz);
    } else {
      const sq = g.sq, M = sq.members; let cx = 0, cz = 0; for (const e of M) { cx += e.pos.x; cz += e.pos.z; } cx /= M.length; cz /= M.length; g.cx = g.x = cx; g.cz = g.z = cz;
      if (sq.free) { g.farT = distP(cx, cz) > 150 && g.kind !== 'raid' ? g.farT + dt : 0; if (g.farT > 12) { end(g); return; } }
      else {
        if (sq.alert && !M.some(e => e.sees || now() - e.contact < 14)) { sq.alert = false; for (const e of M) { e.calm = 1; e.notice = 0; e.route = null; } }
        if (!sq.alert && !M.some(e => e.calling)) { if (hypot(cx - x, cz - z) < 9) g.s += g.v * dt * g.dir; sq.home.x = x; sq.home.z = z; for (const e of M) { const a = M.indexOf(e); e.post.x = x - ux * (a * 2.1 - 2) - uz * (a % 2 ? .9 : -.9); e.post.z = z - uz * (a * 2.1 - 2) + ux * (a % 2 ? .9 : -.9); e.pace = g.v; } if (g.car && !g.car.dead) { const q = point(g, g.s + 9 * g.dir, {}); g.car.post.x = q.x; g.car.post.z = q.z; g.car.pace = g.v * 1.3; } nav().prepare(x + ux * 20, z + uz * 20, 24); }
        g.farT = distP(cx, cz) > C.near + 50 && !sq.alert ? g.farT + dt : 0; if (g.farT > 6 && !(g.goal && hypot(g.goal.x - x, g.goal.z - z) < 90)) { hide(g); return; }
      }
    }
    const done = g.dir > 0 ? g.s >= g.len - 1 : g.s <= 1; if (g.kind === 'patrol') { look(g, dt); if (done) { g.dir *= -1; g.s = clamp(g.s, 2, g.len - 2); if (!g.sq && !g.saw && rnd() < .3) end(g); } return; }
    if (g.state === 'go' && g.kind === 'raid') raid(g, x, z); else if (g.state === 'strike') strike(g); else if (g.state === 'back' && done) end(g);
  }

  // ---- witnesses: a patrol sees something of yours, and has to tell somebody ------------------------------------------------------
  const alive = e => e && e.hp > 0 && G.factory.entities.has(e.id), siteOf = (x, z) => known.find(k => hypot(k.x - x, k.z - z) < 45);
  function outliers() { const L = [], c = core(); for (const k in TARGETS) for (const e of G.factory.byType(k)) if (hypot(e.cx - c.x, e.cz - c.z) > FAR) L.push(e); return L; }
  function look(g) {
    if (g.saw) {
      const w = g.saw, m = w.man; if (!alive(w.e) || siteOf(w.e.cx, w.e.cz)) { if (m) m.calling = 0; g.saw = null; return; }
      if (g.sq) { if (g.sq.alert && !m) return; if (!m) { const q = left(g).find(e => e.soldier); if (!q || now() < (w.again ?? 0)) return; w.man = q; q.calling = now() + C.tell; emit('patrol:saw', { id: q.id, type: w.e.type, x: w.e.cx, z: w.e.cz, time: C.tell }); Q().bark(q, 'call'); say('c_saw', .5); return; } if (m.dead || !m.calling) { w.man = null; w.again = now() + C.again; return; } if (now() >= m.calling) { m.calling = 0; tell(g, w.e); } return; }
      if ((w.t -= .25) <= 0) tell(g, w.e); return;
    }
    if (g.sq?.alert) return; const e = lone.find(e => alive(e) && !siteOf(e.cx, e.cz) && hypot(e.cx - g.x, e.cz - g.z) < C.sight); if (e) g.saw = { e, t: C.tell + 6, man: null };
  }
  function tell(g, e) { g.saw = null; file += C.file.report; known.push({ x: e.cx, z: e.cz, type: e.type, n: 0, at: S.time + C.visit[0] + rnd() * (C.visit[1] - C.visit[0]) }); emit('report', { type: e.type, x: e.cx, z: e.cz, soon: level > 0 }); say('c_told', 1); }

  // ---- sabotage: what was reported gets a visit --------------------------------------------------------------------------------------
  const guns = (x, z, r) => { let n = 0; for (const k of GUNS) for (const e of G.factory.byType(k)) if (hypot(e.cx - x, e.cz - z) < r) n++; return n; };
  const beside = (x, z, r, not) => { let b = null, bd = r; for (const e of nav().worthy) if (e !== not && alive(e) && !e.def.barrier && e.type !== 'core') { const d = hypot(e.cx - x, e.cz - z); if (d < bd) { bd = d; b = e; } } return b; };
  const best = k => { let b = null, bs = 0; for (const t in TARGETS) for (const e of G.factory.byType(t)) { const s = TARGETS[t] - hypot(e.cx - k.x, e.cz - k.z) * .4 - guns(e.cx, e.cz, 20) * 4; if (hypot(e.cx - k.x, e.cz - k.z) < 45 && s > bs) { bs = s; b = e; } } return b; };
  function visit(k) {
    const e = best(k); if (!e) { known.splice(known.indexOf(k), 1); return false; } const path = nearest(e.cx, e.cz); if (!path) { k.at = S.time + 120; return false; }
    k.type = e.type; k.n++; k.at = S.time + L().raid * gap() * (.85 + rnd() * .5); group('raid', trim(path, 420), crew('raid', min(9, L().size + k.n - 1)), { goal: { x: e.cx, z: e.cz }, prey: e }); return true;
  }
  const warn = (g, e) => { if (g.warned) return; g.warned = true; emit('raid:warn', { type: e.type, x: e.cx, z: e.cz }); say('c_raid', 1); };
  function raid(g, x, z) {
    if (!alive(g.prey)) { g.prey = beside(g.goal.x, g.goal.z, 40); if (!g.prey) { g.state = 'back'; g.dir = -1; if (g.sq) recall(g.sq); return; } } const d = hypot(g.prey.cx - (g.sq ? g.cx : x), g.prey.cz - (g.sq ? g.cz : z));
    if (d < 85) { nav().prepare(g.prey.cx, g.prey.cz, 50); if (!g.sq) { if (d < 62) show(g, x, z); return; } } if (g.sq && d < 48) { g.state = 'strike'; g.sq.target = g.prey; loose(g.sq, 'raid'); warn(g, g.prey); }
  }
  function strike(g) { const sq = g.sq; if (!sq) { g.state = 'back'; g.dir = -1; return; } if (alive(sq.target)) return; const next = beside(g.cx, g.cz, 30); if (next) { sq.target = next; return; } if (g.kind === 'convoy') { deliver(g); return; } g.state = 'back'; g.dir = -1; recall(sq); }

  // ---- convoys: the only way a camp grows ---------------------------------------------------------------------------------------------
  const bound = id => groups.some(g => g.kind === 'convoy' && g.goal.id === id), built = (x, z, r) => [...G.factory.entities.values()].some(e => hypot(e.cx - x, e.cz - z) < r);
  function origin(q) { const L = standing(q.x, q.z, 900, q.id).filter(c => home(c) > home(q) - 40 && hypot(c.x - q.x, c.z - q.z) > 180).slice(0, 5); if (L.length && rnd() < .7) return L[rnd() * L.length | 0]; const d = home(q) || 1, k = 1 + 560 / d; return { x: q.x * k + (rnd() - .5) * 160, z: q.z * k + (rnd() - .5) * 160 }; }
  function sendConvoy() {
    const K = L(), all = posts(720), need = all.filter(q => q.camp && !clear(q) && q.level < K.top && !bound(q.id)), free = level > 0 || S.camps > 0 ? all.filter(q => (!q.camp || clear(q)) && !bound(q.id) && S.time > (since.get(q.id) ?? 0) + 200 && distP(q.x, q.z) > 130 && !built(q.x, q.z, q.r + 26)) : [];
    const pitch = free.length && (!need.length || rnd() < C.found), q = pitch ? weigh(free, q => 400 / max(150, home(q))) : weigh(need, q => (home(q) < hear ? 3 : 1) / q.level); if (!q) return false;
    for (let i = 0; i < 4; i++) { const a = origin(q), path = G.world.roadPath(a.x, a.z, q.x, q.z, 120); if (!path || path.length < 12) continue; const n = K.trucks, g = group('convoy', trim(path, 780), crew('convoy', n * 2 + 1 + (level > 1)), { goal: q, how: !pitch ? 'grow' : q.camp ? 'retake' : 'found', n, trucks: null }); if (g.len < 160 || distP(g.x, g.z) < 140) { groups.pop(); continue; } emit('convoy:go', { how: g.how, level: q.level, x: q.x, z: q.z, seen: spotted(q.x, q.z) || G.research.done?.has('listening') }); return true; } return false;
  }
  function drive(g, dt) {
    if (g.sq) { g.men = left(g).map(e => e.man); if (g.men.length) { let cx = 0, cz = 0; const M = left(g); for (const e of M) { cx += e.pos.x; cz += e.pos.z; } g.cx = cx / M.length; g.cz = cz / M.length; } }
    const X = G.convoys, p = point(g, g.s), x = p.x, z = p.z; g.x = x; g.z = z; g.a = atan2(p.uz, p.ux); const d = distP(x, z);
    if (!g.trucks && d < 270) g.trucks = Array.from({ length: g.n }, (_, i) => { const q = point(g, g.s - i * 11, {}); return X.make(q.x, q.z, -atan2(q.uz, q.ux)); }); else if (g.trucks && d > 330 && g.state === 'go') { for (const t of g.trucks) X.drop(t); g.trucks = null; }
    const T = g.trucks ?? [], hurt = T.some(t => t.hp < (t.was ?? t.max)); for (const t of T) t.was = t.hp;
    if (T.length && T.every(t => t.st === 'burnt')) { if (!g.paid) { spoils(g, 'burnt'); if (!g.sq && d < C.near) guardIt(g, x, z); } }
    if (g.paid) { if (!g.sq || !g.men.length) { drop(g); return; } g.farT = distP(g.cx, g.cz) > 150 ? g.farT + dt : 0; if (g.farT > 10) end(g); return; }
    if (g.state === 'go') {
      if (d < C.near + 40) nav().prepare(x, z, 45); const eyes = d < 46 && players().some(q => hypot(q.pos.x - x, q.pos.z - z) < 46 && nav().sees(q.pos.x, q.pos.y + 1.5, q.pos.z, x, G.world.heightAt(x, z) + 2, z)); if (hurt || eyes) { if (guardIt(g, x, z)) { g.state = 'halt'; g.quietT = 0; for (const t of T) if (t.st === 'go') t.st = 'halt'; emit('convoy:halt', { x, z }); say('c_truck', .5); return; } }
      const stop = g.how !== 'grow' && g.len - g.s < 46 && beside(g.goal.x, g.goal.z, g.goal.r + 18); if (stop) { nav().prepare(g.goal.x, g.goal.z, 55); if (!g.sq && !show(g, x, z, p.ux, p.uz)) return; g.state = 'strike'; g.sq.target = stop; loose(g.sq, 'raid'); warn(g, stop); for (const t of T) t.st = 'halt'; return; }
      g.s += g.v * dt; T.forEach((t, i) => { const q = point(g, g.s - i * 11, {}); X.put(t, q.x, q.z, -atan2(q.uz, q.ux)); }); if (g.s >= g.len - 3) deliver(g); return;
    }
    if (g.state === 'strike') { strike(g); return; }
    if (!g.men.length) { if (!g.open) { g.open = true; emit('convoy:open', { x: T[0]?.x ?? x, z: T[0]?.z ?? z }); } for (const t of T) if (t.st === 'halt' && distP(t.x, t.z) < 5.2) { spoils(g, 'taken'); return; } if (distP(x, z) > 220) end(g); return; }
    g.quietT = g.sq && !left(g).some(e => e.sees || now() - e.contact < 16) && d > 70 ? g.quietT + dt : 0; if (g.quietT > 4) { hide(g); g.state = 'go'; for (const t of T) if (t.st === 'halt') t.st = 'go'; }
  }
  function guardIt(g, x, z) { if (g.sq) return true; if (!show(g, x, z)) return false; const sq = g.sq; sq.home = { x, z, r: 26 }; sq.alert = true; sq.alertT = now(); for (const e of sq.members) { e.duty = 'guard'; e.alertT = now() + .2 + rnd() * .5; const p = players().sort((a, b) => hypot(a.pos.x - x, a.pos.z - z) - hypot(b.pos.x - x, b.pos.z - z))[0]; if (p) { e.tp = p; e.contact = now(); e.lx = p.pos.x; e.lz = p.pos.z; } } Q().bark(sq.members[0], 'spotted'); return true; }
  function spoils(g, how) {
    g.paid = true; file += C.file.convoy; const T = C.truck, k = how === 'taken' ? 1 : .5, loot = {}, base = T.loot(max(1, level + 1)); for (const i in base) loot[i] = round(base[i] * k * (g.n > 1 ? 1.6 : 1)); if (how === 'taken') loot.intel = round(T.intel * (G.mods.intel ?? 1)); G.packs.award(loot, g.trucks?.[0] ?? g);
    for (const t of g.trucks ?? []) { if (t.st !== 'burnt') t.st = 'taken'; t.left = 70; } S.convoys = (S.convoys | 0) + 1; const x = g.trucks?.[0]?.x ?? g.x, z = g.trucks?.[0]?.z ?? g.z; emit('convoy:down', { how, loot, x, z, goal: g.how, level: g.goal.level }); say('c_took', 2);
  }
  function deliver(g) {
    const q = g.goal, gone = Q().cleared.has(q.id), how = g.how === 'grow' && gone ? 'retake' : g.how, lv = how === 'grow' ? min(5, q.level + 1) : 1, busy = Q().camps?.get(q.id); drop(g); for (const t of g.trucks ?? []) { t.st = 'halt'; t.left = 14; }
    if (how !== 'grow' && distP(q.x, q.z) < 60) { if (g.sq) loose(g.sq, 'hunt'); since.set(q.id, S.time); return; } // nobody pitches a tent while you are standing there
    if (busy && !g.sq) { g.sq = null; if (show(g, g.x, g.z)) { loose(g.sq, 'hunt'); g.kind = 'backup'; g.state = 'fight'; g.trucks = null; groups.push(g); } } else if (g.sq) hide(g);
    emit('camp:supplied', { id: q.id, level: lv, how, x: q.x, z: q.z }); say(how === 'grow' ? 'c_grow' : how === 'retake' ? 'c_back' : 'c_found', 2);
  }

  // ---- calling for help --------------------------------------------------------------------------------------------------------
  function calls() {
    for (const s of Q().squads) {
      if (!s.home || s.free || !s.alert || !s.members.length || (s.called ?? 0) >= (level > 2 ? 2 : 1) || now() < helpT) continue; const c = s.caller;
      if (c) { if (c.dead) { s.caller = null; s.callT = now() + C.again; } else if (!c.calling) { s.caller = null; s.callT = now() + C.again * .5; } else if (now() >= c.calling) { c.calling = 0; s.caller = null; s.called = (s.called ?? 0) + 1; help(s, c.tp ?? players()[0]); } continue; }
      if (now() < (s.callT ??= now() + C.react)) continue; const M = s.members.filter(e => !e.dead && e.td < 120 && e.soldier); if (!M.length || !s.members.some(e => now() - e.contact < 8)) continue; const m = M.sort((a, b) => (a.sees ? 1 : 0) - (b.sees ? 1 : 0) || b.td - a.td)[0]; m.calling = now() + C.call; s.caller = m; emit('enemy:call', { enemy: m, id: m.id, time: C.call }); Q().bark(m, 'call'); say('c_call', .5);
    }
  }
  function arrive(p, from, r = [72, 95]) { // out of sight, on the side they come from
    const a0 = from ? atan2(from.x - p.pos.x, from.z - p.pos.z) : rnd() * 6.28, f = { x: 0, z: 0 }; let best = null; for (let i = 0; i < 12; i++) { const a = a0 + (i % 2 ? 1 : -1) * (i >> 1) * .28 + (rnd() - .5) * .2, d = r[0] + rnd() * (r[1] - r[0]), x = p.pos.x + sin(a) * d, z = p.pos.z + cos(a) * d; if (hypot(x, z) < 40 || !nav().free(x, z, f, 5)) continue; const y = G.world.heightAt(f.x, f.z); if (nav().sees(p.pos.x, p.pos.y + 1.6, p.pos.z, f.x, y + 1.5, f.z)) { best ??= { x: f.x, z: f.z }; continue; } return { x: f.x, z: f.z }; } return best;
  }
  function send(kind, n, p, from, wait) { groups.push({ id: ++uid, kind, men: crew(kind, n), sq: null, state: 'due', at: S.time + wait, p, from, tries: 0 }); }
  function help(s, p) {
    if (!p) return; const src = standing(p.pos.x, p.pos.z, 620, s.home.id)[0], n = L().backup, wait = src ? clamp(hypot(src.x - p.pos.x, src.z - p.pos.z) / 9, 14, 34) : 30; helpT = now() + C.quiet; file += C.file.call; send('backup', n, p, src ?? G.world.gates?.[0], wait);
    emit('enemy:backup', { time: Math.round(wait), n, x: src?.x ?? 0, z: src?.z ?? 0 });
  }
  function due(g) { // on their way by truck: they get out when it is time
    if (S.time < g.at) { if (g.at - S.time < 4 && g.p?.alive) nav().prepare(g.p.pos.x, g.p.pos.z, 105); return; } const p = g.p?.alive ? g.p : players()[0]; if (!p || g.tries > 40 || hypot(p.pos.x - core().x, p.pos.z - core().z) < 45 && g.kind === 'hunt') { groups.splice(groups.indexOf(g), 1); return; }
    g.tries++; const at = arrive(p, g.from); if (!at || !show(g, at.x, at.z)) return; g.state = 'fight'; g.path = [[at.x, at.z], [at.x + .1, at.z]]; g.at = [0, .1]; g.len = .1; g.s = 0; g.dir = 1; loose(g.sq, 'hunt'); for (const e of g.sq.members) { e.tp = p; e.contact = now(); e.lx = p.pos.x; e.lz = p.pos.z; }
  }

  // ---- how seriously they take you ------------------------------------------------------------------------------------------------
  const F = C.file, thick = () => (file + (100 - (G.story?.regime?.stability ?? 100)) + F.camp * (S.camps | 0) + F.wave * (S.wave | 0) + F.stage * (G.finale?.stage ?? 0) + F.regime * ((G.story?.regime?.n ?? 1) - 1)) * (G.mods.fileSlow ?? 1);
  function judge() { const h = thick(); let n = level; while (n < C.levels.length - 1 && h >= C.levels[n + 1].at) n++; if (n === level) return; level = n; emit('command:level', { level, name: L().name }); for (const k of known) k.at = max(k.at, S.time + 30); }
  G.bus.on('win', () => { if (G.auth === false) return; level = 0; for (const g of [...groups]) end(g); known = []; });
  G.bus.on('camp:clear', ({ id }) => { if (id) since.set(id, S.time); });
  G.bus.on('enemy:kill', ({ src, weapon }) => { const k = weapon === 'mine' || weapon === 'razor' ? 'mine' : src === 'player' ? 'player' : 'turret'; by[k] += 1; }); G.bus.on('wave:clear', () => { for (const k in by) by[k] *= .6; });
  function weakest(gates) { const c = core(), score = g => { const a = atan2(g.x - c.x, g.z - c.z); let s = 0; for (const k of GUNS) for (const e of G.factory.byType(k)) { const d = hypot(e.cx - g.x, e.cz - g.z), q = abs(wrap(atan2(e.cx - c.x, e.cz - c.z) - a)); s += (q < .8 ? 1 : q < 1.4 ? .35 : 0) * (d < 90 ? 1 : .6); } for (const k of ['mine', 'razor', 'wall', 'bastion']) for (const e of G.factory.byType(k)) if (abs(wrap(atan2(e.cx - c.x, e.cz - c.z) - a)) < .7) s += .03; return s; }; return [...gates].map(g => [score(g) + rnd() * .6, g]).sort((a, b) => a[0] - b[0]).map(q => q[1]); }
  // What moves is only on the map if something tells you: the listening post near home, a radio tower in reach, or your own eyes.
  const spotted = (x, z) => home({ x, z }) < 700 && !!G.research.done?.has('listening') || !!G.radio?.nodes?.some(n => hypot(n.x - x, n.z - z) < n.r) || distP(x, z) < 95;
  const movers = () => groups.filter(g => g.path && g.kind !== 'backup' && !g.paid && spotted(g.x, g.z)).map(g => ({ id: g.id, kind: g.kind, x: g.x, z: g.z, a: g.a ?? 0, halt: g.state === 'halt' }));

  function survey() { // every couple of seconds: who can hear us, and what stands alone
    hear += (C.hear(max(0, G.factory.signature ?? 0)) - hear) * .25; fed = posts(hear).filter(q => q.camp && !clear(q)); lone = outliers(); file += (F.minute + F.noise * (G.factory.signature ?? 0) / 1000) * 2 / 60; for (const k of [...known]) if (!best(k)) known.splice(known.indexOf(k), 1);
  }
  function think(dt) {
    if ((slow -= dt) <= 0) { slow = 2; survey(); } judge(); const K = L(); for (const g of [...groups]) g.state === 'due' ? due(g) : walk(g, dt); calls(); const calm = S.phase === 'build' && S.timer > 30;
    if ((patrolT -= dt) <= 0) { patrolT = 7; if (groups.filter(g => g.kind === 'patrol').length < K.patrols) patrol(); }
    if ((convoyT -= dt) <= 0) convoyT = S.wave < 1 ? 20 : groups.filter(g => g.kind === 'convoy').length < 3 && sendConvoy() ? K.convoy * (G.mods.convoyGap ?? 1) * gap() * (.8 + rnd() * .4) : 15;
    if (K.raid && calm && (raidT -= dt) <= 0) { raidT = 5; const k = known.find(k => S.time > k.at); if (k && groups.filter(g => g.kind === 'raid').length < (level > 2 ? 2 : 1) && visit(k)) raidT = 45; }
    if (K.hunt && !(G.palace?.stage > 1)) { const p = players().find(q => home(q.pos) > 95); away = p ? away + dt : max(0, away - dt * 2); huntT -= dt; if (p && away > 25 && huntT <= 0 && !groups.some(g => g.kind === 'hunt' || g.kind === 'backup')) { huntT = K.hunt * gap(); send('hunt', 4, p, null, 12); emit('hunt:warn', {}); say('c_hunt'); } }
  }
  function patrol() { // camp to camp, towards the noise, or out past something of yours
    const c = core(), all = standing(c.x, c.z, 720); if (all.length < 2) return; for (let i = 0; i < 6; i++) { const a = all[rnd() * min(all.length, 8) | 0], e = lone.length && rnd() < .5 ? lone[rnd() * lone.length | 0] : null, b = e ? { x: e.cx, z: e.cz } : rnd() < .35 ? null : all[rnd() * min(all.length, 8) | 0]; if (a === b) continue; let path = e ? nearest(e.cx, e.cz) : b ? G.world.roadPath(a.x, a.z, b.x, b.z, 120) : G.world.roadPath(a.x, a.z, c.x, c.z, 120); if (e && path) { const k = path.findIndex(p => hypot(p[0] - e.cx, p[1] - e.cz) < 34); if (k > 0) path = path.slice(0, k); } if (!path || path.length < 8) continue; const g = group('patrol', path, crew('patrol', L().size)); g.s = rnd() * g.len * (e ? .4 : 1); if (distP(point(g, g.s).x, out.z) < C.near + 30) { groups.pop(); continue; } return; }
  }

  // Shells on a group that nobody is near to see: fewer of them turn up.
  function blast(x, z, r) { for (const g of [...groups]) { if (g.sq || !g.path || g.state === 'due' || g.trucks || hypot(g.x - x, g.z - z) > r + 4) continue; g.men.splice(0, rnd() < .6 ? 2 : 1); if (!g.men.length && g.kind !== 'convoy') drop(g); } }
  const M = {
    blast, get level() { return shadow?.l ?? level; }, set level(v) { level = clamp(v | 0, 0, C.levels.length - 1); }, get name() { return C.levels[M.level].name; }, get file() { return thick(); }, set file(v) { file += v - thick(); }, get groups() { return groups; }, get known() { return shadow?.k ?? known; }, get movers() { return shadow?.m ?? movers(); }, get hear() { return shadow?.n ?? hear; }, get feeding() { return shadow?.c ?? fed.length; },
    get thick() { if (shadow) return shadow.f; const a = L().at, b = C.levels[level + 1]?.at; return b ? clamp((thick() - a) / (b - a), 0, 1) : 1; }, weakest, sendConvoy, patrol, send, help, point, tell, visit, hears: q => home(q) < M.hear,
    get muster() { let n = 0; for (const q of fed) n += q.level; return C.muster.base + min(C.muster.most, n * C.muster.each); }, get strongest() { return [...fed].sort((a, b) => b.level - a.level || home(a) - home(b))[0] ?? null; },
    get lessons() { return shadow?.w ?? Object.keys(M.advice().w); },
    advice() { const n = by.player + by.turret + by.mine, w = {}; let why = '', bars = 0; for (const k of ['wall', 'bastion', 'sandbag', 'razor']) bars += G.factory.byType(k).length; if (S.wave < 3 || n < 8) return { w, why }; const share = by.turret / n; if (bars > 45) { w.breach = 3; why = 'breach'; } if (share > .55) { w.siege = 2.6; w.overwatch = 2.6; } if (by.player / n > .6) { w.gunline = 2; w.rush = 2; } return { w, bars, guns: share }; },
    pack: () => ({ l: level, f: round(M.thick * 100) / 100, n: round(hear), c: fed.length, k: known.map(k => ({ x: round(k.x), z: round(k.z), type: k.type })), m: movers().map(g => ({ ...g, x: round(g.x), z: round(g.z), a: round(g.a * 100) / 100 })), t: G.convoys.pack(), w: M.lessons }), sync(d) { shadow = d; G.convoys.sync(d?.t); },
    serialize: () => ({ level, file: round(file * 10) / 10, told, known: known.map(k => ({ ...k, at: round(k.at - S.time) })) }), load(d) { if (!d) return; level = clamp(d.level | 0, 0, C.levels.length - 1); file = +d.file || 0; told = { ...d.told }; known = (d.known ?? []).map(k => ({ ...k, at: k.at + S.time })); },
    reset() { level = file = 0; groups = []; known = []; since = new Map(); shadow = null; fed = []; lone = []; hear = 150; t = slow = helpT = away = 0; raidT = 60; huntT = 90; patrolT = 5; convoyT = 40; told = {}; by = { player: 0, turret: 0, mine: 0 }; G.convoys?.reset(); },
    update(dt) { if (dt <= 0 || S.mode !== 'play' || G.auth === false || G.enemies.ready === false) return; t += dt; if (t < .25) return; const d = t; t = 0; if (!G.finale?.on) think(d); },
  };
  M.reset(); return M;
}
