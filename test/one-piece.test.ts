import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkCatalog } from '../src/check-catalog.ts';
import { buildOptcgCatalog, printingKey, type OptcgCard } from '../src/optcg-catalog.ts';

const row = (extra: Partial<OptcgCard> = {}): OptcgCard => ({
  card_name: 'Buggy', card_set_id: 'OP09-051', card_image_id: 'OP09-051', set_id: 'OP-09', set_name: 'Emperors in the New World',
  rarity: 'SR', card_type: 'Character', card_color: 'Blue', sub_types: 'The Four Emperors / Cross Guild', ...extra,
});
const build = (...rows: OptcgCard[]) => buildOptcgCatalog(rows, '');

describe('One Piece catalog', () => {
  it('joins the printings of a number and keeps the kind of printing out of the name', () => {
    const catalog = build(
      row(), row({ card_name: 'Buggy - OP09-051 (Alternate Art)', card_image_id: 'OP09-051_p1' }),
      row({ card_name: 'Buggy (051) (SP) (Gold)', card_image_id: 'OP09-051_p3', set_id: 'PRB-02', set_name: 'Premium Booster' }),
    );
    assert.deepEqual(catalog.cards.map(({ name, category, colors }) => [name, category, colors]),
      [['Buggy', 'Character — The Four Emperors / Cross Guild', ['Blue']]]);
    assert.deepEqual(catalog.versions.map(({ finishes, collectorNumber, rarity }) => [finishes[0], collectorNumber, rarity]),
      [['normal', 'OP09-051', 'Super Rare'], ['alternate-art', 'OP09-051', 'Super Rare'], ['sp-gold', 'OP09-051', 'Super Rare']]);
    assert.deepEqual(catalog.sets.map(({ code, category }) => [code, category]), [['OP-09', 'expansion'], ['PRB-02', 'supplemental']]);
    assert.deepEqual(checkCatalog(catalog, { sets: 0, cards: 0, versions: 0 }), []);
  });

  it('tells printings with the same image ID apart, and drops a repeated row', () => {
    const foil = row({ card_name: 'Buggy (Jolly Roger Foil)' });
    assert.equal(build(row(), foil, row({ set_id: 'PRB-01' }), foil).versions.length, 3);
  });

  it('keeps names that have brackets, in one spelling', () => {
    const names = ['Mr.1 (Daz.Bonez)', 'Mr. 1(Daz.Bonez) (Reprint)', 'Mr.1(Daz.Bonez) (083)'].map((card_name) => build(row({ card_name })).cards[0].name);
    assert.deepEqual(new Set(names), new Set(['Mr.1 (Daz.Bonez)']));
  });

  it('follows most rows when one has a slip', () => {
    const { cards, sets } = build(
      row(), row({ card_image_id: 'b' }), row({ card_image_id: 'c', card_name: 'Zoro-Juurou', card_color: 'Character', sub_types: null, set_name: "Emperor's in the New World" }),
    );
    assert.deepEqual([cards[0].name, cards[0].colors, sets[0].name], ['Buggy', ['Blue'], "Emperor's in the New World"]);
    assert.deepEqual(build(row({ card_color: 'Purple/Black' })).cards[0].colors, ['Purple', 'Black']);
  });

  it('reads a reprint under the number of its card', () => {
    const { cards, versions } = build(row({ card_set_id: 'P-030_r1', card_image_id: 'P-030_r1' }));
    assert.deepEqual([cards[0].sourceId, versions[0].collectorNumber], ['P-030', 'P-030']);
  });

  // Phones store IDs made from these keys. A change here loses the cards that players own.
  it('never changes the key of a printing', () => {
    assert.equal(printingKey(row()), 'op09-051|OP-09');
    assert.equal(printingKey(row({ card_name: 'Mr.3 (Galdino) (037) (Alternate Art)', card_image_id: 'OP01-037_P1.jpg' })), 'op01-037_p1|OP-09|galdino|alternateart');
    assert.equal(printingKey(row({ card_image_id: 'OP09-051-r1' })), 'op09-051_r1|OP-09');
    assert.equal(build(row()).versions[0].id, 'dm_cv_onepiece_5745cee7245b2a55c0a280c8fbe0ee8e');
  });
});
