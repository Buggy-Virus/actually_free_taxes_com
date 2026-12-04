const flat = (rate) => ({ kind: 'flat', rate });
const frederick = {
    kind: 'level',
    single: [{ upTo: 25000, rate: 0.0225 }, { upTo: 50000, rate: 0.0275 }, { upTo: 150000, rate: 0.0296 }, { upTo: Infinity, rate: 0.032 }],
    joint: [{ upTo: 25000, rate: 0.0225 }, { upTo: 100000, rate: 0.0275 }, { upTo: 250000, rate: 0.0296 }, { upTo: Infinity, rate: 0.032 }],
};
const anneArundel = (middle) => ({
    kind: 'graduated',
    single: [{ over: 0, rate: 0.027 }, { over: 50000, rate: middle }, { over: 400000, rate: 0.032 }],
    joint: [{ over: 0, rate: 0.027 }, { over: 75000, rate: middle }, { over: 480000, rate: 0.032 }],
    eicRate: 0.027,
});
const Y2025 = {
    BALTIMORE_CITY: flat(0.032), ALLEGANY: flat(0.0303), ANNE_ARUNDEL: anneArundel(0.0294), BALTIMORE_COUNTY: flat(0.032),
    CALVERT: flat(0.032), CAROLINE: flat(0.032), CARROLL: flat(0.0303), CECIL: flat(0.0274), CHARLES: flat(0.0303),
    DORCHESTER: flat(0.033), FREDERICK: frederick, GARRETT: flat(0.0265), HARFORD: flat(0.0306), HOWARD: flat(0.032),
    KENT: flat(0.032), MONTGOMERY: flat(0.032), PRINCE_GEORGES: flat(0.032), QUEEN_ANNES: flat(0.032), ST_MARYS: flat(0.032),
    SOMERSET: flat(0.032), TALBOT: flat(0.024), WASHINGTON: flat(0.0295), WICOMICO: flat(0.032), WORCESTER: flat(0.0225),
};
export const TABLE = {
    id: 'md-county-rates',
    title: 'Maryland county and Baltimore City income tax rates',
    sources: [
        'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2024/Resident-Booklet.pdf',
        'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf',
        'https://www.marylandcomptroller.gov/content/dam/mdcomp/md/state-payroll/memos/2026/2026-maryland-state-and-local-withholding-information.pdf',
        'https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf',
    ],
    retrieved: '2026-12-04',
    data: {
        years: {
            // 2024 chart: Calvert .0300, Cecil .0275, Dorchester .0320, St. Mary's .0300; Anne Arundel middle rate 2.81%.
            2024: { ...Y2025, CALVERT: flat(0.03), CECIL: flat(0.0275), DORCHESTER: flat(0.032), ST_MARYS: flat(0.03), ANNE_ARUNDEL: anneArundel(0.0281) },
            2025: Y2025,
            // 2026 (withholding memo Attachment 1): Allegany 3.20 and Kent 3.30; the rest as 2025.
            2026: { ...Y2025, ALLEGANY: flat(0.032), KENT: flat(0.033) },
        },
    },
};
