# The earlier plan

The work is now planned in [PLAN.md](../PLAN.md). This page only says what became of the ids of the plan used from
2026-11-24 to 2026-12-28, because code comments, commits and registry entries still cite them. Don't add work here.
The full text is in git: `git show 983c17c:docs/implementation_plan.md`.

## Work packages

| Old id | What it was | State | Open work is now in |
| --- | --- | --- | --- |
| WP-O1 | Remove the false e-file confirmation | done | |
| WP-A1 | Registry, test cases and test runner | done | PLAN Followup.1 |
| WP-F1 to WP-F6, WP-F6b | Federal core | done, some entries still partial | PLAN group 2 |
| WP-F7 | Remaining lines of Form 1040 and its schedules | done, with open gaps | PLAN group 1 |
| WP-F8 (parts 1 to 15) | Supporting forms | merged, with open gaps | PLAN group 1 |
| WP-F9 | Rare forms | not started | PLAN group 8 |
| WP-S0 | State framework | done | |
| WP-S1 to WP-S4 | State modules in four batches | modules built except Massachusetts; many rules partial | PLAN group 4 |
| WP-M1, WP-M2 | Moves, nonresident returns, credit for other states' tax | done except Michigan, Kentucky and Massachusetts | PLAN group 5 |
| WP-L1, WP-L2, WP-L3 | Local taxes | done except Kansas City and Wilmington, with open gaps | PLAN group 6 |
| WP-P1 | State payroll contributions | done, with open gaps | PLAN 4.4 |
| WP-O2 | Printable federal return | not started | PLAN group 3 |
| WP-O3 | Printable state and local returns | not started | PLAN group 7 |

## Decisions

| Old id | Decision | Now in |
| --- | --- | --- |
| D1 | Real e-file | PLAN Undecided.1 |
| D2 | State forms on paper: where a state must approve forms, fill its own official PDF | PLAN 7.1 and [form_approval_requirements.md](./form_approval_requirements.md) |
| D3 | Rare forms | PLAN 8.1 |
| D4 | Tax year 2024: all three years are built | nothing left to decide |

## Rules

The rules for every work package are now in [DESIGN.md](../DESIGN.md), [CLAUDE.md](../CLAUDE.md) and
[coverage/README.md](../coverage/README.md). The recipe for one state is in
[state_module_guide.md](./state_module_guide.md).
