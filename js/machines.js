// Everything that takes items in, works, and gives items back: drills, furnaces, assemblers, labs,
// generators, loader arms and the core. accepts() is the single rule for "would this thing take that item now?".
const FEED = ['iron_ore', 'copper_ore', 'stone', 'bauxite', 'scrap', 'iron_plate'];       // what a furnace burns, in the order an arm offers it
const FCAP = { iron_ore: 3, copper_ore: 3, scrap: 6, iron_plate: 9, stone: 6, bauxite: 9 }; // three crafts of each
const SMELT = ['iron_plate', 'copper_plate', 'concrete', 'aluminium', 'recycle', 'steel'];     // tried in this order when the current one runs dry
const CRAFTS = 3, OUT_CAP = 6, SLACK = 16, COAL_CAP = 8, LAB_CAP = 2, DRILL_OUT = 2;
const CORE_KEEP = 40;   // loader arms leave this many iron plates in the core rather than turn your last ones into steel
export const PLENTY = 400; // the core stops feeding an assembler once this much of what it makes is on the shelf
const SCRAP_TIME = .6, CLEAR_AFTER = 45;
const GIVES = new Set(['core', 'chest', 'warehouse', 'drill', 'pump', 'furnace', 'assembler', 'refinery', 'hall', 'depot', 'station']);
import { DATA } from './config.js';
const SCI = id => DATA.includes(id), oilOf = D => D.def.fuel ?? 'coal';

// strict: no overfilling of any kind (used when the source is a store that could pour in without end).
export function accepts(S, D, id, strict, hand) { // hand: you may heap up a generator's hopper, belts and loaders only keep it topped up
  if (D.isBelt) return true; const have = D.inv[id] ?? 0;
  switch (D.type) {
    case 'core': return true;
    case 'chest': case 'warehouse': return D.count < D.def.capacity;
    case 'depot': case 'station': return D.to != null && D.count < D.def.capacity;
    case 'terminal': return !!S.G.orders?.wants(id);
    case 'furnace': return FCAP[id] !== undefined && have < FCAP[id];
    case 'assembler': case 'refinery': case 'hall': {
      const need = D.need?.[id]; if (!need) return false; if (have < need * CRAFTS) return true;
      // A mixed belt can deliver a run of one ingredient. Swallow some extra while waiting for the other one, so it doesn't jam.
      if (strict || D.cur || have >= need * CRAFTS + SLACK) return false; for (const k in D.need) if (k !== id && (D.inv[k] ?? 0) < D.need[k]) return true; return false;
    }
    case 'generator': case 'turbine': return id === oilOf(D) && have < (hand ? 50 : COAL_CAP);
    case 'lab': return SCI(id) && have < LAB_CAP && !!S.G.research?.wants?.(id);
    case 'turret': case 'mortar': case 'cannon': return id === D.def.ammo && D.ammo + S.perBox(id) <= D.def.ammoCap * S.perBox(id);
  }
  return false;
}
// Would it ever take this item, however full it is right now?
export function suits(S, D, id) {
  if (D.isBelt) return true;
  switch (D.type) { case 'core': case 'chest': case 'warehouse': return true; case 'depot': case 'station': return D.to != null; case 'terminal': return id.startsWith('x_'); case 'furnace': return FCAP[id] !== undefined; case 'assembler': case 'refinery': case 'hall': return !!D.need?.[id]; case 'generator': case 'turbine': return id === oilOf(D); case 'lab': return SCI(id); case 'turret': case 'mortar': case 'cannon': return id === D.def.ammo; }
  return false;
}
export function give(S, D, id) {
  if (D.type === 'core') S.deliver(id, 1); else if (D.type === 'terminal') { S.note(id, 0, 1); D.shipT = S.tick; if (S.auth()) S.G.orders.put(id); }
  else if (D.type === 'turret' || D.type === 'mortar' || D.type === 'cannon') { D.ammo += S.perBox(id); S.note(id, 0, 1); }
  else { D.inv[id] = (D.inv[id] ?? 0) + 1; D.count++; }
}

