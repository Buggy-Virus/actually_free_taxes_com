/**
 * Two promises about depreciable assets, tried on every kind of property.
 *
 * 1. A field the screen hides for a kind of property never changes the return (src/depreciable-property-kinds.ts).
 * 2. A cost is deducted once: what Form 4562 deducts, the casualty loss of Form 4684 and the insurance payment are together
 *    never more than the cost and the repairs, and a sale's gain on Form 4797 is the price less what is left of them after
 *    the same deductions (src/depreciable-asset-history.ts).
 */
import { EVERY_KIND_OF_DEPRECIABLE_PROPERTY } from '../depreciable-property-kinds.js';
import { DEPRECIABLE_ASSET_FIELDS } from '../form-4562-ui.js';
import type { DocListField } from '../income-docs-ui.js';
import { loadAllRateTables } from '../rate-tables.js';
import { calculateTaxes } from '../tax-engine.js';
import type { TaxYear } from '../types.js';
import { makeState } from './helpers.js';

type FactsOfAsset = Record<string, unknown>;
const faultsFoundInReturns: string[] = [];

const figureReturnWithAsset = (taxReturnYear: TaxYear, factsOfAsset: FactsOfAsset, otherIncomeFacts: FactsOfAsset = {}) => calculateTaxes(makeState({
  year: taxReturnYear,
  otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Shop', otherReceipts: 200000 }], depreciableAssets: [{ id: 1, description: 'Asset', usedIn: 'business:1', ...factsOfAsset }], ...otherIncomeFacts },
} as Parameters<typeof makeState>[0]));

loadAllRateTables().then(checkEveryAsset).catch(errorOfTheRun => { console.error(errorOfTheRun); process.exit(1); });

