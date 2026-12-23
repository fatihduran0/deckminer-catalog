import { fetchJson } from './fetch-json.ts';
import { deckminerId, type Kind } from './ids.ts';
import type { Catalog, CatalogCard, CatalogSet, CatalogVersion, SetCategory } from './model.ts';

const GAME = 'g_yugioh';
const PROVIDER = 'ygoprodeck';
const API = 'https://db.ygoprodeck.com/api/v7';
const idFor = (kind: Kind, externalId: string) => deckminerId(kind, GAME, PROVIDER, externalId);

export interface YgoprodeckCard {
  id: number;
  name: string;
  type: string;
  race?: string;
  attribute?: string;
  card_sets?: { set_name: string; set_code: string; set_rarity: string; set_rarity_code?: string }[];
}

export interface YgoprodeckSet {
  set_name: string;
  set_code: string;
  tcg_date?: string;
}

/** Rush Duel is another game with its own cards; its numbers start with RD/. */
const OTHER_GAME = /^RD\//i;
/** Printed in the number of a card that is not in English: LOB-DE001. Older English cards have E or nothing. */
const LANGUAGES: Record<string, string> = { DE: 'de', FR: 'fr', IT: 'it', PT: 'pt', SP: 'es', JP: 'ja', KR: 'ko' };
const languageOf = (setCode: string): string => LANGUAGES[/-([A-Z]{2})[A-Z]*\d/.exec(setCode)?.[1] ?? ''] ?? 'en';

/** Some records say "New", "3" or "European debut" where the rarity belongs. Those have none. */
function rarityOf(written: string): string {
  const rarity = written.trim().replace(/^PLatinum/, 'Platinum');
  return /rare$|rare \(|^(common|starfoil|short print|super short print|extra secret)$/i.test(rarity) ? rarity : '';
}

/** "Effect Monster — Dragon", "Quick-Play Spell", "Skill Card". */
function categoryOf({ type, race }: YgoprodeckCard): string {
  const kind = /^(Spell|Trap) Card$/.exec(type)?.[1];
  if (kind) return race ? `${race} ${kind}` : kind;
  const name = type.replace('XYZ', 'Xyz');
  return race && /Monster/.test(type) ? `${name} — ${race}` : name;
}

function colorsOf({ type, attribute }: YgoprodeckCard): string[] {
  if (attribute) return [attribute.toUpperCase()];
  return /^Spell/.test(type) ? ['SPELL'] : /^Trap/.test(type) ? ['TRAP'] : [];
}

function setCategory(name: string): SetCategory {
  if (/promo|participation|prize|championship|sneak peek|bonus|sweepstakes|collaboration/i.test(name)) return 'promo';
  return /starter deck|structure deck/i.test(name) ? 'starter' : 'expansion';
}

export function buildYgoprodeckCatalog(cards: readonly YgoprodeckCard[], sets: readonly YgoprodeckSet[], sourceUpdatedAt: string): Catalog {
  const listed = new Map(sets.map((set) => [set.set_name, set]));
  const usedSets = new Map<string, CatalogSet>();
  const versions = new Map<string, CatalogVersion>();
  const printed: CatalogCard[] = [];

  for (const card of cards) {
    const cardId = idFor('card', String(card.id));
    let printings = 0;
    for (const { set_name: setName, set_code: number, set_rarity: written, set_rarity_code: code } of card.card_sets ?? []) {
      if (OTHER_GAME.test(number)) continue;
      const rarity = rarityOf(written);
      const setId = idFor('set', setName);
      const releasedAt = listed.get(setName)?.tcg_date ?? '';
      if (!usedSets.has(setId)) {
        const setCode = (listed.get(setName)?.set_code || number.split('-')[0]).toUpperCase();
        usedSets.set(setId, { id: setId, sourceId: setName, name: setName, code: setCode, category: setCategory(setName), releasedAt });
      }
      // One number can come in several rarities, and an anniversary set repeats the numbers of the first one.
      // The daily price files know the rarity by its code.
      const key = [card.id, number, rarity && (code?.replace(/[()]/g, '') || rarity), setName].join('|');
      const sourceId = (versions.get(key)?.rarity ?? rarity) === rarity ? key : `${key}|${rarity}`;
      printings += 1;
      versions.set(sourceId, {
        id: idFor('version', sourceId), sourceId, cardId, setId, collectorNumber: number, rarity,
        language: languageOf(number), finishes: [], releasedAt,
      });
    }
    // A card without a printing here was only printed in Asia or is not out yet.
    if (printings) printed.push({ id: cardId, sourceId: String(card.id), name: card.name, category: categoryOf(card), colors: colorsOf(card) });
  }

  return {
    gameId: GAME, provider: PROVIDER, sourceUpdatedAt, aliases: [],
    cards: printed, versions: [...versions.values()], sets: [...usedSets.values()],
  };
}

/** Two requests a week; YGOPRODeck asks to store the answer instead of asking again. */
export async function downloadYgoprodeckCatalog(): Promise<Catalog> {
  const startedAt = new Date().toISOString();
  const { data } = (await fetchJson(`${API}/cardinfo.php`)) as { data: YgoprodeckCard[] };
  const sets = (await fetchJson(`${API}/cardsets.php`)) as YgoprodeckSet[];
  return buildYgoprodeckCatalog(data, sets, startedAt);
}
