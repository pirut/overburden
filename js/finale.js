// The way out: a transmitter that goes up in five stages from the parts you feed it, then tells the country the government has
// resigned while everyone it has left comes to object. When the regime's grip reaches zero, you have won.
//
//   G.finale.ent           the transmitter, or null          G.finale.on     true while on the air
//   G.finale.stage 0..5    5 = finished                      G.finale.parts  [{item, have, n}] of the current stage
//   G.finale.why()         why it cannot go on the air yet, '' when it can      G.finale.start()
//   G.finale.left          seconds of broadcast still needed at full power      G.finale.plan   the seven steps to a win
//   state()/apply()        co-op: the host decides            serialize()/load()  saves
// Events: finale:stage {stage}, finale:start, finale:off {why}, win {regime, stats}
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';
import { PAL } from './config.js';

const { sin, cos, min, max, PI, hypot } = Math, UP = new THREE.Vector3(0, 1, 0), clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const bone = { c: PAL.bone, r: .6, w: .4 }, orange = { c: PAL.orange, r: .5, w: .4 }, gun = { c: 0x32383d, m: .55, r: .5, w: .4 }, steel = { c: PAL.steel, m: .9, r: .4, w: .4 }, dark = { c: 0x1b1f22, m: .3, r: .62, w: .3 };
const Y = [3.1, 11.4, 19.4, 26.6], W = y => 1.78 - (y - 3.1) / 23.5 * 1.3; // section heights, half width at a height

function beam(k, a, b, r, o) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(l))); return k.box(r * 2, l, r * 2, { ...o, b: .008, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [e.x, e.y, e.z] }); }
// One section of lattice, from the ground of the section up, so it can grow.
function section(y0, y1, bays, band) {
  const k = new Kit(), at = (y, i) => { const w = W(y); return [[w, w], [-w, w], [-w, -w], [w, -w]][i & 3]; }, p = (y, i) => { const [x, z] = at(y, i); return [x, y - y0, z]; }, leg = .11 - (y0 - 3) * .0022;
  for (let i = 0; i < 4; i++) beam(k, p(y0, i), p(y1, i), leg, band ? orange : bone);
  for (let b = 0; b < bays; b++) { const a = y0 + (y1 - y0) * b / bays, c = y0 + (y1 - y0) * (b + 1) / bays; for (let i = 0; i < 4; i++) { beam(k, p(c, i), p(c, i + 1), leg * .55, b % 2 ? bone : orange); beam(k, p(a, i + (b % 2)), p(c, i + 1 - (b % 2)), leg * .42, steel); } }
  return k;
}
function crown() { // dishes, drums and the whip, on top of everything
  const k = new Kit(), y = .2; k.box(1.5, .1, 1.5, { ...gun, at: [0, y, 0] }); for (let i = 0; i < 4; i++) { const a = i * PI / 2; k.push([0, 0, 0], [0, a, 0]); k.box(.05, .5, 1.5, { ...bone, at: [.74, y + .3, 0] }); k.pop(); }
  const dish = (at, yaw, s) => { k.push(at, [0, yaw, 0]).push([0, 0, 0], [0, 0, -1.35], s); k.lathe([[0, 0], [.35, .04], [.66, .16], [.88, .34], [.98, .5], [.95, .52], [.84, .38], [.62, .21], [.33, .09], [0, .05]], { ...bone, seg: 22 }); k.lathe([[.9, .36], [1.0, .49], [1.0, .54], [.94, .53]], { ...orange, seg: 22 }); k.cyl(.02, .02, .7, { ...steel, at: [0, .4, 0], seg: 6 }); k.sphere(.09, { ...gun, at: [0, .76, 0], seg: 10 }); k.pop().pop(); };
  dish([.86, -1.1, 0], 0, 1.25); dish([-.5, -2.6, .72], 2.2, .95); dish([-.4, .55, -.7], 4.1, .8);
  for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.cyl(.2, .2, 1.5, { ...bone, at: [cos(a) * .55, 1.3, sin(a) * .55], seg: 12 }); k.cyl(.21, .21, .08, { ...orange, at: [cos(a) * .55, 1.75, sin(a) * .55], seg: 12 }); }
  k.cyl(.05, .11, 5, { ...bone, at: [0, 2.8, 0], seg: 8 }); for (const h of [2.2, 3.3, 4.4]) k.cyl(.1, .1, .3, { ...orange, at: [0, h, 0], seg: 8 }); for (const h of [2.8, 3.9, 4.8]) for (const r of [0, PI / 2]) k.box(1.1 - h * .12, .035, .035, { ...steel, at: [0, h, 0], rot: [0, r, 0] });
  return k;
}
const lampsOf = () => { const k = new Kit(); for (const [y, w] of [[Y[1], W(Y[1])], [Y[2], W(Y[2])]]) for (const s of [-1, 1]) k.sphere(.13, { c: 0xff2a1a, e: 6, w: 0, at: [s * w, y + .1, s * w], seg: 8 }); k.sphere(.17, { c: 0xff2a1a, e: 8, w: 0, at: [0, Y[3] + 5.5, 0], seg: 10 }); return k; };

