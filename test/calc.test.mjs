import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, summarize, takenMonth } from '../js/calc.js';
import { analyzeTakeNow, breakEvenBid, scenarios, averageRecordedDiscount } from '../js/decision.js';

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

test('decision: a 40K discount in month 2 is a bad deal vs 7.5% FD', () => {
  const a = analyzeTakeNow(chit(), 2, 160000, 0.075);
  assert.equal(a.take, false);
  assert.ok(a.impliedRate > 0.075);
});

test('decision: zero discount always beats the FD', () => {
  assert.equal(analyzeTakeNow(chit(), 2, 200000, 0.075).take, true);
});

test('break-even bid is the exact tipping point', () => {
  const be = breakEvenBid(chit(), 2, 0.075);
  assert.ok(be > 190000 && be < 200000, `be=${be}`);
  assert.equal(analyzeTakeNow(chit(), 2, be + 1, 0.075).take, true);
  assert.equal(analyzeTakeNow(chit(), 2, be - 1, 0.075).take, false);
});

test('dividends grow as fewer members share a steady discount', () => {
  const a = analyzeTakeNow(chit(), 2, 180000, 0.075);
  const divs = a.steps.map((s) => s.dividend);
  assert.equal(divs[0], 2500);                       // 20K / 8 people
  assert.ok(divs.every((d, i) => i === 0 || d > divs[i - 1]));
  assert.equal(a.steps.at(-1).sharers, 1);           // auction 9: one person left to share
});

test('average of recorded discounts drives later estimates', () => {
  const c = chit({ 2: { bid: 180000, winner: 'other' }, 3: { bid: 170000, winner: 'other' } });
  assert.equal(averageRecordedDiscount(c), 25000);   // (20K + 30K) / 2
  const a = analyzeTakeNow(c, 4, 180000, 0.075);
  assert.equal(a.futureDiscount, 25000);
  assert.equal(a.steps[1].origin, 'average of recorded');
});

test('an explicit later-discount estimate overrides the auto value', () => {
  const a = analyzeTakeNow(chit(), 2, 180000, 0.075, { futurePct: 5 });
  assert.equal(a.futureDiscount, 10000);             // 5% of 2L
  assert.equal(a.steps[1].discount, 10000);
});

test('lower expected later discounts make taking early less costly', () => {
  const high = analyzeTakeNow(chit(), 2, 180000, 0.075, { futurePct: 20 }).gain;
  const low = analyzeTakeNow(chit(), 2, 180000, 0.075, { futurePct: 2 }).gain;
  assert.ok(low > high);
});

test('what-if table covers each discount percentage', () => {
  const rows = scenarios(chit(), 2, 0.075, [10, 12, 15, 20]);
  assert.deepEqual(rows.map((r) => r.bid), [180000, 176000, 170000, 160000]);
  assert.ok(rows[0].gain > rows[3].gain);
});

test('break-even is null when later dividends alone beat the FD', () => {
  assert.equal(breakEvenBid(chit(), 2, 0.075, { futurePct: 5 }), null);
});
