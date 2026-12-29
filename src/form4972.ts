/**
 * Form 4972, Tax on Lump-Sum Distributions (WP-F8): the 20% capital gain election and the 10-year tax option for the whole
 * balance of a qualified plan whose participant was born before January 2, 1936.
 *
 * Sources, read 2026-12-25: Form 4972 with its instructions for 2024 and 2025 (irs-prior/f4972--2024.pdf, --2025.pdf) and
 * 2026 (irs-pdf/f4972.pdf, created 11/6/26); Pub. 575 (2024), Lump-Sum Distributions, with two filled-in examples (the
 * 2025 edition refers to the 2024 one). The three years have the same lines and the same Tax Rate Schedule.
 *
 * - "If you use Part III of Form 4972, don't include any part of the distribution on Form 1040 ... lines 5a and 5b." With
 *   Part II alone, "report only the ordinary income portion of the distribution" there.
 * - Line 30 is added to Form 1040 line 16. It is left out of Form 6251 line 10 and Form 1116 line 20.
 */
import { dollarsAndCents } from './amount-text.js';
import { FilerInfo, IncomeSource, LumpSumDistributionRow, PersonRole } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** The participant must be "born before January 2, 1936". */
export const FORM_4972_BORN_BEFORE = '1936-01-02';
/** Line 9 is only for participants who "died before August 21, 1996", up to $5,000. */
export const DEATH_BENEFIT_EXCLUSION_DIED_BEFORE = '1996-08-21';
export const DEATH_BENEFIT_EXCLUSION_LIMIT = 5000;

/** Tax Rate Schedule for lines 24 and 27: over, tax on that amount, rate on the rest. */
const TAX_RATE_SCHEDULE: [number, number, number][] = [
  [0, 0, 0.11], [1190, 130.90, 0.12], [2270, 260.50, 0.14], [4530, 576.90, 0.15], [6690, 900.90, 0.16], [9170, 1297.70, 0.18],
  [11440, 1706.30, 0.20], [13710, 2160.30, 0.23], [17160, 2953.80, 0.26], [22880, 4441.00, 0.30], [28600, 6157.00, 0.34],
  [34320, 8101.80, 0.38], [42300, 11134.20, 0.42], [57190, 17388.00, 0.48], [85790, 31116.00, 0.50],
];

export function lumpSumRateScheduleTax(amount: number): number {
  const row = TAX_RATE_SCHEDULE.filter(([over]) => amount > over).pop();
  return row ? r2(row[1] + (amount - row[0]) * row[2]) : 0;
}

export interface Form4972ForParticipant {
  recipient: PersonRole;
  /** The plan participant: the recipient, or the name typed. */
  participant: string;
  sourceIds: number[];
  /** The filer's own Forms 1099-R box 2a, with unrealized appreciation the filer elects to have taxed now. */
  distributions: { sourceId: number; taxableAmount: number }[];
  /** The filer's own box 3 (with its part of that appreciation), whether or not the 20% election is made. */
  capitalGain: number;
  /** Box 9a as a fraction: lines 8 to 28 are for the whole distribution. */
  shareOfDistribution: number;
  /** The whole death benefit exclusion, before it is divided between lines 6 and 9. */
  deathBenefitExclusion: number;
  receivedAs: 'participant' | 'beneficiary' | 'alternatePayee';
  usesCapitalGainElection: boolean;
  usesTenYearOption: boolean;
  lines: Record<string, number>;
  /** Line 30 (or line 7 alone, without the 10-year option). */
  tax: number;
}

export interface Form4972Result {
  forms: Form4972ForParticipant[];
  tax: number;
  /** Lines 6 and 10 together, the filer's own part: the amount some states add to income. */
  taxedAmount: number;
  notes: string[];
}

export function enteredLumpSums(rows?: LumpSumDistributionRow[]): LumpSumDistributionRow[] {
  return (rows || []).filter(row => row.sourceId !== undefined && String(row.sourceId) !== '');
}

