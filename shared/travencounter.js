// Traveller random encounters: a 2D table for each kind of place, whose rows can say who turns up (a career from
// travnpc.js, how many, how seasoned), so the GM can make those NPCs in one click. Pure, no DOM; our own words.
//
// The same tables are in the GM's Library ▸ Tables (shared/gmlib/traveller.js builds them from ENCOUNTERS), where
// "{n}" becomes the dice for how many; here it becomes the number rolled.
//
//   rollEncounter(place, { rnd, dm, find }) → Promise<{ place, roll, total, text, people: [{career, count, experience, label}], reaction }>

import { rollTable } from './gmtables.js';
import { rollExpression } from './dice.js';
import { CAREERS } from './travnpc.js';

/**
 * Who: [career, count (dice or a number), experience ('random' if left out), label]. The first entry with dice
 * fills "{n}" in the text. Low rolls are the rough end of each place, high rolls the orderly end, so a DM moves
 * between the two (busy, well-policed places +, frontier and amber zones −).
 */
export const ENCOUNTERS = {
  starport: {
    name: 'Starport encounter', place: 'Starport', blurb: 'Concourse, docks and customs',
    dms: [[2, 'Class A starport'], [1, 'Class B'], [0, 'Class C'], [-1, 'Class D'], [-2, 'Class E or X']],
    rows: [
      [2, 'Security lockdown: someone has been shot in the docks, and {n} gunmen are still loose', ['criminal', '1d3+1', 'veteran', 'Gunman']],
      [3, 'A brawl between two ship crews spills across the concourse ({n} spacers)', ['pirate', '1d6+1', 'green', 'Brawler']],
      [4, 'A broker offers cargo at a suspiciously good price', ['trader', 1, 'regular', 'Broker'], ['criminal', 1, 'regular', 'Silent partner']],
      [5, 'A stowaway begs passage off-world', ['drifter', 1, 'green', 'Stowaway']],
      [6, 'An old contact spots one of the crew', ['random', 1, 'random', 'Old contact']],
      [7, 'A noisy, crowded port; nothing unusual. Rumour: {@Rumour}'],
      [8, 'Port authority wants berthing fees paid in advance', ['official', 1, 'regular', 'Port official']],
      [9, 'A patron looking for a discreet ship: {@Patron}', ['random', 1, 'veteran', 'Patron']],
      [10, 'A merchant captain selling a damaged ship cheap', ['trader', 1, 'veteran', 'Merchant captain']],
      [11, 'Customs officers pull the crew aside for a search ({n} of them)', ['enforcer', '1d3+1', 'regular', 'Customs officer']],
      [12, 'A noble\'s yacht arrives and the whole port bows', ['noble', 1, 'veteran', 'Noble'], ['marine', '1d3+1', 'regular', 'Bodyguard']],
    ],
  },
  bar: {
    name: 'Downport bar encounter', place: 'Downport bar', blurb: 'Spacer bars and cheap cantinas',
    dms: [[1, 'A respectable place'], [0, 'Ordinary'], [-2, 'A real dive']],
    rows: [
      [2, 'A knife comes out over a card game ({n} angry players)', ['criminal', '1d3+1', 'regular', 'Card player']],
      [3, 'Pirates in from a raid, spending freely and looking for trouble ({n})', ['pirate', '1d6', 'random', 'Pirate']],
      [4, 'A press-gang recruiter buys rounds for anyone with a pulse', ['pirate', 1, 'veteran', 'Recruiter']],
      [5, 'A drunk scout insists they found something in the Deep', ['scout', 1, 'veteran', 'Drunk scout']],
      [6, 'Off-duty marines ({n}) singing their regiment\'s songs', ['marine', '1d6+1', 'regular', 'Marine']],
      [7, 'A tired crowd and a terrible band. The barkeep knows a rumour: {@Rumour}', ['entertainer', 1, 'green', 'Singer']],
      [8, 'A pilot between ships, looking for a berth', ['pilot', 1, 'random', 'Pilot']],
      [9, 'An engineer selling spare parts of uncertain origin', ['engineer', 1, 'regular', 'Engineer']],
      [10, 'A trader drowning their sorrows: their cargo didn\'t sell', ['trader', 1, 'regular', 'Trader']],
      [11, 'Someone is very interested in the crew and not saying why', ['spy', 1, 'veteran', 'Stranger']],
      [12, 'A celebrity walks in, with an entourage of {n}', ['entertainer', 1, 'elite', 'Celebrity'], ['enforcer', '1d3', 'regular', 'Minder']],
    ],
  },
  streets: {
    name: 'City encounter', place: 'City streets', blurb: 'Out in town, beyond the starport',
    dms: [[2, 'High law level'], [0, 'Ordinary'], [-2, 'Lawless or no law level']],
    rows: [
      [2, 'A riot: {n} rioters, and the police are on their way', ['drifter', '2d6', 'green', 'Rioter']],
      [3, 'A street gang ({n}) demands a toll to pass', ['criminal', '1d6+1', 'green', 'Ganger'], ['criminal', 1, 'veteran', 'Gang leader']],
      [4, 'A pickpocket tries their luck', ['criminal', 1, 'regular', 'Pickpocket']],
      [5, 'A preacher of a local faith wants to save the offworlders', ['drifter', 1, 'regular', 'Preacher']],
      [6, 'A courier rushes past and drops a package', ['scout', 1, 'green', 'Courier']],
      [7, 'Busy streets and local colour: {@World quirk}'],
      [8, 'A journalist wants an offworlder\'s view on a scandal', ['entertainer', 1, 'regular', 'Journalist']],
      [9, 'A doctor\'s clinic asks for blood donors, and pays', ['medic', 1, 'regular', 'Doctor']],
      [10, 'A police patrol ({n}) checks offworlders\' papers', ['enforcer', '1d3+1', 'regular', 'Police officer']],
      [11, 'A scientist offers good money for a strange errand', ['scientist', 1, 'veteran', 'Scientist']],
      [12, 'A noble\'s procession closes the street', ['noble', 1, 'elite', 'Noble'], ['soldier', '1d6', 'regular', 'Guard']],
    ],
  },
  wilds: {
    name: 'Wilderness encounter', place: 'Wilderness', blurb: 'Away from the towns',
    dms: [[1, 'Settled countryside'], [0, 'Wild'], [-2, 'Deep wilderness']],
    rows: [
      [2, 'Bandits ({n}) set an ambush on the trail', ['drifter', '1d6+1', 'regular', 'Bandit']],
      [3, 'Rebel guerrillas ({n}) want to know whose side the crew is on', ['soldier', '1d6+1', 'random', 'Guerrilla']],
      [4, 'Wildlife: {@Animal encounter}'],
      [5, 'A crashed air/raft, its pilot hurt', ['pilot', 1, 'random', 'Downed pilot']],
      [6, 'Wildlife: {@Animal encounter}'],
      [7, 'Hard going: the weather turns, and a {1d6}-hour delay'],
      [8, 'Wildlife: {@Animal encounter}'],
      [9, 'A hermit who has lived out here for decades', ['drifter', 1, 'elite', 'Hermit']],
      [10, 'A survey team ({n}) with a broken vehicle', ['scientist', '1d3+1', 'random', 'Surveyor']],
      [11, 'A hunting party of {n} offworlders, with a guide', ['noble', '1d3', 'random', 'Hunter'], ['scout', 1, 'veteran', 'Guide']],
      [12, 'A military patrol ({n}) on exercise', ['soldier', '1d6+2', 'regular', 'Trooper'], ['soldier', 1, 'veteran', 'Sergeant']],
    ],
  },
  space: {
    name: 'Space encounter', place: 'In space', blurb: 'Between the starport and the jump point',
    dms: [[2, 'Busy system (class A or B starport)'], [0, 'Ordinary'], [-1, 'Frontier'], [-2, 'Amber zone'], [-4, 'Red zone']],
    rows: [
      [2, 'Pirates! A corsair ({n} raiders) closes and demands the cargo', ['pirate', '1d6+2', 'random', 'Raider'], ['pirate', 1, 'elite', 'Corsair captain']],
      [3, 'A drifting ship, powered down, with its airlock open'],
      [4, 'A distress call that may be bait', ['pirate', '1d3+1', 'regular', 'Pirate']],
      [5, 'Debris from a recent battle'],
      [6, 'Mining drones on an erratic course'],
      [7, 'Nothing on the scanners'],
      [8, 'A free trader ({n} crew) looking to swap news and spares', ['trader', '1d3+1', 'random', 'Free trader']],
      [9, 'A scout courier asks for a fuel transfer', ['scout', 1, 'regular', 'Scout']],
      [10, 'A slow ore hauler that wants an escort', ['trader', 1, 'veteran', 'Hauler captain']],
      [11, 'A naval patrol orders the ship to heave to and be boarded ({n} marines)', ['marine', '1d6+2', 'regular', 'Marine'], ['navy', 1, 'veteran', 'Boarding officer']],
      [12, 'A noble\'s yacht with an escort; the crew are invited aboard', ['noble', 1, 'elite', 'Noble'], ['navy', '1d3', 'regular', 'Escort crew']],
    ],
  },
  aboard: {
    name: 'Aboard ship encounter', place: 'Aboard ship', blurb: 'Passengers and trouble during a jump',
    dms: [[1, 'High passage'], [0, 'Middle passage'], [-2, 'Low passage or a rough ship']],
    rows: [
      [2, 'Hijackers among the passengers ({n}) make their move mid-jump', ['pirate', '1d3+1', 'veteran', 'Hijacker']],
      [3, 'A stowaway is found in the hold', ['drifter', 1, 'green', 'Stowaway']],
      [4, 'A passenger is carrying something they shouldn\'t', ['criminal', 1, 'regular', 'Smuggler']],
      [5, 'A drive fault: the engineer needs a hand', ['engineer', 1, 'random', 'Engineer']],
      [6, 'A passenger falls ill', ['medic', 1, 'regular', 'Worried doctor']],
      [7, 'A quiet jump. Talk at dinner turns to a rumour: {@Rumour}'],
      [8, 'Two passengers quarrel loudly over an old debt', ['trader', 2, 'random', 'Passenger']],
      [9, 'A passenger turns out to be travelling under a false name', ['spy', 1, 'veteran', 'Passenger']],
      [10, 'An official on their way to a new posting wants special treatment', ['official', 1, 'veteran', 'Official']],
      [11, 'A scientist\'s specimen gets loose', ['scientist', 1, 'regular', 'Scientist']],
      [12, 'A noble travelling incognito, with {n} bodyguards', ['noble', 1, 'veteran', 'Noble'], ['marine', '1d3', 'veteran', 'Bodyguard']],
    ],
  },
};
export const PLACES = Object.keys(ENCOUNTERS);

