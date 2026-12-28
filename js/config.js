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
  stone:        { name: 'Stone',         shape: 'ore',   color: 0xa39c8c, hud: '#c4bba6' },
  crude:        { name: 'Crude oil',     shape: 'barrel', color: 0x23262a, hud: '#8b8fa0' },
  bauxite:      { name: 'Bauxite',       shape: 'ore',   color: 0x9a3f22, hud: '#d2694a' },
  concrete:     { name: 'Concrete',      shape: 'brick', color: 0x9d9c96, hud: '#cfcdc4' },
  aluminium:    { name: 'Aluminium',     shape: 'plate', color: 0xdfe6ea, hud: '#eef4f7' },
  plastic:      { name: 'Plastic',       shape: 'bar',   color: 0xe6e2d4, hud: '#f3efdf' },
  fuel:         { name: 'Fuel',          shape: 'can',   color: 0xb33a22, hud: '#f0714f' },
  rail:         { name: 'Rail',          shape: 'rail',  color: 0x7d8790, hud: '#aab4bd' },
  cshell:       { name: 'Cannon shell',  shape: 'tube',  color: 0xb08a3a, hud: '#e0b75c' },
  heshell:      { name: 'Howitzer shell', shape: 'tube', color: 0x59644a, hud: '#b8c88a' },
  motor:        { name: 'Motor',         shape: 'motor', color: 0x5f7f86, hud: '#86b4bd' },
  board:        { name: 'Control board', shape: 'board', color: 0x9a2f2f, hud: '#e06a62' },
  cpu:          { name: 'Processor',     shape: 'chip',  color: 0x2a4f9a, hud: '#7fa6ff' },
  frame:        { name: 'Heavy frame',   shape: 'frame', color: 0xb8893a, hud: '#e8b45c' },
  sci_red:      { name: 'Field data',    shape: 'flask', color: 0xe0452f, hud: '#ff6d57' },
  sci_green:    { name: 'Supply data',   shape: 'flask', color: 0x3fae4f, hud: '#6fdc7a' },
  sci_blue:     { name: 'Combat data',   shape: 'flask', color: 0x3f8fe0, hud: '#6db4ff' },
  sci_purple:   { name: 'Industrial data', shape: 'flask', color: 0x9a4fd0, hud: '#c78bf2' },
  sci_yellow:   { name: 'Signals data',  shape: 'flask', color: 0xd9b02c, hud: '#ffdc5e' },
  sci_white:    { name: 'State secrets', shape: 'flask', color: 0xe8ecef, hud: '#ffffff' },
  x_rifle:      { name: 'Rifle crate',   shape: 'box',   color: 0x7a6a3c, hud: '#cdb878' },
  x_radio:      { name: 'Radio set',     shape: 'box',   color: 0x4f7a6a, hud: '#8fd0b8' },
  x_gen:        { name: 'Field generator', shape: 'box', color: 0xc07a2c, hud: '#f2a552' },
  x_press:      { name: 'Printing press', shape: 'box',  color: 0x4c5f8a, hud: '#92abe6' },
  x_ballot:     { name: 'Ballot machine', shape: 'box',  color: 0xb8433c, hud: '#f2857d' },
  x_house:      { name: 'Flat-pack ministry', shape: 'box', color: 0xcfc8b4, hud: '#efe7cf' },
  intel:        { name: 'Intel',         shape: 'board', color: 0xc9a86a, hud: '#f0cf7a' }, // never made: camps, veterans and Dredges carry it
};
export const AMMO_PER_BOX = { rounds: 20, shells: 6, rockets: 1, cshell: 1, heshell: 1 }; // bullets in one crafted item

export const RECIPES = {
  // furnace: picked automatically from what arrives
  iron_plate:   { at: 'furnace',   in: { iron_ore: 1 },   out: { iron_plate: 1 },   time: 1.1 },
  copper_plate: { at: 'furnace',   in: { copper_ore: 1 }, out: { copper_plate: 1 }, time: 1.1 },
  steel:        { at: 'furnace',   in: { iron_plate: 3 }, out: { steel: 1 },        time: 4 },
  recycle:      { at: 'furnace',   in: { scrap: 2 },      out: { iron_plate: 1 },   time: 1.4 },
  concrete:     { at: 'furnace',   in: { stone: 2 },      out: { concrete: 1 },     time: 1.6 },
  aluminium:    { at: 'furnace',   in: { bauxite: 3 },    out: { aluminium: 1 },    time: 3, tech: 'electrolysis' },
  // assembler: the player picks
  gear:         { at: 'assembler', in: { iron_plate: 2 },                         out: { gear: 1 },    time: 1 },
  wire:         { at: 'assembler', in: { copper_plate: 1 },                       out: { wire: 2 },    time: 0.8 },
  circuit:      { at: 'assembler', in: { iron_plate: 1, wire: 3 },                out: { circuit: 1 }, time: 1.6 },
  rounds:       { at: 'assembler', in: { iron_plate: 1, copper_plate: 1 },        out: { rounds: 1 },  time: 1.2 },
  shells:       { at: 'assembler', in: { copper_plate: 1, iron_plate: 1, coal: 1 }, out: { shells: 1 },time: 1.6 },
  rockets:      { at: 'assembler', in: { steel: 1, circuit: 1, coal: 2 },         out: { rockets: 1 }, time: 4 },
  sci_red:      { at: 'assembler', in: { copper_plate: 1, gear: 1 },              out: { sci_red: 1 }, time: 3 },
  sci_green:    { at: 'assembler', in: { concrete: 1, gear: 1, wire: 2 },         out: { sci_green: 1 }, time: 4, tech: 'masonry' },
  motor:        { at: 'assembler', in: { steel: 1, gear: 2, wire: 3 },            out: { motor: 1 },   time: 4, tech: 'motors' },
  sci_blue:     { at: 'assembler', in: { circuit: 2, steel: 1, rounds: 1 },       out: { sci_blue: 1 }, time: 5, tech: 'motors' },
  rail:         { at: 'assembler', in: { steel: 1, concrete: 1 },                 out: { rail: 2 },    time: 1.5, tech: 'railway' },
  cshell:       { at: 'assembler', in: { steel: 2, coal: 1, copper_plate: 1 },    out: { cshell: 1 },  time: 3, tech: 'atgun' },
  heshell:      { at: 'assembler', in: { steel: 3, coal: 4, copper_plate: 2, circuit: 1 }, out: { heshell: 1 }, time: 6, tech: 'howitzer' },
  sci_purple:   { at: 'assembler', in: { motor: 1, plastic: 2, concrete: 2 },     out: { sci_purple: 1 }, time: 7, tech: 'halls' },
  board:        { at: 'assembler', in: { circuit: 2, plastic: 2, wire: 3 },       out: { board: 1 },   time: 4, tech: 'electrolysis' },
  sci_yellow:   { at: 'assembler', in: { board: 2, aluminium: 2 },                out: { sci_yellow: 1 }, time: 8, tech: 'electrolysis' },
  cpu:          { at: 'assembler', in: { board: 2, circuit: 6, aluminium: 1 },    out: { cpu: 1 },     time: 8, tech: 'microchips' },
  sci_white:    { at: 'assembler', in: { cpu: 2, frame: 1, intel: 1 },            out: { sci_white: 6 }, time: 12, tech: 'microchips' },
  // refinery
  plastic:      { at: 'refinery',  in: { crude: 1, coal: 1 },                     out: { plastic: 2 }, time: 2.5, tech: 'refining' },
  fuel:         { at: 'refinery',  in: { crude: 2 },                              out: { fuel: 1 },    time: 2, tech: 'refining' },
  // goods for export, and the frames that go into the big ones. The first two fit an assembler; after that it takes a hall
  x_rifle:      { at: 'assembler', in: { iron_plate: 3, gear: 2, rounds: 2 },     out: { x_rifle: 1 }, time: 3 },
  x_radio:      { at: 'assembler', in: { circuit: 2, wire: 4, iron_plate: 2 },    out: { x_radio: 1 }, time: 4, tech: 'motors' },
  x_gen:        { at: 'hall',      in: { motor: 2, steel: 2, wire: 6 },           out: { x_gen: 1 },   time: 5, tech: 'halls' },
  x_press:      { at: 'hall',      in: { motor: 2, plastic: 4, circuit: 4, steel: 2 }, out: { x_press: 1 }, time: 6, tech: 'halls' },
  frame:        { at: 'hall',      in: { steel: 4, aluminium: 2, motor: 1 },      out: { frame: 1 },   time: 6, tech: 'electrolysis' },
  x_ballot:     { at: 'hall',      in: { board: 2, aluminium: 3, plastic: 4 },    out: { x_ballot: 1 }, time: 7, tech: 'electrolysis' },
  x_house:      { at: 'hall',      in: { frame: 2, concrete: 12, cpu: 1 },        out: { x_house: 1 }, time: 10, tech: 'prefab' },
};

