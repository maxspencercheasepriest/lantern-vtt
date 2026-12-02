// Dresden Files setting pack (Fate): our own modern urban-magic tables and NPCs. No setting text, names or characters.
import { npc } from './fate.js';

export const tables = [
  { name: 'Weird case', group: 'Cases', die: 'd12', rows: [
    'A jogger found frozen solid in July', 'A nightclub where nobody remembers leaving', 'Every mirror in an apartment block shows the same stranger', 'A lottery winner who has started aging backwards',
    'Rats carrying notes in a language nobody knows', 'A cab company whose drivers never take the same route twice', 'A museum exhibit that is a little more alive every night', 'A string of fires shaped like letters',
    'A child who can make plants grow by singing', 'A cop asking for help, off the record', 'A vampire who wants protection', 'A bargain made years ago, coming due tonight',
  ] },
  { name: 'Supernatural complication', group: 'Cases', die: 'd8', rows: [
    'The faeries want a favour in return', 'A rival practitioner gets there first', 'The police suspect you', 'A ward fails at the worst moment',
    'Your magic fries the electronics', 'Someone has your name', 'The other side of the veil is thin here', 'An old debt is called in',
  ] },
  { name: 'City location', group: 'Scenes', die: 'd10', rows: ['A shuttered warehouse by the river', 'A diner open all night', 'A cemetery with a locked crypt', 'A penthouse with too many locks', 'A subway tunnel no longer on the maps', 'A church that lets anyone in', 'A rooftop garden', 'A pawn shop that buys stranger things', 'A university basement lab', 'A hospital at 3 a.m.'] },
];

export const npcs = [
  npc('Beat cop', 'Townsfolk', 'Sees things, files reports, gets ignored.', 'Cop Who Knows Something Is Wrong', 'Can\'t Say It Out Loud', [], { Notice: 2, Shoot: 2, Fight: 1, Contacts: 1 }, { stress: 2 }),
  npc('Bartender', 'Townsfolk', 'Neutral ground, strictly enforced.', 'Keeper of Neutral Ground', 'Hates Trouble in the Bar', [], { Notice: 3, Rapport: 2, Fight: 2 }, { stress: 3 }),
  npc('Hedge witch', 'Townsfolk', 'A little magic, a lot of nerve.', 'Small-Time Practitioner', 'In Over Her Head', [], { Lore: 3, Will: 2, Empathy: 2 }, { stress: 2 }),
  npc('Ghoul pack', 'Baddies', 'Hungry and many.', 'Ghouls in the Dark', '', [], { Fight: 2, Athletics: 2 }, { stress: 2, notes: 'A mob: +1 per extra ghoul.' }),
  npc('Vampire courtier', 'Baddies', 'Charming, old and starving.', 'Ancient Predator in a Good Suit', 'The Hunger Always Wins', ['Unnaturally Fast'], { Deceive: 4, Rapport: 3, Fight: 3, Athletics: 3, Will: 2 }, { stress: 3, stunts: 'Feed: when she takes someone out at close range, clear her stress.' }),
  npc('Faerie noble', 'Baddies', 'Keeps every promise, exactly.', 'Lord of a Hidden Court', 'Bound by Their Word', ['Glamour Over Everything'], { Deceive: 4, Will: 4, Lore: 3, Provoke: 3, Fight: 2 }, { stress: 4, stunts: 'Iron burns: any iron weapon gets +2 to attack them.' }),
  npc('Warlock', 'Baddies', 'Breaks the laws of magic for power.', 'Black Magic Practitioner', 'Corrupted by Every Spell', ['Bound Demon'], { Lore: 4, Will: 3, Provoke: 3, Deceive: 2 }, { stress: 3 }),
];
