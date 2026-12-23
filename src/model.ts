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
}
