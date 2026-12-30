/**
 * WP-M1: residency during the year, and the split of income between states.
 *
 * - `residencyPlan` reads the residency periods: with none (or one state covering the whole year) the filer is a
 *   full-year resident, exactly as before; otherwise every state with a period gets a part-year resident return.
 * - `allocateIncome` splits each income item of the federal return between the periods (and, for income earned in
 *   another state, the state it is sourced to), from the user's assignments or the default rule.
 * - `partYearInfo` gives one state's part: for each federal income line, the federal amount and the state's portion
 *   (received while a resident, plus income sourced to the state while a nonresident). State modules build their
 *   part-year column (Schedule CA (540NR) column E, Schedule NR column B, PA-40 classes) from it.
 *
 * Nothing here is specific to one state. A state's own part-year rule (ratio, proration, separate schedule) is in its
 * module (`StateModule.partYear`). Guide: docs/state_module_guide.md, "Part-year returns".
 */
import { businessNetProfits, typedFarmNetProfits } from './business-profit.js';
import type { IncomeAssignment, ResidencyPeriod, TaxAppState } from '../types.js';
import type { FederalResult } from './types.js';
import { federalAdjustedGrossIncomeOnForm, num, r2 } from './common.js';

/** A residency period with its dates clamped to the tax year and its length in days. */
export interface ResolvedPeriod extends ResidencyPeriod {
  state: string;
  /** Day numbers within the year (1 = January 1), inclusive. */
  startDay: number;
  endDay: number;
  days: number;
}

export interface ResidencyPlan {
  /** True when at least one state is a part-year residence. */
  partYear: boolean;
  /** The state of residence at the end of the year (the state the old single `residentState` stands for). */
  residentState: string;
  /** Every state with a residency period, in order of first residence. Empty when not part-year. */
  partYearStates: string[];
  periods: ResolvedPeriod[];
  yearDays: number;
  /** Problems with the periods (overlaps, gaps, bad dates), as sentences for the return's notes. */
  notes: string[];
}

/** One item's part in one period. */
export interface AllocationPart {
  periodId: number;
  /** State of residence in the period. */
  periodState: string;
  /** State the part is sourced to (the period's state unless the item or the user says otherwise). */
  sourceState: string;
  amount: number;
  how: 'assigned' | 'w2_state_line' | 'days' | 'follows_business_losses' | 'follows_wages';
}

/** An income item of the federal return and how it was split. */
export interface AllocatedItem {
  /** The IncomeAssignment item reference ('w2:3', 'source:7', 'business:1', 'rental', 'capital', 'interest', 'adjustments'). */
  ref: string;
  label: string;
  /** The allocation line it counts on (see ALLOCATION_LINES). */
  line: string;
  amount: number;
  parts: AllocationPart[];
  /** What the filer should check, when the amounts they assigned don't fit the whole item. */
  sentenceOnAssignedAmounts?: string;
}

/** One federal income line, and the part of it that belongs to one state. */
export interface PartYearLine {
  federal: number;
  /** Received while a resident of the state. */
  resident: number;
  /** Sourced to the state while a resident of another state (WP-M2 refines the sourcing rules). */
  sourced: number;
  /** resident + sourced: the state's column on its part-year form. */
  state: number;
  /** How the line was split: 'items' (from the items on it) or 'days' (no item, so by days of residence). */
  basis: 'items' | 'days';
}

/** What a part-year module reads (`ctx.partYear`). */
export interface PartYearInfo {
  code: string;
  /** The tax year. */
  year: number;
  /** This state's periods. */
  periods: ResolvedPeriod[];
  residentDays: number;
  yearDays: number;
  /** residentDays / yearDays (not rounded). */
  dayShare: number;
  /** "Jan 1 – Jun 30, 2025" style label of the state's periods. */
  label: string;
  /**
   * Federal lines with the state's part, keyed like Form 1040: '1z' wages, '2b' interest, '3b' dividends, '4b' IRA,
   * '5b' pensions, '6b' Social Security, '7' capital gain; Schedule 1 Part I as 's1-1' refunds, 's1-2a' alimony,
   * 's1-3' business, 's1-4' other gains, 's1-5' rents / K-1, 's1-6' farm, 's1-7' unemployment, 's1-8b' gambling,
   * 's1-8a' net operating loss deduction and 's1-8p' excess business loss adjustment (a loss is negative, the adjustment
   * positive), 's1-8z' other (8d, 8z and OTHER_SCHEDULE_ONE_LINES); 'adj' Schedule 1 Part II adjustments; totals '9' (total income) and '11' (AGI).
   */
  lines: Record<string, PartYearLine>;
  items: AllocatedItem[];
  notes: string[];
  /**
   * The note naming the items split by days of residence, when there are any (it is also in `notes`). The engine leaves
   * it off the return of a module whose part-year return never uses the split (`StatePartYear.usesDaySplit: false`).
   */
  daySplitNote?: string;
  /** The note naming other Schedule 1 income whose source state the inputs do not say (it is also in `notes`). */
  unknownSourceNote?: string;
}

/** Schedule 1 lines 8d and 8z: the foreign earned income exclusion and other income. */
const line8dAnd8z = (f: FederalResult): number => num(f.schedule1Lines?.['8d']) + num(f.schedule1Lines?.['8z']);
/**
 * The adjustments to income (Schedule 1 line 26), as total income less AGI below zero too: with a loss larger than the
 * income, the engine's AGI is zero, and the difference from it would not be an adjustment.
 */
const federalAdjustments = (f: FederalResult): number => r2(num(f.incomeLines?.['9']) - federalAdjustedGrossIncomeOnForm(f));
/** The line 8z amount the filer typed as such, which has an item of its own; the rest of line 8z comes from documents. */
const typedLine8z = (f: FederalResult): number => num(f.typedScheduleOneOtherIncome?.otherIncomeLine8z);

/**
 * The Schedule 1 lines 8c, 8e to 8o and 8q to 8v, one income item each, with the figured amount (line 8c after Form 982,
 * 8e after Form 8853, 8f after Form 8889). They count on the allocation line 's1-8z', which every state's part-year form
 * reads as other income. Default split:
 * - 'residence': the period it was received in, so by days until the filer assigns it.
 * - 'wages': like the wages. Line 8s takes Medicaid waiver payments back out of wages, and line 8k is pay for work.
 * `sourceMayDiffer` marks income that can belong to another state than the one lived in, which the inputs do not say.
 */
