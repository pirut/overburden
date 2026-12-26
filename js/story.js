// The story: why you are here, who is talking in your ear, and how close the government is to falling.
// Tone: a dry civil servant describing an invasion as if it were paperwork. Understated, never silly.
// Everything here is invented: the country, the office, the people.
//
//   G.story.regime      { name, short, stability 0..100, n }   n counts governments, starting at 1
//   G.story.say(id)     put a line on the radio (each id plays once per run unless it is a list)
//   serialize() / load()   host decides in co-op; net.js replicates `state()` and calls `apply()`
// Events: story:fall {regime, next} when a government gives up.
import { el, text, show, cls } from './ui-kit.js';

export const BRIEF = {
  title: 'Operation Overburden',
  lead: 'In mining, overburden is whatever sits on top of the thing you came for and has to be removed. In Tarvania, that is the government.',
  body: [
    'You are Asset 11, the one success of a military program that was officially a study of back pain. You are stronger, faster and harder to discourage than a person ought to be. Assets 1 to 10 went into consulting.',
    'You will land alone, hold your ground, and keep embarrassing President for Life Orlo Vant until he resigns or runs out of army.',
    'The budget committee approved the invasion but not the ammunition, so you have been issued a factory.',
  ],
  small: 'Your landing core is legally an embassy. If it falls, we have never heard of you.',
};

const REGIMES = [
  { name: 'President for Life Orlo Vant', short: 'Vant' },
  { name: 'Acting President Lida Vant, his sister', short: 'The other Vant' },
  { name: 'General Harn Corso, who was just passing', short: 'Corso' },
  { name: 'The Committee for Lasting Stability, founded this morning', short: 'The Committee' },
  { name: 'Orlo Vant again, by popular demand of Orlo Vant', short: 'Vant, again' },
];

const LINES = {
  land: 'Asset 11, this is Control. Welcome to Tarvania. Officially, you are a trade delegation.',
  climate: 'Tarvania has seven climates and one export. We are here about the export.',
  drill: 'That is a mining drill. Good. Legal says it only counts as looting if you leave.',
  rounds: 'You are making your own ammunition. Procurement is furious. Do carry on.',
  turret: 'An unattended machine gun. Somebody should tell it the rules of engagement. We have not.',
  warn1: 'The locals are coming to ask about your permits. They are bringing rifles.',
  clear1: 'Well handled. State television is reporting a gas leak.',
  clear2: 'State television is now reporting several gas leaks.',
  army: 'Those are regular army. Somebody has been reading our press releases.',
  clear5: 'The palace says everything is under control. It has said so nine times today.',
  dredge: 'They have put armour on an excavator. I would call it desperate if it were smaller.',
  dredged: 'The excavator is down. The manufacturer says this is not covered.',
  camp: 'Camp cleared. The army says it was never there, which makes two of us.',
  camp3: 'Their quartermaster has asked for a transfer. So have several of the trucks.',
  died: ['You have been shot. The program built you to get over it.', 'Medically, that was fatal. Take a moment, then carry on.', 'Asset 11 is down. Asset 11 is up again. The auditors hate this.'],
  core: ['They are attacking the embassy. That is an international incident, so do stop them.', 'The embassy is taking fire. Technically, so is our deniability.'],
  power: 'Your lights are dimming. It turns out invasions run on electricity.',
  research: 'The lab has had a breakthrough. Accounting has asked it not to do that again.',
  hammer: 'Orbital support is available. It was launched as a weather satellite, if anyone asks.',
  gunship: 'Overwatch is on station. The crew would like you to know they bill by the hour.',
  low50: 'Half the cabinet has resigned. The other half has discovered family abroad.',
  low20: 'The palace has ordered moving boxes. A lot of moving boxes.',
};
const FELL = 'That is it. The government has fallen. Congratulations are being drafted.';
const PRESS = [
  '“We have no record of an Asset 11, a factory, or a country.”', '“Reports of an invasion are premature, and also over.”',
  '“The trade delegation has concluded its visit.”', '“We are reviewing our policy on back pain.”',
];

