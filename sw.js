// Network-first for our own files (so updates arrive), cache fallback for offline use.
// Bump VERSION only if you change the precache list.
const VERSION = 'v25';
const CACHE = `chit-tracker-${VERSION}`;
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/calc.js', 'js/config.js', 'js/decision.js', 'js/decision-view.js', 'js/dom.js', 'js/months-view.js', 'js/charts.js', 'js/payees.js', 'js/report.js', 'js/report-view.js', 'js/tax.js', 'js/payment-row.js',
  'js/categories.js', 'js/sms.js', 'js/spending.js', 'js/savings.js', 'js/spend-forms.js', 'js/spend-view.js', 'js/spend-messages-view.js', 'js/spend-save-view.js', 'js/spend-ui.js', 'js/spend-daily-view.js', 'js/spend-groups-view.js', 'js/nav.js',
  'js/drive.js', 'js/settings-view.js', 'js/store.js', 'js/version.js', 'js/update.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // never touch Google calls
  if (url.search) return; // version checks etc. go straight to the network, never cached
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