/** How the people met first react (2D; our own words). */
export const REACTIONS = [
  [2, 'Hostile: attacks, or does the crew real harm'], [3, 'Hostile: looking for an excuse'], [5, 'Unfriendly and suspicious'], [7, 'Wary, but will listen'],
  [9, 'Neutral: business is business'], [10, 'Friendly enough'], [11, 'Helpful'], [12, 'Very friendly: wants to be allies'],
];
export const reactionFor = (total) => [...REACTIONS].reverse().find(([n]) => total >= n)?.[1] || REACTIONS[0][1];

const whoOf = (row) => row.slice(2);
const diceOf = (row) => whoOf(row).find(([, n]) => typeof n === 'string')?.[1];

/** The encounters as Library tables: {n} becomes the dice for how many. */
export function encounterTables() {
  return PLACES.map((p) => {
    const e = ENCOUNTERS[p];
    return { name: e.name, group: 'Encounters', die: '2d6', rows: e.rows.map((r) => [r[0], r[1].replace('{n}', `{${diceOf(r) || 1}}`)]) };
  });
}

/** Roll an encounter: 2D + dm (2–12) for the row, then counts, nested tables ({@…}, via find) and a reaction. */
export async function rollEncounter(place, { rnd, dm = 0, find = () => null } = {}) {
  const e = ENCOUNTERS[place];
  if (!e) throw new Error('No such encounter table');
  const dice = [rnd(6), rnd(6)];
  const total = Math.max(2, Math.min(12, dice[0] + dice[1] + (Math.round(+dm) || 0)));
  const row = e.rows.find((r) => r[0] === total);
  const roll = async (expr) => (await rollExpression(String(expr), rnd)).total;
  const people = [];
  let n = null;
  for (const [career, count, experience = 'random', label] of whoOf(row)) {
    const c = typeof count === 'number' ? count : await roll(count);
    if (n === null && typeof count === 'string') n = c;
    // a crowd with no set experience is the rank and file: never elite
    const exp = experience === 'random' && c > 1 ? 'mixed' : experience;
    people.push({ career: CAREERS[career] ? career : 'random', count: c, experience: exp, label: label || CAREERS[career]?.name || 'Someone' });
  }
  const filled = row[1].replace('{n}', String(n ?? 1));
  const text = (await rollTable({ name: e.name, rows: [{ min: 1, max: 1, text: filled }] }, { roll: rnd, find })).text;
  const r = rnd(6) + rnd(6);
  return { place, name: e.name, dice, dm: +dm || 0, total, text, people, reaction: people.length ? { total: r, text: reactionFor(r) } : null };
}
