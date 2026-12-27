// Valve's Steam Controllers, read directly. Left alone they pretend to be a mouse and a keyboard, and a browser never lists
// them as gamepads, so this opens the controller itself: over USB or its Puck with WebHID (Chrome, Edge and Opera on a
// computer), or over Bluetooth with Web Bluetooth (Chrome on Android). It turns the raw reports into the same shape as any
// other gamepad for pad.js, plus everything else the controller has, and it drives the four haptic motors.
// The report layouts are the ones Valve publishes in SDL (zlib licence): SDL_hidapi_steam_triton.c, SDL_hidapi_steam.c and
// steam/controller_structs.h. The 2026 model is complete. The 2015 one has no right stick, D-pad, grip sense or rumble.
const VALVE = 0x28de, NEW = [0x1302, 0x1303, 0x1304, 0x1305], OLD = [0x1102, 0x1142], SERVICE = '100f6c32-1735-4313-b402-38567131e5f3';
const { min, max, abs, hypot, sign, atan2, PI } = Math, clamp = (v, a, b) => min(b, max(a, v)), lo = v => v & 255, u16 = v => [v & 255, v >> 8 & 255], i8 = v => clamp(Math.round(v), -60, 12) & 255;
// Buttons of the 2026 model: bit, then its place in the standard gamepad or its own name.
const BITS = [[0x1, 0], [0x2, 1], [0x4, 2], [0x8, 3], [0x80000, 4], [0x200, 5], [0x4000, 8], [0x40, 9], [0x8000, 10], [0x20, 11], [0x2000, 12], [0x400, 13], [0x1000, 14], [0x800, 15],
  [0x10, 'qam'], [0x10000, 'steam'], [0x20000, 'l4'], [0x80, 'r4'], [0x40000, 'l5'], [0x100, 'r5'], [0x100000, 'rst'], [0x1000000, 'lst'], [0x800000, 'rtc'], [0x8000000, 'ltc'], [0x10000000, 'rg'], [0x20000000, 'lg']];
const BITS15 = [[0x80, 0], [0x20, 1], [0x40, 2], [0x10, 3], [0x8, 4], [0x4, 5], [0x1000, 8], [0x4000, 9], [0x400000, 10], [0x2000, 'steam'], [0x8000, 'l4'], [0x10000, 'r4'], [0x1, 'rtc'], [0x2, 'ltc']];

