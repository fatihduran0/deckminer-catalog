import type { PublishedCatalog } from './catalog-file.ts';
import type { Catalog, CatalogAlias, CatalogVersion } from './model.ts';

/** More than this share of printings or cards changing ID at once is a provider fault, not a correction. */
const MOST_CHANGED = 0.02;

/**
 * Phones store the IDs of every catalog ever published, so an ID may never just disappear.
 * - A printing the provider lists under a new ID gets an alias from the old one.
 * - A printing the provider dropped stays, marked as retired, with its card and set.
 * - A card whose printings now belong to another card gets an alias to that card.
 */
export function keepIds(next: Catalog, previous: PublishedCatalog): { catalog: Catalog; problems: string[] } {
  const versions = new Map(next.versions.map((version) => [version.id, version]));
  const cards = new Map(next.cards.map((card) => [card.id, card]));
  const sets = new Map(next.sets.map((set) => [set.id, set]));
  const oldCards = new Map(previous.cards.map((card) => [card.id, card]));
  const oldSets = new Map(previous.sets.map((set) => [set.id, set]));
  const aliases = new Map<string, string>();

  // The same number in the same set and language is the same printing under a new ID. Yu-Gi-Oh! prints one
  // number in several rarities, so the rarity decides first; it may differ when only one candidate is left.
  // The set counts by its code, because a set whose name is corrected can get a new ID as well.
  const codes = new Map([...previous.sets, ...next.sets].map(({ id, code }) => [id, code]));
  const place = ({ setId, collectorNumber, language }: CatalogVersion) => JSON.stringify([codes.get(setId), collectorNumber, language]);
  const exactPlace = (version: CatalogVersion) => place(version) + version.rarity;
  const oldIds = new Set(previous.versions.map(({ id }) => id));
  const added = new Map<string, CatalogVersion | null>();
  for (const version of next.versions) {
    if (oldIds.has(version.id)) continue;
    for (const key of [place(version), exactPlace(version)]) added.set(key, added.has(key) ? null : version);
  }

  let changed = 0;
  const dropped: CatalogVersion[] = [];
  const cardNow = new Map<string, string>();
  for (const old of previous.versions) {
    let now = versions.get(old.id);
    if (!now) {
      now = added.get(exactPlace(old)) ?? added.get(place(old)) ?? undefined;
      if (now) aliases.set(old.id, now.id);
      else dropped.push(old);
      if (!old.retired) changed += 1;
    }
    if (now && !cardNow.has(old.cardId)) cardNow.set(old.cardId, now.cardId);
  }

  let movedCards = 0;
  for (const old of previous.cards) {
    const now = cardNow.get(old.id);
    if (cards.has(old.id) || !now) continue;
    aliases.set(old.id, now);
    movedCards += 1;
  }

  for (const old of dropped) {
    const cardId = cards.has(old.cardId) ? old.cardId : aliases.get(old.cardId) ?? old.cardId;
    if (!cards.has(cardId)) cards.set(cardId, oldCards.get(cardId)!);
    if (!sets.has(old.setId)) sets.set(old.setId, oldSets.get(old.setId)!);
    versions.set(old.id, { ...old, cardId, retired: true });
  }

  // An alias written earlier follows its target when that target has moved again.
  for (const { oldId, id } of previous.aliases) {
    if (!versions.has(oldId) && !cards.has(oldId)) aliases.set(oldId, aliases.get(id) ?? id);
  }

  const problems: string[] = [];
  const tooMany = (count: number, of: number) => count > Math.max(5, of * MOST_CHANGED);
  if (tooMany(changed, previous.versions.length)) problems.push(`${changed} printings lost their ID since the last catalog`);
  if (tooMany(movedCards, previous.cards.length)) problems.push(`${movedCards} cards lost their ID since the last catalog`);
  for (const [oldId, id] of aliases) {
    if (!versions.has(id) && !cards.has(id)) problems.push(`the alias of ${oldId} points nowhere`);
  }

  return {
    catalog: {
      ...next,
      versions: [...versions.values()],
      cards: [...cards.values()],
      sets: [...sets.values()],
      aliases: [...aliases].map(([oldId, id]): CatalogAlias => ({ oldId, id })),
    },
    problems,
  };
}
