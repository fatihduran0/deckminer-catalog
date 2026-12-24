import type { Game } from './sources.ts';

/**
 * Games kept out of the published catalogs: not cleared yet, or taken out after a rights holder objected. The next run of
 * "Publish catalogs" drops their files, and phones delete them at their next check. Steps: README, "Withdrawing a game".
 */
export const WITHDRAWN: readonly Game[] = [];
