// queries.test.ts — tests for db/queries.ts with a mocked SQLite DB

// Mock the database module so no actual SQLite is used
const mockGetAllAsync = jest.fn();
const mockEnsureSchemeSeeded = jest.fn().mockResolvedValue(undefined);
jest.mock('../db/database', () => ({
  getDB: () => ({
    getAllAsync: mockGetAllAsync,
  }),
  ensureSchemeSeeded: (...args: unknown[]) => mockEnsureSchemeSeeded(...args),
}));

import { searchByScheme, getCrosswalkFromIcd9, getCrosswalkFromIcd10, crosswalkRowToConversion } from '../db/queries';
import type { CrosswalkRow } from '../db/queries';

describe('searchByScheme', () => {
  beforeEach(() => {
    mockGetAllAsync.mockReset();
  });

  it('returns results from the DB', async () => {
    const fakeResults = [
      { code: 'A10BA02', name_en: 'Metformin', name_he: null },
    ];
    mockGetAllAsync.mockResolvedValue(fakeResults);

    const results = await searchByScheme('atc5', 'metf');
    expect(results).toEqual(fakeResults);
  });

  it('passes LIKE query with % wildcards', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    await searchByScheme('icd10', 'E11');
    expect(mockGetAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('LIKE'),
      expect.arrayContaining(['%E11%'])
    );
  });

  it('queries the correct table for each scheme', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    const schemes = ['atc5', 'icd10', 'icd9', 'icd11', 'loinc', 'hcpcs', 'cvx'] as const;
    for (const scheme of schemes) {
      await searchByScheme(scheme, 'test');
      const callArg = mockGetAllAsync.mock.calls.at(-1)?.[0] as string;
      expect(callArg).toContain(`FROM ${scheme}`);
    }
  });

  it('trims whitespace from query', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    await searchByScheme('atc5', '  metformin  ');
    expect(mockGetAllAsync).toHaveBeenCalledWith(
      expect.any(String),
      expect.arrayContaining(['%metformin%'])
    );
  });

  it('returns empty array when DB returns no rows', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    const results = await searchByScheme('atc5', 'zzznomatch');
    expect(results).toEqual([]);
  });
});

describe('getCrosswalkFromIcd9', () => {
  beforeEach(() => {
    mockGetAllAsync.mockReset();
    mockEnsureSchemeSeeded.mockClear();
  });

  it('queries icd9_to_icd10_gem table with ICD-9 lookup variants', async () => {
    const fakeRows = [
      { icd9_code: '250.00', icd10_code: 'E11.9', cardinality: '1:1',
        is_one_to_one: 1, is_one_to_many: 0, is_many_to_one: 0 },
    ];
    mockGetAllAsync.mockResolvedValue(fakeRows);

    const result = await getCrosswalkFromIcd9('25000');
    expect(result).toEqual(fakeRows);
    expect(mockEnsureSchemeSeeded).toHaveBeenCalledWith('icd10');
    expect(mockGetAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('icd9_to_icd10_gem'),
      expect.arrayContaining(['25000', '250.00'])
    );
  });

  it('filters by icd9_code column with IN clause', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    await getCrosswalkFromIcd9('401.9');
    const sql = mockGetAllAsync.mock.calls.at(-1)?.[0] as string;
    expect(sql).toContain("WHERE gem.direction = 'i9_to_i10' AND gem.icd9_code IN");
  });

  it('returns empty array when no mapping exists', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    const result = await getCrosswalkFromIcd9('999.99');
    expect(result).toEqual([]);
  });
});

describe('getCrosswalkFromIcd10', () => {
  beforeEach(() => {
    mockGetAllAsync.mockReset();
    mockEnsureSchemeSeeded.mockClear();
  });

  it('queries icd9_to_icd10_gem table with the given ICD-10 code', async () => {
    const fakeRows = [
      { icd9_code: '250.00', icd10_code: 'E11.9', cardinality: '1:1',
        is_one_to_one: 1, is_one_to_many: 0, is_many_to_one: 0 },
    ];
    mockGetAllAsync.mockResolvedValue(fakeRows);

    const result = await getCrosswalkFromIcd10('E11.9');
    expect(result).toEqual(fakeRows);
    expect(mockEnsureSchemeSeeded).toHaveBeenCalledWith('icd9');
    expect(mockGetAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('icd9_to_icd10_gem'),
      expect.arrayContaining(['E11.9', 'E119'])
    );
    const sql = mockGetAllAsync.mock.calls.at(-1)?.[0] as string;
    expect(sql).toContain("WHERE gem.direction = 'i10_to_i9' AND gem.icd10_code IN");
  });

  it('filters by icd10_code column', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    await getCrosswalkFromIcd10('I10');
    const sql = mockGetAllAsync.mock.calls.at(-1)?.[0] as string;
    expect(sql).toContain("WHERE gem.direction = 'i10_to_i9' AND gem.icd10_code IN");
  });

  it('returns empty array when no mapping exists', async () => {
    mockGetAllAsync.mockResolvedValue([]);
    const result = await getCrosswalkFromIcd10('Z99.999');
    expect(result).toEqual([]);
  });
});

describe('crosswalkRowToConversion', () => {
  const base: CrosswalkRow = {
    direction: 'i9_to_i10',
    icd9_code: '3320',
    icd10_code: 'G20',
    target_name: null,
    cardinality: '1:1',
    is_one_to_one: 1,
    is_one_to_many: 0,
    is_many_to_one: 0,
    approximate: 1,
    combination: 0,
    scenario: '',
    choice: '',
  };

  it('keeps the official FY2018 target and marks it unavailable when the vocabulary has no name', () => {
    expect(crosswalkRowToConversion(base, 'icd9', '3320')).toMatchObject({
      targetCode: 'G20',
      approximate: true,
      combination: false,
      targetAvailable: false,
      mappingSource: 'CMS GEM 2018',
      relation: 'crosswalk',
    });
  });

  it('keeps combination scenario and choice, including zero', () => {
    const row = crosswalkRowToConversion({
      ...base,
      icd10_code: 'A02.1',
      target_name: 'Salmonella sepsis',
      combination: 1,
      scenario: '0',
      choice: '2',
      is_one_to_one: 0,
      is_many_to_one: 1,
      cardinality: 'many:1',
    }, 'icd9', '0031');
    expect(row.scenario).toBe('0');
    expect(row.choice).toBe('2');
    expect(row.combination).toBe(true);
    expect(row.targetAvailable).toBe(true);
  });
});
