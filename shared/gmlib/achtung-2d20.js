// Achtung! Cthulhu (2d20) setting pack: our own secret-war tables and 2d20 NPCs. No setting text or characters.
import { npc } from './2d20.js';
import { tables as swTables } from './achtung-sw.js';

// the mission tables suit either edition
export const tables = swTables.filter((t) => t.group !== 'Names').concat([
  { name: 'Threat spend (secret war)', group: 'GM help', die: 'd6', rows: ['A patrol turns down this street', 'The radio picks up chanting', 'An agent\'s papers are questioned', 'The lights fail across the district', 'Something follows the team\'s scent', 'A trusted contact has been replaced'] },
]);

export const npcs = [
  npc('Partisan', 'Townsfolk', 'Knows every back road.', 'Trooper', [9, 8, 8, 9, 7, 9], { Stealth: 2, Survival: 2, Fighting: 1, Observation: 1 }, [['Submachine gun', 5, 'Burst, Close quarters']], { stress: 9 }),
  npc('Enemy rifleman', 'Baddies', 'One of many.', 'Minion', [8, 9, 9, 8, 7, 8], { Fighting: 1, Resilience: 1, Observation: 1 }, [['Rifle', 5, 'Vicious 1']], { stress: 5 }),
  npc('Secret police', 'Baddies', 'Asks questions you don\'t want to answer.', 'Trooper', [8, 8, 8, 10, 9, 10], { Persuasion: '2|Interrogation', Observation: 2, Fighting: 1 }, [['Pistol', 4, 'Close quarters']], { stress: 9 }),
  npc('Occultist officer', 'Baddies', 'Studies the forbidden for the enemy.', 'Notable', [8, 8, 8, 11, 12, 12], { Academia: '3|Occult', Persuasion: 2, Tactics: 2 }, [['Pistol', 4, 'Close quarters']], { stress: 14, notes: 'Spends Threat on rituals: fog, fear, a summoned servitor.' }),
  npc('Servitor horror', 'Monsters', 'Called up from somewhere else.', 'Nemesis', [11, 13, 8, 9, 5, 12], { Fighting: 3, Athletics: 3, Resilience: 3 }, [['Tentacles', 6, 'Grasping, Vicious 1']], { stress: 18, notes: 'Armour 3. Unnerving: seeing it is a Will test (difficulty 2).' }),
];
