# Changelog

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
