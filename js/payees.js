// Who a chit belongs to. The six people are fixed (their ids never change); only the words you see can be renamed
// in Settings. The renamed words live in db.payees as { id: name }, and only for the names that differ from the original.
export const DEFAULT_PAYEE = 'me';

export const PAYEES = [
  { id: 'me', name: 'Me' },
  { id: 'father', name: 'Father' },
  { id: 'wife', name: 'Wife' },
  { id: 'mother', name: 'Mother' },
  { id: 'sister', name: 'Sister' },
  { id: 'brother', name: 'Brother' },
];

/** A chit's payee id. Chits saved before this existed (or with an unknown id) belong to "Me". */
export const payeeIdOf = (chit) => (PAYEES.some((p) => p.id === chit.payee) ? chit.payee : DEFAULT_PAYEE);

/** [{ id, name }] in the usual order, with the names you chose in Settings (blank = the original word). */
export const payeeList = (db) => PAYEES.map((p) => ({ id: p.id, name: db.payees?.[p.id]?.trim() || p.name }));

export const payeeName = (db, id) => (payeeList(db).find((p) => p.id === id) ?? payeeList(db)[0]).name;

/**
 * What to store for the names typed in Settings ({ id: text }): only those that differ from the original word.
 * Two people can not share a name (it would make the reports impossible to read).
 */
export function cleanPayeeNames(typed) {
  const shown = new Map();
  const overrides = {};
  for (const p of PAYEES) {
    const name = (typed[p.id] ?? '').trim() || p.name;
    const clash = shown.get(name.toLowerCase());
    if (clash) throw new Error(`"${name}" is used twice. Give each person a different name.`);
    shown.set(name.toLowerCase(), p.id);
    if (name !== p.name) overrides[p.id] = name;
  }
  return overrides;
}
