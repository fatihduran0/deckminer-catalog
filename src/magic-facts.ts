import type { CardFacts } from './model.ts';

/** What the facts are read from. Scryfall's field names; the text itself never enters a catalog. */
export interface MagicRules {
  cmc?: number;
  color_identity?: string[];
  legalities?: Record<string, string>;
  keywords?: string[];
  type_line?: string;
  oracle_text?: string;
  power?: string;
  card_faces?: { oracle_text?: string; type_line?: string; power?: string }[];
}

const FORMATS = ['standard', 'commander'];
const PAIRING = /^(partner|partner with|friends forever|choose a background|doctor's companion|partner—.*)$/i;
const NUMBER = '(?:two|three|four|five|six|seven|eight|nine|ten|x|that many|\\d+)';
/** "nonartifact creature", "attacking or blocking creature", "artifact, creature, or enchantment": up to five words before the thing. */
const PERMANENT = '(?:[a-z-]+,? ){0,5}?(?:permanent|creature|artifact|enchantment|planeswalker)(?! card| spell)';

/**
 * What a card does, read from fixed patterns in its rules text. A pattern can miss a card or take one too many, so
 * the app calls these counts and never proof. Reminder text does not count.
 */
export function rolesOf(typeLine: string, rulesText: string): string[] {
  const text = rulesText.replace(/\([^)]*\)/g, '').toLowerCase();
  const isLand = /\bland\b/i.test(typeLine.split(' // ')[0]);
  const isSpell = /\b(instant|sorcery)\b/i.test(typeLine.split(' // ')[0]);
  const has = (pattern: string) => new RegExp(pattern).test(text);
  const roles: string[] = [];

  const makesMana = !isSpell && has('\\badds? (?:\\{|one mana|two mana|three mana|x mana|an amount of|that much|an additional)');
  const findsLands = has('search your library for [^.]*\\b(?:land|plains|island|swamp|mountain|forest)\\b[^.]*\\.?[^.]*battlefield');
  const extraLands = has('play (?:an|two|three|any number of) additional lands?') || has('put (?:a|up to \\w+) lands? cards? [^.]*onto the battlefield');
  if (!isLand && (makesMana || findsLands || extraLands || has('creates? [^.]*treasure tokens?'))) roles.push('ramp');

  const drawsMany = has(`(?<!opponent |opponents |each player |target player )\\bdraws? (?:${NUMBER}|cards equal)\\b`);
  const drawsAgain = !isSpell && has('(?:whenever|at the beginning|\\{t\\}|: )[^.]*\\bdraw (?:a|an additional) card');
  if (!isLand && (drawsMany || drawsAgain)) roles.push('draw');

  const wipes = has('(?:destroy|exile) (?:all|each) (?:[a-z-]+,? ){0,3}?(?:permanent|creature|artifact|enchantment|planeswalker)s?(?! cards?\\b)')
    || has('deals? (?:\\w+|\\d+) damage to each (?:other )?creature') || has('(?:all|each) (?:other )?creatures? gets? -')
    || has('return (?:all|each) (?:other )?(?:nonland permanents?|creatures?)\\b(?! cards?\\b)');
  if (wipes) roles.push('wipe');

  const answers = has(`(?:destroy|exile) (?:up to \\w+ )?(?:other |another )?target ${PERMANENT}`)
    || has('target creature (?:an opponent controls |you don\'t control )?gets -')
    || has('deals? (?:\\w+|\\d+) damage (?:divided [^.]*among )?(?:to )?(?:any number of |up to \\w+ )?(?:any |other )?target(?:s)?(?! player| opponent)')
    || has('counter target') || has(`return (?:up to \\w+ )?(?:another )?target ${PERMANENT}[^.]* to (?:its|their) owner's hand`) || has('owner of target \\w+ ?\\w* shuffles')
    || has('target creature you control fights') || has('puts? target (?:nonland permanent|creature) [^.]*library');
  if (answers) roles.push('removal');
  return roles;
}

export function magicFacts(card: MagicRules): CardFacts {
  const faces = card.card_faces ?? [];
  const text = [card.oracle_text ?? '', ...faces.map((face) => face.oracle_text ?? '')].join('\n');
  const typeLine = card.type_line ?? faces[0]?.type_line ?? '';
  const front = typeLine.split(' // ')[0];
  const power = card.power ?? faces[0]?.power;
  const traits = rolesOf(typeLine, text);

  const canLead = /\bLegendary\b/.test(front) && (/\bCreature\b/.test(front) || (/\b(Vehicle|Spacecraft)\b/.test(front) && power !== undefined));
  if (canLead || /can be your commander/i.test(text) || /\bBackground\b/.test(front)) traits.push('commander');
  if ((card.keywords ?? []).some((keyword) => PAIRING.test(keyword)) || /\bBackground\b/.test(front)) traits.push('pair');
  // Rulebreaker commanders let some cards of other colors in; their text decides, so nobody else should.
  if (/\brulebreaker\b/i.test(text)) traits.push('rulebreaker');
  if (/a deck can have (any number of cards|up to \w+ cards) named/i.test(text)) traits.push('many-copies');

  return {
    manaValue: card.cmc ?? null,
    colorIdentity: card.color_identity ?? [],
    legalIn: FORMATS.filter((format) => ['legal', 'restricted'].includes(card.legalities?.[format] ?? '')),
    traits,
    evolvesFrom: '',
  };
}
