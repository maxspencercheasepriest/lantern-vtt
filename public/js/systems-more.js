// More character sheets: Fate, Year Zero (generic and Vaesen-style), 2d20, and three small fun games.
// Same contract as systems.js (defaults, rows, render, roll, bar, initMod). defaults({ setting }) may use the
// campaign's setting (shared/settings.js) to pick a template. Mechanics only, in our own words.
import { esc } from './util.js';
import { get, inp, numInp, area, sel, field, rollBtn, signed, portrait, expr, check } from './sheetkit.js';

const ladder = { 8: 'Legendary', 7: 'Epic', 6: 'Fantastic', 5: 'Superb', 4: 'Great', 3: 'Good', 2: 'Fair', 1: 'Average', 0: 'Mediocre', '-1': 'Poor', '-2': 'Terrible' };
const LADDER_OPTS = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), `${signed(n)} ${ladder[n]}`]);
const boxes = (d, path, n) => `<span class="track">${Array.from({ length: n }, (_, i) =>
  `<label class="box" title="${i + 1}"><input type="checkbox" data-bind="${path}.${i}" ${get(d, `${path}.${i}`) ? 'checked' : ''}><span>${i + 1}</span></label>`).join('')}</span>`;
const nBoxes = (d, k) => Math.max(1, Math.min(8, (d.stress?.[k] || []).length || 3));
const grid = (cols) => `style="grid-template-columns:${cols}"`;

// ======================================================================
// Fate (Core and Accelerated). Fate Core / FAE are CC-BY; the skill and approach names are from the SRDs.
// ======================================================================
const FATE_SKILLS = ['Athletics', 'Burglary', 'Contacts', 'Crafts', 'Deceive', 'Drive', 'Empathy', 'Fight', 'Investigate', 'Lore', 'Notice', 'Physique', 'Provoke', 'Rapport', 'Resources', 'Shoot', 'Stealth', 'Will'];
const FATE_PYRAMID = { Notice: 4, Athletics: 3, Investigate: 3, Fight: 2, Rapport: 2, Will: 2, Physique: 1, Stealth: 1, Contacts: 1, Lore: 1 };
const FAE_APPROACHES = [['Careful', 1], ['Clever', 2], ['Flashy', 0], ['Forceful', 1], ['Quick', 3], ['Sneaky', 2]];

