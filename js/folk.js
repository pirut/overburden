// The people who live here. In a town that is free they are out in it: on the square, at the stalls, walking home, standing about
// telling each other what they always thought of him. When anybody starts shooting they go indoors and stay there for a while.
// They are only pictures: every player has his own, nothing on the network knows them, and no bullet does.
//
//   G.folk.list    everybody out just now        G.folk.line   {e, text, k}  what somebody near you is saying, for the HUD
//   G.folk.alarm(seconds)   everybody indoors     G.folk.paint(...)   enemies.js draws them with the bodies it draws its own men with
import * as THREE from 'three';
const { hypot, atan2, min, max, abs, round, sin, cos, PI } = Math, wrap = a => atan2(sin(a), cos(a)), IDLE = 20, TALK = 12, CALM = 26;
const LINES = { // what they say to somebody with a rifle who is not from here
  any: ['They took the statue down. My cousin has the head.', 'You are the trade delegation? You are very quiet for a trade delegation.', 'Forty years we queued for bread. Now we queue for coffee. This is progress.', 'My brother says you are an insurance company.', 'He came here once. They painted the grass.', 'If anybody asks, we saw nothing. We are good at it.', 'The radio still says everything is normal. It has a very nice voice.', 'Somebody parked a tank on my cabbages. Was that you?', 'We voted for him nine times last year.', 'My son wants to be an engineer now. Like you, he says. I told him you are not an engineer.', 'The mayor left in the night. He took the bus. All of it.', 'You should eat something.', 'The soldiers paid in vouchers. For a shop he also owned.', 'Is it true, about the embassy?', 'They told us you would be taller.', 'My grandmother threw a pot at them. She would like it back.'],
  lake: ['Fish is back on the menu. It was only ever off it on paper.', 'They kept boats in the boathouse. Nobody here was allowed to have one.'], city: ['The lift in our block works. First time since the opening ceremony.', 'You can see your whole factory from our roof. You should put a curtain up.', 'They are renaming the streets. All of them had the same name.'],
  night: ['It is late. Even the curfew has gone home.', 'You wear those goggles indoors as well?'], back: ['Is it over? Really over?', 'You could warn people.', 'I was not hiding. I was checking the cellar.'],
};
export function createFolk(G) {
  const list = [], b = new THREE.Vector3(), ball = new THREE.Sphere(), doors = [], spots = [], S = G.state; let town = null, look = 0, hush = 0, was = 0, id = 1, saidAt = -9, line = null, told = new Set(), calmed = false; const rnd = Math.random, E = () => G.enemies, now = () => G.time.now, nav = () => G.enemies.nav, phone = matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  const height = (x, z) => nav().height(x, z), most = () => round((town?.c.g.town === 2 ? 22 : town?.c.g.lake ? 13 : 16) * (phone ? .6 : 1) * (G.night?.dark ? .45 : 1));

  // Where there is something to do: in front of the counters, on the square, at the doors.
  let clothes = 0; async function dressUp() { clothes = 1; try { const m = await import('./people.js'); for (let i = 0; await m.loadLocal(G, E().people.register, i); i++) await new Promise(r => setTimeout(r, 60)); clothes = 2; } catch (e) { console.warn('[folk]', String(e?.message ?? e)); setTimeout(() => { clothes = 0; }, 8000); } }
  function settle(t, c) {
    town = { id: t.id, c, x: c.g.sq?.x ?? t.x, z: c.g.sq?.z ?? t.z }; doors.length = spots.length = 0; const o = { x: 0, z: 0 }, N = nav(); N.prepare(town.x, town.z, 70);
    for (const p of c.props) {
      const C = Math.cos(p.rot), Q = -Math.sin(p.rot), at = (d, s) => [p.x + C * d - Q * s, p.z + Q * d + C * s], far = hypot(p.x - town.x, p.z - town.z); if (far > 78) continue;
      if (/^(house|cottage|block)_/.test(p.k)) { const hw = /^block_c/.test(p.k) ? 6.1 : /^block/.test(p.k) ? 5.4 : /open/.test(p.k) ? 3.9 : 4.4, [x, z] = at(hw + .9, 0); if (!N.blocked(x, z)) doors.push({ x, z, a: atan2(-C, -Q), far }); }
      else if (/^(stall|kiosk)/.test(p.k)) for (const [d, s] of [[1.6, .55], [1.75, -.75]]) { const [x, z] = at(d, s); spots.push({ x, z, a: atan2(x - p.x, z - p.z), kind: 'shop' }); }
      else if (/^cafe/.test(p.k)) for (let i = 0; i < 3; i++) { const t = i * 2.1 + p.rot; spots.push({ x: p.x + cos(t) * 1.5, z: p.z + sin(t) * 1.5, a: atan2(cos(t), sin(t)), kind: 'shop' }); }
      else if (p.k === 'bench') { const [x, z] = at(.95, .5); spots.push({ x, z, a: atan2(-C, -Q) + .6, kind: 'rest' }); }
    }
    const n = c.g.town === 2 ? 7 : 4; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(), r = 5 + rnd() * 8; if (!N.free(town.x + cos(a) * r, town.z + sin(a) * r, o, 5)) continue; const x = o.x, z = o.z, t = rnd() * 6.283; for (const [k, m] of [[0, .62], [2.3, .62], [4.2, .7]]) spots.push({ x: x + cos(t + k) * m, z: z + sin(t + k) * m, a: atan2(cos(t + k), sin(t + k)), kind: 'chat' }); }
    for (const q of spots) q.who = null;
  }
  function leave() { for (const e of list) e.gone = true; list.length = 0; town = null; line = null; }
  function born() { // out of a door somewhere, or already on a corner when nobody was here to see it
    const P = E().people, D = doors[rnd() * doors.length | 0]; if (!D || !P.all.length) return null; const e = { id: id++, type: rnd() < .5 ? 'rifleman' : 'runner', irregular: true, civil: true, def: {}, pos: new THREE.Vector3(D.x, height(D.x, D.z), D.z), vel: new THREE.Vector3(), yaw: D.a + PI, aimY: 0, aimP: 0, aim: 0, st: IDLE, stK: 0, sT: 0, rise: 0, crouch: 0, lean: 0, sprint: false, calm: 0, rec: 0, flash: 0, guard: 0, open: 0, look: rnd(), elite: false, groundY: 0, vis: true, up: null, late: 0, skip: list.length % 6, mode: 'in', t: 0, path: null, i: 0, spot: null, home: D, pace: 1.15 + rnd() * .4, stuck: 0 };
    e.aimY = e.yaw; P.dress(e); E().rig.newRig(e, E().models.kinds[e.type]); e.size = e.outfit?.person.scale ?? 1; E().rig.plant(e); list.push(e); return e;
  }
  const drop = e => { if (e.spot?.who === e) e.spot.who = null; e.spot = null; };
  function go(e, x, z, then) { const r = nav().route(e.pos.x, e.pos.z, x, z, 2600); if (r === undefined) return false; if (!r) { e.t = now() + 3 + rnd() * 4; return true; } e.path = r; e.i = 0; e.mode = 'walk'; e.then = then; e.stuck = 0; return true; }
  function plan(e) { // what next?
    drop(e); const free = spots.filter(q => !q.who), want = rnd(), dark = G.night?.dark; if (!free.length || want < (dark ? .5 : .24)) { const d = doors[rnd() * doors.length | 0]; if (go(e, d.x, d.z, 'in')) e.home = d; return; }
    const chat = want < .7 ? free.filter(q => q.kind === 'chat' && spots.some(o => o.who && o.kind === 'chat' && hypot(o.x - q.x, o.z - q.z) < 1.5)) : [], q = (chat.length ? chat : free)[rnd() * (chat.length || free.length) | 0]; if (go(e, q.x, q.z, 'stay')) { e.spot = q; q.who = e; }
  }
  function flee(e) { if (e.mode === 'in') { e.t = max(e.t, now() + 4 + rnd() * 6); return; } if (e.run) return; e.run = true; drop(e); let best = null, bd = 1e9; for (const d of doors) { const l = hypot(d.x - e.pos.x, d.z - e.pos.z) * (.8 + rnd() * .4); if (l < bd) { bd = l; best = d; } } if (!best) return; e.home = best; const r = nav().route(e.pos.x, e.pos.z, best.x, best.z, 1300); e.path = r || [best.x, best.z]; e.i = 0; e.mode = 'walk'; e.then = 'in'; e.stuck = 0; }

  function live(e, dt) {
    const p = G.player, near = p.alive ? hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) : 99, scared = hush > now(); let wx = 0, wz = 0, face = null; e.sprint = false;
    if (scared && !e.run) flee(e); else if (!scared && e.run && e.mode !== 'walk') e.run = false;
    if (e.mode === 'in') { e.vel.set(0, 0, 0); if (now() > e.t && !scared && list.indexOf(e) < most()) { if (list.some(o => o !== e && o.mode !== 'in' && hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 1.3)) { e.t = now() + 1.5; return; } e.mode = 'stay'; e.t = 0; e.run = false; e.yaw = e.aimY = e.home.a + PI; } return; }
    if (e.mode === 'stay') { if (e.spot) face = e.spot.a; if (now() > e.t) plan(e); const talk = e.spot && (e.spot.kind === 'shop' || spots.some(o => o !== e.spot && o.who?.mode === 'stay' && hypot(o.x - e.spot.x, o.z - e.spot.z) < 1.6)); e.st = talk && (now() * .23 + e.look * 9) % 1 < .62 ? TALK : IDLE; e.stK = .4; }
    if (e.mode === 'walk') {
      const x = e.path[e.i], z = e.path[e.i + 1], dx = x - e.pos.x, dz = z - e.pos.z, l = hypot(dx, dz), v = e.run ? 4.7 : e.pace; e.st = IDLE;
      if (l < (e.i < e.path.length - 2 ? .5 : .16)) { e.i += 2; if (e.i >= e.path.length) { e.path = null; e.mode = e.then; e.t = now() + (e.then === 'in' ? 9 + rnd() * 26 : 26 + rnd() * 50); } } else { const k = min(1, l * 1.6 + .25) * v / l; wx = dx * k; wz = dz * k; e.sprint = e.run; face = atan2(-dx, -dz); }
      if (near < 1.1 && !e.run) { const ax = e.pos.x - p.pos.x, az = e.pos.z - p.pos.z, q = 1.6 / (near || 1); wx += ax * q - az * q * .5; wz += az * q + ax * q * .5; } if (hypot(e.vel.x, e.vel.z) < .25 && l > .5 && (e.stuck += dt) > 2.5) { e.path = null; e.mode = 'stay'; e.t = 0; drop(e); if (e.run) { e.mode = 'in'; e.t = now() + 8; } }
    }
    const k = min(1, dt * 8); e.vel.x += (wx - e.vel.x) * k; e.vel.z += (wz - e.vel.z) * k; e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt; for (const o of list) if (o !== e && o.mode !== 'in') { const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d2 = dx * dx + dz * dz; if (d2 <= 1e-5) e.pos.x += e.id > o.id ? .02 : -.02; else if (d2 < .3) { const q = (.55 - Math.sqrt(d2)) * dt * 1.5 / Math.sqrt(d2); e.pos.x += dx * q; e.pos.z += dz * q; } }
    if (e.vel.x || e.vel.z) { nav().slide(e.pos, .24); const g = height(e.pos.x, e.pos.z); e.pos.y += (g - e.pos.y) * min(1, dt * 12); }
    if (face !== null) e.yaw = wrap(e.yaw + max(-dt * 4.5, min(dt * 4.5, wrap(face - e.yaw)))); const lookAt = near < 5.5 && !e.run ? atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) : e.yaw, off = max(-1.1, min(1.1, wrap(lookAt - e.yaw))); e.aimY = wrap(e.aimY + wrap(e.yaw + off - e.aimY) * min(1, dt * 5));
  }
  function speak() { // one of them says something to you when you stand close enough to hear it
    if (line) { if (now() > line.till || line.e.gone || line.e.run || line.e.mode === 'in') line = null; return; } const p = G.player; if (!p.alive || p.ride || hush > now() || now() - saidAt < 11 || G.view !== 'fps') return;
    const e = list.find(e => e.mode !== 'in' && !e.run && hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 3.1 && now() - (e.said ?? -99) > 45); if (!e) return; const pool = calmed ? LINES.back : [...LINES.any, ...(town.c.g.lake ? LINES.lake : []), ...(town.c.g.town === 2 ? LINES.city : []), ...(G.night?.dark ? LINES.night : [])], L = pool.filter(t => !told.has(t)); if (!L.length) { for (const t of pool) told.delete(t); return; }
    const text = L[rnd() * L.length | 0]; told.add(text); calmed = false; saidAt = now(); e.said = now(); line = { e, text, till: now() + 2.2 + text.length * .055 };
  }
  const near = (x, z, r) => town && hypot(town.x - x, town.z - z) < r; const alarm = s => { hush = max(hush, now() + s); was = now(); };
  G.bus.on('shot', d => { if (town && near(G.player.pos.x, G.player.pos.z, 95) && (d.loud ?? 60) > 22) alarm(CALM); }); G.bus.on('explosion', ({ pos }) => { if (pos && near(pos.x, pos.z, 95)) alarm(CALM); }); G.bus.on('arty:warn', ({ x, z }) => { if (near(x, z, 90)) alarm(CALM); });
  return {
    dress() { if (!clothes) dressUp(); }, list, get line() { return line; }, get town() { return town; }, get scared() { return hush > now(); }, spots, doors, alarm, reset() { leave(); hush = 0; saidAt = -9; told.clear(); calmed = false; },
    paint(people, rig, frustum, lod, dt) { if (!town) return; const cam = G.camera.position; for (const e of list) { if (e.mode === 'in' || !e.outfit) continue; ball.center.copy(b.set(e.pos.x, e.pos.y + .9, e.pos.z)); ball.radius = 1.5; const d2 = cam.distanceToSquared(e.pos); if (d2 > 120 * 120) continue; e.vis = frustum.intersectsSphere(ball); e.late += dt; e.skip = (e.skip + 1) % 6; if (e.vis || d2 < 400 ? d2 < 900 || e.skip % 2 === 0 : e.skip === 0) { rig.pose(e, e.late); e.late = 0; } if (e.vis || d2 < 500) people.put(e, lod(d2)); } },
    update(dt) {
      if (S.mode !== 'play' || dt <= 0) { if (S.mode === 'menu' && town) leave(); return; }
      if ((look -= dt) < 0) {
        look = .7; const p = G.player.pos; let t = null; for (const q of G.towns.free?.values() ?? []) if (hypot(q.x - p.x, q.z - p.z) < 125) t = q; if (town && town.id !== t?.id) leave(); if (t && !clothes && E().ready) dressUp(); if (t && !town && clothes === 2 && E().ready && nav().has(t.x, t.z)) { const c = G.world.townAt(t.x, t.z); if (c) settle(t, c); } else if (t && !town) nav().prepare(t.x, t.z, 60);
        if (town) { for (const e of E().list) if (!e.dead && near(e.pos.x, e.pos.z, 85)) { alarm(12); break; } if (hush < now() && was && hush > 0) { calmed = true; was = 0; } const n = most(); while (list.length < n && doors.length) { const e = born(); if (!e) break; e.t = now() + (hypot(town.x - p.x, town.z - p.z) > 70 ? 0 : rnd() * 14); } }
      }
      if (!town) return; for (const e of list) live(e, dt); speak();
    },
  };
}
