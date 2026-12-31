// "Should I take the chit now?" -- plain cash-flow accounting.
//
// Two paths for the same chit:
//   WAIT : be the last member. At auctions 2..N-1 you pay the installment MINUS the dividend (just a smaller
//          payment, nothing is received in hand), the full installment at auctions 1 and N, and you
//          collect the full chit value at auction N.
//   TAKE : win auction t at a given bid. You pay the same as the waiter before t (so the dividends of the
//          earlier auctions are already taken off), the full installment from t on, and you receive the bid
//          at auction t.
//
// Dividend per non-taker: for an auction whose bid you recorded (or whose real payment you typed) the real figure is
// used. For every other auction it is assumed, in this order:
//   1. your own estimate, if you typed one;
//   2. the BID TREND: the discount (chit value - bid) usually shrinks as the auctions go on, so a line is fitted through
//      the discounts known so far (recorded ones plus the bid being tested) and carried forward; needs 3 auctions;
//   3. the AVERAGE of the known dividends together with the tested bid's (with nothing recorded: the tested bid's own).
//
// Final profit (what the screen compares) = money you get back - money you paid in, in total, where the SAME
// return r works for both paths (otherwise the comparison is unfair):
//   TAKE : the bid invested at r from auction t until the last auction, minus tax on that interest (optional),
//          minus everything you paid (the full installments from auction t on come out of your pocket).
//   WAIT : chit value - everything you paid (after dividends), PLUS the interest on the money you save. From
//          auction t on the waiter pays less than the taker (by that auction's dividend); that cash stays in
//          your pocket and earns r too, until the last auction (taxed the same way, optional).
// Without that last part waiting would earn nothing on its savings and taking would look better than it is.
// Interest on the invested bid comes in two flavours (opts.mode):
//   'simple'   : bid x rate x years        (the same interest every year)
//   'compound' : bid x ((1 + rate)^years - 1)   (interest earns interest; the default)
// Time is counted in real months: the gap between auctions is `frequency` months (e.g. every 4 months).
// Inflation (opts.inflation, 0.06 = 6% a year, optional): every amount is counted in today's rupees, i.e. divided by
// (1 + inflation) ^ years until it is paid or received. Off (0) = the plain numbers above.
import { bidOf, installmentOf, frequencyOf, paidDividend, dueDate, trackFromOf } from './calc.js';

export const RATES = [5, 8, 10, 12, 15, 18];

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** The dividend of auction m if it is already known (what you really paid, else worked out from the recorded bid), else null. */
function knownDividend(chit, m) {
  const actual = paidDividend(chit, m);
  if (actual != null) return { value: actual, origin: 'what you paid' };
  const bid = bidOf(chit, m);
  return bid != null ? { value: (chit.value - bid) / (chit.members - m), origin: 'recorded' } : null;
}

/**
 * Fits "the discount shrinks (or grows) by the same percentage every auction" through points [{ m, discount }]
 * (a least-squares line through ln(discount)). Returns m => projected discount, never above the biggest discount seen,
 * or null when fewer than 3 auctions have a discount to learn from.
 */
export function discountTrend(points) {
  const usable = points.filter((p) => p.discount > 0);
  if (usable.length < 3) return null;
  const mx = mean(usable.map((p) => p.m));
  const my = mean(usable.map((p) => Math.log(p.discount)));
  const sxx = usable.reduce((s, p) => s + (p.m - mx) ** 2, 0);
  const slope = usable.reduce((s, p) => s + (p.m - mx) * (Math.log(p.discount) - my), 0) / sxx;
  const intercept = my - slope * mx;
  const cap = Math.max(...usable.map((p) => p.discount));
  return (m) => Math.min(cap, Math.exp(intercept + slope * m));
}

const ORIGIN = { estimate: 'your estimate', trend: 'trend', average: 'average', tested: 'same as this auction', given: 'assumed' };

