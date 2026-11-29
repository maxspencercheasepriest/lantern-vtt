// Tales from the Loop: our own tables and NPCs in the game's style (80s kids, strange machines), with no setting text.
// NPCs don't roll in this game: the kids roll against them. "Trouble" says how many successes it takes to get past them.
export const tables = [
  { name: 'Strange thing in town', group: 'Mysteries', die: 'd12', rows: [
    'A robot stands in a field, perfectly still, for three days', 'Cows have been found up a tree', 'The lake froze over in July, in one night', 'Radios pick up a voice counting backwards',
    'A boy who went missing last year is back, and hasn\'t aged', 'Magnets stop working on one street', 'A hole in the woods with no bottom and warm air coming out', 'Machines in the junkyard rearrange themselves at night',
    'Every dog in town howls at 4:17 pm', 'A house appears in a photo but not in real life', 'Rain that falls upwards over the old water tower', 'A creature nobody can name in the school pond',
  ] },
  { name: 'Where the machine is', group: 'Mysteries', die: 'd10', rows: [
    'In the barn behind the abandoned farm', 'Inside the cooling tower fence, past the guard hut', 'At the bottom of the quarry lake', 'Under the school gym floor',
    'In a parent\'s locked workshop', 'Half-buried in the forest, covered in moss', 'On the island you can only reach at low tide', 'In the basement of the town library',
    'Inside the dead ferry at the harbour', 'In the skies above the hill, only at dusk',
  ] },
  { name: 'Trouble at home', group: 'Everyday life', die: 'd10', rows: [
    'Parents are arguing again and won\'t say why', 'An older sibling is in trouble with the police', 'Grounded for something you didn\'t do', 'A grandparent is moving in',
    'Dad lost his job at the facility', 'Mum works night shifts; nobody\'s home', 'The family might move away', 'A pet has gone missing',
    'You have to babysit your little brother everywhere', 'Money is tight; no allowance this month',
  ] },
  { name: 'School rumour', group: 'Everyday life', die: 'd12', rows: [
    'The new teacher used to work at the facility', 'Someone saw a robot in the girls\' changing room', 'The janitor keeps something alive in the boiler room', 'A kid in year nine can talk to machines',
    'The school is closing next year', 'There\'s a tunnel from the school to the woods', 'Two teachers are secretly dating', 'The class bully is scared of the dark',
    'The headmaster has a gun in his desk', 'A video tape that makes you dream', 'Someone stole answers to the maths test', 'The new girl is from the future',
  ] },
  { name: 'Adult distraction', group: 'Everyday life', die: 'd8', rows: [
    'A neighbour asks for help carrying shopping', 'A parent needs you home for dinner, NOW', 'A police car slows down beside you', 'A teacher asks why you\'re out so late',
    'A shopkeeper accuses you of stealing', 'The bus is late', 'An aunt wants to talk about your future', 'A guard waves you away from the fence',
  ] },
  { name: '80s kid name', group: 'Names', die: 'd20', rows: ['Anna', 'Björn', 'Carla', 'Danny', 'Erik', 'Frida', 'Gary', 'Helen', 'Ingrid', 'Jonas', 'Kim', 'Lars', 'Maja', 'Nils', 'Olivia', 'Peter', 'Rikard', 'Sara', 'Tommy', 'Ulla'] },
];

const SK = ['Sneak', 'Force', 'Move', 'Tinker', 'Program', 'Calculate', 'Contact', 'Charm', 'Lead', 'Investigate', 'Comprehend', 'Empathize'];
function npc(name, group, about, type, [Body, Tech, Heart, Mind], skills, trouble, notes = '', age = 40) {
  return { name, group, about, data: {
    name, type, age, luck: 0,
    attrs: { Body, Tech, Heart, Mind },
    skills: Object.fromEntries(SK.map((s) => [s, skills[s] || 0])),
    drive: '', problem: '',
    notes: `Trouble: ${trouble}${notes ? `\n\n${notes}` : ''}`,
  } };
}
export const npcs = [
  // adults
  npc('Grumpy neighbour', 'Adults', 'Watches the street from behind the curtains.', 'Neighbour', [2, 2, 2, 3], { Investigate: 2 }, '1 success (Charm or Sneak) to get past without being reported.', 'Knows everyone\'s comings and goings. A good source of clues, if you can bear the tea.', 68),
  npc('Facility guard', 'Adults', 'Bored security guard at the research site.', 'Guard', [4, 2, 2, 2], { Force: 2, Investigate: 1 }, '2 successes to sneak past or talk your way in; 3 if you\'ve been caught before.', 'Has a dog and a torch. Not unkind, but doesn\'t want trouble.'),
  npc('Facility scientist', 'Adults', 'Brilliant, distracted, maybe hiding something.', 'Scientist', [2, 5, 2, 5], { Calculate: 3, Comprehend: 3, Program: 2 }, '2 successes (Charm or Empathize) to get them to say what the machine really does.', 'Could become a friend, or the reason the machine is dangerous.', 45),
  npc('Teacher', 'Adults', 'Strict on the outside, worried underneath.', 'Teacher', [2, 3, 3, 4], { Lead: 2, Comprehend: 2 }, '1 success to get out of detention; 2 to get them on your side.', '', 38),
  npc('Worried parent', 'Adults', 'Wants to know where you\'ve been all day.', 'Parent', [3, 2, 4, 3], { Empathize: 2 }, '1 success (Charm) to be allowed out tonight; 2 if you came home muddy.', 'Push too hard and they find out about the mystery.'),
  npc('Local policeman', 'Adults', 'Knows every kid in town by name.', 'Police', [4, 2, 3, 3], { Force: 2, Investigate: 2 }, '2 successes to talk him out of calling your parents.', 'Not a villain, but ends adventures early.', 50),
  npc('Mysterious stranger', 'Baddies', 'Asks questions about the machine. Drives a black car.', 'Agent', [4, 4, 2, 4], { Sneak: 2, Investigate: 3, Charm: 2 }, '2 successes to follow them unseen; 3 to find out who they work for.', 'Works for someone who wants the machine for themselves.'),
  // kids
  npc('School bully', 'Baddies', 'Big, mean, and has his own problems.', 'Bully', [5, 1, 2, 2], { Force: 3, Lead: 1 }, '2 successes (Force, Charm or Sneak) to get past without a beating.', 'His home life is worse than anyone knows. Could become an ally.', 14),
  npc('Know-it-all rival', 'Kids', 'Smarter than you, and wants you to know it.', 'Bookworm', [2, 3, 2, 5], { Calculate: 3, Comprehend: 2 }, '2 successes to outsmart; 1 to get them to share a clue (they can\'t resist showing off).', '', 12),
  // things
  npc('Rogue robot', 'Machines & creatures', 'A work robot that has stopped obeying orders.', 'Robot', [5, 4, 1, 2], { Force: 3 }, '2 successes to dodge or hide; 3 to shut it down (Tinker or Program).', 'Not evil: it is trying to get somewhere. Finding out where is the mystery.', 0),
  npc('Lost creature', 'Machines & creatures', 'A large, frightened animal that shouldn\'t exist.', 'Creature', [5, 1, 1, 1], { Move: 2, Force: 2 }, '2 successes to calm it (Empathize); 3 to chase it off.', 'Came through something. Others may follow.', 0),
  npc('Drone swarm', 'Machines & creatures', 'Small flying machines that follow a signal.', 'Machine', [2, 3, 1, 2], { Move: 3 }, '2 successes to find the signal (Calculate) or jam it (Tinker).', '', 0),
];
