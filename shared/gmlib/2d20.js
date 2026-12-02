// 2d20: our own genre-neutral tables and NPCs. NPCs come in three sizes, Modiphius-style: minions (a little
// stress, no talents), troopers and notable foes. Attributes Agility, Brawn, Coordination, Insight, Reason, Will.
export const tables = [
  { name: 'Spend Threat', group: 'GM help', die: 'd10', rows: [
    'Reinforcements: {1d3} more minions arrive (1 Threat each)', 'A complication on the environment: fire, collapse, alarm', 'An enemy acts first this round', 'An enemy re-rolls a failed test',
    'Something the heroes need breaks', 'The weather or light turns against them', 'A hidden enemy reveals itself', 'A notable foe recovers some stress',
    'A door slams shut, a bridge falls', 'Bad news arrives from elsewhere',
  ] },
  { name: 'Spend Momentum', group: 'Player help', die: 'd8', rows: [
    'Obtain information: ask the GM a question', 'Create an obstacle for the enemy', 'Bonus damage: +1 die per Momentum', 'Recover a point of stress',
    'Act again, or hand your turn to an ally', 'Penetrate cover or armour', 'Find extra gear or ammunition', 'Do it faster than expected',
  ] },
  { name: 'Mission complication', group: 'Adventure', die: 'd8', rows: [
    'The contact is dead', 'The papers are forged badly', 'An informer on the team', 'The target moved last night',
    'Radio silence', 'The bridge is guarded twice as heavily', 'A civilian recognises someone', 'The weather grounds all aircraft',
  ] },
  { name: 'Codename', group: 'Names', die: 'd20', rows: ['Ash', 'Badger', 'Comet', 'Drake', 'Echo', 'Falcon', 'Gannet', 'Heron', 'Ivory', 'Jackdaw', 'Kestrel', 'Lantern', 'Magpie', 'Nightjar', 'Osprey', 'Plover', 'Raven', 'Swift', 'Thistle', 'Wren'] },
];

const SK = [['Academia', 'Reason'], ['Athletics', 'Brawn'], ['Engineering', 'Reason'], ['Fighting', 'Agility'], ['Medicine', 'Insight'], ['Observation', 'Insight'],
  ['Persuasion', 'Will'], ['Resilience', 'Brawn'], ['Stealth', 'Agility'], ['Survival', 'Insight'], ['Tactics', 'Reason'], ['Vehicles', 'Coordination']];
// attrs [Agility, Brawn, Coordination, Insight, Reason, Will]; skills { Name: rank } (rank alone; focus text after "|")
export function npc(name, group, about, concept, a, skills, weapons, { stress = 5, notes = '' } = {}) {
  return { name, group, about, data: {
    name, concept,
    attrs: { Agility: a[0], Brawn: a[1], Coordination: a[2], Insight: a[3], Reason: a[4], Will: a[5] },
    skills: SK.map(([n, attr]) => { const [lvl, focus = ''] = String(skills[n] ?? 0).split('|'); return { name: n, attr, level: +lvl || 0, focus }; }),
    stress: 0, stressMax: stress, fortune: 0,
    weapons: weapons.map(([n, damage, qualities = '']) => ({ name: n, damage, qualities })), notes,
  } };
}
export const npcs = [
  npc('Civilian', 'Townsfolk', 'Shopkeeper, clerk, farmer.', 'Minion', [7, 7, 7, 8, 7, 7], { Persuasion: 1, Observation: 1 }, [['Fists', 2, 'Stun']], { stress: 3 }),
  npc('Police officer', 'Townsfolk', 'Local law: suspicious of strangers.', 'Trooper', [8, 8, 8, 8, 7, 8], { Fighting: 1, Observation: 2, Persuasion: 1, Vehicles: 1 }, [['Truncheon', 3, 'Stun'], ['Pistol', 4, 'Close quarters']], { stress: 8 }),
  npc('Doctor', 'Townsfolk', 'Knows more than they say.', 'Trooper', [7, 7, 9, 10, 10, 9], { Medicine: '3|Surgery', Academia: 2, Observation: 2 }, [['Scalpel', 2, 'Vicious']], { stress: 8 }),
  npc('Soldier', 'Baddies', 'One of a squad. Comes in groups.', 'Minion', [8, 9, 9, 8, 7, 8], { Fighting: 1, Resilience: 1, Observation: 1, Athletics: 1 }, [['Rifle', 5, 'Vicious 1'], ['Bayonet', 3]], { stress: 5, notes: 'Minions: one hit takes them out. Group them into a squad to roll together.' }),
  npc('Sergeant', 'Baddies', 'Barks orders, keeps the squad together.', 'Trooper', [9, 10, 9, 9, 8, 10], { Fighting: 2, Tactics: 2, Resilience: 2, Observation: 1, Persuasion: 1 }, [['Submachine gun', 5, 'Burst, Close quarters'], ['Grenade', 5, 'Area, Blast']], { stress: 12 }),
  npc('Spy', 'Baddies', 'Smiles, listens, reports.', 'Trooper', [9, 7, 9, 11, 10, 10], { Persuasion: '3|Lies', Stealth: 2, Observation: 2, Academia: 1 }, [['Hidden pistol', 3, 'Close quarters, Hidden']], { stress: 9 }),
  npc('Cult adept', 'Baddies', 'Has seen things, and wants more.', 'Notable', [8, 7, 8, 11, 10, 12], { Academia: '3|Occult', Persuasion: 2, Fighting: 1 }, [['Ritual knife', 3, 'Vicious']], { stress: 12, notes: 'Spends Threat to work dark rites: a curse, a summoning, a stolen memory.' }),
  npc('Officer', 'Baddies', 'Cold, clever and in charge.', 'Notable', [9, 9, 9, 11, 11, 11], { Tactics: '3|Command', Persuasion: 2, Fighting: 2, Observation: 2 }, [['Pistol', 4, 'Close quarters']], { stress: 14 }),
  npc('Horror', 'Monsters', 'Something that should not exist.', 'Nemesis', [10, 14, 8, 10, 6, 13], { Fighting: 3, Athletics: 2, Stealth: 2, Resilience: 3 }, [['Claws and teeth', 6, 'Vicious 2, Fearsome']], { stress: 20, notes: 'Armour 2. Seeing it is a Will test (difficulty 2) or take mental stress.' }),
  npc('Guard dog', 'Monsters', 'Trained to bite first.', 'Minion', [10, 8, 6, 9, 4, 8], { Fighting: 2, Observation: 3, Athletics: 2 }, [['Bite', 3, 'Vicious 1']], { stress: 4 }),
];
