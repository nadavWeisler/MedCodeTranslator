import * as SQLite from 'expo-sqlite';
import schemeMappingsData from '../data/vocabularies/common_scheme_mappings.json';
import type { SchemeKey } from '@medcode/core';
import { expandGemFile, type CompactGemFile, type GemRow } from './gem';

// Re-export so existing callers that import SchemeKey from here keep working
export type { SchemeKey } from '@medcode/core';

const DB_NAME = 'medcodes.db';
// Bumped to 6: switches from eager seedAll() to per-scheme lazy seeding.
// On upgrade the seeded_* flags are cleared so each scheme re-seeds on first access.
// 11 reseeds the GEM table after correcting swapped 1:many and many:1 labels.
const SCHEMA_VERSION = 11;

// In-memory cache: avoids a meta-table query on every getAllEntries() call
const seededSchemes = new Set<SchemeKey>();

// Serialise all seeding operations — SQLite allows only one write transaction at a time.
// Concurrent calls to ensureSchemeSeeded() chain onto this promise instead of racing.
let seedingQueue: Promise<void> = Promise.resolve();

type RawEntry = { code: string; name_en: string; name_he?: string | null };

// Dynamic loaders — each JSON becomes a separate bundle chunk in the web PWA build,
// and is never parsed until the user first selects that scheme on any platform.
const VOCABULARY_LOADERS: Record<SchemeKey, () => Promise<RawEntry[]>> = {
  atc1:  () => import('../data/vocabularies/atc1.json').then(m => m.default as unknown as RawEntry[]),
  atc2:  () => import('../data/vocabularies/atc2.json').then(m => m.default as unknown as RawEntry[]),
  atc3:  () => import('../data/vocabularies/atc3.json').then(m => m.default as unknown as RawEntry[]),
  atc4:  () => import('../data/vocabularies/atc4.json').then(m => m.default as unknown as RawEntry[]),
  atc5:  () => import('../data/vocabularies/atc5.json').then(m => m.default as unknown as RawEntry[]),
  icd10: () => import('../data/vocabularies/icd10.json').then(m => m.default as unknown as RawEntry[]),
  icd9:  () => import('../data/vocabularies/icd9.json').then(m => m.default as unknown as RawEntry[]),
  icd11: () => import('../data/vocabularies/icd11.json').then(m => m.default as unknown as RawEntry[]),
  loinc: () => import('../data/vocabularies/loinc.json').then(m => m.default as unknown as RawEntry[]),
  hcpcs: () => import('../data/vocabularies/hcpcs.json').then(m => m.default as unknown as RawEntry[]),
  cvx:   () => import('../data/vocabularies/cvx.json').then(m => m.default as unknown as RawEntry[]),
};

// Same lazy-chunk pattern as the vocabularies. The GEM envelope is large, so it
// stays out of the module graph until the crosswalk table is seeded.
const loadGemFile = (): Promise<CompactGemFile> =>
  import('../data/vocabularies/icd9_to_icd10_gem.json').then(
    module => module.default as CompactGemFile,
  );

let db: SQLite.SQLiteDatabase | null = null;