/** opts: { futureDividend (your estimate), trend (false = use the plain average), projected (m => dividend, used as is) }. */
function dividendPlan(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const own = (V - bid) / (N - t);
  const known = [];
  for (let m = 2; m < N; m++) {
    const k = m === t ? null : knownDividend(chit, m);
    if (k) known.push({ m, value: k.value });
  }
  const average = mean([own, ...known.map((k) => k.value)]);
  const trend = opts.trend === false ? null : discountTrend([
    { m: t, discount: V - bid }, ...known.map((k) => ({ m: k.m, discount: k.value * (N - k.m) })),
  ]);
  let method = known.length ? 'average' : 'tested';
  let projected = () => average;
  if (opts.projected) [method, projected] = ['given', opts.projected];
  else if (opts.futureDividend != null) [method, projected] = ['estimate', () => opts.futureDividend];
  else if (trend) [method, projected] = ['trend', (m) => trend(m) / (N - m)];
  const at = (m) => {
    if (m === t) return { value: own, origin: 'tested bid' };
    return knownDividend(chit, m) ?? { value: projected(m), origin: ORIGIN[method] };
  };
  // one representative number for the hints: the mean over the later auctions that are not recorded yet
  const later = [];
  for (let m = t + 1; m < N; m++) if (!knownDividend(chit, m)) later.push(projected(m));
  return { own, projected, method, at, assumed: later.length ? mean(later) : average, sampleSize: known.length + 1 };
}

/** Auction-by-auction money for both paths, from the auction the chit is tracked from (earlier rows carry 0). */
export function schedule(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const base = installmentOf(chit);
  const plan = dividendPlan(chit, t, bid, opts);
  const start = trackFromOf(chit);
  const rows = [];
  for (let m = 1; m <= N; m++) {
    const div = m > 1 && m < N ? plan.at(m) : { value: 0, origin: '' };
    const tracked = m >= start;                       // earlier auctions are history nobody has: no money in either path
    const waitPay = tracked ? base - div.value : 0;
    rows.push({
      m, tracked, dividend: div.value, origin: div.origin,
      waitPay, waitGet: m === N ? V : 0,
      takePay: !tracked ? 0 : m < t ? waitPay : base, takeGet: m === t ? bid : 0,
    });
  }
  return { rows, plan };
}

/**
 * What taking at auction t does to what you pay each auction. Looks at auctions t .. N-1 (the last auction costs the same
 * either way). installment = what you pay each time once you have taken it; wait* = what a waiter pays in the same
 * auctions (installment minus that auction's dividend); extra* = the difference, per auction and in total.
 */
export function burden(rows, t) {
  const from = rows.filter((r) => r.m >= t && r.m < rows.length);
  const extra = from.map((r) => r.takePay - r.waitPay);
  return {
    installment: rows[t - 1].takePay,
    waitMin: Math.min(...from.map((r) => r.waitPay)), waitMax: Math.max(...from.map((r) => r.waitPay)),
    extraAvg: mean(extra), extraMax: Math.max(...extra), extraTotal: extra.reduce((s, x) => s + x, 0),
  };
}

/**
 * Adds what your OTHER chits need in the same calendar month as each auction, so every row is a total across all chits.
 * othersByMonth: calc.requiredByMonth(otherChits). Adds { month, others, waitTotal, takeTotal } to each schedule row.
 */
export function withOtherChits(chit, rows, othersByMonth) {
  return rows.map((r) => {
    const month = dueDate(chit, r.m).slice(0, 7);
    const others = othersByMonth.get(month) ?? 0;
    return { ...r, month, others, waitTotal: r.waitPay + others, takeTotal: r.takePay + others };
  });
}

/**
 * The busiest month across all chits for each path, from auction t on (earlier months are the same either way):
 * { wait: { amount, month }, take: { amount, month } }. rows: withOtherChits().
 */
export function burdenPeaks(rows, t) {
  const ahead = rows.filter((r) => r.m >= t);
  const top = (key) => ahead.reduce((best, r) => (r[key] > best[key] ? r : best), ahead[0]);
  const [wait, take] = [top('waitTotal'), top('takeTotal')];
  return { wait: { amount: wait.waitTotal, month: wait.month }, take: { amount: take.takeTotal, month: take.month } };
}

