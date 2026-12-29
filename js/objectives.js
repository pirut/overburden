// Guided first ten minutes, then rotating long-term goals.
// Each step is a plain question about the world ("is there a drill on iron?"), asked twice a second for every step that
// is still open. So nothing blocks: do things in any order and the steps you have already done tick themselves off.
//
//   G.objectives.current   {id, text, hint, progress, goal, marker?} or null, updated in place, safe to read every frame
//   G.objectives.list      [{id, text, done}] for a checklist
//   skip()                 give up on the current step            skipAll()   leave the tutorial, go to long-term goals
//   serialize() / load(d)
// Event: objective {id, text, done, state, quiet}. text is '' when a step ticked itself off behind the current one.
// Co-op: the host decides. Each `objective` event carries `state`; re-emitted on a client with net:true it is loaded
// as is. Until the first one arrives, a client works its own steps out from the replicated factory.
import * as THREE from 'three';
import { padName } from './ui-kit.js';

export function createObjectives(G) {
  const mark = new THREE.Vector3(), current = { id: '', text: '', hint: '', progress: 0, goal: 1, marker: null };
  let i = 0, seen = {}, razed = {}, skipped = {}, count = {}, long = null, longDone = {}, t = 0, spot = null, cleared = 0, synced = false, touched = false, over = null;

  // ---- looking at the world ------------------------------------------------------------------------------------------
  const F = () => G.factory, of = type => F().byType?.(type) ?? [], some = (type, fn = () => true) => { for (const e of of(type)) if (fn(e)) return e; return null; };
  const n = item => count[item] ?? 0, stock = item => G.packs.me.count(item) + of('lab').reduce((a, e) => a + (e.inv?.[item] ?? 0), 0), holds = item => (G.players?.list ?? []).some(p => (G.auth !== false || p.local) && G.packs.of(p.id).count(item) > 0), queued = item => G.packs.me.queue.some(q => q.recipe === item);
  const stored = item => { let a = 0; for (const t of ['chest', 'warehouse']) for (const e of of(t)) a += e.inv?.[item] ?? 0; return a; }; // in every crate together
  const oreOf = e => e.ore ?? (() => { for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) { const o = G.world.oreAt(e.gx + x, e.gz + z); if (o) return o.item; } return null; })();
  const drillOn = item => some('drill', e => oreOf(e) === item);
  const powered = e => (e.sat ?? 0) > .05;
  // nearest patch to the core
  const patch = item => { let best = null, bd = 1e9; for (const p of G.world.patches ?? []) if (p.item === item) { const d = Math.hypot(p.x, p.z); if (d < bd) { bd = d; best = p; } } return best; };
  const near = (x, z, r) => { for (const p of G.players?.list ?? [G.player]) if (p?.alive && Math.hypot(p.pos.x - x, p.pos.z - z) < r) return true; return false; };
  const building = () => { if (G.build?.active) return true; for (const p of G.players?.list ?? []) if (p.building) return true; return false; };
  const press = k => building() ? `Press ${k}` : `Press B, then ${k}`; // number keys pick buildings only while build mode is open
  const at = (e, y = 1) => { if (!e) return null; const x = e.cx ?? e.x, z = e.cz ?? e.z; return mark.set(x, (G.world.heightAt?.(x, z) || 0) + y, z); }, core = () => at(F().core, 2.4);
  const gateSide = () => { // ground between the core and the gate the next assault uses
    const nx = G.waves?.next, name = nx?.gates?.[0] ?? nx?.gate, g = (G.world.gates ?? []).find(q => q.name === name) ?? G.world.gates?.[0]; if (!g) return core();
    const l = Math.hypot(g.x, g.z) || 1; return mark.set(g.x / l * 11, .6, g.z / l * 11);
  };
  const gateName = () => { const nx = G.waves?.next; return (nx?.gates?.[0] ?? nx?.gate ?? '').toString(); };
  const secs = () => Math.max(0, Math.ceil(G.state.timer ?? 0)), clock = s => `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`;
  // Assaults survived. Read from the game state too, because a save is written before this file hears wave:clear.
  const held = () => Math.max(cleared, (G.state.wave | 0) - (G.state.phase === 'assault' ? 1 : 0));
  // Camps still standing, the easiest and closest to home first. Outposts are in every seed, but never in the same place.
  const standing = () => (G.world.camps ?? []).filter(c => !razed[c.id] && !c.cleared), raids = () => Math.max(Object.keys(razed).length, G.state.camps | 0);
  const camp = () => { let best = null, bd = 1e9; for (const c of standing()) { const d = Math.hypot(c.x, c.z) + (c.level ?? 1) * 40; if (d < bd) { bd = d; best = c; } } return best; };
  const techName = id => G.cfg.TECH[id]?.name ?? id;
  const iron = () => patch('iron_ore'), copper = () => patch('copper_ore'), coal = () => patch('coal');
  const furnaceWith = plate => some('furnace', e => e.recipe === plate || (e.inv?.[plate.replace('plate', 'ore')] ?? 0) > 0 || (e.out?.[plate] ?? 0) > 0);
  const making = r => some('assembler', e => e.recipe === r);
  const supplyKw = () => F().power?.supply ?? 0;

  // ---- the first ten minutes -----------------------------------------------------------------------------------------
  // done() may be true at any time; hint() can look at what is wrong and say so.
  const parts = id => G.arms.lacks(id).map(([k, n]) => `${n} more ${G.cfg.ITEMS[k].name.toLowerCase()}`).join(' and '), gunHint = id => { const s = G.arms.state(id), w = G.cfg.WEAPONS[id].name; return s === 'ready' ? `${w} is ready. Collect it at the core.` : s === 'making' || s === 'queued' ? 'It is being made. Give it a moment.' : parts(id) ? `${w} still needs ${parts(id)}.` : ''; };
  const better = () => G.arms.ladder.filter(id => id !== 'sidekick'), open = () => better().find(id => G.arms.unlocked(id));
  const STEPS = [
    { id: 'pistol', text: 'Build a pistol', hint: () => gunHint('sidekick') || 'Press I and open Guns. You are carrying the parts for the M9 Sidekick.', done: () => G.weapons.owned.includes('sidekick') },
    { id: 'craft', text: 'Craft a mining drill', hint: () => queued('drill') ? 'It is being made. Give it a moment.' : 'Press I. Under Craft, open Production and click the mining drill. You carry the parts.', done: () => some('drill') || holds('drill') },
    { id: 'walk', text: 'Walk to the iron ore', hint: () => 'Move with W A S D and look with the mouse. Hold Shift to sprint.',
      done: () => { const p = iron(); return !p || near(p.x, p.z, (p.r ?? 5) + 5) || drillOn('iron_ore'); }, marker: () => at(iron(), .6) },
    { id: 'build', text: 'Open build mode', hint: () => 'Press B.', done: () => building() || touched, marker: () => at(iron(), .6) },
    { id: 'drill', text: 'Put the drill on the iron ore', hint: () => `${press(3)} to pick the drill, R to turn it, and click to place it. The ore comes out of its front.`, done: () => drillOn('iron_ore'), marker: () => at(iron(), .6) },
    { id: 'power', text: 'Run power to the drill', hint: () => holds('pole') || some('pole') ? `${press(7)} for poles. Start next to the core and place one every 10 tiles or so, until the last is within 5 of the drill.` : 'Craft a few power poles first. With one in your hand, F makes more.',
      done: () => some('drill', e => oreOf(e) === 'iron_ore' && powered(e)), marker: () => at(drillOn('iron_ore') ?? iron(), 1.6) },
    { id: 'furnace', text: 'Smelt the ore into plates', hint: () => some('furnace') ? some('furnace', powered) ? 'It needs iron ore. Run a conveyor from the front of the drill into the furnace, or carry some over by hand.' : 'The furnace has no power. Put a pole within 5 tiles of it.' : holds('furnace') ? `${press(4)} for the furnace. Put it a few tiles from the drill and run a conveyor from the front of the drill into it.` : 'Craft an arc furnace and a handful of conveyors.',
      done: () => n('made:iron_plate') > 0, marker: () => at(some('furnace') ?? drillOn('iron_ore') ?? iron(), 1.6) },
    { id: 'crate', text: 'Catch the plates in a crate', hint: () => some('chest') ? 'It has to stand right at the front of the furnace, or at the end of a conveyor that starts there.' : 'Craft a crate, from Logistics, and put it right at the front of the furnace.', done: () => stored('iron_plate') > 0 || n('iron_plate') > 0, marker: () => at(some('furnace') ?? iron(), 1.6) },
    { id: 'plates', text: 'Collect iron plates', goal: 20, hint: () => 'Press E on the crate and click the plates to take them, or hold E to take everything. This is what you build with.', progress: () => n('iron_plate'), done: () => n('iron_plate') >= 20, marker: () => at(some('chest', e => e.inv.iron_plate > 0) ?? some('chest'), 1.2) },
    { id: 'copper', text: 'Set up a copper line the same way', goal: 10, hint: () => 'Drill, conveyor, furnace, crate. Ammo and circuits both need copper plates.', progress: () => Math.max(n('copper_plate'), stored('copper_plate')), done: () => Math.max(n('copper_plate'), stored('copper_plate')) >= 10, marker: () => at(some('furnace', e => e.recipe === 'copper_plate') ?? drillOn('copper_ore') ?? copper(), 1.4) },
    { id: 'assembler', text: 'Set up an assembler for rifle rounds', hint: () => some('assembler') ? 'Press E on the assembler, open Ammo and pick rifle rounds.' : holds('assembler') ? `${press(5)} and put it within 5 tiles of a pole.` : 'Craft an assembler. The gears and circuits are made on the way if you carry the plates.', done: () => making('rounds'), marker: () => at(some('assembler'), 2) },
    { id: 'rounds', text: 'Make rifle rounds', goal: 5, progress: () => n('made:rounds'), hint: () => { const a = making('rounds'); return a && !powered(a) ? 'The assembler has no power. Put a pole within 5 tiles of it.' : 'Press E on the assembler and put in iron and copper plates. Then take the rounds out.'; }, done: () => n('made:rounds') >= 5, marker: () => at(making('rounds') ?? some('assembler'), 2) },
    { id: 'turret', text: 'Place an autogun and load it', hint: () => some('turret') ? 'Press E on the autogun to load the rounds you carry. A conveyor or a loader arm keeps it full.' : holds('turret') ? `${press(9)}. Put it between the core and ${gateName() ? `the ${gateName().toLowerCase()}, where they will come from` : 'the nearest road in'}.` : 'Craft an autogun, from Turrets.', done: () => some('turret', e => e.ammo > 0), marker: () => at(some('turret'), 1.8) ?? gateSide() },
    { id: 'wave1', text: 'Survive the first assault', hint: () => G.state.phase === 'assault' ? 'Stay behind cover, aim with the right mouse button and go for the head. G throws a grenade.' : `It starts in ${clock(secs())}. Press N to call it early for a bonus.`, done: () => held() >= 1, marker: () => G.state.phase === 'assault' ? core() : null },
    { id: 'arm', text: 'Let a loader arm do the carrying', hint: () => some('inserter') ? 'It takes from the tile behind it and drops on the tile in front. Put it between a crate and a machine, pointing at the machine.' : `Craft two loader arms. One brings plates from a crate to the assembler, the other puts the rounds in a crate.`, done: () => some('inserter', e => e.src && e.dst && (e.src.type === 'chest' || e.src.type === 'warehouse' || e.dst.type === 'chest' || e.dst.type === 'warehouse' || e.src.isBelt)), marker: () => at(some('assembler'), 2) },
    { id: 'generator', text: 'Add a coal generator', hint: () => some('generator') ? 'It needs coal and a pole within 5 tiles. Belt coal in, or load some by hand with E.' : `Craft one, then ${press(6).toLowerCase()}. The core only supplies 140 kW, and machines slow down when you ask for more.`, done: () => some('generator', e => e.active) || supplyKw() > 150, marker: () => at(some('generator') ?? coal(), 1.4) },
    { id: 'red', text: 'Make field data', goal: 6, progress: () => n('made:sci_red'), hint: () => 'It takes a gear and a copper plate. Craft it by hand to start with, and set up an assembler for the rest.', done: () => n('made:sci_red') >= 6 || G.research?.done?.size > 0, marker: () => at(making('sci_red'), 2) },
    { id: 'lab', text: 'Build a field lab', hint: () => 'Craft one, then turn the wheel in build mode until it comes up. Press E on it to put the field data in, or belt it in.', done: () => some('lab') || G.research?.done?.size > 0 },
    { id: 'research', text: 'Finish your first research project', goal: 100, progress: () => G.research?.active ? G.research.frac(G.research.active) * 100 : 0, done: () => G.research?.done?.size > 0,
      hint: () => !G.research?.active ? 'Press T and pick a project. The Wasp 9 is your first automatic.' : some('lab', e => !powered(e)) ? 'The lab has no power. Put a pole within 5 tiles of it.' : `${techName(G.research.active)} needs data in the lab.`, marker: () => at(some('lab'), 2) },
    { id: 'gun', text: 'Build a better gun', hint: () => { const g = better().find(id => ['ready', 'making', 'queued'].includes(G.arms.state(id))) ?? open(); return !g ? 'Press T and research the Wasp 9, a submachine gun, or the Brute 12, a shotgun.' : gunHint(g) || `Press I. Under Guns, build the ${G.cfg.WEAPONS[g].name}.`; }, done: () => better().some(id => G.weapons.owned.includes(id)) },
    { id: 'camp', text: 'Find and clear an enemy camp', hint: () => { const c = camp(); return c && near(c.x, c.z, (c.r ?? 15) + 25) ? 'Take out everyone in it. The supplies are yours after that.' : 'Follow the marker down the road. Take enough ammunition. Clearing a camp pays in plates and data, and its men stay out of the next assault.'; },
      done: () => raids() > 0 || !(G.world.camps?.length), marker: () => at(camp(), 1.5) },
  ];

  // The same steps on a touch screen, where there are buttons instead of keys. Anything not listed reads the same.
  const TOUCH = {
    pistol: 'Tap Backpack and open Guns. You are carrying the parts for the M9 Sidekick.', craft: 'Tap Backpack. Under Craft, open Production, tap the mining drill and make one. You carry the parts.',
    walk: 'Drag on the left side to move and on the right side to look.', build: 'Tap Build.', drill: 'Pick the mining drill from the bar and tap Place while you look at the ore. The ore comes out of its front.',
    power: 'Craft a few power poles and pick them from the bar. Start next to the core and place one every 10 tiles or so, until the last is within 5 of the drill. Make gives you more.',
    furnace: 'Craft an arc furnace and some conveyors. Run a conveyor from the front of the drill into the furnace. It needs a pole nearby as well.', crate: 'Craft a crate, from Logistics, and put it right at the front of the furnace.', plates: 'Tap the button at the crate and tap the plates to take them. This is what you build with.', copper: 'Drill, conveyor, furnace, crate. Ammo and circuits both need copper plates.',
    assembler: 'Craft an assembler and put it within 5 tiles of a pole. Then tap its button, open Ammo and pick rifle rounds.', rounds: 'Tap the button at the assembler and put in iron and copper plates. Then take the rounds out.',
    turret: 'Craft an autogun, from Turrets. Put it between the core and the nearest road in, then tap its button to load the rounds you carry.', arm: 'Craft two loader arms. One brings plates from a crate to the assembler, the other puts the rounds in a crate.', generator: 'Craft one. It needs coal and a pole within 5 tiles. Belt coal in, or load some by hand at its button.', lab: 'Craft one and pick it from the bar. Tap its button to put the field data in, or belt it in.', gun: '',
  };

  // And with a controller. words() swaps the button names for the ones on the controller in hand.
  const B = id => padName(id), PAD = {
    pistol: () => `Open the factory view with D-pad up, then click the right stick for your backpack. Under Guns, build the M9 Sidekick.`, craft: () => `In the factory view, click the right stick for your backpack. Under Craft, open Production and make a mining drill.`,
    walk: () => 'The left stick moves and the right stick looks. Click the left stick to run.', build: () => `Press D-pad up for the factory view, or ${B('lb')} to build where you stand.`, drill: () => `In the factory view, ${B('rb')} steps along the bar to the mining drill. Move it over the ore, ${B('rt')} turns it, ${B('a')} places it. The ore comes out of its front.`,
    power: () => `Craft a few power poles and pick them with ${B('rb')}. Start next to the core and place one every 10 tiles or so, until the last is within 5 of the drill.`, furnace: () => 'Craft an arc furnace and some conveyors. Run a conveyor from the front of the drill into the furnace. It needs a pole nearby as well.', crate: () => 'Craft a crate, from Logistics, and put it right at the front of the furnace.', plates: () => `Hold ${B('x')} at the crate and pick the plates to take them. This is what you build with.`, copper: () => 'Drill, conveyor, furnace, crate. Ammo and circuits both need copper plates.',
    assembler: () => `Craft an assembler and put it within 5 tiles of a pole. Then hold ${B('x')} at it, open Ammo and pick rifle rounds.`, rounds: () => `Hold ${B('x')} at the assembler and put in iron and copper plates. Then take the rounds out.`, turret: () => `Craft an autogun, from Turrets. Put it between the core and the nearest road in, then hold ${B('x')} at it to load the rounds you carry.`, arm: () => TOUCH.arm, generator: () => `Craft one. It needs coal and a pole within 5 tiles. Belt coal in, or load some by hand with ${B('x')}.`, lab: () => `Craft one and pick it from the bar in the factory view. Hold ${B('x')} at it to put the field data in, or belt it in.`, wave1: () => G.state.phase === 'assault' ? `Stay behind cover, aim with ${B('lt')} and go for the head. ${B('rb')} throws a grenade.` : `It starts in ${clock(secs())}. Hold ${B('view')} to call it early for a bonus.`,
  };
  // ---- after that: whichever long-term goal is open ----------------------------------------------------------------------
  const made = (item, k = 'made') => F().rates?.[item]?.[k] ?? 0;
  const wave = w => ({ id: `wave${w}`, text: `Survive assault ${w}`, goal: w, progress: held, hint: () => w % G.cfg.WAVES.bossEvery === 0 ? 'They are bringing a Dredge. Shoot its vents when they glow.' : 'Every camp that can hear the factory sends men. Clear some, or stop the trucks that make them bigger.', done: () => held() >= w });
  const total = () => G.world.camps?.length ?? 0;
  const T = G.cfg.TECH, R = () => G.research, Z = () => G.finale, FN = G.cfg.FINALE, grip = () => G.story?.regime?.stability ?? 100, his = () => (G.story?.regime?.short ?? 'Vant').replace(/^The /, 'the ');
  // One project on the marked road to the transmitter.
  const study = id => ({ id: `t_${id}`, text: id === 'broadcast' ? 'Research the transmitter' : `Research ${T[id].name.toLowerCase()}`, goal: 100, progress: () => R().frac(id) * 100, done: () => R().done.has(id), marker: () => null, hint: () => {
    const a = R().active; if (a !== id && !R().queue?.includes(id)) return 'Press T. It is on the marked road to the transmitter.'; if (a !== id) return `After ${techName(a)}.`; const q = R().need(id).find(k => k.have < k.n && !(stock(k.item) >= 1)); return q?.item === 'intel' ? 'It needs intel. Clear a camp: it cannot be made.' : q ? `The lab is waiting for ${G.cfg.ITEMS[q.item].name.toLowerCase()}.` : T[id].short + '.'; } });
  const BARS = Object.keys(G.cfg.BUILDINGS).filter(k => G.cfg.BUILDINGS[k].barrier), bars = () => BARS.reduce((a, k) => a + (F().byType?.(k)?.length ?? 0), 0);
  const far = item => { let best = null, bd = 1e9; for (const p of G.world.patchesNear?.(0, 0, 1500) ?? G.world.patches ?? []) if (p.item === item) { const d = Math.hypot(p.x, p.z); if (d < bd) { bd = d; best = p; } } return best; };
  const road = t => Object.keys(T).filter(k => T[k].path && T[k].tier === t).map(study);
  // One export order. The hint names the thing that is furthest behind.
  const ship = i => { const o = G.cfg.ORDERS[i]; return { id: `ship${i}`, text: `Ship order ${i + 1}: ${o.name}`, goal: 100, progress: () => G.orders.n > i ? 100 : G.orders.n < i ? 0 : G.orders.frac * 100, done: () => G.orders.n > i, marker: () => at(some('terminal'), 4), hint: () => { if (!some('terminal')) return 'Build an export terminal.'; let k = null, w = 2; for (const q in o.need) { const f = (G.orders.got[q] ?? 0) / o.need[q]; if (f < w) { w = f; k = q; } } const r = G.cfg.RECIPES[k], name = G.cfg.ITEMS[k].name.toLowerCase(); return !R().recipe(k) ? `Research ${T[r.tech].name.toLowerCase()} to make the ${name}.` : `${Math.floor((G.orders.got[k] ?? 0))} of ${o.need[k]}, ${name}. Press O for the whole list.`; } }; };
  const LONG = [
    { id: 'walls', text: 'Put up some walls', goal: 12, progress: bars, hint: () => `Craft some, from Walls. ${building() ? 'Turn' : 'Press B, then turn'} the wheel to Walls. They walk round to any gap or gate, so leave one where your autogun can see it.`, done: () => bars() >= 12 || held() >= 6, marker: core },
    wave(3), ...road(1),
    { id: 'terminal', text: 'Build an export terminal', hint: () => 'It is with the production buildings. Craft it, then belt goods in on any side. Everything you ship loosens his grip.', done: () => !!some('terminal') || G.orders.n > 0, marker: core }, ship(0),
    { id: 'green', text: 'Make supply data', goal: 10, progress: () => n('made:sci_green'), hint: () => 'It takes concrete, wire and gears. Put stone through a furnace for the concrete.', done: () => n('made:sci_green') >= 10 || R().done.has('motors'), marker: () => at(making('sci_green'), 2) ?? at(patch('stone'), .6) }, ...road(2), ship(1), ...road(3),
    { id: 'oil', text: 'Strike oil', hint: () => { const p = far('crude'); return p ? `The nearest seep is ${Math.round(Math.hypot(p.x, p.z) / 10) * 10} m out. Build a pump on it, power it, and send the crude home by truck or by rail.` : 'Find a black pool on the map. The research project Prospectors shows where they are.'; }, done: () => !!some('pump', e => e.active) || n('made:plastic') > 0, marker: () => at(far('crude'), .6) },
    { id: 'plastic', text: 'Refine some plastic', goal: 50, progress: () => n('made:plastic'), hint: () => 'A refinery turns crude into plastic or fuel. Press E on it to choose.', done: () => n('made:plastic') >= 50 || R().done.has('electrolysis'), marker: () => at(some('refinery'), 3) },
    { id: 'blue', text: 'Make combat data', goal: 10, progress: () => n('made:sci_blue'), hint: () => 'It takes motors and circuits, among other things. The recipe screen lists it.', done: () => n('made:sci_blue') >= 10 || R().done.has('halls'), marker: () => at(making('sci_blue'), 2) }, ...road(4),
    { id: 'train', text: 'Run a train between two bases', hint: () => { const L = G.rails?.stations?.() ?? []; return L.length < 2 ? 'Build a rail station at home and another where the ore or the oil is.' : !L.some(e => e.to != null) ? 'Press E on the station that has something to send, and pick where its train goes.' : !L.some(e => G.rails.routeOf(e) && !G.rails.routeOf(e).why) ? 'Join the two with Railway track, from the build menu. Bridges and tunnels look after themselves.' : 'Press E on the station and buy the train.'; }, done: () => (G.rails?.trains ?? []).some(t => t.st !== 'load' && t.st !== 'dead'), marker: () => at(some('station'), 3) },
    ship(2), ...road(5),
    { id: 'red', text: 'Find bauxite and dig it', hint: () => { const p = far('bauxite'); return p ? `Red ground, ${Math.round(Math.hypot(p.x, p.z) / 10) * 10} m out. That is a job for a train.` : 'It is red, and a long way out. Seismic survey puts it on the map.'; }, done: () => !!drillOn('bauxite') || n('made:aluminium') > 0, marker: () => at(far('bauxite'), .6) },
    ship(3), ...road(6), ...road(7), ship(4), ...road(8), ship(5), ...road(9), ...road(10),
    { id: 'mast', text: 'Place the transmitter', hint: () => `${building() ? '' : 'Press B, then turn'}${building() ? 'Turn' : ''} the wheel to the end of the bar. It has to stand within ${G.cfg.BUILDINGS.transmitter.reach} m of the core.`, done: () => !!Z()?.ent, marker: core },
    { id: 'parts', text: 'Supply the transmitter', goal: 100, progress: () => (Z().stage + Z().done) / FN.stages.length * 100, hint: () => Z().lacks ? `Waiting for ${G.cfg.ITEMS[Z().lacks].name.toLowerCase()}. Belt it in, or carry it over.` : Z().stage < FN.stages.length ? `${FN.stages[Z().stage].name}: ${Z().parts.map(p => `${p.have} of ${p.n} ${G.cfg.ITEMS[p.item].name.toLowerCase()}`).join(', ')}.` : '', done: () => Z()?.stage >= FN.stages.length && !!Z().ent, marker: () => at(Z().ent, 4) },
    { id: 'grip', get text() { return `Get ${his()} down to ${FN.floor}%`; }, hint: () => `He is at ${Math.ceil(grip())}%. Hold assaults and clear camps. You can go on the air sooner, but the last stand gets longer.`, done: () => grip() <= FN.floor, marker: () => at(camp(), 1.5) },
    { id: 'guard', text: 'Beat the Presidential Guard', hint: () => G.waves.next?.set === 'guard' ? 'They come next, on every road, with a Dredge. Get the walls up and fill the autoguns.' : 'They come once the last export order has shipped, or when the transmitter starts going up.', done: () => G.waves.beaten('guard'), marker: core },
    { id: 'watts', get text() { return 'Power the transmitter'; }, goal: G.cfg.BUILDINGS.transmitter.power, progress: () => Math.max(0, Z().spare), hint: () => !Z().ent?.net ? 'Put a power pole within 5 tiles of it.' : 'Add turbines until this much is spare. It takes a power station.', done: () => Z().on || Z().spare >= G.cfg.BUILDINGS.transmitter.power * .97, marker: () => at(Z().ent, 4) },
    { id: 'air', text: 'Go on the air', hint: () => Z().why() || 'Fill up on ammunition, then press E at the transmitter. There is no pausing the last assault.', done: () => false, marker: () => at(Z().ent, 2) },
  ];
  const AGAIN = ['parts', 'grip', 'guard', 'watts', 'air', 'mast']; // to do over with every new government
  const HOLD = { id: 'hold', text: 'Protect the transmitter', hint: () => Z().weak ? 'It is short of power, so the broadcast is slow. Repair the generators.' : `${Math.ceil(grip())}% left. Hold E on it to repair it. If it falls, you have to build it again.`, marker: () => at(Z().ent, 4), done: () => false };
  const PAL = { id: 'palace', get text() { return G.palace.text; }, hint: () => G.palace.hint, marker: () => { const g = G.palace.goal; return g ? mark.set(g.x, g.y, g.z) : null; }, done: () => false };
  const endless = () => wave(Math.max(20, (Math.floor(held() / 5) + 1) * 5));
  // While attackers are at the door the lesson waits.
  const DEFEND = { id: 'defend', text: 'Defend the embassy', hint: () => 'Use your walls as cover. Stop anyone who gets to your buildings first.', marker: core, done: () => false };

  // Things that can't wait for their turn: an assault with no gun standing, or one already at the door.
  const GUN = STEPS.find(s => s.id === 'turret');
  function urgent() {
    if (Z()?.on) return HOLD; if (G.palace?.active) return G.state.phase === 'assault' && !G.palace.here && G.player.alive && Math.hypot(G.player.pos.x - (G.factory.core?.cx ?? 0), G.player.pos.z - (G.factory.core?.cz ?? 0)) < 150 ? DEFEND : PAL; if (i >= STEPS.length) return null; const id = STEPS[i].id, S = G.state; if (S.phase === 'assault') return id === 'wave1' ? null : DEFEND;
    return id !== 'turret' && !seen.turret && !skipped.turret && held() === 0 && S.timer > 0 && S.timer < 80 ? GUN : null;
  }

  // ---- running it ------------------------------------------------------------------------------------------------------
  const step = () => i < STEPS.length ? STEPS[i] : long;
  const str = v => typeof v === 'function' ? v() : v ?? '';
  const shown = () => over ?? step();
  function emit(s, done, quiet) { G.bus.emit('objective', { id: s.id, text: quiet ? '' : s.text, done, quiet: !!quiet, state: O.serialize() }); }
  function nextLong() { long = LONG.find(g => !longDone[g.id] && !g.done()) ?? endless(); } // the road to a win, one thing at a time
  function advance(quiet) { // the current step is over: tick it, then run past everything already done
    const was = step(); if (i < STEPS.length) { seen[was.id] = true; i++; while (i < STEPS.length && (seen[STEPS[i].id] || skipped[STEPS[i].id])) i++; } else longDone[was.id] = true;
    if (i >= STEPS.length) nextLong(); over = urgent(); emit(was, true, quiet); fill(); emit(shown(), false);
  }
  function fill() {
    const s = shown(); if (!s) return; current.id = s.id; current.text = str(s.text); current.hint = (G.input?.device === 'touch' && TOUCH[s.id]) || (G.input?.device === 'pad' && PAD[s.id] && str(PAD[s.id])) || str(s.hint); current.goal = s.goal ?? 1;
    current.progress = s.goal ? Math.min(s.goal, Math.floor(s.progress?.() ?? 0)) : 0; const m = s.marker?.(); if (m) { spot ??= new THREE.Vector3(); spot.copy(m); current.marker = spot; } else current.marker = null;
  }
  function poll() {
    if (!synced) { for (let k = i; k < STEPS.length; k++) if (!seen[STEPS[k].id] && STEPS[k].done()) seen[STEPS[k].id] = true; }
    const s = step(); if (!synced && s && (i < STEPS.length ? seen[s.id] : s.done())) { advance(false); return; }
    const u = urgent(); if (u !== over) { const was = over; over = u; if (was === GUN && seen.turret) emit(GUN, true); fill(); emit(shown(), false); } else fill();
  }

  const O = {
    get current() { return G.state.mode === 'menu' || G.state.mode === 'boot' ? null : current; },
    get list() { return STEPS.map(s => ({ id: s.id, text: s.text, done: !!seen[s.id], skipped: !!skipped[s.id] })); },
    get tutorial() { return i < STEPS.length; },
    skip() { if (!G.auth) return; if (over === GUN) { skipped.turret = true; over = urgent(); fill(); emit(shown(), false); return; } const s = step(); if (i < STEPS.length) { skipped[s.id] = true; i++; while (i < STEPS.length && (seen[STEPS[i].id] || skipped[STEPS[i].id])) i++; if (i >= STEPS.length) nextLong(); } else { longDone[s.id] = true; nextLong(); } over = urgent(); fill(); emit(shown(), false); },
    skipAll() { if (!G.auth || i >= STEPS.length) return; for (; i < STEPS.length; i++) if (!seen[STEPS[i].id]) skipped[STEPS[i].id] = true; nextLong(); over = null; fill(); emit(step(), false); },
    serialize: () => ({ i, at: STEPS[i]?.id ?? '', seen: { ...seen }, skipped: { ...skipped }, count: { ...count }, cleared, touched, razed: { ...razed }, longDone: { ...longDone }, long: long?.id ?? null }),
    load(d) {
      O.reset(); if (!d) return; { const old = STEPS.filter(s => s.id !== 'pistol' && s.id !== 'gun'), id = { belt: 'furnace' }[d.at] ?? d.at ?? old[d.i | 0]?.id, k = STEPS.findIndex(s => s.id === id); i = k < 0 ? STEPS.length : k; } // saves from before a step was added count without it
      seen = { ...d.seen }; skipped = { ...d.skipped }; count = { ...d.count }; razed = { ...d.razed }; cleared = +d.cleared || 0; touched = !!d.touched; longDone = { ...d.longDone };
      if (i >= STEPS.length) { const w = /^wave(\d+)$/.exec(d.long ?? ''); long = LONG.find(g => g.id === d.long) ?? (w ? wave(+w[1]) : null); if (!long) nextLong(); } fill();
    },
    reset() { i = 0; seen = {}; skipped = {}; count = {}; razed = {}; long = null; longDone = {}; t = 0; cleared = 0; synced = false; touched = false; over = null; current.marker = null; fill(); },
    update(dt) { if (G.state.mode !== 'play') return; if ((t -= dt) > 0) return; t = .5; poll(); },
  };

  // ---- counting ---------------------------------------------------------------------------------------------------------
  const playing = () => G.state.mode === 'play', add = (k, v = 1) => { if (playing()) count[k] = (count[k] ?? 0) + v; };
  G.bus.on('pack:take', ({ item, n: k = 1 }) => add(item, k));
  G.bus.on('craft', ({ item }) => add('made:' + item));
  G.bus.on('build:toggle', ({ on }) => { if (on && playing()) touched = true; });
  G.bus.on('wave:clear', ({ wave: w }) => { if (playing()) cleared = Math.max(cleared, w ?? G.state.wave ?? 0); });
  G.bus.on('camp:supplied', ({ id, how }) => { if (how !== 'grow') delete razed[id]; });
  G.bus.on('camp:clear', ({ id }) => { if (playing()) razed[id ?? `c${Object.keys(razed).length}`] = true; });
  G.bus.on('enemy:kill', ({ enemy }) => { if (enemy?.type === 'dredge') add('dredge'); });
  G.bus.on('win', () => { for (const id of AGAIN) delete longDone[id]; long = null; over = null; if (i >= STEPS.length) nextLong(); });
  G.bus.on('mode', ({ mode, prev }) => { if (mode === 'play' && prev === 'infil') { if (i === 0 && STEPS[0].done()) { seen.pistol = true; i = 1; } fill(); G.bus.emit('objective', { id: current.id, text: current.text, done: false }); } });
  G.bus.on('objective', e => { if (e.net && !G.auth && e.state) { const c = count; O.load(e.state); for (const k in c) count[k] = Math.max(count[k] ?? 0, c[k]); synced = true; } });
  O.reset(); return O;
}