// size = [w,d] cells at rot 0. power>0 draws, power<0 supplies (kW).
export const BUILDINGS = {
  core:      { name: 'Embassy core',   size: [5, 5], hp: 3000, power: -140, supply: 9, solid: true, height: 9, hidden: true,
               desc: 'Legally an embassy. It powers what stands close to it and holds nothing. Lose it and none of this happened.' },
  belt:      { name: 'Conveyor',      size: [1, 1], hp: 60,  cost: { iron_plate: 1 }, cat: 'logistics', key: '1', drag: true, height: 0.35, speed: 1.6,
               desc: 'Carries items the way it points. Feeds straight into any machine it faces.' },
  splitter:  { name: 'Splitter',      size: [1, 1], hp: 90,  cost: { iron_plate: 4, gear: 1 }, cat: 'logistics', height: 0.6, speed: 1.6,
               desc: 'Shares items evenly between ahead, left and right.' },
  tunnel:    { name: 'Tunnel belt',   size: [1, 1], hp: 90,  cost: { iron_plate: 5, gear: 1 }, cat: 'logistics', height: 0.6, speed: 1.6, reach: 6,
               desc: 'Place an entrance, then an exit up to 6 tiles on. Items pass underneath.' },
  inserter:  { name: 'Loader arm',    size: [1, 1], hp: 80,  cost: { iron_plate: 1, gear: 1 }, power: 4, cat: 'logistics', key: '2', height: 1.2, swing: 0.58,
               desc: 'Takes from the tile behind it and drops on the tile in front.' },
  chest:     { name: 'Crate',         size: [1, 1], hp: 160, cost: { iron_plate: 6 }, cat: 'logistics', height: 0.9, solid: true, capacity: 800,
               desc: 'Holds 800 items. Belts and loader arms fill it, loader arms empty it, and you can open it with E.' },
  drill:     { name: 'Mining drill',  size: [2, 2], hp: 220, cost: { iron_plate: 8, gear: 3 }, power: 20, cat: 'production', key: '3', height: 2.6, solid: true, rate: 0.9,
               desc: 'Stands on ore. Pushes what it digs out of its front.' },
  furnace:   { name: 'Arc furnace',   size: [2, 2], hp: 260, cost: { iron_plate: 10 }, power: 25, cat: 'production', key: '4', height: 2.4, solid: true,
               desc: 'Smelts ore into plates, plates into steel, scrap into iron.' },
  assembler: { name: 'Assembler',     size: [3, 3], hp: 340, cost: { iron_plate: 12, gear: 5, circuit: 2 }, power: 40, cat: 'production', key: '5', height: 2.8, solid: true, makes: 'assembler',
               desc: 'Builds one recipe of your choice. Aim at it and press E to pick.' },
  pump:      { name: 'Oil pump',      size: [3, 3], hp: 380, cost: { iron_plate: 20, steel: 8, gear: 10 }, power: 60, cat: 'production', height: 3.4, solid: true, rate: .8, on: 'crude', tech: 'refining',
               desc: 'Stands on an oil seep and fills barrels. They come out of its front, ready for a belt.' },
  refinery:  { name: 'Refinery',      size: [3, 3], hp: 420, cost: { steel: 14, gear: 8, circuit: 6, concrete: 12 }, power: 90, cat: 'production', height: 5, solid: true, makes: 'refinery', tech: 'refining',
               desc: 'Turns crude oil into plastic or fuel. Aim at it and press E to pick.' },
  hall:      { name: 'Assembly hall', size: [5, 5], hp: 900, cost: { steel: 40, concrete: 50, motor: 8, circuit: 20 }, power: 260, cat: 'production', height: 5.2, solid: true, makes: 'hall', tech: 'halls',
               desc: 'For anything too big for a bench: generators, presses, heavy frames, ministries. Hungry, so belt every part in.' },
  turbine:   { name: 'Fuel turbine',  size: [3, 3], hp: 420, cost: { steel: 24, motor: 6, concrete: 20, circuit: 10 }, power: -1200, cat: 'power', height: 3.6, solid: true, burn: .2, fuel: 'fuel', tech: 'turbines',
               desc: 'Burns refined fuel for 1,200 kW. Seven coal generators in the space of two.' },
  solar:     { name: 'Solar field',   size: [3, 3], hp: 160, cost: { steel: 6, circuit: 10, copper_plate: 14 }, power: -60, cat: 'power', height: 1.6, solid: true, free: true, tech: 'solar',
               desc: 'Gives 60 kW and asks for nothing. Good for outposts.' },
  pylon:     { name: 'Pylon',         size: [2, 2], hp: 260, cost: { steel: 5, copper_plate: 8, concrete: 4 }, cat: 'power', height: 12, solid: true, supply: 4, link: 42, tech: 'motors',
               desc: 'Carries power 42 tiles to the next one. For outposts, and for making a point.' },
  warehouse: { name: 'Warehouse',     size: [3, 3], hp: 520, cost: { iron_plate: 24, steel: 6, concrete: 8 }, cat: 'logistics', height: 3, solid: true, capacity: 6000, tech: 'motors',
               desc: 'Holds 6,000 items. Belts and loader arms fill it, loader arms empty it, and you can open it with E.' },
  dronehub:  { name: 'Drone hub',     size: [3, 3], hp: 480, cost: { steel: 16, circuit: 20, motor: 6, concrete: 12 }, power: 60, cat: 'logistics', height: 2.6, solid: true, capacity: 600, range: 64, drones: 4, tech: 'drones',
               desc: 'Four drones that build what you planned and put back what was knocked down. They fetch the buildings from crates and warehouses within 64 m, or from the hub itself.' },
  workbench: { name: 'Gun workbench', size: [2, 2], hp: 240, cost: { iron_plate: 20, gear: 8, circuit: 2 }, cat: 'operation', height: 1.5, solid: true, tech: 'gunsmith',
               desc: 'Press E on it to put parts on your guns: suppressors, sights, lasers, grips, magazines and paint.' },
  terminal:  { name: 'Export terminal', size: [5, 5], hp: 1400, cost: { iron_plate: 60, gear: 20, circuit: 6 }, power: 30, cat: 'operation', height: 4.6, solid: true,
               desc: 'Officially you export things. Feed it whatever the current order asks for, by belt or loader arm.' },
  station:   { name: 'Rail station',  size: [7, 7], hp: 1500, cost: { steel: 40, concrete: 80, gear: 20, circuit: 12 }, power: 60, cat: 'logistics', height: 5.6, solid: true, tech: 'railway', capacity: 4800,
               desc: 'The line runs through it from side to side. Belts bring goods to one platform and take them away from the front of the other. Lay track up to its ends, then press E on it to buy a train.' },
  level:     { name: 'Level ground', size: [1, 1], hp: 1, cost: { coal: 10, steel: 1 }, cat: 'logistics', height: .3, tool: 'level', tech: 'yield1',
               desc: 'Blasts cliffs, hills and gullies flat so that you can build there. The more rock, the more coal and steel it takes, and some of it comes back as stone. The cliffs also keep people out.' },
  track:     { name: 'Railway track', size: [1, 1], hp: 1, cost: { rail: 1 }, cat: 'logistics', height: .3, tool: 'rail', tech: 'railway',
               desc: 'Click where the line starts, then where it goes. Curves, bridges and tunnels look after themselves. One rail every 2 m; bridges and tunnels also take concrete.' },
  depot:     { name: 'Truck depot',   size: [5, 5], hp: 800, cost: { steel: 12, concrete: 24, gear: 12, circuit: 6 }, power: 30, cat: 'logistics', height: 3.4, solid: true, tech: 'freight', road: 24, capacity: 1200,
               desc: 'Loads trucks that drive the real roads to another depot. Build one at each end, within 24 m of a road.' },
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
  cannon:    { name: 'Anti-armour gun', size: [2, 2], hp: 700, cost: { steel: 24, gear: 12, motor: 3, concrete: 10 }, cat: 'defence', height: 2.4, solid: true, tech: 'atgun',
               ammo: 'cshell', ammoCap: 8, range: 62, dmg: 460, splash: 2.6, rof: .42, turn: 1.3, desc: 'Fires cannon shells. Looks for vehicles first, then for whatever is biggest.' },
  flak:      { name: 'Anti-air gun',  size: [2, 2], hp: 480, cost: { steel: 16, gear: 14, motor: 4, circuit: 8 }, cat: 'defence', height: 2.6, solid: true, tech: 'flak',
               ammo: 'rounds', ammoCap: 12, range: 105, dmg: 19, rof: 5.5, turn: 2.6, desc: 'Shells that burst next to whatever flies. Ignores everything on the ground. Takes rifle rounds.' },
  howitzer:  { name: 'Howitzer',      size: [3, 3], hp: 900, cost: { steel: 60, concrete: 40, gear: 30, motor: 6, circuit: 10 }, cat: 'defence', height: 2.6, solid: true, tech: 'howitzer',
               ammo: 'heshell', ammoCap: 12, range: 480, minRange: 60, dmg: 520, rof: .16, turn: .5, desc: 'Fires where you tell it to, up to 480 m away. Open the map, press Artillery and pick a spot. Takes howitzer shells.' },
  cram:      { name: 'Shell interceptor', size: [2, 2], hp: 520, cost: { steel: 30, gear: 24, motor: 8, circuit: 24 }, power: 80, cat: 'defence', height: 2.8, solid: true, tech: 'howitzer',
               ammo: 'rounds', ammoCap: 24, range: 46, reachUp: 230, window: 3.1, rof: 60, turn: 5.5, hit: [.6, .78], desc: 'Shoots shells and mortar rounds out of the air before they land within 46 m of it. Not every one of them. Takes rifle rounds, a lot of them, and power.' },
  tesla:     { name: 'Arc tower',     size: [2, 2], hp: 480, cost: { steel: 8, wire: 20, circuit: 8 }, power: 60, cat: 'defence', height: 5.2, solid: true, tech: 'arc',
               range: 15, dmg: 55, chain: 4, rof: 1.1, desc: 'Chains lightning through packs. Runs on power alone.' },
  transmitter: { name: 'Transmitter', size: [5, 5], hp: 9000, cost: { steel: 200, concrete: 400, motor: 40, board: 40 }, power: 10000, cat: 'operation', height: 3.4, solid: true, tech: 'broadcast', single: true, reach: 42, frail: 2.2,
               desc: 'Tells the whole country he has resigned. Goes up in five stages from parts you belt or carry into it, then needs 10,000 kW to speak.' },
  radio:     { name: 'Radio tower',   size: [2, 2], hp: 360, cost: { iron_plate: 16, gear: 4, circuit: 4 }, power: 20, cat: 'operation', height: 2.6, solid: true,
               desc: 'Carries squad radio 190 m each way and passes it on to towers up to 380 m off. Silent without power.' },
  cbradar:   { name: 'Tracking radar',   size: [2, 2], hp: 360, cost: { steel: 12, circuit: 20, copper_plate: 30, motor: 2 }, power: 60, cat: 'operation', height: 3.4, solid: true, tech: 'cbradar',
               desc: 'Follows a shell back to the gun that fired it and puts that on your map. Sounds the siren while there is still time to move. Shell interceptors hit more often with one running. One is enough.' },
  motorpool: { name: 'Motor pool',    size: [5, 5], hp: 700, cost: { iron_plate: 60, steel: 10, gear: 20, circuit: 6 }, power: 40, cat: 'operation', height: .25, tech: 'motorpool',
               desc: 'Builds your vehicles from what you carry. Park beside it to repair and rearm.' },
  helipad:   { name: 'Helipad',       size: [5, 5], hp: 700, cost: { concrete: 40, steel: 20, circuit: 10 }, power: 40, cat: 'operation', height: .25, tech: 'heli',
               desc: 'Builds a helicopter from what you carry. Land on it to repair, rearm and refuel, from your backpack or a crate beside it.' },
  locker:    { name: 'Ammo locker',   size: [1, 1], hp: 200, cost: { iron_plate: 8, gear: 2 }, cat: 'defence', key: '0', height: 1.6, solid: true, radius: 3, capacity: 400,
               desc: 'Holds ammunition for everybody. Belt or carry it in, then stand near to refill your guns.' },
  lamp:      { name: 'Floodlight',    size: [1, 1], hp: 70,  cost: { iron_plate: 2, copper_plate: 1 }, power: 3, cat: 'power', height: 5, supply: 0,
               desc: 'Lights the ground after dark.' },
};
export const BUILD_CATS = { logistics: 'Logistics', production: 'Production', power: 'Power', walls: 'Walls', defence: 'Turrets', operation: 'Operation' };

export const LAB_TIME = 5; // seconds per data item
// What you carry. A slot holds one stack of one thing. START_STOCK is what everybody lands with.
export const PACK = { slots: 80, digEvery: .45, stack: { ore: 50, barrel: 50, plate: 100, gear: 100, coil: 200, board: 200, box: 100, tube: 50, brick: 100, bar: 100, can: 50, rail: 100, motor: 50, chip: 100, frame: 50, flask: 200 } };
export const START_STOCK = { iron_plate: 180, copper_plate: 60, gear: 50, circuit: 16, rounds: 14, coal: 20 };

