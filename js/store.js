// Local persistence. Data lives in localStorage; Drive is only a backup/sync target.
import { GOOGLE_CLIENT_ID } from './config.js';
const DATA_KEY = 'chit-tracker.data.v2';
const CLIENT_ID_KEY = 'chit-tracker.googleClientId';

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

// What you typed on this device wins; otherwise the ID published in js/config.js.
export const getClientId = () => localStorage.getItem(CLIENT_ID_KEY) || GOOGLE_CLIENT_ID;
export const setClientId = (id) => localStorage.setItem(CLIENT_ID_KEY, id.trim());

// Tax slab (percent) used by the "Should I take it?" screen. null = tax switched off.
const TAX_KEY = 'chit-tracker.taxSlab';
export const getTaxSlab = () => {
  const n = Number(localStorage.getItem(TAX_KEY));
  return n > 0 && n < 100 ? n : null;
};
export const setTaxSlab = (slab) => (slab ? localStorage.setItem(TAX_KEY, String(slab)) : localStorage.removeItem(TAX_KEY));

export const newId = () => crypto.randomUUID();

// Ask Safari nicely not to evict our data.
navigator.storage?.persist?.();
