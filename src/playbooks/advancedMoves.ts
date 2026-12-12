/**
 * Advanced Moves from FotF 2e class playbooks (faithful to PDF text).
 * Chosen when leveling to an odd level (3, 5, 7, 9, …).
 */

export type PlaybookClass = "Fighter" | "Thief" | "Cleric" | "Magic-User";

export type AbilityScoreKey =
  | "strength"
  | "constitution"
  | "dexterity"
  | "intelligence"
  | "wisdom"
  | "charisma"
  | "luck";

export type MarkableAbility = Exclude<AbilityScoreKey, "luck">;

export type MovePrerequisite = {
  /** Minimum ability modifier required (e.g. DEX +1 → dexterity: 1). */
  minMod?: Partial<Record<AbilityScoreKey, number>>;
  /** Minimum character level. */
  minLevel?: number;
  /** Allowed alignments (case-insensitive substring match). Empty = any. */
  alignments?: string[];
};

export type AdvancedMove = {
  id: string;
  name: string;
  class: PlaybookClass;
  text: string;
  prerequisite?: MovePrerequisite;
};

function move(
  id: string,
  name: string,
  cls: PlaybookClass,
  text: string,
  prerequisite?: MovePrerequisite,
): AdvancedMove {
  return { id, name, class: cls, text, prerequisite };
}

/** Fighter Advanced Moves — FotF2e_playbook_fighter.pdf */
export const FIGHTER_ADVANCED_MOVES: AdvancedMove[] = [
  move(
    "deflect_blows",
    "Deflect Blows",
    "Fighter",
    "When you wield a favored or mastered melee weapon and roll a 7-9 to Fight, instead of dealing your damage you may spend 1 mettle to subtract your damage roll from your foe’s. You suffer any remaining damage, and your foe suffers no damage.",
  ),
  move(
    "intimidate",
    "Intimidate",
    "Fighter",
    "When you Negotiate using threat of violence, roll +STR instead of +CHA.",
  ),
  move(
    "master_weapon",
    "Master Weapon",
    "Fighter",
    "When you take this move, choose one of your favored weapons to master and circle it. When you make any move with your mastered weapon, before you roll you may spend 2 mettle to take +2 to that roll.",
  ),
  move(
    "myrmidon",
    "Myrmidon",
    "Fighter",
    "When you follow someone else’s orders to commit violence, you may burn 1 Wisdom to take +1 ongoing while acting on those orders.",
  ),
  move(
    "scoundrel",
    "Scoundrel",
    "Fighter",
    "If you have committed a duplicitous act knowing that it would harm an innocent person, you may begin multiclassing as a Thief, and add Thief Moves to this playbook.",
    {
      minMod: { dexterity: 1 },
      minLevel: 5,
      alignments: ["Neutral", "Chaotic", "Evil"],
    },
  ),
  move(
    "second_skin",
    "Second Skin",
    "Fighter",
    "When you wear armor, you have +1 armor and ignore the armor’s awkward tag (if any).",
  ),
  move(
    "shieldbearer",
    "Shieldbearer",
    "Fighter",
    "When you use a shield to block damage, you may spend 1 mettle to make your shield worth 1d6 armor for this attack. If damage from this attack exceeds your total armor, you take that excess damage and your shield is destroyed.",
  ),
  move(
    "shout_orders",
    "Shout Orders",
    "Fighter",
    "When you bark commands in the heat of battle, roll +CHA: on a 10+, all allies take +1 ongoing to act on those orders until the battle is over or you give new orders, whichever comes first; on a 7-9, all allies who obey take +1 forward.",
  ),
  move(
    "smash",
    "Smash",
    "Fighter",
    "When you Revel in Battle and strike hard, you may burn 1 Strength to permanently reduce your target’s armor by 1d4, in addition to the usual effect.",
  ),
  move(
    "templar",
    "Templar",
    "Fighter",
    "If you have sworn to devote your life to a specific deity, you may begin multiclassing as a Cleric, and add Cleric Moves to this playbook.",
    {
      minMod: { charisma: 1 },
      minLevel: 5,
      alignments: ["Good", "Lawful", "Evil"],
    },
  ),
  move(
    "tireless",
    "Tireless",
    "Fighter",
    "When you heal Strength or Constitution, you heal twice as much as normal.",
  ),
  move(
    "vengeful_soul",
    "Vengeful Soul",
    "Fighter",
    "When you suffer physical or emotional harm, you may burn 1 Wisdom to take +1 ongoing against the source of that harm until it is destroyed.",
  ),
  move(
    "veteran",
    "Veteran",
    "Fighter",
    "Your maximum mettle is equal to your current level +2.",
  ),
];

