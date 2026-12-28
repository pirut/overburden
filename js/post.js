// Frame renderer. Order: main scene (HDR) → occlusion → effects → first-person gun → bloom → one grade pass → SMAA.
//
//   A  scene colour + depth texture        (internal resolution, half float)
//   B  A × occlusion, then effects and gun  (own depth buffer, so the gun never clips into the world)
//   C  graded sRGB at output resolution     (only when SMAA runs; otherwise the grade goes straight to the canvas)
//
// Extras on top of the contract (all optional for callers):
//   exposure          multiplier the world module may animate with its moods (default 1)
//   shock(pos,r,s)    refraction ring from a blast, world position, final radius in metres, strength 0..1
//   warm()            compiles everything; runs by itself on the first frame
//   stats             {scale, w, h, ms, hdr} for the settings panel or debugging
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import * as S from './postshaders.js';

const clamp = THREE.MathUtils.clamp, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// Seconds each pulse takes to fade
const FADE = { damage: .75, heal: .9, kill: .28, flash: .32, emp: 1.1, scan: 2.6 };
const BLOOM_LEVELS = 6;

export function createPost(G) {
  const R = G.renderer, gl = R.getContext(); R.toneMapping = THREE.NoToneMapping;
  const hdr = !!(R.capabilities.isWebGL2 !== false && (R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float')));
  const quad = new FullScreenQuad(null), mk = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: S.VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
  const rt = (w, h, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o }); t.texture.name = o.name ?? 'post'; return t; };
  const v2 = () => new THREE.Vector2(), v3 = () => new THREE.Vector3(), v4 = () => new THREE.Vector4(), U = value => ({ value });

  // Shared between passes that read depth
  const uDepth = U(null), uNF = U(v2()), uInvP = U(v2()), uTexel = U(v2()), uHalf = U(v2()), uHalfTexel = U(v2());
  const mAO = mk(S.GTAO, { tDepth: uDepth, uNF, uInvP, uTexel, uHalf, uRadius: U(1.25), uPower: U(1.55) });
  const mBlur = mk(S.AOBLUR, { tAO: U(null), uHalfTexel });
  const resolveU = { tColor: U(null), tAO: U(null), tDepth: uDepth, uNF, uInvP, uHalf, uHalfTexel, uAO: U(1) };
  const mResolve = mk(S.RESOLVE, resolveU), mResolveAO = mk(S.RESOLVE, resolveU, { AO: 1 });
  const mPre = mk(S.BLOOM_PRE, { tColor: U(null), uTexel, uThresh: U(1.25), uKnee: U(.55), uExposure: U(1) });
  const mDown = mk(S.BLOOM_DOWN, { tColor: U(null), uTexel: U(v2()) }), mUp = mk(S.BLOOM_UP, { tColor: U(null), tBase: U(null), uTexel: U(v2()), uMix: U(.6) });
  const g = {
    tColor: U(null), tBloomA: U(null), tBloomB: U(null), tDepth: uDepth, uTexel, uOut: U(v2()), uAspect: U(1), uTime: U(0), uExposure: U(1), uBloomA: U(.62), uBloomB: U(.26),
    uAds: U(0), uScope: U(0), uTac: U(0), uMenu: U(0), uSlow: U(0), uLow: U(0), uDead: U(0), uDamage: U(0), uHeal: U(0), uKill: U(0), uFlash: U(0), uEmp: U(0), uScan: U(0), uSharp: U(.5), uNV: U(0), uNVGain: U(1), uGrain: U(.022), uCA: U(.0009), uBeat: U(0),
    uSway: U(v2()), uNF, uInvVP: U(new THREE.Matrix4()), uCam: U(v3()), uScanC: U(v3()), uScanR: U(0), uShock: U([v4(), v4(), v4(), v4()]), uShockW: U([v2(), v2(), v2(), v2()]),
  };
  const mGrade = mk(S.GRADE, g);
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;

  let A = null, B = null, C = null, AO1 = null, AO2 = null, down = [], up = [], smaa = null, q = G.cfg.QUALITY[G.settings.quality] ?? G.cfg.QUALITY.high, qName = G.settings.quality, W = 1, H = 1, scale = 1, warmed = false, outPR = 1;
  const free = () => { for (const t of [A, B, C, AO1, AO2, ...down, ...up]) t?.dispose(); A?.depthTexture?.dispose(); A = B = C = AO1 = AO2 = null; down = []; up = []; };

  function allocate() {
    const dpr = globalThis.devicePixelRatio || 1; outPR = Math.min(dpr, q.out ?? { low: 1, medium: 1, high: 1.25, ultra: 2 }[qName] ?? 1);
    if (R.getPixelRatio() !== outPR) R.setPixelRatio(outPR); R.setSize(W, H);
    if (!hdr) return;
    free();
    const ow = Math.floor(W * outPR), oh = Math.floor(H * outPR), fine = q.out ? Math.min(q.pixel, dpr) : q.pixel, w = Math.max(16, Math.round(W * fine * scale)), h = Math.max(16, Math.round(H * fine * scale));
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); depthTexture.format = THREE.DepthFormat; depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    A = rt(w, h, { depthBuffer: true, depthTexture, name: 'post.scene' }); B = rt(w, h, { depthBuffer: true, name: 'post.lit' });
    uDepth.value = depthTexture; uTexel.value.set(1 / w, 1 / h); g.uOut.value.set(ow, oh); g.uAspect.value = W / H;
    if (q.gtao) { const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), o = { format: THREE.RGFormat }; AO1 = rt(hw, hh, { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); AO2 = rt(hw, hh, { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); uHalf.value.set(hw, hh); uHalfTexel.value.set(1 / hw, 1 / hh); resolveU.tAO.value = AO2.texture; }
    if (q.bloom) { let bw = w, bh = h; for (let i = 0; i < BLOOM_LEVELS; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); down.push(rt(bw, bh)); if (i < BLOOM_LEVELS - 1) up.push(rt(bw, bh)); } }
    if (q.smaa) {
      C = rt(ow, oh, { type: THREE.UnsignedByteType }); if (!smaa) { smaa = new SMAAPass(ow, oh); smaa.clear = true; smaa.renderToScreen = true; smaa.edgesRT.texture.type = smaa.weightsRT.texture.type = THREE.UnsignedByteType; }
      smaa.setSize(ow, oh);
    }
    const lo = qName === 'low'; g.uSharp.value = lo ? .75 : q.pixel > 1 ? .3 : .5; g.uCA.value = lo ? 0 : .0009;
    P.stats.w = w; P.stats.h = h; P.stats.scale = scale;
    G.fx?.bindDepth?.(depthTexture, w, h);
  }

  const pass = (m, target) => { quad.material = m; R.setRenderTarget(target); quad.render(R); };
  function bloom() {
    mPre.uniforms.tColor.value = B.texture; mPre.uniforms.uExposure.value = g.uExposure.value; pass(mPre, down[0]);
    for (let i = 1; i < down.length; i++) { const s = down[i - 1]; mDown.uniforms.tColor.value = s.texture; mDown.uniforms.uTexel.value.set(1 / s.width, 1 / s.height); pass(mDown, down[i]); }
    for (let i = up.length - 1; i >= 0; i--) {
      const s = i === up.length - 1 ? down[i + 1] : up[i + 1]; mUp.uniforms.tColor.value = s.texture; mUp.uniforms.tBase.value = down[i].texture; mUp.uniforms.uTexel.value.set(1 / s.width, 1 / s.height); mUp.uniforms.uMix.value = i < 2 ? .5 : .68; pass(mUp, up[i]);
    }
  }

  // ---- values: anything another module set() wins; what nobody set is worked out here ----
  const pulses = { damage: 0, heal: 0, kill: 0, flash: 0, emp: 0, scan: 0 }, owned = {}, soft = { ads: 0, lowHp: 0, slowmo: 0, tactical: 0, menu: 0, scope: 0, dead: 0, nv: 0 };
  const derive = {
    ads: () => G.view === 'fps' && G.player?.alive ? G.player.adsT ?? 0 : 0,
    lowHp: () => { const p = G.player; return p?.alive && p.maxHp ? clamp((.42 - p.hp / p.maxHp) / .34, 0, 1) : 0; },
    slowmo: () => clamp((1 - G.time.scale) * 1.35, 0, 1),
    tactical: () => G.director?.t ?? 0,
    menu: () => G.state.mode === 'menu' || G.state.mode === 'boot' ? 1 : 0,
    scope: () => { const w = G.cfg.WEAPONS[G.weapons?.cur]; return w?.scope && G.view === 'fps' && G.player?.alive && !(G.build?.active === true) ? clamp(((G.player.adsT ?? 0) - .82) / .14, 0, 1) : 0; },
    nv: () => 0,
    dead: () => G.player?.alive === false && G.view === 'fps' && G.state.mode !== 'menu' ? 1 : 0,
  };
  const RATE = { ads: 40, lowHp: 4, slowmo: 9, tactical: 30, menu: 3, scope: 60, dead: 2.2, nv: 9 };
  const shocks = []; for (let i = 0; i < 4; i++) shocks.push({ t: 9, len: 1, pos: v3(), r: 1, s: 0 });
  const tmp = v3(), prevQ = new THREE.Quaternion(), dq = new THREE.Quaternion(), vp = new THREE.Matrix4(), sway = v2(); let clock = 0, scanT = 9, beatT = 0;

  function values(dt) {
    clock += dt; g.uTime.value = clock % 97;
    for (const k in soft) { let to = owned[k] ?? derive[k](); if (!(to >= 0)) to = 0; soft[k] = damp(soft[k], clamp(to, 0, 1), RATE[k], Math.max(dt, 1e-4)); if (Math.abs(soft[k] - to) < .002) soft[k] = to; }
    for (const k in pulses) pulses[k] = Math.max(0, pulses[k] - dt / FADE[k]);
    g.uAds.value = soft.ads; g.uLow.value = soft.lowHp; g.uSlow.value = soft.slowmo; g.uTac.value = soft.tactical; g.uMenu.value = soft.menu; g.uScope.value = soft.scope; g.uNV.value = soft.nv; g.uNVGain.value = G.world?.mood === 'night' ? 6.5 : 1.4; g.uDead.value = soft.dead;
    g.uDamage.value = pulses.damage ** 1.4; g.uHeal.value = pulses.heal ** 2; g.uKill.value = pulses.kill ** 2; g.uFlash.value = pulses.flash ** 1.6; g.uEmp.value = pulses.emp ** .7;
    beatT += dt * (1.05 + soft.lowHp * .75); const b = beatT % 1; g.uBeat.value = Math.exp(-b * 9) + .65 * Math.exp(-Math.abs(b - .28) * 16);
    g.uExposure.value = P.exposure * 1.0; g.uGrain.value = (qName === 'low' ? .010 : .013) * (1 - soft.tactical * .6) * (1 + soft.slowmo * .5 + soft.dead);
    // sweep ring
    scanT += dt; const st = scanT / FADE.scan; g.uScan.value = st < 1 ? pulses.scan > 0 ? Math.min(1, (1 - st) * 2.4) : 0 : 0; g.uScanR.value = 2 + 128 * Math.pow(Math.min(1, st), 1.25);
    // eye-box shadow slides against camera motion while scoped
    dq.copy(prevQ).invert().multiply(G.camera.quaternion); prevQ.copy(G.camera.quaternion); const k = dt > 0 ? 1 / Math.max(dt, .004) : 0;
    sway.x = damp(sway.x, clamp(-dq.y * k * .035, -.05, .05), 10, dt); sway.y = damp(sway.y, clamp(dq.x * k * .035, -.05, .05), 10, dt); g.uSway.value.copy(sway);
  }
  function cameraUniforms(cam) {
    const e = cam.projectionMatrix.elements; uNF.value.set(cam.near, cam.far); uInvP.value.set(1 / e[0], 1 / e[5]);
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); g.uInvVP.value.copy(vp).invert(); g.uCam.value.setFromMatrixPosition(cam.matrixWorld);
  }
  function shockUniforms(dt, cam) {
    for (let i = 0; i < 4; i++) {
      const s = shocks[i], u = g.uShock.value[i]; u.w = 0; if (s.t >= s.len) continue; s.t += dt; const k = Math.min(1, s.t / s.len);
      tmp.copy(s.pos).applyMatrix4(cam.matrixWorldInverse); const z = -tmp.z; if (z < .5) continue; tmp.applyMatrix4(cam.projectionMatrix);
      const px = cam.projectionMatrix.elements[5] * .5 / z, r = s.r * (1 - Math.pow(1 - k, 2.6)) * px; if (r < .004) continue;
      u.set(tmp.x * .5 + .5, tmp.y * .5 + .5, r, Math.min(.016, s.s * (1 - k) ** 1.6 * Math.min(.022, s.r * px * .07))); g.uShockW.value[i].x = Math.max(.010, r * .16);
    }
  }

  // ---- dynamic resolution: drop in steps when frames run long, climb back slowly, and notice when the GPU was not the problem ----
  let ema = 16, hold = 1.5, calm = 0, retry = 8, before = 0, probe = 0;
  function pace(dt) {
    if (!(dt > 0) || dt >= .099) return; const ms = dt * 1000; ema += (ms - ema) * Math.min(1, dt * 2.5); P.stats.ms = ema; hold -= dt; if (hold > 0 || !P.dynamic) return;
    if (probe) { // 1.5 s after a drop: did it help?
      probe = 0; if (ema > before * .95 && scale < 1) { scale = Math.min(1, scale / .85); if (scale > .97) scale = 1; hold = 20; allocate(); return; }
    }
    if (ema > 19.5 && scale > .6) { before = ema; scale = Math.max(.6, scale * .85); hold = 1.5; probe = 1; calm = 0; retry = Math.min(90, retry * 1.6); allocate(); }
    else if (ema < 17.2 && scale < 1) { calm += dt; if (calm > retry) { calm = 0; scale = Math.min(1, scale / .85); if (scale > .97) scale = 1; hold = 2; allocate(); } } else calm = Math.max(0, calm - dt);
  }

  function forward() { // no float targets: tone-map while drawing
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = P.exposure; R.setRenderTarget(null); R.autoClear = true; R.render(G.scene, G.camera); R.autoClear = false;
    const fs = G.fx?.scene; if (fs?.isScene === true) R.render(fs, G.camera); R.clearDepth(); R.render(G.vmScene, G.vmCamera); R.autoClear = true;
  }

  // A phone that still struggles at the smallest picture drops to Low by itself, once, unless its owner picked the quality.
  let hard = 0; function ease(dt) { if (!G.input.touch || G.settings.qualitySet || qName === 'low' || G.state.mode !== 'play') return; hard = scale < .65 && ema > 27 ? hard + dt : Math.max(0, hard - dt); if (hard > 8) { hard = 0; G.settings.quality = 'low'; G.saveSettings(); P.setQuality('low'); } }

  const P = {
    exposure: 1, dynamic: true, stats: { scale: 1, w: 0, h: 0, ms: 16, hdr }, uniforms: g,
    tick: dt => values(dt), // advances the look without drawing (tests)
    render(dt = 0) {
      values(dt); if (!hdr) return forward(); if (!A) allocate(); let done; if (!warmed) { warmed = true; done = P.warm(); }
      const cam = G.camera, auto = R.autoClear; if (G.state.mode !== 'boot') { pace(dt); ease(dt); } cameraUniforms(cam); shockUniforms(dt, cam);
      R.setRenderTarget(A); R.autoClear = true; R.render(G.scene, cam); R.autoClear = false;
      if (AO1) { pass(mAO, AO1); mBlur.uniforms.tAO.value = AO1.texture; pass(mBlur, AO2); }
      resolveU.tColor.value = A.texture; pass(AO1 ? mResolveAO : mResolve, B);
      const fs = G.fx?.scene; if (fs?.isScene === true) { R.setRenderTarget(B); R.render(fs, cam); }
      if (soft.tactical < .98 && soft.scope < .98) { R.setRenderTarget(B); R.clearDepth(); R.render(G.vmScene, G.vmCamera); }
      if (down.length) bloom();
      g.tColor.value = B.texture; g.tBloomA.value = up[0]?.texture ?? black; g.tBloomB.value = up[2]?.texture ?? black;
      if (C && smaa) { pass(mGrade, C); smaa.render(R, null, C); } else pass(mGrade, null);
      R.setRenderTarget(null); R.autoClear = auto; if (typeof done === 'function') done();
    },
    setQuality(name) { qName = G.cfg.QUALITY[name] ? name : 'high'; q = G.cfg.QUALITY[qName]; scale = 1; hold = 2; retry = 8; calm = probe = 0; if (W > 1) allocate(); G.fx?.setQuality?.(qName); },
    resize(w, h) { W = Math.max(1, w | 0); H = Math.max(1, h | 0); allocate(); },
    pulse(name, v = 1) { if (!(name in pulses)) return; pulses[name] = Math.max(pulses[name], clamp(v, 0, 1)); if (name === 'scan') { scanT = 0; const p = G.view === 'tactical' ? G.director?.focus : G.player?.pos; if (p?.isVector3) g.uScanC.value.copy(p); } },
    set(name, v) { if (name in soft) owned[name] = v; else if (name === 'exposure') P.exposure = v; },
    shock(pos, r, s = 1) { let best = shocks[0]; for (const k of shocks) if (k.t / k.len > best.t / best.len) best = k; best.pos.copy(pos); best.r = r; best.s = s; best.t = 0; best.len = .28 + r * .022; },
    debug: () => ({ depth: uDepth.value, scene: A?.texture, lit: B?.texture, graded: C?.texture, ao1: AO1?.texture, ao2: AO2?.texture, bloom: up[0]?.texture, mAO, resolveU }),
    warm() { // every program exists before the first shot is fired
      G.fx?.bindDepth?.(uDepth.value, A.width, A.height); const done = G.fx?.warm?.(); R.setRenderTarget(A); R.compile(G.scene, G.camera); R.setRenderTarget(B); const fs = G.fx?.scene; if (fs?.isScene === true) R.compile(fs, G.camera); R.compile(G.vmScene, G.vmCamera); R.setRenderTarget(null);
      return done; // called after that frame has been drawn
    },
  };
  G.bus.on('player:hurt', ({ amount = 10 }) => P.pulse('damage', clamp(.25 + amount / 45, 0, 1)));
  G.bus.on('player:spawn', () => { pulses.damage = 0; P.pulse('heal', .7); });
  G.bus.on('enemy:kill', ({ src }) => { if (src === 'player') P.pulse('kill', .7); });
  return P;
}
