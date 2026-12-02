// Honey Heist: our own tables for heists and the people (and bears) in the way.
export const tables = [
  { name: 'Where the honey is', group: 'Heist', die: 'd6', rows: ['A high-security honey convention', 'A bee-keepers\' bank vault', 'An armoured truck on the motorway', 'A celebrity chef\'s cruise ship', 'The Queen Bee\'s private museum', 'A secret lab making SUPERHONEY'] },
  { name: 'The prize', group: 'Heist', die: 'd6', rows: ['The world\'s biggest honeycomb', 'A golden queen bee', 'The recipe for royal jelly', 'A tanker of clover honey', 'Honey that grants wishes', 'A jar of honey older than the pyramids'] },
  { name: 'Security', group: 'Heist', die: 'd6', rows: ['Laser grid', 'Guard dogs (very rude)', 'A suspicious beekeeper', 'Pressure-plate floor', 'Facial recognition (bears flagged)', 'A rival heist crew'] },
  { name: 'Twist', group: 'Heist', die: 'd6', rows: ['The client is a bear in disguise', 'The honey is fake', 'Someone left the trap door open', 'The police are already here', 'A film crew is shooting a documentary', 'It\'s someone\'s birthday party'] },
  { name: 'Bear name', group: 'Names', die: 'd12', rows: ['Barnaby', 'Bruno', 'Clover', 'Duke', 'Grizz', 'Honeybun', 'Kodiak Kev', 'Marmalade', 'Nugget', 'Pawline', 'Smokey Sal', 'Ursula'] },
];
const n = (name, group, about, notes = '') => ({ name, group, about, data: { name, descriptor: about, bear: 0, criminal: 0, notes } });
export const npcs = [
  n('Security guard', 'Townsfolk', 'Paid minimum wage. Not paid enough for bears.'),
  n('Beekeeper', 'Townsfolk', 'Smells of smoke and suspicion.'),
  n('Tourist', 'Townsfolk', 'Wants a photo with you. Will not stop.'),
  n('Park ranger', 'Baddies', 'Has a tranquilliser gun and a grudge.'),
  n('Rival crew boss', 'Baddies', 'A raccoon. Of course it\'s a raccoon.'),
  n('Head of security', 'Baddies', 'Has been waiting for bears all their life.'),
];
