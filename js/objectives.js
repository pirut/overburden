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

export function createObjectives(G) {
  const mark = new THREE.Vector3(), current = { id: '', text: '', hint: '', progress: 0, goal: 1, marker: null };
  let i = 0, seen = {}, razed = {}, skipped = {}, count = {}, long = null, longDone = {}, t = 0, spot = null, cleared = 0, synced = false, touched = false, over = null;

  // ---- looking at the world ------------------------------------------------------------------------------------------
  const F = () => G.factory, of = type => F().byType?.(type) ?? [], some = (type, fn = () => true) => { for (const e of of(type)) if (fn(e)) return e; return null; };
  const n = item => count[item] ?? 0, stock = item => F().stock?.[item] ?? 0;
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
  const STEPS = [
    { id: 'walk', text: 'Walk to the iron ore', hint: () => 'Move with W A S D and look with the mouse. Hold Shift to sprint.',
      done: () => { const p = iron(); return !p || near(p.x, p.z, (p.r ?? 5) + 5) || drillOn('iron_ore'); }, marker: () => at(iron(), .6) },
    { id: 'build', text: 'Open build mode', hint: () => 'Press B.', done: () => building() || touched, marker: () => at(iron(), .6) },
    { id: 'drill', text: 'Put a mining drill on the iron ore', hint: () => `${press(3)} to pick the drill, R to turn it, and click to place it. The ore comes out of its front.`, done: () => drillOn('iron_ore'), marker: () => at(iron(), .6) },
    { id: 'power', text: 'Run power to the drill', hint: () => `${press(7)} for poles. Start next to the core and place one every 10 tiles or so, until the last is within 5 of the drill.`,
      done: () => some('drill', e => oreOf(e) === 'iron_ore' && powered(e)), marker: () => at(drillOn('iron_ore') ?? iron(), 1.6) },
    { id: 'belt', text: 'Belt the ore to the core', hint: () => powered(drillOn('iron_ore') ?? {}) || !drillOn('iron_ore') ? `${press(1)} for the conveyor. Click at the front of the drill and drag toward the core.` : 'The drill has lost power. Check that its poles reach back to the core.',
      done: () => n('iron_ore') > 0 || n('iron_plate') > 0 || furnaceWith('iron_plate'), marker: core },
    { id: 'furnace', text: 'Smelt the ore into plates', hint: () => some('furnace') ? some('furnace', powered) ? 'The furnace needs iron ore. Point the conveyor into it.' : 'The furnace has no power. Put a pole within 5 tiles of it.' : `${press(4)} for the furnace and set it across the conveyor. Ore goes in from the belt and plates come out of its front.`,
      done: () => n('made:iron_plate') > 0 || n('iron_plate') > 0, marker: () => at(some('furnace') ?? drillOn('iron_ore') ?? iron(), 1.6) },
    { id: 'plates', text: 'Deliver iron plates to the core', goal: 20, hint: () => n('iron_plate') ? 'A second drill on the same belt doubles the flow.' : 'Run a conveyor from the front of the furnace into the core.', progress: () => n('iron_plate'), done: () => n('iron_plate') >= 20, marker: core },
    { id: 'copper', text: 'Set up a copper line the same way', goal: 10, hint: () => drillOn('copper_ore') ? 'Drill, conveyor, furnace, conveyor, core. Ten copper plates will do.' : 'Drills go on key 3. Ammo and circuits both need copper plates.', progress: () => n('copper_plate'), done: () => n('copper_plate') >= 10, marker: () => n('copper_plate') ? core() : at(some('furnace', e => e.recipe === 'copper_plate') ?? drillOn('copper_ore') ?? copper(), 1.4) },
    { id: 'assembler', text: 'Build an assembler for rifle rounds', hint: () => some('assembler') ? 'Aim at the assembler, press E and choose rifle rounds.' : `${press(5)} and place it with its front against the core, so what it makes goes straight into stock.`, done: () => making('rounds'), marker: () => at(some('assembler'), 2) ?? core() },
    { id: 'rounds', text: 'Make rifle rounds', goal: 5, progress: () => n('made:rounds'), hint: () => { const a = making('rounds'); return a && !powered(a) ? 'The assembler has no power. Put a pole within 5 tiles of it.' : `${press(2)} for a loader arm. Set it between the core and the assembler, pointing at the assembler, and it brings the plates over.`; }, done: () => n('made:rounds') >= 5 || n('rounds') >= 5, marker: () => at(making('rounds') ?? some('assembler'), 2) },
    { id: 'turret', text: 'Place an autogun and load it', hint: () => some('turret') ? 'Aim at the autogun and press E to load rounds by hand. A conveyor or a loader arm keeps it full.' : `${press(9)}. Put it between the core and ${gateName() ? `the ${gateName().toLowerCase()}, where they will come from` : 'the nearest road in'}.`, done: () => some('turret', e => e.ammo > 0), marker: () => at(some('turret'), 1.8) ?? gateSide() },
    { id: 'wave1', text: 'Survive the first assault', hint: () => G.state.phase === 'assault' ? 'Stay behind cover, aim with the right mouse button and go for the head. G throws a grenade.' : `It starts in ${clock(secs())}. Press N to call it early for a bonus.`, done: () => held() >= 1, marker: () => G.state.phase === 'assault' ? core() : null },
    { id: 'generator', text: 'Add a coal generator', hint: () => some('generator') ? 'It needs coal and a pole within 5 tiles. Belt coal in, or load some by hand with E.' : `${press(6)}. The core only supplies 140 kW, and machines slow down when you ask for more.`, done: () => some('generator', e => e.active) || supplyKw() > 150, marker: () => at(some('generator') ?? coal(), 1.4) },
    { id: 'red', text: 'Make field data', goal: 6, progress: () => n('made:sci_red'), hint: () => making('sci_red') ? 'It takes gears and copper plates. The fabricator (I) can make gears if you are short.' : 'Set an assembler to field data. It takes gears and copper plates.', done: () => n('made:sci_red') >= 6 || G.research?.done?.size > 0, marker: () => at(making('sci_red'), 2) ?? core() },
    { id: 'lab', text: 'Build a field lab', hint: () => 'It has no number key: in build mode, turn the mouse wheel until it comes up. A loader arm from the core keeps it supplied.', done: () => some('lab') || G.research?.done?.size > 0, marker: core },
    { id: 'research', text: 'Finish your first research project', goal: 100, progress: () => G.research?.active ? G.research.frac(G.research.active) * 100 : 0, done: () => G.research?.done?.size > 0,
      hint: () => !G.research?.active ? 'Press T and pick a project.' : some('lab', e => !powered(e)) ? 'The lab has no power. Put a pole within 5 tiles of it.' : `${techName(G.research.active)} needs data in the lab.`, marker: () => at(some('lab'), 2) },
    { id: 'camp', text: 'Find and clear an enemy camp', hint: () => { const c = camp(); return c && near(c.x, c.z, (c.r ?? 15) + 25) ? 'Take out everyone in it. The supplies are yours after that.' : 'Follow the marker down the road. Fill up on ammo at the core first. Clearing a camp pays in plates and data, and weakens the next assault.'; },
      done: () => raids() > 0 || !(G.world.camps?.length), marker: () => at(camp(), 1.5) },
  ];

  // The same steps on a touch screen, where there are buttons instead of keys. Anything not listed reads the same.
  const TOUCH = {
    walk: 'Drag on the left side to move and on the right side to look.', build: 'Tap Build.', drill: 'Pick the mining drill from the bar and tap the ore to place it. The ore comes out of its front.',
    power: 'Pick the power pole. Start next to the core and place one every 10 tiles or so, until the last is within 5 of the drill.', belt: 'Pick the conveyor. Start at the front of the drill and drag toward the core.',
    furnace: 'Pick the arc furnace and set it across the conveyor. Ore goes in from the belt and plates come out of its front.', copper: 'Drill, conveyor, furnace, conveyor, core. Ten copper plates will do.',
    assembler: 'Place an assembler with its front against the core, aim at it, tap Use and choose rifle rounds.', rounds: 'Set a loader arm between the core and the assembler, pointing at the assembler, and it brings the plates over.',
    turret: 'Put it between the core and the nearest road in, then aim at it and tap Use to load rounds.', generator: 'It needs coal and a pole within 5 tiles. Belt coal in, or load some by hand with Use.', lab: 'Pick it from the bar in build mode. A loader arm from the core keeps it supplied.',
  };

  // ---- after that: whichever long-term goal is open ----------------------------------------------------------------------
  const made = (item, k = 'made') => F().rates?.[item]?.[k] ?? 0;
  const wave = w => ({ id: `wave${w}`, text: `Survive assault ${w}`, goal: w, progress: held, hint: () => w % G.cfg.WAVES.bossEvery === 0 ? 'They are bringing a Dredge. Shoot its vents when they glow.' : 'The bigger your factory, the more they send. Clearing camps holds them back.', done: () => held() >= w });
  const tech = k => ({ id: `tech${k}`, text: `Finish ${k} research projects`, goal: k, progress: () => G.research?.done?.size ?? 0, hint: () => G.research?.active ? `${techName(G.research.active)} is in progress.` : 'Press T to pick the next one.', done: () => (G.research?.done?.size ?? 0) >= k });
  const camps = (id, k) => ({ id, get text() { return k() === total() ? 'Clear every enemy camp' : `Clear ${k()} enemy camps`; }, get goal() { return k(); }, progress: raids, hint: () => { const c = camp(); return c ? `The next one is ${Math.round(Math.hypot(c.x, c.z) / 10) * 10} m from the core.` : 'None left.'; }, done: () => raids() >= k(), marker: () => at(camp(), 1.5) });
  const total = () => G.world.camps?.length ?? 0;
  const LONG = [
    wave(5), camps('camps3', () => Math.min(3, total())),
    { id: 'blue', text: 'Make combat data', goal: 10, progress: () => n('made:sci_blue'), hint: () => 'It takes a circuit and a steel plate. Put iron plates through a second furnace to get steel.', done: () => n('made:sci_blue') >= 10, marker: () => at(making('sci_blue'), 2) },
    { id: 'rate', text: 'Make 100 iron plates a minute', goal: 100, progress: () => made('iron_plate'), hint: () => 'Add drills and furnaces. Watch the power readout as you go.', done: () => made('iron_plate') >= 100 },
    { id: 'dredge', text: 'Bring down a Dredge', hint: () => (G.enemies?.list ?? []).some(e => e.type === 'dredge') ? 'Its vents light up before it fires. That is where it hurts.' : `They bring the first one in assault ${G.cfg.WAVES.bossEvery}.`, done: () => n('dredge') > 0, marker: () => { for (const e of G.enemies?.list ?? []) if (e.type === 'dredge') return mark.copy(e.pos).setY(e.pos.y + 6); return null; } },
    tech(8), camps('campsAll', total), wave(15), tech(Object.keys(G.cfg.TECH).length),
  ];
  const endless = () => wave(Math.max(20, (Math.floor(held() / 5) + 1) * 5));
  // While attackers are at the door the lesson waits.
  const DEFEND = { id: 'defend', text: 'Defend the embassy', hint: () => 'Use your walls as cover. Stop anyone who gets to your buildings first.', marker: core, done: () => false };

  // Things that can't wait for their turn: an assault with no gun standing, or one already at the door.
  const GUN = STEPS.find(s => s.id === 'turret');
  function urgent() {
    if (i >= STEPS.length) return null; const id = STEPS[i].id, S = G.state; if (S.phase === 'assault') return id === 'wave1' ? null : DEFEND;
    return id !== 'turret' && !seen.turret && !skipped.turret && held() === 0 && S.timer > 0 && S.timer < 80 ? GUN : null;
  }

  // ---- running it ------------------------------------------------------------------------------------------------------
  const step = () => i < STEPS.length ? STEPS[i] : long;
  const str = v => typeof v === 'function' ? v() : v ?? '';
  const shown = () => over ?? step();
  function emit(s, done, quiet) { G.bus.emit('objective', { id: s.id, text: quiet ? '' : s.text, done, quiet: !!quiet, state: O.serialize() }); }
  function nextLong() { long = LONG.find(g => !longDone[g.id] && !g.done()) ?? endless(); }
  function advance(quiet) { // the current step is over: tick it, then run past everything already done
    const was = step(); if (i < STEPS.length) { seen[was.id] = true; i++; while (i < STEPS.length && (seen[STEPS[i].id] || skipped[STEPS[i].id])) i++; } else longDone[was.id] = true;
    if (i >= STEPS.length) nextLong(); over = urgent(); emit(was, true, quiet); fill(); emit(shown(), false);
  }
  function fill() {
    const s = shown(); if (!s) return; current.id = s.id; current.text = str(s.text); current.hint = (G.input?.touch && TOUCH[s.id]) || str(s.hint); current.goal = s.goal ?? 1;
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
    serialize: () => ({ i, seen: { ...seen }, skipped: { ...skipped }, count: { ...count }, cleared, touched, razed: { ...razed }, longDone: { ...longDone }, long: long?.id ?? null }),
    load(d) {
      O.reset(); if (!d) return; i = Math.max(0, Math.min(STEPS.length, d.i | 0)); seen = { ...d.seen }; skipped = { ...d.skipped }; count = { ...d.count }; razed = { ...d.razed }; cleared = +d.cleared || 0; touched = !!d.touched; longDone = { ...d.longDone };
      if (i >= STEPS.length) { const w = /^wave(\d+)$/.exec(d.long ?? ''); long = LONG.find(g => g.id === d.long) ?? (w ? wave(+w[1]) : null); if (!long) nextLong(); } fill();
    },
    reset() { i = 0; seen = {}; skipped = {}; count = {}; razed = {}; long = null; longDone = {}; t = 0; cleared = 0; synced = false; touched = false; over = null; current.marker = null; fill(); },
    update(dt) { if (G.state.mode !== 'play') return; if ((t -= dt) > 0) return; t = .5; poll(); },
  };

  // ---- counting ---------------------------------------------------------------------------------------------------------
  const playing = () => G.state.mode === 'play', add = (k, v = 1) => { if (playing()) count[k] = (count[k] ?? 0) + v; };
  G.bus.on('deliver', ({ item, n: k = 1 }) => add(item, k));
  G.bus.on('craft', ({ item }) => add('made:' + item));
  G.bus.on('build:toggle', ({ on }) => { if (on && playing()) touched = true; });
  G.bus.on('wave:clear', ({ wave: w }) => { if (playing()) cleared = Math.max(cleared, w ?? G.state.wave ?? 0); });
  G.bus.on('camp:clear', ({ id }) => { if (playing()) razed[id ?? `c${Object.keys(razed).length}`] = true; });
  G.bus.on('enemy:kill', ({ enemy }) => { if (enemy?.type === 'dredge') add('dredge'); });
  G.bus.on('mode', ({ mode, prev }) => { if (mode === 'play' && prev === 'infil') { fill(); G.bus.emit('objective', { id: current.id, text: current.text, done: false }); } });
  G.bus.on('objective', e => { if (e.net && !G.auth && e.state) { const c = count; O.load(e.state); for (const k in c) count[k] = Math.max(count[k] ?? 0, c[k]); synced = true; } });
  O.reset(); return O;
}
