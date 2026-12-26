// Phone and tablet controls, landscape. Left thumb moves, right thumb looks, buttons sit around the right thumb.
// Everything goes through G.input, so the rest of the game never knows.
import { el, svg, glyph, show, tr, cls, text } from './ui-kit.js';

export function createTouch(G, U) {
  const I = G.input, M = I.mouse; I.move = { x: 0, y: 0 };
  const zone = el('div', 'tzone'), nub = el('i', 'nub'), stick = el('div', 'stick', nub), pad = el('div', 'tpad'), bar = el('div', 'ttop'), root = el('div', 'tctl', zone, stick, pad), turn = el('div', 'turn', el('b', '', 'Turn your phone sideways'), el('span', '', 'Overburden plays in landscape.'));
  root.append(turn); pad.append(bar); const LOOK = 2.1, R = 52, live = new Map(); let pinch = 0;

  const btn = (name, label, art, down, up, where = '') => {
    const n = el('button', `tb ${name} ${where}`, art ? svg(art) : el('span', '', label)); n.type = 'button'; n.tabIndex = -1; n.setAttribute('aria-label', label);
    n.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); n.setPointerCapture?.(e.pointerId); n.classList.add('on'); live.set(e.pointerId, { kind: 'btn', x: e.clientX, y: e.clientY, look: name === 'fire' || name === 'aim' }); down(n); });
    const end = e => { if (!live.delete(e.pointerId)) return; n.classList.remove('on'); up?.(n); }; n.addEventListener('pointerup', end); n.addEventListener('pointercancel', end);
    n.addEventListener('pointermove', e => { const t = live.get(e.pointerId); if (t?.look) { M.dx += (e.clientX - t.x) * LOOK; M.dy += (e.clientY - t.y) * LOOK; t.x = e.clientX; t.y = e.clientY; } });
    (where === 'top' ? bar : pad).append(n); return n;
  };
  const tapKey = c => [() => I.press(c), () => I.release(c)], art = d => `<svg class="g" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="${d}"/></svg>`;
  let aim = false; const setAim = on => { aim = on; if (on && !M.r) M.rp = true; if (!on && M.r) M.rr = true; M.r = on; cls(aimB, 'held', on); };
  btn('fire', 'Fire', art('M12 2v6M12 16v6M2 12h6M16 12h6M12 11v2'), () => { M.l = M.lp = true; }, () => { M.l = false; M.lr = true; }, 'fps');
  const aimB = btn('aim', 'Aim', art('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8'), () => setAim(!aim), null, 'fps');
  btn('jump', 'Jump', art('M5 14l7-8 7 8M5 20h14'), ...tapKey('Space'), 'fps');
  btn('crouch', 'Crouch or slide', art('M5 8l7 8 7-8M5 20h14'), ...tapKey('KeyC'), 'fps');
  btn('reload', 'Reload', art('M19 8A8 8 0 1 0 20 13M20 3v6h-6'), ...tapKey('KeyR'), 'fps');
  btn('nade', 'Grenade', glyph('grenade'), ...tapKey('KeyG'), 'fps');
  btn('swap', 'Next weapon', art('M4 8h14l-4-4M20 16H6l4 4'), () => { M.wheel += 1; }, null, 'fps');
  btn('use', 'Use', null, ...tapKey('KeyE'), 'fps');
  const radB = btn('rad', 'Radio, hold to talk', glyph('radio'), () => I.press('KeyY'), () => I.release('KeyY'), 'top'); radB.hidden = true; G.bus.on('net:state', () => { radB.hidden = !G.net.voiceLine?.(); });
  btn('pau', 'Pause', art('M8 4v16M16 4v16'), () => { G.pause(); if (!U.blocking) U.open('pause'); }, null, 'top');
  const bldB = btn('bld', 'Build', null, ...tapKey('KeyB'), 'top');
  const tacB = btn('tac', 'Overhead', null, () => { I.press('Tab'); setTimeout(() => I.release('Tab'), 60); }, null, 'top');
  btn('lab', 'Research', null, () => U.open('research'), null, 'top');
  btn('rot', 'Turn', null, ...tapKey('KeyR'), 'bld2');
  btn('del', 'Remove', null, () => { M.r = M.rp = true; }, () => { M.r = false; M.rr = true; }, 'bld2');

  // the open screen: stick on the left third, look on the rest; in tactical view drag to pan, pinch to zoom, tap to place
  const ndc = e => { M.px = e.clientX; M.py = e.clientY; M.x = e.clientX / innerWidth * 2 - 1; M.y = 1 - e.clientY / innerHeight * 2; };
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); zone.setPointerCapture?.(e.pointerId); const tac = U.tactical, kind = tac ? 'pan' : e.clientX < innerWidth * .4 && ![...live.values()].some(t => t.kind === 'move') ? 'move' : 'look';
    live.set(e.pointerId, { kind, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), far: false });
    if (kind === 'move') { stick.classList.add('on'); tr(stick, `translate(${e.clientX}px,${e.clientY}px)`); }
    if (tac) ndc(e); pinch = 0;
  });
  zone.addEventListener('pointermove', e => {
    const t = live.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; if (Math.hypot(t.x - t.x0, t.y - t.y0) > 12) t.far = true;
    if (t.kind === 'look') { M.dx += dx * LOOK; M.dy += dy * LOOK; }
    else if (t.kind === 'move') { let x = t.x - t.x0, y = t.y - t.y0; const l = Math.hypot(x, y), k = l > R ? R / l : 1; x *= k; y *= k; tr(nub, `translate(${x}px,${y}px)`); I.move.x = x / R; I.move.y = y / R; const run = l > R * 1.25 && y < -R * .6; if (run !== t.run) { t.run = run; run ? I.press('ShiftLeft') : I.release('ShiftLeft'); } }
    else if (t.kind === 'pan') { const two = [...live.values()].filter(q => q.kind === 'pan'); if (two.length > 1) { const d = Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y); if (pinch && Math.abs(d - pinch) > 14) { M.wheel += d > pinch ? -1 : 1; pinch = d; } else pinch ||= d; } else if (t.far) { M.m = true; M.dx += dx; M.dy += dy; } }
  });
  const end = e => {
    const t = live.get(e.pointerId); if (!t) return; live.delete(e.pointerId);
    if (t.kind === 'move') { stick.classList.remove('on'); tr(nub, 'translate(0px,0px)'); I.move.x = I.move.y = 0; I.release('ShiftLeft'); }
    if (t.kind === 'pan') { if (![...live.values()].some(q => q.kind === 'pan')) M.m = false; if (!t.far && performance.now() - t.t0 < 450) { ndc(e); M.l = M.lp = true; setTimeout(() => { M.l = false; M.lr = true; }, 70); } }
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  G.bus.on('player:die', () => setAim(false)); G.bus.on('weapon:switch', () => setAim(false)); G.bus.on('view', () => setAim(false)); G.bus.on('ui:open', () => { setAim(false); M.l = M.m = false; I.move.x = I.move.y = 0; stick.classList.remove('on'); live.clear(); });

  return { el: root, update() { const on = G.state.mode === 'play' && !U.blocking; show(zone, on); show(pad, on); show(stick, on && !U.tactical); show(turn, innerHeight > innerWidth * 1.05); const tac = U.tactical, b = G.build.active === true && !tac; cls(pad, 'tac', tac); cls(pad, 'bding', b); text(tacB.firstChild, tac ? 'First person' : 'Overhead'); text(bldB.firstChild, b ? 'Put away' : 'Build'); } };
}
