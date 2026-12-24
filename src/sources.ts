import type { Catalog, CatalogMinimums } from './model.ts';
import { downloadOptcgCatalog } from './optcg-catalog.ts';
import { downloadScryfallCatalog } from './scryfall-catalog.ts';
import { downloadTcgdexCatalog } from './tcgdex-catalog.ts';
import { downloadYgoprodeckCatalog } from './ygoprodeck-catalog.ts';

export interface Source {
  name: string;
  url: string;
  /** Card facts only: names, sets, numbers, types, costs, legality and what kind of card it is. Images, logos and prices are not approved and never enter a catalog. */
  metadataApprovedOn: string;
  minimums: CatalogMinimums;
  download: () => Promise<Catalog>;
}

export const SOURCES = {
  mtg: {
    name: 'Scryfall',
    url: 'https://scryfall.com',
    metadataApprovedOn: '2026-12-23',
    minimums: { sets: 500, cards: 25_000, versions: 80_000, legal: { commander: 25_000, standard: 1_000 } },
    download: downloadScryfallCatalog,
  },
  pokemon: {
    name: 'TCGdex',
    url: 'https://tcgdex.dev',
    metadataApprovedOn: '2026-12-23',
    minimums: { sets: 150, cards: 8_000, versions: 17_000, legal: { standard: 500 } },
    download: downloadTcgdexCatalog,
  },
  yugioh: {
    name: 'YGOPRODeck',
    url: 'https://ygoprodeck.com',
    metadataApprovedOn: '2026-12-23',
    minimums: { sets: 500, cards: 10_000, versions: 30_000 },
    download: downloadYgoprodeckCatalog,
  },
  onepiece: {
    name: 'OPTCG API',
    url: 'https://optcgapi.com',
    metadataApprovedOn: '2026-12-24',
    minimums: { sets: 55, cards: 2_800, versions: 4_400 },
    download: downloadOptcgCatalog,
  },
} as const satisfies Record<string, Source>;

export type Game = keyof typeof SOURCES;
export const GAMES = Object.keys(SOURCES) as Game[];
