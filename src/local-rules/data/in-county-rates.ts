/**
 * Indiana county income tax rates, 2024 to 2026 (WP-L2), loaded on demand by the IN.county module
 * (src/local-rules/in-county.ts).
 *
 * Each year is the "Indiana County Income Tax Rates and County Codes" chart printed on the back of that year's Schedule
 * CT-40 (the same chart is on Schedule CT-40PNR and Form IT-40RNR): the rate of each county on January 1, which is the
 * rate for the whole tax year, for residents (county where they lived on January 1) and for nonresidents (county of
 * principal work on January 1) alike. Rates are listed in county code order, 01 Adams to 92 Whitley.
 *
 * Read 2026-12-04 on forms.in.gov: 2024 CT-40 (Download.aspx?id=16337), 2025 CT-40 (id=16902), 2026 CT-40 (id=17279).
 * Checked against the 2025 IT-40RNR chart (id=16925, all 92 equal), the 2026 CT-40PNR chart (id=17281, all 92 equal) and
 * Departmental Notice #1 effective October 1, 2026 (www.in.gov/dor/files/dn01.pdf): 91 counties equal the 2026 chart;
 * Boone is .0171 there, marked as changed after January 1, 2026 (the 2026 chart's .017025 is the January 1 rate).
 */
import type { RateTable } from '../tables.js';

export interface InCountyRateData {
  /** Rates by tax year, index 0 = county code 01 (Adams) ... index 91 = county code 92 (Whitley). */
  years: Record<number, number[]>;
}

export const TABLE: RateTable<InCountyRateData> = {
  id: 'in-county-rates',
  title: 'Indiana county income tax rates (Schedule CT-40 chart)',
  sources: [
    'https://forms.in.gov/Download.aspx?id=16337',
    'https://forms.in.gov/Download.aspx?id=16902',
    'https://forms.in.gov/Download.aspx?id=17279',
  ],
  retrieved: '2026-12-04',
  data: {
    years: {
      2024: [.016, .0159, .0175, .0179, .025, .017, .025234, .022733, .0295, .02, .0235, .0265, .0165, .015, .014, .024875, .0213, .015, .012, .02, .026325, .0139, .021, .017, .0273, .009, .0255, .0215, .011, .0194, .01, .017, .01855, .0195, .0195, .021, .02864, .0245, .0103, .025, .014, .017, .01, .0165, .015, .0145, .0175, .0225, .0202, .0125, .025, .0254, .02035, .0265, .0272, .01, .0175, .02, .0175, .025, .0265, .014, .012, .005, .0145, .0285, .023, .03, .0238, .021, .0175, .0216, .016, .008, .0171, .0199, .017, .0125, .0128, .026, .02, .0125, .015, .02, .029, .0212, .01, .02, .0125, .021, .0232, .016829],
      2025: [.016, .0159, .0175, .0179, .025, .017, .025234, .022733, .0295, .02, .0235, .0265, .0165, .015, .014, .0245, .0213, .015, .012, .02, .0282, .0189, .021, .017, .0288, .013, .0255, .0215, .011, .0194, .01, .017, .0202, .0195, .0195, .021, .02864, .025, .0103, .025, .014, .017, .01, .0165, .015, .0145, .0175, .0225, .0202, .0125, .025, .0254, .0214, .0265, .0272, .01, .0175, .02, .0175, .025, .0265, .014, .012, .005, .0145, .0285, .023, .03, .0238, .0215, .0175, .0216, .016, .008, .0171, .0199, .017, .0145, .0128, .026, .02, .0125, .015, .02, .029, .0212, .01, .02, .0125, .021, .0232, .016829],
      2026: [.016, .0159, .0175, .0179, .025, .017025, .025234, .024733, .0295, .02, .0235, .0265, .0165, .015, .014, .0245, .0213, .015, .012, .02, .0282, .0189, .021, .017, .0288, .013, .0275, .0235, .011, .0194, .01, .017, .0202, .0235, .0195, .021, .02864, .025, .0103, .025, .014, .017, .01, .0165, .015, .0145, .0175, .0225, .0202, .0125, .025, .0254, .0214, .0265, .0272, .01, .0175, .02, .0175, .025, .0265, .014, .012, .005, .0145, .0285, .023, .03, .0238, .0215, .0175, .0216, .017, .008, .0171, .0199, .017, .0145, .0128, .026, .0275, .0125, .015, .02, .029, .0212, .01, .02, .0125, .021, .0232, .016829],
    },
  },
};
