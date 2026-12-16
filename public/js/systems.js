// Character sheet definitions. Each system provides defaults, a render function
// (returning HTML wired with data-* attributes) and roll builders.
//
//   data-bind="path"         two-way bound input (type=number binds numbers)
//   data-roll="kind:arg"     roll button, handled by system.roll(kind, arg, data)
//   data-add="listPath"      append a row from system.rows[listPath]()
//   data-del="listPath:i"    remove row i
//   data-set="path:value"    set a value (tracks like wounds)
import { esc } from './util.js';
import { canTick } from '../../shared/coc.js'; // /shared/coc.js in the browser; the repo's shared/ in Node tests

import { get, inp, numInp, area, sel, field, rollBtn, signed, portrait, expr } from './sheetkit.js';
export { expr };
import { MORE_SYSTEMS } from './systems-more.js';

// ======================================================================
// Traveller (Mongoose 2e)
// ======================================================================
const TRAV_CHARS = ['STR', 'DEX', 'END', 'INT', 'EDU', 'SOC'];
// Traveller rules come from Flick's GoDice extension (js/lib/traveller.js), loaded as a global.
const TR = () => globalThis.Traveller;
const travDM = (v) => (TR() ? TR().charDM(v) : Math.floor((Number(v) || 0) / 3) - 2);
const ehex = (v) => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.max(0, Math.min(33, Number(v) || 0))];
const DIFFICULTIES = [[2, 'Simple 2+'], [4, 'Easy 4+'], [6, 'Routine 6+'], [8, 'Average 8+'], [10, 'Difficult 10+'], [12, 'Very Difficult 12+'], [14, 'Formidable 14+']];
// PSI is optional: a sheet with no PSI score has no psionics
const hasPsi = (d) => (+d.psi?.max || 0) > 0;
const travVal = (d, c) => (c === 'PSI' ? d.psi?.cur : d.chars[c]?.cur);
const travStatus = (d) => {
  const T = TR();
  const cur = Object.fromEntries(['STR', 'DEX', 'END'].map((c) => [c, +d.chars[c]?.cur || 0]));
  const max = Object.fromEntries(['STR', 'DEX', 'END'].map((c) => [c, +d.chars[c]?.max || 0]));
  return T ? T.woundStatus(cur, max) : '';
};
const STATUS_FLAG = { Wounded: 'neutral', 'Seriously wounded': 'bad', Unconscious: 'bad', Dead: 'bad' };

