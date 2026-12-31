import { h, money, pct, fmtDate, toast, openForm, confirmDialog, stat } from './dom.js';
import { summarize, portfolio, rows, entryOf, installmentOf, todayISO, frequencyOf, frequencyText, dueDate, scheduledDate, paidDividend, trackFromOf, currentAuctionOf } from './calc.js';
import { load, save, newId } from './store.js';
import { decisionCard } from './decision-view.js';
import { settingsView } from './settings-view.js';
import { monthsView, scrollToThisMonth } from './months-view.js';
import { reportView } from './report-view.js';
import { spendView } from './spend-view.js';
import { DEFAULT_PAYEE, ownerIdOf, payeeIdOf, payeeList, payeeName } from './payees.js';
import { paymentRow, earlierRow } from './payment-row.js';
import { APP_VERSION } from './version.js';
import { hardRefresh, watchForUpdates } from './update.js';

let db = load();
let chitTab = 'auctions';
let backTo = '#/chits';   // where a chit page's Back goes: the page you opened it from (Home, Month Report, Chit List)
const root = document.getElementById('app');
const persist = () => { save(db); render(); };

// ---------- forms ----------
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const FREQUENCIES = [1, 2, 3, 4, 5, 6, 12];

/** Form fields for a chit. The frequency list also keeps an unusual value an older chit may already have. */
/** "Auction 9 of 20 (5 Sep 2026)": where today falls, to help picking the auction to start tracking from. */
function todayText(v) {
  if (!v.startDate || !v.members || v.members < 3) return '—';
  const chit = { members: v.members, startDate: v.startDate, frequency: v.frequency || 1, entries: {} };
  const n = currentAuctionOf(chit);
  return `Auction ${n} of ${v.members} (${fmtDate(dueDate(chit, n))})`;
}

/** The auction you took the chit at (a winner marked "Me"), or null. */
const takenAtOf = (chit) => Number(Object.keys(chit.entries ?? {}).find((m) => chit.entries[m].winner === 'me')) || null;

/** Marks auction k as the one you took (and clears any other), so a single form field replaces ticking every old month. */
function setTakenAt(chit, k) {
  for (const [m, e] of Object.entries(chit.entries)) {
    if (e.winner !== 'me' || Number(m) === k) continue;
    delete e.winner;
    if (!Object.keys(e).length) delete chit.entries[m];
  }
  if (k != null) (chit.entries[k] ??= {}).winner = 'me';
}

