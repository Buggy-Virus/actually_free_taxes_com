/**
 * Actually Free Taxes - Panel Catalog Definitions
 * Defines all Federal input panels across Other Income, Adjustments, Credits, and Itemized Deductions.
 */
export const PANEL_CATALOG = [
    // ===================== OTHER INCOME =====================
    {
        key: '1099-int',
        section: 'other-income',
        title: 'Taxable Interest',
        officialTitle: 'Form 1099-INT • Box 1',
        shortExplanation: 'Bank savings, CD, and money market interest reported on Form 1099-INT.',
        ratingKey: 'other-interest',
        size: 'sm',
        defaultOpen: true,
        inputIds: ['input-other-interest']
    },
    {
        key: '1099-int-form',
        section: 'other-income',
        title: 'Interest (Form 1099-INT)',
        officialTitle: 'Form 1099-INT • Boxes 1-13 (Schedule B Part I)',
        shortExplanation: 'One panel per Form 1099-INT: taxable, Treasury and tax-exempt interest, early withdrawal penalty, foreign tax and bond premium.',
        ratingKey: 'other-interest',
        size: 'lg',
        sourceType: '1099-INT',
        inputIds: []
    },
    {
        key: '1099-div',
        section: 'other-income',
        title: 'Dividends & Distributions',
        officialTitle: 'Form 1099-DIV • Boxes 1a-13 (Schedule B Part II)',
        shortExplanation: 'Ordinary and qualified stock/ETF dividends from brokerage accounts.',
        ratingKey: 'income-1099-div',
        size: 'lg',
        sourceType: '1099-DIV',
        inputIds: []
    },
    {
        key: '1099-nec',
        section: 'other-income',
        title: 'Freelance / Self-Employment',
        officialTitle: 'Form 1099-NEC • Box 1 (Schedule C)',
        shortExplanation: 'Independent contractor, gig work, or consulting income (subject to SE tax).',
        ratingKey: 'income-1099-nec',
        size: 'lg',
        sourceType: '1099-NEC',
        inputIds: []
    },
    {
        key: 'schedule-c-expenses',
        section: 'other-income',
        title: 'Business Expenses',
        officialTitle: 'Schedule C • Parts I-III (income, cost of goods sold, expenses, home office)',
        shortExplanation: 'Deductible business costs that directly offset your 1099-NEC freelance income.',
        ratingKey: 'sched-c-expenses',
        size: 'full',
        inputIds: ['input-sched-c-expenses']
    },
    {
        key: 'capital-gains',
        section: 'other-income',
        title: 'Capital Gains & Losses',
        officialTitle: 'Schedule D / Form 8949 • 1099-B sales, carryovers (line 7)',
        shortExplanation: 'Net short-term and long-term investment gains or losses (losses capped at -$3,000/yr).',
        ratingKey: 'capital-gains',
        size: 'full',
        inputIds: ['input-capital-gains-st', 'input-capital-gains-lt', 'input-cap-collectibles', 'input-cap-1250']
    },
    {
        key: 'schedule-e-rental',
        section: 'other-income',
        title: 'Rental Real Estate',
        officialTitle: 'Schedule E • Part I / Form 4562',
        shortExplanation: 'Gross rental income, operating expenses, MACRS depreciation, and property state.',
        ratingKey: 'sched-e-rental',
        size: 'full',
        inputIds: ['input-sched-e-rents', 'input-sched-e-expenses', 'input-sched-e-depreciation', 'select-sched-e-state']
    },
    {
        key: 'schedule-f-farms',
        section: 'other-income',
        title: 'Farm by Line',
        officialTitle: 'Schedule F • Parts I and II (cash method), lines 1a-36',
        shortExplanation: 'Farm sales, program payments, crop insurance and expenses; the profit or loss is figured and replaces a farm amount typed as one figure.',
        ratingKey: 'income-1099-nec',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-461-business-loss-limit',
        section: 'other-income',
        title: 'Limit on Large Business Losses',
        officialTitle: 'Form 461 • Schedule 1 Line 8p',
        shortExplanation: 'Business losses over a yearly limit are added back to your income and carried to next year. The app figures this from your businesses, farms, rentals and K-1s; add here only what those do not show.',
        ratingKey: '1099-nec',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-172-net-operating-losses',
        section: 'other-income',
        title: 'Net Operating Losses',
        officialTitle: 'Form 172 • Schedule 1 Line 8a',
        shortExplanation: 'A business loss from an earlier year that was more than that year\'s income lowers this year\'s income. The app figures how much you can deduct and what is left for next year, and this year\'s own loss if you have one.',
        ratingKey: '1099-nec',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-4972-lump-sum',
        section: 'other-income',
        title: 'Lump-Sum Pension Payment',
        officialTitle: 'Form 4972 • Form 1040 Line 16',
        shortExplanation: 'If you received the whole balance of a pension or profit-sharing plan of someone born before January 2, 1936 (you, or a person who died), a separate 10-year formula can make the tax smaller. Try it with and without: the payment then leaves your other income.',
        ratingKey: 'income-1099-r',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-982-canceled-debt',
        section: 'other-income',
        title: 'Canceled Debt',
        officialTitle: 'Form 1099-C • Form 982 • Schedule 1 Line 8c',
        shortExplanation: 'A debt a lender forgives is usually income. It can be left out when you were bankrupt or owed more than you owned, and for some home, farm and business loans. The app figures how much, and what that takes from the losses, credits and basis you carry to later years.',
        ratingKey: '1099-nec',
        size: 'full',
        inputIds: []
    },
    {
        key: 'schedule-j-farm-income-averaging',
        section: 'other-income',
        title: 'Farm and Fishing Income Averaging',
        officialTitle: 'Schedule J • Form 1040 Line 16',
        shortExplanation: 'If you had a good year in farming or fishing after lower ones, you can figure part of the tax at the rates of the three years before. The app uses it only when it lowers your tax.',
        ratingKey: 'income-1099-nec',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-8815-savings-bonds',
        section: 'other-income',
        title: 'Savings Bonds Used for Education',
        officialTitle: 'Form 8815 • Schedule B Line 3',
        shortExplanation: 'Interest on series EE and I savings bonds cashed in a year you paid tuition can be left out of your income, up to an income limit.',
        ratingKey: '1099-int',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-4797-business-property-sales',
        section: 'other-income',
        title: 'Sales of Business Property',
        officialTitle: 'Form 4797 • Parts I-III (Schedule D line 11, Schedule 1 line 4)',
        shortExplanation: 'Equipment, vehicles, buildings, land and breeding livestock sold from a business, farm or rental: the gain, its recapture as ordinary income and the capital gain are figured.',
        ratingKey: 'sched-e-rental',
        size: 'full',
        inputIds: []
    },
    {
        key: 'form-4562-depreciation',
        section: 'other-income',
        title: 'Depreciation and Amortization',
        officialTitle: 'Form 4562 • Section 179, special allowance, MACRS, vehicles, amortization (Schedule C line 13, Schedule E line 18, Schedule F line 14)',
        shortExplanation: 'Business, farm, rental and job assets, and costs such as startup, goodwill and reforestation: this year\'s deduction is figured.',
        ratingKey: 'sched-e-rental',
        size: 'full',
        inputIds: []
    },
    {
        key: '1099-r',
        section: 'other-income',
        title: 'Retirement Distributions',
        officialTitle: 'Form 1099-R • Boxes 1, 2a, 2b, 5, 7 (lines 4a-5b)',
        shortExplanation: 'Taxable distributions from 401(k), IRA, pension, or annuity plans.',
        ratingKey: 'income-1099-r',
        size: 'lg',
        sourceType: '1099-R',
        inputIds: []
    },
    {
        key: 'ssa-1099',
        section: 'other-income',
        title: 'Social Security Benefits',
        officialTitle: 'Form SSA-1099 • Box 5',
        shortExplanation: 'Gross Social Security benefits (0% to 85% taxable based on provisional income).',
        ratingKey: 'income-ssa-1099',
        size: 'sm',
        sourceType: 'SSA-1099',
        inputIds: []
    },
    {
        key: 'ssa-lump-sum',
        section: 'other-income',
        title: 'Social Security Lump Sum for Earlier Years',
        officialTitle: 'Pub. 915 Worksheets 2 to 4 • Form 1040 line 6c',
        shortExplanation: 'Back benefits paid this year for an earlier year: the lump-sum election can lower the taxable part. Enter the earlier year figures from that year\'s return.',
        ratingKey: 'income-ssa-1099',
        size: 'full',
        inputIds: []
    },
    {
        key: 'prior-year-deductions',
        section: 'other-income',
        title: 'Refunds of Last Year\'s Deductions',
        officialTitle: 'Schedule 1 lines 1 and 8z • Pub. 525 Worksheet 2',
        shortExplanation: 'Last year\'s Schedule A figures decide how much of a state tax refund (1099-G box 2) or other recovery is taxable.',
        ratingKey: 'income-1099-g',
        size: 'full',
        inputIds: ['input-other-recoveries']
    },
    {
        key: 'schedule-k1',
        section: 'other-income',
        title: 'Partnership / S-Corp K-1',
        officialTitle: 'Schedule K-1 (Form 1065 / 1120-S)',
        shortExplanation: 'Pass-through business income eligible for 20% QBI deduction.',
        ratingKey: 'income-k1',
        size: 'lg',
        sourceType: 'Schedule K-1',
        inputIds: []
    },
    {
        key: '1099-misc',
        section: 'other-income',
        title: 'Miscellaneous Income',
        officialTitle: 'Form 1099-MISC • Box 3',
        shortExplanation: 'Prizes, awards, royalties, or other miscellaneous taxable income.',
        ratingKey: 'income-1099-misc',
        size: 'sm',
        sourceType: '1099-MISC',
        inputIds: []
    },
    {
        key: '1099-g',
        section: 'other-income',
        title: 'Unemployment & Gov Payments',
        officialTitle: 'Form 1099-G • Box 1',
        shortExplanation: 'Unemployment compensation or taxable state/local tax refunds.',
        ratingKey: 'income-1099-g',
        size: 'sm',
        sourceType: '1099-G',
        inputIds: []
    },
    {
        key: 'w-2g',
        section: 'other-income',
        title: 'Gambling Winnings',
        officialTitle: 'Form W-2G • Box 1',
        shortExplanation: 'Reportable casino, sportsbook, or lottery winnings.',
        ratingKey: 'income-w2g',
        size: 'sm',
        sourceType: 'W-2G',
        inputIds: []
    },
    // ===================== ADJUSTMENTS =====================
    {
        key: 'adj-student-loan',
        section: 'adjustments',
        title: 'Student Loan Interest',
        officialTitle: 'Schedule 1 • Line 21 (Form 1098-E)',
        shortExplanation: 'Interest paid on qualified student loans (Form 1098-E box 1). Up to $2,500 is deductible, phased out by modified AGI; none on a separate return or if you can be claimed as a dependent.',
        ratingKey: 'adj-student-loan',
        size: 'sm',
        inputIds: ['input-adj-student-loan']
    },
    {
        key: 'adj-ira',
        section: 'adjustments',
        title: 'Traditional IRA Contribution',
        officialTitle: 'Schedule 1 • Line 20 (Form 5498) • Form 8606',
        shortExplanation: 'Tax-deductible contributions to a Traditional IRA.',
        ratingKey: 'adj-ira',
        size: 'sm',
        inputIds: ['input-adj-ira']
    },
    {
        key: 'adj-hsa',
        section: 'adjustments',
        title: 'HSA Contributions',
        officialTitle: 'Form 8889 • Schedule 1 Line 13',
        shortExplanation: 'Out-of-pocket Health Savings Account contributions (triple tax-advantaged).',
        ratingKey: 'adj-hsa',
        size: 'sm',
        inputIds: ['input-adj-hsa']
    },
    {
        key: 'adj-educator',
        section: 'adjustments',
        title: 'Educator Expenses',
        officialTitle: 'Schedule 1 • Line 11',
        shortExplanation: 'Out-of-pocket classroom supplies for K-12 teachers (up to $300 per educator; $350 from 2026).',
        ratingKey: 'adj-educator',
        size: 'sm',
        inputIds: ['input-adj-educator']
    },
    {
        key: 'adj-se-retirement',
        section: 'adjustments',
        title: 'SEP / Solo 401(k)',
        officialTitle: 'Schedule 1 • Line 16',
        shortExplanation: 'Self-employed retirement plan contributions (SEP IRA, SIMPLE, Solo 401k).',
        ratingKey: 'adj-se-retirement',
        size: 'full',
        inputIds: ['input-adj-se-retirement']
    },
    {
        key: 'adj-se-health',
        section: 'adjustments',
        title: 'SE Health Insurance',
        officialTitle: 'Schedule 1 • Line 17 (Form 7206)',
        shortExplanation: 'Health insurance premiums paid while self-employed.',
        ratingKey: 'adj-se-health',
        size: 'sm',
        inputIds: ['input-adj-se-health']
    },
    {
        key: 'adj-alimony',
        section: 'adjustments',
        title: 'Alimony Paid',
        officialTitle: 'Schedule 1 • Line 19a',
        shortExplanation: 'Deductible alimony under divorce agreements executed before 2019. Enter later agreements too: they are left out of the federal return, but some states count them.',
        ratingKey: 'adj-alimony',
        size: 'sm',
        inputIds: ['input-adj-alimony']
    },
    // ===================== CREDITS =====================
    {
        key: 'cred-children',
        section: 'credits',
        title: 'Qualifying Children (<17)',
        officialTitle: 'Form 1040 • Line 19 / Schedule 8812',
        shortExplanation: 'Up to $2,000 Child Tax Credit per qualifying child under age 17.',
        ratingKey: 'credits-children',
        size: 'sm',
        inputIds: ['input-children-count']
    },
    {
        key: 'cred-other-dependents',
        section: 'credits',
        title: 'Other Dependents',
        officialTitle: 'Form 1040 • Line 19 ($500 ODC)',
        shortExplanation: '$500 credit for older children (17+), college students, or dependent relatives.',
        ratingKey: 'credits-other-dependents',
        size: 'sm',
        inputIds: ['input-other-dependents']
    },
    {
        key: 'cred-age-blind',
        section: 'credits',
        title: 'Age 65+ or Blind',
        officialTitle: 'Form 1040 • Standard Deduction Boxes',
        shortExplanation: 'Adds $1,550–$1,950 per checked box to your Standard Deduction.',
        ratingKey: 'credits-age-blind',
        size: 'sm',
        inputIds: ['input-age65-blind']
    },
    {
        key: 'cred-child-care',
        section: 'credits',
        title: 'Child & Dependent Care',
        officialTitle: 'Form 2441 • Schedule 3 Line 2',
        shortExplanation: 'Total care expenses for the year, including any paid with W-2 box 10 dependent care benefits (Form 2441 Part III subtracts those).',
        ratingKey: 'credits-child-care',
        size: 'sm',
        inputIds: ['input-child-care']
    },
    {
        key: 'cred-aotc',
        section: 'credits',
        title: 'American Opportunity Credit',
        officialTitle: 'Form 8863 • AOTC (40% Refundable)',
        shortExplanation: 'Up to $2,500 per eligible student (first 4 years of college), 40% refundable; enter each student here.',
        ratingKey: 'credits-aotc',
        size: 'sm',
        inputIds: ['input-edu-aotc']
    },
    {
        key: 'cred-llc',
        section: 'credits',
        title: 'Lifetime Learning Credit',
        officialTitle: 'Form 8863 • LLC (Up to $2,000)',
        shortExplanation: '20% credit on up to $10,000 of graduate or continuing education tuition.',
        ratingKey: 'credits-llc',
        size: 'sm',
        inputIds: ['input-edu-llc']
    },
    {
        key: 'cred-foreign-tax',
        section: 'credits',
        title: 'Foreign Tax Credit',
        officialTitle: 'Form 1116 • Schedule 3 Line 1',
        shortExplanation: 'Dollar-for-dollar credit for foreign income taxes paid on investments.',
        ratingKey: 'credits-foreign-tax',
        size: 'sm',
        inputIds: ['input-foreign-tax-credit']
    },
    {
        key: 'cred-clean-energy',
        section: 'credits',
        title: 'Clean Energy & EV Credit',
        officialTitle: 'Form 5695 / Form 8936 (Schedule 3 lines 5a, 5b, 6f)',
        shortExplanation: 'Credits for residential solar/heat pumps or qualifying electric vehicles, entered as figured on their forms.',
        ratingKey: 'credits-clean-energy',
        size: 'full',
        inputIds: ['input-clean-energy-credit']
    },
    {
        key: 'cred-estimated-payments',
        section: 'credits',
        title: 'Estimated Tax Payments',
        officialTitle: 'Form 1040-ES • Lines 25c, 26 and 36',
        shortExplanation: 'Quarterly estimated federal tax payments already sent to the IRS, withholding on Forms 1042-S, 8805 and 8288-A, and the part of a refund applied to next year.',
        ratingKey: 'credits-estimated-payments',
        size: 'sm',
        inputIds: ['input-estimated-payments', 'input-other-forms-withholding', 'input-overpayment-applied']
    },
    {
        key: 'cred-payment-plan',
        section: 'credits',
        title: 'Paying in Monthly Installments',
        officialTitle: 'Form 9465 • Payment Plan Request (Installment Agreement)',
        shortExplanation: 'When you cannot pay all you owe: the monthly payment, the fees, and whether to apply online instead.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-refund-deposit',
        section: 'credits',
        title: 'Direct Deposit of Your Refund',
        officialTitle: 'Form 1040 lines 35b to 35d, Form 8888 • Allocation of Refund',
        shortExplanation: 'The bank account for your federal refund, or two or three accounts to split it between.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-injured-spouse',
        section: 'credits',
        title: 'Refund Taken for a Spouse\'s Debt',
        officialTitle: 'Form 8379 • Injured Spouse Allocation',
        shortExplanation: 'On a joint return: ask for your part of a refund the IRS uses, or will use, for a past-due debt that only your spouse owes.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-amended-return',
        section: 'credits',
        title: 'Amend a Return You Already Filed',
        officialTitle: 'Form 1040-X • Lines 1-23 and Part II',
        shortExplanation: 'Compare the return you filed with the corrected return entered here, and see what you still owe or get back.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-extension-request',
        section: 'credits',
        title: 'More Time to File',
        officialTitle: 'Form 4868 • Schedule 3 Line 10',
        shortExplanation: 'Request until October 15 to file, and enter what you pay with the request. The tax itself is still due in April.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-next-year-estimated-tax',
        section: 'credits',
        title: 'Estimated Tax for Next Year',
        officialTitle: 'Form 1040-ES • Estimated Tax Worksheet',
        shortExplanation: 'What to pay next year in estimated tax, and when, if withholding will not cover it. This changes nothing on this year\'s return.',
        ratingKey: 'credits-estimated-payments',
        size: 'lg',
        inputIds: []
    },
    // ===================== ITEMIZED DEDUCTIONS =====================
    {
        key: 'itemized-medical',
        section: 'itemized',
        title: 'Medical & Dental Expenses',
        officialTitle: 'Schedule A • Lines 1–4 (>7.5% AGI)',
        shortExplanation: 'Unreimbursed medical/dental costs; only the amount exceeding 7.5% of AGI is deductible.',
        ratingKey: 'itemized-medical',
        size: 'sm',
        inputIds: ['input-itemized-medical']
    },
    {
        key: 'itemized-real-estate',
        section: 'itemized',
        title: 'State & Local Taxes (SALT)',
        officialTitle: 'Schedule A • Lines 5a–5e',
        shortExplanation: 'Real estate, personal property and state income (or sales) taxes, limited to $10,000 (2024) or $40,000 / $40,400 less 30% of MAGI over $500,000 / $505,000 (2025, 2026).',
        ratingKey: 'itemized-salt',
        size: 'full',
        inputIds: ['input-itemized-real-estate']
    },
    {
        key: 'itemized-mortgage',
        section: 'itemized',
        title: 'Mortgage Interest',
        officialTitle: 'Schedule A • Lines 8a and 5b (Forms 1098, boxes 1-11)',
        shortExplanation: 'Home mortgage interest and points on up to $750,000 of acquisition debt ($1,000,000 before December 16, 2017); 2026 mortgage insurance premiums.',
        ratingKey: 'itemized-mortgage',
        size: 'full',
        inputIds: ['input-itemized-mortgage']
    },
    {
        key: 'itemized-charity',
        section: 'itemized',
        title: 'Charitable Donations',
        officialTitle: 'Schedule A • Lines 11–14 (Pub. 526 limits)',
        shortExplanation: 'Gifts to qualified charities, limited to 60%, 50%, 30% or 20% of AGI by kind of gift and organization, with 5-year carryovers.',
        ratingKey: 'itemized-charity',
        size: 'full',
        inputIds: ['input-itemized-charity']
    },
    {
        key: 'itemized-gambling-losses',
        section: 'itemized',
        title: 'Gambling Losses',
        officialTitle: 'Schedule A • Line 16 (2026: Line 17a)',
        shortExplanation: 'Enter all your documented gambling losses. The deduction is limited to your winnings on line 8b (Forms W-2G and winnings you typed as on none), and from 2026 to 90% of the losses.',
        ratingKey: 'itemized-gambling',
        size: 'sm',
        inputIds: ['input-itemized-gambling-losses']
    },
    {
        key: 'itemized-investment-interest',
        section: 'itemized',
        title: 'Investment Interest Expense',
        officialTitle: 'Form 4952 • Schedule A Line 9',
        shortExplanation: 'Margin interest on investment loans, deductible up to net investment income.',
        ratingKey: 'itemized-mortgage',
        size: 'sm',
        inputIds: ['input-itemized-investment-interest']
    },
    {
        key: 'itemized-casualty',
        section: 'itemized',
        title: 'Casualties and Thefts',
        officialTitle: 'Form 4684 • Schedule A Lines 15 and 16 (2026: 16 and 17) • Form 1040 Line 12e',
        shortExplanation: 'Property damaged, destroyed or stolen: value before and after, insurance, and the disaster that caused it. The $100 and 10% of AGI reductions are figured; a net qualified disaster loss is also added to the standard deduction.',
        ratingKey: 'itemized-charity',
        size: 'full',
        inputIds: ['input-itemized-casualty', 'input-net-disaster-loss']
    },
    {
        key: '1099-k',
        section: 'other-income',
        title: 'Payment Card / 1099-K',
        officialTitle: 'Form 1099-K • Third-Party Network',
        shortExplanation: 'Gross business/marketplace payments received via Stripe, PayPal, Venmo, or eBay.',
        ratingKey: 'income-1099-nec',
        size: 'sm',
        sourceType: '1099-K',
        inputIds: []
    },
    {
        key: 'sched-f-farm',
        section: 'other-income',
        title: 'Farm Income & Expenses',
        officialTitle: 'Schedule F • Net Farm Profit',
        shortExplanation: 'Net agricultural income subject to Schedule SE self-employment tax and 20% QBI.',
        ratingKey: 'income-1099-nec',
        size: 'sm',
        sourceType: 'Schedule F',
        inputIds: []
    },
    {
        key: 'alimony-received',
        section: 'other-income',
        title: 'Alimony Received',
        officialTitle: 'Schedule 1 • Line 2a',
        shortExplanation: 'Taxable alimony received under divorce/separation agreements executed before 2019. Enter later agreements too: they are left out of the federal return, but some states count them.',
        ratingKey: 'adj-alimony',
        size: 'sm',
        inputIds: ['input-alimony-received']
    },
    {
        key: 'sch1-other-income-lines',
        section: 'other-income',
        title: 'Other Income (Schedule 1 Line 8)',
        officialTitle: 'Schedule 1 • Lines 8a-8z',
        shortExplanation: 'Net operating loss, canceled debt, prizes, jury pay, hobby income, scholarships, ABLE and other income items, each on its own line.',
        ratingKey: 'income-1099-misc',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'wage-lines-1b-1h',
        section: 'other-income',
        title: 'Wages Without a W-2 & Other Earned Income',
        officialTitle: 'Form 1040 • Lines 1b and 1h',
        shortExplanation: 'Household employee wages not on a W-2, strike benefits, excess elective deferrals, disability pensions before retirement age.',
        ratingKey: 'w2-box1',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'medicaid-waiver',
        section: 'other-income',
        title: 'Medicaid Waiver Payments',
        officialTitle: 'Form 1040 • Line 1d / Schedule 1 • Line 8s',
        shortExplanation: 'Payments for caring for someone who lives in your home; the nontaxable part can count as earned income for the EIC if you choose.',
        ratingKey: 'w2-box1',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'foreign-earned-income-2555',
        section: 'other-income',
        title: 'Foreign Earned Income Excl.',
        officialTitle: 'Form 2555 • Schedule 1 Line 8d',
        shortExplanation: 'Exclusion up to $126,500 (2024) / $130,000 (2025) for qualifying expat earned income.',
        ratingKey: 'credits-foreign-tax',
        size: 'sm',
        inputIds: ['input-foreign-earned-excl']
    },
    {
        key: 'unreported-tips-4137',
        section: 'other-income',
        title: 'Unreported Tip Income',
        officialTitle: 'Form 4137 • Form 1040 Line 1c / Sched 2 Line 5',
        shortExplanation: 'Tips not reported to your employer, including W-2 box 8 allocated tips; social security and Medicare tax on Form 4137.',
        ratingKey: 'w2-box1',
        size: 'sm',
        inputIds: ['input-unreported-tips']
    },
    {
        key: 'wages-form-8919',
        section: 'other-income',
        title: 'Wages From a Firm That Treated You as a Contractor',
        officialTitle: 'Form 8919 • Form 1040 Line 1g / Sched 2 Line 6',
        shortExplanation: 'Pay for work as an employee where the firm withheld no social security or Medicare tax and gave no W-2; your share of those taxes on Form 8919.',
        ratingKey: 'w2-box1',
        size: 'sm',
        inputIds: []
    },
    {
        key: 'adj-archer-msa',
        section: 'adjustments',
        title: 'Archer MSAs and Long-Term Care Payments',
        officialTitle: 'Form 8853 • Schedule 1 Lines 8e and 23',
        shortExplanation: 'Your own contributions to an Archer medical savings account and what you took out, and payments from a long-term care insurance contract (Form 1099-LTC), which are taxed only above a daily limit.',
        ratingKey: 'adj-educator',
        size: 'sm',
        inputIds: []
    },
    {
        key: 'adj-employee-business-expenses',
        section: 'adjustments',
        title: 'Employee Business Expenses',
        officialTitle: 'Form 2106 • Schedule 1 Line 12, Schedule A Line 16',
        shortExplanation: 'Job expenses your employer did not repay. Only for military reservists who travel more than 100 miles, some performing artists, government officials paid by fees, and employees with a disability who pay for what they need to work.',
        ratingKey: 'adj-educator',
        size: 'full',
        inputIds: []
    },
    {
        key: 'adj-military-moving',
        section: 'adjustments',
        title: 'Military Moving Expenses',
        officialTitle: 'Form 3903 • Schedule 1 Line 14',
        shortExplanation: 'Moving expenses for an active-duty Armed Forces permanent change of station (from 2026, also an intelligence community relocation), less the government reimbursement in W-2 box 12 code P.',
        ratingKey: 'adj-educator',
        size: 'sm',
        inputIds: ['input-adj-military-moving', 'input-moving-transportation', 'input-moving-travel', 'input-moving-miles', 'input-moving-miles-after-june']
    },
    {
        key: 'adj-early-withdrawal-penalty',
        section: 'adjustments',
        title: 'Early Savings Withdrawal Penalty',
        officialTitle: 'Schedule 1 • Line 18 (1099-INT Box 2)',
        shortExplanation: 'Penalty forfeited on early withdrawal from a CD or time savings account.',
        ratingKey: 'other-interest',
        size: 'sm',
        inputIds: ['input-adj-early-withdrawal']
    },
    {
        key: 's1a-tips',
        section: 'adjustments',
        title: 'No Tax on Tips',
        officialTitle: 'Schedule 1-A • Part II (2025–2028)',
        shortExplanation: 'Deduct up to $25,000 of qualified tips; phases out above $150k MAGI ($300k MFJ). Not allowed if Married Filing Separately.',
        ratingKey: 'sched-1a',
        size: 'sm',
        inputIds: ['input-s1a-tips']
    },
    {
        key: 's1a-overtime',
        section: 'adjustments',
        title: 'No Tax on Overtime',
        officialTitle: 'Schedule 1-A • Part III (2025–2028)',
        shortExplanation: 'Deduct the FLSA overtime premium (the "half" in time-and-a-half), up to $12,500 ($25,000 MFJ); phases out above $150k / $300k MAGI.',
        ratingKey: 'sched-1a',
        size: 'sm',
        inputIds: ['input-s1a-overtime']
    },
    {
        key: 's1a-car-loan',
        section: 'adjustments',
        title: 'Car Loan Interest',
        officialTitle: 'Schedule 1-A • Part IV (2025–2028)',
        shortExplanation: 'Interest on a loan for a new, US-assembled personal vehicle bought after 2024 (up to $10,000); phases out above $100k / $200k MAGI.',
        ratingKey: 'sched-1a',
        size: 'sm',
        inputIds: ['input-s1a-car-loan']
    },
    {
        key: 's1a-seniors',
        section: 'adjustments',
        title: 'Senior Deduction (65+)',
        officialTitle: 'Schedule 1-A • Part V (2025–2028)',
        shortExplanation: 'Number of you/your spouse age 65+ by year end. $6,000 each, reduced by 6% of MAGI over $75k ($150k MFJ). Stacks with the regular 65+ standard deduction.',
        ratingKey: 'sched-1a',
        size: 'sm',
        inputIds: ['input-s1a-seniors']
    },
    {
        key: 'adj-jury-duty',
        section: 'adjustments',
        title: 'Jury Duty Pay Remitted',
        officialTitle: 'Schedule 1 • Line 24a',
        shortExplanation: 'Jury duty pay turned over to your employer while receiving regular salary.',
        ratingKey: 'adj-educator',
        size: 'sm',
        inputIds: ['input-adj-jury-duty']
    },
    {
        key: 'sch1-other-adjustments',
        section: 'adjustments',
        title: 'Other Adjustments (Schedule 1 Line 24)',
        officialTitle: 'Schedule 1 • Lines 24b-24k',
        shortExplanation: 'Personal property rental expenses, reforestation, Trade Act repayments, 501(c)(18)(D) and chaplain 403(b) contributions, discrimination and whistleblower attorney fees, and more.',
        ratingKey: 'adj-educator',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'cred-adoption',
        section: 'credits',
        title: 'Adoption Credit',
        officialTitle: 'Form 8839 • Form 1040 Lines 1f and 30 • Schedule 3 Line 6c',
        shortExplanation: 'Adoption credit and employer adoption benefits for each child, up to $16,810 (2024) / $17,280 (2025) / $17,670 (2026); up to $5,000 ($5,120 in 2026) of the credit is refundable from 2025.',
        ratingKey: 'credits-children',
        size: 'full',
        inputIds: ['input-adoption-credit', 'input-adoption-carryforward']
    },
    {
        key: 'cred-ptc-8962',
        section: 'credits',
        title: 'Premium Tax Credit (ACA)',
        officialTitle: 'Form 8962 • Schedule 3 Line 9 • Schedule 2 Line 1a',
        shortExplanation: 'Refundable net Health Insurance Marketplace credit from Form 1095-A.',
        ratingKey: 'credits-clean-energy',
        size: 'sm',
        inputIds: ['input-ptc-credit', 'input-aptc-repayment']
    },
    {
        key: 'cred-elderly-sched-r',
        section: 'credits',
        title: 'Elderly or Disabled Credit',
        officialTitle: 'Schedule R • Schedule 3 Line 6d',
        shortExplanation: 'Nonrefundable credit for low-income taxpayers age 65+ or permanently disabled.',
        ratingKey: 'credits-age-blind',
        size: 'sm',
        inputIds: ['input-elderly-credit']
    },
    {
        key: 'tax-form-8814',
        section: 'credits',
        title: 'Your Child\'s Interest and Dividends',
        officialTitle: 'Form 8814 • Form 1040 Lines 3a, 3b, 7a, 16 and Schedule 1 Line 8z',
        shortExplanation: 'The parents\' election to report a child\'s interest, dividends and capital gain distributions (under $13,000 for 2024, $13,500 for 2025 and 2026) on their own return instead of the child filing.',
        ratingKey: 'credits-child-care',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'tax-form-8615',
        section: 'credits',
        title: 'Child\'s Unearned Income at the Parent\'s Rate',
        officialTitle: 'Form 8615 • Form 1040 Line 16',
        shortExplanation: 'On a child\'s return: unearned income over $2,600 (2024) or $2,700 (2025, 2026) is taxed at the parent\'s rate. Enter the parent\'s taxable income and tax.',
        ratingKey: 'credits-child-care',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'sched-h-household',
        section: 'credits',
        title: 'Household Employment Tax',
        officialTitle: 'Schedule H • Schedule 2 Line 9',
        shortExplanation: 'FICA & FUTA taxes owed for a nanny, housekeeper, or household employee.',
        ratingKey: 'credits-child-care',
        size: 'full',
        inputIds: ['input-household-tax']
    },
    {
        key: 'sched3-other-credits',
        section: 'credits',
        title: 'Other Credits and Payments',
        officialTitle: 'Schedule 3 Lines 6a-6z, 10, 12 and 13a-13z',
        shortExplanation: 'Business, prior-year minimum tax, mortgage interest and other credits from their forms, extension payments, fuel tax credit and other refundable credits.',
        ratingKey: 'credits-clean-energy',
        size: 'lg',
        inputIds: []
    },
    {
        key: 'sched2-other-taxes',
        section: 'credits',
        title: 'Other Taxes and Recaptures',
        officialTitle: 'Schedule 2 Lines 1b-1y, 10, 14-17z and 19',
        shortExplanation: 'Credit repayments and recaptures, installment-sale interest, HSA additional taxes and other taxes you take from another form.',
        ratingKey: 'credits-clean-energy',
        size: 'lg',
        inputIds: []
    }
];
export function getPanelCatalogEntry(key) {
    return PANEL_CATALOG.find(p => p.key === key);
}
