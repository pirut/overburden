// The game as an app: installing it, keeping an installed copy up to date, filling the screen of a phone, and keeping
// that screen awake. Nothing here is needed to play in an ordinary browser tab.
export function createApp(G) {
  const UA = navigator.userAgent, ios = /iP(hone|ad|od)/.test(UA) || (/Mac/.test(UA) && navigator.maxTouchPoints > 1), touch = G.input.touch, root = document.documentElement;
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone),(display-mode: fullscreen),(display-mode: minimal-ui)').matches; // asked once, before the page itself ever goes full screen
  const testing = new URLSearchParams(location.search).has('test'), quiet = p => p?.catch?.(() => {});
  const A = {
    ios, installed, updating: false, changed() {},
    get canInstall() { return !A.installed && (!!window.__install || ios && touch); }, get byHand() { return !window.__install; },
    async install() { const p = window.__install; if (!p) return false; window.__install = null; p.prompt(); const r = await p.userChoice.catch(() => null); A.changed(); return r?.outcome === 'accepted'; },
    // Called from a tap that starts or resumes play: only then may a page take the whole screen.
    fill() { if (!touch) return; if (!document.fullscreenElement && !A.installed && root.requestFullscreen) quiet(root.requestFullscreen({ navigationUI: 'hide' }).then(turn)); else turn(); },
    check() { if (reg && navigator.onLine !== false && performance.now() - asked > 6e4) { asked = performance.now(); quiet(reg.update()); } apply(); },
  };
  const turn = () => { try { quiet(screen.orientation?.lock?.('landscape')); } catch { /* not every browser can */ } };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__install = e; A.changed(); }); addEventListener('appinstalled', () => { window.__install = null; A.changed(); });

  // ---- updates. A new version downloads in the background and takes over at the title screen, never in the middle of a run.
  let reg = null, asked = 0; const ready = () => reg?.waiting && navigator.serviceWorker.controller;
  const version = w => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = e => r(e.data); w.postMessage('version', [c.port2]); setTimeout(() => r(null), 3000); }); let looking = false;
  async function apply() {
    if (looking || !ready()) return; looking = true; const [a, b] = await Promise.all([version(reg.waiting), version(navigator.serviceWorker.controller)]).catch(() => [0, 0]); looking = false; if (!reg.waiting) return;
    if (a && a === b) { reg.waiting.postMessage('go'); return; } // the same version once more: nothing to start again for
    if (A.updating || !ready() || G.state.mode !== 'menu' || G.deploying || G.ui?.top || G.net.role !== 'solo') return; A.updating = true; A.changed(); reg.waiting.postMessage('go'); setTimeout(() => { A.updating = false; A.changed(); }, 8000);
  }
  async function register() {
    try { reg = await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('[app] no offline copy:', e?.message ?? e); return; }
    asked = performance.now(); const watch = w => w?.addEventListener('statechange', () => { if (w.state === 'installed') apply(); }); reg.addEventListener('updatefound', () => watch(reg.installing)); watch(reg.installing); apply(); if (navigator.serviceWorker.controller) quiet(reg.update()); // registering again does not look for a new version by itself
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (A.updating) location.reload(); });
    G.bus.on('mode', ({ mode }) => { if (mode === 'menu') setTimeout(A.check, 400); }); G.bus.on('ui:close', () => setTimeout(apply, 60)); setInterval(() => { if (!document.hidden) A.check(); }, 9e5);
  }
  if ('serviceWorker' in navigator && isSecureContext && !testing) { if (document.readyState === 'complete') setTimeout(register, 1500); else addEventListener('load', () => setTimeout(register, 1500)); }

  // ---- the whole screen, really. A home screen app on an iPhone that starts upright and is then turned can keep the strip
  // it had left for the clock: the page is one strip too short and sits below a black bar. Asking for the layout again clears it.
  let tries = 0, timer = 0; const short = () => { if (!ios || !installed) return 0; const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), wide = innerWidth > innerHeight; return Math.round((wide ? a : b) - innerHeight); };
  function settle() {
    if (scrollX || scrollY) scrollTo(0, 0); if (ios && installed && innerHeight > innerWidth) over(); const gap = short(), typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName); if (gap < 8 || typing) { tries = 0; root.style.removeProperty('--full'); return; }
    if (tries++ < 5) { const m = document.querySelector('meta[name=viewport]'), was = m.dataset.was ??= m.content; m.content = was.replace('viewport-fit=cover', 'viewport-fit=auto'); void root.offsetHeight; requestAnimationFrame(() => { m.content = was; void root.offsetHeight; scrollTo(0, 0); clearTimeout(timer); timer = setTimeout(() => { dispatchEvent(new Event('resize')); settle(); }, 90 * tries); }); }
    else if (gap < 130 && over()) { root.style.setProperty('--full', `${innerHeight + gap}px`); dispatchEvent(new Event('resize')); } // it will not budge: reach past the edge instead
  }
  // Whether the page may draw under the clock is decided when the app is added. Held upright, the inset at the top gives it away.
  function over() { if (innerHeight > innerWidth) { const p = document.createElement('i'); p.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top)'; document.body.append(p); const h = p.offsetHeight; p.remove(); try { localStorage.setItem('overburden.over', h > 20 ? '1' : '0'); } catch { /* fine */ } return h > 20; } try { return localStorage.getItem('overburden.over') === '1'; } catch { return false; } }
  A.height = () => parseFloat(root.style.getPropertyValue('--full')) || innerHeight; A.settle = settle;
  if (touch) {
    const later = () => { tries = 0; for (const t of [0, 120, 400, 900, 1800]) setTimeout(settle, t); }; addEventListener('orientationchange', () => { later(); setTimeout(() => dispatchEvent(new Event('resize')), 350); }); addEventListener('pageshow', later); document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); }); screen.orientation?.addEventListener?.('change', later); later();
    addEventListener('focusout', () => setTimeout(settle, 250)); for (const k of ['gesturestart', 'gesturechange']) addEventListener(k, e => e.preventDefault(), { passive: false }); document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  }

  // ---- the screen stays on while you play
  let lock = null; const awake = async () => { const want = G.state.mode === 'play' && !document.hidden; try { if (want && !lock) { lock = await navigator.wakeLock?.request('screen') ?? null; lock?.addEventListener('release', () => { lock = null; }); } else if (!want && lock) { const l = lock; lock = null; await l.release(); } } catch { lock = null; } };
  if (touch) { G.bus.on('mode', awake); document.addEventListener('visibilitychange', awake); }
  return A;
}
