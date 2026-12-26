# Contributing

Data safety comes first: a planner with fewer features and reliable data beats the opposite.

## Before you open a pull request

Run all five from the repository folder. All must pass.

```
node planner-architect/scripts/check-data.mjs tests/demo-app --previous tests/old-app
node tests/mutation-check.mjs
python3 tests/browser_test.py
node planner-architect/scripts/check-data.mjs demo
python3 tests/demo_test.py
```

The `node` ones need Node 18 or later. The `python3` ones need `pip install playwright` and `playwright install chromium`. If you changed `assets/data-core.js`, copy it to `tests/demo-app/` and `demo/` first. If you changed anything in `demo/`, raise `RELEASE` in `demo/sw.js`, or installed copies keep the old version.

## Rules

- **A bug fix in `data-core.js` comes with a check in `check-data.mjs` that fails without it**, and an entry in `tests/mutation-check.mjs` that puts the bug back.
- Don't loosen a check to make it pass.
- `data-core.js` must keep opening data and backup files written by earlier releases.
- An instruction goes into `SKILL.md` only if it changes the result. Keep it well under 500 lines.
- Claims about phones or hosting need a link and the date you read it. Prefer Apple, WebKit, Google and the host itself. Say so when a source is weaker.
- Original content only. No personal data, logos or course material.
- Say what you did not test. A real phone, Android above all, is the test this project needs most.
