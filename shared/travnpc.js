// Traveller NPC generator: career presets (pirate, soldier, pilot, trader…) that shape a non-player character's
// characteristics, skills, kit and personality. Pure, no DOM: the browser (travgen-ui.js) and the tests use it.
// Everything here is our own words and lists; the skill names are the usual Traveller ones the sheet already uses.
//
//   generateNpc({ career, experience, rnd, name }) → { name, group, about, system: 'traveller', career, experience, data }
//   rnd(n) returns a whole number from 1 to n (crypto in the browser, seeded in the tests).
//
// `data` is a Traveller sheet (the same shape as systems.js's defaults), so it goes straight into sheet:create or
// the GM's NPC library (npcs:save).

export const CHARS = ['STR', 'DEX', 'END', 'INT', 'EDU', 'SOC'];

/** How seasoned an NPC is: terms served, skill points to spend, the highest skill level, rank index. */
export const EXPERIENCE = {
  green: { name: 'Green', terms: [1, 1], points: 4, cap: 1, rank: 0, blurb: 'Fresh out of training' },
  regular: { name: 'Regular', terms: [2, 2], points: 7, cap: 2, rank: 1, blurb: 'Knows the job' },
  veteran: { name: 'Veteran', terms: [3, 4], points: 10, cap: 3, rank: 2, blurb: 'Has seen a lot' },
  elite: { name: 'Elite', terms: [5, 6], points: 13, cap: 4, rank: 3, blurb: 'The best there is' },
};
export const EXPERIENCE_IDS = Object.keys(EXPERIENCE);

/** Weapons: [damage, skill]. Damage as the sheet's other built-in NPCs have it. */
export const WEAPONS = {
  Unarmed: ['1d6', 'Melee (Unarmed)'],
  Dagger: ['1d6+2', 'Melee (Blade)'],
  Blade: ['2d6', 'Melee (Blade)'],
  Cutlass: ['3d6', 'Melee (Blade)'],
  Rapier: ['2d6', 'Melee (Blade)'],
  Monoblade: ['2d6+2', 'Melee (Blade)'],
  Cosh: ['2d6', 'Melee (Bludgeon)'],
  'Stun baton': ['2d6 (stun)', 'Melee (Bludgeon)'],
  'Hydro-spanner': ['2d6', 'Melee (Bludgeon)'],
  'Body pistol': ['2d6', 'Gun Combat (Slug)'],
  'Snub pistol': ['3d6-3', 'Gun Combat (Slug)'],
  Autopistol: ['3d6-3', 'Gun Combat (Slug)'],
  Revolver: ['3d6-3', 'Gun Combat (Slug)'],
  Shotgun: ['4d6', 'Gun Combat (Slug)'],
  Rifle: ['3d6', 'Gun Combat (Slug)'],
  'Hunting rifle': ['3d6', 'Gun Combat (Slug)'],
  'Assault rifle': ['3d6', 'Gun Combat (Slug)'],
  'Accurised rifle': ['3d6+3', 'Gun Combat (Slug)'],
  'Gauss rifle': ['4d6', 'Gun Combat (Slug)'],
  Stunner: ['2d6 (stun)', 'Gun Combat (Energy)'],
  'Laser pistol': ['3d6', 'Gun Combat (Energy)'],
  'Laser carbine': ['4d6', 'Gun Combat (Energy)'],
  Grenade: ['5d6 (blast 9m)', 'Athletics (Dexterity)'],
  'Rocket launcher': ['4d6×10 (blast 6m)', 'Heavy Weapons (Man Portable)'],
};
/** Armour: [name, protection]. */
const ARMOUR = {
  none: ['', 0], jack: ['Jack', 1], mesh: ['Mesh', 2], flak: ['Flak jacket', 3], vacc: ['Vacc suit', 4],
  cloth: ['Cloth', 5], hostile: ['Hostile environment suit', 6], combat: ['Combat armour', 13],
};

