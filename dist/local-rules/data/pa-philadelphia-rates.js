export const TABLE = {
    id: 'pa-philadelphia-rates',
    title: 'Philadelphia Wage, Earnings, Net Profits and School Income Tax rates (Department of Revenue tax rate history)',
    sources: [
        'https://www.phila.gov/documents/tax-rate-schedule/',
        'https://www.phila.gov/services/payments-assistance-taxes/income-taxes/earnings-tax-employees/',
        'https://www.phila.gov/services/payments-assistance-taxes/business-taxes/net-profits-tax/',
        'https://www.phila.gov/services/payments-assistance-taxes/income-taxes/school-income-tax/',
    ],
    retrieved: '2026-12-04',
    data: {
        wageTaxPeriods: [
            { effective: '2023-07-01', resident: 0.0375, nonresident: 0.0344 },
            { effective: '2025-07-01', resident: 0.0374, nonresident: 0.0343 },
            { effective: '2026-07-01', resident: 0.03735, nonresident: 0.03425 },
        ],
        netProfitsTaxByYear: {
            2024: { resident: 0.0375, nonresident: 0.0344 },
            2025: { resident: 0.0374, nonresident: 0.0343 },
            2026: { resident: 0.03735, nonresident: 0.03425 },
        },
        schoolIncomeTaxByYear: { 2024: 0.0375, 2025: 0.0374, 2026: 0.03735 },
        incomeBasedRate: 0.015,
    },
};
