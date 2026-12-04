/** Lists longer than this are a searchable input instead of a select. */
export const SELECT_LIMIT = 100;
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The id of the shared datalist of a state's list ('loc' localities, 'sd' school districts). */
export function datalistId(state, kind) {
    return `dl-${kind}-${state.toUpperCase()}`;
}
/** Create or refresh the shared datalist (only when the list changed, e.g. once its rate table has loaded). */
export function ensureDatalist(id, list) {
    let dl = document.getElementById(id);
    if (!dl) {
        dl = document.createElement('datalist');
        dl.id = id;
        document.body.appendChild(dl);
    }
    if (dl.dataset.count === String(list.length))
        return;
    dl.innerHTML = list.map(l => `<option value="${esc(`${l.name} (${l.code})`)}"></option>`).join('');
    dl.dataset.count = String(list.length);
}
/** What a searchable input shows for a stored code ("Name (code)", or the stored text when it is not in the list). */
export function displayOf(code, list) {
    if (!code)
        return '';
    const l = list.find(x => x.code === code);
    return l ? `${l.name} (${l.code})` : code;
}
/** The value to store for typed text: the code of "Name (code)" or of a name in the list, else the text as typed. */
export function codeOf(text, list) {
    const raw = text.trim();
    if (!raw)
        return undefined;
    const inParens = /\(([^()]+)\)\s*$/.exec(raw);
    if (inParens) {
        const c = inParens[1].trim().toUpperCase();
        if (list.some(l => l.code === c))
            return c;
    }
    const t = norm(raw);
    const hit = list.find(l => [l.code, l.name, ...(l.aliases || [])].some(a => norm(a) === t));
    return hit ? hit.code : raw.toUpperCase();
}
/** A searchable input for a long list (the datalist is created on the page). */
export function searchableInput(attrs, listId, list, current, placeholder) {
    ensureDatalist(listId, list);
    return `<input type="text" class="w2-input" list="${listId}" ${attrs} value="${esc(displayOf(current, list))}" placeholder="${esc(placeholder)}" style="text-align: left;">`;
}
