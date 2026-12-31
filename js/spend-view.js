// Expenses page: pick a month, then Month (what you spent, grouped), Messages (suggestions from bank SMS) or Save (advice).
import { h, money, fmtDate, monthName, stat, line } from './dom.js';
import { todayISO } from './calc.js';
import { compact } from './charts.js';
import { monthSummary, monthsBefore, shiftMonth, monthKeyOf, inboxOf } from './spending.js';
import { newExpense, editExpense, newGroup } from './spend-forms.js';
import { messagesTab } from './spend-messages-view.js';
import { saveTab } from './spend-save-view.js';
import { KINDS } from './categories.js';

// What you picked stays while you move around the app (it is only a view setting, not saved data).
const ui = { month: monthKeyOf(todayISO()), tab: 'month' };
const openGroups = new Set();
const kindLabel = Object.fromEntries(KINDS.map((k) => [k.id, k.label]));
const percent = (x) => `${Math.round(x * 100)}%`;

/** A row of small bars, tallest = 100%. Each bar has its exact amount in its title and label. */
function miniBars(items, summary) {
  const max = Math.max(...items.map((i) => i.value), 0);
  return h('div', { class: 'mini-bars', role: 'img', 'aria-label': summary },
    items.map((i) => h('div', { class: `mb ${i.current ? 'now' : ''}`, title: `${i.title}: ${money(i.value)}` },
      h('b', {}, i.value ? compact(i.value) : ''),
      h('i', { style: `height:${max ? Math.max(i.value ? 3 : 0, (i.value / max) * 100) : 0}%` }),
      h('span', {}, i.label))));
}

function monthBar(ctx) {
  const now = monthKeyOf(todayISO());
  const go = (n) => () => { ui.month = shiftMonth(ui.month, n); ctx.rerender(); };
  return h('div', { class: 'month-bar' },
    h('button', { class: 'btn small ghost', 'aria-label': 'Previous month', onclick: go(-1) }, '‹'),
    h('strong', { 'aria-live': 'polite' }, monthName(ui.month)),
    h('button', { class: 'btn small ghost', 'aria-label': 'Next month', disabled: ui.month >= now, onclick: go(1) }, '›'),
    ui.month !== now && h('button', { class: 'btn small', onclick: () => { ui.month = now; ctx.rerender(); } }, 'This month'));
}

const txnRow = (db, e, ctx) => h('li', {},
  h('button', { class: 'row-btn', onclick: () => editExpense(db, e, ctx.persist) },
    h('span', { class: 'm' }, e.merchant || 'Expense'),
    h('span', { class: 'a' }, money(e.amount)),
    h('span', { class: 'x' }, [fmtDate(e.date), e.source === 'message' && 'from a message'].filter(Boolean).join(' · '))));

function groupCard(db, row, ctx) {
  const id = row.category.id;
  return h('details', { class: 'cat', open: openGroups.has(id), ontoggle: (e) => { if (e.target.open) openGroups.add(id); else openGroups.delete(id); } },
    h('summary', {},
      h('span', { class: 'cat-top' },
        h('span', { class: 'cat-name' }, row.category.name, h('small', {}, ` ${kindLabel[row.category.kind]} · ${row.count}`)),
        h('strong', {}, money(row.total)),
        h('span', { class: 'cat-share' }, percent(row.share))),
      h('progress', { max: 1, value: row.share, 'aria-label': `${row.category.name} share` })),
    h('ul', { class: 'months txns' }, row.items.map((e) => txnRow(db, e, ctx))));
}

