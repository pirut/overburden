// What heavy weapons and the dark put on the screen: the box round what a missile is looking at, where a mortar round will land,
// who has just heard you, and the goggles.
import * as THREE from 'three';
import { el, svg, glyph, key, text, html, show, cls, css, attr, tr, N } from './ui-kit.js';

export function createOpsHud(G) {
  const v = new THREE.Vector3(), P = { x: 0, y: 0, off: false }, at = (x, y, z) => { v.set(x, y, z).project(G.camera); const b = v.z > 1; P.x = (v.x * .5 + .5) * innerWidth; P.y = (.5 - v.y * .5) * innerHeight; P.off = b || P.x < 12 || P.y < 12 || P.x > innerWidth - 12 || P.y > innerHeight - 12; return P; };
  const lockT = el('span'), lock = el('div', 'olock', el('i'), el('i'), el('i'), el('i'), lockT), lobT = el('b'), lob = el('div', 'olob', svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22 5 13a8 8 0 1 1 14 0zM12 8a2 2 0 1 0 0 .01" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>'), lobT), note = el('div', 'onote'), odd = Array.from({ length: 4 }, () => el('i', 'oodd', '?')), gT = el('span', '', 'Goggles'), aaT = el('span'), aa = el('div', 'oaa', svg(glyph('aagun')), aaT), gog = el('div', 'ogog plate', key('KeyJ'), gT), run = el('div', 'orun');
  const root = el('div', 'ops', aa, lock, lob, note, ...odd, gog, run); let none = 0, dist = 0; for (const n of [lock, lob, note, gog, aa, run, ...odd]) n.hidden = true;
  G.bus.on('lock', ({ state, e }) => { if (state === 'none') none = 1.6; if (state === 'on' || state === 'seek') none = 0; });
  G.bus.on('enemy:odd', ({ enemy, id, saw }) => { const e = enemy ?? G.enemies.byId?.(id); if (!e) return; const n = odd.find(q => q._e === e) ?? odd.reduce((a, b) => N(a._t) < N(b._t) ? a : b); n._e = e; n._t = saw ? 1.6 : 3.2; text(n, saw ? '!' : '?'); cls(n, 'saw', saw); });
  return {
    el: root, update(real, play, fps) {
      const W = G.weapons, on = play && fps && G.player.alive && !G.ui.blocking && !G.build.active && !G.player.ride, L = on && W.cur === 'heron' ? W.lock : null, heron = on && W.cur === 'heron' && N(G.player.adsT) > .7;
      show(lock, L); if (L) { const e = L.e, s = at(e.pos.x, e.pos.y + e.height * .5, e.pos.z), d = dist = Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z), px = innerHeight / 2 / Math.tan(G.camera.fov * Math.PI / 360) / Math.max(4, d), size = Math.max(34, Math.min(innerHeight * .5, (e.radius * 2.1) * px)) * (1 + (1 - L.k) * .55); css(lock, 'width', `${size.toFixed(0)}px`); css(lock, 'height', `${size.toFixed(0)}px`); tr(lock, `translate(${(s.x - size / 2).toFixed(1)}px,${(s.y - size / 2).toFixed(1)}px)`); cls(lock, 'on', L.k >= 1); css(lock, 'opacity', s.off ? '0' : '1'); text(lockT, L.k >= 1 ? `Locked, ${Math.round(d)} m` : 'Hold it there'); }
      none -= real; const say = heron && !L ? W.mag.heron > 0 ? none > 0 ? 'No lock. It needs something with an engine, in the open' : 'Looking for an engine' : '' : ''; show(note, say); if (say) { text(note, say); cls(note, 'bad', none > 0); }
      const m = on && W.cur === 'stork'; show(lob, m); if (m) { const q = W.lobAt(), s = at(q.x, q.y + .4, q.z); css(lob, 'opacity', s.off ? '0' : '1'); tr(lob, `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`); text(lobT, `${Math.round(q.r)} m`); }
      for (const n of odd) { if (!(n._t > 0)) { show(n, false); continue; } n._t -= real; const e = n._e, ok = play && fps && e && !e.dead && !e.sq?.alert; if (!ok) n._t = 0; show(n, ok); if (ok) { const s = at(e.pos.x, e.pos.y + e.height + .35, e.pos.z); css(n, 'opacity', s.off ? '0' : Math.min(1, n._t * 2).toFixed(2)); tr(n, `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`); } }
      { let left = 99; if (play && fps && G.player.alive) for (const q of G.arty?.flying ?? []) if (!q.mine && q.T - q.t < left && (q.ring || q.T - q.t < 2) && Math.hypot(q.x - G.player.pos.x, q.z - G.player.pos.z) < 11) left = q.T - q.t; show(run, left < 99); if (left < 99) text(run, `A shell lands here in ${Math.max(0, left).toFixed(1)} s. Move`); }
      const T = play && fps ? G.air?.threat : null; show(aa, T); if (T) { const s = at(T.e.pos.x, T.e.pos.y + 2.4, T.e.pos.z), back = v.z > 1, x = Math.max(80, Math.min(innerWidth - 80, back ? innerWidth - s.x : s.x)), y = Math.max(90, Math.min(innerHeight * .72, back ? innerHeight * .7 : s.y)); tr(aa, `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`); text(aaT, `Anti-air, ${Math.round(T.d)} m`); cls(aa, 'near', T.near); }
      const nv = G.night, see = play && fps && nv?.dark && nv.has && !G.ui.blocking && G.input.device === 'keys'; show(gog, see); if (see) text(gT, nv.goggles ? 'Goggles off' : 'Goggles on');
    },
  };
}
