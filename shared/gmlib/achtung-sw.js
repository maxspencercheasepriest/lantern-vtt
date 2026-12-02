// Achtung! Cthulhu (Savage Worlds) setting pack: our own Second World War / secret war tables and NPCs.
// No setting text, organisations, places or characters from the books.
import { npc } from './swade.js';

export const tables = [
  { name: 'Mission briefing', group: 'Missions', die: 'd10', rows: [
    'Recover a professor before the enemy does', 'Photograph the excavation at the old monastery', 'Destroy a radio mast that broadcasts no human language', 'Escort a defector across the lines',
    'Find out why a whole platoon walked into the sea', 'Steal a crate marked with symbols nobody can read', 'Sabotage a dam the enemy is protecting far too carefully', 'Rescue the last survivor of a downed bomber',
    'Burn a library before its books are shipped east', 'Meet a contact in a church with no priest',
  ] },
  { name: 'Behind enemy lines', group: 'Missions', die: 'd12', rows: [
    'A checkpoint with fresh guards', 'Curfew sirens', 'A collaborator who smiles too much', 'The resistance cell has been betrayed',
    'An air raid at the worst moment', 'A village where nobody speaks', 'Patrol dogs that refuse to go near the woods', 'Searchlights over the river',
    'A farmer who will hide you, for a price', 'A train timetable that doesn\'t match any known train', 'Papers checked twice', 'A wounded enemy soldier begging for help',
  ] },
  { name: 'Occult discovery', group: 'Horror', die: 'd8', rows: [
    'A notebook of star charts that change when you aren\'t looking', 'A carved idol that is warm to the touch', 'Phonograph records of chanting', 'A map of tunnels under the city',
    'A jar holding something that still moves', 'A ring that leaves a mark on the skin', 'Photographs of a ritual, with one of the team in them', 'A letter signed by someone who died fifty years ago',
  ] },
  { name: 'Agent codename', group: 'Names', die: 'd12', rows: ['Archer', 'Bishop', 'Crow', 'Dormouse', 'Fennel', 'Gauntlet', 'Hawthorn', 'Juniper', 'Larkspur', 'Mercury', 'Sexton', 'Tinker'] },
];

export const npcs = [
  npc('Resistance fighter', 'Townsfolk', 'Brave, tired, short of ammunition.', 'Partisan', [8, 6, 8, 6, 6], { Shooting: 6, Stealth: 8, Notice: 6, Fighting: 6, Survival: 6 }, [['Sten gun', '2d6', 1, '12/24/48']]),
  npc('Village priest', 'Townsfolk', 'Knows the old stories, and the old places.', 'Priest', [4, 8, 8, 4, 6], { Occult: 6, Persuasion: 8, Notice: 6, Research: 6 }, [['Walking stick', 'Str+d4']]),
  npc('Enemy rifleman', 'Baddies', 'Disciplined and dangerous in numbers.', 'Soldier', [6, 6, 6, 6, 6], { Shooting: 6, Fighting: 6, Notice: 6, Athletics: 6, Stealth: 4 }, [['Bolt-action rifle', '2d8', 2, '24/48/96'], ['Bayonet', 'Str+d4']], { armor: 1 }),
  npc('Enemy officer', 'Baddies', 'Polite, educated, ruthless.', 'Officer', [6, 8, 8, 6, 6], { Shooting: 6, Persuasion: 6, Intimidation: 8, Battle: 8, Notice: 6 }, [['Pistol', '2d6', 1, '12/24/48']], { wild: true, edges: 'Command, Inspire' }),
  npc('Occult researcher', 'Baddies', 'Works for the other side\'s secret department.', 'Scholar', [4, 10, 8, 4, 6], { Occult: 10, Research: 8, Spellcasting: 8, Notice: 6, Shooting: 4 }, [['Pistol', '2d6', 1, '12/24/48']], { wild: true, edges: 'Arcane Background (Magic)', notes: 'Powers (pick): fear, puppet, summon ally, darkness. Each casting costs them a little more of themselves.' }),
  npc('Cultist agent', 'Baddies', 'Serves something older than either side.', 'Cultist', [6, 6, 8, 6, 6], { Fighting: 6, Stealth: 8, Persuasion: 6, Occult: 6 }, [['Knife', 'Str+d4']], { notes: 'Fanatic: +2 to recover from Shaken. Carries a coded message.' }),
  npc('Deep thing', 'Monsters', 'Rises from the harbour at night.', 'Horror', [6, 4, 8, 10, 10], { Fighting: 8, Stealth: 6, Athletics: 8, Intimidation: 10, Notice: 6 }, [['Claws', 'Str+d6']], { wild: true, tough: 2, notes: 'Fear (−2). Aquatic: Pace 8 in water. Hardy.' }),
];
