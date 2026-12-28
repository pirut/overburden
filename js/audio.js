// OVERBURDEN: the mixer. Renders every sound in synth.js/music.js into buffers in small slices, then plays them through a fixed pool of voices.
//
//   voice:  source → distance low-pass → gain → equal-power pan → own | sfx | bed | ui    (low-pass → send → the reverb of the place)
//   world:  own + ducked sfx, bed, reverb → health/daze low-pass → tactical shelf → sfx vol ┐
//   score:  music → low-pass → side-chain → music volume                                   ├→ master → limiter → soft ceiling → out
//   ui:     dry                                                                            ┘
//
// Almost everything here is driven by bus events (see "events") or read from G once a frame (see "watching the world"). Nothing runs, and every
// call is a harmless no-op, until unlock() has been called from a user gesture. Other modules may also call:
//   play(name, {pos, vol, pitch})        one-shot. Names are in SOUNDS; ALIAS maps the obvious guesses. Unknown names do nothing (see stats().missing).
//   loop(key, name, {pos, vol, pitch})   call every frame; it fades out by itself 0.15 s after the last call.
//   Vehicles: tank_cannon autocannon mounted_mg veh_ricochet veh_explode, and the loops eng_truck eng_apc eng_tank tracks turret_turn (pitch = revs or speed)
//   music(state) · setVolumes() · unlock() · stats() · duck(0..1)
import { SOUNDS, render, space, hash } from './synth.js';
import { createMusic } from './music.js';

const VOICES = 48, SPARES = 12, LOOP_HOLD = .15, NONE = {};
const { min, max, abs, hypot, sqrt, exp, pow, floor, sin, cos, log10, PI } = Math;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;

// Names other modules might reasonably try
const ALIAS = {
  shot: 'kestrel', gun: 'kestrel', rifle: 'kestrel', pistol: 'sidekick', shotgun: 'brute', sniper: 'longbow', minigun: 'hail_fire', rocket: 'anvil', autogun: 'turret', arc: 'tesla', zap: 'tesla',
  explosion: 'exp_rocket', explode: 'exp_rocket', grenade: 'exp_grenade', hitmarker: 'hit', headshot: 'hit_weak', weak: 'hit_weak', click: 'ui_click', hover: 'ui_hover', open: 'ui_open', close: 'ui_close', error: 'deny', build: 'place', unplace: 'remove',
  footstep: 'step_snow', step: 'step_snow', step_ore: 'step_rock', step_ground: 'step_snow', step_dust: 'step_sand', step_gravel: 'step_rock', step_ice: 'step_snow', step_wet: 'step_mud', step_concrete: 'step_rock', step_moss: 'step_grass', step_leaves: 'step_grass',
  impact: 'impact_rock', impact_ground: 'impact_snow', impact_dust: 'impact_sand', impact_ice: 'impact_rock', impact_gravel: 'impact_rock', impact_concrete: 'impact_rock', impact_wet: 'impact_mud', impact_moss: 'impact_grass', impact_shield: 'clank', shield: 'clank', impact_cloth: 'impact_enemy', casing_hard: 'casing', cannon: 'tank_cannon', engine: 'eng_truck', tank: 'eng_tank', track: 'tracks',
  whoosh: 'swing', melee: 'swing', heartbeat: 'heart', shell: 'casing', brass: 'casing', bounce: 'tink', wind: 'wind_loop', rain: 'rain_loop', horn: 'dredge_horn', whistle_in: 'whistle', bolt_fly: 'bullet_whip', bolt_by: 'bullet_whip', reload: 'mag_in', bark: 'bark_spotted', beep: 'beep_charge', charge: 'plant',
  belt: 'belt_loop', drill: 'drill_loop', furnace: 'furnace_loop', assembler: 'assembler_loop', generator: 'generator_loop', saw: 'saw_loop', weld: 'repair_loop', repairing: 'repair_loop',
  // the first cast of enemies were machines; their sound names still answer
  bolt_shrike: 'foe_rifle', bolt_wasp: 'foe_smg', lob_launch: 'foe_mortar', step_skitter: 'step_snow', step_shrike: 'step_snow', step_heavy: 'boot_heavy', step_bulwark: 'boot_heavy', servo: 'gear', chitter: 'shout_push', tele_charge: 'tele_aim', tele_leap: 'tele_rack', die_small: 'fall_body', die_mid: 'fall_body', die_big: 'fall_heavy',
};
// Biomes. ground: what the loose surface is called there. room: how it answers a gunshot. wet: how much of that answer you hear. echo: level of the guns' own tails.
const LANDS = {
  frost: { ground: 'snow', room: 'pit', wet: .7, echo: 1 }, canyon: { ground: 'dirt', room: 'canyon', wet: 1.05, echo: 1.1 }, forest: { ground: 'grass', room: 'forest', wet: .62, echo: .55 }, dunes: { ground: 'sand', room: 'open', wet: .2, echo: .4 },
  steppe: { ground: 'grass', room: 'open', wet: .28, echo: .45 }, slate: { ground: 'mud', room: 'pit', wet: .6, echo: .9 }, ash: { ground: 'ash', room: 'pit', wet: .55, echo: .85 },
};
const LAND_OF = { ochre: 'canyon', desert: 'dunes', tundra: 'frost', plains: 'steppe', volcanic: 'ash' };
// Beds: [loop, what moves it, { biome: [level, pitch] }]. Standing on a border you hear both, in proportion.
const BEDS = [
  ['wind_loop', 'wind', { frost: [1, 1], canyon: [.8, 1.1], forest: [.45, .85], dunes: [.8, 1.2], steppe: [.75, 1.05], slate: [.7, .85], ash: [.6, .7] }], ['whistle_loop', 'gust', { frost: [1, 1], canyon: [.95, .56], dunes: [.35, .8], slate: [.25, .9], ash: [.4, .5] }],
  ['leaves_loop', 'swell', { forest: [1.15, 1], steppe: [.2, 1.1] }], ['grass_loop', 'swell', { steppe: [1.15, 1], forest: [.18, .9], canyon: [.22, 1.1] }], ['insect_loop', 'still', { steppe: [1, 1], forest: [.35, .92], canyon: [.4, 1.12] }],
  ['grit_loop', 'grit', { canyon: [.7, 1], dunes: [1.1, .85], ash: [.35, .7] }], ['rain_loop', 'rain', { slate: [1, 1], forest: [.0, 1] }], ['ash_loop', 'steady', { ash: [1, 1] }], ['storm_loop', 'storm', { frost: [1, 1], canyon: [.85, .86], forest: [.7, .8], dunes: [1, .92], steppe: [.9, 1], slate: [.7, .75], ash: [.7, .7] }],
];
// Now and then: [sound, biomes, seconds between (min, max), metres away (min, max), hush = stops when there is shooting]
const STRAY = [
  ['ice', ['frost'], 14, 38, 60, 150], ['groan', ['frost', 'ash', 'slate'], 28, 70, 50, 120], ['rockfall', ['canyon', 'ash', 'slate'], 18, 50, 40, 130], ['hawk', ['canyon', 'steppe'], 40, 110, 50, 130, true], ['bird', ['forest'], 1.6, 6, 12, 60, true], ['bird', ['steppe'], 9, 26, 25, 80, true], ['lark', ['steppe'], 9, 28, 25, 70, true],
  ['creak', ['forest'], 7, 24, 8, 45], ['dune_song', ['dunes'], 45, 130, 60, 160], ['drip', ['slate', 'forest'], 2, 8, 6, 30], ['thunder', ['slate'], 26, 80, 120, 420], ['vent', ['ash'], 7, 22, 14, 70], ['rumble', ['ash', 'frost', 'canyon'], 25, 70, 60, 160],
];
const ROLE = { skitter: 'runner', shrike: 'rifleman', cutter: 'sapper', wasp: 'marksman', lobber: 'grenadier', bulwark: 'heavy' };
const BEAT = { release: ['mag_rel', 1], magout: ['mag_out', 1], grab: ['mag_grab', 1], guide: ['mag_guide', 1], magin: ['mag_in', 1], slap: ['mag_tap', 1], slide: ['slide_rack', 1.05], boltback: ['rack_back', 1], boltfwd: ['bolt', 1], coveropen: ['lid', 1.05], coverclose: ['lid', .86], pump: ['pump', 1.08], bolt: ['longbolt', 1.12], shellgrab: ['shell_grab', 1], shell: ['shell_in', 1], tube: ['rocket_in', 1] }; // weapons.js calls these out as the hands do them, on the frame they touch
const TAIL = { sidekick: ['sidekick_tail', 1], kestrel: ['kestrel_tail', 1], wasp: ['sidekick_tail', .9], brute: ['brute_tail', 1], longbow: ['longbow_tail', 1], hailstorm: ['kestrel_tail', .82] };
const HEFT = { sidekick: 1.18, wasp: 1.1, kestrel: 1, brute: .9, longbow: .84, hailstorm: .74, anvil: .78, stork: .8, heron: .72 };
const MACHINES = [['belt', 'belt_loop', 3, .3], ['drill', 'drill_loop', 6, .62], ['furnace', 'furnace_loop', 5, .55], ['assembler', 'assembler_loop', 6, .6], ['generator', 'generator_loop', 6, .7], ['inserter', 'arm_loop', 3, .4], ['lab', 'lab_loop', 5, .6], ['tesla', 'tesla_loop', 5, .6], ['core', 'core_loop', 9, 1], ['pump', 'drill_loop', 8, .5], ['refinery', 'furnace_loop', 9, .9], ['hall', 'assembler_loop', 10, 1.1], ['turbine', 'generator_loop', 14, 1.5]]; // type, loop, reference metres, level of one unit beside you
const STRIDE = { runner: 1.5, rifleman: 1.35, sapper: 1.3, marksman: 1.35, grenadier: 1.25, heavy: 1.15, dredge: 3.4 };
const FIRE = { runner: ['foe_smg', 1], rifleman: ['foe_rifle', 1], sapper: ['foe_smg', .86], marksman: ['foe_marksman', 1], grenadier: ['foe_mortar', 1], heavy: ['foe_lmg', 1], dredge: ['dredge_fire', 1] };
const BLAST = { rocket: ['exp_rocket', 6], grenade: ['exp_grenade', 6.5], shell: ['exp_shell', 4], enemy: ['exp_enemy', 3], boss: ['exp_orbital', 9], orbital: ['exp_orbital', 7], building: ['exp_building', 4], charge: ['exp_shell', 3.5], breach: ['exp_shell', 3.5], arty: ['exp_arty', 9], mine: ['exp_grenade', 5] };
const PENTA = [1, 1.1892, 1.3348, 1.4983, 1.7818, 2, 2.3784]; // D F G A C D F over the sample's D

