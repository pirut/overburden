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
  intel:        { name: 'Intel',         shape: 'board', color: 0xc9a86a, hud: '#f0cf7a' }, // never made: camps, veterans and Dredges carry it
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
  wall:      { name: 'Blast wall',    size: [1, 1], hp: 700, cost: { iron_plate: 3 }, cat: 'walls', key: '8', drag: true, height: 2, solid: true, barrier: true, links: 'wall',
               desc: 'Buys time. You can vault it, they have to cut it.' },
  gate:      { name: 'Gate',          size: [1, 1], hp: 600, cost: { iron_plate: 6, gear: 2 }, cat: 'walls', height: 2, solid: true, barrier: true, links: 'wall',
               desc: 'Slides open for you and shut behind you. Everyone else has to knock.' },
  sandbag:   { name: 'Sandbags',      size: [1, 1], hp: 380, cost: { iron_plate: 1 }, cat: 'walls', drag: true, height: 1, solid: true, barrier: true, links: 'sandbag', vault: true,
               desc: 'Stops bullets at chest height. Crouch behind them, stand up to shoot.' },
  step:      { name: 'Firing step',   size: [1, 1], hp: 320, cost: { iron_plate: 2 }, cat: 'walls', drag: true, height: .8, solid: true, barrier: true,
               desc: 'Put it behind a wall and climb up to shoot over the top.' },
  razor:     { name: 'Razor wire',    size: [1, 1], hp: 260, cost: { iron_plate: 1, wire: 2 }, cat: 'walls', drag: true, height: .8, barrier: true, links: 'razor', slow: .3, bite: 9,
               desc: 'Slows them to a crawl and hurts all the way. Your boots are cleared for it.' },
  bastion:   { name: 'Reinforced wall', size: [1, 1], hp: 2400, cost: { iron_plate: 3, steel: 2 }, cat: 'walls', drag: true, height: 2.4, solid: true, barrier: true, links: 'wall', tech: 'plating1',
               desc: 'Three times the wall. Holds up against saws, charges and most of a Dredge.' },
  mine:      { name: 'Mine',          size: [1, 1], hp: 40, cost: { iron_plate: 2, coal: 2, circuit: 1 }, cat: 'walls', height: .12, barrier: true, tech: 'demolition', dmg: 260, blast: 4.2,
               desc: 'Goes off under the first man to step on it. It knows the difference.' },
  turret:    { name: 'Autogun',       size: [2, 2], hp: 420, cost: { iron_plate: 14, gear: 6, circuit: 2 }, cat: 'defence', key: '9', height: 2.2, solid: true,
               ammo: 'rounds', ammoCap: 10, range: 26, dmg: 9, rof: 8, turn: 3.4, desc: 'Needs rifle rounds. Feed it by belt, loader arm, or by hand with E.' },
  mortar:    { name: 'Rocket battery',size: [2, 2], hp: 420, cost: { steel: 10, gear: 8, circuit: 6 }, cat: 'defence', height: 2.6, solid: true, tech: 'rocketry',
               ammo: 'rockets', ammoCap: 6, range: 48, minRange: 8, dmg: 150, splash: 5, rof: 0.45, turn: 1.6, desc: 'Fires rockets at clusters and heavies.' },
  tesla:     { name: 'Arc tower',     size: [2, 2], hp: 480, cost: { steel: 8, wire: 20, circuit: 8 }, power: 60, cat: 'defence', height: 5.2, solid: true, tech: 'arc',
               range: 15, dmg: 55, chain: 4, rof: 1.1, desc: 'Chains lightning through packs. Runs on power alone.' },
  transmitter: { name: 'Transmitter', size: [5, 5], hp: 2600, cost: { iron_plate: 80, steel: 20, gear: 20, circuit: 10 }, power: 400, cat: 'operation', height: 3.4, solid: true, tech: 'broadcast', single: true, reach: 42, frail: 2.2,
               desc: 'Tells the whole country he has resigned. Draws parts from stock while it goes up, then needs 400 kW to speak.' },
  radio:     { name: 'Radio tower',   size: [2, 2], hp: 360, cost: { iron_plate: 16, gear: 4, circuit: 4 }, power: 20, cat: 'operation', height: 2.6, solid: true,
               desc: 'Carries squad radio 190 m each way and passes it on to towers up to 380 m off. Silent without power.' },
  motorpool: { name: 'Motor pool',    size: [5, 5], hp: 700, cost: { iron_plate: 60, steel: 10, gear: 20, circuit: 6 }, power: 40, cat: 'operation', height: .25, tech: 'motorpool',
               desc: 'Builds your vehicles out of stock. Park beside it to repair and rearm.' },
  locker:    { name: 'Ammo locker',   size: [1, 1], hp: 200, cost: { iron_plate: 8, gear: 2 }, cat: 'defence', key: '0', height: 1.6, solid: true, radius: 3,
               desc: 'Refills your guns from stock when you stand near it.' },
  lamp:      { name: 'Floodlight',    size: [1, 1], hp: 70,  cost: { iron_plate: 2, copper_plate: 1 }, power: 3, cat: 'power', height: 5, supply: 0,
               desc: 'Lights the ground after dark.' },
};
export const BUILD_CATS = { logistics: 'Logistics', production: 'Production', power: 'Power', walls: 'Walls', defence: 'Turrets', operation: 'Operation' };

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
  technical: { name: 'Gun truck', hp: 380, speed: 8.2, dmg: 6, rate: .11, range: 52, radius: 1.8, height: 1.9, budget: 13, score: 350, scrap: 12, targets: 'player', from: 4, vehicle: true, shot: 6,
               desc: 'A pickup with a machine gun in the back. Fast, loud and made of tin.' },
  armcar:    { name: 'Armoured car', hp: 820, speed: 7, dmg: 8, rate: .13, range: 58, radius: 2.1, height: 2.6, budget: 26, score: 700, scrap: 24, targets: 'player', from: 8, vehicle: true, shot: 8,
               desc: 'Rifle rounds bounce off. A .50, grenades, mines and rockets do not.' },
  apc:       { name: 'Troop carrier', hp: 1200, speed: 6, dmg: 20, rate: .3, range: 62, radius: 2.7, height: 2.7, budget: 40, score: 1100, scrap: 36, targets: 'player', from: 12, vehicle: true, shot: 18, carries: 5,
               desc: 'Eight wheels, an autocannon and five men in the back. Stop it before the ramp drops.' },
  tank:      { name: 'Tank', hp: 1700, speed: 4.6, dmg: 95, rate: 5.5, range: 78, radius: 3, height: 2.5, budget: 66, score: 2500, scrap: 70, targets: 'player', from: 15, vehicle: true, intel: 5,
               desc: 'Drives through walls. Only explosives trouble the front. The engine at the back is another matter.' },
};

