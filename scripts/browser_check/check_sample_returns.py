"""Enters made-up returns from coverage/cases through the screens, key by key, and compares the results with the
expected values of those cases. How to run: see docs/browser_check.md.

    python scripts/browser_check/check_sample_returns.py [part of a case id ...] [--pictures folder]
"""
import json
import os
import re
import sys
import time

from check_screens import ScreenChecker
from headless_browser import HeadlessBrowser, REPOSITORY_ROOT, start_file_server

# Case id, and how much of its `expect` is on the screen as an amount is counted too.
CASES = [
    'FED.2025.p527_residential_rental_house_february',      # a rental with depreciation
    'FED.2025.form_4797_pub946_year_of_sale_mid_month',     # a rental house sold
    'FED.2025.schedule_f_every_income_line',                # a farm
    'FED.2024.form8962_annual_repayment_limited',           # a premium tax credit partly repaid
    'FED.2024.form_982_pub_4681_farm_debt_example_1_limit', # a canceled farm debt
    'FED.2024.form_4972_pub_575_example_1_capital_gain_and_ten_year_option',  # a lump sum
    'FED.2025.form_2106_pub_463_fee_basis_official_mileage',  # an employee's vehicle
    'FED.2025.form_2106_pub_463_reimbursement_allocation_worksheet',
    'FED.2025.form_172_eighty_percent_limit',               # a net operating loss
    'FED.2025.form_172_section_1411_example',
    'FED.2025.listed_property_investment_use',              # depreciation whose fields depend on the kind of asset
    'FED.2025.p225_farm_required_alternative_system',
    'FED.2025.vines_allowance_elected_when_planted',
    'FED.2026.qualified_production_property',
    'FED.2025.p946_tara_short_tax_year_half_year',
    'FED.2025.p946_example_4_casualty_and_repairs',
    'FED.2025.computer_software_36_months',
    'FED.2024.lease_cost_last_months_and_research',         # amortization
    'FED.2025.reforestation_first_year_line_24d',
    'FED.2025.p587_daycare_example_1',                      # a home used for business: daycare
    'FED.2024.daycare_interest_and_taxes_with_schedule_a',
    'FED.2025.home_office_and_rented_out_home_divide_one_payment',  # one home: business, rental and Schedule A
    'FED.2025.home_used_for_business_from_july',            # part of the year
    'FED.2025.p587_two_homes_in_one_year',
    'FED.2025.second_home_rented_ten_days',                 # rented homes with personal use
    'FED.2025.vacation_home_worksheet_5_1_itemizing',
    'FED.2025.vacation_home_with_its_form_1098',
    'WI.2025.part_year_pa_wages_os',                        # a move, with the income list
    'MO.2025.combined_split_two_taxes',                     # a couple with "Whose W-2" answers
    'MD.2025.county_part_year_move_in',                     # a move and a county tax
]

# Where each part of a return is entered: menu, panel, list of rows.
ROW_LISTS = {
    'otherIncome.rentalProperties': ('other-income', 'Rental Real Estate', 'rentalproperty'),
    'otherIncome.scheduleFFarms': ('other-income', 'Farm by Line', 'schedulef'),
    'otherIncome.depreciableAssets': ('other-income', 'Depreciation and Amortization', 'depreciableasset'),
    'otherIncome.amortizedCosts': ('other-income', 'Depreciation and Amortization', 'amortizedcost'),
    'otherIncome.form4562Facts': ('other-income', 'Depreciation and Amortization', 'form4562facts'),
    'otherIncome.scheduleCBusinesses': ('other-income', 'Business Expenses', 'business'),
    'otherIncome.homesUsedForBusiness': ('other-income', 'Business Expenses', 'homeforbusiness'),
    'otherIncome.form4797Sales': ('other-income', 'Sales of Business Property', 'form4797sale'),
    'otherIncome.netOperatingLosses': ('other-income', 'Net Operating Losses', 'netoperatinglosses'),
    'otherIncome.canceledDebts': ('other-income', 'Canceled Debt', 'canceleddebts'),
    'otherIncome.form982Properties': ('other-income', 'Canceled Debt', 'form982properties'),
    'otherIncome.lumpSumDistributions': ('other-income', 'Lump-Sum Pension Payment', 'lumpsumdistributions'),
    'adjustments.employeeBusinessExpenseForms': ('adjustments', 'Employee Business Expenses', 'employeeexpenses'),
    'adjustments.employeeVehicles': ('adjustments', 'Employee Business Expenses', 'employeevehicles'),
    'itemizedDeductions.form1098s': ('itemized', 'Mortgage Interest', 'form1098'),
    'dependents.marketplaceStatements': ('credits', 'Premium Tax Credit (ACA)', 'marketplacestatement'),
}
SOURCE_PANELS = {'1099-R': 'Retirement Distributions', '1099-INT': 'Interest (Form 1099-INT)'}
AMOUNT_PANELS = {'otherIncome.interest': ('other-income', 'Taxable Interest', '#input-other-interest')}