const S = (name, char) => ({ name, char });
// Skill shorthands, with the characteristic each is usually rolled with.
export const SK = {
  admin: S('Admin', 'EDU'), advocate: S('Advocate', 'EDU'), animals: S('Animals (Handling)', 'DEX'),
  perform: S('Art (Performer)', 'INT'), instrument: S('Art (Instrument)', 'DEX'), write: S('Art (Write)', 'INT'),
  astro: S('Astrogation', 'EDU'), athDex: S('Athletics (Dexterity)', 'DEX'), athEnd: S('Athletics (Endurance)', 'END'), athStr: S('Athletics (Strength)', 'STR'),
  broker: S('Broker', 'INT'), carouse: S('Carouse', 'SOC'), deception: S('Deception', 'INT'), diplomat: S('Diplomat', 'SOC'),
  wheel: S('Drive (Wheel)', 'DEX'), track: S('Drive (Track)', 'DEX'),
  comms: S('Electronics (Comms)', 'EDU'), computers: S('Electronics (Computers)', 'EDU'), remote: S('Electronics (Remote Ops)', 'DEX'), sensors: S('Electronics (Sensors)', 'INT'),
  mdrive: S('Engineer (M-drive)', 'EDU'), jdrive: S('Engineer (J-drive)', 'EDU'), power: S('Engineer (Power)', 'EDU'), life: S('Engineer (Life Support)', 'EDU'),
  explosives: S('Explosives', 'EDU'), grav: S('Flyer (Grav)', 'DEX'), gambler: S('Gambler', 'INT'),
  turret: S('Gunner (Turret)', 'DEX'), capital: S('Gunner (Capital)', 'INT'),
  energy: S('Gun Combat (Energy)', 'DEX'), slug: S('Gun Combat (Slug)', 'DEX'), archaic: S('Gun Combat (Archaic)', 'DEX'),
  heavy: S('Heavy Weapons (Man Portable)', 'DEX'), vehicleGuns: S('Heavy Weapons (Vehicle)', 'DEX'),
  investigate: S('Investigate', 'INT'), language: S('Language', 'EDU'), leadership: S('Leadership', 'SOC'), mechanic: S('Mechanic', 'EDU'), medic: S('Medic', 'EDU'),
  unarmed: S('Melee (Unarmed)', 'STR'), blade: S('Melee (Blade)', 'STR'), bludgeon: S('Melee (Bludgeon)', 'STR'),
  navigation: S('Navigation', 'INT'), persuade: S('Persuade', 'SOC'),
  smallCraft: S('Pilot (Small Craft)', 'DEX'), spacecraft: S('Pilot (Spacecraft)', 'DEX'), capitalShips: S('Pilot (Capital Ships)', 'DEX'),
  profession: S('Profession', 'INT'), recon: S('Recon', 'INT'), science: S('Science', 'EDU'),
  seafarer: S('Seafarer (Personal)', 'DEX'), stealth: S('Stealth', 'DEX'), steward: S('Steward', 'EDU'), streetwise: S('Streetwise', 'INT'), survival: S('Survival', 'EDU'),
  tacMil: S('Tactics (Military)', 'INT'), tacNav: S('Tactics (Naval)', 'INT'), vacc: S('Vacc Suit', 'DEX'),
};

/**
 * Career presets. prime = characteristics that get the best rolls, in order; low = ones that get the worst;
 * soc = a fixed social standing range (nobles); core = skills every one has (and that rise fastest);
 * pool = other skills the points may go to; weapons/armour = what they carry, simplest first (elite NPCs get
 * the later ones); ranks = a title for green/regular/veteran/elite; kit, motives and quirks are picked from.
 */
