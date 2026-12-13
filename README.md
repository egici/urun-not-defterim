# Ürün Not Defterim (My Product Notebook)

A Chrome (Manifest V3) extension for keeping **private notes and reminders on any web page** — built for Amazon product research, works on any site. The user interface is in Turkish.

[Türkçe README](README.tr.md) · [Privacy](PRIVACY.md)

## Features

- **Notes per page** – on Amazon (and Keepa) product pages, records are keyed by the product's ASIN (the same product on different Amazon domains shares notes); on other sites by the page address without query string and `#fragment` (`url:` + origin + path).
- **Your notes on the page** – when you revisit a page that has records, a small badge ("📝 N kayıt") appears in the corner; click it to open a panel with your notes (with delete buttons). The panel is isolated in a closed shadow root — see [PRIVACY.md](PRIVACY.md#notes-shown-on-web-pages--what-a-website-could-see) for what a web page can and cannot see.
- **Reminders (alarms)** – pick a date/time, optionally repeat, optionally attach a screenshot of the current tab. A desktop notification appears when due; clicking it opens a details window.
- **Import CSV / Excel** – choose a `.csv`/`.xlsx`/`.xls` file and it is imported immediately: the ASIN column is detected automatically (a column named `ASIN`, `asin`, `Asin`, `ASIN Sütunu`, `Product ID` or `ProductID`; otherwise the **first column**). There is no manual column picker. The other columns of each row are saved as a record for that ASIN; several rows with the same ASIN are all kept.
- **Export** – download all notes as a CSV file (`Kullanıcı, ASIN, Tarih, Not`). Cells that start with `=`, `+`, `-`, `@` are prefixed with `'` so spreadsheet apps don't run them as formulas.
- **Local only** – no account, no server, no tracking; data stays in `chrome.storage.local`. See [PRIVACY.md](PRIVACY.md).

## Install

**From a release zip (developer mode):**
1. Download `urun-not-defterim-<version>.zip` from the **Releases** page and unzip it.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the unzipped folder.

**From source:** clone this repository and load the folder with **Load unpacked**.

Works in Chrome and other Chromium browsers (Edge, Brave) that support Manifest V3.

## Permissions

`storage`, `activeTab`, `alarms`, `notifications`, `downloads`, plus a content script on `http(s)://*/*` to show your notes on the page (notes on any site are a core feature, so it cannot be limited to Amazon). Each one is explained in [PRIVACY.md](PRIVACY.md#permissions-and-why-they-are-needed).

## Development

There is no build step: the folder is the extension. Edit the files and press **Reload** on `chrome://extensions`.

Quick syntax check (Node.js):

```sh
for f in *.js; do node --check "$f"; done
```

Create a store/release zip (only the files the extension needs, `manifest.json` at the zip root):

```sh
zip -r urun-not-defterim.zip manifest.json *.html *.js *.css images LICENSE THIRD_PARTY_NOTICES.md
```

Layout: `manifest.json`; `background.js` (service worker: alarms, notifications); `page-key.js` (page key logic, shared); `content.js` (on-page badge/panel); `popup.*` (main UI); `alarm-details.*` (reminder window); `welcome.*` (first-run page); bundled `papaparse.min.js` and `xlsx.full.min.js` ([third-party notices](THIRD_PARTY_NOTICES.md)).

## Known limitations

- Reminders fire only while Chrome is running (or allowed to keep running in the background).
- Screenshots are stored in `chrome.storage.local`; many screenshots can approach the storage quota.
- "Open on Amazon" links from reminders point to `amazon.ca`.

## Contributing, security, license

- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)
- License: [MIT](LICENSE) © 2026 Yunus Emre Ekinci. Bundled libraries keep their own licenses (MIT, Apache-2.0) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
