// Boot, frame loop and mode changes. Systems talk through G (see each module's header).
import * as THREE from 'three';
import * as cfg from './config.js';
import { createBus } from './bus.js';
import { createInput } from './input.js';
import { createCombat } from './combat.js';
import { createResearch } from './research.js';
import { createStreaks } from './streaks.js';
import { createSave } from './save.js';
import { createDirector } from './director.js';
import { createPlayers } from './players.js';
import { createSupply } from './supply.js';
import { createArms } from './arms.js';
import { createPacks } from './packs.js';
import { createNet } from './net.js';
import { createApp } from './app.js';

const Q = new URLSearchParams(location.search), only = Q.get('only')?.split(','), stubbed = Q.get('stub')?.split(',') ?? [], testing = Q.has('test');
const MODULES = ['audio', 'world', 'fx', 'post', 'player', 'weapons', 'factory', 'ledger', 'build', 'factoryview', 'turrets', 'enemies', 'avatars', 'orders', 'waves', 'objectives', 'attract', 'finale', 'rebuild', 'plans', 'drones', 'night', 'defences', 'radio', 'voice', 'convoys', 'air', 'arty', 'vehicles', 'command', 'freight', 'rails', 'land', 'ui', 'story', 'towns', 'stairs', 'folk', 'palace', 'billboards'];
const progress = (f, text) => dispatchEvent(new CustomEvent('boot', { detail: { f, text } }));