// spread in degrees, recoil in degrees/shot, times in seconds
// Guns share keys by kind: press the key again for the other one. start = you land with it. parts and make = what one takes, and how long.
export const WEAPONS = {
  sidekick: { name: 'M9 Sidekick', cls: 'Sidearm', slot: 1, ammo: null, mag: 15, auto: false, rof: 450, dmg: 34, crit: 1.8, range: 60, falloff: [18, 45, 0.55],
              hip: 1.6, ads: 0.15, adsTime: 0.13, adsFov: 66, recoil: [0.8, 0.3], reload: 1.15, reloadEmpty: 1.55, move: 1.0, parts: { iron_plate: 20, gear: 6 }, make: 4, desc: 'Never runs dry in reserve.' },
  knife:    { name: 'Field knife', cls: 'Knife', slot: 1, ammo: null, melee: 160, time: .42, mag: 1, auto: true, rof: 140, dmg: 160, crit: 1, range: 3, falloff: [3, 3, 1],
              hip: 0, ads: 0, adsTime: 0.2, adsFov: 80, recoil: [0, 0], reload: 1, move: 1.08, start: true, desc: 'Declared at customs as a letter opener.' },
  kestrel:  { name: 'KR-7 Kestrel', cls: 'Assault rifle', slot: 2, ammo: 'rounds', mag: 32, reserve: 192, auto: true, rof: 760, dmg: 27, crit: 1.75, range: 120, falloff: [35, 80, 0.6],
              hip: 2.1, ads: 0.08, adsTime: 0.2, adsFov: 60, recoil: [0.34, 0.16], reload: 1.7, reloadEmpty: 2.3, move: 0.96, tech: 'kestrel', parts: { steel: 15, gear: 40, circuit: 10 }, make: 12, desc: 'Honest, flat-shooting, hungry.' },
  wasp:     { name: 'Wasp 9', cls: 'Submachine gun', slot: 2, ammo: 'rounds', mag: 30, reserve: 180, auto: true, rof: 940, dmg: 20, crit: 1.6, range: 70, falloff: [14, 38, 0.5],
              hip: 1.7, ads: 0.14, adsTime: 0.15, adsFov: 64, recoil: [0.26, 0.2], reload: 1.45, reloadEmpty: 1.95, move: 1.03, tech: 'wasp', parts: { iron_plate: 40, gear: 20, circuit: 4 }, make: 8, desc: 'Fast, light, and rude at close range.' },
  brute:    { name: 'Brute 12', cls: 'Shotgun', slot: 3, ammo: 'shells', mag: 8, reserve: 40, auto: false, rof: 88, dmg: 17, pellets: 9, crit: 1.4, range: 32, falloff: [8, 22, 0.25],
              hip: 4.2, ads: 2.6, adsTime: 0.2, adsFov: 62, recoil: [3.4, 0.8], reload: 0.5, perShell: true, pump: true, move: 0.96, tech: 'brute', parts: { iron_plate: 60, gear: 24 }, make: 9, desc: 'Doorway etiquette.' },
  longbow:  { name: 'Longbow .50', cls: 'Marksman rifle', slot: 4, ammo: 'rounds', cost: 4, mag: 6, reserve: 36, auto: false, rof: 62, dmg: 190, crit: 2.4, range: 260, falloff: [200, 260, 0.9], pierce: 3,
              hip: 6, ads: 0, adsTime: 0.32, adsFov: 16, scope: true, recoil: [4.2, 0.7], reload: 2.6, reloadEmpty: 3.2, bolt: true, move: 0.9, tech: 'longbow', parts: { steel: 40, gear: 40, circuit: 15 }, make: 16, desc: 'One round, three problems.' },
  hailstorm:{ name: 'HS-9 Hailstorm', cls: 'Light machine gun', slot: 5, ammo: 'rounds', mag: 125, reserve: 375, auto: true, rof: 820, spin: 0.16, dmg: 33, crit: 1.5, range: 90, falloff: [25, 70, 0.55],
              hip: 3, ads: 0.3, adsTime: 0.32, adsFov: 60, recoil: [0.36, 0.26], reload: 4.2, reloadEmpty: 4.2, move: 0.78, tech: 'hailstorm', parts: { steel: 80, gear: 80, motor: 10 }, make: 20, desc: 'A production problem with a trigger.' },
  anvil:    { name: 'Anvil launcher', cls: 'Launcher', slot: 6, ammo: 'rockets', mag: 1, reserve: 8, auto: false, rof: 60, dmg: 340, splash: 6.5, speed: 48, projectile: 'rocket', range: 300, crit: 1,
              hip: 1, ads: 0, adsTime: 0.3, adsFov: 45, recoil: [5, 1], reload: 2.4, reloadEmpty: 2.4, move: 0.86, tech: 'anvil', parts: { steel: 80, circuit: 60, motor: 20 }, make: 24, desc: 'For anything with a health bar.' },
  stork:    { name: 'Stork 60', cls: 'Field mortar', slot: 6, ammo: 'rockets', mag: 1, reserve: 10, auto: false, rof: 60, dmg: 250, splash: 7.5, lob: [28, 190], projectile: 'shell', range: 190, crit: 1,
              hip: 1, ads: 0, adsTime: 0.3, adsFov: 50, recoil: [2.6, .7], reload: 2.1, reloadEmpty: 2.1, move: 0.86, tech: 'stork', parts: { steel: 60, gear: 40, concrete: 10, circuit: 12 }, make: 18, desc: 'Look up to throw further. The ring shows where it lands, hill or no hill.' },
  heron:    { name: 'Heron', cls: 'Guided missile', slot: 6, ammo: 'rockets', cost: 2, mag: 1, reserve: 6, auto: false, rof: 40, dmg: 950, splash: 4.5, speed: 74, projectile: 'missile', lock: 1.25, range: 340, crit: 1,
              hip: 1, ads: 0, adsTime: 0.38, adsFov: 26, recoil: [3.4, .8], reload: 3.4, reloadEmpty: 3.4, move: 0.82, tech: 'heron', parts: { aluminium: 60, circuit: 80, motor: 30, board: 12 }, make: 30, desc: 'Aim at something with an engine until it locks. It climbs, and comes down on the roof.' },
};
// How far off a shot gives you away, in metres. A suppressor brings that down.
export const LOUD = { sidekick: 45, wasp: 55, kestrel: 62, brute: 62, longbow: 95, hailstorm: 80, anvil: 80, stork: 40, heron: 80, knife: 0 };
// Parts for guns. Made at the workbench, once for the whole squad; everybody fits out his own. The numbers multiply what the gun has.
export const FITS = {
  supp:   { slot: 'muzzle', name: 'Suppressor', for: ['sidekick', 'wasp', 'kestrel', 'longbow'], tech: 'quiet', parts: { steel: 10, gear: 6 }, loud: .3, reach: .92, adsTime: 1.08, text: 'Camps hear a third as far, there is no flash, and a man who drops alone is missed later.' },
  brake:  { slot: 'muzzle', name: 'Muzzle brake', for: ['wasp', 'kestrel', 'longbow', 'hailstorm'], parts: { steel: 12, gear: 4 }, recoil: .7, loud: 1.25, text: 'Much less climb. Everybody hears about it.' },
  choke:  { slot: 'muzzle', name: 'Tight choke', for: ['brute'], parts: { steel: 8, gear: 4 }, hip: .74, ads: .74, reach: 1.25, text: 'The pellets stay together a quarter further.' },
  dot:    { slot: 'optic', name: 'Red dot', for: ['sidekick', 'brute'], parts: { circuit: 6, iron_plate: 8 }, adsTime: .88, ads: .7, text: 'A clean picture instead of iron, and up faster.' },
  x3:     { slot: 'optic', name: '3x scope', for: ['kestrel', 'hailstorm'], parts: { circuit: 10, steel: 6 }, adsFov: 27, adsTime: 1.15, ads: .6, text: 'Three times closer. Slower to raise.' },
  laser:  { slot: 'laser', name: 'Green laser', for: ['wasp', 'kestrel', 'hailstorm'], parts: { circuit: 14, copper_plate: 8 }, hip: .62, text: 'Tighter from the hip. You see the beam at night, and only you do.' },
  grip:   { slot: 'grip', name: 'Raked grip', for: ['wasp', 'kestrel'], parts: { iron_plate: 14, gear: 4 }, recoil: .82, text: 'Something to pull back on. Less climb on long bursts.' },
  ext:    { slot: 'mag', name: 'Long magazine', for: ['sidekick', 'wasp', 'kestrel', 'longbow'], parts: { iron_plate: 20, gear: 6 }, mag: 1.4, reload: 1.12, text: '40% more in every magazine. A little slower to change.' },
  quick:  { slot: 'mag', name: 'Pull ring', for: ['wasp', 'kestrel'], parts: { iron_plate: 8, wire: 10 }, reload: .76, text: 'Magazines come out a quarter faster.' },
  sand: { slot: 'paint', name: 'Sand' }, olive: { slot: 'paint', name: 'Olive' }, winter: { slot: 'paint', name: 'Winter' }, slate: { slot: 'paint', name: 'Slate' }, rust: { slot: 'paint', name: 'Safety orange' },
};
export const FIT_SLOTS = { muzzle: 'Muzzle', optic: 'Sight', laser: 'Laser', grip: 'Grip', mag: 'Magazine', paint: 'Paint' };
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
  gunship:   { name: 'Shrike', hp: 950, speed: 17, dmg: 32, rate: .085, range: 92, radius: 3, height: 3.6, budget: 78, score: 2800, scrap: 60, targets: 'player', from: 14, vehicle: true, air: true, shot: 7, intel: 4,
               desc: 'A gunship. It circles, and warns you once before the rockets. Anti-air guns and Herons reach it, and so do bullets, slowly.' },
  aagun:     { name: 'Anti-air gun', hp: 520, speed: 0, dmg: 24, rate: .15, range: 122, radius: 1.5, height: 2.2, budget: 30, score: 600, scrap: 20, targets: 'player', from: 99, vehicle: true, shot: 6,
               desc: 'Stands in the bigger camps once you fly. Go round it, or go in on foot and take it apart.' },
  fieldgun:  { name: 'Field gun', hp: 620, speed: 0, dmg: 0, rate: 1, range: 1, radius: 1.7, height: 2.1, budget: 30, score: 900, scrap: 26, targets: 'player', from: 99, vehicle: true, intel: 3,
               desc: 'Shells your site from a camp far away. Shoot back with a howitzer, or go there and stop it.' },
};

export const WAVES = {
  first: 330, gap: 285, gapMost: 510, gapEach: 12, earlyBonus: 5, // seconds of quiet, longer with every assault held: a big factory needs time, and N calls them early; score per second skipped
  budget: w => Math.round(8 + w * 5.5 + Math.pow(w, 1.75) * 1.25), // before signature and G.state.pressure
  hp: w => 1 + Math.max(0, w - 5) * 0.045,
  dmg: w => 1 + Math.max(0, w - 6) * 0.035,
  bossEvery: 10, maxAlive: 45,
  trained: w => w < 4 ? 0 : Math.min(0.92, w < 8 ? 0.22 + (w - 4) * 0.07 : 0.5 + (w - 8) * 0.08), // share of soldiers among the irregulars: none before wave 4, half by 8, most by 12
  signature: s => 1 + Math.min(0.8, s / 14000),              // s = kW demand: bigger factory, bigger assault
};

