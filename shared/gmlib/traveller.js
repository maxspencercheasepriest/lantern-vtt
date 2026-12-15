// Traveller: our own tables and NPCs (characteristics, skills and weapons only; no setting or rulebook text).
export const tables = [
  { name: 'Starport encounter', group: 'Encounters', die: '2d6', rows: [
    [2, 'A customs officer with a grudge pulls the crew aside'], [3, 'A brawl between two ship crews in the concourse'], [4, 'A broker offers cargo at a suspiciously good price'],
    [5, 'A stowaway begs passage off-world'], [6, 'Port authority wants berthing fees paid in advance'], [7, 'A noisy, crowded port; nothing unusual'],
    [8, 'An old contact spots one of the crew'], [9, 'A patron looking for a discreet ship'], [10, 'A merchant captain selling a damaged ship cheap'],
    [11, 'Security lockdown: someone has been shot in the docks'], [12, 'A noble\'s yacht arrives and the whole port bows'],
  ] },
  { name: 'Patron', group: 'Adventure', die: '2d6', rows: [
    [2, 'A crime boss who never asks twice'], [3, 'A scientist needing a sample from a quarantined world'], [4, 'A corporate agent wanting something "lost"'],
    [5, 'A refugee family with a heirloom to sell'], [6, 'A merchant needing an escort through pirate space'], [7, 'A broker with a cargo that must arrive by a deadline'],
    [8, 'A journalist chasing a cover-up'], [9, 'A noble whose heir has gone missing'], [10, 'A naval officer recruiting deniable help'],
    [11, 'An archaeologist with a map of ruins'], [12, 'An alien envoy with an unclear request'],
  ] },
  { name: 'Space encounter', group: 'Encounters', die: '2d6', rows: [
    [2, 'A drifting ship, powered down, with its airlock open'], [3, 'Pirates demanding cargo'], [4, 'A naval patrol orders the ship to heave to'],
    [5, 'A distress call that may be bait'], [6, 'A free trader looking to swap news and spares'], [7, 'Nothing on the scanners'],
    [8, 'Mining drones on an erratic course'], [9, 'A survey ship mapping the system'], [10, 'A slow ore hauler that wants an escort'],
    [11, 'Debris from a recent battle'], [12, 'Something on sensors that shouldn\'t be there, then gone'],
  ] },
  { name: 'Rumour', group: 'Adventure', die: 'd12', rows: [
    'A gas giant\'s moon has a ruined base nobody owns', 'A megacorporation is buying up all the medical supplies in the subsector', 'The local government is about to fall', 'A famous ship was seen running dark two jumps from here',
    'Prices for luxury goods will triple next month', 'A naval cruiser has gone missing', 'The starport\'s chief engineer is selling spare parts on the side', 'An alien artefact turned up at an auction',
    'Pirates have a base in the asteroid belt', 'A plague ship is in orbit, and nobody is saying so', 'A world has been interdicted, and nobody knows why', 'A rich eccentric wants to hire a crew to "go where no one goes"',
  ] },
  { name: 'World quirk', group: 'Locations', die: 'd12', rows: [
    'Weapons are banned outside the starport', 'Everyone wears masks in public', 'The locals distrust offworlders deeply', 'Constant storms; travel only by tunnel',
    'Ruled by an AI that nobody admits to', 'Religious festival: everything shuts for a week', 'Bartering only; credits refused', 'Two rival cities, one world',
    'The planet\'s day lasts 60 hours', 'Native wildlife sacred and protected', 'Bureaucracy: permits for everything', 'Recent war, ruins everywhere',
  ] },
  { name: 'Speculative cargo', group: 'Trade', die: '2d6', rows: [
    [2, 'Illegal weapons (big profit, bigger risk)'], [3, 'Medical drugs, sealed'], [4, 'Luxury foods'], [5, 'Machine parts'], [6, 'Textiles'],
    [7, 'Common consumer goods'], [8, 'Industrial chemicals'], [9, 'Electronics'], [10, 'Polymers and plastics'], [11, 'Rare metals'], [12, 'Exotic antiquities (questionable provenance)'],
  ] },
  { name: 'Spacer name', group: 'Names', die: 'd20', rows: ['Ayla Mbeki', 'Bram Okafor', 'Chen Vasquez', 'Dov Ilyin', 'Esra Kaya', 'Farid Holm', 'Gita Strand', 'Hal Adeyemi', 'Ines Kovac', 'Jun Takeda', 'Kofi Brandt', 'Lena Morrow', 'Mika Sato', 'Nadia Cruz', 'Oskar Reyes', 'Priya Lund', 'Rafe Oduya', 'Sol Petrov', 'Tova Haas', 'Yusuf Varga'] },
  { name: 'Animal encounter', group: 'Encounters', die: '2d6', rows: [
    [2, 'A huge herbivore, panicked and stampeding'], [3, 'A swarm of tiny biters'], [4, 'Pouncers lying in wait in long grass'], [5, 'A grazing herd that ignores them'],
    [6, 'A scavenger following the party'], [7, 'Small harmless creatures, curious'], [8, 'A territorial beast guarding a nest'], [9, 'Flying hunters circling overhead'],
    [10, 'A trapper that digs a pit and waits'], [11, 'A creature that mimics voices'], [12, 'Something enormous, far off; the ground shakes'],
  ] },
];

