import { h, toast } from './dom.js';
import { todayISO } from './calc.js';
import { replaceAll, getClientId, setClientId, getFdRate, setFdRate } from './store.js';
import { backupToDrive, restoreFromDrive } from './drive.js';

/** Settings page: FD benchmark rate, Google Drive sync, JSON export/import. */
export function settingsView(db, onReplace) {
  const clientId = h('input', { type: 'text', value: getClientId(), placeholder: 'xxxx.apps.googleusercontent.com', autocapitalize: 'off' });
  const fdRate = h('input', {
    type: 'number', step: '0.1', min: 0, inputmode: 'decimal', value: getFdRate(),
    onchange: (e) => { setFdRate(Number(e.target.value) || 0); toast('FD rate saved'); },
  });

  const guarded = (label, fn) => async () => {
    try { setClientId(clientId.value); await fn(); } catch (e) { toast(`${label} failed: ${e.message}`); }
  };

  const backup = guarded('Backup', async () => {
    await backupToDrive(getClientId(), db);
    toast('Backed up to Google Drive');
  });
  const restore = guarded('Restore', async () => {
    const doc = await restoreFromDrive(getClientId());
    if (!doc) return toast('Nothing in Drive yet. Back up first.');
    if (!confirm(`Replace local data with the Drive copy (${doc.chits.length} chits, saved ${new Date(doc.updatedAt).toLocaleString()})?`)) return;
    onReplace(replaceAll(doc));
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
        onReplace(replaceAll(JSON.parse(await e.target.files[0].text())));
        toast('Imported');
      } catch (err) { toast(`Import failed: ${err.message}`); }
    },
  });

  return h('section', {},
    h('div', { class: 'toolbar' }, h('a', { href: '#/', class: 'back' }, '‹ Back')),
    h('h1', {}, 'Settings & sync'),
    h('p', { class: 'sub' }, `Local data last saved: ${db.updatedAt ? new Date(db.updatedAt).toLocaleString() : 'never'}`),
    h('h2', {}, 'Benchmark'),
    h('label', { class: 'field' }, 'Bank FD interest rate (% per year)', fdRate),
    h('p', { class: 'hint' }, 'The "Should I take it?" card compares every chit against this rate.'),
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
