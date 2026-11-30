/**
 * The qualified business income deduction (Form 1040 line 13a; 2026 line 13b), WP-F6: Form 8995 when taxable income
 * before the deduction is at or below the threshold, otherwise Form 8995-A with Schedule A (specified service trades or
 * businesses) and Schedule C (loss netting and carryforward).
 *
 * Sources, read 2026-11-29:
 * - Form 8995 for 2024 ($191,950 / $383,900), 2025 ($197,300 / $394,600) and 2026 (draft created 5/1/26: $201,750,
 *   $201,775 if married filing separately, $403,500 if married filing jointly), lines 1-17 (2026: line 16 minimum
 *   deduction, line 17 the greater of lines 15 and 16, carryforwards on lines 18-19).
 * - Instructions for Form 8995 (2026 draft), line 16: "Enter $400 if your active qualified business income is at least
 *   $1,000"; active means a trade or business in which you materially participate (section 469(h)); passive income does
 *   not count.
 * - Form 8995-A for 2024, 2025 and 2026 (draft 5/26/26): Part II lines 2-16, Part III lines 17-26 (phase-in range
 *   $50,000 / $100,000; 2026 $75,000 / $150,000), Part IV lines 27-40 (2026 lines 27-42 with the line 40 minimum).
 *   Schedule A (Form 8995-A) 2025 and 2026 draft: applicable percentage = 100% - (taxable income - threshold) / range,
 *   applied to an SSTB's QBI, W-2 wages and UBIA; an SSTB above the range has none. Instructions for Form 8995-A
 *   (2025), Schedule C: a qualified business loss is apportioned among the businesses with QBI in proportion to their
 *   QBI; a business left with zero or less has no W-2 wages or UBIA; a net loss carries forward.
 * The threshold column is "married filing jointly" or everyone else, so a qualifying surviving spouse uses the single
 * figure.
 */
import { TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface QbiYearRules {
  threshold: number;
  thresholdMfs: number;
  thresholdJoint: number;
  range: number;
  rangeJoint: number;
  /** 2026+: $400 when active QBI is at least $1,000. */
  minimum: { minActiveQbi: number; minDeduction: number } | null;
}

export const QBI_RULES: Record<TaxYear, QbiYearRules> = {
  2024: { threshold: 191950, thresholdMfs: 191950, thresholdJoint: 383900, range: 50000, rangeJoint: 100000, minimum: null },
  2025: { threshold: 197300, thresholdMfs: 197300, thresholdJoint: 394600, range: 50000, rangeJoint: 100000, minimum: null },
  2026: { threshold: 201750, thresholdMfs: 201775, thresholdJoint: 403500, range: 75000, rangeJoint: 150000, minimum: { minActiveQbi: 1000, minDeduction: 400 } },
};

export interface QbiBusiness {
  name: string;
  qbi: number; // QBI or (loss), after the deductions attributable to it
  w2Wages: number;
  ubia: number;
  sstb: boolean;
  /** Materially participated (counts toward the 2026 minimum deduction). */
  active: boolean;
}

export interface QbiInput {
  year: TaxYear;
  status: 'joint' | 'mfs' | 'other';
  businesses: QbiBusiness[];
  /** Form 8995 line 6 / Form 8995-A line 28: qualified REIT dividends (PTP income has no input). */
  reitPtp: number;
  /** Prior-year qualified business net loss carryforward and REIT / PTP loss carryforward, as positive amounts. */
  priorQbiLoss: number;
  priorReitPtpLoss: number;
  taxableIncomeBeforeQbi: number;
  /** Net capital gain increased by qualified dividends (Form 8995 line 12). */
  netCapitalGainPlusQd: number;
}

export interface QbiBusinessResult extends QbiBusiness {
  /** Part II lines 2-13 (Form 8995-A) for this business. */
  lines: Record<string, number>;
}

export interface QbiResult {
  form: '8995' | '8995-A';
  lines: Record<string, number>;
  businesses: QbiBusinessResult[];
  deduction: number;
  /** Carryforwards to next year, as positive amounts. */
  qbiLossCarryforward: number;
  reitPtpLossCarryforward: number;
  notes: string[];
}

export function computeQbiDeduction(i: QbiInput): QbiResult {
  const R = QBI_RULES[i.year];
  const threshold = i.status === 'joint' ? R.thresholdJoint : (i.status === 'mfs' ? R.thresholdMfs : R.threshold);
  const range = i.status === 'joint' ? R.rangeJoint : R.range;
  const ti = r2(Math.max(0, i.taxableIncomeBeforeQbi));
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const activeQbi = r2(i.businesses.filter(b => b.active).reduce((t, b) => t + b.qbi, 0));
  const minimum = R.minimum && activeQbi >= R.minimum.minActiveQbi ? R.minimum.minDeduction : 0;

  if (ti <= threshold) {
    // Form 8995.
    L['2'] = r2(i.businesses.reduce((t, b) => t + b.qbi, 0));
    L['3'] = -r2(Math.max(0, i.priorQbiLoss));
    L['4'] = r2(Math.max(0, L['2'] + L['3']));
    L['5'] = r2(L['4'] * 0.20);
    L['6'] = r2(i.reitPtp);
    L['7'] = -r2(Math.max(0, i.priorReitPtpLoss));
    L['8'] = r2(Math.max(0, L['6'] + L['7']));
    L['9'] = r2(L['8'] * 0.20);
    L['10'] = r2(L['5'] + L['9']);
    L['11'] = ti;
    L['12'] = r2(Math.max(0, i.netCapitalGainPlusQd));
    L['13'] = r2(Math.max(0, L['11'] - L['12']));
    L['14'] = r2(L['13'] * 0.20);
    L['15'] = Math.min(L['10'], L['14']);
    let deduction = L['15'];
    if (R.minimum) {
      L['16'] = minimum;
      L['17'] = Math.max(L['15'], L['16']);
      deduction = L['17'];
    }
    const qbiCarry = Math.min(0, r2(L['2'] + L['3']));
    const reitCarry = Math.min(0, r2(L['6'] + L['7']));
    return { form: '8995', lines: L, businesses: i.businesses.map(b => ({ ...b, lines: {} })), deduction, qbiLossCarryforward: -qbiCarry, reitPtpLossCarryforward: -reitCarry, notes };
  }

  // Form 8995-A. Schedule A: an SSTB counts only at the applicable percentage, and not at all above the range.
  const overRange = ti >= threshold + range;
  const applicable = Math.max(0, 1 - (ti - threshold) / range);
  const rows = i.businesses.map(b => {
    if (!b.sstb) return { ...b };
    if (overRange) notes.push(`${b.name}: a specified service trade or business above the phase-in range gives no deduction.`);
    const pct = overRange ? 0 : applicable;
    return { ...b, qbi: r2(b.qbi * pct), w2Wages: r2(b.w2Wages * pct), ubia: r2(b.ubia * pct) };
  });
  // Schedule C: losses (and the prior-year carryforward) apportioned to the businesses with QBI, in proportion to it.
  const positive = rows.filter(b => b.qbi > 0);
  const posTotal = r2(positive.reduce((t, b) => t + b.qbi, 0));
  const lossTotal = r2(rows.filter(b => b.qbi < 0).reduce((t, b) => t - b.qbi, 0) + Math.max(0, i.priorQbiLoss));
  const net = r2(posTotal - lossTotal);
  const businesses: QbiBusinessResult[] = rows.map(b => {
    const adjusted = b.qbi <= 0 ? 0 : (net <= 0 ? 0 : r2(b.qbi - lossTotal * b.qbi / posTotal));
    const P: Record<string, number> = {};
    P['2'] = adjusted;
    P['3'] = r2(adjusted * 0.20);
    const wages = adjusted > 0 ? b.w2Wages : 0;
    const ubia = adjusted > 0 ? b.ubia : 0;
    P['4'] = wages;
    P['5'] = r2(wages * 0.50);
    P['6'] = r2(wages * 0.25);
    P['7'] = ubia;
    P['8'] = r2(ubia * 0.025);
    P['9'] = r2(P['6'] + P['8']);
    P['10'] = Math.max(P['5'], P['9']);
    P['11'] = Math.min(P['3'], P['10']);
    P['12'] = 0;
    // Part III, the phased-in reduction, within the range when line 10 is less than line 3.
    if (!overRange && P['10'] < P['3']) {
      P['17'] = P['3'];
      P['18'] = P['10'];
      P['19'] = r2(P['17'] - P['18']);
      P['20'] = ti;
      P['21'] = threshold;
      P['22'] = r2(P['20'] - P['21']);
      P['23'] = range;
      P['24'] = P['22'] / P['23'];
      P['25'] = r2(P['19'] * P['24']);
      P['26'] = r2(P['17'] - P['25']);
      P['12'] = P['26'];
    }
    P['13'] = Math.max(P['11'], P['12']);
    P['15'] = P['13'];
    return { ...b, lines: P };
  });
  L['16'] = r2(businesses.reduce((t, b) => t + b.lines['15'], 0));
  L['27'] = L['16'];
  L['28'] = r2(i.reitPtp);
  L['29'] = -r2(Math.max(0, i.priorReitPtpLoss));
  L['30'] = r2(Math.max(0, L['28'] + L['29']));
  L['31'] = r2(L['30'] * 0.20);
  L['32'] = r2(L['27'] + L['31']);
  L['33'] = ti;
  L['34'] = r2(Math.max(0, i.netCapitalGainPlusQd));
  L['35'] = r2(Math.max(0, L['33'] - L['34']));
  L['36'] = r2(L['35'] * 0.20);
  L['37'] = Math.min(L['32'], L['36']);
  L['39'] = L['37'];
  let deduction = L['39'];
  if (R.minimum) {
    L['40'] = minimum;
    L['41'] = Math.max(L['39'], L['40']);
    deduction = L['41'];
  }
  if (net < 0) notes.push(`A qualified business net loss of ${(-net).toLocaleString('en-US')} carries forward to next year.`);
  return { form: '8995-A', lines: L, businesses, deduction, qbiLossCarryforward: net < 0 ? -net : 0, reitPtpLossCarryforward: -Math.min(0, r2(L['28'] + L['29'])), notes };
}
