// Story notes: the GM's adventure prep (shared with players when you choose) and players' own notes.
import { $, esc, store, call, toast, debounce, openWindow, getWindow } from './util.js';
import { renderMarkdown, plainText } from './markdown.js';
import { buildTree, treeHtml, wireTree, openFolders, askInline } from './foldertree.js';
import { joinPath, nameOf, parentOf, showPath, ancestorsOf } from '../../shared/folders.js';

let socket;
export let notes = [];
let folders = []; // your own folders, empty ones included
const opened = openFolders('notes');
const open = new Map(); // id -> { mode, dirty }

export function initNotes(s) {
  socket = s;
  socket.on('notes', (list) => {
    notes = list;
    store.notes = list;
    store.emit('notes', list);
    renderNotesList();
    for (const n of notes) refreshWindow(n.id);
    for (const [id] of open) if (!notes.find((n) => n.id === id)) getWindow(`note:${id}`)?.close();
  });
  socket.on('notes:folders', (list) => { folders = Array.isArray(list) ? list : []; renderNotesList(); });
}

const myOwner = () => (store.isGM ? '' : store.me);
/** Every folder you have: the empty ones and the ones your notes are in. */
export const myFolders = () => [...new Set([...folders, ...notes.filter((n) => n.owner === myOwner()).map((n) => n.folder || '')].flatMap(ancestorsOf))]
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const isMine = (n) => (n.owner === '' ? store.isGM : n.owner === store.me);
const shareText = (s) => (s === 'all' ? 'Shared with everyone' : Array.isArray(s) ? `Shared with ${s.join(', ')}` : 'Private');

let adding = null; // { owner, parent }: a new folder being named

export function renderNotesList() {
  const box = $('#notes-list');
  if (!box) return;
  if (!notes.length && !folders.length) {
    box.innerHTML = `<p class="muted small">${store.isGM ? 'Keep your adventure here: scenes, NPCs, clues, read-aloud text. Notes stay private until you share them. Make folders, and folders inside them, with <b>+ Folder</b>.' : 'Your own notes, and anything the GM shares, appear here.'}</p>`;
    return;
  }
  const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true });
  // one section per owner: yours first (with your empty folders), then the GM's, then other players'
  const owners = [...new Set(notes.map((n) => n.owner))];
  const me = myOwner();
  const order = [me, ...owners.filter((o) => o !== me).sort((a, b) => (a !== '') - (b !== '') || a.localeCompare(b))];
  const sections = order.map((owner) => {
    const mine = owner === me;
    const list = notes.filter((n) => n.owner === owner).sort(byTitle);
    if (!mine && !list.length) return null;
    const title = owner === '' ? (store.isGM ? 'Notes' : 'From the GM') : mine ? 'My notes' : `${owner}'s notes`;
    return { owner, mine, title, tree: buildTree(list, (n) => n.folder, mine ? folders : []) };
  }).filter(Boolean);
  const noteLi = (n) => `<li><button data-id="${n.id}" ${isMine(n) ? `data-drag="note:${n.id}"` : ''}><span class="t">${esc(n.title)}</span>
      <span class="m">${isMine(n) ? `<span class="${n.share === 'none' ? '' : 'on'}">${esc(shareText(n.share))}</span>` : ''}</span></button></li>`;
  const optsFor = (sec) => ({
    key: `${store.room || ''}|${sec.owner}`,
    editable: sec.mine,
    ulClass: 'note-list',
    isOpen: (k, f) => opened.has(k) || (adding && adding.owner === sec.owner && (adding.parent === f.path || adding.parent.startsWith(`${f.path}/`))),
    item: noteLi,
    acts: sec.mine ? () => `<button class="iconbtn" data-fa="note" title="New note in this folder">＋</button><button class="iconbtn" data-fa="folder" title="New folder inside this one">📁</button><button class="iconbtn" data-fa="rename" title="Rename">✎</button><button class="iconbtn" data-fa="delete" title="Delete the folder (its notes move up a level)">✕</button>` : null,
    before: (node) => (adding && adding.owner === sec.owner && adding.parent === node.path ? '<div class="ft-new"><span class="ft-icon"></span><span class="ft-ask"></span></div>' : ''),
  });
  box.innerHTML = sections.map((sec, i) => `<section class="ft-sec" data-sec="${i}">
      <div class="ft-head" ${sec.mine ? 'data-drop=""' : ''}><h3>${esc(sec.title)}</h3><span class="muted small">${sec.tree.count || ''}</span><span style="flex:1"></span>
        ${sec.mine ? '<button class="btn ghost small" data-fa="root-folder" title="A new folder at the top">+ Folder</button>' : ''}</div>
      <div class="ft-root">${treeHtml(sec.tree, optsFor(sec))}</div></section>`).join('');
  sections.forEach((sec, i) => {
    const el = box.querySelector(`[data-sec="${i}"]`);
    const opts = optsFor(sec);
    const wire = (root) => {
      root.querySelectorAll('button[data-id]').forEach((b) => { if (!b.onclick) b.onclick = () => openNote(b.dataset.id); });
      if (!sec.mine) return;
      root.querySelectorAll('[data-fa]').forEach((b) => {
        if (b.onclick) return;
        const d = b.closest('details.ft');
        const path = d ? d.dataset.path : '';
        b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); folderAction(b.dataset.fa, path, d); };
      });
      const ask = root.querySelector('.ft-ask');
      if (ask && adding) {
        const parent = adding.parent;
        askInline(ask, '', 'Folder name').then((name) => {
          adding = null;
          if (!name) return renderNotesList();
          call(socket, 'notes:folder:add', { path: joinPath(parent, name) })
            .then(() => { if (parent) opened.set(`${opts.key}|${parent}`, true); })
            .catch((er) => { toast(er.message, true); renderNotesList(); });
        });
      }
    };
    wireTree(el, {
      tree: sec.tree, opts, state: opened, afterOpen: wire,
      onDrop: sec.mine ? (kind, id, to) => moveTo(kind, id, to) : null,
    });
  });
}

