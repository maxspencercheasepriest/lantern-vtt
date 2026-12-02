// Deadlands setting pack (Savage Worlds): our own Weird West tables and NPCs. No setting text, places or characters.
import { npc } from './swade.js';

export const tables = [
  { name: 'Frontier town trouble', group: 'Weird West', die: 'd12', rows: [
    'The undertaker has more customers than there were deaths', 'A preacher rode in and the church bell won\'t stop ringing', 'Cattle found drained, not a drop of blood', 'The mine reopened after the cave-in, and the dead miners went back to work',
    'Every clock in town stopped at the same minute', 'A travelling medicine show sells a tonic that works too well', 'The sheriff hasn\'t been seen in daylight for a week', 'Ravens gather on the gallows every evening',
    'A stranger wins every hand of cards, and never seems to blink', 'The well water tastes of copper', 'Children sing a song nobody taught them', 'Graves at the edge of town are dug out from below',
  ] },
  { name: 'On the trail', group: 'Weird West', die: 'd10', rows: [
    'A burned-out stagecoach, horses still in harness', 'A lone grave with fresh flowers', 'Dust devil that follows the posse', 'A homestead where the table is set but nobody\'s home',
    'Wolves that won\'t come into the firelight', 'A wanted poster with a party member\'s face on it', 'Train tracks that end in the middle of the desert', 'A cross-roads with a fiddler waiting',
    'Hoofprints that turn into footprints', 'Thunderstorm with green lightning',
  ] },
  { name: 'Card game stakes', group: 'Saloon', die: 'd8', rows: ['A deed to a played-out mine', 'A map with half the route torn off', 'A lucky silver dollar', 'A horse that can find its way home', 'A promise of a favour', 'A pistol that never misfires', 'An old letter nobody can read', 'Ten years of someone\'s life'] },
  { name: 'Outlaw name', group: 'Names', die: 'd20', rows: ['Ambrose "Ace" Harlan', 'Belle Sutter', 'Cole Whitlock', 'Dutch Marrow', 'Ezra Kincaid', 'Faith Caldwell', 'Gideon Pike', 'Hester Vane', 'Isaiah Black', 'Jessamine Rook', 'Kit Delaney', 'Luther Boone', 'Molly Ashgrove', 'Nathaniel Crowe', 'Obadiah Fisk', 'Prudence Hale', 'Silas Thorne', 'Temperance Gray', 'Virgil Stokes', 'Wyatt Ransome'] },
];

export const npcs = [
  npc('Saloon keeper', 'Townsfolk', 'Pours the whiskey, hears everything.', 'Barkeep', [6, 6, 6, 6, 6], { Notice: 8, Persuasion: 6, Shooting: 6, 'Common Knowledge': 6 }, [['Scattergun under the bar', '1-3d6', 0, '12/24/48']]),
  npc('Town marshal', 'Townsfolk', 'Keeps the peace, mostly.', 'Lawman', [8, 6, 8, 6, 8], { Shooting: 8, Fighting: 6, Notice: 6, Intimidation: 8, Riding: 6 }, [['Peacemaker', '2d6+1', 1, '12/24/48']], { wild: true, armor: 0, edges: 'Quick Draw, Command' }),
  npc('Frontier preacher', 'Townsfolk', 'Faith in one hand, a Bible full of bullets in the other.', 'Blessed', [6, 6, 10, 6, 6], { Faith: 8, Persuasion: 8, Notice: 6, Occult: 6, Shooting: 4 }, [['Derringer', '2d4', 0, '3/6/12']], { edges: 'Arcane Background (Miracles)' }),
  npc('Desperado', 'Baddies', 'Rides with a gang, shoots first.', 'Outlaw', [8, 4, 6, 6, 6], { Shooting: 8, Riding: 8, Fighting: 6, Intimidation: 6, Notice: 4 }, [['Six-shooter', '2d6+1', 1, '12/24/48'], ['Winchester', '2d8', 2, '24/48/96']]),
  npc('Card sharp sorcerer', 'Baddies', 'Deals hexes from a deck of cards.', 'Huckster', [8, 8, 6, 4, 6], { Spellcasting: 8, Gambling: 10, Shooting: 6, Taunt: 8, Notice: 6 }, [['Hideout pistol', '2d4', 0, '5/10/20']], { wild: true, edges: 'Arcane Background (Magic)', notes: 'Powers (pick): bolt, deflection, confusion. Backlash on a critical failure.' }),
  npc('Walkin\' dead gunslinger', 'Monsters', 'Came back for revenge, and won\'t stop.', 'Undead', [8, 6, 8, 8, 8], { Shooting: 10, Fighting: 8, Intimidation: 10, Notice: 6 }, [['Grave-cold revolver', '2d6+1', 1, '12/24/48']], { wild: true, tough: 2, notes: 'Undead: +2 Toughness, ignores wound penalties, called shots get no extra damage. Weakness: destroy the heart or head.' }),
  npc('Prairie horror', 'Monsters', 'Burrows under the grass, bursts out under horses.', 'Monster', [8, 4, 6, 12, 10], { Fighting: 8, Stealth: 10, Notice: 6, Athletics: 6 }, [['Maw', 'Str+d8', 2]], { wild: true, armor: 2, tough: 4, notes: 'Size 4 (Large). Burrowing: surfaces anywhere within 10" and attacks with the Drop.' }),
  npc('Night haunt', 'Monsters', 'A shadow that whispers your name.', 'Spirit', [8, 6, 10, 4, 6], { Fighting: 6, Stealth: 10, Intimidation: 10, Notice: 8 }, [['Freezing touch', 'Str+d6']], { notes: 'Ethereal. Fear (−2). Weakness: sunlight or holy symbols.' }),
];
