/**
 * Every formula a filled-in worksheet shows with the filer's numbers gives the amount shown beside it (DESIGN.md,
 * principle 1). Each worksheet of every federal case is rendered, and each line's formula is worked out from its text.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { adoptionCarryforwardWorksheetLines, creditReductionWorksheetLines, GENERAL_RULE_LINES, LATE_CONTRIBUTION_WORKSHEET_LINES, lumpSumWorksheetLines, PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, RECOVERY_WORKSHEET_LINES, renderFiguredWorksheet, RETIREMENT_PLAN_LINES, SCHEDULE_H_LINE_17_COLUMNS, SIMPLIFIED_METHOD_LINES, WorksheetLineShown } from '../figured-worksheet-ui.js';
import { loadAllRateTables } from '../rate-tables.js';
import { calculateTaxes } from '../tax-engine.js';
import type { TaxCalculationSummary } from '../types.js';
import { makeState } from './helpers.js';

type FiguredAmounts = Record<string, number> | undefined;
interface WorksheetToCheck { nameOfWorksheet: string; linesOfWorksheet: WorksheetLineShown[]; figuredLineAmounts: FiguredAmounts; largestAllowedDifference: number }

function worksheetsOfReturn(figuredCaseReturn: TaxCalculationSummary, taxReturnYear: number): WorksheetToCheck[] {
  const { recoveries, form8839, socialSecurity, retirementDistributions } = figuredCaseReturn;
  const householdEmploymentTaxes = figuredCaseReturn.scheduleH;
  const worksheetToCheck = (nameOfWorksheet: string, linesOfWorksheet: WorksheetLineShown[], figuredLineAmounts: FiguredAmounts, largestAllowedDifference = 0.02) => ({ nameOfWorksheet, linesOfWorksheet, figuredLineAmounts, largestAllowedDifference });
  return [
    worksheetToCheck('refunds of last year', RECOVERY_WORKSHEET_LINES, recoveries?.lines),
    ...(recoveries?.earlierYears || []).map(earlierYear => worksheetToCheck(`refunds of ${earlierYear.refundedTaxYear}`, RECOVERY_WORKSHEET_LINES, earlierYear.lines)),
    ...(retirementDistributions || []).map(distribution => worksheetToCheck('General Rule', GENERAL_RULE_LINES, distribution.generalRuleAmounts)),
    ...(retirementDistributions || []).map(distribution => worksheetToCheck('Simplified Method', SIMPLIFIED_METHOD_LINES, distribution.simplifiedMethod)),
    // Pub. 560 is figured in whole dollars.
    ...(figuredCaseReturn.schedule1Adjustments?.seRetirement?.plans || []).map(figuredPlan => worksheetToCheck(`plan ${figuredPlan.planType}`, RETIREMENT_PLAN_LINES, figuredPlan.steps, 1)),
    ...(householdEmploymentTaxes?.lineSeventeenRows || []).map(contributionRow => worksheetToCheck('Schedule H line 17', SCHEDULE_H_LINE_17_COLUMNS, contributionRow.lineSeventeenColumns)),
    worksheetToCheck('Schedule H Worksheet 1', LATE_CONTRIBUTION_WORKSHEET_LINES, householdEmploymentTaxes?.worksheet1),
    worksheetToCheck('Schedule H Worksheet 2', creditReductionWorksheetLines(householdEmploymentTaxes?.worksheet2), householdEmploymentTaxes?.worksheet2),
    worksheetToCheck('adoption carryforward', adoptionCarryforwardWorksheetLines(taxReturnYear), form8839?.carryforwardWorksheet),
    worksheetToCheck('adoption benefits of earlier years', PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, form8839?.priorYearBenefitsWorksheet),
    ...Object.values(socialSecurity?.worksheet2 || {}).map(worksheetAmounts => worksheetToCheck('Pub. 915 Worksheet 2', lumpSumWorksheetLines(false), worksheetAmounts)),
    ...Object.values(socialSecurity?.worksheet3 || {}).map(worksheetAmounts => worksheetToCheck('Pub. 915 Worksheet 3', lumpSumWorksheetLines(true), worksheetAmounts)),
  ];
}

/** Works out a formula as printed, such as "the smaller of $1,000.00 and $2,000.00 × 5%, not below zero". */
function valueOfShownFormula(formulaAsShown: string): number {
  let formulaStillToRead = formulaAsShown.replace(/(\d),(?=\d{3})/g, '$1').replace(/\$/g, '').replace(/([\d.]+)%/g, '($1/100)').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const neverBelowZero = formulaStillToRead.includes(', not below zero');
  const inWholeDollars = formulaStillToRead.includes(', in whole dollars');
  const atMostAll = formulaStillToRead.includes(', at most (100/100)');
  formulaStillToRead = formulaStillToRead.replace(', not below zero', '').replace(', in whole dollars', '').replace(', at most (100/100)', '');
  formulaStillToRead = formulaStillToRead.replace(/the small(?:er|est) of (.*)$/, (_, amountsToCompare: string) => `Math.min(${amountsToCompare.split(/, | and /).join(',')})`);
  if (!/^[\d\s.+*/(),-]*$/.test(formulaStillToRead.replace('Math.min', ''))) throw new Error(`can't be read: ${formulaAsShown}`);
  let valueOfFormula = Number(new Function(`return (${formulaStillToRead.replace(/--/g, '- -').replace(/- -/g, '+ ')});`)());
  if (neverBelowZero) valueOfFormula = Math.max(0, valueOfFormula);
  if (atMostAll) valueOfFormula = Math.min(1, valueOfFormula);
  return inWholeDollars ? Math.round(valueOfFormula) : valueOfFormula;
}

