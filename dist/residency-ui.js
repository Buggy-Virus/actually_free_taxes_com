import { canItemMixIncomeAndLoss, incomeItems, incomeItemSourceMayDiffer, sentenceOnAssignedAmounts } from './state-rules/residency.js';
import { localitiesOf, schoolDistrictsOf } from './local-rules/index.js';
import { codeOf, datalistId, displayOf, searchableInput, SELECT_LIMIT } from './locality-input.js';
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const byId = (id) => document.getElementById(id);
/** The state options, copied from the primary-state select so the two lists never differ. */
function stateOptions(current) {
    const sel = byId('select-resident-state');
    const list = sel ? Array.from(sel.options).map(o => [o.value, o.text]) : [];
    return `<option value="">State…</option>` + list.map(([v, t]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${esc(t)}</option>`).join('');
}
/**
 * WP-L1: the period's locality. For a state with local taxes the app figures, a select of its localities (plus
 * "somewhere else"); otherwise free text, kept for the local packages still to come.
 */
function localityField(p) {
    const localities = p.state ? localitiesOf(p.state) : [];
    if (!localities.length) {
        return `<label title="City, county or school district you lived in. Kept for local taxes the app does not figure yet.">Locality <input type="text" class="w2-input" data-res-field="locality" value="${esc(p.locality)}" placeholder="e.g. Philadelphia" style="text-align: left;"></label>`;
    }
    if (localities.length > SELECT_LIMIT) {
        return `<label title="Where you lived during this period: it decides the local tax. Type the name or code.">Locality ${searchableInput('data-res-field="locality"', datalistId(p.state, 'loc'), localities, p.locality, 'Name or code')}</label>`;
    }
    const cur = (p.locality || '').toUpperCase();
    const opts = [['', 'Choose…']].concat(localities.map(l => [l.code, l.name]), [['OTHER', 'Somewhere else in the state']]);
    return `<label title="City or county you lived in during this period: it decides the local tax (NYC, Yonkers, Maryland county).">Locality <select class="w2-input" data-res-field="locality">${opts.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}
/** WP-L2: the period's school district, for states whose local modules ask for it (Ohio's SD 100). */
function schoolDistrictField(p) {
    const sd = p.state ? schoolDistrictsOf(p.state) : null;
    if (!sd)
        return '';
    return `<label title="${esc(sd.label)}: it decides the school district income tax for this period.">School district ${searchableInput('data-res-field="schoolDistrict"', datalistId(p.state, 'sd'), sd.list, p.schoolDistrict, 'Name or number')}</label>`;
}
function periodRow(p, n) {
    return `
    <div class="dependent-row" data-res-id="${p.id}">
      <div class="dependent-row-head">
        <strong>Period ${n}</strong>
        <button type="button" class="btn btn-sm" data-res-remove="${p.id}" title="Remove this period">✕</button>
      </div>
      <div class="dependent-row-fields">
        <label>State of residence <select class="w2-input" data-res-field="state">${stateOptions(p.state)}</select></label>
        ${localityField(p)}
        ${schoolDistrictField(p)}
        <label>From <input type="date" class="w2-input" data-res-field="from" value="${esc(p.from)}"></label>
        <label>To <input type="date" class="w2-input" data-res-field="to" value="${esc(p.to)}"></label>
      </div>
    </div>`;
}
/** Draw the periods from state (after load, add or remove, and once a state's list of localities has loaded). */
export function renderResidencyPeriods(state) {
    const box = byId('residency-periods-list');
    if (!box)
        return;
    const list = state.residencyPeriods || [];
    const focused = document.activeElement;
    const focusedRow = focused && box.contains(focused) ? focused.closest('[data-res-id]') : null;
    box.innerHTML = list.map((p, i) => periodRow(p, i + 1)).join('');
    if (focused && focusedRow && focused.dataset.resField) {
        const twin = box.querySelector(`[data-res-id="${focusedRow.dataset.resId}"] [data-res-field="${focused.dataset.resField}"]`);
        if (twin) {
            if (twin.type === 'text' && focused.type === 'text')
                twin.value = focused.value;
            twin.focus();
        }
    }
    lastAssignmentKey = '';
}
/** Keep residentState on the state lived in at the end of the year, so the rest of the app (IRS address, labels) agrees. */
function syncResidentState(state) {
    const valid = (state.residencyPeriods || []).filter(p => p.state && p.to);
    if (!valid.length)
        return;
    const last = valid.reduce((m, p) => (p.to >= m.to ? p : m), valid[0]);
    state.residentState = last.state;
    const sel = byId('select-resident-state');
    if (sel)
        sel.value = last.state;
}
let lastAssignmentKey = '';
const wholeDollarsShown = (amountInDollars) => `$${Math.round(Math.abs(amountInDollars)).toLocaleString('en-US')}`;
/**
 * The boxes for one item's amount in one period. The amount is always typed as a positive number: whether it lowers
 * income is said in words, and chosen in a list only where one part of the item can be income and another a loss.
 */
function assignedAmountFields(incomeItemAssigned, periodOfResidence, labelOfPeriod, amountOfRow, textInEmptyBox) {
    const isPartOfLoss = (amountOfRow || incomeItemAssigned.amount) < 0;
    const amountShownInBox = amountOfRow === undefined ? '' : String(Math.abs(amountOfRow));
    const wordsForAmount = !canItemMixIncomeAndLoss(incomeItemAssigned) && incomeItemAssigned.amount < 0 ? `${labelOfPeriod}: part of the loss ($)` : `${labelOfPeriod} ($)`;
    const incomeOrLossChoice = !canItemMixIncomeAndLoss(incomeItemAssigned) ? '' : `
            <label>${esc(labelOfPeriod)}: income or loss <select class="w2-input" data-asg-field="incomeOrLoss" data-asg-period="${periodOfResidence.id}"><option value="income" ${isPartOfLoss ? '' : 'selected'}>Income</option><option value="loss" ${isPartOfLoss ? 'selected' : ''}>Loss</option></select></label>`;
    return `<label title="Type a positive number, for a loss too.">${esc(wordsForAmount)} <input type="number" step="any" min="0" class="w2-input" data-asg-field="amount" data-asg-period="${periodOfResidence.id}" value="${esc(amountShownInBox)}" placeholder="${textInEmptyBox}"></label>${incomeOrLossChoice}`;
}
/** The income items with how each is assigned now, as a table (shown when there are two or more periods). */
export function renderIncomeAssignments(state, summary) {
    const box = byId('residency-assignments');
    if (!box)
        return;
    const periods = (state.residencyPeriods || []).filter(p => p.state);
    // Without a move only the items a nonresident return may need a source state for are listed: the net operating loss
    // and other Schedule 1 income such as prizes, a hobby or stock options.
    const items = incomeItems(state, summary).filter(i => (i.amount || i.lumpSumOnForm4972) && (periods.length >= 2 || incomeItemSourceMayDiffer(i.ref)));
    const rows = state.incomeAssignments || [];
    const modeOf = (ref) => {
        const mine = rows.filter(r => r.item === ref);
        // A row with only a source state leaves the split at its default.
        if (mine.every(r => r.periodId === undefined && r.amount === undefined))
            return 'default';
        return mine.length === 1 && mine[0].amount === undefined ? `p:${mine[0].periodId}` : 'split';
    };
    // Redraw only when the items, periods or kinds of split change. An amount or a state typed here is on the screen
    // already, and redrawing would take the field the filer moves to next from under them.
    const key = JSON.stringify([items.map(i => [i.ref, i.label, Math.round(i.amount), modeOf(i.ref)]), periods]);
    const showSentencesOnAmounts = () => box.querySelectorAll('[data-asg-sentence]').forEach(boxOfSentence => {
        const itemOfBox = items.find(incomeItemListed => incomeItemListed.ref === boxOfSentence.dataset.asgSentence);
        const sentenceToCheck = (itemOfBox && sentenceOnAssignedAmounts(itemOfBox, rows)) || '';
        if (boxOfSentence.textContent !== sentenceToCheck)
            boxOfSentence.textContent = sentenceToCheck;
        boxOfSentence.hidden = !sentenceToCheck;
    });
    if (key === lastAssignmentKey) {
        showSentencesOnAmounts();
        return;
    }
    lastAssignmentKey = key;
    if (!items.length) {
        box.innerHTML = '';
        return;
    }
    const focused = document.activeElement;
    const focusedRow = focused && box.contains(focused) ? focused.closest('[data-asg-item]') : null;
    const pLabel = (p, i) => `Period ${i + 1}: ${p.state}${p.from ? ` from ${p.from}` : ''}`;
    box.innerHTML = `
    <div class="panel-short-desc" style="margin-top: 8px;">${periods.length ? 'Where was each item received? Unassigned items are split by default: W-2 wages by the state lines on the W-2, everything else by days lived in each state.' : 'Enter a state for an item that came from another state than your own.'}</div>
    ${items.map(it => {
        const mine = rows.filter(r => r.item === it.ref);
        const mode = modeOf(it.ref);
        const src = mine.find(r => r.state)?.state || '';
        const amountAssignedToPeriod = (idOfPeriod) => mine.find(x => String(x.periodId) === String(idOfPeriod))?.amount;
        const amountOfItemShown = it.lumpSumOnForm4972 ? `${wholeDollarsShown(it.lumpSumOnForm4972)}, on Form 4972` : `${it.amount < 0 ? 'a loss of ' : ''}${wholeDollarsShown(it.amount)}`;
        return `
      <div class="dependent-row" data-asg-item="${esc(it.ref)}">
        <div class="dependent-row-fields">
          <label style="grid-column: 1 / -1;">${esc(it.label)} <span class="muted">(${amountOfItemShown})</span>
            ${!periods.length ? '' : `<select class="w2-input" data-asg-field="mode">
              <option value="default" ${mode === 'default' ? 'selected' : ''}>Default split</option>
              ${periods.map((p, i) => `<option value="p:${p.id}" ${mode === `p:${p.id}` ? 'selected' : ''}>All while living in ${esc(pLabel(p, i))}</option>`).join('')}
              <option value="split" ${mode === 'split' ? 'selected' : ''}>Split by amount</option>
            </select>`}</label>
          ${mode === 'split' ? periods.map((p, i) => assignedAmountFields(it, p, pLabel(p, i), amountAssignedToPeriod(p.id), i === periods.length - 1 ? 'the rest' : '0')).join('') : ''}
          <label title="Only when the income came from another state than the one you lived in (wages for work done there, rent from property there). Used for nonresident returns.">Sourced to state <input type="text" maxlength="2" class="w2-input" data-asg-field="state" value="${esc(src)}" placeholder="—" style="width: 4em;"></label>
        </div>
        <p class="dependent-notes" role="status" data-asg-sentence="${esc(it.ref)}" hidden></p>
      </div>`;
    }).join('')}`;
    showSentencesOnAmounts();
    if (focused && focusedRow) {
        const row = Array.from(box.querySelectorAll('[data-asg-item]')).find(r => r.dataset.asgItem === focusedRow.dataset.asgItem);
        const twin = row && Array.from(row.querySelectorAll('[data-asg-field]'))
            .find(el => el.dataset.asgField === focused.dataset.asgField && el.dataset.asgPeriod === focused.dataset.asgPeriod);
        if (twin)
            twin.focus();
    }
}
/** Wire the panel: add / remove / edit periods, and the assignment table. */
export function bindResidencyPanel(getState, onChange) {
    const addBtn = byId('btn-add-residency-period');
    if (addBtn)
        addBtn.addEventListener('click', () => {
            const s = getState();
            const list = s.residencyPeriods || [];
            const id = list.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
            const y = s.year;
            // A first period starts on January 1 in the current primary state; a later one starts the day after the last ends.
            const prev = list[list.length - 1];
            let from = `${y}-01-01`;
            if (prev && /^\d{4}-\d{2}-\d{2}$/.test(prev.to)) {
                const d = new Date(prev.to + 'T00:00:00Z');
                d.setUTCDate(d.getUTCDate() + 1);
                from = d.toISOString().slice(0, 10);
            }
            list.push({ id, state: list.length ? '' : (s.residentState || ''), from, to: `${y}-12-31` });
            s.residencyPeriods = list;
            renderResidencyPeriods(s);
            onChange();
        });
    const box = byId('residency-periods-list');
    if (box) {
        box.addEventListener('click', e => {
            const btn = e.target.closest('[data-res-remove]');
            if (!btn)
                return;
            const s = getState();
            s.residencyPeriods = (s.residencyPeriods || []).filter(p => String(p.id) !== btn.dataset.resRemove);
            s.incomeAssignments = (s.incomeAssignments || []).filter(a => a.periodId === undefined || String(a.periodId) !== btn.dataset.resRemove);
            if (!s.residencyPeriods.length)
                delete s.residencyPeriods;
            if (!s.incomeAssignments.length)
                delete s.incomeAssignments;
            renderResidencyPeriods(s);
            onChange();
        });
        box.addEventListener('change', e => {
            const el = e.target;
            const field = el.dataset ? el.dataset.resField : undefined;
            const row = el.closest('[data-res-id]');
            if (!field || !row)
                return;
            const s = getState();
            const p = (s.residencyPeriods || []).find(x => String(x.id) === row.dataset.resId);
            if (!p)
                return;
            const rec = p;
            if ((field === 'locality' || field === 'schoolDistrict') && el.getAttribute('list')) {
                // WP-L2: a searchable input stores the code of "Name (code)" or of a name in the list.
                const choices = field === 'locality' ? localitiesOf(p.state) : (schoolDistrictsOf(p.state)?.list || []);
                rec[field] = codeOf(el.value, choices);
                el.value = displayOf(rec[field], choices);
            }
            else {
                rec[field] = field === 'state' ? el.value.toUpperCase() : (el.value || (field === 'locality' || field === 'schoolDistrict' ? undefined : ''));
            }
            // A locality belongs to its state: a new state starts unanswered, with that state's localities offered.
            if (field === 'state') {
                delete p.locality;
                delete p.schoolDistrict;
                renderResidencyPeriods(s);
            }
            syncResidentState(s);
            onChange();
        });
    }
    const asg = byId('residency-assignments');
    if (asg)
        asg.addEventListener('change', e => {
            const el = e.target;
            const field = el.dataset ? el.dataset.asgField : undefined;
            const row = el.closest('[data-asg-item]');
            if (!field || !row)
                return;
            const s = getState();
            const ref = row.dataset.asgItem || '';
            const all = s.incomeAssignments || [];
            let mine = all.filter(a => a.item === ref);
            const others = all.filter(a => a.item !== ref);
            const nextId = () => all.concat(mine).reduce((m, a) => Math.max(m, Number(a.id) || 0), 0) + 1;
            const src = mine.find(a => a.state)?.state;
            if (field === 'mode') {
                if (el.value === 'default')
                    mine = src ? [{ id: nextId(), item: ref, state: src }] : [];
                else if (el.value === 'split')
                    mine = (s.residencyPeriods || []).map((p, i) => ({ id: nextId() + i, item: ref, periodId: p.id, ...(src ? { state: src } : {}) }));
                else
                    mine = [{ id: nextId(), item: ref, periodId: Number(el.value.slice(2)), ...(src ? { state: src } : {}) }];
            }
            else if (field === 'amount' || field === 'incomeOrLoss') {
                // The box holds a positive number; the list beside it, where there is one, says that it is a loss.
                const fieldOfPeriod = (nameOfField) => row.querySelector(`[data-asg-field="${nameOfField}"][data-asg-period="${el.dataset.asgPeriod}"]`);
                const boxOfAmount = fieldOfPeriod('amount');
                const incomeOrLossList = fieldOfPeriod('incomeOrLoss');
                if (!boxOfAmount)
                    return;
                const amountTypedInBox = Number(boxOfAmount.value) || 0;
                if (amountTypedInBox < 0) {
                    boxOfAmount.value = String(-amountTypedInBox);
                    if (incomeOrLossList && field === 'amount')
                        incomeOrLossList.value = 'loss';
                }
                const signOfAmount = incomeOrLossList?.value === 'loss' ? -1 : 1;
                const amountOfRow = boxOfAmount.value === '' ? undefined : Math.abs(amountTypedInBox) * signOfAmount;
                const pid = Number(el.dataset.asgPeriod);
                const r = mine.find(a => a.periodId === pid);
                if (r)
                    r.amount = amountOfRow;
                else
                    mine.push({ id: nextId(), item: ref, periodId: pid, amount: amountOfRow, ...(src ? { state: src } : {}) });
            }
            else if (field === 'state') {
                const v = el.value.toUpperCase().trim() || undefined;
                el.value = v || '';
                if (!mine.length && v)
                    mine = [{ id: nextId(), item: ref, state: v }];
                mine.forEach(a => { a.state = v; });
                mine = mine.filter(a => a.periodId !== undefined || a.state || a.amount !== undefined);
            }
            const next = others.concat(mine);
            if (next.length)
                s.incomeAssignments = next;
            else
                delete s.incomeAssignments;
            onChange();
        });
}