def find_cases():
    found = {}
    for folder, _, files in os.walk(os.path.join(REPOSITORY_ROOT, 'coverage', 'cases')):
        for name in files:
            with open(os.path.join(folder, name), encoding='utf-8') as file:
                cases = json.load(file)
            for case in cases if isinstance(cases, list) else cases['cases']:
                found[case['id']] = case
    return found


# Entered first, in this order: a home names its businesses, a rental names its home, and assets name any of them.
SECTIONS_OTHERS_NAME = ['scheduleFFarms', 'scheduleCBusinesses', 'homesUsedForBusiness', 'rentalProperties', 'sources']


class ReturnTyper:
    def __init__(self, checker):
        self.checker, self.browser = checker, checker.browser
        self.new_ids = {}  # the ids the screens gave to the rows of a case

    def set_field(self, selector, value):
        kind = self.browser.run('(s) => { const e = document.querySelector(s); return e ? (e.tagName === "SELECT" ? "select" : e.type) : null; }', selector)
        if kind is None:
            raise RuntimeError('no field ' + selector)
        if kind == 'select':
            if isinstance(value, bool):
                value = 'yes' if value else 'no'
            if self.browser.run('(s, v) => document.querySelector(s).value === v', selector, str(value)):
                return
            self.browser.run('(s, v) => { if (!Array.from(document.querySelector(s).options).some(o => o.value === v)) throw new Error(s + " has no choice " + v); screenCheck.chooseOption(s, v); }', selector, str(value))
        elif kind == 'checkbox':
            if self.browser.run('(s) => document.querySelector(s).checked', selector) != value:
                self.browser.click(selector)
        elif kind == 'date':
            year, month, day = value.split('-')
            self.browser.click(selector)
            for _ in range(3):
                self.browser.press('ArrowLeft')
            for typed_digit_of_date in month + day + year:
                self.browser.type_text(typed_digit_of_date)
                time.sleep(0.03)  # as slowly as a person, so that a page drawn again between two digits is noticed
            self.browser.press('Tab')
            if self.browser.run('(s) => document.querySelector(s).value', selector) != value:
                raise RuntimeError('%s does not hold %s' % (selector, value))
        else:
            self.browser.click(selector)
            self.browser.press('a', ctrl=True)
            self.browser.type_text(str(value))
            self.browser.press('Tab')
            if self.browser.run('(s) => document.querySelector(s).value', selector) != str(value):
                raise RuntimeError('%s does not hold %s' % (selector, value))

    def open_panel(self, menu, title):
        if not self.browser.run('(t) => Array.from(document.querySelectorAll(".input-panel .panel-title")).some(e => e.textContent === t)', title):
            self.checker.add_panel('data-panel-dropdown="%s"' % menu, title)

    def enter_w2(self, number, w2):
        if number:
            self.browser.click('#btn-add-w2-bottom')
        w2_id = self.browser.run('screenCheck.draft().w2s[%d].id' % number)
        if w2.get('owner') == 'spouse':
            self.set_field('[data-w2-owner="%s"]' % w2_id, 'spouse')
        for box in [k for k in w2 if re.match(r'box\d$', k)]:
            self.set_field('#w2-%s-%s' % (w2_id, box), w2[box])
        for position, line in enumerate(w2.get('states', [])):
            if position:
                self.browser.click('[data-add-state="%s"]' % w2_id)
            state_id = self.browser.run('screenCheck.draft().w2s[%d].states[%d].id' % (number, position))
            for field, value in line.items():
                self.set_field('[data-w2-id="%s"][data-state-id="%s"][data-state-field="%s"]' % (w2_id, state_id, field), value)

    def enter_rows(self, path, rows):
        menu, title, row_list = ROW_LISTS[path]
        self.open_panel(menu, title)
        has_one_row_only = isinstance(rows, dict)  # facts asked once, without a button to add a row
        for index, row in enumerate([rows] if has_one_row_only else rows):
            self.new_ids[(path.split('.')[1], row.get('id'))] = index + 1
            if 'depreciableAssetId' in row:
                row = dict(row, depreciableAssetId=self.new_ids[('depreciableAssets', int(row['depreciableAssetId']))])
            if row.get('formId') == 1 and len(rows) == 1:
                row = {k: v for k, v in row.items() if k != 'formId'}  # with one job there is nothing to ask
            if not has_one_row_only:
                self.browser.click('[data-doclist-add="%s"]' % row_list)
            for key, value in row.items():
                inner = [(key + '.' + k, v) for k, v in value.items()] if isinstance(value, dict) else [(key, value)]
                for field, amount in inner:
                    if field != 'id':
                        self.set_field('[data-doclist="%s"][data-doc-index="%d"][data-doc-field="%s"]' % (row_list, index, field), amount)

    def enter(self, case):
        given, year = dict(case['input']), case['year']
        self.checker.load({'year': 2025, 'filingStatus': 'single', 'residentState': 'TX', 'w2s': [{'id': 0, 'employer': '', 'ein': '', 'box1': 0, 'box2': 0, 'box3': 0, 'box4': 0, 'box5': 0, 'box6': 0, 'states': [{'id': 0, 'state': 'TX', 'stateId': '', 'stateWages': 0, 'stateTaxWithheld': 0, 'localWages': 0, 'localTaxWithheld': 0, 'localityName': ''}]}], 'otherIncome': {'interest': 0, 'sources': [], 'capitalGains': {'shortTerm': 0, 'longTerm': 0}},
                           'adjustments': {'studentLoan': 0, 'ira': 0, 'hsa': 0}, 'dependents': {'childrenCount': 0}}, {})
        self.set_field('#select-tax-year', year)
        self.set_field('#select-filing-status', given.pop('filingStatus', 'single'))
        self.set_field('#select-resident-state', given.pop('residentState', 'TX'))
        for person in ('taxpayer', 'spouse'):
            if person in given:
                self.set_field('#input-%s-dob' % person, given.pop(person)['dateOfBirth'])
        if 'household' in given:
            self.set_field('#select-married-year-end', given.pop('household')['marriedAtYearEnd'])
        for number, w2 in enumerate(given.pop('w2s', [])):
            self.enter_w2(number, w2)
        for number, period in enumerate(given.pop('residencyPeriods', [])):
            self.browser.click('#btn-add-residency-period')
            row = '[data-res-id="%s"] ' % (number + 1)
            for field in ('state', 'from', 'to', 'locality'):
                if field in period:
                    self.set_field(row + '[data-res-field="%s"]' % field, period[field])
        if 'deductionMethod' in given:
            self.set_field('#select-deduction-method', given.pop('deductionMethod'))
        for section in ('otherIncome', 'adjustments', 'dependents', 'itemizedDeductions'):
            for name, value in sorted(given.pop(section, {}).items(), key=lambda item: SECTIONS_OTHERS_NAME.index(item[0]) if item[0] in SECTIONS_OTHERS_NAME else len(SECTIONS_OTHERS_NAME)):
                path = section + '.' + name
                if path == 'otherIncome.sources':
                    for position, source in enumerate(value):
                        self.checker.add_panel('data-panel-dropdown="other-income"', SOURCE_PANELS[source['type']])
                        source_id = self.browser.run('screenCheck.draft().otherIncome.sources[%d].id' % position)
                        for field, amount in source.items():
                            if field not in ('id', 'type'):
                                self.set_field('[data-src-id="%s"][data-src-field="%s"]' % (source_id, field), amount)
                elif path in AMOUNT_PANELS:
                    menu, title, selector = AMOUNT_PANELS[path]
                    self.open_panel(menu, title)
                    self.set_field(selector, value)
                else:
                    self.enter_rows(path, value)
        for assignment in given.pop('incomeAssignments', []):
            row = '[data-asg-item="%s"] ' % assignment['item']
            self.set_field(row + '[data-asg-field="mode"]', 'p:%s' % assignment['periodId'])
            if 'state' in assignment:
                self.set_field(row + '[data-asg-field="state"]', assignment['state'])
        if given:
            raise RuntimeError('not entered: %s' % list(given))

    def compare(self, case):
        """The engine's results for the draft the screens saved, and how many of the amounts can be read on the page."""
        self.browser.run('new Promise(done => setTimeout(done, 500))')  # panels show their results a moment after the last key
        return self.browser.run('''async (year, expected, cents) => {
            const { calculateTaxes } = await import('/dist/tax-engine.js');
            const tables = await import('/dist/rate-tables.js');
            await tables.loadAllRateTables();
            const summary = calculateTaxes(screenCheck.draft());
            const round = x => Math.sign(x) * Math.round(Math.abs(x) * (cents ? 100 : 1) + 1e-9) / (cents ? 100 : 1);
            const read = path => path.split('.').reduce((at, part) => at === null || at === undefined ? undefined
                : Array.isArray(at) && !/^\\d+$/.test(part) ? at.find(x => x && ['state', 'id', 'code', 'regime'].some(k => String(x[k]) === part)) : at[part], summary);
            const page = document.body.innerText.replace(/[$,]/g, '');
            const out = { wrong: [], matching: 0, onScreen: 0, amounts: 0 };
            Object.keys(expected).forEach(path => {
                const wanted = expected[path];
                let have = read(path.replace(/-x10000$/, ''));
                if (/-x10000$/.test(path)) return;
                if (typeof have === 'number') have = round(have);
                if (have === wanted) out.matching++; else out.wrong.push([path, wanted, have === undefined ? null : have]);
                if (typeof wanted === 'number' && Math.abs(wanted) >= 100) {
                    out.amounts++;
                    if (new RegExp('(^|[^0-9.])' + String(Math.round(Math.abs(wanted))) + '([^0-9]|$)').test(page) || page.includes(String(Math.abs(wanted)))) out.onScreen++;
                }
            });
            return out; }''', case['year'], case['expect'], case.get('rounding') == 'cent')