const fate = {
  id: 'fate',
  name: 'Fate',
  defaults: (o = {}) => ({
    name: 'New Character', portrait: null, mode: o.setting === 'dresden' || o.template === 'fae' ? 'fae' : 'core',
    highConcept: '', trouble: '', aspects: ['', '', ''],
    skills: FATE_SKILLS.map((name) => ({ name, level: FATE_PYRAMID[name] || 0 })),
    approaches: FAE_APPROACHES.map(([name, level]) => ({ name, level })),
    stunts: '', refresh: 3, fatePoints: 3,
    stress: { physical: [false, false, false], mental: [false, false, false] },
    consequences: { mild: '', moderate: '', severe: '', extra: '' },
    opposition: 2, invokes: 0, mod: 0, extras: '', notes: '',
  }),
  rows: { skills: () => ({ name: '', level: 0 }), approaches: () => ({ name: '', level: 0 }) },
  bar(d) {
    const all = [...(d.stress?.physical || []), ...(d.mode === 'fae' ? [] : d.stress?.mental || [])];
    return { cur: all.filter((x) => !x).length, max: all.length };
  },
  initMod(d) {
    const list = d.mode === 'fae' ? d.approaches : d.skills;
    const s = list.find((x) => /^(notice|quick)$/i.test(x.name));
    return +s?.level || 0;
  },
  render(d) {
    const fae = d.mode === 'fae';
    const list = fae ? d.approaches : d.skills;
    const key = fae ? 'approaches' : 'skills';
    const rows = list.map((s, i) => ({ s, i })).sort((a, b) => (+b.s.level || 0) - (+a.s.level || 0));
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Rules', sel(d, 'mode', [['core', 'Fate Core (skills)'], ['fae', 'Fate Accelerated (approaches)']]))}
        ${field('Refresh', numInp(d, 'refresh', 'min="0" max="10"'))}
        ${field('Fate points', numInp(d, 'fatePoints', 'min="0" max="20"'))}
      </div>
    </div>
    <fieldset><legend>Aspects</legend>
      ${field('High concept', inp(d, 'highConcept', 'placeholder="Who you are, in a phrase"'))}
      ${field('Trouble', inp(d, 'trouble', 'placeholder="What keeps going wrong"'))}
      ${d.aspects.map((a, i) => field(`Aspect ${i + 1}`, inp(d, `aspects.${i}`))).join('')}
    </fieldset>
    <div class="sheet-bar">
      ${field('Opposition', sel(d, 'opposition', LADDER_OPTS))}
      ${field('Invokes (+2 each)', numInp(d, 'invokes', 'min="0" max="5" style="width:52px"'))}
      ${field('Other ±', numInp(d, 'mod', 'style="width:52px"'))}
    </div>
    <fieldset><legend>${fae ? 'Approaches' : 'Skills'}</legend>
      <div class="list">
        ${rows.map(({ s, i }) => `
        <div class="li" ${grid('1fr 130px 64px 24px')}>
          ${inp(d, `${key}.${i}.name`, `placeholder="${fae ? 'Approach' : 'Skill'}"`)}
          ${sel(d, `${key}.${i}.level`, LADDER_OPTS.filter(([v]) => +v >= 0))}
          ${rollBtn(`${key}:${i}`, `4dF ${signed(+s.level || 0)}`)}
          <button class="del" data-del="${key}:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="${key}">+ ${fae ? 'Approach' : 'Skill'}</button>
      <p class="muted small" style="margin:6px 0 0">Rolls are 4 Fate dice + rating + invokes. The card shows the result on the ladder and the shifts against the opposition.</p>
    </fieldset>
    <fieldset><legend>Stress and consequences</legend>
      <div class="sheet-bar">${fae ? `<span>Stress</span>${boxes(d, 'stress.physical', nBoxes(d, 'physical'))}` : `<span>Physical</span>${boxes(d, 'stress.physical', nBoxes(d, 'physical'))}<span>Mental</span>${boxes(d, 'stress.mental', nBoxes(d, 'mental'))}`}
        ${rollBtn('box:add', '+ box', 'Another stress box on each track')}${rollBtn('box:del', '− box', 'One fewer stress box on each track')}</div>
      <div class="fields" style="grid-template-columns:1fr 1fr">
        ${field('Mild (2)', inp(d, 'consequences.mild'))}${field('Moderate (4)', inp(d, 'consequences.moderate'))}
        ${field('Severe (6)', inp(d, 'consequences.severe'))}${field('Extra mild (2)', inp(d, 'consequences.extra'))}
      </div>
    </fieldset>
    ${field('Stunts', area(d, 'stunts', 4, 'Because I…, I get +2 when I…'))}
    ${field('Extras', area(d, 'extras', 2))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d, refresh) {
    if (kind === 'box') {
      d.stress ||= { physical: [], mental: [] };
      for (const k of ['physical', 'mental']) {
        const t = d.stress[k] = Array.isArray(d.stress[k]) ? d.stress[k] : [false, false, false];
        if (arg === 'add' && t.length < 8) t.push(false);
        if (arg === 'del' && t.length > 1) t.pop();
      }
      refresh?.();
      return null;
    }
    const list = kind === 'approaches' ? d.approaches : d.skills;
    const s = list[arg];
    if (!s) return null;
    const inv = 2 * (+d.invokes || 0);
    return {
      expr: expr('4df', +s.level || 0, inv, d.mod), label: s.name || 'Roll',
      meta: { check: { type: 'ladder', target: +d.opposition || 0 }, note: inv ? `${d.invokes} invoke${+d.invokes > 1 ? 's' : ''} (+${inv})` : undefined },
    };
  },
};

// ======================================================================
// Year Zero Engine (generic, and Vaesen-style). A template sets the attributes, skills and conditions.
// ======================================================================
export const YZE_TEMPLATES = {
  yze: {
    name: 'Year Zero',
    attrs: ['Strength', 'Agility', 'Wits', 'Empathy'],
    skills: [['Force', 'Strength'], ['Endurance', 'Strength'], ['Melee', 'Strength'], ['Move', 'Agility'], ['Stealth', 'Agility'], ['Marksmanship', 'Agility'],
      ['Observation', 'Wits'], ['Lore', 'Wits'], ['Survival', 'Wits'], ['Insight', 'Empathy'], ['Manipulation', 'Empathy'], ['Healing', 'Empathy']],
    conditions: [],
    harm: true, // damage lowers attributes; one at zero is broken
  },
  vaesen: {
    name: 'Vaesen-style',
    attrs: ['Physique', 'Precision', 'Logic', 'Empathy'],
    skills: [['Agility', 'Physique'], ['Close Combat', 'Physique'], ['Force', 'Physique'], ['Medicine', 'Precision'], ['Ranged Combat', 'Precision'], ['Stealth', 'Precision'],
      ['Investigation', 'Logic'], ['Learning', 'Logic'], ['Vigilance', 'Logic'], ['Inspiration', 'Empathy'], ['Manipulation', 'Empathy'], ['Observation', 'Empathy']],
    // each condition is −1 die on rolls using these attributes
    conditions: [['Exhausted', ['Physique', 'Precision']], ['Battered', ['Physique', 'Precision']], ['Wounded', ['Physique', 'Precision']],
      ['Angry', ['Logic', 'Empathy']], ['Frightened', ['Logic', 'Empathy']], ['Hopeless', ['Logic', 'Empathy']]],
    broken: 'Broken',
  },
};
const tpl = (d) => YZE_TEMPLATES[d.template] || YZE_TEMPLATES.yze;
const yzeCondPen = (d, attr) => tpl(d).conditions.filter(([c, hits]) => d.conditions?.[c] && hits.includes(attr)).length;

const yze = {
  id: 'yze',
  name: 'Year Zero',
  defaults: (o = {}) => {
    const t = YZE_TEMPLATES[o.setting === 'vaesen' ? 'vaesen' : o.template] || YZE_TEMPLATES.yze;
    const template = t === YZE_TEMPLATES.vaesen ? 'vaesen' : 'yze';
    return {
      name: 'New Character', portrait: null, template, concept: '',
      attrs: Object.fromEntries(t.attrs.map((a) => [a, 3])), damage: Object.fromEntries(t.attrs.map((a) => [a, 0])),
      skills: t.skills.map(([name, attr]) => ({ name, attr, level: 0 })),
      conditions: Object.fromEntries([...t.conditions.map(([c]) => c), ...(t.broken ? [t.broken] : [])].map((c) => [c, false])),
      gearDice: 0, extraDice: 0, needed: 1,
      gear: [{ name: '', bonus: 1 }], talents: '', relationships: '', notes: '', xp: 0,
    };
  },
  rows: { skills: () => ({ name: '', attr: 'Strength', level: 0 }), gear: () => ({ name: '', bonus: 1 }) },
  bar(d) {
    const t = tpl(d);
    if (t.harm) {
      const max = t.attrs.reduce((a, k) => a + (+d.attrs[k] || 0), 0);
      return { cur: Math.max(0, max - t.attrs.reduce((a, k) => a + (+d.damage?.[k] || 0), 0)), max };
    }
    return { cur: t.conditions.length - t.conditions.filter(([c]) => d.conditions?.[c]).length, max: t.conditions.length };
  },
  initMod: () => 0,
  pool(d, attr, skill) {
    const t = tpl(d);
    const base = Math.max(0, (+d.attrs[attr] || 0) - (t.harm ? +d.damage?.[attr] || 0 : 0));
    return Math.max(0, base + (skill ? +skill.level || 0 : 0) + (+d.gearDice || 0) + (+d.extraDice || 0) - yzeCondPen(d, attr));
  },
  render(d) {
    const t = tpl(d);
    const broken = t.broken && d.conditions?.[t.broken];
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Concept', inp(d, 'concept'))}
        ${field('XP', numInp(d, 'xp', 'min="0"'))}
      </div>
    </div>
    ${t.conditions.length || t.broken ? `<div class="sheet-bar"><span>Conditions</span>
      ${[...t.conditions.map(([c]) => c), ...(t.broken ? [t.broken] : [])].map((c) => check(d, `conditions.${c}`, c)).join('')}
      ${broken ? '<span class="flag bad">Broken: can’t act until helped</span>' : ''}</div>` : ''}
    <div class="sheet-bar">
      ${field('Successes needed', sel(d, 'needed', [['1', '1'], ['2', '2'], ['3', '3']]))}
      ${field('Gear dice', numInp(d, 'gearDice', 'min="0" max="10" style="width:52px"'))}
      ${field('Other ± dice', numInp(d, 'extraDice', 'min="-10" max="10" style="width:52px"'))}
    </div>
    <fieldset><legend>Attributes and skills</legend>
      <div class="tftl-grid">${t.attrs.map((a) => `
        <div class="stat">
          <span class="k">${esc(a.toUpperCase())}</span>${numInp(d, `attrs.${a}`, 'min="1" max="6"')}
          ${t.harm ? `<span class="dm">damage ${numInp(d, `damage.${a}`, 'min="0" max="6" title="Damage taken: comes off the dice. At this attribute’s value you are broken."')}</span>` : ''}
          ${rollBtn(`attr:${a}`, `${yze.pool(d, a)}d`)}
          ${d.skills.map((s, i) => ({ s, i })).filter(({ s }) => s.attr === a).map(({ s, i }) => `<div class="li" ${grid('1fr 44px auto')} style="display:grid;gap:4px;align-items:center;text-align:left"><span class="small">${esc(s.name)}</span>${numInp(d, `skills.${i}.level`, 'min="0" max="5"')}${rollBtn(`skill:${i}`, `${yze.pool(d, a, s)}d`)}</div>`).join('')}
        </div>`).join('')}
      </div>
      <p class="muted small" style="margin:6px 0 0">Buttons show the dice pool: attribute + skill + gear and other dice${t.conditions.length ? ' − Conditions' : t.harm ? ' − damage' : ''}. Every 6 is a success. You can push a failed roll once.</p>
    </fieldset>
    <fieldset><legend>Gear</legend>
      <div class="list">${d.gear.map((g, i) => `
        <div class="li" ${grid('1fr 60px 24px')}>${inp(d, `gear.${i}.name`, 'placeholder="Item"')}${numInp(d, `gear.${i}.bonus`, 'min="0" max="3" title="Gear dice"')}<button class="del" data-del="gear:${i}">✕</button></div>`).join('')}
      </div>
      <button class="add" data-add="gear">+ Item</button>
    </fieldset>
    ${field('Talents', area(d, 'talents', 3))}
    ${field('Relationships', area(d, 'relationships', 2))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const t = tpl(d);
    if (t.broken && d.conditions?.[t.broken]) return { error: `${d.name || 'This character'} is Broken and can’t act until someone helps them.` };
    const skill = kind === 'skill' ? d.skills[arg] : null;
    const attr = skill ? skill.attr : arg;
    if (t.harm && (+d.attrs[attr] || 0) - (+d.damage?.[attr] || 0) <= 0) return { error: `${attr} is broken: heal it first.` };
    const n = yze.pool(d, attr, skill);
    if (n <= 0) return { error: 'No dice left: get help or use gear for a chance.' };
    const pen = yzeCondPen(d, attr);
    const note = [+d.gearDice && `+${d.gearDice} gear`, +d.extraDice && `${signed(+d.extraDice)} other`, pen && `−${pen} Conditions`].filter(Boolean).join(' · ');
    return {
      expr: `${n}d6s6`, label: skill ? `${skill.name} (${attr})` : attr,
      meta: { check: { type: 'succ', target: +d.needed || 1 }, pushable: 'yze', note: note || undefined },
    };
  },
};

// ======================================================================
// 2d20 (Modiphius-style): roll 2–5 d20 under attribute + skill; a 1, or under the skill with a focus, is two
// successes; complications at the top of the die. Damage with challenge dice. Mechanics only.
// ======================================================================
const D20_ATTRS = ['Agility', 'Brawn', 'Coordination', 'Insight', 'Reason', 'Will'];
const D20_SKILLS = [['Academia', 'Reason'], ['Athletics', 'Brawn'], ['Engineering', 'Reason'], ['Fighting', 'Agility'], ['Medicine', 'Insight'], ['Observation', 'Insight'],
  ['Persuasion', 'Will'], ['Resilience', 'Brawn'], ['Stealth', 'Agility'], ['Survival', 'Insight'], ['Tactics', 'Reason'], ['Vehicles', 'Coordination']];

const twod20 = {
  id: '2d20',
  name: '2d20',
  defaults: () => ({
    name: 'New Character', portrait: null, concept: '', background: '',
    attrs: Object.fromEntries(D20_ATTRS.map((a) => [a, 8])),
    skills: D20_SKILLS.map(([name, attr]) => ({ name, attr, level: 1, focus: '' })),
    difficulty: 1, bought: 0, useFocus: false, compRange: 1,
    stress: 0, stressMax: 10, fortune: 3,
    weapons: [{ name: 'Service pistol', damage: 4, qualities: 'Close quarters' }],
    harms: '', talents: '', truths: '', gear: '', notes: '',
  }),
  rows: { skills: () => ({ name: '', attr: 'Agility', level: 0, focus: '' }), weapons: () => ({ name: '', damage: 3, qualities: '' }) },
  bar: (d) => ({ cur: Math.max(0, (+d.stressMax || 0) - (+d.stress || 0)), max: +d.stressMax || 0 }),
  initMod: (d) => +d.attrs.Agility || 0,
  render(d) {
    const tn = (s) => (+d.attrs[s.attr] || 0) + (+s.level || 0);
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Concept', inp(d, 'concept'))}
        ${field('Background', inp(d, 'background'))}
        ${field('Fortune', numInp(d, 'fortune', 'min="0" max="10"'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Difficulty', sel(d, 'difficulty', [0, 1, 2, 3, 4, 5].map((n) => [String(n), ['0 Simple', '1 Average', '2 Challenging', '3 Daunting', '4 Dire', '5 Epic'][n]])))}
      ${field('Extra d20s', sel(d, 'bought', [['0', '+0'], ['1', '+1'], ['2', '+2'], ['3', '+3']]))}
      ${field('Complications on', sel(d, 'compRange', [1, 2, 3, 4, 5].map((n) => [String(n), n === 1 ? '20' : `${21 - n}–20`])))}
      ${check(d, 'useFocus', 'A focus applies')}
    </div>
    <div class="sheet-bar"><span>Stress</span>${numInp(d, 'stress', 'min="0" style="width:56px"')}<span>of</span>${numInp(d, 'stressMax', 'min="0" style="width:56px"')}</div>
    <fieldset><legend>Attributes</legend>
      <div class="stat-grid">${D20_ATTRS.map((a) => `<div class="stat"><span class="k">${a.toUpperCase()}</span>${numInp(d, `attrs.${a}`, 'min="4" max="16"')}</div>`).join('')}</div>
    </fieldset>
    <fieldset><legend>Skills</legend>
      <div class="list">
        <div class="li hd" ${grid('1fr 110px 50px 1fr 64px 24px')}><span>Skill</span><span>Attribute</span><span>Rank</span><span>Focuses</span><span></span><span></span></div>
        ${d.skills.map((s, i) => `
        <div class="li" ${grid('1fr 110px 50px 1fr 64px 24px')}>
          ${inp(d, `skills.${i}.name`, 'placeholder="Skill"')}
          ${sel(d, `skills.${i}.attr`, D20_ATTRS)}
          ${numInp(d, `skills.${i}.level`, 'min="0" max="5"')}
          ${inp(d, `skills.${i}.focus`, 'placeholder="e.g. Rifles, Occult"')}
          ${rollBtn(`skill:${i}`, `≤${tn(s)}`)}
          <button class="del" data-del="skills:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="skills">+ Skill</button>
      <p class="muted small" style="margin:6px 0 0">Each d20 at or under attribute + rank is a success. A 1 is two, and so is any die at or under the rank when a focus applies. Extra d20s cost Momentum, Threat or Fortune.</p>
    </fieldset>
    <fieldset><legend>Weapons</legend>
      <div class="list">${d.weapons.map((w, i) => `
        <div class="li" ${grid('1fr 60px 1fr auto 24px')}>${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}${numInp(d, `weapons.${i}.damage`, 'min="0" max="12" title="Challenge dice"')}${inp(d, `weapons.${i}.qualities`, 'placeholder="Qualities"')}${rollBtn(`damage:${i}`, 'Dmg')}<button class="del" data-del="weapons:${i}">✕</button></div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Harms and injuries', area(d, 'harms', 3))}${field('Talents', area(d, 'talents', 3))}</div>
    ${field('Truths', area(d, 'truths', 2))}
    ${field('Gear', area(d, 'gear', 2))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    if (kind === 'damage') {
      const w = d.weapons[arg];
      const n = Math.max(1, Math.min(20, +w?.damage || 1));
      return { expr: `${n}cd`, label: `${w?.name || 'Weapon'} damage`, meta: { note: w?.qualities || undefined } };
    }
    const s = d.skills[arg];
    if (!s) return null;
    const target = (+d.attrs[s.attr] || 0) + (+s.level || 0);
    const focus = d.useFocus ? Math.max(1, +s.level || 0) : 1;
    const comp = 21 - Math.max(1, Math.min(5, +d.compRange || 1));
    const n = 2 + Math.max(0, Math.min(3, +d.bought || 0));
    return {
      expr: `${n}d20u${target}f${focus}${comp < 20 ? `c${comp}` : ''}`, label: `${s.name || 'Skill'} (${s.attr})`,
      meta: { check: { type: 'd20', target: +d.difficulty || 0 }, note: [d.useFocus && s.focus && `Focus: ${s.focus}`, +d.bought && `${d.bought} extra d20`].filter(Boolean).join(' · ') || undefined },
    };
  },
};

// ======================================================================
// Fun games: tiny rules, so the sheets are tiny too. Mechanics only, in our own words.
// ======================================================================
// Lasers & Feelings (John Harper): one number from 2 to 5. Lasers = roll under it, Feelings = over it.
const lasers = {
  id: 'lasers',
  name: 'Lasers & Feelings',
  defaults: () => ({ name: 'New Crew Member', portrait: null, style: '', role: '', number: 3, goal: '', prepared: false, expert: false, helped: false, notes: '' }),
  rows: {},
  bar: () => null,
  initMod: () => 0,
  render(d) {
    const n = +d.number || 3;
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Style', inp(d, 'style', 'placeholder="e.g. Alien, Savvy, Hot-shot"'))}
        ${field('Role', inp(d, 'role', 'placeholder="e.g. Pilot, Engineer, Envoy"'))}
        ${field('Your number', sel(d, 'number', [['2', '2 (lots of Feelings)'], ['3', '3'], ['4', '4'], ['5', '5 (lots of Lasers)']]))}
      </div>
    </div>
    <div class="sheet-bar">
      <span>Roll 1d6, plus 1 if…</span>${check(d, 'prepared', 'Prepared')}${check(d, 'expert', 'An expert')}${check(d, 'helped', 'Helped')}
    </div>
    <div class="sheet-bar">
      ${rollBtn('lasers', `⚡ Lasers (under ${n})`, 'Science, reason, cool action')}
      ${rollBtn('feelings', `💗 Feelings (over ${n})`, 'Rapport, passion, intuition')}
    </div>
    <p class="muted small">Each die that counts is a hit: one is a success with a twist, two is a clean success, three is a triumph. Rolling your number exactly gives you insight: ask the GM a question.</p>
    ${field('Goal', inp(d, 'goal'))}
    ${field('Notes', area(d, 'notes', 4))}`;
  },
  roll(kind, arg, d) {
    const n = 1 + (d.prepared ? 1 : 0) + (d.expert ? 1 : 0) + (d.helped ? 1 : 0);
    const feel = kind === 'feelings';
    return { expr: `${n}d6`, label: feel ? 'Feelings' : 'Lasers', meta: { check: { type: 'lf', target: +d.number || 3, mode: feel ? 'feelings' : 'lasers' } } };
  },
};

// Honey Heist (Grant Howitt): bears doing a heist. Bear + Criminal = 6; roll a d6 at or under the stat.
const honey = {
  id: 'honeyheist',
  name: 'Honey Heist',
  defaults: () => ({ name: 'New Bear', portrait: null, descriptor: '', kind: '', role: '', hat: '', bear: 3, criminal: 3, notes: '' }),
  rows: {},
  bar: (d) => ({ cur: 6 - Math.max(+d.bear || 0, +d.criminal || 0), max: 3 }),
  initMod: () => 0,
  render(d) {
    const bear = +d.bear || 0, crim = +d.criminal || 0;
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Descriptor', inp(d, 'descriptor', 'placeholder="e.g. Washed-up, Rookie"'))}
        ${field('Kind of bear', inp(d, 'kind', 'placeholder="e.g. Grizzly, Sun bear"'))}
        ${field('Role', inp(d, 'role', 'placeholder="e.g. Muscle, Hacker, Face"'))}
        ${field('Hat', inp(d, 'hat', 'placeholder="Very important"'))}
      </div>
    </div>
    <fieldset><legend>Bear ${bear} · Criminal ${crim}</legend>
      <div class="sheet-bar">
        ${rollBtn('bear', `🐻 Bear (${bear} or under)`, 'Strength, senses, being a bear')}
        ${rollBtn('criminal', `🎩 Criminal (${crim} or under)`, 'Planning, sneaking, lying, being a person')}
      </div>
      <div class="sheet-bar">
        ${rollBtn('shift:bear', '+1 Bear, −1 Criminal')}${rollBtn('shift:criminal', '+1 Criminal, −1 Bear')}
        ${bear >= 6 ? '<span class="flag bad">Full bear!</span>' : crim >= 6 ? '<span class="flag bad">Greed has taken over!</span>' : ''}
      </div>
      <p class="muted small">The two always add up to 6. When things go wrong, the rules move a point from one to the other: use the buttons. Hitting 6 in either one takes the bear out of the crew.</p>
    </fieldset>
    ${field('Notes', area(d, 'notes', 4))}`;
  },
  roll(kind, arg, d, refresh) {
    if (kind === 'shift') {
      const up = arg === 'bear' ? 'bear' : 'criminal', down = up === 'bear' ? 'criminal' : 'bear';
      if ((+d[down] || 0) <= 0) return { error: `${down === 'bear' ? 'Bear' : 'Criminal'} is already 0` };
      d[up] = (+d[up] || 0) + 1; d[down] = (+d[down] || 0) - 1;
      refresh?.();
      return null;
    }
    const stat = kind === 'bear' ? +d.bear || 0 : +d.criminal || 0;
    return { expr: '1d6', label: kind === 'bear' ? 'Bear' : 'Criminal', meta: { check: { type: 'under', target: stat } } };
  },
};

// Risus (S. John Ross): clichés rated in dice. Roll them, sum, beat the target.
const risus = {
  id: 'risus',
  name: 'Risus',
  defaults: () => ({ name: 'New Character', portrait: null, concept: '', cliches: [{ name: 'Swashbuckling sky pirate', dice: 4, lost: 0 }, { name: 'Terrible at maths', dice: 2, lost: 0 }, { name: 'Owns a talking parrot', dice: 1, lost: 0 }], target: 10, hooks: '', notes: '' }),
  rows: { cliches: () => ({ name: '', dice: 2, lost: 0 }) },
  bar: (d) => {
    const max = d.cliches.reduce((a, c) => a + (+c.dice || 0), 0);
    return { cur: Math.max(0, max - d.cliches.reduce((a, c) => a + (+c.lost || 0), 0)), max };
  },
  initMod: () => 0,
  render(d) {
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Concept', inp(d, 'concept'))}
        ${field('Target', sel(d, 'target', [['5', '5 A cinch'], ['10', '10 Takes a pro'], ['15', '15 Heroic'], ['20', '20 Amazing'], ['30', '30 Ridiculous']]))}
      </div>
    </div>
    <fieldset><legend>Clichés</legend>
      <div class="list">
        <div class="li hd" ${grid('1fr 56px 56px 64px 24px')}><span>Cliché</span><span>Dice</span><span>Lost</span><span></span><span></span></div>
        ${d.cliches.map((c, i) => `
        <div class="li" ${grid('1fr 56px 56px 64px 24px')}>
          ${inp(d, `cliches.${i}.name`, 'placeholder="e.g. Grumpy dwarf blacksmith"')}
          ${numInp(d, `cliches.${i}.dice`, 'min="1" max="6"')}
          ${numInp(d, `cliches.${i}.lost`, 'min="0" max="6" title="Dice lost in a fight (they come back afterwards)"')}
          ${rollBtn(`cliche:${i}`, `${Math.max(0, (+c.dice || 0) - (+c.lost || 0))}d6`)}
          <button class="del" data-del="cliches:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="cliches">+ Cliché</button>
      <p class="muted small" style="margin:6px 0 0">Roll a cliché’s dice and add them up. In a contest the lower total loses a die from the cliché they used.</p>
    </fieldset>
    ${field('Hooks and tales', area(d, 'hooks', 3))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const c = d.cliches[arg];
    if (!c) return null;
    const n = Math.max(0, (+c.dice || 0) - (+c.lost || 0));
    if (!n) return { error: 'That cliché has no dice left in this fight.' };
    return { expr: `${n}d6`, label: c.name || 'Cliché', meta: { check: { type: 'tn', target: +d.target || 10 } } };
  },
};

// ======================================================================
// Forged in the Dark (Blades in the Dark SRD, CC-BY 3.0 by One Seven Design). Character and crew sheets.
// Action roll: dice = action rating (+ bonus dice), keep the highest; 0 dice = roll 2, keep the lowest.
// ======================================================================
export const FITD_ATTRS = { Insight: ['Hunt', 'Study', 'Survey', 'Tinker'], Prowess: ['Finesse', 'Prowl', 'Skirmish', 'Wreck'], Resolve: ['Attune', 'Command', 'Consort', 'Sway'] };
const FITD_TRAUMA = ['Cold', 'Haunted', 'Obsessed', 'Paranoid', 'Reckless', 'Soft', 'Unstable', 'Vicious'];
const pips = (d, path, n, title = '') => `<span class="pips-row" title="${esc(title)}">${Array.from({ length: n }, (_, i) =>
  `<button class="pip ${(+get(d, path) || 0) > i ? 'on' : ''}" data-set="${path}:${(+get(d, path) || 0) === i + 1 ? i : i + 1}" aria-label="${i + 1}"></button>`).join('')}</span>`;
const fitdPool = (n) => (n > 0 ? `${n}d6kh1` : '2d6kl1');
const attrRating = (d, a) => FITD_ATTRS[a].filter((x) => (+d.actions?.[x] || 0) > 0).length;

const fitd = {
  id: 'fitd',
  name: 'Forged in the Dark',
  defaults: () => ({
    name: 'New Scoundrel', portrait: null, alias: '', playbook: '', heritage: '', background: '', vice: '', look: '',
    actions: Object.fromEntries(Object.values(FITD_ATTRS).flat().map((a) => [a, 0])),
    xp: { playbook: 0, Insight: 0, Prowess: 0, Resolve: 0 },
    stress: 0, trauma: Object.fromEntries(FITD_TRAUMA.map((t) => [t, false])),
    harm: { l3: '', l2a: '', l2b: '', l1a: '', l1b: '' }, healing: 0, armor: { armor: false, heavy: false, special: false },
    coin: 0, stash: 0, load: 'normal', gear: '', abilities: '', friends: '', notes: '',
    position: 'risky', effect: 'standard', bonus: 0,
  }),
  rows: {},
  bar: (d) => ({ cur: Math.max(0, 9 - (+d.stress || 0)), max: 9 }),
  initMod: () => 0,
  render(d) {
    const traumas = FITD_TRAUMA.filter((t) => d.trauma?.[t]).length;
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Alias', inp(d, 'alias'))}
        ${field('Playbook', inp(d, 'playbook', 'placeholder="e.g. Cutter, Lurk, Whisper"'))}
        ${field('Heritage', inp(d, 'heritage'))}
        ${field('Background', inp(d, 'background'))}
        ${field('Vice', inp(d, 'vice', 'placeholder="e.g. Gambling, Obligation"'))}
      </div>
    </div>
    <div class="sheet-bar fitd-bar">
      ${field('Position', sel(d, 'position', [['controlled', 'Controlled'], ['risky', 'Risky'], ['desperate', 'Desperate']]))}
      ${field('Effect', sel(d, 'effect', [['zero', 'Zero'], ['limited', 'Limited'], ['standard', 'Standard'], ['great', 'Great'], ['extreme', 'Extreme']]))}
      ${field('Bonus dice', sel(d, 'bonus', [['0', '+0'], ['1', '+1'], ['2', '+2'], ['3', '+3']]))}
      <span class="muted small">Push yourself, an assist or a devil’s bargain: +1 each</span>
    </div>
    <div class="fitd-grid">${Object.entries(FITD_ATTRS).map(([a, acts]) => `
      <fieldset class="fitd-attr"><legend>${a} ${attrRating(d, a)} ${rollBtn(`resist:${a}`, 'Resist', `Resistance roll: ${attrRating(d, a)} dice; stress = 6 − highest die`)}</legend>
        <div class="xp">XP ${pips(d, `xp.${a}`, 6, `${a} experience`)}</div>
        ${acts.map((x) => `<div class="fitd-act">${pips(d, `actions.${x}`, 4, x)}<span>${x}</span>${rollBtn(`action:${x}`, `${(+d.actions[x] || 0) + (+d.bonus || 0) || 0}d`)}</div>`).join('')}
      </fieldset>`).join('')}
    </div>
    <fieldset><legend>Stress and trauma</legend>
      <div class="sheet-bar"><span>Stress</span>${pips(d, 'stress', 9, 'Stress: at 9 you take trauma')}<span class="muted small">${+d.stress || 0}/9</span></div>
      <div class="sheet-bar"><span>Trauma ${traumas}/4</span>${FITD_TRAUMA.map((t) => check(d, `trauma.${t}`, t)).join('')}</div>
      ${traumas >= 4 ? '<p class="flag bad">Four traumas: this scoundrel retires.</p>' : ''}
    </fieldset>
    <fieldset><legend>Harm</legend>
      <div class="fitd-harm">
        <span class="lv">3</span>${inp(d, 'harm.l3', 'placeholder="Need help"')}<span class="muted small">need help</span>
        <span class="lv">2</span><span class="two">${inp(d, 'harm.l2a')}${inp(d, 'harm.l2b')}</span><span class="muted small">−1d</span>
        <span class="lv">1</span><span class="two">${inp(d, 'harm.l1a')}${inp(d, 'harm.l1b')}</span><span class="muted small">less effect</span>
      </div>
      <div class="sheet-bar"><span>Healing</span>${pips(d, 'healing', 4, 'Healing clock')}<span>Armour</span>${check(d, 'armor.armor', 'Armour')}${check(d, 'armor.heavy', 'Heavy')}${check(d, 'armor.special', 'Special')}</div>
    </fieldset>
    <div class="sheet-bar"><span>Coin</span>${pips(d, 'coin', 4)}<span>Stash</span>${numInp(d, 'stash', 'min="0" max="40" style="width:56px"')}
      ${field('Load', sel(d, 'load', [['light', 'Light (3)'], ['normal', 'Normal (5)'], ['heavy', 'Heavy (6)']]))}
      <span>Playbook XP</span>${pips(d, 'xp.playbook', 8)}</div>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Special abilities', area(d, 'abilities', 3))}${field('Items', area(d, 'gear', 3))}</div>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Friends and rivals', area(d, 'friends', 2))}${field('Look', area(d, 'look', 2))}</div>
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    if (kind === 'resist') {
      const n = attrRating(d, arg);
      return { expr: fitdPool(n), label: `Resist with ${arg}`, meta: { check: { type: 'resist', target: n ? 0 : 1 } } };
    }
    const n = Math.max(0, Math.min(10, (+d.actions?.[arg] || 0) + (+d.bonus || 0)));
    const pos = { controlled: 'Controlled', risky: 'Risky', desperate: 'Desperate' }[d.position] || 'Risky';
    const eff = { zero: 'Zero', limited: 'Limited', standard: 'Standard', great: 'Great', extreme: 'Extreme' }[d.effect] || 'Standard';
    return {
      expr: fitdPool(n), label: arg,
      meta: { check: { type: 'fitd', target: n ? 0 : 1 }, note: `${pos} · ${eff} effect${+d.bonus ? ` · +${d.bonus}d` : ''}` },
    };
  },
};

const fitdCrew = {
  id: 'fitdcrew',
  name: 'Crew (Forged in the Dark)',
  defaults: () => ({
    name: 'New Crew', portrait: null, type: '', reputation: '', lair: '', huntingGrounds: '',
    tier: 0, hold: 'weak', rep: 0, heat: 0, wanted: 0, coin: 0, vaults: 0, xp: 0,
    engageDice: 1, abilities: '', upgrades: '', cohorts: '', claims: '',
    factions: [{ name: '', status: 0 }], notes: '',
  }),
  rows: { factions: () => ({ name: '', status: 0 }) },
  bar: () => null,
  initMod: () => 0,
  render(d) {
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Crew name', inp(d, 'name', 'class="name-input"'))}
        ${field('Crew type', inp(d, 'type', 'placeholder="e.g. Shadows, Smugglers, Bravos"'))}
        ${field('Reputation', inp(d, 'reputation', 'placeholder="e.g. Daring, Ruthless, Subtle"'))}
        ${field('Lair', inp(d, 'lair'))}
        ${field('Hunting grounds', inp(d, 'huntingGrounds'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Tier', sel(d, 'tier', [0, 1, 2, 3, 4].map((n) => [String(n), String(n)])))}
      ${field('Hold', sel(d, 'hold', [['weak', 'Weak'], ['strong', 'Strong']]))}
      <span>Coin</span>${numInp(d, 'coin', 'min="0" max="40" style="width:56px"')}
      <span>Vaults</span>${numInp(d, 'vaults', 'min="0" max="2" style="width:48px"')}
    </div>
    <div class="sheet-bar"><span>Rep</span>${pips(d, 'rep', 12, 'Reputation: 12 to advance a tier (fewer with turf)')}</div>
    <div class="sheet-bar"><span>Heat</span>${pips(d, 'heat', 9)}<span>Wanted</span>${pips(d, 'wanted', 4)}<span>Crew XP</span>${pips(d, 'xp', 8)}</div>
    <div class="sheet-bar">
      ${field('Engagement dice', sel(d, 'engageDice', [0, 1, 2, 3, 4, 5, 6].map((n) => [String(n), `${n}d`])))}
      ${rollBtn('engage', 'Engagement roll', '1d, plus or minus for the plan’s details, the target’s strength and friends or enemies')}
      <span class="muted small">Start at 1d, then add or remove for the plan.</span>
    </div>
    <fieldset><legend>Factions</legend>
      <div class="list">${d.factions.map((f, i) => `
        <div class="li" ${grid('1fr 120px 24px')}>${inp(d, `factions.${i}.name`, 'placeholder="Faction"')}
          ${sel(d, `factions.${i}.status`, [-3, -2, -1, 0, 1, 2, 3].map((n) => [String(n), `${n > 0 ? '+' : ''}${n} ${['At war', 'Hostile', 'Interfering', 'Neutral', 'Helpful', 'Friendly', 'Allied'][n + 3]}`]))}
          <button class="del" data-del="factions:${i}">✕</button></div>`).join('')}
      </div>
      <button class="add" data-add="factions">+ Faction</button>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Special abilities', area(d, 'abilities', 3))}${field('Upgrades', area(d, 'upgrades', 3))}</div>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Cohorts', area(d, 'cohorts', 3))}${field('Claims and turf', area(d, 'claims', 3))}</div>
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    if (kind !== 'engage') return null;
    const n = Math.max(0, Math.min(6, +d.engageDice || 0));
    return { expr: fitdPool(n), label: 'Engagement roll', meta: { check: { type: 'engage', target: n ? 0 : 1 } } };
  },
};

export const MORE_SYSTEMS = { fate, yze, '2d20': twod20, fitd, fitdcrew: fitdCrew, lasers, honeyheist: honey, risus };
