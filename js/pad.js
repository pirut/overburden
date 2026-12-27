// Controllers. The moment one is used the thumb buttons leave the screen, every hint names the controller's own buttons, and
// menus can be walked without touching anything. The first touch, key or mouse movement brings the other controls back.
// Like touch.js this only feeds G.input, so the rest of the game never knows.
import { el, svg, cls, show, padMark, pads, rekey, spoken, N } from './ui-kit.js';

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, MENU = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
export const PAD_DEFAULTS = { padSens: 1, padRumble: true };

export function createPad(G, U) {
  const I = G.input, M = I.mouse, set = G.settings, C = G.cfg; for (const k in PAD_DEFAULTS) set[k] ??= PAD_DEFAULTS[k];
  const was = new Array(17).fill(false), now = new Array(17).fill(false), since = new Array(17).fill(0), ax = { lx: 0, ly: 0, rx: 0, ry: 0 }, bar = el('div', 'padbar');
  let index = -1, clock = 0, mode = '', run = false, boost = 0, useHeld = false, reloadDue = false, rep = 0, repDir = null, last = null, mapped = new Set(), quiet = 0, told = false, barSig = '';
  const on = b => now[b], hit = b => now[b] && !was[b], off = b => !now[b] && was[b], held = b => now[b] ? clock - since[b] : 0;
  const P = { el: bar, get active() { return I.device === 'pad'; }, get present() { return index >= 0; }, poll, rumble, name: '' };

  // ---------------------------------------------------------------- who is in charge of the screen
  P.take = () => { if (I.device === 'pad') return; I.device = 'pad'; I.unlock(); changed(); };
  P.give = to => { if (I.device === to) return; release(); I.device = to; changed(); };
  function changed() {
    const d = I.device; pads.on = d === 'pad'; spoken.on = d === 'pad' ? 'pad' : d === 'touch' ? 'touch' : ''; spoken.rev++; const root = document.getElementById('ui'); cls(root, 'touch', d === 'touch'); cls(root, 'padded', d === 'pad'); document.documentElement.classList.toggle('padplay', d === 'pad'); rekey(root); barSig = ''; if (d !== 'touch') U.touch?.drop(); G.bus.emit('input:device', { device: d }); dispatchEvent(new Event('resize'));
    if (d === 'pad') focusSoon(); else document.querySelector('.padfocus')?.classList.remove('padfocus');
  }
  if (I.touch) addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && I.device === 'pad') P.give('touch'); }, true);
  else { const back = () => { if (I.device === 'pad') P.give('keys'); }; addEventListener('keydown', e => { if (e.isTrusted) back(); }, true); addEventListener('mousedown', e => { if (e.isTrusted) back(); }, true); addEventListener('mousemove', e => { if (e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) back(); }); }
  addEventListener('gamepadconnected', e => { U.toast('Controller connected', 'good', 'pad'); index = e.gamepad.index; name(e.gamepad); if (I.touch) P.take(); });
  addEventListener('gamepaddisconnected', e => { if (e.gamepad.index !== index) return; index = -1; const mine = I.device === 'pad'; if (mine) { P.give(I.touch ? 'touch' : 'keys'); if (G.state.mode === 'play' && !U.blocking) { G.pause(); if (!U.blocking) U.open('pause'); } } U.toast('Controller disconnected', 'warn', 'pad'); });
  function name(g) { P.name = g.id; const s = /054c|dualsense|dualshock|playstation|sony/i.test(g.id) || /^wireless controller/i.test(g.id); if (s !== pads.sony) { pads.sony = s; spoken.rev++; rekey(document.getElementById('ui')); barSig = ''; } }

  // ---------------------------------------------------------------- reading it
  const dead = (x, y, d = .13) => { const l = Math.hypot(x, y); if (l < d) return [0, 0, 0]; const k = Math.min(1, (l - d) / (.97 - d)); return [x / l * k, y / l * k, k]; };
  const press = (c, b) => { if (!mapped.has(c)) { mapped.add(c); I.press(c); } }, let_ = c => { if (mapped.delete(c)) I.release(c); }, hold = (c, yes) => yes ? press(c) : let_(c), tap = c => { I.press(c); I.next.push(() => I.release(c)); };
  function release() { for (const c of [...mapped]) let_(c); if (M.l) { M.l = false; M.lr = true; } if (M.r) { M.r = false; M.rr = true; } M.m = false; if (I.move) I.move.x = I.move.y = 0; run = useHeld = reloadDue = false; }
  function poll(dt) {
    let g = null; try { const L = navigator.getGamepads?.() ?? []; g = L[index]?.connected ? L[index] : null; if (!g) for (const q of L) if (q?.connected && q.buttons.length > 9) { g = q; index = q.index; name(q); break; } } catch { /* not allowed here */ } if (!g) return; clock += dt;
    for (let i = 0; i < 17; i++) { const b = g.buttons[i], v = b ? b.pressed || b.value > (i === LT || i === RT ? .35 : .5) : false; was[i] = now[i]; now[i] = v; if (v && !was[i]) since[i] = clock; }
    [ax.lx, ax.ly] = dead(N(g.axes[0]), N(g.axes[1])); [ax.rx, ax.ry, ax.r] = dead(N(g.axes[2]), N(g.axes[3]), .1);
    if (I.device !== 'pad') { if (!now.some((v, i) => v && !was[i]) && Math.hypot(ax.lx, ax.ly) < .5 && Math.hypot(ax.rx, ax.ry) < .5) return; P.take(); for (let i = 0; i < 17; i++) was[i] = now[i]; }
    if (now.some((v, i) => v && !was[i])) { G.audio.unlock?.(); sound(); }
    const play = G.state.mode === 'play' && !U.blocking, m = !play ? 'menu' : U.tactical ? 'tac' : G.player.ride && G.player.seat === 0 ? 'ride' : G.build.active ? 'build' : 'foot'; if (m !== mode) { const old = mode; mode = m; release(); quiet = .12; if (m === 'menu') focusSoon(); else if (old === 'menu') for (let i = 0; i < 17; i++) was[i] = now[i]; } quiet -= dt;
    I.move ??= { x: 0, y: 0 }; ({ menu, tac, ride, build, foot })[m](dt); hints();
  }
  // A phone gives no sound until the glass has been touched once, and a controller does not count.
  function sound() { if (told || !I.touch) return; if (G.audio.running === false) { told = true; U.toast('Tap the screen once to turn the sound on', 'info', 'sound'); } }

  // ---------------------------------------------------------------- on foot
  // Fine near the middle, fast at the edge, and a moment at full tilt speeds it up for turning round.
  function look(dt, k = 1) { const aim = G.player.adsT ?? 0, full = ax.r > .93; boost += ((full ? 1 : 0) - boost) * Math.min(1, dt * (full ? 4.5 : 14)); const curve = ax.r > 0 ? Math.pow(ax.r, 1.75) / ax.r : 0, sp = 1250 * (set.padSens ?? 1) * k * (1 + boost * .85 * (1 - aim)) * (1 - aim * .12) * dt; M.dx += ax.rx * curve * sp; M.dy += ax.ry * curve * sp * .72; }
  const trigger = (b, k) => { const p = on(b) && quiet <= 0; if (p && !M[k]) { M[k] = true; M[k + 'p'] = true; } else if (!p && M[k]) { M[k] = false; M[k + 'r'] = true; } };
  const full = () => { const W = G.weapons, w = W.cur; return N(W.mag?.[w]) >= N(W.magOf?.(w), 1) || W.reloading !== null; };
  function use() { // tap: reload, or use when there is nothing to reload. Hold: always use, which is also how you repair
    const can = !!U.prompt; if (hit(X)) { reloadDue = true; if (can && full()) { reloadDue = false; useHeld = true; press('KeyE'); } } if (reloadDue && can && held(X) > .22) { reloadDue = false; useHeld = true; press('KeyE'); } if (off(X)) { if (reloadDue) tap('KeyR'); reloadDue = false; if (useHeld) let_('KeyE'); useHeld = false; }
  }
  function walk() { I.move.x = ax.lx; I.move.y = ax.ly; if (hit(L3)) run = true; if (ax.ly > -.45 || M.r || M.l) run = false; hold('ShiftLeft', run); hold('Space', on(A) && quiet <= 0); if (hit(B)) tap('KeyC'); }
  function common() { if (hit(MENU)) { G.pause(); if (!U.blocking) U.open('pause'); } else if (hit(UP)) tap('Tab'); else if (G.net.online) { hold('KeyY', held(VIEW) > .3); if (off(VIEW) && clock - since[VIEW] < .3) U.open('map'); } else if (on(VIEW) && held(VIEW) > .7 && held(VIEW) - G.time.real <= .7) tap('KeyN'); else if (off(VIEW) && clock - since[VIEW] < .7) U.open('map'); }
  function foot(dt) { walk(); look(dt); trigger(LT, 'r'); trigger(RT, 'l'); use(); if (hit(Y)) M.wheel += 1; hold('KeyG', on(RB)); if (hit(R3)) tap('KeyF'); if (hit(LB)) tap('KeyB'); [[LEFT, 'KeyZ'], [DOWN, 'KeyX'], [RIGHT, 'KeyV']].forEach(([b, c]) => { if (hit(b)) tap(c); }); common(); }
  // the tool out, in first person
  function build(dt) { walk(); look(dt); trigger(RT, 'l'); trigger(LT, 'r'); if (hit(X)) tap('KeyR'); if (hit(Y)) tap(G.plans.mode === 'paste' ? 'KeyF' : 'KeyQ'); if (hit(LB) || hit(B) && false) tap('KeyB'); if (hit(RIGHT) || hit(RB)) step(1); if (hit(LEFT)) step(-1); if (hit(DOWN)) section(1); common(); }
  function ride(dt) { I.move.x = ax.lx; I.move.y = ax.ly; hold('ShiftLeft', Math.hypot(ax.lx, ax.ly) > .9); look(dt, .8); trigger(RT, 'l'); trigger(LT, 'r'); hold('KeyF', on(RB) || on(R3)); hold('Space', on(A)); if (hit(X) && quiet <= 0) tap('KeyE'); common(); }

  // ---------------------------------------------------------------- the factory view: the hand stays in the middle, the view moves under it
  const line = () => ['copy', 'cut', 'paste', ...Object.keys(C.BUILD_CATS).flatMap(c => G.build.types.filter(t => C.BUILDINGS[t].cat === c))];
  const inHand = () => G.plans.mode ?? G.build.sel, pick = id => { if (id === 'copy' || id === 'cut' || id === 'paste') G.plans.start(id); else G.build.select(id); G.audio.play?.('ui_hover', { vol: .5 }); };
  function step(d) { const L = line(), i = L.indexOf(inHand() ?? last); let n = i < 0 ? 3 : (i + d + L.length) % L.length; if (!inHand() && i >= 0) n = i; if (L[n] === 'paste' && !G.plans.clip) n = (n + d + L.length) % L.length; last = L[n]; pick(last); }
  function section(d) { const cats = Object.keys(C.BUILD_CATS).filter(c => G.build.types.some(t => C.BUILDINGS[t].cat === c)), i = cats.indexOf(C.BUILDINGS[G.build.sel]?.cat), c = cats[(i + d + cats.length) % cats.length]; last = G.build.types.find(t => C.BUILDINGS[t].cat === c); if (last) pick(last); }
  function tac(dt) {
    M.x = M.y = 0; M.px = innerWidth / 2; M.py = innerHeight / 2; const l = Math.hypot(ax.lx, ax.ly), k = l ? Math.pow(l, 1.6) / l : 0, sp = 760 * dt * k; if (l) { M.m = true; M.dx -= ax.lx * sp; M.dy -= ax.ly * sp; } else M.m = false;
    if (Math.abs(ax.ry) > .15) M.wheel += ax.ry * dt * 7; trigger(A, 'l'); trigger(X, 'r'); if (hit(LB)) step(-1); if (hit(RB)) step(1); if (hit(LEFT)) section(-1); if (hit(RIGHT)) section(1); if (hit(RT)) tap('KeyR'); if (hit(LT)) { press('ShiftLeft'); tap('KeyR'); I.next.push(() => let_('ShiftLeft')); } if (hit(Y)) tap(G.plans.mode === 'paste' ? 'KeyF' : 'KeyQ');
    if (hit(B)) { if (inHand()) { last = inHand(); G.build.cancel(); } else tap('Tab'); } if (hit(DOWN)) { U.open('research'); return; } if (hit(R3)) { U.open('fabricate'); return; } if (hit(L3)) { U.open('orders'); return; } common();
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
    if (map) { top.pan(ax.lx * dt, ax.ly * dt); if (Math.abs(ax.ry) > .1) top.zoom(Math.pow(4, ax.ry * dt)); if (hit(A)) top.point(); if (hit(X)) top.home(); if (hit(B) || hit(VIEW)) U.close(); return; }
    const x = on(RIGHT) || ax.lx > .55 ? 1 : on(LEFT) || ax.lx < -.55 ? -1 : 0, y = on(DOWN) || ax.ly > .55 ? 1 : on(UP) || ax.ly < -.55 ? -1 : 0, d = x || y ? Math.abs(ax.ly) > Math.abs(ax.lx) || !x ? [0, y] : [x, 0] : null, key = d ? d.join() : null; // one step, then a pause, then steady steps
    if (key !== repDir) { repDir = key; rep = .36; if (d) go(...d); } else if (d && (rep -= dt) <= 0) { rep = .1; go(...d); }
    if (Math.abs(ax.ry) > .15) scroller()?.scrollBy(0, ax.ry * 900 * dt); if (Math.abs(ax.rx) > .15) { const s = scroller(); if (s) s.scrollLeft += ax.rx * 900 * dt; }
    if (hit(A)) { const a = document.activeElement, L = list(); if (!L.includes(a)) focusSoon(); else { G.app?.fill?.(); a.click(); setTimeout(() => { if (I.device === 'pad' && U.blocking && !list().includes(document.activeElement)) near(a); }, 60); } }
    if (hit(B) || hit(MENU) && top?.name === 'pause') { if (top) U.close(); } if (hit(X) && top?.name === 'research') U.close();
  }
  // A list that was drawn again under your thumb: carry on from the same place in it.
  function near(old) { const r = old._at ?? old.getBoundingClientRect(), L = list(); let b = null, s = 1e9; for (const n of L) { const q = n.getBoundingClientRect(), d = Math.hypot(q.left - r.left, q.top - r.top); if (d < s) { s = d; b = n; } } mark(b); }

  // ---------------------------------------------------------------- what the buttons do right now
  const BARS = {
    menu: [['a', 'Select'], ['b', 'Back']], map: [['ls', 'Move'], ['rs', 'Zoom'], ['a', 'Set waypoint'], ['x', 'Home'], ['b', 'Close']], title: [['a', 'Select']],
    build: [['rt', 'Place'], ['lt', 'Hold to remove'], ['x', 'Turn'], ['leftright', 'Pick'], ['y', 'Copy this one'], ['lb', 'Put away']],
    tac: [['a', 'Open'], ['x', 'Hold to remove'], ['lbrb', 'Build'], ['down', 'Research'], ['r3', 'Stock'], ['l3', 'Orders'], ['b', 'Back to the fight']],
    tacsel: [['a', 'Place, hold to draw'], ['rt', 'Turn'], ['lbrb', 'Next'], ['leftright', 'Next group'], ['x', 'Hold to remove'], ['b', 'Put away']],
    area: [['a', 'Hold and drag a box'], ['b', 'Put away']], paste: [['a', 'Place'], ['rt', 'Turn'], ['y', 'Mirror'], ['b', 'Put away']],
    ride: [['rt', 'Fire'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']], ridet: [['rt', 'Main gun'], ['rb', 'Roof gun'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']],
  };
  function hints() {
    const pm = G.plans.mode, k = mode === 'menu' ? U.top ? U.top.name === 'map' ? 'map' : U.top.locked ? 'title' : 'menu' : G.state.mode === 'menu' && !G.deploying && !U.loading ? 'title' : '' : mode === 'tac' ? pm === 'paste' ? 'paste' : pm ? 'area' : G.build.sel ? 'tacsel' : 'tac' : mode === 'build' ? pm === 'paste' ? 'paste' : pm ? 'area' : 'build' : mode === 'ride' ? C.VEHICLES.yours[G.player.ride?.kind]?.shells ? 'ridet' : 'ride' : '';
    if (k === barSig) return; barSig = k; show(bar, !!k); if (k) bar.replaceChildren(...BARS[k].map(([b, w]) => el('span', '', padMark(b), w))); bar.dataset.k = k;
  }
  G.bus.on('input:device', ({ device }) => { show(bar, device === 'pad' && !!barSig); });

  // ---------------------------------------------------------------- it pushes back
  function rumble(strong, weak, ms) { if (I.device !== 'pad' || set.padRumble === false) return; try { const g = navigator.getGamepads()[index], v = g?.vibrationActuator; v?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); } catch { /* cannot */ } }
  let shotT = 0; G.bus.on('shot', ({ weapon }) => { if (clock - shotT < .05) return; shotT = clock; const r = C.WEAPONS[weapon]?.recoil?.[0] ?? 0; r > 2 ? rumble(.7, .5, 130) : rumble(.12, .3, 50); }); G.bus.on('player:hurt', ({ amount }) => rumble(.5, .4, 80 + Math.min(200, (amount || 0) * 4))); G.bus.on('explosion', ({ pos }) => { const d = pos?.distanceTo?.(G.player.pos) ?? 99; if (d < 20) rumble(1 - d / 24, .4, 260); }); G.bus.on('player:slide', () => rumble(.1, .25, 120));
  show(bar, false); return P;
}
