import { h, money, fmtDate } from './dom.js';
import { todayISO } from './calc.js';

function detailOf(chit, r) {
  const N = chit.members;
  const parts = [];
  if (r.n === 1) parts.push('Agent takes the pot');
  else if (r.n === N) parts.push(r.winner === 'me' ? `You take the full ${money(chit.value)}` : 'Last member takes the full pot');
  else {
    parts.push(r.bid == null ? 'Bid not recorded yet · tap to enter it' : `Bid ${money(r.bid)}`);
    if (r.winner) parts.push(r.winner === 'me' ? 'You won' : 'Someone else won');
    if (r.myDividend) parts.push(`Dividend ${money(r.myDividend)}`);
  }
  if (r.dateSet) parts.push('date set by you');
  if (r.paid && r.paidDate) parts.push(`paid on ${fmtDate(r.paidDate)}`);
  if (r.roundOff) parts.push(`round-off ${r.roundOff > 0 ? '+' : '−'}${money(Math.abs(r.roundOff))}`);
  return parts.join(' · ');
}

/**
 * One tappable payment line (tap = edit the auction, right button = mark paid), used by the chit page
 * and the month-by-month page. `showChit` puts the chit name in the title.
 */
export function paymentRow(chit, r, { showChit = false, onEdit, onToggle }) {
  const overdue = !r.paid && r.due < todayISO();
  const title = showChit ? `${chit.name} · Auction ${r.n}` : `Auction ${r.n}`;
  return h('li', { class: r.paid ? 'paid' : overdue ? 'overdue' : '' },
    h('button', { class: 'row-btn', onclick: onEdit },
      h('span', { class: 'm' }, title),
      h('span', { class: 'a' }, money(r.paid ? r.paidAmount : r.expected)),
      h('span', { class: 'x' }, `${fmtDate(r.due)}${overdue ? ' · overdue' : ''} · ${detailOf(chit, r)}`)),
    h('button', {
      class: `paid-toggle ${r.paid ? 'on' : ''}`, 'aria-pressed': String(r.paid),
      'aria-label': `${r.paid ? 'Unmark' : 'Mark'} ${chit.name} auction ${r.n} as paid`,
      onclick: onToggle,
    }, r.paid ? 'Paid' : 'Mark paid'));
}