export function createSteam(G) {
  const I = G.input, touchpad = () => ({ on: false, click: false, x: 0, y: 0, p: 0, dx: 0, dy: 0, v: 0, clickAt: 0, _q: [], _n: 0, _x: 0, _y: 0, _rx: 0, _ry: 0 });
  const x = { qam: false, steam: false, l4: false, r4: false, l5: false, r5: false, rst: false, lst: false, rtc: false, ltc: false, rg: false, lg: false, L: touchpad(), R: touchpad(), yaw: 0, pitch: 0, tilt: 0, rate: 0 };
  const pad = { id: 'Steam Controller', index: 90, connected: false, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), x };
  const S = { pad, x, kind: 0, via: '', battery: null, charging: false, busy: false, fault: '', changed() {}, get can() { return navigator.hid ? 'hid' : navigator.bluetooth ? 'ble' : null; }, get connected() { return pad.connected; }, seen: 0, reports: 0 };
  let link = null, awake = true, seenAt = 0; const links = new Map();

  // ---------------------------------------------------------------- what the controller says
  function touch(t, on, click, px, py, p) { // a finger's own movement, two reports late: the last ones before it lifts always slide
    if (on && !t.on) { t._q.length = 0; t._n = t._rx = t._ry = 0; } else if (on && t._n++ > 1) { const dx = px - t._x, dy = py - t._y; t._q.push([dx, dy]); if (t._q.length > 2) { const [a, b] = t._q.shift(); t._rx += a; t._ry += b; if (hypot(t._rx, t._ry) > .0012) { t.dx += t._rx; t.dy += t._ry; t._rx = t._ry = 0; } } } // a finger at rest trembles: nothing moves until that much has added up
    else if (!on) t._q.length = 0;
    if (click && !t.click) t.clickAt = t.clickAt ? t.clickAt * .7 + p * .3 : p; t._x = t.x = px; t._y = t.y = py; t.on = on; t.click = click; t.p = on ? p : 0;
  }
  function buttons(b, table) { for (const [m, k] of table) { const on = (b & m) !== 0; if (typeof k === 'string') x[k] = on; else { pad.buttons[k].pressed = on; pad.buttons[k].value = +on; } } }
  const trigger = (i, v, click) => { pad.buttons[i].value = clamp(v, 0, 1); pad.buttons[i].pressed = v > .12 || click; };
  function state(id, d) {
    if (d.byteLength < 29) return false; const s = o => d.getInt16(o, true) / 32768, b = d.getUint32(1, true), p = id === 0x47 ? 19 : 17; buttons(b, BITS); trigger(6, s(5), x.ltc); trigger(7, s(7), x.rtc);
    pad.axes[0] = s(9); pad.axes[1] = -s(11); pad.axes[2] = s(13); pad.axes[3] = -s(15); touch(x.L, (b & 0x2000000) !== 0, (b & 0x4000000) !== 0, s(p), -s(p + 2), d.getUint16(p + 4, true) / 32768); touch(x.R, (b & 0x200000) !== 0, (b & 0x400000) !== 0, s(p + 6), -s(p + 8), d.getUint16(p + 10, true) / 32768);
    const m = p + 12, w = id === 0x47 ? 2 : 4; if (d.byteLength >= m + w + 12) { const t = w === 2 ? d.getUint16(m, true) : d.getUint32(m, true), a = m + w; if (t !== last) { const dt = last === null ? 0 : w === 2 ? (t - last & 0xffff) * 32e-6 : (t - last >>> 0) * 1e-6; last = t; motion(dt, s(a + 6), s(a + 10), -s(a + 8), s(a), s(a + 4), -s(a + 2)); } }
    return true;
  }
  let stick15 = [0, 0], pad15 = [0, 0], packet = -1;
  function state15(d) { // the 2015 model: stick and left pad share a place in the report and take turns
    const type = d.getUint8(2); if (type === 3) { const e = d.getUint8(4); if (e === 1) lost(); return false; } if (type === 4) { S.battery = d.getUint8(14) || S.battery; return false; } if (type !== 1 || d.byteLength < 40) return false;
    const n = d.getUint32(4, true); if (n === packet) return true; packet = n; const b = d.getUint32(8, true) & 0xffffff | 0, both = (b & 0x800000) !== 0, finger = (b & 0x80000) !== 0, s = o => d.getInt16(o, true) / 32768, turn = (q, a) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a)];
    if (finger) { pad15 = [s(16), s(18)]; if (!both) stick15 = [0, 0]; } else { stick15 = [s(16), s(18)]; if (!both) pad15 = [0, 0]; } buttons(b, BITS15); const on = finger || both, press = (b & 0x20000) !== 0; if (press && !on) { pad.buttons[10].pressed = true; pad.buttons[10].value = 1; }
    trigger(6, d.getUint8(11) / 200, x.ltc); trigger(7, d.getUint8(12) / 200, x.rtc); pad.axes[0] = stick15[0]; pad.axes[1] = -stick15[1]; pad.axes[2] = pad.axes[3] = 0; const l = turn(pad15, -.2618), r = turn([s(20), s(22)], .2618); touch(x.L, on, press && on, l[0], -l[1], 0); touch(x.R, (b & 0x100000) !== 0, (b & 0x40000) !== 0, r[0], -r[1], 0);
    const far = x.L.click && hypot(x.L.x, x.L.y) > .3, side = abs(x.L.x) > abs(x.L.y); [[12, !side && x.L.y < 0], [13, !side && x.L.y > 0], [14, side && x.L.x < 0], [15, side && x.L.x > 0]].forEach(([k, on_]) => { pad.buttons[k].pressed = far && on_; pad.buttons[k].value = +(far && on_); });
    x.lg = x.rg = true; motion(.009, s(34), s(38), s(36), s(28), s(32), -s(30)); return true;
  }
  let last = null, bias = [0, 0, 0], mean = [0, 0, 0], still = 0; const up = [0, 1, 0];
  // Turning, in degrees: how far left and how far up the player meant, whichever way the controller is held. At rest on a
  // table, or in very still hands, it learns its own drift.
  function motion(dt, gx, gy, gz, ax, ay, az) {
    if (!(dt > 0) || dt > .1) return; const w = [gx * 2000, gy * 2000, gz * 2000], a = [ax * 2, ay * 2, az * 2], g = hypot(...a), k = 1 - Math.exp(-dt * 3); for (let i = 0; i < 3; i++) { mean[i] += (w[i] - mean[i]) * (1 - Math.exp(-dt * 4)); up[i] += (a[i] - up[i]) * k; }
    still = abs(g - 1) < .06 && w.every((v, i) => abs(v - mean[i]) < 1.3 && abs(mean[i]) < 7) ? still + dt : 0; if (still > .8) for (let i = 0; i < 3; i++) bias[i] += (mean[i] - bias[i]) * min(1, dt * 2.5);
    const n = hypot(...up) || 1, px = w[0] - bias[0], py = w[1] - bias[1], pz = w[2] - bias[2], world = (py * up[1] + pz * up[2]) / n, yaw = sign(world) * min(abs(world) * 1.41, hypot(py, pz)), rate = hypot(yaw, px), fine = min(1, rate / 2.6); x.yaw += yaw * dt * fine; x.pitch += px * dt * fine; x.rate = rate; x.tilt = atan2(-up[0], hypot(up[1], up[2])) * 180 / PI;
  }
  // Taken once a frame: everything that moved since the last one.
  S.take = () => { const o = { lx: x.L.dx, ly: x.L.dy, rx: x.R.dx, ry: x.R.dy, yaw: x.yaw, pitch: x.pitch }; x.L.dx = x.L.dy = x.R.dx = x.R.dy = x.yaw = x.pitch = 0; return o; };

  function battery(d) { S.charging = d.getUint8(0) === 2 || d.getUint8(0) === 4; const b = d.getUint8(1); if (b <= 100 && b !== S.battery) { S.battery = b; S.changed(); } }
  function report(from, id, d) { // with two of them about, the first one to speak plays
    if (id === 0x43) { if (d.byteLength > 1) battery(d); return; } if (id === 0x79 || id === 0x46) { if (d.getUint8(0) === 1 && link === from) lost(); else if (d.getUint8(0) === 2) from.wake(); return; }
    const old = from.old, ok = old ? d.byteLength > 4 && d.getUint8(0) === 1 && state15(d) : (id === 0x42 || id === 0x45 || id === 0x47) && state(id, d); if (!ok || link && link !== from && performance.now() - S.seen < 1000) return; S.seen = performance.now(); S.reports++; if (link !== from) { link = from; S.kind = old ? 2015 : 2026; S.via = from.via; found(); }
  }
  function found() { if (pad.connected) return; pad.connected = true; last = null; S.fault = ''; if (seenAt === 0) seenAt = performance.now(); G.bus.emit('steam:on', { kind: S.kind }); S.changed(); }
  function lost() { if (!pad.connected) return; pad.connected = false; link = null; for (const b of pad.buttons) { b.pressed = false; b.value = 0; } pad.axes.fill(0); for (const k in x) if (typeof x[k] === 'boolean') x[k] = false; x.L.on = x.R.on = x.L.click = x.R.click = false; S.battery = null; G.bus.emit('steam:off', {}); S.changed(); }

  // ---------------------------------------------------------------- saying things to it
  // Mouse and keyboard mode off, raw motion on. The controller forgets this after a few seconds, which is what gives it back
  // to the desktop when the game is not in front, so it is said again every two.
  const SET = [0x87, 6, 9, 0, 0, 48, 0x18, 0], SET15 = [0x87, 15, 49, 2, 0, 7, 7, 0, 8, 7, 0, 24, 0, 0, 48, 0x18, 0];
  const out = (id, bytes) => { if (link && awake) link.write(id, bytes); };
  const feel = () => G.settings.scFeel ?? 1; let rum = { l: 0, r: 0, until: 0 }, rumT = null;
  const pump = () => { const n = performance.now(); if (n >= rum.until || !link) { clearInterval(rumT); rumT = null; out(0x80, [0, 0, 0, 0, 0, 0, 0, 0, 0]); return; } out(0x80, [0, 0, 0, ...u16(rum.l), 0, ...u16(rum.r), 0]); };
  // The grips. It stops by itself after 50 ms, so a longer rumble is repeated. l and r run from 0 to 1.
  S.rumble = (l, r, ms) => { if (!link || G.settings.padRumble === false) return; if (link.old) { S.click(3); return; } const n = performance.now(), going = n < rum.until; rum = { l: max(going ? rum.l : 0, clamp(l, 0, 1) * 65535 | 0), r: max(going ? rum.r : 0, clamp(r, 0, 1) * 65535 | 0), until: max(going ? rum.until : 0, n + ms) }; pump(); rumT ??= setInterval(pump, 40); };
  // The trackpads. side: 1 left, 2 right, 3 both.
  const pulse15 = (side, us) => { for (const q of side === 3 ? [1, 0] : [side === 1 ? 1 : 0]) link.feature([0x8f, 7, q, ...u16(us), ...u16(0), ...u16(1)]); };
  S.tick = (side, gain = 0) => { if (!link || !feel()) return; if (link.old) pulse15(side, 500); else out(0x82, [side, 1, i8(gain + (feel() > 1 ? 4 : -4))]); };
  S.click = (side, gain = 0) => { if (!link || !feel()) return; if (link.old) pulse15(side, 1800); else out(0x82, [side, 2, i8(gain + (feel() > 1 ? 4 : -2))]); };
  S.tone = (side, hz, ms, gain = -6) => { if (!link || !feel() || link.old) return; out(0x83, [side, i8(gain), ...u16(hz), ...u16(ms), 0, 0, 0]); };
  S.sweep = (side, from, to, ms, gain = -6) => { if (!link || !feel() || link.old) return; out(0x84, [side, i8(gain), ...u16(ms), ...u16(from), ...u16(to)]); };

  // ---------------------------------------------------------------- USB and the Puck
  const usable = d => d.vendorId === VALVE && (NEW.includes(d.productId) || OLD.includes(d.productId)) && d.collections.some(c => c.usagePage >= 0xff00 && !(d.productId === 0x1304 && c.usage === 2)); // that one is the Puck's charging contacts
  const size = (d, kind, id) => { for (const c of d.collections) for (const r of c[kind] ?? []) if (r.reportId === id) { let n = 0; for (const q of r.items ?? []) n += q.reportSize * q.reportCount; return Math.ceil(n / 8); } return 0; }; // Windows wants exactly the length it was told
  const fit = (d, kind, id, bytes) => { const n = size(d, kind, id) || (kind === 'featureReports' && OLD.includes(d.productId) ? 64 : bytes.length), o = new Uint8Array(n); o.set(bytes.slice(0, n)); return o; };
  async function open(d) {
    if (links.has(d) || !usable(d)) return null; const old = OLD.includes(d.productId), L = { old, via: d.productId === 0x1302 || d.productId === 0x1102 ? 'cable' : d.productId === 0x1303 ? 'Bluetooth' : old ? 'receiver' : 'Puck', busy: false,
      write(id, bytes) { d.sendReport(id, fit(d, 'outputReports', id, bytes)).catch(() => {}); }, feature(bytes) { return d.sendFeatureReport(old ? 0 : 1, fit(d, 'featureReports', old ? 0 : 1, bytes)).catch(() => {}); },
      async wake() { if (L.busy || !d.opened) return; L.busy = true; if (old) await L.feature([0x81]); await L.feature(old ? SET15 : SET); L.busy = false; }, close() { links.delete(d); if (link === L) lost(); } };
    links.set(d, L); d.addEventListener('inputreport', e => report(L, e.reportId, e.data)); try { if (!d.opened) await d.open(); } catch { links.delete(d); S.fault = 'Another program is holding the controller. Close Steam completely and try again.'; S.changed(); return null; } await L.wake(); return L;
  }

  // ---------------------------------------------------------------- Bluetooth. Each report has its own characteristic, 0x35 above its number.
  async function openBle(dev) {
    const server = await dev.gatt.connect(), service = await server.getPrimaryService(SERVICE), all = new Map(); for (const c of await service.getCharacteristics()) all.set(parseInt(c.uuid.slice(6, 8), 16) - 0x35, c);
    const feature = await service.getCharacteristic(SERVICE.replace('6c32', '6c34')), id = all.has(0x47) ? 0x47 : 0x45, input = all.get(id); if (!input) throw new Error('This is not a 2026 Steam Controller.'); let line = Promise.resolve(), wait = 0;
    const queue = (f, drop) => { if (drop && wait > 2) return line; wait++; line = line.then(f).catch(() => {}).then(() => { wait--; }); return line; }; // one message at a time, and a late rumble is not worth sending
    const L = { old: false, via: 'Bluetooth', write(n, bytes) { const c = all.get(n); if (c) queue(() => (c.writeValueWithoutResponse ?? c.writeValue).call(c, new Uint8Array(bytes)), true); }, feature(bytes) { return queue(() => (feature.writeValueWithResponse ?? feature.writeValue).call(feature, new Uint8Array(bytes))); }, wake() { return L.feature(SET); }, close() { links.delete(dev); if (link === L) lost(); } };
    links.set(dev, L); dev.addEventListener('gattserverdisconnected', () => L.close()); input.addEventListener('characteristicvaluechanged', e => report(L, id, e.target.value)); await input.startNotifications(); const b = all.get(0x43); if (b) { try { b.addEventListener('characteristicvaluechanged', e => report(L, 0x43, e.target.value)); await b.startNotifications(); } catch { /* it will not tell */ } } await L.wake(); return L;
  }

  // Has to come from a click: the browser shows its own list to choose from. It remembers the answer for USB and the Puck.
  S.connect = async () => {
    S.fault = ''; S.busy = true; S.changed(); try {
      if (navigator.hid) { const L = await navigator.hid.requestDevice({ filters: [...NEW, ...OLD].map(productId => ({ vendorId: VALVE, productId })) }); let any = false; for (const d of L) any = !!await open(d) || any; if (!L.length) S.fault = ''; else if (!any && !S.fault) S.fault = 'That entry is not the controller itself. Try another one in the list.'; else if (any) setTimeout(() => { if (!pad.connected && !S.fault) { S.fault = 'Turn the controller on with its Steam button. If nothing happens, close Steam completely.'; S.changed(); } }, 2500); }
      else if (navigator.bluetooth) await openBle(await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'Steam Ctrl' }, { services: [SERVICE] }], optionalServices: [SERVICE] }));
    } catch (e) { S.fault = e?.name === 'NotFoundError' ? '' : S.fault || `It did not connect: ${String(e?.message ?? e).slice(0, 120)}`; } S.busy = false; S.changed(); return pad.connected;
  };
  if (navigator.hid) { const again = () => navigator.hid.getDevices().then(L => { for (const d of L) open(d); }).catch(() => {}); again(); navigator.hid.addEventListener?.('connect', again); navigator.hid.addEventListener?.('disconnect', e => links.get(e.device)?.close()); }
  const beat = () => { if (awake) for (const L of links.values()) L.wake(); if (pad.connected && performance.now() - S.seen > 4000) lost(); }; setInterval(beat, 2000);
  const front = () => { const on = !document.hidden && document.hasFocus(); if (on === awake) return; awake = on; if (on) beat(); }; addEventListener('focus', front); addEventListener('blur', () => setTimeout(front, 50)); document.addEventListener('visibilitychange', front);

  // Without this driver the controller types: its grips are F7 and F9 and a stick click is F4. Seeing one of those is how the game guesses that somebody is holding one.
  S.typed = false; addEventListener('keydown', e => { if (S.typed || pad.connected || !['F4', 'F7', 'F9'].includes(e.code) || e.altKey || e.ctrlKey) return; S.typed = true; G.bus.emit('steam:typed', {}); S.changed(); });
  return S;
}
