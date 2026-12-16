// The in-game calendar (shared/calendar.js): the world's date and time on the map for everyone, and a Calendar
// window with a month grid and events. The GM moves time on, sets the date, adds events (secret ones stay theirs)
// and picks the calendar (real dates for the 1920s, the fantasy reckoning, or their own). Server: calendar:* events.
import { $, esc, store, call, toast, openWindow, getWindow } from './util.js';
import { renderMarkdown } from './markdown.js';
import * as CAL from '../../shared/calendar.js';

let socket;
let cal = null;
// what the window is looking at
const view = { year: 0, month: 0, sel: null, edit: null, settings: false };

export function initCalendar(s) {
  socket = s;
  const chip = document.createElement('button');
  chip.id = 'calendar-chip';
  chip.className = 'calendar-chip';
  chip.type = 'button';
  chip.hidden = true;
  $('.stage').append(chip);
  chip.addEventListener('click', () => openCalendar());
  socket.on('calendar', (c) => {
    cal = c;
    renderChip();
    if (getWindow('calendar')) renderWindow();
  });
  store.on('settings', renderChip);
}

function renderChip() {
  const chip = $('#calendar-chip');
  if (!chip) return;
  chip.hidden = !cal || !cal.show;
  if (chip.hidden) return;
  const moon = CAL.moonOf(cal, cal.day);
  const today = CAL.eventsOn(cal, cal.day);
  chip.innerHTML = `<span class="cc-date">📅 ${esc(CAL.formatDate(cal, cal.day))}</span>`
    + (cal.showTime ? `<span class="cc-time">${esc(CAL.formatTime(cal.minute))}</span>` : '')
    + (moon ? `<span class="cc-moon" title="${esc(moon.name)}">${moon.icon}</span>` : '')
    + (today.length ? `<span class="cc-ev" title="${esc(today.map((e) => e.title).join(', '))}">★ ${today.length}</span>` : '');
  chip.title = `${CAL.partOfDay(cal.minute)}${moon ? ` · ${moon.name}` : ''}${today.length ? ` · Today: ${today.map((e) => e.title).join(', ')}` : ''} · Open the calendar`;
}

/** Opens the Calendar window on the current month (also from the Scene tab). */
export function openCalendar() {
  if (!cal) return;
  const w = openWindow('calendar', { title: '📅 Calendar', width: 560, height: 680 });
  if (!w.existed) {
    const d = CAL.dateOf(cal, cal.day);
    Object.assign(view, { year: d.year, month: d.month, sel: cal.day, edit: null, settings: false });
    w.body.classList.add('cal-win');
    w.body.addEventListener('click', onClick);
    w.body.addEventListener('submit', onSubmit);
    w.body.addEventListener('change', onChange);
  }
  renderWindow();
}

const send = (evt, p) => call(socket, evt, p).catch((e) => { toast(e.message, true); throw e; });

function goTo(day) {
  const d = CAL.dateOf(cal, day);
  Object.assign(view, { year: d.year, month: d.month, sel: day });
}

function shiftMonth(n) {
  const months = CAL.defOf(cal).months.length;
  let m = view.month + n, y = view.year;
  while (m < 0) { m += months; y--; }
  while (m >= months) { m -= months; y++; }
  Object.assign(view, { year: y, month: m });
}

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const gm = store.isGM;
  if (act === 'prev') shiftMonth(-1);
  else if (act === 'next') shiftMonth(1);
  else if (act === 'prev-year') view.year--;
  else if (act === 'next-year') view.year++;
  else if (act === 'today') goTo(cal.day);
  else if (act === 'day') { view.sel = Number(b.dataset.day); view.edit = null; }
  else if (act === 'goto') goTo(Number(b.dataset.day));
  else if (act === 'settings') view.settings = !view.settings;
  else if (gm && act === 'pass') {
    const [days, minutes] = b.dataset.span.split(':').map(Number);
    send('calendar:advance', { days, minutes }).then(() => goTo(cal.day)).catch(() => {});
    return;
  } else if (gm && act === 'make-today') {
    send('calendar:set', { day: view.sel, announce: $('#cal-tell', e.currentTarget)?.checked !== false }).catch(() => {});
    return;
  } else if (gm && act === 'new-event') view.edit = 'new';
  else if (gm && act === 'edit') view.edit = b.dataset.id;
  else if (gm && act === 'cancel') view.edit = null;
  else if (gm && act === 'del') {
    const ev = cal.events.find((x) => x.id === b.dataset.id);
    if (ev && confirm(`Remove “${ev.title}” from the calendar?`)) send('calendar:event:delete', { id: ev.id }).catch(() => {});
    return;
  } else if (gm && act === 'copy-def') {
    send('calendar:set', { kind: 'custom', def: CAL.FANTASY }).then(() => goTo(cal.day)).catch(() => {});
    return;
  } else return;
  renderWindow();
}

