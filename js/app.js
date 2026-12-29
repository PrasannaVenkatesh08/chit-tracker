import { h, money, pct, fmtDate, toast, openForm } from './dom.js';
import { summarize, portfolio, dueDate, entryOf, todayISO } from './calc.js';
import { load, save, replaceAll, getClientId, setClientId, newId } from './store.js';
import { backupToDrive, restoreFromDrive } from './drive.js';

let db = load();
const root = document.getElementById('app');
const persist = () => { save(db); render(); };

// ---------- forms ----------
const CHIT_FIELDS = [
  { key: 'name', label: 'Chit name', required: true },
  { key: 'foreman', label: 'Foreman / company' },
  { key: 'value', label: 'Chit value (₹)', type: 'number', required: true, min: 0 },
  { key: 'installment', label: 'Monthly installment (₹)', type: 'number', required: true, min: 0 },
  { key: 'months', label: 'Duration (months)', type: 'number', required: true, min: 1, step: 1 },
  { key: 'startDate', label: 'First installment date', type: 'date', required: true },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

const ENTRY_FIELDS = [
  { key: 'paid', label: 'Amount paid (₹)', type: 'number', min: 0 },
  { key: 'paidDate', label: 'Paid on', type: 'date' },
  { key: 'dividend', label: 'Dividend / discount got (₹)', type: 'number', min: 0 },
  { key: 'prize', label: 'Prize received if you won this month (₹)', type: 'number', min: 0 },
];

async function addOrEditChit(chit) {
  const isNew = !chit;
  const values = chit ?? { startDate: todayISO() };
  const res = await openForm({
    title: isNew ? 'New chit' : 'Edit chit', fields: CHIT_FIELDS, values,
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

async function editEntry(chit, n) {
  const e = entryOf(chit, n);
  const values = { ...e, paid: e.paid ?? chit.installment, paidDate: e.paidDate ?? todayISO() };
  const res = await openForm({
    title: `Month ${n} · due ${fmtDate(dueDate(chit, n))}`, fields: ENTRY_FIELDS, values,
    extra: [{ label: 'Clear', run: () => { delete chit.entries[n]; persist(); } }],
  });
  if (!res) return;
  const clean = Object.fromEntries(Object.entries(res).filter(([, v]) => v !== null && v !== ''));
  if (Object.keys(clean).length) (chit.entries ??= {})[n] = clean;
  else delete chit.entries?.[n];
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
        h('a', { href: `#/chit/${chit.id}` }, `${chit.name} · month ${due.month}`),
        h('span', {}, `${fmtDate(due.date)} · ${money(chit.installment)}`)))),
    h('h2', {}, 'My chits'),
    db.chits.length === 0 && h('p', { class: 'empty' }, 'No chits yet. Tap “+ Add chit” to start.'),
    h('ul', { class: 'cards' }, db.chits.map(chitCard)),
    h('button', { class: 'btn primary block', onclick: () => addOrEditChit() }, '+ Add chit'));
}

function chitCard(chit) {
  const s = summarize(chit);
  return h('li', {},
    h('a', { class: 'card', href: `#/chit/${chit.id}` },
      h('div', { class: 'card-top' },
        h('strong', {}, chit.name),
        h('span', { class: `pill ${s.won ? 'good' : ''}` }, s.won ? 'Won' : 'Not won')),
      h('progress', { max: chit.months, value: s.paidCount }),
      h('small', {}, `${s.paidCount}/${chit.months} paid · ${money(chit.installment)}/mo · value ${money(chit.value)}`)));
}

