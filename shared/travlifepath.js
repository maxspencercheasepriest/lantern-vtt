// Traveller life path: build a character step by step, term by term, with every roll made by the player.
// Pure and JSON-only (no functions in the state), so the browser can keep a half-built character in localStorage
// and the tests can drive it with made-up rolls. Careers, skills and kit come from the NPC generator's presets
// (shared/travnpc.js); the targets, tables, events and mishaps here are our own (mechanics only, our own words).
//
//   const s = newLife();
//   for (let need = nextStep(s); need.kind !== 'done'; need = nextStep(s)) apply(s, answer);
//     need = { kind: 'roll', dice: '2d6', dm, label, target? }   → answer: the total rolled, DM included
//     need = { kind: 'choose', label, options: [[value, text, note?]] } → answer: one of the values
//   toSheet(s) → a Traveller sheet's data.

import { CAREERS, SK, WEAPONS, CHARS } from './travnpc.js';

export const MAX_TERMS = 7;
const dmOf = (v) => Math.floor((Number(v) || 0) / 3) - 2;
const signed = (n) => (n >= 0 ? `+${n}` : `−${-n}`);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Where the character grew up: background skills at level 0 (how many = 3 + EDU DM, at least 1). */
export const HOMEWORLDS = {
  city: { name: 'Busy high-tech world', skills: ['computers', 'streetwise', 'carouse', 'grav', 'comms', 'admin'] },
  farm: { name: 'Farming world', skills: ['animals', 'survival', 'wheel', 'mechanic', 'navigation'] },
  water: { name: 'Water world', skills: ['seafarer', 'athEnd', 'survival', 'navigation', 'sensors'] },
  belt: { name: 'Asteroid habitat', skills: ['vacc', 'athDex', 'mechanic', 'smallCraft', 'sensors'] },
  frontier: { name: 'Frontier colony', skills: ['survival', 'slug', 'mechanic', 'animals', 'recon'] },
  hostile: { name: 'Hostile world (domes and suits)', skills: ['vacc', 'survival', 'life', 'athEnd', 'sensors'] },
  rich: { name: 'Rich core world', skills: ['carouse', 'diplomat', 'perform', 'admin', 'language'] },
  backwater: { name: 'Low-tech backwater', skills: ['archaic', 'animals', 'survival', 'blade', 'navigation'] },
};

/**
 * Each career's rolls: qual (to get in; null = anyone), surv (to come through a term), adv (promotion) as
 * [characteristic, target]; cash = how well it pays when you leave.
 */
export const LIFE = {
  pirate: { qual: ['END', 5], surv: ['DEX', 6], adv: ['INT', 7], cash: 1 },
  soldier: { qual: ['END', 5], surv: ['END', 5], adv: ['EDU', 7], cash: 1 },
  marine: { qual: ['END', 6], surv: ['END', 6], adv: ['EDU', 7], cash: 1 },
  navy: { qual: ['INT', 6], surv: ['INT', 5], adv: ['EDU', 7], cash: 1.5 },
  pilot: { qual: ['DEX', 6], surv: ['DEX', 6], adv: ['INT', 7], cash: 1.5 },
  trader: { qual: ['INT', 5], surv: ['EDU', 5], adv: ['INT', 7], cash: 2 },
  scout: { qual: ['INT', 5], surv: ['END', 7], adv: ['INT', 8], cash: 1 },
  engineer: { qual: ['EDU', 6], surv: ['EDU', 5], adv: ['INT', 7], cash: 1.5 },
  enforcer: { qual: ['END', 6], surv: ['END', 6], adv: ['INT', 7], cash: 1 },
  spy: { qual: ['INT', 7], surv: ['INT', 6], adv: ['INT', 7], cash: 1.5 },
  criminal: { qual: ['DEX', 5], surv: ['DEX', 6], adv: ['INT', 7], cash: 1.5 },
  noble: { qual: ['SOC', 10], surv: ['SOC', 5], adv: ['EDU', 7], cash: 3 },
  scientist: { qual: ['INT', 6], surv: ['EDU', 4], adv: ['EDU', 7], cash: 1.5 },
  medic: { qual: ['EDU', 7], surv: ['EDU', 4], adv: ['EDU', 8], cash: 2 },
  drifter: { qual: null, surv: ['END', 6], adv: ['INT', 8], cash: 0.5 },
  entertainer: { qual: ['DEX', 6], surv: ['INT', 5], adv: ['INT', 7], cash: 1.5 },
  official: { qual: ['SOC', 6], surv: ['EDU', 4], adv: ['EDU', 7], cash: 1.5 },
};
/** Who takes you when you're drafted (1D). */
export const DRAFT = ['soldier', 'marine', 'navy', 'scout', 'enforcer', 'pilot'];
const CASH = [500, 1000, 2000, 5000, 10000, 20000, 40000];
const BENEFITS = ['+1 INT', '+1 EDU', 'Weapon', 'Armour', 'A Contact', 'Ship share', '+1 SOC'];

