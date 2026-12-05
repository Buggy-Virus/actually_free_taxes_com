/**
 * Local module, Kansas (WP-L3): the local intangibles tax (regime KS.intangibles, K.S.A. 12-1,101 et seq.), Form 200
 * Local Intangibles Tax Return, filed with the county clerk by April 15; the clerk figures the tax and the county
 * treasurer bills it in November.
 *
 * Sources, read 2026-12-04 (ksrevenue.gov):
 *  - Form 200 "2025" (Rev. 7-24, pdf/20025.pdf) for earnings of tax year 2024, and Form 200 "2026" (pdf/20026.pdf) for
 *    tax year 2025. Part I lines 4 to 10: interest from bank, savings and loan and credit union deposits and insurance
 *    companies (line 4; not federal interest), dividends and mutual fund income (5; not capital gains), notes (6; not
 *    those secured by a Kansas mortgage whose registration fee was paid), conditional sales contracts and secured
 *    transactions (7), bonds (8; bonds of other states and their subdivisions are taxable), accounts receivable (9),
 *    other (10); line 11 the total. "There are no exemptions or deductions allowable to reduce total gross earnings".
 *    Exempt: Kansas real estate mortgage notes, IRAs, Keoghs and other retirement plans, federal and Kansas government
 *    obligations, certain S corporation distributions, dividends of a bank, savings and loan or regulated investment
 *    company located in Kansas. Part II, the special senior citizen or disability exemption (K.S.A. 12-1,109(c)(1)):
 *    born on or before January 1, 1965 (2024 earnings; 1966 for 2025), or blind or disabled all year, and household
 *    income (line 14, all income including Social Security other than disability payments; losses do not reduce it)
 *    under $20,000; line 16 is $5,000, less the household income over $15,000; only one spouse claims it. A tax under
 *    $5 is not billed. The return is filed by residents living where a city, township or county levies the tax; the
 *    rates (county, and city or township) are listed in Form 200's own pages.
 *  - The instructions' text names ages and years one year older than the form's line 12 and line 14 (age 60 "on or
 *    before January 1, 2024" on the 2025 form): the form's lines are followed.
 * Not loaded: the rate list, laid out in many columns in Form 200; the filer types the county rate and the city or
 * township rate from it. Tax year 2026 has no form yet (Form 200 "2027"): the 2025 rules are carried with a note.
 * Not figured: nonresidents' accounts receivable with a Kansas business situs, fiscal years.
 */
import type { TaxYear } from '../types.js';
import { num, pos, r2 } from '../state-rules/common.js';
import type { StateLine, StatePanelDef } from '../state-rules/types.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const FORM_200_FOR_2024 = 'https://www.ksrevenue.gov/pdf/20025.pdf';
const FORM_200_FOR_2025 = 'https://www.ksrevenue.gov/pdf/20026.pdf';

interface IntangiblesYearRules extends LocalYearRulesBase {
  /** Part II: born on or before January 1 of this year, or blind or disabled. */
  seniorBornByYear: number;
  /** The Form 200 edition (its title year). */
  formEdition: number;
}
const KS_INTANGIBLES_YEARS: Partial<Record<TaxYear, IntangiblesYearRules>> = {
  2024: { sources: [FORM_200_FOR_2024], seniorBornByYear: 1965, formEdition: 2025 },
  2025: { sources: [FORM_200_FOR_2025], seniorBornByYear: 1966, formEdition: 2026 },
  2026: { sources: [FORM_200_FOR_2025], seniorBornByYear: 1967, formEdition: 2027, carriedFrom: 2025 },
};
const HOUSEHOLD_INCOME_LIMIT = 20000;
const FULL_EXEMPTION_INCOME = 15000;
const SPECIAL_EXEMPTION = 5000;
const MINIMUM_BILLED = 5;

type PanelRow = Record<string, unknown>;
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const yes = (v: unknown): boolean => v === true || /^(y|yes|true|1)$/i.test(String(v ?? '').trim());
const money = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const whole = (n: number): number => Math.round(n);

const intangiblesRow = (ctx: LocalContext): PanelRow | undefined =>
  (ctx.panels.find(p => p.itemKey === 'ks-intangibles')?.rows || [])[0];
const combinedRatePercent = (row: PanelRow): number => pos(row.countyRatePercent) + pos(row.cityOrTownshipRatePercent);

/** Born on or before January 1 of `year` (date of birth as YYYY-MM-DD). */
function bornBy(dateOfBirth: string | undefined, year: number): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateOfBirth || ''));
  if (!m) return false;
  return Number(m[1]) < year || (Number(m[1]) === year && m[2] === '01' && m[3] === '01');
}