/** Needs / wants / saved as one bar, with the amounts written out (colour is never the only clue). */
function splitBar(byKind) {
  const parts = [['needs', 'Needs', byKind.fixed + byKind.need], ['wants', 'Wants', byKind.want], ['kept', 'Saved & chits', byKind.saving]];
  const total = parts.reduce((s, p) => s + p[2], 0);
  if (!total) return null;
  return h('div', {},
    h('div', { class: 'split-bar', role: 'img', 'aria-label': parts.map(([, l, v]) => `${l} ${percent(v / total)}`).join(', ') },
      parts.map(([cls, , v]) => h('i', { class: `seg-${cls}`, style: `width:${(v / total) * 100}%` }))),
    h('div', { class: 'split-legend' }, parts.map(([cls, label, v]) => h('span', {}, h('i', { class: `dot seg-${cls}` }), `${label} ${money(v)} (${percent(v / total)})`))));
}

function monthTab(db, ctx) {
  const today = todayISO();
  const m = monthSummary(db, ui.month, today);
  const last = monthsBefore(db, ui.month, 1)[0];
  const trend = [...monthsBefore(db, ui.month, 5), m].map((x) => ({ value: x.spent, label: monthName(x.key).slice(0, 3), title: monthName(x.key), current: x.key === ui.month }));
  const dayItems = m.days.map((v, i) => ({ value: v, label: [1, 10, 20, m.days.length].includes(i + 1) ? String(i + 1) : '', title: fmtDate(`${ui.month}-${String(i + 1).padStart(2, '0')}`) }));
  const waiting = inboxOf(db).length;
  return h('div', {},
    h('div', { class: 'stats' },
      stat('Spent', money(m.spent)),
      stat('Per day', money(m.perDay)),
      stat('Last month', last.spent ? money(last.spent) : '—')),
    h('div', { class: 'stats' },
      stat('Chit payments', money(m.chit.paid)),
      stat('Invested', money(m.saved)),
      stat('Entries', String(m.count))),
    h('button', { class: 'btn primary block', onclick: () => newExpense(db, ctx.persist) }, 'Add expense'),
    waiting > 0 && h('button', { class: 'catch-up banner-btn', onclick: () => { ui.tab = 'messages'; ctx.rerender(); } },
      `${waiting === 1 ? '1 message looks like an expense' : `${waiting} messages look like expenses`}. Tap to review.`),
    m.categories.length === 0
      ? h('div', { class: 'empty-card' }, h('strong', {}, `No expenses in ${monthName(ui.month)}`), h('p', {}, 'Add one above, or paste your bank messages in the Messages tab.'))
      : [
        h('h2', {}, 'Where it went'),
        splitBar(m.byKind),
        h('div', { class: 'groups' }, m.categories.map((row) => groupCard(db, row, ctx))),
        h('h2', {}, 'Day by day'),
        miniBars(dayItems, `Spending per day in ${monthName(ui.month)}. Total ${money(m.spent)}.`),
        h('h2', {}, 'Last 6 months'),
        miniBars(trend, `Spending per month, ${trend.map((t) => `${t.title} ${money(t.value)}`).join(', ')}.`)],
    m.chit.toPay > 0 && line('Chit payments still to pay this month', money(m.chit.toPay)),
    h('button', { class: 'btn ghost block', onclick: () => newGroup(db, ctx.persist) }, 'New group'));
}

const TABS = (db) => [['month', 'Month'], ['messages', inboxOf(db).length ? `Messages (${inboxOf(db).length})` : 'Messages'], ['save', 'Save']];

/** ctx: { persist (save + redraw), saveOnly (save, no redraw), rerender (redraw) } */
export function spendView(db, ctx) {
  const today = todayISO();
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS(db).map(([id, label]) =>
    h('button', { role: 'tab', class: 'tab', 'aria-selected': String(ui.tab === id), onclick: () => { ui.tab = id; ctx.rerender(); } }, label)));
  const body = { month: () => monthTab(db, ctx), messages: () => messagesTab(db, ctx), save: () => saveTab(db, ui.month, today, ctx) }[ui.tab]();
  return h('section', {},
    h('h1', {}, 'Expenses'),
    h('p', { class: 'sub' }, 'What you spend, grouped, with suggestions from your bank messages and where you can save.'),
    monthBar(ctx), tabs, body);
}
