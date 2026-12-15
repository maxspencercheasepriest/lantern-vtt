// Tokens from the token designer: a round picture with a rim, made in the browser (tokendesigner.js) and uploaded
// as a PNG. The design is kept too, so a token can be opened and changed again. Pure, shared by the server and
// the browser (and Lantern Plus, which keeps your tokens with your login).
import { FINISHES } from './dicestyle.js';

export const TRIMS = { none: 'Nothing', double: 'Double line', studs: 'Studs', ticks: 'Notches' };
// genre frames drawn over the rim (our own designs, drawn in code by tokendesigner.js)
export const FRAMES = {
  ring: { name: 'Plain ring' },
  neon: { name: 'Neon circuit', genre: 'cyberpunk' },
  gilded: { name: 'Gilded leaves', genre: 'fantasy' },
  eldritch: { name: 'Eldritch sigils', genre: 'cosmic' },
  brass: { name: 'Tooled brass', genre: 'weirdwest' },
};
// how the name is shown
export const BANNERS = { plate: 'Plate', ribbon: 'Ribbon', tag: 'Data tag', scroll: 'Torn paper', board: 'Wooden board' };
export const PIP_SPOTS = { tr: 'Top right', tl: 'Top left', br: 'Bottom right', bl: 'Bottom left' };
// one click for a whole look: frame, rim, colours and banner that go together
export const TOKEN_THEMES = {
  cyberpunk: { name: 'Cyberpunk', frame: 'neon', rim: 'matte', c1: '#1de9f6', c2: '#ff2bd6', bg: '#0c0f1e', trim: 'none', banner: 'tag', plateColor: '#0b0d18', plateInk: '#1de9f6', glow: '#4a1670', width: 0.11 },
  fantasy: { name: 'Fantasy', frame: 'gilded', rim: 'metal', c1: '#d4a843', c2: '#5e3d12', bg: '#2b2418', trim: 'double', banner: 'ribbon', plateColor: '#7a1f1f', plateInk: '#f6e7c1', glow: null, width: 0.13 },
  cosmic: { name: 'Cosmic horror', frame: 'eldritch', rim: 'matte', c1: '#3f6b55', c2: '#b8d98a', bg: '#10161a', trim: 'none', banner: 'scroll', plateColor: '#d9ceb0', plateInk: '#2a2a22', glow: '#24503c', width: 0.13 },
  weirdwest: { name: 'Weird west', frame: 'brass', rim: 'metal', c1: '#b5823c', c2: '#4a2c14', bg: '#3a2a1c', trim: 'studs', banner: 'board', plateColor: '#6b4424', plateInk: '#f3e3c3', glow: null, width: 0.14 },
};
export const MAX_TOKENS = 40;
const HEX = /^#[0-9a-f]{6}$/i;
const PIC = /^\/uploads\/[a-f0-9]{16,40}\.(png|jpe?g|webp|gif)$/;
const ART = /^\/token-art\/[a-f0-9]{16,40}\.(png|jpe?g|webp|gif)$/; // the server's token art library
const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
const hex = (v, d) => (HEX.test(v) ? v.toLowerCase() : d);

export const DEFAULT_TOKEN = {
  photo: null, zoom: 1, ox: 0, oy: 0, bg: '#2a2a33',
  rim: 'metal', c1: '#c9a24a', c2: '#6b4d17', width: 0.12, trim: 'double',
  glow: null, plate: '', plateColor: '#17151c', plateInk: '#f2e6c8',
  frame: 'ring', banner: 'plate', pip: null, pipText: '', pipAt: 'tr', size: 1,
};

/** A design from anywhere, made safe. */
export function cleanTokenDesign(d) {
  const x = d && typeof d === 'object' ? d : {};
  return {
    photo: typeof x.photo === 'string' && (PIC.test(x.photo) || ART.test(x.photo)) ? x.photo : null,
    zoom: num(x.zoom, 1, 0.3, 5),
    ox: num(x.ox, 0, -1.5, 1.5),
    oy: num(x.oy, 0, -1.5, 1.5),
    bg: hex(x.bg, DEFAULT_TOKEN.bg),
    rim: Object.hasOwn(FINISHES, x.rim) ? x.rim : 'metal',
    c1: hex(x.c1, DEFAULT_TOKEN.c1),
    c2: hex(x.c2, DEFAULT_TOKEN.c2),
    width: num(x.width, 0.12, 0.04, 0.24),
    trim: Object.hasOwn(TRIMS, x.trim) ? x.trim : DEFAULT_TOKEN.trim,
    glow: HEX.test(x.glow) ? x.glow.toLowerCase() : null,
    plate: text(x.plate, 24),
    plateColor: hex(x.plateColor, DEFAULT_TOKEN.plateColor),
    plateInk: hex(x.plateInk, DEFAULT_TOKEN.plateInk),
    frame: Object.hasOwn(FRAMES, x.frame) ? x.frame : 'ring',
    banner: Object.hasOwn(BANNERS, x.banner) ? x.banner : 'plate',
    pip: HEX.test(x.pip) ? x.pip.toLowerCase() : null,
    pipText: text(x.pipText, 2),
    pipAt: Object.hasOwn(PIP_SPOTS, x.pipAt) ? x.pipAt : 'tr',
    size: [1, 2, 3].includes(Number(x.size)) ? Number(x.size) : 1,
    ...(x.made === true ? { made: true } : {}), // built from parts (tokenparts-ui.js): the saved picture is the whole token
  };
}

/** Your tokens ([{ id, name, image, design }], up to 40), made safe. */
export function cleanTokenLib(list) {
  if (!Array.isArray(list)) return [];
  const out = [], seen = new Set();
  for (const t of list) {
    const id = /^[a-z0-9]{4,20}$/.test(t?.id) ? t.id : null;
    const image = typeof t?.image === 'string' && PIC.test(t.image) ? t.image : null;
    if (!id || !image || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: text(t.name, 40) || 'Token', image, design: cleanTokenDesign(t.design) });
    if (out.length >= MAX_TOKENS) break;
  }
  return out;
}

/** The materials a design uses (to check they're unlocked). */
export const tokenMaterials = (d) => (FINISHES[d?.rim]?.material ? [d.rim] : []);
