// Co-op for up to four. The host simulates; joined players predict their own movement and shots,
// send what they did, and receive the state of everything else.
// Messages: [type, payload]. Everything received is untrusted: types and method names are whitelisted here.
import * as THREE from 'three';
import { peerTransport, tabTransport } from './transport.js';
import { COLORS } from './players.js';

const VERSION = 18, MAX = 4, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', LAG = 110; // ms behind for smooth motion
const r2 = n => Math.round(n * 100) / 100, r3 = n => Math.round(n * 1000) / 1000, vec = v => [r2(v.x), r2(v.y), r2(v.z)], unvec = a => new THREE.Vector3(+a?.[0] || 0, +a?.[1] || 0, +a?.[2] || 0), num = (v, lo, hi) => Math.min(hi, Math.max(lo, +v || 0));
const FLAGS = ['sprint', 'slide', 'crouch', 'ads', 'grounded'];
const FACTORY_CALLS = ['place', 'remove', 'rotate', 'setRecipe', 'insertByHand', 'handCraft', 'cancelCraft', 'repair', 'takeOut', 'gather', 'dig', 'setRule'], NO_ENT = ['place', 'handCraft', 'cancelCraft', 'dig'], SHOW = ['rotate', 'setRecipe', 'insertByHand', 'repair', 'takeOut', 'setRule'];
const RELAY = ['wave:warn', 'wave:start', 'wave:clear', 'phase', 'core:hurt', 'turret:empty', 'power:low', 'camp:clear', 'enemy:grenade', 'objective', 'finale:stage', 'finale:start', 'finale:off', 'palace:go', 'palace:stage', 'palace:signed', 'set:clear', 'win', 'command:level', 'enemy:call', 'enemy:backup', 'raid:warn', 'hunt:warn', 'patrol:saw', 'report', 'convoy:go', 'convoy:halt', 'convoy:open', 'convoy:down', 'camp:supplied', 'veh:ready', 'order:done', 'order:open', 'freight:lost', 'rail:lost', 'rail:in', 'rail:go', 'town:gift', 'enemy:odd', 'air:flak', 'air:lift', 'air:drop', 'arty:order', 'arty:shell', 'arty:warn', 'arty:heard', 'arty:found', 'arty:down', 'arty:catch'];

