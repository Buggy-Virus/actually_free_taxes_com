/**
 * Dependents, identification numbers and filing-status tests (WP-F1).
 *
 * Sources, read 2026-11-24:
 * - 2025 Form 1040 instructions (i1040gi.pdf): Filing Status; Dependents; "Who Qualifies as Your Dependent"
 *   (Steps 1 to 5, Definitions and Special Rules); line 27a EIC Steps 1 and 3; Schedule 1-A summary.
 * - 2024 Form 1040 instructions (i1040gi--2024.pdf): the 2024 SSN rule ("you (and your spouse if filing jointly)
 *   must have an SSN or ITIN") and the 2024 gross income limit.
 * - Rev. Proc. 2025-32 section 4.23: 2026 qualifying-relative gross income limit.
 * - 2025 Instructions for Form 2441: qualifying person.
 * - 2025 Schedule 1-A lines 36a and 36b: senior deduction needs a valid SSN and a birth date before January 2, 1961.
 * - Pub. 501 (2025), read 2026-12-01 (WP-F6b): Qualifying Child of More Than One Person (tiebreaker rules, Examples
 *   1-10), Multiple Support Agreement (Examples 1-3), Relatives who don't have to live with you, Table 4 footnote 5
 *   (a person claimed only under a multiple support agreement is not an HOH qualifying person). Pub. 501 (2024) has the
 *   same rules; these rules are statutory (IRC 152(c)(4), 152(d)(3)) and carry no inflation figures, so they apply to
 *   2026 as written.
 * - Pub. 501 (2024, 2025 and the 2026 draft), Kidnapped child under Qualifying Relative, read 2026-12-29: a child stays a
 *   qualifying relative if they "met the tests to be your qualifying relative for the part of the year before the date of
 *   the kidnapping" (in the year of return, the part after it), until the year they would have reached 18.
 * - Form 2441 instructions for 2024, 2025 and 2026, Qualifying Person, read 2026-12-29: "If the child turned 13 during the
 *   year, the child is a qualifying person for the part of the year they were under age 13."
 */
import { roundToWholeCents } from './entered-amounts.js';
/** Qualifying-relative gross income test: gross income must be less than this (IRC §152(d)(1)(B)). */
export const QUALIFYING_RELATIVE_GROSS_INCOME_LIMIT = {
    2024: 5050,
    2025: 5200,
    2026: 5300, // Rev. Proc. 2025-32 section 4.23
};
/** Relationships that can make a qualifying child (Step 1). */
const QUALIFYING_CHILD_RELATIONSHIPS = [
    'son_daughter', 'stepchild', 'foster_child', 'sibling', 'step_sibling', 'grandchild', 'niece_nephew', 'sibling_descendant_other'
];
/** Relationships that make a qualifying relative only by living with you all year as a member of your household. */
const HOUSEHOLD_ONLY_RELATIONSHIPS = ['other', 'sibling_descendant_other'];
/** Relationships that can make a qualifying relative without living with you all year (Step 4). */
const QUALIFYING_RELATIVE_RELATIONSHIPS = [
    'son_daughter', 'stepchild', 'foster_child', 'grandchild', 'sibling', 'niece_nephew',
    'parent', 'grandparent', 'aunt_uncle', 'step_sibling', 'step_parent', 'in_law'
];
const idOf = (p) => (p && p.idType) || 'ssn';
const hasTin = (id) => id !== 'none';
function parseDate(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((d || '').trim());
    if (!m)
        return null;
    const y = Number(m[1]), mo = Number(m[2]), day = Number(m[3]);
    if (mo < 1 || mo > 12 || day < 1 || day > 31)
        return null;
    return { y, m: mo, day, iso: m[0] };
}
/**
 * Age at the end of the tax year as the IRS counts it: you reach an age on the day before the birthday, so a
 * person born on January 1 is a year older ("A child born on January 1, 2002, is considered to be age 24 at the
 * end of 2025"; "If you were born on January 1, 1961, you are considered to be age 65 at the end of 2025").
 * Returns null for a missing or malformed date, or a birth after the tax year.
 */