export const CAREERS = {
  pirate: {
    name: 'Pirate', group: 'Spacers', blurb: 'Raider who takes ships and cargo by force',
    prime: ['DEX', 'END'], low: ['SOC'], core: ['slug', 'vacc', 'turret'],
    pool: ['blade', 'unarmed', 'smallCraft', 'spacecraft', 'streetwise', 'deception', 'mechanic', 'recon', 'gambler', 'tacNav', 'athDex'],
    weapons: [['Cutlass', 'Autopistol'], ['Shotgun', 'Cutlass'], ['Laser carbine', 'Blade']], armour: ['jack', 'mesh', 'vacc', 'cloth'],
    ranks: ['Deckhand', 'Raider', 'Bosun', 'Reaver'],
    kit: ['Breaching charges', 'Grapple line', 'Stolen transponder codes', 'Rebreather', 'Mag boots', 'A share card from the last prize'],
    motives: ['wants one big score and then out', 'owes the captain a life debt', 'hates the navy for something personal', 'is saving up for a ship of their own', 'just likes the fighting'],
  },
  soldier: {
    name: 'Soldier', group: 'Military', blurb: 'Ground trooper, mercenary or militia',
    prime: ['END', 'STR', 'DEX'], core: ['slug', 'recon', 'athEnd'],
    pool: ['heavy', 'explosives', 'wheel', 'track', 'medic', 'survival', 'tacMil', 'unarmed', 'blade', 'comms', 'leadership', 'stealth'],
    weapons: [['Rifle'], ['Assault rifle', 'Dagger'], ['Assault rifle', 'Grenade'], ['Gauss rifle', 'Grenade']], armour: ['flak', 'flak', 'cloth', 'combat'],
    ranks: ['Private', 'Corporal', 'Sergeant', 'Captain'],
    kit: ['Field rations', 'Entrenching tool', 'Binoculars', 'Medkit', 'Comm headset', 'Old campaign medal'],
    motives: ['is between contracts and short of money', 'is loyal to their old unit above all', 'wants a quiet posting for once', 'is looking for a missing comrade', 'fights for whoever pays best'],
  },
  marine: {
    name: 'Marine', group: 'Military', blurb: 'Shipboard trooper, trained for boarding actions',
    prime: ['STR', 'END', 'DEX'], core: ['slug', 'vacc', 'blade'],
    pool: ['tacMil', 'heavy', 'athEnd', 'athStr', 'unarmed', 'recon', 'comms', 'explosives', 'medic', 'leadership', 'turret'],
    weapons: [['Autopistol', 'Cutlass'], ['Gauss rifle', 'Cutlass'], ['Gauss rifle', 'Grenade']], armour: ['cloth', 'vacc', 'combat', 'combat'],
    ranks: ['Marine', 'Lance corporal', 'Gunnery sergeant', 'Major'],
    kit: ['Boarding axe', 'Mag boots', 'Ship\'s plan on a hand computer', 'Spare air', 'Regimental tattoo'],
    motives: ['is fiercely proud of the corps', 'is on leave and spoiling for a fight', 'wants out before the next war', 'is quietly running contraband on the side', 'protects the weak, whatever it costs'],
  },
  navy: {
    name: 'Naval crew', group: 'Military', blurb: 'Officer or rating from a navy warship',
    prime: ['EDU', 'INT', 'DEX'], core: ['vacc', 'turret', 'sensors'],
    pool: ['spacecraft', 'capitalShips', 'astro', 'mdrive', 'jdrive', 'tacNav', 'leadership', 'admin', 'comms', 'energy', 'blade', 'capital'],
    weapons: [['Laser pistol'], ['Laser pistol', 'Blade'], ['Laser pistol', 'Rapier']], armour: ['none', 'mesh', 'vacc', 'cloth'],
    ranks: ['Crewman', 'Petty officer', 'Lieutenant', 'Commander'],
    kit: ['Navy-issue hand computer', 'Dress uniform', 'Service sidearm permit', 'Star charts', 'A letter from home'],
    motives: ['follows orders to the letter', 'is chasing promotion at any cost', 'is disillusioned with the admiralty', 'is hunting a particular pirate', 'secretly sympathises with rebels'],
  },
  pilot: {
    name: 'Pilot', group: 'Spacers', blurb: 'Hot-shot flyer of shuttles, fighters and starships',
    prime: ['DEX', 'INT'], core: ['spacecraft', 'smallCraft', 'astro'],
    pool: ['grav', 'sensors', 'comms', 'vacc', 'turret', 'mechanic', 'tacNav', 'carouse', 'gambler', 'slug', 'remote'],
    weapons: [['Body pistol'], ['Autopistol'], ['Laser pistol']], armour: ['none', 'mesh', 'vacc', 'cloth'],
    ranks: ['Shuttle jockey', 'Pilot', 'Ace', 'Legendary flyer'],
    kit: ['Flight jacket', 'Lucky charm on the console', 'Nav tapes', 'Hand computer full of flight sims', 'Aviator glasses'],
    motives: ['wants the fastest ship in the subsector', 'can\'t say no to a dare', 'is grounded and desperate to fly again', 'owes money to the wrong people', 'is running from a crash that wasn\'t their fault'],
  },
  trader: {
    name: 'Trader', group: 'Spacers', blurb: 'Merchant, broker or free-trader captain',
    prime: ['INT', 'SOC', 'EDU'], core: ['broker', 'persuade', 'admin'],
    pool: ['steward', 'streetwise', 'deception', 'spacecraft', 'astro', 'carouse', 'diplomat', 'language', 'computers', 'gambler', 'mdrive'],
    weapons: [['Body pistol'], ['Snub pistol'], ['Autopistol']], armour: ['none', 'mesh', 'mesh', 'cloth'],
    ranks: ['Purser', 'Broker', 'Free-trader captain', 'Merchant prince'],
    kit: ['Cargo manifests', 'Sample case', 'Credit chits', 'Trade contacts on a data wafer', 'Good suit'],
    motives: ['is behind on the ship\'s payments', 'is always looking for a better deal', 'has a cargo that must arrive on time', 'is quietly smuggling', 'wants to open a new trade route'],
  },
  scout: {
    name: 'Scout', group: 'Spacers', blurb: 'Explorer and courier who flies alone',
    prime: ['INT', 'END', 'DEX'], core: ['smallCraft', 'survival', 'sensors'],
    pool: ['astro', 'mechanic', 'vacc', 'recon', 'navigation', 'grav', 'comms', 'medic', 'science', 'slug', 'athEnd', 'stealth'],
    weapons: [['Autopistol'], ['Autopistol', 'Blade'], ['Hunting rifle', 'Autopistol']], armour: ['none', 'mesh', 'vacc', 'hostile'],
    ranks: ['Courier', 'Surveyor', 'Senior scout', 'Pathfinder'],
    kit: ['Survey drones', 'Specimen jars', 'Sample analyser', 'Battered courier boat\'s log', 'Survival kit'],
    motives: ['would rather be anywhere but civilisation', 'found something out there and won\'t say what', 'is carrying a sealed message', 'is mapping a route nobody believes exists', 'misses the old days of the service'],
  },
  engineer: {
    name: 'Engineer', group: 'Spacers', blurb: 'Keeps the drives, power plant and life support going',
    prime: ['EDU', 'INT', 'END'], core: ['mechanic', 'mdrive', 'jdrive'],
    pool: ['power', 'life', 'computers', 'vacc', 'remote', 'sensors', 'bludgeon', 'explosives', 'carouse', 'admin'],
    weapons: [['Hydro-spanner'], ['Hydro-spanner', 'Body pistol'], ['Hydro-spanner', 'Snub pistol']], armour: ['none', 'jack', 'vacc', 'vacc'],
    ranks: ['Engine-room hand', 'Engineer', 'Chief engineer', 'Drive specialist'],
    kit: ['Toolkit', 'Spare fuses', 'Diagnostics probe', 'Oil-stained overalls', 'A drive part nobody else has'],
    motives: ['talks to the ship more than the crew', 'is fed up with captains who ignore maintenance', 'is building something in their spare time', 'is wanted for a reactor accident', 'wants a berth on a better ship'],
  },
  enforcer: {
    name: 'Enforcer', group: 'Law and order', blurb: 'Police officer, customs agent or security guard',
    prime: ['END', 'INT', 'DEX'], core: ['slug', 'investigate', 'bludgeon'],
    pool: ['streetwise', 'recon', 'admin', 'advocate', 'wheel', 'grav', 'comms', 'unarmed', 'persuade', 'energy', 'medic'],
    weapons: [['Stun baton', 'Snub pistol'], ['Stun baton', 'Autopistol'], ['Shotgun', 'Autopistol'], ['Laser carbine', 'Stun baton']], armour: ['mesh', 'flak', 'flak', 'cloth'],
    ranks: ['Patrol officer', 'Sergeant', 'Inspector', 'Commissioner'],
    kit: ['Badge', 'Binders', 'Evidence bags', 'Comm to headquarters', 'A notebook of grudges'],
    motives: ['plays it by the book', 'takes bribes, quietly', 'is chasing a case nobody else cares about', 'is close to retirement and wants no trouble', 'is protecting a family member'],
  },
  spy: {
    name: 'Agent', group: 'Law and order', blurb: 'Spy, corporate agent or intelligence operative',
    prime: ['INT', 'DEX', 'SOC'], core: ['deception', 'stealth', 'investigate'],
    pool: ['computers', 'comms', 'streetwise', 'slug', 'blade', 'persuade', 'language', 'recon', 'carouse', 'diplomat', 'remote', 'explosives'],
    weapons: [['Body pistol'], ['Snub pistol', 'Dagger'], ['Snub pistol', 'Monoblade'], ['Accurised rifle', 'Monoblade']], armour: ['none', 'mesh', 'cloth', 'cloth'],
    ranks: ['Asset', 'Field agent', 'Senior operative', 'Spymaster'],
    kit: ['Three sets of papers', 'Bug detector', 'Lock-breaker', 'Dead-drop wafer', 'Disguise kit'],
    motives: ['is under deep cover and can\'t break it', 'is selling secrets to both sides', 'is being hunted by their own agency', 'is recruiting the crew without them knowing', 'wants to defect'],
  },
  criminal: {
    name: 'Criminal', group: 'Underworld', blurb: 'Thief, smuggler, fixer or gang muscle',
    prime: ['DEX', 'INT'], low: ['SOC'], core: ['streetwise', 'deception', 'stealth'],
    pool: ['slug', 'blade', 'unarmed', 'bludgeon', 'gambler', 'persuade', 'computers', 'broker', 'wheel', 'carouse', 'recon', 'athDex'],
    weapons: [['Cosh'], ['Dagger', 'Body pistol'], ['Blade', 'Autopistol'], ['Shotgun', 'Monoblade']], armour: ['none', 'jack', 'mesh', 'cloth'],
    ranks: ['Street rat', 'Fixer', 'Lieutenant', 'Crime boss'],
    kit: ['Lock picks', 'Fake ID', 'Burner comm', 'A stash of stolen goods', 'Brass knuckles'],
    motives: ['owes the boss more than they can pay', 'wants to go straight', 'is planning one big job', 'protects their neighbourhood their own way', 'sells anyone out for the right price'],
  },
  noble: {
    name: 'Noble', group: 'Society', blurb: 'Aristocrat, courtier or wealthy patron',
    prime: ['EDU', 'INT'], soc: [10, 14], core: ['diplomat', 'leadership', 'carouse'],
    pool: ['admin', 'advocate', 'persuade', 'blade', 'perform', 'instrument', 'language', 'grav', 'gambler', 'deception', 'broker'],
    weapons: [['Rapier'], ['Rapier', 'Body pistol'], ['Rapier', 'Laser pistol']], armour: ['none', 'mesh', 'cloth', 'cloth'],
    ranks: ['Knight', 'Baronet', 'Baron', 'Count'],
    kit: ['Signet ring', 'Personal staff', 'Box at the opera', 'Family crest on everything', 'Bodyguard on call'],
    motives: ['wants to restore the family\'s fortune', 'is bored and looking for excitement', 'is caught in a feud with a rival house', 'genuinely cares for the common folk', 'is hiding an illegitimate heir'],
  },
  scientist: {
    name: 'Scientist', group: 'Society', blurb: 'Researcher, academic or corporate boffin',
    prime: ['EDU', 'INT'], low: ['STR'], core: ['science', 'computers', 'investigate'],
    pool: ['sensors', 'medic', 'admin', 'language', 'remote', 'survival', 'write', 'animals', 'persuade', 'comms'],
    weapons: [['Unarmed'], ['Stunner'], ['Stunner']], armour: ['none', 'none', 'mesh', 'hostile'],
    ranks: ['Lab assistant', 'Researcher', 'Professor', 'Leading authority'],
    kit: ['Sample cases', 'Portable lab', 'Grant paperwork', 'A prototype that mostly works', 'Thick spectacles'],
    motives: ['must publish before a rival does', 'has discovered something dangerous', 'is funded by people they don\'t trust', 'needs a ride to a quarantined world', 'is oblivious to danger'],
  },
  medic: {
    name: 'Medic', group: 'Society', blurb: 'Ship\'s doctor, field medic or clinic physician',
    prime: ['EDU', 'INT', 'DEX'], core: ['medic', 'science', 'investigate'],
    pool: ['computers', 'admin', 'persuade', 'steward', 'vacc', 'sensors', 'streetwise', 'diplomat', 'language'],
    weapons: [['Unarmed'], ['Stunner'], ['Stunner', 'Body pistol']], armour: ['none', 'none', 'mesh', 'mesh'],
    ranks: ['Orderly', 'Doctor', 'Surgeon', 'Chief physician'],
    kit: ['Medkit', 'Drug case', 'Diagnostic scanner', 'Field surgery tools', 'A list of patients who owe them'],
    motives: ['treats anyone, no questions asked', 'lost their licence and works off the books', 'is studying a new disease', 'wants to get off this rock', 'keeps a terrible secret about a patient'],
  },
  drifter: {
    name: 'Drifter', group: 'Underworld', blurb: 'Wanderer, hitch-hiker or barbarian off a backwater world',
    prime: ['END', 'STR'], low: ['SOC', 'EDU'], core: ['survival', 'streetwise', 'unarmed'],
    pool: ['mechanic', 'recon', 'athDex', 'athStr', 'blade', 'archaic', 'slug', 'animals', 'stealth', 'carouse', 'gambler', 'wheel'],
    weapons: [['Unarmed'], ['Blade'], ['Shotgun', 'Blade'], ['Revolver', 'Blade']], armour: ['none', 'jack', 'jack', 'mesh'],
    ranks: ['Wanderer', 'Hitch-hiker', 'Old hand', 'Living legend'],
    kit: ['A sack of everything they own', 'Second-hand vacc suit', 'Odd souvenirs from a dozen worlds', 'A musical instrument', 'A map nobody can read'],
    motives: ['is looking for a lost family member', 'just needs a lift off-world', 'knows a secret way into somewhere', 'is running from a past life', 'has nowhere better to be'],
  },
  entertainer: {
    name: 'Entertainer', group: 'Society', blurb: 'Performer, journalist or celebrity',
    prime: ['SOC', 'DEX', 'INT'], core: ['perform', 'persuade', 'carouse'],
    pool: ['instrument', 'write', 'deception', 'streetwise', 'diplomat', 'stealth', 'athDex', 'steward', 'language', 'comms', 'gambler'],
    weapons: [['Unarmed'], ['Body pistol'], ['Body pistol', 'Dagger']], armour: ['none', 'none', 'mesh', 'mesh'],
    ranks: ['Busker', 'Performer', 'Star', 'Celebrity'],
    kit: ['Costumes', 'Recording drone', 'A crowd of fans', 'Press credentials', 'A rival who\'s always one step behind'],
    motives: ['will do anything for a story', 'is touring and needs passage', 'has a stalker', 'is secretly broke', 'is a front for something else'],
  },
  official: {
    name: 'Official', group: 'Society', blurb: 'Bureaucrat, port official or diplomat',
    prime: ['EDU', 'INT', 'SOC'], core: ['admin', 'advocate', 'persuade'],
    pool: ['diplomat', 'streetwise', 'computers', 'leadership', 'broker', 'language', 'investigate', 'deception', 'carouse'],
    weapons: [['Unarmed'], ['Stunner'], ['Body pistol']], armour: ['none', 'none', 'none', 'mesh'],
    ranks: ['Clerk', 'Officer', 'Director', 'Minister'],
    kit: ['Official seal', 'A mountain of forms', 'Comm to the governor', 'Pass for restricted areas', 'A queue of people waiting'],
    motives: ['can make life very slow', 'is open to "processing fees"', 'is honest and overworked', 'is covering up a scandal', 'wants a transfer to somewhere better'],
  },
};
export const CAREER_IDS = Object.keys(CAREERS);
/** Careers by group, for the picker. */
export const careerGroups = () => {
  const out = new Map();
  for (const id of CAREER_IDS) { const g = CAREERS[id].group; if (!out.has(g)) out.set(g, []); out.get(g).push(id); }
  return [...out];
};

