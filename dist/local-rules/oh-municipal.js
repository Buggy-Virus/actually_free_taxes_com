/**
 * Ohio municipal income tax (regime OH.municipal): not figured yet (WP-L2 left it for later). Registered as a passthrough
 * (src/local-rules/passthrough.ts) so that, now that Ohio has a local module (the SD 100, src/local-rules/oh-school-
 * district.ts) and its state return no longer copies W-2 box 19, the municipal withholding is shown as before: Ohio W-2
 * box 19 amounts whose box 20 does not name a school district are copied as the municipal tax and its payment (net
 * zero), with a note. What is missing (rates of about 600 municipalities and JEDDs, the resident credit, qualifying
 * wages, RITA / CCA / city returns) is in coverage/local/OH.json.
 */
import { passthroughModule } from './passthrough.js';
import { isSchoolDistrictDoc } from './oh-school-district.js';
export const OH_MUNICIPAL = passthroughModule({
    regime: 'OH.municipal',
    id: 'OH-municipal',
    state: 'OH',
    name: 'Ohio municipal income tax',
    form: 'Municipal income tax return (RITA, CCA or the city)',
    years: [2024, 2025, 2026],
    claims: d => !isSchoolDistrictDoc(d),
    why: 'the municipal rates, the credit for tax paid to the work city and the municipal returns (RITA, CCA or the city) are not in the app.',
});
