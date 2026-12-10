// "Previously on…": a recap of one session, drafted from what happened at the table that day (who came, the
// scenes the players were moved to, the handouts they were shown, the rolls everyone will remember and a few
// things people said), for the GM to edit and publish on the campaign page, and to play as an intro next time.
// Pure, so the server and the tests share it. Only things everyone saw count: no whispers, no secret rolls.

export const MAX_RECAP = 20_000;

/** YYYY-MM-DD for a time, where `tz` minutes is the offset used (the server's own by default). */
export const dayOf = (ts) => { const t = new Date(ts); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const isPublic = (m) => m && (m.visibility === 'all' || !m.visibility) && !(m.to && m.to.length);

/** The days something happened at the table, newest first: [{ day, count }]. */
export function sessionDays(chat = [], sceneLog = []) {
  const n = new Map();
  for (const m of chat) if (isPublic(m) && m.ts) n.set(dayOf(m.ts), (n.get(dayOf(m.ts)) || 0) + 1);
  for (const s of sceneLog) if (s.at) n.set(dayOf(s.at), (n.get(dayOf(s.at)) || 0) + 1);
  return [...n].map(([day, count]) => ({ day, count })).sort((a, b) => b.day.localeCompare(a.day));
}

/** The session to recap by default: the latest day with a real session (5+ things), before today if there is one. */
export function defaultDay(days, today = dayOf(Date.now())) {
  const real = days.filter((d) => d.count >= 5);
  return (real.find((d) => d.day < today) || real[0] || days[0])?.day || null;
}

const firstDie = (r) => r?.parts?.find((p) => p.dice?.length);
/** What made a roll memorable, or null: a critical, a fumble, a natural 20 or 1. */
function rollMoment(m) {
  const f = new Set(m.result?.flags || []);
  const kind = f.has('crit') || f.has('nat20') ? 'crit' : f.has('fumble') || f.has('nat1') ? 'fumble' : null;
  if (!kind) return null;
  const sides = firstDie(m.result)?.sides;
  return { kind, who: m.from, label: m.label || m.result?.expr || 'a roll', total: m.result?.total, natural: f.has('nat20') ? 20 : f.has('nat1') ? 1 : null, sides };
}

/**
 * Everything worth remembering from `day`:
 * { day, players, scenes: [names], handouts: [{ image, caption }], moments: [{kind, who, label, total}], best: {who, label, total},
 *   said: [{ who, text }], rolls, markdown }
 */
export function buildRecap({ day, chat = [], sceneLog = [], played = {}, title = '' } = {}) {
  const today = chat.filter((m) => m.ts && dayOf(m.ts) === day && isPublic(m));
  const players = Object.entries(played).filter(([, p]) => p.days?.includes(day)).map(([name, p]) => ({ name, gm: !!p.gm }));
  for (const m of today) if (m.from && !players.some((p) => p.name === m.from)) players.push({ name: m.from, gm: !!m.isGM });
  const scenes = [];
  for (const s of sceneLog) if (s.at && dayOf(s.at) === day && s.name && scenes.at(-1) !== s.name) scenes.push(s.name);
  const handouts = today.filter((m) => m.kind === 'handout' && m.image).map((m) => ({ image: m.image, caption: m.caption || '' }))
    .filter((h, i, a) => a.findIndex((x) => x.image === h.image) === i).slice(0, 12);
  const rolls = today.filter((m) => m.kind === 'roll' && m.result);
  const moments = rolls.map(rollMoment).filter(Boolean).slice(-8);
  // the biggest single number anyone rolled on a normal roll (not successes pools)
  const best = rolls.filter((m) => m.result.mode !== 'successes' && Number.isFinite(m.result.total))
    .reduce((b, m) => (!b || m.result.total > b.total ? { who: m.from, label: m.label || m.result.expr, total: m.result.total } : b), null);
  // a few things people said: the longer chat lines, in order, players before the GM
  const said = today.filter((m) => m.kind === 'text' && typeof m.text === 'string' && m.text.length >= 25 && !m.text.startsWith('/'))
    .map((m) => ({ who: m.from, text: m.text.length > 200 ? `${m.text.slice(0, 197)}…` : m.text, gm: !!m.isGM, ts: m.ts }))
    .sort((a, b) => a.gm - b.gm || b.text.length - a.text.length).slice(0, 4).sort((a, b) => a.ts - b.ts)
    .map(({ who, text }) => ({ who, text }));
  const r = { day, players, scenes, handouts, moments, best, said, rolls: rolls.length };
  r.markdown = draftText(r, title);
  return r;
}

const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const nice = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** A first draft in plain words, for the GM to rewrite into the story. */
export function draftText(r, title = '') {
  const out = [];
  const who = r.players.filter((p) => !p.gm).map((p) => p.name);
  out.push(`*${title ? `${title}, ` : ''}${nice(r.day)}${who.length ? `, with ${list(who)}` : ''}.*`);
  out.push('');
  if (r.scenes.length) out.push(`The party went ${r.scenes.length === 1 ? 'to' : 'from'} ${r.scenes.map((s) => `**${s}**`).join(' to ')}.`);
  if (r.handouts.length) out.push(`They found ${r.handouts.length === 1 ? 'something' : `${r.handouts.length} things`} worth keeping: ${list(r.handouts.map((h) => h.caption || 'a handout'))}.`);
  if (r.scenes.length || r.handouts.length) out.push('');
  out.push('_What happened? Write the story here: who they met, what they learned, what went wrong._');
  if (r.moments.length) {
    out.push('', '**Moments**');
    for (const m of r.moments) out.push(`- ${m.kind === 'crit' ? '✨' : '💀'} ${m.who}: ${m.label}${m.natural ? ` (a natural ${m.natural})` : Number.isFinite(m.total) ? ` (${m.total})` : ''}`);
  }
  if (r.said.length) {
    out.push('', '**Overheard**');
    for (const s of r.said) out.push(`> ${s.text.replace(/\n+/g, ' ')} — ${s.who}`, '');
  }
  out.push('', '**Still unanswered**', '- ');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** A saved recap: { day, text, published, at, by, facts: {players, scenes, handouts, moments} }. */
export function cleanRecap(x) {
  if (!x || typeof x !== 'object') return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(x.day)) ? x.day : null;
  if (!day) return null;
  const str = (s, n) => String(s ?? '').slice(0, n);
  const f = x.facts && typeof x.facts === 'object' ? x.facts : {};
  return {
    day,
    text: str(x.text, MAX_RECAP),
    published: !!x.published,
    at: Number(x.at) || Date.now(),
    by: str(x.by, 32),
    facts: {
      players: (Array.isArray(f.players) ? f.players : []).slice(0, 20).map((p) => ({ name: str(p.name, 32), gm: !!p.gm })),
      scenes: (Array.isArray(f.scenes) ? f.scenes : []).slice(0, 20).map((s) => str(s, 80)),
      handouts: (Array.isArray(f.handouts) ? f.handouts : []).slice(0, 12).filter((h) => /^\/uploads\/[\w.-]+$/.test(String(h.image))).map((h) => ({ image: h.image, caption: str(h.caption, 160) })),
      moments: (Array.isArray(f.moments) ? f.moments : []).slice(0, 8).map((m) => ({ kind: m.kind === 'fumble' ? 'fumble' : 'crit', who: str(m.who, 32), label: str(m.label, 80), total: Number.isFinite(m.total) ? m.total : null, natural: m.natural === 20 || m.natural === 1 ? m.natural : null })),
    },
  };
}
