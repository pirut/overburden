// OVERBURDEN: every tunable number and every shared name lives here.
// Units are metres, seconds, kilowatts, hit points. Directions: 0=+X 1=+Z 2=-X 3=-Z.

export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// Art direction. Friendly = bone white + safety orange + cool white light.
// Hostile = near-black gunmetal + crimson light. World = frozen basalt at dawn.
export const PAL = {
  bone: 0xd9d4c7, orange: 0xe8590c, orangeDeep: 0xa83c06, steel: 0x7d858c, gun: 0x23272b, black: 0x111315,
  rubber: 0x17181a, hazard: 0xf0b400, glass: 0x0c1a22, copper: 0xb5622f, brass: 0xb08a3a,
  lightCool: 0xbfe6ff, lightWarm: 0xffb066, lightGood: 0x7dffb0, lightBad: 0xff2a1f,
  hostile: 0x1a1c20, hostile2: 0x33363c, crimson: 0xff2418,
  basalt: 0x2b2e33, snow: 0xe8eef4, rust: 0x7a4326,
};

export const ITEMS = {
  iron_ore:     { name: 'Iron ore',      shape: 'ore',   color: 0x7b8ea0, hud: '#8fa6ba' },
  copper_ore:   { name: 'Copper ore',    shape: 'ore',   color: 0xc0673a, hud: '#d9804e' },
  coal:         { name: 'Coal',          shape: 'ore',   color: 0x1b1b1f, hud: '#6b6b75' },
  scrap:        { name: 'Scrap',         shape: 'ore',   color: 0x4d4a52, hud: '#a59cae' },
  iron_plate:   { name: 'Iron plate',    shape: 'plate', color: 0xb9c4cd, hud: '#c9d5de' },
  copper_plate: { name: 'Copper plate',  shape: 'plate', color: 0xd9824f, hud: '#ee9a66' },
  steel:        { name: 'Steel',         shape: 'plate', color: 0x6f7f92, hud: '#8ea3bb' },
  gear:         { name: 'Gear',          shape: 'gear',  color: 0xa9b1b8, hud: '#b9c2ca' },
  wire:         { name: 'Wire',          shape: 'coil',  color: 0xe08a4a, hud: '#f0a567' },
  circuit:      { name: 'Circuit',       shape: 'board', color: 0x2f8f56, hud: '#58c983' },
  rounds:       { name: 'Rifle rounds',  shape: 'box',   color: 0xc9a13b, hud: '#e6bf55' },
  shells:       { name: 'Shotgun shells',shape: 'box',   color: 0xb23a2e, hud: '#e0685b' },
  rockets:      { name: 'Rockets',       shape: 'tube',  color: 0x6d7a4a, hud: '#a6b878' },
  sci_red:      { name: 'Field data',    shape: 'flask', color: 0xe0452f, hud: '#ff6d57' },
  sci_blue:     { name: 'Combat data',   shape: 'flask', color: 0x3f8fe0, hud: '#6db4ff' },
};
export const AMMO_PER_BOX = { rounds: 20, shells: 6, rockets: 1 }; // bullets in one crafted item

export const RECIPES = {
  // furnace: picked automatically from what arrives
  iron_plate:   { at: 'furnace',   in: { iron_ore: 1 },   out: { iron_plate: 1 },   time: 1.1 },
  copper_plate: { at: 'furnace',   in: { copper_ore: 1 }, out: { copper_plate: 1 }, time: 1.1 },
  steel:        { at: 'furnace',   in: { iron_plate: 3 }, out: { steel: 1 },        time: 4 },
  recycle:      { at: 'furnace',   in: { scrap: 2 },      out: { iron_plate: 1 },   time: 1.4 },
  // assembler: the player picks
  gear:         { at: 'assembler', in: { iron_plate: 2 },                         out: { gear: 1 },    time: 1 },
  wire:         { at: 'assembler', in: { copper_plate: 1 },                       out: { wire: 2 },    time: 0.8 },
  circuit:      { at: 'assembler', in: { iron_plate: 1, wire: 3 },                out: { circuit: 1 }, time: 1.6 },
  rounds:       { at: 'assembler', in: { iron_plate: 1, copper_plate: 1 },        out: { rounds: 1 },  time: 1.2 },
  shells:       { at: 'assembler', in: { copper_plate: 1, iron_plate: 1, coal: 1 }, out: { shells: 1 },time: 1.6 },
  rockets:      { at: 'assembler', in: { steel: 1, circuit: 1, coal: 2 },         out: { rockets: 1 }, time: 4 },
  sci_red:      { at: 'assembler', in: { copper_plate: 1, gear: 1 },              out: { sci_red: 1 }, time: 3 },
  sci_blue:     { at: 'assembler', in: { circuit: 1, steel: 1 },                  out: { sci_blue: 1 },time: 5 },
};

