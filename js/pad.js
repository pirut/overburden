// Controllers. The moment one is used the thumb buttons leave the screen, every hint names the controller's own buttons, and
// menus can be walked without touching anything. The first touch, key or mouse movement brings the other controls back.
// Like touch.js this only feeds G.input, so the rest of the game never knows.
import { el, svg, cls, show, tr, gun, padMark, pads, rekey, spoken, N } from './ui-kit.js';

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, MENU = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
export const PAD_DEFAULTS = { padSens: 1, padRumble: true, scGyro: 'grip', scGyroSens: 2, scPad: 1, scStick: 'look', scFeel: 1, scSteer: false, scRest: true, scL4: 'use', scL5: 'last', scR4: 'jump', scR5: 'crouch' };
// What a back button can be. The number is the button it stands in for, so a hold works wherever a hold means something.
export const BACK = { jump: ['Jump', 0], crouch: ['Crouch or slide', 1], use: ['Reload or use', 2], gun: ['Next gun', 3], last: ['Last gun', 'KeyQ'], nade: ['Grenade', 5], melee: ['Melee', 11], run: ['Run', 10], build: ['Building tool', 4], factory: ['Factory view', 12], map: ['Map', 8], research: ['Research', 'research'], nv: ['Goggles', 'KeyJ'], none: ['Nothing', null] };

