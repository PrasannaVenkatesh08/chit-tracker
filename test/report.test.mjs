import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, periodReport } from '../js/report.js';
import { PAYEES, DEFAULT_PAYEE, ownerIdOf, payeeIdOf, payeeList, payeeName, cleanPayeeNames } from '../js/payees.js';

// Alpha: 5,00,000 over 10 months from Jan 2026, 50,000 a month. Jan and Feb paid, I won auction 2 with a 4,00,000 bid.
// After taking it you pay the full installment, so every payment is 50,000.
const alpha = () => ({
  id: 'a', name: 'Alpha', value: 500000, members: 10, startDate: '2026-01-05', frequency: 1,
  entries: { 1: { paid: true }, 2: { paid: true, bid: 400000, winner: 'me' } },
});
// Beta belongs to Father: 1,00,000 over 5 months from Mar 2026, 20,000 a month, nothing recorded yet.
const beta = () => ({ id: 'b', name: 'Beta', payee: 'father', value: 100000, members: 5, startDate: '2026-03-10', frequency: 1, entries: {} });
const year2026 = periodRange('year', '2026-06-15');

test('periodRange: months, year and financial year', () => {
  assert.deepEqual(periodRange('month', '2026-12-30'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });   // leap year
  assert.deepEqual(periodRange('lastMonth', '2026-01-15'), { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(periodRange('next3', '2026-11-20'), { from: '2026-11-01', to: '2027-01-31' });
  assert.deepEqual(periodRange('year', '2026-06-15'), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('fy', '2026-03-31'), { from: '2025-04-01', to: '2026-03-31' });
  assert.deepEqual(periodRange('fy', '2026-04-01'), { from: '2026-04-01', to: '2027-03-31' });
});

test('periodRange: custom dates, backwards dates are swapped, missing ones fall back to this month', () => {
  assert.deepEqual(periodRange('custom', '2026-06-15', { from: '2026-02-01', to: '2026-03-15' }), { from: '2026-02-01', to: '2026-03-15' });
  assert.deepEqual(periodRange('custom', '2026-06-15', { from: '2026-05-01', to: '2026-02-01' }), { from: '2026-02-01', to: '2026-05-01' });
  assert.deepEqual(periodRange('custom', '2026-06-15', {}), { from: '2026-06-01', to: '2026-06-30' });
});

test('report: paid, still to pay, received, net and planned for a year', () => {
  const r = periodReport([alpha()], year2026);
  assert.equal(r.paid, 100000);              // Jan + Feb
  assert.equal(r.toPay, 400000);             // Mar .. Oct, 8 x 50,000
  assert.equal(r.received, 400000);          // the winning bid
  assert.equal(r.planned, 500000);
  assert.equal(r.net, 300000);               // received - paid
  assert.equal(r.count, 10);
});

test('report: a single month only counts the auctions that fall in it', () => {
  const feb = periodReport([alpha()], periodRange('month', '2026-02-20'));
  assert.deepEqual([feb.paid, feb.toPay, feb.received, feb.count], [50000, 0, 400000, 1]);
  const none = periodReport([alpha()], periodRange('month', '2027-06-20'));
  assert.deepEqual([none.paid, none.toPay, none.received, none.count, none.months.length], [0, 0, 0, 0, 0]);
  assert.equal(none.busiest, null);
  assert.equal(none.average, 0);
});

test('report: the date range includes both ends', () => {
  const r = periodReport([alpha()], { from: '2026-01-05', to: '2026-02-05' });   // exactly auctions 1 and 2
  assert.equal(r.count, 2);
});

test('report: the payee filter, and chits without a payee belong to Me', () => {
  const chits = [alpha(), beta()];
  const all = periodReport(chits, year2026);
  assert.equal(all.toPay, 500000);                                  // 400,000 + 5 x 20,000
  assert.deepEqual(periodReport(chits, { ...year2026, payee: 'father' }).planned, 100000);
  assert.deepEqual(periodReport(chits, { ...year2026, payee: 'me' }).planned, 500000);
  assert.equal(periodReport(chits, { ...year2026, payee: 'wife' }).count, 0);
  assert.deepEqual(all.payees.map((p) => [p.payee, p.planned]), [['me', 500000], ['father', 100000]]);   // usual order
});

test('report: months are listed in order with the empty ones in between', () => {
  const sparse = { id: 's', name: 'Sparse', value: 120000, members: 4, startDate: '2026-01-05', frequency: 4, entries: {} };   // Jan, May, Sep, Jan
  const r = periodReport([sparse], periodRange('all'));
  assert.equal(r.months.length, 13);                               // Jan 2026 .. Jan 2027
  assert.equal(r.months[0].key, '2026-01');
  assert.equal(r.months.at(-1).key, '2027-01');
  assert.deepEqual(r.months.filter((m) => m.count === 0).length, 9);
});

test('report: busiest month, average and chit order', () => {
  const r = periodReport([alpha(), beta()], year2026);
  assert.equal(r.busiest.key, '2026-03');                          // 50,000 + 20,000
  assert.equal(r.busiest.planned, 70000);
  assert.equal(r.average, 600000 / 10);                            // Jan .. Oct
  assert.deepEqual(r.chits.map((c) => c.chit.name), ['Alpha', 'Beta']);
});

test('report: a typed paid amount is what counts as paid', () => {
  const c = alpha();
  c.entries[3] = { paid: true, paidOverride: 52000 };
  const r = periodReport([c], periodRange('custom', '2026-06-15', { from: '2026-03-01', to: '2026-03-31' }));
  assert.equal(r.paid, 52000);
  assert.equal(r.toPay, 0);
});

test('payees: six fixed people, Me by default, unknown ids fall back to Me', () => {
  assert.deepEqual(PAYEES.map((p) => p.name), ['Me', 'Father', 'Wife', 'Mother', 'Sister', 'Brother']);
  assert.equal(DEFAULT_PAYEE, 'me');
  assert.equal(payeeIdOf({}), 'me');
  assert.equal(payeeIdOf({ payee: 'mother' }), 'mother');
  assert.equal(payeeIdOf({ payee: 'cousin' }), 'me');
});

test('payees: renamed words are shown, blank goes back to the original', () => {
  const db = { payees: { me: 'Prasanna', father: '  Appa ', wife: '' } };
  assert.deepEqual(payeeList(db).map((p) => p.name), ['Prasanna', 'Appa', 'Wife', 'Mother', 'Sister', 'Brother']);
  assert.equal(payeeName(db, 'father'), 'Appa');
  assert.equal(payeeName({}, 'sister'), 'Sister');
  assert.equal(payeeName({}, 'nobody'), 'Me');
});

test('payees: only the names that changed are stored; two people can not share a name', () => {
  assert.deepEqual(cleanPayeeNames({ me: 'Me', father: 'Appa', mother: ' ' }), { father: 'Appa' });
  assert.deepEqual(cleanPayeeNames({}), {});
  assert.throws(() => cleanPayeeNames({ father: 'wife' }), /used twice/);          // clashes with Wife, ignoring case
  assert.throws(() => cleanPayeeNames({ sister: 'Appa', brother: 'appa' }), /used twice/);
});

test('owner and payee: each falls back to the other, then to Me', () => {
  assert.equal(ownerIdOf({}), 'me');
  assert.equal(ownerIdOf({ owner: 'father' }), 'father');
  assert.equal(payeeIdOf({ owner: 'father' }), 'father');                // no payee saved: the owner pays
  assert.equal(payeeIdOf({ owner: 'father', payee: 'me' }), 'me');       // unless you picked someone else
  assert.equal(ownerIdOf({ owner: 'father', payee: 'me' }), 'father');
  assert.equal(ownerIdOf({ payee: 'mother' }), 'mother');                // chits saved before owners existed
  assert.equal(ownerIdOf({ owner: 'cousin', payee: 'cousin' }), 'me');
});
