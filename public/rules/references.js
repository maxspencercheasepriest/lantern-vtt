// Quick-reference pages for each ruleset, in Lantern's own words: they summarise how the
// mechanics work at the table and are not taken from any publisher's text. For the full rules
// use your rulebooks — drop the PDFs into the Library and they become searchable.
// Written in Lantern's note format: # headings, **bold**, - lists, | tables |, > read-aloud boxes.

export const REFERENCES = {
  traveller: [
    { id: 'tasks', name: 'Task checks', text: `Roll **2D**, add the characteristic DM, the skill level and any other DMs. Meet or beat the difficulty to succeed.

| Difficulty | Target |
|---|---|
| Simple | 2+ |
| Easy | 4+ |
| Routine | 6+ |
| Average | 8+ |
| Difficult | 10+ |
| Very Difficult | 12+ |
| Formidable | 14+ |

**Effect** is your total minus the target. It tells you *how well* it went:

| Effect | Result |
|---|---|
| −6 or less | Exceptional failure |
| −2 to −5 | Failure |
| −1 | Marginal failure |
| 0 | Marginal success |
| +1 to +5 | Average success |
| +6 or more | Exceptional success |

**Boon:** roll 3D and keep the best two. **Bane:** roll 3D and keep the worst two. A boon and a bane cancel out.

**Untrained:** no level in the skill at all is DM −3. Jack-of-all-Trades reduces that penalty by its level. A level in *any* speciality of a skill counts as level 0 in its other specialities.` },
    { id: 'dms', name: 'Characteristic DMs', text: `| Characteristic | DM |
|---|---|
| 0 | −3 |
| 1–2 | −2 |
| 3–5 | −1 |
| 6–8 | +0 |
| 9–11 | +1 |
| 12–14 | +2 |
| 15+ | +3 |

DMs come from the **current** value, so damage to STR, DEX or END makes those checks harder.` },
    { id: 'combat', name: 'Combat in brief', text: `**Initiative:** 2D + the better of your DEX or INT DM. Highest acts first. (Lantern's combat tracker rolls this for you.)

**Attacking:** 2D + weapon skill + characteristic DM (usually DEX for guns, STR or DEX in melee) + range and situation DMs, against 8+. Lantern rolls attacks from the weapon list on your sheet.

**Damage** is the weapon's dice **plus the attack's Effect**, minus the target's armour.

**Taking damage:** it comes off **END** first. Once END is at 0, further damage reduces STR or DEX.
- END at 0: seriously wounded.
- END and one of STR or DEX at 0: unconscious.
- All three at 0: dead.

Your referee may run reactions, cover, autofire and range bands — check your core rules for the numbers.` },
    { id: 'psionics', name: 'Psionics', text: `Talents (Telepathy, Clairvoyance, Telekinesis, Awareness, Teleportation) are rolled like skills, with the **PSI** DM taken from your *current* PSI score.

- A successful power costs its PSI cost. A failed attempt costs 1 point.
- Spending more PSI than you have turns the excess into damage.
- Reaching further usually costs extra PSI.
- PSI comes back with rest.

On a Lantern sheet, give the character a **PSI** maximum above 0 and the PSI box appears; set a talent's characteristic to PSI and it rolls with the PSI DM. Lower *current* PSI by hand as points are spent.` },
    { id: 'damage', name: 'Armour and damage on the sheet', text: `Put the hit's damage in the sheet's **Damage** box and press **Take it**:

1. The armour's **Protection** comes off first.
2. The rest comes off **END**.
3. When END is gone, it comes off **STR** or **DEX** (pick which in *Then from*), then the other.

The sheet's header shows *Wounded*, *Seriously wounded*, *Unconscious* or *Dead* as it happens. **Healed** puts STR, DEX and END back to their maximums once the referee says so.

**Rads** keeps a running total of radiation exposure.` },
    { id: 'worlds', name: 'Worlds and the UWP', text: `Every world has a **Universal World Profile**: a starport letter, six digits and a tech level, e.g. \`B567A86-C\`. Digits above 9 are letters (A = 10, B = 11…; I and O are skipped).

| Place | Means | Range |
|---|---|---|
| 1 | Starport | A excellent … E frontier, X none |
| 2 | Size | 0 asteroid belt … A (about 16,000 km) |
| 3 | Atmosphere | 0 vacuum … 6 standard … F unusual |
| 4 | Hydrographics | each digit is 10% of the surface under water |
| 5 | Population | each digit is ten times more people |
| 6 | Government | 0 none … F totalitarian |
| 7 | Law level | 0 no law … 9+ very strict |
| after the dash | Tech level | 0 stone age … F and up, high stellar |

**Starports:** A and B sell refined fuel and do full repairs; C and D only unrefined fuel; E is a landing field; X is nothing at all.

**Bases:** naval (★), scout (▲); a pirate haven is something the referee knows about. A **gas giant** in the system lets a ship skim fuel for free.

**Travel zones:** amber means take care; red means travel there is forbidden.

**Trade codes** sum a world up: Ag agricultural, As asteroid belt, Ba barren, De desert, Fl fluid oceans, Ga garden, Hi high population, Ht high tech, Ic ice-capped, In industrial, Lo low population, Lt low tech, Na non-agricultural, Ni non-industrial, Po poor, Ri rich, Va vacuum, Wa water world.

The referee can make a whole subsector with **Scene bar → Subsector…**: a hex map of star systems, with a note for each world.` },
    { id: 'jump', name: 'Starships and jump', text: `A **jump** takes a ship as many parsecs (hexes) as its jump rating, and always takes about **a week**, however far it goes.

- Each jump burns fuel of about **a tenth of the hull's tonnage per parsec**.
- **Refined fuel** comes from A and B starports. Unrefined fuel (C and D ports, or skimmed from a gas giant or water) risks a misjump.
- Ships must be far enough from a world (100 diameters) before jumping.
- A **jump-1** ship can only go one hex at a time: empty hexes are walls unless there is somewhere to refuel.

**Ship combat** uses the same 2D + DM rolls: gunners attack at 8+, damage is the weapon's dice plus the Effect, less the target's armour, off its Hull. Initiative is 2D + the pilot's DM + the ship's Thrust.

Lantern has a **Starship** sheet for the crew's ship: hull, armour, fuel, cargo, mortgage, weapons and rolls.` },
  ],

  coc7: [
    { id: 'skill-rolls', name: 'Skill rolls & success levels', text: `Roll **percentile dice** (d100). Rolling **equal to or under** the skill or characteristic succeeds.

| Roll | Result |
|---|---|
| 01 | Critical success |
| ≤ one fifth of the value | Extreme success |
| ≤ half the value | Hard success |
| ≤ the value | Regular success |
| Over the value | Failure |
| 100 (or 96–100 if the value is under 50) | Fumble |

The Keeper may ask for a **Hard** or **Extreme** success when a task is especially difficult. Lantern's sheet has a *Needs* setting and shows the half and fifth values on every roll.` },
    { id: 'bonus-penalty', name: 'Bonus & penalty dice', text: `A **bonus die** means rolling an extra tens die and keeping the *better* (lower) result. A **penalty die** means keeping the *worse* (higher) one. One bonus and one penalty cancel out; at most two of either apply.

In Lantern, set the bonus/penalty on the sheet, or roll \`d100b1\` / \`d100p2\` in chat.` },
    { id: 'pushing', name: 'Pushing a roll', text: `After a failed skill roll you may **push** it: describe what extra effort or risk you're taking, then roll once more.

- You can't push combat rolls, Sanity rolls or Luck rolls.
- Failing a pushed roll lets the Keeper bring something genuinely bad down on you.

Lantern shows a **Push roll** button on your failed skill rolls.` },
    { id: 'luck', name: 'Luck', text: `**Luck rolls** are d100 against your Luck score, for things outside anyone's control.

Optionally, you may **spend Luck points** after a roll to lower the result one-for-one. You can't spend Luck on Luck, Sanity or damage rolls, or on a pushed roll. Luck returns slowly between sessions.` },
    { id: 'opposed', name: 'Opposed rolls', text: `Both sides roll and compare **success levels**. The higher level wins. If both get the same level, the side with the higher skill value wins.

In combat:
- **Fighting back:** ties go to the attacker.
- **Dodging:** ties go to the dodger.` },
    { id: 'combat', name: 'Combat in brief', text: `Act in **DEX order**, highest first. A character with a readied firearm counts as having +50 DEX for this. Lantern's tracker uses each combatant's DEX.

- **Melee:** the attacker rolls Fighting. The defender chooses to **Dodge** or **Fight Back**. Compare success levels.
- **Firearms:** you can't dodge bullets. Take cover instead.
- **Extreme success:** deals maximum damage. With an *impaling* weapon (blades, bullets) also roll the weapon's damage again and add it.

**Damage bonus & build** come from STR + SIZ:

| STR + SIZ | Damage bonus | Build |
|---|---|---|
| 2–64 | −2 | −2 |
| 65–84 | −1 | −1 |
| 85–124 | none | 0 |
| 125–164 | +1D4 | 1 |
| 165–204 | +1D6 | 2 |

**Hit points** = (CON + SIZ) ÷ 10, rounded down. Losing half your maximum or more from one wound is a **major wound**: roll CON or fall unconscious.` },
    { id: 'sanity', name: 'Sanity', text: `Starting Sanity equals POW. A **Sanity roll** is d100 against *current* Sanity. Losses are written success/failure, e.g. \`1/1D6\`.

- **Losing 5 or more in one go:** make an INT roll. On a *success* the horror sinks in and the investigator suffers temporary insanity. On a failure the mind protects itself and they carry on.
- **Losing a fifth or more of current Sanity in one day:** indefinite insanity.
- **Becoming insane:** triggers a bout of madness.

**Magic points** = POW ÷ 5.` },
  ],

  tftl: [
    { id: 'rolling', name: 'Rolling dice', text: `Build a **dice pool** of six-sided dice:

> Attribute + Skill + item bonus − 1 for each Condition

Every **6** is a success. One success is usually enough. Tough Trouble may need **two or three**, and extra successes can buy something extra.

In Lantern, the sheet works out the pool and rolls it (\`5d6s6\` in chat counts the 6s for you).` },
    { id: 'pushing', name: 'Pushing', text: `If a roll fails, you may **push** it: re-roll every die that isn't a 6. In exchange your Kid must take a **Condition**. Lantern's **Push roll** button re-rolls just the right dice and reminds you to mark the Condition.` },
    { id: 'conditions', name: 'Conditions', text: `| Condition | |
|---|---|
| Upset | −1 die |
| Scared | −1 die |
| Exhausted | −1 die |
| Injured | −1 die |
| Broken | When a Kid already has the other four and suffers another, they're Broken and can't succeed at anything until they get help. |

Conditions heal when the Kid gets to a safe place, such as their Anchor, or is cared for.` },
    { id: 'help', name: 'Help, items & Luck', text: `- **Help:** another Kid who helps adds a die to the roll.
- **Items:** useful items add bonus dice, as listed on the sheet. Your Iconic Item is the one you always have.
- **Luck:** a Kid has Luck Points equal to 15 minus their age. They let you re-roll a failed roll.
- **Pride:** check your core book for how it's used at your table.` },
    { id: 'trouble', name: 'Trouble', text: `The GM describes the **Trouble**, and the players say how their Kids tackle it. Each Kid rolls the skill that fits, and the GM sets how many successes are needed. Big moments at the end of a Mystery can be **extended Trouble**, where the whole group pools its successes.

Kids can't die in an ordinary Mystery. Failure means complications, Conditions and new problems.` },
  ],

  cpr: [
    { id: 'checks', name: 'Skill checks', text: `Roll **1d10 + STAT + skill** and beat the **DV** (difficulty value).

| Difficulty | DV |
|---|---|
| Simple | 9 |
| Everyday | 13 |
| Difficult | 15 |
| Professional | 17 |
| Heroic | 21 |
| Incredible | 24 |
| Legendary | 29 |

- **Critical success:** a natural 10. Roll another d10 and *add* it.
- **Critical failure:** a natural 1. Roll another d10 and *subtract* it.
- **Luck:** spend points to add to a roll before you make it.` },
    { id: 'combat', name: 'Combat in brief', text: `**Initiative:** 1d10 + REF.

**Seriously wounded** (below half HP): −2 to all actions. Lantern's sheet applies this for you.

**Critical Injury:** two or more 6s on a damage roll. Lantern flags it on the roll card.

**Armour:** damage must beat the armour's SP. When it does, the armour is ablated by 1.` },
  ],

  swade: [
    { id: 'traits', name: 'Trait rolls', text: `Roll the trait die. **Wild Cards** also roll a **Wild Die** (d6) and keep the higher. **4** is a success, and every 4 over that is a **raise**.

- **Aces:** a die showing its highest face is rolled again and added.
- **Snake eyes:** a Wild Card rolling 1 on both dice is a critical failure.
- **Unskilled:** d4 −2.
- **Wounds and Fatigue:** −1 each.

Lantern's sheet and the \`sw8\` chat roll do all of this.` },
    { id: 'combat', name: 'Combat in brief', text: `**Initiative:** dealt from the action deck each round. Highest card goes first, with suits breaking ties (♠ ♥ ♦ ♣). A **Joker** acts whenever they like, gets +2 to rolls and damage that round, and means the deck is reshuffled. Lantern's tracker deals the cards.

**Damage** against Toughness:
- Equal or higher: **Shaken**.
- Each raise: a **Wound**.

**Bennies:** re-roll a trait roll, or soak Wounds.

**Multi-action:** −2 for each extra action in a turn.` },
  ],

  fate: [
    { id: 'rolls', name: 'Rolling and the ladder', text: `Roll **four Fate dice** (4dF). Each shows **+**, **−** or blank, so the dice give −4 to +4. Add your skill (or approach) and any invokes.

| Rating | Ladder |
|---|---|
| +8 | Legendary |
| +7 | Epic |
| +6 | Fantastic |
| +5 | Superb |
| +4 | Great |
| +3 | Good |
| +2 | Fair |
| +1 | Average |
| +0 | Mediocre |
| −1 | Poor |
| −2 | Terrible |

Compare with the opposition. Each step you beat it by is a **shift**.

- **Fail:** below the opposition.
- **Tie:** equal. You get it at a minor cost, or a boost.
- **Succeed:** one or two shifts.
- **Succeed with style:** three or more shifts.

Lantern's sheet picks the opposition and shows the ladder and shifts on the roll card. In chat, type \`4df+3\`.` },
    { id: 'actions', name: 'Four actions', text: `- **Overcome:** get past an obstacle.
- **Create an advantage:** make or discover an aspect, and get a free invoke on it.
- **Attack:** hurt someone. Shifts become stress.
- **Defend:** stop an attack or an advantage being created.` },
    { id: 'aspects', name: 'Aspects and fate points', text: `**Aspects** are short phrases that are true about a character, scene or thing.

- **Invoke** an aspect: spend a fate point for +2 or a re-roll. Free invokes cost nothing. Lantern's **Invokes** box adds +2 each.
- **Compel** an aspect: the GM offers a fate point to make things complicated. Take it, or pay one to refuse.
- **Refresh:** fate points go back up to your refresh at the start of a session.` },
    { id: 'harm', name: 'Stress and consequences', text: `When an attack hits, tick a **stress box** worth up to the shifts, or take a **consequence** (mild absorbs 2, moderate 4, severe 6). Consequences are aspects others can invoke against you. If you can't absorb it, you're **taken out**. You can **concede** before the roll to choose how you leave the fight and gain fate points.

Fate Core and Fate Accelerated are by Evil Hat Productions, released under Creative Commons Attribution 3.0. This page is Lantern's own summary.` },
  ],

  yze: [
    { id: 'rolls', name: 'Dice pools', text: `Roll a pool of **d6s**: attribute + skill + gear dice. Every **6** is a success. Usually one success is enough; more give extra effects.

- **Push:** once per roll you may re-roll every die that isn't a 6. Pushing costs something: damage, stress or a condition, as the game says.
- **Help:** each person helping adds a die.
- **Modifiers** add or remove dice.

Lantern's sheet works out the pool, and the roll card has a **Push roll** button. In chat, type \`5d6s6\`.` },
    { id: 'harm', name: 'Damage and conditions', text: `In the plain Year Zero sheet, **damage** comes off an attribute's dice. An attribute at zero means you're **broken**.

The Vaesen-style sheet uses **conditions** instead. Each physical one (Exhausted, Battered, Wounded) is −1 die to Physique and Precision rolls. Each mental one (Angry, Frightened, Hopeless) is −1 die to Logic and Empathy rolls. A character who would take one more is **Broken**.

**Initiative:** everyone draws a card from 1 to 10 each round, lowest first. Lantern's tracker deals them.` },
  ],

  '2d20': [
    { id: 'rolls', name: 'Skill tests', text: `Roll **2d20** (up to 5). Your **target** is attribute + skill rank. Each die at or under it is a **success**.

- A **1** is two successes.
- With a **focus** that fits, any die at or under your skill rank is two successes.
- A **20** is a **complication**. Some situations widen this to 19–20 or more.
- The **difficulty** is how many successes you need (0 to 5).
- **Momentum:** successes beyond the difficulty. They go in the group pool (up to 6).

Lantern's sheet sets the target, focus and complication range. In chat, type \`2d20u12f3\` (target 12, focus 3) or \`3d20u11c19\`.` },
    { id: 'pools', name: 'Momentum and Threat', text: `**Momentum** is the players' shared pool, up to 6. **Threat** is the GM's. Both show at the top of the table in 2d20 games, and anyone can see them.

- Buy an extra d20: 1, then 2, then 3 Momentum (or add as much to Threat instead).
- Create an obstacle, ask a question, or add damage with Momentum.
- The GM spends Threat on reinforcements, complications and enemy actions.` },
    { id: 'damage', name: 'Damage', text: `Damage is rolled on **challenge dice** (d6s): 1 → 1, 2 → 2, 3 and 4 → 0, 5 and 6 → 1 and an **Effect**. Effects trigger weapon qualities. In chat, type \`4cd\`.

Damage goes on **stress**. A lot of damage in one hit, or running out of stress, causes **harms and injuries**.` },
  ],

  fitd: [
    { id: 'action', name: 'Action rolls', text: `Say what you do and pick the **action** that fits. The GM sets the **position** and **effect**.

Roll dice equal to your action rating and read the **highest** die. With no dice, roll two and read the **lowest**.

| Highest die | Result |
|---|---|
| Two 6s | **Critical:** you do it with increased effect |
| 6 | **Full success** |
| 4–5 | **Partial success:** you do it, but there's a consequence |
| 1–3 | **Bad outcome:** things go wrong |

**Bonus dice** (+1 each, Lantern's sheet has a box): push yourself (take 2 stress), a teammate's assist (they take 1 stress) or a devil's bargain from the GM.` },
    { id: 'position', name: 'Position and effect', text: `**Position** is how dangerous it is:
- **Controlled:** a failure lets you back off or try again.
- **Risky:** the usual. Failure brings real harm or trouble.
- **Desperate:** failure brings serious harm. You mark XP for trying.

**Effect** is how much you get done: **limited**, **standard** or **great** (ticks on a clock, or how well it works). You can trade position for effect, or effect for position.` },
    { id: 'resist', name: 'Stress, resistance and trauma', text: `When a consequence lands, you may **resist** it. Roll the dice for the matching attribute (Insight, Prowess or Resolve: one die for each of its actions you have at least a dot in). The consequence is reduced or avoided, and you take **6 minus the highest die** in stress. A critical clears 1 stress instead.

At **9 stress** you take a **trauma** and clear your stress. Four traumas and the character retires.

**Harm:** level 1 is less effect, level 2 is −1d, level 3 means you need help to act, and level 4 is fatal. Armour can cancel a consequence.` },
    { id: 'clocks', name: 'Progress clocks', text: `A **clock** is a circle cut into 4, 6 or 8 segments for an obstacle, a danger or a long project. Fill segments as things happen; when it's full, it happens.

Lantern has clocks for every game: **Scene tab ▸ Progress clocks**. They show at the top of the map for everyone. The GM can keep one secret.` },
    { id: 'score', name: 'The score', text: `- **Plan:** choose a plan type and its one detail (the point of entry, the cover, the target…).
- **Engagement roll:** start at 1d, then add or remove dice for the plan, the target's strength and friends or enemies. The result sets your starting position (1–3 desperate, 4–5 risky, 6 controlled, crit: controlled and ahead). Use the crew sheet's button.
- **Flashbacks:** go back and show how you prepared. Pay stress for anything unlikely.
- **Load:** pick light, normal or heavy before the score and say what you carry when you need it.

After the score: payoff, heat, an entanglement, then **downtime** (recover, reduce heat, train, work on a project, indulge your vice).

This page summarises *Blades in the Dark*, product of One Seven Design, developed and authored by John Harper, and licensed for our use under the Creative Commons Attribution 3.0 Unported licence (www.bladesinthedark.com).` },
  ],
  lasers: [
    { id: 'rules', name: 'How to play', text: `You have **one number** from 2 to 5. A high number is good at **Lasers** (science, reason, cool action). A low number is good at **Feelings** (rapport, passion, intuition).

Roll **1d6**, plus 1 if you're prepared and 1 if you're an expert (the GM decides). Another player helping adds 1 too.

- **Lasers:** each die **under** your number counts.
- **Feelings:** each die **over** your number counts.
- **Exactly your number:** insight. Ask the GM a question and get an honest answer.

None count: it goes wrong. One: you do it, with a complication. Two: you do it. Three: you do it really well.

*Lasers & Feelings* is by John Harper. This is Lantern's own summary.` },
  ],

  honeyheist: [
    { id: 'rules', name: 'How to play', text: `You're a bear doing a heist. You have two stats, **Bear** and **Criminal**, that always add up to **6**.

Roll **1d6** when it's risky. At or under the stat, it works.

- **Bear:** strength, senses, climbing, mauling, being a bear.
- **Criminal:** plans, disguises, lying, technology, passing as a person.

When things go wrong, a point moves between the two stats. Lantern's sheet has buttons for that. A bear that reaches **6 Bear** gives in to the wild. One that reaches **6 Criminal** betrays the crew for the honey. Either way, they're out.

*Honey Heist* is by Grant Howitt. This is Lantern's own summary.` },
  ],

  risus: [
    { id: 'rules', name: 'How to play', text: `Characters are a few **clichés** ("Swashbuckling sky pirate"), each rated in dice (1–4 at the start, usually).

Roll a cliché's dice and **add them up**.

| Target | How hard |
|---|---|
| 5 | A cinch |
| 10 | A professional's job |
| 15 | Heroic |
| 20 | Amazing |
| 30 | Ridiculous |

**Combat** is any contest. Both sides roll; the lower total **loses a die** from the cliché they used. Lost dice come back after the fight. Pick clichés that fit the scene, and be funny about it.

*Risus* is by S. John Ross. This is Lantern's own summary.` },
  ],

  'set:deadlands': [
    { id: 'setting', name: 'Playing Deadlands', text: `Savage Worlds with a Weird West theme. Your sheet gains **Grit**, **fate chips** (white, red, blue), an **arcane background** and a **worst nightmare**.

- Keep your chip counts on the sheet. Use the chips the way your rulebook says.
- Fear tests and spellcasting are ordinary trait rolls in Lantern: \`sw8\` and so on.
- Lantern's tables and NPCs for this setting are our own: outlaws, the restless dead, frontier towns.

For the full setting, add your rulebook PDF to the Library.` },
  ],
  'set:achtung-sw': [
    { id: 'setting', name: 'Playing Achtung! Cthulhu (Savage Worlds)', text: `Savage Worlds in the Second World War, fighting the Mythos in secret. Your sheet gains **service and rank**, **nationality**, a **Dread** track for horrors witnessed, and **forbidden knowledge**.

- Use Dread however your rulebook handles fear and the unspeakable. Lantern only keeps count.
- The tables and NPCs are our own: blackout towns, occult cells, enemy patrols.

For the full setting, add your rulebook PDF to the Library.` },
  ],
  'set:achtung-2d20': [
    { id: 'setting', name: 'Playing Achtung! Cthulhu (2d20)', text: `The 2d20 rules in the Second World War. Your sheet gains **service and rank**, **nationality**, **archetype** and **forbidden knowledge**. The Momentum and Threat pools are at the top of the table.

For the full setting, add your rulebook PDF to the Library.` },
  ],
  'set:vaesen': [
    { id: 'setting', name: 'Playing Vaesen', text: `Year Zero with the Vaesen-style sheet: **Physique, Precision, Logic** and **Empathy**, twelve skills, and **physical and mental conditions** that take dice away (see Damage and conditions). Your sheet gains archetype, motivation, trauma, dark secret and memento.

For the full setting, add your rulebook PDF to the Library.` },
  ],
  'set:dresden': [
    { id: 'setting', name: 'Playing Dresden Files', text: `Fate Accelerated with a modern urban-magic theme. Your sheet gains a **mantle**, its **conditions** and **powers**. Rename the approaches on the sheet if your game uses different ones.

For the full setting, add your rulebook PDF to the Library.` },
  ],
};

