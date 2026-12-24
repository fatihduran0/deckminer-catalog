import type { GameId } from './ids.ts';

/** What every game's catalog file holds. Adapters turn a provider's records into this and nothing else. */

export type SetCategory = 'core' | 'expansion' | 'supplemental' | 'promo' | 'starter' | 'commemorative' | 'other';

export interface CatalogSet {
  id: string;
  sourceId: string;
  name: string;
  code: string;
  category: SetCategory;
  releasedAt: string;
}

/** A card as a player names it, whichever printing they hold. */
export interface CatalogCard {
  id: string;
  sourceId: string;
  name: string;
  category: string;
  /** Color or type names, in the provider's order. */
  colors: string[];
  /** For checking and describing decks. Missing for a card the provider no longer lists. */
  facts?: CardFacts;
}

/** What deck rules and Deck Insights need to know about a card. Never its text. */
export interface CardFacts {
  /** Magic only. */
  manaValue: number | null;
  colorIdentity: string[];
  /** Formats the card is legal in on the day of the source. */
  legalIn: string[];
  /** Plain words the app knows: `ramp`, `commander`, `basic`, `supporter`. */
  traits: string[];
  /** Pokémon only: the name of the card it evolves from. */
  evolvesFrom: string;
}

/**
 * What several printings say about one card. It is legal where one of them is, and what the record of one printing
 * leaves out can stand in another.
 */
export function joinFacts(a: CardFacts, b: CardFacts): CardFacts {
  const traits = [...new Set([...a.traits, ...b.traits])];
  const isStageKnown = traits.some((trait) => /^(basic|stage-\d)$/.test(trait));
  return {
    ...a,
    legalIn: [...new Set([...a.legalIn, ...b.legalIn])].sort(),
    traits: isStageKnown ? traits.filter((trait) => trait !== 'other-stage') : traits,
    evolvesFrom: a.evolvesFrom || b.evolvesFrom,
  };
}

/** One printing of a card. `sourceId` is also the key the daily price files use. */
export interface CatalogVersion {
  id: string;
  sourceId: string;
  cardId: string;
  setId: string;
  collectorNumber: string;
  rarity: string;
  language: string;
  finishes: string[];
  releasedAt: string;
  /** The provider no longer lists it; it stays because a player may own it. */
  retired?: boolean;
}

/** An ID that an earlier catalog used, and the one that took its place. */
export interface CatalogAlias {
  oldId: string;
  id: string;
}

export interface Catalog {
  gameId: GameId;
  provider: string;
  sourceUpdatedAt: string;
  sets: CatalogSet[];
  cards: CatalogCard[];
  versions: CatalogVersion[];
  aliases: CatalogAlias[];
}

/** The fewest rows a full catalog can have; anything less means the download was cut short. */
export interface CatalogMinimums {
  sets: number;
  cards: number;
  versions: number;
  /** Cards legal in a format. A renamed field at the provider would make every deck illegal. */
  legal?: Record<string, number>;
}
