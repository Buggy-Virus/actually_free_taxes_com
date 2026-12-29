# Tests

What a test may claim, and what to do when one fails. The aim is tests that protect the intent
and leave the design free to change. The failure to avoid: a test that pins what one seed
happened to produce, then code added to keep that test passing.

## Before you write a test: which kind of claim is it?

Find the claim in the design doc (its "Promises", or its intent). Then:

| The design says | How to test it |
|-----------------|----------------|
| It **always** holds | Check it on any input or seed. Name the promise in the test. |
| It **can happen** | Build that situation directly, by hand or in a small fixture made for the test, and check it's handled. Never search for a seed that shows it. |
| It is meant to **vary** | Over many seeds, check that some do and some don't. Never check how often. If it's rare enough that a fair number of seeds could miss it, force the roll in a fixture instead. |
| **Nothing** | Don't test it. If it seems worth promising, ask the user or mark it as your reading. Don't let the test become the promise. |

Never assert, unless the design promises it:

- exact output, positions or counts from a random process;
- a total or rate tuned from a measurement (`>= 80 bridges`);
- a number copied from a settings or data file;
- internal names, steps or order in place of the result;
- anything about a real, tunable piece of content when testing a feature it merely uses. Give
  the feature its own small fixture.

Correctness that doesn't depend on the design's choices (no crash, no corrupt output, the same
seed giving the same result where that is promised) stays strict.

## When a test fails after a change

A failing test is a question, not a verdict. Before editing anything, quote the design promise
that no longer holds.

- **There is one, and it's broken:** fix the code.
- **There is none:** the test claimed too much. Loosen it to what is promised, or delete it.
- **There is one, but it looks outdated:** ask the user.

To get a test passing, never:

- add logic, a check, a retry or a special case to the code that the design doesn't call for;
- make a random choice less random: narrow a range, or push a chance towards 0 or 1;
- pick a new seed, or skip the seed that failed;
- take out a correct fix because it moved a test's result.

A real but rare fault is a known defect: record it in the plan with how to show it. Setting a
check aside for it is allowed only with that record.

Loosening is not emptying. If a promise loses its only check, replace the check.

## Shifted seeds

A test that passes only on chosen seeds is wrong on the day it's written. Run every new or
changed test that uses seeds once more with all its seeds shifted. If the project has a setting
for this, use it (its `CLAUDE.md` says how). Otherwise change the seeds by hand, run, and change
them back. If it fails, either the claim is too strict or a promise is broken: decide as above.

In a project with random results, the test helper that supplies seeds should take one offset
from the environment, so that the whole suite can be shifted. The suite that gates a merge uses
fixed seeds, so its failures can be repeated.

## Review question

Before merging, ask of every piece of logic in the change: **would this exist if the test
didn't?** If not, take it out. Have a reviewer who didn't write the change ask it too, where the
project has one.

## Speed

- While iterating, run only the tests for what you changed. Run the project's quick suite before
  committing, and the broader run for the areas touched once, before merging.
- A project's `CLAUDE.md` says what each tier is and how long it takes. If a tier outgrows its
  time, say so and propose a fix.

## What to report

List every test you loosened, deleted, set aside or gave different seeds, each with the reason
in a few words. If there were none, say nothing.
