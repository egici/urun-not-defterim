# Privacy Policy — Ürün Not Defterim

_Last updated: 2026-12-13 (version 2.9)_

**Short version: your data is stored only in your browser and the extension never sends it to any server. Notes that are shown on a web page are drawn inside that page, which has limits described below.**

## What is stored

All data is saved only in your browser's local extension storage (`chrome.storage.local`) on your own computer:

- notes and reminders (alarms) you create, linked to a page key: the Amazon/Keepa product ASIN found in the URL or, for other pages, the page address without its query string and `#fragment` (`url:` + origin + path, e.g. `url:https://example.com/some/page`) — so your local storage contains the addresses of the non-Amazon pages where you saved something,
- the page title shown when you created a record,
- optional screenshots of the visible tab, taken only when you ask for one while setting an alarm,
- the name you type into the "İsminiz" field (used only as a column in your CSV export),
- the contents of a CSV/Excel file you choose to import (parsed locally),
- after updating from 2.7/2.8: a one-time copy of the old records that were moved during the data migration (`backup-pre-2.9`) and a migration marker (see [CHANGELOG.md](CHANGELOG.md)).

## What is sent

The extension sends nothing to any server. Its own code contains no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or remote scripts, and all libraries are bundled in the package. The only web addresses in the code are links that open **only when you click** them: `amazon.ca/dp/<ASIN>` or the saved page address in the reminder window (also opened when you click a reminder notification and the details window cannot be shown), and `amazon.com.tr` on the welcome page.

"Download all notes as CSV" saves a file to your computer through Chrome's download manager; it is not uploaded anywhere.

## Notes shown on web pages — what a website could see

The content script runs on every `http`/`https` page so it can tell whether you saved something for that page (notes on any site are a core feature, not only Amazon). On a page that has records it shows only a small badge ("📝 N kayıt") in the corner. **The note text is drawn only after you click the badge**, and it is removed again when you close the panel.

Because the panel is drawn inside the web page, be aware of the following:

- The panel is placed in a *closed* shadow root. The page's own scripts cannot read it through the normal DOM (`document.body.innerText`, `querySelector(...)` and `element.shadowRoot` do not reveal it); this is checked by the end-to-end tests in [`tests/`](tests/README.md).
- This is a mitigation, not a guarantee. Browsers do not treat a shadow root as a security boundary. A page can see that the extension's element exists and that you click it, and a deliberately malicious page (or a browser bug) could in theory find another way to read what is displayed on that page while the panel is open.
- If that matters for a note, simply don't open the on-page panel on untrusted sites: every note is also available in the extension popup, which web pages cannot access.

The content script reads only the current page URL (to compute the page key) and your local extension storage. It does not read page text, links or forms.

## Permissions and why they are needed

| Permission | Used for |
|---|---|
| `storage` | Saving your notes, alarms, imported file data and settings locally. |
| `activeTab` | Reading the URL/title of the current tab and taking a screenshot of it, only when you open the extension popup. |
| `alarms` | Scheduling your reminders. |
| `notifications` | Showing a reminder when it is due. |
| `downloads` | Saving the CSV export file. |
| Content script on `http://*/*`, `https://*/*` | Showing the badge/panel with your own saved notes for the page you are visiting (see the section above). |

## Deleting your data

Delete individual records in the extension, or remove the extension (Chrome then deletes its local storage, including the migration backup).

## Contact

Open an issue in this repository. For security problems see [SECURITY.md](SECURITY.md).
