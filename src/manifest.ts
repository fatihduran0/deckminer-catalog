// Puts the built games into one release: node src/manifest.ts <release-tag>
// A game that failed to build keeps its last published file. Prints "changed=true" when there is
// something new to publish.

import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

import { GAMES } from './sources.ts';
import { WITHDRAWN } from './withdrawn.ts';

export interface GameEntry {
  format: number;
  /** Of the uncompressed file. A phone downloads a game again only when this changes. */
  sha256: string;
  bytes: number;
  gzipBytes: number;
  file: string;
  source: { name: string; url: string; updatedAt: string };
  sets: number;
  cards: number;
  versions: number;
  retired: number;
  aliases: number;
}

export interface Manifest {
  release: string;
  games: Record<string, GameEntry>;
  /** Games a phone must delete, not just stop updating. Releases before 24 December 2026 do not have it. */
  withdrawn?: string[];
}

export type FileState = 'new' | 'kept' | 'missing' | 'withdrawn';

/** A new file wins; a game without one keeps its published file. */
export function mergeManifest(
  release: string, built: Record<string, GameEntry>, previous: Manifest | null, withdrawn: readonly string[] = WITHDRAWN,
) {
  const games: Record<string, GameEntry> = {};
  const states: Record<string, FileState> = {};
  for (const game of GAMES) {
    if (withdrawn.includes(game)) {
      states[game] = 'withdrawn';
      continue;
    }
    const last = previous?.games[game];
    const isNew = built[game] && built[game].sha256 !== last?.sha256;
    const entry = isNew ? built[game] : last;
    if (entry) games[game] = entry;
    states[game] = isNew ? 'new' : entry ? 'kept' : 'missing';
  }
  const isListNew = [...withdrawn].sort().join() !== [...(previous?.withdrawn ?? [])].sort().join();
  const manifest: Manifest = { release, games, withdrawn: [...withdrawn] };
  return { manifest, states, changed: isListNew || Object.values(states).includes('new') };
}

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

if (process.argv[1]?.endsWith('manifest.ts')) {
  const built = Object.fromEntries(
    GAMES.flatMap((game) => {
      const entry = readJson<GameEntry>(`out/${game}.json`);
      return entry ? [[game, entry]] : [];
    }),
  );
  const { manifest, states, changed } = mergeManifest(process.argv[2], built, readJson('previous/manifest.json'));
  for (const [game, state] of Object.entries(states)) {
    if (state === 'kept') for (const file of [`${game}.db`, `${game}.db.gz`]) copyFileSync(`previous/${file}`, `out/${file}`);
  }
  writeFileSync('out/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
  console.error(states);
  console.log(`changed=${changed}`);
}
