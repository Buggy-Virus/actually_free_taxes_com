/**
 * Schedule 8812 (child tax credit, credit for other dependents, additional child tax credit) and the earned income
 * credit (Form 1040 line 27a), WP-F3. Who counts for each credit comes from src/household.ts (WP-F1); this module
 * does the line-by-line arithmetic.
 *
 * Sources, read 2026-11-29:
 * - Schedule 8812 and its instructions for 2024 (irs-prior), 2025 (irs-prior f1040s8--2025, i1040s8 Jan 23, 2026) and
 *   2026 (draft form f1040s8--dft and draft instructions i1040s8--dft): Parts I, II-A, II-B, Credit Limit Worksheets A
 *   and B, the Earned Income Chart and Earned Income Worksheet, the Additional Medicare Tax and RRTA Tax Worksheet.
 * - Form 1040 instructions, lines 27a-27c, for 2024, 2025 and 2026 (draft of Nov 24, 2026): Steps 1 to 6,
 *   Worksheets A and B, Definitions and Special Rules, and the EIC Table.
 * - Pub. 596 for 2024 and 2025 (and the 2026 draft): Worksheet 1 (investment income), the detailed examples.
 * - Rev. Proc. 2023-34 sec. 3.06, Rev. Proc. 2024-40 sec. 3.06 and Rev. Proc. 2025-32 sec. 4.06: earned income amount,
 *   maximum credit, threshold phaseout amount and completed phaseout amount, joint and other filers.
 */

/** One column group of the EIC (one number of qualifying children), as the Rev. Proc. tables give it. */
export interface EicColumn {
  /** Earned income at which the phase-in reaches the maximum ("Earned Income Amount"). */
  earnedIncomeAmount: number;
  maxCredit: number;
  /** IRC §32(b)(1): 7.65%, 34%, 40%, 45% by number of children (0, 1, 2, 3 or more). */
  phaseInRate: number;
  /** IRC §32(b)(1): 7.65%, 15.98%, 21.06%, 21.06%. */
  phaseOutRate: number;
  /** "Threshold Phaseout Amount": married filing jointly, and all other filing statuses. */
  thresholdJoint: number;
  thresholdOther: number;
  /** "Completed Phaseout Amount": the credit is zero at or above it. */
  completedJoint: number;
  completedOther: number;
}

export interface EicParams {
  /** IRC §32(i): no credit if investment income is more than this. */
  investmentIncomeLimit: number;
  byChildren: Record<0 | 1 | 2 | 3, EicColumn>;
}

const EIC_PHASE_IN = [0.0765, 0.34, 0.40, 0.45];
const EIC_PHASE_OUT = [0.0765, 0.1598, 0.2106, 0.2106];

/**
 * Build the EIC parameters from a Rev. Proc. table. Each array is in the order no child, one, two, three or more.
 * The rates are statutory; only the dollar amounts are indexed.
 */
export function eicParams(
  investmentIncomeLimit: number,
  earnedIncomeAmount: number[],
  maxCredit: number[],
  thresholdJoint: number[],
  completedJoint: number[],
  thresholdOther: number[],
  completedOther: number[]
): EicParams {
  const col = (i: 0 | 1 | 2 | 3): EicColumn => ({
    earnedIncomeAmount: earnedIncomeAmount[i], maxCredit: maxCredit[i],
    phaseInRate: EIC_PHASE_IN[i], phaseOutRate: EIC_PHASE_OUT[i],
    thresholdJoint: thresholdJoint[i], thresholdOther: thresholdOther[i],
    completedJoint: completedJoint[i], completedOther: completedOther[i],
  });
  return { investmentIncomeLimit, byChildren: { 0: col(0), 1: col(1), 2: col(2), 3: col(3) } };
}

/** The EIC Table row that holds an amount: "At least $1 but less than $50", then $50 rows. null below $1. */
export function eicTableRow(amount: number): { atLeast: number; lessThan: number } | null {
  if (!(amount >= 1)) return null;
  if (amount < 50) return { atLeast: 1, lessThan: 50 };
  const atLeast = Math.floor(amount / 50) * 50;
  return { atLeast, lessThan: atLeast + 50 };
}

