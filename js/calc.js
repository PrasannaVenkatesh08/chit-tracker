// Pure chit-fund maths. No DOM, no storage -> easy to reason about / test.

/** Add n months to an ISO date (YYYY-MM-DD), clamping to month end (31 Jan + 1 = 28/29 Feb). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const dueDate = (chit, n) => addMonths(chit.startDate, n - 1);

export const entryOf = (chit, n) => chit.entries?.[n] ?? {};

const isPaid = (e) => typeof e.paid === 'number';

/** XIRR via bisection. flows: [{date:'YYYY-MM-DD', amount:number}]. Returns null if undefined. */
export function xirr(flows) {
  const hasOut = flows.some((f) => f.amount < 0);
  const hasIn = flows.some((f) => f.amount > 0);
  if (!hasOut || !hasIn) return null;
  const t0 = Date.parse(flows[0].date);
  const npv = (r) =>
    flows.reduce((s, f) => s + f.amount / (1 + r) ** ((Date.parse(f.date) - t0) / 31557600000), 0);
  let lo = -0.99;
  let hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Everything the UI needs to know about one chit. */
export function summarize(chit) {
  const months = Array.from({ length: chit.months }, (_, i) => i + 1);
  let totalPaid = 0;
  let totalPrize = 0;
  let totalDividend = 0;
  let paidCount = 0;
  let nextDue = null;
  const flows = [];

  for (const n of months) {
    const e = entryOf(chit, n);
    const due = dueDate(chit, n);
    if (isPaid(e)) {
      totalPaid += e.paid;
      paidCount++;
      flows.push({ date: e.paidDate || due, amount: -e.paid });
    } else if (!nextDue) {
      nextDue = { month: n, date: due };
    }
    if (typeof e.dividend === 'number') totalDividend += e.dividend;
    if (typeof e.prize === 'number' && e.prize > 0) {
      totalPrize += e.prize;
      flows.push({ date: due, amount: e.prize });
    }
  }

  flows.sort((a, b) => a.date.localeCompare(b.date));
  const won = totalPrize > 0;
  return {
    totalPaid,
    totalPrize,
    totalDividend,
    paidCount,
    monthsLeft: chit.months - paidCount,
    remainingExpected: (chit.months - paidCount) * chit.installment,
    net: totalPrize - totalPaid,
    won,
    nextDue,
    overdue: !!nextDue && nextDue.date < todayISO(),
    irr: xirr(flows),
  };
}

export function portfolio(chits) {
  const sums = chits.map(summarize);
  const total = (k) => sums.reduce((s, x) => s + x[k], 0);
  const upcoming = chits
    .map((c, i) => ({ chit: c, due: sums[i].nextDue, overdue: sums[i].overdue }))
    .filter((x) => x.due)
    .sort((a, b) => a.due.date.localeCompare(b.due.date));
  return { totalPaid: total('totalPaid'), totalPrize: total('totalPrize'), net: total('net'), upcoming };
}
