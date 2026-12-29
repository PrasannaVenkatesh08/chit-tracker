// "Should I take the chit now?" maths.
//
// Idea: compare TAKING the pot in month t at a given bid against WAITING until the last month
// (when the last member gets the full value, no discount). If you take now and park the money
// in an FD, do you end up at least as well off as waiting? Only the DIFFERENCE between the two
// paths matters, because everything before month t is identical:
//   month t        : +bid - dividend   (you get the bid; you'd have received the dividend by waiting)
//   t < m < N      : -dividend(m)      (you pay full installment instead of installment - dividend)
//   month N        : -value            (you no longer collect the full pot at the end)
// Future dividends: recorded bids are used; unknown months assume the same discount as month t.
import { bidOf } from './calc.js';

export const monthlyRate = (annual) => (1 + annual) ** (1 / 12) - 1;

function incrementalFlows(chit, t, bid) {
  const { members: N, value: V } = chit;
  const discount = V - bid;
  const flows = [{ m: t, amount: bid - discount / (N - t) }];
  for (let m = t + 1; m < N; m++) {
    const known = bidOf(chit, m);
    flows.push({ m, amount: -(known == null ? discount : V - known) / (N - m) });
  }
  flows.push({ m: N, amount: -V });
  return flows;
}

/** Rupee gain (+) or loss (-) in month-N money of taking now and FD-ing it, versus waiting. */
function fdGain(chit, t, bid, annualRate) {
  const i = monthlyRate(annualRate);
  const N = chit.members;
  const fvAtEnd = incrementalFlows(chit, t, bid)
    .filter((f) => f.m < N)
    .reduce((s, f) => s + f.amount * (1 + i) ** (N - f.m), 0);
  return { fvAtEnd, gain: fvAtEnd - chit.value };
}

/** Implied yearly cost of "borrowing" the pot now instead of waiting. Bisection on monthly rate. */
function impliedAnnualRate(chit, t, bid) {
  const flows = incrementalFlows(chit, t, bid);
  const npv = (r) => flows.reduce((s, f) => s + f.amount / (1 + r) ** (f.m - t), 0);
  let lo = -0.5;
  let hi = 5;
  if (npv(lo) >= 0) return 0;
  if (npv(hi) < 0) return Infinity;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) >= 0) hi = mid;
    else lo = mid;
  }
  return Math.max(0, (1 + hi) ** 12 - 1);
}

export function analyzeTakeNow(chit, t, bid, annualRate) {
  const { fvAtEnd, gain } = fdGain(chit, t, bid, annualRate);
  const discount = chit.value - bid;
  return {
    discount,
    perHead: discount / (chit.members - t),
    fvAtEnd,
    gain,
    take: gain >= 0,
    annualRate: impliedAnnualRate(chit, t, bid),
  };
}

/** Lowest bid in month t at which taking the chit still beats (or ties) the FD. */
export function breakEvenBid(chit, t, annualRate) {
  let lo = 0;
  let hi = chit.value; // gain grows with the bid, and is positive at bid = value
  if (fdGain(chit, t, lo, annualRate).gain >= 0) return 0;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (fdGain(chit, t, mid, annualRate).gain >= 0) hi = mid;
    else lo = mid;
  }
  return hi;
}
