// PDF library: one library per server (so a rulebook is uploaded once and used in any campaign),
// with sharing set per campaign. Text is extracted once with pdf.js and kept on disk for search.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { analyseScenario, SCENARIO_VERSION } from './scenario.js';

const require = createRequire(import.meta.url);
const MAX_RESULTS = 150;

let pdfjsPromise = null;
function pdfjs() {
  // legacy build is the one pdf.js supports in Node
  // pdf.js warns that it can't load a canvas package for rendering; we only read text, so hush that.
  pdfjsPromise ||= (async () => {
    const warn = console.warn, log = console.log;
    const quiet = (fn) => (...a) => (/napi-rs\/canvas|polyfill/.test(String(a[0])) ? undefined : fn(...a));
    console.warn = quiet(warn); console.log = quiet(log);
    try { return await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href); }
    finally { console.warn = warn; console.log = log; }
  })();
  return pdfjsPromise;
}

/** Lowercase, strip accents and smart quotes, collapse whitespace — used for both index and query. */
export function fold(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, '-')
    .toLowerCase().replace(/\s+/g, ' ');
}

/** "laser pistol" damage → [{text:'damage'}, {text:'laser pistol', phrase:true}] */
export function parseQuery(q) {
  const terms = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m;
  while ((m = re.exec(String(q || ''))) && terms.length < 12) {
    const t = fold(m[1] ?? m[2]).trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, (x) => (m[1] ? x : ''));
    if (t) terms.push(t);
  }
  return [...new Set(terms)];
}

function countOf(hay, needle) {
  let n = 0, i = hay.indexOf(needle);
  while (i !== -1 && n < 1000) { n++; i = hay.indexOf(needle, i + needle.length); }
  return n;
}

function snippet(text, folded, terms) {
  // fold() can change length for a few characters; fall back to the folded text in that case
  const src = text.length === folded.length ? text : folded;
  // anchor on the whole query if it appears as written, else on the rarest term (the distinctive one)
  let at = terms.length > 1 ? folded.indexOf(terms.join(' ')) : -1;
  if (at === -1) {
    let best = Infinity;
    for (const t of terms) {
      const i = folded.indexOf(t);
      if (i === -1) continue;
      const c = countOf(folded, t);
      if (c < best || (c === best && i < at)) { best = c; at = i; }
    }
  }
  if (at === -1) at = 0;
  const lineStart = src.lastIndexOf('\n', at) + 1;
  const start = at - lineStart <= 100 ? lineStart : Math.max(0, at - 70);
  const end = Math.min(src.length, at + 180);
  let s = src.slice(start, end);
  if (start > 0 && start !== lineStart) s = '…' + s.replace(/^\S*\s/, '');
  else if (start > 0) s = '…' + s;
  if (end < src.length) s = s.replace(/\s\S*$/, '') + '…';
  return s;
}