const QUIRKS = ['never stops talking', 'chews on a stim stick', 'polite to a fault', 'has a cybernetic eye that whirs', 'collects small trinkets', 'scarred across one cheek',
  'speaks with a thick backwater accent', 'laughs at the wrong moments', 'never sits with their back to a door', 'immaculately dressed', 'missing two fingers', 'hums old spacer songs',
  'superstitious about jump space', 'keeps a small pet in a pocket', 'quotes proverbs nobody has heard of', 'fidgets with a coin', 'very tall and stooping', 'distrusts machines',
  'drinks far too much caffeine', 'always smells faintly of engine oil'];
const ATTITUDES = ['wary', 'friendly', 'curious', 'impatient', 'suspicious', 'helpful', 'bored', 'nervous', 'proud', 'cheerful'];

// Our own names (not from any book or setting).
const FIRST = ['Ada', 'Bastien', 'Calla', 'Darius', 'Edda', 'Felix', 'Greta', 'Hakon', 'Ilse', 'Jareth', 'Kezia', 'Leander', 'Mira', 'Nikolai', 'Odile', 'Pax', 'Quinn', 'Ravi',
  'Selene', 'Teodor', 'Una', 'Viktor', 'Wilhelmina', 'Xan', 'Yara', 'Zoltan', 'Amara', 'Cyrus', 'Dalia', 'Emeric', 'Isha', 'Kasimir', 'Liesel', 'Mateo', 'Nell', 'Oren', 'Priya', 'Sander', 'Talin', 'Vesper'];