export const WAVES = {
  first: 240, gap: 120, gapMin: 90, earlyBonus: 5,           // seconds; score per second skipped
  budget: w => Math.round(8 + w * 5.5 + Math.pow(w, 1.75) * 1.25), // before signature and G.state.pressure
  hp: w => 1 + Math.max(0, w - 5) * 0.045,
  dmg: w => 1 + Math.max(0, w - 6) * 0.035,
  bossEvery: 10, maxAlive: 45,
  trained: w => w < 4 ? 0 : Math.min(0.92, w < 8 ? 0.22 + (w - 4) * 0.07 : 0.5 + (w - 8) * 0.08), // share of soldiers among the irregulars: none before wave 4, half by 8, most by 12
  signature: s => 1 + Math.min(0.8, s / 2500),               // s = kW demand: bigger factory, bigger assault
};

// Vehicles, theirs and yours. armour = how much of each kind of hit gets through; weak = the same for an engine deck hit from behind.
export const VEHICLES = {
  most: 4, // how many of yours at once
  armour: {
    technical: { bullet: 1, heavy: 1.3, blast: 1.3 }, armcar: { bullet: .16, heavy: .8, blast: 1.1 }, apc: { bullet: .12, heavy: .55, blast: 1 },
    tank: { bullet: 0, heavy: .1, blast: .85, weak: { bullet: .4, heavy: 1.1, blast: 1.8 } },
  },
  shield: { armcar: .22, tank: .05 }, // what your own armour lets through of bullets meant for you
  drive: { technical: { accel: 5, brake: 11, turn: 1.1, radius: 6 }, armcar: { accel: 5.2, brake: 12, turn: 1, radius: 6.4, top: 17 }, apc: { accel: 3, brake: 9, turn: .8, radius: 8 }, tank: { accel: 3.4, brake: 10, turn: .85, radius: 5, pivot: true, top: 11.5 } },
  guns: { // theirs. burst and rest in rounds and seconds, turn in radians a second, lay = how long a tank takes to be sure
    technical: { range: 52, speed: 95, rate: .11, burst: 12, rest: 1.7, turn: 2.2, sound: 'mounted_mg' }, armcar: { range: 58, speed: 100, rate: .12, burst: 14, rest: 1.6, turn: 1.8, sound: 'mounted_mg' },
    apc: { range: 62, speed: 90, rate: .3, burst: 5, rest: 2.4, turn: 1.3, splash: 2.2, sound: 'autocannon' }, tank: { range: 78, speed: 110, rate: 5.5, turn: .7, lay: 1.15, shell: true, splash: 5, bld: 3.4, sound: 'tank_cannon' },
  },
  yours: {
    armcar: { name: 'Armoured car', hp: 1500, seats: 3, slew: 2.6, belt: 600, shells: 0, mg: 46, rof: 620, cost: { steel: 30, iron_plate: 60, gear: 40, circuit: 15 }, desc: 'Fast, with a .50 on the roof. Shrugs off rifles, and people who stand in the road. Seats three.' },
    tank: { name: 'Battle tank', hp: 6000, seats: 4, slew: 1.5, belt: 900, shells: 30, dmg: 620, splash: 8.5, reload: 2.6, mg: 46, rof: 700, tech: 'tank', cost: { steel: 180, iron_plate: 120, gear: 90, circuit: 60 }, desc: 'A cannon that flattens a camp, a .50 for whoever is left, and armour that makes the rest of it a formality. Pushes trees over. Seats four.' },
  },
};

