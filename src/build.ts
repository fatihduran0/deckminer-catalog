// Builds one game's catalog: node src/build.ts <mtg|pokemon|yugioh|onepiece>
// Reads the last published files from previous/ and writes <game>.db and <game>.json to out/.
// Exits with an error, writing nothing, when a download or a check fails.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { CATALOG_FORMAT, readCatalogFile, writeCatalogFile } from './catalog-file.ts';
import { checkCatalog } from './check-catalog.ts';
import { keepIds } from './keep-ids.ts';
import type { GameEntry } from './manifest.ts';
import { GAMES, SOURCES, type Game } from './sources.ts';
import { WITHDRAWN } from './withdrawn.ts';

async function main(game: Game) {
  if (!GAMES.includes(game)) throw new Error(`unknown game "${game}" (use ${GAMES.join(' or ')})`);
  // A trial build is a draft nobody downloads, so a game that is held can still be looked at.
  if (WITHDRAWN.includes(game) && process.env.TRIAL !== game) {
    console.log(`${game} is withdrawn; nothing to build`);
    return;
  }
  const source = SOURCES[game];

  const downloaded = await source.download();
  const problems = checkCatalog(downloaded, source.minimums);
  let catalog = downloaded;
  if (!problems.length && existsSync(`previous/${game}.db`)) {
    const kept = keepIds(downloaded, readCatalogFile(`previous/${game}.db`));
    problems.push(...kept.problems);
    catalog = kept.catalog;
    if (!problems.length) problems.push(...checkCatalog(catalog, source.minimums));
  }
  if (problems.length) throw new Error(`${game} rejected:\n- ${problems.join('\n- ')}`);

  mkdirSync('out', { recursive: true });
  const file = `${game}.db`;
  writeCatalogFile(catalog, `out/${file}`);
  const bytes = readFileSync(`out/${file}`);
  const zipped = gzipSync(bytes, { level: 9 });
  writeFileSync(`out/${file}.gz`, zipped);
  const entry: GameEntry = {
    format: CATALOG_FORMAT,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    gzipBytes: zipped.length,
    file,
    source: { name: source.name, url: source.url, updatedAt: catalog.sourceUpdatedAt },
    sets: catalog.sets.length,
    cards: catalog.cards.length,
    versions: catalog.versions.length,
    retired: catalog.versions.filter(({ retired }) => retired).length,
    aliases: catalog.aliases.length,
  };
  writeFileSync(`out/${game}.json`, `${JSON.stringify(entry, null, 2)}\n`);
  console.log(game, entry);
}

main(process.argv[2] as Game).catch((error) => {
  console.error(error);
  process.exit(1);
});