/** Thief Advanced Moves — FotF2e_playbook_thief.pdf */
export const THIEF_ADVANCED_MOVES: AdvancedMove[] = [
  move(
    "assassinate",
    "Assassinate",
    "Thief",
    "When you declare a target as your mark, spend 2 cunning. When you Backstab your mark, whatever damage you deal is doubled. You may only have one mark at a time.",
  ),
  move(
    "evade",
    "Evade",
    "Thief",
    "When you roll a 7-9 to Fight, you may forego dealing damage and spend 1 cunning to reduce the damage you suffer by DEX +1 (minimum 1).",
  ),
  move(
    "feint",
    "Feint",
    "Thief",
    "When you roll a 7-9 to Fight, take +1 forward against your foe.",
  ),
  move(
    "fence",
    "Fence",
    "Thief",
    "When you Find a Buyer in a familiar steading, you may spend 1 cunning before rolling to automatically succeed as if you rolled a 10+.",
  ),
  move(
    "lucky_dog",
    "Lucky Dog",
    "Thief",
    "When you Level Up, you heal 1d6 Luck instead of 1.",
  ),
  move(
    "menace_to_society",
    "Menace to Society",
    "Thief",
    "If you have spent 1 month of downtime studying spells, you may begin multiclassing as a Magic-User, and add Magic-User moves to this playbook. Choose your starting spells from those which you have studied.",
    {
      minMod: { intelligence: 1 },
      minLevel: 5,
      alignments: ["Chaotic", "Evil"],
    },
  ),
  move(
    "mercenary",
    "Mercenary",
    "Thief",
    "If you have killed for pay, you may begin multiclassing as a Fighter, and add Fighter moves to this playbook.",
    {
      minMod: { strength: 1 },
      minLevel: 5,
      alignments: ["Neutral", "Chaotic", "Evil"],
    },
  ),
  move(
    "poisoner",
    "Poisoner",
    "Thief",
    "When you have the knowledge and supplies to brew a poison, you may spend 1 day of downtime brewing that poison, and gain 3 uses of that poison.",
  ),
  move(
    "sense_danger",
    "Sense Danger",
    "Thief",
    "When you consider a situation, however briefly, you may spend 1 cunning to force the Judge to tell you if any threat is imminent, and from whence it will come.",
  ),
  move(
    "scale_sheer_surface",
    "Scale Sheer Surface",
    "Thief",
    "When you climb something a person should not be able to climb, you may Make a Saving Throw to do so.",
  ),
  move(
    "sharpshooter",
    "Sharpshooter",
    "Thief",
    "When you deal damage with a missile weapon, deal your damage +DEX and ignore WIS points of your target’s armor (minimum 0).",
  ),
  move(
    "slip_free",
    "Slip Free",
    "Thief",
    "When you take action to release yourself from bonds of any kind, roll +DEX: on a 10+, you’re free, make the most of it; on a 7-9, you’re free, but choose 1: You leave something or someone important behind; You incur some injury or disadvantage (ask the Judge what); Whoever bound you in the first place knows that you’re free.",
  ),
];

/** Cleric Advanced Moves — FotF2e_playbook_cleric.pdf */
export const CLERIC_ADVANCED_MOVES: AdvancedMove[] = [
  move(
    "avatar",
    "Avatar",
    "Cleric",
    "When you are overtaken by the divine spirit in pursuit of a particular goal, roll +WIS: on a 10+, choose 1 from the list below; on a 7-9, choose 2; on a 6-, mark XP, and all 3 apply. While you are driven by divine will, you take +1 ongoing and roll +WIS in place of all other ability modifiers. • When the spirit leaves you, burn 1d6 Strength, 1d6 Constitution, and 1d6 Dexterity • As soon as you have 0 favor, the spirit leaves you and the Judge chooses 1 proof of devotion from the Invoke list • While the spirit is in you, you must adhere to your deity’s agenda at all costs. When you meet your goal or become incapacitated, whichever comes first, the divine spirit leaves you.",
  ),
  move(
    "crusader",
    "Crusader",
    "Cleric",
    "When you have demonstrated your devotion by personally slaying many enemies of your faith, you may begin multiclassing as a Fighter, and add Fighter Moves to this playbook.",
    {
      minMod: { strength: 1 },
      minLevel: 5,
      alignments: ["Good", "Lawful", "Chaotic", "Evil"],
    },
  ),
  move(
    "defender_of_the_faith",
    "Defender of the Faith",
    "Cleric",
    "When you are all that stands between something of great value to your deity and a threat to its existence, take +1 ongoing, for as long as the threat persists. In addition, when you suffer damage from that threat, you may spend favor to ignore some or all of it, at cost of 1 favor per 1 point of damage.",
  ),
  move(
    "inspire",
    "Inspire",
    "Cleric",
    "When you stand fast before a clear threat in the name of your deity, roll +CHA: on a 10+, all allies who bear witness take +1 ongoing in the face of that threat; on a 7-9, they take +1 forward against it.",
  ),
  move(
    "martyr",
    "Martyr",
    "Cleric",
    "When you Bite the Dust in service to your deity, restore your favor to its current maximum, and automatically Inspire all allies who witnessed your fall as if you rolled a 10+. Then, if you die and choose to Rise to the Occasion by becoming a follower who witnessed your death, that follower converts to your faith on the spot and starts with bonus XP equal to your favor.",
  ),
  move(
    "missionary",
    "Missionary",
    "Cleric",
    "When you spend a day spreading the teachings of your faith to the locals, gain 1 favor and take +1 forward to Convert or Recruit.",
  ),
  move(
    "pray_for_guidance",
    "Pray for Guidance",
    "Cleric",
    "When you Pray, on a 7+ you may ask your deity a question, and your deity will answer (by way of the Judge).",
  ),
  move(
    "smite",
    "Smite",
    "Cleric",
    "When you deal damage to an enemy of your faith, you may spend favor before you roll damage to increase the result by +1 for each point of favor spent.",
  ),
];

