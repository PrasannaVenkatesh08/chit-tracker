// Local persistence. Data lives in localStorage; Drive is only a backup/sync target.
const DATA_KEY = 'chit-tracker.data.v1';
const CLIENT_ID_KEY = 'chit-tracker.googleClientId';

const fresh = () => ({ version: 1, updatedAt: 0, chits: [] });

export function load() {
  try {
    return JSON.parse(localStorage.getItem(DATA_KEY)) ?? fresh();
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

export const getClientId = () => localStorage.getItem(CLIENT_ID_KEY) ?? '';
export const setClientId = (id) => localStorage.setItem(CLIENT_ID_KEY, id.trim());

export const newId = () => crypto.randomUUID();

// Ask Safari nicely not to evict our data.
navigator.storage?.persist?.();
