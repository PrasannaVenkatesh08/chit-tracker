import { h, money, fmtDate } from './dom.js';
import { todayISO } from './calc.js';

const WINNER_TEXT = { me: 'Me', other: 'Someone else' };

/** Card text: Bid, Winner, Dividend (an auction month); just the winner for the first and last month. */
function detailOf(chit, r) {
  if (r.n === 1) return 'Agent';
  const winner = WINNER_TEXT[r.winner];
  if (r.n === chit.members) return winner;
  const dividend = r.beforeTaking && r.bid == null && !r.myDividend ? '—' : money(r.myDividend);   // after you took it: always 0
  return [`Bid ${r.bid == null ? '—' : money(r.bid)}`, winner, `Dividend ${dividend}`].filter(Boolean).join(' · ');
}

/** A line for an auction that is not tracked: just its date, bid and winner (no money). Tap to type the bid or winner. */
export function earlierRow(chit, r, onEdit) {
  const winner = r.n === 1 ? 'Agent' : WINNER_TEXT[r.winner];
  return h('li', {},
    h('button', { class: 'row-btn', onclick: onEdit },
      h('span', { class: 'm' }, `Auction ${r.n}`),
      h('span', { class: 'a' }, r.bid == null || r.n === 1 || r.n === chit.members ? '—' : money(r.bid)),
      h('span', { class: 'x' }, [fmtDate(r.due), winner, 'not tracked'].filter(Boolean).join(' · '))));
}

/**
 * One tappable payment line (tap = edit the auction, right button = mark paid), used by the chit page
 * and the month-by-month page. `showChit` puts the chit name in the title and adds an "Open" link to the chit's page.
 */
export function paymentRow(chit, r, { showChit = false, onEdit, onToggle }) {
  const overdue = !r.paid && r.due < todayISO();
  const title = showChit ? `${chit.name} · Auction ${r.n}` : `Auction ${r.n}`;
  return h('li', { class: r.paid ? 'paid' : overdue ? 'overdue' : '' },
    h('button', { class: 'row-btn', onclick: onEdit },
      h('span', { class: 'm' }, title),
      h('span', { class: 'a' }, money(r.paid ? r.paidAmount : r.expected)),
      h('span', { class: 'x' }, [fmtDate(r.due) + (overdue ? ' · overdue' : ''), detailOf(chit, r)].filter(Boolean).join(' · '))),
    showChit && h('a', { class: 'row-open', href: `#/chit/${chit.id}`, 'aria-label': `Open ${chit.name}` }, 'Open ›'),
    h('button', {
      class: `paid-toggle ${r.paid ? 'on' : ''}`, 'aria-pressed': String(r.paid),
      'aria-label': `${r.paid ? 'Unmark' : 'Mark'} ${chit.name} auction ${r.n} as paid`,
      onclick: onToggle,
    }, r.paid ? 'Paid' : 'Mark paid'));
}
