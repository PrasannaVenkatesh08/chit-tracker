// Your own expenses: what is stored, and how a month adds up. Pure functions on the `db` object, no DOM.
//
// db.expenses         [{ id, date, amount, category, merchant, source: 'manual' | 'message', key? }]
// db.inbox            [{ id, key, date, amount, merchant, category, account, raw }]  message debits waiting for your yes/no
// db.ignored          [key]  messages you skipped, so pasting them again does not suggest them again
// db.merchantCategory { merchantKey: categoryId }  what you chose before (see categories.js)
// db.income           your monthly income (optional, only used for the savings advice)
// db.targets          { categoryId: amount }  your monthly target per group: a limit for spending groups, a goal for saving ones
//
// Money you put into investments counts as SAVED, not spent. Chit payments come from the Chit Fund pages and are
// shown on their own line (and count as saved too: you get that money back as the prize).
import { categoryList, categoryOf, guessCategory, learnCategory } from './categories.js';
import { periodReport } from './report.js';
import { newId } from './store.js';

const KEPT = 600;                                    // how many skipped-message keys to remember

export const expensesOf = (db) => db.expenses ?? [];
export const inboxOf = (db) => db.inbox ?? [];

export const monthKeyOf = (iso) => iso.slice(0, 7);
const two = (n) => String(n).padStart(2, '0');
export const daysIn = (key) => { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export const monthRange = (key) => ({ from: `${key}-01`, to: `${key}-${two(daysIn(key))}` });

/** '2026-12' moved by n months (negative = earlier). */
export function shiftMonth(key, n) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`;
}

// ---------- adding, changing, removing ----------

/** Saves one expense and remembers its category for that merchant. Returns the stored expense. */
export function addExpense(db, { date, amount, category, merchant = '', source = 'manual', key = null }) {
  if (!(amount > 0)) throw new Error('The amount must be more than 0.');
  if (!date) throw new Error('Pick the date.');
  const expense = { id: newId(), date, amount, category, merchant: merchant.trim(), source, ...(key && { key }) };
  (db.expenses ??= []).push(expense);
  learnCategory(db, expense.merchant, category);
  return expense;
}

export function updateExpense(db, id, fields) {
  const expense = expensesOf(db).find((e) => e.id === id);
  if (!expense) return null;
  if (!(fields.amount > 0)) throw new Error('The amount must be more than 0.');
  Object.assign(expense, { ...fields, merchant: (fields.merchant ?? '').trim() });
  learnCategory(db, expense.merchant, expense.category);
  return expense;
}

export const removeExpense = (db, id) => { db.expenses = expensesOf(db).filter((e) => e.id !== id); };

// ---------- messages waiting for a yes or no ----------

const knownKeys = (db) => new Set([...expensesOf(db).map((e) => e.key), ...inboxOf(db).map((s) => s.key), ...(db.ignored ?? [])].filter(Boolean));

/** Puts parsed message debits into the inbox, except those already added, waiting or skipped. Returns { added, known }. */
export function addToInbox(db, found) {
  const seen = knownKeys(db);
  let added = 0;
  for (const f of found) {
    if (seen.has(f.key)) continue;
    seen.add(f.key);
    (db.inbox ??= []).push({ id: newId(), key: f.key, date: f.date, amount: f.amount, merchant: f.merchant, account: f.account, raw: f.raw, category: guessCategory(db, f.merchant) });
    added += 1;
  }
  return { added, known: found.length - added };
}

const takeFromInbox = (db, id) => {
  const s = inboxOf(db).find((x) => x.id === id);
  db.inbox = inboxOf(db).filter((x) => x.id !== id);
  return s;
};

/** Turns a suggestion into a real expense (with any changes you made to it). */
export function acceptSuggestion(db, id, changes = {}) {
  const s = takeFromInbox(db, id);
  if (!s) return null;
  return addExpense(db, { date: s.date, amount: s.amount, category: s.category, merchant: s.merchant, ...changes, source: 'message', key: s.key });
}

/** Drops a suggestion and remembers it, so the same message is not suggested again. */
export function skipSuggestion(db, id) {
  const s = takeFromInbox(db, id);
  if (s) db.ignored = [...(db.ignored ?? []), s.key].slice(-KEPT);
}

// ---------- a month at a glance ----------

const KIND_ORDER = ['fixed', 'need', 'want', 'saving'];

/** One month's expenses, newest day first (biggest first within a day). */
const monthItems = (db, key) => {
  const { from, to } = monthRange(key);
  return expensesOf(db).filter((e) => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
};

/**
 * Everything for one month ('2026-12').
 *   spent       money gone on expenses (not investments); saved = investments you typed in
 *   categories  [{ category, total, count, share, items }] biggest first; share = of spent + saved
 *   byKind      { fixed, need, want, saving } : saving also includes the chit payments you made that month
 *   days        spend per day of the month (index 0 = the 1st)
 *   perDay      spent / days so far (the whole month once it is over)
 *   chit        { paid, toPay } from the Chit Fund pages
 */
export function monthSummary(db, key, today) {
  const { from, to } = monthRange(key);
  const items = monthItems(db, key);
  const byCategory = new Map();
  const days = Array(daysIn(key)).fill(0);
  let spent = 0;
  let saved = 0;
  for (const e of items) {
    const category = categoryOf(db, e.category);
    const row = byCategory.get(category.id) ?? { category, total: 0, count: 0, items: [] };
    row.total += e.amount;
    row.count += 1;
    row.items.push(e);
    byCategory.set(category.id, row);
    if (category.kind === 'saving') saved += e.amount;
    else { spent += e.amount; days[Number(e.date.slice(8)) - 1] += e.amount; }
  }
  const out = spent + saved;
  const categories = [...byCategory.values()].map((r) => ({ ...r, share: out ? r.total / out : 0 })).sort((a, b) => b.total - a.total || a.category.name.localeCompare(b.category.name));   // ties by name: a stable order
  const chitReport = periodReport(db.chits ?? [], { from, to });
  const chit = { paid: chitReport.paid, toPay: chitReport.toPay };
  const byKind = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
  for (const r of categories) byKind[r.category.kind] += r.total;
  byKind.saving += chit.paid;
  const counted = today && monthKeyOf(today) === key ? Number(today.slice(8)) : daysIn(key);
  return { key, items, count: items.length, spent, saved, categories, byKind, days, chit, perDay: spent / counted, daysCounted: counted };
}

/** The n months before `key`, oldest first, as summaries (months with no expenses are included as zeros). */
export const monthsBefore = (db, key, n) => Array.from({ length: n }, (_, i) => monthSummary(db, shiftMonth(key, i - n), null));

/**
 * The month as a day-by-day list, newest day first, optionally only one group ('all' = every group).
 * Each day: { date, items, spent, saved }. Money put into saving groups counts as saved, never as spent.
 */
export function entriesByDay(db, key, groupId = 'all') {
  const days = new Map();
  const total = { count: 0, spent: 0, saved: 0 };
  for (const e of monthItems(db, key)) {
    if (groupId !== 'all' && e.category !== groupId) continue;
    const part = categoryOf(db, e.category).kind === 'saving' ? 'saved' : 'spent';
    const day = days.get(e.date) ?? { date: e.date, items: [], spent: 0, saved: 0 };
    day.items.push(e);
    day[part] += e.amount;
    days.set(e.date, day);
    total.count += 1;
    total[part] += e.amount;
  }
  return { days: [...days.values()], ...total };
}

// ---------- monthly targets per group ----------

const NEAR = 0.8;                                    // from 80% of a spending target we say "nearly there"

export const targetOf = (db, id) => db.targets?.[id] ?? null;

/** Sets a group's monthly target; an empty value (or 0) removes it. */
export function setTarget(db, id, amount) {
  const next = { ...(db.targets ?? {}) };
  if (amount == null || amount === 0) delete next[id];
  else if (amount > 0) next[id] = amount;
  else throw new Error('The target must be more than 0. Leave it empty to remove it.');
  db.targets = next;
}

/**
 * A group's spending against its target. state: 'none' (no target), 'ok', 'near' (80%+), 'over';
 * saving groups are a goal instead: 'short' or 'met'. left = target - total (negative when over).
 */
export function budgetRow(category, total, target) {
  if (!(target > 0)) return { category, total, target: null, left: null, ratio: null, state: 'none' };
  const ratio = total / target;
  const state = category.kind === 'saving' ? (total >= target ? 'met' : 'short') : total > target ? 'over' : ratio >= NEAR ? 'near' : 'ok';
  return { category, total, target, left: target - total, ratio, state };
}

/** Every group (even with no spending) with this month's total, entry count and target status. */
export function groupBudgets(db, key) {
  const items = monthItems(db, key);
  return categoryList(db).map((category) => {
    const mine = items.filter((e) => e.category === category.id);
    const total = mine.reduce((s, e) => s + e.amount, 0);
    return { ...budgetRow(category, total, targetOf(db, category.id)), count: mine.length };
  });
}
