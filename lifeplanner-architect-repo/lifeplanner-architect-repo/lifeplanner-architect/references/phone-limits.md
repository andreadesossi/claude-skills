# Phone limits

Every entry was checked on **2026-12-26**. If that is more than six months ago, look it up again before repeating it. Say "can" and "may" where the table does: no source promises how long a phone keeps web app data.

| Limit | What it means for the person | Source | Strength |
|---|---|---|---|
| On iPhone, a Home Screen app has its own storage, separate from Safari. | Install first, then enter data. | https://webkit.org/tracking-prevention/ and https://bugs.webkit.org/show_bug.cgi?id=181849 | Official |
| On Android, an app installed from Chrome uses Chrome's storage for that site. Clearing it clears the app. | Don't clear Chrome's site data without a backup. | https://web.dev/articles/webapks | Official (Google) |
| iPhone allows push notifications for Home Screen apps from iOS 16.4, sent through Apple's push service. | They need a server; this app has none. | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | Official |
| Chrome stopped developing its feature for scheduling notifications on the phone itself. | No own reminders on Android either. | https://developer.chrome.com/docs/web-platform/notification-triggers | Official (Google) |
| In an installed iPhone app, a download link can open a screen with no way back. | Files go through the share sheet instead. | https://bugs.webkit.org/show_bug.cgi?id=236943 | WebKit bug, reported 2022; closed there, tracked inside Apple |
| Chrome's share sheet refuses `.json` files. | On Android the backup is downloaded instead. | https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share | MDN: not among the usually shareable types |

## When can a phone delete the data?

Two different things are often mixed up.

**1. Safari's 7-day clean-up (tracking prevention).** Safari deletes what a website stored after 7 days of Safari use without a tap or key press on that site. The app's own address is **exempt when it runs from the Home Screen** (https://webkit.org/tracking-prevention/). Two cases are not covered:
- the planner is only used in a Safari tab, not installed;
- possibly, the manifest uses another display mode than `standalone` or `fullscreen`: an app with `minimal-ui` was reported to lose its data after a week, and a WebKit engineer advised switching (https://bugs.webkit.org/show_bug.cgi?id=232302, 2021, cause not confirmed).

**2. Everything else.** The exemption says nothing about these, on iPhone or Android:
- the phone runs short of space: the browser may remove whole sites, least recently used first (https://webkit.org/blog/14403/updates-to-storage-policy/ , https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria);
- the person deletes the icon. On iPhone this is reported to remove the app's data (third party: https://daftplug.com/blog/progressive-web-app-pwa/uninstall-pwa-iphone-android/). Apple's and Google's install pages don't say, so treat it as deleting the data;
- the person clears website data, resets, loses or replaces the phone;
- a fault in the system or the browser.

`navigator.storage.persist()` asks to be left out of the clean-up for space. The browser may say no, and yes is not a guarantee. It does not help with the other cases. Only a backup file kept elsewhere does.

## Reminders through the calendar

The app makes one `.ics` file; the phone's calendar sends the alerts. **On iPhone no way of importing it is guaranteed.** No current Apple page describing it was found, and reports disagree. Offer these as things to try, with one event first:

1. Share sheet → Mail → send it to yourself → open the attachment in Apple's Mail app and look for Add or Add All. Reported to work: https://www.keeper.sh/blog/add-ics-file-to-iphone-calendar . Reported not to, on iOS 26.1: https://discussions.apple.com/thread/256185914
2. Share sheet → Save to Files → tap the file. Some people only get a preview without an Add button.
3. Add the few important dates by hand in Calendar. This always works.

Never link to the `.ics` inside the app: on a real iPhone that left a white screen (developer report: https://github.com/boopuddin64-netizen/docmind/pull/12). On Android the file is downloaded; which calendar opens it depends on the phone. Not tested.

Imported events are a one-time copy: later changes in the app don't reach the calendar, and importing twice can create duplicates. Say so next to the button. In the file: a stable `UID` per item, a `VALARM`, times without `Z` so they stay local.
