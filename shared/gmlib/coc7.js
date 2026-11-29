// Call of Cthulhu (1920s): our own tables and NPCs, using the game's mechanics only (no rulebook text).
export const tables = [
  { name: '1920s man\'s name', group: 'Names', die: 'd20', rows: ['Albert', 'Arthur', 'Bernard', 'Clarence', 'Edgar', 'Ernest', 'Frank', 'Harold', 'Herbert', 'Howard', 'Jack', 'Leonard', 'Louis', 'Mortimer', 'Percy', 'Ralph', 'Stanley', 'Walter', 'Wilbur', 'Virgil'] },
  { name: '1920s woman\'s name', group: 'Names', die: 'd20', rows: ['Ada', 'Agnes', 'Beatrice', 'Clara', 'Dorothy', 'Edith', 'Elsie', 'Florence', 'Gladys', 'Hazel', 'Irene', 'Lillian', 'Mabel', 'Marjorie', 'Mildred', 'Nora', 'Opal', 'Ruth', 'Vera', 'Winifred'] },
  { name: '1920s surname', group: 'Names', die: 'd20', rows: ['Abbott', 'Brennan', 'Carver', 'Doyle', 'Eastman', 'Fitch', 'Galloway', 'Hale', 'Kowalski', 'Lindqvist', 'Marsh', 'Novak', 'O\'Rourke', 'Pratt', 'Quincy', 'Rossi', 'Sutton', 'Thorne', 'Whateley-Brown', 'Yates'] },
  { name: '1920s bystander', group: 'Names', rows: ['{@1920s man\'s name} {@1920s surname}, {@1920s occupation}: {@NPC personality}'] },
  { name: '1920s occupation', group: 'Names', die: 'd20', rows: [
    'a newspaperman', 'a dock worker', 'a shopgirl', 'a bootlegger', 'a schoolteacher', 'a beat cop', 'a librarian', 'a nurse', 'a jazz pianist', 'a taxi driver',
    'a bank clerk', 'a farmer', 'a society widow', 'a priest', 'a mortician', 'a telephone operator', 'a private detective', 'a college professor', 'a fisherman', 'an antiques dealer',
  ] },
  { name: 'Newspaper headline', group: 'Clues', die: 'd20', rows: [
    'FISHERMEN REPORT LIGHTS BENEATH THE BAY', 'PROFESSOR MISSING AFTER EXPEDITION RETURNS', 'GRAVE ROBBERS STRIKE AGAIN AT HILLSIDE CEMETERY', 'STRANGE SICKNESS IN MILL TOWN; DOCTORS BAFFLED',
    'SOCIETY HEIRESS JOINS "STARLIGHT CHURCH"', 'ASYLUM INMATE ESCAPES; "HARMLESS", SAYS DIRECTOR', 'MUSEUM BURGLARY: ONLY ONE ITEM TAKEN', 'CATTLE FOUND DRAINED IN NORTH COUNTY',
    'POLICE RAID SPEAKEASY, FIND "CHAPEL" IN CELLAR', 'SHIP ARRIVES WITH HALF ITS CREW', 'EARTH TREMOR FELT ONLY IN ONE STREET', 'LOCAL ARTIST\'S EXHIBITION CLOSED AFTER COMPLAINTS',
    'CHILDREN SAY "THE TALL MAN" WATCHES THE SCHOOL', 'BODY IN RIVER IDENTIFIED: DIED 30 YEARS AGO', 'RADIO AMATEURS PICK UP "VOICES IN NO LANGUAGE"', 'METEOR FALLS NEAR FARM; FAMILY WON\'T SPEAK',
    'BOOKSELLER MURDERED; RARE VOLUME MISSING', 'WOODS FIRE BURNS IN A PERFECT CIRCLE', 'MAYOR\'S AIDE RESIGNS, LEAVES TOWN AT NIGHT', 'EXPERT DECLARES ANCIENT CARVINGS "A HOAX"',
  ] },
  { name: 'Library find', group: 'Clues', die: 'd10', rows: [
    'A margin note in a dead professor\'s hand', 'A town history with three pages razored out', 'A photograph tucked into a book, the faces scratched off', 'An old newspaper reporting the same thing, sixty years ago',
    'A borrowing slip: the last reader died last week', 'A diagram of the stars, wrong for this hemisphere', 'A pamphlet from a church that no longer exists', 'A map with a village that isn\'t on any other map',
    'A letter in a language nobody can name', 'The librarian, who is very interested in why they want it',
  ] },
  { name: 'Strange occurrence', group: 'Horror', die: 'd12', rows: [
    'Every clock in the house stops at the same minute', 'Wet footprints lead into a room and not out', 'A dog won\'t go near one corner', 'Someone hums a tune nobody taught them',
    'The photograph has changed since yesterday', 'The smell of the sea, far inland', 'A neighbour waves from a window of an empty house', 'Birds fall silent all at once',
    'A phone rings; the line hasn\'t been connected for years', 'Dreams of the same place, shared by two investigators', 'Something scratches under the floorboards in a pattern', 'A stranger knows an investigator\'s childhood nickname',
  ] },
  { name: 'Speakeasy crowd', group: 'Places', die: 'd10', rows: [
    'A bootlegger counting cash in a back booth', 'A flapper who saw something last night and wants to talk', 'A plain-clothes cop, too sober', 'A jazz band with a new song "from a dream"',
    'Two gangsters having a quiet word', 'A college boy far out of his depth', 'A society lady slumming it, with a bodyguard', 'A bartender who knows everyone\'s debts',
    'A man in a wet coat who doesn\'t drink', 'A fortune-teller reading cards for a dollar',
  ] },
  { name: 'Cult name', group: 'Horror', rows: ['The {@Cult word A} {@Cult word B}'] },
  { name: 'Cult word A', group: 'Horror', die: 'd10', rows: ['Starlit', 'Silent', 'Drowned', 'Eternal', 'Hollow', 'Black', 'Ninefold', 'Waiting', 'Pale', 'Unsleeping'] },
  { name: 'Cult word B', group: 'Horror', die: 'd10', rows: ['Brotherhood', 'Lodge', 'Congregation', 'Order', 'Circle', 'Fellowship', 'Choir', 'Assembly', 'Covenant', 'Society'] },
  { name: 'Mundane trouble', group: 'Scenes', die: 'd10', rows: [
    'The police want a word about last night', 'The hotel bill is due', 'The car won\'t start', 'A relative arrives unannounced',
    'An editor demands the story by tonight', 'A pickpocket takes the notebook', 'A telegram: urgent business back home', 'The library is closed for a funeral',
    'Prohibition agents raid the building', 'A storm closes the roads',
  ] },
];

