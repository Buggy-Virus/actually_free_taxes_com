"""Fills in every field of the app's panels in a headless browser, the way a filer would, and reports what goes wrong.

    python scripts/browser_check/check_screens.py                     every group (about an hour)
    python scripts/browser_check/check_screens.py federal             the federal panels only
    python scripts/browser_check/check_screens.py state:NY state:PA   the panels of these states and their local taxes
    python scripts/browser_check/check_screens.py basic               W-2, "You and your household", residency and page layout
    python scripts/browser_check/check_screens.py localities          the town, county and school district lists of every state

"federal:Farm@2026" checks the federal panels with "Farm" in their title, for 2026. More in docs/browser_check.md.

For each field it clicks, types key by key or steps through every choice, and checks that
- the field shows on the screen, has a name a screen reader can say, and keeps the focus while typing;
- the field holds what was typed, and exactly one more thing is saved in the draft;
- after a page reload the field shows the same value;
- the row and the panel can be removed, and then nothing of them is left in the draft.

The result goes to the console, and in full to the JSON file named by --out (default: screen-check.json in the temporary folder).
Exit code 1 when something is wrong. Compile first (npm test does). Needs a Chromium or Edge, and no Python package.
"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from headless_browser import HeadlessBrowser, start_file_server  # noqa: E402

DRAFT_KEY = 'aft_local_draft_v2'
SECTIONS = ['other-income', 'adjustments', 'credits', 'itemized']
STATE_CODES = ('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD '
               'TN TX UT VT VA WA WV WI WY').split()

PAGE_HELPERS = r'''
window.screenCheck = {
  selectorOf(el) {
    const d = el.dataset, q = v => JSON.stringify(String(v));
    if (d.doclist) return `[data-doclist=${q(d.doclist)}][data-doc-index=${q(d.docIndex)}][data-doc-field=${q(d.docField)}]`;
    if (d.srcId && d.srcField) return `[data-src-id=${q(d.srcId)}][data-src-field=${q(d.srcField)}]`;
    if (d.depField) return `[data-dep-id=${q(el.closest('[data-dep-id]').dataset.depId)}] [data-dep-field=${q(d.depField)}]`;
    if (d.resField) return `[data-res-id=${q(el.closest('[data-res-id]').dataset.resId)}] [data-res-field=${q(d.resField)}]`;
    if (d.w2Field) return `#w2-list-container .w2-employer-group > :not(.state-w2-overlay-card) [data-w2-id=${q(d.w2Id)}][data-w2-field=${q(d.w2Field)}]`;
    if (d.stateField) return `[data-w2-id=${q(d.w2Id)}][data-state-id=${q(d.stateId)}][data-state-field=${q(d.stateField)}]`;
    if (el.id) return '#' + CSS.escape(el.id);
    return Array.from(el.attributes).filter(a => a.name.startsWith('data-')).map(a => `[${a.name}=${q(a.value)}]`).join('');
  },
  nameOf(el) {
    const by = el.getAttribute('aria-labelledby');
    return (el.getAttribute('aria-label') || (by && document.getElementById(by)?.textContent) || Array.from(el.labels || []).map(l => {
      const copy = l.cloneNode(true); copy.querySelectorAll('select,input,textarea,datalist').forEach(x => x.remove()); return copy.textContent;
    }).join(' ')).replace(/\s+/g, ' ').trim();
  },
  isShown(el) { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; },
  controls(root) {
    return Array.from(document.querySelectorAll(root + ' input, ' + root + ' select, ' + root + ' textarea')).filter(el => el.type !== 'file' && !el.closest('[hidden]') && !el.disabled).map(el => ({
      selector: this.selectorOf(el), type: el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'text' : el.type, kind: el.dataset.docKind || '', name: this.nameOf(el),
      weakName: el.title || el.placeholder || '', shown: this.isShown(el), value: el.type === 'checkbox' ? el.checked : el.value, maxLength: el.maxLength || 0,
      list: el.getAttribute('list') || '', options: el.tagName === 'SELECT' ? Array.from(el.options).map(o => [o.value, o.text]) : undefined, step: el.step || '', min: el.min || '' }));
  },
  value(selector) { const el = document.querySelector(selector); return !el ? null : el.type === 'checkbox' ? el.checked : el.value; },
  hasFocus(selector) { const el = document.querySelector(selector); return !!el && document.activeElement === el; },
  draft() { return JSON.parse(localStorage.getItem('aft_local_draft_v2') || '{}'); },
  chooseOption(selector, value) { const el = document.querySelector(selector); el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
};
'''


def flatten(value, path='', out=None):
    out = {} if out is None else out
    if isinstance(value, dict):
        for key, inner in value.items():
            flatten(inner, path + '.' + key if path else key, out)
    elif isinstance(value, list):
        for index, inner in enumerate(value):
            flatten(inner, '%s[%d]' % (path, index), out)
    else:
        out[path] = value
    return out


def changed_paths(before, after):
    a, b = flatten(before), flatten(after)
    return {key: b.get(key) for key in set(a) | set(b) if a.get(key) != b.get(key)}


def sample_return(year=2025, state='CA', status='married_joint'):
    """Made-up facts, with a business, a farm and a rental so that lists that offer them have something to offer."""
    return {
        'year': year, 'filingStatus': status, 'residentState': state,
        'w2s': [{'id': 0, 'employer': 'Sample Employer', 'ein': '00-0000000', 'box1': 60000, 'box2': 6000, 'box3': 60000, 'box4': 3720, 'box5': 60000, 'box6': 870,
                 'states': [{'id': 0, 'state': state, 'stateId': '', 'stateWages': 60000, 'stateTaxWithheld': 2000, 'localWages': 0, 'localTaxWithheld': 0, 'localityName': ''}]}],
        'otherIncome': {'interest': 0, 'sources': [], 'capitalGains': {'shortTerm': 0, 'longTerm': 0}, 'scheduleCExpenses': 0},
        'adjustments': {'studentLoan': 0, 'ira': 0, 'hsa': 0}, 'dependents': {'childrenCount': 0},
        'itemizedDeductions': {'medicalExpenses': 0, 'realEstateTax': 0, 'mortgageInterest': 0, 'charity': 0},
        'additionalDeductions': {'qualifiedTips': 0, 'qualifiedOvertime': 0, 'carLoanInterest': 0, 'seniorCount': 0}, 'deductionMethod': 'auto', 'showAllArrows': False,
    }


class ScreenChecker:
    def __init__(self, browser, address):
        self.browser, self.address = browser, address
        self.faults, self.fields = [], []
        self.group = self.panel = ''
        self.number_typed = 1000

    def fault(self, kind, selector='', detail=''):
        self.faults.append(dict(group=self.group, panel=self.panel, kind=kind, field=selector, detail=str(detail)[:400]))

    def load(self, draft, open_panels=None):
        """Starts the page from a draft, as if it had been saved on this device."""
        if not self.browser.run('location.origin').startswith('http://127.0.0.1'):
            self.browser.open(self.address + '/README.md')
        preferences = {'openPanels': open_panels if open_panels is not None else {'1099-int': True}, 'arrowDisplayMode': 'selection', 'showAllArrows': False}
        self.browser.run('''(draft, preferences) => { localStorage.clear(); localStorage.setItem('aft_tos_accepted_v1', 'true');
            localStorage.setItem('aft_local_draft_v2', JSON.stringify(draft)); localStorage.setItem('aft_ui_prefs_v1', JSON.stringify(preferences)); }''', draft, preferences)
        self.browser.open(self.address + '/index.html')
        self.after_load()

    def after_load(self):
        self.browser.run(PAGE_HELPERS)
        self.browser.run('new Promise(done => setTimeout(done, 60))')

    def reload(self):
        self.browser.reload()
        self.after_load()

    def draft(self):
        return self.browser.run('screenCheck.draft()')

    def note_problems(self):
        for text in self.browser.problems:
            if 'fonts.g' not in text:
                self.fault('console', detail=text)
        self.browser.problems.clear()

    def value_to_type(self, control):
        """Returns the text to type and the value the field should then hold."""
        name, kind = control['name'].lower(), control['kind']
        if control['type'] == 'date':
            return '03152025', '2025-03-15'
        if control['type'] == 'number':
            self.number_typed += 7
            if ('year' in name and kind == 'number' and 'years' not in name) or 'year of death' in name or 'death-year' in control['selector']:
                return '2021', '2021'
            if 'months' in name:
                return '5', '5'
            if kind == 'number' or control['step'] == '1':
                return '3', '3'
            text = '%s%d.5' % ('-' if kind == 'signed' else '', self.number_typed)
            return text, text
        if 0 < control['maxLength'] <= 2:
            return 'NY', 'NY'
        if control['selector'].endswith('Code"]') and 'box12' in control['selector']:
            return 'DD', 'DD'
        if 'ssn' in control['selector'].lower():
            return '900-00-0001', '900-00-0001'
        return 'Sample 1', 'Sample 1'

    def fill_field(self, control):
        browser, selector = self.browser, control['selector']
        record = dict(group=self.group, panel=self.panel, field=selector, type=control['type'], name=control['name'], saved={})
        self.fields.append(record)
        if not control['shown']:
            return self.fault('not shown', selector, control['name'])
        if not control['name']:
            self.fault('no accessible name', selector, control['weakName'])
        before = self.draft()
        try:
            if control['type'] == 'select':
                self.fill_select(control, record)
            elif control['type'] == 'checkbox':
                browser.click(selector)
                now = browser.run('screenCheck.value(%s)' % json.dumps(selector))
                if now is None or now == control['value']:
                    self.fault('checkbox did not change', selector, now)
            else:
                text, expected = self.value_to_type(control)
                browser.click(selector)
                if control['type'] != 'date':
                    browser.press('a', ctrl=True)
                else:
                    # The click lands in the middle of the date: go to its first part.
                    for _ in range(3):
                        browser.press('ArrowLeft')
                browser.type_text(text)
                if not browser.run('screenCheck.hasFocus(%s)' % json.dumps(selector)):
                    self.fault('focus lost while typing', selector, browser.run('document.activeElement.outerHTML.slice(0,200)'))
                now = browser.run('screenCheck.value(%s)' % json.dumps(selector))
                if now != expected:
                    self.fault('holds another value than typed', selector, 'typed %s, holds %s' % (text, now))
                browser.press('Tab')
        except RuntimeError as problem:
            return self.fault('cannot be used', selector, problem)
        changes = changed_paths(before, self.draft())
        record['saved'] = changes
        is_last_choice_already = control['type'] == 'select' and (len(control['options']) < 2 or control['options'][-1][0] == control['value'])
        if not changes and not is_last_choice_already:
            self.fault('nothing saved', selector, control['name'])
        elif control['type'] not in ('select', 'checkbox') and not any(str(v).lower() == expected.lower() or (isinstance(v, (int, float)) and abs(v - float(expected)) < 1e-9)
                                                                       for v in changes.values() if v is not None and (isinstance(v, str) or _is_number(expected))):
            self.fault('saved another value', selector, 'typed %s, saved %s' % (text, changes))

    def fill_select(self, control, record):
        browser, selector, options = self.browser, control['selector'], control['options']
        record['options'] = [o[0] for o in options]
        if not options:
            return self.fault('select without choices', selector)
        if len(options) == 1:
            record['onlyOneChoice'] = True
            return
        browser.run('(s) => { document.querySelector(s).scrollIntoView({ block: "center", behavior: "instant" }); document.querySelector(s).focus(); }', selector)
        before = self.draft()
        choices = options if len(options) <= 25 else [options[1], options[len(options) // 2], options[-1]]
        if len(options) <= 25:
            # Step through with the keyboard: to the first choice, then down to the last.
            start = [o[0] for o in options].index(control['value']) if control['value'] in [o[0] for o in options] else 0
            for _ in range(start):
                browser.press('ArrowUp')
        for position, (value, label) in enumerate(choices):
            if len(options) > 25:
                browser.run('(s, v) => screenCheck.chooseOption(s, v)', selector, value)
            elif position:
                browser.press('ArrowDown')
            now = browser.run('screenCheck.value(%s)' % json.dumps(selector))
            if now != value:
                self.fault('choice does not stay', selector, 'chose %s, holds %s' % (value, now))
                return
        if len(options) <= 25 and not browser.run('screenCheck.hasFocus(%s)' % json.dumps(selector)):
            self.fault('focus lost after choosing', selector)
        final = self.draft()
        # The choice shown at first must be in the draft too, or the amount beside it counts for nothing. Only the state
        # and local rules need it: the federal ones read a missing choice as the first one.
        for path in changed_paths(before, final):
            if 'statepanel-' in selector and control['value'] not in ('', 'auto') and path not in flatten(before) and path.endswith(selector.split('"')[-2]):
                self.fault('first choice shown but not saved', selector, control['value'])
        if options[-1][0] not in ('', 'split') and options[-1][0] not in [{True: 'yes', False: 'no'}[v] if isinstance(v, bool) else str(v) for v in flatten(final).values()]:
            self.fault('choice not saved', selector, options[-1][0])

    def add_panel(self, dropdown, title):
        """Opens the "+ Add" menu and clicks the panel's line, as a filer does."""
        self.browser.click('[%s] .add-panel-dropdown-btn' % dropdown)
        self.browser.run('''(dropdown, title) => { document.querySelectorAll('[data-screen-check-target]').forEach(e => e.removeAttribute('data-screen-check-target'));
            const row = Array.from(document.querySelectorAll('[' + dropdown + '] .add-panel-option-row')).find(r => r.querySelector('.add-panel-option-name').textContent === title);
            if (row) row.setAttribute('data-screen-check-target', '1'); }''', dropdown, title)
        self.browser.click('[data-screen-check-target]')

    def click_all_add_buttons(self, root):
        seen = set()
        while True:
            name = self.browser.run('''(root, seen) => { const b = Array.from(document.querySelectorAll(root + ' [data-doclist-add]')).find(x => !seen.includes(x.dataset.doclistAdd));
                return b ? b.dataset.doclistAdd : null; }''', root, sorted(seen))
            if name is None:
                return sorted(seen)
            seen.add(name)
            before = self.browser.run('(n) => document.querySelectorAll(`[data-doclist-row^="${n}-"]`).length', name)
            try:
                self.browser.click('%s [data-doclist-add="%s"]' % (root, name))
            except RuntimeError as problem:
                self.fault('add button cannot be used', name, problem)
                continue
            after = self.browser.run('(n) => document.querySelectorAll(`[data-doclist-row^="${n}-"]`).length', name)
            if after <= before:
                self.fault('add button adds nothing', name)

    def fill_everything_in(self, root, done=None):
        """Fills every field, including those that appear after an answer. `done` holds the fields not to fill again."""
        done = set() if done is None else done
        while True:
            waiting = [c for c in self.browser.run('(root) => screenCheck.controls(root)', root) if c['selector'] not in done]
            if not waiting:
                return
            control = waiting[0]
            if not control['selector']:
                nameless = [c for c in waiting if not c['selector']]
                self.fault('field cannot be told apart', detail=json.dumps(nameless[0])[:300])
                waiting = [c for c in waiting if c['selector']]
                if not waiting:
                    return
                control = waiting[0]
            done.add(control['selector'])
            self.fill_field(control)

    def check_layout(self, root):
        """Fields and buttons outside the screen, and labels cut off."""
        for problem in self.browser.run("""(root) => {
            const out = [], width = document.documentElement.clientWidth;
            if (document.documentElement.scrollWidth > width + 1) out.push(['page wider than the screen', '', document.documentElement.scrollWidth + ' of ' + width]);
            document.querySelectorAll(root + ' input, ' + root + ' select, ' + root + ' textarea, ' + root + ' button, ' + root + ' a').forEach(el => {
                if (!screenCheck.isShown(el) || el.closest('.w2-literal-scroll, .filing-tab-nav')) return;
                const box = el.getBoundingClientRect();
                if (box.right > width + 1 || box.left < -1) out.push(['outside the screen', screenCheck.selectorOf(el) || el.className, Math.round(box.left) + ' to ' + Math.round(box.right) + ': ' + (el.textContent || el.title || '').trim().slice(0, 60)]);
            });
            document.querySelectorAll(root + ' label, ' + root + ' h2, ' + root + ' h3, ' + root + ' .panel-official-title').forEach(el => {
                const style = getComputedStyle(el);
                if (screenCheck.isShown(el) && el.scrollWidth > el.clientWidth + 2 && style.overflowX !== 'visible') out.push(['label cut off', screenCheck.selectorOf(el), el.textContent.trim().slice(0, 80)]);
            });
            return out; }""", root):
            self.fault(*problem)

    def check_contrast(self, root):
        """Text whose contrast with the color behind it is under 4.5 to 1 (3 to 1 for large text), as WCAG 2 level AA asks."""
        for selector, detail in self.browser.run("""(root) => {
            const parse = c => { const n = (c.match(/[\\d.]+/g) || []).map(Number); return { rgb: n.slice(0, 3), alpha: n.length > 3 ? n[3] : 1 }; };
            const over = (top, under) => top.rgb.map((c, i) => c * top.alpha + under[i] * (1 - top.alpha));
            const light = rgb => rgb.map(c => c / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
            const behind = el => { const layers = []; for (let at = el; at; at = at.parentElement) { const style = getComputedStyle(at); if (style.backgroundImage !== 'none') return null;
                const color = parse(style.backgroundColor); if (color.alpha) layers.push(color); if (color.alpha === 1) break; } return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]); };
            const seen = {};
            document.querySelectorAll(root + ' *').forEach(el => {
                if (!Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim()) || !screenCheck.isShown(el) || el.disabled) return;
                const style = getComputedStyle(el), under = behind(el);
                if (!under) return;
                const text = light(over(parse(style.color), under)), back = light(under);
                const ratio = (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05), size = parseFloat(style.fontSize);
                if (ratio < (size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5)) {
                    const key = el.tagName.toLowerCase() + '.' + (el.className.baseVal === undefined ? el.className : '') + ' ' + style.color + ' on ' + under.map(Math.round);
                    seen[key] = seen[key] || ratio.toFixed(2) + ': ' + el.textContent.trim().slice(0, 60);
                } });
            return Object.entries(seen); }""", root):
            self.fault('low contrast', selector, detail)

    def check_phone_layout(self, root):
        self.check_layout(root)
        self.browser.set_window(390, 844, True)
        self.browser.run('(async () => { for (let n = 0; n < 40 && innerWidth > 400; n++) await new Promise(done => setTimeout(done, 50)); })()')
        self.check_layout(root)
        self.browser.set_window(1280, 900)

    def values_shown(self, root):
        return {c['selector']: c['value'] for c in self.browser.run('(root) => screenCheck.controls(root)', root)}

    def notes_shown(self, root):
        """The results and hints in a panel. Panels bring them up to date a moment after the last key."""
        self.browser.run('new Promise(done => setTimeout(done, 400))')
        return self.browser.run("""(root) => Array.from(document.querySelectorAll(root + ' .w2-extra-hint, ' + root + ' .doc-result-note')).map(n => n.textContent.trim())""", root)

    def check_reload(self, root):
        notes_before = self.notes_shown(root)
        before = self.values_shown(root)
        draft_before = self.draft()
        self.reload()
        after = self.values_shown(root)
        for selector, value in before.items():
            if after.get(selector) != value:
                self.fault('different after reload', selector, '%s became %s' % (value, after.get(selector, 'missing')))
        notes_after = self.notes_shown(root)
        if notes_before != notes_after:
            self.fault('results in the panel were out of date', detail=[pair for pair in zip(notes_before, notes_after) if pair[0] != pair[1]][:1] or (len(notes_before), len(notes_after)))
        lost = changed_paths(draft_before, self.draft())
        if lost:
            self.fault('draft changed by reload', detail=lost)


