/**
 * Pennsylvania local taxes not figured yet (WP-L2), registered as passthroughs (src/local-rules/passthrough.ts) beside
 * the Act 32 earned income tax (src/local-rules/pa-act32-eit.ts) and the Philadelphia taxes (src/local-rules/
 * pa-philadelphia.ts): now that Pennsylvania has local modules, its state return no longer copies W-2 box 19, so the
 * box 19 amounts these taxes claim (by the box 20 name) are copied as their tax and payment, as before, with a note.
 * - PA.lst: box 20 naming the local services tax ("LST", "LOCAL SERVICES", "EMST", "OPT"). The $52 cap, the
 *   low-income exemption and refunds are not figured.
 */
import { passthroughModule } from './passthrough.js';
import { isLstDoc } from './pa-act32-eit.js';
export const PA_LST = passthroughModule({
    regime: 'PA.lst',
    id: 'PA-lst',
    state: 'PA',
    name: 'Pennsylvania local services tax',
    form: 'Local services tax (employer withholding; exemption and refund applications)',
    years: [2024, 2025, 2026],
    claims: isLstDoc,
    why: 'the $52 yearly limit across employers, the low-income exemption and refunds are not in the app.',
});
