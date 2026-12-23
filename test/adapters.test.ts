import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkCatalog } from '../src/check-catalog.ts';
import { buildScryfallCatalog, readScryfallLine } from '../src/scryfall-catalog.ts';
import { buildTcgdexCatalog, gameplayKey } from '../src/tcgdex-catalog.ts';

const NONE = { sets: 0, cards: 0, versions: 0 };

const magicSets = [
  { id: 'set-a', code: 'lea', name: 'Limited Edition Alpha', set_type: 'core', released_at: '1993-08-05' },
  { id: 'set-b', code: 'sld', name: 'Secret Lair Drop', set_type: 'box', released_at: '2019-12-02' },
  { id: 'set-c', code: 'ana', name: 'Arena', set_type: 'core' },
];
const printing = (id: string, extra: object = {}) => ({
  id, oracle_id: 'bolt', name: 'Lightning Bolt', lang: 'en', layout: 'normal', games: ['paper'], set_id: 'set-a',
  collector_number: '161', rarity: 'common', finishes: ['nonfoil'], released_at: '1993-08-05', type_line: 'Instant', colors: ['R'], ...extra,
});
const reversible = printing('p3', {
  oracle_id: undefined, colors: undefined, type_line: undefined, layout: 'reversible_card', set_id: 'set-b', name: 'Lightning Bolt // Lightning Bolt',
  card_faces: [{ name: 'Lightning Bolt', oracle_id: 'bolt', colors: ['R'], type_line: 'Instant' }, { name: 'Lightning Bolt', oracle_id: 'bolt', colors: ['R'] }],
});

describe('Magic catalog', () => {
  it('reads paper cards only', () => {
    assert.equal(readScryfallLine('['), null);
    assert.equal(readScryfallLine(`${JSON.stringify(printing('p1'))},`)?.id, 'p1');
    assert.equal(readScryfallLine(JSON.stringify(printing('p1', { games: ['arena'] }))), null);
    assert.equal(readScryfallLine(JSON.stringify(printing('p1', { layout: 'art_series' }))), null);
  });

  it('joins printings of one card, a reversible one included, and leaves out unused sets', () => {
    const catalog = buildScryfallCatalog([printing('p1'), printing('p2', { set_id: 'set-b' }), reversible], magicSets, '');
    assert.equal(catalog.cards.length, 1);
    const { name, category, colors } = catalog.cards[0];
    assert.deepEqual([name, category, colors], ['Lightning Bolt', 'Instant', ['R']]);
    assert.equal(new Set(catalog.versions.map(({ cardId }) => cardId)).size, 1);
    assert.deepEqual(catalog.sets.map(({ code }) => code), ['LEA', 'SLD']);
    assert.deepEqual(checkCatalog(catalog, NONE), []);
  });

  it('keeps every ID when the provider corrects a name, number or rarity', () => {
    const ids = (extra: object) => {
      const { cards, versions } = buildScryfallCatalog([printing('p1', extra)], magicSets, '');
      return [cards[0].id, versions[0].id, versions[0].setId];
    };
    assert.deepEqual(ids({ name: 'Lightning Bolt (fixed)', collector_number: '162', rarity: 'rare' }), ids({}));
  });

  it('takes a two-colored card’s colors from its faces', () => {
    const faces = [{ name: 'Fire', colors: ['R'], type_line: 'Instant' }, { name: 'Ice', colors: ['U', 'R'] }];
    const { cards } = buildScryfallCatalog([printing('p1', { colors: undefined, card_faces: faces })], magicSets, '');
    assert.deepEqual(cards[0].colors, ['R', 'U']);
  });
});

const pokemonSets = [
  { id: 'base1', name: 'Base Set', releaseDate: '1999-01-09', serie: { id: 'base' }, cards: [] },
  { id: 'base4', name: 'Base Set 2', releaseDate: '2000-02-24', abbreviation: { official: 'B2' }, serie: { id: 'base' }, cards: [] },
  { id: 'basep', name: 'Wizards Black Star Promos', serie: { id: 'base' }, cards: [] },
];
const pokemon = (id: string, set: string, extra: object = {}) => ({
  id, localId: '58', name: 'Pikachu', category: 'Pokemon', rarity: 'Common', set: { id: set }, hp: 40, types: ['Lightning'], stage: 'Basic',
  attacks: [{ name: 'Gnaw', cost: ['Colorless'], damage: 10 }], variants: { normal: true, firstEdition: true, holo: false }, ...extra,
});

describe('Pokémon catalog', () => {
  it('joins a reprint to its card but not another Pokémon with the same name', () => {
    const catalog = buildTcgdexCatalog(
      [pokemon('base4-87', 'base4'), pokemon('base1-58', 'base1'), pokemon('basep-1', 'basep', { hp: 60 })], pokemonSets, '');
    assert.deepEqual(catalog.cards.map(({ sourceId }) => sourceId), ['base1-58', 'basep-1']);
    assert.deepEqual(catalog.versions[0].finishes, ['normal', 'first-edition']);
    assert.deepEqual(catalog.sets.map(({ code, category }) => [code, category]), [['BASE1', 'expansion'], ['B2', 'expansion'], ['BASEP', 'promo']]);
    assert.deepEqual(checkCatalog(catalog, NONE), []);
  });

  it('knows a Trainer by its name alone', () => {
    const potion = { id: 'a', localId: '1', name: 'Potion', category: 'Trainer', set: { id: 'base1' } };
    assert.equal(gameplayKey(potion), gameplayKey({ ...potion, id: 'b', name: 'potion ' }));
  });
});

describe('checkCatalog', () => {
  const good = () => buildScryfallCatalog([printing('p1')], magicSets, '');

  it('refuses a short download', () => {
    assert.deepEqual(checkCatalog(good(), { sets: 1, cards: 1, versions: 2 }), ['only 1 versions (need 2)']);
  });

  it('refuses repeated IDs, missing sets, cards and names', () => {
    const catalog = good();
    catalog.versions.push(catalog.versions[0], { ...catalog.versions[0], id: 'x', cardId: 'gone', setId: 'gone' });
    catalog.cards[0].name = ' ';
    const problems = checkCatalog(catalog, NONE).join('\n');
    for (const text of ['versions share an ID', 'without their set', 'without their card', 'names missing']) assert.ok(problems.includes(text), text);
  });
});
