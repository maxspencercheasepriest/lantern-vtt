// Runs inside the Roll20 page itself (the "main world"), where window.Campaign
// lives. It reads the campaign out of Roll20's own objects and hands it to
// panel.js, which saves the file. Nothing is sent anywhere.
//
// Roll20 has no export of its own and no documented API for this, so every read
// is defensive: if a field has moved, that field is recorded in `diagnostics`
// and everything else still comes across.
(() => {
  const TAG = 'lantern-roll20';

  const say = (type, data) => window.postMessage({ source: TAG, type, ...data }, '*');
  const diag = [];
  const note = (what) => { if (!diag.includes(what)) diag.push(what); };
  // things that went wrong, counted, so the panel can say "12 of 75 maps"
  const counts = {};
  const count = (key) => { counts[key] = (counts[key] || 0) + 1; };
  // which way of reading each thing worked, plus what the objects look like,
  // so a file from a real campaign tells us how to fix the reader next time
  const probe = { pages: {}, attribs: {}, blobs: {} };
  const tally = (bucket, how) => { bucket[how] = (bucket[how] || 0) + 1; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shape = (obj) => {
    if (!obj) return null;
    const keys = new Set();
    for (let o = obj; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
      for (const k of Object.getOwnPropertyNames(o)) keys.add(k);
    }
    return [...keys].filter((k) => /^the|load|fetch|blob|attrib|firebase|full/i.test(k)).sort().slice(0, 60);
  };

  const attrs = (model) => (model && model.attributes) || {};
  const get = (model, key, fallback = null) => {
    try {
      const v = model && typeof model.get === 'function' ? model.get(key) : attrs(model)[key];
      return v === undefined ? fallback : v;
    } catch { return fallback; }
  };
  const models = (collection) => {
    if (!collection) return [];
    if (Array.isArray(collection.models)) return collection.models;
    if (Array.isArray(collection)) return collection;
    return [];
  };

  // bio, notes and gmnotes are stored away from the model and arrive late.
  // Try the quick ways first, then Roll20's own callback, then give up politely.
  function blob(model, field) {
    return new Promise((resolve) => {
      const direct = get(model, field, null);
      if (typeof direct === 'string' && direct !== 'undefined') { tally(probe.blobs, `${field}:direct`); return resolve(direct); }
      if (model?.blobcache && typeof model.blobcache[field] === 'string') { tally(probe.blobs, `${field}:cache`); return resolve(model.blobcache[field]); }

      let settled = false;
      const done = (v) => { if (!settled) { settled = true; resolve(typeof v === 'string' ? v : ''); } };
      // Roll20 never answers for a blob that was never written (an empty bio or
      // GM notes box), so a timeout usually just means "empty".
      setTimeout(() => { if (!settled) { count(`${field}:timeout`); tally(probe.blobs, `${field}:timeout`); done(''); } }, 8000);

      try {
        if (typeof model._getLatestBlob === 'function') { tally(probe.blobs, `${field}:_getLatestBlob`); return model._getLatestBlob(field, done); }
        if (typeof model.getBlob === 'function') { tally(probe.blobs, `${field}:getBlob`); return model.getBlob(field, done); }
      } catch { /* fall through */ }
      note(`${field} could not be read (Roll20 has changed how it stores these)`);
      done('');
    });
  }

  // Roll20 paths are a JSON string of SVG-ish moves, relative to the path's own box.
  function points(path) {
    const raw = get(path, 'path', '');
    let steps;
    try { steps = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return []; }
    if (!Array.isArray(steps)) return [];
    const left = Number(get(path, 'left', 0)) || 0;
    const top = Number(get(path, 'top', 0)) || 0;
    const w = Number(get(path, 'width', 0)) || 0;
    const h = Number(get(path, 'height', 0)) || 0;
    const sx = Number(get(path, 'scaleX', 1)) || 1;
    const sy = Number(get(path, 'scaleY', 1)) || 1;
    // the stored points are measured from the path's top-left, before scaling
    const x0 = left - (w * sx) / 2;
    const y0 = top - (h * sy) / 2;
    const out = [];
    for (const step of steps) {
      if (!Array.isArray(step) || step.length < 3) continue;
      out.push([x0 + Number(step[1]) * sx, y0 + Number(step[2]) * sy]);
    }
    return out;
  }

  const graphic = (g) => ({
    id: get(g, 'id', ''),
    name: get(g, 'name', ''),
    imgsrc: get(g, 'imgsrc', ''),
    left: Number(get(g, 'left', 0)) || 0,
    top: Number(get(g, 'top', 0)) || 0,
    width: Number(get(g, 'width', 0)) || 0,
    height: Number(get(g, 'height', 0)) || 0,
    rotation: Number(get(g, 'rotation', 0)) || 0,
    layer: get(g, 'layer', 'objects'),
    represents: get(g, 'represents', ''),
    isdrawing: !!get(g, 'isdrawing', false),
    flipv: !!get(g, 'flipv', false),
    fliph: !!get(g, 'fliph', false),
    tint: get(g, 'tint_color', '') || '',
    controlledby: get(g, 'controlledby', '') || '',
    statusmarkers: get(g, 'statusmarkers', '') || '',
    bars: [1, 2, 3].map((n) => ({
      value: get(g, `bar${n}_value`, ''),
      max: get(g, `bar${n}_max`, ''),
    })),
  });

  const pathOf = (p) => ({
    id: get(p, 'id', ''),
    layer: get(p, 'layer', 'objects'),
    stroke: get(p, 'stroke', '') || '',
    strokeWidth: Number(get(p, 'stroke_width', 0)) || 0,
    fill: get(p, 'fill', 'transparent') || 'transparent',
    barrierType: get(p, 'barrierType', '') || '',
    oneWayReversed: !!get(p, 'oneWayReversed', false),
    points: points(p),
  });

  const doorOf = (d) => ({
    id: get(d, 'id', ''),
    kind: get(d, 'isOpen', null) === null ? 'window' : 'door',
    isOpen: !!get(d, 'isOpen', false),
    isLocked: !!get(d, 'isLocked', false),
    isSecret: !!get(d, 'isSecret', false),
    x: Number(get(d, 'x', 0)) || 0,
    y: Number(get(d, 'y', 0)) || 0,
    path: get(d, 'path', null),
  });

  // Roll20 only loads a page's tokens, walls and doors once someone opens that
  // page (or the page is asked to load itself), so every other page looks empty.
  const loaded = (p) => !!(p.thegraphics || p.thepaths);
  const size = (p) => models(p.thegraphics).length + models(p.thepaths).length + models(p.thedoors || p.thewindows).length;
  async function loadPage(p) {
    let how = loaded(p) ? 'already' : '';
    if (!loaded(p) || !size(p)) {
      for (const fn of ['fullyLoadPage', 'loadPage', 'fetchContents']) {
        if (typeof p[fn] === 'function') {
          try { await p[fn](); how = fn; break; } catch { /* try the next */ }
        }
      }
      // nothing to ask: don't sit waiting on every page
      if (!how) { tally(probe.pages, 'none'); return; }
      // wait for the contents to arrive and stop growing (up to 15 s)
      let last = -1, still = 0;
      for (let t = 0; t < 15000; t += 300) {
        const n = loaded(p) ? size(p) : -1;
        if (n >= 0 && n === last) { if (++still >= 3) break; } else still = 0;
        last = n;
        await sleep(300);
      }
    }
    tally(probe.pages, how || 'none');
  }

  // A character's attributes are loaded with its sheet; ask Roll20 for them
  // when they aren't there yet.
  async function loadAttribs(c) {
    const col = c.attribs;
    if (models(col).length) { tally(probe.attribs, 'already'); return models(col); }
    const ref = col?.backboneFirebase?.reference;
    if (ref && typeof ref.once === 'function') {
      try {
        const val = await Promise.race([
          new Promise((res) => ref.once('value', (snap) => res(snap && typeof snap.val === 'function' ? snap.val() : null))),
          sleep(8000).then(() => null),
        ]);
        if (val && typeof val === 'object') {
          const list = Object.entries(val).map(([id, v]) => ({ attributes: { id, ...(v || {}) } }));
          if (list.length) { tally(probe.attribs, 'firebase'); return list; }
        }
      } catch { /* try the next way */ }
    }
    if (col && typeof col.fetch === 'function') {
      try {
        col.fetch(ref ? ref : undefined);
        for (let t = 0; t < 4000 && !models(col).length; t += 250) await sleep(250);
        if (models(col).length) { tally(probe.attribs, 'fetch'); return models(col); }
      } catch { /* give up below */ }
    }
    tally(probe.attribs, col ? 'empty' : 'missing');
    return [];
  }

  // run fn over list, `at` at a time, keeping the order
  async function inTurn(list, fn, at = 12) {
    const out = new Array(list.length);
    let next = 0;
    const worker = async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); } };
    await Promise.all(Array.from({ length: Math.min(at, list.length) }, worker));
    return out;
  }

  async function scrape() {
    const C = window.Campaign;
    if (!C) throw new Error('No campaign found on this page. Open a game (the tabletop), then try again.');

    const pageModels = models(C.pages).filter((p) => !get(p, 'archived', false));
    const charModels = models(C.characters);
    const handoutModels = models(C.handouts);
    const total = pageModels.length + charModels.length + handoutModels.length || 1;
    let done = 0;
    const tick = (label) => say('progress', { done: ++done, total, label });

    if (pageModels[0]) { probe.pageShape = shape(pageModels[0]); }
    if (charModels[0]) { probe.charShape = shape(charModels[0]); probe.attribShape = shape(charModels[0].attribs); }

    const pages = [];
    for (const p of pageModels) {
      const a = attrs(p);
      say('progress', { done, total, label: `loading ${a.name || 'page'}…` });
      await loadPage(p);
      const graphics = models(p.thegraphics).map(graphic);
      const paths = models(p.thepaths).map(pathOf);
      const doors = models(p.thedoors || p.thewindows).map(doorOf);
      if (!loaded(p)) count('page:unloaded');
      else if (!graphics.length) count('page:empty');
      tick(a.name || 'page');
      pages.push({
        id: get(p, 'id', ''),
        name: a.name || 'Map',
        width: Number(a.width) || 25,           // in squares
        height: Number(a.height) || 25,
        snapping_increment: Number(a.snapping_increment) || 1,
        scale_number: Number(a.scale_number) || 5,
        scale_units: a.scale_units || 'ft',
        background_color: a.background_color || '',
        showgrid: a.showgrid !== false,
        gridcolor: a.gridcolor || '',
        grid_opacity: a.grid_opacity == null ? 0.5 : Number(a.grid_opacity),
        diagonaltype: a.diagonaltype || 'foure',
        // fog_opacity has a default on every page, so it doesn't mean lighting is on
        dynamicLighting: !!(a.dynamic_lighting_enabled || a.showlighting),
        thumbnail: a.thumbnail || '',
        graphics,
        paths,
        doors,
      });
    }

    // several at once, so empty bios that never answer don't add up to an hour
    const characters = await inTurn(charModels, async (c) => {
      const a = attrs(c);
      let attribs = [];
      try {
        attribs = (await loadAttribs(c)).map((x) => ({
          name: get(x, 'name', ''),
          current: get(x, 'current', ''),
          max: get(x, 'max', ''),
        })).filter((x) => x.name);
      } catch { note('some character attributes could not be read'); }
      if (!attribs.length) count('char:noattribs');
      const [bio, gmnotes] = await Promise.all([blob(c, 'bio'), blob(c, 'gmnotes')]);
      tick(a.name || 'character');
      return {
        id: get(c, 'id', ''),
        name: a.name || 'Unnamed',
        avatar: a.avatar || '',
        defaulttoken: a.defaulttoken ? true : false,
        tags: a.tags || '',
        controlledby: a.controlledby || '',
        inplayerjournals: a.inplayerjournals || '',
        archived: !!a.archived,
        bio,
        gmnotes,
        attribs,
      };
    });

    const handouts = await inTurn(handoutModels, async (h) => {
      const a = attrs(h);
      const [notes, gmnotes] = await Promise.all([blob(h, 'notes'), blob(h, 'gmnotes')]);
      tick(a.name || 'handout');
      return {
        id: get(h, 'id', ''),
        name: a.name || 'Handout',
        avatar: a.avatar || '',
        inplayerjournals: a.inplayerjournals || '',
        archived: !!a.archived,
        notes,
        gmnotes,
      };
    });

    const n = (k) => counts[k] || 0;
    if (n('page:unloaded')) note(`${n('page:unloaded')} of ${pages.length} maps wouldn't load their tokens and walls — open each of those pages once in Roll20 and export again`);
    if (n('page:empty')) note(`${n('page:empty')} of ${pages.length} maps have no tokens (that's fine if they're just pictures)`);
    if (n('char:noattribs')) note(`${n('char:noattribs')} of ${characters.length} characters came without stats — their name, picture and notes still come over`);
    const empties = ['bio', 'gmnotes', 'notes'].filter((f) => n(`${f}:timeout`)).map((f) => `${n(`${f}:timeout`)} ${f === 'notes' ? 'handout texts' : f === 'bio' ? 'bios' : 'GM notes'}`);
    if (empties.length) note(`Roll20 gave nothing for ${empties.join(', ')} (usually because they're empty)`);

    return {
      format: 'lantern-roll20',
      version: 1,
      exported: new Date().toISOString(),
      campaign: {
        id: String(get(C, 'id', '') || ''),
        name: get(C, 'name', '') || document.title.replace(/\s*\|\s*Roll20.*$/i, '').trim() || 'Roll20 campaign',
      },
      pages,
      characters,
      handouts,
      diagnostics: diag,
      probe,
    };
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.data?.source !== `${TAG}-panel` || e.data.type !== 'export') return;
    try {
      say('started', {});
      const data = await scrape();
      say('done', { data });
    } catch (err) {
      say('failed', { message: String(err && err.message ? err.message : err) });
    }
  });

  say('ready', {});
})();