/** 2D events in a term (our own). */
export const EVENTS = [
  [2, 'A brush with death leaves its mark (−1 END), and someone to blame: a Rival.'],
  [3, 'You cross the wrong person and make an Enemy.'],
  [4, 'A long, quiet posting. You pick up some Carouse.'],
  [5, 'A setback or scandal: −1 to promotion this term.'],
  [6, 'You make a useful Contact.'],
  [7, 'Life goes on, and the work teaches you: an extra skill roll.'],
  [8, 'An old hand takes you under their wing: +1 to promotion this term.'],
  [9, 'Hard work and harder training: +1 END.'],
  [10, 'You make an Ally who would do a lot for you.'],
  [11, 'A lucky break: an extra benefit roll when you leave.'],
  [12, 'Outstanding service: you are promoted this term without a roll.'],
];
/** 1D mishaps when a survival roll fails (our own): the career ends. */
export const MISHAPS = [
  'Badly hurt (−1 STR, −1 END).',
  'Blamed for something you didn\'t do: you gain an Enemy.',
  'Your unit or ship is lost and you\'re one of the few who walk away (−1 END).',
  'A quarrel with a superior ends with you out of the door, and a Rival.',
  'Pushed out by politics, but you keep a Contact from it.',
  'Hurt, though you mostly recover (−1 DEX).',
];

const CAREER_IDS = Object.keys(LIFE);
const skillName = (k) => SK[k]?.name || k;
const charAdd = (txt) => /^\+1 (STR|DEX|END|INT|EDU|SOC)$/.exec(txt)?.[1];

/** The three skill tables of a career: personal (+1 to characteristics), service and specialist. */
export function tablesFor(career) {
  const c = CAREERS[career];
  const chars = [...new Set([...(c.prime || []), 'END', 'DEX', 'INT', 'EDU', 'STR'])].filter((k) => !(c.low || []).includes(k) || k === 'END').slice(0, 6);
  const pad = (list) => Array.from({ length: 6 }, (_, i) => list[i % list.length]);
  return {
    personal: { name: 'Personal development', rows: pad(chars).map((k) => `+1 ${k}`) },
    service: { name: 'Service skills', rows: pad([...c.core, ...c.pool.slice(0, 3)]).map(skillName) },
    specialist: { name: 'Specialist skills', rows: pad(c.pool.slice(3).length ? c.pool.slice(3) : c.pool).map(skillName) },
  };
}
export const rankTitle = (career, rank) => CAREERS[career].ranks[rank === 0 ? 0 : rank <= 2 ? 1 : rank <= 4 ? 2 : 3];

export function newLife() {
  return {
    phase: 'chars', chars: {}, homeworld: null, background: 0, skills: {}, careers: [], current: null,
    terms: 0, age: 18, cash: 0, tried: [], cashRolls: 0, benefits: [], people: [], log: [], pending: {}, drafted: false,
  };
}

