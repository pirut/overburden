// Shared pieces for the interface: tiny DOM helpers that skip redundant writes, number formatting,
// key labels, and every flat glyph (items, machines, guns). Shapes differ, never colour alone.

export function el(tag, cls, ...kids) {
  const n = document.createElement(tag); if (cls) n.className = cls;
  for (const k of kids) if (k != null && k !== false) n.append(k);
  return n;
}
export const svg = markup => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; };
export const text = (n, v) => { if (n._t !== v || n._w !== spoken.rev) { n._t = v; n._w = spoken.rev; n.textContent = spoken.on ? words(v) : v; } };
// On a touch screen there are no keys to press. Every line that names one is said again for thumbs, once, and remembered.
export const spoken = { on: '', rev: 0 }; const said = new Map(), SAY = [
  [/Press B, then turn the wheel to/g, 'Tap Build, then swipe the bar to'], [/[Tt]urn the wheel to/g, 'Swipe the bar to'], [/^Press Ctrl C and drag a box over something you built, then Ctrl V to place it again\./, 'In the Factory view, tap Copy and drag a box over something you built, then tap Paste to place it again.'],
  [/Press E on the station that has something to send, and/g, 'Go to the station that has something to send, tap its button and'], [/Press E on (it|the \w+)/g, 'Walk up to $1, tap its button'], [/press E at the transmitter/g, 'tap the button at the transmitter'], [/Hold E on it to repair it/g, 'Stand by it and hold the button to repair it'], [/Hold E to repair/g, 'Stand by it and hold the button to repair'], [/Press E to/g, 'Tap its button to'], [/Press E\b/g, 'Tap the button'],
  [/Press I\b/g, 'Tap Backpack'], [/or hold E to/g, 'or hold its button to'], [/With one in your hand, F makes more/g, 'With one in your hand, Make gives you more'], [/open the lab with E\b/g, 'open the lab at its button'], [/Press T\b/g, 'Tap Research'], [/Press O for/g, 'Tap Orders in the Factory view for'], [/Press B\b/g, 'Tap Build'], [/Press R\b/g, 'Tap reload'], [/Press N\b/g, 'Tap the timer'], [/Press H\b/g, 'Tap Rebuild'], [/ Press \d\./g, ' Tap it above your ammo.'],
  [/^Drive with W A S D and aim with the mouse\. Left mouse fires, F fires the roof gun, right mouse zooms, E gets in and out\./, 'Left thumb drives, right thumb aims. The buttons fire, zoom and get you out.'], [/F fires the roof gun, E gets out/g, ''], [/^E gets out$/, ''], [/\bby hand with E\b/g, 'by hand at its button'], [/The fabricator \(I\)/gi, 'The fabricator at the core'], [/\bClick\b/g, 'Tap'], [/\bclick\b/g, 'tap'],
];
// The same for a controller, by the names printed on it.
const T = id => padName(id), SAYPAD = [
  [/^Press Ctrl C and drag a box over something you built, then Ctrl V to place it again\./, () => `In the factory view, step along the bar with ${T('lb')} to Copy, hold ${T('a')} and drag a box, then place it.`],
  [/Press B, then turn the wheel to/g, () => `Press ${T('lb')}, then step along the bar with the D-pad to`], [/[Tt]urn the wheel to/g, () => 'Step along the bar with the D-pad to'],
  [/Press E on (it|the \w+)/g, (_, x) => `Hold ${T('x')} at ${x}`], [/press E at the transmitter/g, () => `hold ${T('x')} at the transmitter`], [/Hold E\b/g, () => `Hold ${T('x')}`], [/Press E\b/g, () => `Hold ${T('x')}`],
  [/Press I\b/g, () => 'Open your backpack'], [/or hold E to/g, () => `or keep holding ${T('x')} to`], [/With one in your hand, F makes more/g, () => 'Your backpack makes more'], [/open the lab with E\b/g, () => 'open the lab'], [/Press T\b/g, () => 'Open the factory view with D-pad up, then press D-pad down'], [/Press O for/g, () => `Open the factory view with D-pad up, then click the left stick for`], [/Press B\b/g, () => `Press ${T('lb')}`], [/Press R\b/g, () => `Tap ${T('x')}`], [/Press N\b/g, () => `Hold ${T('view')}`], [/ Press \d\./g, () => ` ${T('y')} switches guns.`],
  [/^Drive with W A S D and aim with the mouse\. Left mouse fires, F fires the roof gun, right mouse zooms, E gets in and out\./, () => `The left stick drives, the right stick aims. ${T('rt')} fires, ${T('rb')} fires the roof gun, ${T('lt')} zooms, ${T('x')} gets in and out.`], [/F fires the roof gun, E gets out/g, () => ''], [/^E gets out$/, () => ''], [/\bby hand with E\b/g, () => `by hand with ${T('x')}`], [/The fabricator \(I\)/gi, () => 'The fabricator at the core'], [/\bClick (a|one)\b/g, (_, x) => `Pick ${x}`], [/\bclick (a|one)\b/g, (_, x) => `pick ${x}`],
];
export const words = s => { if (typeof s !== 'string' || !/Press|press|[Hh]old E|[Ww]heel|[Cc]lick|mouse|with E|F makes|\(I\)|E gets/.test(s)) return s; const k = `${spoken.on}${pads.sony}${s}`; let r = said.get(k); if (r === undefined) { r = s; for (const [a, b] of spoken.on === 'pad' ? SAYPAD : SAY) r = r.replace(a, b); if (said.size > 400) said.clear(); said.set(k, r); } return r; };

