// Risus: our own tables and opponents. Opponents are just clichés with dice.
export const tables = [
  { name: 'Cliché idea', group: 'Characters', die: 'd12', rows: ['Grumpy wizard', 'Space trucker', 'Retired superhero', 'Vampire accountant', 'Pirate chef', 'Haunted librarian', 'Cowboy robot', 'Dragon in a suit', 'Teenage ninja', 'Disgraced knight', 'Over-enthusiastic intern', 'Talking cat'] },
  { name: 'Ridiculous situation', group: 'Adventure', die: 'd8', rows: ['The wedding is in an hour and the cake is alive', 'The heroes have to win a baking contest to save the kingdom', 'A dragon wants a job reference', 'Somebody swapped every hat in town', 'The moon has been stolen', 'Time is running backwards, but only on Tuesdays', 'The villain is the heroes\' landlord', 'A very important parrot has escaped'] },
  { name: 'Contest', group: 'Adventure', die: 'd6', rows: ['A sword fight', 'A debate', 'A dance-off', 'A car chase', 'A cooking contest', 'A staring match'] },
];
const n = (name, group, about, cliches) => ({ name, group, about, data: { name, concept: about, cliches: cliches.map(([c, dice]) => ({ name: c, dice, lost: 0 })) } });
export const npcs = [
  n('Shopkeeper', 'Townsfolk', 'Sells everything, knows everyone.', [['Shrewd haggler', 3], ['Village gossip', 2]]),
  n('Town guard', 'Townsfolk', 'Bored, sleepy, armed.', [['Guard who has seen it all', 2], ['Secret poet', 2]]),
  n('Henchman', 'Baddies', 'Big, loyal, not bright.', [['Hired muscle', 3]]),
  n('Evil genius', 'Baddies', 'Has a lair and a monologue.', [['Mad scientist', 5], ['Monologue enthusiast', 3], ['Allergic to cats', 1]]),
  n('Dragon', 'Monsters', 'Large, scaly, sarcastic.', [['Ancient dragon', 6], ['Hoarder of shiny things', 4]]),
];