export const OTHER_SCHEDULE_ONE_LINES: { line: string; label: string; defaultSplit: 'residence' | 'wages'; sourceMayDiffer?: boolean }[] = [
  { line: '8c', label: 'Canceled debt', defaultSplit: 'residence' },
  { line: '8e', label: 'Archer MSA and long-term care payments (Form 8853)', defaultSplit: 'residence' },
  { line: '8f', label: 'Health savings account distributions (Form 8889)', defaultSplit: 'residence' },
  { line: '8g', label: 'Alaska Permanent Fund dividends', defaultSplit: 'residence' },
  { line: '8h', label: 'Jury duty pay', defaultSplit: 'residence' },
  { line: '8i', label: 'Prizes and awards', defaultSplit: 'residence', sourceMayDiffer: true },
  { line: '8j', label: 'Income from an activity not engaged in for profit', defaultSplit: 'residence', sourceMayDiffer: true },
  { line: '8k', label: 'Stock options', defaultSplit: 'wages', sourceMayDiffer: true },
  { line: '8l', label: 'Rental of personal property', defaultSplit: 'residence', sourceMayDiffer: true },
  { line: '8m', label: 'Olympic and Paralympic medals and prize money', defaultSplit: 'residence' },
  { line: '8n', label: 'Section 951(a) inclusion', defaultSplit: 'residence' },
  { line: '8o', label: 'Section 951A(a) inclusion', defaultSplit: 'residence' },
  { line: '8q', label: 'Taxable ABLE account distributions', defaultSplit: 'residence' },
  { line: '8r', label: 'Scholarship and fellowship grants not on a W-2', defaultSplit: 'residence' },
  { line: '8s', label: 'Nontaxable Medicaid waiver payments', defaultSplit: 'wages' },
  { line: '8t', label: 'Pension from a nonqualified deferred compensation or nongovernmental 457 plan', defaultSplit: 'residence' },
  { line: '8u', label: 'Wages earned while incarcerated', defaultSplit: 'residence', sourceMayDiffer: true },
  { line: '8v', label: 'Digital assets received as ordinary income', defaultSplit: 'residence' },
];
/** The `line` of the items of OTHER_SCHEDULE_ONE_LINES and of the typed line 8z amount. They carry their whole amount, so they are not scaled with line 8z. */
const OTHER_SCHEDULE_ONE_LINE_KEY = 's1-8 other';
/** The item of the line 8b winnings typed as on no Form W-2G. */
const GAMBLING_WINNINGS_NOT_ON_W2G_ITEM = 'schedule1Line:8b';
/** The item of the other income typed on line 8z. */
const TYPED_LINE_8Z_ITEM = 'schedule1Line:8z';
const otherScheduleOneItemRef = (line: string): string => `schedule1Line:${line}`;
const otherScheduleOneLineOf = (ref: string) => OTHER_SCHEDULE_ONE_LINES.find(l => otherScheduleOneItemRef(l.line) === ref);
/** Whether an income item can belong to a state the filer did not live in without any input saying so. */
export const incomeItemSourceMayDiffer = (ref: string): boolean => ref === NET_OPERATING_LOSS_ITEM || ref === GAMBLING_WINNINGS_NOT_ON_W2G_ITEM || ref === TYPED_LINE_8Z_ITEM || !!otherScheduleOneLineOf(ref)?.sourceMayDiffer;

/** The allocation lines, in Form 1040 order, with the federal amount each one reads. */
export const ALLOCATION_LINES: { key: string; label: string; federal: (f: FederalResult) => number }[] = [
  { key: '1z', label: 'Wages, salaries, tips', federal: f => num(f.incomeLines?.['1z']) },
  { key: '2b', label: 'Taxable interest', federal: f => num(f.incomeLines?.['2b']) },
  { key: '3b', label: 'Ordinary dividends', federal: f => num(f.incomeLines?.['3b']) },
  { key: '4b', label: 'Taxable IRA distributions', federal: f => num(f.incomeLines?.['4b']) },
  { key: '5b', label: 'Taxable pensions and annuities', federal: f => num(f.incomeLines?.['5b']) },
  { key: '6b', label: 'Taxable Social Security benefits', federal: f => num(f.incomeLines?.['6b']) },
  { key: '7', label: 'Capital gain or loss', federal: f => num(f.incomeLines?.['7']) },
  { key: 's1-1', label: 'Taxable state and local tax refunds', federal: f => num(f.schedule1Lines?.['1']) },
  { key: 's1-2a', label: 'Alimony received', federal: f => num(f.schedule1Lines?.['2a']) },
  { key: 's1-3', label: 'Business income or loss', federal: f => num(f.schedule1Lines?.['3']) },
  { key: 's1-4', label: 'Other gains or losses', federal: f => num(f.schedule1Lines?.['4']) },
  { key: 's1-5', label: 'Rental real estate, royalties, partnerships, S corporations, trusts', federal: f => num(f.schedule1Lines?.['5']) },
  { key: 's1-6', label: 'Farm income or loss', federal: f => num(f.schedule1Lines?.['6']) },
  { key: 's1-7', label: 'Unemployment compensation', federal: f => num(f.schedule1Lines?.['7']) },
  { key: 's1-8a', label: 'Net operating loss deduction', federal: f => num(f.schedule1Lines?.['8a']) },
  { key: 's1-8b', label: 'Gambling winnings', federal: f => num(f.schedule1Lines?.['8b']) },
  { key: 's1-8p', label: 'Excess business loss adjustment', federal: f => num(f.schedule1Lines?.['8p']) },
  { key: 's1-8z', label: 'Other income', federal: f => OTHER_SCHEDULE_ONE_LINES.reduce((t, l) => t + num(f.schedule1Lines?.[l.line]), line8dAnd8z(f)) },
];

/** The item of the net operating loss deduction, which the filer assigns to the state where the loss arose. */
export const NET_OPERATING_LOSS_ITEM = 'netOperatingLoss';
const EXCESS_BUSINESS_LOSS_ITEM = 'excessBusinessLoss';
/** The lines whose losses the excess business loss limit (Form 461) counts. */
const BUSINESS_LOSS_LINES = ['s1-3', 's1-4', 's1-5', 's1-6'];

