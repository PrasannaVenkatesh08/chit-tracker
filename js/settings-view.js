import { h, toast } from './dom.js';
import { PAYEES, payeeList, cleanPayeeNames } from './payees.js';
import { todayISO } from './calc.js';
import { replaceAll, getClientId, getGoogleAccounts, getSelectedAccount, selectGoogleAccount, addGoogleAccount } from './store.js';
import { backupToDrive, restoreFromDrive, looksLikeClientId } from './drive.js';

const ADD_NEW = '__add_new__';

/** Settings page: names of the people, Google Drive sync, JSON export/import. onSave persists the (changed) db. */
export function settingsView(db, onReplace, onSave) {
  // The six payees keep their ids; only the words shown can change. Blank = the original word.
  const peopleInputs = payeeList(db).map((p, i) => ({
    id: p.id,
    input: h('input', { type: 'text', value: p.name, maxlength: 24, autocomplete: 'off', placeholder: PAYEES[i].name }),
    original: PAYEES[i].name,
  }));
  const saveNames = () => {
    try {
      db.payees = cleanPayeeNames(Object.fromEntries(peopleInputs.map((p) => [p.id, p.input.value])));
      onSave();
      toast('Names saved');
    } catch (e) { toast(e.message); }
  };

  // The Client ID itself is never shown: pick an account by name, or add a new one.
  const account = h('select', {});
  const fillAccounts = (selected) => account.replaceChildren(
    ...getGoogleAccounts().map((a) => h('option', { value: a.name, selected: a.name === selected }, a.name)),
    h('option', { value: ADD_NEW }, 'Add new…'));
  fillAccounts(getSelectedAccount()?.name);

  const newName = h('input', { type: 'text', placeholder: 'Name, e.g. Home', autocomplete: 'off' });
  const newId = h('input', { type: 'text', placeholder: 'xxxx.apps.googleusercontent.com', autocapitalize: 'off', autocomplete: 'off' });
  const addBox = h('div', { hidden: true },
    h('label', { class: 'field' }, 'Name', newName),
    h('label', { class: 'field' }, 'Google OAuth Client ID', newId),
    h('button', { class: 'btn ghost', onclick: () => saveNewAccount() }, 'Save account'));

  function saveNewAccount() {
    try {
      if (!looksLikeClientId(newId.value.trim())) throw new Error('That is not a Google Client ID. It looks like 1234567890-abc123.apps.googleusercontent.com');
      const added = addGoogleAccount(newName.value, newId.value);
      fillAccounts(added.name);
      newName.value = '';
      newId.value = '';
      addBox.hidden = true;
      toast(`Added ${added.name}`);
    } catch (e) { toast(e.message); }
  }

  account.addEventListener('change', () => {
    addBox.hidden = account.value !== ADD_NEW;
    if (account.value !== ADD_NEW) selectGoogleAccount(account.value);
  });

  const guarded = (label, fn) => async () => {
    try {
      if (account.value === ADD_NEW) throw new Error('Save the new account first, or pick one from the list.');
      await fn();
    } catch (e) { toast(`${label} failed: ${e.message}`); }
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
    h('h2', {}, 'People'),
    h('p', { class: 'hint' }, 'Rename the people you pick as a chit\'s owner or payee. Leave one empty to go back to the original word.'),
    peopleInputs.map((p) => h('label', { class: 'field' }, p.original, p.input)),
    h('button', { class: 'btn primary', onclick: saveNames }, 'Save names'),
    h('h2', {}, 'Google Drive'),
    h('label', { class: 'field' }, 'Google Drive account', account),
    addBox,
    h('p', { class: 'hint' }, `Error 401 invalid_client? In Google Cloud, add exactly this under Authorized JavaScript origins (client type must be Web application): ${location.origin}`),
    h('p', { class: 'hint' }, 'Setup steps are in the README. Data is saved in a hidden app folder in your Drive. Pick your name, or choose Add new to use another Google Cloud client.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: backup }, 'Back up to Drive'),
      h('button', { class: 'btn ghost', onclick: restore }, 'Restore from Drive')),
    h('h2', {}, 'File backup'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', onclick: exportFile }, 'Export JSON'),
      h('button', { class: 'btn ghost', onclick: () => importInput.click() }, 'Import JSON'),
      importInput));
}
