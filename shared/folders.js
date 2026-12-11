// Folder paths, shared by the server and the browser: notes, handouts, random tables and NPCs.
// A path is folder names joined by "/" ("Chapter 1/Arkham/Clues"); "" is the top. There's no limit on how
// deep folders go or how many a folder holds, only on the length of one name and of the whole path.

export const FOLDER_LIMITS = { name: 60, path: 1000, folders: 5000 };

/** "  Chapter 1 / Arkham //Clues " → "Chapter 1/Arkham/Clues". Throws if it's too long to keep. */
export function cleanPath(p, { strict = false } = {}) {
  if (typeof p !== 'string') return '';
  const parts = p.replace(/[\u0000-\u001f\u007f]/g, '').split('/').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map((x) => x.slice(0, FOLDER_LIMITS.name).trim());
  let out = parts.join('/');
  if (out.length > FOLDER_LIMITS.path) {
    if (strict) throw new Error('That folder path is too long. Use shorter folder names');
    out = out.slice(0, FOLDER_LIMITS.path).replace(/\/[^/]*$/, '');
  }
  return out;
}

export const partsOf = (p) => (p ? p.split('/') : []);
export const nameOf = (p) => partsOf(p).pop() || '';
export const parentOf = (p) => partsOf(p).slice(0, -1).join('/');
export const joinPath = (...ps) => ps.filter(Boolean).join('/');
/** Is `p` the folder `top` or somewhere inside it? */
export const isWithin = (p, top) => !top || p === top || (p || '').startsWith(`${top}/`);
/** `p` with the folder `from` (and everything under it) moved to `to`. */
export const movePath = (p, from, to) => (isWithin(p, from) && from ? joinPath(to, p.slice(from.length + 1)) : p);
/** Every folder above `p`, and `p`: "A/B/C" → ["A", "A/B", "A/B/C"]. */
export const ancestorsOf = (p) => partsOf(p).map((_, i, a) => a.slice(0, i + 1).join('/'));
/** How it reads on screen: "Chapter 1 › Arkham › Clues". */
export const showPath = (p, sep = ' › ') => partsOf(p).join(sep);

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * A tree of folders from items (each in the folder `pathOf(item)`) and extra empty folders.
 * Node: { name, path, folders: [Node] (sorted), items: [item], count (items in it and under it) }.
 */
export function buildTree(items, pathOf, extraFolders = []) {
  const root = { name: '', path: '', folders: [], items: [], count: 0, kids: new Map() };
  const nodeAt = (path) => {
    let n = root;
    for (const part of partsOf(path)) {
      let k = n.kids.get(part);
      if (!k) { k = { name: part, path: joinPath(n.path, part), folders: [], items: [], count: 0, kids: new Map() }; n.kids.set(part, k); }
      n = k;
    }
    return n;
  };
  for (const f of extraFolders) nodeAt(cleanPath(f));
  for (const it of items) nodeAt(cleanPath(pathOf(it) || '')).items.push(it);
  const finish = (n) => {
    n.folders = [...n.kids.values()].sort((a, b) => byName(a.name, b.name));
    delete n.kids;
    n.count = n.items.length + n.folders.reduce((s, k) => s + finish(k), 0);
    return n.count;
  };
  finish(root);
  return root;
}

/** All folder paths in a tree, depth first. */
export function allPaths(node, out = []) {
  for (const k of node.folders) { out.push(k.path); allPaths(k, out); }
  return out;
}
