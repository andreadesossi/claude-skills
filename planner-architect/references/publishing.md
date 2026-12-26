# Publish, install, update

Give these steps in the person's language, one action per line, with their real names filled in. Before recommending a host, check its current free terms on the pages below; if you can't, say they were last checked on 2026-12-26.

## Where

**GitHub Pages** by default: included in the free plan for **public** repositories, and files can be uploaded from the browser. A private repository needs a paid plan, and even then the site itself is public.
Terms: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits and https://docs.github.com/en/get-started/learning-about-github/githubs-plans (read 2026-12-26)
Say before they start: on a free account the app's **files are public**. Their planner data is not in those files; it stays on the phone. Put no names or personal details in the files. It is not meant for running a business or for passwords and card numbers. Limits a personal planner won't reach: 1 GB per site, 100 GB of traffic a month.

If they prefer another host: Netlify's free plan has monthly credits, each publish uses some, and sites pause when they run out (https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/).

## Publish (easiest on a computer)

1. Download the zip and unzip it.
2. Create a free account on github.com.
3. Top right: **+** → **New repository**. Give it a short name, for example `my-planner`. Choose **Public**. Turn on **Add README**. **Create repository**.
4. **Add file** → **Upload files**. Drag in the files that are **inside** the folder, not the folder. **Commit changes**.
5. **Settings** → **Pages**. Source: **Deploy from a branch**. Branch: **main**, folder: **/ (root)**. **Save**.
6. Wait: GitHub says it can take up to 10 minutes. The address is `https://NAME.github.io/my-planner/`.

## Install

**iPhone**: open the address in **Safari** → **Share** (it may be inside the page menu button) → **Add to Home Screen** → leave **Open as Web App** on → **Add**.

**Android**: open the address in **Chrome** → **⋮** next to the address bar → **Install and create shortcut** → **Install**. On some versions the entry is called **Add to Home screen**.

Sources, read 2026-12-26: Apple https://support.apple.com/guide/iphone/iphea86e5236/ios , Google https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid

Then, in this order:

1. Close the browser. From now on, open the app only from its icon.
2. Turn on airplane mode, open the app, check that it starts. Turn airplane mode off.
3. Add one test item, make a backup, and find the file in **Files** or **Downloads**.
4. Start using it.

## Update

1. In the app: **Export**. Find the file before going on.
2. To have the app changed: on github.com open the repository → **Code** → **Download ZIP**, and attach that zip in the chat.
3. When the new version is ready: same repository → **Add file** → **Upload files** → drag in **all** the new files → **Commit changes**.
4. Wait 10 minutes. Open the app, close it completely, open it again. If the old version still shows, do it once more.
5. Check that everything is there. If something is missing, enter nothing new and restore a safety copy or import the backup.

Never delete the Home Screen icon to update: it can delete the data.

## Move to another address

Export at the old address → publish at the new one → install the new icon → Import → **Replace** → check → only then delete the old app. Renaming the repository or the GitHub account changes the address too.
