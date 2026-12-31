// Local persistence. Data lives in localStorage; Drive is only a backup/sync target.
import { GOOGLE_CLIENTS } from './config.js';
import { DEFAULT_CESS } from './tax.js';
const DATA_KEY = 'chit-tracker.data.v2';

const fresh = () => ({ version: 2, updatedAt: 0, chits: [] });

/** Keep only chits that have what the screens need, so one bad record can't blank the whole app. */
function sane(doc) {
  const chits = Array.isArray(doc?.chits) ? doc.chits : [];
  return { ...fresh(), ...doc, chits: chits.filter((c) => c && c.id && c.name && c.startDate && c.value > 0 && c.members >= 3) };
}

export function load() {
  try {
    return sane(JSON.parse(localStorage.getItem(DATA_KEY)));
  } catch {
    return fresh();
  }
}

export function save(db) {
  db.updatedAt = Date.now();
  localStorage.setItem(DATA_KEY, JSON.stringify(db));
}

/** Replace local data with an imported doc, after a basic shape check. */
export function replaceAll(doc) {
  if (!doc || !Array.isArray(doc.chits)) throw new Error('That file is not a chit tracker backup.');
  localStorage.setItem(DATA_KEY, JSON.stringify(doc));
  return doc;
}

// Google accounts for Drive backup: the ones published in js/config.js (e.g. "Prasanna"), plus any added on this device.
const ADDED_KEY = 'chit-tracker.googleAccounts';
const SELECTED_KEY = 'chit-tracker.googleAccount';

const addedAccounts = () => {
  try {
    const list = JSON.parse(localStorage.getItem(ADDED_KEY));
    return Array.isArray(list) ? list.filter((a) => a?.name && a?.id) : [];
  } catch {
    return [];
  }
};

export const getGoogleAccounts = () => [...GOOGLE_CLIENTS, ...addedAccounts()];

/** The account chosen in Settings (the first published one until you choose). */
export function getSelectedAccount() {
  const all = getGoogleAccounts();
  const chosen = localStorage.getItem(SELECTED_KEY);
  return all.find((a) => a.name === chosen) ?? all[0] ?? null;
}

export const getClientId = () => getSelectedAccount()?.id ?? '';
export const selectGoogleAccount = (name) => localStorage.setItem(SELECTED_KEY, name);

/** Save a new account on this device and select it. Adding an existing added name replaces its ID. */
export function addGoogleAccount(name, id) {
  const clean = { name: name.trim(), id: id.trim() };
  if (!clean.name) throw new Error('Type a name for this account.');
  if (GOOGLE_CLIENTS.some((a) => a.name.toLowerCase() === clean.name.toLowerCase())) throw new Error(`"${clean.name}" is already in the list.`);
  const others = addedAccounts().filter((a) => a.name.toLowerCase() !== clean.name.toLowerCase());
  localStorage.setItem(ADDED_KEY, JSON.stringify([...others, clean]));
  selectGoogleAccount(clean.name);
  return clean;
}

// Tax slab (percent) used by the "Should I take it?" screen. null = tax switched off.
const TAX_KEY = 'chit-tracker.taxSlab';
export const getTaxSlab = () => {
  const n = Number(localStorage.getItem(TAX_KEY));
  return n > 0 && n < 100 ? n : null;
};
export const setTaxSlab = (slab) => (slab ? localStorage.setItem(TAX_KEY, String(slab)) : localStorage.removeItem(TAX_KEY));

// Inflation switch and yearly rate (percent) for the "Should I take it?" screen.
const INFLATION_KEY = 'chit-tracker.inflation';
export const DEFAULT_INFLATION = 6;
export function getInflation() {
  try {
    const x = JSON.parse(localStorage.getItem(INFLATION_KEY)) ?? {};
    return { on: x.on === true, rate: typeof x.rate === 'number' && x.rate >= 0 ? x.rate : DEFAULT_INFLATION };
  } catch {
    return { on: false, rate: DEFAULT_INFLATION };
  }
}
export const setInflation = ({ on, rate }) => localStorage.setItem(INFLATION_KEY, JSON.stringify({ on, rate }));

// Yearly income in rupees (null = not given) and cess percent, for the surcharge and cess on top of the slab.
const TAX_EXTRA_KEY = 'chit-tracker.taxExtra';
export function getTaxExtra() {
  try {
    const x = JSON.parse(localStorage.getItem(TAX_EXTRA_KEY)) ?? {};
    return {
      income: typeof x.income === 'number' && x.income > 0 ? x.income : null,
      cess: typeof x.cess === 'number' && x.cess >= 0 ? x.cess : DEFAULT_CESS,
    };
  } catch {
    return { income: null, cess: DEFAULT_CESS };
  }
}
export const setTaxExtra = ({ income, cess }) => localStorage.setItem(TAX_EXTRA_KEY, JSON.stringify({ income, cess }));

export const newId = () => crypto.randomUUID();

// Ask Safari nicely not to evict our data.
navigator.storage?.persist?.();
