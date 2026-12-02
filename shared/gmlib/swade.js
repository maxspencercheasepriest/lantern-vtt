// Savage Worlds: our own genre-neutral tables and NPCs (traits and gear only; no rulebook text).
export const tables = [
  { name: 'Villain\'s scheme', group: 'Adventure', die: 'd12', rows: [
    'Steal a relic that wakes something up', 'Poison the town\'s water to buy the land cheap', 'Kidnap the one person who can stop them', 'Start a war between two factions and sell to both',
    'Frame the heroes for a crime', 'Open a door that should stay shut', 'Replace a leader with a double', 'Blackmail half the town council',
    'Hold a festival hostage', 'Raise an army from the graveyard', 'Steal a train full of gold', 'Wipe out a rival and take their crown',
  ] },
  { name: 'Where the fight happens', group: 'Scenes', die: 'd12', rows: [
    'On top of a moving train', 'In a burning building', 'In a crowded market', 'On a rope bridge over a gorge',
    'In a flooded cellar', 'In a graveyard at midnight', 'Among the gears of a clock tower', 'On a ship in a storm',
    'In a narrow canyon', 'In a dance hall, while the band plays on', 'In a mine with failing supports', 'In the villain\'s own library',
  ] },
  { name: 'Fight complication', group: 'Scenes', die: 'd10', rows: [
    'Innocent bystanders in the line of fire', 'The floor gives way', 'Reinforcements arrive in {1d4} rounds', 'A fire spreads each round',
    'The villain escapes with the prize', 'Lights go out', 'A hostage is taken', 'The weather turns wild',
    'Something bigger turns up to feed', 'The ground shakes; everyone is Distracted',
  ] },
  { name: 'Henchman quirk', group: 'People', die: 'd10', rows: [
    'Talks too much when nervous', 'Secretly wants to switch sides', 'Fanatically loyal', 'Cowardly; flees when Shaken',
    'Collects trophies from victims', 'Wants the boss\'s job', 'Always eating', 'Has a pet that fights too',
    'Superstitious; won\'t fight under a full moon', 'The boss\'s little brother',
  ] },
  { name: 'Pulp name', group: 'Names', die: 'd20', rows: ['Ace Calloway', 'Bess Harlow', 'Cyrus Vance', 'Dolly Grange', 'Eli Strickland', 'Frankie Moss', 'Gus Delacroix', 'Hattie Bell', 'Ira Quill', 'Jade Monroe', 'Knox Barrow', 'Lola Vega', 'Mack Tolliver', 'Nell Ashby', 'Otis Crane', 'Pearl Dunning', 'Rex Holloway', 'Sadie Locke', 'Tex Marlow', 'Vera Cole'] },
];

const A = ['Agility', 'Smarts', 'Spirit', 'Strength', 'Vigor'];
const SKILL_ATTR = { Athletics: 'Agility', Fighting: 'Agility', Shooting: 'Agility', Stealth: 'Agility', Driving: 'Agility', Riding: 'Agility', Thievery: 'Agility', Boating: 'Agility', Piloting: 'Agility',
  Notice: 'Smarts', 'Common Knowledge': 'Smarts', Healing: 'Smarts', Survival: 'Smarts', Occult: 'Smarts', Research: 'Smarts', Repair: 'Smarts', Taunt: 'Smarts', Spellcasting: 'Smarts', Gambling: 'Smarts', Battle: 'Smarts',
  Persuasion: 'Spirit', Intimidation: 'Spirit', Performance: 'Spirit', Faith: 'Spirit' };
