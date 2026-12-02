// Vaesen setting pack (Year Zero, Vaesen-style sheet): our own 1800s Nordic folk-horror tables and NPCs.
// No setting text, creatures' rules, places or characters from the books.
const SK = [['Agility', 'Physique'], ['Close Combat', 'Physique'], ['Force', 'Physique'], ['Medicine', 'Precision'], ['Ranged Combat', 'Precision'], ['Stealth', 'Precision'],
  ['Investigation', 'Logic'], ['Learning', 'Logic'], ['Vigilance', 'Logic'], ['Inspiration', 'Empathy'], ['Manipulation', 'Empathy'], ['Observation', 'Empathy']];
const COND = ['Exhausted', 'Battered', 'Wounded', 'Angry', 'Frightened', 'Hopeless', 'Broken'];
function npc(name, group, about, concept, [Physique, Precision, Logic, Empathy], skills, notes = '') {
  return { name, group, about, data: {
    name, template: 'vaesen', concept,
    attrs: { Physique, Precision, Logic, Empathy }, damage: { Physique: 0, Precision: 0, Logic: 0, Empathy: 0 },
    skills: SK.map(([n, attr]) => ({ name: n, attr, level: skills[n] || 0 })),
    conditions: Object.fromEntries(COND.map((c) => [c, false])), notes,
  } };
}

export const tables = [
  { name: 'A letter arrives', group: 'Mysteries', die: 'd10', rows: [
    'A mill owner writes that his wheel turns backwards at night', 'A schoolteacher reports that the children have stopped casting shadows', 'A parish asks for help: their bell was found at the bottom of the lake', 'A widow says her husband comes home every evening, and he drowned last spring',
    'A doctor describes a patient who speaks with three voices', 'A lighthouse keeper sends only a drawing of an eye', 'A factory\'s workers are falling asleep and not waking', 'A landowner\'s cattle have started to walk in circles',
    'A girl claims a man of bark visits her at the forest edge', 'A railway surveyor reports a hill that wasn\'t there yesterday',
  ] },
  { name: 'Signs of the hidden folk', group: 'Mysteries', die: 'd12', rows: [
    'Milk soured in a single night', 'A ring of mushrooms in the yard', 'Footprints that end at the water', 'A child\'s toy left on the doorstep, years old',
    'Iron nails pulled from a doorframe', 'Music from under the hill', 'A horse that won\'t cross the bridge', 'Braids tied in the cattle\'s tails',
    'Bread left out, half eaten', 'A cold wind in a closed room', 'Somebody singing in the well', 'A tree that has moved closer to the house',
  ] },
  { name: 'Town reaction', group: 'People', die: 'd6', rows: ['Polite and closed: "We don\'t talk of that here"', 'Curious: everyone has a theory', 'Hostile: outsiders bring trouble', 'Afraid: doors locked by sundown', 'Superstitious: charms on every door', 'In denial: there\'s a rational explanation for everything'] },
  { name: 'Period name', group: 'Names', die: 'd20', rows: ['Agnes', 'Birger', 'Clara', 'Edvard', 'Elsa', 'Gustav', 'Hedvig', 'Ivar', 'Johanna', 'Karl', 'Lovisa', 'Magnus', 'Nils', 'Ottilia', 'Per', 'Ragnhild', 'Sigrid', 'Torsten', 'Ulrika', 'Viktor'] },
];

export const npcs = [
  npc('Village elder', 'Townsfolk', 'Remembers the old ways and won\'t say all of it.', 'Elder', [2, 2, 3, 4], { Learning: 2, Manipulation: 2, Observation: 2 }),
  npc('Parish priest', 'Townsfolk', 'Faithful, frightened, useful.', 'Priest', [2, 2, 4, 3], { Learning: 3, Inspiration: 2, Observation: 1 }),
  npc('Constable', 'Townsfolk', 'Wants a simple answer.', 'Constable', [3, 3, 2, 2], { 'Close Combat': 2, 'Ranged Combat': 1, Vigilance: 2, Investigation: 1 }),
  npc('Mill owner', 'Townsfolk', 'Rich, proud, hiding something.', 'Industrialist', [2, 2, 4, 3], { Manipulation: 3, Learning: 2 }),
  npc('Hired thug', 'Baddies', 'Paid to make visitors leave.', 'Thug', [4, 3, 2, 2], { 'Close Combat': 3, Force: 2, Vigilance: 1 }, 'Club or knife: damage 1.'),
  npc('Secret society member', 'Baddies', 'Wants the hidden folk for themselves.', 'Occultist', [2, 3, 4, 4], { Learning: 3, Manipulation: 3, Stealth: 2, 'Ranged Combat': 1 }, 'Carries a revolver (damage 2) and a book of signs.'),
  npc('Hidden-folk servant', 'Monsters', 'Looks almost human. Almost.', 'Vaesen thrall', [3, 4, 3, 3], { Stealth: 3, Manipulation: 3, Agility: 2 }, 'Write its weakness and powers yourself: iron, salt, a true name, a broken promise.'),
];
