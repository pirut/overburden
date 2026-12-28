// The placement controller. It turns pointer and keys into factory calls and describes what would happen in
// `ghost` for the view; it draws nothing. Works the same through the crosshair and the tactical cursor,
// because both arrive as G.director.pointerRay.
import * as THREE from 'three';

const REACH = 14, USE = 4, CORE_NEAR = 3, REMOVE = .35, REMOVE_NEXT = .12, TAP = .25, MAX_LINE = 80;
const REPAIR_HP = 60, REPAIR_EVERY = .3; // one iron plate each time

export function createBuild(G) {
  const { BUILDINGS, DIRS, ITEMS } = G.cfg, o = new THREE.Vector3(), d = new THREE.Vector3(), rots = {}, pool = [];
  let last = 'belt', lastRecipe = null, fpsActive = false, wasOn = false, drag = null, paint = null, key = '', age = 0;
  let rHeld = 0, rCount = 0, rEnt = null, rDead = false, eEnt = null, eHeld = 0, ePending = false, eTick = 0, down = null;
  const at = { ok: false, far: false, x: 0, z: 0, pin: { ok: false, dist: 0, x: 0, z: 0 } };
  const ghost = { type: null, rot: 0, cells: [], ok: false, reason: '', out: null, powered: true, needsPower: false, end: null, pair: null, links: [], ore: 0, line: false, count: 0, cost: 0 };
  const outBuf = [0, 0], by_ = id => BUILDINGS[id].tool === 'level' ? G.land : G.rails; // tools that are not on the grid
  const B = {
    active: false, sel: null, rot: 0, mode: 'place', hover: null, ghost: null, openable: null, prompt: '', status: '', removeT: 0, repairing: false, escUsed: false, reach: REACH,
    get types() { return list(); }, get lastRecipe() { return lastRecipe; },
    select(type) {
      const def = BUILDINGS[type]; if (!def || def.hidden) return false; if (!open(type)) { deny('Locked: needs research'); return false; }
      if (B.sel) rots[B.sel] = B.rot; G.plans?.stop(); if (B.sel && BUILDINGS[B.sel].tool) { by_(B.sel).ghost.start = null; by_(B.sel).clear(); } B.sel = last = type; B.rot = rots[type] ?? B.rot; B.active = true; if (G.view === 'fps') fpsActive = true; drag = paint = null; key = ''; return true;
    },
    // The tool out and nothing on it: a blueprint is being drawn or placed.
    hold() { if (B.sel) rots[B.sel] = B.rot; B.sel = null; B.active = true; B.ghost = null; B.mode = 'place'; B.removeT = 0; drag = paint = null; key = ''; if (G.view === 'fps') fpsActive = true; },
    cancel() { G.plans?.stop(); if (B.sel && BUILDINGS[B.sel].tool) { by_(B.sel).ghost.start = null; by_(B.sel).clear(); } if (B.sel) rots[B.sel] = B.rot; B.sel = null; B.active = false; fpsActive = false; B.ghost = null; B.mode = 'place'; B.removeT = 0; drag = paint = null; },
    toggle() { B.active ? B.cancel() : B.select(open(last) ? last : 'belt'); },
    turn(by = 1) { if (!B.sel) return; if (drag) drag.flip = !drag.flip; else rots[B.sel] = B.rot = (B.rot + by + 4) & 3; key = ''; },
    pick(e) { // copy what a building is and how it faces
      if (!e || e.def.hidden || !B.select(e.type)) return false; rots[e.type] = B.rot = e.rot; if (e.def.makes && e.recipe) lastRecipe = e.recipe; key = ''; return true;
    },
    // More of what is in your hand, made on the spot out of what you carry
    make(n = 1) { const t = B.sel, F = G.factory; if (!t || BUILDINGS[t].tool) return 0; if (BUILDINGS[t].drag) n *= 5; const can = G.packs.can(G.packs.me, t, n); if (!can) { deny(`Not enough parts to make ${/^[aeiou]/i.test(BUILDINGS[t].name) ? 'an' : 'a'} ${BUILDINGS[t].name.toLowerCase()}`); return 0; } F.handCraft(t, can); G.bus.emit('craft:queue', { item: t, n: can }); return can; },
    reset() { B.cancel(); quiet(); for (const k in rots) delete rots[k]; B.rot = 0; last = 'belt'; lastRecipe = null; sync(); },
    update,
  };
  const open = type => !G.unlocked || G.unlocked.has(type);
  const list = () => Object.keys(BUILDINGS).filter(t => !BUILDINGS[t].hidden && open(t));
  const deny = reason => G.bus.emit('build:deny', { reason });
  const sync = () => { if (B.active !== wasOn) { wasOn = B.active; G.bus.emit('build:toggle', { on: B.active }); } };
  function quiet() { B.ghost = B.hover = B.openable = null; B.prompt = B.status = ''; B.removeT = 0; B.mode = 'place'; B.repairing = false; drag = paint = down = rEnt = eEnt = null; ePending = false; rHeld = rCount = 0; key = ''; }
  G.bus.on('recipe:set', ({ ent, net }) => { if (!net && ent.recipe) lastRecipe = ent.recipe; });
  // A selection made overhead ends when you drop back into first person, unless the build tool was already out there.
  G.bus.on('view', ({ view }) => { drag = paint = null; if (view === 'fps' && !fpsActive) B.cancel(); sync(); });

  function update(dt) {
    const I = G.input, tac = G.view === 'tactical', P = G.player; B.escUsed = false; if (P.ride) { if (B.active) B.cancel(); quiet(); sync(); return; }
    if (G.state.mode !== 'play' || G.ui.blocking || (!tac && !P.alive)) { if (B.ghost || B.hover || B.openable || drag || B.removeT) quiet(); sync(); return; }
    if (tac && G.ui.overHud) { B.ghost = null; keys(I, tac); sync(); return; }
    keys(I, tac); aim(tac, P);
    if (G.plans.mode) { B.ghost = null; B.openable = null; B.prompt = B.status = ''; if (I.pressed('Escape')) B.escUsed = true; G.plans.drive(I, at.pin); sync(); return; }
    if (B.sel && BUILDINGS[B.sel].tool) { B.ghost = null; B.openable = null; B.status = ''; B.mode = 'place'; const M = by_(B.sel); B.removeT = M.ghost.held > .3 ? Math.min(1, (M.ghost.held - .3) / .4) : 0; if (!M.tool(I, dt, tac)) B.cancel(); B.prompt = M.ghost.label; if (!B.sel) M.clear(); sync(); return; } if (B.active || tac) { remove(I, dt, tac); if (B.sel) place(I, dt); else { B.ghost = null; if (tac) click(I); } } else { B.ghost = null; B.removeT = 0; B.mode = 'place'; }
    use(I, dt, tac, P); sync();
  }

  function keys(I, tac) {
    if (I.pressed('KeyB')) B.toggle(); for (const [k, m] of [['Copy', 'copy'], ['Cut', 'cut'], ['Paste', 'paste']]) if (I.pressed(k)) { G.plans.start(m); return; } if (G.plans.mode) { for (const t in BUILDINGS) { const k = BUILDINGS[t].key; if (k && I.pressed('Digit' + k)) B.select(t); } return; }
    if (I.pressed('Escape') && (B.sel || drag)) { B.cancel(); B.escUsed = true; }
    if (!B.active && !tac) return;
    for (const t in BUILDINGS) { const k = BUILDINGS[t].key; if (k && I.pressed('Digit' + k)) B.select(t); }
    if (B.sel && !tac && I.mouse.wheel) { const l = list(), i = l.indexOf(B.sel); B.select(l[(i + Math.sign(I.mouse.wheel) + l.length) % l.length]); }
    if (I.pressed('KeyR') && !BUILDINGS[B.sel]?.tool) { const by = I.down('ShiftLeft') ? -1 : 1; if (B.sel) B.turn(by); else if (B.hover) G.factory.rotate(B.hover, by); }
    if (I.pressed('KeyQ') && B.hover) B.pick(B.hover); if (I.pressed('KeyF') && B.sel) B.make(I.down('ShiftLeft') ? 10 : 1);
  }

  // Where the pointer is: the building under it, and the spot on the ground a new one would be centred on.
  function aim(tac, P) {
    const F = G.factory, def = B.sel && BUILDINGS[B.sel], w = def ? def.size[0] : 1; G.director.pointerRay(o, d);
    if (def?.tool) { B.hover = null; at.ok = true; at.pin.ok = false; return; } const h = F.pick(o, d, tac ? 400 : B.active ? REACH + 6 : USE + 1), tg = d.y < -1e-4 ? -o.y / d.y : Infinity; let e = h && h.dist < tg + .01 ? h.ent : null;
    at.ok = at.far = false; let x = 0, z = 0;
    if (e && !tac) { // aiming at the side of a machine means "next to it"; at a belt or a top, "here"
      x = o.x + d.x * h.dist; z = o.z + d.z * h.dist; const side = h.ny === 0; if (side && e.def.solid) { x += h.nx * w / 2; z += h.nz * w / 2; } else { x -= h.nx * .02; z -= h.nz * .02; } at.ok = true;
    } else if (tg < 400) { x = o.x + d.x * tg; z = o.z + d.z * tg; at.ok = true; }
    at.pin.ok = tg < 400; at.pin.x = Math.floor(o.x + d.x * tg); at.pin.z = Math.floor(o.z + d.z * tg); at.pin.dist = tac || !at.pin.ok ? 0 : Math.hypot(at.pin.x - P.pos.x, at.pin.z - P.pos.z);
    if (!tac) { if (at.ok && Math.hypot(x - P.pos.x, z - P.pos.z) > REACH + w / 2) at.far = true; if (e) { const dx = Math.max(0, Math.abs(P.pos.x - e.cx) - e.w / 2), dz = Math.max(0, Math.abs(P.pos.z - e.cz) - e.d / 2); if (Math.hypot(dx, dz) > (B.active ? REACH : USE)) e = null; } }
    at.x = Math.round(x - w / 2); at.z = Math.round(z - w / 2); B.hover = e;
  }

  // ---- placing -------------------------------------------------------------------------------------------
  function cell(i) { return ghost.cells[i] ?? (ghost.cells[i] = pool.pop() ?? { gx: 0, gz: 0, rot: 0, ok: false, reason: '', same: false, replace: null, powered: true }); }
  function trim(n) { while (ghost.cells.length > n) pool.push(ghost.cells.pop()); }
  function plan() { // an L from the drag start to the pointer, long leg first; R swaps the legs
    if (!drag) { const c = cell(0); c.gx = at.x; c.gz = at.z; c.rot = B.rot; trim(1); return; }
    const dx = drag.x1 - drag.x0, dz = drag.z1 - drag.z0; if (!dx && !dz) drag.axis = -1; else if (drag.axis < 0) drag.axis = Math.abs(dx) >= Math.abs(dz) ? 0 : 1;
    const first = drag.flip ? 1 - drag.axis : drag.axis, flow = BUILDINGS[B.sel].speed > 0; let x = drag.x0, z = drag.z0, n = 0; const total = Math.min(MAX_LINE, Math.abs(dx) + Math.abs(dz) + 1);
    const rx = dx > 0 ? 0 : 2, rz = dz > 0 ? 1 : 3; let r = B.rot;
    while (n < total) {
      const c = cell(n++); c.gx = x; c.gz = z; const goX = x !== drag.x1 && (first === 0 || z === drag.z1), goZ = !goX && z !== drag.z1; if (goX) r = rx; else if (goZ) r = rz;
      c.rot = flow ? r : B.rot; x += goX ? DIRS[rx][0] : 0; z += goZ ? DIRS[rz][1] : 0;
    }
    trim(n);
  }
  function judge() {
    const F = G.factory, type = B.sel, def = BUILDINGS[type], have = G.packs.me.count(type); let budget = have;
    ghost.type = type; ghost.line = !!drag; ghost.reason = ''; ghost.ok = false; ghost.cost = 0; let good = 0, todo = 0;
    for (const c of ghost.cells) {
      const q = F.canPlace(type, c.gx, c.gz, c.rot); c.ok = q.ok || !!q.same; c.same = !!q.same; c.reason = q.reason; c.replace = q.replace ?? null;
      if (at.far && !drag) { c.ok = false; c.reason = 'Too far away'; }
      if (c.ok && !c.same && !q.turn) { if (budget-- <= 0) { c.ok = false; c.reason = have ? `You carry only ${have}` : NONE_OF(def); } else ghost.cost++; }
      c.powered = !(def.power > 0) || !!F.covers(c.gx, c.gz, def.size[0], def.size[1]); if (!c.same) todo++; if (c.ok && !c.same) good++; if (!c.ok && !ghost.reason) ghost.reason = c.reason;
    }
    const c = ghost.cells[ghost.cells.length - 1]; ghost.rot = c.rot; ghost.count = good; ghost.ok = good > 0 || !todo; if (!todo) ghost.reason = 'Already here';
    ghost.out = F.outCell(type, c.gx, c.gz, c.rot, outBuf); ghost.needsPower = def.power > 0; ghost.links = type === 'pole' || type === 'pylon' ? F.poleLinks(c.gx, c.gz, type) : NONE;
    ghost.note = type === 'radio' ? G.radio.plan(c.gx + 1, c.gz + 1) : null; if (ghost.note && !c.powered) ghost.note = { ok: false, text: `${ghost.note.text}. Needs a pole within 5 tiles` }; ghost.powered = type === 'pole' || type === 'pylon' ? ghost.links.length > 0 : def.power ? !!F.covers(c.gx, c.gz, def.size[0], def.size[1]) : true;
    if (type === 'tunnel') { const t = F.tunnelEnd(c.gx, c.gz, c.rot); ghost.end = t.end; ghost.pair = t.pair; } else ghost.end = ghost.pair = null;
    ghost.ore = 0; if (type === 'drill') for (let i = 0; i < 4; i++) if (G.world.oreAt(c.gx + (i & 1), c.gz + (i >> 1))?.left > 0) ghost.ore++;
  }
  const NONE = [], NONE_OF = def => `No ${def.name.toLowerCase()} in your backpack`;
  function commit(loud) {
    const type = B.sel, opts = BUILDINGS[type].makes && G.cfg.RECIPES[lastRecipe]?.at === BUILDINGS[type].makes ? { recipe: lastRecipe } : {}; let n = 0, lack = '';
    judge(); for (const c of ghost.cells) { if (c.ok && !c.same) { if (G.factory.place(type, c.gx, c.gz, c.rot, opts)) n++; } else if (/^(No .* in your backpack|You carry only)/.test(c.reason)) lack = c.reason; }
    if (drag && BUILDINGS[type].speed > 0 && ghost.cells.length > 1) rots[type] = B.rot = ghost.rot; if (loud && (!n || lack)) { const why = lack || ghost.reason; if (why) deny(why); } key = ''; return n;
  }
  function place(I, dt) {
    const m = I.mouse, def = BUILDINGS[B.sel];
    if (!at.ok && !drag) { B.ghost = null; paint = null; return; }
    if (m.lp && B.mode === 'place' && at.ok) { if (def.drag) { if (at.far) deny('Too far away'); else drag = { x0: at.x, z0: at.z, x1: at.x, z1: at.z, axis: -1, flip: false }; } else paint = { x: 0, z: 0, loud: true }; key = ''; }
    if (drag && at.ok && !at.far) { drag.x1 = at.x; drag.z1 = at.z; }
    const k = `${B.sel},${at.x},${at.z},${at.far},${B.rot},${G.factory.version},${drag ? [drag.x0, drag.z0, drag.x1, drag.z1, drag.flip] : ''}`; age += dt; if (k !== key || age > .1) { key = k; age = 0; plan(); judge(); } B.ghost = ghost;
    if (paint?.loud) { commit(true); paint = G.view === 'tactical' ? { x: at.x, z: at.z, loud: false } : null; }
    // Overhead, keep holding and sweep to lay a row of machines. Not in first person: what you just placed is now
    // under the crosshair, and "next to it" would stack another one towards you on every frame of the click.
    else if (paint) { if (!m.l) paint = null; else if ((paint.x !== at.x || paint.z !== at.z) && ghost.ok) { commit(false); paint.x = at.x; paint.z = at.z; } }
    if (drag && (m.lr || !m.l)) { commit(true); drag = null; key = ''; }
  }

  // ---- removing: hold right mouse; a tap cancels -------------------------------------------------------------
  function remove(I, dt, tac) {
    const m = I.mouse; if (m.rp) { rHeld = rCount = 0; rEnt = null; rDead = !!(drag || paint); if (rDead) { drag = paint = null; key = ''; } }
    if (m.r && !rDead) {
      rHeld += dt; const e = B.hover && B.hover.type !== 'core' ? B.hover : null; if (e !== rEnt) { rEnt = e; B.removeT = 0; } if (rHeld > .1) B.mode = 'remove';
      if (e) { B.removeT = Math.min(1, B.removeT + dt / (rCount ? REMOVE_NEXT : REMOVE)); if (B.removeT >= 1) { G.factory.remove(e); rCount++; rEnt = B.hover = null; B.removeT = 0; } } else if (!B.hover && rHeld > .15 && G.plans.todo.size && G.plans.eraseAt(at.pin.x, at.pin.z)) rCount++; else if (B.hover && rHeld > REMOVE && !rCount) { rCount++; deny('The core stays where it is'); }
    }
    if (m.rr || !m.r) { if (m.rr && !rDead && !rCount && rHeld < TAP && B.sel) B.cancel(); B.mode = 'place'; B.removeT = 0; rEnt = null; if (!m.r) rDead = false; }
  }

  // ---- using: E, or a click on something overhead ---------------------------------------------------------------
  // What a tap would do with this building, as [words, action], or null.
  const open_ = (word, e, panel = 'box') => [word, () => G.ui.open(panel, e)], HOLD = .36;
  function deed(e) {
    const F = G.factory, name = id => ITEMS[id].name.toLowerCase();
    switch (e.type) {
      case 'chest': case 'warehouse': case 'dronehub': case 'locker': return open_(`Open ${e.def.name.toLowerCase()}`, e);
      case 'core': return e.count > 0 ? open_('See what is left in the core', e) : ['Guns and backpack', () => G.ui.open('fabricate', 'guns')];
      case 'furnace': return open_('Open furnace', e);
      case 'inserter': return open_(e.pick || e.item ? 'Change its rule' : 'Choose what it takes', e, 'rule');
      case 'splitter': return open_(e.pick ? 'Change its rule' : 'Choose what goes where', e, 'rule');
      case 'belt': case 'tunnel': return e.items.length ? [`Pick up ${name(e.items[0].id)}`, () => { if (F.gather(e)) G.audio?.play?.('pickup', { vol: .8 }); }] : null;
      case 'motorpool': return open_('Order a vehicle', e, 'motor');
      case 'helipad': return open_('Order a helicopter', e, 'motor');
      case 'workbench': return open_('Work on your guns', e, 'bench');
      case 'terminal': return open_('Export orders', e, 'orders');
      case 'depot': return open_('Set up trucks', e, 'depot');
      case 'station': return open_('Set up the train', e, 'station');
      case 'assembler': case 'refinery': case 'hall': return e.recipe ? open_(`Open ${e.def.name.toLowerCase()}`, e) : open_('Pick a recipe', e, 'recipe');
      case 'lab': return open_('Open field lab', e);
      case 'transmitter': {
        const Z = G.finale; if (Z.stage >= G.cfg.FINALE.stages.length) return Z.on ? [Z.why(), null] : ['Go on the air', () => G.ui.open('air')];
        const L = Object.keys(Z.need()).filter(k => Z.wants(k) && G.packs.me.count(k) > 0); return L.length ? [`Load ${L.map(name).join(' and ')}`, () => { for (const k of L) if (F.insertByHand(e, k, 1e5)) G.bus.emit('hand:load', { ent: e, item: k, n: 1 }); }] : [Z.why(), null];
      }
      case 'turret': case 'mortar': case 'cannon': case 'flak': case 'howitzer': case 'cram': case 'generator': case 'turbine': {
        const id = e.def.ammo ?? e.def.fuel ?? 'coal', per = G.cfg.AMMO_PER_BOX[id] ?? 1, have = e.def.ammo ? Math.ceil(e.ammo / per) : e.inv[id] ?? 0, cap = e.def.ammoCap ?? 50;
        if (e.type === 'howitzer' && e.ammo > 0 && !(G.packs.me.count(id) >= 1)) return ['Pick a target on the map', () => G.ui.open('map', 'arty')];
        if (!F.accepts(e, id)) return e.type === 'howitzer' ? ['Pick a target on the map', () => G.ui.open('map', 'arty')] : [`Full: ${have}/${cap} ${name(id)}`, null]; if (!(G.packs.me.count(id) >= 1)) return [`You carry no ${name(id)}`, null];
        return [`Load ${name(id)} (${have}/${cap})`, () => { const n = F.insertByHand(e, id, 99); if (n) G.bus.emit('hand:load', { ent: e, item: id, n: +n || 1 }); }];
      }
    }
    return null;
  }
  // Holding the key empties a crate, or takes what a machine has finished.
  const haul = e => ['chest', 'warehouse', 'dronehub', 'core'].includes(e.type) ? e.count : ['furnace', 'assembler', 'refinery', 'hall', 'drill', 'depot', 'station'].includes(e.type) ? e.outN : 0;
  let digT = 0;
  function dig(I, dt, tac) { // no building there, but ore: with bare hands if need be
    const p = at.pin, o = !tac && !B.active && p.ok && p.dist < USE && !G.factory.at(p.x, p.z) ? G.world.oreAt(p.x, p.z) : null; if (!o || o.item === 'crude') { digT = 0; return false; }
    B.prompt = `Hold [E] dig ${ITEMS[o.item].name.toLowerCase()}`; if (!I.down('KeyE')) { digT = 0; return true; } if ((digT += dt) < G.cfg.PACK.digEvery) return true; digT = 0;
    if (G.packs.me.room(o.item) < 1) { deny('Your backpack is full'); return true; } G.factory.dig(p.x, p.z); G.bus.emit('dig', { item: o.item, x: p.x + .5, z: p.z + .5 }); return true;
  }
  function use(I, dt, tac, P) {
    const F = G.factory, c = F.core; let e = B.hover;
    if (!e && !tac && c && P.alive) { const dx = Math.max(0, Math.abs(P.pos.x - c.cx) - c.w / 2), dz = Math.max(0, Math.abs(P.pos.z - c.cz) - c.d / 2); if (Math.hypot(dx, dz) < CORE_NEAR) e = c; }
    const act = e && deed(e), hurt = !!e && e.hp < e.maxHp - 1, load = e && !hurt ? haul(e) : 0; B.openable = e && (act || hurt || load) ? e : null; B.status = e ? F.statusOf(e) : ''; B.repairing = false; if (!e && dig(I, dt, tac)) return;
    B.prompt = !B.openable ? '' : [act ? `${act[1] ? '[E] ' : ''}${act[0]}` : '', hurt ? `Hold [E] repair ${Math.floor(e.hp / e.maxHp * 100)}%` : load ? `Hold [E] take ${load > 1 ? `all ${load}` : 'it'}` : ''].filter(Boolean).join('  ·  ');
    if (I.pressed('KeyE') && e) { eEnt = e; eHeld = 0; eTick = REPAIR_EVERY; ePending = false; if (hurt || load) ePending = true; else tap(act); } // a tap opens it, holding repairs or empties it, so it waits to see which this is
    if (eEnt && I.down('KeyE') && e === eEnt) {
      eHeld += dt;
      if (hurt && eHeld > TAP) { ePending = false; B.repairing = true; eTick += dt; if (eTick >= REPAIR_EVERY) { eTick = 0; if (F.stock.iron_plate >= 1) { if (G.auth !== false) F.take('iron_plate', 1); F.repair(e, REPAIR_HP); } else { deny('You carry no iron plates'); eEnt = null; } } } // on a client the host takes the plate
      else if (load && ePending && eHeld > HOLD) { ePending = false; eEnt = null; if (F.takeOut(e, '*')) G.audio?.play?.('pickup', { vol: .9 }); else deny('Your backpack is full'); }
    } else if (eEnt) { if (ePending && eHeld < HOLD && e === eEnt) tap(act); eEnt = null; ePending = false; }
  }
  const tap = act => { if (act?.[1]) act[1](); else if (act) deny(act[0]); };
  function click(I) { // overhead, empty hand: a click without a drag opens what is under it
    const m = I.mouse; if (m.lp) down = { x: m.px, y: m.py, e: B.hover }; if (down && m.lr) { if (B.hover && B.hover === down.e && Math.hypot(m.px - down.x, m.py - down.y) < 6 && !B.hover.isBelt && deed(B.hover)?.[1]) tap(deed(B.hover)); down = null; }
  }
  return B;
}