const net = (r, path) => r[`${path}Get`] - r[`${path}Pay`];
const total = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const yearsLeft = (chit, t) => ((chit.members - t) * frequencyOf(chit)) / 12;
// How much prices have grown by auction m (1 when inflation is off), and rupees paid at each auction in today's money.
const priceFactor = (chit, inflation, m) => (1 + inflation) ** ((m * frequencyOf(chit)) / 12);
const todaysMoney = (chit, inflation, rows, key) => rows.reduce((s, r) => s + r[key] / priceFactor(chit, inflation, r.m), 0);
const grow = (money, annual, years, mode) => (mode === 'simple' ? money * (1 + annual * years) : money * (1 + annual) ** years);

/** Yearly rate after inflation (Fisher): (1 + nominal) / (1 + inflation) - 1. null stays null. */
const realRate = (nominal, inflation) => (nominal == null ? null : (1 + nominal) / (1 + inflation) - 1);

/** Yearly rate that makes the flows sum to zero (bisection). Flows carry elapsed months `m`. null when there is no single root. */
function annualRate(flows) {
  const npv = (r) => flows.reduce((s, f) => s + f.amount / (1 + r) ** (f.m / 12), 0);
  let lo = -0.5;
  let hi = 5;
  const sign = npv(lo);
  if (sign * npv(hi) > 0) return null;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) * sign > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Both paths' final profit if the taken money is invested at `annual` (0.08 = 8%). opts: { tax (0.3 = 30% on the
 * interest), mode, inflation }. takeInflation / waitInflation = what inflation takes off each profit (negative = adds).
 */
function outcome(chit, rows, t, bid, annual, { tax = 0, mode = 'compound', inflation = 0 } = {}) {
  const bidFv = grow(bid, annual, yearsLeft(chit, t), mode);
  const interest = bidFv - bid;
  const taxDue = Math.max(0, interest) * tax;
  // What waiting leaves in your pocket compared with taking at t, auction by auction, and the interest it earns until the end.
  const waitInterest = rows.filter((r) => r.m >= t)
    .reduce((s, r) => s + (r.takePay - r.waitPay) * (grow(1, annual, yearsLeft(chit, r.m), mode) - 1), 0);
  const waitTaxDue = Math.max(0, waitInterest) * tax;
  const waitEnd = chit.value + waitInterest - waitTaxDue;
  const takePaid = total(rows, 'takePay');
  const waitPaid = total(rows, 'waitPay');
  const end = priceFactor(chit, inflation, chit.members);
  const takeProfit = (bidFv - taxDue) / end - todaysMoney(chit, inflation, rows, 'takePay');
  const waitProfit = waitEnd / end - todaysMoney(chit, inflation, rows, 'waitPay');
  return {
    bidFv, interest, taxDue, waitInterest, waitTaxDue, takeProfit, waitProfit,
    takeInflation: bidFv - taxDue - takePaid - takeProfit,
    waitInflation: waitEnd - waitPaid - waitProfit,
  };
}

/** Take-path final profit minus wait-path final profit (positive = taking wins). */
export function takeVsWait(chit, t, bid, annual, opts = {}) {
  const o = outcome(chit, schedule(chit, t, bid, opts).rows, t, bid, annual, opts);
  return o.takeProfit - o.waitProfit;
}

/**
 * Yearly return (before tax) at which taking ties with waiting, found by bisection on the very same arithmetic the
 * cards use (so the two can never disagree). 0 = taking wins at any return, Infinity = taking never wins, null = no bid.
 */