function onChange(e) {
  if (!store.isGM) return;
  const t = e.target;
  if (t.id === 'cal-kind') {
    if (!confirm('Switch calendars? The date moves to that calendar’s usual start; events keep their day numbers.')) { t.value = cal.kind; return; }
    send('calendar:set', { kind: t.value }).then(() => goTo(cal.day)).catch(() => {});
  } else if (t.id === 'cal-show') send('calendar:set', { show: t.checked }).catch(() => {});
  else if (t.id === 'cal-showtime') send('calendar:set', { showTime: t.checked }).catch(() => {});
}

function onSubmit(e) {
  e.preventDefault();
  if (!store.isGM) return;
  const f = e.target;
  const v = (n) => f.elements[n]?.value;
  if (f.dataset.form === 'event') {
    const p = { title: v('title'), text: v('text'), day: view.sel, secret: f.elements.secret.checked, yearly: f.elements.yearly.checked, color: f.elements.usecolor.checked ? v('color') : null };
    if (view.edit !== 'new') p.id = view.edit;
    send('calendar:event:save', p).then(() => { view.edit = null; renderWindow(); }).catch(() => {});
  } else if (f.dataset.form === 'pass') {
    const days = Number(v('days')) || 0, minutes = (Number(v('hours')) || 0) * 60 + (Number(v('mins')) || 0);
    send('calendar:advance', { days, minutes }).then(() => goTo(cal.day)).catch(() => {});
  } else if (f.dataset.form === 'date') {
    const [hh, mm] = String(v('time') || '0:0').split(':').map(Number);
    send('calendar:set', { date: { year: Number(v('year')), month: Number(v('month')), date: Number(v('date')) }, minute: (hh || 0) * 60 + (mm || 0), announce: f.elements.announce.checked })
      .then(() => goTo(cal.day)).catch(() => {});
  } else if (f.dataset.form === 'def') {
    let months;
    try { months = CAL.parseMonths(v('months')); } catch (er) { toast(er.message, true); return; }
    const weekdays = String(v('weekdays') || '').split(',').map((x) => x.trim()).filter(Boolean);
    send('calendar:set', { def: { months, weekdays, era: v('era'), moon: Number(v('moon')) || 0 } }).then(() => goTo(cal.day)).catch(() => {});
  }
}

const SPANS = [['+10 min', '0:10'], ['+1 hour', '0:60'], ['+8 hours', '0:480'], ['+1 day', '1:0'], ['+1 week', '7:0']];