export function createNet(G) {
  let tp = null, keys = new Map() /* transport key → player id */, clock = 0, tState = 0, tFoes = 0, tWorld = 0, tEnts = 0, tGlobals = 0, tPing = 0, cursor = 0, quiet = false, raw = null, lastResearch = '', nextId = 2; const hurtQ = new Map(), weaponIds = Object.keys(G.cfg.WEAPONS);
  const N = {
    role: 'solo', id: 1, code: '', status: 'off', error: '', peers: [], siteUrl: 'https://overburden.jrbussard.com',
    available: typeof RTCPeerConnection !== 'undefined' && !self.claude && /^https?:$/.test(location.protocol),
    inviteUrl: () => `${location.origin}${location.pathname}#join-${N.code}`,
    get online() { return N.role !== 'solo'; }, voiceLine: () => tp?.voice ?? null, // null between tabs of one browser

    async host(name) {
      N.leave(true); set('connecting'); const kind = pick(); let err;
      for (let i = 0; i < 4; i++) { N.code = Array.from({ length: 5 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join(''); tp = kind(); try { await tp.host(N.code, { open() {}, close: k => drop(k), message: (k, t) => hear(k, t) }); err = null; break; } catch (e) { err = e; tp.close(); if (e.message !== 'taken') break; } }
      if (err) { tp = null; set('error', err.message); throw err; }
      N.role = 'host'; N.id = 1; me(name, 1); N.peers = [{ id: 1, name: G.player.name, color: COLORS[0], ping: 0, host: true, ready: true, pk: pick() === peerTransport ? 'overburden-v1-' + N.code : '' }]; set('lobby'); return N.code;
    },
    async join(code, name) {
      N.leave(true); N.code = String(code).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); set('connecting'); tp = pick()();
      try { await tp.join(N.code, { open() {}, close: () => { if (N.status !== 'off') lost('The host left the match.'); }, message: (k, t) => hear(k, t) }); } catch (e) { tp?.close(); tp = null; set('error', e.message); throw e; }
      N.role = 'client'; G.auth = false; send(0, 'hello', { name: clean(name), v: VERSION }, true);
      return new Promise((ok, no) => { N._welcome = ok; setTimeout(() => N._welcome && (lost('The host did not let you in.'), no(new Error(N.error))), 8000); });
    },
    // Host begins the match for everyone in the lobby. data = a save to continue.
    async start(data, seed) { if (N.role !== 'host') return; await G.deploy(data, null, seed); set('playing'); for (const [k, id] of keys) sendTo(k, 'start', snapshot(id), true); },
    leave(silent) {
      if (tp) { N.role === 'host' ? all('bye', {}, true) : N.role === 'client' && send(0, 'quit', {}, true); const t = tp; tp = null; setTimeout(() => t.close(), 250); }
      unwrap(); keys.clear(); G.players.clearRemote(); N.role = 'solo'; N.id = 1; N.peers = []; N.code = ''; G.auth = true; if (G.player) G.player.id = G.players.localId = 1; lastResearch = ''; hurtQ.clear(); N._welcome = null; if (!silent) set('off');
    },
    ping(pos) { G.bus.emit('ping', { pos: pos.clone(), by: N.id }); if (N.online) up('mark', { p: vec(pos), by: N.id }); },
    // Called by gameplay modules
    hit(id, amount, o = {}) { if (N.role === 'client' && !o.explosive) send(0, 'hit', [id, r2(amount), o.weak ? 1 : 0, o.weapon ?? '', o.point ? vec(o.point) : 0, o.dir ? vec(o.dir) : 0, o.quiet ? 1 : 0], true); },
    hurt(id, amount, from, kind) { if (N.role !== 'host') return; const k = keyOf(id); if (k) sendTo(k, 'hurt', [r2(amount), from ? vec(from) : 0, kind ?? ''], true); },
    tellGunship() { if (hosting()) all('gunship', 0, true); },
    vehicles(rows) { if (N.status !== 'playing' || !rows) return; N.role === 'host' ? all('veh', rows) : send(0, 'veh', rows); }, seat(id, seat, on) { if (N.role === 'client') send(0, 'seat', [id, seat, on ? 1 : 0], true); },
    tellPack(id, d) { const k = keyOf(id); if (k) sendTo(k, 'pack', d, true); }, tellDeny(id, reason) { const k = keyOf(id); if (k) sendTo(k, 'deny', reason, true); },
    tellPlans(rows) { if (N.role === 'host' && N.status === 'playing') all('todo', rows, true); },
    request(what, d) { if (N.role === 'client') send(0, 'req', { what, ...d }, true); },

    update(real) {
      clock += real * 1000; if (!N.online || N.status !== 'playing') return; smooth(real);
      if ((tState -= real) <= 0) { tState = 1 / 15; const mine = packMe(); if (N.role === 'client') send(0, 'p', mine); else { const list = [mine]; for (const p of G.players.list) if (!p.local && p._last) list.push(p._last); all('ps', list); } }
      if ((tPing -= real) <= 0) { tPing = 2; if (N.role === 'host') { const t = Math.round(clock); for (const k of keys.keys()) sendTo(k, 'ping', t); } }
      if (N.role !== 'host' || !keys.size) return;
      if ((tFoes -= real) <= 0) { tFoes = 1 / 12; const pack = G.enemies.pack?.(); if (pack) all('e', Array.from(pack)); }
      if ((tWorld -= real) <= 0) { tWorld = .25; all('s', worldState()); if (hurtQ.size) { all('hp', [...hurtQ].map(([id, hp]) => [id, r2(hp)])); hurtQ.clear(); } }
      if ((tGlobals -= real) <= 0) { tGlobals = .5; all('g', { ...G.factory.packGlobals?.(), arms: G.arms.serialize() }, true); const rs = JSON.stringify(G.research.serialize()); if (rs !== lastResearch) { lastResearch = rs; all('research', JSON.parse(rs), true); } }
      if ((tEnts -= real) <= 0) { tEnts = .12; const list = [...G.factory.entities.values()], n = Math.min(list.length, Math.max(6, Math.ceil(list.length / 30))), out = []; for (let i = 0; i < n; i++) out.push(G.factory.packEnt(list[cursor++ % list.length])); if (out.length) all('f', out, true); }
    },
  };

  const pick = () => new URLSearchParams(location.search).get('net') === 'bc' ? tabTransport : peerTransport;
  const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16) || 'Asset 11';
  const set = (status, error = '') => { N.status = status; N.error = error; G.bus.emit('net:state', { status, error, role: N.role, code: N.code, peers: N.peers }); };
  const me = (name, id) => { Object.assign(G.player, { id, name: clean(name), color: COLORS[(id - 1) % 4] }); G.players.localId = N.id = id; };
  const keyOf = id => { for (const [k, i] of keys) if (i === id) return k; };
  const sendTo = (key, type, d, sure) => tp?.send(key, JSON.stringify([type, d]), sure);
  const hostKey = () => pick() === tabTransport ? 'host' : 'overburden-v1-' + N.code;
  const send = (_, type, d, sure) => sendTo(hostKey(), type, d, sure);
  const all = (type, d, sure, except) => { const text = JSON.stringify([type, d]); for (const k of keys.keys()) if (k !== except) tp?.send(k, text, sure); };
  const up = (type, d, sure = true) => N.role === 'host' ? all(type, d, sure) : send(0, type, d, sure);
  const lost = msg => { const playing = N.status === 'playing'; N.leave(true); set('error', msg); if (playing) { G.ui.toast?.(msg, 'bad'); G.toMenu(); } };
  const drop = key => { const id = keys.get(key); if (id === undefined) return; keys.delete(key); G.vehicles?.drop(id); const p = N.peers.find(q => q.id === id); G.packs.leave(id, p?.name); N.peers = N.peers.filter(q => q.id !== id); G.players.remove(id); all('peers', N.peers, true); G.bus.emit('net:leave', { id, name: p?.name ?? '' }); set(N.status); };

  const packMe = () => { const p = G.player; let f = 0; FLAGS.forEach((k, i) => { if (p.st[k]) f |= 1 << i; }); if (p.alive) f |= 32; if (G.weapons.reloading != null) f |= 64; if (G.build.active) f |= 128; f |= G.voice?.flags ?? 0; if (p.ride && p.seat === 0) f |= 1024; return [N.id, ...vec(p.pos), r3(p.yaw), r3(p.pitch), f, Math.max(0, weaponIds.indexOf(G.weapons.cur)), Math.round(p.hp), p.maxHp, G.state.score, G.state.myKills ?? 0, ...(G.rails.where() ?? [])]; };
  const takeState = s => { if (!Array.isArray(s)) return; const p = G.players.byId(s[0]); if (!p || p.local) return; p._last = s; (p._buf ??= []).push([clock, s]); if (p._buf.length > 12) p._buf.shift(); };
  const a = new THREE.Vector3();
  const smooth = real => { // remote players, slightly in the past
    for (const p of G.players.list) {
      const b = p._buf; if (p.local || !b?.length) continue; const t = clock - LAG; let i = b.length - 1; while (i > 0 && b[i][0] > t) i--; const [t0, s] = b[i], nx = b[i + 1], k = nx ? num((t - t0) / Math.max(1, nx[0] - t0), 0, 1) : 0, q = nx ? nx[1] : s, mix = (u, v) => u + (v - u) * k;
      a.copy(p.pos); const far = Math.hypot(q[1] - s[1], q[3] - s[3]) > 12; p.pos.set(far ? q[1] : mix(s[1], q[1]), far ? q[2] : mix(s[2], q[2]), far ? q[3] : mix(s[3], q[3])); if (real > 0 && !far) p.vel.copy(p.pos).sub(a).divideScalar(real).clampLength(0, 14);
      let dy = q[4] - s[4]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.yaw = s[4] + dy * k; p.pitch = mix(s[5], q[5]); const f = s[6]; FLAGS.forEach((n, j) => { p.st[n] = !!(f & 1 << j); }); p.alive = !!(f & 32); p.reloading = !!(f & 64); p.building = !!(f & 128); p.tx = !!(f & 256); p.mic = !!(f & 512); p.ride = !!(f & 1024); p.weapon = weaponIds[s[7]] ?? 'knife'; p.hp = s[8]; p.maxHp = s[9]; p.score = s[10]; p.kills = s[11]; if (q[12] !== undefined) { const m = s[12] === q[12] && s[13] === q[13] ? k : 1; G.rails.spot(q[12], q[13], (s[14] ?? q[14]) + (q[14] - (s[14] ?? q[14])) * m, q[15], (s[16] ?? q[16]) + (q[16] - (s[16] ?? q[16])) * m, p.pos); } /* on a train: where he stands on it, so he does not slide */ p.adsT += ((p.st.ads ? 1 : 0) - p.adsT) * Math.min(1, real * 10);
    }
  };
  const worldState = () => { const s = G.state, w = G.waves; return { phase: s.phase, wave: s.wave, timer: r2(s.timer), kills: s.kills, time: Math.round(s.time), next: w.next, left: w.remaining, core: r2(G.factory.core?.hp ?? 0), story: G.story?.state?.(), finale: G.finale?.state?.(), pal: G.palace?.state?.(), lost: G.rebuild?.n ?? 0, diff: s.diff, sets: w.sets, orders: G.orders.state(), dr: G.drones?.pack?.() ?? [], nt: G.night?.on ? 1 : 0, rail: G.rails.pack(), gov: G.command.pack(), ar: G.arty.pack() }; };
  const snapshot = id => ({ id, seed: G.seed, world: G.world.serialize?.(), camps: G.enemies.campState?.(), state: worldState(), ents: [...G.factory.entities.values()].map(G.factory.packEnt), globals: G.factory.packGlobals(), arms: G.arms.serialize(), research: G.research.serialize(), peers: N.peers, todo: G.plans.rows(), rails: G.rails.graph(), towns: G.towns.serialize(), pack: G.packs.arrive(id, N.peers.find(p => p.id === id)?.name) });
  const roster = () => { for (const q of N.peers) { if (q.id === N.id) continue; const p = G.players.byId(q.id); p ? Object.assign(p, { name: q.name, color: q.color }) : G.players.addRemote(q.id, q.name, q.color); } for (const p of [...G.players.list]) if (!p.local && !N.peers.some(q => q.id === p.id)) G.players.remove(p.id); };

  // ---- messages -------------------------------------------------------------------------
  const asHost = {
    hello(d, key) {
      if (keys.has(key)) return; if (d?.v !== VERSION) return sendTo(key, 'no', 'You have a different version of the game. Reload the page.', true); if (keys.size >= MAX - 1) return sendTo(key, 'no', 'That match is full.', true);
      let id = 2; while (N.peers.some(p => p.id === id)) id++; keys.set(key, id); const name = clean(d.name), q = { id, name, color: COLORS[(id - 1) % 4], ping: 0, host: false, ready: true, pk: tp?.voice ? String(key) : '' }; N.peers.push(q); roster();
      sendTo(key, 'welcome', { id, peers: N.peers }, true); all('peers', N.peers, true, key); if (N.status === 'playing') sendTo(key, 'start', snapshot(id), true); G.bus.emit('net:join', { id, name }); set(N.status);
    },
    quit(d, key) { drop(key); },
    veh(rows, key) { if (Array.isArray(rows)) G.vehicles.hear(rows.slice(0, 1).filter(r => Array.isArray(r) && G.vehicles.byId(r[0])?.seats[0] === keys.get(key)), false); }, seat(d, key) { if (Array.isArray(d)) G.vehicles.take(d[0] | 0, d[1] | 0, keys.get(key), !!d[2]); },
    p(d, key) { if (Array.isArray(d)) { d[0] = keys.get(key); takeState(d); } },
    pong(d, key) { const q = N.peers.find(p => p.id === keys.get(key)); if (q) { q.ping = Math.round(clock - d); if (Math.random() < .3) all('peers', N.peers); G.bus.emit('net:ping', {}); } },
    hit(d, key) { const e = G.enemies.byId(d[0]); if (e && !e.dead) G.enemies.damage(e, num(d[1], 0, 2500), { src: 'player', by: keys.get(key), weak: !!d[2], quiet: !!d[6], weapon: String(d[3]), point: d[4] ? unvec(d[4]) : undefined, dir: d[5] ? unvec(d[5]) : undefined }); },
    call(d, key) {
      if (!FACTORY_CALLS.includes(d?.m) || !Array.isArray(d.a)) return; const f = G.factory, args = [...d.a]; if (!NO_ENT.includes(d.m)) { args[0] = f.entities.get(args[0]); if (!args[0] || d.m === 'remove' && args[0].type === 'core') return; } if (d.m === 'place') args[4] = { recipe: args[4]?.recipe, rule: args[4]?.rule }; if (d.m === 'takeOut' || d.m === 'insertByHand') args[2] = num(args[2] ?? 1e6, 0, 1e6); if (d.m === 'dig') { args[0] |= 0; args[1] |= 0; }
      G.packs.as(keys.get(key), () => { if (d.m === 'repair') { if (!f.take('iron_plate', 1)) return; args[1] = num(args[1], 0, 80); } f[d.m](...args); }); if (SHOW.includes(d.m) && f.entities.has(args[0].id)) all('f', [f.packEnt(args[0])], true);
    },
    req(d, key) { G.packs.as(keys.get(key), () => asHost.act(d, key)); },
    act(d, key) { if (d.what === 'gun') G.arms.order(String(d.id)); if (d.what === 'part') G.arms.make(String(d.id), String(d.part)); if (d.what === 'supply' && d.kind in G.cfg.AMMO_PER_BOX) { const n = G.supply.draw(d.kind, num(d.n, 0, 3) | 0, G.players.byId(keys.get(key))?.pos); if (n) sendTo(key, 'supply', [d.kind, n], true); } if (d.what === 'depot') { const e = G.factory.entities.get(d.id | 0); if (e?.type === 'depot') { if ((d.to ?? null) !== (e.to ?? null)) G.freight.setTo(e, d.to == null ? null : d.to | 0); if ((d.n | 0) !== e.trucks) G.freight.setTrucks(e, d.n | 0); } } if (d.what === 'rail') { const end = q => q && typeof q === 'object' ? q.n !== undefined ? { n: q.n | 0 } : q.s !== undefined ? { s: q.s | 0, i: q.i | 0 } : { x: +q.x || 0, z: +q.z || 0, h: Number.isFinite(q.h) ? q.h : undefined } : null; if (d.op === 'lay') G.rails.lay(end(d.from), end(d.to)); if (d.op === 'lift') G.rails.lift(d.id | 0); }
      if (d.what === 'level' && G.land.good(d.box)) G.land.blast(d.box);
      if (d.what === 'station') { const e = G.factory.entities.get(d.id | 0); if (e?.type === 'station') { if (d.op === 'buy') G.rails.buy(e); else if (d.op === 'sell') G.rails.sell(e); else if (typeof d.cars === 'string') G.rails.setCars(e, d.cars); else if (d.to !== undefined) G.rails.setTo(e, d.to == null ? null : d.to | 0); all('f', [G.factory.packEnt(e)], true); } }
      if (d.what === 'research' && G.cfg.TECH[d.id]) G.research.set(d.id); if (d.what === 'early') G.waves.callEarly(); if (d.what === 'air') G.finale.start(); if (d.what === 'palace') G.palace.sign(); if (d.what === 'rebuild') G.rebuild.all(); if (d.what === 'plan' && Array.isArray(d.ents)) G.plans.submit(d.ents.slice(0, 1200).filter(q => Array.isArray(q) && G.cfg.BUILDINGS[q[0]] && !G.cfg.BUILDINGS[q[0]].hidden).map(q => ({ type: q[0], gx: q[1] | 0, gz: q[2] | 0, rot: q[3] & 3, recipe: q[4] || null, rule: G.factory.cleanRule(q[0], q[5]) }))); if (d.what === 'unplan') G.plans.clear(typeof d.k === 'string' ? d.k : '*'); if (d.what === 'cut' && Array.isArray(d.ids)) for (const i of d.ids.slice(0, 1200)) { const e = G.factory.entities.get(i | 0); if (e && e.type !== 'core' && e.type !== 'transmitter') G.factory.remove(e, { silent: true }); } if (d.what === 'order') { const g = G.factory.entities.get(d.id | 0); if ((g?.type === 'motorpool' || g?.type === 'helipad') && Object.hasOwn(G.cfg.VEHICLES.yours, d.kind)) G.vehicles.order(d.kind, g); } if (d.what === 'vlost' && G.vehicles.byId(d.id | 0)?.seats.includes(keys.get(key))) G.vehicles.gone(d.id | 0); if (d.what === 'hook') { const v = G.vehicles.byId(d.id | 0); if (v?.kind === 'heli' && v.seats[0] === keys.get(key)) G.air.hook(v); } if (d.what === 'arty' && isFinite(d.x + d.z)) G.arty.fire(+d.x, +d.z, keys.get(key)); if (d.what === 'truck') G.convoys.damage(d.id | 0, num(d.n, 0, 400)); if (d.what === 'gunship') { G.streaks.launch(); all('gunship', 0, true, key); } },
    shot(d, key) { d = { ...d, by: keys.get(key) }; all('shot', d, false, key); remoteShot(d); }, proj(d, key) { d.by = keys.get(key); all('proj', d, true, key); remoteProjectile(d); }, mark(d, key) { d.by = keys.get(key); all('mark', d, true, key); mark(d); },
  };
  const asClient = {
    welcome(d) { me(G.player.name, d.id); G.player.name = d.peers.find(p => p.id === d.id)?.name ?? G.player.name; N.peers = d.peers; roster(); set('lobby'); N._welcome?.(); N._welcome = null; },
    no(d) { N._welcome = null; lost(String(d)); }, peers(d) { N.peers = d; roster(); set(N.status); }, bye() { lost('The host ended the match.'); }, ping(d) { send(0, 'pong', d); },
    start(d) { wrap(); set('playing'); G.deploy(null, () => { const f = G.factory; for (const id of [...f.entities.keys()]) if (!d.ents.some(e => e.id === id)) f.dropEnt(id, true); quiet = true; for (const e of d.ents) f.applyEnt(e, true); f.applyGlobals(d.globals); quiet = false; asClient.research(d.research, true); asClient.s(d.state); G.arms.apply(d.arms, true); G.world.load?.(d.world); G.towns.load(d.towns); G.packs.hear(d.pack); G.enemies.loadCamps?.(d.camps); G.plans.apply(d.todo); G.rails.take(d.rails); roster(); }, +d.seed >>> 0, d.world?.gen ?? 1, Array.isArray(d.world?.cuts) ? d.world.cuts : [], Array.isArray(d.world?.cap) ? d.world.cap : null); },
    pack(d) { G.packs.hear(d); }, deny(d) { G.bus.emit('build:deny', { reason: String(d).slice(0, 120) }); },
    todo(L) { G.plans.apply(L); }, rails(d) { G.rails.take(d); }, level(b) { if (G.land.good(b)) G.land.begin(b); }, veh(rows) { if (Array.isArray(rows)) G.vehicles.hear(rows, true); }, ps(list) { for (const s of list) takeState(s); }, e(d) { G.enemies.applyPack?.(d); }, g(d) { G.factory.applyGlobals(d); G.arms.apply(d.arms); }, f(list) { for (const e of list) G.factory.applyEnt(e); },
    op(d) { d.del ? G.factory.dropEnt(d.del, !!d.q, !!d.die) : G.factory.applyEnt(d.e, !!d.q); }, hp(list) { for (const [id, hp] of list) { const e = G.factory.entities.get(id); if (e) { const amount = e.hp - hp; e.hp = hp; if (amount > 0) G.bus.emit('ent:hurt', { ent: e, amount }); } } },
    s(d) { const s = G.state; s.phase = d.phase; s.wave = d.wave; s.timer = d.timer; s.kills = Math.max(s.kills, d.kills); G.waves.next = d.next; if (d.sets) G.waves.sets = d.sets; if (d.diff) s.diff = d.diff; if (d.gov && typeof d.gov === 'object') G.command.sync(d.gov); G.arty.sync(d.ar); G.waves.remaining = d.left; if (G.factory.core) G.factory.core.hp = d.core; G.story?.apply?.(d.story); G.finale?.apply?.(d.finale); G.palace?.apply?.(d.pal); G.orders.apply(d.orders); G.rails.sync(d.rail); G.drones?.sync?.(d.dr); G.night?.hear?.(d.nt); if ((d.lost | 0) !== G.rebuild?.n) G.rebuild?.count?.(d.lost); },
    research(d, silent) { for (const id of d.done) if (!G.research.done.has(id) && G.cfg.TECH[id]) { G.research.finish(id); if (!silent) G.bus.emit('research:done', { id }); } G.research.progress = d.progress; G.research.active = d.active; G.research.queue = Array.isArray(d.queue) ? d.queue.filter(id => G.cfg.TECH[id]) : []; },
    ev([name, d]) { if (!RELAY.includes(name) && name !== 'core:die') return; if (d.ent) d.ent = G.factory.entities.get(d.ent); if (d.pos) d.pos = unvec(d.pos); G.bus.emit(name, { ...d, net: true }); },
    kill(d) { G.enemies.kill?.(d.id, { ...d, pos: unvec(d.pos) }); }, blow(d) { G.bus.emit('enemy:hit', { enemy: G.enemies.byId(d[0]), amount: d[1], weak: !!d[2], killed: !!d[3], src: 'player', by: N.id, explosive: true, net: true }); },
    hurt(d) { G.player.damage(num(d[0], 0, 400), d[1] ? unvec(d[1]) : null, d[2]); }, supply(d) { G.supply.give(d[0], num(d[1], 0, 3)); }, gunship() { G.streaks.launch(); },
    shot: d => remoteShot(d), proj: d => remoteProjectile(d), mark: d => mark(d),
  };
  const hear = (key, text) => { let m; try { m = JSON.parse(text); } catch { return; } const table = N.role === 'host' ? asHost : asClient, [type, d] = m; if (!Object.hasOwn(table, type) || type === 'act') return; if (N.role === 'host' && type !== 'hello' && !keys.has(key)) return; try { table[type](d, key); } catch (e) { console.error('[net]', type, e); } };
  const mark = d => G.bus.emit('ping', { pos: unvec(d.p), by: d.by });
  const remoteShot = d => { const p = G.players.byId(d.by); if (!p || p.local) return; p.shotAt = G.time.now; const o = p.eye(new THREE.Vector3()), dir = unvec(d.d).normalize(), h = G.combat.ray(o, dir, 120); G.avatars.fire?.(p, h ? h.point : o.addScaledVector(dir, 120), d.w, d.q < 32); if (N.role === 'host') G.enemies.hear?.(o, dir, num(d.q ?? 60, 0, 120), p); };
  const remoteProjectile = d => { quiet = true; try { const C = G.combat; if (d.fn === 'rocket') C.rocket({ ...d.a, pos: unvec(d.a.pos), vel: unvec(d.a.vel), by: d.by, dmg: num(d.a.dmg, 0, 2800), splash: num(d.a.splash, 0, 9) }); if (d.fn === 'throwGrenade') C.throwGrenade(unvec(d.a[0]), unvec(d.a[1]), num(d.a[2], 0, 4), d.by); if (d.fn === 'strike') C.strike(unvec(d.a), undefined, d.by); if (d.fn === 'enemyShot' && N.role === 'client') C.enemyShot({ ...d.a, pos: unvec(d.a.pos), dir: d.a.dir && unvec(d.a.dir), target: d.a.target && unvec(d.a.target) }); } finally { quiet = false; } };

  // ---- outgoing: watch the local game -----------------------------------------------------
  const tellProj = (fn, a2) => { if (N.online && !quiet && N.status === 'playing') up('proj', { fn, a: a2, by: N.id }); };
  N.hook = () => { // called once after every module exists
    const C = G.combat, { rocket, throwGrenade, enemyShot, strike } = C;
    C.rocket = o => { if ((o.src ?? 'player') === 'player') tellProj('rocket', { ...o, pos: vec(o.pos), vel: vec(o.vel) }); return rocket(o); };
    C.throwGrenade = (p, v, f = G.cfg.GRENADE.fuse, by) => { if (!by) tellProj('throwGrenade', [vec(p), vec(v), f]); return throwGrenade(p, v, f, by); };
    C.enemyShot = o => { if (G.auth) tellProj('enemyShot', { ...o, pos: vec(o.pos), dir: o.dir && [r3(o.dir.x), r3(o.dir.y), r3(o.dir.z)], target: o.target && vec(o.target) }); return enemyShot(o); };
    C.strike = (p, n, by) => { if (!by) tellProj('strike', vec(p)); return strike(p, n, by); };
    const early = G.waves.callEarly; G.waves.callEarly = () => N.role === 'client' ? N.request('early') : early?.();
    const setR = G.research.set; G.research.set = id => N.role === 'client' ? N.request('research', { id }) : setR(id);
  };
  const wrap = () => { if (raw) return; const f = G.factory; raw = {}; for (const m of FACTORY_CALLS) { raw[m] = f[m]; f[m] = (...args) => { if (m === 'place' && !f.canPlace(args[0], args[1], args[2], args[3]).ok) return null; const a2 = args.map((v, i) => i === 0 && v && typeof v === 'object' ? v.id : v); if (m === 'place') a2[4] = { recipe: args[4]?.recipe, rule: args[4]?.rule }; send(0, 'call', { m, a: a2 }, true); return { pending: true }; }; } };
  const unwrap = () => { if (!raw) return; Object.assign(G.factory, raw); raw = null; };
  const hosting = () => N.role === 'host' && N.status === 'playing' && keys.size > 0;
  N.tellLand = b => { if (hosting()) all('level', b, true); };
  N.tellRails = () => { if (hosting()) all('rails', G.rails.graph(), true); };
  G.bus.on('place', ({ ent, silent }) => { if (hosting()) all('op', { e: G.factory.packEnt(ent), q: silent ? 1 : 0 }, true); });
  G.bus.on('remove', ({ ent, silent, died }) => { if (hosting() && !died) all('op', { del: ent.id, q: silent ? 1 : 0 }, true); });
  G.bus.on('ent:die', ({ ent }) => { if (hosting()) all('op', { del: ent.id, die: 1 }, true); });
  G.bus.on('ent:hurt', ({ ent }) => { if (hosting()) hurtQ.set(ent.id, ent.hp); });
  G.bus.on('enemy:kill', d => { if (hosting()) all('kill', { id: d.enemy.id, src: d.src, weapon: d.weapon, weak: d.weak, by: d.by ?? N.id, pos: vec(d.pos ?? d.enemy.pos) }, true); });
  G.bus.on('enemy:hit', d => { if (hosting() && d.explosive && d.by && d.by !== N.id) { const k = keyOf(d.by); if (k) sendTo(k, 'blow', [d.enemy.id, r2(d.amount), d.weak ? 1 : 0, d.killed ? 1 : 0], true); } });
  G.bus.on('shot', d => { if (N.online && N.status === 'playing') up('shot', { w: d.weapon, q: Math.round(d.loud ?? 60), d: [r3(d.dir.x), r3(d.dir.y), r3(d.dir.z)], by: N.id }, false); });
  for (const name of [...RELAY, 'core:die']) G.bus.on(name, d => { if (hosting() && !d.net) all('ev', [name, { ...d, ent: d.ent?.id, enemy: undefined, pos: d.pos ? vec(d.pos) : undefined }], true); }); // an enemy knows his squad and the squad knows him, so he never travels whole
  return N;
}