export function createFinale(G) {
  const C = G.cfg.FINALE, END = C.stages.length, ITEMS = G.cfg.ITEMS, NONE = {}, root = new THREE.Group(); root.name = 'transmitter'; root.visible = false; G.scene.add(root);
  let stage = 0, parts = {}, on = false, acc = 0, lacks = '', won = 0, aired = 0, deaths = 0, weak = 0, order = 0, shown = -1, frac = 0, t = 0, dim = 0, truce = 0, lost = 0, seenPct = 101;

  // ---- how it looks ------------------------------------------------------------------------------------------------------
  const paint = hullMaterial({ scale: 1.4, grime: .55 }), glow = hullMaterial({ unique: true, grime: 0 }), secs = [section(Y[0], Y[1], 5, true), section(Y[1], Y[2], 6, false), section(Y[2], Y[3], 7, true)].map((k, i) => { const m = new THREE.Mesh(k.geometry(), paint); m.position.y = Y[i]; m.castShadow = m.receiveShadow = true; root.add(m); return m; });
  const top = new THREE.Mesh(crown().geometry(), paint); top.position.y = Y[3]; top.castShadow = true; root.add(top); const lamps = new THREE.Mesh(lampsOf().geometry(), glow); root.add(lamps);
  const wave = new THREE.TorusGeometry(1, .012, 5, 64); wave.rotateX(PI / 2); const waves = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(wave, new THREE.MeshBasicMaterial({ color: 0xffc38a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.visible = false; m.renderOrder = 5; root.add(m); return m; });
  const ent = () => { const l = G.factory.byType?.('transmitter'); return l?.length ? l[0] : null; };
  function look(dt) {
    const e = ent(); root.visible = !!e; if (!e) return; t += dt; root.position.set(e.cx, G.world.heightAt?.(e.cx, e.cz) ?? 0, e.cz); const f = stage >= END ? 1 : done(); frac += (f - frac) * min(1, dt * 3); if (shown !== stage) { shown = stage; frac = f; }
    // the foundations leave no mark above ground; then the first section, the next two together, the crown, and last the lamps
    const h = [stage > 1 ? 1 : stage === 1 ? frac : 0, stage > 2 ? 1 : stage === 2 ? clamp(frac * 2) : 0, stage > 2 ? 1 : stage === 2 ? clamp(frac * 2 - 1) : 0]; secs.forEach((m, i) => { m.visible = h[i] > .02; m.scale.y = max(.02, h[i]); });
    top.visible = stage > 2; top.scale.setScalar(stage > 3 ? 1 : .35 + .65 * frac); lamps.visible = stage >= END; glow.userData.uGlow.value = on ? .6 + .6 * (sin(t * 9) > 0) : .15 + max(0, sin(t * 2.2)) ** 6;
    const live = on && (e.sat ?? 1) > .5; waves.forEach((m, i) => { const k = (t * .32 + i / waves.length) % 1; m.visible = live; if (!live) return; m.position.y = Y[3] + 5 + k * 3; const r = 1 + k * 46; m.scale.set(r, r * .6, r); m.material.opacity = (1 - k) ** 2 * .5; });
    if (live && (dim -= dt) <= 0) { dim = .5; G.fx?.light?.(TMP.set(e.cx, root.position.y + 8, e.cz), 0xffb070, 60, 34, .5); }
  }
  const TMP = new THREE.Vector3();

  // ---- going up ------------------------------------------------------------------------------------------------------------
  const need = () => C.stages[stage]?.need ?? NONE, done = () => { let a = 0, b = 0; const q = need(); for (const k in q) { a += min(q[k], parts[k] ?? 0); b += q[k]; } return b ? a / b : 1; };
  // Fed like any machine: by belt, by loader arm or by hand (machines.js asks wants, and hands over with put).
  const wants = id => stage < END && !!ent() && (parts[id] ?? 0) < (need()[id] ?? 0);
  function put(id) { if (!wants(id)) return false; parts[id] = (parts[id] ?? 0) + 1; acc = 1.5; if (done() >= 1) { stage++; parts = {}; raised(); } return true; }
  function build(dt) { acc = max(0, acc - dt); const q = need(); let low = 2; lacks = ''; for (const k in q) { const h = (parts[k] ?? 0) / q[k]; if (h < 1 && h < low) { low = h; lacks = k; } } }
  function raised() { const e = ent(); if (e) { G.fx?.ring?.(TMP.set(e.cx, 0, e.cz).setY(G.world.heightAt?.(e.cx, e.cz) ?? 0), 5, 0xffb070); } G.audio?.play?.('camp_clear', { vol: .8 }); G.bus.emit('finale:stage', { stage }); }

  // ---- on the air ------------------------------------------------------------------------------------------------------------
  const spare = e => { const n = e?.net; return n ? n.cap - n.dem : 0; };
  function why() {
    const e = ent(), S = G.state; if (!e) return 'There is no transmitter'; if (stage < END) return lacks && !(acc > 0) ? `${C.stages[stage].name}: waiting for ${ITEMS[lacks].name.toLowerCase()}` : `Going up: ${C.stages[stage].name.toLowerCase()} ${Math.floor(done() * 100)}%`;
    if (on) return 'On the air'; if (G.palace?.active) return 'He has heard. Go and see him'; if (!G.waves.beaten('guard')) return 'First beat the Presidential Guard'; if (S.phase === 'assault') return 'Not while an assault is on'; if (!e.net) return 'Needs a power pole within 5 tiles'; return '';
  }
  function start() {
    if (G.auth === false) { G.net.request('air', {}); return true; } if (G.state.mode !== 'play' || why()) return false;
    on = true; order = 0; weak = 0; seenPct = 101; G.enemies.nav?.bump?.(); G.waves.finale(true); G.bus.emit('finale:start', { left: F.left }); return true;
  }
  function off(reason) { if (!on) return; on = false; const e = ent(); if (e) e.want = false; G.enemies.nav?.bump?.(); G.waves.finale(false); G.story.rally?.(C.rally); G.bus.emit('finale:off', { why: reason }); }
  // As far as talking takes him. The rest of the way is to his front door (palace.js), in a world that has one.
  const hold = () => G.palace?.where ? C.hold : 0;
  function heard() { on = false; const e = ent(); if (e) e.want = false; G.enemies.nav?.bump?.(); G.waves.finale(false); G.palace.begin(); G.bus.emit('finale:off', { why: 'heard' }); }
  function win() {
    const regime = G.story.regime, S = G.state; on = false; won++; const e = ent(); if (e) e.want = false; const stats = { regime: { name: regime.name, short: regime.short, n: regime.n }, time: S.time, wave: S.wave, deaths, camps: S.camps | 0, kills: S.kills, tech: G.research.done.size, aired };
    G.enemies.truce?.(true); G.waves.finale(false, true); G.streaks?.add?.(C.bonus, `${regime.short} resigned`, 'wave'); G.story.fall(); S.pressure = 1; S.won = won; G.bus.emit('win', { stats }); aired = 0; G.save?.write?.();
  }

  const F = {
    root, get ent() { return ent(); }, get on() { return on; }, get stage() { return stage; }, get done() { return done(); }, get won() { return won; }, get lacks() { return lacks; }, get deaths() { return deaths; },
    get parts() { const q = need(); return Object.keys(q).map(k => ({ item: k, have: min(q[k], parts[k] ?? 0), n: q[k] })); },
    get left() { return max(0, (G.story?.regime?.stability ?? 100) - hold()) * C.perPercent * (G.mods.air ?? 1); }, get spare() { return spare(ent()); }, get weak() { return on && (ent()?.sat ?? 1) < .95; },
    why, start, off, win, look, hold, wants, put, need, height: Y[3] + 5.5,
    status() { const e = ent(); if (!e) return ''; if (on) return (e.sat ?? 1) < .95 ? `On the air at ${Math.round((e.sat ?? 0) * 100)}% power` : 'On the air'; return why() || (spare(e) < e.def.power * .95 ? `Ready, but short of ${Math.ceil((e.def.power - spare(e)) / 10) * 10} kW` : 'Ready to broadcast'); },
    // The road to a win, for the research screen and the pause menu.
    get plan() {
      const R = G.research, D = R.done, T = G.cfg.TECH, st = G.story?.regime, road = Object.keys(T).filter(id => T[id].path), n = road.filter(id => D.has(id)).length, grip = Math.ceil(st?.stability ?? 100), e = ent();
      const Q = G.orders, ship = Q?.cur, last = G.cfg.SETS.at(-1), steps = [
        ['road', 'Research your way to a transmitter', D.has('broadcast'), `${n} of ${road.length} projects`],
        ['camp', 'Ship six export orders', !!Q?.done, ship ? `${ship.name}: ${Math.floor(Q.frac * 100)}% (${Q.n + 1} of ${G.cfg.ORDERS.length})` : ''],
        ['grip', `Loosen ${(st?.short ?? 'his').replace(/^The /, 'the ')}’s grip`, grip <= C.floor, `${grip}%. ${Q?.done ? `Down to ${C.floor}%` : `Stops at ${Q?.floor}% until this order ships`}`],
        ['guard', 'Beat the Presidential Guard', G.waves.beaten('guard') || !!G.palace?.active, G.waves.next?.set === 'guard' ? 'They are next' : 'They come after the last order'],
        ['mast', 'Build the transmitter', stage >= END && !!e || !!G.palace?.active, e && stage < END ? `${C.stages[stage].name} ${Math.floor(done() * 100)}%, stage ${stage + 1} of ${END}` : ''],
        ['air', `Stay on the air until ${hold()}%`, !!G.palace?.active, on ? `${grip}% left` : ''],
        ...(hold() ? [['palace', `Take the palace in ${G.palace.where.name}`, false, G.palace.active ? ['', 'The best he has left are there', 'The square', 'Inside', 'He has a pen'][G.palace.stage] : 'He will want to hear it in person']] : []),
      ]; let cur = false; return steps.map(([id, text, ok, note]) => { const now = !ok && !cur; if (now) cur = true; return { id, text, done: ok, now, note: ok ? '' : note }; });
    },
    state: () => ({ stage, parts, on: on ? 1 : 0, won, lacks }), apply(d) { if (!d) return; if (d.on && !on) seenPct = 101; stage = clamp(d.stage | 0, 0, END); parts = d.parts ?? {}; on = !!d.on; won = d.won | 0; lacks = d.lacks in ITEMS ? d.lacks : ''; },
    serialize: () => ({ stage, parts, won, deaths, aired }), load(d) { if (!d) return; stage = clamp(d.stage | 0, 0, END); parts = { ...d.parts }; won = d.won | 0; deaths = d.deaths | 0; aired = +d.aired || 0; G.state.won = won; },
    reset() { stage = 0; parts = {}; on = false; acc = 0; lacks = ''; won = deaths = aired = 0; shown = -1; frac = 0; G.state.won = 0; G.state.result = null; lost = 0; G.enemies.truce?.(false); },
    update(dt) {
      look(dt); if (G.state.mode !== 'play' || dt <= 0) return; const e = ent(), S = G.story;
      if (on) {
        if (G.auth === false) return; if (!e) { off('lost'); return; } e.want = true; e.active = e.sat > .02; aired += dt; const k = e.sat >= .95 ? 1 : max(0, e.sat); // short of power, it goes slower
        if (k < .9) { weak += dt; if (weak > 5 && weak - dt <= 5) S.say('weak'); } else weak = 0; if (S.drain(dt * k / C.perPercent / (G.mods.air ?? 1), hold())) { if (hold()) heard(); else win(); }
      } else if (e) { e.want = false; e.active = stage < END && acc > 0; if (stage < END && G.auth !== false) build(dt); }
    },
  };
  G.bus.on('place', ({ ent: e, silent }) => { if (e?.type === 'transmitter' && !silent) G.story?.say?.('placed', 2); });
  G.bus.on('ent:die', ({ ent: e }) => { if (e?.type !== 'transmitter' || G.auth === false) return; const was = on; off('lost'); if (stage > 0) stage--; parts = {}; lost++; if (!was) G.story?.say?.('mastlost', 1); });
  G.bus.on('remove', ({ ent: e, turned }) => { if (e?.type === 'transmitter' && !turned) off('gone'); });
  G.bus.on('player:die', () => { if (G.state.mode === 'play') deaths++; });
  return F;
}
