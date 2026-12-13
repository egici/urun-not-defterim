# Contributing

Thanks for your interest! Keep changes small and focused.

1. Open an issue first for anything bigger than a small fix.
2. Load the folder as an unpacked extension (`chrome://extensions` → Developer mode → Load unpacked), test your change, and run `node --check` on changed `.js` files.
3. Do not add permissions, remote code or network requests without discussing it in an issue first — the extension's promise is that data stays local (see [PRIVACY.md](PRIVACY.md)).
4. Escape any user or file data before inserting it into HTML.
5. The UI is Turkish; English or Turkish issues/PRs are both welcome.

By contributing you agree that your contribution is licensed under the MIT License.
