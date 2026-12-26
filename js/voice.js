// Voices in co-op. Everybody calls everybody else directly (four players, six calls at most), and what you hear of each of
// them is decided here, on your side: by how far away they are standing, and by whether the radio reaches.
//
//   near    fades out over VOICE.far metres, comes from where they stand, muffled when something solid is in the way
//   radio   while they hold the radio key and radio.js says both of you are covered: thin, compressed, and noisier toward the edge
//
// The microphone is never opened until the player turns it on, and it is closed again when the match ends. A call always
// carries a track, silent until then, so turning it on or off mid-match needs no new connection.
//
//   G.voice.setMic(on)       ask for the microphone, or let go of it       G.voice.mic 'off' | 'asking' | 'on'      G.voice.fault
//   G.voice.muted / tx / level (0..1, your own)      G.voice.heard(id) → '' | 'near' | 'radio'      G.voice.mute(id, on)
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, KEY = { radio: 'KeyY', mic: 'KeyU' }, STEP = 40; // ms between looks
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
const TELL = { NotAllowedError: 'The browser is blocking the microphone. Allow it for this site, then try again.', NotFoundError: 'No microphone found.', NotReadableError: 'Another program is using the microphone.', OverconstrainedError: 'That microphone is not there any more.' };
// Speech needs little: 32 kbit/s, repair for lost packets, next to nothing while nobody is talking.
const tune = sdp => { const m = /a=rtpmap:(\d+) opus/i.exec(sdp); return m ? sdp.replace(new RegExp(`(a=fmtp:${m[1]} [^\\r\\n]*)`), '$1;maxaveragebitrate=32000;useinbandfec=1;usedtx=1') : sdp; };