export function breakEvenRate(chit, t, bid, opts = {}) {
  if (!(bid > 0)) return null;
  const { rows } = schedule(chit, t, bid, opts);
  const lead = (rate) => {
    const o = outcome(chit, rows, t, bid, rate, opts);
    return o.takeProfit - o.waitProfit;
  };
  const TOP = 11;                                                                          // 1100% a year: beyond that, say never
  if (lead(0) >= 0) return 0;
  if (lead(TOP) < 0) return Infinity;
  let [lo, hi] = [0, TOP];
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (lead(mid) >= 0) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** How far the dividends of later auctions may stray from the assumed one in the best / worst case (0.25 = 25%). */
export const DIVIDEND_SPREAD = 0.25;

/**
 * The break-even return if the dividends of the not-yet-recorded auctions turn out lower (`low`) or higher (`high`)
 * than assumed. Lower later dividends make taking cheaper (you give up less each month), so `low` is the best case for
 * taking. Dividends before the auction you take do not change the cash flows (both paths pay the same there); they only
 * matter through the average that is assumed for the later ones.
 */
export function breakEvenRange(chit, t, bid, opts = {}) {
  const { projected } = dividendPlan(chit, t, bid, opts);
  const at = (factor) => breakEvenRate(chit, t, bid, { ...opts, projected: (m) => projected(m) * factor });
  return { low: at(1 - DIVIDEND_SPREAD), high: at(1 + DIVIDEND_SPREAD) };
}

/** Lowest bid at auction t for which taking beats waiting at investment rate `annual`; null = never. */
export function breakEvenBid(chit, t, annual, opts = {}) {
  const wins = (bid) => takeVsWait(chit, t, bid, annual, opts) >= 0;
  if (wins(0)) return 0;
  if (!wins(chit.value)) return null;
  let lo = 0;
  let hi = chit.value;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (wins(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * What auction t is likely to close at, before you know it: the discounts of the other recorded auctions are carried
 * forward (the trend, or their average when there are fewer than 3 or the trend is switched off). The range is the usual
 * +/- DIVIDEND_SPREAD around that discount. A recorded bid is exact (low = high). null when nothing is recorded yet.
 */
export function expectedBid(chit, t, opts = {}) {
  const { members: N, value: V } = chit;
  const real = knownDividend(chit, t);
  if (real) { const bid = V - real.value * (N - t); return { recorded: true, bid, low: bid, high: bid, method: 'recorded', sampleSize: 1 }; }
  const known = [];
  for (let m = 2; m < N; m++) {
    const k = knownDividend(chit, m);
    if (k) known.push({ m, dividend: k.value, discount: k.value * (N - m) });
  }
  if (!known.length) return null;
  const trend = opts.trend === false ? null : discountTrend(known);
  const discount = trend ? trend(t) : mean(known.map((k) => k.dividend)) * (N - t);
  const bidFor = (factor) => Math.min(V, Math.max(0, V - discount * factor));
  return { recorded: false, bid: bidFor(1), low: bidFor(1 + DIVIDEND_SPREAD), high: bidFor(1 - DIVIDEND_SPREAD), method: trend ? 'trend' : 'average', sampleSize: known.length };
}

/** The rates the guide quotes the lowest bid worth taking for: earning more makes taking early easier, so 12% gives the lower bid. */
export const GUIDE_RATES = { fast: 0.12, slow: 0.08 };

/**
 * The bid range at a glance: the likely winning bid (expectedBid), the lowest bid worth taking (breakEvenBid, null = never),
 * and a verdict: 'worth' (even the low end of the likely bid clears the lowest worth taking at 8%), 'not' (even the high end
 * misses it at 12%), otherwise 'close'. verdict is null when there is nothing to compare.
 * scenarios: best to worst for someone taking the chit (a higher winning bid = more cash in hand), each with its own call
 * ('worth' / 'close' / 'not'); empty when the bid is recorded (it is exact) or unknown.
 */
export function bidGuide(chit, t, opts = {}) {
  const expected = expectedBid(chit, t, opts);
  const minFast = breakEvenBid(chit, t, GUIDE_RATES.fast, opts);
  const minSlow = breakEvenBid(chit, t, GUIDE_RATES.slow, opts);
  const need = (m) => m ?? Infinity;
  const call = (bid) => (bid >= need(minSlow) ? 'worth' : bid < need(minFast) ? 'not' : 'close');
  let verdict = null;
  if (expected) verdict = call(expected.low) === 'worth' ? 'worth' : call(expected.high) === 'not' ? 'not' : 'close';
  const scenarios = !expected || expected.recorded ? []
    : [['best', expected.high], ['likely', expected.bid], ['worst', expected.low]].map(([name, bid]) => ({ name, bid, call: call(bid) }));
  return { expected, minFast, minSlow, verdict, scenarios };
}

/** Everything the card shows for one auction and bid. opts: { futureDividend, trend, tax, inflation, mode: 'simple' | 'compound' } */
export function analyze(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const { rows, plan } = schedule(chit, t, bid, opts);
  const waitFlows = rows.map((r) => ({ m: r.m * frequencyOf(chit), amount: net(r, 'wait') }));
  const byRate = RATES.map((rate) => {
    const o = outcome(chit, rows, t, bid, rate / 100, opts);
    return { rate, ...o, take: o.takeProfit >= o.waitProfit, minBid: breakEvenBid(chit, t, rate / 100, opts) };
  });
  const waitPaid = total(rows, 'waitPay');
  const range = breakEvenRange(chit, t, bid, opts);
  return {
    rows, byRate,
    auctionsLeft: N - t, gapMonths: frequencyOf(chit), months: (N - t) * frequencyOf(chit), tax: opts.tax ?? 0, inflation: opts.inflation ?? 0, mode: opts.mode ?? 'compound',
    dividend: plan.own, assumedDividend: plan.assumed, projected: plan.projected, method: plan.method,
    assumedSource: { estimate: 'your estimate', trend: `bid trend of ${plan.sampleSize} auctions`, tested: 'same as this auction' }[plan.method]
      ?? `average of ${plan.sampleSize} auctions`,
    waitPaid, waitGot: V, waitProfit: V - waitPaid, waitReturn: annualRate(waitFlows),
    waitRealReturn: realRate(annualRate(waitFlows), opts.inflation ?? 0),
    takePaid: total(rows, 'takePay'), takeGot: bid,
    breakEvenRate: breakEvenRate(chit, t, bid, opts), breakEvenLow: range.low, breakEvenHigh: range.high,
  };
}

/**
 * Overview of taking at each auction 2..N-1. `projected` (m => dividend per person) is the assumption for auctions without a
 * recorded bid (analyze() returns it); it gives the likely bid, so the discount shrinks as fewer members share it.
 * Recorded bids win.
 */
export function compareAuctions(chit, projected, opts = {}) {
  const { members: N, value: V } = chit;
  const shared = { ...opts, projected };
  const out = [];
  for (let t = Math.max(2, trackFromOf(chit)); t < N; t++) {
    const bid = bidOf(chit, t) ?? V - projected(t) * (N - t);
    out.push({
      t, bid, recorded: bidOf(chit, t) != null,
      needs: breakEvenRate(chit, t, bid, shared),
    });
  }
  return out;
}

/**
 * The bids behind the dividends, for the "Bid trend" note: every auction whose bid is known (recorded, what you paid, or the
 * one being tested) and the next three auctions as projected. Each row: { m, bid, discount, percent (of chit value), dividend, origin }.
 */
export function bidTrend(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const plan = dividendPlan(chit, t, bid, opts);
  const row = (m, dividend, origin) => ({ m, bid: V - dividend * (N - m), discount: dividend * (N - m), percent: (dividend * (N - m)) / V, dividend, origin });
  const seen = [];
  for (let m = 2; m < N; m++) {
    const k = m === t ? { value: plan.own, origin: 'tested' } : knownDividend(chit, m);
    if (k) seen.push(row(m, k.value, k.origin));
  }
  const ahead = [];
  for (let m = t + 1; m < N && ahead.length < 3; m++) if (!knownDividend(chit, m)) ahead.push(row(m, plan.projected(m), 'projected'));
  return { seen, ahead, method: plan.method };
}