const CH = ['STR', 'DEX', 'END', 'INT', 'EDU', 'SOC'];
// skills: 'Name:level' with the characteristic usually rolled after a slash, e.g. 'Gun Combat (slug):1/DEX'
function npc(name, group, about, career, upp, skills, weapons, armour = '', notes = '') {
  return { name, group, about, data: {
    name, career, species: 'Human',
    chars: Object.fromEntries(CH.map((c, i) => [c, { max: upp[i], cur: upp[i] }])),
    skills: skills.map((s) => { const [, n, l, c] = /^(.+):(-?\d+)\/(\w+)$/.exec(s); return { name: n, level: +l, char: c }; }),
    weapons: weapons.map(([n, damage, skill]) => ({ name: n, damage, skill })),
    // "Cloth armour (+8)" → protection 8, so the sheet's Take it button knows
    armour: armour.replace(/\s*\(\+\d+\)\s*$/, ''), protection: +(/\(\+(\d+)\)/.exec(armour)?.[1] || 0), notes,
  } };
}
export const npcs = [
  // townsfolk
  npc('Starport official', 'Townsfolk', 'Stamps the forms; can make life very slow.', 'Bureaucrat', [6, 6, 6, 8, 9, 7], ['Admin:2/EDU', 'Advocate:1/EDU', 'Persuade:1/SOC', 'Streetwise:0/INT'], [['Stunner', '2d6 (stun)', 'Gun Combat (energy)']]),
  npc('Broker', 'Townsfolk', 'Finds cargo, takes a cut, knows everybody.', 'Merchant', [6, 7, 7, 9, 8, 7], ['Broker:2/INT', 'Persuade:2/SOC', 'Deception:1/INT', 'Streetwise:1/INT', 'Admin:1/EDU'], [['Body pistol', '2d6', 'Gun Combat (slug)']]),
  npc('Merchant captain', 'Townsfolk', 'Runs a battered free trader on borrowed money.', 'Merchant', [7, 8, 8, 8, 8, 7], ['Pilot (spacecraft):2/DEX', 'Broker:1/INT', 'Astrogation:1/EDU', 'Leadership:1/SOC', 'Gun Combat (slug):1/DEX'], [['Autopistol', '3d6-3', 'Gun Combat (slug)']], 'Mesh jacket (+5)'),
  npc('Noble patron', 'Townsfolk', 'Rich, entitled, generous when it suits.', 'Noble', [6, 7, 6, 9, 10, 12], ['Diplomat:2/SOC', 'Leadership:1/SOC', 'Carouse:1/SOC', 'Art (performer):1/INT'], [['Ceremonial blade', '2d6', 'Melee (blade)']]),
  npc('Scientist', 'Townsfolk', 'Absorbed in research, oblivious to danger.', 'Scholar', [5, 7, 6, 11, 11, 7], ['Science (any):3/EDU', 'Electronics (sensors):1/EDU', 'Medic:1/EDU', 'Investigate:1/INT'], [['Unarmed', '1d6', 'Melee (unarmed)']]),
  npc('Ship\'s mechanic', 'Townsfolk', 'Keeps the drives running and the captain honest.', 'Merchant', [8, 8, 9, 8, 7, 5], ['Engineer (m-drive):2/EDU', 'Engineer (j-drive):1/EDU', 'Mechanic:2/EDU', 'Vacc Suit:1/DEX', 'Melee (bludgeon):1/STR'], [['Hydro-spanner', '2d6', 'Melee (bludgeon)']]),
  npc('Mercenary', 'Townsfolk', 'Hired gun, could be friend or foe.', 'Army', [9, 8, 9, 7, 6, 5], ['Gun Combat (slug):2/DEX', 'Melee (blade):1/DEX', 'Recon:1/INT', 'Tactics (military):1/INT', 'Heavy Weapons (portable):1/DEX'], [['Assault rifle', '3d6', 'Gun Combat (slug)'], ['Dagger', '1d6+2', 'Melee (blade)']], 'Flak jacket (+3)'),
  // baddies
  npc('Pirate', 'Baddies', 'Space-going raider, desperate and dangerous.', 'Rogue', [8, 8, 8, 6, 5, 4], ['Gun Combat (slug):1/DEX', 'Melee (blade):1/DEX', 'Vacc Suit:1/DEX', 'Gunner (turret):1/DEX', 'Streetwise:0/INT'], [['Shotgun', '4d6', 'Gun Combat (slug)'], ['Cutlass', '3d6', 'Melee (blade)']], 'Jack (+1)'),
  npc('Pirate captain', 'Baddies', 'Runs a corsair crew with fear and shares.', 'Rogue', [8, 9, 8, 9, 7, 6], ['Pilot (spacecraft):2/DEX', 'Gun Combat (slug):2/DEX', 'Melee (blade):2/DEX', 'Leadership:2/SOC', 'Tactics (naval):1/INT', 'Deception:1/INT'], [['Autopistol', '3d6-3', 'Gun Combat (slug)'], ['Cutlass', '3d6', 'Melee (blade)']], 'Cloth armour (+8)'),
  npc('Corporate security', 'Baddies', 'Well-equipped guards who follow procedure.', 'Agent', [8, 8, 8, 7, 7, 6], ['Gun Combat (energy):1/DEX', 'Melee (bludgeon):1/STR', 'Recon:1/INT', 'Electronics (comms):0/EDU'], [['Laser pistol', '3d6', 'Gun Combat (energy)'], ['Stun baton', '2d6 (stun)', 'Melee (bludgeon)']], 'Flak jacket (+3)'),
  npc('Starport thug', 'Baddies', 'Dockside muscle with a cosh.', 'Rogue', [9, 7, 8, 5, 4, 4], ['Melee (bludgeon):1/STR', 'Melee (unarmed):1/STR', 'Streetwise:1/INT', 'Gun Combat (slug):0/DEX'], [['Cosh', '2d6', 'Melee (bludgeon)'], ['Body pistol', '2d6', 'Gun Combat (slug)']]),
  npc('Assassin', 'Baddies', 'Patient, precise and very expensive.', 'Agent', [7, 11, 8, 9, 8, 7], ['Gun Combat (slug):3/DEX', 'Stealth:2/DEX', 'Deception:2/INT', 'Melee (blade):2/DEX', 'Recon:1/INT', 'Medic:1/EDU'], [['Accurised rifle', '3d6+3', 'Gun Combat (slug)'], ['Monoblade', '2d6+2', 'Melee (blade)']], 'Cloth armour (+8)'),
  npc('Customs enforcer', 'Baddies', 'Armed customs agent with boarding rights.', 'Agent', [8, 8, 8, 8, 8, 7], ['Gun Combat (slug):1/DEX', 'Investigate:1/INT', 'Admin:1/EDU', 'Vacc Suit:1/DEX', 'Melee (bludgeon):1/STR'], [['Snub pistol', '3d6-3', 'Gun Combat (slug)'], ['Stun baton', '2d6 (stun)', 'Melee (bludgeon)']], 'Vacc suit (+4)'),
  npc('Rebel guerrilla', 'Baddies', 'Fighting for a cause, with old weapons.', 'Army', [8, 8, 9, 7, 5, 5], ['Gun Combat (slug):1/DEX', 'Survival:1/EDU', 'Stealth:1/DEX', 'Explosives:1/EDU'], [['Rifle', '3d6', 'Gun Combat (slug)'], ['Grenade', '5d6 (blast 9m)', 'Athletics (dexterity)']]),
  // creatures (generic, our own)
  npc('Pouncer', 'Creatures', 'Lean hunter that waits in cover then leaps.', 'Animal', [9, 12, 8, 1, 0, 0], ['Melee (natural):2/DEX', 'Stealth:3/DEX', 'Recon:2/INT', 'Athletics (dexterity):2/DEX'], [['Claws and teeth', '3d6', 'Melee (natural)']], 'Hide (+2)', 'Attacks from surprise; flees if badly hurt.'),
  npc('Grazer bull', 'Creatures', 'Big herd animal, dangerous when it charges.', 'Animal', [18, 5, 16, 1, 0, 0], ['Melee (natural):1/STR', 'Survival:1/EDU'], [['Horns / trample', '4d6', 'Melee (natural)']], 'Hide (+4)', 'Stampedes if the herd is panicked.'),
];