def _is_number(text):
    try:
        float(text)
        return True
    except ValueError:
        return False


def check_state(checker, code, year=2025):
    checker.group, checker.panel = 'state:' + code, ''
    checker.load(sample_return(year, code))
    empty_draft = checker.draft()
    titles = checker.browser.run('''(code) => Array.from(document.querySelectorAll('[data-state-dropdown^="' + code + ':"]')).map(w =>
        [w.dataset.stateDropdown, Array.from(w.querySelectorAll('.add-panel-option-name')).map(n => n.textContent)])''', code)
    for dropdown, names in titles:
        for title in names:
            checker.panel = title
            known = checker.browser.run("Array.from(document.querySelectorAll('.input-panel[id^=state-panel-]')).map(e => e.id)")
            try:
                checker.add_panel('data-state-dropdown="%s"' % dropdown, title)
            except RuntimeError as problem:
                checker.fault('panel cannot be added', detail=problem)
                continue
            new = [i for i in checker.browser.run("Array.from(document.querySelectorAll('.input-panel[id^=state-panel-]')).map(e => e.id)") if i not in known]
            if len(new) != 1:
                checker.fault('panel does not appear', detail=new)
                continue
            checker.click_all_add_buttons('#' + new[0])
            checker.fill_everything_in('#' + new[0])
            checker.note_problems()
            checker.check_reload('#' + new[0])
            checker.check_phone_layout('#' + new[0])
            # Remove the panel again, so that the next one starts from the same return.
            checker.filled_drafts.append(dict(group=checker.group, panel=title, draft=checker.draft()))
            try:
                removes = checker.browser.run("(root) => document.querySelectorAll(root + ' [data-doclist-remove]').length", '#' + new[0])
                if removes:
                    checker.browser.click('#%s [data-doclist-remove]' % new[0])
                    if checker.browser.run("(root) => document.querySelectorAll(root + ' [data-doclist-remove]').length", '#' + new[0]) != max(1, removes - 1) and removes > 1:
                        checker.fault('row cannot be removed')
                checker.browser.click('#%s [data-remove-state-panel]' % new[0])
            except RuntimeError as problem:
                checker.fault('panel cannot be removed', detail=problem)
            left = changed_paths(empty_draft, checker.draft())
            if left:
                checker.fault('left in the draft after removing the panel', detail=left)
                checker.load(sample_return(year, code))
            checker.note_problems()