// How hard the government tries. budget = how many come, hp and dmg = how good they are, gap = how long you get between assaults.
export const DIFFS = {
  recruit:  { name: 'Recruit',  budget: .7,  hp: .85, dmg: .65, gap: 1.25, desc: 'Fewer of them, worse shots, and longer to build. A good first run.' },
  regular:  { name: 'Regular',  budget: 1,   hp: 1,   dmg: 1,   gap: 1,    desc: 'The intended fight. You will need walls, autoguns and a working factory.' },
  veteran:  { name: 'Veteran',  budget: 1.35, hp: 1.12, dmg: 1.25, gap: .9, desc: 'Bigger assaults, closer together. Expect to rebuild.' },
  deniable: { name: 'Deniable', budget: 1.75, hp: 1.25, dmg: 1.55, gap: .8, final: true, desc: 'We told them you were coming. If the core falls, the run is over for good.' },
};
// The three assaults he plans himself. Each comes once per government, as the next assault after his grip falls to `at`.
export const SETS = [
  { id: 'crackdown', at: 82, name: 'The crackdown', sub: 'Regular army on every road', mood: 'storm', budget: 1.5, least: 70, most: 150, elite: .12, intel: 6, grip: 3, cars: { technical: 2 }, mix: { rifleman: 6, heavy: 2.5, marksman: 1.5, sapper: 1.5, grenadier: 1 }, gates: [3, 4] },
  { id: 'night', at: 58, name: 'The night raid', sub: 'Demolition crews first. Watch your walls', mood: 'night', budget: 1.6, least: 110, most: 250, elite: .2, intel: 8, grip: 4, mix: { sapper: 4, runner: 4, rifleman: 4, marksman: 2, heavy: 1 }, gates: [3, 4] },
  { id: 'guard', at: 33, name: 'The Presidential Guard', sub: 'The best he has. Beat them and nothing stands between you and the microphone', mood: 'night', budget: 1.8, least: 240, most: 460, elite: .55, intel: 12, grip: 5, dredge: 1, cars: { tank: 1, armcar: 1 }, mix: { rifleman: 5, heavy: 3.5, marksman: 2, grenadier: 2, sapper: 2 }, gates: [4, 4] },
];

export const RANKS = [0, 1500, 4000, 8000, 14000, 22000, 34000, 50000, 72000, 100000]; // score thresholds

// Killstreaks: score earned without dying
export const STREAKS = {
  sweep:   { name: 'Recon sweep',  need: 700,  key: 'KeyZ', desc: 'Marks every hostile through walls for 20 s.' },
  hammer:  { name: 'Hammerfall',   need: 1800, key: 'KeyX', desc: 'Orbital shells on the spot you aim at.' },
  gunship: { name: 'Overwatch',    need: 4000, key: 'KeyV', desc: 'A gunship circles and fires for 25 s.' },
};

