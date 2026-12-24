import { gzipSync } from 'node:zlib';

import { deckminerId } from './ids.ts';

/** Raised when a file changes in a way an older app cannot read. */
export const PRICE_FORMAT = 1;
export const DAYS = 90;
/** A phone downloads one of these when it opens a card, about 100 KB. The app computes the same number. */
export const SHARDS = 64;
export const shardOf = (key: string): number => parseInt(key.slice(0, 2), 16) % SHARDS;
export const shardFile = (game: string, shard: number): string => `${game}-${shard.toString(16).padStart(2, '0')}.json.gz`;

/** MTGJSON's names for a finish and ours. */
const FINISHES: Record<string, string> = { normal: 'nonfoil', foil: 'foil', etched: 'etched' };
/** Cardmarket lets anyone build its daily prices into an app. TCGplayer asks for written approval, so its prices stay out. */
const SELLERS = ['cardmarket'] as const;

type Prices = Record<string, number>;
export interface MtgjsonPrices {
  paper?: Partial<Record<string, { currency: string; retail?: Partial<Record<string, Prices>> }>>;
}

export interface PriceShard {
  format: number;
  /** Day of the first and of the last price. */
  first: string;
  last: string;
  /**
   * By the last part of a printing's DeckMiner ID, then "seller currency finish". One entry a day in the smallest unit of
   * money: the first is the price, each later one the change since the last known day. Empty: that day has none.
   */
  prices: Record<string, Record<string, string>>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const dateOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Null when no price falls into the days asked for. */
export function writeSeries(prices: Prices, firstDay: number, days: number): string | null {
  const byDay = new Map(Object.entries(prices).map(([date, price]) => [dayNumber(date) - firstDay, Math.round(price * 100)]));
  let last = 0;
  let isEmpty = true;
  const entries = Array.from({ length: days }, (_, day) => {
    const price = byDay.get(day);
    if (price === undefined || !Number.isSafeInteger(price) || price <= 0) return '';
    const change = price - last;
    last = price;
    isEmpty = false;
    return String(change);
  });
  return isEmpty ? null : entries.join(',').replace(/,+$/, '');
}

export class PriceHistoryBuilder {
  private readonly shards = Array.from({ length: SHARDS }, (): PriceShard['prices'] => ({}));
  private readonly firstDay: number;
  private readonly lastDate: string;
  private readonly scryfallIds: ReadonlyMap<string, string>;
  printings = 0;
  series = 0;

  constructor(lastDate: string, scryfallIds: ReadonlyMap<string, string>) {
    this.scryfallIds = scryfallIds;
    this.lastDate = lastDate;
    this.firstDay = dayNumber(lastDate) - DAYS + 1;
  }

  add(uuid: string, { paper }: MtgjsonPrices): void {
    const scryfallId = this.scryfallIds.get(uuid);
    if (!scryfallId || !paper) return;
    const entries: Record<string, string> = {};
    for (const seller of SELLERS) {
      const { currency, retail } = paper[seller] ?? {};
      for (const [name, prices] of Object.entries(retail ?? {})) {
        const series = FINISHES[name] && prices ? writeSeries(prices, this.firstDay, DAYS) : null;
        if (series) entries[`${seller} ${currency} ${FINISHES[name]}`] = series;
      }
    }
    if (!Object.keys(entries).length) return;
    const key = deckminerId('version', 'g_mtg', 'scryfall', scryfallId).split('_').at(-1)!;
    const shard = this.shards[shardOf(key)];
    // The two sides of a card have the same prices; one is enough.
    if (shard[key]) return;
    shard[key] = entries;
    this.printings += 1;
    this.series += Object.keys(entries).length;
  }

  files(): Map<number, Buffer> {
    return new Map(this.shards.map((prices, shard) => {
      const content: PriceShard = { format: PRICE_FORMAT, first: dateOf(this.firstDay), last: this.lastDate, prices };
      return [shard, gzipSync(JSON.stringify(content), { level: 9 })];
    }));
  }
}

/** Reasons not to publish: a short download would make prices vanish from phones. */
export function checkHistory({ printings, series }: Pick<PriceHistoryBuilder, 'printings' | 'series'>, lastDate: string, today: string): string[] {
  const problems: string[] = [];
  if (printings < 70_000) problems.push(`only ${printings} printings have a price (need 70000)`);
  if (series < 120_000) problems.push(`only ${series} price series (need 120000)`);
  const age = dayNumber(today) - dayNumber(lastDate);
  if (!(age >= 0 && age <= 7)) problems.push(`the last price is of ${lastDate}, ${age} days ago`);
  return problems;
}