const traveller = {
  id: 'traveller',
  name: 'Traveller',
  defaults: () => ({
    name: 'New Traveller', portrait: null, species: 'Human', age: '', career: '',
    chars: Object.fromEntries(TRAV_CHARS.map((c) => [c, { max: 7, cur: 7 }])),
    psi: { max: 0, cur: 0 },
    skills: [
      { name: 'Pilot (Spacecraft)', level: 1, char: 'DEX' },
      { name: 'Gun Combat (Slug)', level: 0, char: 'DEX' },
      { name: 'Vacc Suit', level: 0, char: 'DEX' },
    ],
    difficulty: 8, boon: 'none', dm: 0,
    weapons: [{ name: 'Autopistol', damage: '3d6-3', skill: 'Gun Combat (Slug)' }],
    armour: '', protection: 0, hurt: '', overflow: 'STR', rads: 0, credits: '', equipment: '', notes: '',
  }),
  rows: {
    skills: () => ({ name: '', level: 0, char: 'DEX' }),
    weapons: () => ({ name: '', damage: '2d6', skill: '' }),
  },
  bar(d) {
    const phys = ['STR', 'DEX', 'END'];
    return { cur: phys.reduce((a, c) => a + (+d.chars[c].cur || 0), 0), max: phys.reduce((a, c) => a + (+d.chars[c].max || 0), 0) };
  },
  render(d) {
    const upp = TRAV_CHARS.map((c) => ehex(d.chars[c].max)).join('');
    const skillNames = d.skills.map((s) => s.name).filter(Boolean);
    const psi = hasPsi(d);
    const charOpts = psi || d.skills.some((s) => s.char === 'PSI') ? [...TRAV_CHARS, 'PSI'] : TRAV_CHARS;
    const status = travStatus(d);
    const joat = TR()?.skillLevel(d.skills.map((x) => ({ name: x.name, level: +x.level || 0 })), 'Untrained skill');
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Species', inp(d, 'species'))}${field('Age', inp(d, 'age'))}${field('Career', inp(d, 'career'))}
        <div class="f muted small">UPP <span class="mono" style="color:var(--text);font-size:15px">${esc(upp)}</span>${psi ? ` · PSI ${esc(ehex(d.psi.max))}` : ''}</div>
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Difficulty', sel(d, 'difficulty', DIFFICULTIES))}
      ${field('Boon / Bane', sel(d, 'boon', [['none', '—'], ['boon', 'Boon (3d6 keep 2 high)'], ['bane', 'Bane (3d6 keep 2 low)']]))}
      ${field('Extra DM', numInp(d, 'dm'))}
      ${status && status !== 'Unhurt' ? `<span class="flag ${STATUS_FLAG[status] || ''}">${esc(status)}</span>` : ''}
    </div>
    <fieldset><legend>Characteristics</legend>
      <div class="stat-grid">${TRAV_CHARS.map((c) => `
        <div class="stat"><span class="k">${c}</span>
          ${numInp(d, `chars.${c}.cur`, 'min="0" max="30" title="Current"')}
          <span class="dm">max ${numInp(d, `chars.${c}.max`, 'min="0" max="30" title="Maximum (before damage)"')}</span>
          ${rollBtn(`char:${c}`, `2D ${signed(travDM(d.chars[c].cur))}`)}
        </div>`).join('')}
        <div class="stat${psi ? '' : ' muted'}" title="Psionic strength. Leave the maximum at 0 for a character with no psionics."><span class="k">PSI</span>
          ${psi ? numInp(d, 'psi.cur', 'min="0" max="30" title="Current PSI points"') : ''}
          <span class="dm">max ${numInp(d, 'psi.max', 'min="0" max="30" title="PSI score (0 = no psionics)"')}</span>
          ${psi ? rollBtn('char:PSI', `2D ${signed(travDM(d.psi.cur))}`) : ''}
        </div>
      </div>
    </fieldset>
    <fieldset><legend>Skills</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 56px 70px 74px 24px"><span>Skill</span><span>Level</span><span>Char</span><span></span><span></span></div>
        ${d.skills.map((s, i) => `
        <div class="li" style="grid-template-columns:1fr 56px 70px 74px 24px">
          ${inp(d, `skills.${i}.name`, 'list="trav-skills" placeholder="Skill (speciality)"')}
          ${numInp(d, `skills.${i}.level`, 'min="-3" max="6"')}
          ${sel(d, `skills.${i}.char`, charOpts)}
          ${rollBtn(`skill:${i}`, signed(travDM(travVal(d, s.char)) + (+s.level || 0)))}
          <button class="del" data-del="skills:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="skills">+ Skill</button>
      <p class="muted small" style="margin:6px 0 0">Skill rolls are 2D + characteristic DM + level + extra DM. A skill you don't have is ${joat ? signed(joat.level).replace('-', '−') : '−3'}${joat && joat.level > -3 ? ' (with your Jack-of-all-Trades)' : ''}: add it as a row at that level to roll it.${psi ? ' Psionic talents (Telepathy, Awareness…) are skills rolled with PSI.' : ''}</p>
    </fieldset>
    <fieldset><legend>Weapons</legend>
      <div class="list">
        ${d.weapons.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 130px 80px auto auto 24px">
          ${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}
          ${inp(d, `weapons.${i}.skill`, 'list="trav-skills" placeholder="Skill"')}
          ${inp(d, `weapons.${i}.damage`, 'class="mono" placeholder="3d6"')}
          ${rollBtn(`attack:${i}`, 'Attack', 'Average 8+, whatever the difficulty above: range and cover are DMs')}${rollBtn(`damage:${i}`, 'Dmg')}
          <button class="del" data-del="weapons:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
      <datalist id="trav-skills">${[...new Set([...skillNames, 'Jack-of-all-Trades', ...(TR()?.SKILLS || []).map(([n]) => n)])].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <p class="muted small" style="margin:6px 0 0">Attacks are against 8+ and use your level in the weapon's skill: another speciality counts as 0, untrained is −3 (less Jack-of-all-Trades). Damage is the weapon's dice plus the attack's Effect.</p>
    </fieldset>
    <fieldset><legend>Armour and damage</legend>
      <div class="sheet-bar">
        ${field('Armour', inp(d, 'armour', 'placeholder="e.g. Cloth"'))}
        ${field('Protection', numInp(d, 'protection', 'min="0" max="40" style="width:60px" title="Taken off each hit"'))}
        ${field('Damage', inp(d, 'hurt', 'inputmode="numeric" style="width:64px" placeholder="0" title="Damage from a hit, before armour"'))}
        ${field('Then from', sel(d, 'overflow', [['STR', 'STR'], ['DEX', 'DEX']]))}
        ${rollBtn('hurt', 'Take it', 'Protection comes off first; the rest comes off END, then STR or DEX')}
        ${rollBtn('heal', 'Healed', 'Put STR, DEX and END back to their maximums')}
        ${field('Rads', numInp(d, 'rads', 'min="0" max="2000" style="width:64px" title="Radiation exposure so far"'))}
      </div>
      <p class="muted small" style="margin:6px 0 0">Damage comes off END first, then STR or DEX. END at 0 is seriously wounded; END and one other at 0 is unconscious; all three at 0 is dead.</p>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr">
      ${field('Credits', inp(d, 'credits', 'title="Spent automatically when you buy something in a prop"'))}
    </div>
    ${field('Equipment', area(d, 'equipment'))}
    ${field('Notes', area(d, 'notes', 4))}`;
  },
  roll(kind, arg, d, refresh) {
    const dice = d.boon === 'boon' ? '3d6kh2' : d.boon === 'bane' ? '3d6kl2' : '2d6';
    const check = { type: 'effect', target: +d.difficulty || 8 };
    const tag = d.boon !== 'none' ? ` (${d.boon})` : '';
    if (kind === 'hurt') {
      // Damage is a plain text box: a number box redraws the sheet as it loses focus, swallowing the click on Take it
      const raw = Math.max(0, Math.round(+d.hurt || 0)), prot = Math.max(0, +d.protection || 0);
      if (!raw) return { error: 'Put the damage from the hit in the Damage box first' };
      const amount = Math.max(0, raw - prot);
      const cur = Object.fromEntries(['STR', 'DEX', 'END'].map((c) => [c, Math.max(0, +d.chars[c].cur || 0)]));
      const res = TR() ? TR().applyDamage(cur, amount, d.overflow === 'DEX' ? 'DEX' : 'STR') : { current: { ...cur, END: Math.max(0, cur.END - amount) } };
      for (const c of ['STR', 'DEX', 'END']) d.chars[c].cur = res.current[c];
      d.hurt = '';
      refresh?.();
      return null;
    }
    if (kind === 'heal') {
      for (const c of ['STR', 'DEX', 'END']) d.chars[c].cur = +d.chars[c].max || 0;
      refresh?.();
      return null;
    }
    if (kind === 'char') {
      if (arg === 'PSI' && (+d.psi?.cur || 0) <= 0) return { error: 'No PSI points left: rest before using psionics again' };
      return { expr: expr(dice, travDM(travVal(d, arg)), d.dm), label: `${arg} check${tag}`, meta: { check } };
    }
    if (kind === 'skill') {
      const s = d.skills[arg];
      if (s.char === 'PSI' && (+d.psi?.cur || 0) <= 0) return { error: 'No PSI points left: rest before using psionics again' };
      return { expr: expr(dice, travDM(travVal(d, s.char)), s.level, d.dm), label: `${s.name || 'Skill'} (${s.char})${tag}`, meta: { check } };
    }
    if (kind === 'attack') {
      const w = d.weapons[arg];
      const norm = (n) => (TR() ? TR().norm(n) : String(n || '').toLowerCase().trim());
      const exact = d.skills.find((x) => norm(x.name) === norm(w.skill));
      // specialities / Jack-of-all-Trades, as in the extension
      const rule = TR() ? TR().skillLevel(d.skills.map((x) => ({ name: x.name, level: +x.level || 0 })), w.skill || '') : { level: exact ? +exact.level || 0 : -3, how: exact ? 'trained' : 'untrained' };
      const lvl = exact ? +exact.level || 0 : rule.level;
      const ch = exact?.char || (TR() ? TR().defaultCharFor(w.skill) : 'DEX');
      const how = exact || rule.how === 'trained' ? '' : ` (${rule.how})`;
      return {
        // an attack is always Average 8+; range, cover and aiming are DMs
        expr: expr(dice, travDM(travVal(d, ch)), lvl, d.dm), label: `${w.name || 'Attack'}${tag}`,
        meta: { check: { type: 'effect', target: 8 }, note: `${w.skill || 'Unskilled'} ${signed(lvl)}${how}, ${ch}`, flavour: { name: d.name, weapon: w.name || 'weapon', skill: w.skill || '' } },
      };
    }
    if (kind === 'damage') {
      const w = d.weapons[arg];
      return { expr: w.damage || '1d6', label: `${w.name || 'Weapon'} damage`, meta: { note: 'Add the attack\'s Effect to damage' } };
    }
  },
};

// A Traveller crew's ship: not a ruleset of its own, a sheet the crew shares (like a Forged in the Dark crew).
const SHIP_MOUNTS = [['turret', 'Turret'], ['barbette', 'Barbette'], ['bay', 'Bay'], ['fixed', 'Fixed mount'], ['craft', 'Small craft']];
const travShip = {
  id: 'travship',
  name: 'Starship (Traveller)',
  defaults: () => ({
    name: 'New Ship', portrait: null, kind: 'Free trader', tons: 200, jump: 1, thrust: 1, power: 60,
    hull: 80, hullMax: 80, armour: 2, fuel: 41, fuelMax: 41, cargo: 82, staterooms: 10, lowBerths: 20,
    location: '', credits: 0, mortgage: 0, maintenance: 0, upkeepDue: '',
    gunnerDM: 0, pilotDM: 0, sensorsDM: 0, dm: 0,
    weapons: [{ name: 'Pulse laser', mount: 'turret', damage: '2d6', range: 'Long' }],
    crew: '', manifest: '', systems: '', notes: '',
  }),
  rows: { weapons: () => ({ name: '', mount: 'turret', damage: '1d6', range: '' }) },
  bar: (d) => ({ cur: +d.hull || 0, max: +d.hullMax || 0 }),
  initMod: (d) => (+d.pilotDM || 0) + (+d.thrust || 0),
  render(d) {
    const fuelJump = Math.max(1, Math.round((+d.tons || 0) * 0.1));
    const lowFuel = (+d.fuel || 0) < fuelJump * Math.max(1, +d.jump || 1);
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Ship name', inp(d, 'name', 'class="name-input"'))}
        ${field('Type', inp(d, 'kind', 'placeholder="e.g. Free trader, Scout"'))}
        ${field('Tons', numInp(d, 'tons', 'min="10" max="1000000"'))}
        ${field('Jump', numInp(d, 'jump', 'min="0" max="9"'))}${field('Thrust', numInp(d, 'thrust', 'min="0" max="12"'))}
        ${field('Power', numInp(d, 'power', 'min="0"'))}
        ${field('Where now', inp(d, 'location', 'placeholder="World (hex)"'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Hull', numInp(d, 'hull', 'min="0" style="width:64px"'))}<span class="muted">/</span>${field('Max', numInp(d, 'hullMax', 'min="0" style="width:64px"'))}
      ${field('Armour', numInp(d, 'armour', 'min="0" max="30" style="width:52px"'))}
      ${field('Fuel (tons)', numInp(d, 'fuel', 'min="0" style="width:64px"'))}<span class="muted">/</span>${field('Tank', numInp(d, 'fuelMax', 'min="0" style="width:64px"'))}
      ${(+d.hull || 0) <= 0 && (+d.hullMax || 0) > 0 ? '<span class="flag bad">Hull breached</span>' : ''}
      ${lowFuel ? `<span class="flag neutral" title="Each parsec jumped burns about a tenth of the hull's tonnage">Not enough fuel for jump-${esc(+d.jump || 1)}</span>` : ''}
    </div>
    <div class="sheet-bar">
      ${field('Gunner DM', numInp(d, 'gunnerDM', 'style="width:52px" title="Gunner skill + DEX DM of whoever is on the guns"'))}
      ${field('Pilot DM', numInp(d, 'pilotDM', 'style="width:52px" title="Pilot skill + DEX DM: added to initiative with the Thrust"'))}
      ${field('Sensors DM', numInp(d, 'sensorsDM', 'style="width:52px" title="Electronics (Sensors) + INT DM, plus the sensors\' own DM"'))}
      ${field('Extra DM', numInp(d, 'dm', 'style="width:52px"'))}
      ${rollBtn('sensors', 'Sensors', 'Electronics (Sensors) check, Average 8+')}
      ${rollBtn('init', 'Initiative', '2D + Pilot DM + Thrust')}
      <button class="rollbtn" data-roll="deckplan" title="Draw this ship's deck plans from its tons, staterooms, cargo and weapons; the GM can make a scene of each deck">🛠 Deck plan</button>
    </div>
    <fieldset><legend>Weapons</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 96px 70px 70px auto auto 24px"><span>Weapon</span><span>Mount</span><span>Damage</span><span>Range</span><span></span><span></span><span></span></div>
        ${d.weapons.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 96px 70px 70px auto auto 24px">
          ${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}
          ${sel(d, `weapons.${i}.mount`, SHIP_MOUNTS)}
          ${inp(d, `weapons.${i}.damage`, 'class="mono" placeholder="2d6"')}
          ${inp(d, `weapons.${i}.range`, 'placeholder="Range"')}
          ${rollBtn(`attack:${i}`, 'Fire', '2D + Gunner DM, Average 8+')}${rollBtn(`damage:${i}`, 'Dmg')}
          <button class="del" data-del="weapons:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
      <p class="muted small" style="margin:6px 0 0">Ship damage is the weapon's dice plus the attack's Effect, minus the target's armour, off its Hull.</p>
    </fieldset>
    <fieldset><legend>Space and money</legend>
      <div class="sheet-bar">
        ${field('Cargo (tons)', numInp(d, 'cargo', 'min="0" style="width:72px"'))}
        ${field('Staterooms', numInp(d, 'staterooms', 'min="0" style="width:60px"'))}
        ${field('Low berths', numInp(d, 'lowBerths', 'min="0" style="width:60px"'))}
        ${field('Ship\'s funds (Cr)', numInp(d, 'credits', 'style="width:110px"'))}
        ${field('Mortgage / month', numInp(d, 'mortgage', 'min="0" style="width:100px"'))}
        ${field('Upkeep / month', numInp(d, 'maintenance', 'min="0" style="width:90px"'))}
        ${field('Next payment', inp(d, 'upkeepDue', 'placeholder="Day-year" style="width:90px"'))}
      </div>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr">${field('Crew and passengers', area(d, 'crew', 4, 'Captain, pilot, engineer… and who is in which stateroom'))}${field('Cargo manifest', area(d, 'manifest', 4, 'Tons, what, where it is going, what it is worth'))}</div>
    ${field('Systems and software', area(d, 'systems', 3, 'Computer, sensors, drones, vehicles carried…'))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const check = { type: 'effect', target: 8 };
    if (kind === 'attack') {
      const w = d.weapons[arg];
      return { expr: expr('2d6', d.gunnerDM, d.dm), label: `${w.name || 'Ship weapon'} (${d.name || 'ship'})`, meta: { check, note: `Gunner DM ${signed(+d.gunnerDM || 0)}` } };
    }
    if (kind === 'damage') {
      const w = d.weapons[arg];
      return { expr: w.damage || '1d6', label: `${w.name || 'Ship weapon'} damage`, meta: { note: 'Add the attack\'s Effect, then take off the target\'s armour' } };
    }
    if (kind === 'sensors') return { expr: expr('2d6', d.sensorsDM, d.dm), label: `Sensors (${d.name || 'ship'})`, meta: { check } };
    if (kind === 'init') return { expr: expr('2d6', d.pilotDM, d.thrust), label: `Ship initiative (${d.name || 'ship'})` };
    if (kind === 'deckplan') return { action: 'deckplan' };
  },
};

// ======================================================================
// Cyberpunk RED
// ======================================================================
const CPR_STATS = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'];
const CPR_SKILLS = [
  ['Athletics', 'DEX', 2], ['Brawling', 'DEX', 2], ['Concentration', 'WILL', 2], ['Conversation', 'EMP', 2],
  ['Education', 'INT', 2], ['Evasion', 'DEX', 2], ['First Aid', 'TECH', 2], ['Human Perception', 'EMP', 2],
  ['Language (Streetslang)', 'INT', 2], ['Local Expert (Your Home)', 'INT', 2], ['Perception', 'INT', 2],
  ['Persuasion', 'COOL', 2], ['Stealth', 'DEX', 2], ['Handgun', 'REF', 0], ['Melee Weapon', 'DEX', 0],
  ['Shoulder Arms', 'REF', 0], ['Driving', 'REF', 0],
];
const cprHpMax = (d) => 10 + 5 * Math.ceil(((+d.stats.BODY || 0) + (+d.stats.WILL || 0)) / 2);

const cyberpunk = {
  id: 'cpr',
  name: 'Cyberpunk RED',
  defaults: () => {
    const d = {
      name: 'New Edgerunner', portrait: null, handle: '', role: 'Solo', roleAbility: '', roleRank: 4,
      stats: Object.fromEntries(CPR_STATS.map((s) => [s, 6])),
      hp: 40, hpMax: 40, humanity: 60, luckCur: 6, luckSpend: 0, mod: 0, dv: '',
      armorHead: 11, armorBody: 11,
      skills: CPR_SKILLS.map(([name, stat, level]) => ({ name, stat, level })),
      weapons: [{ name: 'Heavy Pistol', skill: 'Handgun', damage: '3d6', rof: 2 }],
      eddies: 1000, cyberware: '', gear: '', notes: '',
    };
    d.hpMax = cprHpMax(d); d.hp = d.hpMax; d.humanity = d.stats.EMP * 10;
    return d;
  },
  rows: {
    skills: () => ({ name: '', stat: 'DEX', level: 0 }),
    weapons: () => ({ name: '', skill: 'Handgun', damage: '2d6', rof: 1 }),
  },
  bar: (d) => ({ cur: +d.hp || 0, max: +d.hpMax || 0 }),
  render(d) {
    const skillNames = d.skills.map((s) => s.name).filter(Boolean);
    const suggested = cprHpMax(d);
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Handle', inp(d, 'handle'))}${field('Role', inp(d, 'role'))}
        ${field('Role ability', inp(d, 'roleAbility'))}${field('Rank', numInp(d, 'roleRank', 'min="0" max="10"'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('HP', numInp(d, 'hp'))}<span class="muted">/</span>${field(`Max (${suggested})`, numInp(d, 'hpMax'))}
      ${field('Humanity', numInp(d, 'humanity'))}
      ${field(`Luck (${d.stats.LUCK})`, numInp(d, 'luckCur', 'min="0"'))}
      ${field('Spend luck', numInp(d, 'luckSpend', 'min="0" title="Added to your next check, then deducted"'))}
      ${field('Mod', numInp(d, 'mod', 'title="Situational modifier on every check"'))}
      ${field('vs DV', numInp(d, 'dv', 'placeholder="—" title="Optional: show beat / fail against this DV"'))}
      ${(+d.hp || 0) < (+d.hpMax || 0) / 2 ? '<span class="flag bad">Seriously wounded −2</span>' : ''}
    </div>
    <fieldset><legend>Stats</legend>
      <div class="stat-grid">${CPR_STATS.map((s) => `
        <div class="stat"><span class="k">${s}</span>${numInp(d, `stats.${s}`, 'min="0" max="10"')}${rollBtn(`stat:${s}`, `d10 ${signed(+d.stats[s] || 0)}`)}</div>`).join('')}
      </div>
    </fieldset>
    <fieldset><legend>Skills</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 74px 50px 70px 24px"><span>Skill</span><span>Stat</span><span>Lvl</span><span>Base</span><span></span></div>
        ${d.skills.map((s, i) => `
        <div class="li" style="grid-template-columns:1fr 74px 50px 70px 24px">
          ${inp(d, `skills.${i}.name`, 'placeholder="Skill"')}
          ${sel(d, `skills.${i}.stat`, CPR_STATS)}
          ${numInp(d, `skills.${i}.level`, 'min="0" max="10"')}
          ${rollBtn(`skill:${i}`, signed((+d.stats[s.stat] || 0) + (+s.level || 0)))}
          <button class="del" data-del="skills:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="skills">+ Skill</button>
    </fieldset>
    <fieldset><legend>Weapons</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 120px 64px 40px auto auto 24px"><span>Weapon</span><span>Skill</span><span>Dmg</span><span>ROF</span><span></span><span></span><span></span></div>
        ${d.weapons.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 120px 64px 40px auto auto 24px">
          ${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}
          <select data-bind="weapons.${i}.skill">${skillNames.map((n) => `<option ${n === w.skill ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          ${inp(d, `weapons.${i}.damage`, 'class="mono"')}
          ${numInp(d, `weapons.${i}.rof`, 'min="1" max="4"')}
          ${rollBtn(`attack:${i}`, 'Hit')}${rollBtn(`damage:${i}`, 'Dmg')}
          <button class="del" data-del="weapons:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr 1fr">
      ${field('Armor SP — head', numInp(d, 'armorHead'))}${field('Armor SP — body', numInp(d, 'armorBody'))}
      ${field('Eddies (eb)', numInp(d, 'eddies', 'title="Spent automatically when you buy something in a prop"'))}
    </div>
    ${field('Cyberware', area(d, 'cyberware'))}
    ${field('Gear', area(d, 'gear'))}
    ${field('Notes', area(d, 'notes', 4))}`;
  },
  roll(kind, arg, d, commit) {
    const wounded = (+d.hp || 0) < (+d.hpMax || 0) / 2 ? -2 : 0;
    const luck = Math.max(0, Math.min(+d.luckSpend || 0, +d.luckCur || 0));
    const spendLuck = () => { if (luck) { d.luckCur = (+d.luckCur || 0) - luck; d.luckSpend = 0; commit(); } };
    const dvCheck = d.dv !== '' && d.dv != null && Number.isFinite(+d.dv) ? { check: { type: 'beat', target: +d.dv } } : {};
    const note = [wounded && 'Seriously wounded −2', luck && `Luck +${luck}`].filter(Boolean).join(' · ');
    if (kind === 'stat') {
      spendLuck();
      return { expr: expr('1d10cp', d.stats[arg], d.mod, wounded, luck), label: `${arg}`, meta: { ...dvCheck, note } };
    }
    if (kind === 'skill') {
      const s = d.skills[arg];
      spendLuck();
      return { expr: expr('1d10cp', d.stats[s.stat], s.level, d.mod, wounded, luck), label: s.name || 'Skill', meta: { ...dvCheck, note } };
    }
    if (kind === 'attack') {
      const w = d.weapons[arg];
      const s = d.skills.find((x) => x.name === w.skill) || { stat: 'REF', level: 0 };
      spendLuck();
      return { expr: expr('1d10cp', d.stats[s.stat], s.level, d.mod, wounded, luck), label: `${w.name || 'Attack'} (${w.skill || 'unskilled'})`, meta: { ...dvCheck, note } };
    }
    if (kind === 'damage') {
      const w = d.weapons[arg];
      return { expr: w.damage || '2d6', label: `${w.name || 'Weapon'} damage`, meta: { cprDamage: true } };
    }
  },
};

// ======================================================================
// Savage Worlds (Adventure Edition)
// ======================================================================
const SW_ATTRS = ['Agility', 'Smarts', 'Spirit', 'Strength', 'Vigor'];
const SW_DICE = [['4', 'd4'], ['6', 'd6'], ['8', 'd8'], ['10', 'd10'], ['12', 'd12'], ['12+1', 'd12+1'], ['12+2', 'd12+2']];
const SW_SKILL_DICE = [['0', 'untrained'], ...SW_DICE];
const swDie = (v) => { const [die, mod] = String(v || '4').split('+'); return { die: +die || 0, mod: +mod || 0 }; };
const SW_CORE = [['Athletics', 'Agility'], ['Common Knowledge', 'Smarts'], ['Notice', 'Smarts'], ['Persuasion', 'Spirit'], ['Stealth', 'Agility']];

const savage = {
  id: 'swade',
  name: 'Savage Worlds',
  defaults: () => ({
    name: 'New Hero', portrait: null, concept: '', rank: 'Novice', wildCard: true,
    attrs: Object.fromEntries(SW_ATTRS.map((a) => [a, '6'])),
    skills: [...SW_CORE.map(([name, attr]) => ({ name, attr, die: '4' })), { name: 'Fighting', attr: 'Agility', die: '6' }, { name: 'Shooting', attr: 'Agility', die: '6' }],
    pace: 6, parryBonus: 0, armor: 0, toughBonus: 0,
    bennies: 3, wounds: 0, fatigue: 0, mod: 0,
    weapons: [{ name: 'Colt Peacemaker', damage: '2d6+1', ap: 1, range: '12/24/48' }],
    edges: '', hindrances: '', gear: '', notes: '',
  }),
  rows: {
    skills: () => ({ name: '', attr: 'Agility', die: '4' }),
    weapons: () => ({ name: '', damage: 'Str+d6', ap: 0, range: '' }),
  },
  bar: (d) => ({ cur: 3 - (+d.wounds || 0), max: 3 }),
  derived(d) {
    const fighting = d.skills.find((s) => /^fighting$/i.test(s.name));
    const f = fighting ? swDie(fighting.die) : { die: 0, mod: 0 };
    const v = swDie(d.attrs.Vigor);
    return {
      parry: 2 + Math.floor(f.die / 2) + Math.floor(f.mod / 2) + (+d.parryBonus || 0),
      tough: 2 + Math.floor(v.die / 2) + Math.floor(v.mod / 2) + (+d.toughBonus || 0) + (+d.armor || 0),
    };
  },
  render(d) {
    const { parry, tough } = savage.derived(d);
    const pen = (+d.wounds || 0) + (+d.fatigue || 0);
    const track = (path, n, cls = '') => `<span class="track ${cls}">${Array.from({ length: n }, (_, i) =>
      `<button data-set="${path}:${(+get(d, path) || 0) === i + 1 ? i : i + 1}" class="${(+get(d, path) || 0) > i ? 'on' : ''}" title="${i + 1}">${i + 1}</button>`).join('')}</span>`;
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Concept', inp(d, 'concept'))}
        ${field('Rank', sel(d, 'rank', ['Novice', 'Seasoned', 'Veteran', 'Heroic', 'Legendary']))}
        <label class="check small" style="align-self:end"><input type="checkbox" data-bind="wildCard" ${d.wildCard ? 'checked' : ''}> Wild Card</label>
      </div>
    </div>
    <div class="sheet-bar">
      <span>Bennies</span>${numInp(d, 'bennies', 'min="0" style="width:52px"')}
      <span>Wounds</span>${track('wounds', 3)}
      <span>Fatigue</span>${track('fatigue', 2)}
      ${field('Mod', numInp(d, 'mod'))}
      ${pen ? `<span class="flag bad">−${pen} to traits</span>` : ''}
    </div>
    <fieldset><legend>Attributes</legend>
      <div class="stat-grid">${SW_ATTRS.map((a) => `
        <div class="stat"><span class="k">${a.toUpperCase()}</span>${sel(d, `attrs.${a}`, SW_DICE)}${rollBtn(`attr:${a}`, 'Roll')}</div>`).join('')}
      </div>
    </fieldset>
    <div class="sheet-bar">
      ${field('Pace', numInp(d, 'pace'))}
      <span class="grow"></span>
      <span>Parry <b class="mono">${parry}</b></span>${field('± parry', numInp(d, 'parryBonus'))}
      <span>Toughness <b class="mono">${tough}${+d.armor ? ` (${+d.armor})` : ''}</b></span>${field('Armor', numInp(d, 'armor'))}${field('± tough', numInp(d, 'toughBonus'))}
    </div>
    <fieldset><legend>Skills</legend>
      <div class="list">
        ${d.skills.map((s, i) => `
        <div class="li" style="grid-template-columns:1fr 92px 96px 52px 24px">
          ${inp(d, `skills.${i}.name`, 'placeholder="Skill"')}
          ${sel(d, `skills.${i}.attr`, SW_ATTRS)}
          ${sel(d, `skills.${i}.die`, SW_SKILL_DICE)}
          ${rollBtn(`skill:${i}`, 'Roll')}
          <button class="del" data-del="skills:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="skills">+ Skill</button>
    </fieldset>
    <fieldset><legend>Weapons</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 84px 40px 82px auto auto 24px"><span>Weapon</span><span>Damage</span><span>AP</span><span>Range</span><span></span><span></span><span></span></div>
        ${d.weapons.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 84px 40px 82px auto auto 24px">
          ${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}
          ${inp(d, `weapons.${i}.damage`, 'class="mono" title="e.g. Str+d6 or 2d6+1"')}
          ${numInp(d, `weapons.${i}.ap`)}
          ${inp(d, `weapons.${i}.range`)}
          ${rollBtn(`damage:${i}`, 'Dmg')}${rollBtn(`raise:${i}`, '+d6', 'Damage with a raise')}
          <button class="del" data-del="weapons:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr">
      ${field('Edges', area(d, 'edges'))}${field('Hindrances', area(d, 'hindrances'))}
    </div>
    ${field('Gear', area(d, 'gear'))}
    ${field('Notes', area(d, 'notes', 4))}`;
  },
  roll(kind, arg, d) {
    const pen = -((+d.wounds || 0) + (+d.fatigue || 0));
    const trait = (dieStr, label, unskilled) => {
      const { die, mod } = unskilled ? { die: 4, mod: -2 } : swDie(dieStr);
      const base = d.wildCard ? `sw${die}` : `1d${die}!`;
      return {
        expr: expr(base, mod, pen, d.mod), label: unskilled ? `${label} (unskilled)` : label,
        meta: { check: { type: 'raises', target: 4 }, note: pen ? `Wounds/Fatigue ${pen}` : undefined },
      };
    };
    if (kind === 'attr') return trait(d.attrs[arg], arg);
    if (kind === 'skill') {
      const s = d.skills[arg];
      return trait(s.die, s.name || 'Skill', String(s.die) === '0');
    }
    if (kind === 'damage' || kind === 'raise') {
      const w = d.weapons[arg];
      const str = swDie(d.attrs.Strength);
      // every damage die aces; "Str" becomes the Strength die
      let e = String(w.damage || 'Str').replace(/\s+/g, '').replace(/str/i, `1d${str.die}${str.mod ? `+${str.mod}` : ''}`);
      e = e.replace(/(\d*d\d+)(?![\d!])/gi, '$1!');
      if (kind === 'raise') e += '+1d6!';
      return { expr: e, label: `${w.name || 'Weapon'} damage${kind === 'raise' ? ' (raise)' : ''}`, meta: { note: +w.ap ? `AP ${w.ap}` : undefined } };
    }
  },
};

// ======================================================================
// Generic
// ======================================================================
const generic = {
  id: 'generic',
  name: 'Generic',
  defaults: () => ({
    name: 'New Character', portrait: null, hp: 10, hpMax: 10,
    fields: [{ label: 'Class', value: '' }, { label: 'Level', value: '1' }],
    rolls: [{ label: 'Attack', expr: '1d20+5' }, { label: 'Damage', expr: '1d8+3' }],
    notes: '',
  }),
  rows: {
    fields: () => ({ label: '', value: '' }),
    rolls: () => ({ label: '', expr: '1d20' }),
  },
  bar: (d) => ({ cur: +d.hp || 0, max: +d.hpMax || 0 }),
  render(d) {
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('HP', numInp(d, 'hp'))}${field('Max HP', numInp(d, 'hpMax'))}
      </div>
    </div>
    <fieldset><legend>Fields</legend>
      <div class="list">${d.fields.map((f, i) => `
        <div class="li" style="grid-template-columns:120px 1fr 24px">
          ${inp(d, `fields.${i}.label`, 'placeholder="Label"')}${inp(d, `fields.${i}.value`)}
          <button class="del" data-del="fields:${i}" title="Remove">✕</button>
        </div>`).join('')}</div>
      <button class="add" data-add="fields">+ Field</button>
    </fieldset>
    <fieldset><legend>Rolls</legend>
      <div class="list">${d.rolls.map((r, i) => `
        <div class="li" style="grid-template-columns:1fr 120px auto 24px">
          ${inp(d, `rolls.${i}.label`, 'placeholder="Name"')}${inp(d, `rolls.${i}.expr`, 'class="mono" placeholder="1d20+5"')}
          ${rollBtn(`roll:${i}`, 'Roll')}
          <button class="del" data-del="rolls:${i}" title="Remove">✕</button>
        </div>`).join('')}</div>
      <button class="add" data-add="rolls">+ Roll</button>
      <p class="muted small" style="margin:6px 0 0">Notation: 2d6+1 · 4d6kh3 · 1d6! (exploding) · 1d10cp · sw8 (Savage Worlds)</p>
    </fieldset>
    ${field('Notes', area(d, 'notes', 6))}`;
  },
  roll(kind, arg, d) {
    const r = d.rolls[arg];
    return { expr: r.expr, label: r.label || r.expr };
  },
};

// ======================================================================
// D&D 5e (SRD)
// ======================================================================
const ABIL = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const DND_SKILLS = [
  ['Acrobatics', 'DEX'], ['Animal Handling', 'WIS'], ['Arcana', 'INT'], ['Athletics', 'STR'], ['Deception', 'CHA'],
  ['History', 'INT'], ['Insight', 'WIS'], ['Intimidation', 'CHA'], ['Investigation', 'INT'], ['Medicine', 'WIS'],
  ['Nature', 'INT'], ['Perception', 'WIS'], ['Performance', 'CHA'], ['Persuasion', 'CHA'], ['Religion', 'INT'],
  ['Sleight of Hand', 'DEX'], ['Stealth', 'DEX'], ['Survival', 'WIS'],
];
const abMod = (v) => Math.floor(((Number(v) || 10) - 10) / 2);
const profBonus = (lvl) => 2 + Math.floor((Math.max(1, Math.min(20, Number(lvl) || 1)) - 1) / 4);
const d20 = (mode) => (mode === 'adv' ? '2d20kh1' : mode === 'dis' ? '2d20kl1' : '1d20');
const modeTag = (mode) => (mode === 'adv' ? ' (advantage)' : mode === 'dis' ? ' (disadvantage)' : '');
const doubleDice = (e) => String(e || '').replace(/(\d*)d(\d+)/gi, (m, n, sd) => `${(Number(n) || 1) * 2}d${sd}`);

const dnd5e = {
  id: 'dnd5e',
  name: 'D&D 5e',
  defaults: () => ({
    name: 'New Adventurer', portrait: null, classLevel: 'Fighter', level: 1, race: '', background: '', alignment: '', xp: 0,
    abilities: Object.fromEntries(ABIL.map((a) => [a, 10])),
    saves: Object.fromEntries(ABIL.map((a) => [a, false])),
    skills: Object.fromEntries(DND_SKILLS.map(([n]) => [n, 0])),
    ac: 10, speed: 30, hp: 10, hpMax: 10, hpTemp: 0, hitDice: '1d10', initBonus: 0,
    death: { s: 0, f: 0 }, inspiration: false, mode: 'normal',
    attacks: [{ name: 'Longsword', ability: 'STR', prof: true, bonus: 0, damage: '1d8', addMod: true, type: 'slashing' }],
    spellAbility: '', slots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => [l, { cur: 0, max: 0 }])),
    spells: [], features: '', equipment: '', coins: { cp: 0, sp: 0, gp: 0, pp: 0 }, notes: '',
  }),
  rows: {
    attacks: () => ({ name: '', ability: 'STR', prof: true, bonus: 0, damage: '1d6', addMod: true, type: '' }),
    spells: () => ({ name: '', level: 0, prepared: true }),
  },
  bar: (d) => ({ cur: +d.hp || 0, max: +d.hpMax || 0 }),
  initMod: (d) => abMod(d.abilities.DEX) + (+d.initBonus || 0),
  render(d) {
    const pb = profBonus(d.level);
    const m = (a) => abMod(d.abilities[a]);
    const skillTotal = (n, a) => m(a) + (d.skills[n] || 0) * pb;
    const sm = d.spellAbility ? m(d.spellAbility) : null;
    const track = (path, n) => `<span class="track">${Array.from({ length: n }, (_, i) => `<button data-set="${path}:${(+get(d, path) || 0) === i + 1 ? i : i + 1}" class="${(+get(d, path) || 0) > i ? 'on' : ''}">${i + 1}</button>`).join('')}</span>`;
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Class', inp(d, 'classLevel'))}${field('Level', numInp(d, 'level', 'min="1" max="20"'))}
        ${field('Race', inp(d, 'race'))}${field('Background', inp(d, 'background'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Roll with', sel(d, 'mode', [['normal', 'Normal'], ['adv', 'Advantage'], ['dis', 'Disadvantage']]))}
      <span>Proficiency <b class="mono">${signed(pb)}</b></span>
      <label class="check small"><input type="checkbox" data-bind="inspiration" ${d.inspiration ? 'checked' : ''}> Inspiration</label>
      <span class="grow"></span>
      <span>Passive Perception <b class="mono">${10 + skillTotal('Perception', 'WIS')}</b></span>
    </div>
    <div class="sheet-bar">
      ${field('HP', numInp(d, 'hp'))}<span class="muted">/</span>${field('Max', numInp(d, 'hpMax'))}${field('Temp', numInp(d, 'hpTemp', 'min="0"'))}
      ${field('AC', numInp(d, 'ac'))}${field('Speed', numInp(d, 'speed'))}
      ${field('Hit dice', inp(d, 'hitDice', 'class="mono" style="width:70px"'))}${rollBtn('hitdie', 'Heal', 'Spend a hit die')}
    </div>
    <fieldset><legend>Abilities</legend>
      <div class="stat-grid">${ABIL.map((a) => `
        <div class="stat"><span class="k">${a}</span>${numInp(d, `abilities.${a}`, 'min="1" max="30"')}
          ${rollBtn(`check:${a}`, `${signed(m(a))}`, 'Ability check')}
          <span class="savep"><input type="checkbox" data-bind="saves.${a}" ${d.saves[a] ? 'checked' : ''} title="Proficient in this saving throw">${rollBtn(`save:${a}`, `Save ${signed(m(a) + (d.saves[a] ? pb : 0))}`)}</span>
        </div>`).join('')}
      </div>
    </fieldset>
    <div class="sheet-bar">
      ${rollBtn('init', `Initiative ${signed(dnd5e.initMod(d))}`)}${field('± init', numInp(d, 'initBonus'))}
      <span class="grow"></span>
      <span>Death saves</span> ✓ ${track('death.s', 3)} ✗ ${track('death.f', 3)} ${rollBtn('death', 'Roll')}
    </div>
    <fieldset><legend>Skills</legend>
      <div class="list" style="grid-template-columns:1fr 1fr;display:grid;gap:4px 12px">
        ${DND_SKILLS.map(([n, a]) => `
        <div class="li" style="grid-template-columns:auto 1fr auto">
          <select data-bind="skills.${n}" title="Proficiency" style="width:46px;padding:2px">${[[0, '–'], [1, '●'], [2, '◆']].map(([v, l]) => `<option value="${v}" ${(+d.skills[n] || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span class="small">${n} <span class="muted">(${a.toLowerCase()})</span></span>
          ${rollBtn(`skill:${n}`, signed(skillTotal(n, a)))}
        </div>`).join('')}
      </div>
      <p class="muted small" style="margin:6px 0 0">● proficient, ◆ expertise (double proficiency).</p>
    </fieldset>
    <fieldset><legend>Attacks</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 64px 34px 46px 84px auto auto auto 24px"><span>Name</span><span>Ability</span><span>Prof</span><span>±</span><span>Damage</span><span></span><span></span><span></span><span></span></div>
        ${d.attacks.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 64px 34px 46px 84px auto auto auto 24px">
          ${inp(d, `attacks.${i}.name`, 'placeholder="Attack"')}
          ${sel(d, `attacks.${i}.ability`, [...ABIL, ['SPELL', 'Spell']])}
          <input type="checkbox" data-bind="attacks.${i}.prof" ${w.prof ? 'checked' : ''} title="Proficient">
          ${numInp(d, `attacks.${i}.bonus`, 'title="Magic or other bonus to hit"')}
          ${inp(d, `attacks.${i}.damage`, 'class="mono" title="Damage dice; the ability modifier is added automatically"')}
          ${rollBtn(`attack:${i}`, 'Hit')}${rollBtn(`damage:${i}`, 'Dmg')}${rollBtn(`crit:${i}`, 'Crit', 'Critical hit: double dice')}
          <button class="del" data-del="attacks:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="attacks">+ Attack</button>
    </fieldset>
    <fieldset><legend>Spellcasting</legend>
      <div class="sheet-bar">
        ${field('Ability', sel(d, 'spellAbility', [['', '—'], 'INT', 'WIS', 'CHA']))}
        ${sm != null ? `<span>Save DC <b class="mono">${8 + pb + sm}</b></span>${rollBtn('spellatk', `Spell attack ${signed(pb + sm)}`)}` : ''}
      </div>
      <div class="slots">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<label class="f">${l}${l === 1 ? 'st' : l === 2 ? 'nd' : l === 3 ? 'rd' : 'th'}<span class="pair">${numInp(d, `slots.${l}.cur`, 'min="0" title="Slots left"')}<span class="muted">/</span>${numInp(d, `slots.${l}.max`, 'min="0" title="Slots per day"')}</span></label>`).join('')}</div>
      <div class="list">
        ${d.spells.map((sp, i) => `
        <div class="li" style="grid-template-columns:24px 1fr 56px auto 24px">
          <input type="checkbox" data-bind="spells.${i}.prepared" ${sp.prepared ? 'checked' : ''} title="Prepared">
          ${inp(d, `spells.${i}.name`, 'list="dnd-spells" placeholder="Spell name"')}
          ${numInp(d, `spells.${i}.level`, 'min="0" max="9" title="Level (0 = cantrip)"')}
          <button class="rollbtn" data-ref="spells:" data-ref-path="spells.${i}.name" title="Look it up in the rules">Info</button>
          <button class="del" data-del="spells:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="spells">+ Spell</button>
      <datalist id="dnd-spells"></datalist>
    </fieldset>
    <div class="fields" style="grid-template-columns:repeat(4,1fr)">${['cp', 'sp', 'gp', 'pp'].map((c) => field(c.toUpperCase(), numInp(d, `coins.${c}`, 'min="0"'))).join('')}</div>
    ${field('Features & traits', area(d, 'features', 4))}
    ${field('Equipment', area(d, 'equipment'))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const pb = profBonus(d.level);
    const m = (a) => abMod(d.abilities[a]);
    const tag = modeTag(d.mode);
    const base = d20(d.mode);
    if (kind === 'check') return { expr: expr(base, m(arg)), label: `${arg} check${tag}` };
    if (kind === 'save') return { expr: expr(base, m(arg), d.saves[arg] ? pb : 0), label: `${arg} save${tag}` };
    if (kind === 'skill') {
      const a = DND_SKILLS.find(([n]) => n === arg)[1];
      return { expr: expr(base, m(a), (d.skills[arg] || 0) * pb), label: `${arg}${tag}` };
    }
    if (kind === 'init') return { expr: expr(base, dnd5e.initMod(d)), label: `Initiative${tag}`, meta: { initiative: true } };
    if (kind === 'death') return { expr: '1d20', label: 'Death saving throw', meta: { check: { type: 'dc', target: 10 } } };
    if (kind === 'hitdie') return { expr: expr(String(d.hitDice || '1d8').replace(/^(\d+)d/, '1d'), m('CON')), label: 'Hit die' };
    if (kind === 'spellatk') return { expr: expr(base, pb, m(d.spellAbility)), label: `Spell attack${tag}` };
    const w = d.attacks[arg];
    const am = w.ability === 'SPELL' ? (d.spellAbility ? m(d.spellAbility) : 0) : m(w.ability);
    if (kind === 'attack') return { expr: expr(base, am, w.prof ? pb : 0, w.bonus), label: `${w.name || 'Attack'}${tag}` };
    if (kind === 'damage' || kind === 'crit') {
      const dice = kind === 'crit' ? doubleDice(w.damage) : w.damage;
      return { expr: expr(dice || '1', w.addMod && w.ability !== 'SPELL' ? am : 0), label: `${w.name || 'Attack'} damage${kind === 'crit' ? ' (critical)' : ''}${w.type ? ` · ${w.type}` : ''}` };
    }
  },
};

// ======================================================================
// Call of Cthulhu 7e
// ======================================================================
const COC_CHARS = ['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'];
const COC_SKILLS = [
  ['Accounting', 5], ['Anthropology', 1], ['Appraise', 5], ['Archaeology', 1], ['Art/Craft', 5], ['Charm', 15], ['Climb', 20],
  ['Credit Rating', 0], ['Cthulhu Mythos', 0], ['Disguise', 5], ['Dodge', 'DEX/2'], ['Drive Auto', 20], ['Elec. Repair', 10],
  ['Fast Talk', 5], ['Fighting (Brawl)', 25], ['Firearms (Handgun)', 20], ['Firearms (Rifle/Shotgun)', 25], ['First Aid', 30],
  ['History', 5], ['Intimidate', 15], ['Jump', 20], ['Language (Other)', 1], ['Language (Own)', 'EDU'], ['Law', 5],
  ['Library Use', 20], ['Listen', 20], ['Locksmith', 1], ['Mech. Repair', 10], ['Medicine', 1], ['Natural World', 10],
  ['Navigate', 10], ['Occult', 5], ['Persuade', 10], ['Pilot', 1], ['Psychology', 10], ['Psychoanalysis', 1], ['Ride', 5],
  ['Science', 1], ['Sleight of Hand', 10], ['Spot Hidden', 25], ['Stealth', 20], ['Survival', 10], ['Swim', 20], ['Throw', 20], ['Track', 10],
];
function cocDerived(d) {
  const c = d.chars;
  const ss = (+c.STR || 0) + (+c.SIZ || 0);
  const [db, build] = ss <= 64 ? ['-2', -2] : ss <= 84 ? ['-1', -1] : ss <= 124 ? ['0', 0] : ss <= 164 ? ['1d4', 1] : ss <= 204 ? ['1d6', 2] : [`${Math.floor((ss - 205) / 80) + 2}d6`, Math.floor((ss - 205) / 80) + 3];
  const str = +c.STR || 0, dex = +c.DEX || 0, siz = +c.SIZ || 0;
  const move = str > siz && dex > siz ? 9 : str >= siz || dex >= siz ? 8 : 7;
  return { db, build, move, hpMax: Math.floor(((+c.CON || 0) + siz) / 10), mpMax: Math.floor((+c.POW || 0) / 5) };
}
const pct = (bp) => `d100${(+bp || 0) >= 0 ? 'b' : 'p'}${Math.abs(+bp || 0)}`;

const coc7 = {
  id: 'coc7',
  name: 'Call of Cthulhu',
  defaults: () => {
    const d = {
      name: 'New Investigator', portrait: null, occupation: '', age: 30, residence: '', birthplace: '',
      chars: { STR: 50, CON: 50, SIZ: 50, DEX: 50, APP: 50, INT: 50, POW: 50, EDU: 50 },
      hp: 10, mp: 10, san: 50, sanStart: 50, luck: 50, majorWound: false, tempInsane: false, indefInsane: false,
      bp: 0, need: 'regular',
      skills: COC_SKILLS.map(([name, base]) => ({ name, value: typeof base === 'number' ? base : base === 'EDU' ? 50 : 25 })),
      weapons: [{ name: 'Unarmed', skill: 'Fighting (Brawl)', damage: '1d3+DB', range: '—', attacks: '1' }],
      backstory: '', gear: '', notes: '',
    };
    const der = cocDerived(d);
    d.hp = der.hpMax; d.mp = der.mpMax;
    return d;
  },
  rows: {
    skills: () => ({ name: '', value: 1 }),
    weapons: () => ({ name: '', skill: 'Fighting (Brawl)', damage: '1d3+DB', range: '', attacks: '1' }),
  },
  bar: (d) => ({ cur: +d.hp || 0, max: cocDerived(d).hpMax }),
  initMod: (d) => +d.chars.DEX || 0,
  render(d) {
    const der = cocDerived(d);
    const hf = (v) => `<span class="dm">${Math.floor((+v || 0) / 2)} · ${Math.floor((+v || 0) / 5)}</span>`;
    const skillNames = d.skills.map((s) => s.name).filter(Boolean);
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Occupation', inp(d, 'occupation'))}${field('Age', numInp(d, 'age'))}
        ${field('Residence', inp(d, 'residence'))}${field('Birthplace', inp(d, 'birthplace'))}
      </div>
    </div>
    <div class="sheet-bar">
      ${field('Bonus / penalty', sel(d, 'bp', [['2', '2 bonus dice'], ['1', '1 bonus die'], ['0', 'None'], ['-1', '1 penalty die'], ['-2', '2 penalty dice']]))}
      ${field('Needs', sel(d, 'need', [['regular', 'Regular'], ['hard', 'Hard (½)'], ['extreme', 'Extreme (⅕)']]))}
      <span class="grow"></span>
      <span>Move <b class="mono">${der.move}</b></span><span>Build <b class="mono">${der.build}</b></span><span>DB <b class="mono">${der.db}</b></span>
    </div>
    <div class="sheet-bar">
      ${field(`HP (max ${der.hpMax})`, numInp(d, 'hp'))}
      ${field(`MP (max ${der.mpMax})`, numInp(d, 'mp'))}
      ${field('Sanity', numInp(d, 'san'))}${rollBtn('san', 'SAN roll')}
      ${field('Luck', numInp(d, 'luck'))}${rollBtn('luck', 'Luck roll')}
    </div>
    <div class="sheet-bar">
      <label class="check small"><input type="checkbox" data-bind="majorWound" ${d.majorWound ? 'checked' : ''}> Major wound</label>
      <label class="check small"><input type="checkbox" data-bind="tempInsane" ${d.tempInsane ? 'checked' : ''}> Temporary insanity</label>
      <label class="check small"><input type="checkbox" data-bind="indefInsane" ${d.indefInsane ? 'checked' : ''}> Indefinite insanity</label>
    </div>
    <fieldset><legend>Characteristics</legend>
      <div class="stat-grid">${COC_CHARS.map((c) => `
        <div class="stat"><span class="k">${c}</span>${numInp(d, `chars.${c}`, 'min="0" max="200"')}${hf(d.chars[c])}${rollBtn(`char:${c}`, 'Roll')}</div>`).join('')}
      </div>
      <p class="muted small" style="margin:6px 0 0">Small numbers are the half (Hard) and fifth (Extreme) values.</p>
    </fieldset>
    <fieldset><legend>Skills</legend>
      <div class="list" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px">
        ${d.skills.map((sk, i) => `
        <div class="li" style="grid-template-columns:18px 1fr 50px auto 20px">
          ${canTick(sk.name) ? `<input type="checkbox" class="tick" data-bind="skills.${i}.tick" ${sk.tick ? 'checked' : ''} title="Ticked for improvement: a successful roll ticks it. Roll for it in the development phase.">` : '<span></span>'}
          ${inp(d, `skills.${i}.name`, 'placeholder="Skill"')}
          ${numInp(d, `skills.${i}.value`, 'min="0" max="99"')}
          ${rollBtn(`skill:${i}`, '%')}
          <button class="del" data-del="skills:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <div class="sheet-bar" style="margin-top:6px">
        <button class="add" data-add="skills">+ Skill</button>
        <span class="grow"></span>
        ${(() => { const n = d.skills.filter((sk) => sk.tick && canTick(sk.name)).length; return `<span class="muted small">${n ? `${n} ticked` : 'Successful skill rolls tick the box'}</span>${n ? rollBtn('develop', 'Development phase', 'Between adventures: roll for each ticked skill. Beat its value (or roll over 95) and it goes up 1d10. The ticks are cleared.') : ''}`; })()}
      </div>
    </fieldset>
    <fieldset><legend>Weapons</legend>
      <div class="list">
        <div class="li hd" style="grid-template-columns:1fr 130px 90px 60px auto auto 24px"><span>Weapon</span><span>Skill</span><span>Damage</span><span>Range</span><span></span><span></span><span></span></div>
        ${d.weapons.map((w, i) => `
        <div class="li" style="grid-template-columns:1fr 130px 90px 60px auto auto 24px">
          ${inp(d, `weapons.${i}.name`, 'placeholder="Weapon"')}
          <select data-bind="weapons.${i}.skill">${skillNames.map((n) => `<option ${n === w.skill ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          ${inp(d, `weapons.${i}.damage`, 'class="mono" title="Write DB for damage bonus, e.g. 1d6+DB"')}
          ${inp(d, `weapons.${i}.range`)}
          ${rollBtn(`attack:${i}`, 'Attack')}${rollBtn(`damage:${i}`, 'Dmg')}
          <button class="del" data-del="weapons:${i}" title="Remove">✕</button>
        </div>`).join('')}
      </div>
      <button class="add" data-add="weapons">+ Weapon</button>
    </fieldset>
    ${field('Backstory', area(d, 'backstory', 4))}
    ${field('Gear & possessions', area(d, 'gear'))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const need = d.need || 'regular';
    const bpTag = (+d.bp || 0) > 0 ? ` (+${d.bp} bonus)` : (+d.bp || 0) < 0 ? ` (${-d.bp} penalty)` : '';
    const vs = (target, label, extra = {}) => ({ expr: pct(d.bp), label: `${label}${bpTag}`, meta: { check: { type: 'pct', target: +target || 0, need }, ...extra } });
    if (kind === 'char') return vs(d.chars[arg], arg, { pushable: 'coc' });
    if (kind === 'skill') { const sk = d.skills[arg]; return vs(sk.value, sk.name || 'Skill', { pushable: 'coc', improve: { skill: sk.name } }); }
    if (kind === 'develop') return { action: 'develop' };
    if (kind === 'luck') return { expr: 'd100b0', label: 'Luck', meta: { check: { type: 'pct', target: +d.luck || 0, need: 'regular' } } };
    if (kind === 'san') return { expr: 'd100b0', label: 'Sanity roll', meta: { check: { type: 'pct', target: +d.san || 0, need: 'regular' } } };
    const w = d.weapons[arg];
    if (kind === 'attack') {
      const sk = d.skills.find((x) => x.name === w.skill);
      return vs(sk ? sk.value : 0, `${w.name || 'Attack'} (${w.skill})`, sk ? { improve: { skill: sk.name } } : {});
    }
    if (kind === 'damage') {
      const db = cocDerived(d).db;
      let e = String(w.damage || '1d3').replace(/\s+/g, '').replace(/(\+?)db/i, (m, plus) => (db === '0' ? '' : db.startsWith('-') ? db : `${plus || '+'}${db}`));
      e = e.replace(/^\+/, '') || '1';
      return { expr: e, label: `${w.name || 'Weapon'} damage` };
    }
  },
};

// ======================================================================
// Tales from the Loop (Year Zero)
// ======================================================================
const TFTL_ATTR = { Body: ['Sneak', 'Force', 'Move'], Tech: ['Tinker', 'Program', 'Calculate'], Heart: ['Contact', 'Charm', 'Lead'], Mind: ['Investigate', 'Comprehend', 'Empathize'] };
const TFTL_CONDS = ['Upset', 'Scared', 'Exhausted', 'Injured', 'Broken'];
const tftlPenalty = (d) => ['Upset', 'Scared', 'Exhausted', 'Injured'].filter((c) => d.conditions[c]).length;

const tftl = {
  id: 'tftl',
  name: 'Tales from the Loop',
  defaults: () => ({
    name: 'New Kid', portrait: null, type: '', age: 12, luck: 3,
    attrs: { Body: 3, Tech: 3, Heart: 3, Mind: 3 },
    skills: Object.fromEntries(Object.values(TFTL_ATTR).flat().map((s) => [s, 0])),
    conditions: Object.fromEntries(TFTL_CONDS.map((c) => [c, false])),
    iconic: { name: '', bonus: 1 }, useIconic: false, extraDice: 0, needed: 1,
    items: [], drive: '', problem: '', pride: '', anchor: '', relationships: '', notes: '', xp: 0,
  }),
  rows: { items: () => ({ name: '', bonus: 1 }) },
  bar: (d) => ({ cur: 4 - tftlPenalty(d), max: 4 }),
  initMod: () => 0,
  render(d) {
    const pen = tftlPenalty(d);
    const extra = (+d.extraDice || 0) + (d.useIconic ? +d.iconic.bonus || 0 : 0);
    const pool = (attr, skill) => Math.max(0, (+d.attrs[attr] || 0) + (skill ? +d.skills[skill] || 0 : 0) + extra - pen);
    return `
    <div class="hdr">${portrait(d)}
      <div class="fields">
        ${field('Name', inp(d, 'name', 'class="name-input"'))}
        ${field('Type', inp(d, 'type', 'list="tftl-types" placeholder="e.g. Bookworm"'))}
        ${field('Age', numInp(d, 'age', 'min="10" max="15"'))}
        ${field(`Luck (${15 - (+d.age || 12)} at start)`, numInp(d, 'luck', 'min="0"'))}
        ${field('XP', numInp(d, 'xp', 'min="0"'))}
      </div>
      <datalist id="tftl-types">${['Bookworm', 'Computer Geek', 'Hick', 'Jock', 'Popular Kid', 'Rocker', 'Troublemaker', 'Weirdo'].map((t) => `<option value="${t}">`).join('')}</datalist>
    </div>
    <div class="sheet-bar">
      <span>Conditions</span>
      ${TFTL_CONDS.map((c) => `<label class="check small"><input type="checkbox" data-bind="conditions.${c}" ${d.conditions[c] ? 'checked' : ''}> ${c}</label>`).join('')}
      ${pen ? `<span class="flag bad">−${pen} dice</span>` : ''}
    </div>
    <div class="sheet-bar">
      ${field('Successes needed', sel(d, 'needed', [['1', '1'], ['2', '2'], ['3', '3']]))}
      ${field('Extra dice (help, items)', numInp(d, 'extraDice', 'min="0" max="10"'))}
      <label class="check small"><input type="checkbox" data-bind="useIconic" ${d.useIconic ? 'checked' : ''}> Use Iconic Item (+${+d.iconic.bonus || 0})</label>
    </div>
    <fieldset><legend>Attributes & skills</legend>
      <div class="tftl-grid">${Object.entries(TFTL_ATTR).map(([a, sk]) => `
        <div class="stat">
          <span class="k">${a.toUpperCase()}</span>${numInp(d, `attrs.${a}`, 'min="1" max="5"')}
          ${sk.map((s) => `<div class="li" style="display:grid;grid-template-columns:1fr 44px auto;gap:4px;align-items:center;text-align:left"><span class="small">${s}</span>${numInp(d, `skills.${s}`, 'min="0" max="5"')}${rollBtn(`skill:${a}:${s}`, `${pool(a, s)}d`)}</div>`).join('')}
        </div>`).join('')}
      </div>
      <p class="muted small" style="margin:6px 0 0">Buttons show the dice pool: attribute + skill + extra dice − Conditions. Every 6 is a success.</p>
    </fieldset>
    <fieldset><legend>Iconic item & items</legend>
      <div class="li" style="display:grid;grid-template-columns:1fr 60px;gap:6px">${inp(d, 'iconic.name', 'placeholder="Iconic item"')}${numInp(d, 'iconic.bonus', 'min="1" max="3" title="Bonus dice"')}</div>
      <div class="list" style="margin-top:6px">${d.items.map((it, i) => `
        <div class="li" style="grid-template-columns:1fr 60px 24px">${inp(d, `items.${i}.name`, 'placeholder="Item"')}${numInp(d, `items.${i}.bonus`, 'min="0" max="3"')}<button class="del" data-del="items:${i}">✕</button></div>`).join('')}
      </div>
      <button class="add" data-add="items">+ Item</button>
    </fieldset>
    <div class="fields" style="grid-template-columns:1fr 1fr">
      ${field('Drive', inp(d, 'drive'))}${field('Problem', inp(d, 'problem'))}
      ${field('Pride', inp(d, 'pride'))}${field('Anchor', inp(d, 'anchor'))}
    </div>
    ${field('Relationships', area(d, 'relationships', 3))}
    ${field('Notes', area(d, 'notes', 3))}`;
  },
  roll(kind, arg, d) {
    const [attr, skill] = String(arg).split(':');
    const pen = tftlPenalty(d);
    const extra = (+d.extraDice || 0) + (d.useIconic ? +d.iconic.bonus || 0 : 0);
    const n = (+d.attrs[attr] || 0) + (+d.skills[skill] || 0) + extra - pen;
    if (d.conditions.Broken) return { error: `${d.name || 'This Kid'} is Broken and can't succeed until someone helps them.` };
    if (n <= 0) return { error: 'No dice left — get help or use an item to have a chance.' };
    const note = [extra && `+${extra} extra`, pen && `−${pen} Conditions`].filter(Boolean).join(' · ');
    return { expr: `${n}d6s6`, label: `${skill} (${attr})`, meta: { check: { type: 'succ', target: +d.needed || 1 }, pushable: 'yze', note: note || undefined } };
  },
};

traveller.initMod = (d) => Math.max(travDM(d.chars.DEX?.cur), travDM(d.chars.INT?.cur));
cyberpunk.initMod = (d) => +d.stats.REF || 0;
savage.initMod = () => 0;
generic.initMod = () => 0;

export const SYSTEMS = { dnd5e, traveller, travship: travShip, coc7, tftl, cpr: cyberpunk, swade: savage, generic, ...MORE_SYSTEMS };
export const systemFor = (id) => SYSTEMS[id] || generic;
/** A game plugin's sheet (plugins.js builds it from the plugin's description). */
export function registerSystem(id, sys) { SYSTEMS[id] = sys; }
export function unregisterSystem(id) { if (SYSTEMS[id]?.plugin) delete SYSTEMS[id]; }