async function moveTo(kind, id, to) {
  try {
    if (kind === 'note') {
      const n = notes.find((x) => x.id === id);
      if (n && (n.folder || '') !== to) await call(socket, 'notes:update', { id, folder: to });
    } else if (kind === 'folder') {
      if (id === to || parentOf(id) === to || to.startsWith(`${id}/`)) return;
      await call(socket, 'notes:folder:move', { path: id, to: joinPath(to, nameOf(id)) });
    }
  } catch (e) { toast(e.message, true); }
}

async function folderAction(a, path, d) {
  try {
    if (a === 'root-folder' || a === 'folder') {
      adding = { owner: myOwner(), parent: a === 'folder' ? path : '' };
      renderNotesList();
    } else if (a === 'note') {
      await newNote(path);
    } else if (a === 'rename') {
      const name = await askInline(d.querySelector(':scope > summary .ft-name'), nameOf(path), 'Folder name');
      if (name && name !== nameOf(path)) await call(socket, 'notes:folder:move', { path, to: joinPath(parentOf(path), name) });
    } else if (a === 'delete') {
      const inside = notes.filter((n) => n.owner === myOwner() && ((n.folder || '') === path || (n.folder || '').startsWith(`${path}/`))).length;
      if (inside && !confirm(`Delete the folder “${nameOf(path)}”? Its ${inside} note${inside === 1 ? '' : 's'} (and any folders inside) move up to ${parentOf(path) ? `“${nameOf(parentOf(path))}”` : 'the top'}.`)) return;
      await call(socket, 'notes:folder:delete', { path });
    }
  } catch (e) { toast(e.message, true); }
}

export async function newNote(folder = '') {
  try {
    const { id } = await call(socket, 'notes:create', { title: 'New note', body: '', folder: typeof folder === 'string' ? folder : '' });
    setTimeout(() => openNote(id, 'edit'), 150);
  } catch (e) { toast(e.message, true); }
}

export function openNoteByTitle(title) {
  const t = title.toLowerCase();
  const n = notes.find((x) => x.title.toLowerCase() === t) || notes.find((x) => x.title.toLowerCase().startsWith(t));
  if (!n) return toast(`No note called "${title}"${store.isGM ? '' : ' has been shared with you'}`, true);
  openNote(n.id);
}

export function openNote(id, mode = 'read') {
  const n = notes.find((x) => x.id === id);
  if (!n) return;
  const w = openWindow(`note:${id}`, { title: n.title, width: 560, height: 620, onClose: () => { open.get(id)?.save?.flush?.(); open.delete(id); } });
  if (!open.has(id)) open.set(id, { mode });
  else if (mode === 'edit') open.get(id).mode = 'edit';
  draw(id);
  return w;
}

function refreshWindow(id) {
  const st = open.get(id);
  if (!st) return;
  if (st.mode === 'edit' && st.dirty) return; // don't clobber typing
  draw(id);
}