export async function initDB(): Promise<void> {
  db = await SQLite.openDatabaseAsync(DB_NAME);

  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS atc1 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS atc2 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS atc3 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS atc4 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS atc5 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS icd10 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS icd9 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS icd11 (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS loinc (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS hcpcs (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS cvx (
      code TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_he TEXT
    );
    CREATE TABLE IF NOT EXISTS icd9_to_icd10_gem (
      direction TEXT NOT NULL,
      icd9_code TEXT NOT NULL,
      icd10_code TEXT NOT NULL,
      cardinality TEXT NOT NULL,
      is_one_to_one INTEGER NOT NULL DEFAULT 0,
      is_one_to_many INTEGER NOT NULL DEFAULT 0,
      is_many_to_one INTEGER NOT NULL DEFAULT 0,
      approximate INTEGER NOT NULL DEFAULT 0,
      combination INTEGER NOT NULL DEFAULT 0,
      scenario TEXT,
      choice TEXT,
      PRIMARY KEY (direction, icd9_code, icd10_code, scenario, choice)
    );
    CREATE TABLE IF NOT EXISTS scheme_mappings (
      source_scheme TEXT NOT NULL,
      target_scheme TEXT NOT NULL,
      source_code TEXT NOT NULL,
      target_code TEXT NOT NULL,
      is_common INTEGER NOT NULL DEFAULT 1,
      mapping_source TEXT NOT NULL,
      PRIMARY KEY (source_scheme, target_scheme, source_code, target_code)
    );
  `);

  const stored = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    ['schema_version']
  );

  if (!stored || parseInt(stored.value, 10) < SCHEMA_VERSION) {
    // Clear per-scheme seeded flags so each scheme lazy-seeds on first access
    await db.runAsync("DELETE FROM meta WHERE key LIKE 'seeded_%'");
    await db.runAsync(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
      ['schema_version', String(SCHEMA_VERSION)]
    );
    seededSchemes.clear();
    // Recreate the GEM table so column additions apply on upgrade.
    // Indexes that use `direction` are created only after this replacement.
    // Creating them in the opening DDL fails on a schema-9 table that has no
    // direction column and aborts the migration.
    await db.execAsync('DROP TABLE IF EXISTS icd9_to_icd10_gem');
    await db.execAsync(`
      CREATE TABLE icd9_to_icd10_gem (
        direction TEXT NOT NULL,
        icd9_code TEXT NOT NULL,
        icd10_code TEXT NOT NULL,
        cardinality TEXT NOT NULL,
        is_one_to_one INTEGER NOT NULL DEFAULT 0,
        is_one_to_many INTEGER NOT NULL DEFAULT 0,
        is_many_to_one INTEGER NOT NULL DEFAULT 0,
        approximate INTEGER NOT NULL DEFAULT 0,
        combination INTEGER NOT NULL DEFAULT 0,
        scenario TEXT,
        choice TEXT,
        PRIMARY KEY (direction, icd9_code, icd10_code, scenario, choice)
      );
      CREATE INDEX IF NOT EXISTS idx_gem_i9 ON icd9_to_icd10_gem (direction, icd9_code);
      CREATE INDEX IF NOT EXISTS idx_gem_i10 ON icd9_to_icd10_gem (direction, icd10_code);
    `);
    await seedCrosswalk(expandGemFile(await loadGemFile()));
    await seedSchemeMappings(schemeMappingsData as SchemeMappingEntry[]);
  }
}

type SchemeMappingEntry = {
  source_scheme: SchemeKey;
  target_scheme: SchemeKey;
  source_code: string;
  target_code: string;
  is_common: boolean;
  mapping_source: string;
};

async function seedTable(table: string, data: RawEntry[]): Promise<void> {
  if (!db) return;
  // Explicit BEGIN/COMMIT avoids withTransactionAsync nesting issues on web SQLite
  await db.runAsync('BEGIN');
  try {
    await db.runAsync(`DELETE FROM ${table}`);
    for (const item of data) {
      await db.runAsync(
        `INSERT OR REPLACE INTO ${table} (code, name_en, name_he) VALUES (?, ?, ?)`,
        [item.code, item.name_en, item.name_he ?? null]
      );
    }
    await db.runAsync('COMMIT');
  } catch (e) {
    await db.runAsync('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function seedSchemeMappings(data: SchemeMappingEntry[]): Promise<void> {
  if (!db) return;
  await db.runAsync('BEGIN');
  try {
    await db.runAsync('DELETE FROM scheme_mappings');
    for (const item of data) {
      await db.runAsync(
        `INSERT OR REPLACE INTO scheme_mappings
           (source_scheme, target_scheme, source_code, target_code, is_common, mapping_source)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          item.source_scheme,
          item.target_scheme,
          item.source_code,
          item.target_code,
          item.is_common ? 1 : 0,
          item.mapping_source,
        ]
      );
    }
    await db.runAsync('COMMIT');
  } catch (e) {
    await db.runAsync('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function seedCrosswalk(data: GemRow[]): Promise<void> {
  if (!db) return;
  await db.runAsync('BEGIN');
  try {
    await db.runAsync('DELETE FROM icd9_to_icd10_gem');
    const chunkSize = 200;
    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values: (string | number | null)[] = [];
      for (const item of chunk) {
        values.push(
          item.direction,
          item.icd9_code,
          item.icd10_code,
          item.cardinality,
          item.is_one_to_one ? 1 : 0,
          item.is_one_to_many ? 1 : 0,
          item.is_many_to_one ? 1 : 0,
          item.approximate ? 1 : 0,
          item.combination ? 1 : 0,
          item.scenario ?? '',
          item.choice ?? '',
        );
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO icd9_to_icd10_gem
           (direction, icd9_code, icd10_code, cardinality, is_one_to_one, is_one_to_many,
            is_many_to_one, approximate, combination, scenario, choice)
         VALUES ${placeholders}`,
        values
      );
    }
    await db.runAsync('COMMIT');
  } catch (e) {
    await db.runAsync('ROLLBACK').catch(() => {});
    throw e;
  }
}

/** Lazily seed a scheme on first access. Serialised via seedingQueue to prevent
 *  concurrent transactions (SQLite only allows one write transaction at a time). */
export async function ensureSchemeSeeded(scheme: SchemeKey): Promise<void> {
  if (seededSchemes.has(scheme)) return;
  // Chain onto the queue — waits for any in-progress seeding to finish first
  seedingQueue = seedingQueue.then(async () => {
    if (seededSchemes.has(scheme)) return; // already seeded while we waited
    const d = getDB();
    const flag = await d.getFirstAsync<{ value: string }>(
      'SELECT value FROM meta WHERE key = ?',
      [`seeded_${scheme}`]
    );
    if (flag?.value === '1') {
      seededSchemes.add(scheme);
      return;
    }
    const data = await VOCABULARY_LOADERS[scheme]();
    await seedTable(scheme, data);
    await d.runAsync(
      'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
      [`seeded_${scheme}`, '1']
    );
    seededSchemes.add(scheme);
  });
  return seedingQueue;
}

export function getDB(): SQLite.SQLiteDatabase {
  if (!db) throw new Error('DB not initialized — call initDB() first');
  return db;
}

/** Load ALL entries from a scheme (for building fuse.js index).
 *  Lazily seeds the scheme into SQLite on first call — subsequent calls are instant. */
export async function getAllEntries(scheme: SchemeKey): Promise<RawEntry[]> {
  await ensureSchemeSeeded(scheme);
  const d = getDB();
  return d.getAllAsync<RawEntry>(`SELECT code, name_en, name_he FROM ${scheme}`);
}