const chitFields = (current, people) => {
  const options = people.map((p) => ({ value: p.id, label: p.name }));
  return [
    { key: 'name', label: 'Chit name', required: true },
    { key: 'owner', label: 'Owner', type: 'select', options },
    { key: 'payee', label: 'Payee (pays for it)', type: 'select', options, follows: 'owner' },
    { key: 'agent', label: 'Agent / foreman' },
    { key: 'value', label: 'Chit value (₹)', type: 'number', required: true, min: 1 },
    { key: 'members', label: 'Members (= number of auctions)', type: 'number', required: true, min: 3, step: 1 },
    { key: 'startDate', label: 'Auction 1 date (agent takes the pot)', type: 'date', required: true },
    {
      key: 'frequency', label: 'How often is the auction?', type: 'select', numeric: true,
      options: [...new Set([...FREQUENCIES, current])].sort((x, y) => x - y)
        .map((n) => ({ value: n, label: cap(frequencyText(n)) })),
    },
    { key: 'trackFrom', label: 'Start tracking from auction (1 = I have all the history)', type: 'number', min: 1, step: 1 },
    { key: 'today', label: 'Today falls on (no history? start from this one)', type: 'output', derive: todayText },
    { key: 'takenAt', label: 'I already took this chit at auction (empty = not yet)', type: 'number', min: 2, step: 1 },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
};

const WINNERS = [
  { value: 'other', label: 'Someone else' },
  { value: 'me', label: 'Me' },
];

async function deleteChit(chit) {
  const sure = await confirmDialog({
    title: `Delete "${chit.name}"?`,
    message: 'This removes the chit with all its payments and bids. It can not be undone.',
    confirmLabel: 'Delete chit',
  });
  if (!sure) return;
  db.chits = db.chits.filter((c) => c.id !== chit.id);
  location.hash = '#/chits';
  persist();
}

async function addOrEditChit(chit) {
  const isNew = !chit;
  const values = { ...(chit ?? { startDate: todayISO() }), frequency: chit ? frequencyOf(chit) : 1,
    trackFrom: chit ? trackFromOf(chit) : 1, takenAt: chit ? takenAtOf(chit) : null,
    owner: chit ? ownerIdOf(chit) : DEFAULT_PAYEE, payee: chit ? payeeIdOf(chit) : DEFAULT_PAYEE };
  const res = await openForm({
    title: isNew ? 'New chit' : 'Edit chit', fields: chitFields(values.frequency, payeeList(db)), values,
    extra: isNew ? [] : [{ label: 'Delete', danger: true, run: () => deleteChit(chit) }],
  });
  if (!res) return;
  const { trackFrom, takenAt, ...fields } = res;      // form switches that are stored in their own way
  if (trackFrom != null && (trackFrom < 1 || trackFrom > fields.members)) return toast(`Start tracking from an auction between 1 and ${fields.members}.`);
  if (takenAt != null && (takenAt < 2 || takenAt >= fields.members)) return toast(`You can only take the chit at an auction between 2 and ${fields.members - 1}.`);
  const target = isNew ? { id: newId(), entries: {} } : chit;
  delete target.trackFrom;
  Object.assign(target, fields, trackFrom > 1 ? { trackFrom } : {});
  setTakenAt(target, takenAt);
  if (isNew) db.chits.push(target);
  persist();
}

async function editMonth(chit, n) {
  const row = rows(chit)[n - 1];
  const e = entryOf(chit, n);
  const isAuction = n > 1 && n < chit.members;
  const nextBefore = n < chit.members ? dueDate(chit, n + 1) : null;   // to keep it in place if only this auction moves
  const entryFrom = (v) => ({
    ...(v.bid != null && { bid: v.bid }), winner: v.winner,
    paid: v.paid || v.paidOverride != null, ...(v.paidOverride != null && { paidOverride: v.paidOverride }),
  });
  const dividendNow = (v) => {
    if (v.bid == null && v.paidOverride == null) return '—';
    return money(rows({ ...chit, entries: { ...chit.entries, [n]: entryFrom(v) } })[n - 1].myDividend);
  };
  const fields = [
    { key: 'auctionDate', label: 'Date', type: 'date' },
    ...(nextBefore ? [{ key: 'moveLater', label: 'Move later auctions', type: 'checkbox' }] : []),
    ...(isAuction ? [
      { key: 'bid', label: 'Bid value', type: 'number', min: 0 },
      { key: 'winner', label: 'Winner', type: 'select', options: WINNERS },
    ] : []),
    ...(row.tracked ? [
      { key: 'paid', label: 'Paid', type: 'checkbox' },
      { key: 'paidOverride', label: 'Paid amount', type: 'number', min: 0 },
    ] : []),
    ...(isAuction ? [{ key: 'dividend', label: 'Dividend', type: 'output', derive: dividendNow }] : []),
  ];
  const res = await openForm({
    title: `Auction ${n} · ${fmtDate(row.due)}`, fields, focusFirst: false,
    values: { ...e, auctionDate: row.due, winner: e.winner ?? 'other', moveLater: true },   // the date field shows the current date, so the calendar opens on it
    extra: [{ label: 'Clear', run: () => { delete chit.entries[n]; persist(); } }],
  });
  if (!res) return;
  if (res.bid != null && res.bid > chit.value) return toast('Bid can not be more than the chit value.');
  const alreadyMine = Object.keys(chit.entries).find((m) => Number(m) !== n && chit.entries[m].winner === 'me');
  if (res.winner === 'me' && alreadyMine) return toast(`You already took this chit in auction ${alreadyMine}.`);
  if (res.paidOverride != null) res.paid = true;   // typing what you paid means you paid
  if (res.winner === 'other' && res.bid == null) res.winner = null;       // "Someone else" is only a default until a bid is entered
  const moveLater = res.moveLater;
  delete res.moveLater;                                                      // a form switch, not data
  if (!res.auctionDate || res.auctionDate === scheduledDate(chit, n)) res.auctionDate = null;   // only keep a date you changed
  const clean = Object.fromEntries(Object.entries(res).filter(([, v]) => v !== null && v !== '' && v !== false));
  if (Object.keys(clean).length) chit.entries[n] = clean;
  else delete chit.entries[n];
  if (nextBefore && !moveLater && dueDate(chit, n + 1) !== nextBefore) (chit.entries[n + 1] ??= {}).auctionDate = nextBefore;
  persist();
  const dividend = paidDividend(chit, n);
  if (dividend != null) toast(`Dividend ${money(dividend)}`);
}

function togglePaid(chit, n) {
  const e = (chit.entries[n] ??= {});
  if (e.paid) { delete e.paid; delete e.paidOverride; }
  else e.paid = true;
  if (!Object.keys(e).length) delete chit.entries[n];
  persist();
}

// ---------- views ----------
const netTone = (n) => (n > 0 ? 'good' : n < 0 ? 'bad' : '');

/** A chit's name (with a chevron) that opens its page with all the auctions; `sub` is the small line under it. */
const chitLink = (chit, sub) => h('a', { class: 'chit-link', href: `#/chit/${chit.id}` }, h('strong', {}, `${chit.name} ›`), h('small', {}, sub));

function dashboardView() {
  const p = portfolio(db.chits);
  return h('section', {},
    h('div', { class: 'hero' },
      h('span', { class: 'label' }, 'Net position'),
      h('strong', { class: 'big' }, money(p.net)),
      h('div', { class: 'hero-row' },
        h('div', {}, h('span', { class: 'label' }, 'Paid so far'), h('b', {}, money(p.totalPaid))),
        h('div', {}, h('span', { class: 'label' }, 'Prize received'), h('b', {}, money(p.totalPrize))))),
    nextAuctions(),
    p.upcoming.length > 0 && h('h2', {}, 'Next dues'),
    h('ul', { class: 'list' }, p.upcoming.slice(0, 5).map(({ chit, due, overdue }) =>
      h('li', { class: overdue ? 'overdue' : '' },
        chitLink(chit, `Auction ${due.month}`),
        h('span', {}, h('strong', {}, money(due.amount)), h('small', {}, `${overdue ? 'Overdue · ' : ''}${fmtDate(due.date)}`))))),
    db.chits.length === 0 && emptyChits());
}

const emptyChits = () => h('div', { class: 'empty-card' },
  h('strong', {}, 'No chits yet'),
  h('p', {}, 'Add your first chit to start tracking payments and see if taking it early is worth it.'),
  h('button', { class: 'btn primary', onclick: () => addOrEditChit() }, '+ Add chit'));

/** Chit List: every chit, as cards. */
function chitListView() {
  return h('section', {},
    h('div', { class: 'page-head' },
      h('h1', {}, 'Chit List'),
      db.chits.length > 0 && h('button', { class: 'btn primary small', onclick: () => addOrEditChit() }, '+ Add chit')),
    h('p', { class: 'sub' }, db.chits.length ? `${db.chits.length} chit${db.chits.length === 1 ? '' : 's'}. Tap one to see its auctions.` : null),
    db.chits.length === 0 && emptyChits(),
    h('ul', { class: 'cards' }, db.chits.map(chitCard)));
}

/** One quick action per chit: the next auction whose bid is not recorded yet. */
function nextAuctions() {
  const items = db.chits
    .map((chit) => ({ chit, n: summarize(chit).auctionMonth }))
    .filter((x) => x.n != null)
    .map((x) => ({ ...x, date: dueDate(x.chit, x.n) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!items.length) return null;
  return h('div', {},
    h('h2', {}, 'Update next auction'),
    h('ul', { class: 'list' }, items.map(({ chit, n, date }) =>
      h('li', { class: date < todayISO() ? 'overdue' : '' },
        chitLink(chit, `Auction ${n} · ${fmtDate(date)}`),
        h('button', { class: 'btn primary small', onclick: () => editMonth(chit, n) }, 'Enter bid')))));
}

/** "Father" when the owner also pays, else "Owner Father · Payee Me". */
function whoText(chit) {
  const owner = payeeName(db, ownerIdOf(chit));
  const payee = payeeName(db, payeeIdOf(chit));
  return owner === payee ? owner : `Owner ${owner} · Payee ${payee}`;
}

function chitCard(chit) {
  const s = summarize(chit);
  const taken = s.takenMonth != null && s.takenMonth < chit.members;
  return h('li', { class: 'card-item' },
    h('a', { class: 'card', href: `#/chit/${chit.id}` },
      h('div', { class: 'card-top' },
        h('strong', {}, chit.name),
        h('span', { class: `pill ${taken ? 'good' : ''}` }, taken ? `Taken in auction ${s.takenMonth}` : 'Not taken')),
      h('progress', { max: chit.members, value: s.paidCount }),
      h('small', { class: 'card-meta' }, `${whoText(chit)} · ${s.paidCount}/${chit.members} paid · ${money(installmentOf(chit))} per auction (${frequencyText(frequencyOf(chit))}) · value ${money(chit.value)}`)),
    h('button', { class: 'icon-btn', 'aria-label': `Delete ${chit.name}`, title: 'Delete chit', onclick: () => deleteChit(chit) }, ''));
}

const monthRow = (chit, r) => paymentRow(chit, r, { onEdit: () => editMonth(chit, r.n), onToggle: () => togglePaid(chit, r.n) });

const TABS = [['auctions', 'Auctions'], ['decide', 'Should I take it?']];

/** Offered when old auctions pile up as "overdue": the history is not needed, tracking can simply start today. */
function catchUpBanner(chit, all) {
  const late = all.filter((r) => r.tracked && !r.paid && r.due < todayISO());
  const k = currentAuctionOf(chit);
  if (trackFromOf(chit) > 1 || late.length < 2 || k < 2) return null;
  return h('div', { class: 'catch-up' },
    h('p', {}, `${late.length} earlier auctions show as overdue. No history handy? You do not have to enter it: start tracking from the auction you are at now, and the earlier ones are left out of every total.`),
    h('button', { class: 'btn small', onclick: () => { chit.trackFrom = k; persist(); } }, `Start tracking from auction ${k}`));
}

function chitView(chit) {
  const s = summarize(chit);
  const all = rows(chit);
  const earlier = all.filter((r) => !r.tracked);
  const start = trackFromOf(chit);
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([id, label]) =>
    h('button', {
      role: 'tab', class: 'tab', 'aria-selected': String(chitTab === id),
      onclick: () => { chitTab = id; render(); },
    }, label)));
  return h('section', {},
    h('div', { class: 'toolbar' },
      h('a', { href: backTo, class: 'back' }, '‹ Back'),
      h('div', { class: 'toolbar-actions' },
        h('button', { class: 'btn ghost small', onclick: () => addOrEditChit(chit) }, 'Edit'),
        h('button', { class: 'btn ghost danger small', onclick: () => deleteChit(chit) }, 'Delete'))),
    h('h1', {}, chit.name),
    h('p', { class: 'chit-value' }, 'Total chit value ', h('strong', {}, money(chit.value))),
    h('p', { class: 'sub' }, [`Owner: ${payeeName(db, ownerIdOf(chit))}`, `Payee: ${payeeName(db, payeeIdOf(chit))}`, chit.agent, `${chit.members} members`, cap(frequencyText(frequencyOf(chit))), `${money(installmentOf(chit))} per auction`, start > 1 && `Tracked from auction ${start}`].filter(Boolean).join(' · ')),
    h('div', { class: 'stats three' },
      stat('Paid', money(s.totalPaid)),
      stat('Received', money(s.totalPrize)),
      stat('Net', money(s.net), netTone(s.net))),
    h('p', { class: 'sub small' }, `Dividends got ${money(s.totalDividend)} · still to pay up to ${money(s.remainingExpected)} · XIRR ${pct(s.irr)}`),
    chit.notes && h('p', { class: 'notes' }, chit.notes),
    tabs,
    chitTab === 'decide'
      ? decisionCard(chit, db.chits.filter((c) => c.id !== chit.id))
      : [
        catchUpBanner(chit, all),
        s.auctionMonth != null && h('button', { class: 'btn primary block', onclick: () => editMonth(chit, s.auctionMonth) },
          `Update auction ${s.auctionMonth} (${fmtDate(dueDate(chit, s.auctionMonth))})`),
        h('ul', { class: 'months' }, all.filter((r) => r.tracked).map((r) => monthRow(chit, r))),
        earlier.length > 0 && h('details', { class: 'workings' },
          h('summary', {}, `Earlier auctions, not tracked (${earlier.length})`),
          h('p', { class: 'hint' }, 'No payments are counted for these. Tap one to type its bid or winner if you know it: it improves the take-or-wait advice.'),
          h('ul', { class: 'months' }, earlier.map((r) => earlierRow(chit, r, () => editMonth(chit, r.n))))),
      ]);
}

// ---------- router ----------
let updateReady = false;

// ---------- app shell: header + side nav (a slide-out drawer on phones) ----------
const setNav = (open) => {
  document.body.classList.toggle('nav-open', open);
  document.querySelector('.menu-btn')?.setAttribute('aria-expanded', String(open));
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setNav(false); });

