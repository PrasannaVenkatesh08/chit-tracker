// Pure chit-fund maths. No DOM, no storage -> easy to reason about / test.
//
// Model (see README): `members` people, `members` auctions, installment = value / members.
// Auctions happen every `frequency` months (1 = monthly, 4 = every four months; default 1).
//  - Month 1: no auction, the agent takes the whole pot.
//  - Months 2..N-1: lowest bid wins. Discount = value - bid, shared equally by the members
//    who still have NOT taken the chit after that month: (N - month) of them.
//  - Month N: the one remaining member gets the full value, no discount.
//  - Members who already took the chit (agent included) always pay the full installment.

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export const todayISO = () => new Date().toISOString().slice(0, 10);
export const frequencyOf = (chit) => chit.frequency || 1;
export const frequencyText = (n) => (n === 1 ? 'every month' : `every ${n} months`);
export const dueDate = (chit, n) => addMonths(chit.startDate, (n - 1) * frequencyOf(chit));
export const entryOf = (chit, n) => chit.entries?.[n] ?? {};
export const installmentOf = (chit) => chit.value / chit.members;

const monthsOf = (chit) => Array.from({ length: chit.members }, (_, i) => i + 1);
const auctionMonths = (chit) => monthsOf(chit).filter((n) => n > 1 && n < chit.members);

/** Winning bid for a month, or null if not recorded yet. Months 1 and N have no discount. */
export function bidOf(chit, n) {
  if (n === 1 || n === chit.members) return chit.value;
  const bid = entryOf(chit, n).bid;
  return typeof bid === 'number' ? bid : null;
}

/** Month in which I took the chit, or null if still undecided. I'm last (month N) by elimination. */
export function takenMonth(chit) {
  const mine = auctionMonths(chit).find((n) => entryOf(chit, n).winner === 'me');
  if (mine) return mine;
  const allDecided = auctionMonths(chit).every((n) => entryOf(chit, n).winner === 'other');
  return allDecided ? chit.members : null;
}

function winnerOf(chit, n, taken) {
  if (n === 1) return 'agent';
  if (n === chit.members) return taken === n ? 'me' : taken ? 'other' : null;
  return entryOf(chit, n).winner || null;
}

/** One derived row per month: what happened, and what I owe / owed. */
export function rows(chit) {
  const { members, value } = chit;
  const base = installmentOf(chit);
  const taken = takenMonth(chit);
  return monthsOf(chit).map((n) => {
    const e = entryOf(chit, n);
    const bid = bidOf(chit, n);
    const due = dueDate(chit, n);
    const perHead = n > 1 && n < members && bid != null ? (value - bid) / (members - n) : 0;
    const myDividend = taken != null && n >= taken ? 0 : perHead;
    const expected = base - myDividend;
    const winner = winnerOf(chit, n, taken);
    const paid = !!e.paid;
    return {
      n, due, bid, winner, perHead, myDividend, expected, paid,
      paidDate: e.paidDate,
      paidAmount: paid ? (typeof e.paidOverride === 'number' ? e.paidOverride : expected) : null,
      // The last month's prize only counts once that month has arrived.
      prize: winner === 'me' && bid != null && (n < members || due <= todayISO()) ? bid : 0,
    };
  });
}

/** XIRR via bisection. flows: [{date, amount}] sorted by date. Returns null if undefined. */
export function xirr(flows) {
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) return null;
  const t0 = Date.parse(flows[0].date);
  const npv = (r) => flows.reduce((s, f) => s + f.amount / (1 + r) ** ((Date.parse(f.date) - t0) / 31557600000), 0);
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

export function summarize(chit) {
  const rs = rows(chit);
  const flows = [];
  let totalPaid = 0;
  let totalPrize = 0;
  let totalDividend = 0;
  for (const r of rs) {
    if (r.paid) {
      totalPaid += r.paidAmount;
      flows.push({ date: r.paidDate || r.due, amount: -r.paidAmount });
    }
    if (r.prize) {
      totalPrize += r.prize;
      flows.push({ date: r.due, amount: r.prize });
    }
    if (r.bid != null) totalDividend += r.myDividend;
  }
  flows.sort((a, b) => a.date.localeCompare(b.date));

  const unpaid = rs.filter((r) => !r.paid);
  const next = unpaid[0];
  return {
    totalPaid, totalPrize, totalDividend,
    paidCount: rs.length - unpaid.length,
    remainingExpected: unpaid.reduce((s, r) => s + r.expected, 0),
    net: totalPrize - totalPaid,
    takenMonth: takenMonth(chit),
    nextDue: next ? { month: next.n, date: next.due, amount: next.expected } : null,
    overdue: !!next && next.due < todayISO(),
    // First auction month with no bid recorded = the one to decide on.
    auctionMonth: auctionMonths(chit).find((n) => bidOf(chit, n) == null) ?? null,
    irr: xirr(flows),
  };
}

export function portfolio(chits) {
  const sums = chits.map(summarize);
  const total = (k) => sums.reduce((s, x) => s + x[k], 0);
  const upcoming = chits
    .map((chit, i) => ({ chit, due: sums[i].nextDue, overdue: sums[i].overdue }))
    .filter((x) => x.due)
    .sort((a, b) => a.due.date.localeCompare(b.due.date));
  return { totalPaid: total('totalPaid'), totalPrize: total('totalPrize'), net: total('net'), upcoming };
}
