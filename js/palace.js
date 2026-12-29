// The last battle. The broadcast takes him down to the last few percent and no further: he hears that he has resigned, and disagrees.
// The best he has left go to the capital to stand in front of him, the rest keep coming for the factory. Go there, take the square, go in, go up, and let him sign.
//
//   G.palace.active        true from the end of the broadcast until he has signed. Assaults at home go on meanwhile
//   G.palace.stage  0..4   0 nothing yet, 1 on the way, 2 the square, 3 the doors are open, 4 there is only him
//   G.palace.here          you are out there yourself, with the battle on
//   G.palace.where         {x, z} of the capital, or null in a world without one      G.palace.left   men still in the way
//   G.palace.near          {text} when you stand in front of his desk, for the prompt        G.palace.line   {e, text} what he is saying
//   G.palace.rally(o)      where you come back to when you are hit out there, or null
//   begin()  sign()        serialize()/load()   state()/apply() co-op: the host decides
// Events: palace:go {}   palace:stage {stage, n}   palace:signed {}
import * as THREE from 'three';
import { PALACE } from './propdefs.js';
import { toWorld, toLocal } from './upstairs.js';
const { hypot, min, max, atan2, sin, cos, round, PI } = Math, IDLE = 20, TALK = 12;
// Three lots of the best he has, out of the wings of the house. win = how many take the windows
const LOTS = [
  { men: ['rifleman', 'rifleman', 'rifleman', 'heavy', 'rifleman', 'runner', 'marksman'], cars: [], win: 3 },
  { men: ['rifleman', 'rifleman', 'rifleman', 'runner', 'runner', 'heavy', 'grenadier', 'rifleman'], cars: ['armcar'], win: 2 },
  { men: ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'heavy', 'heavy', 'sapper', 'runner', 'marksman'], cars: ['tank'], win: 4 },
];
const HALL = ['rifleman', 'rifleman', 'heavy', 'rifleman', 'runner', 'rifleman', 'rifleman', 'heavy', 'rifleman', 'marksman', 'rifleman', 'rifleman'], OFFICE = ['heavy', 'rifleman', 'rifleman'];
const HIM = ['civil:i_fleece', 'civil:i_woman', 'civil:i_jacket', 'civil:i_open', 'civil:i_fleece'];
const SAYS = {
  come: ['You could have telephoned.', 'You are smaller than on the posters.', 'I heard about it on the radio. My own radio.'],
  wait: ['I was going to resign. It was in the diary, for after I was dead.', 'The carpet is imported. Please.', 'The portrait stays. I paid for the portrait. In a sense.', 'There is a form for this. I designed it. There is no box for it.', 'Nobody has ever come in through that door without an appointment.', 'Did they really applaud?'],
};

