// "Should I take the chit now?" -- plain cash-flow accounting.
//
// Two paths for the same chit:
//   WAIT : be the last member. You pay (installment - dividend) at auctions 2..N-1, the full
//          installment at 1 and N, and collect the full chit value at auction N.
//   TAKE : win auction t at a given bid. You pay the same as the waiter before t, then the full
//          installment at every auction from t on, and you receive the bid at auction t.
//
// Dividend per non-taker is assumed to be the SAME at every auction (the dividend implied by the
// bid being tested, or your override); recorded bids for other auctions replace the assumption.
//
// Comparing paths at an investment return r (everything counted at the last auction, N):
//   WAIT : the full chit value at auction N, plus what you save by paying less than a taker from auction t on
//          (installment minus dividend instead of the full installment); each saving invested at r until N.
//   TAKE : the bid you receive at auction t, invested at r until N. After taking you pay the full installment.
// Time is counted in real months: the gap between auctions is `frequency` months (e.g. every 4 months).
// Whichever ends with more money wins. (Installments before auction t are identical on both paths.)
import { bidOf, installmentOf, frequencyOf } from './calc.js';

export const RATES = [8, 10, 12, 15, 18];
export const monthlyRate = (annual) => (1 + annual) ** (1 / 12) - 1;

function dividendPlan(chit, t, bid, futureDividend) {
  const { members: N, value: V } = chit;
  const own = (V - bid) / (N - t);
  const assumed = futureDividend ?? own;
  const at = (m) => {
    if (m === t) return { value: own, origin: 'tested bid' };
    const known = bidOf(chit, m);
    if (known != null) return { value: (V - known) / (N - m), origin: 'recorded' };
    return { value: assumed, origin: futureDividend != null ? 'your estimate' : 'same as this auction' };
  };
  return { own, assumed, at };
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

const net = (r, path) => r[`${path}Get`] - r[`${path}Pay`];
const total = (rows, key) => rows.reduce((s, r) => s + r[key], 0);

/** Yearly rate that makes the flows sum to zero (bisection). Flows carry elapsed months `m`. null when there is no single root. */
function annualRate(flows) {
  const npv = (r) => flows.reduce((s, f) => s + f.amount / (1 + r) ** f.m, 0);
  let lo = -0.5;
  let hi = 5;
  const sign = npv(lo);
  if (sign * npv(hi) > 0) return null;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) * sign > 0) lo = mid;
    else hi = mid;
  }
  return (1 + (lo + hi) / 2) ** 12 - 1;
}

/** Final amounts at auction N if any money is invested at `annual` (0.08 = 8%). */
function finalAmounts(chit, rows, t, bid, annual) {
  const N = chit.members;
  const growth = (m) => (1 + monthlyRate(annual)) ** ((N - m) * frequencyOf(chit));
  const bidFv = bid * growth(t);
  // Money a waiter does NOT have to pay (installment minus dividend, versus the taker's full installment).
  // It stays in the waiter's pocket, so it can earn the same return as the taker's invested bid.
  const extraFv = savings(chit, rows, t).reduce((s, x) => s + x.save * growth(x.m), 0);
  return { bidFv, extraFv, takeFinal: bidFv, waitFinal: chit.value + extraFv };
}

/** Per auction from t on: how much less the waiter pays than the taker (the dividend, as a smaller payment). */
function savings(chit, rows, t) {
  const N = chit.members;
  return rows.filter((r) => r.m >= t && r.m < N)
    .map((r) => ({ m: r.m, waitPay: r.waitPay, takePay: r.takePay, save: r.takePay - r.waitPay, monthsLeft: (N - r.m) * frequencyOf(chit) }));
}

/** Take-path final amount minus wait-path final amount (positive = taking wins). */
export function takeVsWait(chit, t, bid, annual, opts = {}) {
  const f = finalAmounts(chit, schedule(chit, t, bid, opts).rows, t, bid, annual);
  return f.takeFinal - f.waitFinal;
}

/** Yearly interest you effectively pay to get the pot at auction t instead of waiting. */
export function costOfTaking(chit, t, bid, opts = {}) {
  const { rows } = schedule(chit, t, bid, opts);
  const flows = rows.filter((r) => r.m >= t).map((r) => ({ m: r.m * frequencyOf(chit), amount: net(r, 'take') - net(r, 'wait') }));
  const rate = annualRate(flows);
  return rate == null ? Infinity : Math.max(0, rate);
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

/** Everything the card shows for one auction and bid. */
export function analyze(chit, t, bid, opts = {}) {
  const { members: N, value: V } = chit;
  const { rows, plan } = schedule(chit, t, bid, opts);
  const waitFlows = rows.map((r) => ({ m: r.m * frequencyOf(chit), amount: net(r, 'wait') }));
  const byRate = RATES.map((rate) => {
    const f = finalAmounts(chit, rows, t, bid, rate / 100);
    return { rate, ...f, take: f.takeFinal >= f.waitFinal, minBid: breakEvenBid(chit, t, rate / 100, opts) };
  });
  const waitPaid = total(rows, 'waitPay');
  const dividendsNominal = rows.filter((r) => r.m >= t && r.m < N).reduce((s, r) => s + r.takePay - r.waitPay, 0);
  return {
    rows, byRate, dividendsNominal,
    savings: savings(chit, rows, t).map((x) => ({ ...x, grown: x.save * (1 + monthlyRate(RATES[0] / 100)) ** x.monthsLeft })),
    auctionsLeft: N - t, gapMonths: frequencyOf(chit), months: (N - t) * frequencyOf(chit),
    dividend: plan.own, assumedDividend: plan.assumed,
    assumedSource: opts.futureDividend != null ? 'your estimate' : 'same as this auction',
    waitPaid, waitGot: V, waitProfit: V - waitPaid, waitReturn: annualRate(waitFlows),
    takePaid: total(rows, 'takePay'), takeGot: bid,
    takeCost: costOfTaking(chit, t, bid, opts),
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
      cost: costOfTaking(chit, t, bid, shared),
      winsAt: RATES.filter((r) => takeVsWait(chit, t, bid, r / 100, shared) >= 0),
    });
  }
  return out;
}
