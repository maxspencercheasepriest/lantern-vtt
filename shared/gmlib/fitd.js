// Forged in the Dark: our own tables and NPCs for a haunted industrial city of scoundrels. No setting names.
// The entanglement kinds follow the Blades in the Dark SRD (One Seven Design, CC-BY 3.0).
export const tables = [
  { name: 'Score: the job', group: 'Scores', die: 'd12', rows: [
    'Steal a ledger from a counting house before the auditors arrive', 'Break a prisoner out of a transport barge', 'Plant forged letters in a magistrate\'s study', 'Sabotage a rival gang\'s shipment of contraband spirits',
    'Kidnap a witness and keep them safe until the trial', 'Rob a gambling den during the high-stakes game', 'Burn down a warehouse, and make it look like an accident', 'Retrieve a stolen relic from a cult\'s shrine',
    'Escort a smuggler\'s cargo through the canals at night', 'Blackmail a councillor with a secret only a ghost knows', 'Collect a debt from someone far too dangerous', 'Swap a priceless painting for a fake at a society ball',
  ] },
  { name: 'Score: the client', group: 'Scores', die: 'd8', rows: ['A desperate noble heir', 'A crime boss calling in a favour', 'A guilt-ridden priest', 'A dockside union leader', 'A spirit that wants something done', 'An inspector who needs deniable help', 'A merchant ruined by a rival', 'Someone the crew swore never to work for again'] },
  { name: 'Score: the twist', group: 'Scores', die: 'd8', rows: ['The target was expecting them', 'Another crew is on the same job', 'The client means to sell them out', 'The prize is haunted', 'The bluecoats got a tip-off', 'The guard is a friend of the crew', 'The building is not what the plans say', 'Someone inside wants to defect'] },
  { name: 'Entanglement', group: 'After the score', die: 'd10', rows: ['Gang trouble: a rival crew wants payback', 'Rivals spread rumours', 'Unquiet dead: a ghost follows the crew home', 'Cooperation: a faction asks a favour', 'Questioning: the watch takes someone in', 'Reprisals: someone the crew hurt hits back', 'Show of force: a faction demands tribute', 'Flipped: a contact betrays them', 'Arrest: a member is picked up', 'Demonic notice: something old takes an interest'] },
  { name: 'Street encounter', group: 'Streets', die: 'd12', rows: ['A lamplighter who sees everything', 'A press-gang looking for "volunteers"', 'A funeral procession with too few mourners', 'A runaway carriage', 'A street preacher shouting prophecies', 'Bluecoats shaking down a vendor', 'A pickpocket working the crowd', 'An eel-seller with a secret message', 'A duel in an alley', 'A ghost-hunter with a crackling device', 'Fog so thick you can\'t see your hands', 'A rival crew member who doesn\'t look away'] },
  { name: 'NPC trait', group: 'People', die: 'd12', rows: ['Paranoid', 'Charming', 'Greedy', 'Pious', 'Ruthless', 'Sentimental', 'Ambitious', 'Cowardly', 'Loyal to a fault', 'Theatrical', 'Bored and dangerous', 'Haunted by the past'] },
  { name: 'Scoundrel name', group: 'Names', die: 'd20', rows: ['Abel Crane', 'Bryony Vale', 'Cass Morrow', 'Dunstan Pike', 'Edda Thorn', 'Florian Gage', 'Greta Locke', 'Hollis Wren', 'Isolde Marsh', 'Jory Kettle', 'Kesh', 'Lydia Hart', 'Milo Sable', 'Nell Brack', 'Orrin Teague', 'Petra Lisle', 'Quill', 'Rook Danver', 'Sabine Coyle', 'Tobias Ash'] },
];

const ACTS = ['Hunt', 'Study', 'Survey', 'Tinker', 'Finesse', 'Prowl', 'Skirmish', 'Wreck', 'Attune', 'Command', 'Consort', 'Sway'];
// NPCs in these games are a few lines: what they want, how dangerous they are. The sheet holds that in notes.
function npc(name, group, about, playbook, actions, notes) {
  return { name, group, about, data: { name, playbook, actions: Object.fromEntries(ACTS.map((a) => [a, actions[a] || 0])), notes } };
}
export const npcs = [
  npc('Fence', 'Townsfolk', 'Buys anything, asks nothing.', 'Fence', { Consort: 3, Study: 2, Sway: 2 }, 'Wants: a steady supply. Fears: the inspectors. Pays fair, once.'),
  npc('Tavern keeper', 'Townsfolk', 'Neutral ground, as long as you pay.', 'Publican', { Consort: 2, Survey: 2, Skirmish: 1 }, 'Wants: no blood on the floor. Knows every rumour from the docks.'),
  npc('Physicker', 'Townsfolk', 'Stitches wounds, no questions.', 'Doctor', { Tinker: 3, Study: 2 }, 'Wants: rare reagents. Owes a gang money.'),
  npc('Bluecoat sergeant', 'Townsfolk', 'Bent, but not cheap.', 'Watch', { Command: 2, Skirmish: 2, Hunt: 1 }, 'Wants: a quiet district and a cut. Scale: a squad of six.'),
  npc('Spirit medium', 'Townsfolk', 'Talks to the dead for coin.', 'Medium', { Attune: 3, Sway: 2 }, 'Wants: to be left alone by the ghost wardens.'),
  npc('Gang enforcer', 'Baddies', 'Breaks legs for the boss.', 'Thug', { Skirmish: 3, Wreck: 2, Command: 1 }, 'A rival crew\'s heavy. Often with 3–4 thugs (a small gang, tier 1).'),
  npc('Cat burglar', 'Baddies', 'Rival thief, always one roof ahead.', 'Lurk', { Prowl: 3, Finesse: 3, Survey: 2 }, 'Wants: the same prize as the crew.'),
  npc('Crime lord', 'Baddies', 'Smiles, pours wine, has you killed.', 'Boss', { Command: 3, Sway: 3, Consort: 3 }, 'Tier 3 faction. Never alone. Holds debts over half the district.'),
  npc('Inspector', 'Baddies', 'Honest, which makes her dangerous.', 'Inspector', { Hunt: 3, Study: 3, Survey: 2 }, 'Wants: to close the case on the crew. Raises heat when involved.'),
  npc('Cultist', 'Baddies', 'Serves a forgotten god in the old sewers.', 'Cultist', { Attune: 2, Skirmish: 1, Prowl: 1 }, 'Gangs of masked devotees; their leader can call on something worse.'),
  npc('Hungry ghost', 'Monsters', 'A spirit that never found rest.', 'Ghost', { Attune: 3, Prowl: 3 }, 'Passes through walls. Possesses the weak-willed. Electroplasm or a spirit bane holds it off.'),
  npc('Hollow', 'Monsters', 'A body kept walking by a bound spirit.', 'Hollow', { Skirmish: 2, Wreck: 3 }, 'Feels no pain: harm only slows it. Destroy the binding to stop it.'),
];