/**
 * The credit the EIC Table shows for an amount (earned income or AGI). The table is generated, not stored:
 * - each row's entry is the credit at the row's midpoint, rounded to whole dollars;
 * - a row that contains the completed phaseout amount uses the midpoint of the part below it (the table's footnotes,
 *   for example 2024 "at least $18,550 but less than $18,591 ... your credit is $2"), and nothing at or above it;
 * - a row that strictly contains the earned income amount or the threshold phaseout amount shows the maximum credit.
 * When this was written the generated table matched every printed entry of the 2024, 2025 and 2026 (draft) EIC Tables
 * (1,337, 1,374 and 1,405 rows, eight columns each) and every footnote.
 */
export function eicFromTable(amount: number, col: EicColumn, joint: boolean): number {
  const row = eicTableRow(amount);
  if (!row) return 0;
  const threshold = joint ? col.thresholdJoint : col.thresholdOther;
  const completed = joint ? col.completedJoint : col.completedOther;
  if (amount >= completed || row.atLeast >= completed) return 0;
  const inside = (k: number) => row.atLeast < k && k < row.lessThan;
  if (inside(col.earnedIncomeAmount) || inside(threshold)) return col.maxCredit;
  const x = (row.atLeast + Math.min(row.lessThan, completed)) / 2;
  let credit = Math.min(col.phaseInRate * x, col.maxCredit);
  if (x > threshold) credit = Math.min(credit, col.maxCredit - col.phaseOutRate * (x - threshold));
  return Math.max(0, Math.floor(credit + 0.5));
}

// ---------------------------------------------------------------------------------------------------------------------
// Earned income credit (Form 1040 line 27a)
// ---------------------------------------------------------------------------------------------------------------------

export type CreditDisallowance = 'none' | 'form8862' | 'banned';

export interface EicInput {
  year: number;
  joint: boolean;
  /** Filing status is married filing separately, or head of household while married at the end of the year. */
  marriedNotJoint: boolean;
  params: EicParams;
  /** Form 1040 line 11 (11b from 2025). */
  agi: number;
  /** Step 5 line 3 (line 1z less Medicaid waiver payments not included). */
  wages: number;
  /** Worksheet B lines 1e and 2c: net self-employment profit less the Schedule 1 line 15 deduction. */
  selfEmployment: number;
  selfEmployed: boolean;
  /** Nontaxable combat pay (W-2 box 12 code Q) for each spouse; each may elect to include it separately. */
  combatPay: number[];
  /** Pub. 596 Worksheet 1 line 14 / Step 2 question 1. */
  investmentIncome: number;
  /** Step 3 question 1: at least one child meets the conditions to be a qualifying child (with or without an SSN). */
  hasQualifyingChild: boolean;
  /** Qualifying children who have valid SSNs: the EIC Table column. */
  childrenWithSsn: number;
  filerSsnOk: boolean;
  files2555: boolean;
  /** Step 1 question 4: the filer or spouse was a nonresident alien for part of the year, without the election. */
  nonresidentAlien: boolean;
  /** Step 3 questions 4 and 5: lived apart the last 6 months, or legally separated under a written agreement and apart at year end. */
  separatedSpouseRule: boolean;
  /** Step 3 question 6 / Step 4 question 5. */
  qualifyingChildOfAnother: boolean;
  /** Step 4 question 6. */
  canBeClaimedAsDependent: boolean;
  /** Step 4 question 2: true, false, or null when no birth date was given. */
  ageTest: boolean | null;
  /** Step 4 question 3. */
  mainHomeInUnitedStates: boolean;
  disallowance: CreditDisallowance;
  /** Form 1040 line 27c: "Check the box on line 27c if you do not want to claim the earned income credit". */
  declined?: boolean;
}

export interface EicResult {
  credit: number;
  allowed: boolean;
  /** Why the credit is zero (the step that stopped it), or facts the user should know. */
  notes: string[];
  worksheet: 'A' | 'B';
  childrenColumn: 0 | 1 | 2 | 3;
  earnedIncome: number;
  /** Combat pay elected into earned income (Form 1040 line 1i). */
  combatPayElected: number;
  /** Form 1040 line 27b (2024: "Clergy" next to line 27): Schedule SE line 2 holds pay that is also on line 1z. */
  ministerFilingScheduleSE?: boolean;
  investmentIncome: number;
  /** Worksheet A lines 1, 2, 3, 5, 6 (Worksheet B lines 6, 7, 8, 10, 11). */
  lines: { earnedIncome: number; creditOnEarnedIncome: number; agi: number; creditOnAgi: number | null; credit: number };
}

