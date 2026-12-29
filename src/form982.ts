/**
 * Form 982, Reduction of Tax Attributes Due to Discharge of Indebtedness (WP-F8), for an individual: how much canceled
 * debt (Form 1099-C) is left out of income, how much is income and on which line, and the reduction of losses, credits
 * and basis that pays for the exclusion.
 *
 * Sources, read 2026-12-25: Form 982 (Rev. March 2018) and instructions (Rev. December 2021, revised for debts discharged
 * before 2026 or under an arrangement in writing before 2026; irs-pdf/f982, irs-pdf/i982) and their drafts (irs-dft);
 * Pub. 4681 for 2024 (irs-prior), 2025 (irs-pdf) and the 2026 draft (irs-dft/p4681, August 5, 2026); 26 U.S.C. 108 and
 * 1017; Treas. Reg. 1.1017-1.
 *
 * - Order of the exclusions: bankruptcy (title 11) for the whole debt; qualified principal residence debt, unless the
 *   filer elects insolvency instead; insolvency; then qualified farm debt or qualified real property business debt for what
 *   is left.
 * - Order of the reductions: line 5 (depreciable property first, by election), then lines 6 to 13. The farm limit counts
 *   the attributes "after any reduction" for insolvency, and the real property limit the basis after both.
 * - "The reductions ... shall be made after the determination of the tax imposed by this chapter for the taxable year of the
 *   discharge" (26 U.S.C. 108(b)(4)(A)), so this year's tax does not change; only what carries to next year does.
 */
