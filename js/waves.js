// The assault director: how long you get to build, what comes next, from where, and when it is over.
//
// Every wave has a theme (never the same twice running) that turns the budget into a mix of roles, then into
// fireteams of 3-5 that arrive together. The mix is previewed in W.next during the build phase and re-costed as your
// factory's power draw grows and as cleared camps leave fewer in earshot (command.js, muster).
// Runs only where G.auth is true; joined clients receive next / remaining / phase from the host.
import { enlist } from './squads.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// mix = share of the budget per role; from = first wave it can appear; gates = [min, max] roads used
const THEMES = {
  probe:     { name: 'Probe',        mix: { rifleman: 2, runner: 1 }, from: 1, gates: [1, 1] },
  rush:      { name: 'Rush',         mix: { runner: 6, rifleman: 3 }, from: 2, gates: [1, 3] },
  assault:   { name: 'Assault',      mix: { rifleman: 6, runner: 2, heavy: 2, marksman: 1 }, from: 2, gates: [1, 3] },
  breach:    { name: 'Demolition',   mix: { sapper: 4, rifleman: 4, runner: 2 }, from: 3, gates: [1, 2] },
  overwatch: { name: 'Sharpshooters', mix: { marksman: 4, rifleman: 5, runner: 1.5 }, from: 5, gates: [2, 3] },
  siege:     { name: 'Siege',        mix: { grenadier: 4, rifleman: 4, marksman: 1, runner: 1 }, from: 6, gates: [1, 2] },
  gunline:   { name: 'Machine guns', mix: { heavy: 5, rifleman: 4, sapper: 2 }, from: 7, gates: [1, 3] },
  boss:      { name: 'Dredge',       mix: { rifleman: 4, runner: 2, sapper: 2, heavy: 2, marksman: 1 }, from: 10, gates: [2, 3] },
};
// Most of one role in a single wave. What the budget cannot place becomes veterans.
const CAP = { runner: w => 5 + w * .6, rifleman: w => 6 + w * .8, sapper: w => 1.5 + w * .25, marksman: w => 1 + w * .22, grenadier: w => 1 + w * .2, heavy: w => 1 + w * .28 };
const EASE = [0, 1, .85, .92]; // the first waves teach before they test
const busy = e => e.vehicle && e.firedAt > e.born && now0() - e.firedAt < 14; let now0 = () => 0; // a tank that is still shooting at you does not go home
const RUSH_AFTER = 40, WORK = 420, VANISH_AFTER = 92; // seconds after the last arrival