// Artillery (arty.js). spread: metres round the spot, when somebody can see it land and when nobody can. Yours, then theirs.
export const ARTY = {
  salvo: 3, splash: 11, spread: [6, 15], eyes: 190, each: .07, most: .6, heal: 900, // shells an order; how much of an empty-looking camp a shell takes away, at most, and seconds until it is whole again
  theirs: { from: 12, late: 26, range: 460, most: 2, hp: 1000, back: 900, first: [70, 80], every: [105, 75], shells: 4, gap: 1.4, dmg: 190, splash: 5.5, spread: [14, 9, 6], sure: [170, 95, 45, 0], // sure: how well you know where the gun is after each salvo
    wants: { turret: 4, mortar: 5, cannon: 5, howitzer: 9, cram: 4, cbradar: 6, flak: 4, generator: 7, turbine: 9, assembler: 6, hall: 9, refinery: 8, furnace: 4, lab: 7, drill: 4, warehouse: 4, terminal: 6, station: 5, solar: 2, dronehub: 5, motorpool: 4, helipad: 5, transmitter: 8 } },
};

// Vehicles, theirs and yours. armour = how much of each kind of hit gets through; weak = the same for an engine deck hit from behind.
export const VEHICLES = {
  most: 4, // how many of yours at once
  armour: {
    technical: { bullet: 1, heavy: 1.3, blast: 1.3 }, armcar: { bullet: .16, heavy: .8, blast: 1.1 }, apc: { bullet: .12, heavy: .55, blast: 1 },
    tank: { bullet: 0, heavy: .1, blast: .85, weak: { bullet: .4, heavy: 1.1, blast: 1.8 } },
    gunship: { bullet: .34, heavy: .9, blast: 1.15, flak: 1, weak: { bullet: .75, heavy: 1.5, blast: 1.15, flak: 1 } }, aagun: { bullet: .55, heavy: 1.2, blast: 1.3 }, fieldgun: { bullet: .4, heavy: 1.1, blast: 1.3 }, heli: { bullet: .4, heavy: .9, blast: 1.3, flak: 1 },
  },
  shield: { armcar: .22, tank: .05, heli: .55 }, // what your own armour lets through of bullets meant for you
  drive: { technical: { accel: 5, brake: 11, turn: 1.1, radius: 6 }, armcar: { accel: 5.2, brake: 12, turn: 1, radius: 6.4, top: 17 }, apc: { accel: 3, brake: 9, turn: .8, radius: 8 }, tank: { accel: 3.4, brake: 10, turn: .85, radius: 5, pivot: true, top: 11.5 },
    heli: { top: 31, side: 17, climb: 9, sink: 9, turn: 1.9, grip: 1.15, burn: .3 } }, // metres and radians a second, and fuel
  guns: { // theirs. burst and rest in rounds and seconds, turn in radians a second, lay = how long a tank takes to be sure
    technical: { range: 52, speed: 95, rate: .11, burst: 12, rest: 1.7, turn: 2.2, sound: 'mounted_mg' }, armcar: { range: 58, speed: 100, rate: .12, burst: 14, rest: 1.6, turn: 1.8, sound: 'mounted_mg' },
    apc: { range: 62, speed: 90, rate: .3, burst: 5, rest: 2.4, turn: 1.3, splash: 2.2, sound: 'autocannon' }, tank: { range: 78, speed: 110, rate: 5.5, turn: .7, lay: 1.15, shell: true, splash: 5, bld: 3.4, sound: 'tank_cannon' },
    gunship: { range: 92, speed: 105, rate: .085, burst: 11, rest: 2.3, turn: 1.8, stand: 44, rockets: 6, podRest: 12, lay: 1.3, bld: 1.5 }, aagun: { range: 122, rate: .15, burst: 7, rest: 1.5, turn: 1.3, dmg: 24 },
  },
  yours: {
    armcar: { name: 'Armoured car', hp: 1500, seats: 3, slew: 2.6, belt: 600, shells: 0, mg: 46, rof: 620, cost: { steel: 30, iron_plate: 60, gear: 40, circuit: 15 }, desc: 'Fast, with a .50 on the roof. Shrugs off rifles, and people who stand in the road. Seats three.' },
    tank: { name: 'Battle tank', hp: 6000, seats: 4, slew: 1.5, belt: 900, shells: 30, dmg: 620, splash: 8.5, reload: 2.6, mg: 46, rof: 700, tech: 'tank', cost: { steel: 180, iron_plate: 120, gear: 90, circuit: 60 }, desc: 'A cannon that flattens a camp, a .50 for whoever is left, and armour that makes the rest of it a formality. Pushes trees over. Seats four.' },
    heli: { name: 'Pelican', pad: 'helipad', hp: 1100, seats: 4, slew: 3.2, belt: 500, shells: 0, mg: 22, rof: 640, rocket: 170, fuel: 100, can: 5, tech: 'heli', cost: { aluminium: 120, steel: 60, motor: 50, board: 30 }, desc: 'A transport helicopter with a light gun under the nose. Carries four people and one full crate, burns fuel, and does not like being shot at.' },
  },
};

// arms = guns you land with besides the knife. How hard the government tries. budget = how many come, hp and dmg = how good they are, gap = how long you get between assaults.
export const DIFFS = {
  recruit:  { name: 'Recruit',  budget: .7,  hp: .85, dmg: .65, gap: 1.25, arms: ['sidekick'], desc: 'Fewer of them, worse shots, and longer to build. A good first run.' },
  regular:  { name: 'Regular',  budget: 1,   hp: 1,   dmg: 1,   gap: 1,    arms: ['sidekick'], desc: 'The intended fight. You will need walls, autoguns and a working factory.' },
  veteran:  { name: 'Veteran',  budget: 1.35, hp: 1.12, dmg: 1.25, gap: .9, desc: 'You land with only a knife. Bigger assaults, closer together. Expect to rebuild.' },
  deniable: { name: 'Deniable', budget: 1.75, hp: 1.25, dmg: 1.55, gap: .8, final: true, desc: 'You land with only a knife, and we told them you were coming. If the core falls, the run is over for good.' },
};
// The assaults he plans himself, one for every order you ship. after = orders delivered; it is the next assault after that.
export const SETS = [
  { id: 'crackdown', after: 1, name: 'The crackdown', sub: 'Regular army on every road', mood: 'storm', budget: 1.5, least: 70, most: 150, elite: .12, intel: 10, grip: 3, cars: { technical: 2 }, mix: { rifleman: 6, heavy: 2.5, marksman: 1.5, sapper: 1.5, grenadier: 1 }, gates: [3, 4] },
  { id: 'night', after: 2, name: 'The night raid', sub: 'Demolition crews first. Watch your walls', mood: 'night', budget: 1.6, least: 140, most: 260, elite: .2, intel: 16, grip: 3, mix: { sapper: 4, runner: 4, rifleman: 4, marksman: 2, heavy: 1 }, gates: [3, 4] },
  { id: 'blockade', after: 3, name: 'The blockade', sub: 'Everything he owns with a machine gun bolted to it', mood: 'storm', budget: 1.6, least: 220, most: 380, elite: .2, intel: 24, grip: 3, cars: { technical: 5, armcar: 2 }, mix: { rifleman: 5, runner: 4, grenadier: 2, heavy: 2 }, gates: [3, 5] },
  { id: 'broom', after: 4, name: 'Operation Clean Broom', sub: 'Mortars, carriers and a Dredge. The name was a committee decision', mood: 'storm', budget: 1.7, least: 300, most: 540, elite: .3, intel: 32, grip: 3, dredge: 1, cars: { apc: 2, armcar: 2 }, mix: { rifleman: 5, grenadier: 4, sapper: 3, heavy: 3, marksman: 1 }, gates: [4, 5] },
  { id: 'armour', after: 5, name: 'The armoured division', sub: 'All of his tanks. He has been saving them for a parade', mood: 'storm', budget: 1.8, least: 420, most: 760, elite: .4, intel: 45, grip: 3, cars: { tank: 3, apc: 2, technical: 2, gunship: 1 }, mix: { rifleman: 5, heavy: 3, sapper: 2, marksman: 2 }, gates: [4, 5] },
  { id: 'guard', after: 6, name: 'The Presidential Guard', sub: 'The best he has. Beat them and nothing stands between you and the microphone', mood: 'night', budget: 2, least: 560, most: 1000, elite: .6, intel: 60, grip: 3, dredge: 2, cars: { tank: 2, armcar: 2, apc: 1, gunship: 2 }, mix: { rifleman: 5, heavy: 3.5, marksman: 2, grenadier: 2, sapper: 2 }, gates: [4, 5] },
];

// How it is won. Control sells the invasion as an export business, and these are the orders. Each one shipped takes the floor out
// from under him; he plans something himself after every one. floor = as low as his grip can go while the order is still open.
// heat = how hard he fights by then, on the old scale of assaults (waves.js, enemies.js).
export const ORDERS = [
  { id: 'arms', name: 'Sporting goods', for: 'For the hunting clubs. There were four last year. There are nine hundred now.', need: { x_rifle: 300 }, floor: 88, heat: 0 },
  { id: 'radio', name: 'Easy listening', for: 'Every kitchen in the country wants a radio. They have heard ours has jokes.', need: { x_rifle: 700, x_radio: 500 }, floor: 76, heat: 6 },
  { id: 'power', name: 'Rural lighting', for: 'He switched off the provinces to save money. We are switching them back on.', need: { x_radio: 1200, x_gen: 500 }, floor: 64, heat: 10 },
  { id: 'press', name: 'Office supplies', for: 'Printing presses, for people who suddenly have a lot to say.', need: { x_gen: 1200, x_press: 900 }, floor: 52, heat: 14 },
  { id: 'vote', name: 'Stationery', for: 'Ballot machines. The last ones only had the one button.', need: { x_press: 1500, x_ballot: 1600 }, floor: 40, heat: 18 },
  { id: 'state', name: 'A government, flat-packed', for: 'Ministries, assembly required. Somebody has to have a desk ready when he goes.', need: { x_ballot: 3000, x_house: 1500 }, floor: 25, heat: 23 },
];
export const HEAT = { last: 28, each: .4, most: 4, early: 6 }; // after the last order; a little more for every assault since the last delivery; the first few count as themselves

export const RANKS = [0, 1500, 4000, 8000, 14000, 22000, 34000, 50000, 72000, 100000]; // score thresholds

// Killstreaks: score earned without dying
export const STREAKS = {
  sweep:   { name: 'Recon sweep',  need: 700,  key: 'KeyZ', desc: 'Marks every hostile through walls for 20 s.' },
  hammer:  { name: 'Hammerfall',   need: 1800, key: 'KeyX', desc: 'Orbital shells on the spot you aim at.' },
  gunship: { name: 'Overwatch',    need: 4000, key: 'KeyV', desc: 'A gunship circles and fires for 25 s.' },
};