/** Step 4 question 2: born after December 31 of (year - 65) and before January 2 of (year - 24). */
export function eicAgeTest(year: number, dobs: (string | undefined)[]): boolean | null {
  const known = dobs.filter(d => /^\d{4}-\d{2}-\d{2}$/.test((d || '').trim())).map(d => (d as string).trim());
  if (!known.length) return null;
  // The instructions' date range, read literally: 2025 "born after December 31, 1960, and before January 2, 2001".
  const ok = known.some(d => d > `${year - 65}-12-31` && d < `${year - 24}-01-02`);
  if (ok) return true;
  return known.length < dobs.length ? null : false;
}

export function computeEic(inp: EicInput): EicResult {
  const notes: string[] = [];
  const childrenColumn = Math.min(3, Math.max(0, inp.childrenWithSsn)) as 0 | 1 | 2 | 3;
  const col = inp.params.byChildren[childrenColumn];
  const worksheet: 'A' | 'B' = inp.selfEmployed ? 'B' : 'A';
  const base = Math.round((inp.wages + inp.selfEmployment) * 100) / 100;
  const zero = (why: string | null): EicResult => {
    if (why) notes.push(why);
    return {
      credit: 0, allowed: false, notes, worksheet, childrenColumn, earnedIncome: base, combatPayElected: 0,
      investmentIncome: inp.investmentIncome,
      lines: { earnedIncome: base, creditOnEarnedIncome: 0, agi: inp.agi, creditOnAgi: null, credit: 0 },
    };
  };

  if (inp.declined) return zero('EIC: you chose not to claim the earned income credit (Form 1040 line 27c).');
  // Step 1
  if (!inp.filerSsnOk) return zero('EIC: you (and your spouse on a joint return) need an SSN that allows work, issued by the return due date (Step 1, question 2).');
  if (inp.files2555) return zero('EIC: you can\'t take the credit if you file Form 2555 (foreign earned income) (Step 1, question 3).');
  if (inp.nonresidentAlien) return zero('EIC: a filer or spouse who was a nonresident alien for part of the year can take the credit only on a joint return with the election to be treated as U.S. residents (Step 1, question 4).');
  // Step 2
  if (inp.investmentIncome > inp.params.investmentIncomeLimit) {
    return zero(`EIC: investment income of $${Math.round(inp.investmentIncome).toLocaleString('en-US')} is more than $${inp.params.investmentIncomeLimit.toLocaleString('en-US')} (Step 2).`);
  }
  // Step 3 (a qualifying child) or Step 4 (no qualifying child)
  if (inp.hasQualifyingChild) {
    if (!inp.joint) {
      if (inp.marriedNotJoint && !inp.separatedSpouseRule) {
        return zero('EIC: married and not filing jointly, so you need to have lived apart from your spouse for the last 6 months of the year, or be legally separated under a written separation agreement and not living together at year end (Step 3, questions 3 to 5).');
      }
      if (inp.qualifyingChildOfAnother) return zero('EIC: you can\'t take the credit if you could be the qualifying child of another person (Step 3, question 6).');
    }
    if (inp.childrenWithSsn === 0) notes.push('EIC: your qualifying child doesn\'t have a valid SSN, so the credit is figured as for a filer with no qualifying children.');
  } else {
    if (inp.marriedNotJoint) return zero('EIC: a married filer who files separately or as head of household needs a qualifying child (Step 4, question 1).');
    if (inp.ageTest === false) return zero(`EIC: with no qualifying child you (or your spouse on a joint return) must be at least 25 and under 65 at the end of ${inp.year} (Step 4, question 2).`);
    if (inp.ageTest === null) notes.push('EIC: no birth date was entered, so the age 25 to 64 test for filers without a qualifying child was not applied.');
    if (!inp.mainHomeInUnitedStates) return zero('EIC: with no qualifying child your main home (and your spouse\'s on a joint return) must have been in the United States for more than half the year (Step 4, question 3).');
    if (!inp.joint) {
      if (inp.qualifyingChildOfAnother) return zero('EIC: you can\'t take the credit if you could be the qualifying child of another person (Step 4, question 5).');
      if (inp.canBeClaimedAsDependent) return zero('EIC: you can\'t take the credit if someone else can claim you as a dependent (Step 4, question 6).');
    }
  }
  if (inp.disallowance === 'banned') return zero('EIC: you are in a 2-year or 10-year period in which you can\'t claim the credit after a disallowance.');

  // Steps 5 and 6. Each spouse may elect to include nontaxable combat pay; take the election that gives the larger credit.
  const joint = inp.joint;
  const threshold = joint ? col.thresholdJoint : col.thresholdOther;
  const figure = (earned: number) => {
    if (!(earned > 0)) return { onEarned: 0, onAgi: null as number | null, credit: 0 };
    const onEarned = eicFromTable(earned, col, joint);
    // Worksheet A lines 4 and 5 (Worksheet B lines 9 and 10).
    const same = Math.round(earned * 100) === Math.round(inp.agi * 100);
    const onAgi = same || inp.agi < threshold ? null : eicFromTable(inp.agi, col, joint);
    return { onEarned, onAgi, credit: onAgi === null ? onEarned : Math.min(onEarned, onAgi) };
  };
  const pays = inp.combatPay.filter(p => p > 0);
  let best = { elected: 0, earned: base, ...figure(base) };
  for (let mask = 1; mask < (1 << pays.length); mask++) {
    const elected = pays.reduce((s, p, i) => s + ((mask >> i) & 1 ? p : 0), 0);
    const earned = Math.round((base + elected) * 100) / 100;
    const r = figure(earned);
    if (r.credit > best.credit) best = { elected, earned, ...r };
  }
  if (!(best.earned > 0)) return zero(null);
  if (best.elected > 0) notes.push(`EIC: including $${best.elected.toLocaleString('en-US')} of nontaxable combat pay in earned income gives the larger credit (Form 1040 line 1i).`);
  if (inp.disallowance === 'form8862' && best.credit > 0) notes.push('EIC: after a past disallowance you must attach Form 8862 to claim the credit. This app does not prepare Form 8862.');
  return {
    credit: best.credit, allowed: best.credit > 0, notes, worksheet, childrenColumn, earnedIncome: best.earned,
    combatPayElected: best.elected, investmentIncome: inp.investmentIncome,
    lines: { earnedIncome: best.earned, creditOnEarnedIncome: best.onEarned, agi: inp.agi, creditOnAgi: best.onAgi, credit: best.credit },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Schedule 8812
// ---------------------------------------------------------------------------------------------------------------------

export interface Schedule8812Input {
  ctcPerChild: number; // line 5 multiplier: $2,000 (2024), $2,200 (2025, 2026)
  refundablePerChild: number; // line 16b multiplier: $1,700 (2024-2026)
  phaseoutThreshold: number; // line 9: $400,000 married filing jointly, $200,000 all others
  agi: number; // line 1
  excludedIncome: number; // line 2d: Puerto Rico income, Form 2555 lines 45 and 50, Form 4563 line 15
  ctcChildren: number; // line 4
  odcDependents: number; // line 6
  /** Credit Limit Worksheet A line 1 (Form 1040 line 18) and line 2 (Schedule 3 lines 1-4, 5b, 6d, 6f, 6l, 6m). */
  form1040Line18: number;
  creditsBeforeCtc: number;
  /** Credit Limit Worksheet A line 4 (from Credit Limit Worksheet B). */
  creditLimitWorksheetB: number;
  files2555: boolean;
  earnedIncome: number; // line 18a
  nontaxableCombatPay: number; // line 18b
  /** Line 21: withheld social security, Medicare and Additional Medicare taxes (Additional Medicare Tax and RRTA Tax Worksheet). */
  line21: number;
  /** Line 22: Schedule 1 line 15 + Schedule 2 lines 5, 6 and 13. */
  line22: number;
  /** Line 24: Form 1040 line 27a + Schedule 3 line 11. */
  line24: number;
  disallowance: CreditDisallowance;
}

export interface Schedule8812Result {
  /** Form 1040 line 19 (Schedule 8812 line 14), split for display into the child and other-dependent parts. */
  line14: number;
  childTaxCredit: number;
  otherDependentsCredit: number;
  /** Form 1040 line 28 (Schedule 8812 line 27). */
  additionalChildTaxCredit: number;
  partIIB: boolean;
  lines: Record<string, number>;
  notes: string[];
}

export function computeSchedule8812(inp: Schedule8812Input): Schedule8812Result {
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const r2 = (n: number) => Math.round(n * 100) / 100;
  L['1'] = inp.agi;
  L['2d'] = inp.excludedIncome;
  L['3'] = r2(L['1'] + L['2d']);
  L['4'] = inp.ctcChildren;
  L['5'] = L['4'] * inp.ctcPerChild;
  L['6'] = inp.odcDependents;
  L['7'] = L['6'] * 500;
  L['8'] = L['5'] + L['7'];
  L['9'] = inp.phaseoutThreshold;
  const over = L['3'] - L['9'];
  L['10'] = over > 0 ? Math.ceil(over / 1000) * 1000 : 0;
  L['11'] = L['10'] * 0.05;
  const result = (line14: number, ctcShare: number, actc: number, partIIB: boolean): Schedule8812Result => ({
    line14, childTaxCredit: Math.min(line14, ctcShare), otherDependentsCredit: r2(line14 - Math.min(line14, ctcShare)),
    additionalChildTaxCredit: actc, partIIB, lines: L, notes,
  });
  if (inp.disallowance === 'banned' && L['8'] > 0) {
    notes.push('Child tax credit: you are in a 2-year or 10-year period in which you can\'t claim the CTC, ACTC or ODC after a disallowance.');
    return result(0, 0, 0, false);
  }
  if (!(L['8'] > L['11'])) return result(0, 0, 0, false);
  L['12'] = r2(L['8'] - L['11']);
  // Credit Limit Worksheet A.
  L['clwa1'] = inp.form1040Line18;
  L['clwa2'] = inp.creditsBeforeCtc;
  L['clwa3'] = r2(Math.max(0, L['clwa1'] - L['clwa2']));
  L['clwa4'] = inp.creditLimitWorksheetB;
  L['13'] = r2(Math.max(0, L['clwa3'] - L['clwa4']));
  L['14'] = Math.min(L['12'], L['13']);
  // The phase-out reduces line 8 as a whole; for display the child tax credit takes line 12 first.
  const ctcShare = Math.min(L['5'], L['12']);
  if (inp.disallowance === 'form8862') notes.push('Child tax credit: after a past disallowance you must attach Form 8862 to claim the CTC, ACTC or ODC. This app does not prepare Form 8862.');

  // Part II-A.
  if (inp.files2555) {
    if (L['12'] > L['14'] && L['4'] > 0) notes.push('Additional child tax credit: not allowed when you file Form 2555 (Schedule 8812 Part II-A).');
    return result(L['14'], ctcShare, 0, false);
  }
  L['16a'] = r2(L['12'] - L['14']);
  L['16b'] = L['4'] * inp.refundablePerChild;
  if (!(L['16a'] > 0) || !(L['16b'] > 0)) return result(L['14'], ctcShare, 0, false);
  L['17'] = Math.min(L['16a'], L['16b']);
  L['18a'] = r2(Math.max(0, inp.earnedIncome));
  L['18b'] = inp.nontaxableCombatPay;
  L['19'] = L['18a'] > 2500 ? r2(L['18a'] - 2500) : 0;
  L['20'] = r2(L['19'] * 0.15);
  // "On line 16b, is the amount $5,100 or more?" (three or more children).
  if (L['16b'] < 3 * inp.refundablePerChild || L['20'] >= L['17']) {
    L['27'] = Math.min(L['17'], L['20']);
    return result(L['14'], ctcShare, L['27'], false);
  }
  // Part II-B.
  L['21'] = r2(inp.line21);
  L['22'] = r2(inp.line22);
  L['23'] = r2(L['21'] + L['22']);
  L['24'] = r2(inp.line24);
  L['25'] = r2(Math.max(0, L['23'] - L['24']));
  L['26'] = Math.max(L['20'], L['25']);
  L['27'] = Math.min(L['17'], L['26']);
  return result(L['14'], ctcShare, L['27'], true);
}
