import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as CAL from '../shared/calendar.js';

const greg = CAL.cleanCalendar({ kind: 'gregorian' }, 'coc7');
const fan = CAL.cleanCalendar({ kind: 'fantasy' }, 'dnd5e');

test('real dates: weekdays, months, leap years and the 1920s', () => {
  const d = CAL.dateOf(greg, CAL.gregorianDay(1925, 0, 15));
  assert.deepEqual([d.year, d.month, d.date, d.weekdayName], [1925, 0, 15, 'Thursday']);
  assert.equal(CAL.formatDate(greg, CAL.gregorianDay(1925, 0, 15)), 'Thursday 15 January 1925');
  assert.equal(CAL.formatDate(greg, CAL.gregorianDay(1925, 0, 15), { short: true }), 'Thu 15 Jan 1925');
  assert.equal(CAL.monthDays(greg, 1924, 1), 29);
  assert.equal(CAL.monthDays(greg, 1900, 1), 28);
  assert.equal(CAL.monthDays(greg, 2000, 1), 29);
  assert.equal(CAL.dateOf(greg, CAL.gregorianDay(66, 5, 1)).year, 66, 'years before 100 work');
  for (const day of [-20000, -1, 0, 1, 20000]) assert.equal(CAL.dayFrom(greg, CAL.dateOf(greg, day)), day);
  assert.equal(CAL.dayFrom(greg, { year: 1925, month: 1, date: 31 }), CAL.gregorianDay(1925, 1, 28), 'the date is kept inside the month');
});

test('the moon: a known full moon and new moon', () => {
  assert.equal(CAL.moonOf(greg, CAL.gregorianDay(1925, 0, 9)).name, 'Full moon'); // 9 Jan 1925
  assert.equal(CAL.moonOf(greg, CAL.gregorianDay(2024, 3, 8)).name, 'New moon'); // the April 2024 eclipse
  // a mean moon, so within a day of the real one (full moon 9 January 1925, late evening)
  assert.deepEqual([8, 9, 10, 11].map((d) => CAL.moonMark(greg, CAL.gregorianDay(1925, 0, d))).filter(Boolean), ['full']);
  assert.equal(CAL.moonMark(greg, CAL.gregorianDay(1925, 0, 8)), null);
  assert.equal(CAL.moonOf(fan, 0).index, 0);
  assert.equal(CAL.moonMark(fan, 15), 'full');
  assert.equal(CAL.moonMark(fan, 29), 'new');
  assert.equal(CAL.moonOf(fan, 15).name, 'Full moon');
  assert.equal(CAL.moonOf(CAL.cleanCalendar({ kind: 'custom', def: { months: [{ name: 'A', days: 10 }], moon: 0 } }), 3), null);
});

test('fantasy and custom calendars count round the year', () => {
  const day = CAL.dayFrom(fan, { year: 1200, month: 11, date: 30 });
  assert.equal(CAL.formatDate(fan, day + 1), `${CAL.FANTASY.weekdays[(day + 1) % 7]} 1 Deepfrost, 1201 AL`);
  const custom = CAL.cleanCalendar({ kind: 'custom', def: { months: CAL.parseMonths('Long 40\nShort, 5'), weekdays: ['A', 'B', 'C'], era: 'X', moon: 9 } });
  assert.deepEqual(custom.def.months, [{ name: 'Long', days: 40 }, { name: 'Short', days: 5 }]);
  const d = CAL.dateOf(custom, 45 * 3 + 41);
  assert.deepEqual([d.year, d.month, d.date], [3, 1, 2]);
  assert.equal(CAL.dateOf(custom, -1).year, -1);
  assert.equal(CAL.monthGrid(custom, 0, 0).every((r) => r.length === 3), true);
  assert.throws(() => CAL.parseMonths('Nameless'), /name then its days/);
  assert.equal(CAL.monthGrid(greg, 1925, 0)[0].filter(Boolean)[0].date, 1);
  assert.equal(CAL.monthGrid(greg, 1925, 0)[0].findIndex(Boolean), 3, '1 Jan 1925 was a Thursday');
});

test('time passes, events are found, secret ones are kept from players', () => {
  const cal = CAL.cleanCalendar({ kind: 'gregorian', day: CAL.gregorianDay(1925, 0, 15), minute: 22 * 60 }, 'coc7');
  assert.deepEqual(CAL.advance(cal, { minutes: 180 }), { day: cal.day + 1, minute: 60 });
  assert.deepEqual(CAL.advance(cal, { days: -1 }), { day: cal.day - 1, minute: 22 * 60 });
  assert.equal(CAL.formatTime(0), 'midnight');
  assert.equal(CAL.formatTime(13 * 60 + 5), '1:05 pm');
  assert.equal(CAL.spanText(3 * 1440 + 120), '3 days and 2 hours');
  assert.equal(CAL.spanText(14 * 1440), '2 weeks');
  cal.events.push(CAL.cleanEvent({ title: 'Ship sails', day: cal.day + 2 }));
  cal.events.push(CAL.cleanEvent({ title: 'Ritual', day: cal.day + 3, secret: true }));
  cal.events.push(CAL.cleanEvent({ title: 'Leap day', day: CAL.gregorianDay(1924, 1, 29), yearly: true }));
  assert.deepEqual(CAL.eventsBetween(cal, cal.day, cal.day + 3).map((h) => h.event.title), ['Ship sails', 'Ritual']);
  assert.deepEqual(CAL.eventsOn(cal, CAL.gregorianDay(1925, 1, 28)).map((e) => e.title), ['Leap day'], '29 Feb repeats on the 28th');
  assert.equal(CAL.calendarFor(cal, false).events.some((e) => e.secret), false);
  assert.equal(CAL.upcoming(cal, cal.day, 2).length, 2);
  assert.throws(() => CAL.cleanEvent({ title: ' ' }), /name/);
});

test('defaults per game', () => {
  assert.equal(CAL.formatDate(greg, CAL.defaultCalendar('coc7').day), 'Thursday 15 January 1925');
  assert.equal(CAL.dateOf(fan, CAL.defaultCalendar('dnd5e').day).year, 1200);
  assert.equal(CAL.defaultCalendar('traveller').show, false);
  assert.equal(CAL.cleanCalendar({ kind: 'nope', events: [{ title: '' }, { title: 'ok', day: 3 }] }, 'dnd5e').kind, 'fantasy');
});