// size = [w,d] cells at rot 0. power>0 draws, power<0 supplies (kW).
export const BUILDINGS = {
  core:      { name: 'Embassy core',   size: [5, 5], hp: 3000, power: -140, supply: 9, solid: true, height: 9, hidden: true,
               desc: 'Legally an embassy. Everything delivered here joins your stock. Lose it and none of this happened.' },
  belt:      { name: 'Conveyor',      size: [1, 1], hp: 60,  cost: { iron_plate: 1 }, cat: 'logistics', key: '1', drag: true, height: 0.35, speed: 1.6,
               desc: 'Carries items the way it points. Feeds straight into any machine it faces.' },
  splitter:  { name: 'Splitter',      size: [1, 1], hp: 90,  cost: { iron_plate: 4, gear: 1 }, cat: 'logistics', height: 0.6, speed: 1.6,
               desc: 'Shares items evenly between ahead, left and right.' },
  tunnel:    { name: 'Tunnel belt',   size: [1, 1], hp: 90,  cost: { iron_plate: 5, gear: 1 }, cat: 'logistics', height: 0.6, speed: 1.6, reach: 6,
               desc: 'Place an entrance, then an exit up to 6 tiles on. Items pass underneath.' },
  inserter:  { name: 'Loader arm',    size: [1, 1], hp: 80,  cost: { iron_plate: 1, gear: 1 }, power: 4, cat: 'logistics', key: '2', height: 1.2, swing: 0.58,
               desc: 'Takes from the tile behind it and drops on the tile in front.' },
  chest:     { name: 'Crate',         size: [1, 1], hp: 160, cost: { iron_plate: 6 }, cat: 'logistics', height: 0.9, solid: true, capacity: 200,
               desc: 'Buffers up to 200 items. Loader arms can empty it.' },
  drill:     { name: 'Mining drill',  size: [2, 2], hp: 220, cost: { iron_plate: 8, gear: 3 }, power: 20, cat: 'production', key: '3', height: 2.6, solid: true, rate: 0.9,
               desc: 'Stands on ore. Pushes what it digs out of its front.' },
  furnace:   { name: 'Arc furnace',   size: [2, 2], hp: 260, cost: { iron_plate: 10 }, power: 25, cat: 'production', key: '4', height: 2.4, solid: true,
               desc: 'Smelts ore into plates, plates into steel, scrap into iron.' },
  assembler: { name: 'Assembler',     size: [3, 3], hp: 340, cost: { iron_plate: 12, gear: 5, circuit: 2 }, power: 40, cat: 'production', key: '5', height: 2.8, solid: true,
               desc: 'Builds one recipe of your choice. Aim at it and press E to pick.' },
  generator: { name: 'Coal generator',size: [2, 2], hp: 260, cost: { iron_plate: 14, gear: 4 }, power: -160, cat: 'power', key: '6', height: 2.8, solid: true, burn: 0.22,
               desc: 'Burns coal for 160 kW.' },
  pole:      { name: 'Power pole',    size: [1, 1], hp: 70,  cost: { iron_plate: 1, copper_plate: 1 }, cat: 'power', key: '7', height: 5, supply: 5, link: 11,
               desc: 'Powers machines within 5 tiles. Links to poles within 11.' },
  lab:       { name: 'Field lab',     size: [3, 3], hp: 260, cost: { iron_plate: 12, circuit: 6, gear: 4 }, power: 30, cat: 'production', height: 3, solid: true,
               desc: 'Turns data into research.' },
  wall:      { name: 'Blast wall',    size: [1, 1], hp: 700, cost: { iron_plate: 3 }, cat: 'defence', key: '8', drag: true, height: 2, solid: true,
               desc: 'Buys time. You can vault it, they have to cut it.' },
  turret:    { name: 'Autogun',       size: [2, 2], hp: 420, cost: { iron_plate: 14, gear: 6, circuit: 2 }, cat: 'defence', key: '9', height: 2.2, solid: true,
               ammo: 'rounds', ammoCap: 10, range: 26, dmg: 11, rof: 8, turn: 3.4, desc: 'Needs rifle rounds. Feed it by belt, loader arm, or by hand with E.' },
  mortar:    { name: 'Rocket battery',size: [2, 2], hp: 420, cost: { steel: 10, gear: 8, circuit: 6 }, cat: 'defence', height: 2.6, solid: true, tech: 'rocketry',
               ammo: 'rockets', ammoCap: 6, range: 48, minRange: 8, dmg: 150, splash: 5, rof: 0.45, turn: 1.6, desc: 'Fires rockets at clusters and heavies.' },
  tesla:     { name: 'Arc tower',     size: [2, 2], hp: 480, cost: { steel: 8, wire: 20, circuit: 8 }, power: 60, cat: 'defence', height: 5.2, solid: true, tech: 'arc',
               range: 15, dmg: 55, chain: 4, rof: 1.1, desc: 'Chains lightning through packs. Runs on power alone.' },
  locker:    { name: 'Ammo locker',   size: [1, 1], hp: 200, cost: { iron_plate: 8, gear: 2 }, cat: 'defence', key: '0', height: 1.6, solid: true, radius: 3,
               desc: 'Refills your guns from stock when you stand near it.' },
  lamp:      { name: 'Floodlight',    size: [1, 1], hp: 70,  cost: { iron_plate: 2, copper_plate: 1 }, power: 3, cat: 'power', height: 5, supply: 0,
               desc: 'Lights the ground after dark.' },
};
export const BUILD_CATS = { logistics: 'Logistics', production: 'Production', power: 'Power', defence: 'Defence' };

