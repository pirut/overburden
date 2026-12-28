// The contractor's body: movement, collision, health, and everything the camera feels.
// Movement runs in fixed 1/120 s slices so it is identical at any frame rate and never tunnels.
import * as THREE from 'three';
const { clamp, lerp, smoothstep, degToRad: rad } = THREE.MathUtils, PI = Math.PI;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// settings.fov and adsFov are horizontal degrees on a 4:3 frame, the way shooters quote them. Cameras want vertical.
export const verticalFov = h => 2 * Math.atan(Math.tan(rad(h) / 2) * .75) * 180 / PI;

const LOOK = .0021;          // radians per mouse count at sensitivity 1
const STEP = .62;            // tallest ledge walked onto without a jump (belts .35, splitters and tunnels .6)
const COYOTE = .1, BUFFER = .13, SLIDE_CD = .45, PROTECT = 2;
const WALKON = { belt: 1, splitter: 1, tunnel: 1 }; // not solid, but you stand on them

export function createPlayer(G) {
  const C = G.cfg.PLAYER, V = () => new THREE.Vector3();
  const wish = V(), dir = V(), tmp = V(), tmp2 = V(), push = V(), from = V(), eyeV = V(), fwd = V(), ghost = V();
  const m = { on: false, t: 0, len: 0, a: V(), b: V(), h: 0, out: 0 }; // mantle
  const sl = { t: 9, dir: V(), cd: 0, side: 1, v: 0 };                 // slide
  // recoil: rp/ry follow rpT/rpY fast, the targets relax once the trigger rests. `keep` is the part you have to pull back yourself.
  const rc = { p: 0, y: 0, pT: 0, yT: 0, keepP: 0, keepY: 0, since: 9 };
  const spring = (k, c) => ({ x: 0, v: 0, k, c }), sp = { dip: spring(190, 17), roll: spring(120, 13), flP: spring(150, 14), flR: spring(130, 12), punch: spring(320, 26), nod: spring(110, 14) };
  const tick = (s, dt) => { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (-s.k * s.x - s.c * s.v) * h; s.x += s.v * h; } return s.x; };
  let coyote = 0, buffer = 0, airTop = 0, eyeH = C.eye, stepOff = 0, bobPh = 0, bobAmp = 0, sprintT = 0, crouched = false, sinceHurt = 99, deadT = 0, safe = 0, lean = 0, sprintHeld = 0, breath = 0, breathT = 0, hold = 0, holdLeft = 4, tired = false, adsOn = false, adsHold = false, slideT = 0, tiltSide = 1, turnRate = 0, stepSide = 0, lastSurface = 'snow', healed = true, pinched = 0;

  let tacT = 1, tapT = 9, tacWait = 0; // tactical sprint: tap Shift twice for a short burst with the gun up. tacT is what is left of it.
  const playing = () => G.state.mode === 'play' && G.view === 'fps' && !G.ui?.blocking;
  const wcfg = () => G.weapons?.def?.(G.weapons.cur) ?? G.cfg.WEAPONS[G.weapons?.cur] ?? G.cfg.WEAPONS.kestrel;

  const P = {
    pos: new THREE.Vector3(.5, 0, -4), vel: V(), yaw: 0, pitch: 0, hp: C.hp, maxHp: C.hp, alive: true, adsT: 0, fov: verticalFov(80),
    st: { sprint: false, tac: false, slide: false, crouch: false, ads: false, grounded: true, mantle: false },
    sprintT: 0, slideT: 0, mantleT: 0, tacK: 0, tacLeft: 1, respawnIn: 0, windAt: 0, protected: 0, speed: 0,
    bob: { phase: 0, amp: 0, x: 0, y: 0 }, look: { x: 0, y: 0 }, air: 0,      // read by the viewmodel

    eye(o) { return o.set(P.pos.x + ghost.x, P.pos.y + eyeH, P.pos.z + ghost.z); },
    forward(o) { const p = P.pitch + rc.p + aimP(), y = P.yaw + rc.y + aimY(), c = Math.cos(p); return o.set(-Math.sin(y) * c, Math.sin(p), -Math.cos(y) * c); },
    // The exact line through the middle of the screen: origin includes head bob, direction includes recoil and breathing.
    aim(o, d) { P.eye(o); camOffset(tmp2); o.add(tmp2); return P.forward(d); },
    kick(p, y = 0) { if (G.input.device !== 'keys') { const q = 1 - (G.input.device === 'pad' ? .2 : .45) * (G.settings.assist ?? .65); p *= q; y *= q; } const a = rad(p), b = rad(y); rc.pT += a * .64; rc.yT += b * .6; rc.keepP += a * .36; rc.keepY += b * .4; rc.since = 0; },
    // Camera shove that never moves the point of aim.
    punch(back = 1, roll = 0) { sp.punch.v += back * .22; sp.roll.v += roll; },
    protect(sec) { safe = Math.max(safe, sec); }, unprotect() { safe = 0; },

    damage(amount, src, kind) {
      if (!(amount > 0) || !P.alive || safe > 0 || G.state.mode !== 'play') return; if (P.ride && G.vehicles.shield(amount, src, kind)) return;
      P.hp = Math.max(0, P.hp - amount); sinceHurt = 0; healed = false;
      // flinch away from where it came from
      const k = clamp(amount / 30, .25, 1.4) * (P.adsT > .5 ? .55 : 1); let side = G.rng() - .5; if (src?.isVector3) { tmp.copy(src).sub(P.pos); side = clamp((tmp.x * Math.cos(P.yaw) - tmp.z * Math.sin(P.yaw)) / (tmp.length() || 1), -1, 1); }
      sp.flP.v += k * (.32 + G.rng() * .2) * (kind === 'blast' ? 1.8 : 1); sp.flR.v -= side * k * .9;
      G.bus.emit('player:hurt', { amount, from: src ?? null, hp: P.hp, kind });
      if (P.hp <= 0 && G.mods?.secondWind > 0 && G.time.now >= P.windAt) { P.hp = 1; P.windAt = G.time.now + 90; safe = 1.1; sinceHurt = C.regenDelay * (G.mods?.regenDelay ?? 1) - .8; if (!G.net?.online) G.director?.slowmo?.(.35, .7); G.post?.pulse?.('heal', .6); G.bus.emit('player:wind', {}); }
      if (P.hp <= 0) die(src);
    },
    respawn(pos) {
      const back = pos ? null : G.palace?.rally?.(tmp); P.pos.copy(pos ?? back ?? home(tmp)); if (back) G.palace.refill(); P.vel.set(0, 0, 0); P.hp = P.maxHp; P.alive = true; P.respawnIn = deadT = 0; safe = PROTECT; clearMotion(); face();
      G.bus.emit('player:spawn', { pos: P.pos });
    },
    reset() {
      P.windAt = 0; P.maxHp = C.hp * (G.mods?.playerHp ?? 1); P.hp = P.maxHp; P.alive = true; P.respawnIn = deadT = 0; P.pos.copy(home(tmp)); P.vel.set(0, 0, 0); P.pitch = 0; safe = PROTECT; sinceHurt = 99; healed = true; clearMotion(); face();
    },

    update(dt) {
      const live = playing() && P.alive, I = G.input; P.maxHp = C.hp * (G.mods?.playerHp ?? 1);
      look(live, dt); vitals(dt); if (dt <= 0) return;
      P.protected = safe = Math.max(0, safe - dt); buffer -= dt; sl.cd -= dt; sprintHeld -= dt;
      if (live) {
        if (I.pressed('Space')) buffer = BUFFER;
        if (I.pressed('KeyC')) pressCrouch();
      }
      tapT += dt; if (P.st.tac && P.st.sprint) { tacT = Math.max(0, tacT - dt / (C.tacTime * (G.mods?.tac ?? 1))); tacWait = .6; } else if ((tacWait -= dt) < 0) tacT = Math.min(1, tacT + dt * (G.mods?.tac ?? 1) / C.tacRest); P.tacLeft = tacT; P.tacK = damp(P.tacK, P.st.tac && P.st.sprint ? 1 : 0, 11, dt);
      aimState(live, dt); wishDir(live);
      if (P.ride) { P.speed = P.sprintT = P.slideT = 0; bobAmp = 0; Object.assign(P.st, { sprint: false, tac: false, slide: false, crouch: P.seat > 0, grounded: true, mantle: false }); m.on = false; eyeH = P.seat > 0 ? 1.15 : C.eye; airTop = P.pos.y; if (P.seat > 0) feel(dt); return; } // carried: vehicles.js puts us where the seat is
      const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n; for (let i = 0; i < n; i++) move(h, live);
      feel(dt);
    },

    get fov0() { return verticalFov(G.settings.fov); },
    applyCamera(cam) {
      if (P.ride && G.vehicles.camera(cam)) return;
      P.eye(cam.position); cam.position.add(camOffset(tmp2));
      const sway = P.sprintT * bobAmp; // the only rotation that is not aim: roll
      const roll = lean + sp.roll.x + sp.flR.x + (slideT * rad(6.5)) * tiltSide + Math.sin(bobPh) * rad(.55) * sway + (m.on ? Math.sin(m.t / m.len * PI) * rad(3.2) : 0);
      cam.rotation.set(P.pitch + rc.p + aimP(), P.yaw + rc.y + aimY(), roll, 'YXZ');
      // The director reads cam.fov back and only refreshes the projection when it changes it again, so do it here.
      if (Math.abs(cam.fov - P.fov) > .001) { cam.fov = P.fov; cam.updateProjectionMatrix?.(); }
    },
  };

  // Aim offsets shared by the camera and the bullets, so the crosshair never lies.
  function aimP() { const j = P.sprintT * bobAmp; return sp.flP.x * .5 + sp.nod.x + Math.sin(breath * 1.31) * breathT * .7 + Math.cos(bobPh * 2) * rad(.32) * j + (m.on ? -Math.sin(m.t / m.len * PI) * rad(5) : 0); }
  function aimY() { return Math.sin(breath * .83 + 1.3) * breathT + Math.sin(bobPh) * rad(.38) * P.sprintT * bobAmp; }
  function camOffset(o) {
    const a = bobAmp * (1 - P.adsT * .82), s = P.sprintT, x = Math.sin(bobPh) * a * lerp(.013, .03, s), y = -Math.abs(Math.sin(bobPh)) * a * lerp(.02, .046, s) + a * .012 + sp.dip.x + stepOff, z = sp.punch.x;
    return o.set(Math.cos(P.yaw) * x + Math.sin(P.yaw) * z, y, -Math.sin(P.yaw) * x + Math.cos(P.yaw) * z);
  }
  function clearMotion() {
    m.on = false; sl.t = 9; sl.cd = sl.want = 0; ghost.set(0, 0, 0); crouched = false; coyote = buffer = 0; bobAmp = stepOff = sprintT = slideT = lean = breathT = 0; eyeH = C.eye; rc.p = rc.y = rc.pT = rc.yT = rc.keepP = rc.keepY = 0; adsOn = adsHold = false; P.adsT = 0; airTop = P.pos.y;
    for (const k in sp) sp[k].x = sp[k].v = 0; Object.assign(P.st, { sprint: false, slide: false, crouch: false, ads: false, grounded: true, mantle: false }); P.fov = verticalFov(G.settings.fov);
  }
  // Beside the core on the side of the nearest iron, looking at it.
  function home(o) {
    const c = G.world?.corePos ?? tmp.set(.5, 0, .5), p = G.world?.patches?.filter?.(q => q.item === 'iron_ore').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    const a = (p ? Math.atan2(p.z - c.z, p.x - c.x) : -PI / 2) + ((P.id ?? 1) - 1) * .5; let x = c.x, z = c.z;
    for (let r = 4.4, i = 0; i < 40; i++) { const t = a + (i % 8 - (i % 8 > 4 ? 8 : 0)) * .4; r = 4.4 + Math.floor(i / 8) * .9; x = c.x + Math.cos(t) * r; z = c.z + Math.sin(t) * r; if (!G.factory?.at?.(Math.floor(x), Math.floor(z))?.def?.solid) break; }
    return o.set(x, ground(x, z), z);
  }
  function face() { const c = G.world?.corePos; if (c) { P.yaw = Math.atan2(-(P.pos.x - c.x), -(P.pos.z - c.z)); P.pitch = 0; } }

  function die(src) {
    if (P.ride) G.vehicles.leave();
    if (G.view === 'tactical') G.director.setView?.('fps');
    P.alive = false; P.st.ads = P.st.sprint = P.st.slide = false; deadT = C.respawn * (G.mods?.respawn ?? 1); P.respawnIn = deadT; m.on = false; G.bus.emit('player:die', { from: src ?? null });
  }
  function vitals(dt) {
    if (!P.alive) { if (G.state.mode !== 'play') return; deadT -= dt; P.respawnIn = Math.max(0, deadT); if (deadT <= 0) P.respawn(); return; }
    sinceHurt += dt; if (P.hp < P.maxHp && sinceHurt > C.regenDelay * (G.mods?.regenDelay ?? 1)) { P.hp = Math.min(P.maxHp, P.hp + C.regenRate * (G.mods?.regen ?? 1) * dt); if (P.hp >= P.maxHp && !healed) { healed = true; G.post?.pulse?.('heal', .35); } }
    if (P.hp > P.maxHp) P.hp = P.maxHp;
  }

  function look(live, dt) {
    const M = G.input.mouse, help = live && dt > 0 ? G.input.assist?.look(dt, P) : null; P.look.x = P.look.y = 0; if (help) { P.yaw = Math.atan2(Math.sin(P.yaw + help.yaw), Math.cos(P.yaw + help.yaw)); P.pitch = clamp(P.pitch + help.pitch, -1.52, 1.52); } if (!live || (!M.dx && !M.dy)) { turnRate = damp(turnRate, 0, 12, Math.max(dt, .001)); return; }
    const zoom = Math.tan(rad(P.fov) / 2) / Math.tan(rad(verticalFov(G.settings.fov)) / 2), k = LOOK * (G.settings.sens ?? 1) * lerp(1, zoom * (G.settings.adsSens ?? 1), P.adsT);
    const dx = -M.dx * k; let dy = -M.dy * k * (G.settings.invertY ? -1 : 1); P.look.x = dx; P.look.y = dy; turnRate = damp(turnRate, dx / Math.max(dt, .004), 14, Math.max(dt, .001));
    // Pulling down against recoil cancels the part that would have recovered anyway, so the sights do not sink afterwards.
    if (dy < 0 && rc.pT > 0) { const q = Math.min(-dy, rc.pT); rc.pT -= q; rc.p -= q; dy += q; }
    P.yaw += dx; if (P.yaw > PI) P.yaw -= 2 * PI; else if (P.yaw < -PI) P.yaw += 2 * PI; P.pitch = clamp(P.pitch + dy, -1.52, 1.52);
  }

  function aimState(live, dt) {
    const M = G.input.mouse, w = wcfg(); let want = false;
    if (live && !G.build?.active) { if (G.settings.holdAds === false && G.input.device === 'keys') { if (M.rp) adsHold = !adsHold; want = adsHold; } else want = M.r; } else adsHold = false;
    want = want && !m.on && (G.weapons?.canAds?.() ?? true) && !(P.st.slide && sl.t < .12);
    P.st.ads = want; const time = Math.max(.05, (w.adsTime ?? .2) * (G.mods?.adsTime ?? 1)); P.adsT = clamp(P.adsT + (want ? dt / time : -dt / (time * .8)), 0, 1);
    if (want !== adsOn) { adsOn = want; G.bus.emit('ads', { on: want }); }
    G.post?.set?.('ads', P.adsT);
  }
  function wishDir(live) {
    const I = G.input; let f = 0, r = 0; wish.set(0, 0, 0);
    if (live && !m.on) { f = (I.down('KeyW') ? 1 : 0) - (I.down('KeyS') ? 1 : 0); r = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0); if (I.move && (I.move.x || I.move.y)) { r = I.move.x; f = -I.move.y; } }
    const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; } wish.f = f; wish.r = r; const s = Math.sin(P.yaw), c = Math.cos(P.yaw); wish.set(-s * f + c * r, 0, -c * f - s * r);
    const W = G.weapons, trig = I.mouse.l && !G.build?.active, busy = W?.busy === true;
    const canSprint = live && f > .35 && !P.st.ads && !P.st.slide && !trig && !busy;
    if (live && I.down('ShiftLeft') && canSprint && (P.st.grounded || P.st.sprint)) { P.st.sprint = true; if (crouched) crouched = false; sprintHeld = .22; } else P.st.sprint = P.st.tac = false;
    if (live && I.pressed('ShiftLeft')) { if ((tapT < .32 || I.device !== 'keys') && tacT > .25 && P.adsT < .3) { P.st.tac = true; tapT = 9; } else tapT = 0; }
    if (P.st.tac && tacT <= 0) P.st.tac = false;
    // holding breath behind the scope
    const steady = live && P.adsT > .8 && wcfg().scope && (I.steady !== null && I.steady !== undefined ? I.steady : I.device !== 'keys' ? !tired : I.down('ShiftLeft')) && holdLeft > 0; hold = steady ? 1 : 0;
  }
  function pressCrouch() {
    if (P.st.slide) { if (sl.t > .1) { sl.cd = .12; tacT = Math.min(1, tacT + .35); } endSlide(false); sl.cd = .16; crouched = false; return; } // slide cancel: straight back to your feet, sprint partly refreshed
    if ((P.st.sprint || sprintHeld > 0) && wish.lengthSq() > .1 && sl.cd <= 0) { if (P.st.grounded) startSlide(); else sl.want = .5; crouched = true; return; }
    crouched = !crouched;
  }
  function startSlide() {
    tmp.set(P.vel.x, 0, P.vel.z); if (tmp.lengthSq() < 4) tmp.copy(wish); sl.dir.copy(tmp).normalize(); sl.t = 0; sl.v = Math.max(tmp.length(), C.sprint * .9); sl.want = 0; P.st.slide = true; P.st.sprint = false; tiltSide = wish.r < -.2 ? -1 : wish.r > .2 ? 1 : -1; bobAmp *= .3; G.bus.emit('player:slide');
  }
  function endSlide(keep) { P.st.slide = false; sl.t = 9; sl.cd = SLIDE_CD; if (!keep) return; crouched = true; if (G.input.down('ShiftLeft') && wish.f > .35) crouched = false; }

  // Height you can stand on at x,z for feet at y. Tops higher than a step are walls, not floors.
  function ground(x, z, y = P.pos.y) { const q = G.rails?.floor?.(x, z, y); if (q !== null && q !== undefined) return q; return G.world?.groundAt?.(x, z, y) ?? G.world?.heightAt?.(x, z) ?? 0; }
  const tall = (x, z) => G.world?.groundAt?.(x, z) ?? 0; // including standable things far above the feet
  function topAt(x, z) { const e = G.factory?.at?.(Math.floor(x), Math.floor(z)); return e && !e.ajar && (e.def.solid || WALKON[e.type]) ? e.def.height : 0; }
  function floorAt(x, z, y) {
    let g = ground(x, z, y); if (g > y + STEP) { const b = G.world?.heightAt?.(x, z) ?? g; g = b; }
    const r = C.radius * .75; for (let i = 0; i < 5; i++) { const t = topAt(x + (i === 1 ? r : i === 2 ? -r : 0), z + (i === 3 ? r : i === 4 ? -r : 0)); if (t > g && t <= y + STEP) g = t; }
    return g;
  }
  const height = () => crouched || P.st.slide ? 1.2 : C.height;

  function findLedge() {
    dir.copy(wish.lengthSq() > .1 ? wish : tmp.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw))).normalize(); if (dir.x * -Math.sin(P.yaw) + dir.z * -Math.cos(P.yaw) < .25) return false;
    const reach = P.st.grounded ? C.mantle : Math.min(C.mantle, 1.6), low = P.st.grounded ? STEP : .15;
    for (let d = C.radius + .1; d < C.radius + .75; d += .16) {
      const x = P.pos.x + dir.x * d, z = P.pos.z + dir.z * d, top = Math.max(topAt(x, z), tall(x, z)), h = top - P.pos.y; if (h <= low) continue; if (h > reach) return false;
      const e = G.factory?.at?.(Math.floor(x), Math.floor(z)); if (e && !e.def.solid) continue;
      for (const q of [.42, .3, .55]) { // room to stand on it?
        tmp.set(x + dir.x * q, top + .03, z + dir.z * q); if (Math.abs(Math.max(topAt(tmp.x, tmp.z), tall(tmp.x, tmp.z)) - top) > .35) continue;
        from.copy(tmp); G.factory?.collide?.(from, C.radius * .8, C.height); G.world?.collide?.(from, C.radius * .8, C.height); if (Math.hypot(from.x - tmp.x, from.z - tmp.z) > .12) continue;
        m.on = true; m.t = 0; m.h = h; m.a.copy(P.pos); m.b.copy(tmp).setY(top); const v = Math.hypot(P.vel.x, P.vel.z); m.len = (.2 + h * .15) * (v > C.walk + .5 ? .82 : 1); m.out = Math.max(wish.lengthSq() > .1 ? 3.6 : 0, v * .72); P.st.mantle = true; P.st.sprint = P.st.slide = false; sl.t = 9; crouched = false; buffer = 0; P.vel.set(0, 0, 0); sp.nod.v -= .5; G.bus.emit('player:mantle', { height: h }); return true;
      }
      return false;
    }
    return false;
  }

  function move(h, live) {
    const st = P.st, w = wcfg(), I = G.input;
    if (m.on) {
      m.t += h; const k = Math.min(1, m.t / m.len), up = 1 - Math.pow(1 - Math.min(1, k / .68), 2.2), go = smoothstep(k, .42, 1); P.pos.set(lerp(m.a.x, m.b.x, go), lerp(m.a.y, m.b.y, up) + Math.sin(k * PI) * .06, lerp(m.a.z, m.b.z, go)); P.mantleT = k;
      if (k >= 1) { m.on = false; P.mantleT = 0; st.mantle = false; st.grounded = true; airTop = P.pos.y; tmp.set(m.b.x - m.a.x, 0, m.b.z - m.a.z).normalize(); P.vel.set(tmp.x * m.out, 0, tmp.z * m.out); sp.dip.v -= .25; } return;
    }
    // jump
    coyote = st.grounded ? COYOTE : coyote - h;
    if (live && buffer > 0) {
      if (st.grounded && crouched && !st.slide && !findLedge()) { crouched = false; buffer = 0; }
      else if (m.on || findLedge()) return;
      else if (coyote > 0) { buffer = coyote = 0; const s = Math.hypot(P.vel.x, P.vel.z); if (st.slide) { endSlide(false); const cap = C.sprint * 1.14; if (s > cap) { P.vel.x *= cap / s; P.vel.z *= cap / s; } } crouched = false; P.vel.y = C.jump; G.factory?.beltPush?.(P.pos.x, P.pos.z, push); if (st.grounded && P.pos.y > .2) { P.vel.x += push.x; P.vel.z += push.z; } st.grounded = false; airTop = P.pos.y; sp.dip.v -= .35; sp.nod.v += .25; G.bus.emit('player:jump'); }
    } else if (live && !st.grounded && I.down('Space') && wish.lengthSq() > .1 && P.vel.y < 3 && findLedge()) return;

    // horizontal
    const back = wish.f < -.1 ? .86 : 1, base = (st.sprint ? (st.tac ? C.tac : C.sprint) : crouched ? lerp(C.crouch, C.crouch * .85, P.adsT) : lerp(C.walk, C.ads, P.adsT)) * (w.move ?? 1) * back * (G.mods.moveSpeed ?? 1);
    if (st.slide) {
      sl.t += h; const k = sl.t / C.slideTime; sl.v = k < .1 ? Math.max(sl.v, lerp(sl.v, C.slide, k * 10)) : Math.max(C.crouch, C.slide - (C.slide - C.walk * .95) * Math.pow(k, 1.5));
      if (wish.lengthSq() > .1) sl.dir.addScaledVector(wish, h * 1.1).normalize(); P.vel.x = sl.dir.x * sl.v; P.vel.z = sl.dir.z * sl.v; if (k >= 1 || !live) endSlide(true); else if (!st.grounded && sl.t > .2) endSlide(true);
    } else if (st.grounded) {
      const tx = wish.x * base, tz = wish.z * base, dx = tx - P.vel.x, dz = tz - P.vel.z, l = Math.hypot(dx, dz), sp0 = Math.hypot(P.vel.x, P.vel.z), a = (st.sprint && sp0 > C.walk * .9 ? C.accel * .36 : C.accel) * h; // the last bit of a sprint takes effort
      if (l <= a) { P.vel.x = tx; P.vel.z = tz; } else { P.vel.x += dx / l * a; P.vel.z += dz / l * a; }
      if (sl.want > 0) { sl.want -= h; if (sp0 > C.walk && sl.cd <= 0) startSlide(); }
    } else if (wish.lengthSq() > .01) {
      const s0 = Math.hypot(P.vel.x, P.vel.z), top = Math.max(s0, base), tx = wish.x * top, tz = wish.z * top, dx = tx - P.vel.x, dz = tz - P.vel.z, l = Math.hypot(dx, dz), a = C.airAccel * h; if (l > 1e-5) { const k = Math.min(1, a / l); P.vel.x += dx * k; P.vel.z += dz * k; }
      const s1 = Math.hypot(P.vel.x, P.vel.z); if (s1 > top) { P.vel.x *= top / s1; P.vel.z *= top / s1; }
    }
    // belts carry whoever stands on them
    let bx = 0, bz = 0; if (st.grounded && P.pos.y > .2 && P.pos.y < 1) { G.factory?.beltPush?.(P.pos.x, P.pos.z, push.set(0, 0, 0)); bx = push.x || 0; bz = push.z || 0; }
    const ox = P.pos.x, oz = P.pos.z, oy = P.pos.y; P.pos.x += (P.vel.x + bx) * h; P.pos.z += (P.vel.z + bz) * h;
    // walls
    const mx = P.pos.x, mz = P.pos.z, line = G.rails?.inside?.(P.pos), h1 = !G.rails?.riding && G.factory?.collide?.(P.pos, C.radius, height()), h2 = !line && G.world?.collide?.(P.pos, C.radius, height()), h4 = G.rails?.block?.(P.pos, C.radius), h3 = G.vehicles?.block(P.pos, C.radius), hit = h1 || h2 || h3 || h4;
    if (hit || P.pos.x !== mx || P.pos.z !== mz) unstick(P.pos.x - mx, P.pos.z - mz);
    const lim = (G.world?.half ?? 130) - 1.5; P.pos.x = clamp(P.pos.x, -lim, lim); P.pos.z = clamp(P.pos.z, -lim, lim);
    let f = floorAt(P.pos.x, P.pos.z, P.pos.y); if (f > P.pos.y + STEP + .25) { P.pos.x = ox; P.pos.z = oz; P.vel.x = P.vel.z = 0; f = floorAt(ox, oz, oy); if (f > P.pos.y + STEP + .25) P.pos.y = f; } // inside terrain: come up for air
    // vertical
    if (st.grounded) {
      if (P.pos.y - f > (st.slide ? .75 : .5) || P.vel.y > 0) { st.grounded = false; airTop = P.pos.y; if (P.vel.y <= 0) P.vel.y = 0; }
      else { if (Math.abs(f - P.pos.y) > .001) { const d = f - P.pos.y; if (Math.abs(d) > .04) stepOff = clamp(stepOff - d, -.7, .7); P.pos.y = f; } P.vel.y = 0; }
    }
    if (!st.grounded) {
      P.vel.y = Math.max(-42, P.vel.y - C.gravity * (P.vel.y < 0 ? 1.12 : 1) * h); P.pos.y += P.vel.y * h; airTop = Math.max(airTop, P.pos.y); P.air += h;
      if (P.pos.y <= f && P.vel.y <= 0) {
        const v = -P.vel.y; P.pos.y = f; P.vel.y = 0; st.grounded = true; P.air = 0;
        if (v > 1.2) { sp.dip.v -= Math.min(1.9, v * .145); sp.nod.v -= Math.min(.9, v * .05); sp.roll.v += (G.rng() - .5) * v * .03; P.landed = v; G.bus.emit('player:land', { speed: v }); if (v > 17) P.damage((v - 17) * 9, null, 'fall'); }
      } else if (P.pos.y < -30) P.respawn();
    } else P.air = 0;
  }
  // After a push of (px,pz): lose only the speed that ran into the wall, and leave places nobody can stand.
  function unstick(px, pz) {
    const l = Math.hypot(px, pz); if (l > 1e-6) { const nx = px / l, nz = pz / l, vn = P.vel.x * nx + P.vel.z * nz; if (vn < 0) { P.vel.x -= vn * nx; P.vel.z -= vn * nz; if (P.st.slide) { const dn = sl.dir.x * nx + sl.dir.z * nz; if (dn < -.7) endSlide(true); else sl.dir.set(sl.dir.x - dn * nx, 0, sl.dir.z - dn * nz).normalize(); } } }
    const e = G.factory?.at?.(Math.floor(P.pos.x), Math.floor(P.pos.z)), inside = !!e?.def.solid && !e.ajar && e.def.height > P.pos.y + .05;
    if (!inside) { // pinched between rocks: normally just walk out; only step in when it lasts
      from.copy(P.pos); G.factory?.collide?.(from, C.radius - .02, height()); G.world?.collide?.(from, C.radius - .02, height());
      if (Math.hypot(from.x - P.pos.x, from.z - P.pos.z) <= .05) { pinched = 0; return; } pinched += 1 / 120; if (pinched < .8) return;
    }
    pinched = 0;
    // wedged between things (someone built here): nearest free spot, or on top of whatever this is
    const y = Math.max(topAt(P.pos.x, P.pos.z), ground(P.pos.x, P.pos.z));
    for (let r = .3; r < 7; r += .35) for (let i = 0; i < 12; i++) { const t = i / 12 * 2 * PI; from.set(P.pos.x + Math.cos(t) * r, P.pos.y, P.pos.z + Math.sin(t) * r); if (!G.factory?.collide?.(from, C.radius, C.height) && !G.world?.collide?.(from, C.radius, C.height) && Math.abs(ground(from.x, from.z) - P.pos.y) < 1.2) { stepSlide(from); return; } }
    if (y <= 3) P.pos.y = y;
  }

  // Relocate the body but let the eyes catch up, so a push-out never reads as a teleport.
  function stepSlide(to) { ghost.x += P.pos.x - to.x; ghost.z += P.pos.z - to.z; P.pos.copy(to); }

  // Camera springs, bob, footsteps, breathing, field of view.
  function feel(dt) {
    const st = P.st, w = wcfg(), hs = Math.hypot(P.vel.x, P.vel.z), walk = st.grounded && !st.slide && !m.on; P.speed = hs;
    st.crouch = crouched && !st.slide; sprintT = damp(sprintT, st.sprint && hs > C.walk * .8 ? 1 : 0, st.sprint ? 9 : 13, dt); P.sprintT = sprintT; slideT = damp(slideT, st.slide ? 1 : 0, 13, dt); P.slideT = slideT;
    eyeH = damp(eyeH, st.slide ? C.crouchEye - .16 : crouched ? C.crouchEye : m.on ? C.eye - Math.sin(Math.min(1, m.t / m.len) * PI) * .5 : C.eye, st.slide ? 16 : 13, dt); stepOff = damp(stepOff, 0, 13, dt); ghost.x = damp(ghost.x, 0, 10, dt); ghost.z = damp(ghost.z, 0, 10, dt);
    // stride: phase advances with distance, a foot lands every half turn
    const stride = st.sprint ? 2.05 : crouched ? 1.25 : 1.62, on = walk && hs > .6; bobAmp = damp(bobAmp, on ? clamp(hs / C.walk, .35, 1.1) : 0, on ? 8 : 11, dt);
    if (on) { const a = bobPh; bobPh += hs * dt / stride * PI; if (Math.floor(bobPh / PI) !== Math.floor(a / PI)) step(st.sprint); } else if (bobAmp < .02) bobPh = Math.round(bobPh / PI) * PI;
    if (bobPh > 4 * PI) bobPh -= 4 * PI; P.bob.phase = bobPh; P.bob.amp = bobAmp;
    // recoil settles
    rc.since += dt; const q = 1 - Math.exp(-34 * dt); rc.p += (rc.pT - rc.p) * q; rc.y += (rc.yT - rc.y) * q; const kp = rc.keepP * q, ky = rc.keepY * q; P.pitch = clamp(P.pitch + kp, -1.52, 1.52); P.yaw += ky; rc.keepP -= kp; rc.keepY -= ky;
    const rest = Math.max(.07, 60 / (w.rof || 600) * 1.25); if (rc.since > Math.min(.3, rest)) { rc.pT = damp(rc.pT, 0, 10.5, dt); rc.yT = damp(rc.yT, 0, 10.5, dt); }
    for (const k in sp) tick(sp[k], dt);
    const side = (P.vel.x * Math.cos(P.yaw) - P.vel.z * Math.sin(P.yaw)) / C.walk; lean = damp(lean, -clamp(side, -1.6, 1.6) * rad(.95) * (1 - P.adsT * .6) + clamp(turnRate, -9, 9) * rad(.12) * (1 - P.adsT), 9, dt);
    // breathing: only noticeable behind sights, more through the scope
    breath += dt * (1 + (sinceHurt < 3 ? .5 : 0)); tired = holdLeft <= 0 || tired && holdLeft < 2; if (hold) holdLeft = Math.max(0, holdLeft - dt); else holdLeft = Math.min(4, holdLeft + dt * .7); P.breath = holdLeft / 4; breathT = damp(breathT, P.adsT * rad(w.scope ? .2 : .055) * (hold ? .06 : 1) * (crouched ? .6 : 1) * (1 + Math.min(1, hs) * .6), hold ? 9 : 4, dt);
    // lens
    const base = verticalFov(G.settings.fov), aimF = verticalFov(Math.min(w.adsFov ?? 55, G.settings.fov)), e = smoothstep(P.adsT, 0, 1), k = rad(base + sprintT * 3.4 + P.tacK * 3.2 + slideT * 5.5) / 2; P.fov = 2 * Math.atan(lerp(Math.tan(k), Math.tan(rad(aimF) / 2), e)) * 180 / PI;
  }
  function step(sprint) {
    const e = P.pos.y > .2 ? G.factory?.at?.(Math.floor(P.pos.x), Math.floor(P.pos.z)) : null; let surface = 'snow';
    if (e) surface = 'metal'; else { eyeV.copy(P.pos); eyeV.y += .5; const h = G.world?.raycast?.(eyeV, fwd.set(0, -1, 0), 1.2); surface = h?.surface ?? lastSurface; } lastSurface = surface; stepSide = 1 - stepSide;
    sp.dip.v -= sprint ? .085 : .03; G.bus.emit('player:step', { surface, sprint: !!sprint, foot: stepSide });
  }
  G.bus.on('mode', ({ mode }) => { if (mode === 'menu') { P.adsT = 0; adsOn = false; } });
  G.bus.on('enemy:kill', ({ weapon, by, src }) => { if (weapon === 'melee' && src === 'player' && (by == null || by === (G.players?.localId ?? 1)) && P.alive && G.mods?.lifesteal > 0) P.hp = Math.min(P.maxHp, P.hp + G.mods.lifesteal); });
  return P;
}
