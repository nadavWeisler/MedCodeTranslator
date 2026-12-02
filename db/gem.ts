/**
 * Official CMS FY2018 ICD-10-CM General Equivalence Mapping (GEM) helpers.
 *
 * The shipped file is a compact `cms-gem-v1` envelope produced by
 * `scripts/import_cms_gem.py`. This module expands it for SQLite seeding
 * and tests. It does not invent mappings.
 */

export type GemDirection = 'i9_to_i10' | 'i10_to_i9';

export type GemRow = {
  direction: GemDirection;
  icd9_code: string;
  icd10_code: string;
  cardinality: string;
  is_one_to_one: boolean;
  is_one_to_many: boolean;
  is_many_to_one: boolean;
  approximate: boolean;
  combination: boolean;
  scenario?: string;
  choice?: string;
};

export type CompactGemRow = [
  GemDirection,
  string,
  string,
  string,
  string,
  string?,
  string?,
];

export type CompactGemFile = {
  format: 'cms-gem-v1';
  source?: string;
  dataset_version?: string;
  source_sha256?: string;
  retrieved_at_utc?: string;
  row_count?: number;
  rows: CompactGemRow[];
};

export function expandCompactGemRow(item: CompactGemRow): GemRow {
  const [direction, icd9_code, icd10_code, cardinality, token, scenario, choice] = item;
  const combination = (token ?? '').includes('C');
  const row: GemRow = {
    direction,
    icd9_code,
    icd10_code,
    cardinality,
    is_one_to_one: cardinality === '1:1',
    is_one_to_many: cardinality === '1:many',
    is_many_to_one: cardinality === 'many:1',
    approximate: (token ?? '').includes('A'),
    combination,
  };
  if (combination && scenario != null && choice != null) {
    row.scenario = scenario;
    row.choice = choice;
  }
  return row;
}

export function expandGemFile(payload: CompactGemFile | GemRow[]): GemRow[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || payload.format !== 'cms-gem-v1' || !Array.isArray(payload.rows)) {
    throw new Error('GEM file must be a cms-gem-v1 envelope or a legacy array');
  }
  return payload.rows.map(expandCompactGemRow);
}

export const CMS_GEM_SOURCE_LABEL = 'CMS GEM 2018';
export const CMS_GEM_SOURCE_URL =
  'https://www.cms.gov/Medicare/Coding/ICD10/Downloads/2018-ICD-10-CM-General-Equivalence-Mappings.zip';
