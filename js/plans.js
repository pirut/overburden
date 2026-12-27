// Blueprints. Drag a box over something you built to copy it, then put it down again as often as you like, turned or
// mirrored. What you are not carrying yet stays behind as a plan, and goes up by itself once somebody comes by who has it.
//   G.plans.mode        null | 'copy' | 'cut' | 'paste'      .start(mode)  .stop()  .use(bp)  .turn(by)  .flip()
//   G.plans.box         {x0, z0, x1, z1} while you drag       .picked  buildings inside it
//   G.plans.view        {cells, cost, lack, bad, good} what pasting here would do
//   G.plans.todo        Map 'x,z' → {type, gx, gz, rot, recipe}  waiting for materials
//   G.plans.lib         saved ones, newest first              .ready  the ones that come with the game
// A blueprint is {name, w, h, ents: [[type, x, z, rot, recipe?], ...]} from its own corner. Codes start with OB1.
const KEY = 'overburden.blueprints.v1', MOST = 1200, FAR = 60, SIDE = 128, EVERY = .15, BY = 34; // BY = how near you have to be for a plan to take things from you
const ORDER = { pole: 0, pylon: 0, turbine: 2, solar: 2, pump: 2, refinery: 3, hall: 3, belt: 1, splitter: 1, tunnel: 1, generator: 2, drill: 2, furnace: 3, assembler: 3, lab: 3, inserter: 4 };

