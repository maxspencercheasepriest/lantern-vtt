// Generic sheets: rough-and-ready NPCs for any game, with HP, a few labelled numbers and rolls.
// "Attack" rolls are d20 + bonus against a defence; swap the rolls for your own game's dice.
export const tables = [
  { name: 'Encounter (wilderness)', group: 'Encounters', die: 'd12', rows: [
    '{1d4+1} bandits blocking the road', 'A wounded traveller asking for help', 'A pack of {2d4} wolves', 'Hunters who think the party is the quarry',
    'A merchant with a broken wagon', 'A shrine, recently defiled', 'Soldiers searching for a deserter', 'A beast too big to fight, passing by',
    'A storm: shelter or press on?', 'Abandoned camp with a dead fire and a diary', 'Something following them, unseen', 'A hermit who knows the way',
  ] },
  { name: 'Encounter (city)', group: 'Encounters', die: 'd12', rows: [
    'Pickpocket', 'A street fight', 'Guards checking papers', 'A rich stranger offering a job',
    'A cult recruiting in the square', 'A runaway animal', 'A funeral blocking the street', 'Someone recognises a hero, loudly',
    'A rival crew watching them', 'A beggar with a valuable secret', 'A building collapses', 'Fireworks: a celebration nobody explained',
  ] },
  { name: 'Treasure', group: 'Loot', die: 'd12', rows: [
    'A purse of {3d6} coins', 'A fine weapon with a maker\'s mark', 'A sealed letter', 'A gemstone worth a month\'s wages',
    'A map to somewhere better', 'A strange key', 'Medicine or a healing draught', 'A silver locket with two portraits',
    'A ledger full of names', 'Rare spices', 'A relic someone will want back', 'Nothing but a note saying "too slow"',
  ] },
  { name: 'Place name', group: 'Names', rows: ['{@Place start}{@Place end}'] },
  { name: 'Place start', group: 'Names', die: 'd12', rows: ['Ash', 'Black', 'Cold', 'Dun', 'Elder', 'Fox', 'Grim', 'Hollow', 'Iron', 'Raven', 'Thorn', 'Wolf'] },
  { name: 'Place end', group: 'Names', die: 'd12', rows: ['bury', 'ford', 'mere', 'wick', 'stead', 'gate', 'moor', 'holt', 'well', 'barrow', 'ley', 'cross'] },
];

function npc(name, group, about, hp, fields, rolls, notes = '') {
  return { name, group, about, data: {
    name, hp, hpMax: hp,
    fields: Object.entries(fields).map(([label, value]) => ({ label, value: String(value) })),
    rolls: rolls.map(([label, expr]) => ({ label, expr })),
    notes,
  } };
}
export const npcs = [
  npc('Guard', 'Townsfolk', 'Watchman, sentry or caravan guard.', 11, { Defence: 14, Threat: 'Low', Morale: 'Steady' }, [['Spear', '1d20+3'], ['Spear damage', '1d6+1']]),
  npc('Merchant', 'Townsfolk', 'Sells things; knows prices and rumours.', 6, { Defence: 10, Threat: 'None', Wants: 'Profit' }, [['Haggle', '1d20+4']]),
  npc('Healer', 'Townsfolk', 'Priest, doctor or village wise-woman.', 8, { Defence: 11, Threat: 'None' }, [['Heal', '1d8+2']]),
  npc('Bandit', 'Baddies', 'Robber in a gang.', 11, { Defence: 12, Threat: 'Low', Morale: 'Flees when the leader falls' }, [['Blade', '1d20+3'], ['Blade damage', '1d6+1'], ['Bow', '1d20+3'], ['Bow damage', '1d8']]),
  npc('Bandit leader', 'Baddies', 'Runs the gang; wants loot, not a fair fight.', 30, { Defence: 15, Threat: 'Medium', Morale: 'Fights to escape' }, [['Sword', '1d20+5'], ['Sword damage', '1d8+3'], ['Second attack', '1d20+5']]),
  npc('Thug', 'Baddies', 'Muscle for hire.', 18, { Defence: 11, Threat: 'Low' }, [['Club', '1d20+4'], ['Club damage', '1d6+2']]),
  npc('Cultist', 'Baddies', 'Fanatic in robes.', 9, { Defence: 12, Threat: 'Low', Morale: 'Fanatical' }, [['Dagger', '1d20+3'], ['Dagger damage', '1d4+1']]),
  npc('Cult leader', 'Baddies', 'Commands the cult; knows dark tricks.', 33, { Defence: 13, Threat: 'Medium', Special: 'Dark power once per scene' }, [['Dagger', '1d20+4'], ['Dagger damage', '1d4+2'], ['Dark power', '2d8']]),
  npc('Soldier', 'Baddies', 'Trained, armoured, fights in formation.', 16, { Defence: 16, Threat: 'Medium', Morale: 'Disciplined' }, [['Sword', '1d20+4'], ['Sword damage', '1d8+2']]),
  npc('Assassin', 'Baddies', 'Strikes from hiding; poison on the blade.', 40, { Defence: 15, Threat: 'High', Special: 'Double damage from surprise' }, [['Blade', '1d20+6'], ['Blade damage', '1d6+3'], ['Poison', '3d6']]),
  npc('Brute', 'Baddies', 'Huge and strong: ogre, troll, or worse.', 59, { Defence: 11, Threat: 'High', Size: 'Large' }, [['Smash', '1d20+6'], ['Smash damage', '2d8+4']]),
  npc('Wolf', 'Beasts & monsters', 'Hunts in packs.', 11, { Defence: 13, Threat: 'Low', Special: 'Knocks prone on a hit' }, [['Bite', '1d20+4'], ['Bite damage', '2d4+2']]),
  npc('Giant spider', 'Beasts & monsters', 'Webs and venom.', 26, { Defence: 14, Threat: 'Medium', Special: 'Webs restrain' }, [['Bite', '1d20+5'], ['Bite damage', '1d8+3'], ['Venom', '2d8']]),
  npc('Walking dead', 'Beasts & monsters', 'Slow, relentless, hard to stop.', 22, { Defence: 8, Threat: 'Low', Special: 'Gets back up once unless burned' }, [['Slam', '1d20+3'], ['Slam damage', '1d6+1']]),
  npc('Restless ghost', 'Beasts & monsters', 'Passes through walls; chills to the bone.', 45, { Defence: 11, Threat: 'Medium', Special: 'Only magic or silver harms it' }, [['Touch', '1d20+5'], ['Chill', '4d6']]),
];
