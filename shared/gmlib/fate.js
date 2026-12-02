// Fate: our own genre-neutral tables and NPCs. NPCs are written the Fate way: a few aspects, a short skill
// list and stress; mooks have one or two skills and a single box.
export const tables = [
  { name: 'Scene aspect', group: 'Scenes', die: 'd12', rows: [
    'Thick fog', 'Crowded and noisy', 'Everything is on fire', 'Slippery underfoot', 'Pitch dark', 'Precarious heights',
    'Falling debris', 'Hiding places everywhere', 'Innocents in the way', 'Echoing silence', 'Flooding fast', 'Watched from above',
  ] },
  { name: 'Compel', group: 'Fate points', die: 'd10', rows: [
    'Your trouble catches up with you at the worst moment', 'An old friend needs help, right now', 'Your reputation arrives before you do', 'You say the honest thing, loudly',
    'You can\'t resist showing off', 'Someone you wronged is in the room', 'Your gear fails you', 'You take the bait',
    'A promise you made gets in the way', 'You trust the wrong person',
  ] },
  { name: 'Story problem', group: 'Adventure', die: 'd8', rows: [
    'Something precious has been stolen, and the thief left a message', 'Two factions want the same thing, and only one can have it', 'A friend has been framed', 'A secret is about to come out',
    'A deadline nobody can move', 'An ally has changed sides', 'The map was wrong', 'The cure is worse than the disease',
  ] },
  { name: 'Twist', group: 'Adventure', die: 'd6', rows: [
    'The villain was trying to help', 'The client lied about everything', 'It\'s happened before', 'The prize is alive',
    'Someone on the team knew all along', 'Winning makes things worse',
  ] },
  { name: 'Character name', group: 'Names', die: 'd20', rows: ['Ash', 'Bryn', 'Cass', 'Dex', 'Ember', 'Flint', 'Gale', 'Hale', 'Indy', 'Jules', 'Kit', 'Lark', 'Mace', 'Nova', 'Oakes', 'Pike', 'Quinn', 'Rook', 'Sloane', 'Wren'] },
];

const SK = ['Athletics', 'Burglary', 'Contacts', 'Crafts', 'Deceive', 'Drive', 'Empathy', 'Fight', 'Investigate', 'Lore', 'Notice', 'Physique', 'Provoke', 'Rapport', 'Resources', 'Shoot', 'Stealth', 'Will'];
// skills { Name: level }; stress = boxes for physical/mental
export function npc(name, group, about, highConcept, trouble, aspects, skills, { stress = 2, stunts = '', notes = '' } = {}) {
  const box = (n) => Array.from({ length: n }, () => false);
  return { name, group, about, data: {
    name, mode: 'core', highConcept, trouble, aspects: [...aspects, '', '', ''].slice(0, 3),
    skills: SK.map((s) => ({ name: s, level: skills[s] || 0 })).filter((s) => s.level).concat(Object.keys(skills).filter((s) => !SK.includes(s)).map((s) => ({ name: s, level: skills[s] }))),
    refresh: 0, fatePoints: 0, stunts, notes,
    stress: { physical: box(stress), mental: box(stress) },
  } };
}
export const npcs = [
  npc('Bystander', 'Townsfolk', 'Anyone who just wants to get home.', 'Ordinary Person in the Wrong Place', 'Panics Easily', [], { Notice: 1, Rapport: 1 }, { stress: 1 }),
  npc('Informant', 'Townsfolk', 'Knows a little about everything, for a price.', 'Ears in Every Bar', 'Owes Money to Everyone', ['Never Seen Without a Drink'], { Contacts: 3, Deceive: 2, Notice: 2, Stealth: 1 }),
  npc('Officer of the law', 'Townsfolk', 'Honest, mostly.', 'Tired Cop with a Long Memory', 'The Badge Comes First', ['Knows the Streets'], { Investigate: 3, Shoot: 2, Notice: 2, Provoke: 2, Athletics: 1 }, { stress: 3 }),
  npc('Expert', 'Townsfolk', 'The one person who understands the problem.', 'Brilliant and Unpopular', 'Nobody Listens Until It\'s Too Late', [], { Lore: 4, Crafts: 3, Investigate: 2, Will: 1 }),
  npc('Thugs (mob)', 'Baddies', 'A handful of goons acting as one. Each extra thug adds +1 to their rolls.', 'Hired Muscle', '', [], { Fight: 2, Physique: 1 }, { stress: 2, notes: 'A mob: treat 3–5 thugs as one character. Taken out = they scatter.' }),
  npc('Sharpshooter', 'Baddies', 'Patient, high up, deadly.', 'Never Misses Twice', 'Cold Professional', ['Perfect Vantage Point'], { Shoot: 4, Notice: 3, Stealth: 2, Will: 1 }, { stress: 2 }),
  npc('Rival', 'Baddies', 'Wants what the heroes want, and is nearly as good.', 'The Heroes\' Dark Mirror', 'Can\'t Bear to Lose', ['Always One Step Ahead', 'Old Score to Settle'], { Fight: 3, Deceive: 3, Athletics: 2, Provoke: 2, Notice: 2, Will: 1 }, { stress: 3, stunts: 'Seen it coming: once per scene, +2 to defend against a plan the rival has heard about.' }),
  npc('Mastermind', 'Baddies', 'The one pulling the strings.', 'Spider at the Centre of the Web', 'Contempt for Lesser Minds', ['Contingency for Everything', 'Loyal Lieutenants'], { Deceive: 4, Resources: 4, Will: 3, Contacts: 3, Empathy: 2, Lore: 2 }, { stress: 4, stunts: 'As I planned: spend a fate point to reveal an aspect the mastermind prepared earlier.' }),
  npc('Monster', 'Monsters', 'Something big with teeth.', 'Hungry Thing from Below', 'Mindless Rage', ['Armoured Hide'], { Fight: 4, Physique: 4, Athletics: 2, Provoke: 3 }, { stress: 4, stunts: 'Armoured: Weapon:2 attacks are reduced by 2 shifts.' }),
  npc('Cult zealot', 'Baddies', 'Believes every word. Will die for it.', 'True Believer', 'Can\'t Imagine Being Wrong', [], { Fight: 2, Will: 3, Provoke: 1 }, { stress: 2 }),
];