const plainTextOf = (renderedWorksheetHtml: string) => renderedWorksheetHtml.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function checkFormulasShown(): void {
  let folderWithCases = path.dirname(fileURLToPath(import.meta.url));
  while (!fs.existsSync(path.join(folderWithCases, 'coverage', 'cases'))) folderWithCases = path.dirname(folderWithCases);
  const allFederalCases = JSON.parse(fs.readFileSync(path.join(folderWithCases, 'coverage', 'cases', 'federal.json'), 'utf8')).cases as { id: string; year: number; input: Record<string, unknown> }[];
  const formulasNotMatching: string[] = [];
  const formulasCheckedByWorksheet = new Map<string, number>();
  allFederalCases.forEach(federalCase => {
    const figuredCaseReturn = calculateTaxes(makeState({ ...federalCase.input, year: federalCase.year } as never));
    worksheetsOfReturn(figuredCaseReturn, federalCase.year).forEach(({ nameOfWorksheet, linesOfWorksheet, figuredLineAmounts, largestAllowedDifference }) => {
      const renderedWorksheetLines = renderFiguredWorksheet(nameOfWorksheet, linesOfWorksheet, figuredLineAmounts).match(/<li>.*?<\/li>/g) || [];
      renderedWorksheetLines.forEach(renderedLine => {
        const [, formulaAsShown, amountShown] = /<br>(.*) = <strong>(.*)<\/strong>/.exec(renderedLine) || [];
        if (formulaAsShown === undefined) return;
        const formulaAsPlainText = plainTextOf(formulaAsShown);
        // A survivor's share of a variable annuity is said in words.
        if (formulaAsPlainText.includes('for a survivor')) return;
        const amountAsShown = plainTextOf(amountShown);
        const differenceAllowedHere = amountAsShown.includes('%') ? 0.0006 : amountAsShown.includes('$') ? largestAllowedDifference : 0.002;
        const differenceFromAmount = Math.abs(valueOfShownFormula(formulaAsPlainText) - valueOfShownFormula(amountAsShown));
        formulasCheckedByWorksheet.set(nameOfWorksheet, (formulasCheckedByWorksheet.get(nameOfWorksheet) || 0) + 1);
        if (!(differenceFromAmount <= differenceAllowedHere)) formulasNotMatching.push(`${federalCase.id}, ${nameOfWorksheet}: ${plainTextOf(renderedLine.replace('<br>', ' | '))}`);
      });
    });
  });
  if (formulasNotMatching.length > 0) {
    console.error(`${formulasNotMatching.length} formula(s) shown don't give the amount beside them:\n  ${formulasNotMatching.slice(0, 40).join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ Formulas shown in worksheets give the amounts beside them: ${Array.from(formulasCheckedByWorksheet, ([nameOfWorksheet, formulaCount]) => `${nameOfWorksheet} ${formulaCount}`).join(', ')}.`);
}

loadAllRateTables().then(checkFormulasShown).catch(testError => { console.error(testError); process.exit(1); });