// Research. Six branches, five tiers. cost = data items a lab works through; field data and combat data are made, intel is taken.
// fx keys multiply into G.mods, except the ones in ADDS (research.js), which add. path = on the shortest road to the transmitter.
export const BRANCHES = [['guns', 'Guns', 'New weapons'], ['ammo', 'Handling', 'Every gun you carry'], ['asset', 'Asset 11', 'You'], ['defence', 'Defence', 'Walls and turrets'], ['motor', 'Motor pool', 'Yours, with engines'], ['factory', 'Factory', 'More, faster'], ['operation', 'Operation', 'How this ends']];
export const TIERS = [['Arrival', 'Field data'], ['Foothold', 'Field data'], ['Escalation', 'Combat data'], ['Leverage', 'Intel'], ['Regime change', 'Intel, and lots of it']];
export const TECH = {
  brute:     { name: 'Brute 12 shotgun',   branch: 'guns', tier: 1, cost: { sci_red: 8 }, unlock: { weapon: 'brute' }, short: 'Unlocks a shotgun', desc: 'Settles things at close range. Needs shells: copper, iron and coal.' },
  longbow:   { name: 'Longbow .50',        branch: 'guns', tier: 2, cost: { sci_red: 24 }, req: ['brute'], unlock: { weapon: 'longbow' }, short: 'Unlocks a sniper rifle', desc: 'Punches through three targets in a line. Uses four rifle rounds a shot.' },
  hailstorm: { name: 'HS-9 Hailstorm',     branch: 'guns', tier: 3, cost: { sci_red: 30, sci_blue: 12 }, req: ['longbow'], unlock: { weapon: 'hailstorm' }, short: 'Unlocks a light machine gun', desc: 'A belt of 125 and no interest in saving any of it.' },
  anvil:     { name: 'Anvil launcher',     branch: 'guns', tier: 4, cost: { sci_red: 36, sci_blue: 24, intel: 8 }, req: ['hailstorm'], unlock: { weapon: 'anvil' }, short: 'Unlocks a rocket launcher', desc: 'For excavators, and anyone standing near one. Needs rockets.' },
  match:     { name: 'Match barrels',      branch: 'guns', tier: 5, cost: { sci_blue: 38, intel: 16 }, req: ['anvil'], fx: { recoil: .6, crit: 1.3 }, short: '40% less recoil, 30% harder headshots', desc: 'Every gun you own, built the way the brochure showed it.' },

  ballistic1:{ name: 'Hardened rounds',    branch: 'ammo', tier: 1, cost: { sci_red: 10 }, fx: { bulletDmg: 1.2 }, short: '+20% bullet damage', desc: 'Turrets fire the same rounds, so they gain too.' },
  quickhands:{ name: 'Quick hands',        branch: 'ammo', tier: 2, cost: { sci_red: 14 }, req: ['ballistic1'], fx: { reload: .72, adsTime: .75 }, short: 'Reload and aim much faster', desc: 'Reloads take 28% less time and sights come up 25% sooner.' },
  magazines: { name: 'Extended magazines', branch: 'ammo', tier: 3, cost: { sci_red: 28, sci_blue: 12 }, req: ['quickhands'], fx: { mag: 1.5 }, short: '+50% magazine size', desc: 'Half as many again in every magazine, and more to carry.' },
  ballistic2:{ name: 'Tungsten cores',     branch: 'ammo', tier: 4, cost: { sci_red: 24, sci_blue: 20, intel: 8 }, req: ['magazines'], fx: { bulletDmg: 1.35 }, short: '+35% bullet damage', desc: 'On top of hardened rounds. Turrets gain as well.' },
  piercing:  { name: 'Overpenetration',    branch: 'ammo', tier: 5, cost: { sci_blue: 48, intel: 18 }, req: ['ballistic2'], fx: { pierce: 1 }, short: 'Bullets go through one more man', desc: 'What was cover is now a suggestion about where to aim.' },

  vitals:    { name: 'Trauma harness',     branch: 'asset', tier: 1, cost: { sci_red: 12 }, fx: { playerHp: 1.4, regen: 1.4 }, short: '+40% health, faster recovery', desc: 'The only part of the program that did anything for back pain.' },
  adrenal:   { name: 'Adrenal pump',       branch: 'asset', tier: 2, cost: { sci_red: 24 }, req: ['vitals'], fx: { tac: 2, lifesteal: 45 }, short: 'Tactical sprint lasts twice as long', desc: 'It also comes back twice as fast, and a melee kill gives you 45 health.' },
  demolition:{ name: 'Shaped charges',     branch: 'asset', tier: 3, cost: { sci_red: 16, sci_blue: 8 }, req: ['adrenal'], fx: { blast: 1.4, grenades: 2 }, unlock: { building: 'mine' }, short: '+40% blast, two more grenades, mines', desc: 'Grenades, rockets and Hammerfall all hit harder, and you can lay mines.' },
  secondwind:{ name: 'Second opinion',     branch: 'asset', tier: 4, cost: { sci_red: 20, sci_blue: 16, intel: 6 }, req: ['demolition'], fx: { secondWind: 1 }, short: 'Survive one fatal hit', desc: 'The first thing that should kill you does not. Ready again after 90 seconds.' },
  revision:  { name: 'Revision 12',        branch: 'asset', tier: 5, cost: { sci_blue: 38, intel: 18 }, req: ['secondwind'], fx: { playerHp: 1.35, regenDelay: .5, respawn: .4 }, short: '+35% health, recover twice as soon', desc: 'You also get back on your feet in two seconds when it does go wrong.' },

  plating1:  { name: 'Composite plating',  branch: 'defence', tier: 1, cost: { sci_red: 10 }, fx: { buildHp: 1.35 }, unlock: { building: 'bastion' }, short: '+35% building health, reinforced walls', desc: 'Everything you have built and everything you will. Reinforced walls take steel.' },
  autoload:  { name: 'Turret autoloaders', branch: 'defence', tier: 2, cost: { sci_red: 28 }, req: ['plating1'], fx: { turretRof: 1.35 }, short: 'Autoguns fire 35% faster', desc: 'They also eat rounds 35% faster. Plan for that.' },
  arc:       { name: 'Arc towers',         branch: 'defence', tier: 3, cost: { sci_red: 30, sci_blue: 8 }, req: ['autoload'], unlock: { building: 'tesla' }, short: 'Unlocks a tower that needs only power', desc: 'Lightning that jumps between people standing too close together.' },
  rocketry:  { name: 'Rocket batteries',   branch: 'defence', tier: 4, cost: { sci_red: 36, sci_blue: 28, intel: 6 }, req: ['arc'], unlock: { building: 'mortar' }, short: 'Unlocks long-range rocket turrets', desc: 'Reaches the men with mortars, who thought they were out of reach.' },
  nanites:   { name: 'Repair crews',       branch: 'defence', tier: 5, cost: { sci_blue: 44, intel: 14 }, req: ['rocketry'], fx: { autoRepair: 6 }, short: 'Powered buildings repair themselves', desc: 'Six health a second, day and night, and nobody asks for overtime.' },

  motorpool: { name: 'Motor pool',         branch: 'motor', tier: 1, cost: { sci_red: 14 }, unlock: { building: 'motorpool' }, short: 'Unlocks armoured cars', desc: 'A concrete pad, a crane and no questions about mileage. Builds an armoured car with a .50 on the roof.' },
  tuning:    { name: 'Tuned engines',      branch: 'motor', tier: 2, cost: { sci_red: 24 }, req: ['motorpool'], fx: { vehSpeed: 1.25 }, short: 'Vehicles 25% faster', desc: 'The limiter was a suggestion from the manufacturer.' },
  slats:     { name: 'Slat armour',        branch: 'motor', tier: 3, cost: { sci_red: 24, sci_blue: 14 }, req: ['tuning'], fx: { vehHp: 1.5 }, short: '+50% vehicle health', desc: 'Looks like garden furniture. Works.' },
  tank:      { name: 'Battle tank',        branch: 'motor', tier: 4, cost: { sci_red: 32, sci_blue: 28, intel: 10 }, req: ['slats'], short: 'Order a tank at the motor pool', desc: 'The embassy has described it as agricultural equipment.' },
  heavyshell:{ name: 'Unreasonable shells', branch: 'motor', tier: 5, cost: { sci_blue: 48, intel: 16 }, req: ['tank'], fx: { cannon: 1.6, vehReload: .65 }, short: 'Cannon +60% damage, loads 35% faster', desc: 'Somebody wrote no on the order form. It was not the right box.' },

  logistics: { name: 'Fast belts',         branch: 'factory', tier: 1, path: 1, cost: { sci_red: 16 }, fx: { beltSpeed: 1.6 }, short: 'Conveyors run 60% faster', desc: 'Every belt, splitter and tunnel you have.' },
  drills:    { name: 'Diamond bits',       branch: 'factory', tier: 2, path: 1, cost: { sci_red: 24 }, req: ['logistics'], fx: { drillRate: 1.5 }, short: 'Drills dig 50% faster', desc: 'Paid for by the drills, eventually.' },
  overclock: { name: 'Overclocked machines', branch: 'factory', tier: 3, path: 1, cost: { sci_red: 30, sci_blue: 16 }, req: ['drills'], fx: { craftSpeed: 1.5 }, short: 'Machines work 50% faster', desc: 'Furnaces and assemblers. The warranty was never valid here anyway.' },
  accounting:{ name: 'Creative accounting', branch: 'factory', tier: 4, cost: { sci_red: 24, sci_blue: 20, intel: 4 }, req: ['overclock'], fx: { productivity: .25 }, short: 'A quarter more output for free', desc: 'Every fourth thing your furnaces and assemblers make comes with one that is not on the books.' },
  overtime:  { name: 'Mandatory overtime', branch: 'factory', tier: 5, cost: { sci_blue: 48, intel: 14 }, req: ['accounting'], fx: { craftSpeed: 1.4, drillRate: 1.4 }, short: 'Machines and drills 40% faster', desc: 'The machines were not consulted.' },

  listening: { name: 'Listening post',     branch: 'operation', tier: 1, path: 1, cost: { sci_red: 10 }, fx: { reveal: 700 }, short: 'Shows camps, patrols and convoys within 700 m', desc: 'Camps hold the intel you need later. Now they are on your map, and so is anything of theirs that moves on a road.' },
  leaflets:  { name: 'Leaflet drops',      branch: 'operation', tier: 2, path: 1, cost: { sci_red: 24 }, req: ['listening'], fx: { grip: 1.5 }, short: 'His grip slips 50% faster', desc: 'Every assault you hold and camp you clear costs him half as much again.' },
  boilers:   { name: 'High-pressure boilers', branch: 'operation', tier: 3, path: 1, cost: { sci_red: 30, sci_blue: 16 }, req: ['leaflets', 'drills'], fx: { genPower: 1.5 }, short: 'Generators give 50% more power', desc: 'A coal generator goes from 160 to 240 kW. The transmitter will want all of it.' },
  informants:{ name: 'Paid informants',    branch: 'operation', tier: 4, path: 1, cost: { sci_red: 20, sci_blue: 16, intel: 10 }, req: ['boilers'], fx: { intel: 2 }, short: 'Twice the intel from everything', desc: 'It turns out most of his army is happy to talk. Several have asked for references.' },
  broadcast: { name: 'The transmitter',    branch: 'operation', tier: 5, path: 1, cost: { sci_red: 48, sci_blue: 48, intel: 28 }, req: ['informants', 'overclock'], unlock: { building: 'transmitter' }, short: 'Unlocks the building that wins this', desc: 'Announces his resignation to the whole country. He finds out when everybody else does.' },
};
for (const t of Object.values(TECH)) { t.col = t.tier - 1; t.row = BRANCHES.findIndex(b => b[0] === t.branch); }
export const MODS0 = { bulletDmg: 1, buildHp: 1, beltSpeed: 1, turretRof: 1, playerHp: 1, regen: 1, drillRate: 1, blast: 1, grenades: 0, craftSpeed: 1, autoRepair: 0,
  recoil: 1, crit: 1, reload: 1, adsTime: 1, mag: 1, pierce: 0, tac: 1, lifesteal: 0, secondWind: 0, regenDelay: 1, respawn: 1, productivity: 0, reveal: 0, grip: 1, genPower: 1, intel: 1 };