export function createMachines(S) {
  const { G, grid } = S, { RECIPES, DIRS } = G.cfg, STEP = S.STEP, LAB_TIME = G.cfg.LAB_TIME ?? 5;
  const RIN = {}, ROUT = {}; for (const [k, r] of Object.entries(RECIPES)) { RIN[k] = Object.entries(r.in); ROUT[k] = Object.entries(r.out); }
  const active = (m, on) => { m.want = on; m.active = on && m.sat > .02; };

  // ---- crafting ----------------------------------------------------------------------------------------
  function canStart(m, rid) { const q = RIN[rid]; for (let i = 0; i < q.length; i++) if ((m.inv[q[i][0]] ?? 0) < q[i][1]) return false; let n = 0; const o = ROUT[rid]; for (let i = 0; i < o.length; i++) n += o[i][1]; return m.outN + n <= OUT_CAP; }
  function start(m) {
    let rid = m.def.makes ? m.recipe : m.recipe && canStart(m, m.recipe) ? m.recipe : null;
    if (m.type === 'furnace' && !rid) for (let i = 0; i < SMELT.length; i++) if (canStart(m, SMELT[i])) { rid = SMELT[i]; break; }
    if (!rid || !canStart(m, rid)) return false;
    const q = RIN[rid]; for (let i = 0; i < q.length; i++) { m.inv[q[i][0]] -= q[i][1]; m.count -= q[i][1]; S.note(q[i][0], 0, q[i][1]); }
    if (m.type === 'furnace' && m.recipe !== rid) m.recipe = rid; m.cur = rid; return true;
  }
  function stepCraft(m) {
    if (!m.cur && !start(m)) { if (m.progress !== 0) m.progress = 0; active(m, false); } // (writing an unchanged fraction would box a new number every tick)
    else {
      active(m, true); m.progress += STEP * m.sat * G.mods.craftSpeed * (m.type === 'hall' ? G.mods.hallSpeed ?? 1 : m.type === 'refinery' ? G.mods.refineSpeed ?? 1 : 1) / RECIPES[m.cur].time;
      if (m.progress >= 1) {
        const o = ROUT[m.cur], over = (m.progress - 1) * RECIPES[m.cur].time;
        for (let i = 0; i < o.length; i++) { m.out[o[i][0]] = (m.out[o[i][0]] ?? 0) + o[i][1]; m.outN += o[i][1]; S.note(o[i][0], o[i][1], 0); G.bus.emit('craft', { ent: m, item: o[i][0] }); }
        if (G.mods.productivity > 0) { m.extra = (m.extra ?? 0) + G.mods.productivity; if (m.extra >= 1 - 1e-6) { m.extra -= 1; const [id, n] = o[0]; m.out[id] += n; m.outN += n; S.note(id, n, 0); } } // the one that is not on the books
        m.cur = null; m.progress = start(m) ? over / RECIPES[m.cur].time : 0;
      }
    }
    if (m.outN > 0) pushOut(m); else m.pend = false;
  }
  function pushOut(m) {
    const D = m.outTo; if (!D) { m.pend = false; return; }
    for (const id in m.out) {
      if (!(m.out[id] > 0)) continue;
      if (D.isBelt) { if (!S.belts.push(D, id, m.outF, m.outI)) { m.pend = true; return; } } else if (accepts(S, D, id)) give(S, D, id); else continue;
      m.out[id]--; m.outN--; break;
    }
    m.pend = m.outN > 0 && D.isBelt;
  }

  // ---- drills --------------------------------------------------------------------------------------------
  const digs = (def, item) => def.on ? item === def.on : item !== 'crude'; // a drill bites rock, a pump needs a seep
  function findOre(m) { const n = m.w * m.d; for (let i = 0; i < n; i++) { const k = (m.oc + i) % n, q = G.world.oreAt(m.gx + k % m.w, m.gz + (k / m.w | 0)); if (q && q.left > 0 && digs(m.def, q.item)) { m.oc = k; return m.ore = q.item; } } return m.ore = null; }
  function stepDrill(m) {
    if (m.outN < DRILL_OUT && m.ore) {
      active(m, true); m.progress += STEP * m.sat * m.def.rate * G.mods.drillRate * (m.type === 'pump' ? G.mods.pumpRate ?? 1 : 1);
      if (m.progress >= 1) {
        const id = findOre(m), x = m.gx + m.oc % m.w, z = m.gz + (m.oc / m.w | 0);
        if (id && G.world.takeOre(x, z, 1) > 0) { m.progress -= 1; m.out[id] = (m.out[id] ?? 0) + 1; m.outN++; S.note(id, 1, 0); S.mined(x, z, 1); if (G.mods.oreYield > 0) { m.extra = (m.extra ?? 0) + G.mods.oreYield; while (m.extra >= 1 - 1e-6) { m.extra -= 1; m.out[id]++; m.outN++; S.note(id, 1, 0); } } G.bus.emit('craft', { ent: m, item: id }); }
        else m.progress = 1;
        m.oc = (m.oc + 1) % (m.w * m.d); findOre(m);
      }
    } else active(m, false);
    if (m.outN > 0) pushOut(m); else m.pend = false;
  }

  // ---- labs ----------------------------------------------------------------------------------------------
  function stepLab(m) {
    const R = G.research;
    if (!m.cur) { for (const id in m.inv) if (m.inv[id] > 0 && R?.wants?.(id)) { m.inv[id]--; m.count--; m.cur = id; break; } if (!m.cur) { if (m.progress !== 0) m.progress = 0; active(m, false); return; } }
    active(m, true); m.progress += STEP * m.sat * (G.mods.labSpeed ?? 1) / LAB_TIME; if (m.progress < 1) return;
    const id = m.cur; m.cur = null; m.progress = 0;
    if (S.auth() && !R.feed(id)) { m.inv[id] = (m.inv[id] ?? 0) + 1; m.count++; } else { S.note(id, 0, 1); if (S.auth() && G.mods.labFree > 0) { m.extra = (m.extra ?? 0) + G.mods.labFree; if (m.extra >= 1) { m.extra -= 1; R.feed(id); } } } // another lab beat us to the last one: keep it
  }

  // ---- loader arms ---------------------------------------------------------------------------------------
  // The core gives only what the target is asking for, shortest supply first, so no filter is needed.
  let best = null, low = 0;
  function look(D, id) {
    if (!(S.F.stock[id] >= 1) || !accepts(S, D, id, true)) return;
    if (D.type === 'furnace') { if (!best && id !== 'scrap' && !(id === 'iron_plate' && S.F.stock[id] <= CORE_KEEP)) best = id; return; }
    const q = (D.inv[id] ?? 0) / (D.need?.[id] ?? 1); if (q < low) { low = q; best = id; }
  }
  const stocked = m => { const o = m.recipe && ROUT[m.recipe]?.[0]; return !!o && S.F.stock[o[0]] >= PLENTY; };
  function fromCore(D) {
    best = null; low = 9e9;
    switch (D.type) {
      case 'assembler': case 'refinery': case 'hall': if (stocked(D)) return null; for (const id in D.need) look(D, id); break;
      case 'turbine': look(D, 'fuel'); break;
      case 'terminal': for (const id in G.orders?.cur?.need ?? {}) look(D, id); break;
      case 'furnace': for (let i = 0; i < FEED.length; i++) look(D, FEED[i]); break;
      case 'turret': case 'mortar': case 'cannon': look(D, D.def.ammo); break;
      case 'generator': look(D, 'coal'); break;
      case 'lab': for (let i = 0; i < DATA.length; i++) look(D, DATA[i]);
    }
    if (best && S.auth()) S.F.stock[best]--; return best;
  }
  function grab(A, D) {
    if (A.isBelt) return S.belts.pickUp(A, D); if (A.type === 'core') return fromCore(D);
    const held = A.type === 'chest' || A.type === 'warehouse', box = held ? A.inv : A.out, made = !held; if (made && A.outN <= 0) return null;
    for (const id in box) if (box[id] > 0 && accepts(S, D, id, true)) { box[id]--; if (made) A.outN--; else A.count--; return id; }
    return null;
  }
  function drop(D, id) {
    if (D.isBelt) return S.belts.putDown(D, id);
    // Several arms may be carrying the same ingredient: let those in flight land instead of deadlocking.
    if (accepts(S, D, id) || (D.def.makes && D.need?.[id] && (D.inv[id] ?? 0) < D.need[id] * CRAFTS + SLACK) || (D.type === 'furnace' && FCAP[id] && D.inv[id] < FCAP[id] + 6)) { give(S, D, id); return true; }
    return false;
  }
  function stepArm(m) {
    const d = STEP * m.sat * 2 * (G.mods.armSpeed ?? 1) / m.def.swing; if (m.parm !== m.arm) m.parm = m.arm;
    if (m.held === null && m.arm > 0) { m.arm -= d; if (m.arm > 0) { active(m, true); return; } } // swinging back
    if (m.held === null) {
      const over = m.arm < 0 ? -m.arm : 0; if (m.arm !== 0) m.arm = 0; const id = m.src && m.dst && m.sat > .02 ? grab(m.src, m.dst) : null;
      if (id === null) { active(m, m.sat <= .02 && !!m.src && !!m.dst); m.active = false; return; }
      m.held = id; if (over > 0) m.arm = over; m.wait = 0; active(m, true); if (over > 0) return;
    }
    if (m.arm < 1) { m.arm += d; if (m.arm < 1) { active(m, true); return; } }
    const over = m.arm - 1, D = m.dst; m.arm = 1;
    if (D && m.sat > .02 && drop(D, m.held)) { m.held = null; m.arm = 1 - over; m.wait = 0; active(m, true); return; }
    active(m, false); m.wait++;
    if (D && m.wait > CLEAR_AFTER && !suits(S, D, m.held)) { S.home(m.held, 1); m.held = null; m.wait = 0; } // target changed its recipe: don't hold a useless item for ever
  }

  // ---- core -----------------------------------------------------------------------------------------------
  const affordable = rid => { const q = RIN[rid]; for (let i = 0; i < q.length; i++) if (!(S.F.stock[q[i][0]] >= q[i][1])) return false; return true; };
  function stepCore(c) {
    const st = S.F.stock, Q = S.F.craftQueue, auth = S.auth();
    if (st.scrap >= 1) { S.scrapT += STEP; if (S.scrapT >= SCRAP_TIME) { S.scrapT -= SCRAP_TIME; if (auth) { st.scrap--; st.iron_plate++; S.note('scrap', 0, 1); S.note('iron_plate', 1, 0); } } } else S.scrapT = 0;
    let e = null; for (let i = 0; i < Q.length; i++) if (Q[i].on) { e = Q[i]; break; }
    if (!e && auth) for (let i = 0; i < Q.length; i++) if (affordable(Q[i].recipe)) { e = Q[i]; e.on = true; e.t = 0; for (const [id, n] of RIN[e.recipe]) { st[id] -= n; S.note(id, 0, n); } break; }
    c.active = !!e; if (!e) return;
    e.t += STEP / RECIPES[e.recipe].time; if (e.t < 1) return; if (!auth) { e.t = 1; return; }
    for (const [id, n] of ROUT[e.recipe]) { st[id] = (st[id] ?? 0) + n; S.note(id, n, 0); G.bus.emit('craft', { ent: c, item: id, hand: true }); }
    e.t = 0; e.on = false; if (--e.left <= 0) Q.splice(Q.indexOf(e), 1);
  }

  // ---- topology ------------------------------------------------------------------------------------------
  // Cells touching the front face, best first. Two wide: the left one (seen facing out). Three wide: the middle.
  function frontCell(gx, gz, size, rot, i, out) {
    const mid = size >> 1, side = size > 2 ? (i === 0 ? mid : i <= mid ? mid - i : i) : i, r = rot & 3; // the middle first, then outwards
    out[0] = r === 0 ? gx + size : r === 2 ? gx - 1 : r === 1 ? gx + size - 1 - side : gx + side;
    out[1] = r === 1 ? gz + size : r === 3 ? gz - 1 : r === 0 ? gz + side : gz + size - 1 - side; return out;
  }
  const cell = [0, 0];
  function makes(m, D) { // could D ever take what m produces?
    if (D.isBelt || D.type === 'core' || D.type === 'chest' || D.type === 'warehouse' || D.type === 'depot' || D.type === 'station' || m.type === 'depot' || m.type === 'station') return true;
    if (m.type === 'drill' || m.type === 'pump') return m.ore ? suits(S, D, m.ore) : false; if (m.type === 'furnace') return suits(S, D, 'iron_plate') || suits(S, D, 'copper_plate') || suits(S, D, 'steel') || suits(S, D, 'concrete') || suits(S, D, 'aluminium');
    return !!m.recipe && ROUT[m.recipe].some(([id]) => suits(S, D, id));
  }
  function relink(machines, arms) {
    for (const m of machines) {
      m.outTo = null; m.pend = m.pend && m.outN > 0; frontCell(m.gx, m.gz, m.w, m.rot, 0, m.outCell);
      for (let i = 0; i < m.w && !m.outTo; i++) {
        frontCell(m.gx, m.gz, m.w, m.rot, i, cell); const D = grid.at(cell[0], cell[1]); if (!D || D === m || !(D.isBelt || D.sink)) continue;
        if (D.isBelt) { const f = S.belts.entry(D, m.rot); if (f < 0) continue; m.outF = f; m.outI = D.feeders.push(m) - 1; } else if (!makes(m, D)) continue;
        m.outTo = D; m.outCell[0] = cell[0]; m.outCell[1] = cell[1];
      }
      if (!m.outTo?.isBelt) m.pend = false;
    }
    for (const m of arms) {
      const dx = DIRS[m.rot][0], dz = DIRS[m.rot][1], A = grid.at(m.gx - dx, m.gz - dz), D = grid.at(m.gx + dx, m.gz + dz);
      m.src = A && (A.isBelt || GIVES.has(A.type)) ? A : null; m.dst = D && (D.isBelt || D.sink) && D !== A ? D : null;
    }
  }

  // ---- words for the UI -------------------------------------------------------------------------------------
  function statusOf(m) {
    if (m.type === 'transmitter') return G.finale?.status?.() ?? '';
    if (m.def.power > 0 && m.type !== 'core') { if (!m.net) return 'No power: needs a pole nearby'; if (m.sat < .02) return 'No power'; }
    const low = m.def.power > 0 && m.sat < .9 ? 'Low power' : '';
    switch (m.type) {
      case 'pump': return !m.ore ? 'Seep has run dry' : m.outN >= DRILL_OUT ? (m.outTo ? 'Output blocked' : 'Nothing takes its barrels') : low || 'Pumping';
      case 'drill': return !m.ore ? 'Ore exhausted' : m.outN >= DRILL_OUT ? (m.outTo ? 'Output blocked' : 'Nothing takes its ore') : low || 'Digging';
      case 'assembler': case 'refinery': case 'hall': if (!m.recipe) return 'Pick a recipe'; // falls through
      case 'furnace': if (m.cur) return low || 'Working'; if (m.outN >= OUT_CAP - 1) return 'Output blocked'; if (m.def.makes && stocked(m)) return `Resting: ${PLENTY} in stock`; if (m.def.makes) for (const k in m.need) if ((m.inv[k] ?? 0) < m.need[k]) return `Waiting for ${G.cfg.ITEMS[k].name.toLowerCase()}`; return 'Waiting for ore';
      case 'lab': return m.cur ? low || 'Analysing' : G.research?.active ? 'Waiting for data' : 'Pick a research project';
      case 'terminal': return G.orders?.cur ? low || (S.tick - (m.shipT ?? -999) < 90 ? 'Shipping' : `Waiting for ${G.orders.missing()}`) : 'Every order is out of the door'; case 'depot': return G.freight?.status(m) ?? '';
      case 'generator': case 'turbine': return !m.net ? 'Not connected to a pole' : !(m.fuel > 0 || m.inv[oilOf(m)] > 0) ? `Needs ${oilOf(m)}` : m.load > 0 ? `Running at ${Math.round(m.load * 100)}%` : 'Standing by';
      case 'solar': return 'Working'; case 'station': return G.rails?.status(m) ?? '';
      case 'turret': case 'mortar': case 'cannon': return m.ammo <= 0 ? 'Out of ammo' : m.ammo < S.perBox(m.def.ammo) * 2 ? 'Low ammo' : 'Armed';
      case 'inserter': return !m.src ? 'Nothing behind it to take from' : !m.dst ? 'Nothing in front to load' : m.held && m.wait > 8 ? 'Target is full' : low || (m.active ? 'Working' : 'Waiting');
      case 'tunnel': return m.pair ? 'Connected' : m.end === 'in' ? 'Needs an exit ahead' : 'Needs an entrance behind';
      case 'radio': return G.radio?.status(m) ?? ''; case 'motorpool': return 'Ready'; case 'pole': case 'pylon': return m.net?.cap > 0 ? 'Live' : 'No power source'; case 'chest': case 'warehouse': return `${m.count} / ${m.def.capacity}`;
      case 'belt': case 'splitter': case 'wall': case 'bastion': case 'sandbag': case 'razor': case 'step': case 'locker': return ''; case 'gate': return m.ajar ? 'Open' : 'Shut'; case 'mine': return 'Armed'; default: return low;
    }
  }
  return {
    RIN, ROUT, frontCell, relink, findOre, stepCraft, stepDrill, stepLab, stepArm, stepCore, statusOf, affordable,
    needOf: rid => rid ? RECIPES[rid].in : null, digs, pushOut,
  };
}