const LAST = ['Adler', 'Bianchi', 'Corvin', 'Dorn', 'Eklund', 'Farrow', 'Gallo', 'Hesse', 'Ivanova', 'Juhl', 'Kader', 'Lowe', 'Mensah', 'Nakai', 'Oyelaran', 'Pires', 'Quist', 'Rask',
  'Sabri', 'Toller', 'Uddin', 'Vance', 'Wolde', 'Yilmaz', 'Zeller', 'Arcand', 'Breuer', 'Calloway', 'Drost', 'Halloran', 'Kestrel', 'Marsh', 'Okoro', 'Strand', 'Varga'];
const NICKNAMES = ['Knuckles', 'Ghost', 'Lucky', 'Patch', 'Red', 'Tinker', 'Hatchet', 'Smiler', 'Slick', 'Doc', 'Whisper', 'Torque', 'Six', 'Rust', 'Viper'];

const pick = (rnd, list) => list[rnd(list.length) - 1];
const twoD = (rnd) => rnd(6) + rnd(6);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ehex = (v) => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[clamp(v, 0, 33)];
/** A random career id. */
export const randomCareer = (rnd) => pick(rnd, CAREER_IDS);
/** A random experience, weighted towards regular NPCs. */
export const randomExperience = (rnd) => pick(rnd, ['green', 'green', 'regular', 'regular', 'regular', 'veteran', 'veteran', 'elite']);
/** 'mixed' (a crowd or a crew): anything but elite, which is kept for the leaders encounters name. */
const mixedExperience = (rnd) => pick(rnd, ['green', 'green', 'regular', 'regular', 'regular', 'veteran']);
export const npcName = (rnd, career) => {
  const name = `${pick(rnd, FIRST)} ${pick(rnd, LAST)}`;
  return (career === 'pirate' || career === 'criminal') && rnd(3) === 1 ? `${name.split(' ')[0]} "${pick(rnd, NICKNAMES)}" ${name.split(' ')[1]}` : name;
};
export const uppOf = (chars) => CHARS.map((c) => ehex(+chars[c]?.max || 0)).join('');

