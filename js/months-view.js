import { h, money } from './dom.js';
import { monthPlan } from './calc.js';
import { paymentRow } from './payment-row.js';

const monthName = (key) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function monthBlock(m, actions) {
  const s = m.pending === 1 ? '' : 's';
  return h('section', { class: 'plan-month' },
    h('div', { class: 'plan-head' },
      h('h2', {}, monthName(m.key)),
      h('div', { class: 'plan-total' },
        m.toPay > 0
          ? [h('strong', {}, `${m.pending ? 'Up to ' : ''}${money(m.toPay)}`), h('small', {}, 'still to pay')]
          : h('strong', { class: 'ok' }, 'All paid'),
        m.paid > 0 && h('small', {}, `${money(m.paid)} paid`))),
    m.pending > 0 && h('p', { class: 'hint' },
      `${m.pending} auction${s} still need${m.pending === 1 ? 's' : ''} a bid. The amount shown is the full installment; it drops by your dividend once you enter the bid (tap the row).`),
    h('ul', { class: 'months' }, m.items.map(({ chit, row }) => paymentRow(chit, row, {
      showChit: true,
      onEdit: () => actions.edit(chit, row.n),
      onToggle: () => actions.togglePaid(chit, row.n),
    }))));
}

/** Month-by-month page: which chits fall due in each month and how much money that month needs. */
export function monthsView(chits, actions) {
  const plan = monthPlan(chits);
  return h('section', {},
    h('h1', {}, 'Month by month'),
    h('p', { class: 'sub' }, 'Which chits fall due each month and how much you need. Tap a row to enter the bid, the winner or the amount you really paid.'),
    plan.length === 0 && h('div', { class: 'empty-card' },
      h('strong', {}, chits.length ? 'Nothing left to pay' : 'No chits yet'),
      h('p', {}, chits.length ? 'Every installment is marked paid.' : 'Add a chit to see what falls due each month.')),
    plan.map((m) => monthBlock(m, actions)));
}