// Research. Fourteen branches, ten tiers. cost = data items the labs work through; intel is taken, everything else is made.
// fx keys multiply into G.mods, except the ones in ADDS (research.js), which add. path = on the shortest road to the transmitter.
// repeat = can be studied again and again, each time this much dearer.
export const BRANCHES = [['industry', 'Industry', 'New machines and materials'], ['factory', 'Factory', 'More, faster'], ['mining', 'Mining', 'What is under it all'], ['power', 'Power', 'Keeps the rest moving'], ['science', 'Science', 'Faster research'], ['rail', 'Railway', 'Bulk, at speed'], ['motor', 'Motor pool', 'Vehicles and trucks'], ['defence', 'Defence', 'Walls and turrets'], ['arms', 'Automatics', 'Guns to build at the core'], ['guns', 'Guns', 'More of them, then better'], ['heavy', 'Workshop', 'Parts, and heavier things'], ['ammo', 'Handling', 'Every gun you carry'], ['asset', 'Asset 11', 'You'], ['sky', 'Air support', 'Friends in high places'], ['air', 'Aviation', 'Things of yours that fly'], ['operation', 'Operation', 'How this ends']];
export const TIERS = [['Arrival', 'Field data'], ['Foothold', 'Supply data'], ['Expansion', 'Supply data'], ['Escalation', 'Combat data'], ['Industry', 'Industrial data'], ['Overreach', 'Industrial data'], ['Signals', 'Signals data'], ['Leverage', 'State secrets'], ['Collapse', 'State secrets'], ['Regime change', 'All of it, by the thousand']];
export const DATA = ['sci_red', 'sci_green', 'sci_blue', 'sci_purple', 'sci_yellow', 'sci_white', 'intel']; // what a lab takes
export const TECH = {
  wasp: { name: 'Wasp 9 submachine gun', branch: 'arms', tier: 1, cost: { sci_red: 20 }, unlock: { weapon: 'wasp' }, short: 'A submachine gun to build', desc: 'Your first automatic. Fires rifle rounds, eats them quickly, and prefers company at close range.' },
  kestrel: { name: 'KR-7 Kestrel', branch: 'arms', tier: 2, cost: { sci_red: 90 }, req: ['wasp'], unlock: { weapon: 'kestrel' }, short: 'An assault rifle to build', desc: 'The one the brochure had on the cover. It needs steel: put iron plates through a furnace a second time.' },
  hailstorm: { name: 'HS-9 Hailstorm', branch: 'arms', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['kestrel'], unlock: { weapon: 'hailstorm' }, short: 'A light machine gun to build', desc: 'A belt of 125 and no interest in saving any of it.' },
  brute: { name: 'Brute 12 shotgun', branch: 'guns', tier: 1, cost: { sci_red: 25 }, unlock: { weapon: 'brute' }, short: 'A shotgun to build', desc: 'Settles things at close range. Needs shells: copper, iron and coal.' },
  longbow: { name: 'Longbow .50', branch: 'guns', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['brute'], unlock: { weapon: 'longbow' }, short: 'A sniper rifle to build', desc: 'Punches through three targets in a line. Uses four rifle rounds a shot.' },
  anvil: { name: 'Anvil launcher', branch: 'guns', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 12 }, req: ['longbow'], unlock: { weapon: 'anvil' }, short: 'A rocket launcher to build', desc: 'For excavators, and anyone standing near one. Needs rockets.' },
  match: { name: 'Match barrels', branch: 'guns', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['anvil'], fx: { recoil: .6, crit: 1.3 }, short: '40% less recoil, 30% harder headshots', desc: 'Every gun you own, built the way the brochure showed it.' },
  apcore: { name: 'Penetrator rounds', branch: 'guns', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['match'], fx: { ap: 2.5 }, short: 'Bullets do 2.5 times as much to armour', desc: 'A rifle still will not stop a tank. It will now be noticed by one.' },
  trigger: { name: 'Lighter triggers', branch: 'guns', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['apcore'], fx: { rof: 1.15 }, short: 'Every gun fires 15% faster', desc: 'The safety officer has asked for it in writing. We have sent him a pen.' },
  cluster: { name: 'Cluster warheads', branch: 'guns', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['trigger'], fx: { blast: 1.4 }, short: '+40% blast from everything that explodes', desc: 'Rockets, grenades, mines and Hammerfall. The leaflet says 40% more democratic.' },
  guided: { name: 'Guided rockets', branch: 'guns', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['cluster'], fx: { rocketDmg: 1.6, rocketSpeed: 2 }, short: 'Anvil rockets do 60% more and fly twice as fast', desc: 'They cannot be reasoned with, and they have very good eyesight.' },
  ballisticsx: { name: 'Ballistics programme', branch: 'guns', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['guided'], fx: { bulletDmg: 1.1 }, repeat: 1.3, short: '+10% bullet damage, as often as you like', desc: 'A standing budget line. Every round of it costs more than the last, and works.' },

  gunsmith: { name: 'Gunsmithing', branch: 'heavy', tier: 2, cost: { sci_red: 90 }, unlock: { building: 'workbench' }, short: 'Unlocks a workbench: sights, grips, lasers, magazines', desc: 'A bench, a vice and a drawer nobody is allowed to open. Everything you make on it fits every gun of its kind.' },
  quiet: { name: 'Quiet work', branch: 'heavy', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['gunsmith'], short: 'Suppressors, and night vision for everybody', desc: 'It gets dark after every second assault. They see half as far then. With goggles, you do not.' },
  stork: { name: 'Stork 60 field mortar', branch: 'heavy', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['quiet'], unlock: { weapon: 'stork' }, short: 'A mortar you carry, over hills and into camps', desc: 'Throws a rocket 190 metres over whatever is in the way. It delivers.' },
  heron: { name: 'Heron guided missile', branch: 'heavy', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['stork', 'electrolysis'], unlock: { weapon: 'heron' }, short: 'Locks on to anything with an engine and hits it from above', desc: 'Patient, then sudden. One is usually enough for an armoured car. A tank gets two.' },
  howitzer: { name: 'Artillery', branch: 'heavy', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['stork'], unlock: { building: ['howitzer', 'cram'] }, short: 'Unlocks howitzers, and a gun that shoots shells down', desc: 'It reaches 480 metres and it does not care what is in between. They have the same idea, so the second gun is for their shells.' },
  charges: { name: 'Longer charges', branch: 'heavy', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['howitzer'], fx: { artyRange: 1.45, artyRof: 1.4 }, short: 'Howitzers reach 45% further and load 40% faster', desc: 'More of the bit that burns. The neighbours have been written to.' },
  firecontrol: { name: 'Fire direction', branch: 'heavy', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['charges'], fx: { artySpread: .5, artyAuto: 1 }, short: 'Half the spread, and howitzers answer enemy guns by themselves', desc: 'A room with a table, a map and a man who never raises his voice.' },
  seeker: { name: 'Second seeker', branch: 'heavy', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['heron'], fx: { lock: .5, missileDmg: 1.5 }, short: 'Herons lock twice as fast and do 50% more', desc: 'The first seeker finds it. The second one checks its work.' },

  ballistic1: { name: 'Hardened rounds', branch: 'ammo', tier: 1, cost: { sci_red: 30 }, fx: { bulletDmg: 1.2 }, short: '+20% bullet damage', desc: 'Turrets fire the same rounds, so they gain too.' },
  quickhands: { name: 'Quick hands', branch: 'ammo', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['ballistic1'], fx: { reload: .72, adsTime: .75 }, short: 'Reload and aim much faster', desc: 'Reloads take 28% less time and sights come up 25% sooner.' },
  magazines: { name: 'Extended magazines', branch: 'ammo', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['quickhands'], fx: { mag: 1.5 }, short: '+50% magazine size', desc: 'Half as many again in every magazine, and more to carry.' },
  ballistic2: { name: 'Tungsten cores', branch: 'ammo', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 8 }, req: ['magazines'], fx: { bulletDmg: 1.35 }, short: '+35% bullet damage', desc: 'On top of hardened rounds. Turrets gain as well.' },
  piercing: { name: 'Overpenetration', branch: 'ammo', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['ballistic2'], fx: { pierce: 1 }, short: 'Bullets go through one more man', desc: 'What was cover is now a suggestion about where to aim.' },
  bandolier: { name: 'Bottomless pockets', branch: 'ammo', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['piercing'], fx: { reserve: 2 }, short: 'Carry twice the ammunition', desc: 'The tailoring is classified. The pockets are not where you would look.' },
  ballistic3: { name: 'Depleted something cores', branch: 'ammo', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['bandolier'], fx: { bulletDmg: 1.5 }, short: '+50% bullet damage', desc: 'The label has been removed. It was a long label.' },
  surgeon: { name: 'Perfect rounds', branch: 'ammo', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['ballistic3'], fx: { crit: 1.6 }, short: 'Headshots do 60% more', desc: 'Every one of them measured by somebody with very small tools and no family.' },
  feather: { name: 'Featherweight stocks', branch: 'ammo', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['surgeon'], fx: { recoil: .5, adsTime: .7 }, short: 'Half the recoil, sights up 30% faster', desc: 'Mostly holes. The holes are load-bearing.' },
  ballistic4: { name: 'Rounds of last resort', branch: 'ammo', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['feather'], fx: { bulletDmg: 1.4 }, short: '+40% bullet damage', desc: 'Each one comes with a small card expressing regret.' },

  vitals: { name: 'Trauma harness', branch: 'asset', tier: 1, cost: { sci_red: 30 }, fx: { playerHp: 1.4, regen: 1.4 }, short: '+40% health, faster recovery', desc: 'The only part of the program that did anything for back pain.' },
  adrenal: { name: 'Adrenal pump', branch: 'asset', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['vitals'], fx: { tac: 2, lifesteal: 45 }, short: 'Tactical sprint lasts twice as long', desc: 'It also comes back twice as fast, and a melee kill gives you 45 health.' },
  demolition: { name: 'Shaped charges', branch: 'asset', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['adrenal'], fx: { blast: 1.4, grenades: 2 }, unlock: { building: 'mine' }, short: '+40% blast, two more grenades, mines', desc: 'Grenades, rockets and Hammerfall all hit harder, and you can lay mines.' },
  secondwind: { name: 'Second opinion', branch: 'asset', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 8 }, req: ['demolition'], fx: { secondWind: 1 }, short: 'Survive one fatal hit', desc: 'The first thing that should kill you does not. Ready again after 90 seconds.' },
  revision: { name: 'Revision 12', branch: 'asset', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['secondwind'], fx: { playerHp: 1.35, regenDelay: .5, respawn: .4 }, short: '+35% health, recover twice as soon', desc: 'You also get back on your feet in two seconds when it does go wrong.' },
  servos: { name: 'Field servos', branch: 'asset', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['revision'], fx: { moveSpeed: 1.14 }, short: 'Move 14% faster', desc: 'They were for lifting patients. You have been lifted.' },
  hide: { name: 'Second skin', branch: 'asset', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['servos'], fx: { playerHp: 1.5 }, short: '+50% health', desc: 'It grows back. We did not ask it to.' },
  satchel: { name: 'A bigger satchel', branch: 'asset', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['hide'], fx: { grenades: 3, nadeRegen: 2 }, short: 'Three more grenades, back twice as fast', desc: 'Somebody asked what a trade delegation needs six grenades for. Nine is the answer.' },
  metabolism: { name: 'Unreasonable metabolism', branch: 'asset', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['satchel'], fx: { regen: 2, lifesteal: 40 }, short: 'Recover twice as fast, and 40 health for a melee kill', desc: 'The program calls it a side effect. You may call it lunch.' },
  asset12: { name: 'Asset 12', branch: 'asset', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['metabolism'], fx: { playerHp: 1.6, moveSpeed: 1.08 }, short: '+60% health, move 8% faster', desc: 'There was going to be a twelfth. They have decided to just do you again.' },

  plating1: { name: 'Composite plating', branch: 'defence', tier: 1, cost: { sci_red: 35 }, fx: { buildHp: 1.35 }, unlock: { building: 'bastion' }, short: '+35% building health, reinforced walls', desc: 'Everything you have built and everything you will. Reinforced walls take steel.' },
  autoload: { name: 'Turret autoloaders', branch: 'defence', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['plating1'], fx: { turretRof: 1.35 }, short: 'Autoguns fire 35% faster', desc: 'They also eat rounds 35% faster. Plan for that.' },
  arc: { name: 'Arc towers', branch: 'defence', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['autoload'], unlock: { building: 'tesla' }, short: 'Unlocks a tower that needs only power', desc: 'Lightning that jumps between people standing too close together.' },
  rocketry: { name: 'Rocket batteries', branch: 'defence', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 8 }, req: ['arc'], unlock: { building: 'mortar' }, short: 'Unlocks long-range rocket turrets', desc: 'Reaches the men with mortars, who thought they were out of reach.' },
  atgun: { name: 'Anti-armour guns', branch: 'defence', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['rocketry'], unlock: { building: 'cannon' }, short: 'Unlocks a gun that goes through tanks', desc: 'Ninety millimetres of not being impressed. Fires cannon shells.' },
  nanites: { name: 'Repair crews', branch: 'defence', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['atgun'], fx: { autoRepair: 6 }, short: 'Powered buildings repair themselves', desc: 'Six health a second, day and night, and nobody asks for overtime.' },
  plating2: { name: 'Bunker mix', branch: 'defence', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['nanites'], fx: { buildHp: 1.7 }, short: '+70% building health', desc: 'Concrete with more in it. The recipe is mostly patience.' },
  gunlaying: { name: 'Radar-laid guns', branch: 'defence', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['plating2'], fx: { turretRange: 1.3, turretRof: 1.3 }, short: 'Turrets reach 30% further and fire 30% faster', desc: 'They now start before the enemy has finished arriving.' },
  storm: { name: 'Weather control', branch: 'defence', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['gunlaying'], fx: { tesla: 1.8, teslaChain: 4 }, short: 'Arc towers do 80% more and reach twice as many', desc: 'A storm with a power bill. It has been entered as street lighting.' },
  masonryx: { name: 'Fortress programme', branch: 'defence', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['storm'], fx: { buildHp: 1.12 }, repeat: 1.3, short: '+12% building health, as often as you like', desc: 'There is always another layer. Each one costs more than the last.' },

  spotters: { name: 'Spotters', branch: 'sky', tier: 3, cost: { sci_red: 200, sci_green: 150 }, fx: { sweepTime: 1.6 }, short: 'Recon sweeps last 60% longer', desc: 'A man with a kite and a camera. He is very committed.' },
  cbradar: { name: 'Tracking radar', branch: 'sky', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['spotters'], unlock: { building: 'cbradar' }, short: 'Unlocks a radar that finds the gun behind a shell', desc: 'It watches the shell go up and works out the rest. Very good at sums, very loud about it.' },
  favours: { name: 'Favours owed', branch: 'sky', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['spotters'], fx: { streak: .75 }, short: 'Air support charges 25% sooner', desc: 'Recon, Hammerfall and Overwatch. Somebody up there has read your file and liked it.' },
  hammer2: { name: 'Heavier weather', branch: 'sky', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['favours'], fx: { hammerDmg: 1.6 }, short: 'Hammerfall does 60% more damage', desc: 'The satellite has been told to stop pulling its punches.' },
  loiter: { name: 'Long lunch', branch: 'sky', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['hammer2'], fx: { gunTime: 1.6 }, short: 'Overwatch stays 60% longer', desc: 'The crew have found somewhere to refuel and asked us not to ask.' },
  favours2: { name: 'More favours owed', branch: 'sky', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['loiter'], fx: { streak: .75 }, short: 'Air support charges another 25% sooner', desc: 'At this point it is nearer to a subscription.' },
  hammer3: { name: 'A second satellite', branch: 'sky', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['favours2'], fx: { hammerShells: 2 }, short: 'Hammerfall drops twice as many shells', desc: 'It was launched to study the first one.' },

  drones: { name: 'Builder drones', branch: 'air', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['motors'], unlock: { building: 'dronehub' }, short: 'Unlocks a hub with four drones that build for you', desc: 'They build your plans and replace what an assault knocked down, out of whatever your crates hold. They have asked for nothing so far.' },
  flak: { name: 'Anti-air guns', branch: 'air', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['rocketry'], unlock: { building: 'flak' }, short: 'Unlocks a gun for things that fly', desc: 'He has not sent anything that flies yet. He reads your research, though.' },
  heli: { name: 'Pelican helicopter', branch: 'air', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['flak', 'tuning'], unlock: { building: 'helipad' }, short: 'Unlocks a helipad and the helicopter that goes on it', desc: 'Seats four and lifts a crate. The bigger camps will buy an anti-air gun the same week.' },
  pods: { name: 'Rocket pods', branch: 'air', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['heli'], fx: { heliPods: 14 }, short: '14 rockets on every Pelican', desc: 'It was a transport helicopter. It still is, technically. It transports rockets.' },
  belly: { name: 'Armoured belly', branch: 'air', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['pods'], fx: { heliHp: 1.6, heliFuel: 1.6 }, short: 'Helicopters: +60% health and fuel', desc: 'Two centimetres of titanium between you and everybody below.' },
  swarm: { name: 'A larger swarm', branch: 'air', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['drones'], fx: { drones: 4, droneSpeed: 1.5 }, short: 'Four more drones in every hub, all 50% faster', desc: 'There is a sound now. You stop noticing it, and then you notice when it stops.' },

  motorpool: { name: 'Motor pool', branch: 'motor', tier: 2, cost: { sci_red: 100, sci_green: 50 }, unlock: { building: 'motorpool' }, short: 'Unlocks armoured cars', desc: 'A concrete pad, a crane and no questions about mileage. Builds an armoured car with a .50 on the roof.' },
  freight: { name: 'Truck freight', branch: 'motor', tier: 3, path: 1, cost: { sci_red: 200, sci_green: 150 }, req: ['motors'], unlock: { building: 'depot' }, short: 'Unlocks truck depots', desc: 'Your own trucks, on their roads, between your own depots. The number plates are from a cereal packet.' },
  tuning: { name: 'Tuned engines', branch: 'motor', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['motorpool'], fx: { vehSpeed: 1.25 }, short: 'Vehicles 25% faster', desc: 'The limiter was a suggestion from the manufacturer.' },
  slats: { name: 'Slat armour', branch: 'motor', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['tuning'], fx: { vehHp: 1.5 }, short: '+50% vehicle health', desc: 'Looks like garden furniture. Works.' },
  tank: { name: 'Battle tank', branch: 'motor', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400, intel: 15 }, req: ['slats'], short: 'Order a tank at the motor pool', desc: 'The embassy has described it as agricultural equipment.' },
  heavyshell: { name: 'Unreasonable shells', branch: 'motor', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['tank'], fx: { cannon: 1.6, vehReload: .65 }, short: 'Cannon +60% damage, loads 35% faster', desc: 'Somebody wrote no on the order form. It was not the right box.' },
  roadtrain: { name: 'Road trains', branch: 'motor', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['heavyshell'], fx: { truckLoad: 2, truckSpeed: 1.25 }, short: 'Trucks carry twice as much, 25% faster', desc: 'The second trailer is also legally a trade delegation.' },
  fleet: { name: 'A small fleet', branch: 'motor', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['roadtrain'], fx: { vehMost: 4, vehHp: 1.5 }, short: 'Eight vehicles at once, each with 50% more health', desc: 'Parking is now the bottleneck.' },
  armourx: { name: 'Armour programme', branch: 'motor', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['fleet'], fx: { vehHp: 1.1, cannon: 1.1 }, repeat: 1.3, short: 'Vehicles +10% health and cannon damage, as often as you like', desc: 'Another layer, another inch, another form.' },

  railway: { name: 'The railway', branch: 'rail', tier: 4, path: 1, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['freight'], unlock: { building: ['station', 'track'] }, short: 'Unlocks track, stations and trains', desc: 'The last train here ran in 1988. The timetable is still up. We intend to honour it.' },
  hoppers: { name: 'Longer trains', branch: 'rail', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['railway'], fx: { wagons: 2 }, short: 'Two more wagons for every train', desc: 'The platforms are not longer. The platforms will have to cope.' },
  loaders: { name: 'Bulk loaders', branch: 'rail', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['hoppers'], fx: { stationSpeed: 2 }, short: 'Stations load and unload twice as fast', desc: 'Everything goes in from above. Please do not stand below.' },
  turbo: { name: 'Turbocharged locomotives', branch: 'rail', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['loaders'], fx: { trainSpeed: 1.35 }, short: 'Trains 35% faster', desc: 'There is a speed limit. It is on a sign. The sign is behind you.' },
  armourtrain: { name: 'Armoured trains', branch: 'rail', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['turbo'], fx: { trainHp: 3 }, short: 'Trains take three times the punishment', desc: 'It worked in 1919. Nobody here was there, but the drawings are lovely.' },
  heavyhaul: { name: 'Heavy haul', branch: 'rail', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['armourtrain'], fx: { wagonLoad: 2 }, short: 'Wagons carry twice as much', desc: 'The rails have been asked how they feel about it. They bent slightly.' },
  punctual: { name: 'Punctuality', branch: 'rail', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['heavyhaul'], fx: { trainSpeed: 1.3 }, short: 'Trains another 30% faster', desc: 'They now arrive before the rumour that they are coming.' },

  drills: { name: 'Diamond bits', branch: 'mining', tier: 1, path: 1, cost: { sci_red: 35 }, fx: { drillRate: 1.5 }, short: 'Drills dig 50% faster', desc: 'Paid for by the drills, eventually.' },
  yield1: { name: 'Landscaping', branch: 'mining', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['drills'], fx: { oreYield: .2 }, unlock: { building: 'level' }, short: 'Unlocks blasting: turn cliffs into flat ground. Also 20% more ore', desc: 'The brochure calls it opening up the view.' },
  survey: { name: 'Prospectors', branch: 'mining', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['yield1'], fx: { survey: 900 }, short: 'Ore within 900 m goes on your map', desc: 'Two men and a dog. The dog is the qualified one.' },
  coolant: { name: 'Drilling mud', branch: 'mining', tier: 4, path: 1, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['drills'], fx: { drillRate: 1.3 }, short: 'Drills and pumps 30% faster', desc: 'It is mud. We have given it a budget code.' },
  fracking: { name: 'Assertive drilling', branch: 'mining', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['coolant'], fx: { pumpRate: 1.8 }, short: 'Oil pumps 80% faster', desc: 'The seep was asked nicely first.' },
  survey2: { name: 'Seismic survey', branch: 'mining', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['fracking'], fx: { survey: 1600 }, short: 'Ore within 2,500 m goes on your map', desc: 'They set off a small charge and listen. Everybody within 2,500 m listens too.' },
  yield2: { name: 'Tailings recovery', branch: 'mining', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['survey2'], fx: { oreYield: .25 }, short: 'Another quarter more ore from the same ground', desc: 'Somebody has been through the bins.' },
  deepbore: { name: 'Deep bore', branch: 'mining', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['yield2'], fx: { drillRate: 1.5 }, short: 'Drills and pumps 50% faster', desc: 'It goes down until somebody complains in another language.' },
  yield3: { name: 'Alchemy, broadly', branch: 'mining', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['deepbore'], fx: { oreYield: .35 }, short: 'Another third more ore from the same ground', desc: 'The geologist has stopped answering questions.' },
  miningx: { name: 'Mining programme', branch: 'mining', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['yield3'], fx: { oreYield: .1 }, repeat: 1.3, short: '+10% ore from the same ground, as often as you like', desc: 'The hill is still there, on paper.' },

  logistics: { name: 'Fast belts', branch: 'factory', tier: 1, path: 1, cost: { sci_red: 40 }, fx: { beltSpeed: 1.6 }, short: 'Conveyors run 60% faster', desc: 'Every belt, splitter and tunnel you have.' },
  fastarms: { name: 'Fast loaders', branch: 'factory', tier: 2, path: 1, cost: { sci_red: 100, sci_green: 50 }, req: ['logistics'], fx: { armSpeed: 1.7 }, short: 'Loader arms 70% faster', desc: 'They have been shown a video of a loader arm that lost its job.' },
  overclock: { name: 'Overclocked machines', branch: 'factory', tier: 3, path: 1, cost: { sci_red: 200, sci_green: 150 }, req: ['fastarms'], fx: { craftSpeed: 1.5 }, short: 'Machines work 50% faster', desc: 'Furnaces and assemblers. The warranty was never valid here anyway.' },
  accounting: { name: 'Creative accounting', branch: 'factory', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 4 }, req: ['overclock'], fx: { productivity: .25 }, short: 'A quarter more output for free', desc: 'Every fourth thing your furnaces and assemblers make comes with one that is not on the books.' },
  lathes: { name: 'Sharper tools', branch: 'factory', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['accounting'], fx: { craftSpeed: 1.25 }, short: 'Machines 25% faster', desc: 'Nobody had changed them. Nobody had known they could be changed.' },
  overtime: { name: 'Mandatory overtime', branch: 'factory', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['lathes'], fx: { craftSpeed: 1.4 }, short: 'Machines 40% faster', desc: 'The machines were not consulted.' },
  express: { name: 'Express belts', branch: 'factory', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['overtime'], fx: { beltSpeed: 1.6 }, short: 'Conveyors run 60% faster again', desc: 'Please keep your hands, feet and paperwork inside the factory.' },
  accounting2: { name: 'Very creative accounting', branch: 'factory', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['express'], fx: { productivity: .25 }, short: 'Another quarter more output for free', desc: 'The auditors have been offered a flat-pack ministry of their own.' },
  arms3: { name: 'Loader arms with opinions', branch: 'factory', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['accounting2'], fx: { armSpeed: 1.8 }, short: 'Loader arms 80% faster again', desc: 'They have started to anticipate. It is unsettling, and quick.' },
  worksx: { name: 'Efficiency programme', branch: 'factory', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['arms3'], fx: { craftSpeed: 1.08 }, repeat: 1.3, short: 'Machines 8% faster, as often as you like', desc: 'A consultant comes, looks at everything, and is thanked. Then it goes faster.' },

  masonry: { name: 'Concrete works', branch: 'industry', tier: 1, path: 1, cost: { sci_red: 25 }, short: 'Unlocks supply data', desc: 'Put stone through a furnace for concrete. Supply data needs it, and everything bigger does too.' },
  motors: { name: 'Motors', branch: 'industry', tier: 2, path: 1, cost: { sci_red: 100, sci_green: 50 }, req: ['masonry'], unlock: { building: ['pylon', 'warehouse'] }, short: 'Unlocks motors, combat data, radio sets, pylons and warehouses', desc: 'Steel, gears and wire, going round. Half of what comes next has one in it.' },
  refining: { name: 'Oil', branch: 'industry', tier: 3, path: 1, cost: { sci_red: 200, sci_green: 150 }, req: ['motors'], unlock: { building: ['pump', 'refinery'] }, short: 'Unlocks pumps, refineries, plastic and fuel', desc: 'The export this was always about. Oil seeps are black pools, away from home.' },
  halls: { name: 'Assembly halls', branch: 'industry', tier: 4, path: 1, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['refining'], unlock: { building: 'hall' }, short: 'Unlocks halls, field generators, presses and industrial data', desc: 'A building for building things that are nearly buildings.' },
  electrolysis: { name: 'Aluminium', branch: 'industry', tier: 5, path: 1, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['halls'], short: 'Unlocks aluminium, control boards, heavy frames, ballot machines and signals data', desc: 'Bauxite is red, a long way out, and usually occupied.' },
  cracking: { name: 'Catalytic cracking', branch: 'industry', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['electrolysis'], fx: { refineSpeed: 2 }, short: 'Refineries work twice as fast', desc: 'There is a new smell. We have been told not to describe it.' },
  microchips: { name: 'Processors', branch: 'industry', tier: 7, path: 1, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['electrolysis'], short: 'Unlocks processors and state secrets', desc: 'Small, expensive, and made by people who whisper.' },
  prefab: { name: 'Prefabrication', branch: 'industry', tier: 8, path: 1, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['microchips'], short: 'Unlocks flat-pack ministries', desc: 'A government department in one box. The Allen key is included and binding.' },
  lightsout: { name: 'Lights-out halls', branch: 'industry', tier: 9, path: 1, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['prefab'], fx: { hallSpeed: 2 }, short: 'Assembly halls work twice as fast', desc: 'No people, no lights, no tea breaks. It is very quiet in there and enormously productive.' },
  hallx: { name: 'Heavy industry programme', branch: 'industry', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['lightsout'], fx: { hallSpeed: 1.1, refineSpeed: 1.1 }, repeat: 1.3, short: 'Halls and refineries 10% faster, as often as you like', desc: 'Somewhere under all this there used to be a valley.' },

  boilers: { name: 'High-pressure boilers', branch: 'power', tier: 2, path: 1, cost: { sci_red: 100, sci_green: 50 }, req: ['drills'], fx: { genPower: 1.5 }, short: 'Coal generators give 50% more power', desc: 'A coal generator goes from 160 to 240 kW. You will want all of it.' },
  solar: { name: 'Solar fields', branch: 'power', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['boilers'], unlock: { building: 'solar' }, short: 'Unlocks panels: 60 kW, no fuel, no belts', desc: 'They work at night as well. We have stopped asking the supplier how.' },
  wiring: { name: 'Better wiring', branch: 'power', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['solar'], fx: { draw: .9 }, short: 'Everything uses 10% less power', desc: 'It turns out one of the cables was a clothes line.' },
  turbines: { name: 'Fuel turbines', branch: 'power', tier: 5, path: 1, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['boilers', 'refining'], unlock: { building: 'turbine' }, short: 'Unlocks a 1,200 kW power plant', desc: 'Runs on refined fuel and a complete lack of planning permission.' },
  leanburn: { name: 'Lean burn', branch: 'power', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['turbines'], fx: { burn: .65 }, short: 'Generators and turbines use 35% less fuel', desc: 'The flame is smaller now, and resentful.' },
  reactors: { name: 'Afterburners', branch: 'power', tier: 7, path: 1, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['turbines'], fx: { turbinePower: 2 }, short: 'Turbines give twice the power', desc: 'Same turbine, twice the noise. The engineers describe it as a disagreement with physics.' },
  wiring2: { name: 'Superconductors', branch: 'power', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['reactors'], fx: { draw: .85 }, short: 'Everything uses 15% less power', desc: 'They have to be kept very cold. The canteen has lost a freezer.' },
  reactors2: { name: 'Second stage', branch: 'power', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['wiring2'], fx: { turbinePower: 1.5 }, short: 'Turbines another 50% more power', desc: 'There was a second stage all along. It had a sheet over it.' },
  gridx: { name: 'Grid programme', branch: 'power', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['reactors2'], fx: { draw: .96 }, repeat: 1.3, short: 'Everything uses 4% less power, as often as you like', desc: 'The remaining losses have been traced to one man and his heater.' },

  notes: { name: 'Legible notes', branch: 'science', tier: 1, cost: { sci_red: 40 }, fx: { labSpeed: 1.3 }, short: 'Labs 30% faster', desc: 'The biggest advance since the pencil, which was last year.' },
  benches: { name: 'Longer benches', branch: 'science', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['notes'], fx: { labSpeed: 1.3 }, short: 'Labs 30% faster', desc: 'People had been taking turns.' },
  peer: { name: 'Peer review', branch: 'science', tier: 3, cost: { sci_red: 200, sci_green: 150 }, req: ['benches'], fx: { labFree: .125 }, short: 'One in eight data items counts twice', desc: 'They checked each other’s work and agreed that it was excellent.' },
  interns: { name: 'Interns', branch: 'science', tier: 4, cost: { sci_red: 350, sci_green: 350, sci_blue: 150 }, req: ['peer'], fx: { labSpeed: 1.4 }, short: 'Labs 40% faster', desc: 'They are paid in experience. The experience is mostly of the photocopier.' },
  filing: { name: 'A filing system', branch: 'science', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['interns'], fx: { labSpeed: 1.4 }, short: 'Labs 40% faster', desc: 'It was all in there. It was all in the same drawer.' },
  peer2: { name: 'Citations', branch: 'science', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['filing'], fx: { labFree: .125 }, short: 'Another one in eight counts twice', desc: 'By now they are mostly citing you.' },
  computing: { name: 'A second computer', branch: 'science', tier: 7, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['peer2'], fx: { labSpeed: 1.5 }, short: 'Labs 50% faster', desc: 'The first one had been doing its best.' },
  thinktank: { name: 'A think tank', branch: 'science', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['computing'], fx: { labSpeed: 1.5 }, short: 'Labs 50% faster', desc: 'It is a room with a carpet in it. The carpet seems to be the important part.' },
  archive: { name: 'The archive', branch: 'science', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['thinktank'], fx: { intel: 2 }, short: 'Twice the intel from everything, again', desc: 'His own secret police kept copies. They were alphabetical.' },
  labx: { name: 'Research programme', branch: 'science', tier: 10, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['archive'], fx: { labSpeed: 1.12 }, repeat: 1.3, short: 'Labs 12% faster, as often as you like', desc: 'Research into research. There is a small committee to stop it going any further.' },

  listening: { name: 'Listening post', branch: 'operation', tier: 1, path: 1, cost: { sci_red: 30 }, fx: { reveal: 700 }, short: 'Shows camps, patrols and convoys within 700 m', desc: 'Camps hold the intel you need later. Now they are on your map, and so is anything of theirs that moves on a road.' },
  leaflets: { name: 'Leaflet drops', branch: 'operation', tier: 2, cost: { sci_red: 100, sci_green: 50 }, req: ['listening'], fx: { grip: 1.5 }, short: 'His grip slips 50% faster', desc: 'Every assault you hold and camp you clear costs him half as much again.' },
  wiretap: { name: 'Wiretaps', branch: 'operation', tier: 3, path: 1, cost: { sci_red: 200, sci_green: 150 }, req: ['listening'], fx: { reveal: 700 }, short: 'Another 700 m of camps, patrols and convoys', desc: 'They have started ending calls with regards to the listener.' },
  informants: { name: 'Paid informants', branch: 'operation', tier: 4, path: 1, cost: { sci_red: 350, sci_green: 350, sci_blue: 150, intel: 20 }, req: ['wiretap'], fx: { intel: 2 }, short: 'Twice the intel from everything', desc: 'It turns out most of his army is happy to talk. Several have asked for references.' },
  pettycash: { name: 'Petty cash', branch: 'operation', tier: 5, cost: { sci_red: 500, sci_green: 500, sci_blue: 400, sci_purple: 150 }, req: ['informants'], fx: { convoyGap: 2 }, short: 'His supply convoys come half as often', desc: 'A quartermaster can be bought for the price of a quartermaster’s boat.' },
  forged: { name: 'Forged orders', branch: 'operation', tier: 6, cost: { sci_red: 700, sci_green: 700, sci_blue: 600, sci_purple: 400 }, req: ['pettycash'], fx: { calm: 1.25 }, short: 'A quarter more time between assaults', desc: 'They have been told to wait for a signature from a man who does not exist. He is considering it.' },
  defectors: { name: 'Defectors', branch: 'operation', tier: 7, path: 1, cost: { sci_red: 900, sci_green: 900, sci_blue: 800, sci_purple: 600, sci_yellow: 300 }, req: ['informants'], fx: { defect: .75 }, short: 'A quarter fewer men in every assault', desc: 'They have been offered jobs in the new government. All of them. The same job.' },
  shredder: { name: 'The shredder', branch: 'operation', tier: 8, cost: { sci_red: 1200, sci_green: 1200, sci_blue: 1200, sci_purple: 900, sci_yellow: 700, sci_white: 100 }, req: ['defectors'], fx: { fileSlow: .5 }, short: 'Your file grows half as fast', desc: 'The archive had a leak, a flood and then a goat.' },
  statetv: { name: 'State television', branch: 'operation', tier: 9, cost: { sci_red: 1600, sci_green: 1600, sci_blue: 1600, sci_purple: 1300, sci_yellow: 1100, sci_white: 300 }, req: ['shredder'], fx: { air: .67 }, short: 'The broadcast takes a third less time', desc: 'We own the presenter now. He is very relieved to be told what to say by somebody else.' },
  broadcast: { name: 'The transmitter', branch: 'operation', tier: 10, path: 1, cost: { sci_red: 2200, sci_green: 2200, sci_blue: 2200, sci_purple: 1800, sci_yellow: 1600, sci_white: 700 }, req: ['defectors', 'lightsout', 'reactors', 'railway', 'overclock', 'coolant'], unlock: { building: 'transmitter' }, short: 'Unlocks the building that wins this', desc: 'Announces his resignation to the whole country. He finds out when everybody else does.' },
};
for (const t of Object.values(TECH)) { t.col = t.tier - 1; t.row = BRANCHES.findIndex(b => b[0] === t.branch); }
export const MODS0 = { artyRange: 1, artyRof: 1, artySpread: 1, artyAuto: 0, bulletDmg: 1, buildHp: 1, beltSpeed: 1, turretRof: 1, playerHp: 1, regen: 1, drillRate: 1, blast: 1, grenades: 0, craftSpeed: 1, autoRepair: 0,
  recoil: 1, crit: 1, reload: 1, adsTime: 1, mag: 1, pierce: 0, tac: 1, lifesteal: 0, secondWind: 0, regenDelay: 1, respawn: 1, productivity: 0, reveal: 0, grip: 1, genPower: 1, intel: 1, vehSpeed: 1, vehHp: 1, cannon: 1, vehReload: 1,
  ap: 1, rof: 1, rocketDmg: 1, rocketSpeed: 1, reserve: 1, moveSpeed: 1, nadeRegen: 1, streak: 1, sweepTime: 1, hammerDmg: 1, hammerShells: 1, gunTime: 1, turretRange: 1, tesla: 1, teslaChain: 0, vehMost: 0,
  truckLoad: 1, truckSpeed: 1, wagons: 0, stationSpeed: 1, trainSpeed: 1, trainHp: 1, wagonLoad: 1, survey: 0, oreYield: 0, pumpRate: 1, armSpeed: 1, refineSpeed: 1, hallSpeed: 1, draw: 1, burn: 1, turbinePower: 1, labSpeed: 1, labFree: 0,
  convoyGap: 1, calm: 1, defect: 1, fileSlow: 1, air: 1, drones: 0, droneSpeed: 1, lock: 1, missileDmg: 1, heliPods: 0, heliHp: 1, heliFuel: 1, heliSpeed: 1 };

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
    { name: 'Under investigation',   at: 24,  patrols: 3, size: 3, trained: .15, raid: 240, backup: 3, hunt: 0,   convoy: 140, top: 3, trucks: 1 },
    { name: 'State of emergency',    at: 90,  patrols: 4, size: 4, trained: .45, raid: 200, backup: 4, hunt: 0,   convoy: 115, top: 4, trucks: 1 },
    { name: 'Martial law',           at: 200, patrols: 4, size: 4, trained: .8,  raid: 160, backup: 5, hunt: 420, convoy: 95,  top: 5, trucks: 2 },
    { name: 'Total mobilisation',    at: 380, patrols: 5, size: 5, trained: 1,   raid: 125, backup: 6, hunt: 300, convoy: 80,  top: 5, trucks: 2 },
  ],
  camps: ['', 'Checkpoint', 'Field camp', 'Garrison', 'Forward base', 'Headquarters'],
  file: { minute: .25, noise: .35, report: 2, call: 1, convoy: 1.5, camp: 5, wave: 1.5, stage: 6, regime: 20 }, // noise = a minute for every 1000 kW
  walk: 1.7, run: 4.2, drive: 5.6, near: 112,  // metres a second on the road; a group closer than `near` to a player is real people
  react: 3.5, call: 4.5, again: 7, quiet: 55,  // seconds before somebody reaches for the radio, on it, before the next man tries, between calls
  sight: 58, tell: 9, visit: [55, 100],        // how far a patrol sees a building, seconds to report it, seconds until somebody comes for it
  hear: kw => Math.min(660, 150 + 4.2 * Math.sqrt(kw)),   // metres from home at which a camp can hear the factory
  muster: { base: .62, each: .03, most: .85 }, // an assault is the base plus this for every level of every camp in earshot
  found: .3,                                   // share of convoys that pitch a new camp or take a lost one back, once they are looking for you
  truck: { hp: 900, bullet: .55, loot: l => ({ iron_plate: 30 + 12 * l, gear: 8 + 3 * l, coal: 12, rounds: 8 + 4 * l, ...(l > 1 ? { circuit: 6 + 3 * l } : {}), ...(l > 2 ? { steel: 8 + 4 * l } : {}) }), intel: 2, score: 350 },
};

