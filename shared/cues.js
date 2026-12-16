// GM cues: a key combo (from the keyboard, a macro pad or a stream controller set to send keys) that runs a few
// actions at once: pick and play music, switch ambience, fire a sound effect, set the room's lights and the
// players' screens to a colour and effect. Pure, so the server, the browser and the tests share it.
//
//   cue:    { id, name, keys: 'Ctrl+Alt+Digit1' | '', actions: [action, …] }
//   action: { type, … } — see ACTIONS below
//   look:   { color '#rrggbb', bri 0–100, fx (FX key), fade seconds 0–10, screen true/false }

export const MAX_CUES = 60;
export const MAX_ACTIONS = 8;

export const ACTIONS = {
  'music.play': { label: 'Play a music track', group: 'Music', track: 'music' },
  'music.toggle': { label: 'Play / pause music', group: 'Music' },
  'music.next': { label: 'Next track', group: 'Music' },
  'music.prev': { label: 'Previous track', group: 'Music' },
  'music.stop': { label: 'Stop music', group: 'Music' },
  'music.louder': { label: 'Music louder', group: 'Music' },
  'music.quieter': { label: 'Music quieter', group: 'Music' },
  'ambience.on': { label: 'Ambience on', group: 'Ambience', track: 'ambience' },
  'ambience.off': { label: 'Ambience off', group: 'Ambience', track: 'ambience' },
  'ambience.toggle': { label: 'Ambience on / off', group: 'Ambience', track: 'ambience' },
  'ambience.clear': { label: 'All ambience off', group: 'Ambience' },
  'effect.play': { label: 'Play a sound effect', group: 'Effects', track: 'effect' },
  'audio.stop': { label: 'Stop all audio', group: 'Effects' },
  'lights.look': { label: 'Set the lights', group: 'Lights', look: true },
  'lights.flash': { label: 'Flash (lightning, a gunshot…)', group: 'Lights', flash: true },
  'lights.off': { label: 'Lights off', group: 'Lights' },
  'lights.clear': { label: 'Clear the screen glow', group: 'Lights' },
  'connect.send': { label: 'Send a Connect request (Home Assistant, a web address)', group: 'Connect', request: true },
};

// effects on top of a colour; the server runs them on the bulbs, the browser draws them on screens
export const FX = {
  none: 'Steady',
  flicker: 'Candle / firelight',
  pulse: 'Slow pulse',
  storm: 'Storm (random lightning)',
  alarm: 'Alarm (on and off)',
  loop: 'Colour loop',
};

// ready-made looks for the picker (the GM can change any part)
export const LOOKS = [
  { name: 'Candlelight', color: '#ff9a3c', bri: 45, fx: 'flicker' },
  { name: 'Tavern', color: '#ffb347', bri: 70, fx: 'flicker' },
  { name: 'Daylight', color: '#fff4e0', bri: 100, fx: 'none' },
  { name: 'Night', color: '#2a3d7a', bri: 25, fx: 'none' },
  { name: 'Crypt', color: '#3fa86b', bri: 20, fx: 'pulse' },
  { name: 'Dreamlands', color: '#7a5cff', bri: 50, fx: 'pulse' },
  { name: 'Combat', color: '#d81e1e', bri: 85, fx: 'none' },
  { name: 'Alarm', color: '#ff1010', bri: 100, fx: 'alarm' },
  { name: 'Storm', color: '#3b4f6b', bri: 30, fx: 'storm' },
  { name: 'Neon', color: '#ff2bd6', bri: 80, fx: 'loop' },
];

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const MOD_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;

/** The combo for a keydown event, e.g. 'Ctrl+Alt+Digit1', or '' for a modifier on its own. Uses the key's place
 *  on the keyboard (`code`), so Shift doesn't change it and other keyboard layouts still match. */
export function comboOf(e) {
  const code = String(e?.code || '');
  if (!code || MOD_CODES.test(code) || code === 'Unidentified') return '';
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta'].filter(Boolean);
  return [...mods, code].join('+');
}

/** A tidy, valid combo or ''. */
export function cleanCombo(s) {
  const parts = String(s || '').split('+').map((x) => x.trim()).filter(Boolean);
  const code = parts.pop();
  if (!code || !/^[A-Za-z][A-Za-z0-9]{0,24}$/.test(code) || MOD_CODES.test(code)) return '';
  const mods = MODS.filter((m) => parts.includes(m));
  return [...mods, code].join('+');
}