function draw(id) {
  const w = getWindow(`note:${id}`);
  const n = notes.find((x) => x.id === id);
  const st = open.get(id);
  if (!w || !n || !st) return;
  const mine = isMine(n);
  w.setTitle(n.title);
  if (st.mode === 'edit' && mine) {
    if (w.body.querySelector('.note-edit')) return; // already editing
    w.body.innerHTML = `
      <div class="note-edit">
        <div class="row"><input class="n-title" value="${esc(n.title)}" maxlength="120" placeholder="Title"><input class="n-folder" value="${esc(n.folder || '')}" maxlength="1000" placeholder="Folder, e.g. Chapter 1/Clues" title="Folders inside folders: put / between them" list="note-folders-${n.id}"></div>
        <datalist id="note-folders-${n.id}">${myFolders().map((f) => `<option value="${esc(f)}">`).join('')}</datalist>
        <textarea class="n-body" spellcheck="true" placeholder="Write here. # Heading, **bold**, > read-aloud text, - lists, | tables |, [[Other note]], [[pdf:Book title#12]], [[monster:Goblin]]">${esc(n.body)}</textarea>
        <div class="row"><button class="btn primary" data-a="done">Done</button><span class="muted small saved"></span><span style="flex:1"></span><button class="btn ghost danger" data-a="delete">Delete</button></div>
      </div>`;
    const q = (s) => w.body.querySelector(s);
    const save = debounce(async () => {
      st.dirty = false;
      try { await call(socket, 'notes:update', { id, title: q('.n-title').value, folder: q('.n-folder').value, body: q('.n-body').value }); q('.saved').textContent = 'Saved'; } catch (e) { toast(e.message, true); }
    }, 600);
    st.save = save;
    for (const el of [q('.n-title'), q('.n-folder'), q('.n-body')]) el.addEventListener('input', () => { st.dirty = true; q('.saved').textContent = 'Editing…'; save(); });
    q('[data-a=done]').onclick = () => { save.flush(); st.mode = 'read'; setTimeout(() => draw(id), 200); };
    q('[data-a=delete]').onclick = async () => {
      if (!confirm(`Delete "${n.title}"?`)) return;
      try { await call(socket, 'notes:delete', { id }); w.close(); } catch (e) { toast(e.message, true); }
    };
    q('.n-body').focus();
    return;
  }
  w.body.innerHTML = `
    <div class="note-read">
      <div class="row note-tools">
        ${n.folder ? `<span class="muted small" title="Folder">📁 ${esc(showPath(n.folder))}</span>` : ''}<span style="flex:1"></span>
        ${mine ? `<span class="muted small">${esc(shareText(n.share))}</span><button class="btn" data-a="share">Share…</button>` : `<span class="muted small">by ${esc(n.owner || 'the GM')}</span>`}
        ${mine && store.isGM && n.share !== 'all' ? '<button class="btn" data-a="reveal" title="Share with everyone and post it in chat">Reveal to players</button>' : ''}
        ${mine ? '<button class="btn primary" data-a="edit">Edit</button>' : ''}
      </div>
      <div class="md">${renderMarkdown(n.body) || '<p class="muted">Empty note.</p>'}</div>
    </div>`;
  const q = (s) => w.body.querySelector(s);
  if (q('[data-a=edit]')) q('[data-a=edit]').onclick = () => { st.mode = 'edit'; draw(id); };
  if (q('[data-a=reveal]')) q('[data-a=reveal]').onclick = () => call(socket, 'notes:reveal', { id }).then(() => toast('Shared with everyone'), (e) => toast(e.message, true));
  if (q('[data-a=share]')) q('[data-a=share]').onclick = () => shareDialog(n);
}

function shareDialog(n) {
  const w = openWindow(`noteshare:${n.id}`, { title: `Share “${n.title}”`, width: 340, height: 360 });
  const known = [...new Set([...store.users.map((u) => u.name), ...store.sheets.map((s) => s.owner).filter(Boolean), ...(Array.isArray(n.share) ? n.share : [])])].filter((x) => x !== store.me).sort();
  const mode = n.share === 'all' ? 'all' : Array.isArray(n.share) ? 'some' : 'none';
  w.body.innerHTML = `<div class="dialog pdfset">
    <label class="check"><input type="radio" name="m" value="none" ${mode === 'none' ? 'checked' : ''}> Private</label>
    <label class="check"><input type="radio" name="m" value="all" ${mode === 'all' ? 'checked' : ''}> Everyone</label>
    <label class="check"><input type="radio" name="m" value="some" ${mode === 'some' ? 'checked' : ''}> These people:</label>
    <div class="players">${known.map((k) => `<label class="check"><input type="checkbox" name="p" value="${esc(k)}" ${Array.isArray(n.share) && n.share.includes(k) ? 'checked' : ''}> ${esc(k)}</label>`).join('') || '<span class="muted small">Nobody else has joined yet.</span>'}</div>
    <button class="btn primary" data-a="save">Save</button></div>`;
  w.body.querySelectorAll('[name=p]').forEach((c) => (c.onchange = () => { w.body.querySelector('[name=m][value=some]').checked = true; }));
  w.body.querySelector('[data-a=save]').onclick = async () => {
    const m = w.body.querySelector('[name=m]:checked').value;
    const picked = [...w.body.querySelectorAll('[name=p]:checked')].map((c) => c.value);
    try { await call(socket, 'notes:update', { id: n.id, share: m === 'all' ? 'all' : m === 'some' ? picked : 'none' }); w.close(); } catch (e) { toast(e.message, true); }
  };
}

/** Client-side note search for the Library's unified search. */
export function searchNotes(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return notes.map((n) => {
    const text = plainText(n.body);
    const hay = `${n.title} ${n.folder || ''} ${text}`.toLowerCase();
    if (!terms.every((t) => hay.includes(t))) return null;
    const i = text.toLowerCase().indexOf(terms[0]);
    const snip = i < 0 ? text.slice(0, 140) : (i > 50 ? '…' : '') + text.slice(Math.max(0, i - 50), i + 130);
    return { id: n.id, title: n.title, snippet: snip, score: terms.filter((t) => n.title.toLowerCase().includes(t)).length };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 40);
}
