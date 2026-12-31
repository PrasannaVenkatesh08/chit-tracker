// The forms for expenses and groups, shared by the Month tab and the message suggestions.
import { openForm, toast, confirmDialog } from './dom.js';
import { categoryList, addCategory, KINDS, guessCategory } from './categories.js';
import { addExpense, updateExpense, removeExpense } from './spending.js';
import { todayISO } from './calc.js';

const expenseFields = (db) => [
  { key: 'amount', label: 'Amount (₹)', type: 'number', required: true, min: 0.01, step: 'any' },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'merchant', label: 'Paid to / note' },
  { key: 'category', label: 'Group', type: 'select', options: categoryList(db).map((c) => ({ value: c.id, label: c.name })) },
];

/**
 * Opens the expense form. `values` pre-fills it (a suggestion from a message, or an expense being edited).
 * Resolves with { amount, date, merchant, category } or null when cancelled. `extra` = more buttons (e.g. Delete).
 */
export async function askExpense(db, { title, values = {}, extra = [], saveLabel }) {
  const start = { date: todayISO(), category: guessCategory(db, values.merchant), ...values };
  const res = await openForm({ title, fields: expenseFields(db), values: start, extra, saveLabel, focusFirst: values.amount == null });
  if (!res) return null;
  if (!(res.amount > 0)) { toast('The amount must be more than 0.'); return null; }
  return res;
}

/** Add a new expense; calls done() once it is saved. */
export async function newExpense(db, done) {
  const res = await askExpense(db, { title: 'Add expense' });
  if (!res) return;
  addExpense(db, res);
  done();
}

/** Edit or delete one saved expense. */
export async function editExpense(db, expense, done) {
  const res = await askExpense(db, {
    title: 'Edit expense', values: expense,
    extra: [{ label: 'Delete', danger: true, run: async () => {
      if (await confirmDialog({ title: 'Delete this expense?', message: 'This can not be undone.', confirmLabel: 'Delete' })) { removeExpense(db, expense.id); done(); }
    } }],
  });
  if (!res) return;
  updateExpense(db, expense.id, res);
  done();
}

/** Add your own group (e.g. Pets), choosing whether it is a need, a want, fixed or saving. */
export async function newGroup(db, done) {
  const res = await openForm({
    title: 'New group',
    message: 'The kind decides how the savings advice treats it: fixed (rent, EMI) can not be trimmed, a want is where most room is.',
    fields: [
      { key: 'name', label: 'Group name', required: true },
      { key: 'kind', label: 'Kind', type: 'select', options: KINDS.map((k) => ({ value: k.id, label: k.label })) },
    ],
    values: { kind: 'want' },
  });
  if (!res) return;
  try { addCategory(db, res.name, res.kind); done(); } catch (err) { toast(err.message); }
}
