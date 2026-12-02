// Year Zero (generic): our own genre-neutral tables and NPCs. NPCs use the generic sheet (Strength, Agility, Wits, Empathy).
export const tables = [
  { name: 'Journey event', group: 'Journeys', die: 'd12', rows: [
    'A bridge is out', 'Tracks of something large', 'A storm rolls in', 'Strangers camped by the road', 'A wounded animal', 'An abandoned cart, still loaded',
    'The water is bad', 'Someone is following', 'A shortcut, or a trap', 'Ruins nobody mentioned', 'A trader with odd goods', 'Total, peaceful quiet',
  ] },
  { name: 'Threat on the horizon', group: 'Adventure', die: 'd8', rows: [
    'A sickness spreading from the east', 'Raiders who want the supplies', 'Something waking under the ground', 'A powerful family taking over',
    'Food running out', 'A fire that won\'t go out', 'A strange signal', 'Someone the group trusted has vanished',
  ] },
  { name: 'Push consequence', group: 'Rules help', die: 'd6', rows: [
    'Hurt yourself: take 1 damage', 'Break or lose a bit of gear', 'Make a lot of noise', 'Take far longer than planned',
    'Owe someone a favour', 'Lose your nerve: −1 die next roll',
  ] },
  { name: 'Find', group: 'Loot', die: 'd10', rows: [
    'Rations for a few days', 'A working torch', 'A map with a mark on it', 'Rope and a hook', 'A small knife',
    'Medicine (a gear die for Healing)', 'Coins or barter goods', 'A strange device', 'A diary', 'Nothing useful, but a clue',
  ] },
  { name: 'Name', group: 'Names', die: 'd20', rows: ['Ada', 'Bram', 'Cora', 'Dag', 'Elin', 'Finn', 'Greta', 'Hal', 'Isa', 'Jon', 'Kari', 'Leif', 'Mira', 'Nils', 'Olga', 'Pell', 'Runa', 'Sten', 'Tove', 'Ulf'] },
];

const SKILLS = [['Force', 'Strength'], ['Endurance', 'Strength'], ['Melee', 'Strength'], ['Move', 'Agility'], ['Stealth', 'Agility'], ['Marksmanship', 'Agility'],
  ['Observation', 'Wits'], ['Lore', 'Wits'], ['Survival', 'Wits'], ['Insight', 'Empathy'], ['Manipulation', 'Empathy'], ['Healing', 'Empathy']];
export function npc(name, group, about, concept, [Strength, Agility, Wits, Empathy], skills, notes = '') {
  return { name, group, about, data: {
    name, template: 'yze', concept,
    attrs: { Strength, Agility, Wits, Empathy }, damage: { Strength: 0, Agility: 0, Wits: 0, Empathy: 0 },
    skills: SKILLS.map(([n, attr]) => ({ name: n, attr, level: skills[n] || 0 })), notes,
  } };
}
export const npcs = [
  npc('Villager', 'Townsfolk', 'Farmer, labourer, anyone.', 'Villager', [3, 2, 2, 3], { Endurance: 1, Insight: 1 }),
  npc('Guard', 'Townsfolk', 'Paid to stand there.', 'Guard', [4, 3, 2, 2], { Melee: 2, Observation: 2, Marksmanship: 1 }),
  npc('Healer', 'Townsfolk', 'Patches up anyone.', 'Healer', [2, 3, 3, 4], { Healing: 3, Insight: 2, Lore: 1 }),
  npc('Trader', 'Townsfolk', 'Always has what you need, for too much.', 'Trader', [2, 2, 4, 4], { Manipulation: 3, Insight: 2, Observation: 1 }),
  npc('Raider', 'Baddies', 'Takes what they want.', 'Raider', [4, 3, 2, 2], { Melee: 2, Marksmanship: 2, Move: 1 }, 'Weapon: club (damage 1) or bow (damage 1).'),
  npc('Raider boss', 'Baddies', 'Leads by fear.', 'Raider boss', [5, 3, 3, 3], { Melee: 3, Manipulation: 2, Force: 2 }, 'Weapon: heavy blade (damage 2).'),
  npc('Cult leader', 'Baddies', 'Speaks softly. People do what they say.', 'Cult leader', [2, 2, 4, 5], { Manipulation: 4, Insight: 3, Lore: 2 }),
  npc('Beast', 'Monsters', 'A predator that hunts in the dark.', 'Beast', [5, 4, 2, 1], { Melee: 3, Stealth: 3, Move: 2, Observation: 2 }, 'Bite: damage 2.'),
  npc('Scavenger', 'Townsfolk', 'Knows where the good stuff is buried.', 'Scavenger', [3, 3, 3, 2], { Survival: 2, Stealth: 2, Observation: 1 }),
  npc('Bandit', 'Baddies', 'Lies in wait by the road.', 'Bandit', [3, 4, 2, 2], { Marksmanship: 2, Stealth: 2, Melee: 1 }, 'Bow (damage 1).'),
];