const navLink = (href, label, current, ...extra) =>
  h('a', { href, class: 'nav-item', 'aria-current': current ? 'page' : null }, ...extra, h('span', {}, label));

// The Chit Fund group in the side menu: [link, label, routes that count as "here", icon]. A single chit's page belongs to the Chit List.
const CHIT_FUND_PAGES = [
  ['#/chits', 'Chit List', ['chits', 'chit'], 'ico-list'],
  ['#/expenses', 'Chit Payments', ['expenses'], 'ico-chart'],
  ['#/months', 'Month Report', ['months'], 'ico-cal'],
];
const inChitFund = (route) => CHIT_FUND_PAGES.some(([, , routes]) => routes.includes(route));
let chitFundOpen = true;   // whether the group is unfolded in the menu

function sideNav(route) {
  return h('nav', { id: 'sidenav', class: 'sidenav', 'aria-label': 'Main' },
    navLink('#/', 'Home', !inChitFund(route) && route !== 'settings' && route !== 'spending', h('i', { class: 'ico ico-home' })),
    navLink('#/spending', 'Expenses', route === 'spending', h('i', { class: 'ico ico-spend' })),
    h('details', { class: 'nav-group', open: chitFundOpen, ontoggle: (e) => { chitFundOpen = e.target.open; } },
      h('summary', { class: 'nav-item' }, h('i', { class: 'ico ico-wallet' }), h('span', {}, 'Chit Fund')),
      h('div', { class: 'nav-sub' }, CHIT_FUND_PAGES.map(([href, label, routes, icon]) =>
        navLink(href, label, routes.includes(route), h('i', { class: `ico ${icon}` }))))),
    navLink('#/settings', 'Settings & sync', route === 'settings', h('i', { class: 'ico ico-gear' })));
}

