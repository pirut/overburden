// Owns the camera: first person, tactical overhead, menu cinematics, deployment dive, death and shake.
import * as THREE from 'three';
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, clamp = THREE.MathUtils.clamp;

export function createDirector(G) {
  const cam = G.camera, focus = new THREE.Vector3(), want = new THREE.Vector3(), pA = new THREE.Vector3(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), look = new THREE.Vector3(), m = new THREE.Matrix4(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let ring = null, zoom = 30, zoomTo = 30, yaw = 0, yawTo = 0, trauma = 0, slow = 0, slowTo = 1, inf = null, clock = 0, deathT = 0;
  const pf = { x: 0, v: 0 }, pr = { x: 0, v: 0 }, settle = (s, k, c, dt) => { const n = Math.max(1, Math.ceil(dt / .008)), h = Math.min(dt, .1) / n; for (let i = 0; i < n; i++) { s.v += (-k * s.x - c * s.v) * h; s.x += s.v * h; } if (Math.abs(s.x) + Math.abs(s.v) * .02 < .002) s.x = s.v = 0; return s.x; };
  // Menu shots: position A→B, look-at A→B, seconds
  const shots = [
    [[-16, 2.2, 17], [-7, 2.6, 19], [2, 2.6, 2], [3, 3, 0], 11], [[26, 9, -20], [16, 7, -26], [4, 1, 0], [0, 2, 2], 11],
    [[9, 1.1, 8], [13, 1.5, 3], [2, 1.2, -9], [4, 1.4, -8], 9], [[-34, 20, -30], [-22, 26, -36], [0, 0, 0], [2, 0, 4], 12],
  ];
  let shot = 0, shotT = 0;
  const D = {
    get view() { return G.view; }, t: 0, focus, shot: () => ({ i: shot, t: shotT, len: (G.attract?.shots?.[shot] ?? shots[shot % shots.length])[4] }),
    setView(view) {
      if (view === G.view || !G.player.alive || G.player.ride) return; G.view = view;
      if (view === 'tactical') { focus.copy(G.player.pos); focus.y = 0; want.copy(focus); zoomTo = 30; zoom = 24; yaw = yawTo = Math.round(G.player.yaw / (Math.PI / 2)) * Math.PI / 2; G.input.unlock(); } else if (!G.ui.blocking) G.input.lock();
      G.bus.emit('view', { view });
    },
    panTo(x, z) { want.set(x, 0, z); },
    shake(amount, pos) { if (pos) amount *= Math.max(0, 1 - cam.position.distanceTo(pos) / 60) ** 1.4; trauma = Math.min(1, trauma + amount * .8); },
    // One shot or one jolt of the gun: the lens jumps open by `deg` and the horizon tips by `roll` degrees, both back within a few frames. The point of aim never moves.
    punch(deg, roll = 0) { const k = G.settings.shake ?? 1; pf.x = Math.min(2.2, pf.x + deg * .62 * k); pf.v += deg * 13 * k; pr.x += roll * .3 * k; pr.v += roll * 22 * k; },
    // After a win: circle whatever is at pos, h metres tall. null lets go.
    orbit(pos, h = 30) { ring = pos ? { p: pos.clone(), h, t: 0, a: G.player.yaw + 2.6 } : null; },
    slowmo(scale, sec) { slow = sec; slowTo = scale; },
    pointerRay(o, d) {
      if (G.view === 'fps') { cam.getWorldPosition(o); cam.getWorldDirection(d); return; }
      cam.updateMatrixWorld(); o.setFromMatrixPosition(cam.matrixWorld); d.set(G.input.mouse.x, G.input.mouse.y, .5).unproject(cam).sub(o).normalize();
    },
    // Dive from orbit into the player's eyes, then call done.
    infil(done) { inf = { t: 0, len: 4.2, done }; },
    reset() { ring = null; D.t = 0; G.view = 'fps'; trauma = slow = pf.x = pf.v = pr.x = pr.v = 0; G.time.scale = 1; inf = null; deathT = 0; },
    update(dt, real) {
      clock += real; if (slow > 0) { slow -= real; G.time.scale += (slowTo - G.time.scale) * Math.min(1, real * 14); } else G.time.scale += (1 - G.time.scale) * Math.min(1, real * 5);
      const mode = G.state.mode, fov0 = cam.fov; let fov = G.settings.fov;
      if (mode === 'menu' || mode === 'boot') {
        const list = G.attract?.shots?.length ? G.attract.shots : shots; shot %= list.length; shotT += real; if (shotT > list[shot][4]) { shot = (shot + 1) % list.length; shotT = 0; } const s = list[shot];
        const k = shotT / s[4]; cam.position.set(...s[0]).lerp(v.set(...s[1]), k); cam.position.y += G.world.heightAt(cam.position.x, cam.position.z); look.set(...s[2]).lerp(v.set(...s[3]), k); cam.up.copy(up); cam.lookAt(look); fov = 42;
        focus.set(0, 0, 0);
      } else if (ring && mode === 'over') {
        ring.t += real; const a = ring.a + ring.t * .06, R = 34, x = ring.p.x + Math.cos(a) * R, z = ring.p.z + Math.sin(a) * R; cam.position.set(x, Math.max(ring.p.y + 5, G.world.heightAt(x, z) + 2.4), z); look.set(ring.p.x - Math.sin(a) * 9, ring.p.y + ring.h * .46, ring.p.z + Math.cos(a) * 9); cam.up.copy(up); cam.lookAt(look); fov = 56; focus.copy(ring.p);
      } else if (inf) {
        inf.t += real; const k = Math.min(1, inf.t / inf.len), e = ease(k); G.player.applyCamera(cam); pB.copy(cam.position); qB.copy(cam.quaternion); fov = cam.fov;
        pA.set(pB.x - 40, 210, pB.z + 90); v.copy(pA).lerp(pB, e); v.y = pB.y + (pA.y - pB.y) * Math.pow(1 - e, 1.7); m.lookAt(v, pB, up); qA.setFromRotationMatrix(m);
        cam.position.copy(v); cam.quaternion.copy(qA).slerp(qB, THREE.MathUtils.smoothstep(k, .72, 1)); fov = THREE.MathUtils.lerp(28, fov, e); if (k >= 1) { const f = inf.done; inf = null; f?.(); }
      } else {
        D.t = clamp(D.t + (G.view === 'tactical' ? real : -real) / .5, 0, 1);
        if (D.t < 1) { G.player.applyCamera(cam); fov = cam.fov; const f = settle(pf, 420, 30, real), r = settle(pr, 380, 24, real); if (f) fov += Math.max(-.8, f) * Math.min(1, fov / 50); if (r) cam.rotateZ(r * Math.PI / 180); }
        if (D.t > 0) {
          const I = G.input, busy = mode === 'paused' || G.ui.blocking, sp = zoom * 1.1 * real;
          if (!busy && G.view === 'tactical') {
            const f = (I.down('KeyW') || I.down('ArrowUp') ? 1 : 0) - (I.down('KeyS') || I.down('ArrowDown') ? 1 : 0), r = (I.down('KeyD') || I.down('ArrowRight') ? 1 : 0) - (I.down('KeyA') || I.down('ArrowLeft') ? 1 : 0);
            want.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * sp; want.z += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * sp;
            if (I.mouse.m) { const k = zoom / innerHeight * 1.2; want.x -= (Math.cos(yaw) * I.mouse.dx + Math.sin(yaw) * I.mouse.dy) * k; want.z -= (-Math.sin(yaw) * I.mouse.dx + Math.cos(yaw) * I.mouse.dy) * k; }
            if (I.mouse.wheel) zoomTo = clamp(zoomTo * (1 + I.mouse.wheel * .12), 12, 70); if (I.pressed('KeyZ') && I.down('ShiftLeft')) yawTo += Math.PI / 2;
            
          }
          const q = 1 - Math.exp(-real * 12); focus.lerp(want, q); zoom += (zoomTo - zoom) * q; yaw += (yawTo - yaw) * q;
          pB.set(focus.x + Math.sin(yaw) * zoom * .52, zoom * .9, focus.z + Math.cos(yaw) * zoom * .52); m.lookAt(pB, focus, up); qB.setFromRotationMatrix(m);
          const e = ease(D.t); if (D.t < 1) { cam.position.lerp(pB, e); cam.position.y += Math.sin(e * Math.PI) * 2; cam.quaternion.slerp(qB, e); fov = THREE.MathUtils.lerp(fov, 46, e); } else { cam.position.copy(pB); cam.quaternion.copy(qB); fov = 46; }
        }
        if (!G.player.alive) { deathT = Math.min(1, deathT + real * .8); cam.position.y += deathT * -.9; cam.rotateZ(deathT * .7); } else deathT = 0;
      }
      if (mode !== 'tactical' && mode !== 'menu' && G.view === 'fps') focus.copy(G.player.pos);
      trauma = Math.max(0, trauma - real * 1.5); const s = trauma * trauma * (G.settings.shake ?? 1);
      if (s > 1e-4) { const n = (a, b) => Math.sin(clock * a) * .6 + Math.sin(clock * b + a) * .4; cam.rotateX(n(61, 97) * s * .035); cam.rotateY(n(73, 113) * s * .035); cam.rotateZ(n(53, 89) * s * .05); cam.position.y += n(67, 101) * s * .08; }
      if (Math.abs(cam.fov - fov) > .01 || Math.abs(fov0 - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
    },
  };
  G.bus.on('player:hurt', ({ amount }) => D.shake(Math.min(.5, amount / 60)));
  return D;
}