/**
 * Whether one part of the item can be income while another part is a loss: a capital gain in one state and a loss in
 * another, a business that earned money before the move and lost it after. Only for these does an assigned amount need to
 * say which it is, with its sign.
 */
export const canItemMixIncomeAndLoss = (incomeItemAssigned: Pick<IncomeItem, 'ref' | 'line'>): boolean =>
  [...BUSINESS_LOSS_LINES, '7'].includes(incomeItemAssigned.line) || incomeItemAssigned.ref === TYPED_LINE_8Z_ITEM;

/**
 * An amount the filer assigned to a period or state, with the sign it has in income. A part of an item that is all income
 * or all loss counts the way the whole item does, however it was typed. The carried loss has no default part to balance a
 * part that is too large, so no more than what is left of it is assigned.
 */
export function assignedAmountWithSign(incomeItemAssigned: Pick<IncomeItem, 'ref' | 'line' | 'amount'>, assignedAmountTyped: number, amountNotAssignedYet: number): number {
  if (canItemMixIncomeAndLoss(incomeItemAssigned) || !incomeItemAssigned.amount) return assignedAmountTyped;
  const amountWithSign = Math.sign(incomeItemAssigned.amount) * Math.abs(assignedAmountTyped) + 0;
  return incomeItemAssigned.ref === NET_OPERATING_LOSS_ITEM ? Math.min(0, Math.max(amountWithSign, amountNotAssignedYet)) : amountWithSign;
}

const wholeDollarsText = (amountInDollars: number): string => `$${Math.round(Math.abs(amountInDollars)).toLocaleString('en-US')}`;

/**
 * What to check when the amounts assigned from an item don't fit the whole item: a part that is income of an item that is
 * a loss, or the reverse, or parts that add up to more than the item. The rest of the item, which nobody typed, then makes
 * up the difference. It can be right for an item that made money in one place and lost it in another.
 */
export function sentenceOnAssignedAmounts(incomeItemAssigned: Pick<IncomeItem, 'ref' | 'line' | 'amount' | 'label'>, assignmentRowsOfReturn: IncomeAssignment[] = []): string | undefined {
  const { amount: wholeAmount, label } = incomeItemAssigned;
  const amountsTypedForItem = assignmentRowsOfReturn.filter(rowOfItem => rowOfItem.item === incomeItemAssigned.ref && rowOfItem.amount !== undefined && rowOfItem.amount !== null && (rowOfItem.amount as unknown) !== '').map(rowOfItem => num(rowOfItem.amount));
  if (!wholeAmount || !amountsTypedForItem.length) return undefined;
  const signOfItem = Math.sign(wholeAmount);
  const nameOfAmount = (amountWithSign: number) => `${amountWithSign < 0 ? 'a loss' : 'income'} of ${wholeDollarsText(amountWithSign)}`;
  if (incomeItemAssigned.ref === NET_OPERATING_LOSS_ITEM) {
    const sumOfPartsTyped = amountsTypedForItem.reduce((sumSoFar, amountTypedInRow) => sumSoFar + Math.abs(amountTypedInRow), 0);
    return sumOfPartsTyped <= Math.abs(wholeAmount) + 0.5 ? undefined : `${label}: ${wholeDollarsText(sumOfPartsTyped)} is assigned, but the loss is ${wholeDollarsText(wholeAmount)}. No more than the loss counts, the first amounts first. Lower the amounts.`;
  }
  const amountsWithSign = amountsTypedForItem.map(amountTypedInRow => assignedAmountWithSign(incomeItemAssigned, amountTypedInRow, wholeAmount));
  const amountOfOtherSign = amountsWithSign.reduce((sumSoFar, amountWithSign) => sumSoFar + (amountWithSign * signOfItem < 0 ? amountWithSign : 0), 0);
  if (amountOfOtherSign) {
    return `${label} is ${nameOfAmount(wholeAmount)} in all, but ${wholeDollarsText(amountOfOtherSign)} of it is assigned as ${amountOfOtherSign < 0 ? 'a loss' : 'income'}, `
      + `so its other parts count as ${nameOfAmount(wholeAmount - amountOfOtherSign)}. If that is wrong, choose "${wholeAmount < 0 ? 'Loss' : 'Income'}" beside the amount under "Moved During the Year?".`;
  }
  const amountLeftOver = wholeAmount - amountsWithSign.reduce((sumSoFar, amountWithSign) => sumSoFar + amountWithSign, 0);
  return amountLeftOver * signOfItem >= -0.5 ? undefined : `${label} is ${nameOfAmount(wholeAmount)} in all, but ${wholeDollarsText(wholeAmount - amountLeftOver)} is assigned, `
    + `so the rest counts as ${nameOfAmount(amountLeftOver)}. If that is wrong, lower the amounts under "Moved During the Year?".`;
}

/** One income item of the federal return, before it is split between states. */
export interface IncomeItem {
  ref: string;
  label: string;
  line: string;
  amount: number;
  ownState?: string;
  /** Rental properties in more than one state: the net rent of each state's properties, adding up to `amount`. */
  amountByOwnState?: { state?: string; amount: number }[];
  /** A Form 1099-R taxed on Form 4972: its amount, which is not in federal income but follows the same periods on a state return. */
  lumpSumOnForm4972?: number;
  w2StateLines?: { state: string; wages: number }[];
}

const MS_DAY = 86400000;

/** Days in a tax year. */
export function daysInYear(year: number): number {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / MS_DAY;
}

