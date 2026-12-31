// Pure chit-fund maths. No DOM, no storage -> easy to reason about / test.
//
// Model (see README): `members` people, `members` auctions, installment = value / members.
// Auctions happen every `frequency` months (1 = monthly, 4 = every four months; default 1).
//  - Month 1: no auction, the agent takes the whole pot.
//  - Months 2..N-1: lowest bid wins. Discount = value - bid, shared equally by the members
//    who still have NOT taken the chit after that month: (N - month) of them.
//  - Month N: the one remaining member gets the full value, no discount.
//  - Members who already took the chit (agent included) always pay the full installment.
//  - An auction can be moved: its own date (entry.auctionDate) wins, and the later auctions count from it.
//  - The dividend you really got is installment - what you actually paid (the agent rounds the amount,
//    e.g. 25,000 due but 26,000 paid means a dividend of 24,000). When you typed that amount it wins
//    over the dividend worked out from the bid.

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

// Today in YOUR time zone (toISOString would give the UTC day, which is yesterday for the first hours of a day in India).
export const todayISO = () => {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
export const frequencyOf = (chit) => chit.frequency || 1;
export const frequencyText = (n) => (n === 1 ? 'every month' : `every ${n} months`);
export const entryOf = (chit, n) => chit.entries?.[n] ?? {};

/** Where the schedule puts auction n: counted from the closest earlier auction whose date you set, else from the start date. */
export function scheduledDate(chit, n) {
  for (let k = n - 1; k >= 1; k--) {
    const moved = entryOf(chit, k).auctionDate;
    if (moved) return addMonths(moved, (n - k) * frequencyOf(chit));
  }
  return addMonths(chit.startDate, (n - 1) * frequencyOf(chit));
}

/** The date auction n really falls on: the one you set, else the scheduled one. */
export const dueDate = (chit, n) => entryOf(chit, n).auctionDate || scheduledDate(chit, n);
export const installmentOf = (chit) => chit.value / chit.members;

/**
 * The auction a chit is tracked from (1 = the whole history is known). Earlier auctions are "not tracked": they are never
 * overdue and do not count in any total, report or XIRR, because nobody has their payments handy. Their bids can still be typed.
 */
export const trackFromOf = (chit) => Math.min(chit.members, Math.max(1, Math.floor(Number(chit.trackFrom)) || 1));

/** The auction that has not happened yet today: the first one due today or later (the last auction if all are past). */
export function currentAuctionOf(chit, today = todayISO()) {
  return monthsOf(chit).find((n) => dueDate(chit, n) >= today) ?? chit.members;
}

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

/**
 * Dividend you really got in auction n, worked out from what you paid: installment - amount paid.
 * null when you did not type a paid amount, or when no dividend applies (month 1, last month, after you took the chit).
 */
export function paidDividend(chit, n, taken = takenMonth(chit)) {
  const e = entryOf(chit, n);
  const isAuction = n > 1 && n < chit.members;
  const beforeTaking = taken == null || n < taken;
  if (!isAuction || !beforeTaking || !e.paid || typeof e.paidOverride !== 'number') return null;
  return Math.max(0, installmentOf(chit) - e.paidOverride);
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
    const perHead = n > 1 && n < members && bid != null ? (value - bid) / (members - n) : 0;   // from the bid
    const beforeTaking = taken == null || n < taken;
    const myDividend = beforeTaking ? paidDividend(chit, n, taken) ?? perHead : 0;
    const expected = base - (beforeTaking ? perHead : 0);                                      // what the bid says to pay
    const winner = winnerOf(chit, n, taken);
    const paid = !!e.paid;
    const typed = paid && typeof e.paidOverride === 'number';
    return {
      n, due, bid, winner, perHead, myDividend, expected, paid,
      tracked: n >= trackFromOf(chit), dateSet: !!e.auctionDate, beforeTaking,
      paidAmount: paid ? (typed ? e.paidOverride : expected) : null,
      roundOff: typed ? e.paidOverride - expected : 0,
      // The last month's prize only counts once that month has arrived.
      prize: winner === 'me' && bid != null && (n < members || due <= todayISO()) ? bid : 0,
    };
  });
}

/** The rows that count in totals: from the tracking start on. */
export const trackedRows = (chit) => rows(chit).filter((r) => r.tracked);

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
  const rs = trackedRows(chit);
  const flows = [];
  let totalPaid = 0;
  let totalPrize = 0;
  let totalDividend = 0;
  for (const r of rs) {
    if (r.paid) {
      totalPaid += r.paidAmount;
      flows.push({ date: r.due, amount: -r.paidAmount });   // each payment is dated by its auction
    }
    if (r.prize) {
      totalPrize += r.prize;
      flows.push({ date: r.due, amount: r.prize });
    }
    totalDividend += r.myDividend;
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
    auctionMonth: auctionMonths(chit).find((n) => n >= trackFromOf(chit) && bidOf(chit, n) == null) ?? null,
    irr: trackFromOf(chit) > 1 ? null : xirr(flows),   // without the early payments the return would be nonsense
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

/**
 * What the given chits need in each calendar month ('YYYY-MM' -> rupees): what was really paid where it is paid, otherwise
 * what is due (up to: the dividend of an auction without a bid is not known yet).
 */
export function requiredByMonth(chits) {
  const byMonth = new Map();
  for (const chit of chits) {
    for (const row of trackedRows(chit)) {
      const key = row.due.slice(0, 7);
      byMonth.set(key, (byMonth.get(key) ?? 0) + (row.paid ? row.paidAmount : row.expected));
    }
  }
  return byMonth;
}

/**
 * Every chit's payments grouped by calendar month (key 'YYYY-MM'), starting at the earliest month that still has
 * something unpaid. toPay = what is still to pay that month (up to: an auction without a bid yet shows the full
 * installment, the dividend will lower it); pending = how many of those auctions still need a bid.
 */
export function monthPlan(chits) {
  const byMonth = new Map();
  for (const chit of chits) {
    for (const row of trackedRows(chit)) {
      const key = row.due.slice(0, 7);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push({ chit, row });
    }
  }
  const keys = [...byMonth.keys()].sort();
  const first = keys.findIndex((k) => byMonth.get(k).some((x) => !x.row.paid));
  const sum = (items, pick) => items.reduce((s, x) => s + pick(x.row), 0);
  return (first < 0 ? [] : keys.slice(first)).map((key) => {
    const items = byMonth.get(key).sort((a, b) => a.row.due.localeCompare(b.row.due) || a.chit.name.localeCompare(b.chit.name));
    const unpaid = items.filter((x) => !x.row.paid);
    const paid = items.filter((x) => x.row.paid);
    return {
      key, items,
      toPay: sum(unpaid, (r) => r.expected),
      paid: sum(paid, (r) => r.paidAmount),
      pending: unpaid.filter((x) => x.row.bid == null).length,
    };
  });
}
