/**
 * Amortization: Form 4562 Part VI, lines 42 to 44 (2024 and 2025), and Form 4562-B lines 1 to 3 (from 2026).
 *
 * Sources, read 2026-12-29:
 * - Instructions for Form 4562 (2024) and (2025), Part VI: the costs, their Code sections and periods; "Amortization for
 *   these [section 59(e)] costs should be reported on line 43"; line 44, "on the applicable 'Other Deductions' or 'Other
 *   Expenses' line of your return".
 * - Form 4562-B, December 2026 draft (created 12/10/26): lines 1, 2 and 3. Its instructions are not published, so 2026
 *   follows the 2025 instructions, which describe the same Code sections.
 * - Instructions for Schedule C (2026), Part V: startup costs up to $5,000, less the part of the costs over $50,000, and
 *   the rest over 180 months; reforestation costs up to $10,000 ($5,000 married filing separately), and the rest over 84
 *   months; amortization that begins in 2026 goes on Form 4562-B.
 * - 26 U.S.C. 194(a): the 84 months begin "on the first day of the first month of the second half of the taxable year"
 *   the costs are paid in; 195(b): the month the business begins, and $10,000 / $60,000 for a business begun in 2010.
 * - Instructions for Form 1040 (2025), Schedule 1 line 24d: "Enter reforestation amortization and expenses".
 */
import { dollarsAndCents } from './amount-text.js';
import { amountNotBelowZero, roundToWholeCents } from './entered-amounts.js';
import type { AmortizedCostRow, TaxYear } from './types.js';

type KindOfAmortizedCost = NonNullable<AmortizedCostRow['kindOfAmortizedCost']>;

interface AmortizationRuleOfKind {
  codeSectionOfCost: string;
  /** Left out when the filer gives the months. */
  monthsOfPeriod?: number;
  leastMonthsOfPeriod?: number;
  /** The period begins on July 1 of the year the cost was paid. */
  beginsAtMiddleOfYear?: boolean;
  /** Reported with the costs of earlier years, also in its first year. */
  isAlwaysOnEarlierCostsLine?: boolean;
}

const AMORTIZATION_RULE_OF_KIND: Record<Exclude<KindOfAmortizedCost, ''>, AmortizationRuleOfKind> = {
  section197Intangible: { codeSectionOfCost: '197', monthsOfPeriod: 180 },
  startupCosts: { codeSectionOfCost: '195', monthsOfPeriod: 180 },
  reforestationCosts: { codeSectionOfCost: '194', monthsOfPeriod: 84, beginsAtMiddleOfYear: true },
  leaseAcquisitionCosts: { codeSectionOfCost: '178' },
  pollutionControlFacility: { codeSectionOfCost: '169', leastMonthsOfPeriod: 60 },
  domesticResearch: { codeSectionOfCost: '174A', leastMonthsOfPeriod: 60 },
  domesticResearchBefore2025: { codeSectionOfCost: '174', monthsOfPeriod: 60, beginsAtMiddleOfYear: true },
  foreignResearch: { codeSectionOfCost: '174', monthsOfPeriod: 180, beginsAtMiddleOfYear: true },
  geologicalCosts: { codeSectionOfCost: '167(h)', monthsOfPeriod: 24, beginsAtMiddleOfYear: true },
  optionalWriteOff: { codeSectionOfCost: '59(e)', isAlwaysOnEarlierCostsLine: true },
  otherIntangible: { codeSectionOfCost: '167' },
};
export const amortizationRuleOfKind = (kindOfAmortizedCost: string | undefined): AmortizationRuleOfKind | undefined => AMORTIZATION_RULE_OF_KIND[(kindOfAmortizedCost || '') as Exclude<KindOfAmortizedCost, ''>];

/** Reforestation costs deducted at once for each qualified timber property and year. */
const REFORESTATION_EXPENSE_LIMIT = 10000;
const REFORESTATION_EXPENSE_LIMIT_MARRIED_SEPARATELY = 5000;
/** Startup costs deducted at once, and the costs above which that amount goes down. */
const STARTUP_EXPENSE_LIMIT = { largestDeductionAtOnce: 5000, costsBeforeReduction: 50000 };
const STARTUP_EXPENSE_LIMIT_OF_2010 = { largestDeductionAtOnce: 10000, costsBeforeReduction: 60000 };

export interface AmortizedCostResult {
  id: number;
  description: string;
  usedIn: string;
  codeSectionOfCost: string;
  beginsThisYear: boolean;
  /** The month the period begins, YYYY-MM. */
  firstMonthAmortized: string;
  /** Amortization, and any part deducted at once this year. */
  deductionThisYear: number;
  /** The numbers behind it, for the working. */
  workingOfCost: Record<string, number>;
}