const charVal = (s, k) => s.chars[k] ?? 7;
const addChar = (s, k, n) => { s.chars[k] = clamp(charVal(s, k) + n, 0, 15); };
const addSkill = (s, name, { atZero = false } = {}) => {
  if (atZero) { if (!(name in s.skills)) s.skills[name] = 0; return `${name} 0`; }
  s.skills[name] = name in s.skills ? Math.min(6, s.skills[name] + 1) : 1;
  return `${name} ${s.skills[name]}`;
};
const cur = (s) => s.careers[s.careers.length - 1];
const say = (s, text) => s.log.push(text);

/** What the player has to do next. */
export function nextStep(s) {
  const c = cur(s);
  switch (s.phase) {
    case 'chars': {
      const k = CHARS[Object.keys(s.chars).length];
      return { kind: 'roll', dice: '2d6', dm: 0, label: `Characteristic: ${k}` };
    }
    case 'homeworld':
      return { kind: 'choose', label: 'Where did you grow up?', options: Object.entries(HOMEWORLDS).map(([k, h]) => [k, h.name, h.skills.map(skillName).join(', ')]) };
    case 'background': {
      const h = HOMEWORLDS[s.homeworld];
      return { kind: 'choose', label: `Background skill (${s.background} left)`, options: h.skills.map(skillName).filter((n) => !(n in s.skills)).map((n) => [n, n]) };
    }
    case 'career': {
      const tried = new Set([...s.careers.map((x) => x.id), ...s.tried]);
      const n = s.careers.length;
      return {
        kind: 'choose', label: n ? 'Pick your next career' : 'Pick a career',
        options: CAREER_IDS.filter((id) => !tried.has(id) || id === 'drifter').map((id) => {
          const q = LIFE[id].qual;
          return [id, CAREERS[id].name, q ? `to get in: ${q[0]} ${q[1]}+${n ? `, −${n} for earlier careers` : ''}` : 'anyone can drift'];
        }),
      };
    }
    case 'qualify': {
      const [k, t] = LIFE[s.pending.career].qual;
      const dm = dmOf(charVal(s, k)) - s.careers.length;
      return { kind: 'roll', dice: '2d6', dm, target: t, label: `Get into ${CAREERS[s.pending.career].name}: ${k} ${t}+` };
    }
    case 'rejected':
      return { kind: 'choose', label: 'Turned down. What now?', options: [['drifter', 'Drift for a while', 'join the Drifters'], ...(s.drafted ? [] : [['draft', 'Take the draft', 'roll 1D for who takes you']])] };
    case 'draft':
      return { kind: 'roll', dice: '1d6', dm: 0, label: 'The draft' };
    case 'table': {
      const T = tablesFor(c.id);
      return { kind: 'choose', label: `Term ${c.terms + 1} in ${CAREERS[c.id].name}: pick a skill table${s.pending.extra ? ' (an extra roll)' : ''}`, options: Object.entries(T).map(([k, t]) => [k, t.name, t.rows.join(', ')]) };
    }
    case 'skill': {
      const t = tablesFor(c.id)[s.pending.table];
      return { kind: 'roll', dice: '1d6', dm: 0, label: `${t.name} (${CAREERS[c.id].name})` };
    }
    case 'survival': {
      const [k, t] = LIFE[c.id].surv;
      return { kind: 'roll', dice: '2d6', dm: dmOf(charVal(s, k)), target: t, label: `Survive the term: ${k} ${t}+` };
    }
    case 'mishap':
      return { kind: 'roll', dice: '1d6', dm: 0, label: 'Mishap' };
    case 'event':
      return { kind: 'roll', dice: '2d6', dm: 0, label: 'What happened this term' };
    case 'advance': {
      const [k, t] = LIFE[c.id].adv;
      return { kind: 'roll', dice: '2d6', dm: dmOf(charVal(s, k)) + (s.pending.advDm || 0), target: t, label: `Promotion: ${k} ${t}+` };
    }
    case 'ageing':
      return { kind: 'roll', dice: '2d6', dm: -s.terms, label: `Ageing (−${s.terms} for ${s.terms} terms)` };
    case 'stay': {
      const can = s.terms < MAX_TERMS && !s.pending.forced;
      return { kind: 'choose', label: s.pending.forced ? 'Your career is over' : 'Another term?', options: [...(can ? [['stay', `Stay in ${CAREERS[c.id].name}`, `term ${c.terms + 1}, age ${s.age}–${s.age + 4}`]] : []), ['leave', 'Leave and muster out', `${musterRolls(s)} benefit rolls`]] };
    }
    case 'muster': {
      const left = s.pending.rolls;
      return { kind: 'choose', label: `Mustering out of ${CAREERS[c.id].name}: ${left} roll${left > 1 ? 's' : ''} left`, options: [...(s.cashRolls < 3 ? [['cash', 'Cash', `up to Cr${(CASH[5] * LIFE[c.id].cash).toLocaleString('en-GB')}`]] : []), ['benefit', 'Benefit', BENEFITS.slice(0, 6).join(', ')]] };
    }
    case 'musterroll': {
      const dm = s.pending.kind === 'benefit' && c.rank >= 5 ? 1 : 0;
      return { kind: 'roll', dice: '1d6', dm, label: s.pending.kind === 'cash' ? 'Mustering out: cash' : 'Mustering out: benefit' };
    }
    case 'next':
      return { kind: 'choose', label: 'What next?', options: [...(s.terms < MAX_TERMS ? [['career', 'Try another career', `age ${s.age}`]] : []), ['done', 'Finish: start adventuring', '']] };
    default:
      return { kind: 'done' };
  }
}

