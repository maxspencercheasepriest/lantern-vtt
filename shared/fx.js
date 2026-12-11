// Map effects: ones that stay on a scene (fire, water, smoke, a magic circle) and one-off bursts (explosion,
// spell, splash). All drawn by Lantern in code (public/js/fx.js), so there's no art to license.
// A placed effect: { id, kind, x, y, r (radius in squares), color, layer ('gm' = only the GM sees it) }.

export const PLACED = {
  fire: { name: 'Fire', icon: '🔥', r: 1, color: '#ff8a1f' },
  water: { name: 'Water', icon: '💧', r: 2, color: '#2f7fd8' },
  smoke: { name: 'Smoke', icon: '💨', r: 1.5, color: '#9a9aa2' },
  magic: { name: 'Magic circle', icon: '✨', r: 1.5, color: '#9b6bff' },
};
export const BURSTS = {
  explosion: { name: 'Explosion', icon: '💥', r: 2, color: '#ff7a1a', ms: 1700 },
  spell: { name: 'Spell', icon: '🪄', r: 1.5, color: '#7fd4ff', ms: 1500 },
  splash: { name: 'Splash', icon: '🌊', r: 1.5, color: '#4aa3ff', ms: 1300 },
};
export const FX_LIMITS = { perScene: 100, rMin: 0.25, rMax: 20 };

const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const okColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);

/** A placed effect or a burst, cleaned. Throws if the kind isn't one we know. */
export function cleanFx(f, { burst = false } = {}) {
  const table = burst ? BURSTS : PLACED;
  const kind = String(f?.kind || '');
  if (!Object.hasOwn(table, kind)) throw new Error(burst ? 'Pick an explosion, spell or splash' : 'Pick fire, water, smoke or a magic circle');
  const def = table[kind];
  const out = {
    kind,
    x: num(f.x, 0, -50000, 50000),
    y: num(f.y, 0, -50000, 50000),
    r: num(f.r, def.r, FX_LIMITS.rMin, FX_LIMITS.rMax),
    color: okColor(f.color) || def.color,
  };
  if (!burst && f.layer === 'gm') out.layer = 'gm';
  return out;
}
