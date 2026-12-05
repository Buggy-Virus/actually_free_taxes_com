/**
 * City and School District of Philadelphia income tax rates, 2024 to 2026 (WP-L2), loaded on demand by the Philadelphia
 * modules (src/local-rules/pa-philadelphia.ts): the Wage / Earnings Tax by period (the rate changes each July 1, so a
 * calendar year has two), the Net Profits Tax by tax year, the School Income Tax by tax year, and the income-based rate
 * for people approved for Pennsylvania tax forgiveness (PA-40 Schedule SP).
 *
 * Read 2026-12-04 on phila.gov: the Department of Revenue "Tax rate schedule" (www.phila.gov/documents/tax-rate-schedule/,
 * "Tax Rate History ... Revised June 11, 2026": Wage Tax and Earnings Tax, Net Profit Tax, School Income Tax). Checked
 * against the Earnings Tax page (rates by effective date July 1, 2022 to July 1, 2026, and "The reduced rate for
 * qualifying residents and non-residents is 1.5000% (0.015000) since Tax Year 2020"), the Net Profits Tax page (2024 and
 * 2025 rates, income-based 1.5%), the School Income Tax page (2024 3.75%, 2025 3.74%), and the rates printed on the
 * 2024 and 2025 Earnings Tax returns (lines 6, 9, 12, 15), the 2025 NPT return (lines 2, 4, 7, 9) and the 2025 SIT
 * return (line 12): all equal.
 */
import type { RateTable } from '../tables.js';

export interface PhiladelphiaRateData {
  /** Wage Tax and Earnings Tax rates (fractions) by the date each took effect (YYYY-MM-DD), oldest first. */
  wageTaxPeriods: { effective: string; resident: number; nonresident: number }[];
  /** Net Profits Tax rates (fractions) by tax year. */
  netProfitsTaxByYear: Record<number, { resident: number; nonresident: number }>;
  /** School Income Tax rate (fraction) by tax year. */
  schoolIncomeTaxByYear: Record<number, number>;
  /** Income-based rate for Wage, Earnings and Net Profits Tax (Schedule SP approved), since tax year 2020. */
  incomeBasedRate: number;
}

export const TABLE: RateTable<PhiladelphiaRateData> = {
  id: 'pa-philadelphia-rates',
  title: 'Philadelphia Wage, Earnings, Net Profits and School Income Tax rates (Department of Revenue tax rate history)',
  sources: [
    'https://www.phila.gov/documents/tax-rate-schedule/',
    'https://www.phila.gov/services/payments-assistance-taxes/income-taxes/earnings-tax-employees/',
    'https://www.phila.gov/services/payments-assistance-taxes/business-taxes/net-profits-tax/',
    'https://www.phila.gov/services/payments-assistance-taxes/income-taxes/school-income-tax/',
  ],
  retrieved: '2026-12-04',
  data: {
    wageTaxPeriods: [
      { effective: '2023-07-01', resident: 0.0375, nonresident: 0.0344 },
      { effective: '2025-07-01', resident: 0.0374, nonresident: 0.0343 },
      { effective: '2026-07-01', resident: 0.03735, nonresident: 0.03425 },
    ],
    netProfitsTaxByYear: {
      2024: { resident: 0.0375, nonresident: 0.0344 },
      2025: { resident: 0.0374, nonresident: 0.0343 },
      2026: { resident: 0.03735, nonresident: 0.03425 },
    },
    schoolIncomeTaxByYear: { 2024: 0.0375, 2025: 0.0374, 2026: 0.03735 },
    incomeBasedRate: 0.015,
  },
};