export const LAB_TIME = 5; // seconds per data item
export const START_STOCK = { iron_plate: 180, copper_plate: 60, gear: 50, circuit: 16, rounds: 14, shells: 0, coal: 20 };
export const REFUND = 1; // full refund on removal: experimenting is the fun

// spread in degrees, recoil in degrees/shot, times in seconds
export const WEAPONS = {
  sidekick: { name: 'M9 Sidekick', cls: 'Sidearm', slot: 1, ammo: null, mag: 15, auto: false, rof: 450, dmg: 34, crit: 1.8, range: 60, falloff: [18, 45, 0.55],
              hip: 1.6, ads: 0.15, adsTime: 0.13, adsFov: 66, recoil: [0.8, 0.3], reload: 1.15, reloadEmpty: 1.55, move: 1.0, start: true, desc: 'Never runs dry in reserve.' },
  kestrel:  { name: 'KR-7 Kestrel', cls: 'Assault rifle', slot: 2, ammo: 'rounds', mag: 32, reserve: 192, auto: true, rof: 760, dmg: 27, crit: 1.75, range: 120, falloff: [35, 80, 0.6],
              hip: 2.1, ads: 0.08, adsTime: 0.2, adsFov: 60, recoil: [0.34, 0.16], reload: 1.7, reloadEmpty: 2.3, move: 0.96, start: true, desc: 'Honest, flat-shooting, hungry.' },
  brute:    { name: 'Brute 12', cls: 'Shotgun', slot: 3, ammo: 'shells', mag: 8, reserve: 40, auto: false, rof: 88, dmg: 17, pellets: 9, crit: 1.4, range: 32, falloff: [8, 22, 0.25],
              hip: 4.2, ads: 2.6, adsTime: 0.2, adsFov: 62, recoil: [3.4, 0.8], reload: 0.5, perShell: true, pump: true, move: 0.96, tech: 'brute', desc: 'Doorway etiquette.' },
  longbow:  { name: 'Longbow .50', cls: 'Marksman rifle', slot: 4, ammo: 'rounds', cost: 4, mag: 6, reserve: 36, auto: false, rof: 62, dmg: 190, crit: 2.4, range: 260, falloff: [200, 260, 0.9], pierce: 3,
              hip: 6, ads: 0, adsTime: 0.32, adsFov: 16, scope: true, recoil: [4.2, 0.7], reload: 2.6, reloadEmpty: 3.2, bolt: true, move: 0.9, tech: 'longbow', desc: 'One round, three problems.' },
  hailstorm:{ name: 'HS-9 Hailstorm', cls: 'Light machine gun', slot: 5, ammo: 'rounds', mag: 125, reserve: 375, auto: true, rof: 820, spin: 0.16, dmg: 33, crit: 1.5, range: 90, falloff: [25, 70, 0.55],
              hip: 3, ads: 0.3, adsTime: 0.32, adsFov: 60, recoil: [0.36, 0.26], reload: 4.2, reloadEmpty: 4.2, move: 0.78, tech: 'hailstorm', desc: 'A production problem with a trigger.' },
  anvil:    { name: 'Anvil launcher', cls: 'Launcher', slot: 6, ammo: 'rockets', mag: 1, reserve: 8, auto: false, rof: 60, dmg: 340, splash: 6.5, speed: 48, projectile: 'rocket', range: 300, crit: 1,
              hip: 1, ads: 0, adsTime: 0.3, adsFov: 45, recoil: [5, 1], reload: 2.4, reloadEmpty: 2.4, move: 0.86, tech: 'anvil', desc: 'For anything with a health bar.' },
};
export const MELEE = { dmg: 160, range: 2.8, time: 0.5 };
export const GRENADE = { dmg: 170, radius: 6.5, fuse: 2.6, max: 3, regen: 22, speed: 17 };