export function createWaves(G) {
  now0 = () => G.time.now;
  const SETS = G.cfg.SETS, setOf = p => p?.set ? SETS.find(s => s.id === p.set) : null, look = p => setOf(p) ?? THEMES[p.theme], hard = () => G.cfg.DIFFS[G.state.diff] ?? G.cfg.DIFFS.regular;
  // His own plans: one for every order you ship.
  let beat = new Set(); const due = () => SETS.find(s => !beat.has(s.id) && (G.orders?.n ?? 0) >= s.after), heat = w => G.orders?.threatAt(w) ?? w; // heat: how hard this assault is, on the scale the tables below were written for
  const C = G.cfg.WAVES, D = G.cfg.ENEMIES, S = G.state, rnd = () => G.rng(), spot = { x: 0, z: 0 }, crew = () => Math.max(1, G.players?.list.length ?? 1);
  let queue = [], last = '', FIN = null, spent = false, warned = false, elapsed = 0, tail = 0, rushed = false, replan = 0, seeds = [0, 0, 0, 0], plan = null;

  const gatesOf = () => G.world.gates?.length ? G.world.gates : [{ x: 0, z: -90, name: 'North road', yaw: Math.PI }];
  // Pick what does not change while you prepare: theme, roads and the small dice.
  function choose(wave) { const H = heat(wave);
    const set = due(), boss = set ? !!set.dredge : wave % C.bossEvery === 0 && H >= 6; let theme = set ? 'assault' : 'boss', why = '';
    if (!boss && !set) { const pool = Object.keys(THEMES).filter(k => k !== 'boss' && (k !== 'probe' || wave === 1) && THEMES[k].from <= H && k !== last), fresh = pool.filter(k => THEMES[k].from > heat(wave - 1)), adv = G.command?.advice?.() ?? { w: {} }, bag = pool.flatMap(k => Array(Math.round(2 * (adv.w[k] ?? 1))).fill(k)); theme = fresh.length ? fresh[rnd() * fresh.length | 0] : bag[rnd() * bag.length | 0] ?? 'assault'; if (!fresh.length && adv.w[theme] > 1) why = theme; } // they have been watching how you win // a new theme debuts the wave it unlocks
    const all = gatesOf().map((g, i) => i), [lo, hi] = (set ?? THEMES[theme]).gates, most = set ? hi : wave < 3 ? 1 : Math.min(hi, 1 + Math.floor(H / 3)), n = Math.min(all.length, Math.max(Math.min(lo, most), 1 + (rnd() * most | 0))), gates = []; if (wave > 3 && n < all.length && rnd() < .7) { const g = gatesOf(), w = G.command?.weakest?.(g)?.[0], i = g.indexOf(w); if (i >= 0) { gates.push(all.splice(all.indexOf(i), 1)[0]); why ||= 'side'; } } else if (wave > 2 && n < all.length) { const c = G.command?.strongest; if (c) { const g = gatesOf(), i = all.reduce((a, b) => Math.hypot(g[a].x - c.x, g[a].z - c.z) < Math.hypot(g[b].x - c.x, g[b].z - c.z) ? a : b); gates.push(all.splice(all.indexOf(i), 1)[0]); why ||= 'camp'; } } while (gates.length < n) gates.push(all.splice(rnd() * all.length | 0, 1)[0]);
    seeds = Array.from({ length: 4 }, rnd); return { wave, theme, boss, gates, set: set?.id, why };
  }
  // Turn the choice into numbers for the factory and crew as they are right now.
  function cost(p) {
    const { wave: n, boss } = p, w = heat(n), most = hard().budget ** .8, k = 1 + .6 * (crew() - 1), set = setOf(p), mix = look(p).mix, types = Object.keys(mix).filter(t => set || D[t].from <= w), comp = {}; let elites = 0;
    if (n === 1) { comp.rifleman = Math.round(3 * k); comp.runner = Math.round((1 + Math.round(seeds[0])) * k); return { comp, elites }; }
    let money = C.budget(w) * C.signature((G.factory.signature ?? 0) + 35 * guns()) * k * (EASE[n] ?? 1) * (G.mods.defect ?? 1) * worse() * (set?.budget ?? 1) * (n > 2 ? G.command?.muster ?? 1 : 1); if (set) money = clamp(money, set.least * worse() * k, set.most * worse() * k); if (boss) { const q = Math.max(set?.dredge | 0, 1, Math.floor(w / (C.bossEvery * 2))); comp.dredge = q; money = Math.max(money * .45, money - q * D.dredge.budget); }
    const cars = set?.cars ? fielded(set.cars, w) : motors(w, money), full = money; for (const t in cars) { comp[t] = cars[t]; money -= cars[t] * D[t].budget; } money = Math.max(money, full * .5);
    let sum = 0; for (const t of types) sum += mix[t]; let left = money;
    types.forEach((t, i) => { const want = money * mix[t] / sum / D[t].budget * (.88 + .24 * seeds[i % 4]), n = clamp(Math.round(want), 1, Math.round(CAP[t](w) * most * (1 + .4 * (crew() - 1)))); comp[t] = n; left -= n * D[t].budget; });
    for (const t of ['rifleman', 'runner', 'heavy', 'sapper']) while (left > D[t].budget && D[t].from <= w && comp[t] < Math.round(CAP[t](w) * most * 1.25)) { comp[t]++; left -= D[t].budget; }
    const total = Object.values(comp).reduce((a, b) => a + b, 0); if (w > 5) elites = Math.min(Math.round(total * .4), Math.round(total * Math.min(.25, (w - 5) * .025) + Math.max(0, left) / 6)); if (set) elites = Math.max(elites, Math.round(total * set.elite)); return { comp, elites };
  }
  // Vehicles take their share of the money, biggest first. No tanks until you own something that can stop one.
  const answer = w => w >= 20 || G.unlocked?.has('mortar') || G.unlocked?.has('mine') || G.research.done.has('anvil') || G.research.done.has('tank');
  const fielded = (cars, w) => { const o = { ...cars }; if (o.gunship && !G.air?.allowed(w)) delete o.gunship; if (o.tank && !answer(w)) { o.apc = (o.apc ?? 0) + o.tank; delete o.tank; } return o; };
  function motors(w, money) { const o = {}; if (w < D.technical.from) return o; let purse = money * Math.min(.4, .07 + w * .017); for (const [t, most, odd] of [['gunship', w > 24 ? 3 : w > 19 ? 2 : 1, .6], ['tank', w > 21 ? 2 : 1, .75], ['apc', w > 18 ? 2 : 1, .6], ['armcar', 2, .75], ['technical', w > 12 ? 3 : 2, 1]]) { if (w < D[t].from || t === 'tank' && !answer(w) || t === 'gunship' && !G.air?.allowed(w) || seeds[((w | 0) + t.length) % 4] > odd) continue; const n = Math.min(most, Math.floor(purse / D[t].budget + .35)); if (n > 0) { o[t] = n; purse -= n * D[t].budget; } } return o; }
  const guns = () => ['turret', 'mortar', 'cannon', 'tesla'].reduce((n, t) => n + (G.factory.byType?.(t)?.length ?? 0), 0); // they count your guns as well as your chimneys
  const worse = () => (1 + .3 * Math.max(0, (G.story?.regime?.n ?? 1) - 1)) * hard().budget; // each government is better armed than the last
  function preview() { if (plan && !plan.set && !warned && S.phase === 'build' && due()) plan = null; plan ??= choose(S.wave + 1); plan.gates = plan.gates.filter(i => i < gatesOf().length); if (!plan.gates.length) plan.gates = [0]; const { comp, elites } = cost(plan), g = gatesOf(); W.next = { wave: plan.wave, comp, elites, gates: plan.gates.map(i => g[i].name ?? 'Road'), boss: plan.boss, theme: plan.theme, name: look(plan).name, set: plan.set, why: plan.why ?? '', sub: setOf(plan)?.sub, soldiers: plan.set ? 1e3 : soldiers(comp, heat(plan.wave)) }; }
  // How many of them are trained soldiers; the rest are irregulars. From the first wave with any, every fireteam has one to lead
  // it and every marksman is one. The Dredge brings its own crew.
  const soldiers = (comp, w) => { const share = C.trained?.(w) ?? 0; if (!share) return 0; const T = teams(comp), n = T.reduce((a, m) => a + m.length, 0); return Math.min(n, Math.max(Math.round(n * share), T.filter(m => m.some(r => r !== 'runner')).length + (comp.marksman ?? 0))); };

  // Fireteams: runners mostly keep to themselves, specialists are dealt out among riflemen.
  function teams(comp) {
    const c = { ...comp }, res = []; for (const t in c) if (D[t].vehicle || D[t].boss) delete c[t]; while ((c.runner ?? 0) >= 5) { res.push(['runner', 'runner', 'runner']); c.runner -= 3; }
    const special = []; for (const t of ['heavy', 'sapper', 'marksman', 'grenadier']) for (let i = 0; i < (c[t] ?? 0); i++) special.push(t); let rest = (c.rifleman ?? 0) + (c.runner ?? 0) + special.length, n = Math.max(1, Math.round(rest / 4)); const mixed = Array.from({ length: n }, () => []); let i = 0;
    for (const t of special) mixed[i++ % n].push(t); for (const t of ['rifleman', 'runner']) for (let k = 0; k < (c[t] ?? 0); k++) { mixed.sort((a, b) => a.length - b.length); mixed[0].push(t); } for (const m of mixed) if (m.length) res.push(m); return res;
  }
  function schedule() {
    const { comp, elites } = W.next, list = teams(comp), total = Object.values(comp).reduce((a, b) => a + b, 0), span = clamp(10 + total * 1.1, 12, 60); for (const m of list) m.key = rnd() + (m[0] === 'runner' ? 0 : .25) + (m.includes('heavy') || m.includes('grenadier') ? .3 : 0); list.sort((a, b) => a.key - b.key); queue = []; const trained = enlist(list, Math.min(list.reduce((a, m) => a + m.length, 0), W.next.soldiers));
    const surges = clamp(Math.round(list.length / 2.4), 1, 4), per = Math.ceil(list.length / surges); // two to four surges with a breath between them
    list.forEach((m, i) => { const at = surges > 1 ? Math.floor(i / per) / (surges - 1) * (span - 6) + (i % per) * 1.6 : i * 2, gate = plan.gates[i % plan.gates.length], team = { mind: m.includes('sapper') || m.includes('grenadier') || rnd() < .38 ? 'raid' : 'hunt', squad: null }; m.forEach((type, k) => queue.push({ t: at + k * .4, type, gate, side: k - (m.length - 1) / 2, team, trained: trained[i][k] })); });
    for (let i = 0; i < (comp.dredge ?? 0); i++) queue.push({ t: span * .3 + i * 8, type: 'dredge', gate: plan.gates[i % plan.gates.length], side: 0, team: { mind: 'raid', squad: null } });
    for (const t in comp) if (D[t].vehicle) for (let i = 0; i < comp[t]; i++) queue.push({ t: t === 'technical' ? 2 + i * 7 : span * .22 + i * 9 + (t === 'tank' ? 8 : 0), type: t, gate: plan.gates[(i + 1) % plan.gates.length], side: 0, trained: true, motor: true, team: { mind: t === 'technical' ? 'hunt' : 'raid', squad: null } });
    let left = elites; for (const kind of [true, false]) { const pool = queue.filter(q => !D[q.type].boss && !q.motor && q.trained === kind); while (left > 0 && pool.length) { left--; pool.splice(rnd() * pool.length | 0, 1)[0].elite = true; } } // veterans are soldiers first
    queue.sort((a, b) => a.t - b.t);
  }
  // Bring one man in on his road, or on the next one along if somebody is camping it.
  function release(q) {
    const gates = gatesOf(); let g = gates[q.gate] ?? gates[0]; const near = h => G.players?.list.some(p => p.alive && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < 26); if (near(g)) g = gates.find(h => !near(h)) ?? g;
    const c = G.world.corePos ?? { x: 0, z: 0 }, dx = g.x - c.x, dz = g.z - c.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, a = q.side * 1.6, b = rnd() * 3; let x = g.x - uz * a + ux * b, z = g.z + ux * a + uz * b; if (G.enemies.nav?.free(x, z, spot)) { x = spot.x; z = spot.z; }
    if (q.motor) { x = g.x; z = g.z; } if (D[q.type].air) { const t = rnd() * 6.283; x = c.x + ux * 215 + Math.cos(t) * 30; z = c.z + uz * 215 + Math.sin(t) * 30; } q.team.squad ??= G.enemies.squad?.('assault', q.team.mind) ?? null; const e = G.enemies.spawn(q.type, x, z, { elite: !!q.elite, rise: false, squad: q.team.squad ?? undefined, irregular: !q.trained, hpMul: D[q.type].boss ? 1 + .6 * (crew() - 1) : 1 }); if (e?.F && rnd() < .45) e.F.men = 5; return e; // some of them bring passengers
  }

  const here = () => G.enemies.assaulting ?? G.enemies.list.length;
  // The last assault: surge after surge for as long as the transmitter is on the air, most of them making straight for it.
  const LAST = ['assault', 'rush', 'breach', 'assault', 'gunline', 'siege', 'overwatch'];
  function surge() {
    const n = FIN.n++, w = Math.max(9, heat(S.wave)) + n * .3, F = G.cfg.FINALE, k = 1 + .6 * (crew() - 1), mix = THEMES[LAST[n % LAST.length]].mix, comp = {}; let sum = 0; for (const t in mix) sum += mix[t];
    const money = C.budget(w) * F.share * (1 + n * .04) * k * worse() * (.65 + .35 * (G.command?.muster ?? 1)), cars = n % 4 === 1 ? { technical: 2 } : n % 4 === 3 ? n > 3 ? fielded({ tank: 1, technical: 1 }, w) : { armcar: 2 } : n > 5 && n % 4 === 0 ? { apc: 1 } : n > 2 && n % 4 === 2 ? fielded({ gunship: 1 }, w) : {}; for (const t in mix) comp[t] = Math.max(1, Math.round(money * mix[t] / sum / D[t].budget)); if (n % 5 === 3) comp.dredge = 1;
    const list = teams(comp), total = list.reduce((a, m) => a + m.length, 0), trained = enlist(list, Math.round(total * .7)), all = gatesOf(), g0 = rnd() * all.length | 0; plan = { wave: S.wave, theme: LAST[n % LAST.length], boss: !!comp.dredge, gates: all.map((_, i) => i) };
    list.forEach((m, i) => { const team = { mind: i % 5 < 3 ? 'core' : i % 5 === 3 ? 'raid' : 'hunt', squad: null }; m.forEach((type, j) => queue.push({ t: elapsed + i * 1.8 + j * .4, type, gate: (g0 + i % 2) % all.length, side: j - (m.length - 1) / 2, team, trained: trained[i][j], elite: trained[i][j] && rnd() < .16 })); });
    for (let i = 0; i < (comp.dredge ?? 0); i++) queue.push({ t: elapsed + 4, type: 'dredge', gate: g0, side: 0, team: { mind: 'raid', squad: null } }); for (const t in cars) for (let i = 0; i < cars[t]; i++) queue.push({ t: elapsed + 3 + i * 6, type: t, gate: (g0 + i) % all.length, side: 0, trained: true, motor: true, team: { mind: 'raid', squad: null } }); queue.sort((a, b) => a.t - b.t);
  }
  function start() {
    preview(); schedule(); last = plan.theme; S.wave = plan.wave; S.phase = 'assault'; S.timer = 0; elapsed = tail = 0; rushed = false; warned = false; W.remaining = queue.length; G.enemies.rush?.(false);
    G.bus.emit('phase', { phase: 'assault' }); G.bus.emit('wave:start', { wave: S.wave, boss: plan.boss, theme: plan.theme, name: look(plan).name, set: plan.set, sub: setOf(plan)?.sub, mood: setOf(plan)?.mood });
  }
  function clear() {
    if (spent) { spent = false; plan = null; warned = false; S.phase = 'build'; S.timer = Math.round((G.palace?.active ? Math.min(C.gapMost, C.gap + S.wave * C.gapEach) : 90) * hard().gap); W.remaining = 0; G.enemies.rush?.(false); preview(); G.bus.emit('phase', { phase: 'build' }); G.save?.write?.(); return; } // the transmitter went down: time to put it back up. Or he has heard, and it goes on as before
    const wave = S.wave, boss = !!plan?.boss, set = setOf(plan), bonus = 100 + Math.min(wave, 40) * 40 + (set ? 1500 : boss ? 1000 : 0); if (set) beat.add(set.id); G.enemies.rush?.(false); plan = null; warned = false; S.phase = 'build'; S.timer = Math.round((Math.min(C.gapMost, C.gap + wave * C.gapEach) + (boss || set ? 20 : 0)) * hard().gap * (G.mods.calm ?? 1)); W.remaining = 0; preview();
    G.streaks.add?.(bonus, set ? `${set.name} beaten` : `Assault ${wave} held`, 'wave'); G.bus.emit('phase', { phase: 'build' }); if (set) { G.packs.award({ intel: set.intel }, G.player.pos); G.bus.emit('set:clear', { id: set.id, name: set.name, intel: set.intel, grip: set.grip }); } G.bus.emit('wave:clear', { wave, bonus, set: set?.id });
  }

  // While you are at the palace nobody who has reached the factory gives up on it: they go on until something stops them.
  const atWork = e => { const t = e.te; return tail < WORK && G.palace?.active && t && t.hp > 0 && Math.hypot(t.cx - e.pos.x, t.cz - e.pos.z) < 26 && !G.players.list.some(p => p.alive && Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) < 160); };

  const W = {
    next: { wave: 1, comp: { rifleman: 3, runner: 1 }, elites: 0, soldiers: 0, gates: [], boss: false, theme: 'probe', name: 'Probe' }, remaining: 0, get queued() { return queue.length; },
    // on: everything they have, until told otherwise. off: whoever is here is the last of them. won: nobody is fighting any more.
    finale(on, won = false) {
      if (on) { queue = []; warned = false; FIN = { n: 0, t: 1.5 }; spent = true; rushed = false; elapsed = tail = 0; S.phase = 'assault'; S.timer = 0; G.enemies.rush?.(false); G.bus.emit('phase', { phase: 'assault' }); G.bus.emit('wave:start', { wave: S.wave, boss: true, last: true, name: 'Everyone he has left' }); return; }
      FIN = null; queue = []; elapsed = 0; if (won) { spent = false; plan = null; beat = new Set(); S.phase = 'build'; S.timer = 150; W.remaining = 0; preview(); G.bus.emit('phase', { phase: 'build' }); }
    }, get last() { return !!FIN; }, beaten: id => beat.has(id), get sets() { return [...beat]; }, set sets(v) { beat = new Set(Array.isArray(v) ? v : []); }, get hard() { return hard(); },
    callEarly() {
      if (G.auth === false || S.mode !== 'play' || S.phase !== 'build' || G.enemies.ready === false) return false; const bonus = Math.round(Math.max(0, S.timer) * C.earlyBonus / 10) * 10; if (bonus > 0) G.streaks.add?.(bonus, 'Called early', 'bonus'); start(); return true;
    },
    update(dt) {
      if (G.auth === false || dt <= 0) return;
      if (S.phase === 'build') {
        if ((replan -= dt) <= 0) { replan = 3; preview(); } S.timer -= dt; // also while you are at the palace: his best men are there, the rest still have your address
        if (!warned && S.timer <= 20) { warned = true; for (const i of plan.gates) { const g = gatesOf()[i]; if (g) G.enemies.nav?.prepare?.(g.x, g.z, 40); } G.bus.emit('wave:warn', { wave: W.next.wave, timer: Math.max(0, S.timer), boss: W.next.boss, name: W.next.name, set: W.next.set, mood: setOf(plan)?.mood }); }
        if (S.timer <= 0 && G.enemies.ready !== false) start(); return; // nobody marches before his body has loaded
      }
      if (FIN && (FIN.t -= dt) <= 0) { FIN.t = G.cfg.FINALE.surge; surge(); }
      elapsed += dt; let n = 0; while (queue.length && queue[0].t <= elapsed && here() < C.maxAlive && n++ < 3) if (!release(queue.shift())) break;
      const left = here(); W.remaining = queue.length + left; if (queue.length || FIN) return;
      // Nobody left to come. Stragglers give up on the players and go for the core; the last holdouts slip away.
      tail += dt; const list = G.enemies.list, boss = list.some(e => e.def.boss); if (!rushed && (tail > RUSH_AFTER || (tail > 22 && left <= 3)) && !boss) { rushed = true; G.enemies.rush?.(true); }
      if (tail > VANISH_AFTER && !boss) { const e = list.find(q => !q.sq?.home && !q.sq?.apart && !busy(q) && !atWork(q) && G.time.now - q.hurtAt > 5 && !G.players.list.some(p => p.alive && Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z) < 14)); if (e) { tail -= .8; G.enemies.squads?.remove ? G.enemies.squads.remove(e) : G.enemies.damage(e, 1e9, { src: 'streak', weapon: 'timeout', weak: true }); } }
      // Nothing holds an assault open for ever: a man wedged somewhere is written off, a Dredge that stopped is put back on the road.
      if (tail > VANISH_AFTER * 1.5 && !boss && list.length) { tail -= .8; const e = list.find(q => !q.sq?.home && !q.sq?.apart && !busy(q) && !atWork(q)); if (e) G.enemies.squads?.remove ? G.enemies.squads.remove(e) : G.enemies.damage(e, 1e9, { src: 'streak', weapon: 'timeout', weak: true }); }
      if (boss && tail > 240) { const e = list.find(q => q.def.boss), g = gatesOf()[plan?.gates?.[0] ?? 0], c = G.world.corePos ?? { x: 0, z: 0 }; tail = 150; if (e && g && G.time.now - e.hurtAt > 25 && Math.hypot(e.pos.x - (e.wasX ?? 1e9), e.pos.z - (e.wasZ ?? 1e9)) < 6 && G.enemies.nav?.free(c.x + (g.x - c.x) * .5, c.z + (g.z - c.z) * .5, spot)) { e.pos.x = spot.x; e.pos.z = spot.z; e.stuck = 0; } if (e) { e.wasX = e.pos.x; e.wasZ = e.pos.z; } }
      if (W.remaining <= 0 && !G.enemies.dying?.length) clear();
    },
    reset() { beat = new Set(); FIN = null; spent = false; queue = []; plan = null; last = ''; warned = rushed = false; elapsed = tail = replan = 0; W.remaining = 0; plan = choose(1); preview(); },
    serialize: () => ({ beat: [...beat], last, plan, seeds, timer: Math.max(30, S.timer) }),
    load(d) { if (!d) return; beat = new Set(d.beat ?? []); last = d.last ?? ''; plan = d.plan && THEMES[d.plan.theme] ? d.plan : null; if (Array.isArray(d.seeds) && d.seeds.length === 4) seeds = d.seeds; S.timer = d.timer ?? C.gap; queue = []; if (plan) S.wave = plan.wave - 1; preview(); },
  };
  W.reset();
  return W;
}
