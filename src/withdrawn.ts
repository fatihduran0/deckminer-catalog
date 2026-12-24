import type { Game } from './sources.ts';

/**
 * Games kept out of the published catalogs: not cleared yet, or taken out after a rights holder objected. The next run of
 * "Publish catalogs" drops their files, and phones delete them at their next check. Steps: README, "Withdrawing a game".
 */
export const WITHDRAWN: readonly Game[] = [
  // Never published. Waits for YGOPRODeck's written answer on redistribution (held on 24 December 2026).
  'yugioh',
  // Never published. Waits for a review of a trial build, because published IDs can never change (24 December 2026).
  'onepiece',
];
