import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/** The app ignores a game it does not know and a file it cannot read. So a typing mistake has to fail here. */
const GAMES = ['mtg', 'pokemon', 'yugioh', 'onepiece'];

test('switches.json can be read by the app and names real games only', () => {
  const { format, closed, ...rest } = JSON.parse(readFileSync(new URL('../switches.json', import.meta.url), 'utf8'));
  assert.equal(format, 1);
  assert.deepEqual(Object.keys(rest), []);
  assert.deepEqual(Object.keys(closed).sort(), ['cards', 'images', 'prices', 'support']);
  assert.equal(typeof closed.support, 'boolean');
  for (const part of ['cards', 'images', 'prices']) {
    assert.ok(Array.isArray(closed[part]), part);
    for (const game of closed[part]) assert.ok(GAMES.includes(game), `${part}: ${game}`);
  }
});
