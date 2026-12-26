# Claude Skills

Free, open-source Skills for Claude by Andrea De Sossi.

| Skill | What it does | Status |
|---|---|---|
| [Lifeplanner Architect](lifeplanner-architect/SKILL.md) | Helps people who don't code build their own planner app for the phone's Home Screen | Early version, not yet tried on a real phone |

# Lifeplanner Architect

Build your own planner with Claude: a small web app that opens from your phone's Home Screen, works offline, and is built to keep its data through updates. No coding needed.

This is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic.

## Who it is for

Anyone who uses Claude, doesn't program, and wants their own planner. Claude replies in your language.

## What it does

- Builds tasks and habits with a "Today" screen. Goals, a calendar view and study planning are added only if you ask.
- Tells you the limits first: no reliable reminders of its own, data only on your phone, backups needed.
- Gives every app the same data module: versioned data, migrations, automatic safety copies, readable backup files, import with a preview.
- Updates an app that already holds your data without starting over.
- Explains how to publish it for free, install it and update it.

Not included: accounts, sync between devices, payments, team features, app stores.

## Install

You need Claude with Skills and code execution turned on.

1. Download this repository (**Code > Download ZIP**) and unzip it.
2. Make a ZIP of the `lifeplanner-architect` folder (the folder itself must be inside the ZIP).
3. In Claude, open **Customize > Skills**, add a skill and upload that ZIP.

## Example prompts

- "I want an app on my phone to keep track of my tasks and habits."
- "I just need a simple to-do list on my phone."
- "This is my planner app. Add tags to the tasks, without losing what I already have."

## Files

```
lifeplanner-architect/
  SKILL.md                     the workflow
  references/data-safety.md    data rules, and how to update an existing app
  references/phone-limits.md   iPhone and Android limits, with sources and dates
  references/publishing.md     publish, install, update, move
  assets/data-core.js          the data module copied into every app
  scripts/check-data.mjs       checks export, import, migration and updates
tests/
  CRITERIA.md                  pass/fail criteria, written before the counted runs
  old-app/                     a small planner without data-core.js, to test taking over its data
  demo-app/                    a planner built on data-core.js, for the tests
  mutation-check.mjs           puts known bugs back and checks they are noticed
  browser_test.py              the same data in a real browser
CONTRIBUTING.md
```

## Test results (2026-12-26)

**There is no evidence yet that this Skill does better than a good prompt.** A blind comparison was planned (36 builds in three conditions) and stopped early to limit usage. Nothing was graded.

**Current version**, after fixing the bugs found in an external review:

| Test | Result |
|---|---|
| `check-data.mjs` on the demo app: migrations, renamed lists, deleted items, damaged data, failed migration, two windows, bad files, service worker | 35 of 35 checks passed |
| `mutation-check.mjs`: 27 known bugs put back one at a time | all 27 noticed |
| `browser_test.py`: real storage in Chromium, an old app updated in place, offline, two windows, repair, backup file | all 16 checks passed |

**Previous version** (not repeated since, so treat as indicative; builds made by Claude Opus 5.6 with the Skill):

| Test | Result |
|---|---|
| Finished builds passing the data check of that time | 6 of 6 |
| Builds for scenarios 1-3 opening at 320 px without errors or sideways scrolling | 5 of 5 |
| Old app with data updated by a build | 2 of 2 (one was a pilot) |
| Skill chosen when it should be / should not be | 12 of 12 / 0 of 9, with an earlier description |

To run the tests yourself, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Known limits

- **Never tested on a real iPhone or Android phone, or in Safari.** Only Chromium was used.
- Not checked across builds: contrast, touch target size, large text, number of questions. Other Claude models were not tried.
- On iPhone, no way of importing a calendar file is guaranteed.
- No app has been built with the current version of the instructions yet.
- Phone and hosting rules change. Dates are in the reference files.
- Nothing makes data impossible to lose. Keep backup files.

## Contributing

Ideas, bug reports and tests on real phones are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