export const RULESET_INFO = {
  generic: { name: 'Generic', blurb: 'Any game — free-form sheets and named rolls.' },
  dnd5e: { name: 'D&D 5e (SRD)', blurb: 'Fifth edition with the full SRD 5.1 built in: monsters, spells, conditions, items and rules.' },
  traveller: { name: 'Traveller', blurb: '2D task checks with Effect, boon/bane, psionics, worlds and starships — Mongoose 2e style.' },
  coc7: { name: 'Call of Cthulhu 7e', blurb: 'Percentile skills with success levels, bonus/penalty dice, pushing and Sanity.' },
  tftl: { name: 'Tales from the Loop', blurb: 'Year Zero dice pools, Conditions, pushing and Trouble.' },
  cpr: { name: 'Cyberpunk RED', blurb: 'd10 + STAT + skill against DV, crits and fumbles, critical injuries.' },
  swade: { name: 'Savage Worlds', blurb: 'Trait and Wild Die, aces, raises, action-deck initiative.' },
  fate: { name: 'Fate', blurb: 'Fate Core or Accelerated: Fate dice, the ladder, aspects, stress and consequences.' },
  yze: { name: 'Year Zero', blurb: 'Pools of d6 where sixes succeed, pushing, gear dice. Generic or Vaesen-style sheets.' },
  '2d20': { name: '2d20', blurb: 'Roll d20s under attribute + skill, focuses, complications, Momentum and Threat.' },
  fitd: { name: 'Forged in the Dark', blurb: 'Blades in the Dark style: action rolls, position and effect, stress, crews, clocks and heists.' },
  lasers: { name: 'Lasers & Feelings', blurb: 'One-page space opera by John Harper: one number, roll under for Lasers, over for Feelings.', fun: true },
  honeyheist: { name: 'Honey Heist', blurb: 'One-page game by Grant Howitt: you are bears, doing a heist.', fun: true },
  risus: { name: 'Risus', blurb: 'The anything RPG by S. John Ross: clichés rated in dice, add them up.', fun: true },
};
