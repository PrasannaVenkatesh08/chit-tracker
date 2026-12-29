// "Should I take the chit now?" maths.
//
// Compare TAKING the pot at auction t (at a given bid) with WAITING until the last auction N,
// where the last member gets the full value with no discount.
//
//   Take now : you get the bid, drop it in an FD, but you stop receiving dividends from auction t on.
//   Wait     : you keep receiving a dividend at every auction t..N-1 and collect the full value at N.
//
// Everything before auction t is identical on both paths, so only these differences matter.
// All money is valued at auction N (the end), growing at the FD rate.
//
// Assumption (by design): the dividend PER PERSON at later auctions equals the dividend at the
// auction being tested (e.g. Rs 2,500 every time). Auctions that already have a recorded bid use
// the real number. You can override the assumed per-person dividend.
import { bidOf } from './calc.js';

export const monthlyRate = (annual) => (1 + annual) ** (1 / 12) - 1;

/** The dividend you would collect at each auction t..N-1 if you waited, and where each came from. */
function projectDividends(chit, t, bid, futureDividend) {
  const { members: N, value: V } = chit;
  const thisDividend = (V - bid) / (N - t);
  const assumed = futureDividend ?? thisDividend;
  const steps = [];
  for (let m = t; m < N; m++) {
    const known = m === t ? null : bidOf(chit, m);
    let dividend = assumed;
    let origin = futureDividend != null ? 'your estimate' : 'same as this auction';
    if (m === t) { dividend = thisDividend; origin = 'tested bid'; }
    else if (known != null) { dividend = (V - known) / (N - m); origin = 'recorded'; }
    steps.push({ m, origin, dividend, sharers: N - m, discount: dividend * (N - m) });
  }
  return { steps, assumed };
}

/** Yearly cost of "borrowing" the pot now instead of waiting (bisection on the monthly rate). */
function impliedYearlyCost(chit, t, bid, steps) {
  const flows = [{ m: t, amount: bid - steps[0].dividend }];
  steps.slice(1).forEach((s) => flows.push({ m: s.m, amount: -s.dividend }));
  flows.push({ m: chit.members, amount: -chit.value });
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

/**
 * Full step-by-step comparison. opts.futureDividend = rupees each non-taker is assumed to get at
 * auctions not yet held; leave undefined to reuse this auction's dividend.
 */
export function analyzeTakeNow(chit, t, bid, annualRate, opts = {}) {
  const { members: N, value: V } = chit;
  const i = monthlyRate(annualRate);
  const { steps: raw, assumed } = projectDividends(chit, t, bid, opts.futureDividend ?? null);
  const steps = raw.map((s) => ({ ...s, dividendFv: s.dividend * (1 + i) ** (N - s.m) }));
  const bidFv = bid * (1 + i) ** (N - t);
  const lostFv = steps.reduce((s, x) => s + x.dividendFv, 0);
  const totalDividend = steps.reduce((s, x) => s + x.dividend, 0);
  const fvAtEnd = bidFv - lostFv;
  const gain = fvAtEnd - V;
  return {
    discount: V - bid,
    perHead: steps[0].dividend,
    steps, bidFv, lostFv, totalDividend,
    avgDividend: totalDividend / steps.length,
    fvAtEnd, gain,
    take: gain >= 0,
    impliedRate: impliedYearlyCost(chit, t, bid, raw),
    assumedDividend: assumed,
    assumedSource: opts.futureDividend != null ? 'your estimate' : 'same as this auction',
  };
}

/**
 * Lowest bid in auction t at which taking the chit still beats (or ties) the FD.
 * Returns null when even a zero-discount bid loses.
 */
export function breakEvenBid(chit, t, annualRate, opts = {}) {
  const wins = (bid) => analyzeTakeNow(chit, t, bid, annualRate, opts).gain >= 0;
  if (wins(0)) return 0;
  if (!wins(chit.value)) return null;
  let lo = 0;
  let hi = chit.value; // gain grows with the bid
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (wins(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** What-if table: the same question asked for several discount percentages. */
export function scenarios(chit, t, annualRate, discountPcts, opts = {}) {
  return discountPcts.map((pct) => {
    const bid = chit.value * (1 - pct / 100);
    return { pct, bid, ...analyzeTakeNow(chit, t, bid, annualRate, opts) };
  });
}
