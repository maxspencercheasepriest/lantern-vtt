// Audio ▸ Free music (GM): browse Kevin MacLeod's library (incompetech.com, CC BY 4.0) by mood or words, listen
// to a preview straight from incompetech, and add a track to this campaign. The host's server downloads it
// and keeps the credit line with the track. Credits: every free track used in the campaign, ready to copy.
import { esc, call, toast, openWindow } from './util.js';

const FILE_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
const fmt = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
let socket;
let preview = null;

export function initFreeMusic(s) {
  socket = s;
  socket.on('audio:free:done', ({ name, already }) => toast(already ? `“${name}” is already in your list` : `Added “${name}”`));
  socket.on('audio:free:error', ({ error }) => toast(error, true));
}

export function openFreeMusic() {
  const w = openWindow('free-music', { title: 'Free music', width: 520, height: 640, onClose: stopPreview });
  if (w.existed) return;
  w.body.innerHTML = `
    <p class="muted small" style="margin-top:0">Kevin MacLeod’s music from <b>incompetech.com</b>, free under Creative Commons Attribution 4.0. Lantern keeps the credit with each track (see <b>Credits</b> in the Audio tab). Your computer needs to be online to add tracks.</p>
    <div class="fm-moods"></div>
    <div class="row" style="margin:6px 0"><input class="fm-q" placeholder="Search: e.g. ‘tavern’, ‘dark piano’, ‘chase’" style="flex:1">
      <select class="fm-kind" title="Add as"><option value="music">as music</option><option value="ambience">as ambience</option></select></div>
    <p class="fm-status muted small"></p>
    <ul class="fm-list"></ul>`;
  const q = w.body.querySelector('.fm-q');
  let mood = 'tavern';
  const load = async (tries = 0) => {
    const status = w.body.querySelector('.fm-status');
    status.textContent = 'Fetching the music list…';
    try {
      const r = await call(socket, 'audio:free:list', { q: q.value.trim(), mood });
      w.body.querySelector('.fm-moods').innerHTML = Object.entries(r.moods || {}).map(([k, v]) => `<button class="chip ${k === mood ? 'on' : ''}" data-mood="${k}">${esc(v)}</button>`).join('') + `<button class="chip ${!mood ? 'on' : ''}" data-mood="">Everything</button>`;
      if (r.loading) { if (tries < 5) setTimeout(() => load(tries + 1), 3000); return; }
      status.textContent = r.total ? `${r.total} track${r.total === 1 ? '' : 's'}${r.total > r.pieces.length ? `, showing ${r.pieces.length}` : ''}.` : 'Nothing matches. Try other words.';
      w.body.querySelector('.fm-list').innerHTML = r.pieces.map((p) => `
        <li class="fm-piece" data-file="${esc(p.filename)}">
          <button class="iconbtn" data-act="play" title="Listen (from incompetech.com)">▶</button>
          <span class="fm-title"><b>${esc(p.title)}</b><br><span class="muted small">${esc(p.feel)}${p.instruments ? ` · ${esc(p.instruments)}` : ''}</span></span>
          <span class="muted small">${fmt(p.length)}</span>
          <button class="btn small" data-act="add">Add</button>
        </li>`).join('');
    } catch (e) { status.textContent = e.message; }
  };
  w.body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('mood' in b.dataset) { mood = b.dataset.mood; load(); return; }
    const li = b.closest('.fm-piece');
    if (!li) return;
    const file = li.dataset.file;
    if (b.dataset.act === 'play') {
      const same = preview?.file === file && !preview.audio.paused;
      stopPreview();
      w.body.querySelectorAll('[data-act=play]').forEach((x) => { x.textContent = '▶'; });
      if (same) return;
      const audio = new Audio(FILE_BASE + encodeURIComponent(file));
      audio.volume = 0.7;
      audio.play().catch(() => toast('Couldn’t play the preview. Is this device online?', true));
      preview = { file, audio };
      b.textContent = '◼';
    } else if (b.dataset.act === 'add') {
      b.disabled = true; b.textContent = 'Adding…';
      call(socket, 'audio:free:add', { filename: file, kind: w.body.querySelector('.fm-kind').value })
        .then(() => { b.textContent = 'Added'; }, (er) => { toast(er.message, true); b.disabled = false; b.textContent = 'Add'; });
    }
  });
  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 350); });
  load();
}

function stopPreview() {
  if (preview) { preview.audio.pause(); preview = null; }
}

/** Every credited track in the campaign, as text to paste into a video description or a campaign page. */
export function openCredits(tracks) {
  const list = tracks.filter((t) => t.credit);
  const w = openWindow('audio-credits', { title: 'Music credits', width: 520, height: 420 });
  const text = list.map((t) => t.credit).join('\n');
  w.body.innerHTML = list.length
    ? `<p class="muted small" style="margin-top:0">Free music needs its credit wherever you share it, like a recorded session. Copy these lines:</p>
       <textarea readonly rows="12" style="width:100%">${esc(text)}</textarea><button class="btn" data-copy>Copy</button>`
    : '<p class="muted">No free-music tracks in this campaign yet.</p>';
  w.body.querySelector('[data-copy]')?.addEventListener('click', () => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Select the text and copy it', true)));
}
