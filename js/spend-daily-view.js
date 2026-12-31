// Daily List: the month's expenses day by day, newest first, with a filter to see just one group.
import { h, money, monthName } from './dom.js';
import { categoryList, categoryOf } from './categories.js';
import { entriesByDay } from './spending.js';
import { newExpense } from './spend-forms.js';
import { ui, txnRow } from './spend-ui.js';

/** "Fri, 12 Dec": the weekday helps you place a day. */
const dayName = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function groupFilter(db, ctx) {
  const options = [{ id: 'all', name: 'All groups' }, ...categoryList(db)];
  return h('label', { class: 'field' }, 'Show',
    h('select', { onchange: (e) => { ui.group = e.target.value; ctx.rerender(); } },
      options.map((c) => h('option', { value: c.id, selected: c.id === ui.group }, c.name))));
}

function dayBlock(db, day, ctx) {
  return h('section', { class: 'day' },
    h('div', { class: 'day-head' },
      h('h3', {}, dayName(day.date)),
      h('div', { class: 'day-total' },
        h('strong', {}, money(day.spent)),
        day.saved > 0 && h('small', {}, `+ ${money(day.saved)} saved`))),
    h('ul', { class: 'months txns' }, day.items.map((e) => txnRow(db, e, ctx, 'group'))));
}

export function dailyTab(db, ctx) {
  if (ui.group !== 'all' && categoryOf(db, ui.group).id !== ui.group) ui.group = 'all';   // that group no longer exists
  const list = entriesByDay(db, ui.month, ui.group);
  const filtered = ui.group !== 'all';
  const what = filtered ? categoryOf(db, ui.group).name : 'expenses';
  const summary = list.count
    ? `${list.count} ${list.count === 1 ? 'entry' : 'entries'} · ${money(list.spent)} spent${list.saved ? ` · ${money(list.saved)} saved` : ''}`
    : null;
  return h('div', {},
    groupFilter(db, ctx),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary small', onclick: () => newExpense(db, ctx.persist) }, 'Add expense'),
      filtered && h('button', { class: 'btn small', onclick: () => { ui.group = 'all'; ctx.rerender(); } }, 'Show all groups')),
    summary && h('p', { class: 'hint', role: 'status' }, summary),
    list.count === 0
      ? h('div', { class: 'empty-card' }, h('strong', {}, `No ${what} in ${monthName(ui.month)}`), h('p', {}, filtered ? 'Try another month, or show all groups.' : 'Add one above, or paste your bank messages on the Messages page.'))
      : list.days.map((d) => dayBlock(db, d, ctx)));
}
