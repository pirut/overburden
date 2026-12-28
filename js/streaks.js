// Score, medals, ranks and killstreaks.
import * as THREE from 'three';
export function createStreaks(G) {
  const S = G.cfg.STREAKS, p = new THREE.Vector3(), d = new THREE.Vector3(), from = new THREE.Vector3(); let last = -9, chain = 0, gun = null;
  const K = {
    ready: { sweep: false, hammer: false, gunship: false }, score: 0, active: null, get gunship() { return gun; },
    add(amount, label, kind = 'kill') {
      const s = G.state; s.score += amount; if (kind !== 'early' && kind !== 'wave') K.score += amount; /* only fighting charges killstreaks */ s.streakScore = K.score; G.bus.emit('score', { amount, label, kind });
      for (const id in S) { const due = Math.floor(K.score / (S[id].need * (G.mods.streak ?? 1))); if (due > (K.given[id] ?? 0)) { K.given[id] = due; if (!K.ready[id]) { K.ready[id] = true; G.bus.emit('streak:ready', { id }); } } }
      let r = 0; for (const t of G.cfg.RANKS) if (s.score >= t) r++; if (r > (s.rank ?? 1)) { s.rank = r; G.bus.emit('rank', { n: r }); }
    },
    given: {},
    use(id) {
      if (!K.ready[id]) return false;
      if (id === 'sweep') { G.enemies.reveal(20 * (G.mods.sweepTime ?? 1)); G.post.pulse('scan', 1); }
      if (id === 'hammer') { if (G.view === 'fps') { G.player.eye(p); G.player.forward(d); } else G.director.pointerRay(p, d); const h = G.combat.ray(p, d, 220, { ignore: 'enemy' }); const at = h ? h.point : p.addScaledVector(d, 60); G.fx.ring?.(at, 11, 0xff7a2a); G.combat.strike(at, Math.round(14 * (G.mods.hammerShells ?? 1))); }
      if (id === 'gunship') { K.launch(); if (G.net.role === 'client') G.net.request('gunship'); else G.net.tellGunship?.(); }
      K.ready[id] = false; G.bus.emit('streak:use', { id }); return true;
    },
    launch() { gun = { t: 25 * (G.mods.gunTime ?? 1), a: 0, cd: 0, big: 2, pos: new THREE.Vector3() }; },
    reset() { K.score = 0; K.given = {}; gun = null; chain = 0; for (const k in K.ready) K.ready[k] = false; },
    serialize: () => ({ ready: K.ready, score: K.score, given: K.given }), load(o) { K.reset(); Object.assign(K.ready, o.ready); K.score = o.score ?? 0; K.given = o.given ?? {}; },
    update(dt) {
      if (G.state.mode === 'play' && !G.ui.blocking) for (const id in S) if (G.input.pressed(S[id].key)) K.use(id);
      if (!gun) return; gun.t -= dt; gun.a += dt * .22; gun.cd -= dt; gun.big -= dt;
      const c = G.world.corePos; gun.pos.set(c.x + Math.cos(gun.a) * 62, 46, c.z + Math.sin(gun.a) * 62);
      if (gun.cd <= 0) { const e = G.enemies.nearest(c, 120); if (e) { gun.cd = .07; from.copy(gun.pos); p.copy(e.pos); p.y += e.height * .5; p.x += (G.rng() - .5) * 1.6; p.z += (G.rng() - .5) * 1.6; d.copy(p).sub(from).normalize(); G.combat.bullet({ o: from, d, dmg: 34, range: 200, src: 'streak', weapon: 'gunship', from }); G.fx.muzzle?.(from, d, 'turret'); G.audio.play('turret', { pos: from, vol: .8, pitch: .7 }); if (gun.big <= 0) { gun.big = 2.4; G.combat.rocket({ pos: from, vel: d.clone().multiplyScalar(80), dmg: 260, splash: 6, src: 'streak' }); } } }
      if (gun.t <= 0) gun = null;
    },
  };
  G.bus.on('enemy:kill', ({ enemy, src, weak, weapon, by }) => {
    const local = (by ?? 1) === (G.players?.localId ?? 1); if (src === 'player' && !local) { G.state.kills++; return; } const mine = src === 'player', def = enemy.def; let v = Math.round(def.score * (mine ? 1 : .4) * (enemy.elite ? 2 : 1)); G.state.kills++;
    K.add(v, mine ? def.name : `${def.name} (${src === 'train' ? 'train' : 'turret'})`, mine ? 'kill' : 'assist'); if (!mine) return;
    G.state.myKills = (G.state.myKills ?? 0) + 1;
    if (weak) { G.state.weakKills = (G.state.weakKills ?? 0) + 1; K.add(25, def.boss ? 'Weak point' : 'Headshot', 'bonus'); }
    chain = G.time.now - last < 1.6 ? chain + 1 : 1; last = G.time.now;
    const m = { 2: 'Double', 3: 'Triple', 4: 'Quad', 5: 'Strip-mined', 8: 'Landslide' }[chain]; if (m) { G.bus.emit('medal', { name: m }); K.add(chain * 25, m, 'medal'); }
    if (weapon === 'melee') G.bus.emit('medal', { name: 'Hands on' });
    if (def.boss) { G.bus.emit('medal', { name: 'Decommissioned' }); if (!G.net.online) G.director.slowmo(.25, 1.6); }
  });
  // Raiding a camp pays data and plates, and the next assaults arrive weaker.
  G.bus.on('convoy:down', () => K.add(G.cfg.COMMAND.truck.score, 'Convoy stopped', 'medal'));
  G.bus.on('camp:clear', ({ level = 1, town, pos, quiet }) => { K.add(400 * level * (town ? 1.5 : 1), town ? 'Town freed' : 'Camp cleared', 'medal'); if (quiet) K.add(300 * level, 'Nobody raised the alarm', 'medal'); if (!G.auth) return; G.state.camps = (G.state.camps ?? 0) + 1; const loot = { iron_plate: 40 * level, gear: 10 * level, circuit: 6 * level, rounds: 10 * level, sci_red: 6 * level, ...(level > 1 ? { steel: 10 * level, sci_blue: 3 * level } : {}), intel: Math.round(G.cfg.INTEL.camp(level) * (G.mods.intel ?? 1) * (quiet ? 1.5 : 1)) }; G.packs.award(loot, pos); });
  G.bus.on('player:die', () => { K.score = 0; K.given = {}; G.state.streakScore = 0; chain = 0; });
  return K;
}
