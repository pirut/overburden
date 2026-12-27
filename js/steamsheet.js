// The Steam Controller's own page: connecting it, seeing that every part of it is read, and choosing what each part does.
import { el, text, show, attr, padMark } from './ui-kit.js';
import { BACK } from './pad.js';

export function createSteamSheet(G, U, { sheet, button, row, choice, slider, onoff, syncs, save }) {
  const SC = U.steam, x = SC.x, set = G.settings, f2 = v => v.toFixed(2);
  const state = el('p', 'scstate'), fault = el('p', 'warn2'), how = el('p', 'sub'), go = button('Connect', async () => { if (await SC.connect()) U.pad.take(); }, 'btn main'), meter = el('canvas', 'scmeter'), c = meter.getContext('2d'), tryIt = el('p', 'sub', 'Touch, press and tilt every part to see it here.');
  const HOW = () => SC.can === 'hid' ? 'Plug in the controller or its Puck and turn it on with the Steam button. Press Connect and pick it from the list. You only do this once. If it does not answer, close Steam completely and try again.'
    : SC.can === 'ble' ? 'Put the controller in Bluetooth pairing mode, press Connect and pick it from the list. This way in is new and has not been tried on every phone.'
    : G.app.ios ? 'An iPhone only sees a Steam Controller as a mouse and keyboard, and Safari has no way to read the rest. Play on a computer in Chrome or Edge, or stream that computer to this phone with the Steam Link app. An iPhone browser with Web Bluetooth, such as Bluefy, may be able to connect too.'
    : 'This browser cannot read a Steam Controller. Open the game in Chrome or Edge on a computer.';
  
  const back = k => { const s = el('select', 'field pickin'); s.append(...Object.entries(BACK).map(([v, [l]]) => Object.assign(el('option', '', l), { value: v }))); s.addEventListener('change', () => { set[k] = s.value; save(); }); syncs.push(() => { s.value = set[k]; }); return s; };
  const paddle = (id, k) => { const r = row(id.toUpperCase(), back(k)); r.querySelector('.sl').replaceChildren(padMark(id)); return r; };
  const body = el('div', 'cols', el('div', '', el('h3', '', 'Connection'), state, fault, el('div', 'line', go), how, meter, tryIt,
    el('h3', '', 'Back buttons'), paddle('l4', 'scL4'), paddle('r4', 'scR4'), paddle('l5', 'scL5'), paddle('r5', 'scR5')),
  el('div', '', el('h3', '', 'Aim'), row('Gyro', choice('scGyro', [['off', 'Off'], ['aim', 'Aiming'], ['touch', 'Thumb'], ['grip', 'Grip'], ['always', 'Always']]), 'Grip: while both hands hold it. Thumb: while a thumb rests on the right stick or trackpad'), row('Gyro sensitivity', slider('scGyroSens', .5, 6, .1, v => `${v.toFixed(1)}×`)), row('Trackpad sensitivity', slider('scPad', .3, 2.5, .05, f2)), row('Right stick', choice('scStick', [['look', 'Look'], ['flick', 'Flick']]), 'Flick turns you to face where you push'),
    el('h3', '', 'Feel'), row('Trackpad clicks', choice('scFeel', [[0, 'Off'], [1, 'Soft'], [2, 'Strong']], () => SC.click(3))), row('Grip rumble', onoff('padRumble', true)),
    el('h3', '', 'Extras'), row('Steer by tilting', onoff('scSteer'), 'Turn the controller like a wheel while you drive'), row('Pause when put down', onoff('scRest', true), 'When both hands let go, playing alone')));
  const page = { rail: true, el: sheet('steamsheet', 'Steam Controller', body), open() { for (const f of syncs) f(); draw(); SC.changed(); }, update() { draw(); } };
  const paint = () => { const on = SC.connected; text(how, HOW()); text(state, on ? `Connected ${SC.via === 'cable' ? 'by cable' : SC.via === 'Bluetooth' ? 'over Bluetooth' : `through its ${SC.via}`}${SC.battery !== null ? `. Battery ${SC.battery}%${SC.charging ? ', charging' : ''}` : ''}.${SC.kind === 2015 ? ' This is the 2015 model: no right stick, grip sense or rumble.' : ''}` : SC.busy ? 'Choose it in the list your browser shows.' : 'Not connected.'); attr(state, 'data-on', on ? '1' : null); text(fault, SC.fault); show(fault, SC.fault); show(go.parentNode, SC.can && !on); show(how, !on); show(meter, on); show(tryIt, on); };
  SC.changed = paint; paint();

  // Everything it sends, drawn as it arrives: sticks, trackpads with pressure, triggers, grips, back buttons, and a level for the gyro.
  function draw() {
    if (!SC.connected) return; const r = meter.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = r.width, h = r.height; if (!w) return; if (meter.width !== Math.round(w * d)) { meter.width = Math.round(w * d); meter.height = Math.round(h * d); } c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    const bone = '#e4dfd2', dim = 'rgba(228,223,210,.28)', hot = '#e8590c', B = SC.pad.buttons, A = SC.pad.axes, s = Math.min(h * .44, w * .23), mid = w / 2; c.lineWidth = 1.5; c.font = '700 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const dot = (X, Y, R, on, label) => { c.beginPath(); c.arc(X, Y, R, 0, 7); c.fillStyle = on ? hot : 'transparent'; c.fill(); c.strokeStyle = on ? hot : dim; c.stroke(); if (label) { c.fillStyle = on ? '#fff' : 'rgba(228,223,210,.7)'; c.fillText(label, X, Y + .5); } };
    const line = (L, y, gap, R = 10) => L.forEach(([l, on], i) => dot(mid + (i - (L.length - 1) / 2) * gap, y, R, on, l));
    for (const [t, q, stick, touched, grip, trig, click, bump] of [[x.L, 1, [A[0], A[1], B[10].pressed], x.lst, x.lg, 6, x.ltc, B[4].pressed], [x.R, -1, [A[2], A[3], B[11].pressed], x.rst, x.rg, 7, x.rtc, B[5].pressed]]) {
      const e = q > 0 ? 10 : w - 10, X = e + q * s / 2, py = h - s - 8, sy = 44, R = Math.min(20, s * .3); c.strokeStyle = dim; c.strokeRect(X - s / 2, 8, s, 7); c.fillStyle = click ? hot : bone; c.fillRect(X - s / 2, 8, s * Math.min(1, B[trig].value), 7); c.fillStyle = bump ? hot : dim; c.fillRect(X - s / 2, 2, s, 3);
      c.strokeStyle = t.on ? bone : dim; c.fillStyle = t.click ? 'rgba(232,89,12,.45)' : 'transparent'; c.beginPath(); c.roundRect(X - s / 2, py, s, s, 7); c.fill(); c.stroke(); if (t.on) dot(X + t.x * s / 2, py + s / 2 + t.y * s / 2, 4 + t.p * 14, true); c.fillStyle = grip ? hot : dim; c.fillRect(q > 0 ? 2 : w - 5, py, 3, s);
      dot(X, sy, R, false); if (touched) { c.strokeStyle = bone; c.stroke(); } dot(X + stick[0] * R * .7, sy + stick[1] * R * .7, R * .45, stick[2]);
    }
    const a = x.tilt * Math.PI / 180, R = 22; c.strokeStyle = dim; c.beginPath(); c.arc(mid, 32, R, 0, 7); c.stroke(); c.strokeStyle = x.rate > 3 ? hot : bone; c.beginPath(); c.moveTo(mid - Math.cos(a) * R, 32 - Math.sin(a) * R); c.lineTo(mid + Math.cos(a) * R, 32 + Math.sin(a) * R); c.stroke();
    const y = h - 14, g = Math.min(25, (w - 2 * s - 34) / 5); line([['', B[8].pressed], ['', x.steam], ['', x.qam], ['', B[9].pressed]], y - 84, g, 7); line([['A', B[0].pressed], ['B', B[1].pressed], ['X', B[2].pressed], ['Y', B[3].pressed]], y - 56, g); line([['↑', B[12].pressed], ['↓', B[13].pressed], ['←', B[14].pressed], ['→', B[15].pressed]], y - 28, g); line([['L5', x.l5], ['L4', x.l4], ['R4', x.r4], ['R5', x.r5]], y, g);
  }
  return page;
}
