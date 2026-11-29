// Cyberpunk RED: our own tables and NPCs (stats, skills and weapons only; no setting or rulebook text, no setting names).
export const tables = [
  { name: 'Street encounter', group: 'Encounters', die: 'd10', rows: [
    'A gang shakes down a noodle stand', 'A cyberpsycho alert on every screen nearby', 'A corporate convoy forces everyone off the road', 'A kid offers "hot" cyberware out of a bag',
    'Cops kicking down a door across the street', 'A street preacher with an augmented choir', 'A drone crashes and its cargo spills', 'A fixer\'s runner has a message for the crew',
    'A firefight two blocks over; the crowd runs this way', 'A beggar with military-grade cyberarms',
  ] },
  { name: 'Gig complication', group: 'Gigs', die: 'd10', rows: [
    'The client is setting the crew up', 'A rival crew has the same job', 'The target has moved, and nobody told the fixer', 'Corporate security is tripled tonight',
    'The package is alive', 'A crew member\'s cyberware glitches at the worst time', 'The cops are already there', 'The payment is in a currency nobody wants',
    'A netrunner is watching every camera', 'The job is a test: someone is grading them',
  ] },
  { name: 'Fixer job', group: 'Gigs', die: 'd12', rows: [
    'Extract a scientist who wants to defect', 'Steal a prototype from a delivery van', 'Protect a media during an interview with a gang boss', 'Recover a stolen data shard from a nightclub',
    'Burn down an empty warehouse (it isn\'t empty)', 'Escort a ripperdoc across gang territory', 'Find a missing kid in the subway tunnels', 'Plant evidence in a corp exec\'s apartment',
    'Collect a debt from a ganger with friends', 'Retrieve a body from the morgue before the corp does', 'Smuggle meds into a quarantined block', 'Break a performer out of an exclusive contract, literally',
  ] },
  { name: 'Loot from a body', group: 'Loot', die: 'd10', rows: [
    '{2d6}0 eb in a cred-chip', 'A cheap heavy pistol with {1d6} rounds', 'A data shard, encrypted', 'A gang colour patch',
    'A dose of synthcoke', 'An agent with a cracked screen and a message: "tonight, pier 6"', 'A medtech kit, half used', 'A keycard to a corp building',
    'Light armour jack, shot through', 'A photo of a family, folded small',
  ] },
  { name: 'Corp name', group: 'Names', rows: ['{@Corp word A} {@Corp word B}'] },
  { name: 'Corp word A', group: 'Names', die: 'd12', rows: ['Kessler', 'Aurora', 'Ishida', 'Vanta', 'Helix', 'Obsidian', 'Meridian', 'Tanaka-Reyes', 'Blackwell', 'Lumina', 'Nakai', 'Sterling'] },
  { name: 'Corp word B', group: 'Names', die: 'd12', rows: ['Dynamics', 'BioSystems', 'Security', 'Holdings', 'Industries', 'Arms', 'Media', 'Pharmaceuticals', 'Logistics', 'Cybernetics', 'Group', 'Foods'] },
  { name: 'Gang name', group: 'Names', die: 'd12', rows: ['The Rust Saints', 'Chrome Jackals', 'The Neon Widows', 'Static Kings', 'Bone Daddies', 'The Ninth Street Ghosts', 'Glass Tigers', 'The Hollow Choir', 'Red Circuit', 'The Undertow', 'Scrap Angels', 'Voltage Kids'] },
  { name: 'Bar name', group: 'Names', die: 'd10', rows: ['The Burnt Circuit', 'Afterlight', 'Mama Oyelaran\'s', 'The Dead Channel', 'Zero Hour', 'Chrome & Chalk', 'The Slow Burn', 'Kiko\'s Noodle Bar', 'The Last Exit', 'Static'] },
  { name: 'Street handle', group: 'Names', die: 'd20', rows: ['Jinx', 'Razor', 'Moth', 'Patch', 'Vex', 'Halo', 'Spanner', 'Ghostwire', 'Lucky', 'Dime', 'Crow', 'Sable', 'Tico', 'Fuse', 'Nova', 'Grit', 'Zip', 'Echo', 'Brick', 'Saint'] },
];

