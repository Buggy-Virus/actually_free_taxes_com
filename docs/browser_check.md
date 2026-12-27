# Browser check of the screens

`npm test` calls the engine directly and never opens a page. These two scripts open the app in a headless browser and
use it as a filer would, with real clicks and key presses and made-up data. They need Python 3 and an installed
Chromium or Edge (set `BROWSER_PROGRAM` to pick one), and no Python package. Each run uses its own temporary browser
profile and its own local file server on a free port, so saved drafts in your browser are never touched. No approval in
the desktop app is needed.

Compile first (`npm test` does), then:

```bash
python scripts/browser_check/check_screens.py                    # everything; about an hour in one process
python scripts/browser_check/check_screens.py basic localities   # W-2, household, residency, page layout, town lists
python scripts/browser_check/check_screens.py federal:@2026      # all federal panels for one tax year
python scripts/browser_check/check_screens.py "federal:Farm"     # federal panels with this in their title
python scripts/browser_check/check_screens.py state:NY state:PA  # the panels of these states and their local taxes
python scripts/browser_check/check_sample_returns.py             # 13 returns from coverage/cases, entered key by key
```

`check_screens.py` fills in every field of every panel, steps through the choices, reloads, looks at the phone width and
the text contrast, and removes the rows and the panel again. It reports a field that does not show, has no accessible name,
loses the focus, saves nothing or another value, comes back different, or leaves something behind; and panel results that
are out of date. Exit code 1 means a fault; the JSON file named by `--out` has the details. It does not check that a tax
result is right.

`check_sample_returns.py` does: it compares the results with the expected values of the cases. To add a return, add its
case id to `CASES` and, for a list of rows not used before, its panel to `ROW_LISTS`.

Run both after a change to `src/app.ts`, a `*-ui.ts` file, a panel catalog or `css/styles.css`. The part that needs no
browser is in `src/tests/test-screen-inputs.ts`.
