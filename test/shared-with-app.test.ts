// A change here breaks phones in use: IDs are stored in collections, and search looks for names
// written this way. The app tests the search rule with the same examples (domain/cards/search-text.ts).

import assert from 'node:assert/strict';
import { it } from 'node:test';

import { deckminerId } from '../src/ids.ts';
import { normalizeSearchText } from '../src/search-text.ts';

it('writes names the way the app searches them', () => {
  for (const [name, expected] of [
    ['Lim-Dûl’s Vault', 'lim duls vault'],
    ["Professor's Research", 'professors research'],
    ['Æther Vial', 'aether vial'],
    ['Flabébé', 'flabebe'],
    ['Fire // Ice', 'fire ice'],
    ['  Two   words ', 'two words'],
    ['IŞIK ışık İnci', 'isik isik inci'],
    ['_____', '_____'],
  ]) {
    assert.equal(normalizeSearchText(name), expected);
  }
});

it('gives the IDs the app knows', () => {
  assert.equal(deckminerId('version', 'g_mtg', 'scryfall', 'abc'), 'dm_cv_mtg_1396ead7c467085e5eac6ee0515a4191');
  assert.equal(deckminerId('card', 'g_pokemon', 'tcgdex', 'base1-4'), 'dm_ci_pokemon_9f07e09379fda99bb968900a9968b521');
});