const ST = ['INT', 'REF', 'DEX', 'TECH', 'COOL', 'WILL', 'LUCK', 'MOVE', 'BODY', 'EMP'];
const hpOf = (st) => 10 + 5 * Math.ceil((st.BODY + st.WILL) / 2);
// skills: { 'Name': level } for the sheet's own skills, or { 'Name': { level, stat } } for new ones
function npc(name, group, about, role, s, skills, weapons, armour, extra = {}) {
  const stats = Object.fromEntries(ST.map((k, i) => [k, s[i]]));
  const hp = extra.hp ?? hpOf(stats);
  return { name, group, about, data: {
    name, handle: extra.handle || '', role, roleRank: extra.rank ?? 2, roleAbility: extra.ability || '',
    stats, hp, hpMax: hp, humanity: stats.EMP * 10, luckCur: stats.LUCK,
    armorHead: armour[0], armorBody: armour[1],
    skills, weapons: weapons.map(([n, skill, damage, rof = 2]) => ({ name: n, skill, damage, rof })),
    cyberware: extra.cyber || '', gear: extra.gear || '', notes: extra.notes || '', eddies: extra.eddies ?? 0,
  } };
}
const ag = (level) => ({ level, stat: 'REF' });
export const npcs = [
  // townsfolk
  npc('Fixer', 'Townsfolk', 'Brokers jobs, knows prices, owes favours.', 'Fixer', [7, 5, 5, 4, 8, 6, 6, 5, 5, 6],
    { Persuasion: 6, 'Human Perception': 6, Conversation: 5, Handgun: 4, Evasion: 3, Bribery: { level: 6, stat: 'COOL' }, Trading: { level: 5, stat: 'COOL' } },
    [['Heavy Pistol', 'Handgun', '3d6']], [7, 11], { rank: 5, ability: 'Operator 5', cyber: 'Cybereye with low-light; internal agent', eddies: 2000 }),
  npc('Ripperdoc', 'Townsfolk', 'Installs chrome in a back room, cash only.', 'Medtech', [8, 4, 6, 8, 6, 6, 5, 5, 5, 5],
    { 'First Aid': 6, Paramedic: { level: 6, stat: 'TECH' }, 'Cybertech': { level: 6, stat: 'TECH' }, Conversation: 3, Handgun: 2 },
    [['Medium Pistol', 'Handgun', '2d6']], [4, 7], { rank: 4, ability: 'Medicine 4', cyber: 'Tool hand; TeleOptics', gear: 'Surgical suite, airhypo, stolen meds' }),
  npc('Bartender', 'Townsfolk', 'Hears everything, says little, keeps a shotgun under the bar.', 'Exec', [6, 6, 6, 5, 7, 6, 5, 5, 7, 6],
    { 'Human Perception': 5, Conversation: 5, Persuasion: 4, 'Shoulder Arms': 4, Brawling: 4 }, [['Shotgun', 'Shoulder Arms', '5d6', 1]], [4, 7]),
  npc('Media', 'Townsfolk', 'Chasing the story the corps want buried.', 'Media', [7, 5, 6, 5, 7, 6, 6, 6, 4, 7],
    { Persuasion: 5, 'Human Perception': 6, Conversation: 6, Education: 5, Stealth: 4, Handgun: 2 }, [['Light Pistol', 'Handgun', '1d6']], [4, 7], { rank: 3, ability: 'Credibility 3' }),
  npc('Nomad driver', 'Townsfolk', 'Can get anything out of the city, for a price.', 'Nomad', [6, 7, 7, 6, 6, 6, 5, 7, 6, 5],
    { Driving: 7, 'Shoulder Arms': 5, Brawling: 4, Evasion: 4, 'Land Vehicle Tech': { level: 5, stat: 'TECH' } }, [['Assault Rifle', 'Shoulder Arms', '5d6', 1]], [7, 11], { rank: 4, ability: 'Moto 4' }),
  npc('Lawman', 'Townsfolk', 'Overworked beat cop; honest, mostly.', 'Lawman', [5, 6, 6, 5, 6, 6, 4, 5, 7, 5],
    { Handgun: 5, 'Shoulder Arms': 4, Brawling: 4, Perception: 5, Interrogation: { level: 4, stat: 'COOL' } }, [['Heavy Pistol', 'Handgun', '3d6'], ['Shotgun', 'Shoulder Arms', '5d6', 1]], [11, 11], { rank: 2, ability: 'Backup 2' }),
  // baddies
  npc('Ganger', 'Baddies', 'A booster punk with cheap chrome and a grudge.', 'Ganger', [4, 6, 6, 3, 5, 4, 3, 5, 6, 3],
    { Brawling: 4, 'Melee Weapon': 4, Handgun: 4, Evasion: 2, Athletics: 3 }, [['Medium Pistol', 'Handgun', '2d6'], ['Baseball bat', 'Melee Weapon', '2d6', 2]], [4, 4], { cyber: 'Cyberarm with spikes (or a hidden knife)' }),
  npc('Gang boss', 'Baddies', 'Rules a few blocks through fear and chrome.', 'Ganger', [6, 7, 7, 4, 8, 7, 5, 6, 8, 3],
    { Brawling: 6, 'Melee Weapon': 6, Handgun: 6, 'Shoulder Arms': 5, Persuasion: 5, Evasion: 4, Interrogation: { level: 5, stat: 'COOL' } },
    [['Very Heavy Pistol', 'Handgun', '4d6', 1], ['Heavy melee weapon', 'Melee Weapon', '3d6', 2]], [11, 12], { cyber: 'Armoured knuckles, wrist claws, speedware' }),
  npc('Corp security', 'Baddies', 'Corporate guard with good gear and orders.', 'Solo', [5, 6, 6, 4, 6, 5, 4, 5, 6, 4],
    { Handgun: 5, 'Shoulder Arms': 5, Brawling: 4, Perception: 4, Evasion: 3 }, [['SMG', 'Handgun', '2d6', 1], ['Heavy Pistol', 'Handgun', '3d6']], [11, 11]),
  npc('Corp heavy', 'Baddies', 'Full-body armour, heavy gun, no conscience.', 'Solo', [5, 8, 7, 4, 7, 6, 4, 6, 9, 2],
    { 'Shoulder Arms': 7, 'Heavy Weapons': { level: 6, stat: 'REF' }, Brawling: 5, Evasion: 4, Perception: 4 },
    [['Assault Rifle', 'Shoulder Arms', '5d6', 1], ['Grenade launcher', 'Heavy Weapons', '6d6', 1]], [13, 13], { cyber: 'Subdermal armour, cyberoptics with targeting' }),
  npc('Hostile netrunner', 'Baddies', 'Rides the building\'s cameras and turrets.', 'Netrunner', [8, 6, 6, 7, 6, 6, 5, 5, 4, 4],
    { Interface: { level: 6, stat: 'INT' }, Electronics: { level: 5, stat: 'TECH' }, Handgun: 3, Stealth: 4 }, [['Light Pistol', 'Handgun', '1d6']], [4, 4],
    { rank: 5, ability: 'Interface 5', cyber: 'Neural link, interface plugs', gear: 'Cyberdeck with attack, defence and counter-intrusion programs' }),
  npc('Cyberpsycho', 'Baddies', 'Too much chrome, not enough human left.', 'Solo', [4, 8, 8, 4, 2, 8, 3, 7, 10, 0],
    { Brawling: 7, 'Melee Weapon': 7, 'Shoulder Arms': 6, Evasion: 6, Athletics: 5 },
    [['Arm blades', 'Melee Weapon', '3d6', 2], ['Popup heavy SMG', 'Handgun', '3d6', 1]], [13, 13], { hp: 60, cyber: 'Cyberarms with arm blades, speedware, subdermal armour, cyberlegs', notes: 'Fights to the death. An armoured police squad arrives within a few rounds.' }),
  npc('Combat drone', 'Baddies', 'Flying security drone with a built-in gun.', 'Drone', [0, 6, 6, 0, 10, 10, 0, 8, 4, 0],
    { Handgun: 4, Perception: 5, Evasion: 4 }, [['Built-in SMG', 'Handgun', '2d6', 1]], [0, 7], { hp: 20, notes: 'Can be hijacked by a netrunner. Flies; immune to fear.' }),
];
