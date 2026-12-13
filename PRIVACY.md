# Privacy Policy — Ürün Not Defterim

_Last updated: 2026-12-13_

**Short version: everything stays in your browser. The extension has no server, no analytics and sends nothing anywhere.**

## What is stored

All data is saved only in your browser's local extension storage (`chrome.storage.local`) on your own computer:

- notes and reminders (alarms) you create, linked to a page identifier (the Amazon ASIN found in the URL, or a short identifier derived from the page URL),
- the page title shown when you created a record,
- optional screenshots of the visible tab, taken only when you ask for one while setting an alarm,
- the name you type into the "İsminiz" field (used only as a column in your CSV export),
- the contents of a CSV/Excel file you choose to import (parsed locally).

## What is sent

Nothing. The extension's own code contains no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or remote scripts, and all libraries are bundled in the package. The only web addresses in the code are Amazon links (`amazon.ca/dp/<ASIN>`, `amazon.com.tr`) that open **only when you click** them (or when you click an alarm notification and the details window cannot be shown).

"Download all notes as CSV" saves a file to your computer through Chrome's download manager; it is not uploaded anywhere.

## Permissions and why they are needed

| Permission | Used for |
|---|---|
| `storage` | Saving your notes, alarms, imported file data and settings locally. |
| `activeTab` | Reading the URL/title of the current tab and taking a screenshot of it, only when you open the extension popup. |
| `alarms` | Scheduling your reminders. |
| `notifications` | Showing a reminder when it is due. |
| `downloads` | Saving the CSV export file. |
| Content script on `http://*/*`, `https://*/*` | Showing your own saved notes for the page you are visiting. It only reads the page URL and your local storage; it does not read or send page content. |

## Deleting your data

Delete individual records in the extension, or remove the extension (Chrome then deletes its local storage).

## Contact

Open an issue in this repository. For security problems see [SECURITY.md](SECURITY.md).