export function createPlans(G) {
  const { BUILDINGS, RECIPES, ITEMS } = G.cfg, F = () => G.factory, emit = (n, d) => G.bus.emit(n, d), id = (x, z) => `${x},${z}`;
  let lib = [], clip = null, todo = new Map(), rev = 0, sig = '', t = 0, round = 0, lastSent = 0; const at0 = { x: 0, z: 0 };
  const okType = t => BUILDINGS[t] && !BUILDINGS[t].hidden && !BUILDINGS[t].single, int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || 0)), size = (type, rot) => { const [w, d] = BUILDINGS[type].size; return rot & 1 ? [d, w] : [w, d]; };
  const tidy = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
  // Anything from outside (a code, a save, another player) goes through here.
  function clean(b) {
    if (!b || !Array.isArray(b.ents)) return null; const ents = []; for (const q of b.ents.slice(0, MOST)) { if (!Array.isArray(q) || !okType(q[0])) continue; const r = q[4] && RECIPES[q[4]]?.at === 'assembler' && q[0] === 'assembler' ? q[4] : null; const u = F().cleanRule(q[0], q[5]); ents.push([q[0], int(q[1], 0, SIDE), int(q[2], 0, SIDE), int(q[3], 0, 3), ...(u ? [r ?? 0, u] : r ? [r] : [])]); }
    if (!ents.length) return null; let x0 = 1e9, z0 = 1e9, x1 = 0, z1 = 0; for (const [type, x, z, r] of ents) { const [w, d] = size(type, r); x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x + w); z1 = Math.max(z1, z + d); } for (const q of ents) { q[1] -= x0; q[2] -= z0; } return { name: tidy(b.name) || 'Blueprint', w: x1 - x0, h: z1 - z0, ents };
  }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch { /* private window */ } }; try { lib = (JSON.parse(localStorage.getItem(KEY) ?? '[]') ?? []).map(clean).filter(Boolean); } catch { lib = []; }
  const costOf = b => { const c = {}; for (const [type] of b.ents) c[type] = (c[type] ?? 0) + 1; return c; };
  const nameOf = b => { const n = {}; for (const [type] of b.ents) if (!['belt', 'inserter', 'pole', 'wall', 'sandbag'].includes(type)) n[type] = (n[type] ?? 0) + 1; const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0] ?? [b.ents[0][0], b.ents.length]; return `${BUILDINGS[top[0]].name}${top[1] > 1 ? ` ×${top[1]}` : ''}`; };

  // ---- the ones that come with the game ------------------------------------------------------------------------------------
  function readyMade() {
    const smelter = [], power = [], guns = [], gate = []; for (let x = 0; x < 8; x++) smelter.push(['belt', x, 4, 0]);
    for (const s of [1, -1]) { for (let i = 0; i < 4; i++) smelter.push(['inserter', i * 2, 4 + s, s > 0 ? 1 : 3], ['furnace', i * 2, s > 0 ? 6 : 1, s > 0 ? 1 : 3]); for (let x = 0; x <= 8; x++) smelter.push(['belt', x, 4 + s * 4, 0]); } smelter.push(['pole', 3, 5, 0]);
    for (let x = 0; x < 4; x++) power.push(['belt', x, 3, 0]); for (const s of [1, -1]) for (let i = 0; i < 2; i++) power.push(['inserter', i * 2, 3 + s, s > 0 ? 1 : 3], ['generator', i * 2, s > 0 ? 5 : 0, s > 0 ? 1 : 3]); power.push(['pole', 1, 4, 0]);
    for (let x = 0; x < 13; x++) { guns.push(['wall', x, 0, 0]); if (x < 11) guns.push(['belt', x, 7, 0]); } for (const x of [1, 5, 9]) guns.push(['inserter', x, 6, 3], ['turret', x, 4, 3]); guns.push(['pole', 3, 6, 0], ['pole', 8, 6, 0], ['lamp', 7, 4, 0]);
    for (let x = 0; x < 13; x++) { gate.push([x === 6 ? 'gate' : 'wall', x, 2, 0]); if (x < 5 || x > 7) gate.push(['razor', x, 0, 0]); } for (const x of [2, 3, 9, 10]) gate.push(['step', x, 3, 0]);
    return [{ name: 'Smelter, 8 furnaces', note: 'Ore in along the middle belt, plates out on both sides', ents: smelter }, { name: 'Power, 4 generators', note: 'Coal in along the middle belt. Load the first ones by hand', ents: power }, { name: 'Gun line, 3 autoguns', note: 'Rounds in along the back belt', ents: guns }, { name: 'Wall with a gate', note: 'Razor wire in front, firing steps behind', ents: gate }].map(b => ({ ...clean(b), note: b.note, ready: true }));
  }

  // ---- copying ------------------------------------------------------------------------------------------------------------------
  function inside(b) { const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), z0 = Math.min(b.z0, b.z1), z1 = Math.max(b.z0, b.z1), L = []; for (const e of F().entities.values()) if (e.gx <= x1 && e.gx + e.w > x0 && e.gz <= z1 && e.gz + e.d > z0 && okType(e.type)) L.push(e); return L; }
  function take() {
    const L = P.picked, cut = P.mode === 'cut'; P.box = null; P.picked = []; if (!L.length) { emit('build:deny', { reason: 'Nothing of yours in there' }); return; } if (L.length > MOST) { emit('build:deny', { reason: `Too much at once: ${L.length} buildings, ${MOST} at most` }); return; }
    const x0 = Math.min(...L.map(e => e.gx)), z0 = Math.min(...L.map(e => e.gz)); if (Math.max(...L.map(e => e.gx + e.w)) - x0 > SIDE || Math.max(...L.map(e => e.gz + e.d)) - z0 > SIDE) { emit('build:deny', { reason: 'Too large for one blueprint' }); return; }
    const b = { name: '', ents: L.map(e => { const u = F().ruleOf(e); return [e.type, e.gx - x0, e.gz - z0, e.rot, ...(u ? [0, u] : e.def.makes && e.recipe ? [e.recipe] : [])]; }) }; b.name = nameOf(b); clip = clean(b); if (cut) { if (G.auth === false) G.net.request('cut', { ids: L.map(e => e.id) }); else for (const e of L) F().remove(e, { silent: L.length > 12 }); } emit('plans:taken', { n: L.length, cut }); P.start('paste');
  }

  // ---- pasting ------------------------------------------------------------------------------------------------------------------
  const blank = { cells: [], cost: {}, lack: '', bad: 0, good: 0, wait: 0, reason: '', rev: 0 };
  function judge(x, z) {
    const V = P.view, ox = x - (clip.w >> 1), oz = z - (clip.h >> 1), f = F(); V.cells = clip.ents.map(([type, a, b, rot, recipe, rule]) => { const q = f.canPlace(type, ox + a, oz + b, rot, true), open = !G.unlocked || G.unlocked.has(type), ok = open && (q.ok || !!q.same || q.reason === 'Someone is standing here'); return { type, gx: ox + a, gz: oz + b, rot, recipe: recipe || null, rule, ok, same: !!q.same, reason: open ? q.reason : `Research ${BUILDINGS[type].name.toLowerCase()} first` }; });
    V.cost = {}; V.bad = V.good = 0; V.lack = V.reason = ''; for (const c of V.cells) { if (!c.ok) { V.bad++; V.reason ||= c.reason; } else if (!c.same) { V.good++; V.cost[c.type] = (V.cost[c.type] ?? 0) + 1; } } for (const k in V.cost) if (!(f.stock[k] >= V.cost[k])) V.lack ||= k; V.rev++;
  }
  function commit() {
    const L = P.view.cells.filter(c => c.ok); if (!L.some(c => !c.same || c.recipe || c.rule)) { emit('build:deny', { reason: P.view.reason || 'Already here' }); return; }
    if (G.auth === false) { G.net.request('plan', { ents: L.map(c => [c.type, c.gx, c.gz, c.rot, c.recipe ?? 0, ...(c.rule ? [c.rule] : [])]) }); emit('plans:put', { n: 0, wait: L.length, bad: P.view.bad, asked: true }); } else { const r = submit(L); emit('plans:put', { ...r, bad: P.view.bad }); } sig = '';
  }
  const later = type => G.packs.who.queue.reduce((a, q) => a + (q.recipe === type ? q.left : 0), 0);
  // Host: put down what he has on him now and remember the rest.
  function submit(L) {
    let n = 0, wait = 0, fly = 0; const short = {}; for (const c of [...L].sort((a, b) => (ORDER[a.type] ?? 5) - (ORDER[b.type] ?? 5))) { const f = F(), q = f.canPlace(c.type, c.gx, c.gz, c.rot); if (q.same) { if (c.recipe && q.ent.recipe !== c.recipe) f.setRecipe(q.ent, c.recipe); if (c.rule) f.setRule(q.ent, c.rule); continue; } if (q.ok) { if (f.place(c.type, c.gx, c.gz, c.rot, { recipe: c.recipe ?? null, rule: c.rule ?? null, silent: n > 8 })) n++; } else if ((q.lacks || q.reason === 'Someone is standing here') && todo.size < 4000) { todo.set(id(c.gx, c.gz), { type: c.type, gx: c.gx, gz: c.gz, rot: c.rot, recipe: c.recipe ?? null, rule: c.rule ?? null }); if (q.lacks && G.drones?.has(c.gx, c.gz, c.type)) fly++; else if (q.lacks) short[c.type] = (short[c.type] ?? 0) + 1; wait++; } }
    let made = 0; for (const type in short) made += G.packs.craft(G.packs.who, type, Math.max(0, short[type] - later(type))); if (wait) rev++; return { n, wait, made, fly }; // what is missing is made on the spot, as far as the parts go
  }
  function work() { // a few at a time, the cheapest question first: can we pay for it
    const f = F(), keys = [...todo.keys()]; let left = 5; for (let i = 0; i < Math.min(keys.length, 60) && left; i++) { const k = keys[(round + i) % keys.length], c = todo.get(k), q = f.canPlace(c.type, c.gx, c.gz, c.rot, true); if (q.ok) { const p = G.players.list.find(p => p.alive !== false && Math.hypot(p.pos.x - c.gx, p.pos.z - c.gz) < BY && G.packs.of(p.id).count(c.type) > 0); if (p && G.packs.as(p.id, () => f.place(c.type, c.gx, c.gz, c.rot, { recipe: c.recipe, rule: c.rule }))) { left--; todo.delete(k); rev++; if (!todo.size) emit('plans:done', {}); } } else if (!q.lacks && q.reason !== 'Someone is standing here') { todo.delete(k); rev++; } } round = keys.length ? (round + 60) % keys.length : 0;
  }

  // ---- codes ------------------------------------------------------------------------------------------------------------------------
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), pipe = async (u, S) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(S)).arrayBuffer());
  const P = {
    mode: null, box: null, picked: [], view: { ...blank }, get clip() { return clip; }, get todo() { return todo; }, get rev() { return rev; }, get lib() { return lib; }, ready: [], cost: costOf,
    start(mode) { if (mode === 'paste' && !clip) { emit('build:deny', { reason: 'Copy something first' }); return false; } if (G.state.mode !== 'play') return false; G.build.hold(); P.mode = mode; P.box = null; P.picked = []; sig = ''; P.view = { ...blank, rev: P.view.rev + 1 }; return true; },
    stop() { if (!P.mode) return; P.mode = null; P.box = null; P.picked = []; P.view = { ...blank, rev: P.view.rev + 1 }; },
    use(b) { clip = clean(b); return clip ? P.start('paste') : false; },
    turn(by = 1) { if (!clip) return; for (let i = (by + 4) & 3; i > 0; i--) { const h = clip.h; clip = { ...clip, w: clip.h, h: clip.w, ents: clip.ents.map(([t, x, z, r, ...q]) => { const d = size(t, r)[1]; return [t, h - z - d, x, (r + 1) & 3, ...q]; }) }; } sig = ''; },
    flip() { if (!clip) return; const w = clip.w; clip = { ...clip, ents: clip.ents.map(([t, x, z, r, ...q]) => { const a = size(t, r)[0], u = q[1] && t === 'splitter' && q[1][1] ? [q[0], [q[1][0], 3 - q[1][1], q[1][2], q[1][3]]] : q; return [t, w - x - a, z, r & 1 ? r : (r + 2) & 3, ...u]; }) }; sig = ''; },
    // Called by build.js instead of its own placing while a blueprint is in hand. at = {x, z, ok, dist} the cell under the pointer.
    drive(I, at) {
      const m = I.mouse, ok = at.ok && at.dist < FAR; if (m.rp || I.pressed('Escape')) { if (P.box) { P.box = null; P.picked = []; } else { G.build.cancel(); } return; }
      if (P.mode === 'paste') { if (I.pressed('KeyR')) P.turn(I.down('ShiftLeft') ? -1 : 1); if (I.pressed('KeyF')) P.flip(); if (!ok) { if (P.view.cells.length) P.view = { ...blank, rev: P.view.rev + 1 }; sig = ''; return; } const s = `${at.x},${at.z},${F().version},${Math.floor((G.time.real ?? G.time.now) * 3)}`; at0.x = at.x; at0.z = at.z; if (s !== sig) { sig = s; judge(at.x, at.z); } if (m.lp) commit(); return; }
      if (m.lp && ok) P.box = { x0: at.x, z0: at.z, x1: at.x, z1: at.z }; if (P.box) { if (ok) { P.box.x1 = Math.max(P.box.x0 - SIDE + 1, Math.min(P.box.x0 + SIDE - 1, at.x)); P.box.z1 = Math.max(P.box.z0 - SIDE + 1, Math.min(P.box.z0 + SIDE - 1, at.z)); } P.picked = inside(P.box); if (m.lr || !m.l) take(); } else P.picked = ok ? inside({ x0: at.x, z0: at.z, x1: at.x, z1: at.z }) : [];
    },
    submit, built(k) { if (todo.delete(k)) { rev++; if (!todo.size) emit('plans:done', {}); } }, queue(c) { if (todo.size < 4000) { todo.set(id(c.gx, c.gz), { rule: null, recipe: null, ...c }); rev++; } }, // for the drones: one is done, one more to do
    eraseAt(x, z) { for (const [k, c] of todo) { const [w, d] = size(c.type, c.rot); if (x >= c.gx && x < c.gx + w && z >= c.gz && z < c.gz + d) { if (G.auth === false) G.net.request('unplan', { k }); else { todo.delete(k); rev++; } return true; } } return false; },
    clear(k) { if (G.auth === false) { G.net.request('unplan', { k: k ?? '*' }); return; } if (k && k !== '*') todo.delete(k); else todo.clear(); rev++; },
    save(name, b = clip) { b = clean(b); if (!b) return false; b.name = tidy(name) || b.name; lib = [b, ...lib].slice(0, 60); store(); return true; }, rename(i, name) { if (lib[i]) { lib[i].name = tidy(name) || lib[i].name; store(); } }, forget(i) { lib.splice(i, 1); store(); },
    async code(b) { const u = new TextEncoder().encode(JSON.stringify({ name: b.name, ents: b.ents })); try { return 'OB1.' + b64(await pipe(u, new CompressionStream('deflate-raw'))); } catch { return 'OB0.' + b64(u); } },
    async read(s) { s = String(s ?? '').replace(/\s+/g, ''); if (!/^OB[01]\./.test(s) || s.length > 2e5) return null; try { const u = un64(s.slice(4)), r = s[2] === '1' ? await pipe(u, new DecompressionStream('deflate-raw')) : u; return r.length > 4e6 ? null : clean(JSON.parse(new TextDecoder().decode(r))); } catch { return null; } },
    rows: () => [...todo.values()].map(c => [c.type, c.gx, c.gz, c.rot, c.recipe ?? 0, ...(c.rule ? [c.rule] : [])]), apply(L) { todo = new Map(); for (const [type, x, z, r, q, u] of Array.isArray(L) ? L.slice(0, 4000) : []) if (okType(type)) todo.set(id(x | 0, z | 0), { type, gx: x | 0, gz: z | 0, rot: r & 3, recipe: q || null, rule: F().cleanRule(type, u) }); rev++; },
    serialize: () => P.rows(), load(d) { P.apply(d); }, reset() { P.stop(); todo.clear(); rev++; clip = null; round = 0; },
    update(dt) { if (G.state.mode !== 'play') return; if (P.mode && !G.build.active) P.stop(); if (dt <= 0 || G.auth === false) return; if ((t -= dt) > 0) return; t = EVERY; if (todo.size) work(); if (rev !== lastSent) { lastSent = rev; G.net?.tellPlans?.(P.rows()); } },
  };
  P.ready = readyMade(); G.bus.on('ent:die', ({ ent: e }) => { if (e && todo.size) todo.delete(id(e.gx, e.gz)); }); return P;
}
