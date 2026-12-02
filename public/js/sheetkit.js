// Small HTML helpers shared by the character sheet definitions (systems.js and systems-more.js).
import { esc } from './util.js';
import { serverUrl } from './net.js';

// ---------- html helpers ----------
export const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
export const inp = (d, path, attrs = '') => `<input data-bind="${path}" value="${esc(get(d, path) ?? '')}" ${attrs}>`;
export const numInp = (d, path, attrs = '') => inp(d, path, `type="number" ${attrs}`);
export const area = (d, path, rows = 3, ph = '') => `<textarea data-bind="${path}" rows="${rows}" placeholder="${esc(ph)}">${esc(get(d, path) ?? '')}</textarea>`;
export const sel = (d, path, options) => `<select data-bind="${path}">${options.map((o) => {
  const [v, label] = Array.isArray(o) ? o : [o, o];
  return `<option value="${esc(v)}" ${String(get(d, path)) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
}).join('')}</select>`;
export const field = (label, html) => `<label class="f">${esc(label)}${html}</label>`;
export const rollBtn = (roll, text = 'Roll', title = '') => `<button class="rollbtn" data-roll="${esc(roll)}" title="${esc(title)}">${esc(text)}</button>`;
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const portrait = (d) => `<div class="portrait" data-portrait style="${d.portrait ? `background-image:url('${esc(serverUrl(d.portrait))}')` : ''}">${d.portrait ? '' : 'Add<br>portrait'}</div>`;

/** Build "2d6+1-2" from base dice and modifiers, skipping zeros. */
export function expr(dice, ...mods) {
  const total = mods.reduce((a, m) => a + (Number(m) || 0), 0);
  return total ? `${dice}${signed(total)}` : dice;
}

/** A row of numbered boxes, like wounds or stress: clicking box n sets the value to n (or back to n−1). */
export const track = (d, path, n, labels = null) => `<span class="track">${Array.from({ length: n }, (_, i) =>
  `<button data-set="${path}:${(+get(d, path) || 0) === i + 1 ? i : i + 1}" class="${(+get(d, path) || 0) > i ? 'on' : ''}" title="${labels ? esc(labels[i]) : i + 1}">${labels ? esc(labels[i]) : i + 1}</button>`).join('')}</span>`;
export const check = (d, path, label) => `<label class="check small"><input type="checkbox" data-bind="${path}" ${get(d, path) ? 'checked' : ''}> ${esc(label)}</label>`;
