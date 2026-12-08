/* Allfold — the small public pages the Worker serves.

   Google's OAuth consent screen will not publish an app without a home page and
   a privacy policy on a domain the owner controls, and the app has no website.
   These three pages are that site: static HTML, no scripts, no fonts, no
   third-party requests — a finance app's policy page has no business loading
   anything else.

   They are truthful to the build: the ledger stays on the device, sign-in is
   optional, and the only thing that leaves is a sealed backup to the user's own
   Drive app folder, if they ask for one. */

const STYLE = `
  :root { color-scheme: light dark; }
  body { margin: 0 auto; max-width: 38rem; padding: 2.5rem 1.25rem 4rem;
         font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
         color: #1d2433; background: #fff; }
  @media (prefers-color-scheme: dark) { body { color: #e8ecf4; background: #0b0e14; } }
  h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
  h2 { font-size: 1.05rem; margin: 2rem 0 .4rem; }
  p, li { margin: .5rem 0; }
  .muted { color: #667085; }
  @media (prefers-color-scheme: dark) { .muted { color: #9aa4b8; } }
  a { color: #2f6bff; }
`;

const CONTACT = 'solomonodonkor79@gmail.com';

function shell(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Allfold</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${title}</h1>
${body}
<p class="muted">Allfold · <a href="mailto:${CONTACT}">${CONTACT}</a></p>
</body>
</html>`;
}

const HOME = shell('Allfold', `
<p class="muted">A multi-currency wallet and investment tracker for iOS, Android and the web.</p>

<h2>What it does</h2>
<p>Every currency is its own ledger. Balances, transactions and totals are never
added across currencies. Where one figure is unavoidable it is labelled a
converted estimate, and the rate and its age are shown beside it.</p>

<h2>Where your data lives</h2>
<p>On your device. The ledger is encrypted at rest with a key held in the device
keystore. There is no account to create and no server holding your records.</p>

<h2>Prices</h2>
<p>Market prices and exchange rates come from free public feeds and are delayed,
not tick-by-tick. The app says so wherever a figure is shown.</p>

<p><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a></p>`);

const PRIVACY = shell('Privacy policy', `
<p class="muted">Last updated 6 December 2026.</p>

<h2>What Allfold stores, and where</h2>
<p>Your wallets, accounts, transactions, investments, budgets and settings are
stored on your device. On iOS and Android the ledger is encrypted at rest with a
key kept in the operating system's keystore; the key does not leave the device.
There is no Allfold account and no Allfold server that holds your records.</p>

<h2>What leaves your device</h2>
<ul>
  <li><strong>Market prices and exchange rates.</strong> Requests carry the ticker
  symbols and currency codes needed to price your holdings — never your balances,
  transactions or personal details. They go to this proxy, which reads Yahoo
  Finance, and to Twelve Data and a public exchange-rate feed.</li>
  <li><strong>Google Drive, only if you sign in and press backup.</strong> A sealed
  copy of your ledger is written to the app's own hidden folder in your Google
  Drive. The app can see that folder and nothing else in your Drive.</li>
  <li><strong>Nothing else.</strong> No analytics, no advertising, no tracking, no
  crash reporting, no third-party scripts.</li>
</ul>

<h2>Notifications</h2>
<p>Reminders are scheduled with your phone's own notification system. They are
worked out on the device; no notification content is sent anywhere.</p>

<h2>Keeping and deleting</h2>
<p>You can export your data at any time from Settings. Deleting the app, or using
Clear all data, removes the ledger from the device. A backup you made in Drive is
yours to delete in Drive.</p>

<h2>Children</h2>
<p>Allfold is not directed at children and collects no personal data from anyone.</p>

<h2>Contact</h2>
<p>Questions about this policy: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`);

const TERMS = shell('Terms of use', `
<p class="muted">Last updated 6 December 2026.</p>

<h2>What Allfold is</h2>
<p>A record-keeping tool. You enter your own figures and Allfold totals, converts
and charts them. It is not financial, tax or investment advice, and it does not
place orders or connect to a broker.</p>

<h2>Figures can be wrong</h2>
<p>Prices and exchange rates come from free public feeds and are delayed. A figure
can be stale, missing or wrong. Check anything you rely on against your bank or
broker.</p>

<h2>Your data is yours to keep</h2>
<p>Allfold stores your records on your device. Keep a backup. If you lose the
device, or clear its data, and you have no backup, the records are gone.</p>

<h2>No warranty</h2>
<p>Allfold is provided as it is, without warranty of any kind, to the extent the
law allows. The author is not liable for loss arising from its use.</p>

<h2>Contact</h2>
<p><a href="mailto:${CONTACT}">${CONTACT}</a></p>`);

/** The page for a path, or null when the path is not one of ours. `/` is the
    home page, because that is the URL a consent screen links to. */
export function pageFor(pathname) {
  switch (pathname) {
    case '/':
    case '/home': return HOME;
    case '/privacy': return PRIVACY;
    case '/terms': return TERMS;
    default: return null;
  }
}