/** Magic-User Advanced Moves — FotF2e_playbook_magic-user.pdf */
export const MAGIC_USER_ADVANCED_MOVES: AdvancedMove[] = [
  move(
    "antiquarian",
    "Antiquarian",
    "Magic-User",
    "When you spend 1 week of downtime studying an artifact or other item of interest, roll +INT: on a 10+, the Judge will tell you all you need to know about it; on a 7-9, the Judge will tell you something useful about it.",
  ),
  move(
    "enchanter",
    "Enchanter",
    "Magic-User",
    "When you Cast a Spell, the power cost for that spell’s duration is one step lower.",
  ),
  move(
    "formulate_spell",
    "Formulate Spell",
    "Magic-User",
    "When you spend 1 week of downtime studying arcane lore in order to create your own spell, roll +INT: on a 10+, hold 3; on a 7-9, hold 2; on a 6-, hold 1, mark XP, and the Judge makes a move. Spend your hold to complete each of the following steps, in order. If you don’t complete all of the steps in 1 week, you may continue your inquiry at a later time. Spend 1 hold to roll a Spell Name template for the spell. Spend 1 hold to fill in 1 Spell Name part (Form, Adjective etc.) on your rolled template, using words from spells already inscribed in your spellbook. If you fill in a Wizard’s Name, make it your own. You will need to spend more than 1 hold on this step to complete the spell name before moving on to the next step. Spend 1 hold to pay 50sp per Spell Name part (i.e., a spell comprised of [Wizard Name] [Element] [Form] costs 150 silver). Spend 1 hold to inscribe the spell in your spellbook. When you Cast a Spell you formulated yourself, take +1.",
  ),
  move(
    "magician",
    "Magician",
    "Magic-User",
    "When you Cast a Spell, you may burn 1 Dexterity to take +1 to that roll.",
  ),
  move(
    "necromancer",
    "Necromancer",
    "Magic-User",
    "When you Perceive, on a 7+ you sense any spirits of the dead in the vicinity in addition to the usual result, and may ask your questions directly of them. In addition, when you make any move against the dead or undead, take +1.",
  ),
  move(
    "ritualist",
    "Ritualist",
    "Magic-User",
    "When you Cast a Spell after careful and disciplined preparations, take +1 to that roll.",
  ),
  move(
    "scholar",
    "Scholar",
    "Magic-User",
    "When you Establish something you read in a book, take +1 to that roll.",
  ),
  move(
    "sorcerer",
    "Sorcerer",
    "Magic-User",
    "When you Cast a Spell, you may burn 1 Constitution to recombine words from all the spell names in your spellbook to make a new spell on the spot, using any Spell Name Template of your choice. However, you take -1 to cast that spell.",
    { alignments: ["Chaotic", "Evil"] },
  ),
  move(
    "thaumaturge",
    "Thaumaturge",
    "Magic-User",
    "When you Cast a Spell, you may burn ability points of your choice to increase your available power, at a cost of 2 ability points per 1 point of power.",
  ),
  move(
    "wizard",
    "Wizard",
    "Magic-User",
    "When you Study your Spellbook, forget all memorized spells and memorize a number of spells equal to your level +INT instead of your level +1.",
  ),
];

export const ALL_ADVANCED_MOVES: AdvancedMove[] = [
  ...FIGHTER_ADVANCED_MOVES,
  ...THIEF_ADVANCED_MOVES,
  ...CLERIC_ADVANCED_MOVES,
  ...MAGIC_USER_ADVANCED_MOVES,
];

const BY_ID = new Map(ALL_ADVANCED_MOVES.map((m) => [m.id, m]));

export const HIT_DIE_BY_CLASS: Record<PlaybookClass, number> = {
  Fighter: 10,
  Thief: 6,
  Cleric: 8,
  "Magic-User": 4,
};

export function normalizePlaybookClass(name: string): PlaybookClass | null {
  const n = name.trim().toLowerCase();
  if (n.startsWith("magic")) return "Magic-User";
  if (n.startsWith("fight")) return "Fighter";
  if (n.startsWith("thief")) return "Thief";
  if (n.startsWith("cler")) return "Cleric";
  return null;
}

export function advancedMovesForClass(className: string): AdvancedMove[] {
  const key = normalizePlaybookClass(className);
  if (!key) return [];
  return ALL_ADVANCED_MOVES.filter((m) => m.class === key);
}

export function getAdvancedMove(id: string): AdvancedMove | undefined {
  return BY_ID.get(id);
}

export function hitDieForClass(className: string): number {
  const key = normalizePlaybookClass(className);
  return key ? HIT_DIE_BY_CLASS[key] : 8;
}
