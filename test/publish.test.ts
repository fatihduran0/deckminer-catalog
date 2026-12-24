import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';

import { fillCatalog, readCatalog } from '../src/catalog-file.ts';
import { checkCatalog } from '../src/check-catalog.ts';
import { keepIds } from '../src/keep-ids.ts';
import { mergeManifest, type GameEntry } from '../src/manifest.ts';
import type { Catalog, CatalogVersion } from '../src/model.ts';

const set = (id: string) => ({ id, sourceId: id, name: `Set ${id}`, code: id, category: 'core' as const, releasedAt: '2000-01-01' });
const card = (id: string) => ({ id, sourceId: id, name: `Card ${id}`, category: 'Instant', colors: ['R'] });
const version = (id: string, cardId: string, number: string, setId = 's1'): CatalogVersion => ({
  id, sourceId: id, cardId, setId, collectorNumber: number, rarity: 'common', language: 'en', finishes: ['nonfoil', 'foil'], releasedAt: '2000-01-01', retired: false,
});
const catalog = (versions: CatalogVersion[], aliases: Catalog['aliases'] = []): Catalog => ({
  gameId: 'g_mtg', provider: 'scryfall', sourceUpdatedAt: '',
  sets: [...new Set(versions.map(({ setId }) => setId))].map(set),
  cards: [...new Set(versions.map(({ cardId }) => cardId))].map(card),
  versions, aliases,
});
const store = (value: Catalog) => {
  const db = new DatabaseSync(':memory:');
  fillCatalog(db, value);
  return db;
};
const clean = (value: Catalog) => checkCatalog(value, { sets: 0, cards: 0, versions: 0 });

describe('catalog file', () => {
  it('gives back what was written', () => {
    const value = catalog([version('v1', 'c1', '1'), { ...version('v2', 'c2', '2', 's2'), retired: true }], [{ oldId: 'v0', id: 'v1' }]);
    const { sets, cards, versions, aliases } = readCatalog(store(value));
    assert.deepEqual({ sets, cards, versions, aliases }, { sets: value.sets, cards: value.cards, versions: value.versions, aliases: value.aliases });
  });
});

describe('keepIds', () => {
  it('changes nothing when nothing moved', () => {
    const value = catalog([version('v1', 'c1', '1')]);
    assert.deepEqual(keepIds(value, value), { catalog: value, problems: [] });
  });

  it('points an old ID at the printing that took its place', () => {
    const { catalog: kept, problems } = keepIds(catalog([version('new', 'c1', '1')]), catalog([version('old', 'c1', '1')]));
    assert.deepEqual([kept.aliases, kept.versions.map(({ id }) => id), problems], [[{ oldId: 'old', id: 'new' }], ['new'], []]);
  });

  it('keeps a dropped printing, its card and its set', () => {
    const { catalog: kept } = keepIds(catalog([version('v1', 'c1', '1')]), catalog([version('v1', 'c1', '1'), version('v2', 'c2', '7', 's2')]));
    assert.deepEqual(kept.versions.map(({ id, retired }) => [id, retired]), [['v1', false], ['v2', true]]);
    assert.deepEqual(clean(kept), []);
  });

  it('does not guess between two new printings in one place', () => {
    const { catalog: kept } = keepIds(
      catalog([version('a', 'c1', '1'), version('b', 'c1', '1')]), catalog([version('old', 'c1', '1')]));
    assert.deepEqual([kept.aliases, kept.versions.length], [[], 3]);
  });

  it('points a card at the one its printings moved to', () => {
    const { catalog: kept } = keepIds(catalog([version('v1', 'c2', '1')]), catalog([version('v1', 'c1', '1')]));
    assert.deepEqual(kept.aliases, [{ oldId: 'c1', id: 'c2' }]);
  });

  it('follows an alias whose target moved again', () => {
    const { catalog: kept, problems } = keepIds(
      catalog([version('v3', 'c1', '1')]), catalog([version('v2', 'c1', '1')], [{ oldId: 'v1', id: 'v2' }]));
    assert.deepEqual(kept.aliases, [{ oldId: 'v2', id: 'v3' }, { oldId: 'v1', id: 'v3' }]);
    assert.deepEqual(problems, []);
  });

  it('refuses a catalog in which many IDs changed at once', () => {
    const many = Array.from({ length: 40 }, (_, index) => version(`v${index}`, `c${index}`, String(index)));
    assert.match(keepIds(catalog(many.slice(20)), catalog(many)).problems[0], /20 printings lost their ID/);
  });

  it('finds a printing again when its set was renamed or its rarity corrected', () => {
    const renamed = { ...catalog([version('v2', 'c1', '1', 's2')]), sets: [{ ...set('s1'), id: 's2' }] };
    const before = catalog([version('v1', 'c1', '1')]);
    assert.deepEqual(keepIds(renamed, before).catalog.aliases, [{ oldId: 'v1', id: 'v2' }]);
    before.versions[0].rarity = '';
    assert.deepEqual(keepIds(renamed, before).catalog.aliases, [{ oldId: 'v1', id: 'v2' }]);
  });

  it('tells rarities of one number apart', () => {
    const next = [version('n1', 'c1', '1'), { ...version('n2', 'c1', '1'), rarity: 'rare' }];
    const old = (rarity: string) => keepIds(catalog(next), catalog([{ ...version('v1', 'c1', '1'), rarity }])).catalog.aliases;
    assert.deepEqual(old('rare'), [{ oldId: 'v1', id: 'n2' }]);
    assert.deepEqual(old('unknown'), []);
  });

  it('does not count printings that were retired before', () => {
    const many = Array.from({ length: 40 }, (_, index) => ({ ...version(`v${index}`, 'c1', String(index)), retired: index > 0 }));
    assert.deepEqual(keepIds(catalog(many.slice(0, 1)), catalog(many)).problems, []);
  });
});

describe('manifest', () => {
  const entry = (sha256: string) => ({ sha256 }) as GameEntry;
  const previous = { release: 'one', games: { mtg: entry('a'), pokemon: entry('b') } };

  it('publishes a new file and keeps the game that failed', () => {
    const { manifest, states, changed } = mergeManifest('two', { mtg: entry('c') }, previous, []);
    assert.deepEqual([manifest.games, states, changed], [{ mtg: entry('c'), pokemon: entry('b') }, { mtg: 'new', pokemon: 'kept', yugioh: 'missing', onepiece: 'missing' }, true]);
  });

  it('has nothing to publish when the files are the same', () => {
    assert.equal(mergeManifest('two', { mtg: entry('a'), pokemon: entry('b') }, previous, []).changed, false);
  });

  it('drops a withdrawn game, says so once, and takes it back', () => {
    const { manifest, states, changed } = mergeManifest('two', { mtg: entry('a') }, previous, ['pokemon']);
    assert.deepEqual([manifest.games, manifest.withdrawn, states.pokemon, changed], [{ mtg: entry('a') }, ['pokemon'], 'withdrawn', true]);
    assert.equal(mergeManifest('three', { mtg: entry('a') }, manifest, ['pokemon']).changed, false);
    const back = mergeManifest('four', { mtg: entry('a'), pokemon: entry('b') }, manifest, []);
    assert.deepEqual([back.changed, back.manifest.withdrawn, back.states.pokemon], [true, [], 'new']);
  });
});
