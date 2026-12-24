import { fetchJson } from './fetch-json.ts';
import { deckminerId, type Kind } from './ids.ts';
import { joinLegality, type CardFacts, type Catalog, type CatalogCard, type CatalogSet, type CatalogVersion } from './model.ts';

const GAME = 'g_pokemon';
const PROVIDER = 'tcgdex';
const API = 'https://api.tcgdex.net/v2/en';
const REQUESTS_AT_ONCE = 6;
/** Pokémon TCG Pocket is a phone game; its cards cannot be owned. */
const DIGITAL_SERIES = 'tcgp';
const idFor = (kind: Kind, externalId: string) => deckminerId(kind, GAME, PROVIDER, externalId);

interface TcgdexCard {
  id: string;
  localId: string;
  name: string;
  category: string;
  rarity?: string;
  set: { id: string };
  variants?: Record<string, boolean>;
  hp?: number;
  types?: string[];
  stage?: string;
  evolveFrom?: string;
  trainerType?: string;
  energyType?: string;
  legal?: Record<string, boolean>;
  attacks?: { name?: string; cost?: string[]; damage?: string | number }[];
  abilities?: { name?: string }[];
}

interface TcgdexSet {
  id: string;
  name: string;
  releaseDate?: string;
  abbreviation?: { official?: string };
  serie: { id: string };
  cards: { id: string }[];
}

const FINISHES: Record<string, string> = {
  normal: 'normal',
  holo: 'holo',
  reverse: 'reverse',
  firstEdition: 'first-edition',
  wPromo: 'w-promo',
};

/**
 * What makes two printings the same card. Many Pokémon share a name, so a Pokémon also needs the same
 * HP, types, stage, abilities and attacks; a Trainer or Energy is its name.
 */
export function gameplayKey(card: TcgdexCard): string {
  const name = card.name.normalize('NFC').toLowerCase().trim();
  if (card.category !== 'Pokemon') return JSON.stringify([card.category, name]);
  return JSON.stringify([
    card.category,
    name,
    card.hp ?? null,
    [...(card.types ?? [])].sort(),
    card.stage ?? null,
    (card.abilities ?? []).map((ability) => ability.name ?? ''),
    (card.attacks ?? []).map((attack) => [attack.name ?? '', (attack.cost ?? []).length, String(attack.damage ?? '')]),
  ]);
}

const STAGES: Record<string, string> = { Basic: 'basic', Stage1: 'stage-1', Stage2: 'stage-2' };

export function pokemonFacts(card: TcgdexCard): CardFacts {
  const traits: string[] = [];
  if (card.category === 'Pokemon') traits.push(STAGES[card.stage ?? ''] ?? 'other-stage');
  if (card.category === 'Trainer' && card.trainerType) traits.push(card.trainerType.toLowerCase().replace(/ /g, '-'));
  // Nine kinds of basic Energy may be in a deck in any number. The provider calls them Normal, so the name has to agree.
  const isBasicEnergy = card.category === 'Energy' && card.energyType !== 'Special'
    && /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy$/i.test(card.name);
  if (card.category === 'Energy') traits.push(isBasicEnergy ? 'basic-energy' : 'special-energy');
  if (/ACE SPEC/i.test(card.rarity ?? '')) traits.push('ace-spec');
  if (/^Radiant /.test(card.name)) traits.push('radiant');
  return {
    manaValue: null,
    colorIdentity: [],
    // Basic Energy carries no regulation mark and never rotates.
    legalIn: isBasicEnergy || card.legal?.standard ? ['standard'] : [],
    traits,
    evolvesFrom: card.evolveFrom ?? '',
  };
}

export function buildTcgdexCatalog(cards: readonly TcgdexCard[], sets: readonly TcgdexSet[], sourceUpdatedAt: string): Catalog {
  const releasedAt = new Map(sets.map((set) => [set.id, set.releaseDate ?? '']));
  // The oldest printing gives the card its ID, so a reprint never changes it. No date counts as newest.
  const age = (card: TcgdexCard) => releasedAt.get(card.set.id) || '9999';
  const oldestFirst = [...cards].sort((a, b) => age(a).localeCompare(age(b)) || (a.id < b.id ? -1 : 1));

  const byKey = new Map<string, CatalogCard>();
  const versions: CatalogVersion[] = [];
  const usedSets = new Set<string>();
  for (const printing of oldestFirst) {
    const key = gameplayKey(printing);
    let card = byKey.get(key);
    if (!card) {
      card = {
        id: idFor('card', printing.id),
        sourceId: printing.id,
        name: printing.name,
        category: printing.category,
        colors: printing.types ?? [],
        facts: pokemonFacts(printing),
      };
      byKey.set(key, card);
    } else {
      card.facts = joinLegality(card.facts!, pokemonFacts(printing));
    }
    usedSets.add(printing.set.id);
    versions.push({
      id: idFor('version', printing.id),
      sourceId: printing.id,
      cardId: card.id,
      setId: idFor('set', printing.set.id),
      collectorNumber: printing.localId,
      rarity: printing.rarity === 'None' ? '' : printing.rarity ?? '',
      language: 'en',
      finishes: Object.keys(FINISHES).filter((variant) => printing.variants?.[variant]).map((variant) => FINISHES[variant]),
      releasedAt: releasedAt.get(printing.set.id) ?? '',
    });
  }

  return {
    gameId: GAME,
    provider: PROVIDER,
    sourceUpdatedAt,
    aliases: [],
    cards: [...byKey.values()],
    versions,
    sets: sets.filter((set) => usedSets.has(set.id)).map((set): CatalogSet => ({
      id: idFor('set', set.id),
      sourceId: set.id,
      name: set.name,
      code: set.abbreviation?.official ?? set.id.toUpperCase(),
      category: /promo/i.test(set.name) ? 'promo' : 'expansion',
      releasedAt: set.releaseDate ?? '',
    })),
  };
}

/** Loads every item, a few at a time, in the order given. Any failure stops the build. */
async function loadAll<T>(ids: readonly string[], path: 'sets' | 'cards'): Promise<T[]> {
  const results = new Array<T>(ids.length);
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const index = next++;
      results[index] = (await fetchJson(`${API}/${path}/${encodeURIComponent(ids[index])}`)) as T;
    }
  };
  await Promise.all(Array.from({ length: REQUESTS_AT_ONCE }, worker));
  return results;
}

export async function downloadTcgdexCatalog(): Promise<Catalog> {
  const startedAt = new Date().toISOString();
  const list = (await fetchJson(`${API}/sets`)) as { id: string }[];
  const sets = (await loadAll<TcgdexSet>(list.map((set) => set.id), 'sets')).filter((set) => set.serie.id !== DIGITAL_SERIES);
  const cards = await loadAll<TcgdexCard>(sets.flatMap((set) => set.cards.map((card) => card.id)), 'cards');
  return buildTcgdexCatalog(cards, sets, startedAt);
}