export interface AmortizationOfYear {
  /** Lines 42, 43 and 44; from 2026 lines 1, 2 and 3 of Form 4562-B. */
  amortizationFormLines: Record<string, number>;
  figuredAmortizedCosts: AmortizedCostResult[];
  /** What goes to each activity's other expenses, the parts deducted at once included. */
  amortizationByActivity: Record<string, number>;
  notesOnAmortization: string[];
}

const monthNumberOfDate = (dateFilerEntered: string) => Number(dateFilerEntered.slice(0, 4)) * 12 + Number(dateFilerEntered.slice(5, 7)) - 1;

export const enteredAmortizedCosts = (amortizedCostRows?: AmortizedCostRow[]): AmortizedCostRow[] => (amortizedCostRows || []).filter(amortizedCostRow => amountNotBelowZero(amortizedCostRow.costToAmortize) > 0);

export function computeAmortizationOfYear(amortizationInputOfYear: {
  taxReturnYear: TaxYear;
  amortizedCostRows: AmortizedCostRow[];
  isMarriedFilingSeparately: boolean;
  shortTaxYear?: { firstDayOfYear: string; lastDayOfYear: string };
}): AmortizationOfYear {
  const { taxReturnYear } = amortizationInputOfYear;
  const notesOnAmortization: string[] = [];
  const amortizationByActivity: Record<string, number> = {};
  const firstMonthOfYear = amortizationInputOfYear.shortTaxYear ? monthNumberOfDate(amortizationInputOfYear.shortTaxYear.firstDayOfYear) : taxReturnYear * 12;
  const lastMonthOfYear = amortizationInputOfYear.shortTaxYear ? monthNumberOfDate(amortizationInputOfYear.shortTaxYear.lastDayOfYear) : taxReturnYear * 12 + 11;
  const figuredAmortizedCosts: AmortizedCostResult[] = [];
  let amortizationBegunThisYear = 0;
  let amortizationBegunBefore = 0;

  enteredAmortizedCosts(amortizationInputOfYear.amortizedCostRows).forEach(amortizedCostRow => {
    const nameOfCost = (amortizedCostRow.description || '').trim() || `cost ${amortizedCostRow.id}`;
    const ruleOfKind = amortizationRuleOfKind(amortizedCostRow.kindOfAmortizedCost);
    const dateFilerEntered = String(amortizedCostRow.dateAmortizationBegins || '');
    if (!ruleOfKind || !/^\d{4}-\d{2}/.test(dateFilerEntered)) {
      notesOnAmortization.push(`Amortization of ${nameOfCost}: ${!ruleOfKind ? 'choose what kind of cost it is' : 'enter the date it begins'}; nothing is figured without it.`);
      return;
    }
    const yearAmortizationBegan = Number(dateFilerEntered.slice(0, 4));
    if (yearAmortizationBegan > taxReturnYear) {
      notesOnAmortization.push(`Amortization of ${nameOfCost} begins after ${taxReturnYear}, so nothing is deducted this year.`);
      return;
    }
    const monthsFilerEntered = Math.floor(amountNotBelowZero(amortizedCostRow.monthsOfAmortization));
    const monthsOfPeriod = ruleOfKind.monthsOfPeriod || Math.max(monthsFilerEntered, ruleOfKind.leastMonthsOfPeriod || 0);
    if (monthsOfPeriod <= 0) {
      notesOnAmortization.push(`Amortization of ${nameOfCost}: enter over how many months it is amortized; nothing is figured without it.`);
      return;
    }
    if (ruleOfKind.leastMonthsOfPeriod && monthsFilerEntered < ruleOfKind.leastMonthsOfPeriod) notesOnAmortization.push(`Amortization of ${nameOfCost}: section ${ruleOfKind.codeSectionOfCost} needs at least ${ruleOfKind.leastMonthsOfPeriod} months, so ${monthsOfPeriod} are used.`);
    const middleOfTheYearPaid = yearAmortizationBegan === taxReturnYear && amortizationInputOfYear.shortTaxYear ? firstMonthOfYear + Math.floor((lastMonthOfYear - firstMonthOfYear + 1) / 2) : yearAmortizationBegan * 12 + 6;
    const firstMonthAmortized = ruleOfKind.beginsAtMiddleOfYear ? middleOfTheYearPaid : monthNumberOfDate(dateFilerEntered);
    const costToAmortize = roundToWholeCents(amountNotBelowZero(amortizedCostRow.costToAmortize));
    const workingOfCost: Record<string, number> = { costToAmortize };
    let deductedAtOnce = 0;
    if (amortizedCostRow.kindOfAmortizedCost === 'startupCosts') {
      const { largestDeductionAtOnce, costsBeforeReduction } = yearAmortizationBegan === 2010 ? STARTUP_EXPENSE_LIMIT_OF_2010 : STARTUP_EXPENSE_LIMIT;
      const costsOverLimit = roundToWholeCents(Math.max(0, costToAmortize - costsBeforeReduction));
      const mostDeductedAtOnce = roundToWholeCents(Math.max(0, largestDeductionAtOnce - costsOverLimit));
      deductedAtOnce = Math.min(costToAmortize, mostDeductedAtOnce);
      Object.assign(workingOfCost, { largestDeductionAtOnce, costsBeforeReduction, costsOverLimit, mostDeductedAtOnce, deductedAtOnce });
    } else if (amortizedCostRow.kindOfAmortizedCost === 'reforestationCosts') {
      const mostDeductedAtOnce = amortizationInputOfYear.isMarriedFilingSeparately ? REFORESTATION_EXPENSE_LIMIT_MARRIED_SEPARATELY : REFORESTATION_EXPENSE_LIMIT;
      deductedAtOnce = Math.min(costToAmortize, mostDeductedAtOnce);
      Object.assign(workingOfCost, { mostDeductedAtOnce, deductedAtOnce });
    }
    const amountLeftToAmortize = roundToWholeCents(costToAmortize - deductedAtOnce);
    const monthsThisYear = Math.max(0, Math.min(lastMonthOfYear, firstMonthAmortized + monthsOfPeriod - 1) - Math.max(firstMonthOfYear, firstMonthAmortized) + 1);
    const amortizationThisYear = roundToWholeCents(amountLeftToAmortize / monthsOfPeriod * monthsThisYear);
    const beginsThisYear = yearAmortizationBegan === taxReturnYear;
    const deductionThisYear = roundToWholeCents(amortizationThisYear + (beginsThisYear ? deductedAtOnce : 0));
    Object.assign(workingOfCost, { amortizableAmount: amountLeftToAmortize, monthsOfPeriod, monthsThisYear, amortizationThisYear });
    if (beginsThisYear && deductedAtOnce > 0) workingOfCost.deductionThisYear = deductionThisYear;
    if (beginsThisYear && !ruleOfKind.isAlwaysOnEarlierCostsLine) amortizationBegunThisYear += amortizationThisYear;
    else amortizationBegunBefore += amortizationThisYear;
    if (!amortizedCostRow.usedIn) notesOnAmortization.push(`Amortization of ${nameOfCost} is not linked to a business, farm or rental property, so it is not deducted.`);
    else if (amortizedCostRow.usedIn === 'timber' && amortizedCostRow.kindOfAmortizedCost !== 'reforestationCosts') notesOnAmortization.push(`Amortization of ${nameOfCost}: only reforestation costs go on Schedule 1 line 24d, so it is not deducted.`);
    else amortizationByActivity[amortizedCostRow.usedIn] = roundToWholeCents((amortizationByActivity[amortizedCostRow.usedIn] || 0) + deductionThisYear);
    figuredAmortizedCosts.push({
      id: amortizedCostRow.id, description: nameOfCost, usedIn: amortizedCostRow.usedIn || '', codeSectionOfCost: ruleOfKind.codeSectionOfCost, beginsThisYear,
      firstMonthAmortized: `${Math.floor(firstMonthAmortized / 12)}-${String(firstMonthAmortized % 12 + 1).padStart(2, '0')}`, deductionThisYear, workingOfCost,
    });
    if (amortizedCostRow.kindOfAmortizedCost === 'section197Intangible' && beginsThisYear) notesOnAmortization.push(`Amortization of ${nameOfCost}: the 180 months begin with the later of the month it was acquired and the month the business began.`);
  });

  const [lineBegunThisYear, lineBegunBefore, lineOfTotal] = taxReturnYear >= 2026 ? ['1', '2', '3'] : ['42', '43', '44'];
  const amortizationFormLines: Record<string, number> = { [lineBegunThisYear]: roundToWholeCents(amortizationBegunThisYear), [lineBegunBefore]: roundToWholeCents(amortizationBegunBefore) };
  amortizationFormLines[lineOfTotal] = roundToWholeCents(amortizationFormLines[lineBegunThisYear] + amortizationFormLines[lineBegunBefore]);
  const deductedAtOnceThisYear = roundToWholeCents(figuredAmortizedCosts.reduce((totalSoFarDeducted, figuredAmortizedCost) => totalSoFarDeducted + figuredAmortizedCost.deductionThisYear, 0) - amortizationFormLines[lineOfTotal]);
  if (deductedAtOnceThisYear > 0) notesOnAmortization.push(`${dollarsAndCents(deductedAtOnceThisYear)} of startup or reforestation costs is deducted at once. It isn't amortization, so it isn't on ${taxReturnYear >= 2026 ? 'Form 4562-B' : 'Form 4562 line 44'}; it goes on the same line of the return.`);
  return { amortizationFormLines, figuredAmortizedCosts, amortizationByActivity, notesOnAmortization };
}
