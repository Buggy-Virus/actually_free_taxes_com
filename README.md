# ActuallyFreeTaxes.com

> **100% Visual, Transparent, Single-Page Tax Return Web Application**

ActuallyFreeTaxes is a web app designed to demystify taxes. Rather than hiding computations behind disjointed multi-step wizard screens, everything lives on a single, continuous, scrolling page with live mathematical transparency.

---

## Key Features

1. **Realistic Form W-2 at the Top**
   - Authentic IRS Form W-2 aesthetic (Box 1 Wages, Box 2 Withheld, Boxes 3–6 FICA, Box a SSN, Box b EIN, Box c Employer info).
   - Direct inline inputs for all amounts.
   - Support for multiple W-2s (e.g. secondary jobs or spouse W-2 for Married Filing Jointly).

2. **Animated Color-Coded Dependency Arrows**
   - High-performance SVG Bezier curves connect inputs directly to every downstream calculation they impact.
   - **Green** for Wages and Income flow.
   - **Blue** for Federal Withholding and Payment flow.
   - **Amber / Pink** for Social Security and Medicare (FICA) flow.
   - **Purple / Indigo** for Deductions and Filing Status flow.
   - **Orange** for Progressive Tax Brackets and Tax Liability flow.
   - Interactive hover and focus modes: hovering any field illuminates its active data stream with glowing animations and directional pulses.
   - Toggle to keep all arrows visible or display dynamically on focus/hover.

3. **Formula Transparency Above Every Calculated Field**
   - Every calculation card features two equation banners:
     - **General Formula**: The legal IRS tax formula (e.g., `Taxable Income = max(0, AGI − Standard Deduction)`).
     - **Plugged-In Formula**: The exact formula evaluated with the user's specific dollar inputs (e.g., `Taxable Income = max(0, $75,000 − $14,600) = $60,400`).

4. **Progressive Marginal Tax Brackets Visualizer**
   - Dynamic breakdown of 2024, 2025 & 2026 IRS tax brackets (2025+ include One, Big, Beautiful Bill Act changes such as Schedule 1-A) (10%, 12%, 22%, 24%, 32%, 35%, 37%).
   - Visual color-coded bracket ladder showing how each chunk of income is taxed at its respective rate.

5. **Form 1040 Mirror**
   - Line-by-line mapping directly reflecting IRS Form 1040 lines (Line 1z, 9, 10, 11, 12, 15, 16, 19, 24, 25d, and 34/37).

---

## Development & TypeScript Build

This project is written in strict **TypeScript** (`src/`) and compiles to modern ES modules (`dist/`).

### Prerequisites
- Node.js (tested on Node 14+)

### Commands
- **Compile TypeScript**: `npm run build`
- **Watch mode (recompile on save)**: `npm run watch`
- **Run Unit Tests**: `npm test`
- **Start Local Server**: `npm start` (or `python serve.py`)
- **Check Rule Coverage**: `npm run coverage` (validates the registry in `coverage/` and regenerates the reports in `docs/`)

---

## Tax Rule Coverage Tracking

Which tax rules the engine handles is tracked in a machine-checked registry, not in prose:

- [`coverage/`](coverage/README.md) holds one entry per rule for the federal return (every line of Form 1040 and Schedules 1, 1-A, 2, 3, plus supporting forms), for all 50 states and DC (25 rule categories each), and for every local income or wage tax regime.
- Every entry has a status (`implemented`, `partial`, `passthrough`, `not_modeled`, `not_applicable`), a link to the tax authority, and an anchor into the engine code.
- `npm run coverage` fails if any cell of that universe has no entry or an anchor no longer matches the code, and regenerates [docs/coverage_matrix.md](docs/coverage_matrix.md) and [docs/coverage_open_gaps.md](docs/coverage_open_gaps.md).

When you change the engine, update the matching registry entries in the same commit.

The first full audit is summarized in [docs/coverage_audit_findings.md](docs/coverage_audit_findings.md). Short version: the engine is not yet ready to file a return for any state or locality. The ordered work to close the gaps is in [PLAN.md](PLAN.md), and how the app is meant to work is in [DESIGN.md](DESIGN.md). Steps that only the owner can do are listed in [docs/owner_actions.md](docs/owner_actions.md).

---

## How to Run the Web App

### Option 1: Python HTTP Server (Recommended)
```bash
python serve.py
```
Then open your browser to `http://localhost:8080`.

### Option 2: Direct File Open
You can also open `index.html` directly in any modern browser.

### Run Test Suite
```bash
npm test
```

### Check the Screens in a Browser
`python scripts/browser_check/check_screens.py` drives every panel in a headless browser; see `docs/browser_check.md`.
