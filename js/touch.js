// Phone and tablet controls, landscape. Left thumb moves, right thumb looks, buttons sit around the right thumb, and only
// what you can use at this moment is there. Everything goes through G.input, so the rest of the game never knows.
import { el, svg, glyph, show, tr, cls, text, css, html } from './ui-kit.js';

export const TOUCH_DEFAULTS = { assist: .65, autofire: true, gyro: 'off', gyroSens: 1, tb: 1, haptic: true, leftFire: false };

export function createTouch(G, U) {
  const I = G.input, M = I.mouse, set = G.settings, C = G.cfg; for (const k in TOUCH_DEFAULTS) set[k] ??= TOUCH_DEFAULTS[k];
  I.move = { x: 0, y: 0 }; const aid = I.helps, LOOK = 2.1, R = 50, live = new Map();
  const zone = el('div', 'tzone'), nub = el('i', 'nub'), stick = el('div', 'stick', nub, el('i', 'runs', svg('<svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M5 13l7-7 7 7M5 20l7-7 7 7"/></svg>'))), pad = el('div', 'tpad'), bar = el('div', 'ttop'), root = el('div', 'tctl', zone, stick, pad), turn = el('div', 'turn', el('b', '', 'Turn your phone sideways'), el('span', '', 'Overburden plays in landscape.'));
  root.append(turn); pad.append(bar);
  const buzz = n => { if (set.haptic !== false) try { navigator.vibrate?.(n); } catch { /* not on this phone */ } };

  // ---------------------------------------------------------------- looking. Slow drags are exact, quick flicks go further.
  const look = (t, e) => { const dx = e.clientX - t.x, dy = e.clientY - t.y, ms = Math.max(4, e.timeStamp - (t.t ?? e.timeStamp - 16)); t.x = e.clientX; t.y = e.clientY; t.t = e.timeStamp; const v = Math.hypot(dx, dy) / ms, g = LOOK * (1 + (1 - (G.player.adsT ?? 0) * .85) * Math.min(1.25, Math.max(0, v - .45) * 1.1)); M.dx += dx * g; M.dy += dy * g * .85; };

  // ---------------------------------------------------------------- buttons
  const btn = (name, label, art, down, up, { top = false, looks = false, word = null } = {}) => {
    const n = el('button', `tb ${name}${top ? ' top' : ''}`, art ? svg(art) : null, word !== null ? el('span', '', word) : null); n.type = 'button'; n.tabIndex = -1; n.setAttribute('aria-label', label); let mine = null;
    n.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (mine !== null) return; mine = e.pointerId; try { n.setPointerCapture(mine); } catch { /* already gone */ } n.classList.add('on'); live.set(mine, { kind: 'btn', x: e.clientX, y: e.clientY, t: e.timeStamp }); buzz(6); down?.(n); });
    const end = e => { if (e.pointerId !== mine) return; mine = null; live.delete(e.pointerId); n.classList.remove('on'); up?.(n); }; n.addEventListener('pointerup', end); n.addEventListener('pointercancel', end); n.addEventListener('lostpointercapture', end);
    if (looks) n.addEventListener('pointermove', e => { const t = e.pointerId === mine && live.get(mine); if (t) look(t, e); });
    n.letGo = () => { if (mine !== null) end({ pointerId: mine }); }; (top ? bar : pad).append(n); return n;
  };
  const tapKey = c => [() => I.press(c), () => I.release(c)], pulse = c => () => { I.press(c); I.next.push(() => I.release(c)); }, art = d => `<svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
  // The trigger can be held by either fire button or by automatic fire.
  const holds = new Set(), trigger = (who, on) => { const was = holds.size > 0; on ? holds.add(who) : holds.delete(who); const is = holds.size > 0; if (is === was) return; M.l = is; if (is) { M.lp = true; if (who !== 'auto') running(false); } else M.lr = true; };
  let aim = false, aimT = 0, fresh = false; const setAim = on => { if (on === aim) return; aim = on; if (on) { M.rp = true; running(false); } else M.rr = true; M.r = on; cls(aimB, 'held', on); };
  const RET = 'M12 3v5M12 16v5M3 12h5M16 12h5', ROUND = 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z';
  const fireB = btn('fire', 'Fire', art(RET), () => trigger('right', true), () => trigger('right', false), { looks: true, word: 'Place' });
  const leftB = btn('fire2', 'Fire', art(RET), () => trigger('left', true), () => trigger('left', false));
  // Tap to keep the sights up, tap again to lower them. Or keep a thumb on it and let go when done.
  const aimB = btn('aim', 'Aim', art(`${ROUND}M12 9v6M9 12h6`), () => { fresh = !aim; aimT = performance.now(); if (fresh) setAim(true); }, () => { if (!fresh || performance.now() - aimT > 320) setAim(false); }, { looks: true });
  btn('jump', 'Jump', art('M5 14l7-8 7 8M5 19h14'), ...tapKey('Space'), { looks: true });
  const crouchB = btn('crouch', 'Crouch or slide', art('M5 6l7 8 7-8M5 19h14'), pulse('KeyC'), null, { looks: true });
  btn('reload', 'Reload', art('M19 8A8 8 0 1 0 20 13M20 3v6h-6'), pulse('KeyR'), null);
  const nadeB = btn('frag', 'Grenade: hold to aim it, let go to throw', glyph('grenade'), ...tapKey('KeyG'), { looks: true, word: '' }), nadeN = nadeB.lastChild;
  const meleeB = btn('melee', 'Melee', art('M4 20l4-4M7 13l4 4M9 15L20 4l-1.500 6.500L12 17'), pulse('KeyF'), null, { looks: true });
  const roofB = btn('roof', 'Roof gun', art('M3 9h11l5-2v8l-5-2H3zM6 13v5M10 13v5'), ...tapKey('KeyF'), { looks: true }), brakeB = btn('brake', 'Handbrake', art(`${ROUND}M12 8v4M12 15.500v.5`), ...tapKey('Space'));
  const liftB = btn('lift', 'Climb', art('M12 20V5M6 11l6-6 6 6'), ...tapKey('Space')), sinkB = btn('sink', 'Come down', art('M12 4v15M6 13l6 6 6-6'), ...tapKey('KeyC')), hookB = btn('hook', 'Crate', art('M12 3v7M9 10h6l3 3v7H6v-7z'), pulse('KeyF'), null), podB = btn('pod', 'Rockets', glyph('rockets'), ...tapKey('KeyG'), { looks: true }), useB = btn('use', 'Use', null, ...tapKey('KeyE'), { word: 'Use' }), useT = useB.lastChild, useI = el('i'); useB.prepend(useI);

  // top row
  const back = () => { I.press('Tab'); setTimeout(() => I.release('Tab'), 60); };
  btn('pau', 'Pause', art('M8 5v14M16 5v14'), null, () => { G.pause(); if (!U.blocking) U.open('pause'); }, { top: true });
  const bldB = btn('bld', 'Build', null, pulse('KeyB'), null, { top: true, word: 'Build' }), tacB = btn('tac', 'Factory view', null, null, back, { top: true, word: 'Factory' });
  btn('lab', 'Research', null, null, () => U.open('research'), { top: true, word: 'Research' });
  btn('stk', 'Backpack: things, crafting, guns', null, null, () => U.open('fabricate'), { top: true, word: 'Backpack' }); btn('ord tac2', 'Export orders', null, null, () => U.open('orders'), { top: true, word: 'Orders' });
  const gogB = btn('gog', 'Goggles', art('M3 9h7v7H3zM14 9h7v7h-7zM10 11h4M3 12H1M23 12h-2'), () => G.night.toggle(), null, { top: true }); gogB.hidden = true;
  const radB = btn('rad', 'Radio, hold to talk', glyph('radio'), () => I.press('KeyY'), () => I.release('KeyY'), { top: true }); radB.hidden = true; G.bus.on('net:state', () => { radB.hidden = !G.net.voiceLine?.(); });
  // building
  let del = false; const setDel = on => { del = on; cls(delB, 'held', on); };
  const rotB = btn('rot', 'Turn', art('M19 8A8 8 0 1 0 20 13M20 3v6h-6'), pulse('KeyR'), null, { word: 'Turn' }), flipB = btn('flip', 'Mirror', art('M12 3v18M8 7L3 17h5zM16 7l5 10h-5z'), pulse('KeyF'), null, { word: 'Mirror' });
  const delB = btn('del', 'Remove', art('M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13'), () => { if (U.tactical) { if (!del && G.build.active) G.build.cancel(); setDel(!del); } else M.r = M.rp = true; }, () => { if (!U.tactical) { M.r = false; M.rr = true; } }, { word: 'Remove' });
  const mkB = btn('mk', 'Make more of these', art('M12 5v14M5 12h14'), pulse('KeyF'), null, { word: 'Make' }), doneB = btn('done', 'Done', glyph('check'), null, () => { G.build.cancel(); setDel(false); }, { word: 'Done' });

  // ---------------------------------------------------------------- the stick. Push it well past the ring and let go to keep running.
  let run = false, lock = false, home = { x: 90, y: 280 }; const rest = () => { const f = parseFloat(getComputedStyle(pad).fontSize) || 15, s = getComputedStyle(pad), l = parseFloat(s.paddingLeft) || 20; home = { x: l + f * 4.9, y: G.app.height() - f * 6.1 }; if (![...live.values()].some(t => t.kind === 'move')) tr(stick, `translate(${home.x}px,${home.y}px)`); };
  const sprint = on => { if (on === run) return; run = on; on ? I.press('ShiftLeft') : I.release('ShiftLeft'); };
  function running(on) { if (on === lock) return; lock = on; cls(stick, 'lock', on); if (on) { I.move.x = 0; I.move.y = -1; sprint(true); buzz(12); } else if (![...live.values()].some(t => t.kind === 'move')) { I.move.x = I.move.y = 0; sprint(false); } }
  function push(t) {
    let x = t.x - t.x0, y = t.y - t.y0; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; } tr(nub, `translate(${x}px,${y}px)`); const k = Math.min(1, l / R), q = k < .14 ? 0 : (k - .14) / .86; I.move.x = l ? x / R / k * q : 0; I.move.y = l ? y / R / k * q : 0;
    const up = -(t.y - t.y0), far = G.player.ride ? l > R * 1.15 : l > R * 1.2 && up > l * .6; sprint(far); t.lock = !G.player.ride && up > R * 2.1 && up > Math.abs(t.x - t.x0) * 1.3; cls(stick, 'far', far); cls(stick, 'ready', t.lock);
    if (l > R * 2.6) { const o = (l - R * 2.6) / l; t.x0 += (t.x - t.x0) * o; t.y0 += (t.y - t.y0) * o; tr(stick, `translate(${t.x0}px,${t.y0}px)`); } // a thumb that wanders takes the stick along
  }

  // ---------------------------------------------------------------- the overhead view
  // One finger: moves the view with an empty hand, otherwise draws, places or removes. Two fingers always move and zoom.
  const point = (x, y) => { M.px = x; M.py = y; M.x = x / innerWidth * 2 - 1; M.y = 1 - y / G.app.height() * 2; }; let g = null, two = null;
  const hand = () => { const b = G.build, d = b.sel && C.BUILDINGS[b.sel], bp = G.plans.mode; return del ? 'del' : bp === 'copy' || bp === 'cut' ? 'line' : bp === 'paste' ? 'spot' : d ? d.drag && !d.tool ? 'line' : 'spot' : 'pan'; };
  function begin() { if (!g || g.on) return; g.on = true; if (g.kind === 'line') { point(g.x0, g.y0); M.l = M.lp = true; const q = g; I.next.push(() => { if (q === g) point(q.x, q.y); }); } else if (g.kind === 'del') { point(g.x, g.y); M.r = M.rp = true; } else if (g.kind === 'pan') M.m = true; }
  function stop(drop) { if (!g) return; const q = g; g = null; if (!q.on) return; if (q.kind === 'line') { if (drop) { M.r = M.rp = true; I.next.push(() => { M.r = false; M.rr = true; M.l = false; }); } else { M.l = false; M.lr = true; } } else if (q.kind === 'del') { M.r = false; M.rr = true; } else if (q.kind === 'pan') M.m = false; }
  const click = (x, y) => { point(x, y); if (del) { M.r = M.rp = true; setTimeout(() => { M.r = false; M.rr = true; }, 460); return; } M.l = M.lp = true; I.next.push(() => { M.l = false; M.lr = true; }); buzz(6); };
  const fingers = () => [...live.values()].filter(t => t.kind === 'tac');
  function tacDown(t) { const f = fingers(); if (f.length === 1) { g = { kind: hand(), x0: t.x, y0: t.y, x: t.x, y: t.y, on: false, t0: performance.now() }; point(t.x, t.y); if (g.kind !== 'pan') setTimeout(() => { if (g && fingers().length === 1 && performance.now() - g.t0 > 140 && g.kind === 'del') begin(); }, 160); } else { stop(true); two = null; } }
  function tacMove(t, dx, dy) {
    const f = fingers(); if (f.length > 1) { const [a, b] = f, d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; if (two) { M.m = true; M.dx += x - two.x; M.dy += y - two.y; if (d > 20) M.wheel += (two.d / d - 1) / .12; } two = { d, x, y }; return; }
    if (!g) return; g.x = t.x; g.y = t.y; if (!g.on && Math.hypot(t.x - g.x0, t.y - g.y0) > 9) begin(); if (!g.on) return; if (g.kind === 'pan') { M.dx += dx; M.dy += dy; } else if (g.kind === 'spot') point(t.x, t.y - 44); else if (!I.next.length) point(t.x, t.y);
  }
  function tacUp(t) { const left = fingers().length; if (left) { two = null; return; } two = null; M.m = false; if (!g) return; const q = g; if (!q.on) { g = null; if (performance.now() - q.t0 < 600) click(q.x0, q.y0); } else if (q.kind === 'spot') { g = null; click(q.x, q.y - 44); } else stop(false); }
  // Drawing a line towards the edge of the screen moves the view along.
  function edge(dt) { if (!g?.on || g.kind === 'pan') return; const m = 46, h = G.app.height(), x = g.x < m + home.x * .35 ? 1 : g.x > innerWidth - m ? -1 : 0, y = g.y < m ? 1 : g.y > h - m ? -1 : 0; if (x || y) I.next.push(() => { if (!g?.on) return; M.m = true; M.dx += x * 420 * dt; M.dy += y * 420 * dt; I.next.push(() => { if (g?.kind !== 'pan' && fingers().length < 2) M.m = false; }); }); }

  // ---------------------------------------------------------------- the open screen
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); try { zone.setPointerCapture(e.pointerId); } catch { /* already gone */ } const t = { kind: 'look', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp }; live.set(e.pointerId, t); if (U.tactical) { t.kind = 'tac'; tacDown(t); return; }
    if (e.clientX < innerWidth * .42 && ![...live.values()].some(q => q !== t && q.kind === 'move')) { t.kind = 'move'; running(false); cls(stick, 'on', true); tr(stick, `translate(${t.x}px,${t.y}px)`); I.move.x = I.move.y = 0; }
  });
  zone.addEventListener('pointermove', e => {
    const t = live.get(e.pointerId); if (!t) return; if (t.kind === 'look') { look(t, e); return; } const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; if (t.kind === 'move') push(t); else if (t.kind === 'tac') tacMove(t, dx, dy);
  });
  const lift = t => { for (const k of ['on', 'far', 'ready']) cls(stick, k, false); tr(nub, 'translate(0px,0px)'); I.move.x = I.move.y = 0; if (t?.lock && !aim) { run = false; I.release('ShiftLeft'); running(true); } else sprint(false); rest(); };
  const end = e => { const t = live.get(e.pointerId); if (!t) return; live.delete(e.pointerId); if (t.kind === 'move') lift(t); else if (t.kind === 'tac') tacUp(t); };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  function drop() { setAim(false); for (const n of pad.querySelectorAll('.tb')) n.letGo?.(); for (const h of [...holds]) trigger(h, false); stop(true); live.clear(); two = null; M.l = M.m = false; running(false); lift(null); aid.reset(); }
  for (const k of ['ui:open', 'player:die']) G.bus.on(k, drop); G.bus.on('view', () => { drop(); setDel(false); }); G.bus.on('weapon:switch', () => setAim(false)); G.bus.on('mode', ({ mode }) => { if (mode !== 'play') drop(); }); addEventListener('blur', drop); addEventListener('resize', () => setTimeout(rest, 60));
  G.bus.on('build:toggle', ({ on }) => { if (on) { setAim(false); setDel(false); trigger('auto', false); } });

  // ---------------------------------------------------------------- aiming by tilting the phone
  const gyro = { on: false, asked: false, q: null, x: 0, y: 0 }, rad = Math.PI / 180;
  const quat = (a, b, c, o) => { // device to world, turned for how the screen is held: Rz(a) Rx(b) Ry(c) Rz(-o)
    const cx = Math.cos(b / 2), sx = Math.sin(b / 2), cy = Math.cos(c / 2), sy = Math.sin(c / 2), cz = Math.cos(a / 2), sz = Math.sin(a / 2); const x = sx * cy * cz - cx * sy * sz, y = cx * sy * cz + sx * cy * sz, z = cx * cy * sz + sx * sy * cz, w = cx * cy * cz - sx * sy * sz, s = Math.sin(-o / 2), k = Math.cos(o / 2); return [x * k + y * s, y * k - x * s, z * k + w * s, w * k - z * s]; };
  function tilt(e) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return; const o = (screen.orientation?.angle ?? window.orientation ?? 0) * rad, q = quat(e.alpha * rad, e.beta * rad, e.gamma * rad, o), p = gyro.q; gyro.q = q; if (!p || !gyro.on) return;
    const x = p[3] * q[0] - p[0] * q[3] - p[1] * q[2] + p[2] * q[1], y = p[3] * q[1] + p[0] * q[2] - p[1] * q[3] - p[2] * q[0]; if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) { gyro.q = q.map(v => -v); return; } if (Math.abs(x) > .2 || Math.abs(y) > .2) return; gyro.x += 2 * x; gyro.y += 2 * y; // how far it turned about its own side and upright since last time
  }
  async function askTilt() { if (gyro.asked) return true; try { const D = window.DeviceOrientationEvent; if (!D) return false; if (D.requestPermission && await D.requestPermission() !== 'granted') return false; } catch { return false; } gyro.asked = true; addEventListener('deviceorientation', tilt); return true; }
  addEventListener('pointerup', () => { if (set.gyro !== 'off' && !gyro.asked) askTilt(); });

  // ---------------------------------------------------------------- the phone answers back
  let shotT = 0; G.bus.on('shot', ({ weapon }) => { const n = performance.now(); if (n - shotT > 70) { shotT = n; buzz(C.WEAPONS[weapon]?.recoil?.[0] > 2 ? 26 : 9); } });
  G.bus.on('enemy:kill', ({ src, by }) => { if (src === 'player' && (by === undefined || by === null || by === G.player.id)) buzz([0, 14, 40, 18]); }); G.bus.on('player:hurt', ({ amount }) => buzz(Math.min(60, 18 + (amount || 0)))); G.bus.on('explosion', ({ pos }) => { if (pos && pos.distanceTo?.(G.player.pos) < 14) buzz(55); }); G.bus.on('build:deny', () => buzz([0, 12, 30, 12]));

  let semi = 0, burst = 0, pause = 0; rest();
  function auto(dt) { // automatic fire: hold the trigger while the sights are on somebody, and pull it again and again for guns that need it
    const w = C.WEAPONS[G.weapons.cur], P = G.player, can = set.autofire && !G.build.active && !P.ride && P.alive && !U.tactical && !w.projectile && !w.melee && (!w.scope || P.adsT > .9), on = can && aid.on; semi -= dt;
    if (!on) { trigger('auto', false); return; } if (lock) running(false); if (w.auto) { /* from the hip it fires in short bursts, because a long one hits nothing */ if ((pause -= dt) > 0) { trigger('auto', false); return; } trigger('auto', true); burst = P.adsT < .5 && aid.near > 7 ? burst + dt : 0; if (burst > .42) { burst = 0; pause = .24; } } else if (holds.has('auto')) trigger('auto', false); else if (semi <= 0) { semi = Math.max(.12, 60 / w.rof); I.next.push(() => trigger('auto', true)); }
  }
  return {
    el: root, askTilt, buzz, drop, aid,
    update(dt) {
      const on = G.state.mode === 'play' && !U.blocking && I.device === 'touch', tac = U.tactical, P = G.player, ride = !!P.ride && P.seat === 0, b = G.build.active === true && !tac, bp = G.plans.mode, sel = G.build.sel; show(zone, on); show(pad, on); show(stick, on && !tac); show(turn, innerHeight > innerWidth * 1.05 && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)); if (!on) { gyro.x = gyro.y = 0; return; }
      css(pad, '--tk', String(set.tb)); attr3(tac ? 'tac' : ride ? 'ride' : b ? 'bding' : 'foot'); cls(stick, 'low', tac); text(tacB.lastChild, tac ? 'Fight' : 'Factory'); text(bldB.lastChild, b ? 'Put away' : 'Build');
      const foot = !tac && !b && !ride; auto(dt); edge(dt); show(leftB, foot && set.leftFire); show(meleeB, foot && aid.near < 4.6); show(nadeB, foot && G.weapons.grenades > 0); text(nadeN, G.weapons.grenades > 1 ? String(G.weapons.grenades) : '');
      show(gogB, G.night.dark && G.night.has && !tac); cls(gogB, 'on', G.night.goggles); const fl = ride && P.ride.kind === 'heli'; show(brakeB, ride && !fl); show(liftB, fl); show(sinkB, fl); show(hookB, fl && !!(P.ride.load || G.air.under(P.ride))); show(podB, fl && G.vehicles.mags('heli') > 0); show(roofB, ride && C.VEHICLES.yours[P.ride.kind]?.shells); cls(crouchB, 'slide', P.st.sprint); cls(fireB, 'hot', aid.on && foot);
      const any = !!sel || !!bp || del; show(rotB, (tac || b) && (sel ? !(C.BUILDINGS[sel].tool === 'rail') : bp === 'paste')); text(rotB.lastChild, C.BUILDINGS[sel]?.tool === 'level' ? 'Size' : 'Turn'); show(flipB, bp === 'paste'); show(mkB, (tac || b) && sel && !C.BUILDINGS[sel].tool); show(delB, tac || b); show(doneB, tac && any);
      const say = ride ? fl && !P.ride.land ? '' : 'Get out' : U.prompt || ''; show(useB, say && !tac && !b); text(useT, say); html(useI, glyph(/^hold to repair/i.test(say) ? 'hammer' : /get out|get off/i.test(say) ? 'cross' : 'check'));
      gyro.on = set.gyro === 'on' || set.gyro === 'aim' && (P.adsT > .4); if (gyro.on && !tac) { const k = (set.gyroSens ?? 1) * 1.35 / (.0021 * (set.sens || 1)), x = gyro.x, y = gyro.y; I.next.push(() => { M.dx -= y * k; M.dy -= x * k; }); } gyro.x = gyro.y = 0;
    },
  };
  function attr3(m) { if (pad.dataset.m !== m) { pad.dataset.m = m; rest(); } }
}