export const PLAYER = {
  hp: 100, regenDelay: 4, regenRate: 42, eye: 1.68, crouchEye: 1.05, radius: 0.35, height: 1.8,
  walk: 4.8, sprint: 7.0, tac: 8.7, tacTime: 3.2, tacRest: 5, crouch: 2.6, ads: 3.5, slide: 10.4, slideTime: 0.68, accel: 74, airAccel: 15, jump: 6.5, gravity: 20, mantle: 2.3, respawn: 5,
};

// Hostile militia. budget = director cost. targets: what it prefers to attack. weak (in hit events) = headshot, or a vent on the Dredge.
// spread = [first sight, dialled in] degrees; mag/burst in rounds; burstGap, reload, rate in seconds.
export const ENEMIES = {
  runner:    { name: 'Runner',    hp: 60,   speed: 6.3, dmg: 5,  rate: 0.09, range: 15,  radius: 0.42, height: 1.78, budget: 2,  score: 60,   scrap: 1, targets: 'player', from: 1, burst: 5, burstGap: 1.1, mag: 25, reload: 2.0, spread: [8, 3], projectile: 'bolt',
               desc: 'Light rusher with a machine pistol. Sprints, slides, comes round the side.' },
  rifleman:  { name: 'Rifleman',  hp: 80,   speed: 4.4, dmg: 7,  rate: 0.12, range: 50,  radius: 0.42, height: 1.82, budget: 3,  score: 100,  scrap: 2, targets: 'player', from: 1, burst: 4, burstGap: 1.5, mag: 28, reload: 2.4, spread: [6, 1.7], grenade: 80, projectile: 'bolt',
               desc: 'Works from cover, pins you down, throws grenades.' },
  sapper:    { name: 'Sapper',    hp: 130,  speed: 3.9, dmg: 24, rate: 0.5,  range: 2.2, radius: 0.45, height: 1.86, budget: 5,  score: 150,  scrap: 3, targets: 'building', from: 3, armor: 0.15, burst: 5, burstGap: 1.4, mag: 25, reload: 2.2, spread: [8, 3.4], shot: 5, charge: 380, fuse: 6, splash: 4.5,
               desc: 'Demolition: a cutting saw and timed charges. Drop him and his charge goes dead.' },
  marksman:  { name: 'Marksman',  hp: 70,   speed: 3.9, dmg: 40, rate: 3.6,  range: 120, radius: 0.42, height: 1.8,  budget: 5,  score: 160,  scrap: 3, targets: 'player', from: 5, burst: 1, burstGap: 3.4, mag: 5, reload: 3.0, spread: [2.2, 0.3], projectile: 'bolt',
               desc: 'Long rifle, long range. His scope glints before he fires.' },
  grenadier: { name: 'Grenadier', hp: 110,  speed: 3.7, dmg: 70, rate: 5.2,  range: 62,  radius: 0.45, height: 1.84, budget: 7,  score: 200,  scrap: 4, targets: 'building', from: 6, burst: 4, burstGap: 1.6, mag: 24, reload: 2.4, spread: [7, 2.2], shot: 6, splash: 4, projectile: 'shell',
               desc: 'Sets up a mortar out of turret range and shells the factory.' },
  heavy:     { name: 'Heavy',     hp: 260,  speed: 3.0, dmg: 6,  rate: 0.095, range: 40, radius: 0.48, height: 1.93, budget: 9,  score: 300,  scrap: 8, targets: 'player', from: 7, armor: 0.35, burst: 16, burstGap: 1.4, mag: 80, reload: 4.4, spread: [7, 2.6], projectile: 'bolt',
               desc: 'Big man, light machine gun, plate carrier. Pins you while the others move. Slow to reload.' },
  dredge:    { name: 'Dredge',    hp: 9000, speed: 1.6, dmg: 130, rate: 1.8, range: 7,   radius: 3.4,  height: 8.6,  budget: 60, score: 2500, scrap: 80, targets: 'building', from: 10, armor: 0.45, boss: true, splash: 5,
               desc: 'Crewed armoured excavator. Three vents glow before it fires.' },
};

