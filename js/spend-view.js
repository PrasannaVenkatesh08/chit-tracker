// The Expenses pages. Each is its own screen in the side menu:
//   Overview (this file), Daily List, Groups & Targets, Messages, Savings Tips.
import { h, money, fmtDate, monthName, stat, line } from './dom.js';
import { todayISO } from './calc.js';
import { compact } from './charts.js';
import { monthSummary, monthsBefore, inboxOf, budgetRow, targetOf } from './spending.js';
import { newExpense, newGroup } from './spend-forms.js';
import { ui, monthBar, txnRow, percent, targetText } from './spend-ui.js';
import { dailyTab } from './spend-daily-view.js';
import { groupsTab } from './spend-groups-view.js';
import { messagesTab } from './spend-messages-view.js';
import { saveTab } from './spend-save-view.js';
import { KINDS } from './categories.js';

const openGroups = new Set();
const kindLabel = Object.fromEntries(KINDS.map((k) => [k.id, k.label]));

/** A row of small bars, tallest = 100%. Each bar has its exact amount in its title and label. */
function miniBars(items, summary) {
  const max = Math.max(...items.map((i) => i.value), 0);
  return h('div', { class: 'mini-bars', role: 'img', 'aria-label': summary },
    items.map((i) => h('div', { class: `mb ${i.current ? 'now' : ''}`, title: `${i.title}: ${money(i.value)}` },
      h('b', {}, i.value ? compact(i.value) : ''),
      h('i', { style: `height:${max ? Math.max(i.value ? 3 : 0, (i.value / max) * 100) : 0}%` }),
      h('span', {}, i.label))));
}

function groupCard(db, row, ctx) {
  const id = row.category.id;
  const budget = budgetRow(row.category, row.total, targetOf(db, id));
  return h('details', { class: 'cat', open: openGroups.has(id), ontoggle: (e) => { if (e.target.open) openGroups.add(id); else openGroups.delete(id); } },
    h('summary', {},
      h('span', { class: 'cat-top' },
        h('span', { class: 'cat-name' }, row.category.name, h('small', {}, ` ${kindLabel[row.category.kind]} · ${row.count}`)),
        h('strong', {}, money(row.total)),
        h('span', { class: 'cat-share' }, percent(row.share))),
      h('progress', { max: 1, value: row.share, 'aria-label': `${row.category.name} share` }),
      budget.state !== 'none' && h('small', { class: `target st-${budget.state}` }, targetText(budget))),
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

function overviewTab(db, ctx) {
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
    waiting > 0 && h('button', { class: 'catch-up banner-btn', onclick: () => { location.hash = '#/spending/messages'; } },
      `${waiting === 1 ? '1 message looks like an expense' : `${waiting} messages look like expenses`}. Tap to review.`),
    m.categories.length === 0
      ? h('div', { class: 'empty-card' }, h('strong', {}, `No expenses in ${monthName(ui.month)}`), h('p', {}, 'Add one above, or paste your bank messages on the Messages page.'))
      : [
        h('h2', {}, 'Where it went'),
        splitBar(m.byKind),
        h('div', { class: 'groups' }, m.categories.map((row) => groupCard(db, row, ctx))),
        h('p', { class: 'hint' }, h('a', { href: '#/spending/daily' }, 'See every entry, day by day'), ' · ', h('a', { href: '#/spending/groups' }, 'Set targets for your groups')),
        h('h2', {}, 'Day by day'),
        miniBars(dayItems, `Spending per day in ${monthName(ui.month)}. Total ${money(m.spent)}.`),
        h('h2', {}, 'Last 6 months'),
        miniBars(trend, `Spending per month, ${trend.map((t) => `${t.title} ${money(t.value)}`).join(', ')}.`)],
    m.chit.toPay > 0 && line('Chit payments still to pay this month', money(m.chit.toPay)),
    h('button', { class: 'btn ghost block', onclick: () => newGroup(db, ctx.persist) }, 'New group'));
}

// page -> [title, what it is for, does it show a month?, the body]
const PAGES = {
  overview: ['Expenses', 'What you spend, grouped, month by month.', true, overviewTab],
  daily: ['Daily list', 'Every expense, day by day. Pick a group to see only that one.', true, dailyTab],
  groups: ['Groups & targets', 'Set a monthly target for each group and see how you are doing against it.', true, groupsTab],
  messages: ['Bank messages', 'Suggestions from your bank messages, to add or skip.', false, messagesTab],
  save: ['Savings tips', 'How much you keep, and where there is room to keep more.', true, (db, ctx) => saveTab(db, ui.month, todayISO(), ctx)],
};

/** page: one of the keys above. ctx: { persist (save + redraw), saveOnly (save, no redraw), rerender (redraw) } */
export function spendView(db, ctx, page = 'overview') {
  const [title, sub, hasMonth, body] = PAGES[page] ?? PAGES.overview;
  return h('section', {},
    h('h1', {}, title),
    h('p', { class: 'sub' }, sub),
    hasMonth && monthBar(ctx),
    body(db, ctx));
}
