// Stairs you take by asking: the flats have a door on the street and a door on the roof, and nothing worth seeing in between.
//   G.stairs.near   {text} while there is a door to use, for the prompt      G.stairs.busy   on the way
import { toWorld } from './upstairs.js';
const { hypot, abs, min, max } = Math, OUT = .22, WALK = 1.25, BACK = .35;
export function createStairs(G) {
  const near = [], fade = document.createElement('div'); fade.className = 'stairfade'; fade.style.cssText = 'position:fixed;inset:0;background:#07090a;opacity:0;pointer-events:none;z-index:4;display:none'; document.body.append(fade); let look = 0, hint = null, trip = null, step = 0;
  const show = k => { fade.style.display = k > 0 ? 'block' : 'none'; fade.style.opacity = String(k); };
  function find(p) {
    near.length = 0; let best = null, bd = 1.75; for (const h of G.world.houses?.(p.x, p.z, 18, near) ?? near) if (h.flat) for (const z of h.flat.doors) for (const up of [true, false]) { const q = toWorld(h, up ? h.flat.hw + .75 : 1.25, z), y = up ? G.world.heightAt(q[0], q[1]) : h.y + h.flat.y, d = hypot(q[0] - p.x, q[1] - p.z); if (d < bd && abs(p.y - y) < 1.4) { bd = d; best = { h, z, up, text: up ? 'Take the stairs to the roof' : 'Take the stairs down' }; } } return best;
  }
  return {
    get near() { return trip ? null : hint; }, get busy() { return !!trip; }, reset() { trip = hint = null; show(0); },
    take(q) { trip = { ...q, t: 0, moved: false }; hint = null; G.audio?.play?.('lid', { vol: .6 }); },
    update(dt) {
      const P = G.player, ok = G.state.mode === 'play' && G.view === 'fps' && P.alive && !P.ride && !G.build.active; if (trip && !ok) { trip = null; show(0); } if (!ok) { hint = null; return; }
      if (trip) {
        trip.t += dt; P.vel.set(0, 0, 0); const T = trip, t = T.t; show(t < OUT ? t / OUT : t < OUT + WALK ? 1 : max(0, 1 - (t - OUT - WALK) / BACK)); if ((step -= dt) < 0 && t > OUT * .5 && t < OUT + WALK) { step = .21; G.audio?.play?.('step_rock', { vol: .5, pitch: T.up ? 1.05 : .95 }); }
        if (!T.moved && t > OUT + WALK * .6) { T.moved = true; const q = toWorld(T.h, T.up ? 1.45 : T.h.flat.hw + 1.05, T.z), y = T.up ? T.h.y + T.h.flat.y : G.world.groundAt(q[0], q[1], T.h.y + 1); P.pos.set(q[0], y, q[1]); P.vel.set(0, 0, 0); const o = toWorld(T.h, 9, T.z); P.yaw = Math.atan2(q[0] - o[0], q[1] - o[1]); P.pitch = 0; G.audio?.play?.('lid', { vol: .7 }); } if (t > OUT + WALK + BACK) { trip = null; show(0); } return;
      }
      if ((look -= dt) < 0) { look = .12; hint = find(P.pos); } if (hint && !G.ui.blocking && G.input.pressed('KeyE')) this.take(hint);
    },
  };
}
