import type { Catalog, CatalogMinimums } from './model.ts';

const KINDS = ['sets', 'cards', 'versions'] as const;
const SHOWN = 5;

/** Returns the reasons a catalog must not be kept; empty when it passes. */
export function checkCatalog(catalog: Catalog, minimums: CatalogMinimums): string[] {
  const problems: string[] = [];
  const report = (what: string, ids: readonly string[]) => {
    if (ids.length) problems.push(`${ids.length} ${what}: ${ids.slice(0, SHOWN).join(', ')}`);
  };

  for (const kind of KINDS) {
    const rows = catalog[kind];
    if (rows.length < minimums[kind]) problems.push(`only ${rows.length} ${kind} (need ${minimums[kind]})`);
    const seen = new Set<string>();
    report(`${kind} share an ID`, rows.filter(({ id }) => seen.size === seen.add(id).size).map(({ sourceId }) => sourceId));
  }

  for (const [format, least] of Object.entries(minimums.legal ?? {})) {
    const count = catalog.cards.filter(({ facts }) => facts?.legalIn.includes(format)).length;
    if (count < least) problems.push(`only ${count} cards legal in ${format} (need ${least})`);
  }

  const sets = new Set(catalog.sets.map(({ id }) => id));
  const cards = new Set(catalog.cards.map(({ id }) => id));
  const printed = new Set(catalog.versions.map(({ cardId }) => cardId));
  report('versions without their set', catalog.versions.filter(({ setId }) => !sets.has(setId)).map(({ sourceId }) => sourceId));
  report('versions without their card', catalog.versions.filter(({ cardId }) => !cards.has(cardId)).map(({ sourceId }) => sourceId));
  report('versions without a number', catalog.versions.filter(({ collectorNumber }) => !collectorNumber).map(({ sourceId }) => sourceId));
  report('cards without a printing', catalog.cards.filter(({ id }) => !printed.has(id)).map(({ sourceId }) => sourceId));
  report('names missing', [...catalog.sets, ...catalog.cards].filter(({ name }) => !name?.trim()).map(({ sourceId }) => sourceId));
  return problems;
}
