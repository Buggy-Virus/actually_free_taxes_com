# App: design

## Intent

Turns what the filer enters into a federal return, runs the state and local returns on top of it, and
shows everything with its working. The federal rules and the screens share one flat directory, so
they share this doc.

Not responsible for what a particular state or place does: that is in the parts below.

## Parts and how they connect

- **Federal return**: `tax-engine.ts` runs the calculation in order. Each supporting form or schedule
  has a file of its own that takes facts and returns that form's lines. The engine carries results
  between forms.
- **Screens**: `app.ts`, the `*-ui.ts` files and the panel catalogs. They save inputs and draw
  results. They work out no tax.
- **Saved drafts**: the filer's inputs, kept in the browser's local storage, with export and import.
- **State returns**: [`state-rules/`](state-rules/DESIGN.md).
- **Local returns**: [`local-rules/`](local-rules/DESIGN.md).

## How it works

- Rules that change by year are keyed by tax year. Adding a year makes the registry fail for every
  year-sensitive rule until its figures are in. That is intended: it is the yearly update's to-do
  list.
- Where the IRS requires its printed table, the tax or credit comes from the table's rows, generated
  from the published figures and tested against printed rows.
- On a joint return, whatever the law limits per person (self-employment tax, IRA and HSA limits, the
  social security maximum) is kept per person.
- Where a form can be figured from facts, the screen asks for the facts, not for the result. A typed
  amount from an older draft is still used while the newer facts are empty.
- Rate tables too large for the page are loaded only when a return needs them.
- Depreciation has one method for every kind of asset (`macrs-depreciation.ts`): the property class, the
  method and the convention give a table percentage, or a rate on the adjusted basis when the tables
  can't be used. Form 8829 depreciates the home itself by the same method; Form 2106 keeps the
  percentages its own instructions print. (agent's reading, 2026-12-30)
- A home that also serves a business or is also rented is entered once, however many businesses share
  it (`homes-used-for-business.ts`). Its interest and taxes are divided in one place
  (`home-interest-and-taxes.ts`) among Form 8829 or Schedule E and Schedule A, and the state rules get
  the interest without that part, so no payment is deducted twice. A rental that is a part of such a home
  names it, and takes its part of the home's expenses (`rental-part-of-home.ts`); the same rooms never
  count for both. Enforced by: `test-home-expenses-deducted-once`. (agent's reading, 2026-12-30)
- A note about a home or a rental has a topic, and each panel shows the notes of its topic; no screen
  looks at the words of a note. (agent's reading, 2026-12-30)
- The standard or itemized deduction decides the lines of Form 8829 and of the rented-home worksheet,
  and they change the income that limits the deduction. The engine settles it from the outside: it
  figures the whole return with the standard deduction, and itemizing in rounds until the limits used
  are the limits the return gives, then keeps the one with the better refund
  (`figureWithDeductionSettled` in `tax-engine.ts`). A new form that depends on the deduction taken
  joins there and doesn't look at the filer's choice itself. (agent's reading, 2026-12-30)
- A typed field that decides which other fields show redraws its list when the filer leaves it, not
  while they type. (agent's reading, 2026-12-30)
- What differs by kind of property (section 179, special allowance, vehicle limits, form line, the facts
  asked) is one table, `depreciable-property-kinds.ts`, read by the screen and the rules. (agent's
  reading, 2026-12-30)
- An asset has one history (`depreciable-asset-history.ts`): its basis, the deductions of earlier years,
  other changes in the basis kept apart from them, and this year's deduction. Forms 4562, 4684 and 4797
  all read it. A casualty or repair comes before the year's deductions, a sale after them, and no cost
  is deducted twice. Enforced by: `test-depreciable-asset-history`. (agent's reading, 2026-12-30)
- Form 4562 is figured before the forms that take its amounts and after Forms 4684 and 4797, whose
  gains, sales and casualties it reads. (agent's reading, 2026-12-29)
- A row's fields can depend on its other answers (`isShownFor`). A hidden field keeps what was
  entered, so the rules must ignore it when it doesn't apply: for depreciable assets and for homes used for
  business, the hidden fields are dropped before any rule reads the row. (agent's reading, 2026-12-29)
- A worksheet the app fills in is shown line by line: the general formula, then the same formula with
  the filer's numbers. The rule that owns the worksheet figures it; the view only words it
  (`figured-worksheet-ui.ts`). Enforced by: `test-figured-worksheets`.

## Promises

- **Always:** a bank account or routing number never appears in an exported file, and results show
  only its last characters. Enforced by: `test-screen-inputs`.
- **Always:** what a filer enters is saved, and is the same after a reload. Enforced by:
  `scripts/browser_check/check_screens.py`, which is not part of `npm test`.
- **Always:** the same inputs give the same result. Nothing in the calculation is random. Enforced
  by: the test cases.
- **Always:** nothing the filer types is sent anywhere. The page does load fonts from Google, which
  carries no tax data. Enforced by: none yet.
- **Can happen:** business losses larger than income, two states at once, a spouse with no income, a
  draft saved before a form existed.

## Must leave alone

- Fields in a saved draft: renaming or removing one loses a filer's data unless old drafts are read
  too.

## Decisions

- Printable returns fill the official PDFs and are not redrawn. (agent's reading, 2026-12-29, from the
  plan of 2026-11-24)

## Where the code differs

| Today | In the design | Plan item |
|-------|---------------|-----------|
| `tax-engine.ts` also holds the state and local summary, the calculation blocks the screens draw and the last state rate table | The federal calculation alone | PLAN Idea.1 |
| Federal rules and screens share one directory | One directory for each | PLAN Idea.1 |
| Some supporting-form amounts are still typed totals | Facts, not results | PLAN 1.6 to 1.8 |

## Gotchas

- Imports need the `.js` extension, even in TypeScript.
- Local Node is version 14 and the deploy workflow uses 20: tests and scripts can't use anything
  newer than 14.
- A new input that replaces an older one needs a pair in `test-inputs-entered-in-two-forms.ts`.
