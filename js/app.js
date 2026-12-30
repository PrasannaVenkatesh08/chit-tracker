import { h, money, pct, fmtDate, toast, openForm } from './dom.js';
import { summarize, portfolio, rows, entryOf, installmentOf, todayISO } from './calc.js';
import { load, save, newId } from './store.js';
import { decisionCard } from './decision-view.js';
import { settingsView } from './settings-view.js';
import { APP_VERSION } from './version.js';
import { hardRefresh, watchForUpdates } from './update.js';

let db = load();
let chitTab = 'auctions';
const root = document.getElementById('app');
const persist = () => { save(db); render(); };

// ---------- forms ----------
const CHIT_FIELDS = [
  { key: 'name', label: 'Chit name', required: true },
  { key: 'agent', label: 'Agent / foreman' },
  { key: 'value', label: 'Chit value (₹)', type: 'number', required: true, min: 1 },
  { key: 'members', label: 'Members (= number of auctions)', type: 'number', required: true, min: 3, step: 1 },
  { key: 'startDate', label: 'Auction 1 date (agent takes the pot)', type: 'date', required: true },
  { key: 'frequency', label: 'Months between auctions (monthly = 1, every 4 months = 4)', type: 'number', required: true, min: 1, step: 1 },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

const WINNERS = [
  { value: '', label: 'Not recorded' },
  { value: 'other', label: 'Someone else' },
  { value: 'me', label: 'Me' },
];

async function addOrEditChit(chit) {
  const isNew = !chit;
  const res = await openForm({
    title: isNew ? 'New chit' : 'Edit chit', fields: CHIT_FIELDS, values: { frequency: 1, ...(chit ?? { startDate: todayISO() }) },
    extra: isNew ? [] : [{
      label: 'Delete', danger: true,
      run: () => {
        if (!confirm(`Delete "${chit.name}" and all its payments?`)) return;
        db.chits = db.chits.filter((c) => c.id !== chit.id);
        location.hash = '#/';
        persist();
      },
    }],
  });
  if (!res) return;
  if (isNew) db.chits.push({ id: newId(), entries: {}, ...res });
  else Object.assign(chit, res);
  persist();
}

async function editMonth(chit, n) {
  const row = rows(chit)[n - 1];
  const e = entryOf(chit, n);
  const isAuction = n > 1 && n < chit.members;
  const fields = [
    ...(isAuction ? [
      { key: 'bid', label: 'Lowest (winning) bid (₹)', type: 'number', min: 0 },
      { key: 'winner', label: 'Who won the auction?', type: 'select', options: WINNERS },
    ] : []),
    { key: 'paid', label: `I paid for this auction (expected ${money(row.expected)})`, type: 'checkbox' },
    { key: 'paidDate', label: 'Paid on', type: 'date' },
    { key: 'paidOverride', label: 'Amount actually paid, only if different (₹)', type: 'number', min: 0 },
  ];
  const res = await openForm({
    title: `Auction ${n} · ${fmtDate(row.due)}`, fields,
    values: { ...e, paidDate: e.paidDate ?? todayISO() },
    extra: [{ label: 'Clear', run: () => { delete chit.entries[n]; persist(); } }],
  });
  if (!res) return;
  if (res.bid != null && res.bid > chit.value) return toast('Bid can not be more than the chit value.');
  const alreadyMine = Object.keys(chit.entries).find((m) => Number(m) !== n && chit.entries[m].winner === 'me');
  if (res.winner === 'me' && alreadyMine) return toast(`You already took this chit in auction ${alreadyMine}.`);
  const clean = Object.fromEntries(Object.entries(res).filter(([, v]) => v !== null && v !== '' && v !== false));
  if (Object.keys(clean).length) chit.entries[n] = clean;
  else delete chit.entries[n];
  persist();
}

function togglePaid(chit, n) {
  const e = (chit.entries[n] ??= {});
  if (e.paid) { delete e.paid; delete e.paidDate; }
  else { e.paid = true; e.paidDate = todayISO(); }
  if (!Object.keys(e).length) delete chit.entries[n];
  persist();
}

// ---------- views ----------
const stat = (label, value, tone = '') =>
  h('div', { class: `stat ${tone}` }, h('span', { class: 'label' }, label), h('strong', {}, value));

const netTone = (n) => (n > 0 ? 'good' : n < 0 ? 'bad' : '');

function dashboardView() {
  const p = portfolio(db.chits);
  return h('section', {},
    h('div', { class: 'stats' },
      stat('Paid so far', money(p.totalPaid)),
      stat('Prize received', money(p.totalPrize)),
      stat('Net position', money(p.net), netTone(p.net))),
    p.upcoming.length > 0 && h('h2', {}, 'Next dues'),
    h('ul', { class: 'list' }, p.upcoming.slice(0, 5).map(({ chit, due, overdue }) =>
      h('li', { class: overdue ? 'overdue' : '' },
        h('a', { href: `#/chit/${chit.id}` }, `${chit.name} · auction ${due.month}`),
        h('span', {}, `${fmtDate(due.date)} · ${money(due.amount)}`)))),
    h('h2', {}, 'My chits'),
    db.chits.length === 0 && h('p', { class: 'empty' }, 'No chits yet. Tap "+ Add chit" to start.'),
    h('ul', { class: 'cards' }, db.chits.map(chitCard)),
    h('button', { class: 'btn primary block', onclick: () => addOrEditChit() }, '+ Add chit'));
}

function chitCard(chit) {
  const s = summarize(chit);
  const taken = s.takenMonth != null && s.takenMonth < chit.members;
  return h('li', {},
    h('a', { class: 'card', href: `#/chit/${chit.id}` },
      h('div', { class: 'card-top' },
        h('strong', {}, chit.name),
        h('span', { class: `pill ${taken ? 'good' : ''}` }, taken ? `Taken in auction ${s.takenMonth}` : 'Not taken')),
      h('progress', { max: chit.members, value: s.paidCount }),
      h('small', {}, `${s.paidCount}/${chit.members} paid · ${money(installmentOf(chit))} per auction · value ${money(chit.value)}`)));
}

function monthRow(chit, r) {
  const overdue = !r.paid && r.due < todayISO();
  const N = chit.members;
  let detail;
  if (r.n === 1) detail = 'Agent takes the pot';
  else if (r.n === N) detail = r.winner === 'me' ? `You take the full ${money(chit.value)}` : 'Last member takes the full pot';
  else if (r.bid == null) detail = 'Bid not recorded yet';
  else {
    detail = [`Bid ${money(r.bid)}`, r.winner === 'me' ? 'You won' : r.winner ? 'Someone else won' : null,
      r.myDividend ? `Dividend ${money(r.myDividend)}` : null].filter(Boolean).join(' · ');
  }
  return h('li', { class: r.paid ? 'paid' : overdue ? 'overdue' : '' },
    h('button', { class: 'row-btn', onclick: () => editMonth(chit, r.n) },
      h('span', { class: 'm' }, `Auction ${r.n}`),
      h('span', { class: 'a' }, money(r.paid ? r.paidAmount : r.expected)),
      h('span', { class: 'x' }, `${fmtDate(r.due)}${overdue ? ' · overdue' : ''} · ${detail}`)),
    h('button', {
      class: `paid-toggle ${r.paid ? 'on' : ''}`, 'aria-pressed': String(r.paid),
      'aria-label': `${r.paid ? 'Unmark' : 'Mark'} auction ${r.n} as paid`,
      onclick: () => togglePaid(chit, r.n),
    }, r.paid ? 'Paid' : 'Mark paid'));
}

const TABS = [['auctions', 'Auctions'], ['decide', 'Should I take it?']];

function chitView(chit) {
  const s = summarize(chit);
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([id, label]) =>
    h('button', {
      role: 'tab', class: 'tab', 'aria-selected': String(chitTab === id),
      onclick: () => { chitTab = id; render(); },
    }, label)));
  return h('section', {},
    h('div', { class: 'toolbar' },
      h('a', { href: '#/', class: 'back' }, '‹ Back'),
      h('button', { class: 'btn ghost small', onclick: () => addOrEditChit(chit) }, 'Edit')),
    h('h1', {}, chit.name),
    h('p', { class: 'sub' }, [chit.agent, `${chit.members} members`, `${money(installmentOf(chit))} per auction`].filter(Boolean).join(' · ')),
    h('div', { class: 'stats three' },
      stat('Paid', money(s.totalPaid)),
      stat('Received', money(s.totalPrize)),
      stat('Net', money(s.net), netTone(s.net))),
    h('p', { class: 'sub small' }, `Dividends got ${money(s.totalDividend)} · still to pay up to ${money(s.remainingExpected)} · XIRR ${pct(s.irr)}`),
    chit.notes && h('p', { class: 'notes' }, chit.notes),
    tabs,
    chitTab === 'decide'
      ? decisionCard(chit)
      : h('ul', { class: 'months' }, rows(chit).map((r) => monthRow(chit, r))));
}

// ---------- router ----------
let updateReady = false;

function render() {
  const [, route, id] = location.hash.split('/');
  const chit = db.chits.find((c) => c.id === id);
  let view;
  if (route !== 'chit') chitTab = 'auctions';
  if (route === 'settings') view = settingsView(db, (doc) => { db = doc; render(); });
  else if (route === 'chit' && chit) view = chitView(chit);
  else view = dashboardView();
  root.replaceChildren(
    updateReady && h('button', { class: 'update-banner', onclick: hardRefresh }, 'A newer version is ready. Tap here to update.'),
    h('header', { class: 'top' }, h('a', { href: '#/' }, 'Chit Tracker'), h('a', { href: '#/settings' }, 'Settings & sync')),
    view,
    h('footer', { class: 'version' }, `Version ${APP_VERSION}`));
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
watchForUpdates(() => { updateReady = true; render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