function musterRolls(s) {
  const c = cur(s);
  return Math.max(0, c.terms - (c.mishap ? 1 : 0)) + (c.rank >= 3 ? 1 : 0) + (c.bonusBenefit || 0);
}

function startCareer(s, id, how) {
  s.careers.push({ id, terms: 0, rank: 0, mishap: false, bonusBenefit: 0 });
  const first = s.careers.length === 1;
  const service = tablesFor(id).service.rows;
  if (first) { for (const n of new Set(service)) addSkill(s, n, { atZero: true }); say(s, `${how} ${CAREERS[id].name}. Basic training: ${[...new Set(service)].join(', ')} at 0.`); }
  else { const n = service.find((x) => !(x in s.skills)) || service[0]; addSkill(s, n, { atZero: true }); say(s, `${how} ${CAREERS[id].name}. Basic training: ${n} 0.`); }
  s.phase = 'table'; s.pending = {};
}

function applyRow(s, text) {
  const k = charAdd(text);
  return k ? (addChar(s, k, 1), `${k} ${s.chars[k]}`) : addSkill(s, text);
}

function endTerm(s) {
  const c = cur(s);
  c.terms++; s.terms++; s.age += 4;
  s.phase = s.terms >= 4 ? 'ageing' : 'stay';
}

/** Apply the player's answer to the step nextStep() asked for. Throws on an answer that doesn't fit. */
export function apply(s, answer) {
  const need = nextStep(s);
  if (need.kind === 'done') throw new Error('This character is finished');
  if (need.kind === 'choose' && !need.options.some(([v]) => v === answer)) throw new Error('Pick one of the options');
  const total = Math.round(Number(answer));
  if (need.kind === 'roll' && !Number.isFinite(total)) throw new Error('That roll needs a number');
  const pass = need.target != null && total >= need.target;
  const c = cur(s);
  switch (s.phase) {
    case 'chars': {
      const k = CHARS[Object.keys(s.chars).length];
      s.chars[k] = clamp(total, 2, 12);
      if (Object.keys(s.chars).length === 6) { say(s, `Characteristics: ${CHARS.map((x) => `${x} ${s.chars[x]}`).join(', ')}.`); s.phase = 'homeworld'; }
      break;
    }
    case 'homeworld':
      s.homeworld = answer; s.background = Math.max(1, 3 + dmOf(s.chars.EDU));
      say(s, `Grew up: ${HOMEWORLDS[answer].name}.`);
      s.phase = 'background';
      break;
    case 'background':
      addSkill(s, answer, { atZero: true });
      if (--s.background <= 0 || !nextStepOptions(s)) { say(s, `Background skills: ${Object.keys(s.skills).join(', ')} at 0.`); s.phase = 'career'; }
      break;
    case 'career':
      if (!LIFE[answer].qual) startCareer(s, answer, 'Took to the road:');
      else { s.pending = { career: answer }; s.phase = 'qualify'; }
      break;
    case 'qualify':
      if (pass) startCareer(s, s.pending.career, `Rolled ${total} and joined`);
      else { say(s, `Rolled ${total}: turned down by ${CAREERS[s.pending.career].name}.`); s.tried.push(s.pending.career); s.phase = 'rejected'; }
      break;
    case 'rejected':
      if (answer === 'drifter') startCareer(s, 'drifter', 'Took to the road:');
      else s.phase = 'draft';
      break;
    case 'draft':
      s.drafted = true;
      startCareer(s, DRAFT[clamp(total, 1, 6) - 1], `Drafted (${total}) into`);
      break;
    case 'table':
      s.pending.table = answer; s.phase = 'skill';
      break;
    case 'skill': {
      const row = tablesFor(c.id)[s.pending.table].rows[clamp(total, 1, 6) - 1];
      say(s, `${tablesFor(c.id)[s.pending.table].name} (${total}): ${applyRow(s, row)}.`);
      const after = s.pending.after;
      s.pending = { advDm: s.pending.advDm };
      if (after === 'endterm') endTerm(s); // the extra roll a promotion gives ends the term
      else s.phase = after || 'survival';
      break;
    }
    case 'survival':
      if (pass) { s.phase = 'event'; break; }
      say(s, `Rolled ${total} to survive: a mishap.`);
      s.phase = 'mishap';
      break;
    case 'mishap': {
      const i = clamp(total, 1, 6) - 1;
      say(s, `Mishap: ${MISHAPS[i]} Your career ends.`);
      if (i === 0) { addChar(s, 'STR', -1); addChar(s, 'END', -1); }
      if (i === 1) s.people.push('Enemy (blamed you for something)');
      if (i === 2) addChar(s, 'END', -1);
      if (i === 3) s.people.push('Rival (a former superior)');
      if (i === 4) s.people.push(`Contact (from ${CAREERS[c.id].name})`);
      if (i === 5) addChar(s, 'DEX', -1);
      c.mishap = true; s.pending = { forced: true };
      endTerm(s);
      break;
    }
    case 'event': {
      const t = clamp(total, 2, 12);
      say(s, `Event (${t}): ${EVENTS[t - 2][1]}`);
      const p = s.pending;
      if (t === 2) { addChar(s, 'END', -1); s.people.push('Rival'); }
      if (t === 3) s.people.push('Enemy');
      if (t === 4) addSkill(s, 'Carouse', { atZero: true });
      if (t === 5) p.advDm = (p.advDm || 0) - 1;
      if (t === 6) s.people.push(`Contact (from ${CAREERS[c.id].name})`);
      if (t === 8) p.advDm = (p.advDm || 0) + 1;
      if (t === 9) addChar(s, 'END', 1);
      if (t === 10) s.people.push('Ally');
      if (t === 11) c.bonusBenefit = (c.bonusBenefit || 0) + 1;
      if (t === 7) { p.extra = true; p.after = 'advance'; s.phase = 'table'; break; }
      if (t === 12) promote(s);
      else s.phase = 'advance';
      break;
    }
    case 'advance':
      if (pass) promote(s);
      else { say(s, `Promotion (${total}): not this time.`); endTerm(s); }
      break;
    case 'ageing': {
      if (total <= 0) {
        const lost = ['STR', ...(total <= -3 ? ['DEX'] : []), ...(total <= -5 ? ['END'] : [])];
        lost.forEach((k) => addChar(s, k, -1));
        say(s, `Ageing (${total}): the years tell (−1 ${lost.join(', −1 ')}).`);
      } else say(s, `Ageing (${total}): still in good shape.`);
      s.phase = 'stay';
      break;
    }
    case 'stay':
      if (answer === 'stay') { s.phase = 'table'; s.pending = {}; break; }
      s.pending = { rolls: musterRolls(s) };
      say(s, `Left ${CAREERS[c.id].name} after ${c.terms} term${c.terms > 1 ? 's' : ''} as ${rankTitle(c.id, c.rank)}.`);
      s.phase = s.pending.rolls ? 'muster' : 'next';
      break;
    case 'muster':
      s.pending.kind = answer; s.phase = 'musterroll';
      break;
    case 'musterroll': {
      const i = clamp(total, 1, 7) - 1;
      if (s.pending.kind === 'cash') {
        const cr = Math.round(CASH[Math.min(i, 5)] * LIFE[c.id].cash);
        s.cash += cr; s.cashRolls++;
        say(s, `Mustering out (${total}): Cr${cr.toLocaleString('en-GB')}.`);
      } else {
        const b = BENEFITS[i];
        const k = charAdd(b);
        if (k) addChar(s, k, 1);
        else if (b === 'A Contact') s.people.push(`Contact (from ${CAREERS[c.id].name})`);
        else s.benefits.push(b === 'Weapon' || b === 'Armour' ? `${b}:${c.id}` : b);
        say(s, `Mustering out (${total}): ${b === 'Weapon' || b === 'Armour' ? `${b.toLowerCase()} from ${CAREERS[c.id].name}` : b}.`);
      }
      s.pending.rolls--;
      s.phase = s.pending.rolls > 0 ? 'muster' : 'next';
      break;
    }
    case 'next':
      if (answer === 'done') { s.phase = 'done'; say(s, `Ready to travel at age ${s.age}.`); }
      else { s.phase = 'career'; s.pending = {}; }
      break;
    default:
  }
  return s;
}

