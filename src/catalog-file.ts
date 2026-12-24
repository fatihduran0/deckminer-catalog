import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import type { Catalog, CatalogAlias, CatalogCard, CatalogSet, CatalogVersion } from './model.ts';
import { normalizeSearchText } from './search-text.ts';

/** Raised when the tables change in a way an older app cannot read. */
export const CATALOG_FORMAT = 1;

const SCHEMA = `
  CREATE TABLE catalog_info (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE card_set (
    no INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, source_id TEXT NOT NULL,
    name TEXT NOT NULL, search_name TEXT NOT NULL, code TEXT NOT NULL,
    category TEXT NOT NULL, released_at TEXT NOT NULL
  );
  CREATE TABLE card (
    no INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, source_id TEXT NOT NULL,
    name TEXT NOT NULL, search_name TEXT NOT NULL,
    category TEXT NOT NULL, colors TEXT NOT NULL
  );
  CREATE TABLE card_fact (
    card_no INTEGER PRIMARY KEY REFERENCES card (no), mana_value REAL, color_identity TEXT NOT NULL,
    legal_in TEXT NOT NULL, traits TEXT NOT NULL, evolves_from TEXT NOT NULL
  );
  CREATE TABLE version (
    no INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, source_id TEXT NOT NULL,
    card_no INTEGER NOT NULL REFERENCES card (no), set_no INTEGER NOT NULL REFERENCES card_set (no),
    collector_number TEXT NOT NULL, rarity TEXT NOT NULL, language TEXT NOT NULL,
    finishes TEXT NOT NULL, released_at TEXT NOT NULL, retired INTEGER NOT NULL
  );
  CREATE TABLE alias (old_id TEXT PRIMARY KEY, id TEXT NOT NULL) WITHOUT ROWID;
`;

const INDEXES = `
  CREATE INDEX card_by_name ON card (search_name);
  CREATE INDEX version_by_card ON version (card_no);
  CREATE INDEX version_by_set ON version (set_no, collector_number);
`;

const byId = <T extends { id: string }>(rows: readonly T[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
const words = (text: string) => text.split(' ').filter(Boolean);

/**
 * Writes a checked catalog and reads it back before trusting it. The same catalog always gives the
 * same bytes, so an unchanged game keeps its checksum and phones do not download it again.
 */
export function writeCatalogFile(catalog: Catalog, file: string): void {
  if (file !== ':memory:') rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  try {
    fillCatalog(db, catalog);
  } finally {
    db.close();
  }
}

export function fillCatalog(db: DatabaseSync, catalog: Catalog): void {
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA user_version = ${CATALOG_FORMAT};`);
  db.exec('BEGIN');
  db.exec(SCHEMA);
  const info = db.prepare('INSERT INTO catalog_info VALUES (?, ?)');
  info.run('game_id', catalog.gameId);
  info.run('provider', catalog.provider);

  const setNo = new Map<string, number>();
  const addSet = db.prepare('INSERT INTO card_set VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  byId(catalog.sets).forEach((set, index) => {
    setNo.set(set.id, index + 1);
    addSet.run(index + 1, set.id, set.sourceId, set.name, normalizeSearchText(set.name), set.code, set.category, set.releasedAt);
  });

  const cardNo = new Map<string, number>();
  const addCard = db.prepare('INSERT INTO card VALUES (?, ?, ?, ?, ?, ?, ?)');
  byId(catalog.cards).forEach((card, index) => {
    cardNo.set(card.id, index + 1);
    addCard.run(index + 1, card.id, card.sourceId, card.name, normalizeSearchText(card.name), card.category, card.colors.join(' '));
  });

  // Added on 24 December 2026. Apps that do not know the table read the rest as before, so the format stays.
  const addFacts = db.prepare('INSERT INTO card_fact VALUES (?, ?, ?, ?, ?, ?)');
  for (const { id, facts } of byId(catalog.cards)) {
    if (facts) {
      addFacts.run(cardNo.get(id)!, facts.manaValue, facts.colorIdentity.join(' '), facts.legalIn.join(' '), facts.traits.join(' '), facts.evolvesFrom);
    }
  }

  const addVersion = db.prepare('INSERT INTO version VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  byId(catalog.versions).forEach((version, index) => {
    addVersion.run(
      index + 1, version.id, version.sourceId, cardNo.get(version.cardId)!, setNo.get(version.setId)!,
      version.collectorNumber, version.rarity, version.language, version.finishes.join(' '), version.releasedAt, version.retired ? 1 : 0,
    );
  });

  const addAlias = db.prepare('INSERT INTO alias VALUES (?, ?)');
  [...catalog.aliases].sort((a, b) => (a.oldId < b.oldId ? -1 : 1)).forEach(({ oldId, id }) => addAlias.run(oldId, id));

  db.exec(INDEXES);
  db.exec('COMMIT');
  db.exec('ANALYZE; VACUUM;');

  const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  if (integrity.integrity_check !== 'ok') throw new Error(`catalog file is damaged: ${integrity.integrity_check}`);
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('catalog file has rows that point nowhere');
}

export type PublishedCatalog = Pick<Catalog, 'sets' | 'cards' | 'versions' | 'aliases'>;

export function readCatalogFile(file: string): PublishedCatalog {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return readCatalog(db);
  } finally {
    db.close();
  }
}

export function readCatalog(db: DatabaseSync): PublishedCatalog {
  const { user_version: format } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (format !== CATALOG_FORMAT) throw new Error(`the previous catalog has format ${format}, not ${CATALOG_FORMAT}`);
  type Row = Record<string, string>;
  const all = (sql: string) => db.prepare(sql).all() as Row[];
  return {
    sets: all('SELECT * FROM card_set').map((row) => ({
      id: row.id, sourceId: row.source_id, name: row.name, code: row.code,
      category: row.category as CatalogSet['category'], releasedAt: row.released_at,
    })),
    cards: all('SELECT * FROM card').map((row): CatalogCard => ({
      id: row.id, sourceId: row.source_id, name: row.name, category: row.category, colors: words(row.colors),
    })),
    versions: all(`SELECT version.*, card.id AS card_id, card_set.id AS set_id FROM version
      JOIN card ON card.no = card_no JOIN card_set ON card_set.no = set_no`).map((row): CatalogVersion => ({
      id: row.id, sourceId: row.source_id, cardId: row.card_id, setId: row.set_id,
      collectorNumber: row.collector_number, rarity: row.rarity, language: row.language,
      finishes: words(row.finishes), releasedAt: row.released_at, retired: Number(row.retired) === 1,
    })),
    aliases: all('SELECT old_id, id FROM alias').map((row): CatalogAlias => ({ oldId: row.old_id, id: row.id })),
  };
}