export function createPalace(G) {
  const S = G.state, C = G.cfg.FINALE, ball = new THREE.Sphere(), b = new THREE.Vector3(), out = { x: 0, z: 0 }; let on = false, stage = 0, lot = 0, mine = [], guard = [], t = 0, away = 0, slow = 0, left = 0, house = null, him = null, line = null, saidAt = 0, saidN = 0, near = null, shut = 0;
  const auth = () => G.auth !== false, E = () => G.enemies, now = () => G.time.now, where = () => G.world.capital, alive = L => L.filter(e => !e.dead);
  // The house in the terms upstairs.js uses. Known once that ground has been made, which needs somebody within a few hundred metres.
  function find() { const p = G.world.seat?.(); return house = p ? (G.world.houses(p.x, p.z, 4, []).find(h => h.palace) ?? null) : null; } // the same object they get, so that being in it means the same to both
  const at = (x, z) => toWorld(house, x, z), square = () => { const g = where(); return g?.sq ?? g; }, near_ = (x, z) => min(1e9, ...G.players.list.filter(p => p.alive).map(p => hypot(p.pos.x - x, p.pos.z - z))), crew = () => max(1, G.players.list.length), hard = () => (G.cfg.DIFFS[S.diff]?.budget ?? 1) * (1 + .15 * max(0, (G.story?.regime?.n ?? 1) - 1));
  const inHouse = p => { if (!house || !p.alive) return 0; const [x, z] = toLocal(house, p.pos.x, p.pos.z), y = p.pos.y - house.y; return Math.abs(x) < 9 && Math.abs(z) < 10.8 && y > 1.8 ? y < 7.4 ? 1 : x > 1.75 ? 3 : 2 : 0; };

  const team = mind => Object.assign(E().squad('assault', mind), { apart: true }); // no part of whatever is going on at your gate: not counted with it, not sent to it
  function go(n) { stage = n; t = 0; if (n >= 3) G.world.doors(true); G.bus.emit('palace:stage', { stage: n, n: lot }); }
  function squads(men, mind, spots) { // four or five to a squad, each squad out of its own door
    const k = min(1.9, (1 + .45 * (crew() - 1)) * hard()), L = [...men]; for (let i = 0; L.length < round(men.length * k); i++) L.push(men[i % men.length]); let sq = null; L.forEach((type, i) => { if (i % 5 === 0) sq = team(mind); const [x, z] = spots[(i / 5 | 0) % spots.length], [X, Z] = at(x + (i % 5) * .9 - 1.8, z + (i % 2) * 1.4); if (!E().nav.free(X, Z, out)) return; const e = E().spawn(type, out.x, out.z, { rise: false, squad: sq, irregular: false, elite: i % 4 === 1, yaw: atan2(-house.C, house.S) }); if (e) { e.palace = 1; e.contact = now(); mine.push(e); } });
  }
  function send() {
    const L = LOTS[lot++], g = square(); E().nav.prepare(g.x, g.z, 60); const side = G.players.list.find(p => p.alive && hypot(p.pos.x - g.x, p.pos.z - g.z) < 90), [, z0] = side ? toLocal(house, side.pos.x, side.pos.z) : [0, 0], far = z0 > 0 ? -1 : 1; // the first door is the one you are not looking at
    squads(L.men, 'hunt', [[17, 30 * far], [17, -30 * far], [15.5, 41 * far]]); L.cars.forEach((type, i) => { const [x, z] = at(19, (40 - i * 8) * far), q = Object.assign(team('hunt'), { free: true }), e = E().nav.free(x, z, out, 8) && E().spawn(type, out.x, out.z, { rise: false, squad: q, irregular: false, yaw: atan2(-house.C, house.S) }); if (e) { e.palace = 1; mine.push(e); } });
    const sq = team('hunt'), W = PALACE.windows.filter((w, i) => !mine.some(e => !e.dead && e.up?.post === i)); W.slice(0, L.win).forEach((w, i) => { const e = E().upstairs.post(house, w, i % 3 === 2 ? 'marksman' : 'rifleman', sq); if (e) { e.up.post = PALACE.windows.indexOf(w); e.palace = 1; mine.push(e); } }); G.bus.emit('palace:stage', { stage: 2, n: lot });
  }
  function inside() { const put = (L, types, sq, hunt) => L.map((w, i) => { const e = E().upstairs.post(house, w, types[i % types.length], sq, { elite: i % 3 === 0, hunt: hunt && i % 3 === 1 }); if (e) e.palace = 1; return e; }).filter(Boolean); mine = alive(mine); mine.push(...put(crew() > 1 ? PALACE.hall : PALACE.hall.filter((w, i) => ![3, 7, 11].includes(i)), HALL, team('hunt'), true)); guard = put(PALACE.office, OFFICE, team('hunt'), false); mine.push(...guard); }
  function wipe() { for (const e of mine) if (!e.dead) E().squads.remove(e); mine = []; guard = []; }

  function direct(dt) { // the host's part, twice a second
    const g = square(), d = near_(g.x, g.z); left = alive(mine).length; if (!find()) { if (stage > 1) { wipe(); go(1); } return; }
    if (stage === 1) { if (d < 74) { lot = min(lot, LOTS.length - 1); go(2); send(); } return; }
    away = d > 210 ? away + dt : 0; if (away > 14) { away = 0; if (stage === 2) lot = max(0, lot - 1); wipe(); G.world.doors(false); go(1); return; } // everybody has left: it starts again where it was
    if (stage === 2) { if (lot < LOTS.length ? left <= 3 || t > 80 : left <= 0) { if (lot < LOTS.length) { t = 0; send(); } else { go(3); inside(); const [X, Z] = at(9.6, 0); G.fx?.explosion?.(b.set(X, house.y + 4, Z), 3.4, 'charge'); G.audio?.play?.('explosion', { pos: b.clone(), vol: .8 }); } } else if (lot >= LOTS.length && t > 100 && left <= 2) for (const e of alive(mine)) if (!e.up && now() - (e.hurtAt ?? 0) > 20 && near_(e.pos.x, e.pos.z) > 30) E().squads.remove(e); return; }
    if (stage === 3 && !alive(guard).length) go(4);
  }

  // --- the man himself: a picture on every machine, like the people in the streets
  function pose(dt) {
    if (!on || !find() || !E().people || near_(house.x, house.z) > 90) { him = null; line = null; return; } const id = HIM[((G.story?.regime?.n ?? 1) - 1) % HIM.length];
    if (!him) { if (!E().people.kinds.has(id)) { G.folk?.dress?.(); return; } const [x, y, z] = PALACE.him, [X, Z] = at(x, z), yaw = atan2(-(-house.S), -(-house.C)); him = { id: 0, type: 'rifleman', irregular: true, civil: true, def: {}, pos: new THREE.Vector3(X, house.y + y, Z), vel: new THREE.Vector3(), yaw, aimY: yaw, aimP: 0, aim: 0, st: IDLE, stK: 0, sT: 0, rise: 0, crouch: 0, lean: 0, sprint: false, calm: 0, rec: 0, flash: 0, guard: 0, open: 0, look: .31, elite: false, groundY: 0, vis: true, up: { h: house }, late: 0, him: 1 }; const T = E().people; T.dress(him); const k = T.kinds.get(id); him.outfit = k; him.palRow = k.person.row(him, G); him.dim = k.person.dims ?? null; E().rig.newRig(him, E().models.kinds.rifleman); him.size = k.person.scale ?? 1; E().rig.plant(him); }
    const p = G.player, d = p.alive ? hypot(p.pos.x - him.pos.x, p.pos.z - him.pos.z) : 99, here = d < 13 && inHouse(p) === 3; if (here) { const y = atan2(him.pos.x - p.pos.x, him.pos.z - p.pos.z); him.aimY += Math.atan2(sin(y - him.aimY), cos(y - him.aimY)) * min(1, dt * 4); him.yaw += Math.atan2(sin(y - him.yaw), cos(y - him.yaw)) * min(1, dt * 1.5); }
    if (line && now() > line.till) line = null; him.st = line ? TALK : IDLE; him.stK = .4; if (stage >= 3 && here && !line && now() - saidAt > (saidN ? 5.5 : .6)) { const L = saidN ? SAYS.wait : SAYS.come, s = L[saidN ? (saidN - 1) % L.length : (G.story?.regime?.n ?? 1) % L.length]; saidN++; saidAt = now() + 2 + s.length * .055; line = { e: him, text: s, till: saidAt }; }
  }

  const P = {
    get active() { return on; }, get stage() { return stage; }, get left() { return left; }, get here() { const g = square(), p = G.player.pos; return on && stage > 1 && !!g && hypot(p.x - g.x, p.z - g.z) < 210; }, get lots() { return [min(lot, LOTS.length), LOTS.length]; }, get where() { return where(); }, get line() { return line; }, get near() { return near; }, get him() { return him; }, get view() { return house ? new THREE.Vector3(house.x, house.y, house.z) : null; }, get men() { return mine; }, inHouse,
    // Where the way out there ends, for markers: the square, then the door, then his desk
    get goal() { const g = square(); if (!g) return null; if (stage < 3 || !house) return { x: g.x, y: 3, z: g.z }; const q = stage === 3 && inHouse(G.player) < 1 ? [9, 0, PALACE.F1 + 1.4] : stage === 3 && inHouse(G.player) < 2 ? [-6.4, 0, 7.4] : [PALACE.desk[0], PALACE.desk[1], PALACE.F2 + 1.3], [x, z] = at(q[0], q[1]); return { x, y: house.y + q[2], z }; },
    begin() { if (on || !where()) return false; on = true; lot = 0; go(1); G.world.show?.(where().x, where().z, 130); G.bus.emit('palace:go', {}); G.save?.write?.(); return true; },
    // He signs. Any player can hand him the pen.
    sign() { if (!auth()) { G.net.request('palace', {}); return true; } if (!on || stage < 4) return false; G.bus.emit('palace:signed', {}); on = false; stage = 0; lot = 0; wipe(); shut = 40; near = null; G.finale.win(); return true; },
    rally(o) { const g = where(); if (!on || stage < 2 || !g || !find()) return null; for (const x of [108, 98, 88, 80]) { const [X, Z] = at(x, (G.player.id ?? 1) * 1.6 - 3); if (E().nav.free(X, Z, out, 6) && G.world.heightAt(out.x, out.z) < 3) return o.set(out.x, G.world.heightAt(out.x, out.z), out.z); } return null; },
    // It is a kilometre to the nearest locker, so whoever comes back out there finds a few boxes waiting
    refill() { const B = G.cfg.AMMO_PER_BOX, W = G.weapons; for (const kind in B) if (W.owned.some(w => G.cfg.WEAPONS[w].ammo === kind)) { const n = min(kind === 'rockets' ? 2 : 4, Math.floor((W.reserveMax(kind) - (W.reserve[kind] ?? 0)) / B[kind])); if (n > 0) G.supply.give(kind, n); } },
    get text() { return ['', `Take the palace in ${where()?.name ?? 'the capital'}`, 'Take the square', 'Go in and find him', 'Accept the resignation'][stage]; },
    get hint() { return ['', 'The best he has left are there. The rest keep coming for the factory, so fill the autoguns before you go. Bring rockets and ammunition: it is a long way.', lot < LOTS.length ? 'They come out of both wings, and there are rifles at the windows.' : 'That was the last of them outside. Finish it.', 'The doors are open. The office is up the stairs, over the front door.', 'He is behind the desk. He has a pen.'][stage]; },
    paint(people, rig, frustum, lod, dt) { if (!him?.outfit) return; const d2 = G.camera.position.distanceToSquared(him.pos); if (d2 > 70 * 70) return; ball.center.copy(b.set(him.pos.x, him.pos.y + .9, him.pos.z)); ball.radius = 1.5; if (!frustum.intersectsSphere(ball)) return; rig.pose(him, dt); people.put(him, lod(d2)); },
    state: () => ({ on: on ? 1 : 0, stage, lot, left }), apply(d) { if (!d) return; on = !!d.on; stage = d.stage | 0; lot = d.lot | 0; left = d.left | 0; if ((stage >= 3) !== G.world.ajar && (stage >= 3 || !on && near_(where()?.x ?? 0, where()?.z ?? 0) > 60)) G.world.doors(stage >= 3); },
    serialize: () => ({ on: on ? 1 : 0, lot: stage > 2 ? LOTS.length - 1 : max(0, lot - (stage === 2 ? 1 : 0)) }), load(d) { on = !!d?.on && !!where(); stage = on ? 1 : 0; lot = on ? min(LOTS.length - 1, d.lot | 0) : 0; },
    reset() { on = false; stage = lot = left = 0; mine = []; guard = []; house = him = line = near = null; saidN = 0; saidAt = 0; shut = 0; away = 0; if (G.world.ajar) G.world.doors(false); },
    update(dt) {
      if (S.mode !== 'play' || dt <= 0) return; t += dt; if (on && auth() && (slow -= dt) <= 0) { slow = .5; direct(.5); }
      if (!on && shut > 0 && (shut -= dt) <= 0) { if (near_(where()?.x ?? 0, where()?.z ?? 0) < 60) shut = 5; else G.world.doors(false); }
      pose(dt); if (!on) { near = null; saidN = 0; return; } const p = G.player; near = stage === 4 && him && !p.ride && G.view === 'fps' && !G.build.active && inHouse(p) === 3 && hypot(p.pos.x - him.pos.x, p.pos.z - him.pos.z) < 3.4 ? { text: 'Accept the resignation' } : null; if (near && !G.ui.blocking && G.input.pressed('KeyE')) P.sign();
    },
  };
  return P;
}