function renderWindow() {
  const w = getWindow('calendar');
  if (!w || !cal) return;
  const gm = store.isGM;
  const def = CAL.defOf(cal);
  const moon = CAL.moonOf(cal, cal.day);
  const days = Math.max(1, CAL.monthDays(cal, view.year, view.month));
  const grid = CAL.monthGrid(cal, view.year, view.month);
  const headDays = def.weekdays.map((d) => `<th title="${esc(d)}">${esc(d.slice(0, 2))}</th>`).join('');
  const cells = grid.map((row) => `<tr>${row.map((c) => {
    if (!c) return '<td class="pad"></td>';
    const evs = CAL.eventsOn(cal, c.day);
    const mm = CAL.moonMark(cal, c.day);
    const mark = mm ? `<i class="moon" title="${mm === 'full' ? 'Full moon' : 'New moon'}">${mm === 'full' ? '🌕' : '🌑'}</i>` : '';
    const cls = [c.day === cal.day ? 'now' : '', c.day === view.sel ? 'sel' : '', c.day < cal.day ? 'past' : ''].join(' ');
    return `<td class="${cls}"><button type="button" data-act="day" data-day="${c.day}"><b>${c.date}</b>${mark}${evs.slice(0, 2).map((ev) => `<span class="ev ${ev.secret ? 'secret' : ''}" style="${ev.color ? `--ev:${ev.color}` : ''}">${esc(ev.title)}</span>`).join('')}${evs.length > 2 ? `<span class="more">+${evs.length - 2}</span>` : ''}</button></td>`;
  }).join('')}</tr>`).join('');

  const selEvents = view.sel == null ? [] : CAL.eventsOn(cal, view.sel);
  const editing = view.edit === 'new' ? {} : cal.events.find((x) => x.id === view.edit);
  const evForm = gm && editing ? `
    <form class="cal-form" data-form="event">
      <input name="title" placeholder="What happens (e.g. The Carlyle expedition sails)" value="${esc(editing.title || '')}" maxlength="80" required>
      <textarea name="text" rows="3" placeholder="Notes (optional; Markdown works)">${esc(editing.text || '')}</textarea>
      <div class="row wrap">
        <label class="small"><input type="checkbox" name="secret" ${editing.secret ? 'checked' : ''}> Secret (GM only)</label>
        <label class="small"><input type="checkbox" name="yearly" ${editing.yearly ? 'checked' : ''}> Every year</label>
        <label class="small"><input type="checkbox" name="usecolor" ${editing.color ? 'checked' : ''}> Colour <input type="color" name="color" value="${esc(editing.color || '#e0a040')}"></label>
      </div>
      <div class="row"><button class="btn primary" type="submit">${view.edit === 'new' ? 'Add event' : 'Save'}</button><button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>
    </form>` : '';

  const soon = CAL.upcoming(cal, cal.day, 6);
  const selDate = view.sel == null ? null : CAL.dateOf(cal, view.sel);
  const timeVal = `${String(Math.floor(cal.minute / 60)).padStart(2, '0')}:${String(cal.minute % 60).padStart(2, '0')}`;
  const now = CAL.dateOf(cal, cal.day);

  w.body.innerHTML = `
    <div class="cal-now">
      <div><div class="cal-big">${esc(CAL.formatDate(cal, cal.day))}</div>
        <div class="muted small">${cal.showTime ? `${esc(CAL.formatTime(cal.minute))} · ${CAL.partOfDay(cal.minute)}` : ''}${moon ? `${cal.showTime ? ' · ' : ''}${moon.icon} ${esc(moon.name)}` : ''}</div></div>
      ${gm ? '<button class="btn ghost small" type="button" data-act="settings" title="Calendar, date and display">⚙</button>' : ''}
    </div>
    ${gm ? `<div class="cal-pass">Time passes: ${SPANS.map(([l, sp]) => `<button class="btn small" type="button" data-act="pass" data-span="${sp}">${l}</button>`).join('')}
      <form data-form="pass" class="cal-pass-form" title="Any amount (negative goes back)"><input name="days" type="number" placeholder="days" aria-label="Days"><input name="hours" type="number" placeholder="hours" aria-label="Hours"><input name="mins" type="number" placeholder="min" aria-label="Minutes"><button class="btn small" type="submit">Pass</button></form></div>` : ''}
    ${gm && view.settings ? `
    <div class="cal-settings">
      <label class="f">Calendar <select id="cal-kind">${Object.entries(CAL.KINDS).map(([k, l]) => `<option value="${k}" ${k === cal.kind ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${cal.kind === 'fantasy' ? '<p class="muted small">Twelve months of 30 days and a 30-day moon. <button class="btn small" type="button" data-act="copy-def">Copy and change it…</button></p>' : ''}
      ${cal.kind === 'custom' ? `<form data-form="def" class="cal-form">
        <label class="f">Months, one a line: name and days<textarea name="months" rows="5">${esc(CAL.monthsToText(def))}</textarea></label>
        <label class="f">Days of the week, with commas<input name="weekdays" value="${esc(def.weekdays.join(', '))}"></label>
        <div class="row"><label class="f">After the year<input name="era" value="${esc(def.era)}" maxlength="12" placeholder="e.g. AL"></label>
        <label class="f">Moon cycle (days, 0 = none)<input name="moon" type="number" min="0" max="400" value="${def.moon}"></label></div>
        <button class="btn" type="submit">Save the calendar</button></form>` : ''}
      <form data-form="date" class="cal-form">
        <div class="row wrap"><label class="f">Date<input name="date" type="number" min="1" max="400" value="${now.date}" style="width:64px"></label>
        <label class="f">Month<select name="month">${def.months.map((m, i) => `<option value="${i}" ${i === now.month ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <label class="f">Year<input name="year" type="number" value="${now.year}" style="width:90px"></label>
        <label class="f">Time<input name="time" type="time" value="${timeVal}"></label></div>
        <div class="row"><label class="small"><input type="checkbox" name="announce" checked> Tell the table in chat</label><button class="btn" type="submit">Set the date</button></div>
      </form>
      <label class="small"><input type="checkbox" id="cal-show" ${cal.show ? 'checked' : ''}> Show the date on the map for everyone</label>
      <label class="small"><input type="checkbox" id="cal-showtime" ${cal.showTime ? 'checked' : ''}> Keep the time of day</label>
    </div>` : ''}
    <div class="cal-nav">
      <button class="btn ghost small" type="button" data-act="prev-year" title="A year back">«</button>
      <button class="btn ghost small" type="button" data-act="prev" title="The month before">‹</button>
      <b>${esc(def.months[view.month]?.name || '')} ${esc(CAL.yearText(cal, view.year))}</b>
      <button class="btn ghost small" type="button" data-act="next" title="The month after">›</button>
      <button class="btn ghost small" type="button" data-act="next-year" title="A year on">»</button>
      <button class="btn ghost small" type="button" data-act="today">Today</button>
    </div>
    <table class="cal-grid" aria-label="${days} days"><thead><tr>${headDays}</tr></thead><tbody>${cells}</tbody></table>
    ${selDate ? `
    <div class="cal-day">
      <div class="cal-day-hd"><b>${esc(CAL.formatDate(cal, view.sel))}</b>${view.sel === cal.day ? ' <span class="tag">today</span>' : ''}
        ${gm && view.sel !== cal.day ? `<span class="row"><label class="small"><input type="checkbox" id="cal-tell" checked> tell the table</label><button class="btn small" type="button" data-act="make-today">Make this today</button></span>` : ''}</div>
      ${selEvents.map((ev) => `<div class="cal-ev ${ev.secret ? 'secret' : ''}" style="${ev.color ? `--ev:${ev.color}` : ''}">
        <div class="cal-ev-hd"><b>${esc(ev.title)}</b>${ev.yearly ? ' <span class="tag">yearly</span>' : ''}${ev.secret ? ' <span class="tag">secret</span>' : ''}
          ${gm ? `<span class="tools"><button type="button" data-act="edit" data-id="${esc(ev.id)}" title="Change">✎</button><button type="button" data-act="del" data-id="${esc(ev.id)}" title="Remove">✕</button></span>` : ''}</div>
        ${ev.text ? `<div class="md small">${renderMarkdown(ev.text)}</div>` : ''}</div>`).join('') || (editing ? '' : '<p class="muted small">Nothing on this day.</p>')}
      ${evForm}
      ${gm && !editing ? '<button class="btn small" type="button" data-act="new-event">+ Add an event on this day</button>' : ''}
    </div>` : ''}
    <div class="cal-soon"><h4>Coming up</h4>${soon.length ? soon.map((h) => `<button type="button" class="cal-soon-row" data-act="goto" data-day="${h.day}"><span>${esc(CAL.formatDate(cal, h.day, { short: true }))}</span><b>${esc(h.event.title)}</b>${h.day === cal.day ? '<span class="tag">today</span>' : `<span class="muted small">in ${CAL.spanText((h.day - cal.day) * CAL.DAY_MINUTES)}</span>`}</button>`).join('') : '<p class="muted small">Nothing in the next year.</p>'}</div>`;
}
