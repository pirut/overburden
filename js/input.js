// Keyboard, mouse and pointer lock. Edges (pressed, lp, rp) last exactly one frame.
// If the browser refuses pointer lock, looking falls back to plain mouse movement.
export function createInput(G) {
  const el = G.renderer.domElement, keys = new Set(), edge = new Set(), up = new Set();
  const mouse = { dx: 0, dy: 0, l: false, r: false, m: false, lp: false, rp: false, lr: false, rr: false, wheel: 0, x: 0, y: 0, px: 0, py: 0 };
  const I = {
    mouse, touch: matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0, device: 'keys', next: [], // next = things to do at the start of the coming frame
    locked: false, wantLock: false, lockRefused: false,
    down: c => keys.has(c), pressed: c => edge.has(c), released: c => up.has(c),
    press(c) { if (!keys.has(c)) edge.add(c); keys.add(c); }, release(c) { keys.delete(c); up.add(c); },
    lock() {
      I.wantLock = true; if (I.touch || document.pointerLockElement === el) return;
      const bad = () => { I.lockRefused = true; };
      try { const p = el.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { el.requestPointerLock()?.catch?.(bad); } catch { bad(); } }); } catch { bad(); }
    },
    unlock() { I.wantLock = false; try { document.exitPointerLock?.(); } catch { /* not locked */ } },
    clear() { keys.clear(); mouse.l = mouse.r = mouse.m = false; },
    endFrame() { edge.clear(); up.clear(); mouse.dx = mouse.dy = mouse.wheel = 0; mouse.lp = mouse.rp = mouse.lr = mouse.rr = false; if (I.next.length) for (const f of I.next.splice(0)) f(); },
  };
  if (I.touch) I.device = 'touch'; // keys, touch or pad: what is being played with right now. pad.js changes it
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) && e.target.type !== 'range';
  addEventListener('keydown', e => {
    if (typing(e)) return;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'KeyF', 'Slash', 'Quote'].includes(e.code) && !e.ctrlKey && !e.metaKey && G.state.mode !== 'menu') e.preventDefault();
    if (e.ctrlKey || e.metaKey) { const c = { KeyC: 'Copy', KeyX: 'Cut', KeyV: 'Paste' }[e.code]; if (c && !e.repeat && G.state.mode === 'play') { e.preventDefault(); edge.add(c); } return; }
    if (!e.repeat) edge.add(e.code); keys.add(e.code);
  });
  addEventListener('keyup', e => { keys.delete(e.code); up.add(e.code); });
  addEventListener('blur', () => { I.clear(); if (G.state.mode === 'play') G.pause?.(); });
  el.addEventListener('mousedown', e => {
    if (G.state.mode === 'play' && G.view === 'fps' && !I.locked && !G.ui?.blocking) { const refused = I.lockRefused; I.lock(); if (!refused) return; }
    if (e.button === 0) mouse.l = mouse.lp = true; if (e.button === 2) mouse.r = mouse.rp = true; if (e.button === 1) { mouse.m = true; e.preventDefault(); }
  });
  addEventListener('mouseup', e => { if (e.button === 0) { if (mouse.l) mouse.lr = true; mouse.l = false; } if (e.button === 2) { if (mouse.r) mouse.rr = true; mouse.r = false; } if (e.button === 1) mouse.m = false; });
  addEventListener('mousemove', e => {
    mouse.px = e.clientX; mouse.py = e.clientY; mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = 1 - e.clientY / innerHeight * 2;
    if (I.locked || I.lockRefused || mouse.m) { mouse.dx += Math.max(-250, Math.min(250, e.movementX || 0)); mouse.dy += Math.max(-250, Math.min(250, e.movementY || 0)); }
  });
  addEventListener('contextmenu', e => { if (G.state.mode !== 'menu') e.preventDefault(); });
  el.addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerlockchange', () => {
    const was = I.locked; I.locked = document.pointerLockElement === el;
    if (I.locked) I.lockRefused = false;
    // Esc drops the lock without a key event: treat a lock we didn't release as a pause request.
    if (was && !I.locked && I.wantLock && G.state.mode === 'play') G.pause?.();
  });
  document.addEventListener('pointerlockerror', () => { I.lockRefused = true; });
  return I;
}
