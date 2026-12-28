// A picture of a gun on its own, for the workbench: the first-person model, lit like a product shot, turned any way you like.
//   const studio = createGunStudio(G);  studio.draw(canvas, id, {yaw, pitch, w, h})   studio.point([x, y, z]) → [x, y] in the picture, 0..1
import * as THREE from 'three';
import { gunMuzzle } from './gunmodels.js';

export function createGunStudio(G) {
  let S = null; const box = new THREE.Box3(), c = new THREE.Vector3(), v = new THREE.Vector3(), OLD = new THREE.Color(); let last = null;
  function open() {
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(18, 2, .05, 20), rig = new THREE.Group(), hold = new THREE.Group(); rig.add(hold); sc.add(rig);
    for (const [x, y, z, col, i] of [[-1.6, 2.2, 1.8, 0xfff0dc, 3.6], [2.4, .8, 1.2, 0xffb888, 1.6], [0, -1.6, 1.6, 0x9fc4e8, .7], [1.2, 2.4, -2.2, 0xffffff, 4.2], [-2.6, .6, -1.6, 0xbfe0ff, 2.6]]) { const l = new THREE.DirectionalLight(col, i); l.position.set(x, y, z); sc.add(l); } sc.add(new THREE.HemisphereLight(0xcfd8de, 0x3a3029, .9));
    const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), qm = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { vec4 c = texture2D(t, u); vec3 x = max(c.rgb, 0.) * 1.15; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); gl_FragColor = vec4(pow(clamp(x, 0., 1.), vec3(1. / 2.2)), clamp(c.a, 0., 1.)); }' }); qs.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qm));
    return { sc, cam, rig, hold, qs, qc, qm, hi: null, lo: null, px: null };
  }
  return {
    draw(canvas, id, { yaw = -1.9, pitch = .08, w = canvas.width, h = canvas.height } = {}) {
      const R = G.renderer, view = G.weapons.view, g = view.guns.get(id); if (!g) return; S ??= open(); w = Math.max(64, Math.round(w)); h = Math.max(32, Math.round(h)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (!S.hi || S.hi.width !== w * 2 || S.hi.height !== h * 2) { S.hi?.dispose(); S.lo?.dispose(); S.hi = new THREE.WebGLRenderTarget(w * 2, h * 2, { type: THREE.HalfFloatType, samples: 4 }); S.lo = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false }); S.px = new Uint8Array(w * h * 4); }
      const from = g.holder.parent, vis = g.holder.visible, p0 = g.holder.position.clone(), q0 = g.holder.quaternion.clone(), lens = g.lens?.visible, B = g.B, keep = new Map(); for (const k in B) { keep.set(k, [B[k].position.clone(), B[k].quaternion.clone(), B[k].scale.clone()]); B[k].position.copy(B[k].userData.rest); B[k].rotation.set(0, 0, 0); B[k].scale.setScalar(k === 'shell' || k === 'rocket' && id === 'anvil' ? 1e-5 : 1); if (B[k].parent?.isBone) B[k].position.sub(B[k].parent.userData.rest); }
      S.hold.add(g.holder); g.holder.visible = true; g.holder.position.set(0, 0, 0); g.holder.quaternion.identity(); if (g.lens) g.lens.visible = false; box.copy(g.mesh.geometry.boundingBox); box.getCenter(c); g.holder.position.copy(c).negate(); S.rig.rotation.set(pitch, yaw + Math.PI / 2, 0, 'XYZ'); S.sc.environment = G.scene.environment; S.sc.environmentIntensity = .5;
      const L = Math.max(box.max.z - box.min.z, .3), H = box.max.y - box.min.y, aspect = w / h, tan = Math.tan(S.cam.fov * Math.PI / 360), dist = Math.max(L * .56 / (tan * aspect), H * .62 / tan) + .06; S.cam.aspect = aspect; S.cam.position.set(0, 0, dist); S.cam.updateProjectionMatrix(); S.cam.updateMatrixWorld(true);
      const old = R.getRenderTarget(), a0 = R.getClearAlpha(), ac = R.autoClear, sh = R.shadowMap.autoUpdate; R.getClearColor(OLD); R.shadowMap.autoUpdate = false; R.autoClear = true; R.setClearColor(0, 0); R.setRenderTarget(S.hi); R.render(S.sc, S.cam); S.qm.uniforms.t.value = S.hi.texture; R.setRenderTarget(S.lo); R.render(S.qs, S.qc); R.readRenderTargetPixels(S.lo, 0, 0, w, h, S.px); R.setRenderTarget(old); R.setClearColor(OLD, a0); R.autoClear = ac; R.shadowMap.autoUpdate = sh;
      last = { m: new THREE.Matrix4().multiplyMatrices(S.cam.projectionMatrix, S.cam.matrixWorldInverse).multiply(g.holder.matrixWorld) };
      from.add(g.holder); g.holder.visible = vis; g.holder.position.copy(p0); g.holder.quaternion.copy(q0); if (g.lens) g.lens.visible = lens; for (const [k, [p, q, s]] of keep) { B[k].position.copy(p); B[k].quaternion.copy(q); B[k].scale.copy(s); }
      const x = canvas.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(S.px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); x.putImageData(im, 0, 0);
    },
    point(p) { if (!last) return [.5, .5]; v.set(p[0] * .001, p[1] * .001, -p[2] * .001).applyMatrix4(last.m); return [(v.x + 1) / 2, (1 - v.y) / 2]; }, muzzle: gunMuzzle,
  };
}
