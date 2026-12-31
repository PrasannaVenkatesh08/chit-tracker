import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, summarize, takenMonth, dueDate, scheduledDate, paidDividend, monthPlan } from '../js/calc.js';
import { looksLikeClientId } from '../js/drive.js';
import { analyze, schedule, breakEvenBid, breakEvenRate, compareAuctions, takeVsWait, burden, breakEvenRange, DIVIDEND_SPREAD, discountTrend, bidTrend, withOtherChits, burdenPeaks } from '../js/decision.js';

// The worked example: 2L chit, 10 members, 20K installment.
// The referee for break-even tests, written straight from the definition and sharing no code with the app's maths:
// put every rupee of each path on its real date, grow it to the last auction at the same yearly return, and find
// the return at which both paths end with the same wealth. (No tax, no inflation.)
function refereeBreakEven(c, t, bid, mode = 'compound', opts = {}) {
  const { rows } = schedule(c, t, bid, opts);
  const f = c.frequency || 1;
  const growth = (rate, years) => (mode === 'simple' ? 1 + rate * years : (1 + rate) ** years);
  const lead = (rate) => rows.reduce((sum, r) => {
    const years = ((c.members - r.m) * f) / 12;
    return sum + ((r.takeGet - r.takePay) - (r.waitGet - r.waitPay)) * growth(rate, years);
  }, 0);
  let [lo, hi] = [0, 11];
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (lead(mid) >= 0) hi = mid;
    else lo = mid;
  }
  return hi;
}

const chit = (entries = {}) => ({ value: 200000, members: 10, startDate: '2025-01-05', entries });

test('month 2: bid 1.6L -> 40K discount, 5K dividend to each of 8 non-takers', () => {
  const r = rows(chit({ 2: { bid: 160000, winner: 'other' } }))[1];
  assert.equal(r.perHead, 5000);
  assert.equal(r.expected, 15000);
});

test('collections add up to the winning bid', () => {
  // 8 non-takers pay 15K, agent + winner pay 20K  => 160K = bid
  assert.equal(8 * 15000 + 2 * 20000, 160000);
});

test('after I take the chit I pay the full installment and get no dividends', () => {
  const c = chit({
    2: { bid: 160000, winner: 'other' },
    3: { bid: 170000, winner: 'me' },
    4: { bid: 180000, winner: 'other' },
  });
  const rs = rows(c);
  assert.equal(takenMonth(c), 3);
  assert.equal(rs[1].expected, 15000);        // month 2: before taking, dividend 5K
  assert.equal(rs[2].expected, 20000);        // month 3: the month I win, pay full
  assert.equal(rs[3].expected, 20000);        // month 4: after taking, full
  assert.equal(rs[2].prize, 170000);
});

test('month 1 and last month have no discount', () => {
  const rs = rows(chit());
  assert.equal(rs[0].expected, 20000);
  assert.equal(rs[9].expected, 20000);
});

test('if I lose every auction I am the last member', () => {
  const entries = {};
  for (let n = 2; n <= 9; n++) entries[n] = { bid: 190000, winner: 'other' };
  assert.equal(takenMonth(chit(entries)), 10);
});

test('summary: paid / prize / net', () => {
  const c = chit({
    1: { paid: true },
    2: { bid: 160000, winner: 'other', paid: true },
    3: { bid: 170000, winner: 'me', paid: true },
  });
  const s = summarize(c);
  assert.equal(s.totalPaid, 20000 + 15000 + 20000);
  assert.equal(s.totalPrize, 170000);
  assert.equal(s.net, 170000 - 55000);
});