// fresh = opening a page (start at the top, or at this month); otherwise we just redrew after a change: stay where you were.
function render({ fresh = false } = {}) {
  const scrolled = window.scrollY;
  if (fresh && inChitFund(location.hash.split('/')[1])) chitFundOpen = true;   // arriving on one of its pages unfolds the group
  const [, route, id] = location.hash.split('/');
  const chit = db.chits.find((c) => c.id === id);
  let view;
  if (route !== 'chit') chitTab = 'auctions';
  if (route === 'settings') view = settingsView(db, (doc) => { db = doc; render(); }, persist);
  else if (route === 'expenses') view = reportView(db, render);
  else if (route === 'spending') view = spendView(db, { persist, saveOnly: () => save(db), rerender: render });
  else if (route === 'chits') view = chitListView();
  else if (route === 'months') view = monthsView(db.chits, { edit: editMonth, togglePaid });
  else if (route === 'chit' && chit) view = chitView(chit);
  else view = dashboardView();
  root.replaceChildren(...[
    updateReady && h('button', { class: 'update-banner', onclick: hardRefresh }, 'A newer version is ready. Tap here to update.'),
    h('header', { class: 'top' },
      h('button', { class: 'menu-btn', 'aria-label': 'Menu', 'aria-controls': 'sidenav', 'aria-expanded': 'false', onclick: () => setNav(!document.body.classList.contains('nav-open')) }, h('i', { class: 'ico ico-menu' })),
      h('a', { href: '#/', class: 'brand' }, h('span', { class: 'logo' }, '₹'), 'Finance')),
    h('div', { class: 'shell' },
      sideNav(route),
      h('div', { class: 'scrim', onclick: () => setNav(false) }),
      h('main', { class: 'content' }, view, h('footer', { class: 'version' }, `Version ${APP_VERSION}`))),
  ].filter(Boolean)); // replaceChildren would print a literal "false" for the banner when there is no update
  setNav(false);
  if (!fresh) window.scrollTo(0, scrolled);
  else if (route === 'months') scrollToThisMonth();
  else window.scrollTo(0, 0);
}

window.addEventListener('hashchange', (e) => {
  const from = new URL(e.oldURL).hash || '#/';
  if (!from.startsWith('#/chit/')) backTo = from;
  render({ fresh: true });
});
render({ fresh: true });
watchForUpdates(() => { updateReady = true; render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
