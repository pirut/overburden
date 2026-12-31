// The story: why you are here, who is talking in your ear, and how close the government is to falling.
// Tone: a dry civil servant describing an invasion as if it were paperwork. Understated, never silly.
// Everything here is invented: the country, the office, the people.
//
//   G.story.regime      { name, short, stability 0..100, n }   n counts governments, starting at 1
//   G.story.shake(n)    a blow to its grip, which stops at FINALE.floor    drain(n) from the transmitter, true at the floor it is given    fall() the next one
//   G.story.say(id)     put a line on the radio (each id plays once per run unless it is a list)
//   serialize() / load()   host decides in co-op; net.js replicates `state()` and calls `apply()`
// Events: story:fall {regime, next} when a government gives up.
import { el, text, show, cls } from './ui-kit.js';

export const BRIEF = {
  title: 'Operation Overburden',
  lead: 'In mining, overburden is whatever sits on top of the thing you came for and has to be removed. In Tarvania, that is the government.',
  body: [
    'You are Asset 11, the one success of a military program that was officially a study of back pain. You are stronger, faster and harder to discourage than a person ought to be. Assets 1 to 10 went into consulting.',
    'You will land alone, with a knife and at best a pistol, because anything larger would have needed a form. Every other gun you build yourself. Hold your ground until President for Life Orlo Vant is no longer either of those things.',
    'The budget committee approved the invasion but not the ammunition, so you have been issued a factory.',
    'On paper you are in exports. Fill six orders, each bigger than the last, and the country will quietly stop being his. That takes thousands of crates, so it takes a very large factory, and more than one hole in the ground.',
    'Then build a transmitter the size of the problem and announce that he has resigned. He will find out when everybody else does. If he takes it badly, the palace is at the end of the longest road.',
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
  knifeonly: 'Customs have kept your luggage. They let you have the letter opener. You can make yourself a pistol.',
  gun_wasp: 'The paperwork calls that a stapler. Please keep it away from the paperwork.',
  gun_brute: 'A shotgun. For the pigeons, if anybody asks. There are no pigeons.',
  gun_kestrel: 'That is an assault rifle. You were not issued an assault rifle, and we would like that to remain true.',
  gun_hailstorm: 'We have costed that trigger. Please think of it as a subscription.',
  gun_anvil: 'The launcher is ready. The safety leaflet is in Tarvanian and mostly pictures of people running.',
  land: 'Asset 11, this is Control. Welcome to Tarvania. Officially, you are a trade delegation.',
  sign: 'That is a billboard. The government owns the sign, the agency and most of the products. Do try not to be persuaded.',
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
  gun_stork: 'The Stork is a mortar. You will not see what you hit, and neither will the people you hit.', gun_heron: 'The Heron picks its own target, more or less. It wants an engine. Try to keep it away from ours.',
  night: 'It is getting dark. They see half as far now, and jump at noises. Try not to make any.',
  camp: 'Camp cleared. The army says it was never there, which makes two of us.',
  camp3: 'Their quartermaster has asked for a transfer. So have several of the trucks.',
  died: ['You have been shot. The program built you to get over it.', 'Medically, that was fatal. Take a moment, then carry on.', 'Asset 11 is down. Asset 11 is up again. The auditors hate this.'],
  core: ['They are attacking the embassy. That is an international incident, so do stop them.', 'The embassy is taking fire. Technically, so is our deniability.'],
  power: 'Your lights are dimming. It turns out invasions run on electricity.',
  research: 'The lab has had a breakthrough. Accounting has asked it not to do that again.',
  hammer: 'Orbital support is available. It was launched as a weather satellite, if anyone asks.',
  gunship: 'Overwatch is on station. The crew would like you to know they bill by the hour.',
  listening: 'We can hear them now. Mostly they complain about the food. Their camps are on your map.',
  leaflets: 'The leaflets are going out. We kept the wording simple: “Him? Still?”',
  boilers: 'More power. The people who designed those boilers have asked not to be named.',
  informants: 'Half his general staff has offered to inform on the other half. We accepted both.',
  broadcast: 'You can build the transmitter. His resignation speech is already recorded. He is very moving in it.',
  placed: 'That is a very large antenna for a trade delegation. Keep the parts coming.',
  relay: 'A radio tower. You can now disagree with each other over much longer distances.',
  g1: { who: 'State radio', text: 'There is no foreign installation in the hills. Citizens are asked not to go near it.' },
  g2: { who: 'State radio', text: 'A state of emergency is in force. It is unrelated to the emergency.' },
  g3: { who: 'State radio', text: 'Martial law has been declared. Weddings may go ahead with a permit.' },
  g4: { who: 'State radio', text: 'Every citizen who owns a uniform is asked to put it on.' },
  r_fizk: { who: 'State radio', text: 'This bulletin was brought to you by Fizk. It is a drink.' },
  r_mutual: { who: 'State radio', text: 'Lasting Mutual reminds listeners that war counts as wear and tear.' },
  r_klem: { who: 'State radio', text: 'Fresh sea fish at Klem’s today. Please do not ask from which sea.' },
  r_air: { who: 'State radio', text: 'Tarvair apologises for yesterday’s flight, which left.' },
  r_geese: { who: 'State radio', text: 'Tonight on state television: geese. The news has been moved to a quieter month.' },
  r_korv: { who: 'State radio', text: 'Korv boots. Four ministers were wearing them when they were last seen.' },
  t_see: 'That is a town. The curfew is for everybody’s comfort, so they are all indoors being comfortable. The garrison is in the square.',
  t_free: ['The town is free. They pulled the statue down in four minutes. It had taken eleven years to put up.', 'They have asked who to thank. We said nobody. They have thanked nobody twice.', 'The mayor has resigned in your favour. We have declined, and he has resigned again to make sure.'],
  t_city: 'A whole city, and most of it still standing. State television has moved on from geese to ducks.',
  t_lost: 'They have taken a town back and stood the statue up again. It leans.',
  t_out: 'People have started coming outside. Nobody ordered it. Command has asked us to find out who is in charge of this, and it seems to be nobody.',
  t_up: 'There is a man at a window up there, and very likely another on the roof. The stairs work for both of you.',
  t_roof: 'You are on a roof. They will work out how you got there, and then they will come up the same way.',
  t_gift: 'The town has left you a crate in the square. A truck depot or a rail station there would save you the walk. There was also a cake, which we have had to impound.',
  c_call: 'That one is calling for help. It would be convenient if he were interrupted.',
  c_help: 'His friends are on their way. You might want to be somewhere solid.',
  c_raid: 'Some people with satchels are walking up to one of your buildings.',
  c_saw: 'He has seen one of your buildings and is reaching for the radio. There is still time to talk him out of it.',
  c_told: 'That report got through. It goes in the file, and then somebody comes to have a look.',
  c_convoy: 'A supply convoy is on the road. Camps grow when those arrive. They do not when those do not.',
  c_truck: 'The truck has stopped and the men are getting out. Whatever is in the back is not on any inventory we recognise.',
  c_took: 'Thank them for the supplies. The ministry will write the truck off as weather.',
  c_found: 'They have opened a new checkpoint. The sign says temporary. They all say temporary.',
  c_back: 'They have moved back into a camp you cleared. A tower or a gun standing there would discourage them.',
  c_grow: 'Their camps are getting bigger. Every truck that gets through brings more tents, more men and more signs.',
  c_hunt: 'They have sent specialists, for you personally. Do try to be flattered.',
  v_technical: 'They have bolted a machine gun to a pickup. It is made of tin. Shoot the tin.',
  v_armcar: 'Armoured car. Your rifle will only annoy it. The .50, grenades and mines will do more than that.',
  v_apc: 'That is a troop carrier, with five more of them in the back. It would be tidier if they never got out.',
  v_tank: 'He has sent a tank. Explosives for the front, anything you like for the engine at the back, and do not stand still.',
  v_tankdown: 'One tank fewer. The ministry of defence has asked whether we kept the receipt.',
  v_gunship: 'Helicopter. He was supposed to have sold those. Anti-air guns and Herons reach it, and so does a rifle, if you have the time.',
  a_first: 'Those are shells. He has a gun in one of the camps and it can reach us. Every salvo tells us a little more about where it is.', a_found: 'That is the gun. It is on your map. Shell it back, fly there or walk in, but make it stop.', a_down: 'Their gun has stopped. They will find another one eventually. They always do.',
  a_mine: 'You have built a howitzer. Officially it is a very long telescope. Open the map and point it at something.', a_blind: 'Nobody can see where those are landing. Put somebody near, or a radio tower, and they will land closer together.', a_catch: 'You are shooting down artillery shells with a machine gun. I have written that down twice.',
  v_aagun: 'That gun points up. Somebody told them about your helicopter. Take it on foot, or go round.',
  v_mineheli: 'Your Pelican is on the pad. Four seats, room for one crate, and very little armour. It is a delivery van with ambition.',
  v_minedown: 'You are going down. Try to do it slowly.', v_theirsdown: 'That one is not going back to the shop.', airwarn: 'Anti-air ahead of you. Go round it, or land and walk.',
  v_mine: 'The armoured car is ready. For customs purposes it is a delivery van.',
  v_minetank: 'It is a tank. We have listed it as a tractor with opinions. Do enjoy yourself.',
  s_crackdown: 'He has called out the regular army. All of it, by the sound of things. Expect them on every road.',
  c_crackdown: 'The army has gone back to barracks to think about it. They left some paperwork behind.',
  s_night: 'They are coming after dark, with explosives. Apparently it is less embarrassing if nobody can see.',
  c_night: 'State television says it was a quiet night. Our microphones disagree.',
  s_blockade: 'He is blocking the roads, with every car the police own. Somebody has welded things to them.',
  c_blockade: 'The blockade has been towed. The invoice went to the palace.',
  s_broom: 'Operation Clean Broom. It has its own logo. There is an excavator on the logo, so do look out for that.',
  c_broom: 'The broom is in several pieces. They have cancelled the commemorative stamp.',
  s_armour: 'He is sending the armoured division. Three tanks. It was four, but one is a monument and would not start.',
  c_armour: 'He has no tanks now. The monument is being asked to volunteer.',
  o_open: 'Now, the business. We have put you down as an exporter. The first order is rifles, for some hunting clubs. Build an export terminal and fill it.',
  o_arms: 'The hunting clubs are delighted. Hunting season has been brought forward and the quarry has been narrowed down.',
  o_radio: 'They can hear us in every kitchen. We opened with the weather. It is the first forecast they have had that mentions rain.',
  o_power: 'The provinces have their lights back. From space it looks like a country. He is said to be furious about the bill.',
  o_press: 'There are four hundred newspapers this morning. All of them are rude. Two are rude in verse.',
  o_vote: 'Ballot machines in every village hall. People keep pressing the second button just to see it light up.',
  o_state: 'The new ministries are up. There were some screws left over, which is normal. That was the last order. Now build the transmitter.',
  half: 'Half the order is out of the door. The customs officer has stopped counting and started waving.',
  freight: 'Your trucks are on the road. They are exactly like his trucks, except that the drivers are being paid.',
  track: 'The first new railway in this country since 1988. We have told the press it is a heritage project.',
  tunnel: 'You have put a hole through a mountain. The geologist asked whether there was a permit. There is now.',
  train: 'The train has left on time. People have come out to look. Several of them are crying.',
  trainin: 'It has arrived, and nobody stole it. Statistically, that makes you the best minister of transport they have had.',
  traingone: 'We have lost the train. The official line is that it is running late.',
  trainkill: 'He was standing on the line. There was a sign. The sign was also hit by the train.',
  blast: 'We have informed the ministry of the environment that the mountain left by itself.',
  board: 'You are riding your own railway. No ticket will be requested.',
  sunny: 'Solar panels. The ministry of coal has asked us to tell you that the sun is foreign.',
  turbine: 'That turbine is louder than the war. The neighbours have written a very polite letter.',
  bauxite: 'Bauxite. Red, heavy, and his cousin used to own all of it. Used to.',
  truckgone: 'We have lost a truck. The driver is walking home and has some remarks about the escort.',
  oil: 'Oil. We are of course shocked to find any here. Do carry on.',
  s_guard: 'That is the Presidential Guard. Matching boots, matching watches, and nowhere else to be.',
  c_guard: 'The Guard has stood down. There is nobody left between you and the microphone.',
  up: 'It is up. Give it power and start whenever you like. Everyone he has left will come to object.',
  air: 'You are on the air. He is watching himself resign on television. He looks surprised.',
  air50: 'The navy has stopped answering. They are landlocked, but still.',
  air15: 'The palace staff are leaving with the furniture. He is staying with the chair. Nearly there.',
  heard: 'He has heard that he has resigned, and says he has not. He is in the palace in Vantopol with the best of what he has left. Somebody will have to go and ask him. The rest still have the address of the factory.',
  p_home: 'They are at the factory. I mention it because you are not.',
  p_near: 'That is the capital. The statue is bigger here and so is the garrison. There is a rifle in every window he could find a rifle for.',
  p_lot: 'More of them. He is sending out the people who carry his umbrella.',
  p_doors: 'The front doors are open. We did not have a key, so we used the other thing. His office is up the stairs.',
  p_him: 'That is him, behind the desk. He is unarmed. He has a pen. Let him use it.',
  p_away: 'You have left the square, and they have taken it back. They are very tidy about it.',
  weak: 'The picture is going. It needs more power, or fewer machines asking for it.',
  offair: 'We have lost the transmitter. Viewers are being shown a programme about geese. Build it again.',
  mastlost: 'That was the transmitter. Some of it can be saved. Most of it is in the next field.',
  floor: 'He is down to the capital and will not budge. Somebody has to tell the country he has gone. Then he will have.',
  won: ['He has resigned. He would like it noted that it was his idea.', 'Another one gone. The palace has stopped changing the locks.'],
  low50: 'Half the cabinet has resigned. The other half has discovered family abroad.',
  low20: 'The palace has ordered moving boxes. A lot of moving boxes.',
};
const PRESS = [
  '“We have no record of an Asset 11, a factory, or a country.”', '“Reports of an invasion are premature, and also over.”',
  '“The trade delegation has concluded its visit.”', '“We are reviewing our policy on back pain.”',
];
export const LETTER = ['“He leaves to spend more time with his money.”', '“The president has resigned, and is as surprised as anyone.”', '“We look forward to working with whoever is left.”'];

export function createStory(G) {
  const who = el('b', '', 'Control'), line = el('span'), box = el('div', 'radio', who, line); box.hidden = true; box.setAttribute('role', 'status'); document.getElementById('ui')?.append(box);
  let said = {}, queue = [], t = 0, gap = 0, hurtAt = -99, st = { n: 1, stability: 100 };
  const name = () => REGIMES[(st.n - 1) % REGIMES.length], solo = () => G.state.mode === 'play';
  const pick = v => Array.isArray(v) ? v[Math.random() * v.length | 0] : v;

  const S = {
    get regime() { const r = name(); return { ...r, stability: st.stability, n: st.n }; },
    press: () => pick(PRESS),
    say(id, delay = 0) { const L = LINES[id]; if (!L || (said[id] && !Array.isArray(L))) return; said[id] = 1; const l = pick(L); queue.push({ text: l.text ?? l, who: l.who, at: G.time.now + delay }); if (queue.length > 3) queue.splice(1, queue.length - 3); },
    // Every assault you hold and camp you clear costs the government some of its nerve.
    shake(amount) {
      if (!G.auth || !(amount > 0) || G.finale?.on) return; const floor = Math.max(G.cfg.FINALE.floor, G.orders?.floor ?? 0), before = st.stability; st.stability = Math.min(before, Math.max(floor, before - amount * (G.mods.grip ?? 1)));
      if (before > 50 && st.stability <= 50) S.say('low50', 6); if (before > floor && st.stability <= floor && floor <= G.cfg.FINALE.floor) S.say('floor', 7);
    },
    // On the air: straight down, no floor. True when there is nothing left.
    drain(amount, floor = 0) { const before = st.stability; st.stability = Math.max(Math.min(floor, before), before - amount); if (before > 50 && st.stability <= 50) S.say('air50'); if (before > 15 && st.stability <= 15) S.say('air15'); return st.stability <= floor; },
    fall, rally(to) { if (G.auth && st.stability < to) st.stability = to; }, // off the air: some of them change their minds back
    state: () => ({ ...st }),
    apply(o) { if (!o) return; if (o.n > st.n) announce(name(), REGIMES[(o.n - 1) % REGIMES.length]); st = { n: Math.max(1, o.n | 0), stability: Math.min(100, Math.max(0, +o.stability || 0)) }; },
    serialize: () => ({ ...st, said }), load(o) { if (!o) return; st = { n: Math.max(1, o.n | 0), stability: Math.min(100, Math.max(0, +o.stability || 0)) }; said = { ...o.said }; },
    reset() { heir = null; st = { n: 1, stability: 100 }; said = {}; queue = []; t = gap = 0; show(box, false); },
    update(dt) {
      if (!solo()) { show(box, false); return; } if (G.ui?.loud) return; if (t > 0) { t -= dt; cls(box, 'out', t < .4); if (t <= 0) { show(box, false); gap = 1.2; } return; }
      if ((gap -= dt) > 0 || !queue.length || queue[0].at > G.time.now) return; const q = queue.shift(); text(who, q.who ?? 'Control'); cls(box, 'state', q.who); text(line, q.text); show(box, true); cls(box, 'out', false); t = 2.6 + q.text.length * .048; G.audio?.play?.('radio', { vol: .5 });
    },
  };
  let heir = null; // whoever took over, announced once you decide to stay
  function fall() { const old = name(); st = { n: st.n + 1, stability: 100 }; announce(old, name()); }
  function announce(old, next) { G.orders?.again();
    queue = []; t = 0; gap = 0; for (const id of ['v_technical', 'v_armcar', 'v_apc', 'v_tank', 'v_tankdown', 'v_mine', 'v_minetank', 'v_mineheli', 'v_minedown', 'v_theirsdown', 'v_gunship', 'v_aagun', 'airwarn', 'a_first', 'a_found', 'a_down', 'a_mine', 'a_blind', 'a_catch', 'g1', 'g2', 'g3', 'g4', 's_crackdown', 'c_crackdown', 's_night', 'c_night', 's_guard', 'c_guard', 's_blockade', 'c_blockade', 's_broom', 'c_broom', 's_armour', 'c_armour', 'low50', 'floor', 'air', 'air50', 'air15', 'weak', 'offair', 'heard', 'p_near', 'p_lot', 'p_doors', 'p_him', 'p_home', 'p_away']) delete said[id]; S.say('won', .4); heir = next;
    G.bus.emit('story:fall', { regime: old, next }); G.bus.emit('medal', { name: 'Regime change' });
  }

  G.bus.on('mode', ({ mode, prev }) => { if (mode === 'play' && prev === 'over' && heir) { queue = [{ text: `There is a new one: ${heir.name}. We like this one even less.`, at: G.time.now + 1.5 }]; t = 0; heir = null; } });
  const on = (e, f) => G.bus.on(e, d => { if (G.state.mode === 'play') f(d ?? {}); });
  G.bus.on('mode', ({ mode, prev }) => { if (mode === 'play' && prev === 'infil' && (G.state.wave | 0) === 0) { S.say('land', 1.5); if (!G.arms.has('sidekick')) S.say('knifeonly', 7); } });
  on('place', ({ ent, silent }) => { if (silent) return; if (ent?.type === 'drill') S.say('drill', 2); if (ent?.type === 'turret') S.say('turret', 2); if (ent?.type === 'solar') S.say('sunny', 2); if (ent?.type === 'turbine') S.say('turbine', 3); if (ent?.type === 'radio' && G.net?.online) S.say('relay', 2); });
  on('craft', ({ item }) => { if (item === 'rounds') S.say('rounds', 1); if (item === 'crude') S.say('oil', 1.5); if (item === 'bauxite') S.say('bauxite', 1.5); });
  on('order:done', ({ id }) => S.say(`o_${id}`, 2)); on('order:put', () => { if ((G.orders?.frac ?? 0) >= .5) S.say('half', 1); }); on('freight:go', () => S.say('freight', 1)); on('freight:lost', () => S.say('truckgone', 2));
  on('rail:lay', () => { S.say('track', 1.5); if ([...G.rails.segs.values()].some(s => s.k.includes(2))) S.say('tunnel', 5); }); on('land:done', () => S.say('blast', 1)); on('rail:go', () => S.say('train', 2)); on('rail:in', () => S.say('trainin', 2)); on('rail:lost', () => S.say('traingone', 2)); on('rail:board', () => S.say('board', 3)); on('enemy:kill', ({ src }) => { if (src === 'train') S.say('trainkill', 2); });
  on('gun:take', ({ id }) => S.say(`gun_${id}`, 2)); on('biome', () => S.say('climate', 3));
  on('wave:warn', ({ wave, set }) => { if (set) { S.say(`s_${set}`); return; } if (wave === 1) S.say('warn1'); if (wave === 4) S.say('army'); if (wave % G.cfg.WAVES.bossEvery === 0) S.say('dredge'); });
  on('command:level', ({ level }) => S.say(`g${level}`, 3)); on('enemy:backup', () => S.say('c_help', .5)); on('convoy:go', ({ seen }) => { if (seen) S.say('c_convoy', 1); });
  on('enemy:spawn', ({ enemy: e }) => { if (e?.vehicle && G.state.mode === 'play') S.say(`v_${e.type}`, 2.5); }); on('enemy:kill', ({ enemy: e }) => { if (e?.type === 'tank') S.say('v_tankdown', 2); }); on('veh:ready', ({ kind }) => S.say(kind === 'tank' ? 'v_minetank' : kind === 'heli' ? 'v_mineheli' : 'v_mine', 1)); on('air:down', ({ mine }) => S.say(mine ? 'v_minedown' : 'v_theirsdown', mine ? 0 : 2)); on('air:warn', () => S.say('airwarn', 0)); on('arty:warn', () => S.say('a_first', 1)); on('arty:found', () => S.say('a_found', 2)); on('arty:down', () => S.say('a_down', 2)); on('arty:catch', () => S.say('a_catch', 3)); on('place', ({ ent, silent }) => { if (ent?.type === 'howitzer' && !silent) S.say('a_mine', 2); }); on('arty:order', ({ x, z }) => { if (!G.arty.can(x, z).seen) S.say('a_blind', 6); });
  on('set:clear', ({ id, grip }) => { S.say(`c_${id}`, 4); S.shake(grip ?? 5); });
  on('wave:clear', ({ wave, set }) => { if (!set) S.say({ 1: 'clear1', 2: 'clear2', 5: 'clear5' }[wave], 4); S.shake(1.2 + Math.min(1.8, wave * .12)); });
  on('night', ({ on: dark }) => { if (dark) S.say('night', 6); });
  on('camp:clear', ({ level = 1, town }) => { if (!town) S.say((G.state.camps | 0) >= 3 ? 'camp3' : 'camp', 3); S.shake(1.6 + level * 1.2); });
  on('enemy:kill', ({ enemy }) => { if (enemy?.def?.boss) { S.say('dredged', 3); S.shake(3); } });
  on('player:die', () => S.say('died', .8));
  on('wave:start', () => { if (G.palace?.active && Math.hypot(G.player.pos.x, G.player.pos.z) > 300) S.say('p_home', 2); });
  on('core:hurt', () => { if (G.time.now - hurtAt > 60) S.say('core'); hurtAt = G.time.now; });
  on('power:low', () => S.say('power', 1)); on('research:done', ({ id }) => { if (LINES[id]) S.say(id, 1.5); else S.say('research', 2); });
  on('finale:stage', ({ stage }) => { if (stage >= 3) S.say('up', 1); }); on('finale:start', () => { queue = []; S.say('air', 1.5); }); on('finale:off', ({ why }) => { if (why === 'lost') S.say('offair', 1); if (why === 'heard') { queue = []; S.say('heard', 1.5); } }); on('palace:stage', ({ stage, n, back }) => { if (back) S.say('p_away', 1); S.say(['', '', n > 1 ? 'p_lot' : 'p_near', 'p_doors', 'p_him'][stage], .5); });
  on('streak:ready', ({ id }) => { if (id === 'hammer') S.say('hammer'); }); on('streak:use', ({ id }) => { if (id === 'gunship') S.say('gunship'); });
  return S;
}