// Squad radio in co-op. core and tower = metres they cover, link = how far apart two towers can still pass the signal on, reach = the same for the core, edge = the outer share of the circle where it breaks up. A tower goes quiet below `off` of the power it wants and comes back at `on`; the core's own set never does.
export const RADIO = { core: 80, tower: 190, link: 380, reach: 140, edge: .35, on: .5, off: .4 };
// Voices without a radio: full loudness up to `near` metres, gone at `far`.
export const VOICE = { near: 3, far: 42 };

// How the government comes after you. It keeps a file on you, and the file only gets thicker (command.js, `file`): what he has lost
// of his grip, camps you cleared, assaults you held, everything somebody saw and lived to report. at = how thick for each step.
// patrols on the roads and how many men in each; trained = share of real soldiers; raid = seconds between teams sent to a place that
// was reported; backup = how many answer a call for help; hunt = seconds between specialists sent for you; convoy = seconds between
// supply runs, which are the only way a camp grows; top = the biggest camp he will pay for at this step.
export const COMMAND = {
  levels: [
    { name: 'Not on their list',     at: 0,   patrols: 2, size: 3, trained: 0,   raid: 0,   backup: 2, hunt: 0,   convoy: 170, top: 2, trucks: 1 },
    { name: 'Under investigation',   at: 14,  patrols: 3, size: 3, trained: .15, raid: 240, backup: 3, hunt: 0,   convoy: 140, top: 3, trucks: 1 },
    { name: 'State of emergency',    at: 42,  patrols: 4, size: 4, trained: .45, raid: 200, backup: 4, hunt: 0,   convoy: 115, top: 4, trucks: 1 },
    { name: 'Martial law',           at: 82,  patrols: 4, size: 4, trained: .8,  raid: 160, backup: 5, hunt: 420, convoy: 95,  top: 5, trucks: 2 },
    { name: 'Total mobilisation',    at: 128, patrols: 5, size: 5, trained: 1,   raid: 125, backup: 6, hunt: 300, convoy: 80,  top: 5, trucks: 2 },
  ],
  camps: ['', 'Checkpoint', 'Field camp', 'Garrison', 'Forward base', 'Headquarters'],
  file: { minute: .25, noise: .35, report: 2, call: 1, convoy: 1.5, camp: 5, wave: 1.5, stage: 6, regime: 20 }, // noise = a minute for every 1000 kW
  walk: 1.7, run: 4.2, drive: 5.6, near: 112,  // metres a second on the road; a group closer than `near` to a player is real people
  react: 3.5, call: 4.5, again: 7, quiet: 55,  // seconds before somebody reaches for the radio, on it, before the next man tries, between calls
  sight: 58, tell: 9, visit: [55, 100],        // how far a patrol sees a building, seconds to report it, seconds until somebody comes for it
  hear: kw => Math.min(660, 150 + 9.6 * Math.sqrt(kw)),   // metres from home at which a camp can hear the factory
  muster: { base: .62, each: .03, most: .85 }, // an assault is the base plus this for every level of every camp in earshot
  found: .3,                                   // share of convoys that pitch a new camp or take a lost one back, once they are looking for you
  truck: { hp: 900, bullet: .55, loot: l => ({ iron_plate: 30 + 12 * l, gear: 8 + 3 * l, coal: 12, rounds: 8 + 4 * l, ...(l > 1 ? { circuit: 6 + 3 * l } : {}), ...(l > 2 ? { steel: 8 + 4 * l } : {}) }), intel: 2, score: 350 },
};

