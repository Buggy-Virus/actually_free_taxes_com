/**
 * Every fact that a federal case gives about a depreciable asset, an amortized cost, a home used for business or a rental can be entered on the screen: its
 * field is in the list, it is shown for that asset, and a choice is one of the options. A rule tested with a fact that no
 * filer can enter would otherwise look finished.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AMORTIZED_COST_FIELDS, DEPRECIABLE_ASSET_FIELDS } from '../form-4562-ui.js';
import { homeUsedForBusinessFields } from '../home-expenses-ui.js';
import { DocListField, rentalPropertyFields } from '../income-docs-ui.js';
import type { ScheduleCBusiness, TaxYear } from '../types.js';

let folderWithCases = path.dirname(fileURLToPath(import.meta.url));
while (!fs.existsSync(path.join(folderWithCases, 'coverage', 'cases'))) folderWithCases = path.dirname(folderWithCases);
type RowOfTheList = Record<string, unknown>;
const allFederalCases = JSON.parse(fs.readFileSync(path.join(folderWithCases, 'coverage', 'cases', 'federal.json'), 'utf8')).cases as { id: string; year: number; input: { otherIncome?: { depreciableAssets?: RowOfTheList[]; amortizedCosts?: RowOfTheList[]; homesUsedForBusiness?: RowOfTheList[]; rentalProperties?: RowOfTheList[]; scheduleCBusinesses?: ScheduleCBusiness[] } } }[];

const factsNotReachable: string[] = [];
let checkedFactCount = 0;
const checkRowOfCase = (idOfTheCase: string, rowOfTheList: RowOfTheList, fieldsOfList: DocListField[]) => Object.entries(rowOfTheList).flatMap(([keyOfGroup, valueOfGroup]) => (valueOfGroup && typeof valueOfGroup === 'object' ? Object.entries(valueOfGroup).map(([keyInGroup, valueInGroup]) => [`${keyOfGroup}.${keyInGroup}`, valueInGroup]) : [[keyOfGroup, valueOfGroup]]) as [string, unknown][]).forEach(([keyOfTheFact, valueOfTheFact]) => {
  if (keyOfTheFact === 'id' || keyOfTheFact === 'usedIn') return; // the panel adds "Used in" with the return's businesses
  checkedFactCount++;
  const fieldOfFact = fieldsOfList.find(fieldOfTheList => fieldOfTheList.key === keyOfTheFact);
  if (!fieldOfFact) factsNotReachable.push(`${idOfTheCase}: no field for ${keyOfTheFact}`);
  else if (fieldOfFact.isShownFor && !fieldOfFact.isShownFor(rowOfTheList)) factsNotReachable.push(`${idOfTheCase}: ${keyOfTheFact} is hidden for this row`);
  else if (fieldOfFact.options && !fieldOfFact.options.some(([valueOfTheOption]) => valueOfTheOption === valueOfTheFact)) factsNotReachable.push(`${idOfTheCase}: ${keyOfTheFact} has no option ${valueOfTheFact}`);
});
allFederalCases.forEach(oneFederalCase => {
  (oneFederalCase.input.otherIncome?.depreciableAssets || []).forEach(depreciableAssetRow => checkRowOfCase(oneFederalCase.id, depreciableAssetRow, DEPRECIABLE_ASSET_FIELDS));
  (oneFederalCase.input.otherIncome?.amortizedCosts || []).forEach(amortizedCostRow => checkRowOfCase(oneFederalCase.id, amortizedCostRow, AMORTIZED_COST_FIELDS));
  (oneFederalCase.input.otherIncome?.homesUsedForBusiness || []).forEach(rowOfTheHome => checkRowOfCase(oneFederalCase.id, rowOfTheHome, homeUsedForBusinessFields(oneFederalCase.input.otherIncome?.scheduleCBusinesses || [], true, oneFederalCase.year as TaxYear)));
  (oneFederalCase.input.otherIncome?.rentalProperties || []).forEach(rentalRow => checkRowOfCase(oneFederalCase.id, rentalRow, rentalPropertyFields((oneFederalCase.input.otherIncome?.homesUsedForBusiness || []).map(rowOfTheHome => [`home:${rowOfTheHome.id}`, "Home"] as [string, string]))));
});
if (checkedFactCount === 0 || factsNotReachable.length > 0) {
  console.error(`${factsNotReachable.length} fact(s) of federal cases can't be entered on the screen:\n  ${factsNotReachable.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ All ${checkedFactCount} facts about assets, amortized costs, homes and rentals in federal cases can be entered on the screen.`);