function checkEveryAsset(): void {
  // 1. Every hidden field, one at a time and all together.
  const COST_OF_ASSET = 24000;
  const answersToTry = (fieldOfAnAsset: DocListField): unknown[] => (fieldOfAnAsset.kind === 'check' ? [true] : fieldOfAnAsset.kind === 'select' ? (fieldOfAnAsset.options || []).map(([valueOfTheOption]) => valueOfTheOption).filter(Boolean)
    : fieldOfAnAsset.kind === 'date' ? ['2025-02-01'] : fieldOfAnAsset.kind === 'number' ? [7, 40] : fieldOfAnAsset.kind === 'signed' ? [-3000, 3000] : [5000]);
  const SITUATIONS_OF_AN_ASSET: { nameOfSituation: string; taxReturnYear: TaxYear; factsOfSituation: FactsOfAsset; otherIncomeFacts?: FactsOfAsset }[] = [
    { nameOfSituation: 'placed in service this year', taxReturnYear: 2025, factsOfSituation: { datePlacedInService: '2025-08-10', dateAcquired: '2025-08-01' } },
    { nameOfSituation: 'placed in service this year, 40% business use', taxReturnYear: 2025, factsOfSituation: { datePlacedInService: '2025-08-10', businessUsePercent: 40 } },
    { nameOfSituation: 'placed in service before, ADS', taxReturnYear: 2026, factsOfSituation: { datePlacedInService: '2021-05-10', depreciationMethodChosen: 'alternativeElected' } },
    { nameOfSituation: 'placed in service long before', taxReturnYear: 2025, factsOfSituation: { datePlacedInService: '2017-05-10' } },
    { nameOfSituation: 'sold', taxReturnYear: 2024, factsOfSituation: { datePlacedInService: '2022-05-10' }, otherIncomeFacts: { form4797Sales: [{ id: 1, depreciableAssetId: '1', dateSold: '2024-06-10', grossSalesPrice: 30000 }] } },
  ];
  const figuresOfTheAsset = (figuredTaxReturn: ReturnType<typeof calculateTaxes>) => JSON.stringify([figuredTaxReturn.form4562, figuredTaxReturn.form4797, figuredTaxReturn.totalTaxCalc, figuredTaxReturn.unifiedSummaryCalc]);
  let hiddenAnswersTried = 0;
  EVERY_KIND_OF_DEPRECIABLE_PROPERTY.forEach(propertyKindForDepreciation => SITUATIONS_OF_AN_ASSET.forEach(({ nameOfSituation, taxReturnYear, factsOfSituation, otherIncomeFacts }) => {
    const isFieldHidden = (keyOfField: string, factsOfAsset: FactsOfAsset) => !DEPRECIABLE_ASSET_FIELDS.find(fieldOfAnAsset => fieldOfAnAsset.key === keyOfField)!.isShownFor!(factsOfAsset);
    const allFactsOfAsset: FactsOfAsset = { propertyKindForDepreciation, cost: COST_OF_ASSET, depreciationFiguredElsewhere: 1500, ...factsOfSituation };
    const factsShownForKind = Object.fromEntries(Object.entries(allFactsOfAsset).filter(([keyOfField]) => !isFieldHidden(keyOfField, allFactsOfAsset)));
    const figuresWithoutHiddenAnswers = figuresOfTheAsset(figureReturnWithAsset(taxReturnYear, factsShownForKind, otherIncomeFacts));
    const allHiddenAnswers: FactsOfAsset = {};
    const checkSameFigures = (hiddenAnswersTogether: FactsOfAsset) => {
      hiddenAnswersTried++;
      if (figuresOfTheAsset(figureReturnWithAsset(taxReturnYear, { ...factsShownForKind, ...hiddenAnswersTogether }, otherIncomeFacts)) !== figuresWithoutHiddenAnswers) faultsFoundInReturns.push(`${propertyKindForDepreciation || 'no kind'}, ${nameOfSituation}: hidden ${JSON.stringify(hiddenAnswersTogether)} changes the return`);
    };
    DEPRECIABLE_ASSET_FIELDS.filter(fieldOfAnAsset => isFieldHidden(fieldOfAnAsset.key, factsShownForKind)).forEach(fieldOfAnAsset => answersToTry(fieldOfAnAsset).forEach(hiddenAnswer => {
      allHiddenAnswers[fieldOfAnAsset.key] = hiddenAnswer;
      checkSameFigures({ [fieldOfAnAsset.key]: hiddenAnswer });
    }));
    checkSameFigures(allHiddenAnswers);
  }));

  // 2. Damage, repairs, insurance, a total loss and a sale, in every combination.
  const HALF_CENT_TOLERANCE = 0.005;
  let assetHistoriesTried = 0;
  const SALE_PRICE_OF_ASSET = 9000;
  const EARLIER_FACTS_OF_ASSET: FactsOfAsset[] = [{}, { businessUsePercent: 60 }, { businessUsePercent: 40 }, { priorSpecialAllowance: 6000 }, { adjustedBasisAtStart: 5000, basisChangesBeforeThisYear: -4000 }];
  const NEW_ASSET_FACTS: FactsOfAsset[] = [{}, { electOutOfSpecialAllowance: true }, { section179Elected: 20000 }, { businessUsePercent: 60, section179Elected: 9000, electFortyPercentSpecialAllowance: true }];
  EVERY_KIND_OF_DEPRECIABLE_PROPERTY.filter(propertyKindForDepreciation => !['methodNotBasedOnYears', 'otherDepreciation'].includes(propertyKindForDepreciation)).forEach(propertyKindForDepreciation => ['2023-03-10', '2025-08-10'].forEach(datePlacedInService => (datePlacedInService < '2025' ? EARLIER_FACTS_OF_ASSET : NEW_ASSET_FACTS).forEach(factsOfAsset => [undefined, 0, 7000].forEach(insurancePayment => [0, 2500].forEach(basisChangeThisYear => ['kept', 'sold', 'destroyed'].forEach(endOfAsset => {
    const casualtyPropertyRows: FactsOfAsset[] = [];
    const casualtyOfAsset = { propertyUse: 'business', damagedAssetId: '1', fairMarketValueBefore: 30000 };
    if (insurancePayment !== undefined) casualtyPropertyRows.push({ ...casualtyOfAsset, id: 1, dateOfCasualty: '2025-08-20', fairMarketValueAfter: 18000, reimbursement: insurancePayment });
    if (endOfAsset === 'destroyed') casualtyPropertyRows.push({ ...casualtyOfAsset, id: 2, dateOfCasualty: '2025-11-20', fairMarketValueAfter: 0, totallyDestroyedOrStolen: true });
    const allFactsOfAsset = { propertyKindForDepreciation, datePlacedInService, cost: COST_OF_ASSET, basisChangeThisYear, designatedProductionBasis: 9000, ...factsOfAsset };
    const figuredTaxReturn = figureReturnWithAsset(2025, allFactsOfAsset, { casualtyProperties: casualtyPropertyRows, ...(endOfAsset === 'sold' ? { form4797Sales: [{ id: 1, depreciableAssetId: '1', dateSold: '2025-11-20', grossSalesPrice: SALE_PRICE_OF_ASSET }] } : {}) });
    assetHistoriesTried++;
    const nameOfHistory = JSON.stringify({ ...allFactsOfAsset, insurancePayment, endOfAsset });
    const deductedByForm4562 = figuredTaxReturn.form4562!.assets[0].total;
    const casualtyPropertyResults = figuredTaxReturn.form4684?.properties || [];
    const lossesAndPayments = casualtyPropertyResults.reduce((totalSoFar, casualtyPropertyResult) => totalSoFar + casualtyPropertyResult.loss - casualtyPropertyResult.gain, 0) + (insurancePayment || 0);
    const businessPartOfCost = COST_OF_ASSET * (Number((factsOfAsset as { businessUsePercent?: number }).businessUsePercent) || 100) / 100;
    const isAdjustedBasisEntered = 'adjustedBasisAtStart' in factsOfAsset;
    const takenOrLostBefore = isAdjustedBasisEntered ? businessPartOfCost - 5000 : 0;
    if (deductedByForm4562 < 0 || deductedByForm4562 + lossesAndPayments + takenOrLostBefore > businessPartOfCost + basisChangeThisYear + HALF_CENT_TOLERANCE) faultsFoundInReturns.push(`more than the cost is deducted (${deductedByForm4562} and ${lossesAndPayments}): ${nameOfHistory}`);
    if (Object.values(figuredTaxReturn.form4562!.assets[0].workingOfAsset).some(shownAmount => shownAmount < 0 && shownAmount !== figuredTaxReturn.form4562!.assets[0].workingOfAsset.basisChangeInYear)) faultsFoundInReturns.push(`an amount below zero is shown: ${nameOfHistory}`);
    if (endOfAsset !== 'sold') return;
    const figuredPropertySale = figuredTaxReturn.form4797!.sales[0];
    const basisLeftAtSale = figuredPropertySale.costPlusExpenseOfSale - figuredPropertySale.depreciation;
    if (basisLeftAtSale < -HALF_CENT_TOLERANCE || Math.abs(figuredPropertySale.costPlusExpenseOfSale + lossesAndPayments - basisChangeThisYear + (isAdjustedBasisEntered ? 4000 : 0) - businessPartOfCost) > HALF_CENT_TOLERANCE) faultsFoundInReturns.push(`the basis sold isn't the cost less the losses and with the repairs (${figuredPropertySale.costPlusExpenseOfSale}, ${lossesAndPayments}): ${nameOfHistory}`);
    if (figuredPropertySale.depreciation < deductedByForm4562 - HALF_CENT_TOLERANCE) faultsFoundInReturns.push(`the sale has less depreciation than Form 4562 deducted: ${nameOfHistory}`);
  }))))));

  if (hiddenAnswersTried === 0 || assetHistoriesTried === 0 || faultsFoundInReturns.length > 0) {
    console.error(`${faultsFoundInReturns.length} fault(s) in the history of an asset:\n  ${faultsFoundInReturns.slice(0, 40).join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ ${hiddenAnswersTried} hidden answers change nothing, and in ${assetHistoriesTried} histories of an asset its cost is deducted once.`);
}