export function createVoice(G) {
  const S = G.settings, C = G.cfg.VOICE, others = new Map(), silenced = new Set(), rel = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), d = new THREE.Vector3(), inv = new THREE.Matrix4();
  S.voice ??= false; S.voiceTalk ??= 'open'; S.voiceVol ??= .9; S.voiceIn ??= '';
  let ctx = null, out = null, send = null, gate = null, ear = null, hiss = null, mic = null, micSrc = null, timer = 0, running = false, asked = 0, openT = 0, floor = .006, preview = false; const buf = new Float32Array(1024);
  const net = () => G.net, line = () => G.net.voiceLine?.() ?? null;

  // ---- the desk ----------------------------------------------------------------------------------------------------------
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filter = (type, f, to, q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const glide = (p, v, t = .04) => p.setTargetAtTime(v, ctx.currentTime, t);
  function wire() { // a context of its own: the game's sleeps when the tab is hidden, and friends go on talking
    if (ctx) { ctx.resume?.()?.catch?.(() => {}); return true; } const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!Ctx) return false; ctx = new Ctx({ latencyHint: 'interactive' });
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .004; lim.release.value = .18; lim.connect(ctx.destination); out = gain(0, lim);
    send = ctx.createMediaStreamDestination(); gate = gain(0, send); ear = ctx.createAnalyser(); ear.fftSize = 1024; const late = ctx.createDelay(.2); late.delayTime.value = .06; late.connect(gate); const hp = filter('highpass', 85, late); hp.connect(ear); ear.input = hp; // the delay lets the gate open before the first syllable gets there
    const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), D = n.getChannelData(0); let s = 0; for (let i = 0; i < D.length; i++) { s = s * .6 + (Math.random() * 2 - 1) * .4; D[i] = s * (Math.random() < .0006 ? 3 : 1); } hiss = ctx.createBufferSource(); hiss.buffer = n; hiss.loop = true; hiss.start(); return true;
  }
  const crush = () => { const w = ctx.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i <= 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * 3.4) * .62; } w.curve = c; return w; };
  const loud = an => { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); };
  // The click and tail of a radio key. kind: 'on' | 'off' | 'dead' (nobody will hear this)
  function click(kind, vol = 1) {
    if (!ctx) return; const t = ctx.currentTime, g = gain(0, out), bp = filter('bandpass', kind === 'off' ? 1500 : 2100, g, 1.1), s = ctx.createBufferSource(); s.buffer = hiss.buffer; s.connect(bp); const len = kind === 'off' ? .13 : .05; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.32 * vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.start(t, Math.random()); s.stop(t + len + .02);
    if (kind !== 'off') for (let i = 0; i < (kind === 'dead' ? 2 : 1); i++) { const o = ctx.createOscillator(), h = gain(0, out), a = t + i * .14; o.type = 'triangle'; o.frequency.value = kind === 'dead' ? 330 : 1180; o.connect(h); h.gain.setValueAtTime(.0001, a); h.gain.exponentialRampToValueAtTime(.07 * vol, a + .01); h.gain.exponentialRampToValueAtTime(.0005, a + (kind === 'dead' ? .11 : .06)); o.start(a); o.stop(a + .14); }
  }

  // ---- the calls -----------------------------------------------------------------------------------------------------------
  function hangUp(id) { const v = others.get(id); if (!v) return; others.delete(id); try { v.call?.close(); } catch { /* gone */ } if (v.el) { v.el.srcObject = null; } for (const n of v.nodes ?? []) try { n.disconnect(); } catch { /* gone */ } }
  function take(id, call) { // a call in either direction
    hangUp(id); const v = { id, call, at: performance.now(), up: false, level: 0, near: 0, radio: 0, tx: false, wall: 0, wallT: 0 }; others.set(id, v);
    call.on('stream', s => { if (others.get(id) !== v || v.up) return; v.up = true; plug(v, s); }); const end = () => { if (others.get(id) === v) hangUp(id); }; call.on('close', end); call.on('error', end);
    call.peerConnection?.addEventListener?.('connectionstatechange', () => { if (['failed', 'closed'].includes(call.peerConnection?.connectionState)) end(); });
  }
  function plug(v, stream) {
    v.el = new Audio(); v.el.muted = true; v.el.srcObject = stream; v.el.play?.()?.catch?.(() => {}); // Chrome only decodes a remote stream that some element is playing
    const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
    const pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'linear'; pan.rolloffFactor = 0; pan.connect(out); const ng = gain(0, pan), lp = filter('lowpass', 14000, ng); src.connect(lp);
    const rg = gain(0, out), top = filter('lowpass', 2900, rg), body = filter('peaking', 1500, top, .9); body.gain.value = 5; const sh = crush(); sh.connect(body); const hp = filter('highpass', 420, sh); src.connect(hp);
    const sg = gain(0, out), band = filter('bandpass', 1900, sg, .6); hiss.connect(band); Object.assign(v, { an, pan, ng, lp, rg, sg, nodes: [src, an, pan, ng, lp, rg, top, body, sh, hp, sg, band] });
  }
  function meet() { // keep a call open with everybody in the room; the lower number rings
    const L = line(), N = net(); if (!L || !ctx) return; const here = new Set(); for (const p of N.peers) {
      if (p.id === N.id || !p.pk) continue; here.add(p.id); const v = others.get(p.id); if (v?.up || (v && performance.now() - v.at < 9000)) continue; if (N.id < p.id) { const c = L.call(p.pk, send.stream, { sdpTransform: tune }); if (c) take(p.id, c); } else if (v) hangUp(p.id); }
    for (const id of [...others.keys()]) if (!here.has(id)) hangUp(id);
  }
  function ring(call) { const p = net().peers.find(q => q.pk && q.pk === call.peer); if (!p || !ctx || !running) { try { call.close(); } catch { /* nobody we know */ } return; } call.answer(send.stream, { sdpTransform: tune }); take(p.id, call); }

  // ---- the microphone --------------------------------------------------------------------------------------------------------
  function letGo() { try { micSrc?.disconnect(); } catch { /* gone */ } micSrc = null; for (const t of mic?.getTracks() ?? []) t.stop(); mic = null; if (gate) glide(gate.gain, 0, .01); V.mic = 'off'; V.level = 0; }
  async function open() {
    if (!navigator.mediaDevices?.getUserMedia) { V.fault = 'This browser cannot use a microphone here.'; return false; } if (!wire()) return false; const me = ++asked; V.mic = 'asking'; V.fault = ''; let s = null;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: S.voiceIn ? { ...AUDIO, deviceId: { exact: S.voiceIn } } : AUDIO }); }
    catch (e) { if (S.voiceIn && ['OverconstrainedError', 'NotFoundError'].includes(e.name)) { S.voiceIn = ''; if (me === asked) return open(); } else if (me === asked) { V.mic = 'off'; V.fault = TELL[e.name] ?? 'The microphone could not be opened.'; } return false; }
    if (me !== asked || !(running || preview)) { for (const t of s.getTracks()) t.stop(); return false; }
    letGo(); mic = s; micSrc = ctx.createMediaStreamSource(s); micSrc.connect(ear.input); V.mic = 'on'; s.getAudioTracks()[0]?.addEventListener('ended', () => { if (mic === s) { letGo(); V.fault = 'The microphone was unplugged.'; } }); return true;
  }

  // ---- 25 times a second ---------------------------------------------------------------------------------------------------------
  function listen() { // your own side: when does sound leave
    const I = G.input, live = V.mic === 'on', match = net().status === 'playing' && ['play', 'paused', 'over'].includes(G.state.mode), lvl = live ? loud(ear) : 0; V.level = Math.max(lvl * 5, V.level * .8); floor += (Math.min(lvl, .02) - floor) * (lvl < floor ? .2 : .002); // follows the room's own noise
    if (lvl > Math.max(.011, floor * 2.6)) openT = 12; else if (openT > 0) openT--;
    const key = match && live && I.down(KEY.radio); if (key !== V.tx) { V.tx = key; click(key ? V.reach().length || V.alone() ? 'on' : 'dead' : 'off', .55); }
    const say = V.tx || (S.voiceTalk === 'push' ? I.down(KEY.mic) : !V.muted && openT > 0); V.live = live && say; if (gate) glide(gate.gain, V.live ? 1 : 0, V.live ? .008 : .05);
  }
  function hear() {
    const N = net(), match = N.status === 'playing' && G.state.mode !== 'menu', me = G.player; glide(out.gain, (S.voiceVol ?? .9) * 1.5 * clamp((S.master ?? .8) * 1.25), .05); if (match) { me.eye(e1); inv.copy(G.camera.matrixWorld).invert(); }
    for (const v of others.values()) {
      if (!v.up) continue; const lvl = loud(v.an); v.level = Math.max(lvl * 5, v.level * .82); const p = G.players.byId(v.id), quiet = silenced.has(v.id); let near = 0, radio = 0, q = 0, x = 0, y = 0, z = -1;
      if (!match || !p) near = match ? 0 : 1; // in the lobby everybody sits round the same table
      else {
        p.eye(e2); const far = e2.distanceTo(e1), tx = !!((p._last?.[6] ?? 0) & 256); near = p.alive ? clamp(1 - (far - C.near) / (C.far - C.near)) ** 1.8 : 0;
        if (near > 0) { if (++v.wallT > 5) { v.wallT = 0; d.copy(e2).sub(e1).multiplyScalar(1 / (far || 1)); const h = far > 1.5 ? G.combat.ray(e1, d, far) : null; v.wall = h && !h.enemy && h.dist < far - .8 ? 1 : 0; } near *= 1 - v.wall * .5; rel.copy(e2).applyMatrix4(inv); const l = rel.length() || 1; x = rel.x / l; y = rel.y / l; z = rel.z / l; }
        if (tx) { q = G.radio.link(me.pos, p.pos); if (q > 0) { radio = 1 - near * .75; if (q < .45 && Math.random() < (.45 - q) * .7) radio *= .12; } }
        if (tx !== v.tx) { v.tx = tx; if (q > 0 || v.q > 0) click(tx ? 'on' : 'off', .8); } v.q = q;
      }
      if (quiet) near = radio = 0; v.near = near; v.radio = radio; const on = radio > 0;
      glide(v.ng.gain, near * 1.15, .06); glide(v.lp.frequency, v.wall && match ? 900 : 14000, .1); v.pan.positionX.value = x; v.pan.positionY.value = y; v.pan.positionZ.value = z; glide(v.rg.gain, radio * (.55 + .35 * q), .012); glide(v.sg.gain, on ? .012 + (1 - q) ** 1.5 * .13 : 0, .015);
    }
  }
  let beat = 0; function look() { if (!ctx || (!running && !preview)) return; try { if (running && beat++ % 25 === 0) meet(); listen(); if (running) hear(); } catch (e) { if (!look.told) { look.told = true; console.error('[voice]', e); } } }
  const clockOn = () => { clearInterval(timer); timer = 0; if (running || preview) timer = setInterval(look, STEP); };
  function start() { if (running || !line() || !wire()) return; running = true; look.told = false; line().on(ring); clockOn(); if (S.voice && V.mic === 'off') open(); }
  function stop() { if (!running) return; running = false; for (const id of [...others.keys()]) hangUp(id); V.tx = V.muted = false; if (!preview) { asked++; letGo(); ctx?.suspend?.()?.catch?.(() => {}); } clockOn(); }
  G.bus.on('net:state', () => { const N = net(); if (N.role !== 'solo' && ['lobby', 'playing'].includes(N.status) && line()) { start(); beat = 0; } else if (N.role === 'solo') stop(); });

  async function quickOn() { // the browser may have to ask, and that takes a mouse pointer
    let ok = false; try { ok = (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { /* some browsers will not say */ } if (!ok) G.input.unlock(); const got = await V.setMic(true); G.ui.toast?.(got ? 'Microphone on' : V.fault, got ? 'good' : 'bad', 'mic'); if (!ok && G.state.mode === 'play') G.input.lock();
  }
  const V = {
    mic: 'off', fault: '', muted: false, tx: false, live: false, level: 0, KEY, get on() { return running; }, get possible() { return !!(globalThis.RTCPeerConnection && navigator.mediaDevices?.getUserMedia); },
    async setMic(on) { S.voice = !!on; G.saveSettings?.(); V.fault = ''; if (!on) { asked++; letGo(); return true; } const ok = await open(); if (!ok) { S.voice = false; G.saveSettings?.(); } return ok; },
    async setInput(id) { S.voiceIn = id; G.saveSettings?.(); if (V.mic === 'on') await open(); }, async inputs() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(q => q.kind === 'audioinput' && q.deviceId && q.label); } catch { return []; } },
    // The settings sheet shows a meter, which needs the microphone open for as long as the sheet is.
    test(on) { if (on === preview) return; preview = on; clockOn(); if (on && S.voice && V.mic === 'off') open(); if (!on && !running) { asked++; letGo(); ctx?.suspend?.()?.catch?.(() => {}); } },
    heard(id) { const v = others.get(id); if (!v?.up || v.level < .05 || silenced.has(id)) return ''; return v.radio > 0 ? 'radio' : v.near > .02 ? 'near' : ''; }, linked: id => !!others.get(id)?.up,
    mute(id, on) { on ? silenced.add(id) : silenced.delete(id); }, isMuted: id => silenced.has(id),
    // Teammates your radio reaches from here.
    reach() { const me = G.player.pos; return G.players.list.filter(p => !p.local && G.radio.link(me, p.pos) > 0); }, alone: () => G.players.list.length < 2,
    get flags() { return (V.tx ? 256 : 0) | (V.mic === 'on' ? 512 : 0); },
    get desk() { return { ctx, out, others }; }, // for tests
    stats: () => [...others.values()].map(v => ({ id: v.id, up: v.up, level: +v.level.toFixed(3), near: +v.near.toFixed(3), radio: +v.radio.toFixed(3), wall: v.wall })),
    update() { if (net().status === 'playing' && G.input.pressed(KEY.mic) && S.voiceTalk !== 'push') { if (V.mic === 'on') { V.muted = !V.muted; } else if (V.mic === 'off') quickOn(); } },
  };
  return V;
}
