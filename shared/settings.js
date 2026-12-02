// Settings: a world played on top of a game system (Deadlands on Savage Worlds, Vaesen on Year Zero…).
// A setting borrows its system's sheet and dice and may add: a theme, extra sheet fields (kept in a sheet's
// data.setting), a sheet template (Year Zero's attributes and skills), conditions for the combat tracker,
// a short quick reference (public/rules/references.js, key "set:<id>") and a pack of tables and NPCs
// (shared/gmlib/<id>.js). Pure: used by the server (checking settings:update) and the browser.
//
// Licensing: none of these settings is openly licensed. Names are only used to say which game a campaign
// is for; everything else is our own words and mechanics. No setting text, characters, places or art.
//
// A setting with `ruleset` is an alias: picking it picks that ruleset instead (Tales from the Loop
// keeps its own ruleset id "tftl" so older campaigns and sheets carry on working).

export const SETTINGS = {
  deadlands: {
    system: 'swade', name: 'Deadlands', blurb: 'Weird West horror on Savage Worlds: Grit, fate chips, hucksters and the walking dead.',
    theme: 'western',
    fields: [
      { key: 'grit', label: 'Grit', type: 'num' },
      { key: 'chips', label: 'Fate chips (white / red / blue)', type: 'text', ph: '2 / 1 / 0' },
      { key: 'background', label: 'Arcane background', type: 'text', ph: 'e.g. huckster, blessed, shaman' },
      { key: 'worst', label: 'Worst nightmare', type: 'area' },
    ],
    conditions: ['Shaken', 'Distracted', 'Vulnerable', 'Stunned', 'Entangled', 'Bound', 'Prone', 'On Hold', 'Panicked'],
  },
  'achtung-sw': {
    system: 'swade', name: 'Achtung! Cthulhu (Savage Worlds)', blurb: 'Secret war against the Mythos in the Second World War, on Savage Worlds.',
    theme: 'ww2',
    fields: [
      { key: 'service', label: 'Service and rank', type: 'text', ph: 'e.g. SOE, Lieutenant' },
      { key: 'nationality', label: 'Nationality', type: 'text' },
      { key: 'dread', label: 'Dread (horrors seen)', type: 'track', max: 5 },
      { key: 'lore', label: 'Forbidden knowledge', type: 'area', ph: 'What they’ve learned, and what it cost' },
    ],
    conditions: ['Shaken', 'Distracted', 'Vulnerable', 'Stunned', 'Entangled', 'Prone', 'On Hold', 'Panicked', 'In cover'],
  },
  'achtung-2d20': {
    system: '2d20', name: 'Achtung! Cthulhu (2d20)', blurb: 'Secret war against the Mythos in the Second World War, on 2d20.',
    theme: 'ww2',
    fields: [
      { key: 'service', label: 'Service and rank', type: 'text', ph: 'e.g. OSS, Captain' },
      { key: 'nationality', label: 'Nationality', type: 'text' },
      { key: 'archetype', label: 'Archetype and background', type: 'text' },
      { key: 'lore', label: 'Forbidden knowledge', type: 'area' },
    ],
  },
  tftl: {
    system: 'yze', ruleset: 'tftl', name: 'Tales from the Loop', blurb: 'Kids in an 80s that never was. Uses Lantern’s Tales from the Loop sheet.',
    theme: 'eighties',
  },
  vaesen: {
    system: 'yze', name: 'Vaesen', blurb: 'Nordic folk horror in the 1800s on Year Zero: the Sight, mental and physical conditions.',
    theme: 'gothic', template: 'vaesen',
    fields: [
      { key: 'archetype', label: 'Archetype', type: 'text', ph: 'e.g. Doctor, Occultist' },
      { key: 'motivation', label: 'Motivation', type: 'text' },
      { key: 'trauma', label: 'Trauma', type: 'text', ph: 'How they gained the Sight' },
      { key: 'secret', label: 'Dark secret', type: 'text' },
      { key: 'memento', label: 'Memento', type: 'text' },
    ],
    conditions: ['Exhausted', 'Battered', 'Wounded', 'Angry', 'Frightened', 'Hopeless', 'Broken'],
  },
  dresden: {
    system: 'fate', name: 'Dresden Files', blurb: 'Modern urban magic on Fate Accelerated: wizards, faeries and things in the dark.',
    theme: 'gothic', template: 'fae',
    fields: [
      { key: 'mantle', label: 'Mantle', type: 'text', ph: 'e.g. Wizard, Changeling, Pure Mortal' },
      { key: 'conditions', label: 'Mantle conditions', type: 'area', ph: 'The conditions your mantle gives you, and which are marked' },
      { key: 'powers', label: 'Mantle powers and stunts', type: 'area' },
    ],
  },
};

/** The settings a system offers (aliases included), in order. */
export const settingsFor = (system) => Object.entries(SETTINGS).filter(([, s]) => s.system === system).map(([id, s]) => ({ id, ...s }));
/** Is this setting allowed in a campaign playing this ruleset? */
export const okSetting = (ruleset, id) => !!id && !!SETTINGS[id] && !SETTINGS[id].ruleset && SETTINGS[id].system === ruleset;
export const settingName = (id) => SETTINGS[id]?.name || '';