/** Characteristics: six 2d6 rolls, the best going to the career's prime ones, the worst to its low ones. */
function rollChars(rnd, c, exp) {
  const rolls = CHARS.map(() => twoD(rnd)).sort((a, b) => b - a);
  const out = {};
  for (const k of c.prime || []) out[k] = rolls.shift();
  for (const k of [...(c.low || [])].reverse()) if (!(k in out)) out[k] = rolls.pop();
  const rest = CHARS.filter((k) => !(k in out));
  for (const k of rest) out[k] = rolls.splice(rnd(rolls.length) - 1, 1)[0];
  // seasoned NPCs have trained up a little
  if (exp.rank >= 2) out[c.prime[0]] = clamp(out[c.prime[0]] + 1, 2, 15);
  if (exp.rank >= 3 && c.prime[1]) out[c.prime[1]] = clamp(out[c.prime[1]] + 1, 2, 15);
  if (c.soc) out.SOC = clamp(c.soc[0] + rnd(c.soc[1] - c.soc[0] + 1) - 1 + exp.rank, c.soc[0], c.soc[1]); // nobles: by birth, higher with rank
  return out;
}

/** Skills: the core ones at 1 (green: the first at 1, others at 0), then the rest of the points spread with core skills favoured. */
function rollSkills(rnd, c, exp) {
  const lv = new Map();
  c.core.forEach((k, i) => lv.set(k, exp.rank === 0 && i > 0 ? 0 : 1));
  let points = exp.points - [...lv.values()].reduce((a, b) => a + b, 0);
  const keys = [...c.core, ...c.pool];
  for (let guard = 0; points > 0 && guard < 500; guard++) {
    const open = keys.filter((k) => (lv.get(k) ?? -1) < exp.cap);
    if (!open.length) break;
    const bag = open.flatMap((k) => Array(c.core.includes(k) ? 4 : 1).fill(k));
    const k = pick(rnd, bag);
    lv.set(k, (lv.get(k) ?? 0) + 1);
    points--;
  }
  // a couple of things picked up along the way, at level 0
  for (let i = 0; i < 2; i++) { const k = pick(rnd, c.pool); if (!lv.has(k)) lv.set(k, 0); }
  const skills = [...lv].map(([k, level]) => ({ name: SK[k].name, level, char: SK[k].char }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  if (exp.rank >= 3 && rnd(3) === 1) skills.push({ name: 'Jack-of-all-Trades', level: 1, char: 'EDU' });
  return skills;
}

/**
 * Make one NPC. career: an id from CAREERS (or 'random'); experience: an id from EXPERIENCE, 'random', or 'mixed'
 * (anything but elite: for the rank and file of a crowd).
 */
export function generateNpc({ career = 'random', experience = 'random', rnd, name } = {}) {
  if (typeof rnd !== 'function') throw new Error('generateNpc needs a dice function');
  const cid = CAREERS[career] ? career : randomCareer(rnd);
  const eid = EXPERIENCE[experience] ? experience : experience === 'mixed' ? mixedExperience(rnd) : randomExperience(rnd);
  const c = CAREERS[cid], exp = EXPERIENCE[eid];
  const vals = rollChars(rnd, c, exp);
  const terms = exp.terms[0] + rnd(exp.terms[1] - exp.terms[0] + 1) - 1;
  const rank = c.ranks[exp.rank];
  const who = name || npcName(rnd, cid);
  const loadout = c.weapons[Math.min(c.weapons.length - 1, exp.rank)];
  const [armour, protection] = ARMOUR[c.armour[Math.min(c.armour.length - 1, exp.rank)]];
  const motive = pick(rnd, c.motives), quirk = pick(rnd, QUIRKS), attitude = pick(rnd, ATTITUDES);
  const kit = [pick(rnd, c.kit), pick(rnd, c.kit)].filter((x, i, a) => a.indexOf(x) === i);
  const data = {
    name: who, portrait: null, species: 'Human', age: 18 + terms * 4 + rnd(3) - 1,
    career: `${c.name}: ${rank} (${terms} term${terms > 1 ? 's' : ''})`,
    chars: Object.fromEntries(CHARS.map((k) => [k, { max: vals[k], cur: vals[k] }])),
    psi: { max: 0, cur: 0 },
    skills: rollSkills(rnd, c, exp),
    weapons: loadout.map((w) => ({ name: w, damage: WEAPONS[w][0], skill: WEAPONS[w][1] })),
    armour, protection,
    credits: `Cr${(rnd(6) + rnd(6)) * 100 * terms}`,
    equipment: ['Commdot', ...kit].join(', '),
    notes: `Motive: ${who.split(' ')[0]} ${motive}.\nQuirk: ${quirk}.\nFirst impression: ${attitude}.`,
  };
  return {
    name: who, group: `Generated/${c.name}`, system: 'traveller', career: cid, experience: eid,
    about: `${rank} (${exp.name.toLowerCase()} ${c.name.toLowerCase()}); ${motive}.`,
    upp: uppOf(data.chars), data,
  };
}

/** Make several of one kind (an encounter's crew): names are their own, nothing else in common. */
export function generateNpcs(count, opts) {
  return Array.from({ length: clamp(Math.floor(count) || 1, 1, 20) }, () => generateNpc(opts));
}