export function createStory(G) {
  const who = el('b', '', 'Control'), line = el('span'), box = el('div', 'radio', who, line); box.hidden = true; box.setAttribute('role', 'status'); document.getElementById('ui')?.append(box);
  let said = {}, queue = [], t = 0, gap = 0, hurtAt = -99, st = { n: 1, stability: 100 };
  const name = () => REGIMES[(st.n - 1) % REGIMES.length], solo = () => G.state.mode === 'play';
  const pick = v => Array.isArray(v) ? v[Math.random() * v.length | 0] : v;

  const S = {
    get regime() { const r = name(); return { ...r, stability: st.stability, n: st.n }; },
    press: () => pick(PRESS),
    say(id, delay = 0) { const L = LINES[id]; if (!L || (said[id] && !Array.isArray(L))) return; said[id] = 1; queue.push({ text: pick(L), at: G.time.now + delay }); if (queue.length > 3) queue.splice(1, queue.length - 3); },
    // Every assault you hold and camp you clear costs the government some of its nerve.
    shake(amount) {
      if (!G.auth || !(amount > 0)) return; const before = st.stability; st.stability = Math.max(0, st.stability - amount);
      if (before > 50 && st.stability <= 50) S.say('low50', 6); if (before > 20 && st.stability <= 20) S.say('low20', 6); if (st.stability <= 0) fall();
    },
    state: () => ({ ...st }),
    apply(o) { if (!o) return; if (o.n > st.n) announce(name(), REGIMES[(o.n - 1) % REGIMES.length]); st = { n: Math.max(1, o.n | 0), stability: Math.min(100, Math.max(0, +o.stability || 0)) }; },
    serialize: () => ({ ...st, said }), load(o) { if (!o) return; st = { n: Math.max(1, o.n | 0), stability: Math.min(100, Math.max(0, +o.stability || 0)) }; said = { ...o.said }; },
    reset() { st = { n: 1, stability: 100 }; said = {}; queue = []; t = gap = 0; show(box, false); },
    update(dt) {
      if (!solo()) { show(box, false); return; } if (t > 0) { t -= dt; cls(box, 'out', t < .4); if (t <= 0) { show(box, false); gap = 1.2; } return; }
      if ((gap -= dt) > 0 || !queue.length || queue[0].at > G.time.now) return; const q = queue.shift(); text(line, q.text); show(box, true); cls(box, 'out', false); t = 2.6 + q.text.length * .048; G.audio?.play?.('radio', { vol: .5 });
    },
  };
  function fall() { const old = name(); st = { n: st.n + 1, stability: 100 }; announce(old, name()); }
  function announce(old, next) {
    queue = []; t = 0; queue.push({ text: FELL, at: G.time.now + 4 }, { text: `There is a new one: ${next.name}. We like this one even less.`, at: G.time.now + 12 });
    G.bus.emit('story:fall', { regime: old, next }); G.bus.emit('medal', { name: 'Regime change' }); if (G.auth) G.streaks?.add?.(5000, 'Government overthrown', 'wave');
  }

  const on = (e, f) => G.bus.on(e, d => { if (G.state.mode === 'play') f(d ?? {}); });
  G.bus.on('mode', ({ mode, prev }) => { if (mode === 'play' && prev === 'infil' && (G.state.wave | 0) === 0) S.say('land', 1.5); });
  on('place', ({ ent, silent }) => { if (silent) return; if (ent?.type === 'drill') S.say('drill', 2); if (ent?.type === 'turret') S.say('turret', 2); });
  on('craft', ({ item }) => { if (item === 'rounds') S.say('rounds', 1); });
  on('biome', () => S.say('climate', 3));
  on('wave:warn', ({ wave }) => { if (wave === 1) S.say('warn1'); if (wave === 4) S.say('army'); if (wave % G.cfg.WAVES.bossEvery === 0) S.say('dredge'); });
  on('wave:clear', ({ wave }) => { S.say({ 1: 'clear1', 2: 'clear2', 5: 'clear5' }[wave], 4); S.shake(4 + Math.min(6, wave * .4)); });
  on('camp:clear', ({ level = 1 }) => { S.say((G.state.camps | 0) >= 3 ? 'camp3' : 'camp', 3); S.shake(3 + level * 2); });
  on('enemy:kill', ({ enemy }) => { if (enemy?.def?.boss) { S.say('dredged', 3); S.shake(8); } });
  on('player:die', () => S.say('died', .8));
  on('core:hurt', () => { if (G.time.now - hurtAt > 60) S.say('core'); hurtAt = G.time.now; });
  on('power:low', () => S.say('power', 1)); on('research:done', () => S.say('research', 2));
  on('streak:ready', ({ id }) => { if (id === 'hammer') S.say('hammer'); }); on('streak:use', ({ id }) => { if (id === 'gunship') S.say('gunship'); });
  return S;
}
