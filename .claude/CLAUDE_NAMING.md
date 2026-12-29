# Naming

How to choose every name you give: variables, parameters, fields, constants, functions, types,
enum values, settings and keys in data files, signals and files. The approach is the "Choosing
Names" part of Google's C++ style guide (https://google.github.io/styleguide/cppguide.html#Naming).
Its casing rules are not adopted, apart from the constant marker below.

The goal: someone who has never seen a name, and meets one use of it far from its declaration,
can tell what it holds or does. Names lean long. Don't save horizontal space.

## The test

Before you keep a name, read it the way a stranger would: on its own, without its declaration,
its comment or this conversation. Can they say what kind of thing it is (a distance, a chance, a
count, a flag, a list of what), what it is of, and roughly how it's used? If they would have to
look up a definition, the name is a nickname. Change it.

You judge your own new names badly, because a word you've used all session feels obvious. Be
most suspicious of the short word you've been calling a concept while working on it. That word
is a working label, not a name.

## At least three words

Every new variable, parameter, field, property, setting, key and constant has a name of at least
three words (the owner, 2026-12-29). This comes on top of every other rule here.

- Count whole words: `support_offset_limit` and `supportOffsetLimit` are three. A prefix or
  marker such as `k`, `m_` or `_` isn't a word.
- Each word must add meaning. `the_slope_value` and `current_room_object` are padding, and fail.
  If you can't find a third useful word, the name is probably missing what it is of, which one
  it is, its unit, or what kind of value it is.
- **The only exceptions:** `i` (and `j`, `k` in nested loops), `x`, `y`, `z`, `T` for a type
  parameter, `_` for an unused value, and a name that a language, framework, library or outside
  format requires.
- Functions, types, enum values and files don't have the minimum, but must still pass the test.
- Existing shorter names stay until the user asks for a rename. Don't take them as a precedent.
- A project's rules or vocabulary don't lower the minimum. Only the user does.

A hook (`~/.claude/hooks/check_short_names.py`) lists the short names an edit adds. It reads
C#, GDScript, Python, JavaScript and TypeScript, and can't tell whether a name is required from
outside or whether its words mean anything. That judgement is yours. It doesn't see edits made
through the shell; before committing those, run
`python ~/.claude/hooks/check_short_names.py --since HEAD` in the repo.

## Rules

- **Describe, don't nickname.** No metaphors, mood words or coined terms for a technical concept.
- **Say what it measures and of what.** A distance says between what, a limit says what it limits
  and which way (`min_`, `max_`), a weight says what it weighs.
- **Say what kind of value it is**: a weight, chance, count, limit or choice among options
  (`_kind`). A flag reads as a statement that is true or false (`is_`, `may_`, `has_`). Add the
  unit where it isn't obvious (`_seconds`, `_degrees`, `_cells`).
- **No bare overloaded words.** `spacing`, `margin`, `range`, `depth`, `size`, `weight`, `scale`,
  `amount`, `data`, `info` and `value` mean something different in every place they're used.
  Never use one alone.
- **A more accurate single word isn't a fix.** Swapping one short word for a better short word
  still leaves the reader needing the definition. Add the words that carry the meaning.
- **Whole words.** Don't shorten a word by dropping letters (`index`, not `idx`; `count`, not
  `cnt`). Use an abbreviation only if someone outside the project would know it (`id`, `url`,
  `min`, `max`), and capitalize it as one word (`StartRpc`, not `StartRPC`).
- **Length follows scope.** The farther from its declaration a name is read, the more it must say.
  Settings, keys, fields, constants and anything public get the full name. Even a local
  has at least three words, apart from the exceptions above. When unsure, go longer.
- **Don't repeat the immediate context.** A member of `RiverBed` doesn't need `river_bed_` in
  front. But a name that is read away from its owner (a key in a data file, a column in a log)
  carries its context with it. If leaving the context out would take the name under three words,
  keep it in.
- **Real terms are fine.** A word that someone in the field knows, or could look up outside the
  project (`slope`, `scree`, `octave`, `quaternion`), is not a nickname.
- **Functions, types and enum values too.** A function says what it does or returns. A type says
  what one of them is. An enum value says what choosing it gives you.

## Examples

Renames the owner asked for in Potluck. Use them to judge what "descriptive enough" means.
They date from before the three-word minimum, so some have two words. A new name needs three.