// The way out. Holding assaults and clearing camps loosens the regime's grip down to `floor`; the transmitter does the rest.
export const FINALE = {
  floor: 25, rally: 15,                 // percent he keeps for as long as nobody has told the country
  perPercent: 5,             // seconds on the air for every percent he has left
  stages: [                  // parts drawn from stock, one stage after another, never touching the last `keep` of an item
    { name: 'Legs', need: { steel: 30, gear: 40 } }, { name: 'Mast', need: { steel: 40, wire: 80 } }, { name: 'Dishes', need: { circuit: 50, wire: 60 } },
  ],
  keep: 10, rate: 4,         // parts a second
  surge: 24, share: .36,     // seconds between surges in the last assault, and how big each is against a normal one
  bonus: 10000,
};
export const INTEL = { camp: l => 4 + 3 * l, veteran: .4, boss: 10 }; // veteran = how often one carries any

export const QUALITY = {
  low:    { pixel: 0.75, shadow: 1024, gtao: false, bloom: true, smaa: false, particles: 0.4, props: 0.4 },
  medium: { pixel: 1,    shadow: 2048, gtao: false, bloom: true, smaa: true,  particles: 0.7, props: 0.7 },
  high:   { pixel: 1,    shadow: 2048, gtao: true,  bloom: true, smaa: true,  particles: 1,   props: 1 },
  ultra:  { pixel: 1.5,  shadow: 4096, gtao: true,  bloom: true, smaa: true,  particles: 1.4, props: 1 },
};