/** Part I: why a distribution can't use the form, or undefined when it can. */
function reasonNotQualified(row: LumpSumDistributionRow, source: IncomeSource | undefined, filer: FilerInfo | undefined): string | undefined {
  if (!source) return 'choose the Form 1099-R it is on';
  const codes = String(source.distributionCode || '').toUpperCase();
  if (source.iraSepSimple) return 'a distribution from an IRA does not qualify';
  if (/[GH]/.test(codes) || positive(source.rolledOver) > 0 || row.wasPartlyRolledOver) return 'no part of it may be rolled over (line 2)';
  if (/[8P]/.test(codes)) return 'a corrective distribution does not qualify';
  if (!row.isWholeBalance) return 'it must be the whole balance from all plans of one kind of the employer, not a tax-sheltered annuity (line 1)';
  if (row.usedFormBefore) return 'the form can be used only once after 1986 for each participant (line 5)';
  const isParticipant = (row.receivedAs || 'participant') === 'participant';
  const birthDate = String(row.participantBirthDate || (isParticipant ? filer?.dateOfBirth : '') || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return 'enter the birth date of the person who earned the pension';
  if (birthDate >= FORM_4972_BORN_BEFORE) return 'the person who earned the pension must be born before January 2, 1936 (lines 3 and 4)';
  if (row.receivedAs !== 'beneficiary' && !row.wasInPlanFiveYears) return 'the participant must have been in the plan for at least 5 years before (line 4)';
  if (!row.electsCapitalGain && !row.electsTenYearOption) return 'choose the 20% capital gain election, the 10-year tax option, or both';
  return undefined;
}

/** Parts II and III for all distributions of one participant to one recipient. */
export function computeForm4972Lines(input: {
  taxableAmount: number; // box 2a
  capitalGain: number; // box 3
  /** Box 6, zero unless the recipient elects to have it taxed now. */
  unrealizedAppreciationIncluded: number;
  annuityValue: number; // box 8
  /** Boxes 9a and 8b as fractions; 1 when there is one recipient. */
  shareOfDistribution: number;
  shareOfAnnuity: number;
  /** The whole exclusion and the whole estate tax on the lump sum, for all recipients. */
  deathBenefitExclusion: number;
  estateTax: number;
  electsCapitalGain: boolean;
  electsTenYearOption: boolean;
}): Record<string, number> {
  const L: Record<string, number> = {};
  const share = input.shareOfDistribution;
  const appreciation = input.unrealizedAppreciationIncluded;
  // NUA Worksheet lines C, E and F.
  const capitalGainAppreciation = input.taxableAmount > 0 ? r2(appreciation * Math.min(1, input.capitalGain / input.taxableAmount)) : 0;
  const ordinaryAppreciation = r2(appreciation - capitalGainAppreciation);
  // Death Benefit Worksheet lines A to C.
  const wholeCapitalGain = r2(input.capitalGain + capitalGainAppreciation);
  const capitalGainFraction = input.electsCapitalGain && input.taxableAmount + appreciation > 0 ? Math.min(1, wholeCapitalGain / (input.taxableAmount + appreciation)) : 0;
  if (input.electsCapitalGain) {
    L['6'] = r2(Math.max(0, wholeCapitalGain - (input.deathBenefitExclusion + input.estateTax) * share * capitalGainFraction));
    L['7'] = r2(L['6'] * 0.2);
  }
  if (!input.electsTenYearOption) return L;
  L['8'] = r2((input.electsCapitalGain ? input.taxableAmount - input.capitalGain + ordinaryAppreciation : input.taxableAmount + appreciation) / share);
  L['9'] = r2(input.deathBenefitExclusion * (1 - capitalGainFraction));
  L['10'] = r2(Math.max(0, L['8'] - L['9']));
  L['11'] = r2(input.annuityValue / input.shareOfAnnuity);
  L['12'] = r2(L['10'] + L['11']);
  if (L['12'] < 70000) {
    L['13'] = r2(Math.min(10000, L['12'] * 0.5));
    L['14'] = r2(Math.max(0, L['12'] - 20000));
    L['15'] = r2(L['14'] * 0.2);
    L['16'] = r2(Math.max(0, L['13'] - L['15']));
  }
  const allowance = L['16'] || 0;
  L['17'] = r2(L['12'] - allowance);
  L['18'] = r2(input.estateTax * (1 - capitalGainFraction));
  L['19'] = r2(Math.max(0, L['17'] - L['18']));
  L['23'] = r2(L['19'] * 0.1);
  L['24'] = lumpSumRateScheduleTax(L['23']);
  L['25'] = r2(L['24'] * 10);
  if (L['11'] > 0) {
    L['20'] = L['11'] / L['12'];
    L['21'] = r2(allowance * L['20']);
    L['22'] = r2(L['11'] - L['21']);
    L['26'] = r2(L['22'] * 0.1);
    L['27'] = lumpSumRateScheduleTax(L['26']);
    L['28'] = r2(L['27'] * 10);
  }
  L['29'] = r2(Math.max(0, L['25'] - (L['28'] || 0)) * share);
  L['30'] = r2((L['7'] || 0) + L['29']);
  return L;
}

/**
 * Every Form 4972 on the return, and the Forms 1099-R as the rest of the return sees them: without the distribution when
 * the 10-year option is used, and without its capital gain part when only the 20% election is. Withholding stays.
 */
export function figureLumpSumDistributions(input: {
  rows: LumpSumDistributionRow[];
  sources: IncomeSource[];
  taxpayer?: FilerInfo;
  spouse?: FilerInfo;
  isJointReturn: boolean;
}): { form4972: Form4972Result; sources: IncomeSource[] } {
  const notes: string[] = [];
  const groups = new Map<string, { row: LumpSumDistributionRow; source: IncomeSource }[]>();
  const usedSourceIds = new Set<number>();
  const recipientOf = (source: IncomeSource): PersonRole => (input.isJointReturn && source.owner === 'spouse' ? 'spouse' : 'taxpayer');
  input.rows.forEach(row => {
    const source = input.sources.find(s => s.type === '1099-R' && String(s.id) === String(row.sourceId));
    const reason = source && usedSourceIds.has(source.id) ? 'this Form 1099-R is on another row already'
      : reasonNotQualified(row, source, source && recipientOf(source) === 'spouse' ? input.spouse : input.taxpayer);
    if (reason || !source) {
      notes.push(`Form 4972 is not used for the lump sum from ${source?.payer || 'a plan'}: ${reason}. It stays on lines 5a and 5b.`);
      return;
    }
    usedSourceIds.add(source.id);
    const participant = (row.receivedAs || 'participant') === 'participant' ? '' : String(row.participantName || '').trim().toLowerCase();
    const key = `${recipientOf(source)}|${row.receivedAs || 'participant'}|${participant}`;
    groups.set(key, [...(groups.get(key) || []), { row, source }]);
  });

  const replaced = new Map<number, IncomeSource>();
  const forms = Array.from(groups.values()).map((group): Form4972ForParticipant => {
    const total = (pick: (g: { row: LumpSumDistributionRow; source: IncomeSource }) => number) => r2(group.reduce((t, g) => t + pick(g), 0));
    const first = group[0].row;
    // "You must treat all those distributions the same way."
    const electsCapitalGain = group.some(g => g.row.electsCapitalGain) && total(g => positive(g.row.capitalGainBox3)) > 0;
    const electsTenYearOption = group.some(g => g.row.electsTenYearOption);
    const percent = (typed: unknown, fallback: number) => (positive(typed) > 0 ? Math.min(1, positive(typed) / 100) : fallback);
    const shareOfDistribution = percent(first.shareOfDistributionPercent, 1);
    const mayExcludeDeathBenefit = first.receivedAs === 'beneficiary' && !!first.participantDeathDate && first.participantDeathDate < DEATH_BENEFIT_EXCLUSION_DIED_BEFORE;
    const appreciationOf = (g: { row: LumpSumDistributionRow }) => (g.row.includesUnrealizedAppreciation ? positive(g.row.unrealizedAppreciationBox6) : 0);
    const taxableAmount = total(g => positive(g.source.amount));
    const capitalGain = total(g => Math.min(positive(g.source.amount), positive(g.row.capitalGainBox3)));
    const deathBenefitExclusion = mayExcludeDeathBenefit ? Math.min(DEATH_BENEFIT_EXCLUSION_LIMIT, positive(first.deathBenefitExclusion)) : 0;
    const lines = computeForm4972Lines({
      taxableAmount, capitalGain, unrealizedAppreciationIncluded: total(appreciationOf),
      annuityValue: total(g => positive(g.row.annuityValueBox8)),
      shareOfDistribution, shareOfAnnuity: percent(first.shareOfAnnuityPercent, shareOfDistribution),
      deathBenefitExclusion,
      estateTax: first.receivedAs === 'beneficiary' ? positive(first.estateTaxOnLumpSum) : 0,
      electsCapitalGain, electsTenYearOption,
    });
    if (positive(first.deathBenefitExclusion) > 0 && !mayExcludeDeathBenefit) notes.push('Form 4972 line 9: the death benefit exclusion is only for beneficiaries of a participant who died before August 21, 1996.');
    if (group.some(g => g.row.electsCapitalGain) && !electsCapitalGain) notes.push('Form 4972 Part II: enter the capital gain in Form 1099-R box 3; without it there is no 20% election.');
    if (group.some(g => positive(g.source.amount) === 0)) notes.push('Form 4972: enter the taxable amount (Form 1099-R box 2a); if the box is blank, figure it as Pub. 575 shows.');
    group.forEach(({ row, source }) => {
      if (electsTenYearOption) {
        replaced.set(source.id, { ...source, amount: 0, grossDistribution: 0, taxableNotDetermined: false, employeeContributions: 0, distributionCode: String(source.distributionCode || '').replace(/A/gi, '') });
      } else if (electsCapitalGain) {
        // Lines 5a and 5b keep the ordinary income part, with the ordinary part of the appreciation when it is taxed now.
        const taxable = positive(source.amount);
        const capitalGain = Math.min(taxable, positive(row.capitalGainBox3));
        const appreciation = row.includesUnrealizedAppreciation ? positive(row.unrealizedAppreciationBox6) : 0;
        const capitalGainAppreciation = taxable > 0 ? r2(appreciation * capitalGain / taxable) : 0;
        replaced.set(source.id, {
          ...source, amount: r2(taxable - capitalGain + appreciation - capitalGainAppreciation),
          ...(source.grossDistribution === undefined ? {} : { grossDistribution: r2(Math.max(0, positive(source.grossDistribution) - capitalGain - capitalGainAppreciation)) }),
          distributionCode: String(source.distributionCode || '').replace(/A/gi, ''),
        });
      }
    });
    const recipient = recipientOf(group[0].source);
    return {
      recipient, participant: String(first.participantName || '').trim() || (first.receivedAs === 'participant' || !first.receivedAs ? 'the recipient' : 'the participant'),
      sourceIds: group.map(g => g.source.id), distributions: group.map(g => ({ sourceId: g.source.id, taxableAmount: r2(positive(g.source.amount) + appreciationOf(g)) })),
      capitalGain: taxableAmount > 0 ? r2(capitalGain * (1 + total(appreciationOf) / taxableAmount)) : 0, shareOfDistribution, deathBenefitExclusion, receivedAs: first.receivedAs || 'participant',
      usesCapitalGainElection: electsCapitalGain, usesTenYearOption: electsTenYearOption,
      lines, tax: electsTenYearOption ? lines['30'] : lines['7'] || 0,
    };
  }).filter(form => form.usesCapitalGainElection || form.usesTenYearOption);
  const tax = r2(forms.reduce((t, f) => t + f.tax, 0));
  const taxedAmount = r2(forms.reduce((t, f) => t + (f.lines['6'] || 0) + (f.lines['10'] || 0) * f.shareOfDistribution, 0));
  if (tax > 0) {
    notes.unshift(`Line 16: includes ${dollarsAndCents(tax)} of tax on a lump-sum distribution from Form 4972 (check box 2).`);
    notes.push('Most states with an income tax also tax a lump sum. Their returns here take it from this form, except Kentucky, which has its own Form 4972-K to fill in.');
  }
  return { form4972: { forms, tax, taxedAmount, notes }, sources: input.sources.map(s => replaced.get(s.id) || s) };
}
