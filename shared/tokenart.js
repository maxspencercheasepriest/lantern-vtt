// The token art library: pictures a GM loads onto their own server (a zip of token art, such as a token pack
// they've downloaded), sorted by genre so the token designer can offer them. Pure, shared by the server and the
// browser. The art itself is never part of Lantern: each server's GM brings their own, under its own licence.

export const GENRES = {
  fantasy: { name: 'Fantasy', icon: '🐉' },
  cyberpunk: { name: 'Cyberpunk', icon: '🌆' },
  cosmic: { name: 'Cosmic horror', icon: '🐙' },
  weirdwest: { name: 'Weird west', icon: '🤠' },
};
export const GENRE_IDS = Object.keys(GENRES);
export const MAX_ART = 6000;         // pictures on one server
export const MAX_COLLECTIONS = 30;

// words in a picture's folders or file name that put it in a genre as well as the one it came in
const RULES = {
  cosmic: /\b(?:cultist|aberration|ceremorph|mind.?flayer|undead|zombie|skeleton|ghoul|ghast|ghost|wraith|spectre|specter|vampire|lich\b|mummy|were|ooze|slime|tentacle|eldritch|deep.?one|fish.?folk|frog|limbo|shadow|horror|swarm|insect|spider|worm|aquatic|squid|octopus|serpentfolk|yuan|hag|fiend|demon|devil|hellfire|star.?spawn|beholder|eyes?)/i,
  weirdwest: /\b(?:bandit|outlaw|raider|desert|cowboy|sheriff|gunslinger|pistol|revolver|rifle|musket|gun|mount|horse|pony|mule|donkey|ox\b|cattle|bull|buffalo|bison|vulture|buzzard|coyote|wolf|jackal|snake|serpent|rattle|scorpion|lizard|gila|undead|zombie|skeleton|ghoul|ghost|vampire|were|wendigo|demon|cultist)/i,
  cyberpunk: /\b(?:construct|golem|robot|android|automaton|warforged|mech|clockwork|cyborg|drone|astral|hacker|neon|chrome)/i,
  fantasy: /.*/,
};

const SIZE_WORDS = [[/gargantuan|colossal/i, 3], [/huge/i, 3], [/large/i, 2]];
// bits of pack file names that aren't words: variant codes (A1, B2), numbers, scales, sizes and creature types
const NOISE = /^(?:[a-z]|[a-z]\d{1,2}|\d{1,3}[a-z]?|\d+x\d+|scale\d+|tiny|small|medium|large|huge|gargantuan|m|f|beast|undead|fiend|celestial|construct|dragon|elemental|fey|giant|monstrosity|ooze|plant|aberration|humanoid|5e|core|unarmed|underwater)$/i;

const tidy = (s) => String(s).replace(/^[!_\-\s]+/, '').replace(/^5e[_ ]/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Where a picture at `p` (its path inside the zip, e.g. "Pack/Creatures/Undead/Ghoul_A1_Undead_01.webp") goes. */
export function sortArt(p) {
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  const file = parts.pop() || '';
  const stem = file.replace(/\.[a-z0-9]{2,5}$/i, '');
  const dirs = parts.map((d) => d.toLowerCase());
  // a zip already sorted into genre folders keeps its own sorting
  const given = GENRE_IDS.filter((g) => dirs.some((d) => d.replace(/[^a-z]/g, '') === g || d.replace(/[^a-z]/g, '') === GENRES[g].name.toLowerCase().replace(/[^a-z]/g, '')));
  const words = stem.replace(/^[!_]+/, '').split(/[_\s-]+/).filter(Boolean);
  const name = tidy(words.filter((w) => !NOISE.test(w)).join(' ')) || tidy(stem) || 'Token';
  const hay = `${parts.join(' ')} ${stem}`.replace(/[_!]+/g, ' ');
  const genres = given.length ? given : GENRE_IDS.filter((g) => RULES[g].test(hay));
  const size = SIZE_WORDS.find(([re]) => words.some((w) => re.test(w)))?.[1] || 1;
  // the group: the deepest folder that isn't a genre folder
  const inner = parts.filter((d) => !given.includes(d.toLowerCase().replace(/[^a-z]/g, '')));
  const group = tidy(inner[inner.length - 1] || '') || 'Other';
  return { name: name.slice(0, 60), group: group.slice(0, 40), genres, size };
}

const ID = /^[a-f0-9]{16,40}$/;
const FILE = /^[a-f0-9]{16,40}\.(png|jpe?g|webp|gif)$/;
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);

/** The library's index, made safe: { collections: [{ id, name, credit, link, at }], items: [{ id, c, file, name, group, genres, size }] }. */
export function cleanArtIndex(x) {
  const collections = [], items = [], cs = new Set();
  for (const c of Array.isArray(x?.collections) ? x.collections : []) {
    if (!ID.test(c?.id) || cs.has(c.id) || collections.length >= MAX_COLLECTIONS) continue;
    cs.add(c.id);
    collections.push({ id: c.id, name: text(c.name, 60) || 'Token art', credit: text(c.credit, 200), link: /^https?:\/\/[^\s"<>]{1,200}$/.test(c.link || '') ? c.link : '', at: Number(c.at) || 0 });
  }
  const seen = new Set();
  for (const t of Array.isArray(x?.items) ? x.items : []) {
    if (!ID.test(t?.id) || seen.has(t.id) || !cs.has(t.c) || !FILE.test(t.file || '') || items.length >= MAX_ART) continue;
    seen.add(t.id);
    items.push({
      id: t.id, c: t.c, file: t.file, name: text(t.name, 60) || 'Token', group: text(t.group, 40) || 'Other',
      genres: (Array.isArray(t.genres) ? t.genres : []).filter((g) => GENRE_IDS.includes(g)),
      size: [1, 2, 3].includes(t.size) ? t.size : 1,
    });
  }
  return { collections, items };
}

/** Pictures in a genre (or all), matching words in `q` (name or group), in group order. */
export function findArt(items, { genre = '', q = '', c = '' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((t) => (!genre || t.genres.includes(genre)) && (!c || t.c === c)
    && words.every((w) => t.name.toLowerCase().includes(w) || t.group.toLowerCase().includes(w)));
}

export const artUrl = (t) => `/token-art/${t.file}`;
