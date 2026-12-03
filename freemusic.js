// Free music for the GM's audio player: Kevin MacLeod's library at incompetech.com, which is free to use under
// Creative Commons Attribution 4.0 as long as the credit goes with it. Nothing is bundled: the host's server
// fetches the catalogue (pieces.json, cached for a week) and downloads a track only when the GM adds it.
// Each added track keeps its credit line, shown in the Audio tab and in Audio ▸ Credits.
import fs from 'node:fs';
import path from 'node:path';

export const CATALOGUE_URL = 'https://incompetech.com/music/royalty-free/pieces.json';
export const FILE_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
export const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
const WEEK = 7 * 24 * 3600 * 1000;
const MAX_MB = 40;

export const fileUrl = (filename) => FILE_BASE + encodeURIComponent(filename);
/** The credit incompetech asks for. */
export const creditFor = (title) => `“${title}” Kevin MacLeod (incompetech.com) · Licensed under Creative Commons: By Attribution 4.0 · ${LICENCE_URL}`;

/** Moods for browsing, matched against each piece's "feel" (and title/instruments as a fallback). */
export const MOODS = {
  tavern: { label: '🍺 Tavern and folk', words: ['medieval', 'ren faire', 'celtic', 'folk', 'bouncy', 'humorous'] },
  battle: { label: '⚔️ Battle', words: ['action', 'epic', 'driving', 'intense', 'aggressive', 'heroic'] },
  horror: { label: '🕯️ Horror', words: ['dark', 'eerie', 'scary', 'creepy', 'unnerving', 'ominous'] },
  mystery: { label: '🔍 Mystery and suspense', words: ['mysterious', 'suspense', 'tense', 'sneaky', 'noir'] },
  calm: { label: '🌿 Calm', words: ['calming', 'peaceful', 'relaxed', 'somber', 'ethereal', 'mellow'] },
  wonder: { label: '✨ Wonder and adventure', words: ['grooving', 'uplifting', 'bright', 'magical', 'whimsical', 'mystical'] },
  scifi: { label: '🚀 Sci-fi and electronic', words: ['electronic', 'sci-fi', 'futuristic', 'techno', 'synth'] },
  twenties: { label: '🎷 Jazz and old-time', words: ['jazz', 'swing', 'ragtime', 'blues', 'lounge'] },
};

const toSeconds = (s) => {
  const m = /^(\d+):(\d+):(\d+)$/.exec(String(s || ''));
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
};

/** The catalogue as we use it: only plain .mp3 file names (no paths), trimmed fields. */
export function cleanPieces(json) {
  if (!Array.isArray(json)) return [];
  const out = [];
  for (const p of json) {
    if (!p || typeof p !== 'object') continue;
    const filename = String(p.filename || '');
    if (!/^[^/\\]{1,120}\.mp3$/i.test(filename) || filename.includes('..')) continue;
    out.push({
      title: String(p.title || filename.replace(/\.mp3$/i, '')).slice(0, 100),
      filename,
      length: toSeconds(p.length),
      feel: String(p.feel || '').slice(0, 120),
      instruments: String(p.instruments || '').slice(0, 160),
      bpm: Number(p.bpm) || 0,
    });
  }
  return out;
}

/** Search by words and/or a mood. Returns up to `limit` pieces, best matches first. */
export function searchPieces(pieces, { q = '', mood = '', limit = 60 } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const moodWords = MOODS[mood]?.words || [];
  const scored = [];
  for (const p of pieces) {
    const feel = p.feel.toLowerCase(), hay = `${p.title} ${p.feel} ${p.instruments}`.toLowerCase();
    if (words.length && !words.every((w) => hay.includes(w))) continue;
    let score = 0;
    if (moodWords.length) {
      score = moodWords.filter((w) => feel.includes(w)).length * 2 + moodWords.filter((w) => hay.includes(w)).length;
      if (!score) continue;
    }
    if (words.length) score += words.filter((w) => p.title.toLowerCase().includes(w)).length * 3;
    scored.push([score, p]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
  return { total: scored.length, pieces: scored.slice(0, limit).map(([, p]) => p) };
}

/** Is this an MP3? (an ID3 tag, or an MPEG audio frame sync) */
export const looksLikeMp3 = (buf) => buf.length > 3 && ((buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0));

export class FreeMusic {
  constructor(dataDir, { fetchImpl = globalThis.fetch, log = () => {} } = {}) {
    this.dir = path.join(dataDir, 'freemusic');
    this.fetch = fetchImpl;
    this.log = log;
    this.pieces = null;
    this.loadedAt = 0;
    this.loading = null;
  }

  /** The catalogue: from memory, then the cached file, then incompetech (a stale cache beats nothing). */
  async catalogue() {
    if (this.pieces && Date.now() - this.loadedAt < WEEK) return this.pieces;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const file = path.join(this.dir, 'catalogue.json');
      let cached = null;
      try {
        const st = fs.statSync(file);
        cached = cleanPieces(JSON.parse(fs.readFileSync(file, 'utf8')));
        if (Date.now() - st.mtimeMs < WEEK && cached.length) { this.pieces = cached; this.loadedAt = st.mtimeMs; return cached; }
      } catch { /* no cache yet */ }
      try {
        const res = await this.fetch(CATALOGUE_URL, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`incompetech answered ${res.status}`);
        const json = await res.json();
        const pieces = cleanPieces(json);
        if (!pieces.length) throw new Error('the music list came back empty');
        fs.mkdirSync(this.dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(json));
        this.pieces = pieces; this.loadedAt = Date.now();
        return pieces;
      } catch (e) {
        if (cached?.length) { this.log(`free music: using the cached list (${e.message})`); this.pieces = cached; this.loadedAt = Date.now() - WEEK + 3600 * 1000; return cached; }
        throw new Error(`Couldn’t reach incompetech.com for the music list (${e.message}). Check this computer is online.`);
      } finally { this.loading = null; }
    })();
    return this.loading;
  }

  find(filename) {
    return this.pieces?.find((p) => p.filename === filename) || null;
  }

  /** Download a piece into `uploadDir` (once: the same file serves every campaign). Returns the file name. */
  async download(piece, uploadDir) {
    const name = `freemusic-${piece.filename.replace(/\.mp3$/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 80)}.mp3`;
    const dest = path.join(uploadDir, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return name;
    const res = await this.fetch(fileUrl(piece.filename), { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`incompetech answered ${res.status} for “${piece.title}”`);
    const len = Number(res.headers?.get?.('content-length')) || 0;
    if (len > MAX_MB * 1024 * 1024) throw new Error(`“${piece.title}” is over ${MAX_MB} MB`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_MB * 1024 * 1024) throw new Error(`“${piece.title}” is over ${MAX_MB} MB`);
    if (!looksLikeMp3(buf)) throw new Error(`“${piece.title}” didn’t download as an MP3`);
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(`${dest}.part`, buf);
    fs.renameSync(`${dest}.part`, dest);
    return name;
  }
}