export function ageAtEndOfYear(dateOfBirth, year) {
    const d = parseDate(dateOfBirth);
    if (!d)
        return null;
    const age = year - d.y + (d.m === 1 && d.day === 1 ? 1 : 0);
    if (d.y > year)
        return null;
    return age;
}
/** CTC: from 2025 the filer (or one spouse on a joint return) needs an SSN valid for employment and the other spouse an SSN or ITIN; for 2024 an SSN or ITIN for each. */
export function filerMeetsCtcSsnRule(year, joint, taxpayer, spouse) {
    const t = idOf(taxpayer);
    const s = idOf(spouse);
    if (year >= 2025) {
        if (!joint)
            return t === 'ssn';
        return (t === 'ssn' && hasTin(s)) || (s === 'ssn' && hasTin(t));
    }
    return hasTin(t) && (!joint || hasTin(s));
}
/**
 * Tiebreaker rules for a child who is also the qualifying child of one other person (IRC 152(c)(4); Pub. 501 (2025),
 * Qualifying Child of More Than One Person). "Parent" means a biological or adoptive parent, so only the relationship
 * 'son_daughter' (which includes an adopted child) makes the filer a parent. filerAgi is this return's AGI (the joint
 * AGI on a joint return); when it is not known yet the filer is assumed to keep the child. Returns the reason the
 * filer loses the child, or null.
 *
 * - Only one of the two is a parent: the parent, if the parent claims the child. If the parent does not, the other
 *   person can claim the child "only if that person's AGI is higher than the highest AGI of any of the child's parents
 *   who can claim the child" (Examples 1-3).
 * - Both are parents (not filing a joint return together) and both claim the child: the parent with whom the child
 *   lived longer; the same time, the parent with the higher AGI (Examples 6-9). If only one claims, that one.
 * - Neither is a parent ("no parent can claim the child"): the person with the highest AGI (Example 10).
 * Equal AGIs, which the rules don't settle, are read against the filer.
 */
export function tieBreakerLoss(p, filerAgi) {
    const other = p.otherQualifyingPerson || 'none';
    if (other === 'none')
        return null;
    const youParent = p.relationship === 'son_daughter';
    const otherParent = other === 'parent';
    const otherAgi = Number(p.otherPersonAgi) || 0;
    const agiHigher = filerAgi === undefined || filerAgi > otherAgi;
    if (youParent && !otherParent)
        return null;
    if (!youParent && otherParent) {
        if (p.otherPersonClaims)
            return "Tie-breaker: the child's parent claims the child, so only the parent can treat the child as a qualifying child.";
        return agiHigher ? null : "Tie-breaker: the child's parent can claim the child and your AGI is not higher than the parent's, so you can't treat the child as a qualifying child.";
    }
    if (youParent && otherParent) {
        if (!p.otherPersonClaims)
            return null;
        const mine = Math.max(0, Math.min(12, Number(p.monthsLivedWithYou) || 0));
        const theirs = Math.max(0, Math.min(12, Number(p.otherPersonMonthsWithChild) || 0));
        if (mine > theirs)
            return null;
        if (mine < theirs)
            return 'Tie-breaker: both parents claim the child, and the child lived longer with the other parent.';
        return agiHigher ? null : "Tie-breaker: both parents claim the child, the child lived with each for the same time, and the other parent's AGI is not lower than yours.";
    }
    return agiHigher ? null : "Tie-breaker: no parent can claim the child, and the other person's AGI is not lower than yours.";
}
/** Multiple support agreement (Form 2120): you provided over 10% and the group that could claim the person over 50%. */
function multipleSupportOk(p) {
    return !!p.multipleSupportAgreement && (Number(p.multipleSupportYourPercent) || 0) > 10 && (Number(p.multipleSupportGroupPercent) || 0) > 50;
}
/**
 * Form 2441: the care expenses entered, the part paid for a child from the 13th birthday on (entered with the child), and what
 * is left. A person who can't care for themselves counts at any age, so nothing is taken off for them.
 */