def main():
    sys.stdout.reconfigure(errors='replace')
    arguments = sys.argv[1:]
    pictures = None
    if '--pictures' in arguments:
        at = arguments.index('--pictures')
        pictures = arguments[at + 1]
        del arguments[at:at + 2]
    cases, failed = find_cases(), 0
    with HeadlessBrowser() as browser:
        checker = ScreenChecker(browser, start_file_server())
        typer = ReturnTyper(checker)
        for case_id in CASES:
            if arguments and not any(part in case_id for part in arguments):
                continue
            try:
                typer.enter(cases[case_id])
                result = typer.compare(cases[case_id])
                checker.reload()
                after = typer.compare(cases[case_id])
            except RuntimeError as problem:
                failed += 1
                print('%s: FAILED %s' % (case_id, problem))
                continue
            finally:
                if pictures:
                    browser.screenshot(os.path.join(pictures, case_id + '.png'), whole_page=True)
            is_wrong = result['wrong'] or after['wrong']
            failed += bool(is_wrong)
            print('%s: %s, %d results as expected, %d of %d amounts readable on the page (%d after reload)%s' % (
                case_id, 'FAILED' if is_wrong else 'ok', result['matching'], result['onScreen'], result['amounts'], after['onScreen'], '' if not is_wrong else ' wrong: %s after reload: %s' % (result['wrong'], after['wrong'])))
        for problem in browser.problems:
            print('console:', problem)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