// [STR, CON, SIZ, DEX, APP, INT, POW, EDU]
const C = ['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'];
function npc(name, group, about, occupation, ch, skills, weapons, notes = '', extra = {}) {
  const chars = Object.fromEntries(C.map((k, i) => [k, ch[i]]));
  return { name, group, about, data: {
    name, occupation, age: extra.age ?? 40, chars,
    hp: extra.hp ?? Math.floor((chars.CON + chars.SIZ) / 10), mp: Math.floor(chars.POW / 5), san: extra.san ?? chars.POW, sanStart: extra.san ?? chars.POW, luck: extra.luck ?? 50,
    skills: { Dodge: Math.floor(chars.DEX / 2), 'Language (Own)': chars.EDU, ...skills },
    weapons: weapons.map(([n, skill, damage, range = '—', attacks = '1']) => ({ name: n, skill, damage, range, attacks })),
    notes,
  } };
}
const brawl = ['Fist', 'Fighting (Brawl)', '1d3+DB'];
export const npcs = [
  // townsfolk
  npc('Police detective', 'Townsfolk', 'Tired, sharp, and not keen on amateurs.', 'Police detective', [60, 60, 65, 55, 50, 70, 55, 60],
    { 'Fighting (Brawl)': 55, 'Firearms (Handgun)': 50, Law: 40, Psychology: 50, 'Spot Hidden': 55, Intimidate: 50, Listen: 45 }, [brawl, ['.38 revolver', 'Firearms (Handgun)', '1d10', '15 yds', '1 (3)']]),
  npc('Beat cop', 'Townsfolk', 'Knows the neighbourhood and its gossip.', 'Police officer', [65, 65, 70, 50, 50, 50, 45, 45],
    { 'Fighting (Brawl)': 55, 'Firearms (Handgun)': 40, Intimidate: 40, 'Spot Hidden': 40, Law: 20 }, [brawl, ['Nightstick', 'Fighting (Brawl)', '1d6+DB'], ['.38 revolver', 'Firearms (Handgun)', '1d10', '15 yds', '1 (3)']]),
  npc('Newspaper reporter', 'Townsfolk', 'Always after the story, sometimes ahead of it.', 'Journalist', [45, 55, 55, 60, 60, 70, 55, 70],
    { 'Fast Talk': 50, Psychology: 40, 'Library Use': 50, 'Spot Hidden': 45, Charm: 35, 'Art/Craft': 40 }, [brawl]),
  npc('Librarian', 'Townsfolk', 'Guardian of the special collections.', 'Librarian', [40, 50, 50, 50, 50, 75, 60, 80],
    { 'Library Use': 75, History: 50, 'Language (Other)': 40, Occult: 20, Psychology: 30 }, [brawl], '', { age: 55 }),
  npc('Country doctor', 'Townsfolk', 'Has seen things in the hill farms he doesn\'t discuss.', 'Doctor', [50, 55, 60, 55, 55, 75, 60, 85],
    { Medicine: 65, 'First Aid': 70, Psychology: 45, Science: 50, Persuade: 35 }, [brawl], '', { age: 58 }),
  npc('Professor', 'Townsfolk', 'An expert who knows more than is good for them.', 'Professor', [40, 50, 55, 45, 50, 85, 65, 90],
    { 'Library Use': 70, History: 60, Archaeology: 40, Anthropology: 40, 'Language (Other)': 60, Occult: 25, 'Cthulhu Mythos': 5 }, [brawl], '', { age: 60, san: 55 }),
  npc('Antiques dealer', 'Townsfolk', 'Buys, sells and doesn\'t ask where things came from.', 'Antiquarian', [45, 50, 55, 50, 55, 70, 55, 70],
    { Appraise: 70, History: 50, 'Fast Talk': 45, Occult: 30, 'Credit Rating': 40 }, [brawl]),
  npc('Society hostess', 'Townsfolk', 'Throws the parties everyone attends.', 'Socialite', [40, 50, 50, 55, 80, 65, 55, 70],
    { Charm: 70, 'Credit Rating': 70, Psychology: 50, Persuade: 45, 'Language (Other)': 30 }, [brawl]),
  npc('Private eye', 'Townsfolk', 'For hire, mostly honest.', 'Private investigator', [60, 60, 65, 60, 50, 65, 50, 55],
    { 'Fighting (Brawl)': 50, 'Firearms (Handgun)': 50, Stealth: 45, Locksmith: 40, 'Spot Hidden': 55, Psychology: 40, Disguise: 30 }, [brawl, ['.45 automatic', 'Firearms (Handgun)', '1d10+2', '15 yds', '1 (3)']]),
  // baddies
  npc('Cultist', 'Baddies', 'A true believer, ordinary by day.', 'Cultist', [55, 55, 60, 55, 45, 55, 60, 50],
    { 'Fighting (Brawl)': 45, Stealth: 40, Occult: 30, 'Cthulhu Mythos': 5 }, [brawl, ['Ceremonial knife', 'Fighting (Brawl)', '1d4+2+DB']], 'Fanatical: rarely flees unless the leader falls.', { san: 20 }),
  npc('Cult leader', 'Baddies', 'Charismatic, ruthless, and knows a spell or two.', 'Cult leader', [50, 60, 60, 55, 70, 80, 85, 70],
    { Charm: 60, Persuade: 65, Psychology: 55, Occult: 60, 'Cthulhu Mythos': 20, 'Fighting (Brawl)': 40, 'Firearms (Handgun)': 35 },
    [brawl, ['Sacrificial dagger', 'Fighting (Brawl)', '1d4+2+DB'], ['.32 revolver', 'Firearms (Handgun)', '1d8', '15 yds', '1 (3)']],
    'Spells (pick or invent): something that clouds the mind, something that summons, something that harms at a distance. Each costs magic points and Sanity.', { san: 0 }),
  npc('Hired thug', 'Baddies', 'Muscle for whoever pays.', 'Thug', [75, 70, 75, 50, 40, 40, 40, 35],
    { 'Fighting (Brawl)': 60, Intimidate: 50, 'Firearms (Handgun)': 30 }, [brawl, ['Blackjack', 'Fighting (Brawl)', '1d8+DB'], ['Knife', 'Fighting (Brawl)', '1d4+DB']]),
  npc('Mob gunman', 'Baddies', 'Bootlegger\'s enforcer with a Tommy gun in the car.', 'Gangster', [60, 65, 65, 60, 45, 50, 45, 40],
    { 'Fighting (Brawl)': 50, 'Firearms (Handgun)': 50, 'Firearms (Submachine Gun)': { value: 45 }, 'Drive Auto': 45, Intimidate: 45 },
    [brawl, ['.45 automatic', 'Firearms (Handgun)', '1d10+2', '15 yds', '1 (3)'], ['Thompson SMG', 'Firearms (Submachine Gun)', '1d10+2', '20 yds', '1 or burst']]),
  npc('Corrupt deputy', 'Baddies', 'The law in town, and in somebody\'s pocket.', 'Sheriff\'s deputy', [65, 60, 70, 50, 45, 55, 45, 45],
    { 'Fighting (Brawl)': 55, 'Firearms (Rifle/Shotgun)': 50, 'Firearms (Handgun)': 45, Intimidate: 55, 'Drive Auto': 40, Law: 25 },
    [brawl, ['Shotgun (12g)', 'Firearms (Rifle/Shotgun)', '4d6/2d6/1d6', '10/20/50 yds', '1 or 2'], ['.38 revolver', 'Firearms (Handgun)', '1d10', '15 yds', '1 (3)']]),
  npc('Asylum orderly', 'Baddies', 'Big, quiet, and follows the director\'s orders.', 'Orderly', [75, 70, 80, 45, 40, 45, 45, 40],
    { 'Fighting (Brawl)': 60, Medicine: 10, 'First Aid': 40 }, [brawl, ['Restraint hold', 'Fighting (Brawl)', 'grapple']]),
  npc('Sinister collector', 'Baddies', 'Wealthy, polite, and wants the book at any price.', 'Collector', [45, 50, 55, 45, 60, 80, 70, 85],
    { 'Credit Rating': 80, Appraise: 60, Occult: 55, 'Cthulhu Mythos': 12, Persuade: 50, Psychology: 50 }, [brawl], 'Never does the dirty work: has thugs or cultists to hand.', { san: 30 }),
  // horrors: our own, described in our words
  npc('Grave-eater (ghoul)', 'Horrors', 'A stooped, rubbery thing from under the cemetery.', 'Horror', [80, 65, 65, 65, 0, 65, 65, 0],
    { 'Fighting (Brawl)': 40, Stealth: 70, Listen: 70, 'Spot Hidden': 50, Climb: 85, Jump: 75 },
    [['Claws', 'Fighting (Brawl)', '1d6+DB', '—', '3 (claw, claw, bite)'], ['Bite', 'Fighting (Brawl)', '1d4, then worries 1d4 a round']],
    'Armour: firearms do half damage. Sanity loss to see one: 0/1d6.', { hp: 13, san: 0, age: '?' }),
  npc('The drowned dead', 'Horrors', 'A bloated sailor who walked out of the sea.', 'Horror', [75, 90, 80, 35, 0, 25, 40, 0],
    { 'Fighting (Brawl)': 50 }, [['Crushing grip', 'Fighting (Brawl)', '1d6+DB, then 1d3 a round drowning']],
    'Takes 1 damage less from every hit (it barely feels pain). Smells of brine before it is seen. Sanity loss: 0/1d6.', { hp: 17, san: 0, age: '?' }),
  npc('Hollow hound', 'Horrors', 'A lean dog with no eyes and too many teeth.', 'Horror', [70, 60, 55, 80, 0, 35, 55, 0],
    { 'Fighting (Brawl)': 55, Track: 90, Listen: 80, Stealth: 60 }, [['Bite', 'Fighting (Brawl)', '1d8+DB']],
    'Hunts by smell and fear; can pass through any angle in a room once per night. Sanity loss: 1/1d8.', { hp: 11, san: 0, age: '?' }),
  npc('The pale crawler', 'Horrors', 'A huge white thing that lives in the old mine.', 'Horror', [160, 120, 180, 50, 0, 40, 75, 0],
    { 'Fighting (Brawl)': 60 }, [['Lash', 'Fighting (Brawl)', '2d6+DB', '—', '2'], ['Engulf', 'Fighting (Brawl)', '1d6 a round, held']],
    'Armour 6 (thick hide). Only fire and dynamite seem to hurt it properly. Sanity loss: 1d6/1d20.', { hp: 30, san: 0, age: '?' }),
];