async function boot() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem('overburden.settings.v1')) ?? {}; } catch { return {}; } })();
  const phone = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0; if (phone) Object.assign(cfg.QUALITY, cfg.QUALITY_PHONE);
  const G = window.G = {
    cfg, bus: createBus(), mods: { ...cfg.MODS0 }, unlocked: new Set(), view: 'fps',
    settings: { quality: phone ? 'medium' : 'high', sens: 1, adsSens: .8, fov: 80, master: .8, music: .6, sfx: 1, invertY: false, shake: 1, ...saved },
    time: { now: 0, dt: 0, real: 0, scale: 1 }, state: { mode: 'boot', phase: 'build', wave: 0, timer: cfg.WAVES.first, kills: 0, score: 0, streakScore: 0, rank: 1, time: 0 },
    rng: Math.random, seed: 0, saveSettings() { try { localStorage.setItem('overburden.settings.v1', JSON.stringify(G.settings)); } catch { /* fine */ } },
  };
  G.seed = +Q.get('seed') >>> 0 || Math.random() * 4294967296 >>> 0;
  const host = document.getElementById('view');
  G.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  G.renderer.shadowMap.enabled = true; G.renderer.shadowMap.type = THREE.PCFSoftShadowMap; G.renderer.outputColorSpace = THREE.SRGBColorSpace; G.renderer.info.autoReset = false; host.append(G.renderer.domElement);
  G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, .08, 900); G.vmScene = new THREE.Scene(); G.vmCamera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .01, 12); G.scene.add(G.camera);
  G.input = createInput(G); G.combat = createCombat(G); G.research = createResearch(G); G.streaks = createStreaks(G); G.save = createSave(G); G.director = createDirector(G); G.players = createPlayers(G); G.packs = createPacks(G); G.supply = createSupply(G); G.arms = createArms(G); G.net = createNet(G); G.app = createApp(G); G.auth = true; G.research.reset();

  const stubs = testing || only || stubbed.length ? await import('../../test/stubs.js').catch(() => ({})) : {};
  for (let i = 0; i < MODULES.length; i++) {
    const id = MODULES[i], fn = 'create' + id[0].toUpperCase() + id.slice(1); progress(i / MODULES.length, id);
    await new Promise(r => setTimeout(r)); // let the loading bar paint
    try { if (stubbed.includes(id) || (only && !only.includes(id))) throw 0; const mod = await import(`./${id}.js`); G[id] = mod[fn](G); }
    catch (e) { if (e !== 0) console.error(`[boot] ${id}`, e?.stack ?? e); G[id] = stubs[fn]?.(G) ?? {}; }
  }
  try { await G.world.generate?.(G.seed, f => progress((MODULES.length - 1 + f) / MODULES.length, 'world')); } catch (e) { console.error('[world]', e); }
  G.players.init(); await G.save.init();
  const setMode = mode => { const prev = G.state.mode; if (prev === mode) return; G.state.mode = mode; G.bus.emit('mode', { mode, prev }); };
  G.setMode = setMode;
  const resetAll = () => { for (const k of ['combat', 'research', 'streaks', 'director', 'world', 'fx', 'packs', 'factory', 'ledger', 'build', 'turrets', 'enemies', 'orders', 'waves', 'weapons', 'player', 'objectives', 'story', 'finale', 'rebuild', 'plans', 'drones', 'night', 'radio', 'air', 'arty', 'vehicles', 'command', 'freight', 'rails', 'land', 'towns', 'stairs', 'folk', 'palace']) G[k].reset?.(); Object.assign(G.state, { phase: 'build', wave: 0, timer: cfg.WAVES.first, kills: 0, myKills: 0, weakKills: 0, score: 0, streakScore: 0, rank: 1, time: 0, pressure: 1, camps: 0, result: null, diff: G.settings.diff in cfg.DIFFS ? G.settings.diff : 'regular' }); G.state.timer = Math.round(cfg.WAVES.first * cfg.DIFFS[G.state.diff].gap); G.arms.reset(); };
  G.resetAll = resetAll;
  // Start a run. data = a save from G.save.read(), or nothing for a new game.
  // prepare = extra setup for a joined co-op match.
  // seed = number or text; the save's or host's seed wins.
  G.makeSeed = v => { if (typeof v === 'number') return v >>> 0; const s = String(v ?? '').trim(); if (/^\d{1,10}$/.test(s)) return +s >>> 0; if (!s) return Math.random() * 4294967296 >>> 0; let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  G.deploy = async (data, prepare, seed, gen = data?.world ? data.world.gen ?? 1 : 4, cuts = data?.world?.cuts ?? [], cap = data?.world?.cap ?? null) => {
    if (G.deploying || G.app.updating) return; G.deploying = true; G.app.fill(); G.audio.unlock?.(); G.attract.stop?.(); G.enemies.reset?.(); G.factory.reset?.();
    const want = G.makeSeed(data?.seed ?? seed); if (want !== G.seed || gen !== (G.world.gen ?? 4) || cuts.length || G.world.cuts?.length || G.world.digging || String(cap ?? '') !== String(G.world.cap ?? '') && (cap || data)) { G.seed = want; G.bus.emit('world:loading', { f: 0 }); await new Promise(r => setTimeout(r, 40)); try { await G.world.generate?.(want, f => G.bus.emit('world:loading', { f }), gen, cuts, cap, cap ? [] : G.save.busy(data)); } catch (e) { console.error('[world]', e); } }
    G.bus.emit('world:ready', { seed: G.seed }); G.deploying = false; if (G.auth) G.save.begin(data); resetAll(); prepare?.();
    if (data) try { G.world.load?.(data.world); G.enemies.loadCamps?.(data.camps); G.factory.load(data.factory); const own = G.packs.load(data.packs); G.research.load(data.research); if (!own) G.factory.settleOld(data.factory); G.streaks.load(data.streaks); G.orders.load(data.orders); G.waves.load?.(data.waves); Object.assign(G.state, { diff: 'regular' }, data.state); G.arms.load(data.arms, data.weapons.owned); Object.assign(G.weapons.mag, data.weapons.mag); Object.assign(G.weapons.reserve, data.weapons.reserve); G.weapons.equip(data.weapons.cur); G.objectives.load?.(data.objectives); G.story.load?.(data.story); G.towns.load?.(data.towns); G.finale.load?.(data.finale); G.palace.load(data.palace); G.rebuild.load?.(data.lost); G.plans.load(data.plans); G.drones.load(data.drones); G.night.load(data.night); G.vehicles.load(data.vehicles); G.command.load(data.command); G.arty.load(data.arty); G.freight.load(data.freight); G.rails.load(data.rails); } catch (e) { console.error('[load]', e); resetAll(); }
    setMode('infil'); G.input.lock();
    G.director.infil(() => { setMode('play'); if (!data) G.save.write(); G.bus.emit('phase', { phase: G.state.phase }); if (!G.input.locked) G.input.lock(); });
  };
  G.pause = () => { if (G.net.online && G.state.mode === 'play') { G.input.clear(); G.input.unlock(); G.ui.open?.('pause'); return; } if (G.state.mode === 'play') { setMode('paused'); G.input.clear(); G.input.unlock(); G.ui.open?.('pause'); } };
  G.resume = () => { G.app.fill(); if (G.net.online && G.view === 'fps') G.input.lock(); if (G.state.mode === 'paused') { setMode('play'); if (G.view === 'fps') G.input.lock(); } };
  G.toMenu = () => { G.input.unlock(); G.net.leave(); resetAll(); setMode('menu'); G.attract.start?.(); };
  G.gameOver = () => { if (G.state.mode !== 'play') return; if (!G.net.online) G.director.slowmo(.2, 2.5); let best = 0; try { best = +localStorage.getItem('overburden.best') || 0; if (G.state.score > best) localStorage.setItem('overburden.best', G.state.score); } catch { /* fine */ } G.state.best = Math.max(best, G.state.score); if (G.auth && cfg.DIFFS[G.state.diff]?.final) G.save.clear(); setTimeout(() => { setMode('over'); G.input.unlock(); G.ui.open?.('over'); }, testing ? 0 : 2200); };
  // He has resigned. A few seconds to look at it, then the result. The run is saved as won, so carrying on is always possible.
  G.victory = stats => {
    if (G.state.mode !== 'play') return; G.state.result = stats; if (!G.net.online) G.director.slowmo(.35, 2.2); let best = 0; try { best = +localStorage.getItem('overburden.best') || 0; if (G.state.score > best) localStorage.setItem('overburden.best', G.state.score); } catch { /* fine */ } G.state.best = Math.max(best, G.state.score);
    setTimeout(() => { if (G.state.mode !== 'play') return; G.palace.view ? G.director.orbit(G.palace.view, 30) : G.director.orbit(G.finale.root.position, G.finale.height); setMode('over'); G.input.unlock(); G.ui.open?.('victory'); }, testing ? 0 : 7000);
  };
  G.stayOn = () => { if (G.state.mode !== 'over') return; G.director.orbit(null); if (G.auth) G.enemies.clear(); G.enemies.truce?.(false); G.state.result = null; setMode('play'); G.input.lock(); };
  G.bus.on('win', ({ stats }) => G.victory(stats));
  G.bus.on('core:die', G.gameOver);

  G.net.hook();

  const resize = () => { const w = innerWidth, h = G.app.height(); G.camera.aspect = G.vmCamera.aspect = w / h; G.camera.updateProjectionMatrix(); G.vmCamera.updateProjectionMatrix(); G.post.resize(w, h); };
  addEventListener('resize', resize); G.post.setQuality(G.settings.quality); resize();

  const I = G.input;
  // One system that throws must not take the rest of the frame with it: the fault goes in the console, everything else carries on.
  const FIRST = ['player', 'weapons', 'build', 'packs', 'factory', 'turrets', 'waves', 'enemies', 'combat', 'supply', 'arms', 'streaks', 'research', 'objectives', 'story', 'finale', 'rebuild', 'plans', 'drones', 'ledger', 'night', 'defences', 'radio', 'command', 'orders', 'freight', 'rails', 'land', 'convoys', 'air', 'arty', 'vehicles', 'attract', 'world', 'factoryview', 'avatars', 'towns', 'stairs', 'folk', 'palace', 'billboards', 'fx'], faults = G.faults = new Map();
  const each = (id, fn, a, b) => { const m = G[id]; if (!m?.[fn]) return; try { m[fn](a, b); } catch (e) { const n = (faults.get(id) ?? 0) + 1; faults.set(id, n); if (n < 4 || n % 1000 === 0) console.error(`[${id}] ${fn} (${n})`, e?.stack ?? e); } };
  G.sim = dt => { // one simulation step of scaled time
    const t = G.time, play = G.state.mode === 'play', live = play || G.state.mode === 'menu' || G.state.mode === 'infil' || G.state.mode === 'over'; t.dt = dt; if (live) t.now += dt; if (play) G.state.time += dt;
    if (play && !G.ui.blocking) { if (I.pressed('Tab')) G.director.setView(G.view === 'fps' ? 'tactical' : 'fps'); if (I.pressed('KeyN')) G.waves.callEarly(); }
    if (live) {
      each('rails', 'carry', dt); for (const id of FIRST) if (id !== 'waves' || play && G.auth) each(id, 'update', dt);
    }
  };
  G.frame = (real, draw = true) => {
    G.time.real = real; G.ui.pad?.poll(real); each('net', 'update', real); G.sim(Math.min(.05, real) * G.time.scale); each('director', 'update', G.time.dt, real); each('audio', 'update', real); each('voice', 'update', real); each('ui', 'update', real);
    if (draw) { G.renderer.info.reset(); G.post.render(real); } I.endFrame();
  };
  progress(1, 'ready'); setMode('menu'); G.attract.start?.();
  if (testing) { G.ready = true; return; }
  let last = performance.now(); const loop = now => { requestAnimationFrame(loop); const real = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now; G.frame(real); }; requestAnimationFrame(loop); G.ready = true; // a frame's timestamp can lie before the moment we got here
  // A hidden tab gets no animation frames. When hosting, a worker timer keeps the match alive for everyone else.
  let tick = null; document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.net.role === 'host' && G.state.mode === 'play') { try { tick = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)']))); let t = performance.now(); tick.onmessage = () => { const n = performance.now(); G.frame(Math.max(0, Math.min(.1, (n - t) / 1000)), false); t = n; last = n; }; } catch { /* the match freezes until the tab returns */ } }
    else { tick?.terminate(); tick = null; }
  });
  dispatchEvent(new Event('ready'));
}
boot().catch(e => { console.error(e); dispatchEvent(new CustomEvent('bootfail', { detail: e })); });
