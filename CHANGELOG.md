# Changelog

## [2.9] - 2026-12-13

### Fixed
- **Notes leaking across websites.** For pages without an Amazon/Keepa ASIN, 2.7–2.8 used the first 10 characters of base64(URL) as the page key. That prefix is identical for every `https` address (`aHR0cHM6Ly`), so a note saved on one site appeared on all others. Pages are now keyed by the full normalized address (`url:` + origin + path; query string and `#fragment` ignored). Amazon/Keepa product pages keep the ASIN key, so ASIN notes and spreadsheet matching are unchanged.
- Importing a spreadsheet with several rows for the same ASIN saved only one row while the success message counted all of them (parallel read-modify-write race). All rows are now kept (added to the same product) and the message reports the real number of rows, products and skipped rows.
- `showStatus is not defined` errors in the popup (saving your name, alarm history actions).
- Broken emoji characters in the on-page panel and in reminder notifications.
- The reminder window's "open" button now opens the saved page for non-Amazon records instead of a wrong Amazon link.
- ASIN page keys are used only on Amazon marketplace hosts (`amazon.com`, `.ca`, `.com.tr`, `.co.uk`, `.de`, … and subdomains such as `www.`/`smile.`) and `keepa.com`. Before, any site with a `/dp/<ASIN>`-style URL was keyed by the ASIN and could show (or detect) that product's notes.
- CSV export wrote only the values of notes containing `: ` (e.g. `Fiyat: 25` became `25`). The full note text is exported again, and importing an exported file restores every note exactly (multi-line text, commas and quotes included).
- Storage write errors (e.g. storage quota full) were ignored and the popup reported success. Saving notes, alarms, your name, deletions and imports now show an error instead, and the import message counts only rows that were really saved.
- Deleting a migrated (legacy) record asked for confirmation twice and then tried to delete a non-existent record; each delete button now has exactly one handler.
- One-time reminders disappeared from the alarm history once they had fired. They now stay in the history, marked "(çaldı)". If the notification cannot be shown, the reminder is still recorded.
- Alarm ids in the popup's alarm history are escaped in HTML attributes; the reminder window no longer renders the imported file data twice; the welcome page shows the real version (from the manifest) instead of "Versyon 1.2".
- Spreadsheet imports upper-case 10-character ASIN values so they match the key used on Amazon pages.
- Deleting an older alarm record of a page cancelled the page's current (newer) alarm. A new alarm now stores the id of its record (`recordId`), and deleting a record cancels the scheduled alarm only if it belongs to that record (alarms from older versions are matched by their exact scheduled time). Alarm names are unchanged.
- Deleting a record removes exactly that record; before, every record sharing its id was deleted.

### Data migration (automatic, on update)
- Records saved under the old broken keys cannot be linked back to their page (the original address was never stored). Only keys that are the base64 of a URL scheme (`aHR0cHM6Ly…` = `https://`, `aHR0cDovL…` = `http://`, and `file://`, `chrome://`, `about:` …) are treated as old keys; any other key (for example a lower-case ASIN from an earlier import) is left untouched. On the first start of 2.9 they are **moved, not deleted**, into a "legacy" bucket shown in the popup under **"Eski sürümden taşınan kayıtlar"** and included in the CSV export (key `legacy`). A full copy of every moved key is kept in local storage as `backup-pre-2.9`. The new data, the backup and the "done" flag are written in one step before anything is removed; if that write fails (e.g. storage full), nothing is deleted and the migration is retried on the next start. Old reminders stay where they are and keep firing. ASIN-keyed data needs no migration.
- Records moved from different old keys could share the same id. Each moved record now gets a unique id (`<old id>-<short hash of the old key>`; the old id is kept as `originalId`). Data already migrated by a pre-release 2.9 build is fixed once (duplicate ids renamed, nothing deleted; flag `legacy-ids-unique-2.9-done`).

### Security / privacy
- The on-page panel is now rendered inside a **closed shadow root** and all text is inserted with `textContent`, so page scripts cannot read your notes through the normal DOM.
- The panel no longer pops up automatically with your notes: a small badge ("📝 N kayıt") is shown and the note text appears only after you click it.
- The content script no longer watches the page's links (hover/click listeners) or observes DOM changes; it only reads the page URL.
- CSV export: cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` to prevent formula injection in Excel/LibreOffice/Sheets; cells that already start with `'` get one more `'`, so the round trip is exact (`'=ABC` → `''=ABC` → `'=ABC`). Import removes exactly one leading `'`, and only for files in the extension's own export format (Kullanıcı, ASIN, Tarih, Not); other files are imported as they are.
- PRIVACY.md rewritten to describe precisely what a web page can and cannot see.

### Changed
- SheetJS upgraded from 0.18.5 to **0.20.3** (official build from cdn.sheetjs.com; 0.18.5 is affected by published advisories). THIRD_PARTY_NOTICES.md now contains the full Apache-2.0 license text.
- Removed the unused `content.css` (it was injected into every page but styled nothing).
- New shared file `page-key.js` (page-key logic used by the content script, popup, reminder window and service worker).
- Added end-to-end tests (`tests/`, Playwright + Chromium; see `tests/README.md`). They are not included in the store package.

## [2.8] - 2026-12-13
First open-source release.

### Security
- Notes, alarm texts and imported spreadsheet values are now HTML-escaped before being shown on web pages (on-page panel), in the alarm details window and in the popup alarm list. Previously a crafted note or spreadsheet cell could inject HTML/script into the page where the panel was shown.

### Fixed
- Deleting an alarm from the on-page panel threw an error because content scripts cannot use `chrome.alarms`; the panel now asks the background service worker to cancel the alarm.

### Changed
- Permissions reduced to what the code uses: removed `scripting` (never used), `tabs` (`activeTab` already covers reading the current tab's URL/title and taking a screenshot from the popup) and `windows` (not a valid permission; `chrome.windows.create` needs none).
- Removed `web_accessible_resources`: no web page needs to load the extension's files, so they are no longer exposed to every site.
- Removed unused development files (`popup_backup.js`, `popup_new.js`, `test.html`).

## [2.7]
- Last private version (notes, alarms with screenshots, CSV/Excel import, CSV export, alarm history).