export const WAVES = {
  first: 240, gap: 75, gapMin: 45, earlyBonus: 5,           // seconds; score per second skipped
  budget: w => Math.round(8 + w * 5 + Math.pow(w, 1.6) * 0.9), // before signature and G.state.pressure
  hp: w => 1 + Math.max(0, w - 5) * 0.045,
  dmg: w => 1 + Math.max(0, w - 6) * 0.035,
  bossEvery: 10, maxAlive: 45,
  trained: w => w < 4 ? 0 : Math.min(0.92, w < 8 ? 0.22 + (w - 4) * 0.07 : 0.5 + (w - 8) * 0.08), // share of soldiers among the irregulars: none before wave 4, half by 8, most by 12
  signature: s => 1 + Math.min(0.8, s / 2500),               // s = kW demand: bigger factory, bigger assault
};

export const RANKS = [0, 1500, 4000, 8000, 14000, 22000, 34000, 50000, 72000, 100000]; // score thresholds

// Killstreaks: score earned without dying
export const STREAKS = {
  sweep:   { name: 'Recon sweep',  need: 700,  key: 'KeyZ', desc: 'Marks every hostile through walls for 20 s.' },
  hammer:  { name: 'Hammerfall',   need: 1800, key: 'KeyX', desc: 'Orbital shells on the spot you aim at.' },
  gunship: { name: 'Overwatch',    need: 4000, key: 'KeyV', desc: 'A gunship circles and fires for 25 s.' },
};