def check_federal(checker, year=2025, only=None):
    from_catalog = None
    checker.group, checker.panel = 'federal %d' % year, ''
    checker.load(sample_return(year, 'CA'))
    for section in SECTIONS:
        names = checker.browser.run('''(section) => Array.from(document.querySelectorAll('[data-panel-dropdown="' + section + '"] .add-panel-option-name')).map(n => n.textContent)''', section)
        for title in names:
            if only and only != section and only not in title:
                continue
            checker.panel = title
            draft = sample_return(year, 'CA')
            draft['otherIncome']['scheduleCBusinesses'] = [{'id': 1, 'name': 'Sample Shop', 'owner': 'taxpayer', 'otherReceipts': 30000}]
            draft['otherIncome']['scheduleFFarms'] = [{'id': 1, 'cropOrActivity': 'Sample Farm', 'expenses': {}}]
            draft['otherIncome']['depreciableAssets'] = [{'id': 1, 'description': 'Sample Van', 'recoveryPeriod': '5', 'cost': 9000, 'datePlacedInService': '%d-02-01' % year, 'usedIn': 'business:1'}]
            draft['otherIncome']['sources'] = [{'id': 7, 'type': '1099-R', 'payer': 'Sample Pension', 'amount': 20000, 'distributionCode': '7'}]
            draft['otherIncome']['rentalProperties'] = [{'id': 1, 'propertyType': '1', 'address': '1 Sample Street', 'rents': 9000}]
            checker.load(draft, {})
            known = checker.browser.run("Array.from(document.querySelectorAll('.input-panel')).map(e => e.id)")
            already = checker.browser.run("(title) => Array.from(document.querySelectorAll('.input-panel')).filter(e => e.querySelector('.panel-title')?.textContent === title).map(e => e.id)", title)
            start = checker.draft()
            try:
                if not already:
                    checker.add_panel('data-panel-dropdown="%s"' % section, title)
            except RuntimeError as problem:
                checker.fault('panel cannot be added', detail=problem)
                continue
            new = already or [i for i in checker.browser.run("Array.from(document.querySelectorAll('.input-panel')).map(e => e.id)") if i not in known]
            if len(new) != 1:
                checker.fault('panel does not appear', detail=new)
                continue
            root = '#' + new[0]
            checker.browser.run("(root) => document.querySelectorAll(root + ' details:not([open]) > summary').forEach(x => x.click())", root)
            # First the typed amounts, before any row hides them; then a row in every list.
            done = set()
            checker.fill_everything_in(root, done)
            typed_first = [c['selector'] for c in checker.browser.run('(root) => screenCheck.controls(root)', root)]
            checker.click_all_add_buttons(root)
            still = {c['selector'] for c in checker.browser.run('(root) => screenCheck.controls(root)', root)}
            hidden = [s for s in typed_first if s not in still]
            if hidden:
                checker.notes.append(dict(group=checker.group, panel=title, hiddenByRows=hidden))
            checker.fill_everything_in(root, done)
            checker.note_problems()
            checker.check_reload(root)
            checker.check_contrast(root)
            checker.check_phone_layout(root)
            checker.filled_drafts.append(dict(group=checker.group, panel=title, draft=checker.draft()))
            try:
                lists = checker.browser.run("(root) => Array.from(new Set(Array.from(document.querySelectorAll(root + ' [data-doclist-remove]')).map(b => b.dataset.doclistRemove)))", root)
                for name in reversed(lists):  # a later list can depend on the rows of an earlier one
                    count = lambda: checker.browser.run("(n) => document.querySelectorAll('[data-doclist-remove=\"' + n + '\"]').length", name)
                    was = count()
                    checker.browser.click('%s [data-doclist-remove="%s"]' % (root, name))
                    if count() != was - 1:
                        checker.fault('row cannot be removed', name)
                checker.browser.click(root + ' .btn-close-panel')
                if checker.browser.run('(root) => !!document.querySelector(root)', root):
                    checker.fault('panel stays after removing it')
            except RuntimeError as problem:
                checker.fault('panel cannot be removed', detail=problem)
            # Last year's return belongs to two panels (clean vehicles and estimated tax), so it stays when one is removed.
            left = {k: v for k, v in changed_paths(start, checker.draft()).items() if v not in (None, 0, '', False) and not k.startswith('priorYearReturn.')}
            if left:
                checker.fault('left in the draft after removing the panel', detail=left)
            checker.note_problems()