const near = (actual, expected, tol = 0.005) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} not within ${tol} of ${expected}`);

test('wait path: 20K, then 17.5K x 8, then 20K = 1,80,000 in; 2L out', () => {
  const { rows } = schedule(chit(), 2, 180000);
  assert.deepEqual(rows.map((r) => r.waitPay), [20000, ...Array(8).fill(17500), 20000]);
  const a = analyze(chit(), 2, 180000);
  assert.equal(a.waitPaid, 180000);
  assert.equal(a.waitGot, 200000);
  assert.equal(a.waitProfit, 20000);
});

test('take at auction 2 for 1.8L: pays 20K every auction (2L in), gets 1.8L', () => {
  const a = analyze(chit(), 2, 180000);
  assert.deepEqual(a.rows.map((r) => r.takePay), Array(10).fill(20000));
  assert.equal(a.takePaid, 200000);
  assert.equal(a.takeGot, 180000);
  assert.equal(a.rows[1].takeGet, 180000);
});

test('taking at auction 5 pays the waiter amount before auction 5, full after', () => {
  const rows = schedule(chit(), 5, 190000).rows;
  assert.equal(rows[3].takePay, rows[3].waitPay);   // auction 4: same as waiting
  assert.equal(rows[4].takePay, 20000);             // auction 5 on: full installment
  assert.equal(rows[4].takeGet, 190000);
});

test('waiting earns roughly 30% a year on your own money (1.8L in, 2L out)', () => {
  const r = analyze(chit(), 2, 180000).waitReturn;
  assert.ok(r > 0.25 && r < 0.35, `waitReturn=${r}`);
});

test('taking at 1.8L in auction 2: break-even matches the equal-footing referee, and is above the old 35.1%', () => {
  // Waiting also earns interest on the 2,500 a month it saves, so taking has to earn a bit more than the old
  // "1.8L must grow to 2.2L in 8 months" answer (1.2222^1.5 - 1 = 35.1%).
  const rate = breakEvenRate(chit(), 2, 180000);
  near(rate, refereeBreakEven(chit(), 2, 180000), 1e-9);
  assert.ok(rate > 1.2222 ** 1.5 - 1, `rate=${rate}`);
});

test('break-even equals the referee for several chits (compound and simple)', () => {
  const mk = (value, members, frequency) => ({ value, members, frequency, startDate: '2026-01-05', entries: {} });
  const cases = [
    [mk(500000, 10, 1), 3, 380000], [mk(500000, 10, 1), 3, 470000], [mk(1000000, 20, 1), 5, 920000],
    [mk(1000000, 20, 1), 5, 970000], [mk(600000, 12, 4), 4, 540000], [chit(), 2, 180000],
  ];
  for (const [c, t, bid] of cases) {
    for (const mode of ['compound', 'simple']) near(breakEvenRate(c, t, bid, { mode }), refereeBreakEven(c, t, bid, mode), 1e-9);
  }
  // the case that showed the flaw: 10L chit, 20 monthly, take at 5 for 9.2L. The old formula said 13.7%, the right answer is 14.3%.
  near(breakEvenRate(mk(1000000, 20, 1), 5, 920000), 0.143, 0.0006);
});

test('break-even: 0 when taking wins at any return, Infinity when it never wins, null without a bid', () => {
  assert.equal(breakEvenRate(chit(), 2, 200000), 0);
  assert.equal(breakEvenRate(chit(), 2, 1000), Infinity);
  assert.equal(breakEvenRate(chit(), 2, 0), null);
});

test('returns tested: 5, 8, 10, 12, 15, 18 - taking never beats waiting at 1.8L', () => {
  const a = analyze(chit(), 2, 180000);
  assert.deepEqual(a.byRate.map((r) => r.rate), [5, 8, 10, 12, 15, 18]);
  assert.ok(a.byRate.every((r) => !r.take && r.takeProfit < r.waitProfit));
});

test('taking only wins when the investment return exceeds the cost', () => {
  assert.ok(takeVsWait(chit(), 2, 180000, 0.30) < 0);
  assert.ok(takeVsWait(chit(), 2, 180000, 0.45) > 0);
});

test('zero discount: taking early always wins', () => {
  assert.ok(analyze(chit(), 2, 200000).byRate.every((r) => r.take));
});

test('break-even bid is the exact tipping point', () => {
  const be = breakEvenBid(chit(), 2, 0.18);
  assert.ok(be > 185000 && be < 200000, `be=${be}`);
  assert.ok(takeVsWait(chit(), 2, be + 1, 0.18) > 0);
  assert.ok(takeVsWait(chit(), 2, be - 1, 0.18) < 0);
});

test('recorded bids replace the constant-dividend assumption', () => {
  const c = chit({ 5: { bid: 170000, winner: 'other' } });  // 30K / 5 = 6K each
  const row = schedule(c, 2, 180000).rows[4];
  assert.equal(row.dividend, 6000);
  assert.equal(row.origin, 'recorded');
});

test('an explicit later dividend overrides the assumption', () => {
  const rows = schedule(chit(), 2, 180000, { futureDividend: 1000 }).rows;
  assert.equal(rows[1].dividend, 2500);   // tested auction stays real
  assert.equal(rows[2].dividend, 1000);
});

test('overview: likely bids rise as fewer members share a constant dividend', () => {
  const rows = compareAuctions(chit(), () => 2500);
  assert.equal(rows.length, 8);
  assert.equal(rows[0].bid, 180000);   // auction 2: 2L - 2.5K x 8
  assert.equal(rows[7].bid, 197500);   // auction 9: 2L - 2.5K x 1
  assert.ok(rows.every((r) => r.needs > 0.3));
});

test('final profit: wait = pot - paid + interest on what you save; take = invested bid - paid', () => {
  const a = analyze(chit(), 2, 180000);
  const r = a.byRate.find((x) => x.rate === 8);
  assert.equal(a.months, 8);
  assert.equal(a.waitProfit, 20000);                          // before any interest: 2L pot - 1.8L paid
  // the 2,500 saved in each of auctions 2..9 earns 8% until auction 10
  let saved = 0;
  for (let m = 2; m <= 9; m++) saved += 2500 * (1.08 ** ((10 - m) / 12) - 1);
  near(r.waitInterest, saved, 0.01);
  near(r.waitProfit, 20000 + saved, 0.01);
  near(r.takeProfit, 180000 * 1.08 ** (8 / 12) - 200000, 0.01); // 1.8L grown 8 months - 2L paid
  near(r.takeProfit - r.waitProfit, takeVsWait(chit(), 2, 180000, 0.08), 0.001);
});

test('auctions every 4 months: 8 auctions left = 32 months of interest', () => {
  const c = { ...chit(), frequency: 4 };
  const a = analyze(c, 2, 180000);
  assert.equal(a.months, 32);
  assert.equal(a.auctionsLeft, 8);
  near(a.byRate.find((r) => r.rate === 8).bidFv, 180000 * 1.08 ** (32 / 12), 0.01);   // 1.8L at 8% for 32 months
  assert.equal(dueDate(c, 2), '2025-05-05');                     // second auction is 4 months after the first
  assert.equal(dueDate(c, 3), '2025-09-05');
});

test('longer gaps make taking early easier to win', () => {
  const monthly = analyze(chit(), 2, 180000);
  const fourMonthly = analyze({ ...chit(), frequency: 4 }, 2, 180000);
  assert.ok(fourMonthly.breakEvenRate < monthly.breakEvenRate);
});

const big = () => ({ value: 600000, members: 12, startDate: '2025-01-05', frequency: 4, entries: {} });

test('6L chit, 5.2L bid at auction 2, every 4 months: money in and out', () => {
  const a = analyze(big(), 2, 520000);
  assert.equal(a.waitPaid, 520000);          // 50K + 42K x 10 + 50K
  assert.equal(a.takePaid, 600000);          // 50K x 12
  assert.equal(a.waitProfit, 80000);
  const r = a.byRate.find((x) => x.rate === 8);
  near(r.bidFv, 672072, 1);                  // 5.2L for 40 months at 8%
  near(r.takeProfit, 72072, 1);              // 6,72,072 back - 6,00,000 paid
  assert.equal(r.take, false);               // 72,072 < 80,000
  near(a.breakEvenRate, refereeBreakEven(big(), 2, 520000), 1e-9);
});

test('taking at auction 3: the auction-2 payment is already reduced by its dividend', () => {
  const rows = schedule(chit(), 3, 170000).rows;
  assert.ok(rows[1].takePay < 20000);        // auction 2 paid less than the full 20K
  assert.equal(rows[1].takePay, rows[1].waitPay);
  assert.equal(rows[2].takePay, 20000);      // full installment from the auction you take
});

test('tax: charged on the interest of the invested bid, at the slab rate', () => {
  const none = analyze(big(), 2, 520000).byRate.find((x) => x.rate === 8);
  const taxed = analyze(big(), 2, 520000, { tax: 0.3 }).byRate.find((x) => x.rate === 8);
  near(taxed.interest, 152072, 1);
  near(taxed.taxDue, 0.3 * 152072, 1);       // 45,622
  near(taxed.takeProfit, none.takeProfit - taxed.taxDue, 0.01);
  near(taxed.waitInterest, none.waitInterest, 1e-6);   // what waiting saves earns the same interest ...
  near(taxed.waitTaxDue, 0.3 * none.waitInterest, 1e-6); // ... and is taxed at the same rate
  near(taxed.waitProfit, none.waitProfit - taxed.waitTaxDue, 0.01);
  assert.equal(analyze(big(), 2, 520000).tax, 0);
});

test('tax raises the return you need and the bid you need', () => {
  assert.ok(breakEvenRate(big(), 2, 520000, { tax: 0.3 }) > breakEvenRate(big(), 2, 520000));
  assert.ok(breakEvenBid(big(), 2, 0.1, { tax: 0.3 }) > breakEvenBid(big(), 2, 0.1));
});

test('simple interest: 5.1L at 10% for 40 months = 51,000 x 3.33 = 1,70,000', () => {
  const si = analyze(big(), 2, 510000, { mode: 'simple' });
  const r = si.byRate.find((x) => x.rate === 10);
  near(r.interest, 170000, 0.01);
  near(r.bidFv, 680000, 0.01);
  near(r.takeProfit, 80000, 0.01);            // 6,80,000 back - 6,00,000 paid
  // waiting saves 9,000 in each of auctions 2..11, which has (12 - m) x 4 months left: 10% x 9,000 x (4/12) x (10 + 9 + ... + 1)
  near(r.waitInterest, 0.1 * 9000 * (4 / 12) * 55, 0.01);       // 16,500
  near(r.waitProfit, 90000 + 16500, 0.01);
  assert.equal(r.take, false);                // 80,000 < 1,06,500
  // simple interest is a straight line in the rate: (6L + 90,000 - 5.1L) / (5.1L x 40/12 - 9,000 x 55/3) = 1,80,000 / 15,35,000
  near(si.breakEvenRate, 180000 / (510000 * (40 / 12) - (9000 * 55) / 3), 1e-9);   // about 11.7% (the old formula said 10.6%)
  assert.equal(si.mode, 'simple');
});

test('compound is the default and earns more than simple for the same years', () => {
  const ci = analyze(big(), 2, 510000);
  const r = ci.byRate.find((x) => x.rate === 10);
  assert.equal(ci.mode, 'compound');
  near(r.bidFv, 700722, 1);
  assert.ok(ci.breakEvenRate < analyze(big(), 2, 510000, { mode: 'simple' }).breakEvenRate);   // compound needs less than simple (~10.4% vs 11.7%)
});

test('tax on 5.2L at 10% for 3 years (auction 3): compound 51,636, simple 46,800 at 30%', () => {
  const pick = (mode) => analyze(big(), 3, 520000, { tax: 0.3, mode }).byRate.find((x) => x.rate === 10);
  near(pick('compound').interest, 172120, 0.01);
  near(pick('compound').taxDue, 51636, 0.01);
  near(pick('simple').interest, 156000, 0.01);
  near(pick('simple').taxDue, 46800, 0.01);
});

test('simple-interest tax also moves the break-even bid up', () => {
  assert.ok(breakEvenBid(big(), 2, 0.1, { tax: 0.3, mode: 'simple' }) > breakEvenBid(big(), 2, 0.1, { mode: 'simple' }));
});

test('Google Client ID shape check', () => {
  assert.ok(looksLikeClientId('1234567890-abc123def456.apps.googleusercontent.com'));
  assert.ok(!looksLikeClientId('GOCSPX-someClientSecret'));          // a client secret
  assert.ok(!looksLikeClientId('my-project-123456'));                // a project id
  assert.ok(!looksLikeClientId(' 1234567890-abc.apps.googleusercontent.com'));   // stray space
  assert.ok(!looksLikeClientId(''));
});

// ---- dividend from what you actually paid (round-off) ----
const fifty = (entries) => ({ id: 'f', name: 'Fifty', value: 500000, members: 10, startDate: '2026-01-05', entries });

test('bid says 25,000 to pay, but you paid 26,000 (round-off): your dividend is 24,000', () => {
  const noTyped = rows(fifty({ 2: { bid: 300000, winner: 'other', paid: true } }))[1];
  assert.equal(noTyped.perHead, 25000);
  assert.equal(noTyped.expected, 25000);
  assert.equal(noTyped.myDividend, 25000);                 // nothing typed: worked out from the bid
  assert.equal(noTyped.roundOff, 0);

  const r = rows(fifty({ 2: { bid: 300000, winner: 'other', paid: true, paidOverride: 26000 } }))[1];
  assert.equal(r.expected, 25000);                         // what the bid says
  assert.equal(r.paidAmount, 26000);                       // what you really paid
  assert.equal(r.myDividend, 24000);                       // 50,000 - 26,000
  assert.equal(r.roundOff, 1000);
  const s = summarize(fifty({ 2: { bid: 300000, winner: 'other', paid: true, paidOverride: 26000 } }));
  assert.equal(s.totalPaid, 26000);
  assert.equal(s.totalDividend, 24000);
});

test('a typed amount only counts once it is marked paid, and never after you took the chit', () => {
  assert.equal(paidDividend(fifty({ 2: { bid: 300000, winner: 'other', paidOverride: 26000 } }), 2), null);   // not marked paid
  const mine = fifty({ 2: { bid: 300000, winner: 'me', paid: true, paidOverride: 26000 }, 3: { bid: 350000, winner: 'other', paid: true, paidOverride: 44000 } });
  assert.equal(rows(mine)[2].myDividend, 0);               // auction 3 is after I took it: full installment, no dividend
  assert.equal(paidDividend(mine, 3), null);
  assert.equal(paidDividend(fifty({ 1: { paid: true, paidOverride: 49000 } }), 1), null);   // month 1 has no dividend
});

test('a dividend can be known from the payment even before the bid is entered', () => {
  const r = rows(fifty({ 2: { paid: true, paidOverride: 26000 } }))[1];
  assert.equal(r.myDividend, 24000);
  assert.equal(r.bid, null);
});

test('the decision uses the dividend you really got for auctions you already paid', () => {
  const c = fifty({ 2: { bid: 300000, winner: 'other', paid: true, paidOverride: 26000 } });
  const row = schedule(c, 3, 420000).rows[1];
  assert.equal(row.waitPay, 26000);
  assert.equal(row.takePay, 26000);                        // taking at 3: auction 2 is the same for both paths
  assert.equal(row.origin, 'what you paid');
});

// ---- month by month ----
const monthly = (entries = {}) => ({ id: 'a', name: 'Alpha', value: 100000, members: 10, startDate: '2026-01-05', entries });
const fourMonthly = (entries = {}) => ({ id: 'b', name: 'Beta', value: 200000, members: 5, startDate: '2026-01-20', frequency: 4, entries });

test('month plan: each calendar month lists the chits that fall due, with the money needed', () => {
  const plan = monthPlan([monthly(), fourMonthly()]);
  assert.deepEqual(plan.slice(0, 5).map((m) => m.key), ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);
  assert.deepEqual(plan[0].items.map((x) => x.chit.name), ['Alpha', 'Beta']);        // sorted by due date
  assert.equal(plan[0].toPay, 10000 + 40000);                                           // both auction 1, full installments
  assert.equal(plan[1].items.length, 1);                                                // Feb: only the monthly chit
  assert.equal(plan[1].pending, 1);                                                     // its bid is not recorded yet
  assert.deepEqual(plan[4].items.map((x) => x.chit.name), ['Alpha', 'Beta']);           // May: both again (Beta auction 2)
});

test('month plan: paid amounts are split out, and fully paid past months stay in the list', () => {
  const a = monthly({ 1: { paid: true, paidOverride: 10000 } });
  const b = fourMonthly({ 1: { paid: true } });
  const plan = monthPlan([a, b]);
  assert.equal(plan[0].key, '2026-01');                                                 // January is fully paid but still listed
  assert.deepEqual([plan[0].toPay, plan[0].pending], [0, 0]);
  assert.equal(plan[0].paid, 10000 + 40000);
  const jan = monthPlan([monthly(), fourMonthly({ 1: { paid: true } })])[0];
  assert.equal(jan.toPay, 10000);
  assert.equal(jan.paid, 40000);
  assert.deepEqual(monthPlan([]), []);
});

test('month plan: a recorded bid lowers that month\'s amount and clears the pending flag', () => {
  const a = monthly({ 2: { bid: 82000, winner: 'other' } });                            // 18,000 / 8 = 2,250 dividend
  const feb = monthPlan([a]).find((m) => m.key === '2026-02');
  assert.equal(feb.toPay, 10000 - 2250);
  assert.equal(feb.pending, 0);
});

// ---- Google account picker (Prasanna built in, Add new on the device) ----
const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};
const accounts = await import('../js/store.js');
const { GOOGLE_CLIENTS } = await import('../js/config.js');

test('Prasanna is built in and used until you choose another account', () => {
  memory.clear();
  assert.deepEqual(accounts.getGoogleAccounts().map((a) => a.name), ['Prasanna']);
  assert.equal(accounts.getSelectedAccount().name, 'Prasanna');
  assert.equal(accounts.getClientId(), GOOGLE_CLIENTS[0].id);
});

test('Add new saves an account, selects it, and choosing Prasanna switches back', () => {
  memory.clear();
  accounts.addGoogleAccount(' Home ', ' 111-abc.apps.googleusercontent.com ');
  assert.deepEqual(accounts.getGoogleAccounts().map((a) => a.name), ['Prasanna', 'Home']);
  assert.equal(accounts.getClientId(), '111-abc.apps.googleusercontent.com');      // trimmed + selected
  accounts.selectGoogleAccount('Prasanna');
  assert.equal(accounts.getClientId(), GOOGLE_CLIENTS[0].id);
});

test('Add new refuses empty or built-in names, and re-adding a name replaces its ID', () => {
  memory.clear();
  assert.throws(() => accounts.addGoogleAccount('  ', 'x'), /name/);
  assert.throws(() => accounts.addGoogleAccount('prasanna', 'x'), /already/);
  accounts.addGoogleAccount('Home', '1-a.apps.googleusercontent.com');
  accounts.addGoogleAccount('home', '2-b.apps.googleusercontent.com');
  assert.equal(accounts.getGoogleAccounts().length, 2);
  assert.equal(accounts.getClientId(), '2-b.apps.googleusercontent.com');
});

test('a removed or unknown selection falls back to Prasanna', () => {
  memory.clear();
  accounts.selectGoogleAccount('Ghost');
  assert.equal(accounts.getSelectedAccount().name, 'Prasanna');
});

// ---- moving an auction date ----
const movable = (entries = {}, extra = {}) => ({ id: 'm', name: 'Movable', value: 100000, members: 10, startDate: '2026-01-05', entries, ...extra });

test('an auction you move keeps its own date, and the later auctions count from it', () => {
  const c = movable({ 4: { auctionDate: '2026-05-05' } });          // planned 5 Apr, shifted one month
  assert.equal(scheduledDate(c, 4), '2026-04-05');                  // what the schedule says, ignoring the move
  assert.deepEqual([3, 4, 5, 6].map((n) => dueDate(c, n)), ['2026-03-05', '2026-05-05', '2026-06-05', '2026-07-05']);
  assert.equal(rows(c)[3].dateSet, true);
  assert.equal(rows(c)[4].dateSet, false);
});

test('the shift also follows the chit frequency', () => {
  const c = movable({ 2: { auctionDate: '2026-06-05' } }, { frequency: 4 });   // planned 5 May
  assert.deepEqual([1, 2, 3, 4].map((n) => dueDate(c, n)), ['2026-01-05', '2026-06-05', '2026-10-05', '2027-02-05']);
});

test('pinning the next auction moves only one auction; a later pin wins over an earlier one', () => {
  const c = movable({ 4: { auctionDate: '2026-04-15' }, 5: { auctionDate: '2026-05-05' } });
  assert.deepEqual([4, 5, 6].map((n) => dueDate(c, n)), ['2026-04-15', '2026-05-05', '2026-06-05']);
});

test('moved dates drive the month plan, overdue checks and the next due', () => {
  const c = movable({ 2: { auctionDate: '2026-03-20' } });
  const plan = monthPlan([c]);
  assert.ok(plan.find((m) => m.key === '2026-03').items.some((x) => x.row.n === 2));
  assert.ok(!plan.find((m) => m.key === '2026-02'));                 // nothing falls due in Feb any more
  assert.equal(summarize(movable({ 1: { paid: true }, 2: { auctionDate: '2026-03-20' } })).nextDue.date, '2026-03-20');
});

test('returns date each payment by its auction, and an old saved "paid on" date is ignored', () => {
  const plain = chit({ 1: { paid: true }, 2: { bid: 160000, winner: 'me', paid: true } });
  const legacy = chit({ 1: { paid: true, paidDate: '2030-01-01' }, 2: { bid: 160000, winner: 'me', paid: true, paidDate: '2030-06-01' } });
  assert.equal(summarize(legacy).irr, summarize(plain).irr);
  assert.equal('paidDate' in rows(legacy)[0], false);
});

test('rows tell whether an auction is before you took the chit (no dividend after)', () => {
  const rs = rows(fifty({ 3: { bid: 300000, winner: 'me' } }));
  assert.deepEqual([2, 3, 4].map((n) => rs[n - 1].beforeTaking), [true, false, false]);
  assert.equal(rs[3].myDividend, 0);
  assert.equal(rows(fifty({}))[3].beforeTaking, true);          // nothing decided yet
});

// ---- tax: slab + surcharge (from 50 lakh a year) + cess ----
const { effectiveTaxRate, surchargeRate, taxBreakdown, LAKH } = await import('../js/tax.js');

test('surcharge starts at 50 lakh a year and steps up, capped at 25%', () => {
  assert.deepEqual([0, 49 * LAKH, 50 * LAKH, 99 * LAKH, 100 * LAKH, 199 * LAKH, 200 * LAKH, 900 * LAKH].map(surchargeRate),
    [0, 0, 0.10, 0.10, 0.15, 0.15, 0.25, 0.25]);
  assert.equal(surchargeRate(null), 0);
});

test('effective tax = slab x (1 + surcharge) x (1 + cess)', () => {
  near(effectiveTaxRate({ slab: 30, income: 40 * LAKH }), 0.312, 1e-9);                 // cess only
  near(effectiveTaxRate({ slab: 30 }), 0.312, 1e-9);                                    // no income given
  near(effectiveTaxRate({ slab: 30, income: 60 * LAKH }), 0.3432, 1e-9);                // 10% surcharge + 4% cess
  near(effectiveTaxRate({ slab: 30, income: 150 * LAKH }), 0.3588, 1e-9);
  near(effectiveTaxRate({ slab: 30, income: 300 * LAKH }), 0.39, 1e-9);
  near(effectiveTaxRate({ slab: 30, income: 60 * LAKH, cess: 0 }), 0.33, 1e-9);         // cess box set to 0
  assert.ok(effectiveTaxRate({ slab: 30, cess: 9999 }) < 1);                            // never above 100%
});

test('a higher effective rate takes more tax off the interest', () => {
  const at = (tax) => analyze(big(), 2, 520000, { tax }).byRate.find((x) => x.rate === 8).taxDue;
  near(at(0.3432) / at(0.312), 0.3432 / 0.312, 1e-9);
});

test('tax extras are remembered, with safe defaults', () => {
  memory.clear();
  assert.deepEqual(accounts.getTaxExtra(), { income: null, cess: 4 });
  accounts.setTaxExtra({ income: 6000000, cess: 0 });
  assert.deepEqual(accounts.getTaxExtra(), { income: 6000000, cess: 0 });
  memory.set('chit-tracker.taxExtra', 'not json');
  assert.deepEqual(accounts.getTaxExtra(), { income: null, cess: 4 });
});

// ---- inflation: every amount counted in today's rupees ----
const inflChit = () => fifty({});

test('inflation: profits are discounted by when each amount is paid or received', () => {
  const c = inflChit();
  const { rows: sched } = schedule(c, 3, 380000);
  const todays = (key) => sched.reduce((sum, r) => sum + r[key] / 1.06 ** (r.m / 12), 0);   // paid at auction m = m months from now
  const a = analyze(c, 3, 380000, { inflation: 0.06 });
  const r8 = a.byRate.find((x) => x.rate === 8);
  near(r8.waitProfit, (500000 + r8.waitInterest - r8.waitTaxDue) / 1.06 ** (10 / 12) - todays('waitPay'), 1e-6);
  near(r8.takeProfit, r8.bidFv / 1.06 ** (10 / 12) - todays('takePay'), 1e-6);
  // plain profit minus what inflation takes off = the inflation-adjusted profit
  near(r8.takeProfit, r8.bidFv - r8.taxDue - a.takePaid - r8.takeInflation, 1e-6);
  near(r8.waitProfit, 500000 + r8.waitInterest - r8.waitTaxDue - a.waitPaid - r8.waitInflation, 1e-6);
  assert.equal(a.inflation, 0.06);
});

test('inflation off (0 or missing) changes nothing', () => {
  const c = inflChit();
  const plain = analyze(c, 3, 380000, { tax: 0.3 });
  const zero = analyze(c, 3, 380000, { tax: 0.3, inflation: 0 });
  assert.deepEqual(zero.byRate.map((r) => [r.takeProfit, r.waitProfit]), plain.byRate.map((r) => [r.takeProfit, r.waitProfit]));
  assert.equal(plain.byRate[0].takeInflation, 0);
  assert.equal(plain.byRate[0].waitInflation, 0);
});

test('inflation: break-even rate and bid still tie the two paths exactly', () => {
  const c = inflChit();
  for (const mode of ['simple', 'compound']) {
    const opts = { inflation: 0.06, tax: 0.3, mode };
    const rate = breakEvenRate(c, 3, 380000, opts);
    near(takeVsWait(c, 3, 380000, rate, opts), 0, 1e-4);
    const bid = breakEvenBid(c, 3, 0.1, opts);
    near(takeVsWait(c, 3, bid, 0.1, opts), 0, 1e-3);
  }
});

test('inflation: real return of waiting is the Fisher rate', () => {
  const a = analyze(inflChit(), 3, 380000, { inflation: 0.06 });
  near(a.waitRealReturn, (1 + a.waitReturn) / 1.06 - 1, 1e-12);
  assert.equal(analyze(inflChit(), 3, 380000).waitRealReturn, analyze(inflChit(), 3, 380000).waitReturn);
});

test('inflation switch is remembered, with defaults', () => {
  memory.clear();
  assert.deepEqual(accounts.getInflation(), { on: false, rate: 6 });
  accounts.setInflation({ on: true, rate: 7.5 });
  assert.deepEqual(accounts.getInflation(), { on: true, rate: 7.5 });
  memory.set('chit-tracker.inflation', '{{bad');
  assert.deepEqual(accounts.getInflation(), { on: false, rate: 6 });
});

// ---- future dividends = the average of the dividends already known ----
test('trend switched off: future dividends are the average of this auction and the recorded ones', () => {
  // Tested auction 2: 2L - 1.8L bid = 20,000 shared by 8 = 2,500. Recorded: auction 5 = 30,000 / 5 = 6,000, auction 6 = 20,000 / 4 = 5,000.
  const c = chit({ 5: { bid: 170000, winner: 'other' }, 6: { bid: 180000, winner: 'other' } });
  const a = analyze(c, 2, 180000, { trend: false });
  const rows = schedule(c, 2, 180000, { trend: false }).rows;
  assert.equal(a.assumedDividend, 4500);                              // (2,500 + 6,000 + 5,000) / 3
  assert.equal(a.assumedSource, 'average of 3 auctions');
  assert.equal(rows[2].dividend, 4500);                               // auction 3: nothing recorded -> the average
  assert.equal(rows[2].origin, 'average');
  assert.equal(rows[4].dividend, 6000);                               // recorded ones stay as they are
  assert.equal(rows[5].dividend, 5000);
  assert.equal(rows[1].dividend, 2500);                               // the tested auction keeps its own
});

test('the average also uses what you really paid, and your own estimate replaces it', () => {
  const c = chit({ 4: { paid: true, paidOverride: 16500 }, 5: { bid: 170000, winner: 'other' } });   // dividends 3,500 and 6,000
  assert.equal(analyze(c, 2, 180000, { trend: false }).assumedDividend, 4000);   // (2,500 + 3,500 + 6,000) / 3
  const mine = analyze(c, 2, 180000, { futureDividend: 1000 });
  assert.equal(mine.assumedDividend, 1000);
  assert.equal(mine.assumedSource, 'your estimate');
});

test('with nothing recorded the average is just the tested auction (as before)', () => {
  const a = analyze(chit(), 2, 180000);
  assert.equal(a.assumedDividend, 2500);
  assert.equal(a.assumedSource, 'same as this auction');
});

// ---- monthly burden: what taking does to what you pay each auction ----
test('burden: 2L chit, take at 2 for 1.8L: 20,000 every time instead of 17,500', () => {
  const b = burden(schedule(chit(), 2, 180000).rows, 2);
  assert.equal(b.installment, 20000);
  assert.equal(b.waitMin, 17500);                 // 20,000 - 2,500 dividend
  assert.equal(b.waitMax, 17500);
  assert.equal(b.extraAvg, 2500);
  assert.equal(b.extraMax, 2500);
  assert.equal(b.extraTotal, 20000);              // 8 auctions (2..9) x 2,500
});

test('burden: extra in total is exactly what taking makes you pay over waiting', () => {
  for (const [c, t, bid] of [[chit(), 3, 170000], [big(), 2, 520000], [chit({ 5: { bid: 170000, winner: 'other' } }), 2, 180000]]) {
    const a = analyze(c, t, bid);
    near(burden(a.rows, t).extraTotal, a.takePaid - a.waitPaid, 1e-6);
  }
});

test('burden: dividends that change from auction to auction give a range for waiting and a bigger peak extra', () => {
  const c = chit({ 5: { bid: 170000, winner: 'other' } });   // auction 5 dividend 6,000 (the others use the 2,500 average of the tested bid and this one)
  const b = burden(schedule(c, 2, 180000).rows, 2);
  assert.equal(b.waitMin, 20000 - 6000);
  assert.ok(b.waitMax < 20000 && b.waitMax > b.waitMin);
  assert.equal(b.extraMax, 6000);
  assert.ok(b.extraAvg < b.extraMax && b.extraAvg > 2500 * 0.99);
});

// ---- best / worst case: later dividends 25% lower or higher ----
test('break-even range: lower later dividends are the best case for taking, higher the worst, and the middle sits between', () => {
  const c = chit();
  const mid = breakEvenRate(c, 2, 180000);
  const { low, high } = breakEvenRange(c, 2, 180000);
  assert.equal(DIVIDEND_SPREAD, 0.25);
  assert.ok(low < mid && mid < high, `${low} < ${mid} < ${high}`);
  // the tested bid gives a 2,500 dividend; the later auctions are assumed 25% lower / higher: 1,875 and 3,125
  near(low, refereeBreakEven(c, 2, 180000, 'compound', { futureDividend: 1875 }), 1e-9);
  near(high, refereeBreakEven(c, 2, 180000, 'compound', { futureDividend: 3125 }), 1e-9);
  const a = analyze(c, 2, 180000);
  assert.equal(a.breakEvenLow, low);
  assert.equal(a.breakEvenHigh, high);
});

test('break-even range is built around your own estimate when you type one', () => {
  const { low, high } = breakEvenRange(chit(), 2, 180000, { futureDividend: 4000 });
  near(low, refereeBreakEven(chit(), 2, 180000, 'compound', { futureDividend: 3000 }), 1e-9);
  near(high, refereeBreakEven(chit(), 2, 180000, 'compound', { futureDividend: 5000 }), 1e-9);
});

test('break-even range collapses when every later auction is already recorded', () => {
  const entries = {};
  for (let m = 3; m <= 9; m++) entries[m] = { bid: 185000, winner: 'other' };
  const { low, high } = breakEvenRange(chit(entries), 2, 180000);
  near(low, high, 1e-9);
});

test('break-even range: with the later dividend fixed, dividends before the auction you take change nothing', () => {
  // both paths pay the same before the take auction. (They only matter through the average assumed for later auctions.)
  const withEarly = chit({ 2: { bid: 150000, winner: 'other' }, 3: { bid: 160000, winner: 'other' } });
  const a = breakEvenRange(chit(), 4, 175000, { futureDividend: 3000 });
  const b = breakEvenRange(withEarly, 4, 175000, { futureDividend: 3000 });
  near(a.low, b.low, 1e-9);
  near(a.high, b.high, 1e-9);
});

// ---- the bid trend: discounts that shrink auction after auction ----
// 2L chit, 10 members. Discounts 20,000 (the tested bid, auction 2), 16,000 (auction 3), 12,800 (auction 4): x 0.8 every auction.
const shrinking = () => chit({ 3: { bid: 184000, winner: 'other' }, 4: { bid: 187200, winner: 'other' } });

test('discountTrend: a steady x 0.8 each auction is carried forward exactly', () => {
  const f = discountTrend([{ m: 2, discount: 20000 }, { m: 3, discount: 16000 }, { m: 4, discount: 12800 }]);
  near(f(5), 10240, 1e-6);
  near(f(9), 20000 * 0.8 ** 7, 1e-6);
});

test('discountTrend: needs 3 auctions with a discount; never projects above the biggest discount seen', () => {
  assert.equal(discountTrend([{ m: 2, discount: 20000 }, { m: 3, discount: 16000 }]), null);
  assert.equal(discountTrend([{ m: 2, discount: 1000 }, { m: 3, discount: 0 }, { m: 4, discount: 500 }]), null);   // a zero discount teaches nothing
  const rising = discountTrend([{ m: 2, discount: 1000 }, { m: 3, discount: 2000 }, { m: 4, discount: 4000 }]);
  assert.equal(rising(9), 4000);                                                                                   // capped
});

test('future dividends follow the trend: projected discount / the members still sharing it', () => {
  const a = analyze(shrinking(), 2, 180000);
  const rows = schedule(shrinking(), 2, 180000).rows;
  assert.equal(a.method, 'trend');
  assert.equal(a.assumedSource, 'bid trend of 3 auctions');
  near(rows[4].dividend, 10240 / 5, 1e-6);            // auction 5: 10,240 shared by 5 members
  near(rows[8].dividend, 20000 * 0.8 ** 7, 1e-6);      // auction 9: 4,194.30 shared by 1 member
  assert.equal(rows[4].origin, 'trend');
  assert.equal(rows[2].dividend, 16000 / 7);           // recorded auctions stay real
  assert.equal(rows[2].origin, 'recorded');
});

test('trend and average give different answers, and each one is the equal-footing break-even for its own dividends', () => {
  // (Whether the trend makes taking easier depends on the chit: here fewer members share each discount towards the end,
  // so the per-person dividend rises again. The 2.4L example below is the usual case of a discount that shrinks faster.)
  const withTrend = analyze(shrinking(), 2, 180000);
  const average = analyze(shrinking(), 2, 180000, { trend: false });
  assert.equal(average.method, 'average');
  assert.notEqual(withTrend.breakEvenRate, average.breakEvenRate);
  near(withTrend.breakEvenRate, refereeBreakEven(shrinking(), 2, 180000), 1e-9);
  near(average.breakEvenRate, refereeBreakEven(shrinking(), 2, 180000, 'compound', { trend: false }), 1e-9);
});

test('fewer than 3 known auctions: no trend, the average is used (even with the trend switched on)', () => {
  const a = analyze(chit({ 4: { bid: 187200, winner: 'other' } }), 2, 180000);
  assert.equal(a.method, 'average');
  assert.equal(analyze(chit(), 2, 180000).method, 'tested');
});

test('your own estimate beats the trend', () => {
  const a = analyze(shrinking(), 2, 180000, { futureDividend: 1000 });
  assert.equal(a.method, 'estimate');
  assert.equal(a.assumedDividend, 1000);
});

test('a 2.4L chit with bids 2.19L, 2.23L, 2.25L and a 2.30L bid tested at auction 5', () => {
  const c = { value: 240000, members: 20, startDate: '2026-01-05', frequency: 1,
    entries: { 2: { bid: 219000, winner: 'other' }, 3: { bid: 223000, winner: 'other' }, 4: { bid: 225000, winner: 'other' } } };
  const trend = bidTrend(c, 5, 230000);
  assert.deepEqual(trend.seen.map((r) => r.m), [2, 3, 4, 5]);
  assert.deepEqual(trend.seen.map((r) => Math.round(r.discount)), [21000, 17000, 15000, 10000]);
  near(trend.seen[0].percent, 0.0875, 1e-9);                                  // 21,000 / 2,40,000
  assert.equal(trend.seen[3].origin, 'tested');
  assert.deepEqual(trend.ahead.map((r) => r.m), [6, 7, 8]);
  assert.ok(trend.ahead[0].bid > 230000 && trend.ahead[0].bid < trend.ahead[1].bid && trend.ahead[2].bid < 240000);   // bids keep rising towards the chit value
  assert.equal(trend.method, 'trend');
  const withTrend = analyze(c, 5, 230000);
  const average = analyze(c, 5, 230000, { trend: false });
  assert.ok(withTrend.breakEvenRate < average.breakEvenRate);
  near(withTrend.breakEvenRate, refereeBreakEven(c, 5, 230000), 1e-9);        // still the equal-footing answer, just with trend dividends
});

test('bidTrend: auctions after the one you test are listed as projected, recorded ones are skipped', () => {
  const c = chit({ 6: { bid: 188000, winner: 'other' } });
  const trend = bidTrend(c, 3, 190000);
  assert.deepEqual(trend.ahead.map((r) => r.m), [4, 5, 7]);                    // 6 is recorded, so it is in `seen`
  assert.ok(trend.seen.some((r) => r.m === 6 && r.origin === 'recorded'));
});

test('break-even range still brackets the trend break-even', () => {
  const { low, high } = breakEvenRange(shrinking(), 2, 180000);
  const mid = breakEvenRate(shrinking(), 2, 180000);
  assert.ok(low < mid && mid < high, `${low} < ${mid} < ${high}`);
});

test('taxBreakdown: on 100 rupees of interest, 30% slab, 60 lakh income, 4% cess', () => {
  const b = taxBreakdown({ slab: 30, income: 60 * LAKH, cess: 4 });
  near(b.tax, 30, 1e-9);
  near(b.surcharge, 3, 1e-9);        // 10% OF THE TAX (not of the interest)
  near(b.cess, 1.32, 1e-9);          // 4% of (30 + 3)
  near(b.total, 34.32, 1e-9);
  const low = taxBreakdown({ slab: 30, income: 20 * LAKH });
  assert.equal(low.surcharge, 0);
  near(low.total, 31.2, 1e-9);       // 30 + 4% cess
  near(effectiveTaxRate({ slab: 30, income: 60 * LAKH }), b.total / 100, 1e-12);
});

// ---- the total across all chits, month by month ----
const { requiredByMonth } = await import('../js/calc.js');

test('requiredByMonth: chits that fall in the same calendar month add up; a paid row counts what was really paid', () => {
  const a = { value: 200000, members: 10, startDate: '2025-01-05', entries: { 1: { paid: true, paidOverride: 19000 } } };
  const b = { value: 100000, members: 10, startDate: '2025-02-20', entries: {} };
  const m = requiredByMonth([a, b]);
  assert.equal(m.get('2025-01'), 19000);                  // a, paid 19,000 (not the 20,000 due)
  assert.equal(m.get('2025-02'), 20000 + 10000);          // a's auction 2 + b's auction 1
  assert.equal(m.get('2025-11') ?? 0, 10000);             // only b is still running
  assert.equal(requiredByMonth([]).size, 0);
});

test('withOtherChits / burdenPeaks: totals per auction month and the busiest month for each path', () => {
  const c = { value: 200000, members: 10, startDate: '2025-01-05', entries: { 4: { auctionDate: '2025-05-20' } } };   // auction 4 moved to May
  const rowsOf = schedule(c, 3, 170000).rows;
  const others = new Map([['2025-09', 10000], ['2025-05', 1000]]);
  const rows = withOtherChits(c, rowsOf, others);
  assert.equal(rows[0].others, 0);
  assert.equal(rows[3].month, '2025-05');                  // a moved auction uses its real month
  assert.equal(rows[3].others, 1000);
  assert.equal(rows[2].takeTotal, 20000);                  // auction 3 (March): nothing else due
  const peaks = burdenPeaks(rows, 3);
  assert.equal(peaks.take.amount, 30000);                  // 20,000 + 10,000 in September
  assert.equal(peaks.take.month, '2025-09');
  near(peaks.wait.amount, 20000 - 30000 / 7 + 10000, 1e-6);
  assert.equal(peaks.wait.month, '2025-09');
});

test('burdenPeaks only looks from the take auction on: an earlier busy month is the same for both paths and does not count', () => {
  const c = { value: 200000, members: 10, startDate: '2025-01-05', entries: {} };
  const rows = withOtherChits(c, schedule(c, 5, 170000).rows, new Map([['2025-02', 50000]]));   // a very busy February, before auction 5
  const peaks = burdenPeaks(rows, 5);
  assert.equal(peaks.take.amount, 20000);
  assert.equal(peaks.take.month, '2025-05');                                                    // first auction from t on
});

// ---- chits without history: tracking starts at a later auction ----
const { trackFromOf, currentAuctionOf, summarize: summarizeChit, monthPlan: plan } = await import('../js/calc.js');
const { periodReport } = await import('../js/report.js');
const noHistory = (extra = {}) => ({ value: 200000, members: 10, startDate: '2025-01-05', frequency: 1, trackFrom: 6, entries: {}, ...extra });

test('trackFromOf: 1 by default, a whole number, never outside 1..members', () => {
  assert.equal(trackFromOf({ members: 10 }), 1);
  assert.equal(trackFromOf({ members: 10, trackFrom: '6' }), 6);
  assert.equal(trackFromOf({ members: 10, trackFrom: 0 }), 1);
  assert.equal(trackFromOf({ members: 10, trackFrom: 99 }), 10);
  assert.equal(trackFromOf({ members: 10, trackFrom: 'abc' }), 1);
});

test('currentAuctionOf: the first auction due today or later', () => {
  const c = noHistory();
  assert.equal(currentAuctionOf(c, '2025-03-20'), 4);        // auction 3 was 5 March, auction 4 is 5 April
  assert.equal(currentAuctionOf(c, '2025-03-05'), 3);        // due today still counts
  assert.equal(currentAuctionOf(c, '2024-12-01'), 1);
  assert.equal(currentAuctionOf(c, '2031-01-01'), 10);       // everything is past: the last auction
});

test('earlier auctions are not tracked: no payments, no overdue pile, no XIRR', () => {
  const c = noHistory({ entries: { 6: { paid: true } } });
  const s = summarizeChit(c);
  assert.equal(s.totalPaid, 20000);                          // only auction 6, not 1..5
  assert.equal(s.paidCount, 1);
  assert.equal(s.nextDue.month, 7);                          // auctions 1..5 are not "next due"
  assert.equal(s.remainingExpected, 4 * 20000);              // auctions 7..10
  assert.equal(s.irr, null);
  assert.equal(rows(c)[0].tracked, false);
  assert.equal(rows(c)[5].tracked, true);
});

test('the auction to decide on is the first one without a bid from the tracking start on', () => {
  const entries = { 2: { bid: 180000, winner: 'other' }, 3: { bid: 182000, winner: 'other' } };
  assert.equal(summarizeChit(noHistory({ entries, trackFrom: undefined })).auctionMonth, 4);
  assert.equal(summarizeChit(noHistory({ entries })).auctionMonth, 6);
});

test('month plan, per-month totals and period reports skip the earlier auctions', () => {
  const c = noHistory();
  assert.equal(requiredByMonth([c]).get('2025-01'), undefined);
  assert.equal(requiredByMonth([c]).get('2025-06'), 20000);
  assert.equal(plan([c])[0].key, '2025-06');
  const all = periodReport([c], { from: '2025-01-01', to: '2025-12-31' });
  assert.equal(all.toPay + all.paid, 5 * 20000);             // auctions 6..10
  const full = periodReport([noHistory({ trackFrom: undefined })], { from: '2025-01-01', to: '2025-12-31' });
  assert.equal(full.toPay + full.paid, 10 * 20000);
});

test('take vs wait with no history: only the auctions from the tracking start carry money', () => {
  const c = noHistory();
  const { rows: sched } = schedule(c, 6, 170000);
  assert.deepEqual(sched.slice(0, 5).map((r) => [r.tracked, r.waitPay, r.takePay]), Array(5).fill([false, 0, 0]));
  const a = analyze(c, 6, 170000);
  assert.equal(a.waitPaid, 4 * 12500 + 20000);               // dividend (2L - 1.7L) / 4 = 7,500 in auctions 6..9, full installment in the last
  assert.equal(a.takePaid, 5 * 20000);                       // full installment from auction 6 on
  assert.equal(compareAuctions(c, () => 2500).map((r) => r.t)[0], 6);   // earlier auctions are not offered
});

test('report: total chit value, per payee, counts each chit once and only chits that have an auction in the period', () => {
  const mk = (id, value, payee, startDate) => ({ id, name: id, value, members: 10, startDate, frequency: 1, payee, owner: payee, entries: {} });
  const chits = [mk('a', 200000, 'me', '2025-01-05'), mk('b', 300000, 'me', '2025-01-05'), mk('c', 100000, 'father', '2025-01-05'), mk('d', 500000, 'father', '2030-01-05')];
  const rep = periodReport(chits, { from: '2025-01-01', to: '2025-12-31' });
  assert.equal(rep.chitValue, 600000);                                               // d starts in 2030: not in this period
  assert.deepEqual(Object.fromEntries(rep.payees.map((p) => [p.payee, p.chitValue])), { me: 500000, father: 100000 });
  assert.equal(periodReport(chits, { from: '2025-01-01', to: '2025-12-31', payee: 'father' }).chitValue, 100000);
  assert.equal(periodReport(chits, { from: '2025-03-01', to: '2025-03-31' }).chitValue, 600000);   // a monthly chit has an auction every month
});

// ---- bid guide: the likely winning bid and the lowest bid worth taking ----
const { expectedBid, bidGuide } = await import('../js/decision.js');
const guideChit = (bids) => ({ value: 200000, members: 10, startDate: '2026-01-05', frequency: 1, entries: Object.fromEntries(Object.entries(bids).map(([m, bid]) => [m, { bid, winner: 'other' }])) });

test('expectedBid: nothing recorded = null; a recorded bid is exact', () => {
  assert.equal(expectedBid(guideChit({}), 4), null);
  assert.deepEqual(expectedBid(guideChit({ 4: 184000 }), 4), { recorded: true, bid: 184000, low: 184000, high: 184000, method: 'recorded', sampleSize: 1 });
});

test('expectedBid: fewer than 3 bids use the average dividend', () => {
  const e = expectedBid(guideChit({ 2: 180000, 3: 182000 }), 4);
  assert.equal(e.method, 'average');
  near(e.bid, 200000 - ((2500 + 18000 / 7) / 2) * 6, 1);            // average dividend x auctions left
  assert.ok(e.low < e.bid && e.bid < e.high);
});

test('expectedBid: 3+ bids follow the discount trend, with a +/-25% range of the discount', () => {
  // discounts 20000, 18000, 16200 (10% smaller each auction): auction 5 should be 14580
  const chit = guideChit({ 2: 180000, 3: 182000, 4: 183800 });
  const e = expectedBid(chit, 5);
  assert.equal(e.method, 'trend');
  near(e.bid, 200000 - 14580, 1);
  near(e.low, 200000 - 14580 * 1.25, 1);
  near(e.high, 200000 - 14580 * 0.75, 1);
  assert.equal(expectedBid(chit, 5, { trend: false }).method, 'average');   // trend switched off
});

test('bidGuide: verdict compares the likely bid range with the lowest bid worth taking', () => {
  const chit = guideChit({ 2: 180000, 3: 182000, 4: 183800 });
  const g = bidGuide(chit, 5);
  assert.ok(g.minFast <= g.minSlow, 'earning more can only lower the bid worth taking');
  const need = (m) => m ?? Infinity;                                       // null = taking never beats waiting at that rate
  assert.equal(g.verdict, g.expected.low >= need(g.minSlow) ? 'worth' : g.expected.high < need(g.minFast) ? 'not' : 'close');
  assert.equal(bidGuide(guideChit({ 5: 199000 }), 5).verdict, 'worth');   // hardly any discount: obviously worth taking
  assert.equal(bidGuide(guideChit({ 5: 90000 }), 5).verdict, 'not');      // a huge discount: not worth it
  assert.equal(bidGuide(guideChit({}), 5).verdict, null);                 // nothing to compare
  assert.deepEqual(g.scenarios.map((x) => x.name), ['best', 'likely', 'worst']);                 // best (highest bid) to worst
  assert.ok(g.scenarios[0].bid > g.scenarios[1].bid && g.scenarios[1].bid > g.scenarios[2].bid);
  assert.deepEqual(bidGuide(guideChit({ 5: 199000 }), 5).scenarios, []);                         // a recorded bid is exact: no cases
  const mixed = bidGuide(guideChit({ 2: 180000, 3: 182000 }), 4);                                // lowest bid worth taking sits inside the range
  assert.ok(mixed.scenarios.every((x) => ['worth', 'close', 'not'].includes(x.call)));
});
