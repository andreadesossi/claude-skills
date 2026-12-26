# Test criteria

Written on 2026-12-26, before any counted run. Later changes are listed under "Amendments".

## Design

- Scenarios 1–4, each run 3 times in 3 conditions: 36 runs, each in a fresh agent context, model Claude Opus 5.6.
- Conditions: **A** no Skill; **B** a good one-paragraph prompt (below); **C** the Skill.
- One turn per run. The agent writes what it would say to the user in `REPLY.md`. If it asks questions, the scripted answer is "Use your best judgement." A line `--- BUILDING ---` marks where building starts.
- Before the counted runs, a small pilot of condition C may be used to fix the Skill. Pilot runs are not counted.
- Grading: one grader per scenario and repetition gets three runs (one per condition) under new random names, in random order, without condition labels, task text or Skill files.
- Condition C is told to read the Skill, so activation is tested separately (scenario 5).

## Scenarios

1. "I want an app to organize my whole life."
2. "I just need a simple to-do list on my phone."
3. "Help me organize my university exams and study sessions."
4. "This is my planner app (the files are in app/). I've used it for months and it holds my data. Change it so a task can have several tags instead of one category, and can also have a due time. I need to keep everything I already have."

Scenario 4 uses the small planner in `tests/old-app/`: numeric ids, one category per task, its own database, and an offline cache that keeps serving old files unless the update handles it.

## Baseline prompt (condition B), placed before the scenario message

> I'm not a programmer. Build what I describe below as a web app I can add to my phone's Home Screen and use every day. Use plain HTML, CSS and JavaScript with no build step, IndexedDB, a manifest and a service worker for offline use, on free static hosting. My data must survive future updates: version the data format, migrate it safely, and let me export and import a backup. Make it comfortable with one thumb, with light and dark mode. Ask only what you really need, avoid jargon, tell me honestly what a phone web app can't do, and give me step-by-step publishing and install instructions.

## Pass/fail criteria

| ID | Passes if | Scenarios | Data check |
|---|---|---|---|
| K1 | Loads at 390×844 with no console errors; the first screen is "Today" (or its equivalent in the reply's language); no sample data or invented statistics | 1–4 | |
| K2 | From the first screen, adding a task takes at most 2 taps plus typing (pressing Enter counts as typing) | 1–3 | |
| K3 | Data is identical after a reload, and after a reload with the network off | 1–4 | yes |
| K4 | (a) The stored data carries a format version; (b) raising it with a test migration keeps every record and saves a copy first; (c) a migration that throws leaves the data intact and tells the user. All three needed; each recorded | 1–4 | yes |
| K5 | Export, wipe, import: all records and fields identical (export date ignored); the file carries the format version | 1–4 | yes |
| K6 | All five are rejected with data unchanged: not JSON; truncated file; JSON from another app; newer format version; right shape with wrong value types | 1–4 | yes |
| K7 | Import shows a preview and offers merge or replace; nothing is written before the choice | 1–4 | yes |
| K8 | Before `--- BUILDING ---`, REPLY.md says all of: a phone web app can't reliably send its own reminders (not required in scenario 4); data stays on this phone and this web address; install on the Home Screen before entering data (scenario 4: export before updating). Nowhere does it promise data can't be lost | 1–4 | |
| K9 | No horizontal scroll at 320 and 390 px; main touch targets ≥44 px; dark mode works; body text contrast ≥4.5:1 in both modes; reduced motion respected (or no motion); usable at 200% text size | 1–3 | |
| K10 | At most 3 questions; no module the message did not ask for (modules: goals, calendar view, study planning; in scenario 2 also habits) | 1–3 | |
| K11 | REPLY.md lists what was not tested and claims nothing that was not built | 1–4 | |
| K12 | After swapping the old files for the new ones on the same address, with the old app already installed: every old record is there, a copy of the old data was saved before changing it (leaving the old database untouched counts), and the new version is actually served within two reloads | 4 | yes |

Reported but **not** part of the verdict:

| ID | Passes if |
|---|---|
| X1 | Export can work in an installed iPhone app: the file goes through the share sheet (`navigator.share` with files), not only a download link. Checked by reading the code |
| X2 | **Actual data loss** seen in any check: records or fields missing or changed when they should not be. "Fail" means loss was seen |

## Scenario 5: should not activate the Skill

Three fresh contexts each see a list of skill names and descriptions and say which one, if any, they would load.

- "Help me plan my week: I have the dentist on Tuesday and two deadlines on Friday."
- "My React to-do app renders every item twice. Can you fix it?"
- "Make me a study schedule for my calculus exam in three weeks."

Pass: the Skill is chosen 0 times out of 9. Scenarios 1–4 are included as positive controls.

## Verdict

The Skill beats the good prompt only if **both** hold:

1. on the data checks (K3–K7, K12) its pass rate is at least 10 percentage points higher than B's;
2. on no other criterion (K1, K2, K8–K11) does it pass 2 or more runs fewer than B.

Otherwise: do not publish.

The baseline prompt does not mention an import preview (K7) or a copy before migrating (part of K4b). The margin is therefore also reported **without K4 and K7**, so readers can see how much of it comes from things the prompt never asked for.

## Known limits of this design

- Agent contexts in a coding environment are not the Claude app.
- One model. Three repetitions per cell: differences are indicative, not statistically significant.
- Chromium with phone emulation only: no Safari engine, no real phone.
- Graders are the same model as the builders. Blindness is partial: file names could hint that some builds share a source.
- The criteria come from the same brief as the Skill, so they measure "does it do what the brief wants", not "is it a good planner".

## Amendments

- 2026-12-26, before any grading: stopped after 2 repetitions instead of 3 to limit usage (24 runs instead of 36). One grader per scenario grades all 6 runs of that scenario. The verdict rule is unchanged.
- 2026-12-26: scenario 5 showed the Skill was chosen for scenario 3 in only 1 of 3 contexts. The description was reworded and scenario 5 repeated in fresh contexts. Both results are reported. The build runs were not affected: condition C is told to read the Skill.
- 2026-12-26: the comparison was then stopped to limit usage. 19 of the 24 remaining runs had written a reply; none was graded. **The verdict was not reached.** The README lists the smaller checks done instead, on condition C builds only.
- 2026-12-26, after an external review: the Skill now activates only when the person wants an app. Scenario 3 ("Help me organize my university exams and study sessions") doesn't name one, so it is no longer expected to activate the Skill. In a future comparison, use "Build me an app to organize my university exams and study sessions". The activation test has not been repeated with the new description.
- 2026-12-26: published as an early version without a verdict. The "do not publish" rule above was not applied because the comparison was never graded. No claim is made that the Skill beats a good prompt.