// Research. cost in data items consumed by labs. fx keys multiply/add into G.mods.
export const TECH = {
  brute:     { name: 'Brute 12 shotgun',     cost: { sci_red: 6 },               unlock: { weapon: 'brute' }, col: 0, row: 0, desc: 'Needs shells: copper, iron and coal.' },
  ballistic1:{ name: 'Hardened rounds',      cost: { sci_red: 10 },              fx: { bulletDmg: 1.2 },     col: 0, row: 1, desc: 'All bullets hit 20% harder, turrets too.' },
  plating1:  { name: 'Composite plating',    cost: { sci_red: 8 },               fx: { buildHp: 1.35 },      col: 0, row: 2, desc: 'Buildings gain 35% health.' },
  logistics: { name: 'Fast belts',           cost: { sci_red: 12 },              fx: { beltSpeed: 1.6 },     col: 0, row: 3, desc: 'Every conveyor runs 60% faster.' },
  longbow:   { name: 'Longbow .50',          cost: { sci_red: 16 },  req: ['ballistic1'], unlock: { weapon: 'longbow' }, col: 1, row: 0, desc: 'Punches through three targets in a line.' },
  autoload:  { name: 'Turret autoloaders',   cost: { sci_red: 18 },  req: ['ballistic1'], fx: { turretRof: 1.35 }, col: 1, row: 1, desc: 'Autoguns fire 35% faster.' },
  vitals:    { name: 'Trauma harness',       cost: { sci_red: 14 },  req: ['plating1'],   fx: { playerHp: 1.4, regen: 1.4 }, col: 1, row: 2, desc: '+40% health and faster recovery.' },
  drills:    { name: 'Diamond bits',         cost: { sci_red: 18 },  req: ['logistics'],  fx: { drillRate: 1.5 }, col: 1, row: 3, desc: 'Drills dig 50% faster.' },
  hailstorm: { name: 'HS-9 Hailstorm',     cost: { sci_red: 20, sci_blue: 8 },  req: ['longbow'],  unlock: { weapon: 'hailstorm' }, col: 2, row: 0, desc: 'Empties a belt of ammo in seconds.' },
  arc:       { name: 'Arc towers',           cost: { sci_red: 20, sci_blue: 6 },  req: ['autoload'], unlock: { building: 'tesla' }, col: 2, row: 1, desc: 'Lightning defence that needs only power.' },
  demolition:{ name: 'Shaped charges',       cost: { sci_red: 16, sci_blue: 6 },  req: ['vitals'],   fx: { blast: 1.4, grenades: 2 }, col: 2, row: 2, desc: '+40% blast damage and two more grenades.' },
  overclock: { name: 'Overclocked machines', cost: { sci_red: 24, sci_blue: 10 }, req: ['drills'],   fx: { craftSpeed: 1.5 }, col: 2, row: 3, desc: 'Furnaces and assemblers run 50% faster.' },
  anvil:     { name: 'Anvil launcher',       cost: { sci_red: 24, sci_blue: 16 }, req: ['hailstorm'], unlock: { weapon: 'anvil' }, col: 3, row: 0, desc: 'Shoulder-fired answer to bosses.' },
  rocketry:  { name: 'Rocket batteries',     cost: { sci_red: 24, sci_blue: 18 }, req: ['arc'], unlock: { building: 'mortar' }, col: 3, row: 1, desc: 'Long-range splash turrets.' },
  ballistic2:{ name: 'Tungsten cores',       cost: { sci_red: 30, sci_blue: 20 }, req: ['demolition'], fx: { bulletDmg: 1.35 }, col: 3, row: 2, desc: 'Bullets hit another 35% harder.' },
  nanites:   { name: 'Repair nanites',       cost: { sci_red: 30, sci_blue: 24 }, req: ['overclock'], fx: { autoRepair: 6 }, col: 3, row: 3, desc: 'Powered buildings heal 6 hp a second.' },
};
export const MODS0 = { bulletDmg: 1, buildHp: 1, beltSpeed: 1, turretRof: 1, playerHp: 1, regen: 1, drillRate: 1, blast: 1, grenades: 0, craftSpeed: 1, autoRepair: 0 };

export const QUALITY = {
  low:    { pixel: 0.75, shadow: 1024, gtao: false, bloom: true, smaa: false, particles: 0.4, props: 0.4 },
  medium: { pixel: 1,    shadow: 2048, gtao: false, bloom: true, smaa: true,  particles: 0.7, props: 0.7 },
  high:   { pixel: 1,    shadow: 2048, gtao: true,  bloom: true, smaa: true,  particles: 1,   props: 1 },
  ultra:  { pixel: 1.5,  shadow: 4096, gtao: true,  bloom: true, smaa: true,  particles: 1.4, props: 1 },
};
