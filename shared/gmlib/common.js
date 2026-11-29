// Tables that suit any game. Our own words (CC0, like the rest of Lantern's built-in content).
export const tables = [
  { name: 'NPC personality', group: 'People', die: 'd20', rows: [
    'Cheerful and far too chatty', 'Suspicious of every question', 'Proud, and quick to take offence', 'Nervous; keeps glancing at the door',
    'Bored and wants this over with', 'Kindly, in a weary sort of way', 'Greedy, but honest about it', 'Pious and keen to say so',
    'Flirtatious with everyone', 'Blunt to the point of rudeness', 'Grieving and distracted', 'Pompous; uses long words badly',
    'Cowardly but good-hearted', 'Drunk, or very nearly', 'Superstitious about small things', 'Cold and precise',
    'Desperate to impress', 'Secretive; answers questions with questions', 'Jolly until crossed', 'Utterly unflappable',
  ] },
  { name: 'NPC wants', group: 'People', die: 'd12', rows: [
    'Money, and soon', 'To be left alone', 'Revenge on someone who wronged them', 'Protection for their family',
    'To be taken seriously', 'To get out of this place', 'To learn a secret the party might know', 'Love, or at least company',
    'To pay off a debt to dangerous people', 'To prove a rival wrong', 'To hide something they did', 'To find someone who went missing',
  ] },
  { name: 'NPC mannerism', group: 'People', die: 'd12', rows: [
    'Taps their fingers when thinking', 'Never makes eye contact', 'Laughs at their own jokes', 'Speaks very softly',
    'Repeats the last thing you said', 'Fiddles with a ring or coin', 'Constantly eating something', 'Calls everyone by a nickname',
    'Hums tunelessly', 'Over-explains everything', 'Interrupts', 'Sniffs before speaking',
  ] },
  { name: 'Reaction', group: 'People', die: '2d6', rows: [
    [2, 'Hostile: attacks, threatens or calls for help'], [3, 5, 'Unfriendly: wants them gone, may hinder them'],
    [6, 8, 'Wary: neutral, will deal if it costs them nothing'], [9, 11, 'Friendly: willing to help a little'],
    [12, 'Helpful: goes out of their way for them'],
  ] },
  { name: 'Complication', group: 'Scenes', die: 'd12', rows: [
    'Someone else wants the same thing, and is closer', 'The weather turns', 'A trusted ally has been lying', 'The authorities arrive at the worst moment',
    'A bystander gets caught up in it', 'The thing they need is broken or missing', 'An old enemy recognises someone', 'It is a trap, but not the one they expect',
    'A clock starts: something will happen in {1d6} hours', 'The way back is cut off', 'Their reputation goes before them, badly', 'It was too easy: the real prize is elsewhere',
  ] },
  { name: 'Twist', group: 'Scenes', die: 'd10', rows: [
    'The villain is trying to stop something worse', 'The victim staged it', 'There are two culprits, working against each other', 'The patron is the problem',
    'It already happened once before, years ago', 'The monster is someone they know', 'The prize is fake; the real one was swapped', 'The quiet witness knows everything',
    'Nobody here is who they claim to be', 'The deadline was a lie: it is today',
  ] },
  { name: 'Oracle (yes / no)', group: 'Scenes', die: 'd6', rows: [
    'No, and things get worse', 'No', 'No, but there is a way round it', 'Yes, but at a cost', 'Yes', 'Yes, and something extra',
  ] },
];