/** How to show a combo: 'Ctrl + Alt + 1'. `mac` shows ⌘ for Meta and ⌥ for Alt. */
export function comboLabel(combo, { mac = false } = {}) {
  if (!combo) return '';
  return combo.split('+').map((p) => {
    if (p === 'Meta') return mac ? '⌘' : 'Win';
    if (p === 'Alt') return mac ? '⌥' : 'Alt';
    if (p === 'Ctrl') return 'Ctrl';
    if (p === 'Shift') return 'Shift';
    let m;
    if ((m = /^Key([A-Z])$/.exec(p))) return m[1];
    if ((m = /^Digit(\d)$/.exec(p))) return m[1];
    if ((m = /^Numpad(.+)$/.exec(p))) return `Num ${{ Add: '+', Subtract: '−', Multiply: '×', Divide: '÷', Decimal: '.', Enter: 'Enter' }[m[1]] || m[1]}`;
    if ((m = /^Arrow(.+)$/.exec(p))) return { Up: '↑', Down: '↓', Left: '←', Right: '→' }[m[1]] || p;
    return { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/' }[p] || p;
  }).join(' + ');
}

/** F13–F24 never type anything, and a combo with Ctrl, Alt or ⌘ is a command, so those may run even while the
 *  GM is typing in a box (a macro pad press shouldn't need a click on the map first). */
export const worksWhileTyping = (combo) => /(^|\+)(Ctrl|Alt|Meta)\+/.test(combo) || /(^|\+)F(1[3-9]|2[0-4])$/.test(combo);

// single keys Lantern already uses on the map (map.js), shown as a warning when recording
const MAP_KEYS = { KeyV: 'Select', KeyM: 'Measure', KeyP: 'Ping', KeyD: 'Draw', KeyW: 'Walls', KeyR: 'Reveal', KeyH: 'Hide', Space: 'Pan', Escape: 'Cancel', Delete: 'Delete token', Backspace: 'Delete token' };
/** What a combo would take over, or '' — plain map keys, and the video call's Ctrl/⌘ + D and E. */
export function clashOf(combo) {
  if (MAP_KEYS[combo]) return `the map's ${MAP_KEYS[combo]} key`;
  if (/^(Ctrl|Meta)\+Key[DE]$/.test(combo)) return 'the video call’s mute shortcut';
  if (/^(Ctrl|Meta)\+Key[CVXZAFRWTPS]$/.test(combo)) return 'a browser shortcut (copy, paste, reload…)';
  return '';
}

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const okHex = (c, d = '#ffffff') => (/^#[0-9a-f]{6}$/i.test(String(c)) ? String(c).toLowerCase() : d);
const text = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export function cleanLook(l = {}) {
  return {
    color: okHex(l.color, '#ffb347'),
    bri: Math.round(clamp(l.bri, 0, 100, 70)),
    fx: FX[l.fx] ? l.fx : 'none',
    fade: Math.round(clamp(l.fade, 0, 10, 1) * 10) / 10,
    screen: l.screen !== false,
  };
}

export function cleanAction(a = {}) {
  const def = ACTIONS[a.type];
  if (!def) return null;
  const out = { type: a.type };
  if (def.track) out.track = text(a.track, 32);
  if (def.request) out.request = text(a.request, 40);
  if (def.look) Object.assign(out, cleanLook(a));
  if (def.flash) { out.color = okHex(a.color, '#ffffff'); out.screen = a.screen !== false; }
  return out;
}

export function cleanCue(c = {}, uid = () => Math.random().toString(36).slice(2, 10)) {
  const actions = (Array.isArray(c.actions) ? c.actions : []).map(cleanAction).filter(Boolean).slice(0, MAX_ACTIONS);
  return {
    id: /^[a-z0-9]{4,32}$/i.test(String(c.id || '')) ? String(c.id) : uid(),
    name: text(c.name, 60) || 'Cue',
    keys: cleanCombo(c.keys),
    actions,
  };
}

/** A list of cues; a combo used twice keeps only its first cue (so a key never does two things). */
export function cleanCues(list, uid) {
  const seen = new Set();
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const cue = cleanCue(c, uid);
    if (cue.keys && seen.has(cue.keys)) cue.keys = '';
    if (cue.keys) seen.add(cue.keys);
    out.push(cue);
    if (out.length >= MAX_CUES) break;
  }
  return out;
}

/** '#rrggbb' → Hue's CIE xy (wide-gamut D65 conversion, as Philips documents it). */
export function hexToXy(hex) {
  const h = okHex(hex);
  const ch = (i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  };
  const r = ch(1), g = ch(3), b = ch(5);
  const X = r * 0.664511 + g * 0.154324 + b * 0.162028;
  const Y = r * 0.283881 + g * 0.668433 + b * 0.047685;
  const Z = r * 0.000088 + g * 0.07231 + b * 0.986039;
  const sum = X + Y + Z;
  if (!sum) return [0.3227, 0.329]; // black: Hue's white point (brightness 0 turns the bulb off anyway)
  return [Math.round((X / sum) * 10000) / 10000, Math.round((Y / sum) * 10000) / 10000];
}

/** Lantern's 0–100 brightness → Hue's 1–254 (0 = off). */
export const hueBri = (bri) => (bri <= 0 ? 0 : Math.max(1, Math.min(254, Math.round((bri / 100) * 254))));
