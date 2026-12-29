/**
 * Schedule 1 lines 8c, 8e to 8o and 8q to 8v on the returns that build their income by class instead of starting from
 * federal AGI (WP-F8: Arkansas, Mississippi, New Jersey and Pennsylvania). Each state module says on which of its lines
 * an amount goes, or why it is left out; this file reads the amounts, their owner and their part-year or nonresident
 * share, and keeps an amount the filer already typed on the state's own line from being counted twice.
 *
 * Lines 8a, 8b, 8d, 8p and 8z have rules of their own in each module.
 */
import { computeForm8853PartII } from '../form8853.js';
import type { PersonRole } from '../types.js';
import { addsFederalAmountBesideTyped, dollars, num, pos, typedOtherIncomeOfPerson } from './common.js';
import type { AllocatedItem } from './residency.js';
import type { StateContext } from './types.js';

/** A Schedule 1 line, with line 8e in two: medical savings account distributions (figured) and the typed amount. */
export type ScheduleOneOtherIncomeKind =
  '8c' | '8e medical savings account' | '8e typed' | '8f' | '8g' | '8h' | '8i' | '8j' | '8k' | '8l' | '8m' | '8n' | '8o' | '8q' | '8r' | '8t' | '8u' | '8v';

export const SCHEDULE_ONE_OTHER_INCOME_LABELS: Record<ScheduleOneOtherIncomeKind, string> = {
  '8c': 'canceled debt (Schedule 1 line 8c)',
  '8e medical savings account': 'Archer MSA and Medicare Advantage MSA distributions (Schedule 1 line 8e)',
  '8e typed': 'long-term care contract payments and other Form 8853 income (Schedule 1 line 8e)',
  '8f': 'health savings account income (Schedule 1 line 8f)',
  '8g': 'Alaska Permanent Fund dividends (Schedule 1 line 8g)',
  '8h': 'jury duty pay (Schedule 1 line 8h)',
  '8i': 'prizes and awards (Schedule 1 line 8i)',
  '8j': 'income from an activity not engaged in for profit (Schedule 1 line 8j)',
  '8k': 'stock options (Schedule 1 line 8k)',
  '8l': 'rental of personal property (Schedule 1 line 8l)',
  '8m': 'Olympic and Paralympic medals and prize money (Schedule 1 line 8m)',
  '8n': 'section 951(a) inclusion (Schedule 1 line 8n)',
  '8o': 'section 951A(a) inclusion (Schedule 1 line 8o)',
  '8q': 'taxable ABLE account distributions (Schedule 1 line 8q)',
  '8r': 'scholarship and fellowship grants (Schedule 1 line 8r)',
  '8t': 'nonqualified deferred compensation or nongovernmental 457 plan pension (Schedule 1 line 8t)',
  '8u': 'wages earned while incarcerated (Schedule 1 line 8u)',
  '8v': 'digital assets received as ordinary income (Schedule 1 line 8v)',
};

/** One person's amount of one kind, and the parts of it a part-year or nonresident return of the state counts. */
export interface ScheduleOneOtherIncomeAmount {
  owner: PersonRole;
  kind: ScheduleOneOtherIncomeKind;
  amount: number;
  /** Received while a resident of the state, or from its sources (the whole amount on a full-year return). */
  stateAmount: number;
  /** Received while a resident of the state (the whole amount on a full-year return). */
  residentAmount: number;
}

const PEOPLE: PersonRole[] = ['taxpayer', 'spouse'];
const isOtherIncomeItem = (item: AllocatedItem) => /^schedule1Line:8[c-v]$/.test(item.ref) && item.ref !== 'schedule1Line:8d';