function chitView(chit) {
  const s = summarize(chit);
  const rows = Array.from({ length: chit.months }, (_, i) => i + 1).map((n) => {
    const e = entryOf(chit, n);
    const due = dueDate(chit, n);
    const paid = typeof e.paid === 'number';
    const state = paid ? 'paid' : due < todayISO() ? 'overdue' : '';
    return h('li', { class: state },
      h('button', { class: 'row-btn', onclick: () => editEntry(chit, n) },
        h('span', { class: 'm' }, `#${n}`),
        h('span', { class: 'd' }, fmtDate(due)),
        h('span', { class: 'a' }, paid ? `Paid ${money(e.paid)}` : state === 'overdue' ? 'Overdue' : 'Due'),
        h('span', { class: 'x' }, [
          e.dividend ? `Div ${money(e.dividend)}` : '',
          e.prize ? `Prize ${money(e.prize)}` : '',
        ].filter(Boolean).join(' · '))));
  });

  return h('section', {},
    h('div', { class: 'toolbar' },
      h('a', { href: '#/', class: 'back' }, '‹ Back'),
      h('button', { class: 'btn ghost small', onclick: () => addOrEditChit(chit) }, 'Edit')),
    h('h1', {}, chit.name),
    h('p', { class: 'sub' }, [chit.foreman, `Started ${fmtDate(chit.startDate)}`].filter(Boolean).join(' · ')),
    h('div', { class: 'stats' },
      stat('Paid', money(s.totalPaid)),
      stat('Prize', money(s.totalPrize)),
      stat('Net', money(s.net), netTone(s.net)),
      stat('Dividends', money(s.totalDividend)),
      stat('Still to pay', money(s.remainingExpected)),
      stat('XIRR', pct(s.irr))),
    chit.notes && h('p', { class: 'notes' }, chit.notes),
    h('h2', {}, 'Monthly payments'),
    h('ul', { class: 'months' }, rows));
}

function settingsView() {
  const clientId = h('input', { type: 'text', value: getClientId(), placeholder: 'xxxx.apps.googleusercontent.com', autocapitalize: 'off' });
  const run = (label, fn) => async () => {
    try { setClientId(clientId.value); await fn(); } catch (e) { toast(`${label} failed: ${e.message}`); }
  };

  const backup = run('Backup', async () => {
    await backupToDrive(getClientId(), db);
    toast('Backed up to Google Drive');
  });
  const restore = run('Restore', async () => {
    const doc = await restoreFromDrive(getClientId());
    if (!doc) return toast('Nothing in Drive yet. Back up first.');
    if (!confirm(`Replace local data with the Drive copy (${doc.chits.length} chits, saved ${new Date(doc.updatedAt).toLocaleString()})?`)) return;
    db = replaceAll(doc);
    render();
    toast('Restored from Google Drive');
  });

  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: `chit-backup-${todayISO()}.json` });
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
  const importInput = h('input', {
    type: 'file', accept: 'application/json', hidden: true,
    onchange: async (e) => {
      try {
        db = replaceAll(JSON.parse(await e.target.files[0].text()));
        render(); toast('Imported');
      } catch (err) { toast(`Import failed: ${err.message}`); }
    },
  });

  return h('section', {},
    h('div', { class: 'toolbar' }, h('a', { href: '#/', class: 'back' }, '‹ Back')),
    h('h1', {}, 'Settings & sync'),
    h('p', { class: 'sub' }, `Local data last saved: ${db.updatedAt ? new Date(db.updatedAt).toLocaleString() : 'never'}`),
    h('h2', {}, 'Google Drive'),
    h('label', { class: 'field' }, 'Google OAuth Client ID', clientId),
    h('p', { class: 'hint' }, 'Setup steps are in the README. Data is saved in a hidden app folder in your Drive.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: backup }, 'Back up to Drive'),
      h('button', { class: 'btn ghost', onclick: restore }, 'Restore from Drive')),
    h('h2', {}, 'File backup'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', onclick: exportFile }, 'Export JSON'),
      h('button', { class: 'btn ghost', onclick: () => importInput.click() }, 'Import JSON'),
      importInput));
}

// ---------- router ----------
function render() {
  const [, route, id] = location.hash.split('/');
  const chit = db.chits.find((c) => c.id === id);
  let view;
  if (route === 'settings') view = settingsView();
  else if (route === 'chit' && chit) view = chitView(chit);
  else view = dashboardView();
  root.replaceChildren(
    h('header', { class: 'top' }, h('a', { href: '#/' }, 'Chit Tracker'),
      h('a', { href: '#/settings' }, 'Settings & sync')),
    view);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
