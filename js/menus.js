// Title screen, pause, settings, controls, co-op and the end-of-run sheet.
// Title and pause share one layout: a rail of choices on the left, and a sheet that opens beside it.
import { createPlan } from './ui-panels.js';
import { BRIEF, LETTER } from './story.js';
import { el, svg, glyph, key, padMark, text, show, cls, tr, attr, num, clock, plural, copy, N, S, O } from './ui-kit.js';
import { TOUCH_DEFAULTS } from './touch.js';
import { PAD_DEFAULTS } from './pad.js';
import { createSteamSheet } from './steamsheet.js';

const MARK = c => svg(`<svg class="wordmark ${c}" viewBox="0 0 621 100" role="img" aria-label="Overburden"><use href="#wordmark"/></svg>`);
const button = (label, fn, c = 'btn', sub) => { const n = el('button', c, el('span', 'l', label), sub != null ? el('span', 's', sub) : null); n.type = 'button'; n.addEventListener('click', () => fn(n)); return n; };

export function createMenus(G, U) {
  const C = G.cfg, set = G.settings, phone = G.input.touch;
  const back = () => button('Back', U.close, 'btn quiet');
  const sheet = (name, title, ...kids) => { const h = el('h2', '', title), n = el('section', `sheet ${name}`, el('header', '', h, back()), el('div', 'body', ...kids)); n.setAttribute('role', 'dialog'); { const f0 = n.querySelector('.body button,.body input'); if (f0) f0.dataset.focus = ''; } n.setAttribute('aria-label', title); return n; };
  // A choice that throws something away asks once more, in place.
  const twice = (label, sure, fn, c = 'item') => { let t = 0; const n = button(label, () => { if (n.classList.contains('sure')) { reset(); fn(); } else { n.classList.add('sure'); text(n.firstChild, typeof sure === 'function' ? sure() : sure); clearTimeout(t); t = setTimeout(reset, 4000); } }, c); const reset = () => { clearTimeout(t); n.classList.remove('sure'); text(n.firstChild, label); }; n.firstChild._t = label; n.addEventListener('blur', reset); return n; };

  // ================================================================ title
  const contS = el('span', 's'), alone = () => { if (S(G.net.role, 'solo') !== 'solo') G.net.leave(); }, cont = button('Continue', () => { const d = G.save.read(); alone(); if (d) G.deploy(d); }, 'item main'); cont.append(contS);
  const fresh = button('New game', () => U.open('setup'), 'item', ''), freshS = fresh.lastChild, best = el('p', 'best');
  const older = button('Saved runs', () => U.open('saves'), 'item'), items = el('nav', 'rail', cont, fresh, older, button('Co-op', () => U.open('coop'), 'item', 'Up to four players'), button('Settings', () => U.open('settings'), 'item'), button('Controls', () => U.open('controls'), 'item'));
  const scItem = button('Steam Controller', () => U.open('steam'), 'item', 'Connect it for trackpads, gyro and more'); scItem.hidden = true; items.append(scItem); G.bus.on('steam:typed', () => { if (U.steam.can) show(scItem, true); U.toast(U.steam.can ? 'Holding a Steam Controller? Connect it under Settings, Steam Controller.' : 'This looks like a Steam Controller. See Settings, Steam Controller.', 'info', 'steam'); }); G.bus.on('steam:on', () => show(scItem, false));
  const inst = button('Install the app', async () => { if (G.app.byHand) U.open('install'); else if (await G.app.install()) U.toast('Installed. It is with your other apps now.', 'good'); }, 'item', 'Full screen, and works offline'); items.append(inst); const supItem = button('Support the game', () => U.open('support'), 'item', 'It is free. Help keep it that way'); supItem.hidden = true; items.append(supItem); const upd = el('p', 'best upd', 'Updating to the latest version'); G.app.changed = () => { show(inst, G.app.canInstall); show(upd, G.app.updating); }; G.app.changed();
  const menuEl = el('div', 'menu', el('div', 'col', MARK(''), items, best, upd));
  const menu = {
    el: menuEl,
    show(on) {
      show(menuEl, on); if (!on) return; const i = G.save.info?.(); show(cont, i); cls(fresh, 'main', !i); if (i) text(contS, `${N(i.orders) ? `${i.orders} of ${C.ORDERS.length} orders shipped, assault` : 'Assault'} ${N(i.wave) + 1} next`); text(freshS, ''); show(older, G.save.list().length > 0);
      let b = 0; try { b = +localStorage.getItem('overburden.best') || 0; } catch { /* no record */ } text(best, b ? `Best score ${num(b)}` : ''); (i ? cont : fresh).focus({ preventScroll: true });
    },
    update() {},
  };

  // ================================================================ a new world
  const WORDS = [['amber', 'broken', 'cold', 'deep', 'dry', 'grey', 'high', 'long', 'low', 'north', 'old', 'quiet', 'red', 'steep', 'white', 'wide'], ['bench', 'canyon', 'crater', 'drift', 'ford', 'gully', 'ledge', 'mesa', 'pass', 'quarry', 'ridge', 'scarp', 'shaft', 'spur', 'tarn', 'vein']];
  const roll = () => { const p = a => a[Math.random() * a.length | 0]; return `${p(WORDS[0])} ${p(WORDS[1])} ${1 + Math.random() * 99 | 0}`; };
  // Blank means random. We still pick the words here, so there is always a seed you can read out to a friend.
  const seedField = go => { const f = el('input', 'field seed'), r = button('Reroll', () => { f.value = roll(); f.focus(); }, 'btn'); Object.assign(f, { type: 'text', maxLength: 24, placeholder: 'Random', autocomplete: 'off', spellcheck: false }); f.setAttribute('aria-label', 'World seed'); f.addEventListener('go', () => go()); return { f, box: el('div', 'line', f, r), take: () => U.typeSeed(f.value.trim() || roll()) }; };
  const seedText = 'The same seed always makes the same world: land, roads, ore and enemy camps. Leave it blank for a random one.';
  // How hard they try. The choice sticks for the next run too.
  const diffPick = c => { const hint = el('p'), items = Object.entries(C.DIFFS).map(([id, d]) => { const b = button(d.name, () => { G.settings.diff = id; save(); draw_(); }, 'btn pick'); b.setAttribute('role', 'radio'); return [id, b]; }), row = el('div', 'picks', ...items.map(q => q[1])); row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-label', 'Difficulty');
    const draw_ = () => { const at = G.settings.diff in C.DIFFS ? G.settings.diff : 'regular'; for (const [id, b] of items) { cls(b, 'on', id === at); b.setAttribute('aria-checked', id === at); } text(hint, C.DIFFS[at].desc); }; draw_(); return { el: el('div', 'f wide', el('span', '', 'Difficulty'), row, hint), draw: draw_ }; };
  const begin = () => { if (G.deploying) return; alone(); G.deploy(null, null, seedA.take()); }, seedA = seedField(() => U.open('brief')), warnS = el('p', 'note2'), diffA = diffPick();
  const setup = { rail: true, el: sheet('setup', 'New game', el('div', 'co', diffA.el, el('div', 'f wide', el('span', '', 'World seed'), seedA.box, el('p', '', seedText)), warnS, button('Next', () => U.open('brief'), 'btn main'))),
    open() { diffA.draw(); const i = G.save.info?.(); text(warnS, i ? `Your run at assault ${N(i.wave) + 1} is kept under Saved runs.` : ''); show(warnS, i); setTimeout(() => seedA.f.focus({ preventScroll: true })); } };
  // The reason for all this. Enter goes straight through it.
  const goB = button('Deploy', begin, 'btn main'); goB.dataset.focus = '';
  const brief = { rail: true, el: sheet('brief', BRIEF.title, el('p', 'lead', BRIEF.lead), ...BRIEF.body.map(t => el('p', '', t)), el('p', 'note2', BRIEF.small), goB), open() { setTimeout(() => goB.focus({ preventScroll: true })); } };
  const worldLine = () => [U.survey.here(), `seed ${U.seed()}`].filter(Boolean).join(', ');
  const copySeed = c => { const b = button('Copy seed', async () => { const ok = await copy(U.seed()); text(b.firstChild, ok ? 'Seed copied' : `Seed: ${U.seed()}`); setTimeout(() => text(b.firstChild, 'Copy seed'), 2500); }, c); b.firstChild._t = 'Copy seed'; return b; };

  // ================================================================ pause
  const pState = el('p', 'where'), quit = twice('Quit to menu', () => G.state.phase === 'build' ? 'Save this run and quit?' : 'Quit? You will replay this assault', () => { if (G.state.phase === 'build') G.save.write(); U.closeAll(); G.toMenu(); }), restart = twice('Restart', 'Restart this world and lose the run?', () => { U.closeAll(); G.deploy(null, null, G.seed); });
  const leave = twice('Leave match', 'Leave the match?', () => { U.closeAll(); G.toMenu(); });
  const resume = button('Resume', U.close, 'item main'); resume.dataset.focus = '';
  const quickRow = el('div', 'worldrow quick', ...[['Research', 'research'], ['Backpack', 'fabricate'], ['Orders', 'orders'], ['Blueprints', 'plans'], ['Map', 'map']].map(([l, p]) => button(l, () => { U.close(); U.open(p); }, 'btn small')));
  const pWorld = el('span');
  const skip = button('Skip the tutorial', () => { G.objectives.skipAll?.(); show(skip, false); U.toast('Tutorial skipped', 'info'); }, 'item');
  const pauseEl = el('div', 'menu pause', el('div', 'col', MARK('small'), el('h2', '', 'Paused'), pState, el('div', 'worldrow', pWorld, copySeed('btn small')), quickRow, el('nav', 'rail', resume, skip, button('Settings', () => U.open('settings'), 'item'), button('Controls', () => U.open('controls'), 'item'), restart, quit, leave)));
  const pTitle = pauseEl.querySelector('h2'), pPlan = createPlan(G, 'tall'); pauseEl.append(el('aside', 'planbox', el('h3', '', 'How you win'), pPlan.el));
  const pause = { el: pauseEl, open() { pPlan.update(); const co = S(G.net.role, 'solo') !== 'solo', st = G.state; text(pTitle, co ? 'Match menu' : 'Paused'); const wl = worldLine(); text(pWorld, wl[0].toUpperCase() + wl.slice(1)); show(restart, !co); show(quit, !co); show(leave, co); show(skip, G.objectives.tutorial === true && G.auth && typeof G.objectives.skipAll === 'function'); text(resume.firstChild, co ? 'Back to the match' : 'Resume'); text(pState, `${st.phase === 'assault' ? `Assault ${st.wave}` : `Building for assault ${st.wave + 1}`}, ${num(st.score)} points, ${clock(st.time)} on site${co ? '. The match keeps running.' : ''}`); } };

  // ================================================================ settings
  const save = () => G.saveSettings();
  const row = (label, ctl, hint) => (ctl.querySelector('input') ?? ctl).setAttribute('aria-label', label) ?? el('div', 'set', el('div', 'sl', el('span', '', label), hint ? el('small', '', hint) : null), ctl);
  const syncs = [];
  const slider = (k, lo, hi, step, fmt, after) => { const r = el('input'), o = el('output'); Object.assign(r, { type: 'range', min: lo, max: hi, step }); const paint = () => { const v = N(set[k], lo); r.value = v; o.textContent = fmt(v); r.style.setProperty('--f', `${(v - lo) / (hi - lo) * 100}%`); }; r.addEventListener('input', () => { set[k] = +r.value; paint(); after?.(); }); r.addEventListener('change', save); syncs.push(paint); return el('div', 'range', r, o); };
  const choice = (k, opts, after) => { const n = el('div', 'seg'); n.setAttribute('role', 'radiogroup'); const bs = opts.map(([v, label]) => { const b = button(label, () => { set[k] = v; paint(); after?.(v); save(); }, 'opt'); b.setAttribute('role', 'radio'); b._val = v; n.append(b); return b; }); const paint = () => bs.forEach(b => { const on = (set[k] ?? opts[0][0]) === b._val; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); syncs.push(paint); return n; };
  const onoff = (k, dflt = false) => { const n = choice(k, [[true, 'On'], [false, 'Off']]); if (set[k] === undefined) set[k] = dflt; return n; };
  const pct = v => `${Math.round(v * 100)}%`, x = v => v.toFixed(2), vol = () => G.audio.setVolumes?.();
  if (set.dmgNumbers === undefined) set.dmgNumbers = false; if (set.holdAds === undefined) set.holdAds = true;
  const settingsEl = sheet('settings', 'Settings',
    el('div', 'cols', el('div', '', el('h3', '', 'Picture'), row('Quality', choice('quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], v => { set.qualitySet = true; G.post.setQuality(v); }), 'Lower it if the game stutters'), row('Field of view', slider('fov', 60, 110, 1, v => `${v}°`)), row('Camera shake', slider('shake', 0, 1.5, .05, pct)), row('Damage numbers', onoff('dmgNumbers')),
      el('h3', '', 'Sound'), row('Master', slider('master', 0, 1, .01, pct, vol)), row('Effects', slider('sfx', 0, 1, .01, pct, vol)), row('Music', slider('music', 0, 1, .01, pct, vol))),
    el('div', '', el('h3', '', 'Aim'), row('Sensitivity', slider('sens', .1, 3, .01, x)), row('Aiming sensitivity', slider('adsSens', .1, 2, .01, x), 'While looking down the sights'), row('Invert vertical look', onoff('invertY')), phone ? null : row('Aim button', choice('holdAds', [[true, 'Hold'], [false, 'Toggle']])))));
  if (phone) { // the choices that only make sense under thumbs come first
    for (const k in TOUCH_DEFAULTS) set[k] ??= TOUCH_DEFAULTS[k];
    settingsEl.querySelector('.cols').prepend(el('div', 'tset', el('h3', '', 'Touch controls'), row('Fire', choice('autofire', [[true, 'Automatic'], [false, 'By hand']]), 'Automatic shoots when your sights are on somebody'), row('Aim assist', choice('assist', [[0, 'Off'], [.35, 'Light'], [.65, 'Normal'], [1, 'Strong']])), row('Second fire button', onoff('leftFire'), 'On the left, for your other hand')),
      el('div', 'tset', el('h3', '', '\u00a0'), row('Aim by tilting', choice('gyro', [['off', 'Off'], ['aim', 'When aiming'], ['on', 'Always']], async v => { if (v === 'off') return; if (!await G.ui.touch?.askTilt()) { set.gyro = 'off'; save(); for (const f of syncs) f(); U.toast('This phone did not allow motion sensing.', 'warn'); } })), row('Tilt sensitivity', slider('gyroSens', .3, 2.5, .05, x)), row('Button size', choice('tb', [[.86, 'Small'], [1, 'Normal'], [1.16, 'Large']])), navigator.vibrate ? row('Vibration', onoff('haptic', true)) : null));
  }
  for (const k in PAD_DEFAULTS) set[k] ??= PAD_DEFAULTS[k];
  const padSet = el('div', 'pset', el('h3', '', 'Controller'), row('Stick sensitivity', slider('padSens', .3, 2.5, .05, x)), phone ? null : row('Aim assist', choice('assist', [[0, 'Off'], [.35, 'Light'], [.65, 'Normal'], [1, 'Strong']])), row('Vibration', onoff('padRumble', true), 'If the controller and browser can')); if (set.assist === undefined) set.assist = .65;
  settingsEl.querySelector('.cols').lastElementChild.prepend(padSet);
  const steam = createSteamSheet(G, U, { sheet, button, row, choice, slider, onoff, syncs, save }); padSet.append(el('div', 'set', el('div', 'sl', el('span', '', 'Steam Controller'), el('small', '', 'Trackpads, gyro, back buttons')), button('Set up', () => U.open('steam'), 'btn small')));
  // Voice: off until somebody turns it on. Teammates can be silenced one by one.
  const voice = G.voice, vMeter = el('i', 'fill'), vNote = el('p', 'vnote'), vPick = el('select', 'field pickin'), vMates = el('div', 'vmates'), micB = [['On', true], ['Off', false]].map(([l, on]) => { const b = button(l, async () => { await voice.setMic(on); paintVoice(true); }, 'opt'); b.setAttribute('role', 'radio'); return [b, on]; }), micSeg = el('div', 'seg', ...micB.map(q => q[0])); micSeg.setAttribute('role', 'radiogroup'); let matesSig = '';
  vPick.addEventListener('change', () => voice.setInput(vPick.value));
  async function paintVoice(list) {
    for (const [b, on] of micB) { const now = (voice.mic === 'on' || voice.mic === 'asking' || (!voice.on && !!set.voice)) === on; cls(b, 'on', now); b.setAttribute('aria-checked', now); }
    text(vNote, voice.fault || (voice.mic === 'asking' ? 'Your browser is asking for permission.' : '')); show(vNote, vNote._t); tr(vMeter, `scaleX(${Math.min(1, voice.level).toFixed(2)})`); cls(vMeter, 'live', voice.live);
    const ps = (G.net.peers ?? []).filter(p => p.id !== G.player.id), s = JSON.stringify(ps.map(p => [p.id, p.name, voice.isMuted(p.id)])); if (s !== matesSig) { matesSig = s; vMates.replaceChildren(...ps.map(p => el('div', 'set', el('div', 'sl', el('span', '', p.name)), button(voice.isMuted(p.id) ? 'Unmute' : 'Mute', () => { voice.mute(p.id, !voice.isMuted(p.id)); paintVoice(); }, 'btn small')))); }
    if (list) { const L = await voice.inputs(); vPick.replaceChildren(...[['', 'System default'], ...L.map(q => [q.deviceId, q.label])].map(([v, l]) => Object.assign(el('option', '', l), { value: v }))); vPick.value = L.some(q => q.deviceId === set.voiceIn) ? set.voiceIn : ''; vPick.disabled = !L.length; }
  }
  settingsEl.querySelector('.cols').lastElementChild.append(el('h3', '', 'Voice in co-op'), ...(voice.possible ? [row('Microphone', micSeg, 'Off until you turn it on'), vNote, row('Talk to people nearby', choice('voiceTalk', [['open', 'When I speak'], ['push', 'Hold U']])), row('Voice volume', slider('voiceVol', 0, 1, .01, pct)), row('Input', vPick), el('div', 'set', el('div', 'sl', el('span', '', 'Your level')), el('div', 'bar vmeter', vMeter)), vMates] : [el('p', '', 'This browser cannot use a microphone here.')]));
  let vTimer = 0; const settings = { el: settingsEl, rail: true, open() { for (const q of [...padSet.children].slice(1, -1)) q.hidden = !U.pad?.present && !U.steam.connected; for (const f of syncs) f(); if (!voice.possible) return; voice.test(true); paintVoice(true); clearInterval(vTimer); let was = voice.mic; vTimer = setInterval(() => { paintVoice(was !== voice.mic); was = voice.mic; }, 80); }, close() { clearInterval(vTimer); voice.test(false); save(); } };

  // ================================================================ saved runs
  const svList = el('div', 'saves'), svFile = Object.assign(el('input'), { type: 'file', accept: '.json,application/json', hidden: true }), svWhy = el('p', 'warn2'), ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const start = d => { if (!d) { text(svWhy, 'That save could not be read.'); return; } alone(); U.closeAll(); G.deploy(d); };
  svFile.addEventListener('change', async () => { const f = svFile.files?.[0]; svFile.value = ''; if (f) start(G.save.open(await f.text())); });
  const fillSaves = () => { const A = G.save.list(); svList.replaceChildren(...A.map(q => el('div', 'svrow', el('div', 'svt', el('b', '', `${q.k === 'now' ? 'Latest. ' : ''}Assault ${q.wave + 1}, ${q.orders} of ${C.ORDERS.length} orders${q.won ? ', won' : ''}`), el('span', '', `${ago(q.t)}, ${clock(q.time)} on site, ${C.DIFFS[q.diff]?.name ?? q.diff}`)), button('Load', async () => start(await G.save.get(q.k)), 'btn small'), button('Download', () => G.save.file(q.k), 'btn small ghost'), twice('Delete', 'Really delete', () => { G.save.remove(q.k); fillSaves(); }, 'btn small ghost')))); if (!A.length) svList.append(el('p', '', 'Nothing saved yet. The game saves by itself every couple of minutes, after every assault and after every order.')); };
  const saves = { rail: true, el: sheet('savesheet', 'Saved runs', el('p', 'sub', 'The game keeps the latest save, a few older ones, and the last save of every run you leave.'), svList, svWhy, svFile, el('div', 'line', button('Open a save file', () => svFile.click(), 'btn'))), open() { text(svWhy, ''); fillSaves(); } };

  // ================================================================ controls
  const group = (title, list) => el('div', 'kg', el('h3', '', title), ...list.map(([keys, what]) => el('div', 'kr', el('span', 'ks', ...keys.map(k => /^[a-z]/.test(k) ? el('i', '', k) : key(k))), el('span', '', what))));
  const tips = (title, ...L) => el('div', 'kg', el('h3', '', title), ...L.map(([a, b]) => el('p', 'tip', el('b', '', a), ` ${b}`)));
  const thumbs = () => el('div', 'cols', el('div', '', tips('Move', ['Left thumb', 'moves.'], ['Push up', 'to run. Push further and let go to keep running.'], ['Down arrow', 'crouches, or slides while you run.'], ['Up arrow', 'jumps, and climbs over walls.']),
    tips('Fight', ['Right thumb', 'looks. Quick swipes turn further.'], ['Put your sights on somebody', 'and the gun fires by itself. You can turn that off in Settings.'], ['Aim', 'stays on with a tap, or for as long as you hold it.'], ['Fire, aim and grenade', 'can be dragged to look at the same time.'], ['Tap your ammo', 'to reload. Tap a gun above it to switch.'])),
    el('div', '', tips('Build', ['Factory', 'is the view from above, and the easiest way to build.'], ['Pick something', 'from the bar, then tap to place it. Hold and slide to line it up first.'], ['Belts, walls and poles', 'are drawn with one finger.'], ['Two fingers', 'always move the view and zoom.'], ['Remove', 'takes down what you tap or sweep over.']),
    tips('Everything else', ['The button near the middle', 'does whatever is next to you: open, load, repair, drive.'], ['Tap the small map', 'for the big one.'], ['Tap the objective', 'to see how to do it.'])));
  const padTips = () => { const g = (title, ...L) => el('div', 'kg', el('h3', '', title), ...L.map(([b, w]) => el('div', 'kr', el('span', 'ks', ...b.split(' ').map(padMark)), el('span', '', w)))); return [
    g('Fight', ['ls', 'Move'], ['l3', 'Run'], ['rs', 'Look'], ['rt', 'Fire'], ['lt', 'Aim'], ['x', 'Reload. Hold to use, load or repair'], ['y', 'Next gun'], ['a', 'Jump, or climb a wall'], ['b', 'Crouch. Slide while running'], ['rb', 'Grenade. Hold to aim it'], ['r3', 'Melee'], ['left down right', 'Call in a strike'], ['view', 'Map'], ['viewhold', 'Start the assault early. In co-op, talk on the radio']),
    g('Factory view', ['up', 'In and out of it'], ['ls', 'Move. The middle of the screen is your hand'], ['rs', 'Zoom'], ['lbrb', 'Pick what to build'], ['leftright', 'Next group'], ['a', 'Place. Hold and move to draw. Empty hand: open'], ['rt', 'Turn'], ['x', 'Hold to remove'], ['y', 'Copy what you point at'], ['b', 'Put away, then back'], ['down', 'Research'], ['r3', 'Stock'], ['l3', 'Orders']),
    g('Drive', ['ls', 'Drive'], ['rs', 'Aim the gun'], ['rt', 'Main gun'], ['rb', 'Tank: roof gun'], ['lt', 'Zoom'], ['a', 'Brake'], ['x', 'Get out']), U.steam.connected ? g('Steam Controller', ['rpad', 'Look. Flick it and it rolls on. Rest some weight on it for fine aim'], ['gyro', 'Aim by moving the controller, while your hands are on the grips'], ['lpad', 'Wheel of your guns. Slide, then press'], ['l4 l5 r4 r5', 'Reload or use, last gun, jump, slide. Change them in Settings'], ['lt2', 'Hold your breath behind a scope'], ['rt', 'In a tank: half way the roof gun, all the way the main gun'], ['qam', 'Research'], ['grips', 'Put it down and the game pauses']) : null, g('Build on foot', ['lb', 'Tool out, or away'], ['rt', 'Place'], ['lt', 'Hold to remove'], ['leftright', 'Pick what to build'])]; };
  const padHelp = el('div', 'cols three padhelp'); padHelp.hidden = true;
  const controls = { rail: true, open() { const pad = G.input.device === 'pad'; padHelp.hidden = !pad; padHelp.nextElementSibling.hidden = pad; if (pad) padHelp.replaceChildren(...padTips().filter(Boolean)); }, el: sheet('controls', 'Controls', padHelp, phone ? thumbs() : el('div', 'cols three',
    group('Move', [[['KeyW', 'KeyA', 'KeyS', 'KeyD'], 'Move'], [['ShiftLeft'], 'Sprint. Tap twice for a tactical sprint'], [['Space'], 'Jump, or vault a wall'], [['KeyC'], 'Crouch. Slide while sprinting, press again to cancel']]),
    group('Fight', [[['LMB'], 'Fire'], [['RMB'], 'Aim'], [['KeyR'], 'Reload'], [['Digit1', 'to', 'Digit6'], 'Pick a weapon. Again for the other one on that key'], [['KeyQ'], 'Last weapon'], [['KeyG'], 'Grenade'], [['KeyF'], 'Melee'], [['KeyJ'], 'Goggles, at night'], [['KeyZ', 'KeyX', 'KeyV'], 'Killstreaks']]),
    group('Drive', [[['KeyE'], 'Get in or out'], [['KeyW', 'KeyA', 'KeyS', 'KeyD'], 'Drive. Shift for full speed, Space to brake'], [['LMB'], 'Main gun'], [['KeyF'], 'Tank: roof gun'], [['RMB'], 'Zoom down the gun']]),
    group('Fly', [[['Space'], 'Climb'], [['KeyC'], 'Come down'], [['KeyW', 'KeyA', 'KeyS', 'KeyD'], 'Move. The nose follows the mouse'], [['ShiftLeft'], 'Full speed'], [['LMB'], 'Nose gun'], [['KeyG'], 'Rockets, once you have pods'], [['KeyF'], 'Pick up a crate, or put it down']]),
    group('Build', [[['KeyB'], 'Build mode'], [['Digit1', 'to', 'Digit0'], 'Pick a building'], [['LMB'], 'Place. Drag for lines'], [['RMB'], 'Put away. Hold to remove'], [['KeyR'], 'Turn'], [['KeyQ'], 'Pick what you aim at'], [['Ctrl', 'KeyC'], 'Copy an area. Ctrl X cuts it'], [['Ctrl', 'KeyV'], 'Paste it. R turns, F mirrors'], [['KeyL'], 'Blueprints'], [['KeyE'], 'Use, pick a recipe. Hold to repair'], [['KeyH'], 'Rebuild everything you lost']]),
    group('Railway', [[['LMB'], 'Track: click the start, then each point along the way'], [['RMB'], 'Stop laying. Hold on a line to take it up'], [['KeyE'], 'Climb on a slow train, or set up a station'], [['Space'], 'Jump off']]),
    group('Run the site', [[['Tab'], 'Overhead view'], [['KeyM'], 'Map, waypoint and artillery'], [['KeyT'], 'Research'], [['KeyI'], 'Backpack: things, crafting, guns'], [['KeyP'], 'Production: what is made, used and missing'], [['KeyO'], 'Export orders'], [['KeyN'], 'Start the next assault early'], [['MMB'], 'Ping a spot in co-op'], [['KeyY'], 'Hold to talk on the radio'], [['KeyU'], 'Mute, or hold to talk nearby'], [['Escape'], 'Pause, or close a panel']]))) };

  // ================================================================ putting it on a home screen
  const install = { rail: true, el: sheet('installsheet', 'Install the app', el('p', 'sub', 'Overburden becomes an app with its own icon. It fills the whole screen and starts without a connection.'), el('ol', 'steps', el('li', '', el('b', '', 'Tap Share'), ' in Safari. It is the square with an arrow pointing up. In a newer Safari it is behind the three dots.'), el('li', '', el('b', '', 'Tap Add to Home Screen.'), ' You may have to scroll down.'), el('li', '', el('b', '', 'Tap Add.'), ' Then open Overburden from your home screen.')), el('p', 'sub', 'The app keeps its own saves. To bring a run along, download it under Saved runs and open the file in the app.')) };

  // ================================================================ keeping the lights on. The links and the sponsors come from data/ads.json (billboards.js)
  const link = (label, href, c) => { const n = el('a', c, el('span', 'l', label)); n.href = href; if (/^https:/.test(href)) { n.target = '_blank'; n.rel = 'noopener noreferrer'; } return n; };
  const supBody = el('div', 'co'), support = { rail: true, el: sheet('support', 'Support the game', supBody), open() {
    const I = G.billboards?.info ?? {}, S2 = G.billboards?.sponsors?.() ?? [], names = new Map(S2.map(s => [s.name, s])), kids = [];
    if (I.support?.url) kids.push(el('p', '', 'Overburden is free, and all of it is included. If you like it, you can chip in to pay for more of it.'), link(I.support.name ? `Support it on ${I.support.name}` : 'Chip in', I.support.url, 'btn main'));
    if (I.contact) kids.push(el('div', '', el('h3', '', 'Buy ad space'), el('p', '', 'Put your business on a billboard in Tarvania. They stand along every road, and the biggest ones look down on the player’s own base. Paid signs always say that they are ads.')), link('Ask about ad space', I.contact, 'btn'));
    if (names.size) kids.push(el('div', '', el('h3', '', 'On the billboards now'), el('p', 'sponsors', ...[...names.values()].map(s => s.link ? link(s.name, s.link, 'splink') : el('span', 'splink', s.name)))));
    supBody.replaceChildren(...kids); setTimeout(() => supBody.querySelector('a')?.focus({ preventScroll: true }));
  } };
  const supShow = () => { const I = G.billboards?.info ?? {}, on = !!(I.support?.url || I.contact); show(supItem, on); show(vSup, !!I.support?.url); }; G.bus.on('ads:info', supShow);

  // ================================================================ co-op
  const net = G.net, name = el('input', 'field'), code = el('input', 'field code'), coBody = el('div', 'co'); let sig = '', copied = 0, busyT = 0;
  Object.assign(name, { type: 'text', maxLength: 16, placeholder: 'Your name', autocomplete: 'off', spellcheck: false }); Object.assign(code, { type: 'text', maxLength: 5, placeholder: 'Code', autocomplete: 'off', spellcheck: false, autocapitalize: 'characters' });
  name.setAttribute('aria-label', 'Callsign'); code.setAttribute('aria-label', 'Match code'); name.value = S(set.name);
  const callsign = () => { const n = name.value.trim().slice(0, 16) || 'Asset 11'; if (name.value.trim()) set.name = n; save(); G.player.name = n; return n; };
  const host = async () => { try { await net.host(callsign()); } catch (e) { fault = S(e?.message, 'The room could not be opened.'); } draw(); }, join = async () => { const c = code.value.trim().toUpperCase(); if (c.length < 5) { fault = 'Match codes have five letters.'; draw(); code.focus(); return; } try { await net.join(c, callsign()); } catch (e) { fault = S(e?.message, `No answer from ${c}.`); } draw(); };
  let fault = ''; code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); cls(joinB, 'main', code.value.length === 5); }); code.addEventListener('go', join); name.addEventListener('go', () => (code.value ? join() : host())); name.addEventListener('change', callsign);
  const hostB = button('Host a match', host, 'btn main'), joinB = button('Join', join, 'btn');
  const status = () => S(net.status, 'off'), peers = () => Array.isArray(net.peers) ? net.peers : [];
  const startMatch = () => { if (!G.deploying) net.start(null, seedB.take()); }, seedB = seedField(startMatch), diffB = diffPick();
  // Everybody in the lobby hears everybody. The game itself decides who hears you after that.
  const voiceRow = () => {
    if (!G.voice.possible || !net.voiceLine()) return null; const V = G.voice, m = V.mic, b = button(m === 'on' ? 'Turn microphone off' : m === 'asking' ? 'Asking your browser' : 'Turn microphone on', async () => { const p = V.setMic(m !== 'on'); draw(); await p; draw(); }, 'btn');
    return el('div', 'voicerow', svg(glyph(m === 'on' ? 'mic' : 'micoff')), el('p', '', V.fault || (m === 'on' ? 'You can talk now. In the match, voices fade with distance, and the radio (hold Y) works where your towers reach.' : 'Talk to people near you, and by radio wherever your towers reach.')), b); };
  const views = {
    none: () => { const site = S(net.siteUrl), link = el('a', 'btn main', el('span', 'l', 'Open the full site')); link.dataset.focus = ''; if (site) Object.assign(link, { href: site, target: '_blank', rel: 'noopener' }); return [el('p', 'big', 'Co-op runs on the full site.'), el('p', '', 'This page is a preview and is not allowed to connect to other players. Everything else works here, including your saved run.'), site ? link : null]; },
    off: () => [fault ? el('p', 'fault', svg(glyph('warn')), el('span', '', fault)) : null, el('label', 'f', el('span', '', 'Callsign'), name),
      el('div', 'two', el('div', '', el('h3', '', 'Host'), el('p', '', 'You get a code to share. Your computer runs the match, so keep this tab open.'), hostB), el('div', '', el('h3', '', 'Join'), el('p', '', 'Enter the code your host gave you.'), el('div', 'line', code, joinB)))],
    connecting: () => [el('p', 'big', code.value ? `Connecting to ${code.value}` : 'Opening a room'), el('div', 'bar wait', el('i')), el('p', 'late'), button('Cancel', () => { net.leave(); draw(); }, 'btn')],
    lobby: () => {
      const me = peers().find(p => p.id === G.player.id) ?? peers().find(p => p.host === (net.role === 'host')), hosting = net.role === 'host', rows = [];
      for (let i = 0; i < 4; i++) { const p = peers()[i]; rows.push(p ? el('div', 'pr', Object.assign(el('i', 'chip'), { style: `background:${p.color}` }), el('b', '', p.name), el('span', 'role', p.host ? 'Host' : p.ready === false ? 'Not ready' : 'Ready'), el('span', 'ping', p.host && hosting ? '' : typeof p.ping === 'number' ? `${Math.round(p.ping)} ms` : '')) : el('div', 'pr open', el('i', 'chip'), el('span', '', 'Open slot'))); }
      const link = S(typeof net.inviteUrl === 'function' ? net.inviteUrl() : ''), url = Object.assign(el('input', 'field url'), { type: 'text', readOnly: true, value: link }); url.setAttribute('aria-label', 'Invite link');
      const cp = button(copied > 0 ? 'Link copied' : 'Copy invite link', async () => { if (await copy(link)) { copied = 2.5; draw(); } else { url.hidden = false; url.focus(); url.select(); U.toast('Press Ctrl+C to copy the link', 'info'); } }, 'btn'); url.hidden = true;
      const wait = peers().filter(p => p.ready === false && !p.host).length, saved = G.save.info?.(), go = button('Start a new run', startMatch, 'btn main'), more = saved ? button(`Continue at assault ${N(saved.wave) + 1}`, () => net.start(G.save.read()), 'btn') : null; go.dataset.focus = '';
      return [el('div', 'room', el('div', '', el('span', 'cap', 'Match code'), el('b', 'roomcode', S(net.code, '----'))), el('div', 'share', cp, url)), el('div', 'squadlist', ...rows), voiceRow(), hosting ? diffB.el : null, hosting ? el('div', 'f wide', el('span', '', 'World seed'), seedB.box) : null,
        el('div', 'line end', hosting ? go : typeof net.setReady === 'function' ? button(me?.ready ? 'Not ready' : 'Ready', () => { net.setReady(!me?.ready); draw(); }, 'btn main') : null, hosting ? more : el('p', 'waitp', 'Waiting for the host to start.'), button('Leave', () => { net.leave(); draw(); }, 'btn quiet'), hosting && wait ? el('p', 'waitp', `${plural(wait, 'player')} not ready yet. You can start anyway.`) : null)];
    },
  };
  function draw() {
    const st = net.available === false ? 'none' : status() === 'error' ? 'off' : views[status()] ? status() : status() === 'playing' ? 'lobby' : 'off'; if (status() === 'error') fault = S(net.error, 'The connection failed. Check the code and try again.');
    if (st === 'connecting') { if (coBody.dataset.st !== st) busyT = 0; fault = ''; } if (st === 'lobby') fault = '';
    const next = st + fault + (st === 'lobby' ? JSON.stringify([G.voice.mic, G.voice.fault, net.code, net.role, copied > 0, peers().map(p => [p.id, p.name, p.color, p.ready, Math.round(N(p.ping) / 5)])]) : ''); if (next === sig) return; const had = coBody.contains(document.activeElement) ? document.activeElement : null; sig = next; coBody.dataset.st = st;
    coBody.replaceChildren(...views[st]().filter(Boolean)); if (had && !had.isConnected) (coBody.querySelector('[data-focus]') ?? coBody.querySelector('button'))?.focus(); else had?.focus();
  }
  const coop = { rail: true, el: sheet('coop', 'Co-op', coBody),
    open() { const m = /^#join-([a-z]+)/i.exec(location.hash); if (m && !code.value) code.value = m[1].toUpperCase().slice(0, 5); cls(joinB, 'main', code.value.length === 5); cls(hostB, 'main', !code.value); sig = ''; draw(); setTimeout(() => (coBody.querySelector('a[data-focus]') ?? (name.value ? code.value ? joinB : hostB : name)).focus({ preventScroll: true })); },
    update(dt) { if (copied > 0) copied -= dt; busyT += dt; const l = coBody.querySelector('.late'); if (l && busyT > 8) text(l, 'Still trying. The host needs to have the game open.'); draw(); } };
  G.bus.on('net:state', () => { if (U.top === coop) draw(); });
  if (S(set.name)) G.player.name = set.name;

  // ================================================================ end of a run
  const oScore = el('b', 'big'), oBest = el('span', 'bestline'), oStats = el('dl', 'stats'), oTitle = el('h2'), oPress = el('p', 'press'), again = button('Start over', () => { U.closeAll(); G.net.role === 'host' ? G.net.start(null, G.seed) : G.deploy(null, null, G.seed); }, 'btn'), diffC = diffPick(), retry = button('Go back', () => { const d = G.save.read(); if (!d) return; d.state.diff = G.settings.diff ?? d.state.diff; U.closeAll(); G.net.role === 'host' ? G.net.start(d) : G.deploy(d); }, 'btn main'); retry.dataset.focus = '';
  const other = button('New world', () => { const seed = U.typeSeed(roll()); U.closeAll(); G.net.role === 'host' ? G.net.start(null, seed) : G.deploy(null, null, seed); }, 'btn'), overSeed = copySeed('btn quiet');
  const toMenu = button('Main menu', () => { U.closeAll(); G.toMenu(); }, 'btn');
  const over = { locked: true, el: el('section', 'over', el('div', 'plate2', oTitle, oPress, el('div', 'sc', oScore, oBest), oStats, diffC.el, el('div', 'line', retry, again, other, toMenu, overSeed))),
    open() {
      const s = G.state, held = Math.max(0, s.phase === 'assault' ? s.wave - 1 : s.wave), mine = N(s.myKills), rank = N(s.rank, 1), next = C.RANKS[rank], co = S(G.net.role, 'solo') !== 'solo';
      text(oTitle, held === 0 ? 'The embassy has fallen' : `You held ${plural(held, 'assault')}`); text(oScore, num(s.score)); const nb = s.score > 0 && s.score >= N(s.best); text(oBest, nb ? 'New best score' : `Best ${num(N(s.best))}`); cls(oBest, 'new', nb); text(oPress, G.story?.press ? `Our press office: ${G.story.press()}` : '');
      const st = [['Time on site', clock(s.time)], ['Hostiles you stopped', num(mine)], ['Stopped by turrets', num(Math.max(0, N(s.kills) - mine))], ['Headshots', num(N(s.weakKills))], ['Camps cleared', num(N(s.camps))], ...(G.story?.regime?.n > 1 ? [['Governments overthrown', num(G.story.regime.n - 1)]] : []), ['Research finished', `${G.research.done?.size ?? 0} of ${Object.keys(C.TECH).length}`], ['World', worldLine().replace(/^./, c => c.toUpperCase())], ['Rank', next ? `${num(rank)}, with ${num(next - s.score)} points to go` : `${rank}, the highest`]];
      oStats.replaceChildren(...st.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v)))); const lead = !co || G.net.role === 'host', back_ = lead ? G.save.info?.() : null; show(retry, back_); show(diffC.el, back_); if (back_) { text(retry.firstChild, `Go back to before assault ${N(back_.wave) + 1}`); G.settings.diff = s.diff; diffC.draw(); } cls(again, 'main', !back_); show(again, lead); show(other, !co || G.net.role === 'host');
    } };

  // ================================================================ he has resigned
  const vTitle = el('h2'), vPress = el('p', 'press'), vGrade = el('p', 'grade'), vScore = el('b', 'big'), vBest = el('span', 'bestline'), vStats = el('dl', 'stats'), stay = button('Stay on', () => { U.closeAll(); G.stayOn(); }, 'btn main'), vNext = el('p', 'note2'); stay.dataset.focus = '';
  const fresh2 = button('New operation', () => { const seed = U.typeSeed(roll()); U.closeAll(); G.director.orbit(null); G.net.role === 'host' ? G.net.start(null, seed) : G.deploy(null, null, seed); }, 'btn'), vMenu = button('Main menu', () => { U.closeAll(); G.toMenu(); }, 'btn'), vSup = button('Support the game', () => window.open(G.billboards.info.support.url, '_blank', 'noopener'), 'btn'); vSup.hidden = true;
  const grade = r => r.deaths === 0 ? 'Unsettlingly good' : r.time < 3000 && r.deaths <= 5 ? 'Exceeds expectations' : r.time < 5400 ? 'Meets expectations' : 'Got there in the end';
  const victory = { locked: true, el: el('section', 'over victory', el('div', 'plate2', vTitle, vPress, el('div', 'sc', vScore, vBest), vGrade, vStats, el('div', 'line', stay, fresh2, vMenu, vSup), vNext)), open() {
    const s = G.state, r = s.result ?? {}, g = r.regime ?? {}, next = G.story.regime; text(vTitle, `${g.short ?? 'He'} has resigned`); text(vPress, `The palace: ${LETTER[(N(g.n, 1) - 1) % LETTER.length]}`); text(vScore, num(s.score)); const nb = s.score >= N(s.best); text(vBest, nb ? 'New best score' : `Best ${num(N(s.best))}`); cls(vBest, 'new', nb); text(vGrade, `Performance review: ${grade(r)}`);
    vStats.replaceChildren(...[['Time to overthrow', clock(r.time)], ['Assaults held', num(r.wave)], ['On the air', clock(r.aired)], ['Camps cleared', num(r.camps)], ['Hostiles stopped', num(r.kills)], ['Times shot dead', num(r.deaths)], ['Research finished', `${r.tech} of ${Object.keys(C.TECH).length}`], ['Governments overthrown', num(N(s.won, 1))], ['World', worldLine().replace(/^./, c => c.toUpperCase())]].map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
    text(vNext, `Stay on and you keep everything, and ${next.name} takes over with a better army. This run is saved either way.`); show(fresh2, S(G.net.role, 'solo') !== 'client');
  } };

  return { menu, panels: { setup, brief, pause, settings, controls, coop, saves, install, support, steam, over, victory } };
}
