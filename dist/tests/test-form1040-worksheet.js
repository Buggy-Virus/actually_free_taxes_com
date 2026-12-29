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
        const worksheetLineNumbers = form1040LineRows.map(row => row.formLineNumber);
        assert.strictEqual(new Set(worksheetLineNumbers).size, worksheetLineNumbers.length, 'a line is listed twice');
        assert.deepStrictEqual(worksheetLineNumbers.filter(line => /^(7|11|12|13|24|27|30|32)[a-f]?$/.test(line)), LINES_THAT_DIFFER_BY_YEAR[worksheetTaxYear].split(' '));
        const amountOnFormLine = (...possibleLineNumbers) => {
            const matchingWorksheetRow = form1040LineRows.find(row => possibleLineNumbers.includes(row.formLineNumber));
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
// A line the app does not work out says so, and the page says it is not a return.
{
    const worksheetPageText = form1040WorksheetPageHtml({
        worksheetTaxYear: 2026, filingStatusLabel: 'Single', homeStateCode: '<b>', form1040LineRows: worksheetRowsFor(2026, 30000, 0),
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
        assert.ok(!/direct ?file/i.test(fs.readFileSync(path.join(projectRootFolder, screenSourceFile), 'utf8')), `${screenSourceFile} mentions Direct File`);
    }
}
console.log('test-form1040-worksheet: all passed');