export function careExpensesThatCount(enteredTaxState) {
    const enteredCareExpenses = Math.max(0, Number(enteredTaxState.dependents?.childCareExpenses) || 0);
    const enteredDependentsList = Array.isArray(enteredTaxState.dependents?.list) ? enteredTaxState.dependents.list : [];
    const fromThirteenthBirthday = Math.min(enteredCareExpenses, enteredDependentsList.reduce((careTotalSoFar, oneDependentPerson) => careTotalSoFar + careFromThirteenthBirthday(oneDependentPerson, enteredTaxState.year), 0));
    return { enteredCareExpenses, fromThirteenthBirthday, countedCareExpenses: roundToWholeCents(enteredCareExpenses - fromThirteenthBirthday) };
}
function careFromThirteenthBirthday(oneDependentPerson, returnTaxYear) {
    const ageAtYearEnd = ageAtEndOfYear(oneDependentPerson.dateOfBirth, returnTaxYear);
    return ageAtYearEnd === null || ageAtYearEnd < 13 || oneDependentPerson.incapableOfSelfCare ? 0
        : Math.max(0, Number(oneDependentPerson.careExpensesFromThirteenthBirthday) || 0);
}
/** Apply the dependent tests to everyone in dependents.list, or fall back to the legacy counts. */
export function determineDependents(state, year, filingStatus, filerAgi) {
    const joint = filingStatus === 'married_joint';
    const tp = state.taxpayer || {};
    const sp = state.spouse || {};
    const filerCtcSsnOk = filerMeetsCtcSsnRule(year, joint, tp, sp);
    const filerOdcTinOk = hasTin(idOf(tp)) && (!joint || hasTin(idOf(sp)));
    const filerEicSsnOk = idOf(tp) === 'ssn' && (!joint || idOf(sp) === 'ssn');
    // Steps 2 and 4: a filer who can be claimed as a dependent can't claim any dependents, unless filing jointly.
    const filerClaimable = !joint && !!tp.canBeClaimedAsDependent;
    const notes = [];
    const list = state.dependents && state.dependents.list;
    if (!Array.isArray(list)) {
        // Legacy returns: typed counts of CTC children and other dependents, assumed to pass the per-person tests.
        const children = Math.max(0, parseInt(String(state.dependents?.childrenCount), 10) || 0);
        const others = Math.max(0, parseInt(String(state.dependents?.otherDependentsCount), 10) || 0);
        let ctcChildren = 0;
        let odcDependents = 0;
        if (!filerClaimable) {
            ctcChildren = filerCtcSsnOk ? children : 0;
            // Step 3 question 4 "No" leads to Step 5: the child can still give the credit for other dependents.
            odcDependents = filerOdcTinOk ? others + (filerCtcSsnOk ? 0 : children) : 0;
        }
        if (children + others > 0)
            notes.push('Dependents were entered as counts, so the per-person tests (age, residency, SSN, relationship) were not applied.');
        return {
            fromList: false, ctcChildren, odcDependents, eicChildren: children,
            careQualifyingPersons: Math.max(1, children + others), hohQualifyingPerson: children + others > 0,
            qssQualifyingChild: children > 0, livedApartChild: children > 0, filerCtcSsnOk, filerOdcTinOk, filerEicSsnOk, usesFilerAgi: false, people: [], notes
        };
    }
    const grossLimit = QUALIFYING_RELATIVE_GROSS_INCOME_LIMIT[year];
    const filerDob = parseDate(tp.dateOfBirth);
    const spouseDob = joint ? parseDate(sp.dateOfBirth) : null;
    const evaluate = (p, f) => {
        const age = ageAtEndOfYear(p.dateOfBirth, year);
        const dob = parseDate(p.dateOfBirth);
        // "younger than you (or your spouse if filing jointly)"; unknown filer birth dates are not held against the child.
        const younger = !dob || (!filerDob && !spouseDob) ||
            (!!filerDob && dob.iso > filerDob.iso) || (!!spouseDob && dob.iso > spouseDob.iso);
        const months = Math.max(0, Math.min(12, Number(p.monthsLivedWithYou) || 0));
        const residesHalf = months > 6; // "more than half of the year"
        // Kidnapped child (IRC 152(f)(6); Pub. 501 2024 and 2025, Kidnapped child): a child of yours presumed by law
        // enforcement to have been kidnapped by someone outside your family or the child's, who lived with you more than
        // half the part of the kidnapping year before the kidnapping, meets the residency test for the dependency, the child
        // tax credit, HOH, QSS and the EIC (not Form 2441), through the year the child would turn 18.
        const kidnappingRuleApplies = age === null || age <= 18;
        const kidnappedChild = !!p.presumedKidnappedChild && ['son_daughter', 'stepchild', 'foster_child'].includes(p.relationship) && kidnappingRuleApplies;
        // 152(f)(6)(C): the tests of a qualifying relative were met before the kidnapping, so they count as met.
        const isKidnappedQualifyingRelative = !!p.kidnappedQualifyingRelative && kidnappingRuleApplies;
        const residencyTestMet = residesHalf || kidnappedChild;
        const received = p.form8332Release === 'received';
        const given = p.form8332Release === 'given';
        // A noncustodial parent with a release takes the dependency and the child tax credits under the divorced-parents
        // rules, not the tiebreaker; the custodial parent who gave the release still meets the tiebreaker for HOH and EIC.
        const tieReason = received ? null : tieBreakerLoss(p, filerAgi);
        const tieLost = !!p.claimedByOtherUnderTieBreaker || !!tieReason;
        const jointOk = f.ignoreJointReturn || !p.filesJointReturn;
        const relQc = QUALIFYING_CHILD_RELATIONSHIPS.includes(p.relationship);
        const ageQc = !!p.permanentlyDisabled || (age !== null && younger && (age < 19 || (age < 24 && !!p.fullTimeStudent)));
        const baseQc = relQc && ageQc && jointOk;
        const supportQc = !p.providedOverHalfOwnSupport;
        // Qualifying child for the dependency, CTC and ODC. A noncustodial parent with a Form 8332 release may treat the
        // child as a qualifying child for these only; a custodial parent who released the claim may not.
        const dependencyQc = baseQc && supportQc && (residencyTestMet || received) && !given && !tieLost;
        // Qualifying child for HOH and Form 2441: the custodial parent keeps these even after a release.
        const householdQc = baseQc && supportQc && residencyTestMet && !received && !tieLost;
        const relQr = QUALIFYING_RELATIVE_RELATIONSHIPS.includes(p.relationship) || (HOUSEHOLD_ONLY_RELATIONSHIPS.includes(p.relationship) && months === 12);
        const incomeOk = f.ignoreGrossIncome || (Number(p.grossIncome) || 0) < grossLimit;
        // Support test: over half from you, a Form 8332 release, or a multiple support agreement (Form 2120), which is
        // open for "someone related to you or for someone who lived with you all year" (relQr).
        const msa = !p.youProvidedOverHalfSupport && !received && multipleSupportOk(p);
        const qualifyingRelative = !dependencyQc && !given && !tieLost && (isKidnappedQualifyingRelative || (relQr && !p.qualifyingChildOfAnotherTaxpayer &&
            incomeOk && (!!p.youProvidedOverHalfSupport || received || msa)));
        const citizenshipOk = (p.citizenship || 'us') !== 'other';
        const dependent = (dependencyQc || qualifyingRelative) && citizenshipOk && jointOk && (f.ignoreFilerClaimable || !filerClaimable);
        return { age, months, residesHalf, kidnappedChild, isKidnappedQualifyingRelative, residencyTestMet, received, given, tieLost, tieReason, msa, baseQc, dependencyQc, householdQc, qualifyingRelative, dependent, citizenshipOk,
            younger, relQc, ageQc, supportQc, relQr, incomeOk };
    };
    const strict = { ignoreGrossIncome: false, ignoreJointReturn: false, ignoreFilerClaimable: false };
    // "could claim as a dependent except that the person had gross income of [the limit] or more, filed a joint
    // return, or you could be claimed as a dependent on someone else's return" (QSS; Form 2441 qualifying person 3).
    const relaxed = { ignoreGrossIncome: true, ignoreJointReturn: true, ignoreFilerClaimable: true };
    let livedApartChild = false;
    const people = list.map((p, i) => {
        const r = evaluate(p, strict);
        const x = evaluate(p, relaxed);
        const id = idOf(p);
        const usOnly = (p.citizenship || 'us') === 'us';
        const n = [];
        if (r.age === null && !p.permanentlyDisabled)
            n.push('Date of birth missing or not YYYY-MM-DD, so the age test could not be applied.');
        if (filerClaimable)
            n.push('You can be claimed as a dependent on someone else\'s return, so you can\'t claim dependents.');
        if (!r.citizenshipOk)
            n.push('Must be a U.S. citizen, U.S. national, U.S. resident alien, or a resident of Canada or Mexico.');
        if (p.filesJointReturn)
            n.push('Files a joint return, so can\'t be your dependent.');
        if (r.tieReason)
            n.push(r.tieReason);
        else if (r.tieLost)
            n.push('You let another person who can also claim this child take the child.');
        if (p.multipleSupportAgreement && !r.msa && !p.youProvidedOverHalfSupport && !r.received) {
            n.push('Multiple support agreement not met: you must provide over 10% of the support, and you and the others who could claim the person (but for the support test) over half.');
        }
        const msaDependent = r.dependent && r.qualifyingRelative && r.msa;
        if (msaDependent)
            n.push('Claimed under a multiple support agreement: attach Form 2120 and keep the signed statements. This person is not a qualifying person for head of household.');
        // Say which dependent test failed when none of the notes above already explains it.
        if (!r.dependent && r.citizenshipOk && !p.filesJointReturn && !r.tieLost && !filerClaimable) {
            if (r.given) {
                n.push('Not your dependent: you released the claim to the other parent (Form 8332).');
            }
            else {
                const qc = [];
                if (r.relQc) {
                    if (!r.ageQc)
                        qc.push(r.younger
                            ? 'age (under 19 at year end, or under 24 and a full-time student, unless permanently and totally disabled)'
                            : 'must be younger than you (or your spouse on a joint return)');
                    if (!r.residencyTestMet && !r.received)
                        qc.push('must live with you more than half the year');
                    if (!r.supportQc)
                        qc.push('provided over half of their own support');
                }
                const qr = [];
                if (!r.relQr)
                    qr.push('must be a listed relative, or live with you all year as a member of your household');
                if (p.qualifyingChildOfAnotherTaxpayer)
                    qr.push('is the qualifying child of another taxpayer');
                if (!r.incomeOk)
                    qr.push('gross income must be under $' + grossLimit.toLocaleString('en-US'));
                if (!p.youProvidedOverHalfSupport && !r.received && !r.msa)
                    qr.push('you must provide over half of their support (or claim them under a multiple support agreement)');
                n.push('Not your dependent.' +
                    (qc.length ? ' Qualifying child test failed: ' + qc.join('; ') + '.' : '') +
                    (qr.length ? ' Qualifying relative test failed: ' + qr.join('; ') + '.' : ''));
            }
        }
        // Step 3: child tax credit, else Step 5: credit for other dependents.
        const ctc = r.dependent && r.dependencyQc && r.age !== null && r.age < 17 && id === 'ssn' && usOnly && filerCtcSsnOk;
        const odc = r.dependent && !ctc && hasTin(id) && usOnly && filerOdcTinOk;
        if (r.dependent && r.dependencyQc && r.age !== null && r.age < 17 && !ctc) {
            if (id !== 'ssn')
                n.push('No child tax credit: the child needs an SSN valid for employment issued by the return due date.');
            else if (!usOnly)
                n.push('No child tax credit or credit for other dependents: the child must be a U.S. citizen, national or resident alien.');
            else if (!filerCtcSsnOk)
                n.push(year >= 2025
                    ? 'No child tax credit: you (or your spouse on a joint return) need an SSN valid for employment, and the other spouse an SSN or ITIN.'
                    : 'No child tax credit: you (and your spouse on a joint return) need an SSN or ITIN.');
        }
        if (r.dependent && !ctc && !odc) {
            if (!hasTin(id))
                n.push('No credit for other dependents: the dependent needs an SSN, ITIN or ATIN by the return due date.');
            else if (!filerOdcTinOk)
                n.push('No credit for other dependents: you (and your spouse on a joint return) need an SSN or ITIN.');
        }
        // EIC qualifying child (line 27a): no support test; must have lived with you in the United States for more
        // than half the year; a noncustodial parent can't use a Form 8332 release for the EIC.
        // A child married at the end of the year is a qualifying child for the EIC only if you can claim the child as a
        // dependent, or could but for the divorced-or-separated-parents rule (IRC 32(c)(3)(B); "Married child").
        const eicMarriedOk = !p.marriedAtYearEnd || r.dependent || r.given;
        const eicQc = r.baseQc && r.residencyTestMet && p.livedInUnitedStates !== false && !r.received && !r.tieLost && eicMarriedOk;
        if (r.baseQc && r.residencyTestMet && !eicMarriedOk)
            n.push('Not an EIC qualifying child: married at the end of the year and not your dependent.');
        const eicSsn = eicQc && id === 'ssn';
        // Form 2441 qualifying person: a qualifying child under 13 you can claim (the custodial parent may treat the
        // child as a qualifying person even after releasing the claim), or a person unable to care for themselves who
        // lived with you more than half the year and whom you can claim or could claim but for the three exceptions.
        const careChild = r.householdQc && r.residesHalf && r.age !== null && r.age <= 13 && (r.dependent || r.given);
        if (Number(p.careExpensesFromThirteenthBirthday) > 0) {
            const careExpensesTakenOff = careFromThirteenthBirthday(p, year);
            n.push(careExpensesTakenOff > 0 ? `Form 2441: the $${careExpensesTakenOff.toLocaleString('en-US')} of care from the 13th birthday on is taken off the care expenses.`
                : `Form 2441: the care entered as from the 13th birthday on still counts, because this person ${p.incapableOfSelfCare ? "can't care for themselves" : r.age === null ? 'has no date of birth here: enter it so that the care is taken off' : 'is not 13 by the end of the year'}.`);
        }
        else if (careChild && r.age === 13) {
            n.push('Turned 13 during the year: only care before the 13th birthday counts (Form 2441). Enter the care paid from that day on, so that it is taken off the total.');
        }
        const careOther = !!p.incapableOfSelfCare && r.residesHalf && (r.dependent || x.dependent);
        // HOH Test 2 (person who lived with you more than half the year) and Test 1 (a parent you can claim).
        // Not a qualifying person: a dependent only because they lived with you all year, or only because of a multiple
        // support agreement (Pub. 501 Table 4 footnote 5).
        const hohTest2 = r.residencyTestMet && ((r.dependent && !r.received && !msaDependent && !HOUSEHOLD_ONLY_RELATIONSHIPS.includes(p.relationship)) || r.householdQc);
        const hohTest1 = p.relationship === 'parent' && r.dependent && !msaDependent && !!(state.household && state.household.paidOverHalfParentHomeCost);
        // QSS: a child or stepchild (not a foster child) who lived in your home all year, whom you can claim or could
        // claim but for the three exceptions.
        const qss = (p.relationship === 'son_daughter' || p.relationship === 'stepchild') && (r.months === 12 || r.kidnappedChild) && x.dependent;
        if (r.kidnappedChild)
            n.push('Kidnapped child: treated as living with you (IRC 152(f)(6)) for the dependency, child tax credit, EIC, head of household and qualifying surviving spouse tests.');
        if (r.isKidnappedQualifyingRelative && r.qualifyingRelative)
            n.push('Kidnapped child: still your qualifying relative, because the tests were met before the kidnapping (IRC 152(f)(6)(C)).');
        if ((p.presumedKidnappedChild || p.kidnappedQualifyingRelative) && r.age !== null && r.age > 18)
            n.push('Kidnapped child: the special rule ended with the year in which the child would have turned 18.');
        // Married persons who live apart: your home was the main home of your child, stepchild or foster child for more
        // than half the year, and you can claim the child or could but for the divorced-or-separated-parents rule.
        if (['son_daughter', 'stepchild', 'foster_child'].includes(p.relationship) && r.residesHalf && (r.dependent || r.given))
            livedApartChild = true;
        return {
            id: p.id ?? i,
            name: p.name || `Dependent ${i + 1}`,
            age: r.age,
            qualifyingChild: r.dependencyQc,
            qualifyingRelative: r.qualifyingRelative,
            dependent: r.dependent,
            childTaxCredit: ctc,
            otherDependentCredit: odc,
            eicQualifyingChild: eicQc,
            eicChildHasValidSsn: eicSsn,
            careQualifyingPerson: careChild || careOther,
            hohQualifyingPerson: hohTest2 || hohTest1,
            qssQualifyingChild: qss,
            multipleSupportAgreement: msaDependent,
            tieBreakerLost: r.tieLost,
            notes: n,
        };
    });
    const spouseCare = joint && !!sp.incapableOfSelfCare ? 1 : 0;
    return {
        fromList: true,
        ctcChildren: people.filter(p => p.childTaxCredit).length,
        odcDependents: people.filter(p => p.otherDependentCredit).length,
        eicChildren: people.filter(p => p.eicChildHasValidSsn).length,
        careQualifyingPersons: people.filter(p => p.careQualifyingPerson).length + spouseCare,
        hohQualifyingPerson: people.some(p => p.hohQualifyingPerson),
        qssQualifyingChild: people.some(p => p.qssQualifyingChild),
        livedApartChild,
        filerCtcSsnOk, filerOdcTinOk, filerEicSsnOk,
        usesFilerAgi: list.some(p => (p.otherQualifyingPerson || 'none') !== 'none' && p.form8332Release !== 'received'),
        people, notes
    };
}
/**
 * Paid more than half the cost of keeping up the home: Pub. 501 Worksheet 1, "If the total amount you paid is more than
 * the amount others paid, you meet the requirement", when the total cost and the amount paid are entered; otherwise
 * the yes/no answer. WP-F6b.
 */
