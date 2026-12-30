import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, summarize, takenMonth, dueDate } from '../js/calc.js';
import { analyze, schedule, breakEvenBid, compareAuctions, costOfTaking, takeVsWait } from '../js/decision.js';

// The worked example: 2L chit, 10 members, 20K installment.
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
    1: { paid: true, paidDate: '2025-01-05' },
    2: { bid: 160000, winner: 'other', paid: true, paidDate: '2025-02-05' },
    3: { bid: 170000, winner: 'me', paid: true, paidDate: '2025-03-05' },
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

test('taking at 1.8L in auction 2 costs about 37.5% a year vs waiting', () => {
  near(costOfTaking(chit(), 2, 180000), 0.375, 0.01);
});

test('at 8..18% an investment never beats waiting (take is worse every time)', () => {
  const a = analyze(chit(), 2, 180000);
  assert.deepEqual(a.byRate.map((r) => r.rate), [8, 10, 12, 15, 18]);
  assert.ok(a.byRate.every((r) => !r.take && r.takeFinal < r.waitFinal));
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
  const rows = compareAuctions(chit(), 2500);
  assert.equal(rows.length, 8);
  assert.equal(rows[0].bid, 180000);   // auction 2: 2L - 2.5K x 8
  assert.equal(rows[7].bid, 197500);   // auction 9: 2L - 2.5K x 1
  assert.ok(rows.every((r) => r.cost > 0.3));
});

test('final amounts: take = invested bid; wait = 2L pot + dividends grown at the same return', () => {
  const a = analyze(chit(), 2, 180000);
  const r = a.byRate[0];                                      // 8%
  assert.equal(a.months, 8);
  assert.equal(a.dividendsNominal, 20000);                    // 2.5K x 8
  assert.equal(r.takeFinal, r.bidFv);
  near(r.waitFinal, 200000 + r.extraFv, 0.001);
  near(r.takeFinal - r.waitFinal, takeVsWait(chit(), 2, 180000, 0.08), 0.001);
  assert.ok(r.bidFv > 189000 && r.bidFv < 190000);            // 1.8L for 8 months at 8%
  assert.ok(r.extraFv > 20000 && r.extraFv < 21000);          // 20K of dividends plus a little interest
});

test('auctions every 4 months: 8 auctions left = 32 months of interest', () => {
  const c = { ...chit(), frequency: 4 };
  const a = analyze(c, 2, 180000);
  assert.equal(a.months, 32);
  assert.equal(a.auctionsLeft, 8);
  near(a.byRate[0].bidFv, 180000 * 1.08 ** (32 / 12), 0.01);   // 1.8L at 8% for 32 months
  assert.equal(dueDate(c, 2), '2025-05-05');                     // second auction is 4 months after the first
  assert.equal(dueDate(c, 3), '2025-09-05');
});

test('longer gaps make taking early cheaper per year and easier to win', () => {
  const monthly = analyze(chit(), 2, 180000);
  const fourMonthly = analyze({ ...chit(), frequency: 4 }, 2, 180000);
  assert.ok(fourMonthly.takeCost < monthly.takeCost);
  assert.ok(fourMonthly.byRate[4].takeFinal - fourMonthly.byRate[4].waitFinal > monthly.byRate[4].takeFinal - monthly.byRate[4].waitFinal);
});

test('savings table: waiter pays less each auction, savings add up to the dividends', () => {
  const c = { value: 600000, members: 12, startDate: '2025-01-05', frequency: 4, entries: {} };
  const a = analyze(c, 2, 520000);
  assert.equal(a.savings.length, 10);                                  // auctions 2..11
  assert.ok(a.savings.every((x) => x.save === 8000 && x.takePay - x.waitPay === 8000));
  assert.equal(a.savings[0].monthsLeft, 40);
  near(a.savings.reduce((s, x) => s + x.grown, 0), 92373, 1);          // 8% interest on each 8,000
  near(a.byRate[0].extraFv, 92373, 1);
});