function compute(ctx: LocalContext): LocalComputation {
  const rules = (KS_INTANGIBLES_YEARS as Record<number, IntangiblesYearRules>)[ctx.year];
  const row = intangiblesRow(ctx)!;
  const fed = ctx.federal;
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const sources = ctx.input.otherIncome?.sources || [];

  // Defaults from the federal return: taxable interest less U.S. obligation interest; ordinary dividends; other states'
  // bond interest (tax-exempt interest and exempt-interest dividends) on line 8.
  let usInterest = 0;
  let exemptInterest = 0;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      usInterest += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
      exemptInterest += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
    }
    if (s.type === '1099-DIV') exemptInterest += pos(s.exemptInterestDividends);
  });
  const defaults: Record<string, number> = {
    '4': Math.max(0, num(fed.incomeLines?.['2b']) - usInterest),
    '5': pos(fed.incomeLines?.['3b']),
    '8': Math.max(0, exemptInterest - pos(row.kansasBondInterest)),
  };
  const typedKey: Record<string, string> = { '4': 'depositInterest', '5': 'dividends', '6': 'noteInterest', '7': 'securedContractEarnings', '8': 'otherStatesBondInterest', '9': 'accountsReceivableEarnings', '10': 'otherIntangiblesIncome' };
  const fromFederal: string[] = [];
  Object.keys(typedKey).forEach(ln => {
    const typed = entered(row[typedKey[ln]]);
    lines[ln] = whole(typed ? pos(row[typedKey[ln]]) : (defaults[ln] || 0));
    if (!typed && lines[ln]) fromFederal.push(`line ${ln}`);
  });
  lines['11'] = ['4', '5', '6', '7', '8', '9', '10'].reduce((s, ln) => s + lines[ln], 0);
  steps.push({ line: '11', label: 'Total intangibles income (Part I, lines 4-10)', amount: lines['11'] });

  // Part II: the special senior citizen or disability exemption.
  const senior = bornBy(ctx.input.taxpayer?.dateOfBirth, rules.seniorBornByYear) || bornBy(ctx.input.spouse?.dateOfBirth, rules.seniorBornByYear);
  const disabled = yes(row.blindOrDisabled);
  const ss = fed.socialSecurity;
  const untaxedSocialSecurity = ss ? Math.max(0, num(ss.worksheet1['1']) - num(ss.taxable)) : 0;
  const householdIncome = entered(row.householdIncome) ? pos(row.householdIncome) : Math.max(0, num(fed.grossIncomeCalc.result)) + untaxedSocialSecurity;
  let taxable = lines['11'];
  if ((senior || disabled) && householdIncome < HOUSEHOLD_INCOME_LIMIT && lines['11'] > 0) {
    lines['14'] = whole(householdIncome);
    lines['15'] = lines['11'];
    lines['16'] = Math.min(lines['15'], householdIncome <= FULL_EXEMPTION_INCOME ? SPECIAL_EXEMPTION : whole(SPECIAL_EXEMPTION - (householdIncome - FULL_EXEMPTION_INCOME)));
    lines['17'] = lines['15'] - lines['16'];
    taxable = lines['17'];
    steps.push({ line: '16', label: `Special ${disabled ? 'disability' : 'senior citizen'} exemption (household income ${money(householdIncome)})`, amount: -lines['16'] });
    if (!entered(row.householdIncome)) notes.push('Household income (line 14) is federal gross income plus untaxed Social Security. Form 200 counts all income of you and your spouse, Social Security disability payments left out, and no losses reduce it: enter it if it differs.');
    if (disabled) notes.push('The disability or blindness exemption needs proof attached to Form 200 (Social Security disability letter or a doctor\'s statement).');
  }
  lines['3'] = taxable;
  const rate = combinedRatePercent(row);
  lines['rate-percent'] = rate;
  const figured = r2(lines['3'] * rate / 100);
  lines.tax = figured < MINIMUM_BILLED ? 0 : figured;
  steps.push({ line: '3', label: `Intangibles income x ${rate}% (county ${pos(row.countyRatePercent)}% + city or township ${pos(row.cityOrTownshipRatePercent)}%)`, amount: lines.tax });

  notes.push(`Form 200 (the ${rules.formEdition} form for ${ctx.year} earnings) is filed with your county clerk by April 15, not with the Kansas return. The clerk figures the tax and the county treasurer bills it in November: nothing is paid with the return. The amount here uses the rates you entered from Form 200's rate list.`);
  if (figured > 0 && figured < MINIMUM_BILLED) notes.push(`The tax figures to ${money(figured)}, under $5: it is not billed, and Form 200 need not be filed.`);
  if (fromFederal.length) notes.push(`From your federal return (${fromFederal.join(', ')}): interest less U.S. government interest, ordinary dividends, and other states' bond interest. Interest on notes secured by a Kansas mortgage, retirement accounts, Kansas and federal bonds and dividends of a Kansas bank, savings and loan or regulated investment company are exempt; capital gains are not reported. Enter the lines if they differ.`);
  if (rules.carriedFrom) notes.push(`The Form 200 for ${ctx.year} earnings is not published yet: the ${rules.carriedFrom} form is used (senior exemption: born on or before January 1, ${rules.seniorBornByYear}). Check the new form and its rates.`);

  return {
    locality: '',
    localityName: [String(row.cityOrTownship || '').trim(), String(row.county || '').trim() && `${String(row.county).trim()} County`].filter(Boolean).join(', '),
    residentStatus: ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
    formName: 'Form 200',
    base: { label: 'Taxable intangibles income (line 3)', amount: lines['3'] },
    taxBeforeCredits: lines.tax,
    credits: [],
    otherTaxes: [],
    payments: [],
    lines,
    steps,
    notes,
  };
}