def check_basic(checker):
    """The page in each year on a desktop and a phone, then the W-2, the household and the residency panels."""
    browser = checker.browser
    for year in (2024, 2025, 2026):
        for size, width, height in (('desktop', 1280, 900), ('phone', 390, 844)):
            checker.group, checker.panel = 'page %d' % year, size
            browser.set_window(width, height, size == 'phone')
            checker.load(sample_return(year, 'CA'))
            checker.check_layout('body')
            if size == 'desktop':
                checker.check_contrast('body')
            checker.note_problems()
    browser.set_window(1280, 900)
    for year in (2024, 2025, 2026):
        checker.group = 'basic %d' % year
        for panel, root in (('W-2', '#w2-list-container'), ('You and your household', '#panel-household')):
            checker.panel = panel
            checker.load(sample_return(year, 'CA'))
            if root == '#panel-household':
                browser.click('#btn-add-dependent')
            else:
                browser.click('[data-box14-add]')
                browser.click('[data-box14-field="label"]')
                browser.type_text('CA SDI')
                browser.press('Tab')
                kinds = [item.get('kind') for item in checker.draft()['w2s'][0]['box14Items']]
                if kinds != ['state_benefit_fund']:
                    checker.fault('a known box 14 label is not marked', '[data-box14-field="kind"]', kinds)
            checker.fill_everything_in(root)
            checker.check_reload(root)
            checker.note_problems()
        checker.panel = 'Moved During the Year?'
        checker.load(sample_return(year, 'OH'))
        browser.click('#btn-add-residency-period')
        browser.click('#btn-add-residency-period')
        checker.fill_everything_in('#panel-residency')
        checker.check_reload('#panel-residency')
        checker.note_problems()
        checker.panel = 'Income list without a move'
        draft = sample_return(year, 'OH')
        draft['otherIncome']['netOperatingLosses'] = [{'id': 1, 'lossYear': 2022, 'amount': 5000}]
        draft['otherIncome']['otherIncomeItems'] = [{'id': 1, 'line': '8i', 'amount': 700}, {'id': 2, 'line': '8z', 'amount': 800}, {'id': 3, 'line': '8b', 'amount': 900}]
        checker.load(draft)
        items = browser.run("Array.from(document.querySelectorAll('[data-asg-item]')).map(e => e.dataset.asgItem)")
        checker.notes.append(dict(group=checker.group, panel=checker.panel, items=items))
        if len(items) < 4:
            checker.fault('an income item is not listed', detail=items)
        checker.fill_everything_in('#residency-assignments')
        checker.check_reload('#residency-assignments')
        checker.note_problems()


