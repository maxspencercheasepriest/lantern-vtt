// Lasers & Feelings: our own space-opera tables and NPCs. NPCs here are just a name, a number and a note.
export const tables = [
  { name: 'Space trouble', group: 'Adventure', die: 'd12', rows: [
    'A smuggler has stolen the treaty disc and is hiding in an asteroid belt', 'Brain-eating fungus has taken over a mining colony', 'A rival crew is racing you to an abandoned alien city',
    'The ambassador has fallen in love with the enemy\'s ambassador', 'A wormhole keeps dropping out the same ship, ten minutes older each time', 'A planet-sized robot wants a hug',
    'The fleet\'s admiral is secretly three children in a coat', 'Pirates are selling tickets to watch a star explode', 'A ghost ship is broadcasting your captain\'s voice',
    'A colony\'s AI has declared itself mayor', 'Something is eating the stars in sector nine', 'Your ship has been impounded for unpaid parking',
  ] },
  { name: 'Who is behind it', group: 'Adventure', die: 'd6', rows: ['A charming space baron', 'A hive of crystal beings', 'The crew\'s old commander', 'A bored god-like child', 'A corporation with a smile', 'Nobody: it really was an accident'] },
  { name: 'Ship trouble', group: 'Scenes', die: 'd6', rows: ['The engine is making that noise again', 'Life support is on backup', 'An alien stowaway', 'The ship\'s computer has opinions', 'A leak on the lower deck', 'Out of snacks'] },
];
const n = (name, group, about, number, notes = '') => ({ name, group, about, data: { name, number, role: about, notes } });
export const npcs = [
  n('Space station clerk', 'Townsfolk', 'Paperwork is life.', 2, 'Can be talked round with feelings, never with lasers.'),
  n('Smuggler', 'Townsfolk', 'Has a ship, needs a favour.', 4),
  n('Alien envoy', 'Townsfolk', 'Very polite. Very strange.', 3),
  n('Pirate captain', 'Baddies', 'Flashy coat, flashier blaster.', 5),
  n('Robot enforcer', 'Baddies', 'Follows orders exactly. Exactly.', 5, 'Immune to Feelings. Mostly.'),
  n('Mind worm', 'Monsters', 'Gets inside your head.', 2),
];
