/** What an ID belongs to: a card as players name it, one printing of it, or a set. */
export type Kind = 'card' | 'version' | 'set';
export type GameId = 'g_mtg' | 'g_pokemon';

const PREFIX: Record<Kind, string> = { card: 'ci', version: 'cv', set: 'cs' };

/**
 * 128-bit non-cryptographic hash (cyrb128). A catalog of a few hundred thousand cards has no
 * realistic chance of two seeds sharing an ID; 32 bits made a collision likely past 100,000 cards.
 * The output never changes for a given seed: minted IDs are stored and must stay stable.
 */
function hash128(value: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1, h2, h3, h4].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * DeckMiner's own ID for something a provider lists. It depends only on the provider's ID, so a
 * corrected name or number never moves the cards a player owns. Phones store these IDs: never change
 * this function. The same rule is in the app, in domain/cards/canonical-id.ts.
 */
export function deckminerId(kind: Kind, gameId: GameId, provider: string, externalId: string): string {
  const seed = `${provider.length}:${provider}|${externalId.length}:${externalId}`;
  return `dm_${PREFIX[kind]}_${gameId.slice(2)}_${hash128(seed)}`;
}