// The way out. Holding assaults and clearing camps loosens the regime's grip down to `floor`; the transmitter does the rest.
export const FINALE = {
  hold: 5,                              // percent he keeps however long you talk: for the rest you have to go and see him
  floor: 25, rally: 20,                 // percent he keeps for as long as nobody has told the country
  perPercent: 20,            // seconds on the air for every percent he has left
  stages: [                  // parts it has to be fed, one stage after another
    { name: 'Foundations', need: { concrete: 6000, steel: 3000 } }, { name: 'Legs', need: { steel: 5000, gear: 5000 } }, { name: 'Mast', need: { frame: 1500, aluminium: 4000 } },
    { name: 'Dishes', need: { board: 3000, cpu: 1500, wire: 12000 } }, { name: 'The speech', need: { sci_white: 400, plastic: 8000, motor: 1500 } },
  ],
  surge: 32, share: .36,     // seconds between surges in the last assault, and how big each is against a normal one
  bonus: 10000,
};
export const INTEL = { camp: l => 4 + 3 * l, veteran: .4, boss: 10 }; // veteran = how often one carries any

// On a phone a CSS pixel is two or three real ones, so the picture is drawn a little finer than that and everything else is lighter.
export const QUALITY_PHONE = {
  low:    { pixel: 0.95, out: 1.25, shadow: 1024, gtao: false, bloom: true, smaa: false, particles: 0.4, props: 0.4 },
  medium: { pixel: 1.25, out: 1.75, shadow: 1024, gtao: false, bloom: true, smaa: false, particles: 0.6, props: 0.55 },
  high:   { pixel: 1.5,  out: 2,    shadow: 2048, gtao: false, bloom: true, smaa: true,  particles: 0.8, props: 0.75 },
  ultra:  { pixel: 1.9,  out: 2.5,  shadow: 2048, gtao: true,  bloom: true, smaa: true,  particles: 1,   props: 1 },
};
export const QUALITY = {
  low:    { pixel: 0.75, shadow: 1024, gtao: false, bloom: true, smaa: false, particles: 0.4, props: 0.4 },
  medium: { pixel: 1,    shadow: 2048, gtao: false, bloom: true, smaa: true,  particles: 0.7, props: 0.7 },
  high:   { pixel: 1,    shadow: 2048, gtao: true,  bloom: true, smaa: true,  particles: 1,   props: 1 },
  ultra:  { pixel: 1.5,  shadow: 4096, gtao: true,  bloom: true, smaa: true,  particles: 1.4, props: 1 },
};

