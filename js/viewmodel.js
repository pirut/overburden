// First-person view of the gun and the arms that hold it. weapons.js owns the rules and hands over an
// animation state; everything here is presentation: springs, poses, reload keyframes, light.
// The gun scene is in camera space: x right, y up, −z forward, metres. vmCamera never moves.
import * as THREE from 'three';
import { gunRig, gunData, GUN_IDS } from './gunmodels.js';
import { gunMaterial, lensMaterial, occupancy, rrect } from './gunkit.js';
import { buildArm, applyPose, solveArm, gloveMaterial, POSES } from './gunarms.js';
import { VIEW, NADE, MELEE_SWING, NUDGE, track, between } from './gunposes.js';
import { GRIPS } from './gungrips.js';
const HIDE = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); // draws nothing, but nothing behind it is drawn either
const { clamp, lerp, smoothstep, degToRad: rad } = THREE.MathUtils, MM = .001, PI = Math.PI;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function createViewmodel(G) {
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), root = new THREE.Group(), guns = new Map(); G.vmScene.add(root);
  const armMat = gunMaterial({ arms: true, grime: .45 }), gloveMat = gloveMaterial(armMat), right = buildArm(1, armMat, gloveMat), left = buildArm(-1, armMat, gloveMat); root.add(right, left);
  for (const m of [right, left]) m.castShadow = m.receiveShadow = true;

  // Solved hand placements replace the rough ones; a pose is either a name or its own finger angles.
  for (const id in VIEW) { const v = VIEW[id], s = GRIPS[id] ?? {}; for (const n in s) { if (n === 'right') Object.assign(v.right = { ...v.right }, s[n]); else if (n === 'bolt') Object.assign(v.boltHand, s[n]); else if (v.left[n]) Object.assign(v.left[n], s[n]); } for (const a of [v.right, v.boltHand, ...Object.values(v.left)]) if (a && typeof a.pose === 'string') a.pose = POSES[a.pose]; const g = v.right.pose; v.pull = { ...g, i: [g.i[0] + 2, g.i[1] + 9, g.i[2] + 6, g.i[3] ?? 0] }; }

  // ---- models ------------------------------------------------------------------------------
  function add(id, fit) {
    const rig = gunRig(id, fit), mat = gunMaterial(), mesh = rig.skinned(mat), D = gunData(id, fit), holder = new THREE.Group(); const occ = occupancy(mesh.geometry, rig.range('cover')); mat.userData.uLid.value.x = mesh.skeleton.bones.findIndex(b => b.name === 'cover'); mat.userData.uOcc.value = occ.tex; mat.userData.uOccMin.value = occ.min; mat.userData.uOccSize.value = occ.size;
    mesh.castShadow = mesh.receiveShadow = true; holder.add(mesh); holder.visible = false; root.add(holder); const g = { id, holder, mesh, mat, occ, B: mesh.userData.bones, D, V: VIEW[id] };
    if (D.lens) { const L = D.lens, s = new THREE.Shape(rrect(L.w, L.h, L.r, 0, 0, L.kind === 3 ? 12 : 5).map(p => new THREE.Vector2(p[0] * MM, p[1] * MM))), geo = new THREE.ShapeGeometry(s), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (L.w * MM) + .5, uv.getY(i) / (L.h * MM) + .5); g.lens = new THREE.Mesh(geo, lensMaterial(L.kind, L.color)); g.lens.position.set(L.at[0] * MM, L.at[1] * MM, -L.at[2] * MM); g.lens.rotation.x = -.06; g.lens.renderOrder = 5; holder.add(g.lens); if (L.rear != null) { g.pane = new THREE.Mesh(geo, lensMaterial(L.kind, L.color)); g.pane.material.uniforms.uOn.value = 0; g.pane.position.copy(g.lens.position); g.pane.position.z = -L.rear * MM; g.pane.renderOrder = 6; holder.add(g.pane); } if (L.kind > 2) { g.mask = new THREE.Mesh(geo, HIDE); g.mask.position.copy(g.lens.position); g.mask.position.z -= .004; g.mask.scale.setScalar(1.03); g.mask.renderOrder = -9; g.mask.visible = false; holder.add(g.mask); } } // through a scope you do not see your own barrel
    guns.set(id, g); return g;
  }
  for (const id of GUN_IDS) add(id); add('tool');
  const props = {}; for (const id of ['grenade', 'knife']) { const m = new THREE.Mesh(gunRig(id).merged(), gunMaterial()); m.visible = false; m.castShadow = m.receiveShadow = true; const o = occupancy(m.geometry), u = m.material.userData; u.uOcc.value = o.tex; u.uOccMin.value = o.min; u.uOccSize.value = o.size; root.add(m); props[id] = m; }

  // hologram over the build tool
  const holoMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(0x8fd8ff) }, uT: { value: 0 }, uA: { value: 1 } },
    vertexShader: 'varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; varying vec2 vUv; uniform vec3 uC; uniform float uT, uA; void main() { vec2 e = min(vUv, 1. - vUv), w = fwidth(vUv) * 1.6; float l = 1. - min(smoothstep(0., w.x, e.x), smoothstep(0., w.y, e.y)); float s = .5 + .5 * sin(vP.y * 260. - uT * 7.); float a = (l * 1.6 + .10 + s * .10) * uA; gl_FragColor = vec4(uC * a, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const holo = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), holoMat); holo.renderOrder = 6; guns.get('tool').holder.add(holo);

  // ---- light: the world's sun turned into camera space, with self-shadowing ----------------
  const sun = new THREE.DirectionalLight(0xffd2a6, 2.6), rim = new THREE.DirectionalLight(0xbfe0ff, .55), flash = new THREE.PointLight(0xffb070, 0, 2.4, 1.15); sun.name = rim.name = flash.name = 'gun';
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -.52, right: .52, top: .52, bottom: -.52, near: .1, far: 3 }); sun.shadow.bias = -.0011; sun.shadow.normalBias = .0026; sun.shadow.radius = 2.5; sun.target.position.set(.02, -.12, -.42); G.vmScene.add(sun, sun.target, rim, rim.target, flash); rim.position.set(-.6, .5, -1);
  const ray = V(), sunDir = new THREE.Vector3(-.5, .7, .4), camQ = Q(), e0 = V(); let sunVis = 1, sunSeen = 1, probe = 0, foreign = null;

  // ---- animation state ---------------------------------------------------------------------
  const spring = (k, c) => ({ x: 0, v: 0, k, c }), S = { sx: spring(120, 13), sy: spring(120, 13), rz: spring(380, 23), rp: spring(330, 20), rw: spring(260, 18), rr: spring(240, 15), ry: spring(340, 22), land: spring(150, 14), aim: spring(230, 15), ix: spring(130, 13), iz: spring(130, 13) };
  const tick = (s, dt) => { const n = Math.max(1, Math.ceil(dt / .007)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (-s.k * s.x - s.c * s.v) * h; s.x += s.v * h; } return s.x; };
  let cur = null, aWas = 0, vxWas = 0, vzWas = 0, wall = 0, wallTo = 0, wallT = 0, trig = 0, blend = 0, shellW = 0, light = 0, clock = 0, fovNow = 54, side = 1;
  const pos = V(), rot = V(), g6 = new Float32Array(6), m6 = new Float32Array(6), one = new Float32Array(1), seg = { a: '', b: '', k: 0 }, tm = new THREE.Matrix4(), tb = new THREE.Matrix4(), ta = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), pivot = V(), at = V(), sc = V(1, 1, 1), wp = V(), wq = Q(), wp2 = V(), wq2 = Q(), rp = V(), rq = Q(), v = V(), q0 = Q();
  const shoulderR = new THREE.Vector3(.2, -.25, .1), shoulderL = new THREE.Vector3(-.12, -.35, .03), poleR = new THREE.Vector3(.62, -.72, .3), poleL = new THREE.Vector3(-.34, -.94, .12), unit = new THREE.Vector3(1, 1, 1);
  const acc = (o, k = 1) => { pos.x += o[0] * k; pos.y += o[1] * k; pos.z += o[2] * k; rot.x += o[3] * k; rot.y += o[4] * k; rot.z += o[5] * k; };

  // World (camera-space) transform of a hand anchor.
  function anchor(g, a, op, oq) {
    eul.set(rad(a.rot[0]), rad(a.rot[1]), rad(a.rot[2]), 'YXZ'); q0.setFromEuler(eul); at.set(a.at[0] * MM, a.at[1] * MM, -a.at[2] * MM);
    if (a.on === 'cam') { op.copy(at); oq.copy(q0); return; }
    ta.compose(at, q0, unit); tm.copy(g.holder.matrix); if (a.on !== 'gun') { const b = g.B[a.on]; tb.compose(b.position, b.quaternion, unit); tm.multiply(tb); at.copy(b.userData.rest).negate(); tb.makeTranslation(at.x, at.y, at.z); tm.multiply(tb); } tm.multiply(ta); tm.decompose(op, oq, sc);
  }
  // Put something in a fist: `o` is where the fist is and `q` which way it points; a = how the right hand sits on the thing.
  const FIST = .062, sr = V(), cq = Q(), cp = V(); function carried(thing, a, side, o, q) { eul.set(rad(a.rot[0]), rad(a.rot[1]) * side, rad(a.rot[2]) * side, 'YXZ'); cq.setFromEuler(eul).invert(); cp.set(0, 0, FIST).applyQuaternion(q).add(o); thing.quaternion.copy(q).multiply(cq); thing.position.copy(cp).sub(at.set(a.at[0] * MM * side, a.at[1] * MM, -a.at[2] * MM).applyQuaternion(thing.quaternion)); }
  const setBone = (b, x, y, z, a = 0, c = 0, d = 0) => { b.position.set(b.userData.rest.x + x * MM, b.userData.rest.y + y * MM, b.userData.rest.z - z * MM); b.rotation.set(rad(-a), rad(-c), rad(d)); };

  const A0 = { quiet: false };
  const M = {
    A0, root, guns, VIEW, POSES, right, left, sun, props, ready: true,
    get current() { return cur?.id; }, get fov() { return fovNow; },
    // The same gun with other parts on it. fit = {slot: part}; the old model goes.
    refit(id, fit) {
      const old = guns.get(id), key = JSON.stringify(fit ?? {}); if (!old || old.fitKey === key) return; const was = cur === old; root.remove(old.holder); old.mesh.geometry.dispose(); old.mesh.skeleton.dispose(); old.mat.dispose(); old.occ.tex.dispose(); if (old.lens) { old.lens.geometry.dispose(); old.lens.material.dispose(); old.pane?.material.dispose(); }
      const g = add(id, fit); g.fitKey = key; if (was) { cur = null; M.show(id); }
    },
    // Where a fitted laser starts, in main-camera space like muzzle(). False if there is none.
    laser(o, ref) { const m = cur?.D.laser; if (!m) return false; o.set(m[0] * MM, m[1] * MM, -m[2] * MM).applyMatrix4(cur.holder.matrix); warp(o, ref); return true; },
    show(id) { if (cur?.id === id) return; if (cur) cur.holder.visible = false; cur = guns.get(id) ?? guns.get('kestrel'); cur.holder.visible = true; for (const m of [armMat]) { m.userData.uOcc.value = cur.occ.tex; m.userData.uOccMin.value = cur.occ.min; m.userData.uOccSize.value = cur.occ.size; } blend = 0; },
    // One shot left the barrel. k scales the kick (1 at the hip).
    fire(first) {
      if (!cur) return; const K = cur.V.kick, a = G.player.adsT ?? 0, k = lerp(1, cur.V.adsKick, a), r = () => G.rng() * 2 - 1; side = -side;
      const p = K.pitch * lerp(1, .32, a) * (.85 + G.rng() * .3), roll = (side * .55 + r() * .75) * K.roll * lerp(1, .6, a); // part of the kick is there on the very next frame, the springs do the rest
      S.rz.x += K.z * .36 * k; S.rz.v += K.z * (first ? 19 : 14) * k; S.rp.x += p * .3; S.rp.v += p * 13; S.ry.v += K.up * 8 * lerp(1, .1, a); S.rw.v += r() * K.pitch * 6 * lerp(1, .25, a); S.rr.x += roll * .3; S.rr.v += roll * 12; light = A0.quiet ? .05 : .85 + G.rng() * .3;
    },
    bump(z, p = 0) { S.rz.v += z * 12; S.rp.v += p * 12; },
    // A contact made by the hands (names in gunposes NUDGE): the gun takes the shove, the camera a hint of it.
    beat(name, k = 1) { const n = NUDGE[name]; if (!n || !cur) return; const m = k / Math.sqrt(cur.V.weight); S.rz.v += n[0] * 34 * m; S.ry.v += n[1] * 46 * m; S.rp.v += n[2] * 17 * m; S.rw.v += n[3] * 15 * m; S.rr.v += n[4] * 15 * m; if (n[5] || n[6]) G.director?.punch?.(n[6] * k, n[5] * k); },
    // Where the magazine is right now, in main-camera space like muzzle().
    magAt(o, ref) { const b = cur?.B.mag; if (b) o.copy(b.position).applyMatrix4(cur.holder.matrix); else o.set(0, -.2, -.3); return warp(o, ref); },
    reset() { for (const k in S) S[k].x = S[k].v = 0; wall = trig = light = aWas = vxWas = vzWas = 0; },

    // Muzzle in main-camera space, corrected for the different lens the gun is drawn with.
    muzzle(o, ref) { const m = cur?.D.muzzle ?? [0, 0, 300]; o.set(m[0] * MM, m[1] * MM, -m[2] * MM); if (cur) o.applyMatrix4(cur.holder.matrix); return warp(o, ref); },
    port(o, ref) { const m = cur?.D.eject ?? [0, 0, 0]; o.set(m[0] * MM, m[1] * MM, -m[2] * MM); if (cur) o.applyMatrix4(cur.holder.matrix); return warp(o, ref); },

    // A = animation state from weapons.js (see there).
    update(dt, A) {
      const P = G.player, st = P.st ?? {}; clock += dt; const see = A.visible; root.visible = see && !(A.scoped > .85); if (!cur || !see) { flash.intensity = 0; return; }
      const g = cur, W = g.V, tool = g.id === 'tool', a = tool ? 0 : smoothstep(P.adsT ?? 0, 0, 1), hip = 1 - a, w = W.weight, sprint = (P.sprintT ?? 0) * hip, relK = A.reload ? 1 : 0;
      blend = damp(blend, relK, 14, dt); shellW = damp(shellW, A.shell ? 1 : 0, 11, dt);

      // -- base: hip to sights. The pivot slides from the grip to the sight so aim stays on the axis whatever the gun does.
      const sg = g.D.sight; pivot.set(sg[0] * MM * a, sg[1] * MM * a, -sg[2] * MM * a);
      pos.set(W.hip[0] * hip, W.hip[1] * hip, lerp(W.hip[2], g.D.eye, a)); rot.set(W.rot[0] * hip, W.rot[1] * hip, W.rot[2] * hip); { const arc = Math.sin(a * PI); pos.y -= arc * 9 * w; rot.z += arc * 5; }
      { const da = a - aWas; aWas = a; if (dt > 0 && Math.abs(da) < .7) S.aim.v += da * 250 * w; const x = tick(S.aim, dt); pos.z -= x; rot.z += x * .2; } // the gun arrives at the eye with some weight; along the sight line and about it only, so the dot stays true
      if (st.crouch || st.slide) { const k = hip * (1 - sprint); pos.x -= 8 * k; pos.y += 6 * k; rot.z += 5 * k; } const sl = (P.slideT ?? 0) * hip; pos.x -= 16 * sl; pos.y += 12 * sl; rot.z += 17 * sl; rot.x += 2 * sl;

      // -- stride, breath, sprint carry
      const ph = P.bob?.phase ?? 0, amp = P.bob?.amp ?? 0, run = P.sprintT ?? 0, bk = amp * lerp(1, .1, a) * (1 - run), s1 = Math.sin(ph), s2 = Math.sin(ph * 2);
      pos.x += s1 * 5.5 * bk; pos.y += -Math.abs(s1) * 7 * bk + 2.5 * bk; rot.z += s1 * 1.1 * bk; rot.y += s1 * .55 * bk; rot.x += s2 * .45 * bk;
      const idle = lerp(1, .06, a); pos.y += Math.sin(clock * 1.35) * 1.3 * idle; rot.x += Math.sin(clock * 1.35 + .7) * .22 * idle; rot.z += Math.sin(clock * .77) * .28 * idle; pos.x += Math.sin(clock * .61) * .9 * idle;
      const carry = sprint * (1 - blend * .75) * (1 - A.lower); if (carry > .001) { const C = W.sprint; pos.x += C.p[0] * carry; pos.y += C.p[1] * carry; pos.z += C.p[2] * carry; rot.x += C.r[0] * carry; rot.y += C.r[1] * carry; rot.z += C.r[2] * carry; pos.x += s1 * 17 * carry * amp; pos.y += -Math.abs(Math.cos(ph)) * 15 * carry * amp; rot.y += s1 * 4.2 * carry * amp; rot.z += s1 * 4 * carry * amp; rot.x += s2 * 2.4 * carry * amp; pos.z += s2 * 7 * carry * amp; }

      const tac = (P.tacK ?? 0) * carry; if (tac > .001 && !tool) { const up = W.sprint.r[0] > 0 ? 0 : 1; rot.x += (up * 44 + 6) * tac; rot.y -= up * 34 * tac; rot.z -= up * 6 * tac; pos.x += up * 62 * tac; pos.y -= (up * 34 - 4) * tac; pos.z += up * 34 * tac; }

      // -- springs: look lag, recoil, landing
      const L = P.look ?? v, lag = lerp(1, .13, a) * (dt > 0 ? 1 : 0); S.sx.v += clamp(L.x, -.2, .2) * 620 * lag; S.sy.v += clamp(L.y, -.2, .2) * 520 * lag; const sx = clamp(tick(S.sx, dt), -9, 9), sy = clamp(tick(S.sy, dt), -8, 8);
      rot.y -= sx * w * .8; rot.x -= sy * w * .8; pos.x += sx * 1.9 * w; pos.y -= sy * 1.7 * w; rot.z += sx * .9 * hip;
      const vx = ((P.vel?.x ?? 0) * Math.cos(P.yaw) - (P.vel?.z ?? 0) * Math.sin(P.yaw)) / 4.6; rot.z -= clamp(vx, -1.5, 1.5) * 1.5 * lerp(1, .35, a); pos.x -= clamp(vx, -1.5, 1.5) * 3 * hip;
      { const vz = ((P.vel?.x ?? 0) * Math.sin(P.yaw) + (P.vel?.z ?? 0) * Math.cos(P.yaw)) / 4.6, q = w * lerp(1, .16, a); S.ix.v -= clamp(vx - vxWas, -.5, .5) * 78 * q; S.iz.v += clamp(vz - vzWas, -.5, .5) * 95 * q; vxWas = vx; vzWas = vz; const ix = tick(S.ix, dt), iz = tick(S.iz, dt); pos.x += ix; rot.z -= ix * .22 * hip; pos.z += iz; pos.y -= Math.abs(iz) * .25 * hip; rot.x -= iz * .16 * hip; } // starts and stops: the body goes, the rifle follows
      if (P.landed) { S.land.v -= Math.min(420, P.landed * 34) * lerp(1, .3, a); P.landed = 0; } const ld = tick(S.land, dt), fall = clamp((P.vel?.y ?? 0) * .9, -9, 7) * (st.grounded === false ? 1 : 0); pos.y += ld * 1.4 - fall * 1.2 * hip; rot.x += -ld * .32 - fall * .5 * hip;
      pos.z -= tick(S.rz, dt); pos.y += tick(S.ry, dt) * .7; rot.x += tick(S.rp, dt); rot.y += tick(S.rw, dt); rot.z += tick(S.rr, dt);

      // -- muzzle against a wall: pull in and lift
      if ((wallT -= dt) <= 0 && !tool) { wallT = .05; wallTo = 0; if (hip > .2 && P.eye) { P.eye(e0); P.forward(ray); const len = .95, h1 = G.world.raycast?.(e0, ray, len), h2 = G.factory.raycast?.(e0, ray, len), d = Math.min(h1?.dist ?? 9, h2?.dist ?? 9); if (d < len) wallTo = smoothstep(1 - (d - .32) / (len - .32), 0, 1); } }
      wall = damp(wall, tool ? 0 : wallTo * hip, 12, dt); if (wall > .001) { pos.z -= 95 * wall; pos.x -= 14 * wall; pos.y -= 34 * wall; rot.x += 27 * wall; rot.y += 10 * wall; rot.z += 8 * wall; }

      // -- mantle, swap, tool
      if (P.mantleT > 0) { const k = Math.sin(P.mantleT * PI); pos.y -= 90 * k; pos.x += 26 * k; rot.x += 14 * k; rot.z -= 22 * k; }
      if (A.lower > 0) { const k = A.lower, q = k * k * (3 - 2 * k); pos.y -= 230 * q; pos.x += 34 * q; pos.z -= 30 * q; if (A.raising) { rot.x -= 34 * q; rot.y -= 14 * q; rot.z += 30 * q; } else { rot.x -= 44 * q; rot.y += 24 * q; rot.z -= 14 * q; } }

      // -- moving parts and keyframed actions
      let mags = m6, lh = null, rh = null, bolt = 0, cover = 0, turn = 0, magOn = false; m6.fill(0);
      const R = A.reload, T = R && (R.empty && W.empty ? W.empty : W.tac), since = A.since;
      if (T) { track(T.g, R.k, g6); acc(g6, 1); const u = smoothstep(R.k, 0, .16) * (1 - smoothstep(R.k, .84, 1)); pos.x += W.lift[0] * u; pos.y += W.lift[1] * u; pos.z += W.lift[2] * u; track(T.m, R.k, m6); magOn = true; lh = between(T.l, R.k, seg); bolt = track(T.b, R.k, one)[0]; if (T.turn) turn = track(T.turn, R.k, one)[0]; if (T.cover) cover = track(T.cover, R.k, one)[0]; }
      else { const c = W.cycle, k = since / c; if (k < 1) bolt = k < .28 ? k / .28 : 1 - smoothstep(k, .28, 1); if (A.locked && W.empty && g.id !== 'longbow') bolt = Math.max(bolt, .92); }
      if (g.id === 'longbow') { bolt = 0; if (T?.b) { bolt = track(T.b, R.k, one)[0]; } else if (A.work != null) { const K = W.work; track(K.g, A.work, g6); acc(g6, lerp(1, .25, a)); { const u = smoothstep(A.work, .12, .34) * (1 - smoothstep(A.work, .72, .96)) * hip; pos.x += K.lift[0] * u; pos.y += K.lift[1] * u; pos.z += K.lift[2] * u; } bolt = track(K.b, A.work, one)[0]; turn = track(K.turn, A.work, one)[0]; } }
      let pump = 0; if (g.id === 'brute') {
        if (A.work != null) { pump = track(W.pump, A.work, one)[0]; track(W.pumpG, A.work, g6); acc(g6, lerp(1, .5, a)); } bolt = pump; const H = W.hold; if (shellW > .001) acc(H, shellW);
        const sh = A.shell; let vis = 0; if (sh?.phase === 'load') { track(W.shell.p, sh.k, m6); setBone(g.B.shell, m6[0], m6[1], m6[2], m6[3], m6[4], m6[5]); vis = sh.k > W.shell.show[0] && sh.k < W.shell.show[1] ? 1 : 0; lh = between(W.shell.l, sh.k, seg); if (sh.k > .55 && sh.k < .8) { pos.y += 5 * Math.sin((sh.k - .55) / .25 * PI); rot.x += 1.6 * Math.sin((sh.k - .55) / .25 * PI); } } else if (sh) { lh = seg; seg.a = sh.phase === 'in' ? 'fore' : 'saddle'; seg.b = sh.phase === 'in' ? 'saddle' : 'fore'; seg.k = smoothstep(sh.k, 0, 1); } g.B.shell.scale.setScalar(vis || 1e-5);
      }
      if (g.B.pump) setBone(g.B.pump, 0, 0, -W.pumpTravel * pump);
      if (g.B.bolt) setBone(g.B.bolt, 0, 0, -W.bolt * bolt, 0, 0, turn * 58); if (g.B.slide) setBone(g.B.slide, 0, 0, -W.bolt * bolt); if (g.B.hammer) g.B.hammer.rotation.x = rad(-38 * Math.min(1, bolt * 2)); if (g.B.cover) { g.B.cover.rotation.x = rad(-56 * cover); g.mat.userData.uLid.value.y = smoothstep(cover, 0, .35); }
      if (g.B.mag) setBone(g.B.mag, m6[0] * +magOn, m6[1] * +magOn, m6[2] * +magOn, m6[3] * +magOn, m6[4] * +magOn, m6[5] * +magOn); if (g.B.mag) g.B.mag.scale.setScalar(T?.free && R.k > T.drop && R.k < T.back ? 1e-5 : 1); // between falling out and the next one coming up it is a prop on the ground (fx.magazine)
      if (g.B.rocket) { if (magOn) { setBone(g.B.rocket, m6[0], m6[1], m6[2], m6[3], m6[4], m6[5]); g.B.rocket.scale.setScalar(1); } else { setBone(g.B.rocket, 0, 0, 0); g.B.rocket.scale.setScalar(A.mag > 0 ? 1 : 1e-5); } }
      if (g.B.belt) { // the belt feeds one link per shot; an empty gun shows none until the new box is in hand
        const b = g.B.belt, pull = since < W.cycle ? 1 - since / W.cycle : 0; b.position.copy(b.userData.rest).sub(g.B.mag.userData.rest); b.position.y -= .0085 * pull; b.position.x -= .002 * pull; b.scale.setScalar(A.mag > 0 || (R && R.k > .4) ? 1 : 1e-5);
      }
      trig = damp(trig, A.trigger ? 1 : 0, A.trigger ? 60 : 24, dt); if (g.B.trigger) g.B.trigger.rotation.x = rad(-15 * trig);
      g.mat.userData.uHeat.value = clamp((A.heat ?? 0) * 1.25 - .22, 0, 1);

      // -- left hand off the gun
      let prop = null, act = 0; if (A.melee != null && W.swings) { track(W.swings[A.slash], A.melee, g6); acc(g6, 1); }
      else if (A.melee != null) { track(MELEE_SWING.g, A.melee, g6); acc(g6, 1); track(MELEE_SWING.l, A.melee, m6); act = smoothstep(A.melee, 0, .1) * (1 - smoothstep(A.melee, .8, 1)); prop = props.knife; }
      else if (A.nade != null) { track(NADE.g, A.nade, g6); acc(g6, 1); track(NADE.l, A.nade, m6); act = smoothstep(A.nade, 0, .16) * (1 - smoothstep(A.nade, .78, 1)); prop = A.nade < NADE.release ? props.grenade : null; }
      if (tool) { pos.y += A.placed > 0 ? Math.sin(A.placed * PI) * 6 : 0; }

      // -- place the gun
      eul.set(rad(rot.x), rad(rot.y), rad(rot.z), 'YXZ'); if (W.byHand) carried(g.holder, W.right, 1, v.set(pos.x * MM, pos.y * MM, -pos.z * MM), q0.setFromEuler(eul)); else { g.holder.quaternion.setFromEuler(eul); v.copy(pivot).applyQuaternion(g.holder.quaternion); g.holder.position.set(pos.x * MM - v.x, pos.y * MM - v.y, -pos.z * MM - v.z); } g.holder.updateMatrix();

      // -- hands
      let rk = 0, rAnchor = null; if (W.boltHand) { const keys = T?.r ?? (A.work != null ? W.work.l : null), t = T?.r ? R.k : A.work; if (keys) { const q = between(keys, t, seg2); rAnchor = W.boltHand; rk = q.a === 'bolt' ? 1 - (q.b === 'bolt' ? 0 : q.k) : q.b === 'bolt' ? q.k : 0; } }
      anchor(g, W.right, rp, rq); if (rAnchor && rk > 0) { anchor(g, rAnchor, wp2, wq2); rp.lerp(wp2, rk); rp.x += Math.sin(rk * PI) * .035; rq.slerp(wq2, rk); applyPose(right, W.right.pose, rAnchor.pose, rk); } else applyPose(right, W.right.pose, W.pull, trig);
      solveArm(right, rp, rq, W.shoulder ? sr.set(...W.shoulder) : shoulderR, poleR);
      const al = W.left, na = lh ? seg.a : 'fore', nb = lh ? seg.b : 'fore', A1 = al[na] ?? al.fore, A2 = al[nb] ?? al.fore; let k = lh ? seg.k : 0; anchor(g, A1, wp, wq); if (k > 0) { anchor(g, A2, wp2, wq2); const lift = Math.sin(k * PI); wp.lerp(wp2, k); wq.slerp(wq2, k); wp.x -= lift * .022; wp.y -= lift * .026; } let pa = A1.pose, pb = A2.pose;
      if (tool) { wp.y -= (1 - A.tool) * .25; }
      if (act > 0) { wp2.set(m6[0] * MM, m6[1] * MM, -m6[2] * MM); eul.set(rad(m6[3]), rad(m6[4]), rad(m6[5]), 'YXZ'); wq2.setFromEuler(eul); if (prop === props.knife) { wp2.add(v.set(0, 0, FIST).applyQuaternion(wq2)); carried(prop, guns.get('knife').V.right, -1, v.set(m6[0] * MM, m6[1] * MM, -m6[2] * MM), q0.copy(wq2)); } wp.lerp(wp2, act); wq.slerp(wq2, act); pa = lerpPose(pa, prop === props.knife ? guns.get('knife').V.right.pose : A.nade != null && A.nade >= NADE.release ? POSES.open : POSES.ball, act); pb = pa; k = 0; }
      applyPose(left, pa, pb, k); solveArm(left, wp, wq, shoulderL, poleL);
      for (const id in props) { const p = props[id]; p.visible = p === prop && act > .3; if (!p.visible || id === 'knife') continue; p.quaternion.copy(wq); v.set(.043, 0, -.086).applyQuaternion(wq); p.position.copy(wp).add(v); }

      // -- glass, hologram
      if (g.lens) { g.lens.material.uniforms.uInv.value.makeRotationFromQuaternion(q0.copy(g.holder.quaternion).invert()); g.lens.material.uniforms.uSize.value = lerp(1.25, 1, a); if (g.mask) g.mask.visible = a > .55; const sky = skyFill ??= G.vmScene.children.find(c => c.isHemisphereLight); if (sky) for (const q of [g.lens, g.pane]) if (q) { q.material.uniforms.uSky.value.copy(sky.color).multiplyScalar(sky.intensity * .17); q.material.uniforms.uInv.value.copy(g.lens.material.uniforms.uInv.value); } }
      if (tool) hologram(dt, A);
      armMat.userData.uToGun.value.copy(g.holder.matrix).invert();

      // -- lens of the gun camera
      const fov = lerp(W.fov, W.fovAds, a); if (Math.abs(fov - fovNow) > .01 || G.vmCamera.fov !== fovNow) { fovNow = fov; G.vmCamera.fov = fov; G.vmCamera.updateProjectionMatrix(); }
      lights(dt, A);
    },
  };
  const seg2 = { a: '', b: '', k: 0 }, mixed = { i: [0, 0, 0], m: [0, 0, 0], r: [0, 0, 0], p: [0, 0, 0], t: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] };
  function lerpPose(a, b, k) { for (const f of ['i', 'm', 'r', 'p']) for (let j = 0; j < 4; j++) mixed[f][j] = lerp(a[f][j] ?? 0, b[f][j] ?? 0, k); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) mixed.t[i][j] = lerp(a.t[i][j], b.t[i][j], k); return mixed; }
  function warp(o, ref) { const k = Math.tan(rad((ref?.fov ?? G.camera.fov)) / 2) / Math.tan(rad(fovNow) / 2); o.x *= k; o.y *= k; return o; }

  function hologram(dt, A) {
    const b = G.build, def = G.cfg.BUILDINGS[b?.sel], bad = b?.ghost?.cells?.some?.(c => !c.ok) || b?.mode === 'remove'; holoMat.uniforms.uT.value = clock; holoMat.uniforms.uC.value.setHex(b?.mode === 'remove' ? 0xff4a2a : bad ? 0xff6a2a : 0x8fd8ff); holoMat.uniforms.uA.value = A.tool * (.8 + .2 * Math.sin(clock * 23));
    const [w, d] = def?.size ?? [1, 1], h = Math.min(def?.height ?? 1, 5), s = .046 / Math.max(w, d, h * .8); holo.scale.set(w * s, Math.max(.004, h * s) * smoothstep(A.tool, .4, 1), d * s); holo.position.set(0, .134 + holo.scale.y / 2 + Math.sin(clock * 1.7) * .0015, -.15); holo.rotation.y = clock * .7; holo.visible = A.tool > .4;
  }

  let skyFill = null;
  function lights(dt, A) {
    const P = G.player, ws = G.world?.sun; camQ.setFromEuler(eul.set(P.pitch ?? 0, P.yaw ?? 0, 0, 'YXZ'));
    if (ws?.isLight) { sunDir.copy(ws.position).sub(ws.target?.position ?? v.set(0, 0, 0)).normalize(); sun.color.copy(ws.color); }
    if ((probe -= dt) <= 0) { probe = .15; P.eye?.(e0); e0.y -= .15; sunSeen = G.world.raycast?.(e0, sunDir, 90) || G.factory.raycast?.(e0, sunDir, 60) ? 0 : 1; if (foreign === null) foreign = G.vmScene.children.some(c => c.isDirectionalLight && c.name !== 'gun'); }
    sunVis = damp(sunVis, sunSeen, 7, dt); v.copy(sunDir).applyQuaternion(q0.copy(camQ).invert()); sun.position.copy(sun.target.position).addScaledVector(v, 1.4); sun.intensity = (ws?.isLight ? ws.intensity : 2.6) * lerp(.06, .95, sunVis) * (foreign ? .5 : 1);
    G.vmScene.environmentRotation.set(-(P.pitch ?? 0), -(P.yaw ?? 0), 0, 'YXZ'); if (G.scene.environmentIntensity !== undefined) G.vmScene.environmentIntensity = G.scene.environmentIntensity * 1.15;
    light = damp(light, 0, 26, dt); if (light < .02) light = 0; flash.intensity = light * (cur.id === 'brute' || cur.id === 'longbow' || cur.id === 'anvil' || cur.id === 'stork' || cur.id === 'heron' ? .62 : .36); const m = cur.D.muzzle; flash.position.set(m[0] * MM - .05, m[1] * MM + .09, -m[2] * MM - .07).applyMatrix4(cur.holder.matrix);
  }
  M.show('knife'); return M;
}
