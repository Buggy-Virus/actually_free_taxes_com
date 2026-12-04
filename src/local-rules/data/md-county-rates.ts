/**
 * Maryland county and Baltimore City income tax rates, 2024 to 2026 (WP-L1), loaded on demand by the MD.county module
 * (src/local-rules/md-county.ts).
 *
 * - 2024: Maryland 2024 Resident Booklet, Instruction 19, "2024 Local Tax Rate Chart" and the notes on Anne Arundel and
 *   Frederick counties; the 2024 Anne Arundel County tax table.
 * - 2025: Maryland 2025 Resident Booklet, Instruction 19, "2025 Local Tax Rate Chart" and the same notes; the 2025 Anne
 *   Arundel County tax table.
 * - 2026: no booklet yet. Comptroller of Maryland, Central Payroll Bureau memo "2026 Maryland State and Local Withholding
 *   Information", Attachment 1 "Local Income Tax Withholding Rates for 2026" (rates and the Anne Arundel and Frederick
 *   brackets), checked against the Department of Legislative Services table "Local Income Tax Rates in Maryland"
 *   (CY 2026 column).
 * Nonresidents (the special nonresident tax on Form 505, 2.25% all three years) are figured by the state module.
 */
import type { RateTable } from '../tables.js';

/** One county's rate for a year: a flat rate, Anne Arundel's graduated schedule, or Frederick's rate by income level. */
export type MdCountyRate =
  | { kind: 'flat'; rate: number }
  /** Marginal brackets (each rate on the income in it); `eicRate` is the rate worksheets 19B and 19C use. */
  | { kind: 'graduated'; single: { over: number; rate: number }[]; joint: { over: number; rate: number }[]; eicRate: number }
  /** One rate on all taxable net income, chosen by the income level (`upTo` inclusive; the last level has no limit). */
  | { kind: 'level'; single: { upTo: number; rate: number }[]; joint: { upTo: number; rate: number }[] };

export interface MdCountyRateData {
  /** Rates by tax year and county code (src/local-rules/md-county.ts MD_COUNTIES). */
  years: Record<number, Record<string, MdCountyRate>>;
}

const flat = (rate: number): MdCountyRate => ({ kind: 'flat', rate });
const frederick: MdCountyRate = {
  kind: 'level',
  single: [{ upTo: 25000, rate: 0.0225 }, { upTo: 50000, rate: 0.0275 }, { upTo: 150000, rate: 0.0296 }, { upTo: Infinity, rate: 0.032 }],
  joint: [{ upTo: 25000, rate: 0.0225 }, { upTo: 100000, rate: 0.0275 }, { upTo: 250000, rate: 0.0296 }, { upTo: Infinity, rate: 0.032 }],
};
const anneArundel = (middle: number): MdCountyRate => ({
  kind: 'graduated',
  single: [{ over: 0, rate: 0.027 }, { over: 50000, rate: middle }, { over: 400000, rate: 0.032 }],
  joint: [{ over: 0, rate: 0.027 }, { over: 75000, rate: middle }, { over: 480000, rate: 0.032 }],
  eicRate: 0.027,
});

const Y2025: Record<string, MdCountyRate> = {
  BALTIMORE_CITY: flat(0.032), ALLEGANY: flat(0.0303), ANNE_ARUNDEL: anneArundel(0.0294), BALTIMORE_COUNTY: flat(0.032),
  CALVERT: flat(0.032), CAROLINE: flat(0.032), CARROLL: flat(0.0303), CECIL: flat(0.0274), CHARLES: flat(0.0303),
  DORCHESTER: flat(0.033), FREDERICK: frederick, GARRETT: flat(0.0265), HARFORD: flat(0.0306), HOWARD: flat(0.032),
  KENT: flat(0.032), MONTGOMERY: flat(0.032), PRINCE_GEORGES: flat(0.032), QUEEN_ANNES: flat(0.032), ST_MARYS: flat(0.032),
  SOMERSET: flat(0.032), TALBOT: flat(0.024), WASHINGTON: flat(0.0295), WICOMICO: flat(0.032), WORCESTER: flat(0.0225),
};

export const TABLE: RateTable<MdCountyRateData> = {
  id: 'md-county-rates',
  title: 'Maryland county and Baltimore City income tax rates',
  sources: [
    'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2024/Resident-Booklet.pdf',
    'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf',
    'https://www.marylandcomptroller.gov/content/dam/mdcomp/md/state-payroll/memos/2026/2026-maryland-state-and-local-withholding-information.pdf',
    'https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf',
  ],
  retrieved: '2026-12-04',
  data: {
    years: {
      // 2024 chart: Calvert .0300, Cecil .0275, Dorchester .0320, St. Mary's .0300; Anne Arundel middle rate 2.81%.
      2024: { ...Y2025, CALVERT: flat(0.03), CECIL: flat(0.0275), DORCHESTER: flat(0.032), ST_MARYS: flat(0.03), ANNE_ARUNDEL: anneArundel(0.0281) },
      2025: Y2025,
      // 2026 (withholding memo Attachment 1): Allegany 3.20 and Kent 3.30; the rest as 2025.
      2026: { ...Y2025, ALLEGANY: flat(0.032), KENT: flat(0.033) },
    },
  },
};