// Every building is also a thing: made by hand or in an assembler, carried, belted, stored, put down, and yours again when you take it up.
const TINT = { logistics: ['#d9b45c', 0xb98f3a], production: ['#e4dfd2', 0xcfc8b4], power: ['#f0c23a', 0xc79a1e], walls: ['#a99f82', 0x8d8468], defence: ['#ff8a45', 0xc75a20], operation: ['#8fcf4f', 0x5f9a3a] };
for (const [id, b] of Object.entries(BUILDINGS)) {
  if (b.hidden || b.tool) continue; const n = Object.values(b.cost).reduce((a, q) => a + q, 0), size = b.size[0] * b.size[1];
  ITEMS[id] = { name: b.name, shape: 'crate', color: TINT[b.cat][1], hud: TINT[b.cat][0], build: b.cat, stack: size > 9 ? 5 : size > 4 ? 20 : size > 1 ? 50 : 100 };
  RECIPES[id] = { at: 'assembler', in: b.cost, out: { [id]: 1 }, time: n <= 2 ? .3 : Math.round(Math.min(20, Math.max(.5, n * .045)) * 10) / 10, tech: b.tech, build: b.cat };
}
export const stackOf = id => ITEMS[id]?.stack ?? PACK.stack[ITEMS[id]?.shape] ?? 100;
// The crafting menu, tab by tab.
export const CRAFT_TABS = [...Object.entries(BUILD_CATS).map(([id, name]) => ({ id, name, list: Object.keys(RECIPES).filter(k => RECIPES[k].build === id) })),
  { id: 'parts', name: 'Parts', list: ['gear', 'wire', 'circuit', 'motor', 'rail', 'board', 'cpu'] }, { id: 'ammo', name: 'Ammo', list: ['rounds', 'shells', 'rockets', 'cshell'] }, { id: 'science', name: 'Science', list: ['sci_red', 'sci_green', 'sci_blue', 'sci_purple', 'sci_yellow', 'sci_white'] }];
