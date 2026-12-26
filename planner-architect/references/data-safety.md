# Data safety protocol

`assets/data-core.js` carries out rules 1–6. The config, the screens and rules 7–9 are up to you.

## Rules

1. The data format has a version, stored with the data. **Any** change to stored fields raises `schemaVersion` by one, even adding an optional field.
2. Each new version needs a `migrations[n]` and a `fixtures[n]`; keep all earlier ones forever, because someone may open the app, or import a backup, after skipping versions. A migration returns every record it received, keeps `id` and `updatedAt`, and never invents values: a missing due time becomes `null`, not "09:00". It declares what it touches, and data-core.js refuses everything else:

   ```js
   2: {
     changes: { tasks: ["category", "tags"] },  // fields added, changed or removed, by OLD list name
     renames: { tasks: "todos" },               // or ["todos", "archive"] when a list is split; deleted items follow
     creates: ["checkins"],                     // lists that receive items that did not exist before
     run: d => ({ todos: d.tasks.map(({ category, ...t }) => ({ ...t, tags: category ? [category] : [] })), checkins: [] }),
   }
   ```

   The code can't judge whether a **declared** change is right. The samples do: write the same items by hand in every version's format, and `check-data.mjs` compares them field by field. Examples that only exist from a later version on get an `id` starting with `new-`.
3. The safety copy and the new data are written in one step: either both or neither. If a migration fails, the old data stays as it was and the person is told.
4. An old copy of the app never writes to newer data. It can export, but not import or restore: the app must be updated first.
5. Export is one readable file with the version in it. Import checks the file, shows what would change, and writes only after an explicit choice. The safety copy holds what is really stored at that moment, including changes from another window. If something changed after the preview, nothing is written and a new preview is needed.
6. Merge: for the same item the newer change wins, and deletions count as changes.
7. The app shows the last backup date and reminds after 14 days with unsaved changes. The date means "the file was handed to the phone", and changes made after the export stay marked as not backed up. The first time, ask the person to check that it really is in Files or Downloads.
8. Install before entering data. On iPhone the installed app does not see what was typed in Safari. On Android an app installed from Chrome uses Chrome's storage, so clearing Chrome's site data erases the app too.
9. The data belongs to the web address. Before changing host, folder name or domain: export at the old address, import at the new one, check, and only then remove the old app.

Safety copies live in the same place as the data. They help after a bad update or import, not after a lost phone or a deleted app. Only a backup file kept elsewhere does.

## When something is wrong

Read-only states. Show the message in the person's language, block editing, and offer only what works.

| `store.status` | Tell the person | Export | Restore a copy | Import |
|---|---|---|---|---|
| `newer` | "This is an old copy of the app. Close it completely and open it again. If you still see this, publish the latest version." | yes | no | no, update first |
| `migration-failed` | "The update could not convert your data. Your data is untouched. Export a backup, then come back to the chat with this message." | yes | yes | replace only |
| `migration-failed`, export not available | "Your planner from the earlier app could not be read. It is still on the phone. Don't enter anything new and don't delete the app. Close it, open it again, and if this stays, come back to the chat." | **no**: there is nothing readable to save | if there is one | replace only, and warn that it hides the earlier app's data |
| `damaged` | "Part of the saved data is damaged. First save a rescue file, then restore the latest safety copy or import a backup." | rescue file, not a backup | yes | replace only |

After a successful restore or import the app works normally at once. The damaged data is kept as a safety copy too. Always show `store.error` below the message: it tells you what to fix.

## Updating an existing app

1. **Before anything else, tell the person to export a backup** from the app as it is now, and wait to publish until they have it. If the app has no export, say so, and offer to first publish a tiny update that only adds Export and changes no data.
2. Keep an untouched copy of the published files for `--previous`.
3. Read the old code. Note the database and store names, localStorage keys, every field of every record, the offline cache name and the file names.
4. Keep the web address and the names of `index.html`, the service worker file and `start_url`. Otherwise the installed icon opens an old or empty app.
5. **The app already uses data-core.js:** keep `appId`, raise `schemaVersion`, add the migration and the fixture, raise `RELEASE`.
6. **The app has its own storage:**
   - Add data-core.js with a new `appId`, different from the old database name.
   - Write `config.legacy = { read, convert, sample }`. `read` returns the old records exactly as stored, `null` when there is nothing, and throws when reading fails. `convert` turns them into version 1 data: the old shape plus `id` as text (keep the old number as text) and `updatedAt`. `sample` holds realistic records in the old format, for the check. None of them changes or deletes the old storage.
   - Look for the old database with `indexedDB.databases()` first: opening a name that does not exist creates it. Open it without a version number.
   - Do the change the person asked for as version 2, with a migration. Put the same records as in `sample`, plus a deleted one, in `fixtures[1]`, including empty and missing fields.
   - In `sw.js`, also delete the old app's cache by its exact name.
   - Old apps often number items 1, 2, 3. If the person used it on two devices, the same number means different items: tell them not to merge one device's backup into the other.
7. Run the check with `--previous`. If you can open a browser: load the old app, add items, swap in the new files at the same address, reload twice, compare every field.
8. Tell the person: publish, open the app, close it, open it again (once more if the old version still shows), check that everything is there. If something is missing: enter nothing new, keep the backup file, come back here.