def check_localities(checker, year=2025):
    """Where the filer lived: the list or search box of each state with local taxes, on the state and on a residency period."""
    browser = checker.browser
    checker.group = 'localities %d' % year

    def answer(selector, saved_path, choice):
        """Picks a choice as [code, name], by keyboard text for a search box. Returns whether it was saved."""
        shown = browser.run('(s) => { const e = document.querySelector(s); return e && screenCheck.isShown(e) ? e.tagName : null; }', selector)
        if shown is None:
            checker.fault('not shown', selector)
            return
        control = [c for c in browser.run('() => screenCheck.controls("body")', None) if c['selector'] == selector]
        checker.fields.append(dict(group=checker.group, panel=checker.panel, field=selector, type=shown, name=control[0]['name'] if control else '', saved={}))
        if control and not control[0]['name']:
            checker.fault('no accessible name', selector)
        if shown == 'SELECT':
            browser.run('(s, v) => screenCheck.chooseOption(s, v)', selector, choice[0])
        else:
            browser.click(selector)
            browser.press('a', ctrl=True)
            browser.type_text(choice[1])
            browser.press('Tab')
        browser.run('new Promise(done => setTimeout(done, 100))')
        saved = flatten(checker.draft()).get(saved_path)
        if saved != choice[0]:
            checker.fault('saved another value', selector, 'chose %s, saved %s' % (choice, saved))
        value = browser.run('(s) => document.querySelector(s).value', selector)
        checker.reload()
        browser.run('new Promise(done => setTimeout(done, 300))')
        again = browser.run('(s) => document.querySelector(s).value', selector)
        if again != value or not again:
            checker.fault('different after reload', selector, '%s became %s' % (value, again))

    checker.load(sample_return(year, 'TX'))
    lists = browser.run("""async (codes) => { const local = await import('/dist/local-rules/index.js'); const tables = await import('/dist/local-rules/tables.js'); await tables.loadAllLocalTables();
        const few = list => [0, Math.floor(list.length / 2), list.length - 1].map(i => [list[i].code, list[i].name]);
        const out = {}; codes.forEach(c => { const l = local.localitiesOf(c), d = local.schoolDistrictsOf(c); if (l.length || d) out[c] = { localities: l.length ? few(l) : [], districts: d ? few(d.list) : [], count: l.length }; }); return out; }""", STATE_CODES)
    for code, found in lists.items():
        checker.panel = 'Primary State %s (%d localities)' % (code, found['count'])
        checker.load(sample_return(year, code))
        box = '#input-resident-locality' if found['count'] > 100 else '#select-resident-locality'
        for choice in found['localities']:
            answer(box, 'residentLocality', choice)
        for choice in found['districts']:
            answer('#input-resident-school-district', 'residentSchoolDistrict', choice)
        checker.panel = 'Moved During the Year? %s' % code
        checker.load(sample_return(year, code))
        browser.click('#btn-add-residency-period')
        for choice in found['localities'][1:]:
            answer('[data-res-id="1"] [data-res-field="locality"]', 'residencyPeriods[0].locality', choice)
        for choice in found['districts'][1:]:
            answer('[data-res-id="1"] [data-res-field="schoolDistrict"]', 'residencyPeriods[0].schoolDistrict', choice)
        checker.note_problems()


