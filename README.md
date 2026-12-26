<p align="center">
  <img src="docs/images/banner.jpg" alt="Planner Architect, a Claude Skill: build your own planner app, without writing code. Four phone screens show Today, Habits, Tools and Settings." width="100%">
</p>

<h1 align="center">Planner Architect</h1>

<p align="center">
  <b>Tell Claude about your routine. Get a planner app for your phone.</b><br>
  Opens from the Home Screen, works offline, keeps your data on your phone.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-C8603A" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/status-early%20version-1B1A17" alt="Status: early version">
  <img src="https://img.shields.io/badge/coding-not%20needed-C8603A" alt="No coding needed">
</p>

<p align="center">
  <a href="#try-the-demo">Demo</a> ·
  <a href="#install">Install</a> ·
  <a href="#what-to-say-to-claude">What to say</a> ·
  <a href="#what-you-can-get">Features</a> ·
  <a href="#limits-to-know-first">Limits</a> ·
  <a href="#tests">Tests</a>
</p>

---

**Planner Architect is a Skill for [Claude](https://claude.ai)**: a folder of instructions and tools that teaches Claude to build one thing well. Here, that thing is a small personal planner, made for you and kept safe when you change it later. Claude replies in your language.

> [!NOTE]
> This is an early version. The demo has been tested in a desktop browser (Chromium) and tried by hand on one real iPhone. **It has not been tried on Android yet.**

## Try the demo

**[Open the demo on your phone](https://andreadesossi.github.io/planner-architect/demo/)**, then add it to your Home Screen:

- **iPhone:** in Safari, **Share > Add to Home Screen > Add**.
- **Android:** in Chrome, **⋮ > Install and create shortcut > Install**.

It starts empty. Tap **Add sample data** to fill it with invented tasks and habits, and remove them in **Settings** when you are done. What you type stays on your phone.

## How it works

<img src="docs/images/00-workflow.jpg" alt="From prompt to app: describe your routine, the skill generates the app, install it on the Home Screen, use it offline." width="100%">

<sub>The chat on the left is an example, shortened.</sub>

| Step | You | Claude |
|:-:|---|---|
| **1** | Describe the planner you want | Explains the limits and asks at most 3 questions |
| **2** | Wait | Builds the app and checks that your data would survive updates |
| **3** | Follow the steps to publish it for free | Guides you one action at a time |
| **4** | Add it to your Home Screen and use it | Changes it whenever you ask, keeping your data |

## Install

You need a Claude account with **code execution** turned on (**Settings > Capabilities**).

1. On this page, choose **Code > Download ZIP** and unzip it.
2. Inside, find the folder named `planner-architect` and compress **that folder** into a new ZIP. On a Mac: right-click > **Compress**. On Windows: right-click > **Compress to ZIP file**.
3. In Claude, upload the new ZIP:
   - if the sidebar shows **Plugins**: **Plugins > Add > Upload plugin**;
   - if the sidebar shows **Customize**: **Customize > Skills > + > Create skill > Upload a skill**.
4. Open a new chat and use one of the messages below.

Menu names change. If yours look different, see [Claude's guide to using skills](https://support.claude.com/en/articles/12512180-use-skills-in-claude).

<details>
<summary><b>Upload refused?</b></summary>
<br>

The ZIP must contain the `planner-architect` folder, and `SKILL.md` must be directly inside that folder:

```
planner-architect.zip
└── planner-architect/
    ├── SKILL.md
    ├── assets/
    ├── references/
    └── scripts/
```

The usual mistake is uploading the ZIP of the whole repository.

</details>

<details>
<summary><b>Using Claude Code?</b></summary>
<br>

From the unzipped repository folder:

```bash
mkdir -p ~/.claude/skills
cp -r planner-architect ~/.claude/skills/
```

Then start `claude` and type `/planner-architect`, or just describe the app you want.

</details>

## What to say to Claude

There are no commands to learn. Copy a message, change the details, send it. If Claude doesn't pick up the skill by itself, start with "Use the planner-architect skill".

**Build a planner**

```text
I want an app on my phone to keep track of my tasks and habits.
```

**Keep it minimal**

```text
I just need a simple to-do list app on my phone.
```

**Plan your studies**

```text
Build me an app to organize my university exams and study sessions.
```

**Ask for extra tools and a style**

```text
Build me a planner app with tasks, habits, a 25-minute focus timer and quick notes.
Dark background, terracotta accent.
```

**Change an app you already use** (export a backup first and attach the app's files)

```text
This is my planner app. Add tags to the tasks, without losing what I already have.
```

## What you can get

These are **real screenshots of the [demo](demo/)**, filled with invented sample data. The phone frame and the notes around it are added. Your app will look different, because it is built from what you ask.

### Today

<img src="docs/images/01-today.jpg" alt="Today screen of the demo: habit progress, a task list with times, and a bar to add a task." width="100%">

Always the first screen: today's tasks and habits, and a quick way to add a task. Tap a task to change its text, day or time.

### Habits

<img src="docs/images/02-habits.jpg" alt="Habits screen of the demo: completion of the week, current streak and seven days for each habit." width="100%">

One tap to check in. Every check-in is saved by day, so you can also fill in a day you forgot.

### Tools

<img src="docs/images/03-tools.jpg" alt="Tools screen of the demo: focus timer, quick note, streaks, daily reflection and backup." width="100%">

Extras such as a focus timer or quick notes are **added only if you ask**. So are goals, a calendar view and study planning.

### Settings

<img src="docs/images/04-settings.jpg" alt="Three demo screens: Settings, the preview shown before an import, and the calendar file." width="100%">

Export a backup file, import it with a preview, and go back to an automatic safety copy. The app can't send reminders, so it makes a file for your phone's calendar instead.

### Look

<img src="docs/images/05-looks.jpg" alt="Three demo screens in different looks: light terracotta, light green and dark blue." width="100%">

Ask for the style you like. The demo starts dark and can also follow the phone.

### At a glance

| Included | Only if you ask | Not possible here |
|---|---|---|
| Today screen, tasks, habits | Goals | Its own reminders |
| Works offline | Calendar view, calendar file | Home Screen widgets |
| Light and dark mode | Exams and study sessions | Accounts and sync between devices |
| Backup file, import with preview | Focus timer, notes | Teams, payments |
| Automatic safety copies | Your own colors and style | App Store and Google Play |

## Limits to know first

- **Your data lives only on your phone.** If you lose the phone or delete the app, it is gone unless you saved a backup file. Nothing makes data impossible to lose.
- **Install the app before typing anything in.** On iPhone, the Home Screen app doesn't see what you entered in Safari.
- **The app can't reliably send reminders.** The calendar file is the way around, but on iPhone no way of importing it is guaranteed.
- **On a free GitHub account the app's files are public.** Your planner data is not in them.

The reasons, with sources and dates, are in [phone-limits.md](planner-architect/references/phone-limits.md).

## Tests

Run on 2026-12-26:

| Test | What it covers | Result |
|---|---|:-:|
| `check-data.mjs` | Updates, damaged data, failed updates, wrong files, offline files | 35 of 35 |
| `mutation-check.mjs` | Puts 27 known bugs back, one at a time, to prove the checks notice | 27 of 27 |
| `browser_test.py` | Real browser storage: updating an old app, offline use, two windows, backup | 16 of 16 |
| `check-data.mjs` on the demo | The same data checks, on the app shown on this page | 31 of 31 |
| `demo_test.py` | Every function of the demo, small screens, large text, contrast, offline use | 21 of 21 |

**Tried by hand:** the demo on one iPhone, on 2026-12-26. No problems found.

**Not tested yet:** Android phones, automatic tests in Safari, and other Claude models. The demo follows the current instructions, but Claude built it while working on this repository, not from a single message in a normal chat.

**There is no evidence yet that this skill does better than a good prompt.** A comparison was planned and stopped early to limit usage, before anything was graded.

<details>
<summary><b>Results from the previous version</b></summary>
<br>

Not repeated since, so treat them as indicative. Apps were built by Claude Opus 5.6 with the skill.

| Test | Result |
|---|---|
| Finished builds passing the data check of that time | 6 of 6 |
| Builds for scenarios 1-3 opening at 320 px without errors or sideways scrolling | 5 of 5 |
| Old app with data updated by a build | 2 of 2 (one was a pilot) |
| Skill chosen when it should be / should not be | 12 of 12 / 0 of 9, with an earlier description |

Not checked across builds: contrast, touch target size, large text, number of questions. The scenarios and criteria are in [CRITERIA.md](tests/CRITERIA.md).

</details>

## What's in this repository

```
planner-architect/              the skill: this is the folder to upload
├── SKILL.md                    the instructions Claude follows
├── assets/data-core.js         the data module copied into every app
├── references/
│   ├── data-safety.md          data rules, and how to update an existing app
│   ├── phone-limits.md         iPhone and Android limits, with sources
│   └── publishing.md           publish, install, update, move
└── scripts/check-data.mjs      checks export, import and updates
demo/                           the app in the screenshots, ready to try
tests/
├── demo-app/                   a tiny app without design, only for the data tests
├── old-app/                    an older planner, to test taking over its data
├── CRITERIA.md                 pass/fail criteria
├── mutation-check.mjs
├── browser_test.py
└── demo_test.py                uses every function of the demo
docs/images/                    the pictures on this page
```

## Contributing

Ideas and bug reports are welcome. The most useful help right now is **trying it on a real phone**, Android above all, and saying what happened. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests.

## License

[MIT](LICENSE) © 2026 Andrea De Sossi. Independent project, not affiliated with, endorsed by or sponsored by Anthropic.
