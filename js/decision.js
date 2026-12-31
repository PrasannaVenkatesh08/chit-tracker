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
// used. For every other auction the dividend is assumed to be the AVERAGE of those known ones together with the
// dividend of the bid being tested (or your own estimate, which replaces the average). With nothing recorded yet,
// that average is simply the tested bid's dividend.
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
import { bidOf, installmentOf, frequencyOf, paidDividend } from './calc.js';

export const RATES = [5, 8, 10, 12, 15, 18];

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** The dividend of auction m if it is already known (what you really paid, else worked out from the recorded bid), else null. */
function knownDividend(chit, m) {
  const actual = paidDividend(chit, m);
  if (actual != null) return { value: actual, origin: 'what you paid' };
  const bid = bidOf(chit, m);
  return bid != null ? { value: (chit.value - bid) / (chit.members - m), origin: 'recorded' } : null;
}

function dividendPlan(chit, t, bid, futureDividend) {
  const { members: N, value: V } = chit;
  const own = (V - bid) / (N - t);
  const knownOthers = [];
  for (let m = 2; m < N; m++) {
    const k = m === t ? null : knownDividend(chit, m);
    if (k) knownOthers.push(k.value);
  }
  const average = mean([own, ...knownOthers]);
  const assumed = futureDividend ?? average;
  const at = (m) => {
    if (m === t) return { value: own, origin: 'tested bid' };
    return knownDividend(chit, m) ?? { value: assumed, origin: futureDividend != null ? 'your estimate' : 'average' };
  };
  return { own, assumed, at, sampleSize: knownOthers.length + 1 };
}

/** Auction-by-auction money for both paths. */
export function schedule(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const base = installmentOf(chit);
  const plan = dividendPlan(chit, t, bid, opts.futureDividend ?? null);
  const rows = [];
  for (let m = 1; m <= N; m++) {
    const div = m > 1 && m < N ? plan.at(m) : { value: 0, origin: '' };
    const waitPay = base - div.value;
    rows.push({
      m, dividend: div.value, origin: div.origin,
      waitPay, waitGet: m === N ? V : 0,
      takePay: m < t ? waitPay : base, takeGet: m === t ? bid : 0,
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
  const assumed = dividendPlan(chit, t, bid, opts.futureDividend ?? null).assumed;
  const at = (factor) => breakEvenRate(chit, t, bid, { ...opts, futureDividend: assumed * factor });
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

/** Everything the card shows for one auction and bid. opts: { futureDividend, tax, inflation, mode: 'simple' | 'compound' } */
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
    dividend: plan.own, assumedDividend: plan.assumed,
    assumedSource: opts.futureDividend != null ? 'your estimate' : plan.sampleSize > 1 ? `average of ${plan.sampleSize} auctions` : 'same as this auction',
    waitPaid, waitGot: V, waitProfit: V - waitPaid, waitReturn: annualRate(waitFlows),
    waitRealReturn: realRate(annualRate(waitFlows), opts.inflation ?? 0),
    takePaid: total(rows, 'takePay'), takeGot: bid,
    breakEvenRate: breakEvenRate(chit, t, bid, opts), breakEvenLow: range.low, breakEvenHigh: range.high,
  };
}

/**
 * Overview of taking at each auction 2..N-1. The likely bid assumes a constant dividend per
 * person (so the discount shrinks as fewer members share it); recorded bids win.
 */
export function compareAuctions(chit, dividend, opts = {}) {
  const { members: N, value: V } = chit;
  const shared = { ...opts, futureDividend: dividend };
  const out = [];
  for (let t = 2; t < N; t++) {
    const bid = bidOf(chit, t) ?? V - dividend * (N - t);
    out.push({
      t, bid, recorded: bidOf(chit, t) != null,
      needs: breakEvenRate(chit, t, bid, shared),
    });
  }
  return out;
}
