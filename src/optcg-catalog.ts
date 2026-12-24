import { fetchJson } from './fetch-json.ts';
import { deckminerId, type Kind } from './ids.ts';
import type { Catalog, CatalogCard, CatalogSet, CatalogVersion, SetCategory } from './model.ts';

const GAME = 'g_onepiece';
const PROVIDER = 'optcgapi';
const API = 'https://optcgapi.com/api';
/** Booster sets and starter decks. Promo cards often have no image ID and DON!! cards no number, so their IDs are not settled yet. */
const LISTS = ['allSetCards', 'allSTCards'];
const idFor = (kind: Kind, externalId: string) => deckminerId(kind, GAME, PROVIDER, externalId);

/** The fields that are read. The answer also holds card text, prices and image links; those are never kept. */
export interface OptcgCard {
  card_name: string;
  card_set_id: string;
  card_image_id: string;
  set_id: string;
  set_name: string;
  rarity: string;
  card_type: string;
  card_color: string;
  sub_types: string | null;
}

const RARITIES: Record<string, string> = {
  L: 'Leader', C: 'Common', UC: 'Uncommon', R: 'Rare', SR: 'Super Rare', SEC: 'Secret Rare', TR: 'Treasure Rare', PR: 'Promo', P: 'Promo',
};
const COLORS = ['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow'];

/** "OP01-077", also from "P-030_r1", which marks a reprint. */
const numberOf = ({ card_set_id }: OptcgCard): string => card_set_id.replace(/_[a-z]\d+$/i, '');
const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const BRACKETS = /\s*[([]([^)\]]*)[)\]]/g;
/** "(077)", "(OP05-082)" and "(OP08)" repeat what the number and the set say. */
const isNumber = (text: string): boolean => /^(\d+|[A-Z]+\d*-\d+|[A-Z]+\d+)$/.test(text.trim());
const bracketsOf = (name: string): string[] => [...name.matchAll(BRACKETS)].map(([, text]) => text.trim()).filter((text) => !isNumber(text));

/** The kind of printing. Anything else in brackets belongs to the name, as in "Mr.3(Galdino)". */
const isLabel = (text: string): boolean => /\b(art|foil|reprint|parallel|manga|signature|stamped|leader|pack|topper|poster|sp|spr|tr|gold|silver|kentaro yabuki)\b/i.test(text);

/** "Buggy" from "Buggy - OP09-051 (Alternate Art)". Rows write "Mr. 1(Daz.Bonez)" and "Mr.1 (Daz.Bonez)" for one name. */
const cleanName = (name: string): string => name
  .replace(BRACKETS, (found, text: string) => (isNumber(text) || isLabel(text) ? '' : ` ${found.trim()}`))
  .replace(/\s+-\s+[A-Z]+\d*-\d+/, '').replace(/^Mr\. /, 'Mr.').replace(/\s+/g, ' ').trim();

/** "alternate-art". A printing without a label is the normal one. */
function kindOf(name: string): string {
  const labels = bracketsOf(name).filter(isLabel).map((text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  return labels.join('-') || 'normal';
}

/**
 * Names one printing. Phones store IDs made from this: never change it. An image ID alone is used for two printings here and
 * there, so the set and the words in brackets belong to it, whatever they mean. Known typing slips of the image ID do not count.
 */
export function printingKey(card: OptcgCard): string {
  const image = card.card_image_id.replace(/\.(jpg|png)$/i, '').toLowerCase().replace(/-([pr]\d+)$/, '_$1');
  return [image, card.set_id, ...bracketsOf(card.card_name).map(letters)].join('|');
}

/** The value most rows agree on. A tie goes to the shorter one, then to the first in the alphabet, so the order of the rows never counts. */
function mostCommon(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(([a, m], [b, n]) => n - m || a.length - b.length || (a < b ? -1 : 1))[0]?.[0] ?? '';
}

/** Some rows drop the apostrophe of a set's name. The spelling that has it is the right one. */
function setNameOf(names: readonly string[]): string {
  const name = mostCommon(names);
  return names.find((other) => /['’]/.test(other) && letters(other) === letters(name)) ?? name;
}

function setCategory(id: string): SetCategory {
  if (id.startsWith('ST')) return 'starter';
  return /^(EB|PRB)/.test(id) ? 'supplemental' : 'expansion';
}

const colorsOf = (written: string): string[] => written.split(/[\s/]+/).filter((color) => COLORS.includes(color));

function group<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}

export function buildOptcgCatalog(rows: readonly OptcgCard[], sourceUpdatedAt: string): Catalog {
  // A card is what its number names. Rows disagree here and there, and one slip must not rename or recolor a card.
  const cards = [...group(rows, numberOf)].map(([number, printings]): CatalogCard => {
    const type = mostCommon(printings.map(({ card_type }) => card_type));
    const kinds = mostCommon(printings.map(({ sub_types }) => (sub_types ?? '').trim()));
    return {
      id: idFor('card', number), sourceId: number, name: mostCommon(printings.map(({ card_name }) => cleanName(card_name))),
      category: kinds ? `${type} — ${kinds}` : type,
      colors: colorsOf(mostCommon(printings.map(({ card_color }) => card_color).filter((written) => colorsOf(written).length > 0))),
    };
  });

  const sets = [...group(rows, ({ set_id }) => set_id)].map(([id, printings]): CatalogSet => ({
    id: idFor('set', id), sourceId: id, name: setNameOf(printings.map(({ set_name }) => set_name.trim())), code: id,
    category: setCategory(id), releasedAt: '',
  }));

  // The source repeats a few rows word for word; those are one printing.
  const versions = [...group(rows, printingKey)].map(([key, [row]]): CatalogVersion => ({
    id: idFor('version', key), sourceId: key, cardId: idFor('card', numberOf(row)), setId: idFor('set', row.set_id),
    collectorNumber: numberOf(row), rarity: RARITIES[row.rarity] ?? '', language: 'en', finishes: [kindOf(row.card_name)], releasedAt: '',
  }));

  return { gameId: GAME, provider: PROVIDER, sourceUpdatedAt, aliases: [], sets, cards, versions };
}

/** Its server does not answer for minutes at a time (24 December 2026), so the tries are one, two and three of these apart. */
const PAUSE_MS = 90_000;

/** Two requests a week to a one-person server. */
export async function downloadOptcgCatalog(): Promise<Catalog> {
  const startedAt = new Date().toISOString();
  const rows: OptcgCard[] = [];
  for (const list of LISTS) rows.push(...((await fetchJson(`${API}/${list}/`, PAUSE_MS)) as OptcgCard[]));
  return buildOptcgCatalog(rows, startedAt);
}
