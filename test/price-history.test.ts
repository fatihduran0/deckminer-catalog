import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';

import { deckminerId } from '../src/ids.ts';
import { readRecords } from '../src/json-records.ts';
import { checkHistory, PriceHistoryBuilder, shardFile, shardOf, writeSeries, type PriceShard } from '../src/price-history.ts';

async function recordsOf(text: string, size: number) {
  const bytes = Buffer.from(text);
  async function* pieces() {
    for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
  }
  const records: [string, unknown][] = [];
  for await (const record of readRecords(pieces())) records.push(record);
  return records;
}

describe('readRecords', () => {
  const data = { a: { x: [1, { y: '}"\\' }], z: 'Æther' }, 'b"c': {}, d: { data: { meta: 1 } } };
  const text = JSON.stringify({ meta: { date: '2026-12-22', data: { no: {} } }, data });

  it('gives every record, however the file is cut', async () => {
    for (const size of [1, 2, 3, 7, 1000]) assert.deepEqual(await recordsOf(text, size), Object.entries(data));
    assert.deepEqual(await recordsOf(JSON.stringify({ meta: {}, data }, null, 1), 5), Object.entries(data));
  });

  it('notices a file that ended early', async () => {
    await assert.rejects(recordsOf(text.slice(0, -3), 4), /ended early/);
  });
});

describe('price history', () => {
  it('writes the first price and then what changed, with a gap for a day without one', () => {
    const first = Date.parse('2026-12-01T00:00:00Z') / 86_400_000;
    assert.equal(writeSeries({ '2026-12-01': 1.5, '2026-12-02': 1.5, '2026-12-04': 1.25 }, first, 6), '150,0,,-25');
    assert.equal(writeSeries({ '2026-11-30': 1.5, '2026-12-02': 0 }, first, 6), null);
  });

  it('puts a printing under its DeckMiner ID, in the file the app looks into', () => {
    const builder = new PriceHistoryBuilder('2026-12-22', new Map([['u1', 'abc'], ['u2', 'abc']]));
    const prices = {
      paper: {
        cardmarket: { currency: 'EUR', retail: { normal: { '2026-12-21': 2, '2026-12-22': 2.1 }, foil: { '2026-12-22': 9 } } },
        tcgplayer: { currency: 'USD', retail: { normal: { '2026-12-22': 3 } } },
      },
    };
    builder.add('u1', prices);
    builder.add('u2', prices);
    builder.add('u3', prices);
    assert.equal(builder.printings, 1);

    const key = deckminerId('version', 'g_mtg', 'scryfall', 'abc').split('_').at(-1)!;
    const shard = JSON.parse(gunzipSync(builder.files().get(shardOf(key))!).toString()) as PriceShard;
    assert.equal(shard.first, '2026-09-24');
    assert.deepEqual(Object.keys(shard.prices[key]), ['cardmarket EUR nonfoil', 'cardmarket EUR foil']);
    assert.equal(shard.prices[key]['cardmarket EUR nonfoil'], `${','.repeat(88)}200,10`);
  });

  it('names files the way the app asks for them', () => {
    assert.equal(shardFile('mtg', shardOf('1396ead7c467085e5eac6ee0515a4191')), 'mtg-13.json.gz');
    assert.equal(shardFile('mtg', shardOf('ff00')), 'mtg-3f.json.gz');
  });

  it('refuses short and old downloads', () => {
    assert.deepEqual(checkHistory({ printings: 100_000, series: 300_000 }, '2026-12-22', '2026-12-24'), []);
    assert.equal(checkHistory({ printings: 5, series: 5 }, '2026-12-01', '2026-12-24').length, 3);
  });
});
