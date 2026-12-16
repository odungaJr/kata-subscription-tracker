# Kata

Every subscription you pay for, on one receipt.

Kata is a subscription tracker built as an installable web app (PWA). You list what you pay for,
see the real monthly and yearly cost by payment account, and decide what to keep, review or cut.
It can read an M-Pesa statement or a receipt email to find payments that repeat, and for each
service it shows how to cancel. It was built for Tanzania first, so amounts are in shillings and
the interface comes in English and Swahili.

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/01-receipt.png" width="230" alt="Subscriptions printed as a receipt with the monthly total"></td>
    <td><img src="docs/screenshots/02-statement-import.png" width="230" alt="M-Pesa statement import finding repeating payments"></td>
    <td><img src="docs/screenshots/03-receipt-email-import.png" width="230" alt="Reading a pasted receipt email"></td>
    <td><img src="docs/screenshots/07-how-to-cancel.png" width="230" alt="How to cancel a subscription"></td>
  </tr>
  <tr>
    <td align="center">Your receipt</td>
    <td align="center">Statement import</td>
    <td align="center">Receipt email import</td>
    <td align="center">How to cancel</td>
  </tr>
</table>

<img src="docs/screenshots/09-desktop.png" alt="Kata on a desktop browser: receipt and monthly totals">

All screenshots use the app's built-in sample statement and made-up entries, not real data.

## Local-first by design

Kata has no server and no account. Everything you type or import is stored in your browser's
IndexedDB on your own device and is read there. Statement PDFs and receipt emails are opened in
memory and are never uploaded. There is no analytics, no tracking and no third-party request at
runtime: fonts and every other asset ship with the app. Export your data to CSV whenever you like,
and one button erases all of it.

The trade-off is that your data lives on one device. Clearing the browser's site data, or losing
the phone, loses the list unless you exported it.

## Features

- **Receipt and 30-day views:** your subscriptions on a printed-receipt layout, and a ticket strip of
  what renews in the next 30 days.
- **Totals by account:** monthly and yearly totals split by card, M-Pesa, Mixx by Yas, Airtel Money,
  app store or bank.
- **Manual entry with presets:** about 30 common services (streaming, music, software, TV packages,
  internet bundles) pre-filled with a category, payment rail and cancel route. Prices are left out on
  purpose; you enter what you actually pay, fees included.
- **M-Pesa statement import:** open a Vodacom Tanzania M-Pesa statement PDF, including
  password-protected ones. Kata reads the transactions and suggests payments that repeat weekly,
  monthly, quarterly or yearly. Nothing is added until you confirm it.
- **Email receipt import:** paste a receipt, open a saved `.eml`, PDF, `.txt` or `.html` file, or
  (on Android, with the app installed) share an email straight to Kata. The reader suggests the
  service, amount, currency, date and billing cycle, and shows the line it took the amount from.
  Email HTML is never rendered; it is converted to plain text.
- **Keep, review or cut:** mark each item, follow its cancel route (a link, steps, "just stop
  paying" for prepaid packages, or a drafted cancellation message in English or Swahili), and
  confirm when it is done.
- **CSV export and full erase.**
- **Works offline** once installed.

## Tech stack

React 19 and TypeScript, built with Vite. Dexie for IndexedDB, pdf.js for reading PDFs,
vite-plugin-pwa (Workbox) for the service worker and install manifest, and Vitest with Testing
Library and jsdom for tests. Fonts are self-hosted through Fontsource.

## Run it

You need Node.js 22 or later.

```bash
npm ci              # install exact versions from the lockfile
npm run dev         # local dev server
npm test            # unit and app tests
npm run typecheck   # TypeScript check only
npm run build       # type-check and production build into dist/
npm run preview     # serve the production build locally
```

`npx vite build --mode claude` makes a sandbox preview build in `dist-claude/` with relative paths,
no service worker and CSV copied to the clipboard. It exists for an embedded preview that blocks
service workers and downloads; you do not need it to run or host Kata.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/lib/db.ts` | IndexedDB store: subscriptions, accounts, dismissed import suggestions |
| `src/lib/pdf.ts` | Opens a PDF in memory with pdf.js, with size, page and density limits |
| `src/lib/parsers/mpesa-tz.ts` | Turns M-Pesa statement lines into transactions |
| `src/lib/recurrence.ts` | Finds payments that repeat on a weekly, monthly, quarterly or yearly rhythm |
| `src/lib/email/` | Receipt reading on the device: MIME parsing, HTML to plain text, the receipt reader |
| `src/lib/share.ts`, `public/share-target-sw.js` | Android share menu and desktop "Open with Kata" for `.eml` files |
| `src/lib/presets.ts` | Common services and their cancel routes |
| `src/lib/i18n.ts` | English and Swahili strings |
| `src/lib/sample.ts` | A fictional statement for the "Try a sample" button and tests |
| `src/components/` | Receipt, tickets, totals, forms, import screens and data controls |
| `public/_headers` | Security headers for hosts that read a `_headers` file (Cloudflare Pages, Netlify) |

## Security

The app has been through an internal security review: an offensive test of the statement import,
CSV export, data erase and email receipt reader, with fixes applied and covered by tests. The
current protections include:

- React escaping for everything shown on screen; email HTML is scanned to plain text and never
  inserted into the page.
- Size, page, part and nesting limits on PDFs and emails, with timing tests against crafted input.
- CSV export that neutralises spreadsheet formulas.
- Input limits on names and amounts.
- Erase removes the whole database and local settings.
- A strict Content Security Policy and related headers in `public/_headers`.
- No runtime dependency with a known advisory (`npm audit --omit=dev`).

### Known gaps

- **No app lock and no encryption at rest yet.** Anyone who can open the browser on your device
  can read your list. This is the next security feature on the list.
- **Not yet tested in a real browser on real phones.** The tests run in Node with jsdom. The
  security headers, offline install and update flow need a real-browser check before launch.
- **The M-Pesa parser has only been tested on constructed statements**, not on real Vodacom
  Tanzania exports. Expect fixes once it meets real files.
- **Sharing from the Gmail Android app is untested on a device.** The share target follows the Web
  Share Target spec, which works in Chrome on Android, desktop Chrome and Edge, and Samsung
  Internet, but not in Safari or Firefox.
- **Cancel routes are unchecked.** Every route is marked unverified until a person confirms it
  against the provider's current process.
- **The Swahili text needs a review by a native speaker.**
- **New versions wait for all Kata tabs to close** before they take over; there is no "update now"
  button yet.
- `npm audit` reports moderate advisories in build-time dependencies (`glob`, `minimatch` via the
  PWA tooling). They do not ship in the app.

To report a security problem, please use GitHub's private vulnerability reporting on this
repository rather than opening a public issue.

## Contributing

Issues and pull requests are welcome. Run `npm run typecheck` and `npm test` before you open a
pull request, and add a test for any parser or reader change. A few rules keep Kata's privacy
promise intact:

- Never send statement contents, subscriptions or account details to any server or analytics tool.
- Store at most a card's last four digits; never a full number, expiry date or security code.
- No third-party requests at runtime: bundle fonts and assets with the app.
- Use fictional data in tests and samples. Never commit a real statement, receipt, phone number or
  account number, even a redacted one.

## Licence

Kata is released under the Apache License 2.0. See [LICENSE](LICENSE) for the full text.
