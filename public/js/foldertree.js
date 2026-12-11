// Folders inside folders, as deep as you like: a tree drawn from paths like "Chapter 1/Arkham/Clues".
// Used by the Notes tab (custom folders you can make, rename, move and delete), Handouts, Tables and NPCs.
import { esc } from './util.js';
import { buildTree } from '../../shared/folders.js';

export { buildTree };

/** Which folders are open, remembered in this browser under `name`. */
export function openFolders(name) {
  let set;
  try { set = new Set(JSON.parse(localStorage.getItem(`lantern.open.${name}`) || '[]')); } catch { set = new Set(); }
  const keep = () => { try { localStorage.setItem(`lantern.open.${name}`, JSON.stringify([...set].slice(-2000))); } catch {} };
  return {
    has: (k) => set.has(k),
    set(k, on) { if (on) set.add(k); else set.delete(k); keep(); },
  };
}

/**
 * HTML for a tree's folders and items.
 * opts: key (prefix for open state and data-key), isOpen(key, node), item(it) → '<li>…</li>',
 *       acts(node) → extra buttons for a folder's bar, editable (folders can be dragged and dropped on),
 *       count(node) → the little number, before(node) → HTML at the top of a folder's contents,
 *       eager (draw closed folders' contents too, for short lists wired up in one go), ulClass.
 */
export function treeHtml(node, opts) {
  const kids = node.folders.map((f) => folderHtml(f, opts)).join('');
  const items = node.items.length ? `<ul class="ft-items ${opts.ulClass || ''}">${node.items.map(opts.item).join('')}</ul>` : '';
  return (opts.before?.(node) || '') + kids + items;
}

function folderHtml(f, opts) {
  const key = `${opts.key}|${f.path}`;
  const open = opts.isOpen(key, f);
  const count = opts.count ? opts.count(f) : f.count;
  return `<details class="ft" data-key="${esc(key)}" data-path="${esc(f.path)}" ${open ? 'open' : ''}>
    <summary class="ft-bar" ${opts.editable ? `draggable="true" data-drop="${esc(f.path)}"` : ''}>
      <span class="ft-icon" aria-hidden="true"></span><span class="ft-name">${esc(f.name)}</span>
      <span class="ft-count">${count || ''}</span>${opts.acts ? `<span class="ft-acts">${opts.acts(f)}</span>` : ''}
    </summary>
    <div class="ft-kids">${open || opts.eager ? treeHtml(f, opts) : ''}</div>
  </details>`;
}

/**
 * Wire up a drawn tree inside `el`: folders open lazily (big trees stay quick), open state is remembered,
 * and with `onDrop(kind, id, toPath)` folders and items (elements with data-drag="<kind>:<id>") can be
 * dragged onto any folder bar or onto `[data-drop]` (the top, with data-drop="").
 */
export function wireTree(el, { tree, opts, state, onDrop, afterOpen }) {
  const find = (path) => {
    let n = tree;
    for (const part of path ? path.split('/') : []) { n = n.folders.find((f) => f.name === part); if (!n) return null; }
    return n;
  };
  const fill = (d) => {
    const box = d.querySelector(':scope > .ft-kids');
    if (box && !box.childElementCount) {
      const n = find(d.dataset.path);
      if (n) { box.innerHTML = treeHtml(n, opts); afterOpen?.(box); wireDrops(box); }
    }
  };
  el.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.matches?.('details.ft')) return;
    state.set(d.dataset.key, d.open);
    if (d.open) fill(d);
  }, true);
  const wireDrops = (root) => {
    if (!onDrop) return;
    root.querySelectorAll('[data-drag]').forEach((x) => {
      x.draggable = true;
      x.addEventListener('dragstart', (e) => { e.stopPropagation(); e.dataTransfer.setData('text/x-lantern-ft', x.dataset.drag); e.dataTransfer.effectAllowed = 'move'; });
    });
    root.querySelectorAll('summary.ft-bar[data-drop]').forEach((s) => {
      s.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-lantern-ft', `folder:${s.dataset.drop}`); e.dataTransfer.effectAllowed = 'move'; });
    });
    root.querySelectorAll('[data-drop]').forEach((t) => {
      t.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-lantern-ft')) { e.preventDefault(); e.stopPropagation(); t.classList.add('ft-over'); } });
      t.addEventListener('dragleave', () => t.classList.remove('ft-over'));
      t.addEventListener('drop', (e) => {
        const v = e.dataTransfer.getData('text/x-lantern-ft');
        t.classList.remove('ft-over');
        if (!v) return;
        e.preventDefault(); e.stopPropagation();
        const i = v.indexOf(':');
        onDrop(v.slice(0, i), v.slice(i + 1), t.dataset.drop);
      });
    });
  };
  wireDrops(el);
  afterOpen?.(el);
}

/** An inline text box in place of `span` (Electron has no prompt()). Resolves with the text, or null. */
export function askInline(span, value = '', placeholder = '') {
  return new Promise((resolve) => {
    const was = span.innerHTML;
    span.innerHTML = `<input class="ft-input" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="60">`;
    const inp = span.querySelector('input');
    // typing inside a folder's bar mustn't open or close the folder
    for (const ev of ['click', 'keyup', 'keypress']) inp.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'click' || e.key === ' ') e.preventDefault(); });
    inp.focus(); inp.select();
    let done = false;
    const finish = (v) => { if (done) return; done = true; span.innerHTML = was; resolve(v); };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(inp.value.replace(/\//g, '-').trim() || null); }
      if (e.key === 'Escape') finish(null);
    });
    inp.addEventListener('blur', () => finish(inp.value.replace(/\//g, '-').trim() || null));
  });
}
