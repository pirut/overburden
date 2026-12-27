// The interface root. Owns the panel stack, who has the mouse, toasts, and keyboard handling for menus.
// hud.js draws everything in play, menus.js and ui-panels.js the screens, minimap.js the map, touch.js the phone controls.
import * as THREE from 'three';
import { el, svg, glyph, text, html, cls, attr, tr, show, N, O, spoken, words } from './ui-kit.js';
import { createHud } from './hud.js';
import { createSurvey, createPainter, createBigMap } from './minimap.js';
import { createMenus } from './menus.js';
import { createPanels } from './ui-panels.js';
import { createTouch } from './touch.js';
import { createPad } from './pad.js';
import { createSteam } from './steam.js';
import { createAssist } from './assist.js';

export function createUi(G) {
  spoken.on = G.input.touch ? 'touch' : ''; const helps = G.input.helps = createAssist(G); Object.defineProperty(G.input, 'assist', { get: () => G.input.device === 'keys' ? null : helps }); const root = document.getElementById('ui') ?? document.body.appendChild(el('div')); root.id = 'ui'; root.replaceChildren();
  const layer = el('div', 'panels'), toasts = el('div', 'toasts'); toasts.setAttribute('role', 'status'); toasts.setAttribute('aria-live', 'polite');
  const stack = [], panels = {}, live = []; let openedAt = 0, frames = 0, relock = 0, booted = false, lastFocus = null;

  const U = {
    get blocking() { return loading.on || G.state.mode === 'menu' || G.state.mode === 'boot' || stack.length > 0; },
    get top() { return stack.at(-1) ?? null; },
    isOpen: name => stack.some(p => p.name === name),
    open(name, arg) {
      const p = panels[name]; if (!p) return; if (U.top === p) { p.open?.(arg); return; }
      if (name === 'over' || name === 'victory') while (stack.length) drop();
      if (p.rail && U.top?.rail) drop(); // settings and controls swap places rather than pile up
      lastFocus = document.activeElement; stack.push(p); p.el.hidden = false; openedAt = performance.now(); p.open?.(arg); mark();
      G.input.clear(); if (!p.keepLock) G.input.unlock();
      if (!p.el.contains(document.activeElement)) (p.el.querySelector('[data-focus]') ?? p.el.querySelector('button:not([disabled]),input'))?.focus({ preventScroll: true });
      G.bus.emit('ui:open', { panel: name });
    },
    close() {
      const p = U.top; if (!p || p.locked) return; drop(); mark(); G.bus.emit('ui:close', { panel: p.name });
      if (p.name === 'pause') { if (G.state.mode === 'paused') G.resume(); else regrab(); } else if (!stack.length) regrab();
      if (U.blocking) (lastFocus?.isConnected ? lastFocus : U.top?.el.querySelector('button'))?.focus?.({ preventScroll: true });
    },
    closeAll() { while (stack.length) drop(); mark(); },
    toggle(name, arg) { U.top?.name === name ? U.close() : U.open(name, arg); },
    toast(msg, kind = 'info', key = msg, extra = '') { // extra: trusted markup shown after the words
      if (spoken.on) { if (key === msg) key = msg = words(msg); else msg = words(msg); } const same = live.find(t => t.key === key);
      if (same) { same.n++; same.t = 4; text(same.msg, msg); text(same.count, same.n > 1 && key === msg ? `×${same.n}` : ''); return; }
      const m = el('span', '', msg), c = el('b', 'n'), n = el('div', `toast ${kind}`, svg(glyph({ good: 'check', warn: 'warn', bad: 'warn', info: 'info' }[kind] ?? 'info')), m, c); m._t = msg; if (extra) n.append(...el('div').appendChild(Object.assign(el('span', 'extra'), { innerHTML: extra })).childNodes);
      if (live.length >= 3) live.shift().el.remove(); live.push({ el: n, msg: m, count: c, key, n: 1, t: 4 }); toasts.append(n);
    },
    prompt: '', // what the button beside you would do, for touch controls
    hover: false, get overHud() { return this.hover && G.input.device !== 'pad'; }, get loading() { return loading.on; }, // true while the free cursor is over an interface element
    get tactical() { return G.view === 'tactical'; },
    update,
  };
  const drop = () => { const p = stack.pop(); p.el.hidden = true; p.close?.(); };
  const mark = () => { attr(root, 'data-panel', U.top?.name ?? null); attr(root, 'data-rail', U.top?.rail ? '1' : null); cls(root, 'busy', U.blocking); const home = U.blocking || G.state.mode !== 'play' ? root : hud.column; if (toasts.parentNode !== home) home.append(toasts); };
  // Take the pointer back after a panel closes. Letting go is asynchronous and browsers refuse a new grab for about a
  // second after Esc, so this waits for the release and then keeps asking for a while.
  let ask = 0, refusals = 0; const wantsPointer = () => G.state.mode === 'play' && G.view === 'fps' && !U.blocking && !G.input.touch && G.input.device !== 'pad';
  const regrab = () => { if (wantsPointer()) { relock = 2.6; ask = 0; } };
  function grab(real) { relock -= real; ask -= real; if (!wantsPointer()) relock = 0; else if (document.pointerLockElement) { if (G.input.wantLock) relock = 0; } else if (ask <= 0) { ask = .45; G.input.lock(); } }
  // A click in play asks again if the browser said no earlier, for example when making the world outlasted the first click.
  addEventListener('mousedown', () => { if (wantsPointer() && !document.pointerLockElement && G.input.lockRefused && refusals < 3) { refusals++; G.input.lock(); } }, true);
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) refusals = 0; });

  // ---------------------------------------------------------------- making a world
  const loadBar = el('i', 'fill'), loadS = el('p'), loadEl = el('div', 'loading', svg('<svg class="wordmark" viewBox="0 0 621 100" role="img" aria-label="Overburden"><use href="#wordmark"/></svg>'), el('div', 'bar', loadBar), el('b', '', 'Landing in Tarvania'), loadS), loading = { on: false, f: 0, out: 0 }; loadEl.hidden = true; loadEl.setAttribute('role', 'status');
  G.bus.on('world:loading', ({ f }) => { const v = Math.min(1, Math.max(0, N(f))); if (!loading.on) { loading.on = true; loading.f = 0; document.activeElement?.blur?.(); } loading.out = 0; loading.f = Math.max(loading.f, v); show(loadEl, true); loadEl.classList.remove('gone'); tr(loadBar, `scaleX(${loading.f.toFixed(3)})`); text(loadS, `Seed ${U.seed()}`); mark(); });
  G.bus.on('world:ready', () => { if (loading.on) { loading.out = 3; tr(loadBar, 'scaleX(1)'); } });
  // The seed as typed when we know it, otherwise its number. Either one gives the same world when typed in.
  let typed = ''; U.seed = () => typed && G.makeSeed?.(typed) === G.seed ? typed : String(G.seed ?? ''); U.typeSeed = t => { typed = String(t ?? '').trim(); return typed; };

  U.steam = createSteam(G);
  const survey = U.survey = createSurvey(G), paint = createPainter(G, survey), hud = createHud(G, U, survey, paint), bigMap = createBigMap(G, U, survey, paint, () => hud.mapFeed()), menus = createMenus(G, U), fac = createPanels(G, U), touch = G.input.touch ? createTouch(G, U) : null;
  root.append(hud.el); U.touch = touch; if (touch) root.append(touch.el); U.menus = menus; const pad = U.pad = createPad(G, U); root.append(menus.menu.el, layer, loadEl, toasts, ...pad.el); cls(root, 'touch', G.input.touch);
  for (const [name, p] of Object.entries({ ...menus.panels, ...fac, map: bigMap })) { p.name = name; p.el.hidden = true; panels[name] = p; layer.append(p.el); }

  // ---------------------------------------------------------------- keyboard in menus
  const focusables = () => [...((U.top ?? menus.menu).el.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href],[tabindex="0"]'))].filter(n => n.offsetParent);
  const move = d => { const l = focusables(); if (!l.length) return; const i = l.indexOf(document.activeElement), n = l[(i < 0 ? (d > 0 ? 0 : l.length - 1) : i + d + l.length) % l.length]; n.focus(); n.scrollIntoView({ block: 'nearest' }); };
  const CLOSES = { recipe: ['Escape', 'KeyE'], setup: ['Escape'], saves: ['Escape'], install: ['Escape'], support: ['Escape'], steam: ['Escape'], brief: ['Escape'], research: ['Escape', 'KeyT'], fabricate: ['Escape', 'KeyI'], map: ['Escape', 'KeyM'], plans: ['Escape', 'KeyL'], motor: ['Escape', 'KeyE'], orders: ['Escape', 'KeyE', 'KeyO'], depot: ['Escape', 'KeyE'], station: ['Escape', 'KeyE'], pause: ['Escape'], settings: ['Escape'], controls: ['Escape'], coop: ['Escape'], air: ['Escape', 'KeyE'], over: [], victory: [] };
  addEventListener('keydown', e => {
    if (!U.blocking || e.ctrlKey || e.metaKey || e.altKey) return; if (loading.on) { e.stopPropagation(); if (e.code === 'Tab') e.preventDefault(); return; }
    const p = U.top, field = e.target?.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox';
    if (field) { if (e.code === 'Escape' && p) { e.stopPropagation(); e.preventDefault(); U.close(); } else if (e.code === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new CustomEvent('go')); } return; }
    e.stopPropagation(); // the game must not see keys typed at a menu
    if (p && CLOSES[p.name]?.includes(e.code)) { e.preventDefault(); if (!e.repeat && (p.name !== 'pause' || performance.now() - openedAt > 180)) U.close(); return; } // some browsers also send the Esc that dropped the pointer
    if (p?.key?.(e)) { e.preventDefault(); return; }
    if (p && e.code === 'KeyT' && p.name === 'fabricate' || e.code === 'KeyI' && p?.name === 'research') { e.preventDefault(); drop(); U.open(e.code === 'KeyT' ? 'research' : 'fabricate'); return; }
    const range = e.target?.type === 'range';
    if (e.code === 'Tab') { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); move(1); }
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); move(-1); }
    else if ((e.code === 'ArrowRight' || e.code === 'ArrowLeft') && !range) { e.preventDefault(); move(e.code === 'ArrowRight' ? 1 : -1); }
  }, true);
  // Sounds and "the cursor is on the interface" for every control in one place.
  let hot = null;
  root.addEventListener('pointerover', e => { U.hover = !e.target.classList?.contains('tzone'); const b = e.target.closest('button,a,label.opt'); if (b !== hot) { hot = b; if (b && !b.disabled) G.bus.emit('ui:hover', {}); } });
  root.addEventListener('pointerout', e => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) { U.hover = false; hot = null; } });
  root.addEventListener('click', e => { if (e.target.closest('button,a,label.opt')) G.bus.emit('ui:click', {}); });
  root.addEventListener('contextmenu', e => e.preventDefault());

  // ---------------------------------------------------------------- modes and events
  const setMode = () => { attr(root, 'data-mode', G.state.mode); menus.menu.show(G.state.mode === 'menu'); mark(); };
  G.bus.on('mode', ({ mode }) => { if (mode === 'menu' || mode === 'infil') U.closeAll(); if (mode !== 'play' && mode !== 'paused') for (const t of live.splice(0)) t.el.remove(); setMode(); });
  G.bus.on('research:done', ({ id }) => { U.toast(`Research finished: ${G.cfg.TECH[id].name}`, 'good'); });
  G.bus.on('unlock', ({ weapon, building }) => { const w = G.cfg.WEAPONS[weapon], b = G.cfg.BUILDINGS[building]; if (G.state.mode !== 'play') return; if (w) U.toast(`${w.name} unlocked. Build it at the core.`, 'good'); if (b) U.toast(`${b.name} can now be built.`, 'good'); });
  G.bus.on('gun:built', ({ id }) => { if (!G.supply.near && G.state.mode === 'play') U.toast(`${G.cfg.WEAPONS[id].name} is ready. Collect it at the core.`, 'good', 'gun'); }); G.bus.on('gun:take', ({ id }) => { const w = G.cfg.WEAPONS[id]; U.toast(G.input.device === 'keys' ? `${w.name} is yours. Press ${w.slot}.` : `${w.name} is yours.`, 'good', 'gun'); });
  G.bus.on('net:join', ({ name }) => U.toast(`${name} joined`, 'good')); G.bus.on('net:leave', ({ name }) => U.toast(`${name} left`, 'warn'));

  function pollKeys() {
    const I = G.input; if (G.state.mode !== 'play' || U.blocking) return;
    if (I.pressed('Escape') && G.build.escUsed !== true) { G.pause(); if (!U.blocking) U.open('pause'); }
    else if (I.pressed('KeyT')) U.open('research');
    else if (I.pressed('KeyI')) U.open('fabricate');
    else if (I.pressed('KeyM')) U.open('map');
    else if (I.pressed('KeyL')) U.open('plans');
    else if (I.pressed('KeyO')) U.open('orders');
    else if (I.pressed('KeyE')) { const e = O(G.build.openable), p = e && { assembler: 'recipe', lab: 'research', core: 'fabricate', refinery: 'recipe', hall: 'recipe', transmitter: G.finale.stage >= G.cfg.FINALE.stages.length && !G.finale.on ? 'air' : null }[e.type]; if (p) U.open(p, e); }
  }
  // Middle click in first person marks what you aim at for the squad.
  let midWas = false; const o = new THREE.Vector3(), d = new THREE.Vector3();
  function pollPing() { const m = G.input.mouse.m === true, hit = m && !midWas; midWas = m; if (!hit || !G.net.online || G.state.mode !== 'play' || U.blocking || G.view !== 'fps') return; G.director.pointerRay(o, d); const h = G.combat.ray(o, d, 400); if (h?.point) G.net.ping(h.point); }
  function update(real) {
    if (!booted && G.state.mode !== 'boot' && ++frames > 2) { booted = true; window.__bootDone?.(); }
    pollKeys(); pollPing();
    if (relock > 0) grab(real); if (loading.out > 0 && --loading.out === 0) { loading.on = false; loadEl.classList.add('gone'); setTimeout(() => { if (!loading.on) show(loadEl, false); }, 500); mark(); if (G.state.mode === 'play') regrab(); }
    for (let i = live.length - 1; i >= 0; i--) { const t = live[i]; t.t -= real; if (t.t < .3) t.el.classList.add('out'); if (t.t <= 0) { t.el.remove(); live.splice(i, 1); } }
    hud.update(real); touch?.update(real); if (G.state.mode === 'menu') menus.menu.update(real); U.top?.update?.(real);
  }
  setMode();
  if (/^#join-/i.test(location.hash)) setTimeout(() => { if (G.state.mode === 'menu') U.open('coop'); }, 60);
  return U;
}
