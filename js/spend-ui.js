// Bits every Expenses page shares: the month you are looking at, the month switcher, one expense row, target wording.
import { h, money, fmtDate, monthName } from './dom.js';
import { todayISO } from './calc.js';
import { monthKeyOf, shiftMonth } from './spending.js';
import { categoryOf } from './categories.js';
import { editExpense } from './spend-forms.js';

// What you picked stays while you move around the app (it is only a view setting, not saved data).
export const ui = { month: monthKeyOf(todayISO()), group: 'all' };

export const percent = (x) => `${Math.round(x * 100)}%`;

/** ‹ December 2026 ›, and a "This month" button when you are looking at another month. */
export function monthBar(ctx) {
  const now = monthKeyOf(todayISO());
  const go = (n) => () => { ui.month = shiftMonth(ui.month, n); ctx.rerender(); };
  return h('div', { class: 'month-bar' },
    h('button', { class: 'btn small ghost', 'aria-label': 'Previous month', onclick: go(-1) }, '‹'),
    h('strong', { 'aria-live': 'polite' }, monthName(ui.month)),
    h('button', { class: 'btn small ghost', 'aria-label': 'Next month', disabled: ui.month >= now, onclick: go(1) }, '›'),
    ui.month !== now && h('button', { class: 'btn small', onclick: () => { ui.month = now; ctx.rerender(); } }, 'This month'));
}

/** One tappable expense (tap = edit or delete). `by`: what the small line shows first: its 'date' or its 'group'. */
export const txnRow = (db, e, ctx, by = 'date') => h('li', {},
  h('button', { class: 'row-btn', onclick: () => editExpense(db, e, ctx.persist) },
    h('span', { class: 'm' }, e.merchant || 'Expense'),
    h('span', { class: 'a' }, money(e.amount)),
    h('span', { class: 'x' }, [by === 'group' ? categoryOf(db, e.category).name : fmtDate(e.date), e.source === 'message' && 'from a message'].filter(Boolean).join(' · '))));

/** Where a group stands against its target, in words (a colour class is added too, never as the only clue). */
export function targetText(b) {
  switch (b.state) {
    case 'none': return 'No target set';
    case 'over': return `Over by ${money(-b.left)} · target ${money(b.target)}`;
    case 'short': return `${money(b.left)} to go · goal ${money(b.target)}`;
    case 'met': return `Goal reached · ${money(b.target)}`;
    default: return `${money(b.left)} left · target ${money(b.target)}`;
  }
}
