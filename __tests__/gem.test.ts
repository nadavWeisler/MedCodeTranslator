import { expandGemFile, expandCompactGemRow, CMS_GEM_SOURCE_LABEL } from '../db/gem';
import { normalizeIcd9Code, icd9LookupVariants, icd10LookupVariants } from '../db/queries';

const fs = require('fs') as { readFileSync(path: string, encoding: string): string };

describe('CMS GEM compact format', () => {
  it('expands an exact 1:1 row', () => {
    const row = expandCompactGemRow(['i9_to_i10', '0010', 'A00.0', '1:1', '']);
    expect(row).toMatchObject({
      direction: 'i9_to_i10',
      icd9_code: '0010',
      icd10_code: 'A00.0',
      cardinality: '1:1',
      is_one_to_one: true,
      approximate: false,
      combination: false,
    });
  });

  it('expands an approximate combination row with scenario and choice', () => {
    const row = expandCompactGemRow(['i10_to_i9', '0031', 'A02.1', 'many:1', 'AC', '1', '2']);
    expect(row.approximate).toBe(true);
    expect(row.combination).toBe(true);
    expect(row.scenario).toBe('1');
    expect(row.choice).toBe('2');
    expect(row.is_many_to_one).toBe(true);
  });

  it('expands a cms-gem-v1 envelope', () => {
    const rows = expandGemFile({
      format: 'cms-gem-v1',
      rows: [
        ['i9_to_i10', '25000', 'E11.9', '1:1', 'A'],
        ['i10_to_i9', '25000', 'E11.9', '1:many', 'A'],
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].icd10_code).toBe('E11.9');
    expect(rows[0].approximate).toBe(true);
    expect(rows[1].direction).toBe('i10_to_i9');
  });

  it('does not invent a post-2018 Parkinson mapping', () => {
    // Official FY2018 GEM maps 3320 -> G20. G20 was later split (G20.A1, …)
    // and is not in the bundled FY2025 vocabulary. We must not invent G20.A1.
    const rows = expandGemFile({
      format: 'cms-gem-v1',
      rows: [['i9_to_i10', '3320', 'G20', '1:1', 'A']],
    });
    expect(rows[0].icd10_code).toBe('G20');
    expect(rows[0].icd10_code).not.toBe('G20.A1');
  });

  it('exposes the official source label', () => {
    expect(CMS_GEM_SOURCE_LABEL).toBe('CMS GEM 2018');
  });

  it('labels one ICD-9 source with several exclusive ICD-10 targets as 1:many', () => {
    const payload = JSON.parse(fs.readFileSync('data/vocabularies/icd9_to_icd10_gem.json', 'utf8')) as {
      rows: Array<[string, string, string, string, ...string[]]>;
    };
    const exclusive = payload.rows.filter(row => row[0] === 'i9_to_i10' && row[1] === '00845');
    expect(exclusive.map(row => [row[2], row[3]]).sort()).toEqual([
      ['A04.71', '1:many'],
      ['A04.72', '1:many'],
    ]);
    // 00589 also maps to A05.8, which another ICD-9 source shares, so that row is many:many.
    const shared = payload.rows.filter(row => row[0] === 'i9_to_i10' && row[1] === '00589');
    expect(shared.find(row => row[2] === 'A05.4')?.[3]).toBe('1:many');
    expect(shared.find(row => row[2] === 'A05.8')?.[3]).toBe('many:many');
  });
});

describe('code lookup variants used for GEM joins', () => {
  it('normalizes ICD-9 input to dotted form and keeps the undotted vocab form', () => {
    expect(normalizeIcd9Code('25000')).toBe('250.00');
    expect(icd9LookupVariants('250.00')).toEqual(expect.arrayContaining(['250.00', '25000']));
    expect(icd9LookupVariants('v5889')).toEqual(expect.arrayContaining(['V5889', 'v5889']));
  });

  it('accepts dotted and undotted ICD-10-CM codes', () => {
    expect(icd10LookupVariants('E11.9')).toEqual(expect.arrayContaining(['E11.9', 'E119']));
    expect(icd10LookupVariants('e119')).toEqual(expect.arrayContaining(['E11.9', 'E119']));
  });
});