export class Library {
  constructor(dataDir, { onChange = () => {}, log = () => {} } = {}) {
    this.dir = path.join(dataDir, 'library');
    this.file = path.join(this.dir, 'library.json');
    this.onChange = onChange;
    this.log = log;
    fs.mkdirSync(this.dir, { recursive: true });
    try { this.docs = JSON.parse(fs.readFileSync(this.file, 'utf8')).docs || []; } catch { this.docs = []; }
    this.texts = new Map(); // id -> { pages: [text], folded: [text] } (loaded lazily)
    this.queue = Promise.resolve();
    // PDFs added before 0.65.2 weren't tied to a game: give each to the games it's shared in (unshared ones stay
    // in every game until a GM presses "Only this game")
    let moved = false;
    for (const d of this.docs) {
      if (d.room || d.rooms) continue;
      const shared = Object.keys(d.share || {});
      if (shared.length) { d.rooms = shared; moved = true; }
    }
    if (moved) this.save();
    // finish anything interrupted by a restart
    for (const d of this.docs) if (d.status === 'indexing' || d.status === 'queued') this.index(d.id);
  }

  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ docs: this.docs }, null, 1));
    fs.renameSync(tmp, this.file);
  }

  get(id) { return this.docs.find((d) => d.id === id); }

  /** Add documents brought in from another Lantern; their files are already in this folder. */
  adopt(list) {
    let n = 0;
    for (const d of Array.isArray(list) ? list : []) {
      if (!d || typeof d.id !== 'string' || !/^[a-f0-9]{8,32}$/.test(d.id) || this.get(d.id) || !fs.existsSync(this.pdfPath(d))) continue;
      const doc = { ...d, share: d.share && typeof d.share === 'object' ? d.share : {} };
      this.docs.push(doc);
      n++;
      if (doc.status !== 'ready' || !fs.existsSync(this.textPath(doc))) this.index(doc.id);
    }
    if (n) { this.save(); this.onChange(); }
    return n;
  }
  /** A new game started from a ready-made one: the players can see what the old game's players could. */
  copyShares(from, to) {
    let n = 0;
    for (const d of this.docs) {
      if (d.share?.[from] !== undefined) { d.share[to] = JSON.parse(JSON.stringify(d.share[from])); n++; }
      const g = this.gamesOf(d);
      if (g.includes(from) && !g.includes(to)) { d.rooms = [...(d.rooms || []), to]; n++; }
    }
    if (n) { this.save(); this.onChange(); }
    return n;
  }
  pdfPath(doc) { return path.join(this.dir, `${doc.id}.pdf`); }
  scenarioPath(doc) { return path.join(this.dir, `${doc.id}.scenario.json`); }
  textPath(doc) { return path.join(this.dir, `${doc.id}.text.json`); }

  /** The games a PDF belongs to (the one it was added in, plus games it came to with a module). [] = every game (from before 0.65.2). */
  gamesOf(doc) { return [...new Set([doc.room, ...(doc.rooms || [])].filter(Boolean))]; }
  /** Is this PDF part of that game's library? */
  inGame(doc, room) { const g = this.gamesOf(doc); return !g.length || g.includes(room); }
  /** Make a PDF part of another game's library too (a module brought it, or a game was copied). */
  addRoom(id, room, by = '') {
    const d = this.get(id);
    if (!d || !room) return false;
    let changed = false;
    if (this.gamesOf(d).length && !this.gamesOf(d).includes(room)) { d.rooms = [...(d.rooms || []), String(room).slice(0, 64)]; changed = true; }
    if (by && d.by && d.by !== by && !(d.owners || []).includes(by)) { d.owners = [...(d.owners || []), String(by).slice(0, 32)].slice(-50); changed = true; }
    if (changed) { this.save(); this.onChange(); }
    return changed;
  }
  /** Is this person one of the PDF's owners? Only matters when uploads are their uploader's (`ownUploads`, Lantern Plus). */
  owns(doc, viewer) { return !this.ownUploads || !doc.by || doc.by === viewer.name || (doc.owners || []).includes(viewer.name); }
  /** May this GM manage the PDF here: in this game, and theirs. */
  mine(doc, room, viewer) { return !!doc && !!viewer.isGM && this.inGame(doc, room) && this.owns(doc, viewer); }
  /** Keep a PDF to one game only (for ones from before 0.65.2 that every game lists). */
  onlyIn(id, room, by = '') {
    const d = this.get(id);
    if (!d) throw new Error('No such document');
    d.room = String(room).slice(0, 64); delete d.rooms;
    if (by) { d.by = String(by).slice(0, 32); delete d.owners; }
    for (const k of Object.keys(d.share || {})) if (k !== d.room) delete d.share[k];
    this.save(); this.onChange();
  }
  /** Delete from one game: if other games have it too, it only leaves this one. */
  removeFrom(id, room) {
    const d = this.get(id);
    if (!d) throw new Error('No such document');
    const games = this.gamesOf(d);
    if (games.length > 1 && games.includes(room)) {
      if (d.room === room) { d.room = (d.rooms || []).find((r) => r !== room); }
      d.rooms = (d.rooms || []).filter((r) => r !== room && r !== d.room);
      if (!d.rooms.length) delete d.rooms;
      if (d.share) delete d.share[room];
      this.save(); this.onChange();
      return false;
    }
    this.remove(id);
    return true;
  }

  canSee(doc, room, viewer) {
    if (!doc) return false;
    if (!this.inGame(doc, room)) return false;
    if (viewer.isGM && this.owns(doc, viewer)) return true;
    if (doc.status !== 'ready') return false;
    const s = doc.share?.[room];
    return s === 'all' || (Array.isArray(s) && s.includes(viewer.name));
  }

  /** What a viewer in a room is shown. GMs see everything plus each doc's sharing for this room. */
  listFor(room, viewer) {
    return this.docs.filter((d) => this.canSee(d, room, viewer)).map((d) => ({
      id: d.id, title: d.title, pages: d.pages, size: d.size, status: d.status, progress: d.progress,
      textPages: d.textPages, uploadedAt: d.uploadedAt, error: d.error,
      ...(viewer.isGM && this.owns(d, viewer) ? { share: d.share?.[room] ?? 'none', everywhere: !this.gamesOf(d).length, claimable: !this.gamesOf(d).length || (!!this.ownUploads && !d.by) } : {}),
    }));
  }

  /** Adopt an uploaded file (already on disk at tmpPath). */
  add(tmpPath, originalName, size, { room = '', by = '' } = {}) {
    const id = crypto.randomBytes(8).toString('hex');
    const title = String(originalName || 'Untitled').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 120) || 'Untitled';
    const doc = { id, title, size, pages: null, textPages: null, status: 'queued', progress: 0, uploadedAt: Date.now(), share: {} };
    // which game it was added in, and by whom (Lantern Plus counts each account's disk space from this)
    if (room) doc.room = String(room).slice(0, 64);
    if (by) doc.by = String(by).slice(0, 32);
    fs.renameSync(tmpPath, this.pdfPath(doc));
    this.docs.push(doc);
    this.save();
    this.onChange();
    this.index(id);
    return doc;
  }

  update(id, room, patch) {
    const d = this.get(id);
    if (!d) throw new Error('No such document');
    if (typeof patch.title === 'string' && patch.title.trim()) d.title = patch.title.trim().slice(0, 120);
    if ('share' in patch) {
      const s = patch.share;
      d.share ||= {};
      if (s === 'all') d.share[room] = 'all';
      else if (Array.isArray(s) && s.length) d.share[room] = [...new Set(s.map((n) => String(n).slice(0, 32)).filter(Boolean))].slice(0, 50);
      else delete d.share[room];
    }
    this.save();
    this.onChange();
    return d;
  }

  remove(id) {
    const d = this.get(id);
    if (!d) throw new Error('No such document');
    d.deleted = true;
    this.docs = this.docs.filter((x) => x !== d);
    this.texts.delete(id);
    for (const f of [this.pdfPath(d), this.textPath(d), this.scenarioPath(d)]) fs.rm(f, { force: true }, () => {});
    this.save();
    this.onChange();
  }

  index(id) {
    const d = this.get(id);
    if (!d) return;
    d.status = 'queued';
    this.queue = this.queue.then(() => this.#extract(id)).catch(() => {});
    return this.queue;
  }

  async #extract(id) {
    const d = this.get(id);
    if (!d || d.deleted) return;
    d.status = 'indexing'; d.progress = 0; delete d.error;
    this.save(); this.onChange();
    let pdf;
    try {
      const { getDocument, VerbosityLevel } = await pdfjs();
      const pkg = path.dirname(require.resolve('pdfjs-dist/package.json'));
      const data = new Uint8Array(await fs.promises.readFile(this.pdfPath(d)));
      pdf = await getDocument({
        data, verbosity: VerbosityLevel.ERRORS, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
        standardFontDataUrl: path.join(pkg, 'standard_fonts') + path.sep,
        cMapUrl: path.join(pkg, 'cmaps') + path.sep, cMapPacked: true,
      }).promise;
      d.pages = pdf.numPages;
      const pages = [];
      let lastTick = 0;
      for (let n = 1; n <= pdf.numPages; n++) {
        if (d.deleted) return;
        const page = await pdf.getPage(n);
        const tc = await page.getTextContent();
        let text = '';
        for (const item of tc.items) {
          if (!('str' in item)) continue;
          // re-join words hyphenated across a line break ("Mer-" + "chant")
          if (/\p{L}-\n?$/u.test(text) && /^[a-z]/.test(item.str)) text = text.replace(/-\n?$/, '');
          else if (text && !/\s$/.test(text) && item.str && !/^\s/.test(item.str)) text += ' ';
          text += item.str;
          if (item.hasEOL) text += '\n';
        }
        pages.push(text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim());
        page.cleanup();
        if (Date.now() - lastTick > 400) {
          lastTick = Date.now();
          d.progress = n / pdf.numPages;
          this.onChange();
        }
        await new Promise((r) => setImmediate(r)); // keep the table responsive while big books index
      }
      await fs.promises.writeFile(this.textPath(d), JSON.stringify({ pages }));
      this.texts.set(id, { pages, folded: pages.map(fold) });
      d.textPages = pages.filter((p) => p.replace(/\s/g, '').length > 20).length;
      d.status = 'ready'; d.progress = 1;
      this.log(`  Indexed "${d.title}": ${d.pages} pages, ${d.textPages} with text`);
    } catch (e) {
      d.status = 'error';
      d.error = /password/i.test(e?.name + e?.message) ? 'This PDF is password-protected' : `Couldn't read this PDF (${e?.message || e})`;
    } finally {
      await pdf?.destroy?.().catch(() => {});
      if (!d.deleted) { this.save(); this.onChange(); }
    }
  }

  /** A saved scenario analysis, if there is a current one. */
  scenario(id) {
    const d = this.get(id);
    if (!d) return null;
    try {
      const r = JSON.parse(fs.readFileSync(this.scenarioPath(d), 'utf8'));
      return r.version === SCENARIO_VERSION ? r : null;
    } catch { return null; }
  }

  /** Work out a scenario's sections, read-aloud text, handouts and maps (see scenario.js). One at a time. */
  analyse(id, { onProgress } = {}) {
    const d = this.get(id);
    if (!d) return Promise.reject(new Error('No such document'));
    this.analysing ||= new Map();
    if (this.analysing.has(id)) return this.analysing.get(id);
    const job = (this.analyseQueue || Promise.resolve()).catch(() => {}).then(async () => {
      let pdf;
      try {
        const lib = await pdfjs();
        const pkg = path.dirname(require.resolve('pdfjs-dist/package.json'));
        pdf = await lib.getDocument({
          data: new Uint8Array(await fs.promises.readFile(this.pdfPath(d))),
          verbosity: lib.VerbosityLevel.ERRORS, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
          fontExtraProperties: true, // gives us font names, so bold and italic text can be told apart
          standardFontDataUrl: path.join(pkg, 'standard_fonts') + path.sep,
          cMapUrl: path.join(pkg, 'cmaps') + path.sep, cMapPacked: true,
        }).promise;
        const result = await analyseScenario(pdf, lib, { title: d.title, onProgress });
        result.docId = id;
        result.analysedAt = Date.now();
        await fs.promises.writeFile(this.scenarioPath(d), JSON.stringify(result));
        this.log(`  Scenario prep for "${d.title}": ${result.sections.length} sections (${result.method}), ${result.handouts.length} handouts, ${result.maps.length} maps`);
        return result;
      } finally {
        await pdf?.destroy?.().catch(() => {});
        this.analysing.delete(id);
      }
    });
    this.analyseQueue = job;
    this.analysing.set(id, job);
    return job;
  }

  #text(d) {
    if (this.texts.has(d.id)) return this.texts.get(d.id);
    try {
      const { pages } = JSON.parse(fs.readFileSync(this.textPath(d), 'utf8'));
      const t = { pages, folded: pages.map(fold) };
      this.texts.set(d.id, t);
      return t;
    } catch { return null; }
  }

  /** Search the docs this viewer can see in this room (optionally one doc). */
  search(query, room, viewer, docId) {
    const terms = parseQuery(query);
    if (!terms.length) return { terms, results: [] };
    const results = [];
    for (const d of this.docs) {
      if (docId && d.id !== docId) continue;
      if (d.status !== 'ready' || !this.canSee(d, room, viewer)) continue;
      const t = this.#text(d);
      if (!t) continue;
      const titleHit = terms.every((x) => fold(d.title).includes(x));
      t.folded.forEach((f, i) => {
        let score = 0;
        for (const term of terms) {
          const c = countOf(f, term);
          if (!c) return;
          score += Math.min(c, 20) * (term.includes(' ') ? 3 : 1);
        }
        // headings and early mentions tend to be the useful page
        const first = f.indexOf(terms[0]);
        if (first !== -1 && first < 200) score += 2;
        if (titleHit) score += 1;
        results.push({ docId: d.id, title: d.title, page: i + 1, score, snippet: snippet(t.pages[i], f, terms) });
      });
    }
    results.sort((a, b) => b.score - a.score || (a.title === b.title ? a.page - b.page : a.title.localeCompare(b.title)));
    return { terms, results: results.slice(0, MAX_RESULTS), total: results.length };
  }
}
