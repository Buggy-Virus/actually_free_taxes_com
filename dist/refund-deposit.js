const cents = (n) => Math.round(n * 100) / 100;
const isTyped = (v) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
/** The keys of every bank number in a draft. */
const BANK_NUMBER_KEYS = ['routingNumber', 'accountNumber'];
/** A copy of a draft without its bank account and routing numbers. */
export function copyWithoutBankNumbers(draft) {
    return JSON.parse(JSON.stringify(draft, (key, value) => (BANK_NUMBER_KEYS.includes(key) ? undefined : value)));
}
export function hasBankNumbers(draft) {
    return JSON.stringify(draft) !== JSON.stringify(copyWithoutBankNumbers(draft));
}
/** Only the last four characters are shown. A number of four or fewer is not shown at all. */
export function maskedBankNumber(typed) {
    const number = String(typed ?? '').trim();
    return number === '' ? '' : `****${number.length > 4 ? number.slice(-4) : ''}`;
}
/** What is wrong with a routing number, or '' when it passes. */
export function routingNumberProblem(typed) {
    const routingNumber = String(typed ?? '').trim();
    if (routingNumber === '')
        return 'enter the routing number';
    if (!/^\d{9}$/.test(routingNumber))
        return 'the routing number must be nine digits';
    const firstTwoDigits = Number(routingNumber.slice(0, 2));
    if (!((firstTwoDigits >= 1 && firstTwoDigits <= 12) || (firstTwoDigits >= 21 && firstTwoDigits <= 32))) {
        return 'the first two digits of the routing number must be 01 through 12 or 21 through 32';
    }
    const digitMultipliers = [3, 7, 1, 3, 7, 1, 3, 7];
    const productSum = digitMultipliers.reduce((sum, multiplier, i) => sum + multiplier * Number(routingNumber[i]), 0);
    if ((10 - (productSum % 10)) % 10 !== Number(routingNumber[8])) {
        return 'the routing number fails its check digit, so one of its digits is wrong';
    }
    return '';
}
/** What is wrong with an account number, or '' when it passes. */
export function accountNumberProblem(typed) {
    const accountNumber = String(typed ?? '').trim();
    if (accountNumber === '')
        return 'enter the account number';
    if (!/^[A-Za-z0-9-]+$/.test(accountNumber))
        return 'the account number may hold only digits, letters and hyphens, without spaces';
    if (accountNumber.length > 17)
        return 'the account number can be up to 17 characters';
    return '';
}
export function hasRefundDepositFacts(facts) {
    return !!facts && ((facts.accounts || []).length > 0 || isTyped(facts.amountByPaperCheck));
}
export function computeRefundDeposit(input) {
    const { year, facts } = input;
    const refund = cents(Math.max(0, input.refund));
    const accounts = (facts.accounts || []).slice(0, 3);
    const notes = [];
    const allowsPaperCheck = year <= 2024;
    const paperCheck = allowsPaperCheck && isTyped(facts.amountByPaperCheck) ? cents(Math.max(0, Number(facts.amountByPaperCheck))) : 0;
    const isSplit = accounts.length > 1 || (accounts.length === 1 && paperCheck > 0);
    const formName = isSplit ? 'Form 8888' : 'Direct deposit';
    // The one account without an amount takes the rest of the refund.
    const typedTotal = cents(accounts.reduce((t, a) => t + (isTyped(a.amount) ? Number(a.amount) : 0), 0) + paperCheck);
    const accountsWithoutAmount = accounts.filter(a => !isTyped(a.amount)).length;
    const rows = accounts.map((account, i) => {
        const amount = isTyped(account.amount) ? cents(Number(account.amount))
            : accountsWithoutAmount === 1 ? cents(Math.max(0, refund - typedTotal)) : 0;
        const problems = [routingNumberProblem(account.routingNumber), accountNumberProblem(account.accountNumber)].filter(p => p !== '');
        if (!account.accountType)
            problems.push('choose checking or savings (ask the bank which one for an IRA, HSA or brokerage account)');
        if (refund > 0 && amount < 1 && (isSplit || refund >= 1))
            problems.push('each deposit must be at least $1');
        return {
            line: isSplit ? String(i + 1) : '35', amount, problems, accountType: account.accountType || '',
            maskedRoutingNumber: maskedBankNumber(account.routingNumber), maskedAccountNumber: maskedBankNumber(account.accountNumber),
        };
    });
    const total = cents(rows.reduce((t, r) => t + r.amount, 0) + paperCheck);
    const lines = isSplit ? { ...(allowsPaperCheck ? { '4': paperCheck } : {}), '5': total } : {};
    // Form 1040 in whole dollars shows the rounded refund.
    const equalsRefund = Math.abs(total - refund) < 0.005 || total === Math.round(refund);
    rows.forEach(row => row.problems.forEach(problem => notes.push(`${formName}${isSplit ? ` line ${row.line}` : ''}: ${problem}.`)));
    if (refund === 0) {
        notes.push('Direct deposit: this return shows no refund. You can still give one account on lines 35b to 35d, in case the IRS changes the return and owes you a refund.');
    }
    else if (accounts.length && !equalsRefund) {
        notes.push(`${formName}: the amounts add up to ${total.toFixed(2)}, but the refund is ${refund.toFixed(2)}. They must be equal${allowsPaperCheck ? '; the IRS sends a check instead when they are not' : ', or the refund may be delayed'}.`);
    }
    if (!allowsPaperCheck && isTyped(facts.amountByPaperCheck) && Number(facts.amountByPaperCheck) > 0) {
        notes.push('Form 8888 line 4: a part of the refund by paper check is no longer possible on the form for this year. The amount is left out.');
    }
    if (allowsPaperCheck && paperCheck > 0) {
        notes.push('Form 8888 line 4 is on the October 2024 form. Later forms, for returns filed since the IRS generally stopped paper checks in October 2025, no longer have it.');
    }
    const cannotSplit = isSplit && input.filesForm8379 && year >= 2025;
    if (cannotSplit)
        notes.push('Form 8888: a refund cannot go to more than one account when you file Form 8379 (injured spouse). Give one account only.');
    if (isSplit) {
        notes.push(allowsPaperCheck
            ? 'Form 8888: after a delay in processing, the whole refund goes to the first account listed. An increase goes to the last account; a decrease comes from the last account first.'
            : 'Form 8888: after a delay in processing, the whole refund goes to the last valid account listed. An increase also goes to the last account; a decrease comes from the last account first.');
        notes.push('Form 8888: check the box on Form 1040 line 35a and attach the form.');
    }
    if (input.isAmendedReturn) {
        notes.push('Form 1040-X: a direct deposit is possible only when it is filed electronically (lines 31 to 33 for one account). Do not fill in lines 35b to 35d of Form 1040.');
    }
    if (accounts.length) {
        if (year <= 2025)
            notes.push('Direct deposit: a single account can receive at most three refunds a year.');
        notes.push(`Direct deposit: the account must be in your name, never your preparer's.${input.isJointReturn ? ' Your spouse may get at least part of a joint refund, and some banks refuse a joint refund to an account of one spouse.' : ''} For an IRA, tell the trustee which year the deposit is for. Check the numbers with the bank: this app checks only their form, and sends nothing.`);
    }
    return {
        refund, method: refund === 0 || accounts.length === 0 ? 'none' : isSplit ? 'form8888' : 'deposit', rows, lines,
        isComplete: refund > 0 && accounts.length > 0 && equalsRefund && !cannotSplit && rows.every(r => r.problems.length === 0), notes,
    };
}
