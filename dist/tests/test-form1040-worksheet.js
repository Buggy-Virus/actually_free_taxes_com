/**
 * The worksheet a filer copies onto Form 1040 and the filing screen: amounts under the right line numbers, the IRS's
 * mailing addresses, and nothing that passes the worksheet off as a return.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { makeState } from './helpers.js';
import { calculateTaxes } from '../tax-engine.js';
import { form1040WorksheetPageHtml, form1040WorksheetRows } from '../form1040-worksheet.js';
import { irsMailingAddressesFor } from '../irs-mailing-addresses.js';
const assertNearlyEqualAmounts = (actualLineAmount, expectedLineAmount, checkedLineName) => assert.ok(Math.abs(actualLineAmount - expectedLineAmount) < 0.01, `${checkedLineName}: ${actualLineAmount}, not ${expectedLineAmount}`);
// A return with a child, a refundable credit and estimated tax, so that withholding, the credits and the totals differ.
const worksheetRowsFor = (worksheetTaxYear, wagesInBox1, estimatedTaxPaid) => {
    const taxReturnState = makeState({ year: worksheetTaxYear, filingStatus: 'head_of_household', w2s: [{ box1: wagesInBox1, box2: 1200, box3: wagesInBox1, box5: wagesInBox1 }] });
    taxReturnState.dependents.childrenCount = 1;
    taxReturnState.dependents.estimatedTaxPayments = estimatedTaxPaid;
    taxReturnState.adjustments.educatorExpenses = 200;
    return form1040WorksheetRows(worksheetTaxYear, calculateTaxes(taxReturnState));
};
// The lines are those printed on each year's form, and they add up as the form says.
const LINES_THAT_DIFFER_BY_YEAR = {
    2024: '7 11 12 13 24 27 32',
    2025: '7a 11a 11b 12e 13a 13b 24 27a 30 32',
    2026: '7a 11a 11b 12e 12f 13a 13b 24a 24b 24c 27a 30 32a 32b 32c',
};
for (const worksheetTaxYear of [2024, 2025, 2026])
    for (const [wagesInBox1, estimatedTaxPaid] of [[30000, 500], [90000, 0]]) {
        const form1040LineRows = worksheetRowsFor(worksheetTaxYear, wagesInBox1, estimatedTaxPaid);
        const worksheetLineNumbers = form1040LineRows.map(worksheetLineRow => worksheetLineRow.formLineNumber);
        assert.strictEqual(new Set(worksheetLineNumbers).size, worksheetLineNumbers.length, 'a line is listed twice');
        assert.deepStrictEqual(worksheetLineNumbers.filter(worksheetLineNumber => /^(7|11|12|13|24|27|30|32)[a-f]?$/.test(worksheetLineNumber)), LINES_THAT_DIFFER_BY_YEAR[worksheetTaxYear].split(' '));
        const amountOnFormLine = (...possibleLineNumbers) => {
            const matchingWorksheetRow = form1040LineRows.find(worksheetLineRow => possibleLineNumbers.includes(worksheetLineRow.formLineNumber));
            assert.ok(matchingWorksheetRow, `${worksheetTaxYear} has no line ${possibleLineNumbers.join(' or ')}`);
            return matchingWorksheetRow.amountOnLine || 0;
        };
        const checkedReturnName = `${worksheetTaxYear}, wages ${wagesInBox1}, line `;
        assertNearlyEqualAmounts(amountOnFormLine('1z'), wagesInBox1, checkedReturnName + '1z');
        assertNearlyEqualAmounts(amountOnFormLine('10'), 200, checkedReturnName + '10');
        assertNearlyEqualAmounts(amountOnFormLine('11', '11a'), amountOnFormLine('9') - 200, checkedReturnName + '11');
        assertNearlyEqualAmounts(amountOnFormLine('15'), Math.max(0, amountOnFormLine('11', '11a') - amountOnFormLine('14')), checkedReturnName + '15');
        assertNearlyEqualAmounts(amountOnFormLine('18'), amountOnFormLine('16') + amountOnFormLine('17'), checkedReturnName + '18');
        assertNearlyEqualAmounts(amountOnFormLine('21'), amountOnFormLine('19') + amountOnFormLine('20'), checkedReturnName + '21');
        assertNearlyEqualAmounts(amountOnFormLine('22'), Math.max(0, amountOnFormLine('18') - amountOnFormLine('21')), checkedReturnName + '22');
        assertNearlyEqualAmounts(amountOnFormLine('24', '24a'), amountOnFormLine('22') + amountOnFormLine('23'), checkedReturnName + '24');
        assertNearlyEqualAmounts(amountOnFormLine('25d'), 1200, checkedReturnName + '25d is withholding only');
        assertNearlyEqualAmounts(amountOnFormLine('26'), estimatedTaxPaid, checkedReturnName + '26');
        const refundableCreditsAdded = amountOnFormLine('27', '27a') + amountOnFormLine('28') + amountOnFormLine('29') + (worksheetTaxYear === 2024 ? 0 : amountOnFormLine('30')) + amountOnFormLine('31');
        assertNearlyEqualAmounts(amountOnFormLine('32', '32a'), refundableCreditsAdded, checkedReturnName + '32');
        assertNearlyEqualAmounts(amountOnFormLine('33'), amountOnFormLine('25d') + amountOnFormLine('26') + amountOnFormLine('32', '32c'), checkedReturnName + '33');
        assertNearlyEqualAmounts(amountOnFormLine('34') - amountOnFormLine('37'), amountOnFormLine('33') - amountOnFormLine('24', '24c'), checkedReturnName + '34 and 37');
        assert.ok(wagesInBox1 === 90000 ? amountOnFormLine('37') > 0 : amountOnFormLine('32', '32a') > 0 && amountOnFormLine('34') > 0, 'the two returns are one refund and one amount owed');
    }
// Adjusted gross income goes below zero, as the form lets it, while taxable income stops at zero.
for (const worksheetTaxYear of [2024, 2025, 2026]) {
    const returnsBelowZero = [
        makeState({ year: worksheetTaxYear, otherIncome: { interest: 100 }, adjustments: { hsa: 3000 } }),
        makeState({ year: worksheetTaxYear, otherIncome: { otherIncomeItems: [{ id: 1, line: '8z', amount: 1000 }], netOperatingLosses: [{ id: 1, lossYear: 2016, amount: 5000 }] } }),
    ];
    const adjustedGrossIncomes = returnsBelowZero.map(returnBelowZero => {
        const form1040LineRows = form1040WorksheetRows(worksheetTaxYear, calculateTaxes(returnBelowZero));
        const amountOnFormLine = (formLineNumber) => form1040LineRows.find(worksheetLineRow => worksheetLineRow.formLineNumber === formLineNumber)?.amountOnLine || 0;
        const adjustedGrossIncome = amountOnFormLine(worksheetTaxYear === 2024 ? '11' : '11a');
        assertNearlyEqualAmounts(adjustedGrossIncome, amountOnFormLine('9') - amountOnFormLine('10'), `${worksheetTaxYear} line 11`);
        assert.strictEqual(amountOnFormLine('15'), 0);
        // Only the lines of forms the app does not have are without an amount.
        assert.deepStrictEqual(form1040LineRows.filter(worksheetLineRow => worksheetLineRow.amountOnLine === null).map(worksheetLineRow => worksheetLineRow.formLineNumber), worksheetTaxYear === 2026 ? ['24b', '32b'] : []);
        return adjustedGrossIncome;
    });
    assert.ok(adjustedGrossIncomes.every(adjustedGrossIncome => adjustedGrossIncome < 0), `${worksheetTaxYear}: ${adjustedGrossIncomes}`);
}
// A penalty larger than the overpayment: the overpayment stays on line 34, none is refunded, and the rest is owed.
{
    const figuredTaxReturn = calculateTaxes(makeState({ year: 2025, w2s: [{ box1: 60000, box2: 6000 }] }));
    figuredTaxReturn.overpaymentLines = { line34: 50, line35a: 0, line36: 0, line38: 80 };
    figuredTaxReturn.finalResultCalc = { ...figuredTaxReturn.finalResultCalc, isRefund: false, result: 30 };
    const lastFormLines = form1040WorksheetRows(2025, figuredTaxReturn).slice(-5).map(worksheetLineRow => [worksheetLineRow.formLineNumber, worksheetLineRow.amountOnLine]);
    assert.deepStrictEqual(lastFormLines, [['34', 50], ['35a', 0], ['36', 0], ['37', 30], ['38', 80]]);
}
// An amended return is sent to Form 1040-X; any other return is not.
for (const isAmendedReturn of [true, false]) {
    const worksheetPageText = form1040WorksheetPageHtml({ worksheetTaxYear: 2025, filingStatusLabel: 'Single', homeStateCode: 'TX', isAmendedReturn, form1040LineRows: [] });
    assert.strictEqual(worksheetPageText.includes('File Form 1040-X'), isAmendedReturn);
}
// A line the app does not work out says so, and the page says it is not a return.
{
    const worksheetPageText = form1040WorksheetPageHtml({
        worksheetTaxYear: 2026, filingStatusLabel: 'Single', homeStateCode: '<b>', isAmendedReturn: false, form1040LineRows: worksheetRowsFor(2026, 30000, 0),
    });
    assert.ok(/Line 24b<\/strong><\/td><td>[^<]*<\/td><td class="td-val">Not figured/.test(worksheetPageText));
    assert.ok(worksheetPageText.includes('not a tax return. Do not sign it or mail it'));
    assert.ok(!worksheetPageText.includes('<b>'), 'text from a saved file is not read as HTML');
}
// Every state and D.C. has the addresses of its row in the IRS table (see src/irs-mailing-addresses.ts), one state per row here.
{
    const everyStateCode = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
    assert.strictEqual(everyStateCode.length, 51);
    for (const homeStateCode of everyStateCode)
        assert.ok(irsMailingAddressesFor(homeStateCode), `no address for ${homeStateCode}`);
    const lastAddressLines = (homeStateCode) => {
        const irsAddressesForState = irsMailingAddressesFor(homeStateCode);
        return [irsAddressesForState.linesWithoutPaymentEnclosed[2], irsAddressesForState.linesWithPaymentEnclosed[2]];
    };
    assert.deepStrictEqual(lastAddressLines('TX'), ['Austin, TX 73301-0002', 'Charlotte, NC 28201-1214']);
    assert.deepStrictEqual(lastAddressLines('PA'), ['Kansas City, MO 64999-0002', 'Louisville, KY 40293-1000']);
    assert.deepStrictEqual(lastAddressLines('CA'), ['Ogden, UT 84201-0002', 'Louisville, KY 40293-1000']);
    assert.deepStrictEqual(lastAddressLines('AZ'), ['Austin, TX 73301-0002', 'Louisville, KY 40293-1000']);
    assert.strictEqual(irsMailingAddressesFor(undefined), undefined, 'no state chosen, no address guessed');
}
// The page does not send anyone to IRS Direct File, which was discontinued.
{
    const projectRootFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    for (const screenSourceFile of ['index.html', 'src/app.ts']) {
        assert.ok(!/IRS Direct File|directfile\.irs\.gov/i.test(fs.readFileSync(path.join(projectRootFolder, screenSourceFile), 'utf8')), `${screenSourceFile} sends filers to IRS Direct File`);
    }
}
console.log('test-form1040-worksheet: all passed');
