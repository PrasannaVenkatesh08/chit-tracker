import { h, money } from './dom.js';
import { monthPlan, todayISO } from './calc.js';
import { paymentRow } from './payment-row.js';

const monthName = (key) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const thisMonth = () => todayISO().slice(0, 7);

/** The plan, plus an empty block for this month when it falls between months that do have payments. */
function withThisMonth(plan) {
  const now = thisMonth();
  if (!plan.length || plan.some((m) => m.key === now) || now < plan[0].key || now > plan.at(-1).key) return plan;
  return [...plan, { key: now, items: [], toPay: 0, paid: 0, pending: 0 }].sort((a, b) => a.key.localeCompare(b.key));
}

/** Bring this month (or the next one with payments) into view, just under the header. */
export function scrollToThisMonth() {
  const blocks = [...document.querySelectorAll('.plan-month')];
  const target = blocks.find((b) => b.dataset.month >= thisMonth()) ?? blocks.at(-1);
  if (!target || target === blocks[0]) window.scrollTo(0, 0);   // already the first block: keep the page title visible
  else target.scrollIntoView({ block: 'start' });
}

function totalText(m) {
  if (m.items.length === 0) return h('strong', {}, 'Nothing due');
  if (m.toPay === 0) return h('strong', { class: 'ok' }, 'All paid');
  return [h('strong', {}, `${m.pending ? 'Up to ' : ''}${money(m.toPay)}`), h('small', {}, 'still to pay')];
}

function monthBlock(m, actions) {
  const s = m.pending === 1 ? '' : 's';
  const now = m.key === thisMonth();
  return h('section', { class: `plan-month${now ? ' now' : ''}`, 'data-month': m.key },
    h('div', { class: 'plan-head' },
      h('h2', {}, monthName(m.key), now && h('span', { class: 'badge good' }, 'This month')),
      h('div', { class: 'plan-total' },
        totalText(m),
        m.paid > 0 && h('small', {}, `${money(m.paid)} paid`))),
    m.pending > 0 && h('p', { class: 'hint' },
      `${m.pending} auction${s} still need${m.pending === 1 ? 's' : ''} a bid. The amount shown is the full installment; it drops by your dividend once you enter the bid (tap the row).`),
    m.items.length > 0 && h('ul', { class: 'months' }, m.items.map(({ chit, row }) => paymentRow(chit, row, {
      showChit: true,
      onEdit: () => actions.edit(chit, row.n),
      onToggle: () => actions.togglePaid(chit, row.n),
    }))));
}

/** Month-by-month page: which chits fall due in each month and how much money that month needs. */
export function monthsView(chits, actions) {
  const plan = withThisMonth(monthPlan(chits));
  return h('section', {},
    h('h1', {}, 'Month by month'),
    h('p', { class: 'sub' }, 'Which chits fall due each month and how much you need. Tap a row to enter the bid, the winner or the amount you really paid.'),
    plan.length === 0 && h('div', { class: 'empty-card' },
      h('strong', {}, chits.length ? 'Nothing left to pay' : 'No chits yet'),
      h('p', {}, chits.length ? 'Every installment is marked paid.' : 'Add a chit to see what falls due each month.')),
    plan.map((m) => monthBlock(m, actions)));
}