/** Day number within the year (1 = January 1) of a YYYY-MM-DD date, or null when it is not a date. */
export function dayOfYear(date: string, year: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date || '').trim());
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(t)) return null;
  return Math.round((t - Date.UTC(year, 0, 1)) / MS_DAY) + 1;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(day: number, year: number): string {
  const d = new Date(Date.UTC(year, 0, day));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The residency periods of the inputs, resolved, and who is a part-year resident. */
export function residencyPlan(input: TaxAppState, fallbackResident: string): ResidencyPlan {
  const year = Number(input.year) || 2024;
  const yearDays = daysInYear(year);
  const notes: string[] = [];
  const periods: ResolvedPeriod[] = [];
  (input.residencyPeriods || []).forEach((p, i) => {
    const state = String(p.state || '').toUpperCase().trim();
    const a = dayOfYear(p.from, year);
    const b = dayOfYear(p.to, year);
    if (!state || a === null || b === null) {
      if (state || p.from || p.to) notes.push(`Residency period ${i + 1} is missing its state or a date, so it is ignored.`);
      return;
    }
    const startDay = Math.max(1, a);
    const endDay = Math.min(yearDays, b);
    if (endDay < startDay) {
      notes.push(`Residency period ${i + 1} (${state}) does not fall within ${year}, so it is ignored.`);
      return;
    }
    periods.push({ ...p, id: Number(p.id) || i + 1, state, startDay, endDay, days: endDay - startDay + 1 });
  });
  periods.sort((x, y) => x.startDay - y.startDay);
  for (let i = 1; i < periods.length; i++) {
    if (periods[i].startDay <= periods[i - 1].endDay) notes.push(`Residency periods in ${periods[i - 1].state} and ${periods[i].state} overlap; days in both are counted in each.`);
  }
  const covered = new Set<number>();
  periods.forEach(p => { for (let d = p.startDay; d <= p.endDay; d++) covered.add(d); });
  if (periods.length && covered.size < yearDays) notes.push(`The residency periods cover ${covered.size} of the ${yearDays} days of ${year}; income is split over the days they cover.`);

  const states = periods.map(p => p.state).filter((s, i, a) => a.indexOf(s) === i);
  if (!periods.length) return { partYear: false, residentState: fallbackResident, partYearStates: [], periods, yearDays, notes };
  const last = periods.reduce((m, p) => (p.endDay >= m.endDay ? p : m), periods[0]);
  if (states.length === 1 && covered.size === yearDays) {
    return { partYear: false, residentState: states[0], partYearStates: [], periods, yearDays, notes };
  }
  return { partYear: true, residentState: last.state, partYearStates: states, periods, yearDays, notes };
}

/** One rental property of Schedule E Part I: its state ('' when none is given) and its figures. */
export interface RentalPropertyAmounts {
  state: string;
  /** Line 3. */
  grossRents: number;
  /** Line 21, before the passive loss limit. */
  netBeforeLossLimit: number;
  /** What counts on line 26: line 21 when it is income, line 22 when it is a loss. */
  allowableNet: number;
}

/**
 * The rental properties of the federal return with the state of each one: the property rows, or the older typed totals as
 * one property. State rules must not read `scheduleERental.propertyState` or `scheduleECalc.propertyState` themselves:
 * the first is empty when properties are entered as rows, and the second names only the first property's state.
 */
export function rentalPropertyAmounts(input: TaxAppState, federal: Pick<FederalResult, 'rentalProperties' | 'scheduleECalc'>): RentalPropertyAmounts[] {
  const stateOf = (state: unknown) => String(state || '').toUpperCase().trim();
  const typedState = stateOf(input.otherIncome?.scheduleERental?.propertyState);
  const reported = (federal.rentalProperties || []).filter(p => p.treatment !== 'not_reported');
  if (reported.length) {
    return reported.map(p => ({
      state: stateOf(p.propertyState) || typedState, grossRents: num(p.lines['3']), netBeforeLossLimit: num(p.lines['21']),
      allowableNet: r2(Math.max(0, num(p.lines['21'])) + Math.min(0, num(p.lines['22']))),
    }));
  }
  const rental = federal.scheduleECalc;
  if (!rental || (!rental.grossRents && !rental.netBeforePal && !rental.allowableNet)) return [];
  return [{ state: typedState, grossRents: num(rental.grossRents), netBeforeLossLimit: num(rental.netBeforePal), allowableNet: num(rental.allowableNet) }];
}

const rentalStates = (properties: RentalPropertyAmounts[]): string[] => properties.map(p => p.state).filter((s, i, all) => all.indexOf(s) === i);

/**
 * For a state that figures rent before the federal passive loss limit: the net rent of the properties that belongs to
 * `code` (all of a property there, and the days of residence of a property elsewhere). Null when one state holds every
 * property or the filer assigned the rent; the share of the allocation line is right then.
 */
export function rentBeforeLossLimitOfState(input: TaxAppState, federal: FederalResult, info: PartYearInfo): number | null {
  const properties = rentalPropertyAmounts(input, federal);
  if (rentalStates(properties).length < 2 || (input.incomeAssignments || []).some(a => a.item === 'rental')) return null;
  return r2(properties.reduce((t, p) => t + p.netBeforeLossLimit * (p.state === info.code ? 1 : info.dayShare), 0));
}

/** The income items of the return, each with its allocation line, amount and own state (when it has one). The residency panel lists them. */
export function incomeItems(input: TaxAppState, federal: FederalResult): IncomeItem[] {
  const items: IncomeItem[] = [];
  (input.w2s || []).forEach((w, i) => {
    items.push({
      ref: `w2:${w.id ?? i}`, label: `W-2 ${w.employer || i + 1} (box 1)`, line: '1z', amount: num(w.box1),
      w2StateLines: (w.states || []).map(s => ({ state: String(s.state || '').toUpperCase().trim(), wages: num(s.stateWages) })).filter(s => s.state && s.wages > 0),
    });
  });
  const retire = federal.retirementDistributions || [];
  const businesses = businessNetProfits({ input, federal });
  const typedFarms = typedFarmNetProfits({ input, federal });
  (input.otherIncome?.sources || []).forEach((s, i) => {
    const ref = `source:${s.id ?? i}`;
    const label = `${s.type} ${s.payer || i + 1}`;
    let line = 's1-8z';
    let amount = num(s.amount);
    let lumpSumOnForm4972 = 0;
    switch (s.type) {
      case '1099-INT': line = '2b'; amount = Math.max(0, amount - num(s.accruedInterestPaid)) + num(s.treasuryInterest); break;
      case '1099-DIV': line = '3b'; break;
      case '1099-R': {
        const r = retire.find(x => String(x.id) === String(s.id));
        const corrective = (federal.correctiveDistributions || []).find(d => String(d.id) === String(s.id));
        if (corrective) { line = '1z'; amount = corrective.line1h; break; }
        line = r && r.line === 'ira' ? '4b' : '5b';
        amount = r ? (r.line === 'none' ? 0 : r.taxable) : amount;
        lumpSumOnForm4972 = (federal.form4972?.forms || []).flatMap(form => form.distributions).filter(d => String(d.sourceId) === String(s.id)).reduce((t, d) => t + d.taxableAmount, 0);
        break;
      }
      case 'SSA-1099': line = '6b'; break;
      case '1099-G': line = 's1-7'; break;
      case 'W-2G': line = 's1-8b'; break;
      case '1099-NEC': case '1099-K': {
        // A form linked to a Schedule C business is part of that business's item; any other counts after its expenses.
        const business = businesses.find(b => b.ref === `source:${s.id}`);
        if (!business) return;
        amount = business.netProfit;
        line = 's1-3'; break;
      }
      case 'Schedule K-1': line = 's1-5'; break;
      case 'Schedule F':
        if (federal.scheduleF) return; // the typed amount is not used once the farm is entered by line
        amount = typedFarms.find(f => f.sourceId === s.id)?.netProfit ?? amount; // after the typed business expenses
        line = 's1-6'; break;
      default: line = 's1-8z';
    }
    // WP-M2: business income on a form that names a state (1099-NEC, 1099-K, Schedule K-1) is sourced to that state
    // (business carried on there). Interest, dividends, pensions and the like follow the residence.
    const formState = ['1099-NEC', '1099-K', 'Schedule K-1'].includes(s.type) ? String(s.state || '').toUpperCase().trim() : '';
    items.push({ ref, label, line, amount, ...(formState ? { ownState: formState } : {}), ...(lumpSumOnForm4972 ? { lumpSumOnForm4972 } : {}) });
  });
  (federal.scheduleC || []).forEach(b => items.push({ ref: `business:${b.id}`, label: `Schedule C ${b.name || b.id}`, line: 's1-3', amount: num(b.netProfit) }));
  (federal.scheduleF || []).forEach(f => items.push({ ref: `farm:${f.id}`, label: `Schedule F ${f.name}`, line: 's1-6', amount: num(f.netProfit) }));
  // Form 4797: the ordinary part (Schedule 1 line 4) by business, farm or rental property; the rest is in the capital gain.
  let form4797Rest = num(federal.form4797?.scheduleOneLine4);
  Object.keys({ ...federal.form4797?.activities, ...federal.form4797?.casualtyActivities }).forEach(key => {
    const amount = r2(num(federal.form4797?.activities[key]?.ordinary) + num(federal.form4797?.casualtyActivities[key]?.ordinary));
    if (!amount) return;
    form4797Rest -= amount;
    const rentalState = key.startsWith('rental:') ? String((input.otherIncome?.rentalProperties || []).find(r => `rental:${r.id}` === key)?.propertyState || input.otherIncome?.scheduleERental?.propertyState || '').toUpperCase().trim() || undefined : undefined;
    items.push({ ref: `form4797:${key}`, label: `Form 4797 ordinary gain or loss (${(federal.form4797?.sales || []).filter(s => s.usedIn === key).map(s => s.description).join(', ') || 'casualty'})`, line: 's1-4', amount, ownState: rentalState });
  });
  if (Math.abs(form4797Rest) > 0.004) items.push({ ref: 'form4797', label: 'Form 4797 ordinary gain or loss (other)', line: 's1-4', amount: r2(form4797Rest) });
  const rentalNet = num(federal.scheduleECalc?.allowableNet);
  const rentals = rentalPropertyAmounts(input, federal);
  const statesWithRentals = rentalStates(rentals);
  const amountByOwnState = statesWithRentals.length < 2 ? undefined
    : statesWithRentals.map(state => ({ state: state || undefined, amount: r2(rentals.filter(p => p.state === state).reduce((t, p) => t + p.allowableNet, 0)) })).filter(p => p.amount);
  if (rentalNet || amountByOwnState?.length) items.push({ ref: 'rental', label: 'Schedule E rental', line: 's1-5', amount: rentalNet, ownState: statesWithRentals.length === 1 ? statesWithRentals[0] || undefined : undefined, ...(amountByOwnState ? { amountByOwnState } : {}) });
  const capital = num(federal.incomeLines?.['7']);
  if (capital) items.push({ ref: 'capital', label: 'Capital gain or loss (Schedule D)', line: '7', amount: capital });
  const interest = num(input.otherIncome?.interest);
  if (interest) items.push({ ref: 'interest', label: 'Interest (typed total)', line: '2b', amount: interest });
  const netOperatingLoss = num(federal.schedule1Lines?.['8a']);
  if (netOperatingLoss) items.push({ ref: NET_OPERATING_LOSS_ITEM, label: 'Net operating loss from earlier years (choose where you lived, or the source state, when the loss arose)', line: 's1-8a', amount: netOperatingLoss });
  const excessBusinessLoss = num(federal.schedule1Lines?.['8p']);
  if (excessBusinessLoss) items.push({ ref: EXCESS_BUSINESS_LOSS_ITEM, label: 'Excess business loss adjustment', line: 's1-8p', amount: excessBusinessLoss });
  const winningsNotOnW2G = num(federal.typedScheduleOneOtherIncome?.gamblingWinningsNotOnW2G);
  if (winningsNotOnW2G) items.push({ ref: GAMBLING_WINNINGS_NOT_ON_W2G_ITEM, label: 'Gambling winnings not on a Form W-2G (Schedule 1 line 8b)', line: 's1-8b', amount: winningsNotOnW2G });
  OTHER_SCHEDULE_ONE_LINES.forEach(({ line, label }) => {
    const amount = num(federal.schedule1Lines?.[line]);
    if (amount) items.push({ ref: otherScheduleOneItemRef(line), label: `${label} (Schedule 1 line ${line})`, line: OTHER_SCHEDULE_ONE_LINE_KEY, amount });
  });
  if (typedLine8z(federal)) items.push({ ref: TYPED_LINE_8Z_ITEM, label: 'Other income typed on Schedule 1 line 8z', line: OTHER_SCHEDULE_ONE_LINE_KEY, amount: typedLine8z(federal) });
  const adj = federalAdjustments(federal);
  if (adj) items.push({ ref: 'adjustments', label: 'Adjustments to income (Schedule 1 Part II)', line: 'adj', amount: adj });
  return items;
}

/** Split `amount` over periods by their days (the default rule). */
function byDays(amount: number, periods: ResolvedPeriod[], sourceState: string | undefined, how: AllocationPart['how']): AllocationPart[] {
  const total = periods.reduce((s, p) => s + p.days, 0);
  if (!total || !amount) return [];
  return periods.map(p => ({ periodId: p.id, periodState: p.state, sourceState: sourceState || p.state, amount: (amount * p.days) / total, how }));
}

/**
 * Split every income item between the periods: the user's assignment rows first, then the default rule. Default rule:
 * a W-2's state-line wages (box 16) go to the periods in that state (or, if the filer never lived there, are sourced to
 * it and spread by days); the rest of box 1 and every other item is spread over the periods by days. An item's own state
 * (rental property) is its source state. The net operating loss deduction has no default part, because this year's facts do
 * not say where the loss arose; the excess business loss adjustment is divided like the business losses it limits; stock
 * option income and the Medicaid waiver exclusion are divided like the wages.
 */
export function allocateIncome(input: TaxAppState, federal: FederalResult, plan: ResidencyPlan): AllocatedItem[] {
  const periods = plan.periods;
  const rows = input.incomeAssignments || [];
  const allocated = incomeItems(input, federal).map((it): AllocatedItem => {
    const mine = rows.filter(a => a.item === it.ref);
    const parts: AllocationPart[] = [];
    if (it.amountByOwnState && !mine.length) {
      it.amountByOwnState.forEach(own => parts.push(...byDays(own.amount, periods, own.state, 'days')));
      return { ref: it.ref, label: it.label, line: it.line, amount: it.amount, parts };
    }
    /** An amount the filer assigned, divided between the item's own states as the whole item is. */
    const assignedToOwnStates = (a: IncomeAssignment, amount: number): AllocationPart[] => (it.amountByOwnState && it.amount
      ? it.amountByOwnState.flatMap(own => assignedParts(a, (amount * own.amount) / it.amount, periods, own.state))
      : assignedParts(a, amount, periods, it.ownState));
    let rest = it.amount;
    const restRows: IncomeAssignment[] = [];
    mine.forEach(a => {
      if (a.amount === undefined || a.amount === null || (a.amount as unknown) === '') { restRows.push(a); return; }
      const amt = assignedAmountWithSign(it, num(a.amount), rest);
      rest -= amt;
      parts.push(...assignedToOwnStates(a, amt));
    });
    if (restRows.length) {
      restRows.forEach(a => parts.push(...assignedToOwnStates(a, rest / restRows.length)));
      rest = 0;
    }
    if (Math.abs(rest) > 0.004) {
      // Default rule for what is left.
      if (it.w2StateLines && it.w2StateLines.length && !mine.length) {
        let left = rest;
        // WP-M2: the lines of states the filer never lived in first (wages earned there while living elsewhere), so a W-2
        // whose home-state line repeats box 1 still sources the other state's wages to it.
        const lived = new Set(periods.map(p => p.state));
        const ordered = it.w2StateLines.filter(sl => !lived.has(sl.state)).concat(it.w2StateLines.filter(sl => lived.has(sl.state)));
        for (const sl of ordered) {
          if (left <= 0) break;
          const amt = Math.min(sl.wages, left);
          const inState = periods.filter(p => p.state === sl.state);
          parts.push(...byDays(amt, inState.length ? inState : periods, sl.state, 'w2_state_line'));
          left -= amt;
        }
        rest = left;
      }
      if (Math.abs(rest) > 0.004 && it.amountByOwnState && it.amount) {
        it.amountByOwnState.forEach(own => parts.push(...byDays((rest * own.amount) / it.amount, periods, own.state, 'days')));
      } else if (Math.abs(rest) > 0.004 && it.line !== 's1-8a') parts.push(...byDays(rest, periods, it.ownState, 'days'));
    }
    const sentenceToCheck = sentenceOnAssignedAmounts(it, mine);
    return { ref: it.ref, label: it.label, line: it.line, amount: it.amount, parts, ...(sentenceToCheck ? { sentenceOnAssignedAmounts: sentenceToCheck } : {}) };
  });
  const wageParts = allocated.filter(x => x.line === '1z').flatMap(x => x.parts);
  const wagesSplit = wageParts.reduce((t, p) => t + p.amount, 0);
  return allocated.map(it => {
    if (otherScheduleOneLineOf(it.ref)?.defaultSplit === 'wages' && wagesSplit > 0 && !rows.some(a => a.item === it.ref)) {
      return { ...it, parts: wageParts.map(p => ({ ...p, amount: it.amount * p.amount / wagesSplit, how: 'follows_wages' as const })) };
    }
    if (it.ref !== EXCESS_BUSINESS_LOSS_ITEM || rows.some(a => a.item === it.ref)) return it;
    const lossParts = allocated.filter(x => BUSINESS_LOSS_LINES.includes(x.line) && x.amount < 0).flatMap(x => x.parts);
    const losses = lossParts.reduce((t, p) => t + p.amount, 0);
    return losses < 0 ? { ...it, parts: lossParts.map(p => ({ ...p, amount: it.amount * p.amount / losses, how: 'follows_business_losses' as const })) } : it;
  });
}

function assignedParts(a: IncomeAssignment, amount: number, periods: ResolvedPeriod[], ownState?: string): AllocationPart[] {
  const p = a.periodId !== undefined && a.periodId !== null ? periods.find(x => String(x.id) === String(a.periodId)) : undefined;
  const source = String(a.state || '').toUpperCase().trim() || undefined;
  if (p) return [{ periodId: p.id, periodState: p.state, sourceState: source || ownState || p.state, amount, how: 'assigned' }];
  return byDays(amount, periods, source || ownState, 'assigned');
}

/** "Jan 1 – Jun 30" labels of periods. */
export function periodsLabel(periods: { startDay: number; endDay: number }[], year: number): string {
  return periods.map(p => `${dayLabel(p.startDay, year)} – ${dayLabel(p.endDay, year)}, ${year}`).join('; ');
}

/** Items of one line that add up to nothing only because rent in one state offsets a loss in another. */
const isRentNettingToZeroAcrossStates = (items: AllocatedItem[], total: number, federalLine: number): boolean =>
  Math.abs(total) < 0.005 && Math.abs(federalLine) < 0.005 && items.some(i => i.ref === 'rental' && i.parts.length > 0);

/** One state's part of the year and of the income. */
export function partYearInfo(code: string, plan: ResidencyPlan, items: AllocatedItem[], federal: FederalResult, year: number): PartYearInfo {
  const mine = plan.periods.filter(p => p.state === code);
  const residentDays = mine.reduce((s, p) => s + p.days, 0);
  const lines: Record<string, PartYearLine> = {};
  const notes = plan.notes.slice();
  const dayShare = plan.yearDays ? residentDays / plan.yearDays : 0;
  const lineSplit = (key: string, fed: number): PartYearLine => {
    const on = items.filter(i => i.line === key);
    const total = on.reduce((s, i) => s + i.amount, 0);
    // Rental properties in several states that net to nothing still leave income in one state and a loss in another.
    const netsToZeroAcrossStates = isRentNettingToZeroAcrossStates(on, total, fed);
    if (!on.length || (Math.abs(total) < 0.005 && !netsToZeroAcrossStates)) {
      const st = r2(fed * dayShare);
      return { federal: r2(fed), resident: st, sourced: 0, state: st, basis: 'days' };
    }
    let res = 0;
    let src = 0;
    on.forEach(i => i.parts.forEach(p => {
      if (p.periodState === code) res += p.amount;
      else if (p.sourceState === code) src += p.amount;
    }));
    // Scale the items' split to the federal line (the line may include amounts no item carries).
    const k = netsToZeroAcrossStates ? 1 : fed / total;
    return { federal: r2(fed), resident: r2(res * k), sourced: r2(src * k), state: r2((res + src) * k), basis: 'items' };
  };
  ALLOCATION_LINES.forEach(l => { lines[l.key] = lineSplit(l.key, l.key === 's1-8z' ? line8dAnd8z(federal) - typedLine8z(federal) : l.federal(federal)); });
  const otherItems = items.filter(i => i.line === OTHER_SCHEDULE_ONE_LINE_KEY);
  if (otherItems.length) {
    const partSum = (counts: (p: AllocationPart) => boolean) => otherItems.reduce((t, i) => t + i.parts.filter(counts).reduce((u, p) => u + p.amount, 0), 0);
    const resident = partSum(p => p.periodState === code);
    const sourced = partSum(p => p.periodState !== code && p.sourceState === code);
    const line = lines['s1-8z'];
    lines['s1-8z'] = {
      federal: r2(line.federal + otherItems.reduce((t, i) => t + i.amount, 0)), resident: r2(line.resident + resident),
      sourced: r2(line.sourced + sourced), state: r2(line.state + resident + sourced), basis: 'items',
    };
  }
  const adjFed = federalAdjustments(federal);
  lines['adj'] = lineSplit('adj', adjFed);
  const sum = (f: keyof PartYearLine) => r2(ALLOCATION_LINES.reduce((s, l) => s + (lines[l.key][f] as number), 0));
  lines['9'] = { federal: sum('federal'), resident: sum('resident'), sourced: sum('sourced'), state: sum('state'), basis: 'items' };
  lines['11'] = {
    federal: r2(lines['9'].federal - lines['adj'].federal), resident: r2(lines['9'].resident - lines['adj'].resident),
    sourced: r2(lines['9'].sourced - lines['adj'].sourced), state: r2(lines['9'].state - lines['adj'].state), basis: 'items',
  };
  items.forEach(itemAllocated => { if (itemAllocated.sentenceOnAssignedAmounts) notes.push(itemAllocated.sentenceOnAssignedAmounts); });
  const byDay = items.filter(i => i.parts.some(p => p.how === 'days') && i.amount);
  const daySplitNote = byDay.length ? `${byDay.length === 1 ? 'One income item was' : `${byDay.length} income items were`} split by days of residence (${byDay.map(i => i.label).join(', ')}). If you know when the income was received, assign it to a residency period.` : undefined;
  if (daySplitNote) notes.push(daySplitNote);
  const unknownSource = items.filter(i => i.ref !== NET_OPERATING_LOSS_ITEM && incomeItemSourceMayDiffer(i.ref) && i.parts.some(p => p.how !== 'assigned'));
  const unknownSourceNote = unknownSource.length ? `${unknownSource.map(i => i.label).join(', ')}: this is divided ${unknownSource.every(i => i.parts.every(p => p.how === 'follows_wages')) ? 'like your wages' : 'by where you lived'}, because the return does not say where it was earned. If it was earned in another state, name that state in the income list under "Moved During the Year?".` : undefined;
  if (unknownSourceNote) notes.push(unknownSourceNote);
  return { code, year, periods: mine, residentDays, yearDays: plan.yearDays, dayShare, label: periodsLabel(mine, year), lines, items, notes, ...(daySplitNote ? { daySplitNote } : {}), ...(unknownSourceNote ? { unknownSourceNote } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------------
// WP-M2: sourcing for nonresident returns and the credit for tax paid to other states.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The residency plan used to source income (WP-M2). A part-year plan as it is; otherwise one period for the state of
 * residence covering the whole year, so that `allocateIncome` sorts every item between the home state and the states it
 * is sourced to (W-2 state lines, a rental's property state, a business form's state, the user's assignment rows).
 */
export function sourcingPlan(input: TaxAppState, residentState: string): ResidencyPlan {
  const plan = residencyPlan(input, residentState);
  if (plan.partYear) return plan;
  const year = Number(input.year) || 2024;
  const yearDays = daysInYear(year);
  const home = plan.residentState;
  return { ...plan, periods: [{ id: 0, state: home, from: `${year}-01-01`, to: `${year}-12-31`, startDay: 1, endDay: yearDays, days: yearDays }] };
}

/** What a nonresident module reads (`ctx.nonresident`): the part-year shape with nothing received as a resident. */
export interface NonresidentInfo extends PartYearInfo {
  /** The states the filer lived in during the year (the home state at the end of the year last). */
  homeStates: string[];
  /** True when a reciprocal agreement with a home state exempts the wages: line '1z' and the W-2 items carry 0 for the state. */
  reciprocalWages: boolean;
  /**
   * The wages the reciprocal agreement exempts: the part of line '1z' the income split sources to the state, scaled to
   * the federal line like `lines` (0 without reciprocity). The engine copies it to the nonresident return as
   * `reciprocalExemptWages`, where a home state's credit reads it.
   */
  reciprocalExemptWages: number;
}

/**
 * One state's sourced income for its nonresident return: for each federal line, the part sourced to the state while
 * living elsewhere (`sourced` = `state`; `resident` is 0). With `reciprocalWages` the wages are left out (reciprocity
 * covers wages only, so other sourced income stays). Notes are left empty: the residency notes belong on the returns of
 * the states lived in.
 */
export function nonresidentInfo(code: string, plan: ResidencyPlan, items: AllocatedItem[], federal: FederalResult, year: number, reciprocalWages: boolean): NonresidentInfo {
  const kept = reciprocalWages
    ? items.map(i => (i.line === '1z' || i.parts.some(p => p.how === 'follows_wages') ? { ...i, parts: i.parts.map(p => (p.sourceState === code ? { ...p, sourceState: p.periodState } : p)) } : i))
    : items;
  const info = partYearInfo(code, plan, kept, federal, year);
  const homeStates = plan.periods.map(p => p.state).filter((s, i, a) => a.indexOf(s) === i);
  const wagesOf = (i: PartYearInfo) => i.lines['1z']?.state || 0;
  const reciprocalExemptWages = reciprocalWages ? r2(Math.max(0, wagesOf(partYearInfo(code, plan, items, federal, year)) - wagesOf(info))) : 0;
  return { ...info, notes: [], daySplitNote: undefined, homeStates, reciprocalWages, reciprocalExemptWages };
}

/**
 * Income received while a resident of `home` and sourced to `other` (WP-M2, the double-taxed income of a credit for tax
 * paid to another state), by allocation line like PartYearInfo.lines, with '9' total income, 'adj' the adjustments and
 * '11' the adjusted gross income. Each line is scaled to the federal line as in `partYearInfo`.
 */
export function incomeSourcedWhileResident(items: AllocatedItem[], federal: FederalResult, home: string, other: string): Record<string, number> {
  const out: Record<string, number> = {};
  const split = (key: string, fed: number) => {
    const on = items.filter(i => i.line === key);
    const total = on.reduce((s, i) => s + i.amount, 0);
    const netsToZeroAcrossStates = isRentNettingToZeroAcrossStates(on, total, fed);
    if (!on.length || (Math.abs(total) < 0.005 && !netsToZeroAcrossStates)) return 0;
    let amt = 0;
    on.forEach(i => i.parts.forEach(p => { if (p.periodState === home && p.sourceState === other) amt += p.amount; }));
    return r2(netsToZeroAcrossStates ? amt : amt * fed / total);
  };
  ALLOCATION_LINES.forEach(l => { out[l.key] = split(l.key, l.key === 's1-8z' ? line8dAnd8z(federal) - typedLine8z(federal) : l.federal(federal)); });
  const otherIncome = items.filter(i => i.line === OTHER_SCHEDULE_ONE_LINE_KEY).flatMap(i => i.parts).filter(p => p.periodState === home && p.sourceState === other);
  out['s1-8z'] = r2(out['s1-8z'] + otherIncome.reduce((t, p) => t + p.amount, 0));
  out['adj'] = split('adj', federalAdjustments(federal));
  out['9'] = r2(ALLOCATION_LINES.reduce((s, l) => s + out[l.key], 0));
  out['11'] = r2(out['9'] - out['adj']);
  return out;
}

/**
 * Of the excess business loss adjustment on the return of `stateOfResidence`, the share sourced to `stateOfSource` while a
 * resident.
 * It follows the adjustment's own split, or the business losses where the federal return has no adjustment.
 */
export function shareOfExcessBusinessLossTaxedByBoth(incomeItemsOfYear: AllocatedItem[], stateOfResidence: string, stateOfSource: string): number {
  const itemsOfFederalAdjustment = incomeItemsOfYear.filter(incomeItem => incomeItem.ref === EXCESS_BUSINESS_LOSS_ITEM);
  const partsOfAdjustment = (itemsOfFederalAdjustment.length ? itemsOfFederalAdjustment : incomeItemsOfYear.filter(incomeItem => BUSINESS_LOSS_LINES.includes(incomeItem.line) && incomeItem.amount < 0)).flatMap(incomeItem => incomeItem.parts);
  const sumOfParts = (countsPartOfItem: (partOfIncomeItem: AllocationPart) => boolean) => partsOfAdjustment.filter(countsPartOfItem).reduce((sumSoFar, partOfIncomeItem) => sumSoFar + partOfIncomeItem.amount, 0);
  const partOnHomeReturn = sumOfParts(partOfIncomeItem => partOfIncomeItem.periodState === stateOfResidence || partOfIncomeItem.sourceState === stateOfResidence);
  return partOnHomeReturn ? sumOfParts(partOfIncomeItem => partOfIncomeItem.periodState === stateOfResidence && partOfIncomeItem.sourceState === stateOfSource) / partOnHomeReturn : 0;
}

/**
 * How a form counts months of residence:
 * - 'at_least_15_days': a month counts when the periods cover 15 days or more of it ("15 days or more is considered a
 *   month": New Jersey GIT-6, Maryland Instruction 13).
 * - 'more_than_15_days': a month counts when the periods cover more than 15 days of it (Idaho's food tax credit and child
 *   tax credit worksheets).
 * - 'rounded_share': days of residence / days in the year x 12, rounded to whole months (Alabama).
 */
export type MonthsRule = 'at_least_15_days' | 'more_than_15_days' | 'rounded_share';

/**
 * Months of residence in `periods` (day numbers within `year`, as in ResolvedPeriod), counted by the form's rule. Days in
 * overlapping periods count once per period, as the periods' own day counts do.
 */
export function monthsOfResidence(periods: { startDay: number; endDay: number }[], year: number, rule: MonthsRule): number {
  if (rule === 'rounded_share') {
    const days = periods.reduce((s, p) => s + (p.endDay - p.startDay + 1), 0);
    return Math.round(days / daysInYear(year) * 12);
  }
  const min = rule === 'at_least_15_days' ? 15 : 16;
  const dayNo = (m: number) => Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / MS_DAY) + 1;
  let months = 0;
  for (let m = 0; m < 12; m++) {
    const a = dayNo(m);
    const b = dayNo(m + 1) - 1;
    const days = periods.reduce((t, p) => t + Math.max(0, Math.min(b, p.endDay) - Math.max(a, p.startDay) + 1), 0);
    if (days >= min) months++;
  }
  return months;
}

/** A ratio rounded as a form says (e.g. 3 or 4 decimals), between 0 and 1. A zero denominator gives 0. */
export function formRatio(numerator: number, denominator: number, decimals: number): number {
  if (!denominator) return 0;
  const f = Math.pow(10, decimals);
  return Math.min(1, Math.max(0, Math.round((numerator / denominator) * f + 1e-9) / f));
}