def main():
    sys.stdout.reconfigure(errors='replace')
    arguments = sys.argv[1:]
    out = os.path.join(tempfile.gettempdir(), 'screen-check.json')
    if '--out' in arguments:
        at = arguments.index('--out')
        out = arguments[at + 1]
        del arguments[at:at + 2]
    groups = arguments or ['basic', 'localities', 'federal'] + ['state:' + code for code in STATE_CODES]
    address = start_file_server()
    with HeadlessBrowser() as browser:
        checker = ScreenChecker(browser, address)
        checker.filled_drafts, checker.notes = [], []
        for group in groups:
            name, _, detail = group.partition(':')
            if name == 'state':
                check_state(checker, detail)
            elif name == 'localities':
                check_localities(checker)
            elif name == 'basic':
                check_basic(checker)
            elif name == 'federal':
                only, _, year = detail.partition('@')
                check_federal(checker, int(year or 2025), only)
            print('%s: %d fields so far, %d faults so far' % (group, len(checker.fields), len(checker.faults)), flush=True)
            with open(out, 'w', encoding='utf-8') as file:
                json.dump(dict(faults=checker.faults, fields=checker.fields, notes=checker.notes, drafts=checker.filled_drafts), file, indent=1)
    for fault in checker.faults:
        print('%(group)s | %(panel)s | %(kind)s | %(field)s | %(detail)s' % fault)
    print('%d fields in %d panels, %d faults. Details: %s' % (len(checker.fields), len({(f['group'], f['panel']) for f in checker.fields}), len(checker.faults), out))
    sys.exit(1 if checker.faults else 0)


if __name__ == '__main__':
    main()
