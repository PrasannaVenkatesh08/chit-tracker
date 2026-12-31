// How much was paid and received over a period. Pure maths on top of calc.trackedRows(): no DOM, no storage.
//
// Every installment and every prize is dated by the auction it belongs to (its due date), the same way the
// rest of the app dates them. For the auctions that fall in the period:
//   paid     = what you marked paid (the amount you really paid when you typed one)
//   toPay    = what is still unpaid (up to: an auction without a bid yet shows the full installment)
//   received = the prize money of auctions you won (the last auction's prize counts once its date has arrived)
//   planned  = paid + toPay, the money the period needs from you in total
//   net      = received - paid
//   chitValue = the total value of the chits that have an auction in the period (each chit counted once)
import { trackedRows, todayISO, addMonths } from './calc.js';
import { PAYEES, payeeIdOf } from './payees.js';

export const PERIODS = [
  { id: 'month', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'next3', label: 'Next 3 months' },
  { id: 'year', label: 'This year' },
  { id: 'fy', label: 'Financial year (Apr to Mar)' },
  { id: 'all', label: 'Everything' },
  { id: 'custom', label: 'Pick dates' },
];

const two = (n) => String(n).padStart(2, '0');
const monthStart = (key) => `${key}-01`;
function monthEnd(key) {
  const [y, m] = key.split('-').map(Number);
  return `${key}-${two(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;   // day 0 of the next month = last day of this one
}
const nextKey = (key) => addMonths(monthStart(key), 1).slice(0, 7);

/** { from, to } (both inclusive ISO dates) for a period id. `custom` = { from, to } for 'custom' (swapped if backwards). */
export function periodRange(id, today = todayISO(), custom = {}) {
  const key = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  if (id === 'lastMonth') {
    const last = addMonths(monthStart(key), -1).slice(0, 7);
    return { from: monthStart(last), to: monthEnd(last) };
  }
  if (id === 'next3') return { from: monthStart(key), to: monthEnd(addMonths(monthStart(key), 2).slice(0, 7)) };
  if (id === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (id === 'fy') {
    const start = Number(today.slice(5, 7)) >= 4 ? year : year - 1;
    return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
  }
  if (id === 'all') return { from: '0000-01-01', to: '9999-12-31' };
  if (id === 'custom') {
    const from = custom.from || monthStart(key);
    const to = custom.to || monthEnd(key);
    return from <= to ? { from, to } : { from: to, to: from };
  }
  return { from: monthStart(key), to: monthEnd(key) };
}

const blank = () => ({ paid: 0, toPay: 0, received: 0, dividend: 0, count: 0, chitValue: 0 });
const withPlan = (t) => ({ ...t, planned: t.paid + t.toPay, net: t.received - t.paid });

function add(t, r) {
  if (r.paid) t.paid += r.paidAmount;
  else t.toPay += r.expected;
  t.received += r.prize;
  t.dividend += r.myDividend;
  t.count += 1;
}

const bucket = (map, key) => {
  if (!map.has(key)) map.set(key, blank());
  return map.get(key);
};

/**
 * Totals for the auctions that fall between `from` and `to`, for one payee id or 'all'.
 * Also: months (every month between the first and last one with something due, empty ones included),
 * chits (biggest first), payees (in the usual order), the busiest month and the average per month.
 */
export function periodReport(chits, { from, to, payee = 'all' }) {
  const total = blank();
  const months = new Map();
  const byPayee = new Map();
  const byChit = [];
  for (const chit of chits) {
    const who = payeeIdOf(chit);
    if (payee !== 'all' && who !== payee) continue;
    const mine = blank();
    for (const r of trackedRows(chit)) {
      if (r.due < from || r.due > to) continue;
      [total, mine, bucket(months, r.due.slice(0, 7)), bucket(byPayee, who)].forEach((t) => add(t, r));
    }
    if (!mine.count) continue;
    mine.chitValue = chit.value;
    total.chitValue += chit.value;
    bucket(byPayee, who).chitValue += chit.value;
    byChit.push({ chit, ...withPlan(mine) });
  }

  const keys = [...months.keys()].sort();
  const monthList = [];
  for (let k = keys[0]; k && k <= keys.at(-1); k = nextKey(k)) monthList.push({ key: k, ...withPlan(months.get(k) ?? blank()) });
  const busiest = monthList.reduce((best, m) => (m.planned > (best?.planned ?? 0) ? m : best), null);
  const planned = total.paid + total.toPay;

  return {
    from, to, ...withPlan(total),
    months: monthList,
    chits: byChit.sort((a, b) => b.planned - a.planned || a.chit.name.localeCompare(b.chit.name)),
    payees: PAYEES.filter((p) => byPayee.has(p.id)).map((p) => ({ payee: p.id, ...withPlan(byPayee.get(p.id)) })),
    busiest,
    average: monthList.length ? planned / monthList.length : 0,
  };
}