// Controller buttons: their names in a sentence and their pictures in a hint.
export const pads = { on: false, sony: false, steam: false };
const NAMES = { a: ['A', 'Cross'], b: ['B', 'Circle'], x: ['X', 'Square'], y: ['Y', 'Triangle'], lb: ['LB', 'L1'], rb: ['RB', 'R1'], lt: ['LT', 'L2'], rt: ['RT', 'R2'], view: ['View', 'Create'], menu: ['Menu', 'Options'], l3: ['L3', 'L3'], r3: ['R3', 'R3'], l4: ['L4', 'L4'], r4: ['R4', 'R4'], l5: ['L5', 'L5'], r5: ['R5', 'R5'] };
export const padName = id => NAMES[id]?.[pads.sony ? 1 : 0] ?? id;
const SHAPE = { a: 'M6.500 6.500l11 11M17.500 6.500l-11 11', b: 'M12 5.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13z', x: 'M6 6h12v12H6z', y: 'M12 5l7.500 13h-15z' }, TINT = pads => pads ? { a: '#9db7e8', b: '#ee8a86', x: '#e39ac8', y: '#6fcfb6' } : { a: '#8fd06a', b: '#f0705f', x: '#6fb1f2', y: '#f2c14b' };
const cross = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.5"/>${on.map(d => `<path d="${{ up: 'M9 1.500h6V9l-3 3-3-3z', down: 'M9 22.500h6V15l-3-3-3 3z', left: 'M1.500 9v6H9l3-3-3-3z', right: 'M22.500 9v6H15l-3-3 3-3z' }[d]}" fill="currentColor"/>`).join('')}</svg>`;
function drawPad(id) {
  if (SHAPE[id]) { const c = TINT(pads.sony)[id]; return `<i class="face" style="color:${c}">${pads.sony ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="${SHAPE[id]}"/></svg>` : NAMES[id][0]}</i>`; }
  if (id === 'lpad' || id === 'rpad') return `<i class="tp">${id[0].toUpperCase()}</i>`; if (id === 'lt2') return `<i class="sh">${padName('lt')}</i><em>all the way</em>`; if (id === 'qam') return '<i class="sh sm">•••</i>'; if (id === 'grips') return '<i class="grp2"></i>'; if (id === 'gyro') return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 13a8 5 0 1 0 5-4.600M9 4.500V9H4.500M12 9v7M9 14l3 3 3-3"/></svg>';
  if (['up', 'down', 'left', 'right'].includes(id)) return cross([id]); if (id === 'leftright') return cross(['left', 'right']); if (id === 'lbrb') return `<i class="sh">${padName('lb')}</i><i class="sh">${padName('rb')}</i>`;
  if (id === 'ls' || id === 'rs' || id === 'l3' || id === 'r3') return `<i class="st${id[1] === '3' ? ' in' : ''}">${id[0].toUpperCase()}</i>`; if (id === 'menu' || id === 'view' || id === 'viewhold') return `${id === 'viewhold' ? '<em>Hold</em>' : ''}<i class="sh sm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="${id === 'menu' ? 'M5 7h14M5 12h14M5 17h14' : 'M4 5h11v9H4zM9 10h11v9H9z'}"/></svg></i>`; if (id === 'xhold') return `<em>Hold</em>${drawPad('x')}`;
  return `<i class="sh">${padName(id)}</i>`;
}
export const padMark = id => { const n = el('span', 'pk'); n.innerHTML = drawPad(id); return n; };
const PADKEY = { KeyE: 'xhold', LMB: 'rt', RMB: 'lt', KeyR: 'x', Tab: 'up', Escape: 'menu', KeyB: 'lb', KeyG: 'rb', KeyF: 'r3', KeyZ: 'left', KeyX: 'down', KeyV: 'right', KeyM: 'view', KeyN: 'viewhold', KeyY: 'viewhold', Space: 'a', KeyC: 'b', ShiftLeft: 'l3', KeyQ: 'y' };
function paintKey(n) { const code = n.dataset.code, id = pads.on ? code === 'Breath' ? pads.steam ? 'lt2' : null : PADKEY[code] : null; n._keys ??= [...n.childNodes]; n.classList.toggle('pk', !!id); if (id) n.innerHTML = drawPad(id); else n.replaceChildren(...n._keys); n.classList.toggle('nokey', pads.on && !id); }
export const rekey = root => { for (const n of root?.querySelectorAll('[data-code]') ?? []) paintKey(n); };
export const tr = (n, v) => { if (n._m !== v) { n._m = v; n.style.transform = v; } };
export const css = (n, k, v) => { const c = n._s ??= {}; if (c[k] !== v) { c[k] = v; n.style.setProperty(k, v); } };
export const cls = (n, k, on) => { const c = n._c ??= {}; on = !!on; if (c[k] !== on) { c[k] = on; n.classList.toggle(k, on); } };
export const attr = (n, k, v) => { const c = n._a ??= {}; if (c[k] !== v) { c[k] = v; v == null ? n.removeAttribute(k) : n.setAttribute(k, v); } };
export const show = (n, on) => { on = !!on; if (n._v !== on) { n._v = on; n.hidden = !on; } };
export const html = (n, v) => { if (n._h !== v) { n._h = v; n.innerHTML = v; } }; // trusted markup only
export const pool = (n, make) => Array.from({ length: n }, (_, i) => make(i));
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const short = n => (n = Math.round(n || 0), n < 1e4 ? num(n) : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e5 ? 1 : 0)}k` : `${(n / 1e6).toFixed(n < 1e8 ? 1 : 0)}M`); // 48.2k
export const num = n => Math.round(n || 0).toLocaleString('en-US');
export const clock = s => { s = Math.max(0, Math.ceil(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const metres = d => d < 1000 ? `${Math.round(d / (d < 200 ? 1 : 10)) * (d < 200 ? 1 : 10)} m` : `${(d / 1000).toFixed(1)} km`;
export const compassWord = (x, z) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((Math.atan2(x, -z) / Math.PI * 4 + 8)) % 8];
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
// Contract values that may be missing or a test proxy: read them as a plain type or a fallback.
export const N = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
export const S = (v, d = '') => typeof v === 'string' ? v : d;
export const O = v => v && typeof v === 'object' ? v : null;
export const still = matchMedia('(prefers-reduced-motion: reduce)');

const KEYS = { Breath: 'Shift', Digit0: '0', Escape: 'Esc', ShiftLeft: 'Shift', Space: 'Space', Tab: 'Tab', LMB: 'lmb', RMB: 'rmb', MMB: 'mmb' };
export const keyName = c => KEYS[c] ?? c.replace(/^(Key|Digit)/, '');
export function key(code) {
  const k = keyName(code);
  if (k === 'lmb' || k === 'rmb' || k === 'mmb') {
    const n = el('span', 'key mouse', svg(`<svg viewBox="0 0 16 20" aria-hidden="true"><path d="M1 7a7 6 0 0 1 14 0v6a7 6.5 0 0 1-14 0z" fill="none" stroke="currentColor" stroke-width="1.5"/>${k === 'lmb' ? '<path d="M1.5 8V7A6.5 5.5 0 0 1 7.5 1.4V8z" fill="currentColor"/>' : k === 'rmb' ? '<path d="M14.5 8V7A6.5 5.5 0 0 0 8.500 1.4V8z" fill="currentColor"/>' : '<path d="M6.500 3h3v6h-3z" fill="currentColor"/>'}</svg>`));
    n.title = { lmb: 'Left mouse button', rmb: 'Right mouse button', mmb: 'Middle mouse button' }[k]; n.dataset.code = code; if (pads.on) paintKey(n); return n;
  }
  const n = el('kbd', 'key', k); n.dataset.code = code; if (pads.on) paintKey(n); return n;
}

// ---------------------------------------------------------------- glyphs
const teeth = (n, r0, r1, w, cx = 12, cy = 12) => { let d = ''; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = Math.PI / n; for (const [r, o] of [[r0, -s * w], [r1, -s * w * .62], [r1, s * w * .62], [r0, s * w]]) d += `${d ? 'L' : 'M'}${(cx + Math.cos(a + o) * r).toFixed(1)} ${(cy + Math.sin(a + o) * r).toFixed(1)}`; } return d + 'Z'; };
const saw = (n, r0, r1) => { let d = ''; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; d += `${d ? 'L' : 'M'}${(12 + Math.cos(a) * r1).toFixed(1)} ${(12 + Math.sin(a) * r1).toFixed(1)}L${(12 + Math.cos(a + .1) * r0).toFixed(1)} ${(12 + Math.sin(a + .1) * r0).toFixed(1)}`; } return d + 'Z'; };
const hole = (r, cx = 12, cy = 12) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const f = (d, shade) => `<path fill-rule="evenodd" d="${d}"/>${shade ? `<path d="${shade}" fill="#000" fill-opacity=".34"/>` : ''}`;
const l = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}"/>`;
const round = x => `M${x} 10q0-5 2-7.500 2 2.500 2 7.500v1h-4zM${x} 12.500h4V21h-4z`;
const GLYPH = {
  iron_ore: f('M3 15 6 7l7-3 7 5 1 7-5 4H7z', 'M3 15 6 7l5 5-1 8H7z'),
  copper_ore: f('M2 17l3-6 6-1 3 5-2 5H5zM13 9l2-5h5l2 5-3 4-5-1z', 'M2 17l3-6 3 4-1 5H5zM13 9l2-5 1 5-2 3z'),
  coal: f('M3 20l1-5 5-1 3 3-1 3zM13 20v-4l4-2 4 2-1 4zM8 12l2-6 5-1 3 4-3 4z', 'M8 12l2-6 2 3-1 3z'),
  scrap: f('M3 7l5-3 3 6-2 3 5 7-4 1-6-8 1-3zM14 4h7v5h-2v7l-2 2V9h-3z'),
  iron_plate: f('M2 13l7-7h13l-7 7zM2 14.500h13V18H2zM16.500 18l5.500-5.500V8.700l-5.500 5.500z', 'M2 14.500h13V18H2zM16.500 18l5.500-5.500V8.700l-5.500 5.500z'),
  copper_plate: f('M2 9.500l6-6h14l-6 6zM2 11h14v3H2zM17.500 14l4.500-4.500V6l-4.500 4.500zM2 16h14v3.500H2zM17.500 19.500L22 15v-3.500L17.500 16z', 'M2 11h14v3H2zM2 16h14v3.500H2z'),
  steel: f('M4 4h16v5h-5.500v6H20v5H4v-5h5.500V9H4z'),
  gear: f(teeth(8, 7.200, 10.500, .62) + hole(3.200)),
  wire: f('M4 3h16v3.500H4zM4 17.500h16V21H4zM7 7.700h10v2.200H7zM7 11h10v2.200H7zM7 14.200h10v2.200H7z'),
  circuit: f('M6 6h12v12H6zM8 1.500h2.200V5H8zM13.800 1.500H16V5h-2.200zM8 19h2.200v3.500H8zM13.800 19H16v3.500h-2.200zM1.500 8H5v2.200H1.500zM1.500 13.800H5V16H1.500zM19 8h3.500v2.200H19zM19 13.800h3.500V16H19z', 'M9.500 9.500h5v5h-5z'),
  rounds: f(round(4) + round(10) + round(16)),
  shells: f('M4 3h6.500v11H4zM3.500 15.500H11V21H3.500zM13.500 3H20v11h-6.500zM13 15.500h7.500V21H13z'),
  rockets: f('M12 1q4 4 4 9v6H8v-6q0-5 4-9zM3.500 20 7 13.500V20zM20.500 20 17 13.500V20zM9 17.500h6V22H9z'),
  sci_red: f('M8.500 2h7v2.500H14V9l6.500 10.500V22h-17v-2.500L10 9V4.500H8.500z', 'M7 14.500h10L20.500 20v2h-17v-2z'),
  sci_blue: f('M9 2h6v2.500h-1v4a7 7 0 1 1-4 0v-4H9z', 'M5.200 14h13.600a7 7 0 1 1-13.600 0z'),
  // hostile roles, drawn like site pictograms: one figure, one tool. Unknown roles fall back to `soldier`.
  soldier: f('M6 9a6 6 0 0 1 12 0v1.500h1.500V13h-15v-2.500H6zM7.500 14h9v2a4.500 4 0 0 1-9 0zM2 23q.8-5 5.500-5.500L12 20l4.500-2.500Q21.200 18 22 23z'),
  runner: f(hole(2.600, 15.800, 4)) + l('M13.800 8 10.500 14.200', 3.600) + l('M10.800 14 15 16.800 13.600 22.500M10 14.500 7.500 18.800H2.500M14 8.600l3.800 3.600 3.700-1.600M13 8.200 8.600 8.800 6.200 12.800', 2.300),
  rifleman: f(hole(2.600, 8.500, 4.200) + 'M10 8.200h13.500v2H19v1.600h-3l-.8 3h-2.400l.6-3H10z') + l('M8.300 8v7', 4) + l('M7.600 14.500 5.500 22.500M9 14.500l3.500 3.700v4.300', 2.400),
  sapper: f(hole(2.600, 8, 5) + 'M14 11.500h8.500v9.500H14zM16 9h1.600v2.500H16zM19 9h1.600v2.500H19z', 'M15.500 13.500h5.500v2.500h-5.500z') + l('M7.800 9.300v6', 4) + l('M7.200 15.500 5 18.500l.6 4M8.500 15.300l3.300 2.400v4.800M8.500 10.500l5.500 3.200', 2.300),
  marksman: f(hole(2.500, 6.800, 8.500) + 'M9 11h14.500v1.700H15v1.500H9zM11.500 7.300h5.500v2.200h-5.500z') + l('M7.200 13.200 1 18.500', 4) + l('M16.500 13l-2 5.500M17.500 13l2 5.500', 1.500) + l('M1 21.500h22', 1.800),
  grenadier: f('M14.200 6.300l5-2.300 1.400 3-6 12.700-4.300-2zM8 20.500h11V23H8z') + f(hole(2.400, 5, 8.500)) + l('M5 12.500v6', 3.800) + l('M4.500 18 3.500 22.800M18.500 9.500l4 13', 1.900) + l('M5.500 13l5.500-3.500', 2),
  heavy: f('M8 6a4 4 0 0 1 8 0v1.500H8zM5.500 8.500h13V20l-3 3h-7l-3-3zM1.500 10h3v8.500h-3zM19.500 10h3v8.500h-3z', 'M8 11h8v3H8z'),
  dredge: f(teeth(7, 6.200, 9.800, .7, 9.500, 10) + hole(2.600, 9.500, 10)) + l('M9.500 10 21 17M14 23h9M18.500 16v7', 2.400),
  head: f('M5 10a7 7 0 0 1 14 0v2h1.500v2.800h-17V12H5zM7 16h10v1.500a5 5 0 0 1-10 0z'),
  air: f('M10.500 8.200h3l1 2.300h5.200q2.800.4 2.800 2.800h-9.300l-1.200 3H8.500q-2 0-3-2L1 12.800v-1.800h6.500zM11 4.500h2v3h-2zM5 19h12v1.800H5zM8.200 16.300h1.700V19H8.200zM12.800 16.300h1.700V19h-1.700z') + l('M1.500 4.800h21', 1.900), heavy: f('M2 6h6.500l2 3h4l2-3H22v5.500h-5.500l-2-2.500h-4l-2 2.500H2zM8.500 13.500h7v2.800H20v3H4v-3h4.500z'),
  town: f('M1.500 21.500V11l5-5 5 5v10.500h-3v-5h-4v5zM13 21.500V5.500L17.500 2 22.500 5.500v16h-3.300v-5h-3v5zM15.300 8v2.500h1.800V8zM18.600 8v2.500h1.800V8zM15.300 12v2.500h1.800V12zM18.600 12v2.500h1.800V12z'),
  camp: f('M12 3 23 21h-7.500L12 13.500 8.500 21H1zM11 .5h2v4h-2z'),
  // killstreaks
  sweep: l('M12 21.500A9.500 9.500 0 1 1 21.500 12M12 16.500A4.500 4.500 0 1 1 16.500 12', 2.200) + l('M12 12l8-8', 2.400) + f(hole(1.900) + hole(1.500, 18, 18)),
  hammer: f('M12 23 8.500 16V8.500h7V16z', 'M8.500 8.500H12V23L8.500 16z') + l('M8.500 3v3.500M12 .5v6M15.500 3v3.500', 1.800),
  gunship: f('M12 1l1.800 5.500L23 12v2.200l-9-1.700-.4 6 3.400 2.200V22.500l-5-1.200-5 1.200v-1.800l3.400-2.200-.4-6-9 1.700V12l9.200-5.500z'),
  // general
  core: f('M12 1l9.500 5.500v11L12 23l-9.500-5.500v-11zM12 5.500 6.500 8.700v6.600L12 18.500l5.500-3.200V8.700zM12 9l2.800 1.600v2.800L12 15l-2.800-1.600v-2.800z'),
  gate: f('M12 21 2 5h20z'), flag: f('M4 22V2h15l-3 5 3 5H7v10z'),
  mark: f('M12 22 3.500 12 12 2l8.500 10zM12 7.500 8 12l4 4.500 4-4.500z'),
  ping: f('M12 23 5 13a8 8 0 1 1 14 0zM12 5.500a3.300 3.300 0 1 0 0 6.600 3.300 3.300 0 0 0 0-6.600z'),
  flag: f('M5 1.500h3V3h12.500l-3.500 4.500 3.500 4.500H8v10.500H5z'),
  chev: f('M12 5 22 16l-3 2.500-7-7.700-7 7.700L2 16z'),
  arrow: f('M3 10h10V4l9 8-9 8v-6H3z'),
  check: f('M9.500 19.500 2 12l3-3 4.500 4.500L19 4l3 3z'),
  cross: f('M5.500 3 12 9.500 18.500 3 21 5.500 14.500 12l6.500 6.500-2.500 2.500-6.500-6.500L5.500 21 3 18.500 9.500 12 3 5.500z'),
  warn: f('M12 2 23 21.500H1zM10.700 9v6h2.600V9zM10.700 16.600v2.400h2.600v-2.400z'),
  lock: f('M6 10V7.500a6 6 0 0 1 12 0V10h1.500v11.500h-15V10zM9 10h6V7.500a3 3 0 0 0-6 0z'),
  intel: f('M2 4h8l2 3h10v14H2zM5 10.500h14v1.800H5zM5 14h9v1.800H5z', 'M2 7h20v3H2z'),
  operation: f('M10.800 9h2.400l4.300 13.500h-2.600L13.900 19h-3.800l-1 3.500H6.500zM11.900 11.800l-1.200 4.800h2.600zM12 4.200a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600z') + l('M7.200 2.800a5.500 5.500 0 0 0 0 7.400M16.800 2.800a5.500 5.500 0 0 1 0 7.400M4.300 .8a9 9 0 0 0 0 11.400M19.700 .8a9 9 0 0 1 0 11.400', 1.700),
  guns: f('M2 8h20v3.500h-8l-1.500 3H9.500L8 20H3.500L5 13H2z'), ammo: f(round(4) + round(10) + round(16)), asset: f(hole(3.200, 12, 4.500) + 'M6 9h12l1.500 7h-3L16 13v10h-3v-6h-2v6H8V13l-.5 3h-3z'), factory: f('M2 22V11l6 4v-4l6 4v-4l2 1.300V2h4v20zM5 17h3v2.500H5zM10.500 17h3v2.500h-3z'),
  copy: f('M3 3h12v3H6v11H3zM8 8h13v13H8zM10.500 10.500v8h8v-8z'), cut: f(hole(3.600, 6, 18) + hole(3.600, 18, 18)) + l('M8 15.500 17.500 2.500M16 15.500 6.500 2.500', 2.400), paste: f('M9 1.500h6V4h4.500v18h-15V4H9zM7 6.500v13h10v-13z') + f('M9.500 9.500h5V12h-5zM9.500 14h5v2.500h-5z'), plan: f('M2 3h20v18H2zM4.500 5.500v13h15v-13z') + f('M6.500 7.500h6v4h-6zM14 7.500h3.500v9H14zM6.500 13h6v3.500h-6z'),
  heli: f('M11 5.500h2v2.200h2.500q4.500.5 5.500 5.800l-1 2.500h-9.500l-2-4L2.500 10.500l-.5-3h1.500l1.200 1.500 6.300-.3zM15.500 9.500v3.500h4q-.8-3-4-3.500z') + l('M3 4.500h18M10 19h10M12.500 16v3M17.500 16v3', 1.700),
  fieldgun: f(hole(3.400, 9, 17) + 'M10.500 11.500 22 4l1.200 1.900-10.700 8.200z') + l('M7 17 1.500 21.500', 2.200),
  aagun: f('M10 12h4l3 7H7zM5 19.500h14v2H5z') + l('M10.500 13L17 3.500M13.500 14.500L20 5M6 13a6.500 6.500 0 0 1 3.500-4', 2),
  technical: f('M1 13h9V9h5l3 4h5v4.500H1zM12 10.300v2.700h4.300l-1.800-2.700z') + f(hole(2.300, 6, 18) + hole(2.300, 18, 18)) + l('M4 13V8.500M1.500 7.500h9', 2), armcar: f('M2 12 5 7.500h12l5 4.500v4H2zM8 9v2.500h3V9zM13 9v2.500h4L16 9z') + f('M7 3.500h5V7H7z') + l('M12 5h8', 2) + f(hole(2.600, 6.500, 17.500) + hole(2.600, 17.500, 17.500)), apc: f('M1 14 3 8.500h16l4 4V16H1z') + f('M7 4h7v4H7z') + l('M14 5.800h8', 2) + f(hole(2, 4.500, 18) + hole(2, 9.500, 18) + hole(2, 14.500, 18) + hole(2, 19.500, 18)), tank: f('M4 13h16l2.500 3.500L20 21H4l-2.500-4.500zM5.500 15.500v2.500h13v-2.500z') + f('M6 7.500h9l2 4.500H5z') + l('M15 9h8.500', 2.200), motor: f('M4 13h16l2.500 3.500L20 21H4l-2.500-4.500zM5.500 15.500v2.500h13v-2.500z') + f('M6 7.500h9l2 4.500H5z') + l('M15 9h8.500', 2.200),
  truck: f('M1 5h13v12H1zM15 9h4.500l3.500 4v4h-8zM17 10.800v2.400h3.800l-1.900-2.400z') + f(hole(2.700, 6, 18.500) + hole(2.700, 18.500, 18.500)), eye: f('M12 4.500q7 0 11 7.500-4 7.500-11 7.500T1 12q4-7.500 11-7.500zM12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z') + f(hole(2.200, 12, 12)),
  siren: f('M6 17v-5a6 6 0 0 1 12 0v5zM4 18.500h16V21H4z') + l('M12 2v2.500M3.500 6l1.800 1.500M20.500 6l-1.800 1.500', 2),
  mic: f('M12 2a3.500 3.500 0 0 1 3.500 3.500v6a3.500 3.500 0 0 1-7 0v-6A3.500 3.500 0 0 1 12 2z') + l('M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V22M8.500 22h7', 2), micoff: f('M12 2a3.500 3.500 0 0 1 3.500 3.500v6a3.500 3.500 0 0 1-7 0v-6A3.500 3.500 0 0 1 12 2z') + l('M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V22M8.500 22h7M3 3l18 18', 2), voice: f('M3 9h4l5-4.500v15L7 15H3z') + l('M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11', 2), radio: f('M7 8h10v14H7zM9 10v4h6v-4zM9 16h2v1.800H9zM13 16h2v1.800h-2z') + l('M9 8V2', 2),
  ear: l('M4 12a8 8 0 0 1 16 0M7.500 12a4.500 4.500 0 0 1 9 0', 2) + f(hole(2.200, 12, 12) + 'M11 14h2v8h-2z'), paper: f('M4 2h12l4 4v16H4zM7 8h10v1.800H7zM7 12h10v1.800H7zM7 16h6v1.800H7z'), hands: f('M12 5.500 9.500 3 2 8v7l5 4 5-3.500 5 3.500 5-4V8l-7.500-5zM12 8.300l2.700-2.500L19 9v4.700L16.800 15.500 12 12z'),
  clock: f(hole(10) + hole(7.600)) + l('M12 6.500V12l4 2.500', 2.200), up: f('M12 2l8 9h-5v11H9V11H4z'), aim: f(hole(8.500) + hole(6.300) + hole(1.800)) + l('M12 .5v6M12 17.500v6M.5 12h6M17.500 12h6', 2), book: f('M3 3h8v17l-2-1.500H3zM13 3h8v15.500h-6L13 20z'),
  walls: f('M2 5h6v3h3V5h3v3h3V5h5v15H2zM4 11v2.500h6V11zM12 11v2.500h8V11zM4 15.500V18h3v-2.500zM9 15.500V18h11v-2.500z'),
  bolt: f('M14 1 4 14h6.500L9 23l11-13.500h-6.500z'),
  grenade: f('M9 2h6v3l4 1.500-1 2.500-3-.8v1A7 7 0 1 1 9 9.100z'),
  heart: f('M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'),
  info: f('M10.500 3h3v3.500h-3zM10.500 9h3v12h-3z'),
  // the long campaign: raw materials, parts and exports. Items look under i_ first, so a branch may share their name
  stone: f('M2 18l2-6 5-2 4 4-1 5H4zM12 11l2-6 5-1 3 6-3 4-5-1zM13 20v-4l4-1 4 2-1 3z', 'M2 18l2-6 3 3-1 4H4zM12 11l2-6 2 4-2 4z'),
  bauxite: f('M12 2l5 3 1 5-4 3-5-2-1-6zM2 20l1-6 5-2 4 3v5l-4 2zM14 21v-5l4-3 4 3v4l-4 2z', 'M8 5l4-3 1 5-4 4zM2 20l1-6 4 3-1 4z'),
  crude: f('M12 1.500q7 8.500 7 13a7 7 0 0 1-14 0q0-4.500 7-13zM8 14a4 4 0 0 0 4 4.500V16.500A2 2 0 0 1 10 14z'),
  fuel: f('M4 3h11v18H4zM6.500 5.500V10h6V5.500zM16.500 7l3-1.500L22 9v9a2.500 2.500 0 0 1-5 0v-3h-1v-2h3v5h1V10l-2-1z'),
  concrete: f('M2 13h9.500v7H2zM12.500 13H22v7h-9.500zM7 4.500h10V12H7z', 'M2 17.500h9.500V20H2zM12.500 17.500H22V20h-9.500zM7 9.500h10V12H7z'),
  aluminium: f('M5 9h14l3.500 9h-21zM8 3h8l2 5H6z', 'M5 9h14l1 2.500H4z'),
  plastic: f('M9 1.500h6V5H9zM7 6.500h10l1.500 4v12h-13v-12zM8 13v5h8v-5z'),
  i_motor: f('M2 7h13v11H2zM16 9.500h3V11h3.500v3H19v1.500h-3zM3 19h11v2.500H3zM5 4h6v2.500H5z', 'M4 9h9v1.500H4zM4 12h9v1.500H4zM4 15h9v1.500H4z'),
  board: f('M2 4h20v16H2zM5 7v5h6V7zM14 7v3h5V7zM14 12.500V17h5v-4.500zM5 14.500V17h6v-2.500z'),
  cpu: f('M5 5h14v14H5zM8.500 8.500v7h7v-7z') + l('M8 1.500V5M12 1.500V5M16 1.500V5M8 19v3.500M12 19v3.500M16 19v3.500M1.500 8H5M1.500 12H5M1.500 16H5M19 8h3.500M19 12h3.500M19 16h3.500', 1.700),
  frame: f('M2 6 8 2h14v14l-6 6H2zM4.500 8.500v11h9v-11zM9 4.500 6.500 6.200h8.300l2.300-1.700zM16 8.200v10.300l3.500-3.500V5.700z'),
  i_rail: f('M7 2h10v3.500h-3.500v11H18V21H6v-4.500h4.500v-11H7z'), heshell: f('M7.500 9q0-5.500 4.500-8.500 4.500 3 4.500 8.500zM7 10h10v10.500H7zM6 21.300h12V23.500H6z'), cshell: f('M9 9q0-5 3-8 3 3 3 8zM8.500 10.200h7V20h-7zM7.500 20.800h9V23h-9z'),
  x_rifle: f('M1 9h13V7.500h9V10h-7l-1 2h-3l1 4H9.500L8 12.500 4 17H1z') + f('M2 19h20v2.500H2z'), x_radio: f('M3 9h18v12H3zM6 12v2h5v-2zM6 16v2h5v-2zM16 12.500a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600z') + l('M6 9 15 1.500', 1.800),
  x_gen: f('M2 6h20v13H2zM12.500 8 8 13.500h3L10 17l5-5.500h-3.200z') + f('M4 20h4v2H4zM16 20h4v2h-4zM4 3h7v2H4z'), x_press: f(hole(3.700, 7, 8) + hole(3.700, 17, 8)) + f('M3 13.500h18V16H3zM5 17h14v5H5zM8 18.500v1.200h8v-1.200z'),
  x_ballot: f('M2 10h6V2h8v8h6v12H2zM10 4v7h4V4zM6 13.500V15h12v-1.500z'), x_house: f('M12 2 22 9v2H2V9zM4 12.500h3V19H4zM10.500 12.500h3V19h-3zM17 12.500h3V19h-3zM2 20h20v2.500H2z'),
  sci_green: f('M10 2h4v2.500h-1V10l6 9v3H5v-3l6-9V4.500h-1z', 'M8 15.500h8l3 4.500v2H5v-2z'), sci_purple: f('M8 2h8v2.500h-1.500V9H20v13H4V9h5.500V4.500H8z', 'M4 14h16v8H4z'), sci_yellow: f('M9 2h6v2.500h-1V8l7 7-9 7.500L3 15l7-7V4.500H9z', 'M5 15h14l-7 6z'), sci_white: f('M9.500 1.500h5V4h-1v2.500a8 8 0 1 1-3 0V4h-1zM12 9.500l1.400 3 3.300.4-2.400 2.200.6 3.200-2.900-1.600-2.900 1.600.6-3.200-2.400-2.200 3.300-.4z'),
  // research branches
  industry: f('M2 22V12l5-4v4l5-4v4l5-4V2h3.500l1.500 20zM5 15v3h3v-3zM10.500 15v3h3v-3zM16 15v3h3v-3z'), mining: l('M4 7q8-6 16 0', 2.600) + l('M12 4 7.500 21.500', 3) + f('M14 15l4-1 4 4-1 4h-7z'), science: f('M10 2h4v2.500h-1V9l7 11v2H4v-2l7-11V4.500h-1z', 'M8 15h8l4 6H4z'),
  rail: f('M6 2h12q2 0 2 2v11q0 3-3 3l2.500 4h-3L15 19H9l-1.500 3h-3L7 18q-3 0-3-3V4q0-2 2-2zM6.500 5v5h11V5z') + f(hole(1.400, 8, 14) + hole(1.400, 16, 14)), sky: f('M12 1l1.800 5.500L23 12v2.200l-9-1.700-.4 6 3.400 2.200V22.500l-5-1.200-5 1.200v-1.800l3.400-2.200-.4-6-9 1.700V12l9.200-5.500z'),
  terminal: f('M2 3h20v3H2zM4 7h2.500v15H4zM17.500 7H20v15h-2.500zM8 13h8v6H8z') + l('M12 6v7', 1.800),
  arms: f('M1 8.500h5l1-2h5V4.500h2.500v2H23v3h-7v2.500h-1.500l1.500 5h-3.200l-1.600-4.500H9.500L7.500 18H4l1.500-6L4.500 11H1z'),
  logistics: f('M2 14h20v4H2zM5 6h6v6H5zM14 8h5v4h-5z'), production: f(teeth(8, 7.200, 10.500, .62) + hole(3.200)), power: f('M14 1 4 14h6.500L9 23l11-13.500h-6.500z'), defence: f('M12 1.500 21 5v8q-2 6.500-9 9.500-7-3-9-9.500V5z'),
};
const GUNS = {
  knife: 'M2 10.500q0-2 2.500-2H19V6h3.500v2.500L50 9q8 .6 12 5.500-10 2.200-22 1.800L22.500 15.500V18H19v-2.500H4.500q-2.500 0-2.500-2z',
  wasp: 'M4 8h2.500v1.500H17l2-2.500h8l1-3.500h9L38 7h9v1.800h8v2.200h-8V14H36.500V23h-5V14.500h-4L24.500 21h-5l2.500-6.500h-5l-1-1H6.500V18H4z',
  sidekick: 'M14 5h35v7H31l-2 2.500h-5L20 22h-9l4-10-1.500-2z',
  kestrel: 'M2 9h10l2-2h10l1-3.500h9L35 7h13v2h14v2.200H47v2H34l2.500 8.300H31L28 13.200h-4L20 20h-5l3-6.800h-8L6 17H2z',
  brute: 'M1 11l13-4h36V5.500h12V9H50v3H38v2.500H26V12h-4l-3 2-5 7.500H8.500L12 14 1 17z',
  longbow: 'M1 9.500h13l3-2h11V5h-3V2h16v3h-3v2.500h10V9h15v2H48v2H34l1 6h-5.500L28 13h-5l-4 6h-5l3-6H8l-3 4H1z',
  hailstorm: 'M4 8h20l2-2.500h10V7h26v2H37v1.200h25v2H37v1.200h25v2H36V17H25l-2 5h-6l2-5H4z',
  anvil: 'M1 7h45l4-2.500h11v12H50L46 14H34l-2 7.500h-5.500L28 14H1z',
  stork: 'M4 5l4-2.500h3V4h42l3-1.500V15l-3-1.500H37L36 22h-5l-.5-8.500H24L21 21h-5l2-7.500h-7V15H8L4 12.500z',
  heron: 'M1 5.500l5-1.500h16V1.500h11V4h23l6-1.500v13L56 14H36v7.500h-5V14h-5l-2.500 7H18l2-7H6l-5-1.500z',
};
// The same shapes for canvas drawing.
const paths = new Map(); export const glyphPath = name => { let p = paths.get(name); if (!p) { p = new Path2D(); for (const m of (GLYPH[name] ?? GLYPH.info).matchAll(/fill-rule="evenodd" d="([^"]+)"/g)) p.addPath(new Path2D(m[1])); paths.set(name, p); } return p; };
const memo = new Map(); // built once each: these strings are compared every frame
export const glyph = (name, c = '') => { const k = `${name}|${c}`; let s = memo.get(k); if (!s) memo.set(k, s = drawGlyph(name, c)); return s; };
const drawGlyph = (name, c) => `<svg class="g ${c}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${GLYPH[name] ?? GLYPH.info}</svg>`;
export const gun = (id, c = '') => GUNS[id] ? `<svg class="gun ${c}" viewBox="0 0 64 24" fill="currentColor" aria-hidden="true"><path d="${GUNS[id]}"/></svg>` : `<svg class="gun ${c}" viewBox="-20 0 64 24" fill="currentColor" aria-hidden="true">${GLYPH[{ grenade: 'grenade', melee: 'cross', rocket: 'rockets', turret: 'defence', mortar: 'rockets', orbital: 'hammer', gunship: 'gunship', tesla: 'bolt', shell: 'rockets' }[id] ?? 'cross']}</svg>`;
export const hasGlyph = name => name in GLYPH;

// Item glyph in the item's own colour.
export const item = (G, id, c = '') => G.cfg.ITEMS[id]?.build ? `<span class="it bi ${c}" style="color:${G.cfg.ITEMS[id].hud}">${icon(G, id)}</span>` : `<span class="it ${c}" style="color:${G.cfg.ITEMS[id]?.hud ?? '#ccc'}">${glyph(hasGlyph('i_' + id) ? 'i_' + id : hasGlyph(id) ? id : 'scrap')}</span>`;
// Rendered icon of a building or item from factoryview; the flat glyph stands in until it is ready.
const cache = new Map();
export function icon(G, type) {
  let url = cache.get(type);
  if (!url) { try { url = S(G.factoryview?.icon?.(type)); } catch { url = ''; } if (url) cache.set(type, url); }
  if (url) return `<img class="ic" src="${url}" alt="" draggable="false">`;
  const b = G.cfg.BUILDINGS[type]; return b ? `<span class="ic flat">${glyph(type === 'core' ? 'core' : b.cat)}</span>` : `<span class="ic flat">${item(G, type)}</span>`;
}
export const foe = type => type === 'gunship' ? 'heli' : hasGlyph(type) && type in ROLES ? type : 'soldier';
const ROLES = { runner: 1, rifleman: 1, sapper: 1, marksman: 1, grenadier: 1, heavy: 1, dredge: 1, technical: 1, armcar: 1, apc: 1, tank: 1, heli: 1, aagun: 1, fieldgun: 1 };
// Clipboard with a fallback for pages that may not use the async API.
export async function copy(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch { /* try the old way */ }
  const t = document.createElement('textarea'); t.value = s; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); const had = document.activeElement; t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } t.remove(); had?.focus?.(); return ok;
}
export const names = (G, obj) => Object.keys(obj ?? {}).map(k => (G.cfg.ITEMS[k]?.name ?? k).toLowerCase()).join(', ');
