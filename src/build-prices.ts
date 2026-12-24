// Builds the Magic price history: node src/build-prices.ts <release-tag>
// Reads MTGJSON's prices of the last 90 days (MIT; TCGplayer in USD, Cardmarket in EUR) and writes one small
// file per shard and prices.json to out-prices/. Exits with an error, writing nothing, when a check fails.
// MTGJSON_DIR reads downloaded copies instead (AllPrices.json, AllIdentifiers.json).

import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { createGunzip } from 'node:zlib';

import { fetchPatiently } from './fetch-json.ts';
import { readRecords } from './json-records.ts';
import { checkHistory, PRICE_FORMAT, PriceHistoryBuilder, SHARDS, shardFile, type MtgjsonPrices } from './price-history.ts';

const API = 'https://mtgjson.com/api/v5';

async function open(name: string): Promise<AsyncIterable<Uint8Array>> {
  if (process.env.MTGJSON_DIR) return createReadStream(`${process.env.MTGJSON_DIR}/${name}.json`, { highWaterMark: 1 << 20 });
  const { body } = await fetchPatiently(`${API}/${name}.json.gz`);
  if (!body) throw new Error(`${name} is empty`);
  return Readable.fromWeb(body as ReadableStream).pipe(createGunzip());
}

async function main(release: string) {
  if (!/^[\w.-]+$/.test(release ?? '')) throw new Error('name the release the files go to');
  const scryfallIds = new Map<string, string>();
  for await (const [uuid, card] of readRecords(await open('AllIdentifiers'))) {
    const { identifiers } = card as { identifiers?: { scryfallId?: string } };
    if (identifiers?.scryfallId) scryfallIds.set(uuid, identifiers.scryfallId);
  }

  let builder: PriceHistoryBuilder | null = null;
  let lastDate = '';
  const waiting: [string, MtgjsonPrices][] = [];
  const newest = ({ paper }: MtgjsonPrices) => Object.values(paper ?? {}).flatMap((seller) => Object.values(seller?.retail ?? {}))
    .flatMap((prices) => Object.keys(prices ?? {})).reduce((last, date) => (date > last ? date : last), '');
  for await (const [uuid, record] of readRecords(await open('AllPrices'))) {
    const prices = record as MtgjsonPrices;
    if (builder) {
      builder.add(uuid, prices);
      continue;
    }
    waiting.push([uuid, prices]);
    const date = newest(prices);
    if (date > lastDate) lastDate = date;
    // A thousand cards are enough to know the newest day.
    if (waiting.length === 1000) {
      builder = new PriceHistoryBuilder(lastDate, scryfallIds);
      for (const entry of waiting) builder.add(...entry);
    }
  }
  if (!builder) throw new Error('too few prices');

  const problems = checkHistory(builder, lastDate, new Date().toISOString().slice(0, 10));
  if (problems.length) throw new Error(`prices rejected:\n- ${problems.join('\n- ')}`);

  mkdirSync('out-prices', { recursive: true });
  let bytes = 0;
  for (const [shard, content] of builder.files()) {
    bytes += content.length;
    writeFileSync(`out-prices/${shardFile('mtg', shard)}`, content);
  }
  const manifest = {
    format: PRICE_FORMAT,
    games: {
      mtg: { release, shards: SHARDS, last: lastDate, printings: builder.printings, source: { name: 'MTGJSON', url: 'https://mtgjson.com' } },
    },
  };
  writeFileSync('out-prices/prices.json', `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(manifest.games.mtg, `${builder.series} series, ${(bytes / 1e6).toFixed(1)} MB`);
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