| Was | Became | What was wrong |
|-----|--------|----------------|
| `drama` | `cliff_face_weight` | A mood word for a measured thing (how steep, tall and long a cliff face is). |
| `hug` | `weight_running_near_rooms` | A metaphor, and it didn't say it was a weight. |
| `scatter` | `place_supports_randomly_under_area` | One verb with no object. |
| `enough` | `min_share_of_planned_supports_standing` | Enough of what, measured how? |
| `bump` | `height_above_neighbours` | A nickname for a measurement. |
| `rise` | `ledge_height_above_edge_floor` | A bare word. Elsewhere `rise` meant `height_offsets_from_anchor_floors`. |
| `spacing` | `gap_from_anchor_room`, `min_door_spacing`, `support_pitch` | One word used for three different distances. |
| `edge_reach` | `planned_edge_max_length` | Didn't say it was a limit, or on what. |
| `turn` | `corner_continue_chance` | Didn't say it was a chance, or of what. |
| `octaves` | `octave_count` | Read as a list. It's a number. |
| `alcove` | `is_alcove` | A flag that read as a thing. |
| `width` | `depth_from_wall` | Misleading: readers took "width" to run along the wall. |
| `Blob`, `Line` (enum values) | `RoundedPatch`, `WidePath` | Values that didn't say what shape you get. |

Existing names the owner chose to keep: `count`, `thickness`, `min_portals`, `landing_width`,
`slope`, `waterfall`. They stay, but no new name may be that short.

## Vocabulary

A vocabulary word is a short word with a fixed meaning that the project defines, such as "rect"
or "room" in Potluck. A project has a small number of them, and they are the one exception to
the test above.

- **Reserved for core concepts and objects.** A vocabulary word names a system, or a concept or
  object that a system is built around and that appears all through its code and docs. A
  measurement, a setting, a weight, a step in one algorithm or anything used in one place
  describes itself in full and never gets a vocabulary word.
- **Every vocabulary word is defined in a vocabulary doc.** That doc is the project's
  `VOCABULARY.md`, or the glossary in `ARCHITECTURE.md` with a system's `INTENT.md` "Terms" line
  where the project uses intent docs. If you find a vocabulary word in use with no definition
  there, or a project using vocabulary with no such doc, tell the user and ask before you add
  the definition or create the doc.
- **Ask before introducing one.** Never add a vocabulary word yourself. If you think a concept
  has become core enough to need one, ask the user: give the proposed word, its definition and
  why a descriptive name isn't enough. Until they agree, use the descriptive name. Once they
  agree, add the definition to the vocabulary doc in the same change that first uses the word.
- **Build names from vocabulary words freely** (`max_new_pieces`, where the doc defines
  "piece"). The word replaces a phrase, not the whole name. The name still says what it measures.
- **No setting or variable should need the vocabulary doc to be understood**, beyond the core
  words it's built from.

## Constants

Mark every constant so it reads as one. A constant is a value fixed for the whole run: `const`,
and `static readonly` (or the language's equivalent) holding a value that never changes.

- If the language has an established marker, use it: `ALL_CAPS` in Python, JavaScript,
  TypeScript, GDScript, Java and Rust.
- If it has none, use `k` followed by PascalCase. This covers C#, where constants otherwise look
  like types, methods and properties: `kMaxPicksChecked`, not `MaxPicksChecked`.
- Enum values, parameters and per-object readonly fields are not constants. Don't mark them.
- The rest of the name follows the rules above. `kRetries` is marked and still too short.

## Casing

Apart from the constant marker, match the casing the project's code already uses, and otherwise
the language's usual convention. Don't bring in another language's casing.

## Talking about names

In questions, plans, summaries and commit messages, describe a concept in plain words first.
Give the identifier after it, in backticks, when it helps. Never ask a question that only makes
sense to someone who remembers what a coined name means, even when that name is already in the
code.

- No: "Should `Smooth` respect drama?"
- Yes: "Should smoothing weaken where a cliff face is steep, tall and long
  (`cliff_face_weight`), so that cliffs survive it?"

## Existing names

- Don't rename existing names unasked. New names follow these rules even beside old ones that
  don't, and that includes the constant marker.
- If an existing name fails the test and matters to the task, describe it in plain words when
  you mention it, and say once that it's a candidate for renaming.
- **name audit** (when the user asks for one): report first and change nothing. Give a table of
  today's name, the proposed name and what it controls, plus one line listing the names that
  pass. Mark a row "check" if you had to guess what the name does. After the user approves the
  list, rename one group per commit, with behaviour unchanged.
- Names stored outside code (keys in data files, saved files, exported or serialized properties,
  signal connections in scenes, a public API) break old data when renamed. Use the project's way
  of keeping old data loading (an alias table or a migration). If it has none, say so before
  you rename.

## Before you finish

Reread every name you added or changed that is visible outside one function, and apply the test.
In your summary, list the new settings, public members and constants, each with a few words on
what it controls. If those words say something the name doesn't, rename it before you finish. Check
that each has three words.

## Project rules

A project's own naming rules add to these, and win where they differ (casing, suffixes, a
different constant marker). The test and the three-word minimum still
apply.
