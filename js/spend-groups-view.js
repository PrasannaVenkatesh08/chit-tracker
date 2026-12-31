// Groups & Targets: set a monthly target for each group and see how this month is going against it.
// A target is a limit for a spending group, and a goal for a saving group (Investments).
import { h, money, stat, openForm, toast } from './dom.js';
import { groupBudgets, setTarget, shiftMonth } from './spending.js';
import { ui, targetText } from './spend-ui.js';

const kindText = { fixed: 'Fixed', need: 'Need', want: 'Want', saving: 'Saving' };

async function askTarget(db, row, ctx) {
  const before = groupBudgets(db, shiftMonth(ui.month, -1)).find((r) => r.category.id === row.category.id);
  const saving = row.category.kind === 'saving';
  const hint = saving ? 'How much you want to put here each month.' : 'The most you want to spend here each month.';
  const res = await openForm({
    title: `${row.category.name}: monthly target`,
    message: `${hint}${before.total > 0 ? ` Last month: ${money(before.total)}.` : ''}`,
    fields: [{ key: 'target', label: 'Monthly target (₹)', type: 'number', min: 0.01, step: 'any' }],
    values: { target: row.target },
    saveLabel: 'Save target',
    extra: row.target ? [{ label: 'Remove', danger: true, run: () => { setTarget(db, row.category.id, null); ctx.persist(); } }] : [],
  });
  if (!res) return;
  try { setTarget(db, row.category.id, res.target); ctx.persist(); } catch (err) { toast(err.message); }
}

function groupRow(db, row, ctx) {
  const { category } = row;
  return h('li', { class: 'group-row' },
    h('div', { class: 'cat-top' },
      h('span', { class: 'cat-name' }, category.name, h('small', {}, ` ${kindText[category.kind]} · ${row.count}`)),
      h('strong', {}, money(row.total))),
    row.target && h('progress', { max: 1, value: Math.min(row.ratio, 1), 'aria-label': `${category.name} against its target` }),
    h('small', { class: `target st-${row.state}` }, targetText(row)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => askTarget(db, row, ctx) }, row.target ? 'Change target' : 'Set target'),
      row.count > 0 && h('button', { class: 'btn small ghost', onclick: () => { ui.group = category.id; location.hash = '#/spending/daily'; } }, 'See entries')));
}

export function groupsTab(db, ctx) {
  const rows = groupBudgets(db, ui.month);
  const limits = rows.filter((r) => r.target && r.category.kind !== 'saving');
  const target = limits.reduce((s, r) => s + r.target, 0);
  const spent = limits.reduce((s, r) => s + r.total, 0);
  const left = target - spent;
  const withTarget = rows.filter((r) => r.target).sort((a, b) => b.ratio - a.ratio);
  const without = rows.filter((r) => !r.target).sort((a, b) => b.total - a.total || a.category.name.localeCompare(b.category.name));
  return h('div', {},
    limits.length > 0 && h('div', { class: 'stats' },
      stat('Targets', money(target)),
      stat('Spent in them', money(spent)),
      stat(left < 0 ? 'Over by' : 'Left', money(Math.abs(left)), left < 0 ? 'bad' : 'good')),
    withTarget.length > 0 && [h('h2', {}, 'With a target'), h('ul', { class: 'suggs' }, withTarget.map((r) => groupRow(db, r, ctx)))],
    h('h2', {}, withTarget.length ? 'No target yet' : 'Pick a group to set its first target'),
    h('ul', { class: 'suggs' }, without.map((r) => groupRow(db, r, ctx))),
    h('p', { class: 'hint' }, 'A target is a monthly limit for what you spend in a group (or a goal, for Investments). It applies to every month. Going over it also shows up on the Savings Tips page.'));
}
