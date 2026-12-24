import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

import { fetchJson, fetchPatiently } from './fetch-json.ts';
import { deckminerId, type Kind } from './ids.ts';
import { magicFacts, type MagicRules } from './magic-facts.ts';
import { joinLegality, type Catalog, type CatalogCard, type CatalogVersion, type SetCategory } from './model.ts';

const GAME = 'g_mtg';
const PROVIDER = 'scryfall';
const idFor = (kind: Kind, externalId: string) => deckminerId(kind, GAME, PROVIDER, externalId);

interface ScryfallFace {
  name: string;
  oracle_text?: string;
  power?: string;
  oracle_id?: string;
  type_line?: string;
  colors?: string[];
}

interface ScryfallCard extends ScryfallFace, MagicRules {
  id: string;
  lang: string;
  layout: string;
  games: string[];
  set_id: string;
  collector_number: string;
  rarity: string;
  finishes: string[];
  released_at: string;
  card_faces?: (ScryfallFace & Pick<MagicRules, 'cmc'>)[];
}

interface ScryfallSet {
  id: string;
  code: string;
  name: string;
  set_type: string;
  released_at?: string;
}

const SET_CATEGORIES: Record<string, SetCategory> = {
  core: 'core',
  expansion: 'expansion',
  promo: 'promo',
  starter: 'starter',
  memorabilia: 'commemorative',
  token: 'other',
  minigame: 'other',
};

/** Reads one line of the bulk file. Null for lines without a card and for cards nobody can own on paper. */
export function readScryfallLine(line: string): ScryfallCard | null {
  const text = line.trim().replace(/,$/, '');
  if (!text.startsWith('{')) return null;
  const card = JSON.parse(text) as ScryfallCard;
  // Art series cards are pictures without a game card behind them.
  return card.games.includes('paper') && card.layout !== 'art_series' ? card : null;
}

function cardOf(printing: ScryfallCard): CatalogCard | null {
  // A reversible card prints the same card on both sides, and only the sides say which card it is.
  const face = printing.oracle_id ? printing : printing.card_faces?.[0];
  if (!face?.oracle_id) return null;
  const colors = face.colors ?? printing.card_faces?.flatMap((side) => side.colors ?? []) ?? [];
  return {
    id: idFor('card', face.oracle_id),
    sourceId: face.oracle_id,
    name: face.name,
    category: face.type_line ?? printing.card_faces?.[0]?.type_line ?? '',
    colors: [...new Set(colors)],
    // The sides of a reversible card are whole cards; only one of them counts.
    facts: magicFacts(printing.oracle_id ? printing : { ...printing, ...face, card_faces: undefined }),
  };
}

export function buildScryfallCatalog(printings: Iterable<ScryfallCard>, sets: readonly ScryfallSet[], sourceUpdatedAt: string): Catalog {
  const cards = new Map<string, CatalogCard>();
  const versions: CatalogVersion[] = [];
  const usedSets = new Set<string>();

  for (const printing of printings) {
    const card = cardOf(printing);
    if (!card) throw new Error(`printing ${printing.id} (${printing.name}) names no card`);
    const known = cards.get(card.id);
    if (!known) cards.set(card.id, card);
    // Gold-bordered and oversized printings are legal nowhere; the card is, if one printing is.
    else known.facts = joinLegality(known.facts!, card.facts!);
    usedSets.add(printing.set_id);
    versions.push({
      id: idFor('version', printing.id),
      sourceId: printing.id,
      cardId: card.id,
      setId: idFor('set', printing.set_id),
      collectorNumber: printing.collector_number,
      rarity: printing.rarity,
      language: printing.lang,
      finishes: printing.finishes,
      releasedAt: printing.released_at,
    });
  }

  return {
    gameId: GAME,
    provider: PROVIDER,
    sourceUpdatedAt,
    aliases: [],
    cards: [...cards.values()],
    versions,
    sets: sets.filter((set) => usedSets.has(set.id)).map((set) => ({
      id: idFor('set', set.id),
      sourceId: set.id,
      name: set.name,
      code: set.code.toUpperCase(),
      category: SET_CATEGORIES[set.set_type] ?? 'supplemental',
      releasedAt: set.released_at ?? '',
    })),
  };
}

/** The link and date of the bulk file, tolerating renamed fields; null when no link is found. */
export function bulkEntry(entry: Record<string, unknown>): { download_uri: string; updated_at: string } | null {
  const link = Object.entries(entry).find(
    ([key, value]) => key.includes('download') && typeof value === 'string' && value.startsWith('https://'),
  )?.[1] as string | undefined;
  if (!link) return null;
  const updated = [entry.updated_at, entry.updated, entry.created_at].find((value) => typeof value === 'string');
  return { download_uri: link, updated_at: typeof updated === 'string' ? updated : new Date().toISOString() };
}

export async function downloadScryfallCatalog(): Promise<Catalog> {
  const list = (await fetchJson('https://api.scryfall.com/bulk-data')) as { data: Record<string, unknown>[] };
  const entry = list.data.find((item) => item.type === 'default_cards');
  const bulk = entry && bulkEntry(entry);
  if (!bulk) throw new Error('default_cards is not in the bulk-data list');
  const sets = (await fetchJson('https://api.scryfall.com/sets')) as { data: ScryfallSet[] };

  const download = await fetchPatiently(bulk.download_uri);
  const body = Readable.fromWeb(download.body as never);
  const gzipped = bulk.download_uri.endsWith('.gz') || (download.headers.get('content-type') ?? '').includes('gzip');
  const printings: ScryfallCard[] = [];
  for await (const line of createInterface({ input: gzipped ? body.pipe(createGunzip()) : body, crlfDelay: Infinity })) {
    const card = readScryfallLine(line);
    if (card) printings.push(card);
  }
  return buildScryfallCatalog(printings, sets.data, bulk.updated_at);
}