function nextStepOptions(s) { return HOMEWORLDS[s.homeworld].skills.map(skillName).some((n) => !(n in s.skills)); }

function promote(s) {
  const c = cur(s);
  c.rank++;
  say(s, `Promoted to ${rankTitle(c.id, c.rank)} (rank ${c.rank}): an extra skill roll.`);
  s.pending = { extra: true, after: 'endterm' };
  s.phase = 'table';
}

/** The character so far as Traveller sheet data (works part-way too). */
export function toSheet(s, base = {}) {
  const last = cur(s);
  const careerText = s.careers.map((c) => `${CAREERS[c.id].name}: ${rankTitle(c.id, c.rank)} (${c.terms} term${c.terms === 1 ? '' : 's'})`).join('; ');
  const weapons = [];
  let armour = '', protection = 0;
  for (const b of s.benefits) {
    const [kind, id] = b.split(':');
    if (kind === 'Weapon') { const w = CAREERS[id].weapons.at(-1)[0]; if (!weapons.some((x) => x.name === w)) weapons.push({ name: w, damage: WEAPONS[w][0], skill: WEAPONS[w][1] }); }
    if (kind === 'Armour') { const key = CAREERS[id].armour.at(-1); const A = { none: ['', 0], jack: ['Jack', 1], mesh: ['Mesh', 2], flak: ['Flak jacket', 3], vacc: ['Vacc suit', 4], cloth: ['Cloth', 5], hostile: ['Hostile environment suit', 6], combat: ['Combat armour', 13] }[key]; if (A[1] > protection) [armour, protection] = A; }
  }
  const charOf = (name) => Object.values(SK).find((x) => x.name === name)?.char || 'INT';
  return {
    ...base,
    species: 'Human', age: s.age, career: careerText || (last ? '' : 'No career yet'),
    chars: Object.fromEntries(CHARS.map((k) => [k, { max: charVal(s, k), cur: charVal(s, k) }])),
    psi: { max: 0, cur: 0 },
    skills: Object.entries(s.skills).map(([name, level]) => ({ name, level, char: charOf(name) })).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)),
    weapons: weapons.length ? weapons : [{ name: 'Unarmed', damage: '1d6', skill: 'Melee (Unarmed)' }],
    armour, protection,
    credits: `Cr${s.cash.toLocaleString('en-GB')}`,
    equipment: s.benefits.filter((b) => !b.includes(':')).join(', '),
    notes: [...(s.people.length ? [`People: ${s.people.join('; ')}.`] : []), 'Life so far:', ...s.log.map((l) => `• ${l}`)].join('\n'),
  };
}