import { dollarsAndCents } from './amount-text.js';
import { CanceledDebtRow, FilingStatus, Form982Facts, Form982PropertyRow, PersonRole, StudentLoanCancellationReason, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const isEntered = (v: unknown) => v !== undefined && v !== null && String(v) !== '';

/** "The maximum amount you can treat as qualified principal residence indebtedness" for discharges after 2020. */
export const QUALIFIED_PRINCIPAL_RESIDENCE_DEBT_LIMIT = { other: 750000, marriedSeparate: 375000 } as const;
/** The principal residence exclusion ends with this year, except under an arrangement in writing before the next one. */
export const LAST_YEAR_OF_PRINCIPAL_RESIDENCE_EXCLUSION = 2025;

/** Lines 1 to 14 of the Insolvency Worksheet in Pub. 4681: what the filer owed right before the cancellation. */
export const INSOLVENCY_LIABILITY_LINES = Array.from({ length: 14 }, (_, i) => String(i + 1));
/** Lines 16 to 36: the fair market value of what the filer owned. */
export const INSOLVENCY_ASSET_LINES = Array.from({ length: 21 }, (_, i) => String(i + 16));

export type CanceledDebtIncomeLine = 'schedule1_8c' | 'scheduleC' | 'scheduleE' | 'scheduleF';

export interface CanceledDebtResult {
  id: number;
  name: string;
  owner: PersonRole;
  amount: number;
  studentLoanReason?: StudentLoanCancellationReason;
  isInBankruptcy: boolean;
  /** Not income to begin with, such as a gift or a price reduction (no attribute is reduced for it). */
  notIncomeByException: number;
  /** What each box of Form 982 line 1 excludes: 1a bankruptcy, 1b insolvency, 1c farm, 1d real property, 1e home. */
  excludedByBox: Record<'1a' | '1b' | '1c' | '1d' | '1e', number>;
  excluded: number;
  taxable: number;
  incomeLine: CanceledDebtIncomeLine;
  /** 'business:<id>', 'farm:<id>' or 'rental:<id>' when the taxable part goes to Schedule C, F or E. */
  usedIn?: string;
  /**
   * How much of the main home exclusion (box 1e) or of the student loan part that is not income would be left out for
   * insolvency or bankruptcy without them. For states that do not follow those two exclusions.
   */
  otherExclusionsCoveredByInsolvency: number;
  /** Main home debt in income only because the federal exclusion ended with 2025 (Maryland leaves it out). */
  mainHomeDebtTaxedBecauseOfDate: number;
}

/** What is left of each attribute after this year's tax is figured, before Form 982 lowers it. */
export interface TaxAttributes {
  /** This year's loss first, then the earlier ones from the earliest year. */
  netOperatingLosses: { lossYear: number; amount: number }[];
  generalBusinessCredit: number;
  minimumTaxCredit: number;
  capitalLoss: number;
  passiveLoss: number;
  passiveCredit: number;
  foreignTaxCredit: number;
}

export interface Form982Result {
  debts: CanceledDebtResult[];
  /** Lines 2 and 4 to 13. Credit lines are the canceled debt applied; the credit goes down by a third of that. */
  lines: Record<string, number>;
  boxesChecked: string[];
  /** The Insolvency Worksheet: lines 15, 37 and 38. */
  insolvencyWorksheet: Record<string, number>;
  taxable: number;
  taxableOnScheduleOne: number;
  /** The part excluded only as qualified principal residence debt, for states that tax it. */
  principalResidenceExclusion: number;
  attributesBefore: TaxAttributes;
  attributesAfter: TaxAttributes;
  properties: { id: number; description: string; basisBefore: number; basisAfter: number }[];
  notes: string[];
}

export function enteredCanceledDebts(rows?: CanceledDebtRow[]): CanceledDebtRow[] {
  return (rows || []).filter(row => positive(row.amountCanceled) > 0);
}

/** Where the taxable part goes: the schedule of the business, farm or rental the debt was used in, or line 8c. */
export function canceledDebtIncomeLine(row: CanceledDebtRow): CanceledDebtIncomeLine {
  if (row.kind !== 'business') return 'schedule1_8c';
  const activityType = String(row.usedIn || '').split(':')[0];
  return activityType === 'business' ? 'scheduleC' : activityType === 'farm' ? 'scheduleF' : activityType === 'rental' ? 'scheduleE' : 'schedule1_8c';
}

const EMPTY_ATTRIBUTES: TaxAttributes = {
  netOperatingLosses: [], generalBusinessCredit: 0, minimumTaxCredit: 0, capitalLoss: 0, passiveLoss: 0, passiveCredit: 0, foreignTaxCredit: 0,
};

export function insolvencyWorksheet(entered: Record<string, number | undefined> | undefined): Record<string, number> {
  const total = (keys: string[]) => r2(keys.reduce((t, key) => t + positive(entered?.[key]), 0));
  const lines: Record<string, number> = { '15': total(INSOLVENCY_LIABILITY_LINES), '37': total(INSOLVENCY_ASSET_LINES) };
  lines['38'] = Math.max(0, r2(lines['15'] - lines['37']));
  return lines;
}

const isBusinessProperty = (p: Form982PropertyRow) => (p.use || 'business') === 'business';

/** Lowers the basis of a group of properties, each by its share of the group's basis. Returns the amount used. */
function lowerBasis(properties: Form982PropertyRow[], basis: Map<number, number>, isInGroup: (p: Form982PropertyRow) => boolean, amount: number): number {
  const group = properties.filter(p => isInGroup(p) && (basis.get(p.id) || 0) > 0);
  const total = r2(group.reduce((t, p) => t + (basis.get(p.id) || 0), 0));
  const used = r2(Math.min(total, Math.max(0, amount)));
  let left = used;
  group.forEach((p, i) => {
    const before = basis.get(p.id) || 0;
    const share = i === group.length - 1 ? left : r2(used * before / total);
    left = r2(left - share);
    basis.set(p.id, r2(before - share));
  });
  return used;
}

function lowerBasisInOrder(properties: Form982PropertyRow[], basis: Map<number, number>, groups: ((p: Form982PropertyRow) => boolean)[], amount: number): number {
  return groups.reduce((used, group) => r2(used + lowerBasis(properties, basis, group, r2(amount - used))), 0);
}

export function computeForm982(input: {
  year: TaxYear;
  filingStatus: FilingStatus;
  rows: CanceledDebtRow[];
  facts?: Form982Facts;
  properties?: Form982PropertyRow[];
  /** Undefined on the first figuring, before the rest of the return is known. */
  attributes?: TaxAttributes;
}): Form982Result {
  const facts = input.facts || {};
  const notes: string[] = [];
  const properties = (input.properties || []).filter(p => positive(p.adjustedBasis) > 0).map((p, i) => ({ ...p, id: p.id ?? i }));
  const basis = new Map<number, number>();
  properties.forEach(p => basis.set(p.id, r2(positive(p.adjustedBasis))));
  const worksheet = insolvencyWorksheet(facts.insolvencyWorksheetLines);
  const rows = input.rows.map((row, i) => ({ row, i })).sort((a, b) => String(a.row.dateCanceled || '').localeCompare(String(b.row.dateCanceled || '')) || a.i - b.i).map(x => x.row);

  // ---- Boxes 1a, 1e and 1b, debt by debt in the order canceled.
  let homeDebtLimitLeft: number = input.filingStatus === 'married_separate' ? QUALIFIED_PRINCIPAL_RESIDENCE_DEBT_LIMIT.marriedSeparate : QUALIFIED_PRINCIPAL_RESIDENCE_DEBT_LIMIT.other;
  const insolvencyExcludedByDate: Record<string, number> = {};
  // Each cancellation lowers what is owed, so a later one meets a smaller insolvency.
  const insolvencyLeftFor = (row: CanceledDebtRow): number => {
    if (isEntered(row.insolvencyBeforeCancellation)) return positive(row.insolvencyBeforeCancellation);
    const date = String(row.dateCanceled || '');
    const canceledEarlier = rows.filter(other => String(other.dateCanceled || '') < date).reduce((t, other) => t + positive(other.amountCanceled), 0);
    return worksheet['38'] - canceledEarlier - (insolvencyExcludedByDate[date] || 0);
  };
  const countInsolvencyUsed = (row: CanceledDebtRow, used: number) => {
    const date = String(row.dateCanceled || '');
    insolvencyExcludedByDate[date] = r2((insolvencyExcludedByDate[date] || 0) + used);
  };
  const debts = rows.map((row): CanceledDebtResult => {
    const name = row.creditor || 'Canceled debt';
    const amount = r2(positive(row.amountCanceled));
    const notIncomeByException = r2(Math.min(amount, positive(row.amountNotIncome)));
    let left = r2(amount - notIncomeByException);
    let mainHomeExclusionEndedByDate = 0;
    const excludedByBox = { '1a': 0, '1b': 0, '1c': 0, '1d': 0, '1e': 0 };
    const take = (box: keyof typeof excludedByBox, limit: number) => {
      const taken = r2(Math.min(left, Math.max(0, limit)));
      excludedByBox[box] = taken;
      left = r2(left - taken);
    };
    if (row.isInBankruptcy) {
      take('1a', left);
    } else {
      if (row.kind === 'mainHome' && !row.useInsolvencyForMainHome) {
        const loan = Math.max(positive(row.loanBalanceBefore), left);
        if (input.year <= LAST_YEAR_OF_PRINCIPAL_RESIDENCE_EXCLUSION || row.wasAgreedInWritingBefore2026) {
          if (!isEntered(row.loanBalanceBefore)) notes.push(`${name}: enter the loan balance before the cancellation, and how much of it was used to buy, build or improve the home; the whole canceled amount is treated as such a debt.`);
          const qualified = Math.min(loan, isEntered(row.qualifiedPartOfLoan) ? positive(row.qualifiedPartOfLoan) : loan, homeDebtLimitLeft);
          homeDebtLimitLeft = r2(homeDebtLimitLeft - qualified);
          // Ordering rule: only the canceled amount over the part of the loan that is not qualified is excluded.
          take('1e', left - (loan - qualified));
        } else {
          const qualified = Math.min(loan, isEntered(row.qualifiedPartOfLoan) ? positive(row.qualifiedPartOfLoan) : loan, homeDebtLimitLeft);
          mainHomeExclusionEndedByDate = Math.max(0, left - (loan - qualified));
          notes.push(`${name}: canceled main home debt is left out of income as such only through ${LAST_YEAR_OF_PRINCIPAL_RESIDENCE_EXCLUSION}, or when the arrangement was made in writing before 2026. Bankruptcy or insolvency can still apply.`);
        }
      }
      if (left > 0) {
        take('1b', insolvencyLeftFor(row));
        countInsolvencyUsed(row, excludedByBox['1b']);
      }
    }
    const incomeLine = canceledDebtIncomeLine(row);
    if (row.kind === 'business' && incomeLine === 'schedule1_8c') notes.push(`${name}: choose the business, farm or rental property the debt was used in; until then its taxable part is on Schedule 1 line 8c.`);
    return {
      id: row.id, name, owner: row.owner === 'spouse' ? 'spouse' : 'taxpayer', amount, isInBankruptcy: !!row.isInBankruptcy, studentLoanReason: row.kind !== 'mainHome' && row.kind !== 'business' && row.studentLoanReason ? row.studentLoanReason : undefined,
      notIncomeByException, excludedByBox, excluded: 0, taxable: left, incomeLine, usedIn: incomeLine === 'schedule1_8c' ? undefined : row.usedIn,
      otherExclusionsCoveredByInsolvency: 0, mainHomeDebtTaxedBecauseOfDate: r2(Math.min(left, mainHomeExclusionEndedByDate)),
    };
  });
  // The insolvency the exclusions above did not use, for the states that have no main home or student loan exclusion.
  debts.forEach((debt, i) => {
    const row = rows[i];
    const otherExclusions = r2(debt.excludedByBox['1e'] + (debt.studentLoanReason ? debt.notIncomeByException : 0));
    if (row.isInBankruptcy) { debt.otherExclusionsCoveredByInsolvency = otherExclusions; return; }
    const left = isEntered(row.insolvencyBeforeCancellation) ? insolvencyLeftFor(row) - debt.excludedByBox['1b'] : insolvencyLeftFor(row);
    debt.otherExclusionsCoveredByInsolvency = r2(Math.min(otherExclusions, Math.max(0, left)));
    countInsolvencyUsed(row, debt.otherExclusionsCoveredByInsolvency);
  });
  const totalOf = (box: keyof CanceledDebtResult['excludedByBox']) => r2(debts.reduce((t, d) => t + d.excludedByBox[box], 0));

  // ---- Part II. The attributes are lowered on copies; the caller lowers what the return carries forward.
  const before = input.attributes || EMPTY_ATTRIBUTES;
  const after: TaxAttributes = { ...before, netOperatingLosses: before.netOperatingLosses.map(loss => ({ ...loss })) };
  const lines: Record<string, number> = { '4': 0, '5': 0, '6': 0, '7': 0, '8': 0, '9': 0, '10a': 0, '10b': 0, '11a': 0, '11b': 0, '11c': 0, '12': 0, '13': 0 };
  const isSecured = (p: Form982PropertyRow) => !!p.securesCanceledDebt;
  const isDepreciableBusiness = (p: Form982PropertyRow) => isBusinessProperty(p) && !!p.isDepreciable;
  const isRealHeldForSale = (p: Form982PropertyRow) => p.use === 'heldForSale' && !!p.isRealProperty;
  const depreciableGroups = [
    (p: Form982PropertyRow) => isDepreciableBusiness(p) && isSecured(p) && !!p.isRealProperty,
    (p: Form982PropertyRow) => isDepreciableBusiness(p) && isSecured(p) && !p.isRealProperty,
    (p: Form982PropertyRow) => isDepreciableBusiness(p),
    (p: Form982PropertyRow) => !!facts.treatsRealPropertyForSaleAsDepreciable && isRealHeldForSale(p),
  ];
  const basisGroups = [
    (p: Form982PropertyRow) => isBusinessProperty(p) && isSecured(p) && !!p.isRealProperty,
    (p: Form982PropertyRow) => isBusinessProperty(p) && isSecured(p) && !p.isRealProperty,
    (p: Form982PropertyRow) => isBusinessProperty(p),
    (p: Form982PropertyRow) => p.use === 'heldForSale',
    (p: Form982PropertyRow) => p.use === 'personalUse',
  ];
  const totalCanceled = r2(debts.reduce((t, d) => t + d.amount, 0));
  const liabilitiesAfter = isEntered(facts.liabilitiesAfterCancellation) ? positive(facts.liabilitiesAfterCancellation) : Math.max(0, r2(worksheet['15'] - totalCanceled));
  const moneyAfter = isEntered(facts.moneyAfterCancellation) ? positive(facts.moneyAfterCancellation) : positive(facts.insolvencyWorksheetLines?.['16']);
  let depreciableElectionLeft = positive(facts.depreciableBasisReductionElected);

  const applyToAttributes = (amount: number, isFarmDebt: boolean) => {
    let left = amount;
    const dollarForDollar = (line: string, available: number): number => {
      const used = r2(Math.min(left, available));
      lines[line] = r2(lines[line] + used);
      left = r2(left - used);
      return used;
    };
    // "331/3 cents per dollar": a credit of 1 takes 3 of canceled debt.
    const oneThird = (line: string, credit: number): number => r2(Math.min(credit, dollarForDollar(line, r2(credit * 3)) / 3));
    const byElection = lowerBasisInOrder(properties, basis, depreciableGroups, Math.min(left, depreciableElectionLeft));
    depreciableElectionLeft = r2(depreciableElectionLeft - byElection);
    lines['5'] = r2(lines['5'] + byElection);
    left = r2(left - byElection);
    after.netOperatingLosses.forEach(loss => { loss.amount = r2(loss.amount - dollarForDollar('6', loss.amount)); });
    after.generalBusinessCredit = r2(after.generalBusinessCredit - oneThird('7', after.generalBusinessCredit));
    after.minimumTaxCredit = r2(after.minimumTaxCredit - oneThird('8', after.minimumTaxCredit));
    after.capitalLoss = r2(after.capitalLoss - dollarForDollar('9', after.capitalLoss));
    if (isFarmDebt) {
      const reduce = (line: string, group: (p: Form982PropertyRow) => boolean) => {
        const used = lowerBasis(properties, basis, group, left);
        lines[line] = r2(lines[line] + used);
        left = r2(left - used);
      };
      reduce('11a', p => isDepreciableBusiness(p) || (!!facts.treatsRealPropertyForSaleAsDepreciable && isRealHeldForSale(p)));
      reduce('11b', p => isBusinessProperty(p) && !!p.isFarmLand);
      reduce('11c', isBusinessProperty);
    } else {
      const totalBasis = r2(properties.reduce((t, p) => t + positive(p.adjustedBasis), 0));
      const limit = Math.max(0, r2(totalBasis + moneyAfter - liabilitiesAfter));
      const used = lowerBasisInOrder(properties, basis, basisGroups, Math.min(left, limit));
      lines['10a'] = r2(lines['10a'] + used);
      left = r2(left - used);
    }
    after.passiveLoss = r2(after.passiveLoss - dollarForDollar('12', after.passiveLoss));
    after.passiveCredit = r2(after.passiveCredit - oneThird('12', after.passiveCredit));
    after.foreignTaxCredit = r2(after.foreignTaxCredit - oneThird('13', after.foreignTaxCredit));
  };
  applyToAttributes(r2(totalOf('1a') + totalOf('1b')), false);

  // ---- Box 1c: up to the attributes left plus the basis of business and investment property held next year.
  const rowOf = (debt: CanceledDebtResult) => rows[debts.indexOf(debt)];
  const mayUseOtherBoxes = (debt: CanceledDebtResult) => !rowOf(debt).isInBankruptcy && debt.taxable > 0;
  const farmDebts = debts.filter(d => mayUseOtherBoxes(d) && rowOf(d).isQualifiedFarmDebt);
  if (farmDebts.length) {
    const attributesLeft = after.netOperatingLosses.reduce((t, loss) => t + loss.amount, 0) + after.capitalLoss + after.passiveLoss
      + 3 * (after.generalBusinessCredit + after.minimumTaxCredit + after.passiveCredit + after.foreignTaxCredit);
    const basisLeft = properties.filter(isBusinessProperty).reduce((t, p) => t + (basis.get(p.id) || 0), 0);
    let limitLeft = r2(attributesLeft + basisLeft);
    farmDebts.forEach(debt => {
      const excluded = r2(Math.min(debt.taxable, limitLeft));
      debt.excludedByBox['1c'] = excluded;
      debt.taxable = r2(debt.taxable - excluded);
      limitLeft = r2(limitLeft - excluded);
    });
    applyToAttributes(totalOf('1c'), true);
    if (farmDebts.some(d => d.taxable > 0)) notes.push('Farm debt over the limit (losses and credits carried forward, credits counted three times, plus the basis of business and investment property) is income.');
  }

  // ---- Box 1d: up to the debt over the property's net value, and the basis of depreciable real property left.
  debts.filter(d => mayUseOtherBoxes(d) && rowOf(d).electsRealPropertyDebtExclusion && !rowOf(d).isQualifiedFarmDebt).forEach(debt => {
    const row = rowOf(debt);
    const netValue = Math.max(0, positive(row.propertyFairMarketValue) - positive(row.otherQualifiedDebtOnProperty));
    const limit = Math.max(0, positive(row.loanBalanceBefore) - netValue);
    const isDepreciableRealProperty = (p: Form982PropertyRow) => isDepreciableBusiness(p) && !!p.isRealProperty;
    const used = lowerBasisInOrder(properties, basis, [p => isDepreciableRealProperty(p) && isSecured(p), isDepreciableRealProperty], Math.min(debt.taxable, limit));
    debt.excludedByBox['1d'] = used;
    debt.taxable = r2(debt.taxable - used);
    lines['4'] = r2(lines['4'] + used);
    if (debt.taxable > 0) notes.push(`${debt.name}: real property business debt over the limit (the loan over the property's value, or the basis of your depreciable real property) is income.`);
  });

  debts.forEach(debt => { debt.excluded = r2(debt.amount - debt.notIncomeByException - debt.taxable); });
  const homeExclusion = totalOf('1e');
  if (homeExclusion > 0 && facts.stillOwnsMainHome) {
    lines['10b'] = r2(Math.min(homeExclusion, positive(facts.mainHomeBasis)));
    if (!isEntered(facts.mainHomeBasis)) notes.push('Form 982 line 10b: enter the basis of your main home (cost plus improvements); it goes down by the canceled debt left out of income.');
  }
  lines['2'] = r2(debts.reduce((t, d) => t + d.excluded, 0));
  if (input.year <= LAST_YEAR_OF_PRINCIPAL_RESIDENCE_EXCLUSION) {
    debts.filter(d => d.studentLoanReason && d.taxable > 0).forEach(d => notes.push(`${d.name}: through 2025 a canceled student loan is almost always left out of federal income, but not when the lender canceled it for work you did for the lender. If yours is left out, enter it as the part that is not income to begin with.`));
  } else if (debts.some(d => d.studentLoanReason && !['deathOrDisability', 'workRequirement', 'closedSchoolOrMisled'].includes(d.studentLoanReason) && d.notIncomeByException > 0)) {
    notes.push('From 2026 a canceled student loan is left out of federal income only for death or disability, a work requirement, or relief for a closed or dishonest school. Check the part entered as not income.');
  }
  const boxesChecked = (['1a', '1b', '1c', '1d', '1e'] as const).filter(box => totalOf(box) > 0);

  const taxable = r2(debts.reduce((t, d) => t + d.taxable, 0));
  if (lines['2'] > 0) notes.push(`Attach Form 982: box ${boxesChecked.map(box => box.slice(1)).join(', ')} on line 1, and ${dollarsAndCents(lines['2'])} on line 2. Attach a statement about any property whose basis it lowers.`);
  if (lines['5'] > 0 || lines['4'] > 0) notes.push('The choices on lines 1d and 5 must be made on a return filed on time, including extensions (or an amended return within 6 months of the due date).');
  if (properties.length && lines['4'] + lines['5'] + lines['10a'] + lines['11a'] + lines['11b'] + lines['11c'] > 0) {
    notes.push(`Basis on the first day of next year: ${properties.filter(p => basis.get(p.id) !== r2(positive(p.adjustedBasis))).map(p => `${p.description || 'property'} ${dollarsAndCents((basis.get(p.id) || 0))}`).join(', ')}. Use it for next year's depreciation and for a sale.`);
  }
  return {
    debts, lines, boxesChecked, insolvencyWorksheet: worksheet, taxable,
    taxableOnScheduleOne: r2(debts.filter(d => d.incomeLine === 'schedule1_8c').reduce((t, d) => t + d.taxable, 0)),
    principalResidenceExclusion: homeExclusion, attributesBefore: before, attributesAfter: after,
    properties: properties.map(p => ({ id: p.id, description: p.description || '', basisBefore: r2(positive(p.adjustedBasis)), basisAfter: basis.get(p.id) || 0 })),
    notes,
  };
}
