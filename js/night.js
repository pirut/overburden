// Night and what you see of it. After every second assault it gets dark for a few minutes: whoever is out there sees half as far
// and goes by what he hears, and people who have done their research put on goggles.
//   G.night.dark        it is night, by the clock or because an assault brought it        G.night.goggles   they are on
//   G.night.has         goggles are to be had        G.night.toggle()        G.night.on   a night of the clock is running (host and clients)
// Also draws what goes with it: torches of men who feel safe, the beam of a laser on your gun, the ring where a mortar round comes down.
import * as THREE from 'three';
const { min, max, sin, cos, hypot } = Math, UP = new THREE.Vector3(0, 1, 0), EVERY = 2, BEFORE = 100, LONG = [70, 220], AFTER = 32, TORCHES = 48;

export function createNight(G) {
  let on = false, wait = 0, left = 0, goggles = false, wish = true, was = false, clock = 0, mesh = null, ringK = 0; const S = G.state, host = () => G.auth !== false, emit = (n, d) => G.bus.emit(n, d);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), e = new THREE.Euler(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), ref = Object.assign(new THREE.Object3D(), { fov: 60 });
  function begin() { on = true; G.world.setMood('night', 18); emit('night', { on: true, left }); }
  function end(quiet) { if (!on) return; on = false; if (!quiet && S.phase === 'build') G.world.setMood('dawn', 20); emit('night', { on: false }); }
  // ---- drawing ---------------------------------------------------------------------------------------------------------------
  const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false };
  function build() {
    if (mesh) return; const cone = new THREE.CylinderGeometry(.04, 1, 1, 18, 6, true); cone.translate(0, -.5, 0); cone.rotateX(Math.PI / 2); // from the hand along +z... turned to −z below
    const beamM = new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uK: { value: 1 } }, vertexShader: 'attribute float aT; varying float vT; varying vec3 vN, vV; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vT = -position.z; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float vT; varying vec3 vN, vV; uniform float uK; void main() { float f = abs(dot(normalize(vN), normalize(vV))), a = pow(1. - vT, 1.7) * smoothstep(.0, .75, f) * uK; gl_FragColor = vec4(vec3(1., .93, .74) * a * .34, 1.); }' });
    const spotG = new THREE.CircleGeometry(1, 24); spotG.rotateX(-Math.PI / 2); const spotM = new THREE.ShaderMaterial({ ...ADD, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uK: { value: 1 } }, vertexShader: 'varying vec2 u; void main() { u = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float uK; void main() { float r = length(u); gl_FragColor = vec4(vec3(1., .9, .68) * (pow(max(0., 1. - r), 1.5) * .42 + smoothstep(1., .55, r) * .06) * uK, 1.); }' });
    const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.visible = false; o.count = 0; o.renderOrder = 4; G.scene.add(o); return o; };
    // laser: a thin strip that always faces you, and a dot
    const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); strip.setIndex([0, 1, 2, 0, 2, 3]);
    const lm = new THREE.ShaderMaterial({ ...ADD, side: THREE.DoubleSide, uniforms: { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: .004 }, uK: { value: 1 } }, vertexShader: 'uniform vec3 uA, uB; uniform float uW; varying vec2 u; void main() { vec3 p = mix(uA, uB, position.x), c = normalize(cross(uB - uA, cameraPosition - p)); float d = distance(cameraPosition, p); u = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(p + c * position.y * (uW + d * .0011), 1.); }', fragmentShader: 'varying vec2 u; uniform float uK; void main() { float a = 1. - abs(u.y); gl_FragColor = vec4(vec3(.25, 1.6, .5) * a * a * uK * (.35 + .65 * smoothstep(0., .04, u.x)), 1.); }' }), laser = new THREE.Mesh(strip, lm); laser.frustumCulled = false; laser.visible = false; laser.renderOrder = 6;
    const dotM = new THREE.ShaderMaterial({ ...ADD, depthTest: true, uniforms: { uK: { value: 1 } }, vertexShader: 'varying vec2 u; void main() { u = position.xy; vec4 c = viewMatrix * modelMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); c.z += .12; gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0., 0.)); }', fragmentShader: 'varying vec2 u; uniform float uK; void main() { float r = length(u); gl_FragColor = vec4(vec3(.5, 3.6, 1.1) * (smoothstep(.34, .16, r) + exp(-r * 5.) * .35 * smoothstep(1., .7, r)) * uK, 1.); }' }), dot = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dotM); dot.frustumCulled = false; dot.visible = false; dot.renderOrder = 7;
    const ringM = new THREE.ShaderMaterial({ ...ADD, depthTest: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uK: { value: 1 } }, vertexShader: 'varying vec2 u; void main() { u = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float uT, uK; void main() { float r = length(u), w = fwidth(r), a = 1. - smoothstep(w, w * 2.6, abs(r - .97)); float g = atan(u.y, u.x); a *= .55 + .45 * step(.5, fract(g * 3.8197 + uT * .4)); a += (1. - smoothstep(w, w * 2.4, abs(min(abs(u.x), abs(u.y))))) * step(r, .16); a += .07 * step(r, .97); if (a < .01) discard; gl_FragColor = vec4(vec3(1.6, .55, .16) * a * uK, 1.); }' }), ring = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ringM); ring.frustumCulled = false; ring.visible = false; ring.renderOrder = 7;
    G.scene.add(laser, dot, ring); mesh = { cone: inst(cone, beamM, TORCHES), spot: inst(spotG, spotM, TORCHES), laser, dot, ring };
  }
  function torches(dark) {
    const c = G.camera.position; let n = 0; if (dark) for (const m of G.enemies.list) {
      if (n >= TORCHES || !m.soldier || m.dead || !m.calm && !m.odd || (m.id ?? 0) % 3 === 1 || m.mount) continue; const D = hypot(m.pos.x - c.x, m.pos.z - c.z); if (D > 170) continue; const fx = -sin(m.yaw), fz = -cos(m.yaw), sway = sin(clock * .9 + m.id) * .12, L = 8.5; p.set(m.pos.x + fx * .32 + cos(m.yaw) * .2, m.pos.y + 1.22, m.pos.z + fz * .32 - sin(m.yaw) * .2);
      M.compose(p, q.setFromEuler(e.set(-.17, m.yaw + sway, 0, 'YXZ')), s.set(1.5, 1.5, L)); mesh.cone.setMatrixAt(n, M); const r = 6.4, x = p.x - sin(m.yaw + sway) * r, z = p.z - cos(m.yaw + sway) * r; M.compose(a.set(x, G.world.heightAt(x, z) + .07, z), q.setFromEuler(e.set(0, m.yaw + sway, 0, 'YXZ')), s.set(1.5, 1, 3.1)); mesh.spot.setMatrixAt(n++, M);
    }
    for (const o of [mesh.cone, mesh.spot]) { o.count = n; o.visible = n > 0; if (n) o.instanceMatrix.needsUpdate = true; } mesh.cone.material.uniforms.uK.value = goggles ? .6 : 1;
  }
  function beam(dark) {
    const W = G.weapons, P = G.player, fps = G.view === 'fps' && P.alive && S.mode === 'play' && !P.ride && !G.build.active && !W.reloading; P.applyCamera && P.applyCamera(ref); ref.updateMatrix(); if (!fps || !(W.anim.lower < .3) || P.st?.sprint || !W.view.laser?.(a, ref)) { mesh.laser.visible = mesh.dot.visible = false; return; }
    a.applyQuaternion(ref.quaternion).add(ref.position); P.aim ? P.aim(b, d) : (P.eye(b), P.forward(d)); const h = G.combat.ray(b, d, 160), to = h ? h.point : b.addScaledVector(d, 160), k = goggles ? 1 : dark ? .55 : .10, ads = P.adsT ?? 0; mesh.laser.visible = true; const u = mesh.laser.material.uniforms; u.uA.value.copy(a); u.uB.value.copy(to); u.uK.value = k * (1 - ads * .5); mesh.dot.visible = !!h; if (h) { mesh.dot.position.copy(h.point).addScaledVector(h.normal ?? UP, .012); mesh.dot.scale.setScalar(.012 + h.dist * .0022); mesh.dot.material.uniforms.uK.value = dark ? 1 : .8; }
  }
  function lob(dt) {
    const W = G.weapons, show = W.cur === 'stork' && G.view === 'fps' && G.player.alive && S.mode === 'play' && !G.build.active && !G.player.ride && !G.ui.blocking; ringK += ((show ? 1 : 0) - ringK) * min(1, dt * 10); mesh.ring.visible = ringK > .02; if (!mesh.ring.visible) return; const L = W.lobAt(), R = G.cfg.WEAPONS.stork.splash; mesh.ring.position.set(L.x, L.y + .15, L.z); const n = nrm(L.x, L.z); mesh.ring.quaternion.setFromUnitVectors(UP, n); mesh.ring.scale.setScalar(R); mesh.ring.material.uniforms.uT.value = clock; mesh.ring.material.uniforms.uK.value = ringK * (W.mag.stork > 0 ? 1 : .35);
  }
  const nn = new THREE.Vector3(), nrm = (x, z) => { const h = G.world.heightAt, k = 2.5; return nn.set(h(x - k, z) - h(x + k, z), 2 * k, h(x, z - k) - h(x, z + k)).normalize(); };

  const N = {
    get dark() { return S.mode !== 'menu' && S.mode !== 'boot' && G.world.mood === 'night'; }, get on() { return on; }, get goggles() { return goggles; }, get has() { return !!G.research.done?.has('quiet'); }, get left() { return left; },
    toggle() { if (!N.has) return; if (!N.dark && !goggles) { G.ui.toast?.('They only help in the dark', 'info', 'nv'); return; } wish = !goggles; },
    serialize: () => ({ on, left: Math.round(left), wait: Math.round(wait) }), load(o) { if (!o) return; wait = +o.wait || 0; left = +o.left || 0; if (o.on && left > 5) { on = true; G.world.setMood('night', 0); } },
    // A joined player hears that it is night; the clock is the host's.
    hear(v) { if (host() || !!v === on) return; v ? begin() : end(); },
    reset() { on = false; wait = left = 0; goggles = false; wish = true; was = false; if (mesh) for (const k in mesh) mesh[k].visible = false; },
    warm: () => build(),
    update(dt) {
      clock += dt; const play = S.mode === 'play';
      if (dt > 0 && play && host() && !G.finale?.on) { if (wait > 0 && (wait -= dt) <= 0) { if (S.phase === 'build' && S.timer > BEFORE + LONG[0]) { left = min(LONG[1], S.timer - BEFORE); begin(); } } else if (on && (left -= dt) <= 0) end(); if (on && S.phase !== 'build') end(true); }
      const dark = N.dark; if (dark !== was) { was = dark; if (dark) wish = true; } const to = dark && wish && N.has && G.player.alive && play && G.view === 'fps'; if (to !== goggles) { goggles = to; G.audio?.play?.(goggles ? 'nv_on' : 'nv_off'); emit('goggles', { on: goggles }); } if (play && !G.ui.blocking && G.input.pressed('KeyJ')) N.toggle();
      G.post.set?.('nv', goggles ? 1 : 0); build(); torches(dark && play); beam(dark); lob(max(dt, .001));
    },
  };
  G.bus.on('wave:clear', ({ wave }) => { if (host() && wave >= EVERY && wave % EVERY === 0) wait = AFTER; }); G.bus.on('wave:warn', () => { wait = 0; if (on) { on = false; emit('night', { on: false }); } });
  return N;
}
