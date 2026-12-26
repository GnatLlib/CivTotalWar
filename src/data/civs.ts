/** What sets a nation apart. The rules read these, so changing one changes the game. */
export interface CivBonus {
  /** Share taken off the production cost of foot regiments: infantry, spears and missiles. */
  footDiscount?: number;
  /** Percent added to the gold of every city. */
  goldPct?: number;
  /** Extra food in every city. */
  food?: number;
  /** Extra morale for every regiment. */
  morale?: number;
  chargeMul?: number;
  /** Range and ammunition apply to everything that shoots, catapults included. */
  rangeMul?: number;
  ammoMul?: number;
  /** Forests cost armies no extra movement. */
  forestMarch?: boolean;
}

export interface CivDef {
  id: string;
  name: string;
  adj: string;
  leader: string;
  color: number;
  accent: number;
  /** One-line summary of `bonus`, for lists. */
  perk: string;
  /** What the nation is like to play. Numbers belong in `bonus`. */
  about: string;
  bonus: CivBonus;
  aggression: number;
  cities: string[];
  generals: string[];
}

export const CIVS: CivDef[] = [
  {
    id: 'rome',
    name: 'Rome',
    adj: 'Roman',
    leader: 'Scipio',
    color: 0xb3352b,
    accent: 0xe9c46a,
    aggression: 1.1,
    perk: 'Foot regiments cost 15% less',
    about:
      'Rome raises more foot soldiers for the same effort. Infantry, spears and archers all come cheaper; cavalry and siege engines do not.',
    bonus: { footDiscount: 0.15 },
    cities: [
      'Roma',
      'Capua',
      'Ravenna',
      'Arretium',
      'Tarentum',
      'Ostia',
      'Mediolanum',
      'Neapolis',
      'Brundisium',
      'Ariminum',
    ],
    generals: ['Marcellus', 'Fabius', 'Aemilius', 'Varro', 'Laelius', 'Regulus', 'Gracchus', 'Sulpicius'],
  },
  {
    id: 'carthage',
    name: 'Carthage',
    adj: 'Carthaginian',
    leader: 'Hanno',
    color: 0x6f3f8f,
    accent: 0xf1e3c0,
    aggression: 0.9,
    perk: '+20% gold in every city',
    about:
      'Carthage is rich. Spend the extra gold on finishing regiments at once, improving the land, or paying for a larger army than your rivals can afford.',
    bonus: { goldPct: 20 },
    cities: [
      'Carthago',
      'Utica',
      'Hippo',
      'Gadir',
      'Lilybaeum',
      'Thapsus',
      'Leptis',
      'Hadrumetum',
      'Panormus',
      'Tharros',
    ],
    generals: ['Hamilcar', 'Mago', 'Hasdrubal', 'Maharbal', 'Bomilcar', 'Gisco', 'Himilco', 'Carthalo'],
  },
  {
    id: 'macedon',
    name: 'Macedon',
    adj: 'Macedonian',
    leader: 'Olympias',
    color: 0xd08a1e,
    accent: 0x2b2b38,
    aggression: 1.25,
    perk: 'All regiments have +8 morale',
    about:
      'Macedonians stand longer before they break, whatever they carry. A line that holds gives your cavalry time to reach the enemy flank.',
    bonus: { morale: 8 },
    cities: [
      'Pella',
      'Aigai',
      'Amphipolis',
      'Dion',
      'Philippi',
      'Edessa',
      'Beroea',
      'Methone',
      'Pydna',
      'Stagira',
    ],
    generals: [
      'Parmenion',
      'Antipater',
      'Craterus',
      'Perdiccas',
      'Cleitus',
      'Coenus',
      'Seleucus',
      'Cassander',
    ],
  },
  {
    id: 'egypt',
    name: 'Egypt',
    adj: 'Egyptian',
    leader: 'Arsinoe',
    color: 0x1f8f86,
    accent: 0xf0d27a,
    aggression: 0.7,
    perk: '+1 food in every city',
    about:
      'Egyptian cities are well fed, so they grow sooner and can work poorer land. More citizens mean more science and more output.',
    bonus: { food: 1 },
    cities: [
      'Memphis',
      'Thebes',
      'Alexandria',
      'Edfu',
      'Abydos',
      'Saqqara',
      'Pelusium',
      'Aswan',
      'Tanis',
      'Naucratis',
    ],
    generals: ['Horemheb', 'Ahmose', 'Imhotep', 'Psamtik', 'Djedhor', 'Nakht', 'Senu', 'Khaemwaset'],
  },
  {
    id: 'gaul',
    name: 'Gaul',
    adj: 'Gallic',
    leader: 'Brennus',
    color: 0x3f7a35,
    accent: 0xefe6cf,
    aggression: 1.15,
    perk: 'Forests do not slow armies; +25% charge',
    about:
      'Gauls pass through woods as if they were open ground and hit hardest in the first seconds of a fight. Cavalry gains most, because its charge is the strongest.',
    bonus: { forestMarch: true, chargeMul: 1.25 },
    cities: [
      'Bibracte',
      'Alesia',
      'Gergovia',
      'Lutetia',
      'Avaricum',
      'Cenabum',
      'Burdigala',
      'Tolosa',
      'Noviodunum',
      'Durocortorum',
    ],
    generals: ['Viridomarus', 'Ambiorix', 'Dumnorix', 'Lucterius', 'Commius', 'Drappes', 'Cotus', 'Sedulius'],
  },
  {
    id: 'persia',
    name: 'Persia',
    adj: 'Persian',
    leader: 'Atossa',
    color: 0x2f5fa8,
    accent: 0xf3c65b,
    aggression: 1,
    perk: 'Missile regiments shoot 15% further and carry 30% more',
    about:
      'Persian archers open fire first and keep shooting for longer. Put a solid line in front of them and let the enemy come.',
    bonus: { rangeMul: 1.15, ammoMul: 1.3 },
    cities: [
      'Pasargadae',
      'Susa',
      'Ecbatana',
      'Persepolis',
      'Arbela',
      'Gordium',
      'Rhagae',
      'Zadracarta',
      'Tarsus',
      'Hecatompylos',
    ],
    generals: [
      'Mardonius',
      'Artabazus',
      'Memnon',
      'Mazaeus',
      'Bessus',
      'Harpagus',
      'Megabyzus',
      'Ariobarzanes',
    ],
  },
];
export const RAIDERS: CivDef = {
  id: 'raiders',
  name: 'Raiders',
  adj: 'Raider',
  leader: 'none',
  color: 0x4a4542,
  accent: 0xb9ab95,
  aggression: 3,
  perk: '',
  about: '',
  bonus: {},
  cities: [],
  generals: ['Gorm', 'Skarde', 'Ulfr', 'Thrax', 'Boz', 'Karsa', 'Vash', 'Dorn'],
};
export const CIV: Record<string, CivDef> = Object.fromEntries([...CIVS, RAIDERS].map((c) => [c.id, c]));