// attrs 'd6 d6 d6 d8 d8' style numbers, skills { Name: die }, weapons [name, damage, ap, range]
export function npc(name, group, about, concept, attrs, skills, weapons, { wild = false, armor = 0, pace = 6, edges = '', notes = '', tough = 0 } = {}) {
  return { name, group, about, data: {
    name, concept, wildCard: wild, rank: wild ? 'Seasoned' : 'Novice', bennies: wild ? 2 : 0,
    attrs: Object.fromEntries(A.map((k, i) => [k, String(attrs[i])])),
    skills: Object.entries(skills).map(([n, die]) => ({ name: n, attr: SKILL_ATTR[n] || 'Agility', die: String(die) })),
    pace, armor, toughBonus: tough,
    weapons: weapons.map(([n, damage, ap = 0, range = '']) => ({ name: n, damage, ap, range })),
    edges, notes,
  } };
}
export const npcs = [
  // townsfolk
  npc('Townsperson', 'Townsfolk', 'Shopkeeper, farmer, clerk: anyone without a gun.', 'Civilian', [6, 6, 6, 6, 6], { Notice: 6, 'Common Knowledge': 6, Persuasion: 4, Athletics: 4 }, [['Fists', 'Str']]),
  npc('Lawman', 'Townsfolk', 'Sheriff, marshal or constable.', 'Lawman', [8, 6, 8, 6, 6], { Shooting: 8, Fighting: 6, Notice: 6, Intimidation: 6, Riding: 6, Athletics: 6 }, [['Revolver', '2d6+1', 1, '12/24/48'], ['Rifle', '2d8', 2, '24/48/96']], { wild: true, armor: 1, edges: 'Quick Draw' }),
  npc('Doctor', 'Townsfolk', 'Patches up anyone who pays (and some who don\'t).', 'Doctor', [6, 8, 6, 4, 6], { Healing: 8, Notice: 6, Persuasion: 6, 'Common Knowledge': 8 }, [['Scalpel', 'Str+d4']], { edges: 'Healer' }),
  npc('Scholar', 'Townsfolk', 'Knows the old legends. Possibly too well.', 'Scholar', [4, 10, 6, 4, 6], { Research: 10, Occult: 8, Notice: 6, 'Common Knowledge': 8 }, [['Walking cane', 'Str+d4']]),
  npc('Soldier', 'Townsfolk', 'A trained trooper; friend or foe.', 'Soldier', [6, 6, 6, 6, 8], { Fighting: 6, Shooting: 6, Athletics: 6, Notice: 6, Stealth: 4 }, [['Rifle', '2d8', 2, '24/48/96'], ['Bayonet', 'Str+d4']], { armor: 2 }),
  // baddies
  npc('Thug', 'Baddies', 'Hired muscle with a club and no imagination.', 'Thug', [6, 4, 6, 8, 6], { Fighting: 6, Intimidation: 6, Athletics: 6, Notice: 4, Shooting: 4 }, [['Club', 'Str+d6'], ['Knife', 'Str+d4', 0, '3/6/12']]),
  npc('Gunman', 'Baddies', 'Quick on the trigger, slow on the uptake.', 'Gunman', [8, 4, 6, 6, 6], { Shooting: 8, Fighting: 6, Athletics: 6, Notice: 6, Intimidation: 6 }, [['Revolver', '2d6+1', 1, '12/24/48'], ['Shotgun', '3d6', 0, '12/24/48']]),
  npc('Cultist', 'Baddies', 'Robed fanatic with a wicked blade.', 'Cultist', [6, 6, 8, 6, 6], { Fighting: 6, Stealth: 6, Occult: 6, Notice: 6, Intimidation: 4 }, [['Ritual dagger', 'Str+d4']], { notes: 'Fanatic: +2 to recover from Shaken.' }),
  npc('Cult priest', 'Baddies', 'Leads the rites and casts dark powers.', 'Priest', [6, 8, 10, 6, 6], { Spellcasting: 10, Fighting: 6, Occult: 10, Intimidation: 8, Notice: 6, Persuasion: 8 }, [['Sacrificial knife', 'Str+d4']], { wild: true, edges: 'Arcane Background (Magic), Power Points', notes: 'Powers (pick): bolt, fear, puppet, summon ally. 15 Power Points.' }),
  npc('Bandit chief', 'Baddies', 'Runs the gang, wants the gold, hates witnesses.', 'Outlaw', [8, 6, 8, 8, 8], { Shooting: 10, Fighting: 8, Riding: 8, Intimidation: 8, Notice: 6, Athletics: 6 }, [['Pair of revolvers', '2d6+1', 1, '12/24/48'], ['Bowie knife', 'Str+d4+1']], { wild: true, armor: 1, edges: 'Two-Gun Kid, Command' }),
  npc('Villain mastermind', 'Baddies', 'The brains behind it all, always one step ahead.', 'Mastermind', [6, 12, 10, 6, 6], { Persuasion: 10, Intimidation: 8, Notice: 10, Shooting: 6, Research: 10, Taunt: 8 }, [['Derringer', '2d4', 0, '3/6/12']], { wild: true, edges: 'Command, Level Headed, Rich', notes: 'Always has an escape route and a few henchmen nearby.' }),
  // monsters
  npc('Zombie', 'Monsters', 'Shambling dead with a nasty bite.', 'Undead', [6, 4, 6, 6, 6], { Fighting: 6, Notice: 4, Intimidation: 6 }, [['Claws / bite', 'Str+d4']], { pace: 4, tough: 1, notes: 'Undead: +2 Toughness, +2 to recover from Shaken, no extra damage from called shots, immune to disease and poison. Fearless. Weakness: head (+4 damage).' }),
  npc('Wolf', 'Monsters', 'Pack hunter.', 'Animal', [8, 4, 6, 6, 6], { Fighting: 6, Notice: 10, Athletics: 8, Stealth: 6, Intimidation: 6 }, [['Bite', 'Str+d6']], { pace: 8, notes: 'Go for the throat: on a raise, hits the least armoured spot. Size −1.' }),
  npc('Brute monster', 'Monsters', 'A hulking horror: troll, ogre, or something worse.', 'Monster', [6, 4, 8, 12, 10], { Fighting: 8, Intimidation: 10, Notice: 6, Athletics: 6 }, [['Club or claws', 'Str+d8']], { wild: true, armor: 2, tough: 3, notes: 'Size 3 (Large): +3 Toughness, attackers get +2 to hit it. Hardy: a second Shaken doesn\'t cause a Wound.' }),
  npc('Restless spirit', 'Monsters', 'A ghost bound to the place it died.', 'Spirit', [6, 6, 10, 4, 6], { Fighting: 6, Notice: 8, Stealth: 10, Intimidation: 10 }, [['Chilling touch', 'Str+d4']], { notes: 'Ethereal: only magic or its weakness can harm it. Fear (−2) on sight. Weakness (pick): salt, iron or its own remains.' }),
];