export function createAudio(G, { ctx: given = null, test = /[?&]test\b/.test(globalThis.location?.search ?? '') } = {}) {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext, S = G.settings ?? {}, possible = !!(given || Ctx);
  let ctx = null, N = null, score = null, clock = 0, sim = 0, tf = 1, frame = 0, noise = 1;
  const rnd = () => { noise = Math.imul(noise ^ noise >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((noise ^ noise >>> 13) >>> 0) / 4294967296; };

  /* ------------------------------------------------ rendering, a few ms at a time ------------------------------------------------ */
  const bank = {}, jobs = [], T = { ms: 0, worst: 0, slices: 0, bytes: 0, done: 0, total: 0, from: 0, wall: 0 }, missing = new Set();
  function want1(name) { const e = bank[name], { v, first, roots } = e.def; if (e.asked) return; e.asked = true; for (let k = 0; k < v; k++) jobs.push({ name, k, key: first + (k && !roots ? 2.5 : 0) + k * .01 }); T.total += v; }
  for (const name in SOUNDS) { const def = SOUNDS[name]; bank[name] = { def, bufs: [], gains: [], n: 0, last: -1, t: -9, ready: false, asked: false }; if (!def.lazy) want1(name); }
  jobs.sort((a, b) => a.key - b.key); let job = null, it = null, armed = false; const irs = []; // impulse responses waiting to be made
  const now = () => performance.now();
  const store = (e, k, { chs, sr, gain }) => { // AudioBuffer has a constructor, so this works before any context exists
    const o = { length: chs[0].length, numberOfChannels: chs.length, sampleRate: sr }; let b; try { b = new AudioBuffer(o); } catch { b = (ctx ?? given).createBuffer(o.numberOfChannels, o.length, o.sampleRate); }
    chs.forEach((d, i) => b.copyToChannel(d, i)); e.bufs[k] = b; e.gains[k] = gain * (chs.length === 1 && e.def.bus !== 'music' ? 1.414 : 1); e.ready = true; T.bytes += o.length * 4 * chs.length; // mono loses 3 dB in the pan law
  };
  const slice = () => { // one step of work; false when there is nothing left
    if (ctx && pool.length < VOICES + SPARES) { for (let i = 0; i < 4; i++) pool.push(chain()); return true; }
    if (irs.length) { const v = irs[0].it.next(); if (v.done) { const { chs, sr } = v.value, b = ctx.createBuffer(2, chs[0].length, sr); chs.forEach((d, i) => b.copyToChannel(d, i)); irs.shift().done(b); } return true; }
    if (!it) { job = jobs.shift(); if (!job) return false; it = render(bank[job.name].def, job.k); }
    let v; try { v = it.next(); } catch (e) { console.error('[audio]', job.name, e); it = null; T.done++; return true; }
    if (v.done) { store(bank[job.name], job.k, v.value); it = null; T.done++; } return true;
  };
  const pump = budget => { const a = now(); let more = true, b = a; do { more = slice(); const c = now(); if (c - b > T.worst) { T.worst = c - b; T.at = it ? job.name : 'desk'; } b = c; T.slices++; } while (more && b - a < budget); T.ms += b - a; return more; };
  const tick = dl => { const left = dl?.timeRemaining?.() ?? 0, calm = G.state?.mode !== 'play'; if (pump(calm ? clamp(left - 1, 5, 11) : clamp(left - 2, 3, 6))) arm(); else { armed = false; T.wall = now() - T.from; } };
  const arm = () => { armed = true; if (globalThis.requestIdleCallback) requestIdleCallback(tick, { timeout: 60 }); else setTimeout(tick, 12); };
  const begin = () => { if (!armed && possible && (jobs.length || it || irs.length || ctx)) { T.from ||= now(); arm(); } };
  const hurry = name => { if (!bank[name].asked) { want1(name); begin(); } for (let i = 0, put = 0; i < jobs.length; i++) if (jobs[i].name === name && i > put) { const [j] = jobs.splice(i, 1); jobs.splice(put++, 0, j); if (put > 1) break; } };

  /* ------------------------------------------------ the desk ------------------------------------------------ */
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, to, q = -3) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (type === 'lowpass') b.Q.value = q; b.connect(to); return b; };
  const glide = (p, v, t = .05) => p.setTargetAtTime(v, ctx.currentTime, t);
  const curve = v => pow(clamp(v ?? 1), 1.6);
  function wire() {
    N = {}; const ceil = ctx.createWaveShaper(), m = 4096, c = new Float32Array(m + 1); // straight to 0.75, then bends to 0.97 however hot it gets
    for (let i = 0; i <= m; i++) { const u = (i / m * 2 - 1) * 4, a = abs(u); c[i] = Math.sign(u) * (a < .75 ? a : .75 + .22 * Math.tanh((a - .75) / .22)); } ceil.curve = c; ceil.connect(ctx.destination);
    const trim = gain(.25 * .75, ceil), lim = ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .14; lim.connect(trim); // .25 feeds the shaper's ±4 range, .75 undoes the compressor's make-up
    N.master = gain(curve(S.master ?? .8), lim); N.sfxVol = gain(curve(S.sfx ?? 1), N.master); N.uiVol = gain(curve(S.sfx ?? 1), N.master); N.musVol = gain(curve(S.music ?? .6), N.master);
    N.world = gain(1, N.sfxVol); N.shelf = filter('highshelf', 4200, N.world); N.dull = filter('lowpass', 20000, N.shelf); N.own = gain(1, N.dull); N.sfxDuck = gain(1, N.dull); N.sfx = gain(1, N.sfxDuck); N.bedDuck = gain(1, N.dull); N.bed = gain(1, N.bedDuck); N.ui = gain(1, N.uiVol);
    N.wet = gain(.7, N.dull); N.send = gain(1); N.musDuck = gain(1, N.musVol); N.musDull = filter('lowpass', 20000, N.musDuck); const air = filter('highshelf', 2200, N.musDull), warm = filter('peaking', 115, air); air.gain.value = 5; warm.gain.value = -3; warm.Q.value = .7; N.music = gain(1, warm); N.musWet = gain(.8, N.music); N.musSend = gain(1);
    const lite = S.quality === 'low', convolve = (from, to) => { const v = ctx.createConvolver(); v.normalize = false; from.connect(v); v.connect(to); return v; };
    N.slots = [0, 1].map(() => { const into = gain(0), out = gain(1, N.wet); N.send.connect(into); return { into, out, v: convolve(into, out), kind: null }; }); N.slot = 0; rooms.lite = lite; enter('pit', .7);
    if (!lite) irs.push({ it: space(ctx.sampleRate, 'hall'), done: b => { convolve(N.musSend, N.musWet).buffer = b; } });
    for (let i = 0; i < 12; i++) pool.push(chain()); // the rest arrive with the first render slices
    score = createMusic({ ctx, out: N.music, rev: lite ? null : N.musSend, get: n => { const e = bank[n]; if (e.ready) return e; hurry(n); return null; }, rng: rnd, ahead: given ? .3 : .22 }); A.score = score; begin();
  }

  // Two convolvers take turns: load the idle one with the new place, then swing the send across, so old echoes finish in the old place.
  const rooms = { ir: {}, lite: false, now: null, next: null, at: -99, wet: .7 };
  function enter(kind, wet) {
    if (rooms.wet !== wet) { rooms.wet = wet; glide(N.wet.gain, wet, .8); } if (rooms.now === kind) { rooms.next = null; return; } if (rooms.now && clock - rooms.at < 7) return; const ir = rooms.ir[kind];
    if (!ir) { if (rooms.next !== kind) { rooms.next = kind; if (!irs.some(j => j.kind === kind)) { irs.push({ kind, it: space(ctx.sampleRate, kind, rooms.lite ? .5 : 1), done: b => { rooms.ir[kind] = b; if (rooms.next === kind || !rooms.now) { rooms.next = null; enter(kind, rooms.wet); } } }); begin(); } } return; }
    const old = N.slots[N.slot], s = N.slots[N.slot = 1 - N.slot]; s.v.buffer = ir; s.kind = kind; glide(old.into.gain, 0, .5); glide(s.into.gain, 1, .5); rooms.now = kind; rooms.at = clock;
  }

  /* ------------------------------------------------ voices ------------------------------------------------ */
  const pool = [], loops = new Map(), lines = []; // lines = live loop records, as an array for cheap iteration
  const chain = () => { const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), g = gain(0, pan), send = gain(0, N.send), lp = filter('lowpass', 20000, g); lp.connect(send); return { lp, g, pan, send, bus: null, src: null, e: null, state: 0, left: 0, tick: 0, rate: 1, base: 1, x: 0, y: 0, z: 0, at3: false, vol: 1, lv: 0, score: -99, line: null }; }; // state 0 free, 1 sounding, 2 fading out
  const ear = { x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0, fx: 0, fy: 0, fz: -1 }, sp = { g: 1, pan: 0, lp: 20000, wet: 0, d: 0, own: false };
  // Where is it, how loud, how dull, how wet
  function place(x, y, z, d) {
    const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, q = hypot(dx, dy, dz); sp.d = q; sp.own = false; if (q >= d.far) { sp.g = 0; return; }
    const side = q > .01 ? (dx * ear.rx + dy * ear.ry + dz * ear.rz) / q : 0, front = q > .01 ? (dx * ear.fx + dy * ear.fy + dz * ear.fz) / q : 1;
    let g = d.ref / (d.ref + .9 * max(0, q - d.ref)); g *= min(1, (d.far - q) / (d.far * .3)); const behind = min(0, front); sp.g = g * (1 + .14 * behind);
    sp.pan = side * .88 * min(1, q / 2.2); sp.lp = clamp((19500 * exp(-q / 62) + 420) * (1 + .4 * behind), 300, 20000); sp.wet = d.rev * min(1.2, .3 + q / 60) * pow(g, .7);
  }
  function free(v) { if (v.src) { v.src.onended = null; try { v.src.stop(); } catch { /* already over */ } v.src.disconnect(); v.src = null; } if (v.state === 1) v.e.n--; v.state = 0; if (v.line) { v.line.v = null; v.line = null; } }
  function fade(v, tc = .006) { if (v.state !== 1) return; const t = ctx.currentTime; for (const p of [v.g.gain, v.send.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, tc); } v.state = 2; v.e.n--; v.left = tc * 8; v.tick = t; try { v.src.stop(t + tc * 8 + .02); } catch { /* ended */ } if (v.line) { v.line.v = null; v.line = null; } }
  // Find a voice for a sound of this importance, or null if everything playing matters more.
  function grab(e, sc) {
    let open = null, low = null, busy = 0, mineOld = null; for (const v of pool) { if (v.state === 0) open ??= v; else if (v.state === 1) { busy++; if (!low || v.score < low.score) low = v; if (v.e === e && (!mineOld || v.score < mineOld.score)) mineOld = v; } }
    if (e.n >= e.def.cap) { if (!mineOld || (mineOld.score > sc && e.def.pri < 9)) return null; fade(mineOld, .012); busy--; } else if (busy >= VOICES) { if (low.score >= sc) return null; fade(low); }
    if (!open) for (const v of pool) if (v.state === 2 && (!open || v.left < open.left)) open = v; if (open?.state === 2) free(open); return open;
  }
  const importance = (d, g) => d.pri * 6 + d.db + 20 * log10(g + 1e-4); // one priority step is worth 6 dB
  function start(e, k, lv, pitch, at, looped) {
    const v = grab(e, importance(e.def, lv)); if (!v) return null; const d = e.def, t = ctx.currentTime, src = ctx.createBufferSource(), bus = sp.own ? N.own : N[d.bus];
    if (v.bus !== bus) { v.pan.disconnect(); v.pan.connect(bus); v.bus = bus; } v.e = e; e.n++; e.last = k; e.t = t; v.state = 1; v.src = src; v.line = null; v.score = importance(d, lv); v.lv = lv * e.gains[k]; v.base = pitch; v.rate = d.bus === 'ui' ? pitch : pitch * tf; v.tick = t; v.at3 = false;
    src.buffer = e.bufs[k]; src.loop = looped; src.playbackRate.setValueAtTime(v.rate, t); src.connect(v.lp); v.left = looped ? Infinity : src.buffer.duration + max(0, at - t) * v.rate;
    for (const [p, x] of [[v.lp.frequency, sp.lp], [v.g.gain, looped ? 0 : v.lv], [v.send.gain, looped ? 0 : sp.wet * v.lv / max(sp.g, .001)]]) { p.cancelScheduledValues(0); p.setValueAtTime(x, t); } if (v.pan.pan) { v.pan.pan.cancelScheduledValues(0); v.pan.pan.setValueAtTime(sp.pan, t); }
    src.start(at); return v;
  }
  const centre = d => { sp.g = 1; sp.pan = 0; sp.lp = 20000; sp.wet = d.gun ? d.rev * (.8 + 1.1 * walls.near) : d.rev; sp.d = 0; sp.own = !!d.own; };
  const loose = n => land.ground !== 'snow' && n && n.endsWith('_snow') ? n.slice(0, -4) + land.ground : n; // 'snow' from other modules means whatever is underfoot here
  const entry = name => bank[loose(name)] ?? bank[loose(ALIAS[name])] ?? (missing.add(name), null);

  function play(name, o = NONE) {
    if (!ctx) return null; const e = entry(name); if (!e) return null; const d = e.def; if (d.loop) return loop(name, name, o); if (!e.ready) { hurry(d.name); return null; }
    const t = ctx.currentTime; if (t - e.t < d.gap) return null; const p = o.pos; if (p) { place(p.x, p.y ?? 0, p.z, d); if (o.own) sp.own = true; } else centre(d);
    const lv = (o.vol ?? 1) * sp.g; if (lv < .004 || (p && d.db + 20 * log10(lv) < -62)) return null;
    let k = floor(rnd() * e.bufs.length); if (k === e.last && e.bufs.length > 1) k = (k + 1) % e.bufs.length; if (!e.bufs[k]) k = e.bufs.findIndex(Boolean);
    const lag = sp.d > 22 && d.pri >= 6 ? min(.4, sp.d / 343) : 0, v = start(e, k, lv, (o.pitch ?? 1) * (1 + (rnd() * 2 - 1) * d.vary), t + lag, false); if (!v) return null; // far-off bangs arrive late
    if (p) { v.at3 = true; v.x = p.x; v.y = p.y ?? 0; v.z = p.z; } v.vol = o.vol ?? 1; if (d.duck) duck(d.duck * min(1, lv * 1.3)); if (sp.own) press = max(press, .8); if (++T.plays && busyNow() > T.peak) T.peak = busyNow(); return v;
  }
  T.plays = 0; T.peak = 0; const busyNow = () => { let n = 0; for (const v of pool) if (v.state === 1) n++; return n; };

  // Loops. A line is a wish; it holds a voice whenever one can be spared.
  function lineFor(key, name) { const e = entry(name); if (!e) return null; let l = loops.get(key); if (l && l.e !== e) { drop(l); l = null; } if (!l) { l = { key, e, v: null, seen: 0, vol: 1, pitch: 1, at3: false, x: 0, y: 0, z: 0, raw: false, g: 0, pan: 0, lp: 20000, wet: 0, retry: 0, snap: false }; loops.set(key, l); lines.push(l); } l.seen = clock; return l; }
  function drop(l, tc = .05) { if (l.v) fade(l.v, tc); loops.delete(l.key); const i = lines.indexOf(l); if (i >= 0) lines.splice(i, 1); }
  function loop(key, name, o = NONE) { if (!ctx) return null; const l = lineFor(key, name); if (!l) return null; const p = o.pos; l.vol = o.vol ?? 1; l.pitch = o.pitch ?? 1; l.raw = false; l.at3 = !!p; if (p) { l.x = p.x; l.y = p.y ?? 0; l.z = p.z; } if (!l.v) steer(l); return l; }
  function bed(key, name, g, pan = 0, lp = 20000, wet = 0, pitch = 1) { const l = lineFor(key, name); if (!l) return; l.raw = true; l.g = g; l.pan = pan; l.lp = lp; l.wet = wet; l.pitch = pitch; } // already mixed: gain, pan and tone given
  function steer(l) {
    const d = l.e.def; if (l.raw) { sp.g = l.g; sp.pan = l.pan; sp.lp = l.lp; sp.wet = l.wet; l.vol = 1; } else if (l.at3) place(l.x, l.y, l.z, d); else centre(d);
    const lv = sp.g * l.vol; if (!l.v) { if (lv < .006 || clock < l.retry) return; if (!l.e.ready) { hurry(d.name); l.retry = clock + .1; return; } const v = start(l.e, 0, lv, l.pitch, ctx.currentTime, true); if (!v) { l.retry = clock + .3; return; } v.line = l; l.v = v; if (l.snap) { v.g.gain.setValueAtTime(v.lv, ctx.currentTime); v.send.gain.setValueAtTime(sp.wet * l.e.gains[0], ctx.currentTime); return; } }
    const v = l.v, k = l.e.gains[0]; if (lv < .004) { fade(v, .06); l.retry = clock + .2; return; } v.score = importance(d, lv); glide(v.g.gain, lv * k, .045); glide(v.send.gain, sp.wet * l.vol * k, .06); if (v.pan.pan) glide(v.pan.pan, sp.pan, .05); if (abs(v.lp.frequency.value / sp.lp - 1) > .03) glide(v.lp.frequency, sp.lp, .05);
    const r = l.pitch * (d.bus === 'ui' ? 1 : tf); if (abs(r / v.rate - 1) > .003) { v.rate = r; glide(v.src.playbackRate, r, .05); }
  }

  /* ------------------------------------------------ side-chain, timers ------------------------------------------------ */
  let ducked = 0, duckSent = 0, press = 0, pressSent = 0, daze = 0; const duck = x => { if (x > ducked) ducked = min(1, x); };
  const queue = [], later = (sec, name, { vol = 1, pitch = 1, pos = null, tag = '', own = false } = NONE) => { if (queue.length < 64) queue.push({ at: sim + sec, name, tag, o: { vol, pitch, own, pos: pos && { x: pos.x, y: pos.y ?? 0, z: pos.z } } }); };
  const cancel = tag => { for (let i = queue.length - 1; i >= 0; i--) if (queue[i].tag === tag) queue.splice(i, 1); };
  const last = {}, every = (key, sec) => { if (clock - (last[key] ?? -99) < sec) return false; last[key] = clock; return true; };

  /* ------------------------------------------------ events ------------------------------------------------ */
  const at = { x: 0, y: 0, z: 0 }, entPos = e => { at.x = e.cx ?? 0; at.y = (e.def?.height ?? 1) * .5; at.z = e.cz ?? 0; return at; }, bodyPos = e => { at.x = e.pos.x; at.y = e.pos.y + (e.height ?? 1) * .5; at.z = e.pos.z; return at; };
  const on = (name, fn) => G.bus?.on(name, d => { if (ctx) fn(d ?? NONE); }), local = by => by === undefined || by === null || by === (G.players?.localId ?? by), playing = () => G.state?.mode === 'play';
  let hail = -9, hailOn = false, hailAt = null, boss = false, coreDead = false, wasDead = false, brown = false, lastDeath = -9, medals = 0, uiWas = false, trigger = 0;

  // What stands around the listener, one direction every few frames: how closed in it is (0 open field .. 1 a slot between walls) and where the nearest face is.
  const walls = { d: new Float32Array(8).fill(40), i: 0, t: 0, near: 0, best: 40, pos: { x: 0, y: 0, z: 0 } }; let wo = null, wd = null;
  function feelWalls(dt) {
    if ((walls.t -= dt) > 0) return; walls.t = .09; if (!wo) { wo = G.camera?.position?.clone?.(); wd = wo?.clone(); if (!wo) return; } const i = walls.i = (walls.i + 1) & 7, a = i * PI / 4; wo.set(ear.x, ear.y, ear.z); wd.set(sin(a), .04, cos(a)); const h = G.world?.raycast?.(wo, wd, 40), f = G.factory?.raycast?.(wo, wd, min(40, h?.dist ?? 40)); walls.d[i] = min(h?.dist ?? 40, f?.dist ?? 40);
    let sum = 0, k = 0; for (let j = 0; j < 8; j++) { const q = 1 - walls.d[j] / 40; sum += q * q; if (walls.d[j] < walls.d[k]) k = j; } walls.near += (min(1, sum / 5) - walls.near) * .3; walls.best = walls.d[k]; walls.pos.x = ear.x + sin(k * PI / 4) * walls.best; walls.pos.y = ear.y; walls.pos.z = ear.z + cos(k * PI / 4) * walls.best;
  }
  const near1 = { x: 0, y: 0, z: 0 }, echo = { pos: near1, vol: 1, pitch: 1, own: true };
  // One of your own shots: the dry gun, then what the place does with it. Open ground rolls it away; rock throws it straight back from the side it stands on.
  function report(weapon, left, size) {
    play(weapon in bank ? weapon : 'kestrel'); const T = TAIL[weapon], c = walls.near, heavy = weapon === 'brute' || weapon === 'longbow'; if (T) play(T[0], { vol: land.echo * (1.1 - .35 * c), pitch: T[1] * (1 + .08 * c) });
    if (c > .1 && walls.best < 30) { Object.assign(near1, walls.pos); echo.vol = min(1.25, .3 + c * 1.5) * (heavy ? 1.25 : weapon === 'sidekick' || weapon === 'wasp' ? .7 : 1); echo.pitch = heavy ? .82 : 1; const lag = 2 * walls.best / 343; if (lag < .016) play('gun_slap', echo); else later(lag, 'gun_slap', echo); }
    if (size > 1 && left >= 0) { const n = min(12, max(2, Math.ceil(size * .28))); if (left === 0) play('last_ping', { pitch: HEFT[weapon] ?? 1, vol: weapon === 'brute' ? .5 : 1 }); else if (left <= n) { const k = 1 - left / (n + 1); play('last_click', { vol: .35 + .85 * k, pitch: (.92 + .42 * k) * sqrt(HEFT[weapon] ?? 1) }); } }
  }
  on('shot', ({ weapon, pos, by, left = -1, size = 0, quiet }) => { lastBang = clock; if (quiet) { play('supp', { pitch: { sidekick: 1.12, wasp: 1.05, longbow: .74 }[weapon] ?? 1, vol: weapon === 'longbow' ? 1.35 : 1 }); return; }
    const p = G.player?.pos, remote = !local(by) || (pos && p && hypot(pos.x - p.x, pos.z - p.z) > 3.5), o = remote ? { pos } : NONE;
    if (weapon === 'hailstorm') { hail = clock; hailAt = remote ? { x: pos.x, y: pos.y, z: pos.z } : null; }
    if (!remote) return report(weapon, left, size); play(weapon in bank ? weapon : 'kestrel', o); const T = TAIL[weapon]; if (T) play(T[0], { pos: o.pos, vol: land.echo, pitch: T[1] });
  });
  // weapons.js works out where and when a case or an empty magazine comes down.
  const HARD = { metal: 1, rock: 1, wood: 1, ore: 1, building: 1, concrete: 1, ice: 1 };
  on('brass', ({ pos, time, kind, surface }) => { const hard = HARD[surface]; if (kind === 'shells') later(time, 'hull', { pos, vol: hard ? 1.2 : .7 }); else later(time, hard ? 'casing' : 'casing_soft', { pos, vol: (.7 + rnd() * .5) * (kind === 'heavy' ? 1.5 : 1), pitch: kind === 'heavy' ? .6 : kind === 'pistol' ? 1.16 : 1 }); });
  on('mag:drop', ({ pos, time, weapon, surface }) => later(time, HARD[surface] ? 'mag_drop' : 'mag_drop_soft', { pos, pitch: weapon === 'sidekick' || weapon === 'wasp' ? 1.2 : weapon === 'hailstorm' ? .72 : weapon === 'longbow' ? .88 : 1, vol: weapon === 'hailstorm' ? 1.4 : 1 }));
  on('dryfire', () => play('dry')); on('reload:shell', () => play('shell_in')); on('reload:cancel', () => cancel('reload'));
  on('reload:beat', ({ weapon, name }) => { const b = BEAT[name]; if (!b) return; if (weapon === 'hailstorm' && name === 'magin') play('belt_in'); else if (weapon === 'anvil' || weapon === 'stork' || weapon === 'heron') { if (name === 'magout' || name === 'magin') play(name === 'magin' ? 'rocket_in' : 'lid'); } else play(b[0], { pitch: b[1] * (HEFT[weapon] ?? 1), vol: b[2] ?? 1 }); });
  on('lock', ({ state }) => { const n = { beep: 'lock_beep', on: 'lock_on', none: 'lock_none' }[state]; if (n) play(n); });
  on('weapon:lower', () => play('holster')); on('weapon:switch', ({ id }) => { cancel('reload'); play('switch', { pitch: HEFT[id] ?? 1 }); }); on('ads', ({ on: aim }) => play(aim ? 'ads_in' : 'ads_out', { pitch: HEFT[G.weapons?.cur] ?? 1 }));
  on('melee:swing', () => play('swing')); on('melee', ({ hit, enemy }) => { if (hit) play(enemy ? 'melee_hit' : 'melee_wall'); }); on('grenade:throw', () => { play('pin'); later(.09, 'throw'); }); on('grenade:bounce', ({ pos }) => play('tink', { pos }));

  // Raiders come in two kinds; irregulars have no radios. Reads whatever the model says, else decides by role and id so a man never changes voice.
  const irregular = e => { if (!e) return false; const k = e.irregular ?? e.kind ?? e.look?.kind ?? e.outfit ?? e.faction ?? e.side; return typeof k === 'boolean' ? k : typeof k === 'string' ? /irreg|civ|raider/.test(k) : e.type === 'runner' || e.type === 'sapper' || ((e.type === 'rifleman' || e.type === 'marksman') && e.id % 2 === 0); };
  const roleOf = e => ROLE[e?.type] ?? e?.type, posOf = (e, pos) => pos ?? (e?.pos ? bodyPos(e) : null), saws = new Map(), charges = []; let hits = 0, hitAt = -9, run = 0, killAt = -9; // quick kills climb the scale
  on('enemy:spawn', ({ enemy }) => { if (enemy?.type === 'dredge') play('dredge_horn', { pos: bodyPos(enemy) }); });
  on('enemy:hit', ({ enemy, weak, src, point, killed, by, armored }) => {
    const p = posOf(enemy, point), role = roleOf(enemy); if (p) play(role === 'dredge' ? 'impact_metal' : armored && !weak ? 'clank' : 'impact_enemy', { pos: p, vol: role === 'dredge' ? 1.5 : 1 });
    if (src === 'player' && local(by)) { if (!killed) { const plate = !weak && (armored || (enemy?.def?.armor ?? 0) >= .3); hits = clock - hitAt < .3 ? min(7, hits + 1) : 0; hitAt = clock; play(weak ? 'hit_weak' : plate ? 'hit_armor' : 'hit', { pitch: 1 + hits * .018 }); } engaged(enemy); }
  });
  on('enemy:kill', ({ enemy, src, weak, pos, by }) => {
    if (src === 'player' && local(by)) { run = clock - killAt < 2.6 ? min(PENTA.length - 1, run + 1) : 0; killAt = clock; play(weak && roleOf(enemy) !== 'dredge' ? 'kill_head' : 'kill'); later(weak ? .07 : .03, 'kill_ping', { pitch: PENTA[run], vol: 1 + run * .07 }); } else if (src === 'streak') play('kill_far');
    const role = roleOf(enemy), p = posOf(enemy, pos), pitch = enemy?.elite ? .9 : 1; lastDeath = clock; if (enemy) { saws.delete(enemy.id); for (let i = charges.length - 1; i >= 0; i--) if (charges[i].by === enemy.id) charges.splice(i, 1); } if (!p) return; // drop the sapper and his charge goes dead
    if (role === 'dredge') play('die_boss', { pos: p }); else { later(.1, role === 'heavy' ? 'fall_heavy' : 'fall_body', { pos: p, pitch }); later(.26 + rnd() * .14, 'gun_drop', { pos: p, pitch: role === 'heavy' || role === 'marksman' ? .8 : 1 }); }
  });
  on('enemy:shot', ({ enemy, kind, pos }) => {
    const role = roleOf(enemy), p = posOf(enemy, pos); if (kind === 'slam' || kind === 'stomp' || kind === 'crush') return void play('slam', { pos: p }); if (kind === 'melee') return void play('swing', { pos: p }); if (kind === 'saw') return void play('saw_bite', { pos: p });
    const [name, pitch] = kind === 'shell' && role !== 'dredge' ? FIRE.grenadier : role === 'dredge' && kind === 'bolt' ? FIRE.heavy : FIRE[role] ?? FIRE.rifleman; play(name, { pos: p, pitch: pitch * (enemy ? .97 + (enemy.id % 7) * .01 : 1) }); if (p && name !== 'foe_mortar' && name !== 'dredge_fire' && name !== 'foe_marksman') play('foe_tail', { pos: p, vol: land.echo }); engaged(enemy);
  });
  on('enemy:step', ({ enemy, heavy, pos }) => { const role = roleOf(enemy); stepped[role] = true; tread(enemy, role, posOf(enemy, pos), 1); });
  const stepOn = s => { const n = 'step_' + s; return n in bank || n in ALIAS ? n : 'step_snow'; }, stepped = {}, tread = (e, role, pos, vol) => { if (!pos) return; if (role === 'dredge') return void play('step_dredge', { pos }); if (role === 'heavy') return void play('boot_heavy', { pos, vol }); const light = irregular(e); play(stepOn(G.world?.surfaceAt?.(pos.x, pos.z)), { pos, vol: vol * (light ? 1.8 : 2.1), pitch: light ? 1.12 : .97 }); if (rnd() < (light ? .3 : .6)) play('gear', { pos, vol: vol * 1.4, pitch: light ? 1.1 : .95 }); };
  on('enemy:saw', ({ enemy }) => { if (enemy) { saws.set(enemy.id, clock); play('saw_bite', { pos: bodyPos(enemy) }); } });
  // A planted charge: a beep that hurries. Any of these event names will do.
  const plant = ({ pos, enemy, ent, time = 3, id }) => { const p = pos ?? (ent?.cx !== undefined ? entPos(ent) : posOf(enemy)); if (!p) return; play('plant', { pos: p }); if (Array.isArray(G.enemies?.charges) || charges.length > 7) return; charges.push({ by: enemy?.id, id: id ?? ent?.id ?? enemy?.id, x: p.x, y: p.y ?? 0, z: p.z, end: sim + time, len: time, next: sim + .35 }); }, unplant = ({ id, pos, ent, enemy }) => { const k = id ?? ent?.id ?? enemy?.id; for (let i = charges.length - 1; i >= 0; i--) { const c = charges[i]; if (c.id === k || (pos && hypot(c.x - pos.x, c.z - pos.z) < 1.5)) charges.splice(i, 1); } };
  for (const n of ['enemy:charge', 'charge:plant', 'sapper:charge']) on(n, plant); for (const n of ['enemy:defuse', 'charge:defuse', 'charge:clear', 'charge:cancel']) on(n, unplant);
  const ticks = new Float32Array(16), beep = (pos, k) => play('beep_charge', { pos, pitch: 1 + .12 * (1 - k), vol: .8 + .4 * (1 - k) }), gapAt = k => max(.06, .62 * pow(k, 1.15));
  const beeps = () => { const C = G.enemies?.charges; if (Array.isArray(C)) for (const c of C) { const s = c.id & 15; if (c.dead || !c.pos || (sim < ticks[s] && ticks[s] - sim < .7)) continue; const k = clamp((c.t ?? 3) / 4); ticks[s] = sim + gapAt(k); beep(c.pos, k); } // the hostiles' own list, true on joined machines too
    for (let i = charges.length - 1; i >= 0; i--) { const c = charges[i], left = c.end - sim; if (left <= 0) { charges.splice(i, 1); continue; } if (sim < c.next) continue; const k = clamp(left / c.len); c.next = sim + gapAt(k); beep(c, k); } };
  on('enemy:telegraph', ({ enemy, kind = '', time, pos }) => {
    const role = roleOf(enemy), p = posOf(enemy), has = /charge|breach|bomb/.test(kind); if (role === 'sapper' && has) return plant({ pos: pos ?? p, time, enemy }); if (role === 'heavy' ? !every('rack' + enemy.id, 5) : role !== 'marksman' && kind === 'aim') return; // every peek announces itself; only some are worth hearing
    const name = role === 'dredge' ? (kind === 'hatch' ? 'lid' : /slam|sweep|stomp|rage/.test(kind) ? 'tele_slam' : /scope|aim/.test(kind) ? null : 'tele_dredge') : role === 'marksman' || /laser|snipe|scope/.test(kind) ? 'tele_aim' : role === 'grenadier' || /shell|mortar|setup|rockets/.test(kind) ? 'tele_mortar' : /grenade|throw/.test(kind) ? 'pin' : role === 'runner' || role === 'rifleman' ? null : 'tele_rack'; if (!name) return;
    const len = { tele_dredge: 1.5, tele_slam: .75, tele_aim: 1 }[name]; play(name, { pos: p, pitch: len ? clamp(len / (time || len), .6, 1.7) : 1 });
  });
  on('enemy:bark', ({ enemy, kind, pos }) => { const p = posOf(enemy, pos), how = irregular(enemy) ? 'shout_' : 'bark_', name = how + kind; if (p) play(name in bank ? name : how + 'spotted', { pos: p, pitch: .95 + ((enemy?.id ?? 0) % 5) * .025 }); });
  on('enemy:grenade', ({ pos }) => { if (!pos) return; play('pin', { pos, vol: 1.4 }); const P = G.player?.pos; if (P && hypot(pos.x - P.x, pos.z - P.z) < 9 && playing() && G.view !== 'tactical') play('nade_warn'); });
  on('biome', () => { if (playing() && sim > 5) play('discover'); });
  on('camp:clear', () => { later(.35, 'camp_clear'); later(1.2, 'radio_clear', { vol: .7 }); fight = -99; });
  let fight = -99, lastBang = -99; const engaged = e => { lastBang = clock; if (G.state?.phase === 'build' && playing() && e?.pos && hypot(e.pos.x - ear.x, e.pos.z - ear.z) < 90) fight = clock; }; // shooting outside an assault: a camp, a patrol

  on('player:hurt', ({ amount = 10, kind }) => { if (kind === 'bolt' || kind === 'bullet') play('bullet_snap', { vol: .5 }); if (amount >= 24) play('hurt_heavy'); else play('hurt', { vol: .7 + min(.5, amount / 30) }); if (amount >= 12) play('clank', { vol: .35, pitch: 1.2 }); });
  on('player:die', () => { wasDead = true; cancel('reload'); play('down'); }); on('player:spawn', () => { if (wasDead) play('respawn'); wasDead = false; });
  on('player:step', ({ surface, sprint }) => { play(stepOn(surface), { vol: sprint ? 1.3 : G.player?.st?.crouch ? .45 : 1, pitch: sprint ? 1.05 : 1 }); if (sprint) play('gear'); });
  on('player:jump', () => play('jump')); on('player:slide', () => play('slide')); on('player:mantle', () => play('mantle')); on('player:land', ({ speed = 5 }) => { speed = abs(speed); if (speed > 10) play('land_hard'); else play('land', { vol: clamp(speed / 7, .35, 1.1) }); });

  on('place', ({ ent, silent }) => { if (!ent || silent || !playing()) return; const big = ent.w * ent.d >= 4, name = big ? 'place_big' : ent.type === 'wall' || ent.type === 'chest' || ent.type === 'locker' ? 'place' : 'place_belt'; play(name, { pos: entPos(ent), pitch: big ? 1 - (ent.w - 2) * .1 : 1, vol: G.view === 'tactical' ? 2 : 1 }); });
  on('remove', ({ ent, silent }) => { if (ent && !silent && playing()) play('remove', { pos: entPos(ent), vol: G.view === 'tactical' ? 2 : 1, pitch: ent.w > 1 ? .9 : 1.15 }); });
  on('ent:hurt', ({ ent }) => { if (ent) play('ent_hurt', { pos: entPos(ent), pitch: ent.w > 1 ? .85 : 1.1 }); }); on('ent:die', ({ ent }) => { if (!ent || !playing()) return; const p = entPos(ent); if (ent.w * ent.d >= 4) play('exp_building', { pos: p }); else { play('exp_enemy', { pos: p, vol: .7, pitch: .9 }); } later(.25, 'fall_metal', { pos: p }); });
  let mendAt = -9, mend = { x: 0, y: 0, z: 0 }; on('ent:repair', ({ ent }) => { if (ent && playing()) { mendAt = clock; const p = entPos(ent); mend.x = p.x; mend.y = p.y; mend.z = p.z; } }); on('rotate', () => play('rotate')); on('hand:load', () => play('shell_in', { vol: .8, pitch: .85 }));
  on('craft', ({ ent, hand }) => { if (hand) return void play('recipe', { vol: .5 }); if (ent?.type === 'assembler' && ent.cx !== undefined) play('stamp', { pos: entPos(ent) }); });
  on('deliver', ({ item }) => { const c = G.factory?.core; if (c) play('deliver', { pos: entPos(c), pitch: PENTA[hash(item ?? '') % PENTA.length], vol: .8 + rnd() * .3 }); });
  on('power:low', () => { if (!brown && playing()) { brown = true; play('power_down'); } });
  on('core:hurt', ({ hp }) => { const c = G.factory?.core; if (c) play('ent_hurt', { pos: entPos(c), pitch: .6, vol: 1.3 }); const f = c ? (hp ?? c.hp) / c.maxHp : 1; if (every('core', f < .3 ? 5 : 10)) play('radio_core', { pitch: f < .3 ? 1.06 : 1 }); });
  on('core:die', () => { coreDead = true; play('die_boss', { pitch: .9 }); score.set('over', { sting: 'over' }); });
  on('train:horn', ({ t }) => { const c = t.list[t.st === 'back' ? t.list.length - 1 : 0]; play('train_horn', { pos: { x: c.x, y: c.y + 3, z: c.z } }); });
  on('turret:shot', ({ ent, type, pos }) => { const k = type ?? ent?.type; if (k === 'cannon' || k === 'flak' || k === 'howitzer' || k === 'cram') return; play(k === 'mortar' ? 'mortar' : k === 'tesla' ? 'tesla' : 'turret', { pos: pos ?? (ent && entPos(ent)) }); });
  on('turret:empty', ({ ent }) => { if (ent) play('turret_empty', { pos: entPos(ent) }); if (every('empty', 14)) later(.35, 'radio_empty'); });
  on('build:toggle', ({ on: open }) => play(open ? 'build_on' : 'build_off')); on('build:deny', () => play('deny')); on('recipe:set', () => { if (playing()) play('recipe'); }); on('supply', () => play('shell_in', { vol: .6, pitch: .9 }));

  on('arty:warn', ({ x, z }) => { if (every('siren', 5)) play('arty_siren', { pos: { x, y: 6, z } }); }); on('arty:found', () => play('ping'));
  on('wave:warn', () => { play('radio_warn'); }); on('wave:start', d => { boss = !!d.boss; play(boss ? 'radio_boss' : 'radio_start'); }); on('wave:clear', () => { boss = false; later(.5, 'radio_clear'); score.set('build', { sting: 'clear' }); });
  on('view', ({ view }) => play(view === 'tactical' ? 'view_tac' : 'view_fps')); on('mode', ({ mode }) => { if (mode === 'infil') { coreDead = boss = brown = wasDead = false; play('dive'); } else if (mode === 'menu') coreDead = boss = false; });
  on('explosion', ({ pos, radius = 5, kind }) => {
    const [name, norm] = BLAST[kind] ?? BLAST.rocket; if (kind === 'enemy' && clock - lastDeath < .12) return; const k = clamp(radius / norm, .6, 1.6); play(name, { pos, pitch: pow(k, -.35), vol: pow(k, .4) });
    const d = pos ? hypot(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z) : 99; if (d < radius * 1.15 && G.view !== 'tactical' && playing()) { daze = max(daze, 1 - d / (radius * 1.4)); play('ring', { vol: daze }); }
  });
  on('pickup', ({ pos }) => play('pickup', { pos })); on('medal', () => { medals = clock - (last.medal ?? -9) < 3 ? medals + 1 : 0; last.medal = clock; play('medal', { pitch: PENTA[min(5, medals)] }); }); on('rank', () => later(.35, 'rank'));
  on('streak:ready', () => later(.25, 'streak_ready')); on('streak:use', ({ id }) => { play('streak_use'); if (id === 'sweep') later(.2, 'scan'); if (id === 'hammer') { later(.15, 'beacon'); for (let i = 0; i < 4; i++) later(.95 + i * .55, 'orbital_in', { vol: 1 - i * .12, pitch: 1 - i * .04 }); } });
  on('research:done', () => play('research')); on('unlock', () => later(.8, 'unlock')); on('objective', ({ done, quiet }) => { if (done && !quiet) play('objective'); });
  on('ui:click', () => play('ui_click')); on('ui:hover', () => play('ui_hover')); on('ui:open', () => play('ui_open')); on('net:join', () => play('radio_join')); on('net:leave', () => play('radio_leave')); on('ping', () => play('ping'));

  /* ------------------------------------------------ watching the world ------------------------------------------------ */
  function listen() {
    const m = G.camera?.matrixWorld?.elements; if (!m) return; ear.x = m[12]; ear.y = m[13]; ear.z = m[14]; ear.rx = m[0]; ear.ry = m[1]; ear.rz = m[2]; ear.fx = -m[8]; ear.fy = -m[9]; ear.fz = -m[10];
    const f = G.director?.focus, k = (G.director?.t ?? 0) * .6; if (f && k > 0 && playing()) { ear.x += (f.x - ear.x) * k; ear.y += (f.y - ear.y) * k; ear.z += (f.z - ear.z) * k; } // overhead, lean the ear down toward what you are looking at
  }

  // One emitter per machine type: power-summed level and level-weighted direction of every working unit, one type refreshed per frame
  const hum = MACHINES.map(([type, name, ref, unit]) => ({ type, name, key: 'f_' + type, ref, unit, g: 0, pan: 0, lp: 9000, wet: 0, pitch: 1, on: 0 }));
  function factory(live) {
    const F = G.factory, h = hum[frame % hum.length]; if (live && F?.byType) {
      const list = h.type === 'core' ? null : F.byType(h.type) ?? [], n = list ? list.length : F.core ? 1 : 0, hop = max(1, floor(n / 120)); let W = 0, side = 0, dist = 0, sat = 0, count = 0;
      for (let i = 0; i < n; i += hop) {
        const e = list ? list[i] : F.core; let a = h.type === 'belt' ? e.items?.length ? 1 : .06 : h.type === 'core' ? .5 + .5 * clamp(e.hp / e.maxHp) : h.type === 'tesla' ? e.sat ?? 1 : e.active ? 1 : 0; if (a <= 0) continue; count += a;
        const dx = e.cx - ear.x, dy = 1 - ear.y, dz = e.cz - ear.z, d = hypot(dx, dy, dz); if (d > 60) continue; const w = a * (h.ref / (h.ref + max(0, d - 1.5))) ** 2.4 * min(1, (60 - d) / 18); W += w; side += w * (dx * ear.rx + dz * ear.rz) / max(d, 1); dist += w * d; sat += w * (e.sat ?? 1);
      }
      h.on = count * hop; h.g = W > 1e-5 ? min(1.35, h.unit * sqrt(W * hop)) : 0; if (W > 1e-5) { h.pan = .8 * side / W; h.lp = 15000 * exp(-dist / W / 38) + 500; h.wet = .06 + min(.3, dist / W / 90); h.pitch = .55 + .45 * clamp(sat / W); }
    }
    const up = 1 + .7 * (G.director?.t ?? 0); for (const m of hum) if (live && m.g > .004) bed(m.key, m.name, m.g * up, m.pan, m.lp, m.wet * m.g, m.pitch);
  }

  const seen = new Int32Array(256).fill(-1), px = new Float32Array(256), pz = new Float32Array(256), walked = new Float32Array(256);
  let threat = 0, close = 0, around = 0;
  function enemies(dt) {
    const L = G.enemies?.list, all = G.state?.phase === 'assault'; threat = 0; close = 0; around = 0; if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const e = L[i]; if (e.dead || !e.pos) continue; const s = e.id & 255, d = hypot(e.pos.x - ear.x, e.pos.z - ear.z), role = roleOf(e); if (all || d < 90) threat += e.def?.budget ?? 1; if (d < 90) around++; if (d < 16) close++; if (all && role === 'dredge') boss = true;
      if (seen[s] !== e.id) { seen[s] = e.id; walked[s] = rnd() * 1.2; } else if (d < 70 || role === 'dredge') { const q = hypot(e.pos.x - px[s], e.pos.z - pz[s]); if (q < 3 && !stepped[role] && (walked[s] += q) > (STRIDE[role] ?? 1.3)) { walked[s] = 0; tread(e, role, e.pos, q > dt * 4.5 ? 1.2 : q < dt * 1.8 ? .5 : 1); } } // louder at a run, soft at a creep
      px[s] = e.pos.x; pz[s] = e.pos.z; if (role === 'dredge') loop(e.id, 'dredge_loop', { pos: bodyPos(e), pitch: .94 + min(.2, hypot(e.vel?.x ?? 0, e.vel?.z ?? 0) * .08) }); else if (saws.size && clock - (saws.get(e.id) ?? -9) < 1.3) loop(e.id, 'saw_loop', { pos: bodyPos(e), vol: 1.3, pitch: .86 });
    }
  }

  // Rounds that nearly had you: find the frame of closest approach and crack there
  const told = new Int32Array(256).fill(-1);
  function projectiles(dt) {
    const L = G.combat?.projectiles; if (!L) return; for (let i = 0; i < L.length; i++) {
      const p = L[i], s = p.id & 255; if (p.type === 'rocket') { loop(-p.id, 'rocket_loop', { pos: p.pos, vol: p.kind === 'shell' ? .4 : 1 }); continue; } if (p.type !== 'enemy' || told[s] === p.id || !p.vel) continue;
      if (p.kind === 'shell') { if (abs((p.splash ?? 0) - 5.01) < .002) told[s] = p.id; /* a thrown grenade in a shell's clothing */ else if (p.target && p.life - 2 < 1.5) { told[s] = p.id; play('whistle', { pos: p.target, pitch: 1.6 / max(.8, p.life - 1.9) }); } continue; }
      const dx = ear.x - p.pos.x, dy = ear.y - p.pos.y, dz = ear.z - p.pos.z, vv = p.vel.x ** 2 + p.vel.y ** 2 + p.vel.z ** 2, dv = dx * p.vel.x + dy * p.vel.y + dz * p.vel.z; if (vv < 100 || p.g) continue; const tc = dv / vv; if (tc > dt || tc < -.05) continue;
      told[s] = p.id; const miss = dx * dx + dy * dy + dz * dz - dv * dv / vv; if (miss < 20) { at.x = p.pos.x + p.vel.x * tc; at.y = p.pos.y + p.vel.y * tc; at.z = p.pos.z + p.vel.z * tc; play(miss < 1.7 ? 'bullet_snap' : 'bullet_whip', { pos: at }); }
    }
  }

  let storm = 0, surveyed = -9, land = LANDS.frost; const out = { x: 0, y: 0, z: 0 }, horizon = (a, b) => { const t = rnd() * 6.283, d = mix(a, b, rnd()); out.x = ear.x + Math.cos(t) * d; out.y = ear.y + 5; out.z = ear.z + sin(t) * d; return out; };
  const share = {}, aimed = {}, due = STRAY.map(([, , a, b]) => mix(a * .4, b, rnd())); for (const k in LANDS) share[k] = aimed[k] = k === 'frost' ? 1 : 0;
  const landId = b => { const id = String(b?.id ?? b?.name ?? b ?? 'frost').toLowerCase(); return id in LANDS ? id : LAND_OF[id] ?? Object.keys(LANDS).find(k => id.includes(k)) ?? 'frost'; };
  function survey() { // how much of each biome is around the listener, twice a second
    surveyed = clock; for (const k in aimed) aimed[k] = 0; const w = G.world, here = w?.biomeAt?.(ear.x, ear.z), ws = here?.weights; let sum = 0;
    if (Array.isArray(ws)) ws.forEach((x, i) => { const id = landId(x?.id ?? Object.keys(LANDS)[i]), v = +(x?.w ?? x?.weight ?? x) || 0; aimed[id] += v; sum += v; }); else if (ws) for (const k in ws) { const v = +ws[k] || 0; aimed[landId(k)] += v; sum += v; }
    if (sum > .01) for (const k in aimed) aimed[k] /= sum; else aimed[landId(here ?? w?.biome)] = 1;
  }
  function weather(dt) {
    if (clock - surveyed > .5) survey(); let top = 'frost'; for (const k in share) { share[k] = clock < 1 ? aimed[k] : share[k] + (aimed[k] - share[k]) * min(1, dt * .8); if (share[k] > share[top]) top = k; } if (land !== LANDS[top]) land = LANDS[top]; enter(land.room, land.wet);
    const mood = G.world?.mood, w = G.world?.wind, assault = G.state?.phase === 'assault', aim = typeof mood === 'string' ? { storm: 1, overcast: .4, night: .55 }[mood] ?? 0 : assault ? boss ? .55 : 1 : 0; storm += (aim - storm) * min(1, dt * .35);
    const blow = clamp((w ? hypot(w.x ?? 1, w.y ?? 0, w.z ?? 0) : 1) / 3, .15, 1.2), swell = .5 + .5 * sin(clock * .23) * sin(clock * .071 + 1), hush = clamp((clock - lastBang - 5) / 9);
    for (const [name, move, where] of BEDS) {
      let g = 0, p = 0; for (const k in where) { const s = share[k]; if (s > .003) { g += s * where[k][0]; p += s * where[k][0] * where[k][1]; } } if (g < .003) continue; p /= g;
      g = sqrt(g) * sqrt(min(1.2, g)); g *= move === 'wind' ? .5 + .35 * blow + .15 * swell : move === 'gust' ? (.12 + .5 * blow + .3 * storm) * swell : move === 'swell' ? .4 + .3 * blow + .45 * swell * (1 + storm) : move === 'grit' ? (.25 + .45 * blow + .7 * storm) * (.5 + .5 * swell) : move === 'rain' ? .55 + .6 * storm : move === 'storm' ? storm * (.65 + .35 * swell) : move === 'still' ? hush * (1 - .9 * storm) * (1.1 - .5 * swell) : 1;
      bed(name, name, g, 0, 20000, 0, p);
    }
    for (let i = 0; i < STRAY.length; i++) { const [name, where, a, b, r0, r1, shy] = STRAY[i]; let s = 0; for (const k of where) s += share[k]; if (s < .25) continue; if ((due[i] -= dt * s * (name === 'thunder' ? .5 + storm : 1)) > 0) continue; due[i] = mix(a, b, rnd()); if (!shy || (hush > .6 && storm < .5)) play(name, { pos: horizon(r0, r1), vol: .75 + rnd() * .35 }); }
    if ((nextGust -= dt * (.3 + storm)) < 0) { nextGust = mix(6, 14, rnd()); play('gust', { vol: (.45 + storm * .55) * (share.forest > .5 ? .6 : 1), pitch: share.canyon > .5 ? .88 : 1 }); }
  }
  let nextGust = 5;

  let beat = 0, override = null, wanted = null, asked = null, heat = 0, work = 0;
  function want() {
    const s = G.state ?? NONE, m = s.mode; if (m === 'over' || coreDead) return 'over'; if (m !== 'play' && m !== 'paused' && m !== 'infil') return 'menu'; if (s.phase === 'assault') return boss ? 'boss' : 'assault'; if (G.palace?.stage === 2 || G.palace?.stage === 3) return 'boss'; if (clock - fight < (around ? 10 : 3.5)) return 'assault'; return m !== 'infil' && s.timer > 0 && s.timer <= 20 ? 'tension' : 'build';
  }
  function body(dt) { // health, daze, slow motion, pause and overhead all meet in the same two filters
    const P = G.player ?? NONE, mode = G.state?.mode, frac = clamp((P.hp ?? 1) / (P.maxHp || 1)), low = mode === 'play' && P.alive !== false ? clamp((.42 - frac) / .37) : 0, slow = clamp((1 - (G.time?.scale ?? 1)) / .75), over = G.director?.t ?? 0, paused = mode === 'paused';
    daze = max(0, daze - dt * .45); let f = 20000 * pow(.055, low * .9) * pow(.05, daze) * pow(.2, slow); if (mode === 'play' && P.alive === false) f = min(f, 700); if (paused) f = min(f, 900);
    if (frame % 3 === 0) { glide(N.dull.frequency, max(260, f), .07); glide(N.shelf.gain, -7 * over, .1); glide(N.world.gain, mode === 'menu' || mode === 'boot' ? .22 : paused ? .3 : mode === 'over' ? .45 : mode === 'infil' ? .7 : 1, .25); glide(N.musDull.frequency, paused ? 900 : P.alive === false && mode === 'play' ? 1300 : 20000 * pow(.3, low) * pow(.35, slow), .15); }
    if (low > .02 && (beat -= dt) < 0) { beat = mix(1, .58, low); play('heart', { vol: .35 + .75 * low }); }
    ducked *= exp(-dt / (ducked > .5 ? .32 : .2)); if (abs(ducked - duckSent) > .015 || (ducked < .01 && duckSent)) { duckSent = ducked < .01 ? 0 : ducked; glide(N.musDuck.gain, 1 - .72 * duckSent, .018); glide(N.bedDuck.gain, 1 - .6 * duckSent, .018); }
    press *= exp(-dt / .22); if (abs(press - pressSent) > .02 || (press < .015 && pressSent)) { pressSent = press < .015 ? 0 : press; glide(N.sfxDuck.gain, 1 - .55 * pressSent, .01); } // your trigger opens a hole in everyone else's noise
  }

  /* ------------------------------------------------ api ------------------------------------------------ */
  const A = {
    play, loop, duck: x => { if (ctx) duck(x); }, bank, score: null, get ctx() { return ctx; }, get ready() { return !!ctx; }, names: Object.keys(SOUNDS),
    // Call from a click or key press. Safe to call any number of times.
    get running() { return !!ctx && ctx.state === 'running'; },
    unlock() { if (!possible) return false; try { if (!ctx) { ctx = given; if (!ctx) { try { ctx = new Ctx({ sampleRate: 44100, latencyHint: 'interactive' }); } catch { ctx = new Ctx(); } } wire(); } if (!given && ctx.state !== 'running' && !document.hidden) ctx.resume()?.catch?.(() => {}); return true; } catch (e) { console.warn('[audio] unavailable:', e?.message ?? e); ctx = null; return false; } },
    // Ask for a cue by name. The engine already follows the game; this holds until the game itself moves on. music(null) lets go at once.
    music(state) { override = state ? { state: state === 'assault' && boss ? 'boss' : state, from: want() } : null; },
    setVolumes() { if (!ctx) return; vols.m = S.master; vols.u = S.music; vols.s = S.sfx; glide(N.master.gain, curve(S.master ?? .8), .03); glide(N.musVol.gain, curve(S.music ?? .6), .03); glide(N.sfxVol.gain, curve(S.sfx ?? 1), .03); glide(N.uiVol.gain, curve(S.sfx ?? 1), .03); },
    stopAll() { if (!ctx) return; for (const l of [...lines]) drop(l, .03); for (const v of pool) fade(v, .03); queue.length = 0; },
    stats: () => ({ state: ctx?.state ?? 'locked', voices: busyNow(), peakVoices: T.peak, plays: T.plays, loops: lines.length, musicVoices: score?.voices ?? 0, cue: score?.cue, room: rooms.now, land: Object.fromEntries(Object.entries(share).filter(([, v]) => v > .02).map(([k, v]) => [k, +v.toFixed(2)])), intensity: heat, rendered: T.done, total: T.total, renderMs: Math.round(T.ms), worstSliceMs: +T.worst.toFixed(1), worstSliceIn: T.at, wallMs: Math.round(T.wall), megabytes: +(T.bytes / 1e6).toFixed(1), missing: [...missing] }),
    renderAll() { for (const n in bank) want1(n); while (slice()); }, // tests only
    update(dt) {
      if (!ctx) return; dt = clamp(dt || 0, 0, .1); clock += dt; const mode = G.state?.mode, scale = G.time?.scale ?? 1; if (mode !== 'paused') sim += dt * scale; frame++;
      tf = scale < .985 ? .42 + .58 * scale : 1; if (S.master !== vols.m || S.music !== vols.u || S.sfx !== vols.s) A.setVolumes(); listen(); const t = ctx.currentTime, active = mode === 'play' || mode === 'infil' || mode === 'menu' || mode === 'over';
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].at <= sim) { const q = queue[i]; queue[i] = queue[queue.length - 1]; queue.pop(); play(q.name, q.o); }
      // a long burst from the Hailstorm keeps rolling after the last round
      if (clock - hail < .15) hailOn = true; else if (hailOn) { hailOn = false; play('hail_tail', hailAt ? { pos: hailAt, vol: land.echo } : { vol: land.echo }); }
      if (active) { factory(true); enemies(dt); projectiles(dt * scale); beeps(); feelWalls(dt); if (clock - mendAt < .3) loop('mend', 'repair_loop', { pos: mend, vol: .8 }); const g = G.streaks?.gunship; if (g?.pos) loop('gunship', 'gunship_loop', { pos: g.pos }); } if (mode !== 'paused') weather(dt); body(dt);
      const u = !!G.ui?.blocking; if (uiWas && !u && mode === 'play') play('ui_close'); uiWas = u; if (brown && (G.factory?.power?.sat ?? 1) > .97) { brown = false; if (playing()) play('power_up'); }
      for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i]; if (clock - l.seen > LOOP_HOLD) drop(l); else if ((frame + i) & 1) steer(l); }
      const turn = frame % 4; for (let i = 0; i < pool.length; i++) { const v = pool[i]; if (!v.state) continue; v.left -= (t - v.tick) * v.rate; v.tick = t; if (v.left < -.03) { free(v); continue; } if (v.state !== 1 || v.line) continue; v.score -= dt * 9; if (v.e.def.bus !== 'ui') { const r = v.base * tf; if (abs(r / v.rate - 1) > .02) { v.rate = r; glide(v.src.playbackRate, r, .04); } } if (v.at3 && i % 4 === turn && v.left > .2) { place(v.x, v.y, v.z, v.e.def); if (v.pan.pan) glide(v.pan.pan, sp.pan, .04); } }
      // music
      const P = G.player ?? NONE, c = G.factory?.core, hurt = mode === 'play' ? .22 * (1 - clamp((P.hp ?? 1) / (P.maxHp || 1))) + (c ? .3 * (1 - clamp(c.hp / c.maxHp)) : 0) : 0, h = clamp(1 - exp(-threat / 26) + min(.15, close * .03) + (threat ? hurt : 0)); heat += (h - heat) * min(1, dt * (h > heat ? 1.1 : .28)); let act = 0; for (const m of hum) if (m.type !== 'belt' && m.type !== 'core') act += m.on * (m.type === 'inserter' ? .2 : 1); work += (1 - exp(-act / 16) - work) * min(1, dt * .5);
      score.intensity = heat; score.work = work; const w = want(); if (w !== wanted) { if (override && override.from !== w) override = null; wanted = w; } const cue = override?.state ?? w; if (cue !== asked) { asked = cue; score.set(cue); } score.update();
    },
  };
  const vols = { m: S.master, u: S.music, s: S.sfx };
  if (!given && typeof document !== 'undefined') { // any first touch wakes it; a hidden tab sleeps
    const wake = () => A.unlock(); for (const k of ['pointerdown', 'pointerup', 'touchend']) addEventListener(k, wake, { passive: true }); /* a finger only counts once it lifts */ addEventListener('keydown', wake); document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend?.()?.catch?.(() => {}); else ctx.resume?.()?.catch?.(() => {}); });
    if (!test) setTimeout(begin, 250); // start rendering behind the menu; tests wait until someone unlocks
  }
  return A;
}