const KS_INTANGIBLES_PANELS: StatePanelDef[] = [{
  key: 'ks-intangibles', section: 'credits', title: 'Kansas local intangibles tax (Form 200)',
  officialTitle: 'Form 200, Local Intangibles Tax Return',
  shortExplanation: 'Only if your city, township or county still levies the intangibles tax on interest and dividends: Form 200 lists the rates of each county and of its cities and townships. Enter the county and its rate, and your city (inside city limits) or township and its rate. Lines 4, 5 and 8 start from your federal return; enter any line that differs.',
  ratingKey: 'credits-other-dependents', size: 'lg',
  fields: [
    { key: 'county', label: 'County of residence on January 1 after the tax year', kind: 'text' },
    { key: 'countyRatePercent', label: 'County intangibles tax rate (percent, from Form 200)', kind: 'number' },
    { key: 'cityOrTownship', label: 'City (inside city limits) or township', kind: 'text' },
    { key: 'cityOrTownshipRatePercent', label: 'City or township intangibles tax rate (percent, from Form 200)', kind: 'number' },
    { key: 'depositInterest', label: 'Line 4: bank, savings and loan, credit union and insurance interest (blank = federal interest less U.S. interest)', kind: 'money' },
    { key: 'dividends', label: 'Line 5: dividends and mutual fund income (blank = federal ordinary dividends)', kind: 'money' },
    { key: 'noteInterest', label: 'Line 6: interest on notes', kind: 'money' },
    { key: 'securedContractEarnings', label: 'Line 7: conditional sales contracts and secured transactions', kind: 'money' },
    { key: 'otherStatesBondInterest', label: 'Line 8: bond interest (blank = other states\' tax-exempt bond interest)', kind: 'money' },
    { key: 'kansasBondInterest', label: 'Part of the tax-exempt interest from Kansas bonds (not taxed)', kind: 'money' },
    { key: 'accountsReceivableEarnings', label: 'Line 9: accounts receivable earnings', kind: 'money' },
    { key: 'otherIntangiblesIncome', label: 'Line 10: other intangibles income (trusts, estates, brokerage accounts)', kind: 'money' },
    { key: 'blindOrDisabled', label: 'Blind or disabled all year (yes/no)', kind: 'text' },
    { key: 'householdIncome', label: 'Household income (Part II line 14; blank = federal gross income plus untaxed Social Security)', kind: 'money' },
  ],
}];

export const KS_INTANGIBLES: LocalModule<IntangiblesYearRules> = {
  regime: 'KS.intangibles',
  id: 'KS-intangibles',
  state: 'KS',
  name: 'Kansas local intangibles tax',
  form: 'Form 200',
  filedWith: 'own_return',
  localities: [],
  years: KS_INTANGIBLES_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    if (sr.residentStatus === 'non_resident') return false;
    if (!(KS_INTANGIBLES_YEARS as Record<number, IntangiblesYearRules | undefined>)[ctx.year]) return false;
    const row = intangiblesRow(ctx);
    return !!row && combinedRatePercent(row) > 0;
  },
  compute,
  panels: KS_INTANGIBLES_PANELS,
};