export function createPad(G, U) {
  const I = G.input, M = I.mouse, set = G.settings, C = G.cfg; for (const k in PAD_DEFAULTS) set[k] ??= PAD_DEFAULTS[k];
  const raw = new Array(17).fill(false), was = new Array(17).fill(false), now = new Array(17).fill(false), since = new Array(17).fill(0), ax = { lx: 0, ly: 0, rx: 0, ry: 0 }, bar = el('div', 'padbar');
  let index = -1, clock = 0, mode = '', run = false, boost = 0, useHeld = false, reloadDue = false, rep = 0, repDir = null, last = null, mapped = new Set(), quiet = 0, told = false, barSig = '';
  const on = b => now[b], hit = b => now[b] && !was[b], off = b => !now[b] && was[b], held = b => now[b] ? clock - since[b] : 0;
  const SC = U.steam, sx = SC.x, cursor = el('i', 'padcursor'), wheel = el('div', 'gunwheel'); let steam = false, mv = SC.take(), cx = innerWidth / 2, cy = innerHeight / 2, curT = 0, free = false; cursor.hidden = wheel.hidden = true;
  const P = { el: [bar, wheel, cursor], get active() { return I.device === 'pad'; }, get present() { return index >= 0; }, poll, rumble, name: '' };

  // ---------------------------------------------------------------- who is in charge of the screen
  P.take = () => { if (I.device === 'pad') return; I.device = 'pad'; I.unlock(); changed(); };
  P.give = to => { if (I.device === to) return; release(); I.device = to; changed(); };
  function changed() {
    const d = I.device; pads.on = d === 'pad'; spoken.on = d === 'pad' ? 'pad' : d === 'touch' ? 'touch' : ''; spoken.rev++; const root = document.getElementById('ui'); cls(root, 'touch', d === 'touch'); cls(root, 'padded', d === 'pad'); document.documentElement.classList.toggle('padplay', d === 'pad'); rekey(root); barSig = ''; if (d !== 'touch') U.touch?.drop(); G.bus.emit('input:device', { device: d }); dispatchEvent(new Event('resize'));
    if (d === 'pad') focusSoon(); else document.querySelector('.padfocus')?.classList.remove('padfocus');
  }
  if (I.touch) addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && I.device === 'pad') P.give('touch'); }, true);
  else { const back = () => { if (I.device === 'pad' && !(SC.connected && performance.now() - SC.used < 700)) P.give('keys'); }; addEventListener('keydown', e => { if (e.isTrusted) back(); }, true); addEventListener('mousedown', e => { if (e.isTrusted) back(); }, true); addEventListener('mousemove', e => { if (e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) back(); }); }
  addEventListener('gamepadconnected', e => { U.toast('Controller connected', 'good', 'pad'); index = e.gamepad.index; name(e.gamepad); if (I.touch) P.take(); });
  addEventListener('gamepaddisconnected', e => { if (e.gamepad.index !== index) return; index = -1; const mine = I.device === 'pad'; if (mine) { P.give(I.touch ? 'touch' : 'keys'); if (G.state.mode === 'play' && !U.blocking) { G.pause(); if (!U.blocking) U.open('pause'); } } U.toast('Controller disconnected', 'warn', 'pad'); });
  function name(g) { P.name = g.id; const s = /054c|dualsense|dualshock|playstation|sony/i.test(g.id) || /^wireless controller/i.test(g.id); if (s !== pads.sony) { pads.sony = s; spoken.rev++; rekey(document.getElementById('ui')); barSig = ''; } }

  // A Steam Controller speaks through steam.js instead.
  G.bus.on('steam:on', () => { SC.used = performance.now(); index = -1; pads.steam = true; pads.sony = false; spoken.rev++; rekey(document.getElementById('ui')); U.toast('Steam Controller connected', 'good', 'pad'); if (I.device === 'pad') barSig = ''; SC.tone(3, 180, 60); setTimeout(() => SC.tone(3, 270, 90), 90); });
  G.bus.on('steam:off', () => { pads.steam = false; spoken.rev++; rekey(document.getElementById('ui')); const mine = steam && I.device === 'pad'; steam = false; if (mine) { P.give(I.touch ? 'touch' : 'keys'); if (G.state.mode === 'play' && !U.blocking) { G.pause(); if (!U.blocking) U.open('pause'); } } U.toast('Steam Controller disconnected', 'warn', 'pad'); });
  let low = 101; SC.warn = () => { const b = SC.battery; if (b === null || SC.charging) { low = 101; return; } for (const at of [15, 5]) if (b <= at && low > at) { low = at; U.toast(`Steam Controller battery at ${b}%`, 'warn', 'battery'); } };

  // ---------------------------------------------------------------- reading it
  const dead = (x, y, d = .13) => { const l = Math.hypot(x, y); if (l < d) return [0, 0, 0]; const k = Math.min(1, (l - d) / (.97 - d)); return [x / l * k, y / l * k, k]; };
  const press = (c, b) => { if (!mapped.has(c)) { mapped.add(c); I.press(c); } }, let_ = c => { if (mapped.delete(c)) I.release(c); }, hold = (c, yes) => yes ? press(c) : let_(c), tap = c => { I.press(c); I.next.push(() => I.release(c)); };
  function release() { for (const c of [...mapped]) let_(c); if (M.l) { M.l = false; M.lr = true; } if (M.r) { M.r = false; M.rr = true; } M.m = false; if (I.move) I.move.x = I.move.y = 0; run = useHeld = reloadDue = false; }
  function poll(dt) {
    let g = steam = SC.connected; if (steam) { g = SC.pad; mv = SC.take(); SC.warn(); } else g = null; if (!g) try { const L = navigator.getGamepads?.() ?? []; g = L[index]?.connected ? L[index] : null; if (!g) for (const q of L) if (q?.connected && q.buttons.length > 9) { g = q; index = q.index; name(q); break; } } catch { /* not allowed here */ } if (!g) return; clock += dt;
    for (let i = 0; i < 17; i++) { const b = g.buttons[i], v = b ? b.pressed || b.value > (i === LT || i === RT ? .35 : .5) : false; raw[i] = v; } if (steam) extras(raw); for (let i = 0; i < 17; i++) { was[i] = now[i]; now[i] = raw[i]; if (now[i] && !was[i]) since[i] = clock; }
    [ax.lx, ax.ly] = dead(N(g.axes[0]), N(g.axes[1])); [ax.rx, ax.ry, ax.r] = dead(N(g.axes[2]), N(g.axes[3]), .1);
    if (I.device !== 'pad') { if (!now.some((v, i) => v && !was[i]) && Math.hypot(ax.lx, ax.ly) < .5 && Math.hypot(ax.rx, ax.ry) < .5 && !(steam && Math.hypot(mv.rx, mv.ry, mv.lx, mv.ly) > .02)) return; P.take(); for (let i = 0; i < 17; i++) was[i] = now[i]; }
    if (steam && (now.some(v => v) || ax.r || ax.lx || ax.ly || mv.rx || mv.ry || mv.lx || mv.ly || sx.R.on || sx.L.on)) SC.used = performance.now(); if (steam && resting(dt)) return;
    if (now.some((v, i) => v && !was[i])) { G.audio.unlock?.(); sound(); }
    const play = G.state.mode === 'play' && !U.blocking, m = !play ? 'menu' : U.tactical ? 'tac' : G.player.ride && G.player.seat === 0 ? G.player.ride.kind === 'heli' ? 'fly' : 'ride' : G.build.active ? 'build' : 'foot'; if (m !== mode) { const old = mode; mode = m; release(); quiet = .12; if (m === 'menu') focusSoon(); else if (old === 'menu') for (let i = 0; i < 17; i++) was[i] = now[i]; } quiet -= dt;
    if (I.device === 'pad') I.steady = steam ? sx.ltc : null; if (mode !== 'foot' && mode !== 'build') show(wheel, false); I.move ??= { x: 0, y: 0 }; ({ menu, tac, ride, fly, build, foot })[m](dt); hints(); P.pulse(dt);
  }
  // A phone gives no sound until the glass has been touched once, and a controller does not count.
  function sound() { if (told || !I.touch) return; if (G.audio.running === false) { told = true; U.toast('Tap the screen once to turn the sound on', 'info', 'sound'); } }

  // ---------------------------------------------------------------- what only a Steam Controller has
  const tapped = { l4: false, r4: false, l5: false, r5: false, qam: false, steam: false, R: false, L: false, rtc: false };
  function extras(r) { // back buttons and trackpad clicks stand in for buttons, so holding them means the same thing
    const play = mode && mode !== 'menu', edge = {}; for (const k in tapped) { const v = k === 'R' ? sx.R.click : k === 'L' ? sx.L.click : sx[k]; edge[k] = v && !tapped[k]; tapped[k] = v; }
    if (play && mode !== 'tac') { for (const k of ['l4', 'l5', 'r4', 'r5']) { const a = BACK[set['sc' + k.toUpperCase()]]?.[1]; if (typeof a === 'number') { if (sx[k]) r[a] = true; } else if (edge[k] && (a === 'KeyQ' || a === 'KeyJ')) tap(a); else if (edge[k] && a === 'research') U.open('research'); } if (sx.R.click && mode === 'foot') r[R3] = true; }
    else if (mode === 'tac') { if (sx.R.click) r[A] = true; if (sx.L.click && SC.kind !== 2015) r[X] = true; if (sx.l4) r[LB] = true; if (sx.r4) r[RB] = true; if (sx.r5) r[Y] = true; if (edge.l5 && G.build.sel) tap('KeyR'); }
    if (edge.qam && I.device === 'pad' && G.state.mode === 'play') U.top?.name === 'research' ? U.close() : !U.blocking && U.open('research'); if (edge.steam && mode && mode !== 'menu') r[MENU] = true; if (edge.R || edge.L) SC.click(edge.R ? 2 : 1);
  }
  // Put down: nothing held, nothing touched, for a few seconds. A game on your own waits for you.
  let gripped = false, away = 0; function resting(dt) {
    if (SC.kind === 2015) return false; if (sx.lg || sx.rg) { gripped = true; away = 0; return false; } const idle = gripped && !now.some(v => v) && !sx.lst && !sx.rst && !sx.L.on && !sx.R.on && !ax.r && !ax.lx && !ax.ly; away = idle ? away + dt : 0;
    if (set.scRest !== false && away > 3.5 && G.state.mode === 'play' && !U.blocking && !G.net.online && I.device === 'pad') { away = 0; gripped = false; G.pause(); if (!U.blocking) U.open('pause'); U.toast('Paused while the controller is down', 'info', 'rest'); return true; } return false;
  }
  const counts = r => r / (.0021 * (G.settings.sens || 1)); // radians to what a mouse would have sent
  // The right trackpad turns you like a ball under the thumb: exact when slow, further when quick, and it rolls on when you flick
  // and let go. Resting some weight on it, short of a click, slows it for a fine correction.
  const ball = { x: 0, y: 0, roll: 0, step: 0 }; function trackpad(dt) {
    const t = sx.R, k = 1.5 * (set.scPad ?? 1); if (t.on && ball.roll) ball.x = ball.y = ball.roll = 0; let x = mv.rx, y = mv.ry; if (x || y) { const v = Math.hypot(x, y) / Math.max(dt, .004), press = t.clickAt > .05 && t.p > t.clickAt * .55 && !t.click ? .45 : 1, g = k * press * (1 + Math.min(.55, Math.max(0, v - 2.2) * .1)); x *= g; y *= g; const q = Math.min(1, dt * 18); ball.x += (x / Math.max(dt, .004) - ball.x) * q; ball.y += (y / Math.max(dt, .004) - ball.y) * q; }
    else if (t.on) { ball.x *= .7; ball.y *= .7; }
    else { const v = Math.hypot(ball.x, ball.y); if (!ball.roll && v > 2.4) ball.roll = 1; if (ball.roll && (v < .12 || ax.r || M.r && !M.rp && G.player.adsT > .5)) ball.x = ball.y = ball.roll = 0; if (ball.roll) { const f = Math.exp(-dt * 4.2); x = ball.x * dt; y = ball.y * dt; ball.x *= f; ball.y *= f; } else ball.x = ball.y = 0; }
    if (!x && !y) return; M.dx += counts(x); M.dy += counts(y) * .85; ball.step += Math.hypot(x, y); if (ball.step > .16) { ball.step = 0; SC.tick(2, t.on ? -4 : -10); }
  }
  // The gyro adds the small, exact movements. Grip sense switches it: open a hand to move the controller without turning.
  function gyro() { const m = set.scGyro ?? 'grip', aim = (G.player.adsT ?? 0) > .4, go = m === 'always' || m === 'aim' && aim || m === 'touch' && (aim || sx.rst || sx.R.on) || m === 'grip' && sx.lg && sx.rg; if (!go || !mv.yaw && !mv.pitch) return; const k = (set.scGyroSens ?? 2) * Math.PI / 180; M.dx -= counts(mv.yaw * k); M.dy -= counts(mv.pitch * k); }
  // Flick stick: push the right stick and you face that way at once, roll it round and you turn with it.
  const flick = { on: false, last: 0, left: 0 }; function flicked(dt) { const m = Math.hypot(ax.rx, ax.ry), a = Math.atan2(ax.rx, -ax.ry), wrap = v => Math.atan2(Math.sin(v), Math.cos(v)); if (m > .85) { if (!flick.on) { flick.on = true; flick.left = a; } else turnBy(wrap(a - flick.last)); flick.last = a; } else flick.on = false; if (flick.left) { const s = Math.abs(flick.left) < .004 ? flick.left : flick.left * (1 - Math.exp(-dt * 26)); flick.left -= s; if (Math.abs(flick.left) < .004) flick.left = 0; turnBy(s); } }
  const turnBy = r => { G.player.yaw -= r; };
  // The left trackpad is a wheel of your guns: slide to one, press to take it. In the middle: the one you had before.
  let pickAt = -2, wheelSig = ''; function guns() {
    const t = sx.L, own = G.weapons.owned ?? [], on = t.on && SC.kind !== 2015 && own.length > 1; show(wheel, on); if (!on) { pickAt = -2; return; } const sig = own.join() + G.weapons.cur; if (sig !== wheelSig) { wheelSig = sig; wheel.replaceChildren(...own.map((id, i) => { const n = el('span', id === G.weapons.cur ? 'cur' : '', svg(gun(id)), el('b', '', C.WEAPONS[id].name)), a = i / own.length * Math.PI * 2; n.style.transform = `translate(-50%,-50%) translate(${(Math.sin(a) * (own.length > 5 ? 12.4 : 8.6)).toFixed(2)}rem,${(-Math.cos(a) * (own.length > 5 ? 8.6 : 6.4)).toFixed(2)}rem)`; return n; })); }
    const r = Math.hypot(t.x, t.y), i = r < .32 ? -1 : Math.round(((Math.atan2(t.x, -t.y) / (Math.PI * 2) + 1) % 1) * own.length) % own.length; if (i !== pickAt) { if (pickAt !== -2) SC.tick(1); pickAt = i; [...wheel.children].forEach((n, j) => n.classList.toggle('on', j === i)); }
    if (hitL) { if (i < 0) tap('KeyQ'); else G.weapons.equip(own[i]); }
  }
  let slid = 0, hitL = false, leftWas = false; function slide(t, unit, f) { if (!t.on) { slid = 0; return; } slid += mv.lx; if (Math.abs(slid) > unit) { f(Math.sign(slid)); SC.tick(1); slid -= Math.sign(slid) * unit; } }

  // ---------------------------------------------------------------- on foot
  // Fine near the middle, fast at the edge, and a moment at full tilt speeds it up for turning round.
  function look(dt, k = 1) { if (steam) { hitL = sx.L.click && !leftWas; leftWas = sx.L.click; trackpad(dt); gyro(); if (set.scStick === 'flick' && (G.player.adsT ?? 0) < .4) { flicked(dt); return; } } const aim = G.player.adsT ?? 0, full = ax.r > .93; boost += ((full ? 1 : 0) - boost) * Math.min(1, dt * (full ? 4.5 : 14)); const curve = ax.r > 0 ? Math.pow(ax.r, 1.75) / ax.r : 0, sp = 1250 * (set.padSens ?? 1) * k * (1 + boost * .85 * (1 - aim)) * (1 - aim * .12) * dt; M.dx += ax.rx * curve * sp; M.dy += ax.ry * curve * sp * .72; }
  const trigger = (b, k) => { const p = on(b) && quiet <= 0; if (p && !M[k]) { M[k] = true; M[k + 'p'] = true; } else if (!p && M[k]) { M[k] = false; M[k + 'r'] = true; } };
  const trigger2 = (p, k) => { if (p && !M[k]) { M[k] = true; M[k + 'p'] = true; } else if (!p && M[k]) { M[k] = false; M[k + 'r'] = true; } }; // a trigger with two stages: half way the roof gun, all the way the main gun
  const full = () => { const W = G.weapons, w = W.cur; return N(W.mag?.[w]) >= N(W.magOf?.(w), 1) || W.reloading !== null; };
  function use() { // tap: reload, or use when there is nothing to reload. Hold: always use, which is also how you repair
    const can = !!U.prompt; if (hit(X)) { reloadDue = true; if (can && full()) { reloadDue = false; useHeld = true; press('KeyE'); } } if (reloadDue && can && held(X) > .22) { reloadDue = false; useHeld = true; press('KeyE'); } if (off(X)) { if (reloadDue) tap('KeyR'); reloadDue = false; if (useHeld) let_('KeyE'); useHeld = false; }
  }
  function walk() { I.move.x = ax.lx; I.move.y = ax.ly; if (hit(L3)) run = true; if (ax.ly > -.45 || M.r || M.l) run = false; hold('ShiftLeft', run); hold('Space', on(A) && quiet <= 0); if (hit(B)) tap('KeyC'); }
  function common() { if (hit(MENU)) { G.pause(); if (!U.blocking) U.open('pause'); } else if (hit(UP)) tap('Tab'); else if (G.net.online) { hold('KeyY', held(VIEW) > .3); if (off(VIEW) && clock - since[VIEW] < .3) U.open('map'); } else if (on(VIEW) && held(VIEW) > .7 && held(VIEW) - G.time.real <= .7) tap('KeyN'); else if (off(VIEW) && clock - since[VIEW] < .7) U.open('map'); }
  function foot(dt) { walk(); look(dt); if (steam) guns(); trigger(LT, 'r'); trigger(RT, 'l'); use(); if (hit(Y)) M.wheel += 1; hold('KeyG', on(RB)); if (hit(R3)) tap('KeyF'); if (hit(LB)) tap('KeyB'); [[LEFT, 'KeyZ'], [DOWN, 'KeyX'], [RIGHT, 'KeyV']].forEach(([b, c]) => { if (hit(b)) tap(c); }); common(); }
  // the tool out, in first person
  function build(dt) { walk(); look(dt); if (steam) slide(sx.L, .3, step); trigger(RT, 'l'); trigger(LT, 'r'); if (hit(X)) tap('KeyR'); if (hit(Y)) tap(G.plans.mode === 'paste' ? 'KeyF' : 'KeyQ'); if (hit(LB) || hit(B) && false) tap('KeyB'); if (hit(RIGHT) || hit(RB)) step(1); if (hit(LEFT)) step(-1); if (hit(DOWN)) section(1); common(); }
  function ride(dt) { const lean = steam && set.scSteer && sx.lg && sx.rg ? Math.sign(sx.tilt) * Math.max(0, Math.abs(sx.tilt) - 4) / 32 : 0; I.move.x = Math.max(-1, Math.min(1, ax.lx + lean)); I.move.y = ax.ly; hold('ShiftLeft', Math.hypot(ax.lx, ax.ly) > .9); look(dt, .8); if (steam && C.VEHICLES.yours[G.player.ride.kind]?.shells) { trigger2(sx.rtc, 'l'); hold('KeyF', on(RB) || on(R3) || on(RT) && !sx.rtc); } else { trigger(RT, 'l'); hold('KeyF', on(RB) || on(R3)); } trigger(LT, 'r'); hold('Space', on(A)); if (hit(X) && quiet <= 0) tap('KeyE'); common(); }
  // Flying: A climbs, B comes down, Y works the hook, RB fires rockets if there are any
  function fly(dt) { I.move.x = ax.lx; I.move.y = ax.ly; hold('ShiftLeft', Math.hypot(ax.lx, ax.ly) > .9); look(dt, .8); trigger(RT, 'l'); trigger(LT, 'r'); hold('Space', on(A)); hold('KeyC', on(B)); hold('KeyG', on(RB)); if (hit(Y)) tap('KeyF'); if (hit(X) && quiet <= 0) tap('KeyE'); common(); }

  // ---------------------------------------------------------------- the factory view: the hand stays in the middle, the view moves under it
  const line = () => ['copy', 'cut', 'paste', ...Object.keys(C.BUILD_CATS).flatMap(c => G.build.types.filter(t => C.BUILDINGS[t].cat === c))];
  const inHand = () => G.plans.mode ?? G.build.sel, pick = id => { if (id === 'copy' || id === 'cut' || id === 'paste') G.plans.start(id); else G.build.select(id); G.audio.play?.('ui_hover', { vol: .5 }); };
  function step(d) { const L = line(), i = L.indexOf(inHand() ?? last); let n = i < 0 ? 3 : (i + d + L.length) % L.length; if (!inHand() && i >= 0) n = i; if (L[n] === 'paste' && !G.plans.clip) n = (n + d + L.length) % L.length; last = L[n]; pick(last); }
  function section(d) { const cats = Object.keys(C.BUILD_CATS).filter(c => G.build.types.some(t => C.BUILDINGS[t].cat === c)), i = cats.indexOf(C.BUILDINGS[G.build.sel]?.cat), c = cats[(i + d + cats.length) % cats.length]; last = G.build.types.find(t => C.BUILDINGS[t].cat === c); if (last) pick(last); }
  function tac(dt) {
    const W_ = innerWidth, H_ = G.app.height(); if (steam) hand(dt, W_, H_); M.px = cx; M.py = cy; M.x = cx / W_ * 2 - 1; M.y = 1 - cy / H_ * 2; tr(cursor, `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px)`); const l = Math.hypot(ax.lx, ax.ly), k = l ? Math.pow(l, 1.6) / l : 0, sp = 760 * dt * k; if (l) { M.m = true; M.dx -= ax.lx * sp; M.dy -= ax.ly * sp; } else if (!pushing) M.m = false;
    if (Math.abs(ax.ry) > .15) M.wheel += ax.ry * dt * 7; trigger(A, 'l'); trigger(X, 'r'); if (hit(LB)) step(-1); if (hit(RB)) step(1); if (hit(LEFT)) section(-1); if (hit(RIGHT)) section(1); if (hit(RT)) tap('KeyR'); if (hit(LT)) { press('ShiftLeft'); tap('KeyR'); I.next.push(() => let_('ShiftLeft')); } if (hit(Y)) tap(G.plans.mode === 'paste' ? 'KeyF' : 'KeyQ');
    if (hit(B)) { if (inHand()) { last = inHand(); G.build.cancel(); } else tap('Tab'); } if (hit(DOWN)) { U.open('research'); return; } if (hit(R3)) { U.open('fabricate'); return; } if (hit(L3)) { U.open('orders'); return; } common();
  }

  // With trackpads the hand is free: the right one moves it over the screen and pushes the view along at the edges, the left
  // one drags the ground itself. Every square the hand crosses can be felt.
  let pushing = false, cell = ''; const glide = { x: 0, y: 0 }; function hand(dt, w, h) {
    let px = 0, py = 0; if (mv.rx || mv.ry) { const v = Math.hypot(mv.rx, mv.ry) / Math.max(dt, .004), k = h * .85 * (set.scPad ?? 1) * (1 + Math.min(1, Math.max(0, v - 2) * .16)); cx += mv.rx * k; cy += mv.ry * k; const X_ = Math.max(24, Math.min(w - 24, cx)), Y_ = Math.max(24, Math.min(h - 24, cy)); px = cx - X_; py = cy - Y_; cx = X_; cy = Y_; }
    if (mv.lx || mv.ly) { px -= mv.lx * h * .8; py -= mv.ly * h * .8; glide.x = -mv.lx * h * .8 / Math.max(dt, .004); glide.y = -mv.ly * h * .8 / Math.max(dt, .004); } else if (sx.L.on) glide.x = glide.y = 0; else if (Math.hypot(glide.x, glide.y) > 30) { px += glide.x * dt; py += glide.y * dt; const f = Math.exp(-dt * 4.5); glide.x *= f; glide.y *= f; } else glide.x = glide.y = 0;
    pushing = !!(px || py); if (pushing) { M.m = true; M.dx -= px; M.dy -= py; } const g = G.build.ghost?.cells?.at(-1), c = g ? `${g.gx},${g.gz}` : G.build.hover?.id ?? ''; if (c !== cell) { if (cell && c && (mv.rx || mv.ry || pushing)) SC.tick(2, M.l ? 0 : -6); cell = c; }
  }

  // ---------------------------------------------------------------- menus: the nearest thing in the direction you push
  const scope = () => (U.top ?? U.menus?.menu ?? {}).el, usable = n => n.offsetParent && !n.closest('[hidden]') && getComputedStyle(n).visibility !== 'hidden', list = () => { const s = scope(); return s ? [...s.querySelectorAll('button:not([disabled]),input:not([disabled]):not([type=file]),select:not([disabled]),a[href]')].filter(usable) : []; };
  function mark(n) { document.querySelectorAll('.padfocus').forEach(q => { if (q !== n) q.classList.remove('padfocus'); }); if (!n) return; n.classList.add('padfocus'); n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const typed = n => n?.tagName === 'INPUT' && !/range|checkbox|radio/.test(n.type);
  function focusSoon() { setTimeout(() => { if (I.device !== 'pad' || G.state.mode === 'play' && !U.blocking) return; const L = list(), a = document.activeElement; if (!L.length) return; mark(L.includes(a) && !typed(a) ? a : L.find(n => n.dataset.focus !== undefined && !typed(n)) ?? L.find(n => n.matches('.main')) ?? L.find(n => !typed(n))); }, 40); }
  G.bus.on('ui:open', () => { if (I.device === 'pad') focusSoon(); }); G.bus.on('ui:close', () => { if (I.device === 'pad' && U.blocking) focusSoon(); }); G.bus.on('mode', () => { if (I.device === 'pad') focusSoon(); });
  function go(dx, dy) {
    const L = list(), a = document.activeElement, top = U.top; if (!L.includes(a)) { mark(L.find(n => n.classList.contains('padfocus')) ?? L[0]); return; }
    if (a.type === 'range' && dx) { const s = +a.step || 1, n = Math.max(+a.min, Math.min(+a.max, +a.value + dx * Math.max(s, Math.round((a.max - a.min) / 20 / s) * s))); a.value = n; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (a.tagName === 'SELECT' && dx) { a.selectedIndex = Math.max(0, Math.min(a.length - 1, a.selectedIndex + dx)); a.dispatchEvent(new Event('change', { bubbles: true })); return; }
    if (top?.name === 'research' && a.dataset.id) { top.key({ code: dx > 0 ? 'ArrowRight' : dx < 0 ? 'ArrowLeft' : dy > 0 ? 'ArrowDown' : 'ArrowUp' }); if (document.activeElement !== a) { mark(document.activeElement); return; } }
    const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, score = 1e9;
    for (const n of L) { if (n === a) continue; const q = n.getBoundingClientRect(), nx = q.left + q.width / 2, ny = q.top + q.height / 2, along = dx ? (nx - cx) * dx : (ny - cy) * dy; if (along < 5) continue; const gap = dx ? (dx > 0 ? q.left - r.right : r.left - q.right) : dy > 0 ? q.top - r.bottom : r.top - q.bottom, side = dx ? Math.max(0, q.top - r.bottom, r.top - q.bottom) + Math.abs(ny - cy) * .15 : Math.max(0, q.left - r.right, r.left - q.right) + Math.abs(nx - cx) * .15; if (gap < -Math.min(dx ? r.width : r.height, dx ? q.width : q.height) * .6) continue; const s = Math.max(0, gap) + side * 2.4; if (s < score) { score = s; best = n; } }
    if (best) { mark(best); G.bus.emit('ui:hover', {}); } else if (dy) scroller()?.scrollBy({ top: dy * 90, behavior: 'smooth' });
  }
  const scroller = () => { const s = scope(); if (!s) return null; for (const n of [s, ...s.querySelectorAll('.body,.scroll,.list,.col,section,div')]) if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n; return null; };
  function menu(dt) {
    const top = U.top, map = top?.name === 'map'; if (G.state.mode === 'infil' || U.loading || quiet > 0) return;
    if (map) { if (steam) { top.pan(mv.rx * .45, mv.ry * .45); if (mv.ly) top.zoom(Math.pow(3, mv.ly)); if (sx.R.click && !leftWas) top.point(); leftWas = sx.R.click; } top.pan(ax.lx * dt, ax.ly * dt); if (Math.abs(ax.ry) > .1) top.zoom(Math.pow(4, ax.ry * dt)); if (hit(A)) top.point(); if (hit(Y)) top.guns(); if (hit(X)) top.home(); if (hit(B) || hit(VIEW)) U.close(); return; }
    const x = on(RIGHT) || ax.lx > .55 ? 1 : on(LEFT) || ax.lx < -.55 ? -1 : 0, y = on(DOWN) || ax.ly > .55 ? 1 : on(UP) || ax.ly < -.55 ? -1 : 0, d = x || y ? Math.abs(ax.ly) > Math.abs(ax.lx) || !x ? [0, y] : [x, 0] : null, key = d ? d.join() : null; // one step, then a pause, then steady steps
    if (d) { free = false; curT = 0; } if (key !== repDir) { repDir = key; rep = .36; if (d) go(...d); } else if (d && (rep -= dt) <= 0) { rep = .1; go(...d); }
    if (top?.tab && (hit(LB) || hit(RB))) { top.show(top.tab === 'guns' ? 'parts' : 'guns'); focusSoon(); }
    if (steam) pointer(dt); if (Math.abs(ax.ry) > .15) scroller()?.scrollBy(0, ax.ry * 900 * dt); if (Math.abs(ax.rx) > .15) { const s = scroller(); if (s) s.scrollLeft += ax.rx * 900 * dt; }
    if (hit(A)) { const a = document.activeElement, L = list(); if (!L.includes(a)) focusSoon(); else press_(a); }
    if (hit(B) || hit(MENU) && top?.name === 'pause') { if (top) U.close(); } if (hit(X) && top?.name === 'research') U.close();
  }
  // The right trackpad is also a pointer in menus, and the left one scrolls.
  function pointer(dt) {
    if (mv.rx || mv.ry) { const h = G.app.height(), k = h * .95 * (set.scPad ?? 1); if (!free) { const r = document.activeElement?.getBoundingClientRect?.(); if (r?.width && !free) { cx = r.left + Math.min(r.width / 2, 60); cy = r.top + r.height / 2; } free = true; } cx = Math.max(4, Math.min(innerWidth - 4, cx + mv.rx * k)); cy = Math.max(4, Math.min(h - 4, cy + mv.ry * k)); curT = 3; const n = document.elementFromPoint(cx, cy)?.closest?.('button,input,select,a[href]'); if (n && n !== document.activeElement && list().includes(n)) { document.querySelectorAll('.padfocus').forEach(q => q.classList.remove('padfocus')); n.classList.add('padfocus'); n.focus({ preventScroll: true }); SC.tick(2); } }
    curT -= dt; if (curT <= 0) free = false; tr(cursor, `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px)`); if (mv.ly) scroller()?.scrollBy(0, mv.ly * -520); if (mv.lx) { const s = scroller(); if (s) s.scrollLeft -= mv.lx * 520; }
    const down = sx.R.click && !leftWas; leftWas = sx.R.click; if (down) { const a = document.activeElement; if (a?.type === 'range') { const r = a.getBoundingClientRect(), v = +a.min + Math.max(0, Math.min(1, (cx - r.left) / r.width)) * (a.max - a.min); a.value = v; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); } else if (list().includes(a)) press_(a); }
  }
  function press_(a) { G.app?.fill?.(); a.click(); setTimeout(() => { if (I.device === 'pad' && U.blocking && !list().includes(document.activeElement)) near(a); }, 60); }
  // A list that was drawn again under your thumb: carry on from the same place in it.
  function near(old) { const r = old._at ?? old.getBoundingClientRect(), L = list(); let b = null, s = 1e9; for (const n of L) { const q = n.getBoundingClientRect(), d = Math.hypot(q.left - r.left, q.top - r.top); if (d < s) { s = d; b = n; } } mark(b); }

  // ---------------------------------------------------------------- what the buttons do right now
  const BARS = {
    menu: [['a', 'Select'], ['b', 'Back']], map: [['ls', 'Move'], ['rs', 'Zoom'], ['a', 'Set waypoint'], ['y', 'Artillery'], ['x', 'Home'], ['b', 'Close']], title: [['a', 'Select']],
    build: [['rt', 'Place'], ['lt', 'Hold to remove'], ['x', 'Turn'], ['leftright', 'Pick'], ['y', 'Copy this one'], ['lb', 'Put away']],
    tac: [['a', 'Open'], ['x', 'Hold to remove'], ['lbrb', 'Build'], ['down', 'Research'], ['r3', 'Stock'], ['l3', 'Orders'], ['b', 'Back to the fight']],
    tacsel: [['a', 'Place, hold to draw'], ['rt', 'Turn'], ['lbrb', 'Next'], ['leftright', 'Next group'], ['x', 'Hold to remove'], ['b', 'Put away']],
    area: [['a', 'Hold and drag a box'], ['b', 'Put away']], paste: [['a', 'Place'], ['rt', 'Turn'], ['y', 'Mirror'], ['b', 'Put away']],
    fly: [['rt', 'Fire'], ['a', 'Up'], ['b', 'Down'], ['y', 'Hook'], ['x', 'Get out']], ride: [['rt', 'Fire'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']], ridet: [['rt', 'Main gun'], ['rb', 'Roof gun'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']],
  };
  const STEAMBARS = { tac: [['rpad', 'Hand, press to open'], ['lpad', 'Move the view'], ['x', 'Hold to remove'], ['lbrb', 'Build'], ['qam', 'Research'], ['b', 'Back to the fight']], tacsel: [['rpad', 'Hand, press and hold to draw'], ['lpad', 'Move the view'], ['l5', 'Turn'], ['lbrb', 'Next'], ['x', 'Hold to remove'], ['b', 'Put away']], map: [['rpad', 'Move, press for a waypoint'], ['lpad', 'Zoom'], ['y', 'Artillery'], ['x', 'Home'], ['b', 'Close']], build: [['rt', 'Place'], ['lt', 'Hold to remove'], ['x', 'Turn'], ['lpad', 'Slide to pick'], ['y', 'Copy this one'], ['lb', 'Put away']], ridet: [['rt', 'Half: roof gun. All the way: main gun'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']] };
  function hints() {
    const pm = G.plans.mode, k = mode === 'menu' ? U.top ? U.top.name === 'map' ? 'map' : U.top.locked ? 'title' : 'menu' : G.state.mode === 'menu' && !G.deploying && !U.loading ? 'title' : '' : mode === 'tac' ? pm === 'paste' ? 'paste' : pm ? 'area' : G.build.sel ? 'tacsel' : 'tac' : mode === 'build' ? pm === 'paste' ? 'paste' : pm ? 'area' : 'build' : mode === 'fly' ? 'fly' : mode === 'ride' ? C.VEHICLES.yours[G.player.ride?.kind]?.shells ? 'ridet' : 'ride' : '';
    show(cursor, I.device === 'pad' && (mode === 'tac' || steam && free && mode === 'menu' && U.top?.name !== 'map')); const s = k + (steam ? 's' : ''); if (s === barSig) return; barSig = s; show(bar, !!k); if (k) bar.replaceChildren(...(steam && STEAMBARS[k] || BARS[k]).map(([b, w]) => el('span', '', padMark(b), w))); bar.dataset.k = k;
  }
  G.bus.on('input:device', ({ device }) => { show(bar, device === 'pad' && !!barSig); if (device !== 'pad') { show(cursor, false); show(wheel, false); I.steady = null; } }); G.bus.on('view', () => { cx = innerWidth / 2; cy = G.app.height() / 2; });

  // ---------------------------------------------------------------- it pushes back
  function rumble(strong, weak, ms, l, r) { if (I.device !== 'pad' || set.padRumble === false) return; if (steam) { SC.rumble(l ?? strong, r ?? weak, ms); return; } try { const g = navigator.getGamepads()[index], v = g?.vibrationActuator; v?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); } catch { /* cannot */ } }
  const mine = () => steam && I.device === 'pad', side = p => { const P_ = G.player, dx = p.x - P_.pos.x, dz = p.z - P_.pos.z, l = Math.hypot(dx, dz) || 1; return (dx * Math.cos(P_.yaw) - dz * Math.sin(P_.yaw)) / l; }; // -1 left, 1 right
  let shotT = 0, beatT = 0; G.bus.on('shot', ({ weapon }) => { if (clock - shotT < .05) return; shotT = clock; const r = C.WEAPONS[weapon]?.recoil?.[0] ?? 0; if (r > 2) rumble(.7, .5, 130, .55, .95); else rumble(.12, .3, 50, .1, .42); if (mine()) SC.click(2, r > 2 ? 6 : -6); });
  G.bus.on('player:hurt', ({ amount, from }) => { const n = amount || 0, ms = 80 + Math.min(200, n * 4); if (mine() && from) { const s = side(from), k = .35 + Math.min(.5, n / 60); rumble(0, 0, ms, k * (1 - Math.max(0, s) * .9), k * (1 + Math.min(0, s) * .9)); } else rumble(.5, .4, ms); }); // from the side it came from
  G.bus.on('explosion', ({ pos }) => { const d = pos?.distanceTo?.(G.player.pos) ?? 99; if (d >= 20) return; const k = 1 - d / 24, s = pos ? side(pos) : 0; rumble(k, .4, 260, k * (1 - Math.max(0, s) * .6), k * (1 + Math.min(0, s) * .6)); if (mine() && d < 12) SC.sweep(3, 140, 40, 320, -4); }); G.bus.on('player:slide', () => rumble(.1, .25, 120));
  for (const [ev, f] of Object.entries({ 'reload:beat': () => SC.click(1, -4), dryfire: () => { SC.tick(2, 4); }, 'melee': ({ hit }) => hit && rumble(0, 0, 90, .5, .8), 'enemy:kill': ({ src, by }) => { if (src === 'player' && (by == null || by === G.player.id)) SC.tone(2, 320, 40, -4); }, 'build:deny': () => { SC.tick(2, 2); setTimeout(() => SC.tick(2, 2), 70); }, place: ({ silent }) => { if (!silent) SC.click(2, 2); }, 'ui:hover': () => SC.tick(2, -2), 'ui:click': () => SC.click(2, -4), 'research:done': () => SC.sweep(3, 120, 420, 380, -4), unlock: () => SC.sweep(3, 120, 420, 380, -4), 'player:mantle': () => SC.click(3, 0), 'weapon:switch': () => SC.tick(3, 0) })) G.bus.on(ev, d => { if (mine()) f(d); });
  // Badly hurt you feel your own heart, and an engine under you all the time.
  P.pulse = dt => { if (!mine() || G.state.mode !== 'play' || U.blocking) return; beatT -= dt; const p = G.player; if (beatT > 0) return; if (p.ride) { beatT = .1; const v = Math.min(1, Math.abs(p.ride.sp ?? 0) / 9); SC.rumble(.05 + v * .13, .03 + v * .05, 130); } else if (p.alive && p.hp < p.maxHp * .35) { beatT = .55 + p.hp / p.maxHp; SC.rumble(.3, 0, 60); setTimeout(() => { if (mine()) SC.rumble(0, .22, 50); }, 150); } else beatT = .2; };
  show(bar, false); return P;
}