export function shareOfScheduleOneItem(ctx: StateContext, stateCode: string, scheduleOneLine: string): { state: number; resident: number } {
  const split = ctx.residency === 'part_year' ? ctx.partYear : ctx.residency === 'nonresident' ? ctx.nonresident : undefined;
  if (!split) return { state: 1, resident: 1 };
  const item = split.items.find(i => i.ref === `schedule1Line:${scheduleOneLine}`);
  if (!item || !item.amount) return { state: split.dayShare, resident: split.dayShare };
  const sum = (counts: (part: AllocatedItem['parts'][number]) => boolean) => item.parts.filter(counts).reduce((t, p) => t + p.amount, 0) / item.amount;
  return { state: sum(p => p.periodState === stateCode || p.sourceState === stateCode), resident: sum(p => p.periodState === stateCode) };
}

/** Form 8853 income (lines 8 and 12) of each spouse: one form for both, divided by each one's own distributions. */
export function medicalSavingsAccountIncomeOfEachSpouse(ctx: StateContext): Record<PersonRole, number> {
  const joint = ctx.input.filingStatus === 'married_joint';
  const distributions = ctx.input.adjustments?.msaDistributions || [];
  const form8853Income = (rows: typeof distributions) => { const { lines } = computeForm8853PartII(rows, joint); return num(lines['8']) + num(lines['12']); };
  const all = distributions.length ? form8853Income(distributions) : 0;
  if (!all) return { taxpayer: 0, spouse: 0 };
  const alone = (owner: PersonRole) => form8853Income(distributions.filter(d => (joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer') === owner));
  const taxpayer = alone('taxpayer');
  const spouse = joint ? alone('spouse') : 0;
  return { taxpayer: all * taxpayer / (taxpayer + spouse), spouse: all * spouse / (taxpayer + spouse) };
}

/**
 * The amounts, as the federal return figures them: line 8c after Form 982, line 8e with Form 8853 lines 8 and 12, line 8f
 * from Form 8889 when it is filled in. Lines 8t and 8u that a W-2 also has in box 1 are left out: the state wages have them.
 */
export function scheduleOneOtherIncomeAmounts(ctx: StateContext, stateCode: string): ScheduleOneOtherIncomeAmount[] {
  const joint = ctx.input.filingStatus === 'married_joint';
  const typed = typedOtherIncomeOfPerson(ctx);
  const inW2: Record<PersonRole, Record<string, number>> = { taxpayer: {}, spouse: {} };
  (ctx.input.otherIncome?.otherIncomeItems || []).forEach(item => {
    if (!item.reportedInW2Box1 || (item.line !== '8t' && item.line !== '8u') || (!joint && item.owner === 'spouse')) return;
    const owner: PersonRole = item.owner === 'spouse' ? 'spouse' : 'taxpayer';
    inW2[owner][item.line] = (inW2[owner][item.line] || 0) + pos(item.amount);
  });
  const medicalSavingsIncome = medicalSavingsAccountIncomeOfEachSpouse(ctx);
  const form8889 = ctx.federal.form8889PartsIIAndIII || [];
  const amounts: ScheduleOneOtherIncomeAmount[] = [];
  PEOPLE.forEach(owner => {
    (Object.keys(SCHEDULE_ONE_OTHER_INCOME_LABELS) as ScheduleOneOtherIncomeKind[]).forEach(kind => {
      const line = kind.slice(0, 2);
      let amount = num(typed[owner][line]) - num(inW2[owner][line]);
      if (kind === '8e medical savings account') amount = medicalSavingsIncome[owner];
      if (kind === '8f' && form8889.length) amount = form8889.filter(f => f.owner === owner).reduce((t, f) => t + f.income, 0);
      if (!amount) return;
      const share = shareOfScheduleOneItem(ctx, stateCode, line);
      amounts.push({ owner, kind, amount, stateAmount: amount * share.state, residentAmount: amount * share.resident });
    });
  });
  return amounts;
}

/** Where a state puts each kind: the line of its own return, or the reason it is left out ('' says nothing). */
export type StateLineOfOtherIncome = Record<ScheduleOneOtherIncomeKind, { line: string } | { leftOut: string }>;

export interface OtherIncomeOnStateLines {
  counted: (ScheduleOneOtherIncomeAmount & { line: string })[];
  notes: string[];
}

/** The panel question that says whether amounts typed on the state's own lines already hold the federal amounts. */
export const federalOtherIncomeInTypedAmountField = (typedAmountName: string): { key: string; label: string; kind: 'select'; options: [string, string][] } => ({
  key: 'federalOtherIncomeInTypedAmount', kind: 'select',
  label: `Does ${typedAmountName} already hold other income from federal Schedule 1 (lines 8c to 8v)?`,
  options: [['', 'Not answered'], ['no', 'No: add that income from my federal return'], ['yes', 'Yes: do not add it']],
});

/**
 * Put each amount on its state line. When the filer typed an amount on that line of the state's own panel, the typed
 * amount is used alone until the panel question is answered "No".
 */
export function otherIncomeOnStateLines(ctx: StateContext, stateCode: string, lineOf: StateLineOfOtherIncome, typedRowsOnLine: (line: string) => Record<string, unknown>[], describeLine: (line: string) => string): OtherIncomeOnStateLines {
  const counted: OtherIncomeOnStateLines['counted'] = [];
  const notes: string[] = [];
  const asDollars = (amount: number) => `$${dollars(amount).toLocaleString('en-US')}`;
  const listed = (amounts: ScheduleOneOtherIncomeAmount[]) => {
    const byKind = new Map<ScheduleOneOtherIncomeKind, number>();
    amounts.forEach(a => byKind.set(a.kind, (byKind.get(a.kind) || 0) + a.amount));
    return [...byKind].map(([kind, amount]) => `${asDollars(amount)} of ${SCHEDULE_ONE_OTHER_INCOME_LABELS[kind]}`).join(', ');
  };
  const byLine = new Map<string, ScheduleOneOtherIncomeAmount[]>();
  const byReason = new Map<string, ScheduleOneOtherIncomeAmount[]>();
  scheduleOneOtherIncomeAmounts(ctx, stateCode).forEach(a => {
    const place = lineOf[a.kind];
    if ('line' in place) byLine.set(place.line, [...(byLine.get(place.line) || []), a]);
    else if (place.leftOut) byReason.set(place.leftOut, [...(byReason.get(place.leftOut) || []), a]);
  });
  byLine.forEach((amounts, line) => {
    const rows = typedRowsOnLine(line).filter(r => num(r.amount));
    const typedAmount = rows.reduce((t, r) => t + num(r.amount), 0);
    const answers = rows.map(r => r.federalOtherIncomeInTypedAmount);
    const answer = answers.includes('yes') ? 'yes' : answers.includes('no') ? 'no' : '';
    if (!rows.length || addsFederalAmountBesideTyped(rows.length ? 1 : 0, answer)) {
      amounts.forEach(a => counted.push({ ...a, line }));
      notes.push(`${describeLine(line)} includes ${listed(amounts)} from your federal return.`);
    } else if (answer !== 'yes') {
      notes.push(`${describeLine(line)}: ${listed(amounts)} on your federal return is not added, because you typed ${asDollars(typedAmount)} there, which may already include it. Answer the question beside that amount: "No" adds it.`);
    }
  });
  byReason.forEach((amounts, reason) => { notes.push(`Not added: ${listed(amounts)}. ${reason}`); });
  return { counted, notes };
}

/** Allocation lines without the items this file places one by one: their federal and state amounts. */
export function allocationLinesWithoutOtherIncomeItems(ctx: StateContext, stateCode: string, keys: string[]): { federal: number; state: number } {
  const split = ctx.residency === 'nonresident' ? ctx.nonresident : ctx.partYear;
  const out = { federal: 0, state: 0 };
  if (!split) return out;
  keys.forEach(k => { out.federal += num(split.lines[k]?.federal); out.state += num(split.lines[k]?.state); });
  if (keys.includes('s1-8z')) split.items.filter(isOtherIncomeItem).forEach(i => {
    out.federal -= i.amount;
    out.state -= i.parts.filter(p => p.periodState === stateCode || p.sourceState === stateCode).reduce((t, p) => t + p.amount, 0);
  });
  return { federal: Math.round(out.federal * 100) / 100, state: Math.round(out.state * 100) / 100 };
}