export function paidOverHalfHomeCost(h) {
    if (!h)
        return undefined;
    const total = Number(h.homeCostTotal);
    const paid = Number(h.homeCostYouPaid);
    if (total > 0 && h.homeCostYouPaid !== undefined && !isNaN(paid))
        return paid > total - paid;
    return h.paidOverHalfHomeCost;
}
/**
 * Does the filer meet the tests for the filing status chosen? Read from the 2025 Form 1040 instructions,
 * Filing Status. The engine still computes with the status chosen; this result is shown to the user.
 * WP-F6b, from Pub. 501 (2025): a nonresident alien spouse (no joint return without the choice to be treated as
 * residents; considered unmarried for HOH without it), QSS condition 1 (entitled to file jointly in the year of
 * death), and the cost of keeping up a home from Worksheet 1.
 */
export function checkFilingStatus(state, year, filingStatus, deps) {
    const h = state.household || {};
    const problems = [];
    const missing = [];
    const married = h.marriedAtYearEnd;
    const spouseDiedThisYear = h.spouseDeathYear === year;
    const fromList = deps.fromList;
    const paidHalf = paidOverHalfHomeCost(h);
    const spouseNra = !!(state.spouse && state.spouse.nonresidentAlienPartOfYear);
    const taxpayerNra = !!(state.taxpayer && state.taxpayer.nonresidentAlienPartOfYear);
    if (filingStatus === 'single') {
        if (married === undefined)
            missing.push('Whether you were married at the end of the year');
        else if (married)
            problems.push("You were married at the end of the year, so you can't file as single (unless you are considered unmarried and qualify for head of household).");
    }
    else if (filingStatus === 'married_joint') {
        if (married === undefined && !spouseDiedThisYear)
            missing.push('Whether you were married at the end of the year');
        else if (married === false && !spouseDiedThisYear)
            problems.push('A joint return needs you to be married at the end of the year, or your spouse to have died during the year.');
        if ((spouseNra || taxpayerNra) && !h.residentElection)
            problems.push("A married couple can't file a joint return if either spouse was a nonresident alien at any time during the year, unless you choose to be treated as U.S. residents for the whole year (Pub. 519).");
    }
    else if (filingStatus === 'married_separate') {
        if (married === undefined)
            missing.push('Whether you were married at the end of the year');
        else if (!married)
            problems.push('Married filing separately needs you to be married at the end of the year.');
    }
    else if (filingStatus === 'head_of_household') {
        if (paidHalf === undefined && !h.paidOverHalfParentHomeCost)
            missing.push('Whether you paid over half the cost of keeping up the home');
        if (!fromList)
            missing.push('The dependents list (names, ages, months lived with you)');
        if (married === undefined)
            missing.push('Whether you were married at the end of the year');
        // A spouse who was a nonresident alien at any time during the year, without the choice to treat the spouse as a
        // resident, leaves you considered unmarried for HOH (the spouse is not a qualifying person).
        if (married && !(spouseNra && !h.residentElection)) {
            // Married persons who live apart are considered unmarried if all the conditions apply.
            const considered = !!h.livedApartFromSpouseLast6Months && !!paidHalf && deps.livedApartChild;
            if (!considered)
                problems.push('You were married at the end of the year. To be considered unmarried you must have lived apart from your spouse for the last 6 months, paid over half the cost of your home, and your home must have been the main home of your child, stepchild or foster child for more than half the year.');
        }
        const test2 = !!paidHalf && deps.hohQualifyingPerson && deps.people.some(p => p.hohQualifyingPerson);
        const test1 = !!h.paidOverHalfParentHomeCost && deps.hohQualifyingPerson;
        if (fromList && paidHalf !== undefined && !(test1 || test2)) {
            problems.push('Head of household needs a qualifying person: a dependent or qualifying child who lived with you more than half the year in a home whose cost you paid over half of, or a parent you can claim whose home you paid over half the cost of.');
        }
    }
    else if (filingStatus === 'qualifying_surviving_spouse') {
        if (h.spouseDeathYear === undefined)
            missing.push('The year your spouse died');
        else if (h.spouseDeathYear !== year - 1 && h.spouseDeathYear !== year - 2) {
            problems.push(`Qualifying surviving spouse needs your spouse to have died in ${year - 2} or ${year - 1}.` + (spouseDiedThisYear ? ' Your spouse died this year: file a joint return instead.' : ''));
        }
        if (h.remarried)
            problems.push("You remarried before the end of the year, so you can't use qualifying surviving spouse.");
        if (h.jointReturnEntitledInDeathYear === false)
            problems.push('Qualifying surviving spouse needs you to have been entitled to file a joint return with your spouse for the year your spouse died.');
        if (paidHalf === undefined)
            missing.push('Whether you paid over half the cost of keeping up the home');
        else if (!paidHalf)
            problems.push('Qualifying surviving spouse needs you to have paid over half the cost of keeping up your home.');
        if (!fromList)
            missing.push('The dependents list (names, ages, months lived with you)');
        else if (!deps.qssQualifyingChild)
            problems.push("Qualifying surviving spouse needs a child or stepchild (not a foster child) who lived in your home all year and whom you can claim as a dependent (or could, except for their gross income, their joint return, or your being someone else's dependent).");
    }
    const eligible = problems.length ? false : (missing.length ? null : true);
    return { status: filingStatus, eligible, problems, missing };
}
