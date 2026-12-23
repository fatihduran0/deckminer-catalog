const LETTERS: Record<string, string> = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ı: 'i' };

/**
 * The form names are searched in: small letters, no accents, no punctuation, one space between words.
 * The catalog job stores names this way and the app searches this way, so both must use this function.
 */
export function normalizeSearchText(text: string): string {
  const plain = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[æœøßı]/g, (letter) => LETTERS[letter])
    .replace(/['’]/g, '');
  const words = plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // A few cards are named with signs only ("_____"); keep those as they are.
  return words || plain.trim().replace(/\s+/g, ' ');
}
