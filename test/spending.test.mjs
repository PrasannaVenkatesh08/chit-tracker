import test from 'node:test';
import assert from 'node:assert/strict';
import { guessCategory, learnCategory, addCategory, categoryList, categoryOf, merchantKey } from '../js/categories.js';
import { parseMessage, parseMessages, splitMessages, parseDate, parseAmount } from '../js/sms.js';
import { addExpense, updateExpense, removeExpense, monthSummary, shiftMonth, daysIn, addToInbox, acceptSuggestion, skipSuggestion, inboxOf, expensesOf, entriesByDay, setTarget, targetOf, budgetRow, groupBudgets } from '../js/spending.js';
import { savingsAdvice } from '../js/savings.js';

const TODAY = '2026-12-31';

// ---------------- categories ----------------
test('guessCategory: keywords, whole words for short ones, learned merchants win', () => {
  const db = {};
  assert.equal(guessCategory(db, 'Swiggy'), 'food');
  assert.equal(guessCategory(db, 'Swiggy Instamart'), 'groceries');
  assert.equal(guessCategory(db, 'BigBasket'), 'groceries');
  assert.equal(guessCategory(db, 'Uber India'), 'transport');
  assert.equal(guessCategory(db, 'Netflix.com'), 'fun');
  assert.equal(guessCategory(db, 'Current Account Fee'), 'other');           // "rent" must not match inside "Current"
  assert.equal(guessCategory(db, 'House Rental'), 'rent');
  assert.equal(guessCategory(db, 'Viola Boutique'), 'other');                // "vi" is a whole-word keyword only
  assert.equal(guessCategory(db, 'Vi Postpaid'), 'bills');
  assert.equal(guessCategory(db, 'ATM withdrawal'), 'cash');
  assert.equal(guessCategory(db, 'Ramesh Kumar'), 'other');
  learnCategory(db, 'Ramesh Kumar', 'groceries');
  assert.equal(guessCategory(db, 'RAMESH KUMAR.'), 'groceries');             // same merchant, different spelling
});

test('addCategory: custom categories join the list, with checks', () => {
  const db = {};
  const c = addCategory(db, 'Pets', 'want');
  assert.equal(categoryOf(db, c.id).name, 'Pets');
  assert.ok(categoryList(db).length > 15);
  assert.throws(() => addCategory(db, 'pets', 'want'), /already exists/);
  assert.throws(() => addCategory(db, '  ', 'want'), /name/);
  assert.throws(() => addCategory(db, 'X', 'nonsense'), /kind/);
  assert.equal(categoryOf(db, 'deleted-id').id, 'other');                    // an unknown id falls back to Other
  learnCategory(db, 'Vet', 'gone'); assert.equal(guessCategory(db, 'Vet'), 'other');   // a learned id that no longer exists is ignored
  assert.equal(merchantKey(' SWIGGY. '), 'swiggy');
});

// ---------------- messages ----------------
const MESSAGES = [
  ['Rs.1,250.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici (UPI Ref No 634512987654). Not you? Call 1800', { amount: 1250, merchant: 'Swiggy', date: '2026-12-12', account: '1234', key: 'ref:634512987654' }],
  ['Sent Rs.500.00 From HDFC Bank A/C *1234 To BIGBASKET On 12/12/26 Ref 111122223333 Not You? Call 18002586161', { amount: 500, merchant: 'Bigbasket', date: '2026-12-12', key: 'ref:111122223333' }],
  ['Your A/C XXXXX1234 Debited by Rs.500.00 on 12Dec26 trf to RAMESH KUMAR Refno 444455556666 - SBI', { amount: 500, merchant: 'Ramesh Kumar', date: '2026-12-12' }],
  ['Acct XX123 debited with INR 1,200.00 on 12-Dec-26; Zomato credited. UPI:777788889999. Call 18002662', { amount: 1200, merchant: 'Zomato', date: '2026-12-12' }],
  ['Spent Rs.1,299.00 On HDFC Bank Card x1234 At AMAZON On 2026-12-12:10:20:30. Avl Limit: Rs.50,000', { amount: 1299, merchant: 'Amazon', date: '2026-12-12' }],
  ['INR 899.00 spent on ICICI Bank Card XX1234 on 12-Dec-26 at Swiggy. Avl Limit: INR 1,00,000.00', { amount: 899, merchant: 'Swiggy', date: '2026-12-12' }],
  ['Rs.250.00 debited from a/c **1234 on 31-12-26 to VPA 9876543210@ybl (UPI Ref 998877665544)', { amount: 250, merchant: 'UPI 9876543210', date: '2026-12-31' }],
  ['A/c XX1234 debited Rs.75,000.00 on 01-12-26 info: NEFT-RENT PAYMENT. Avl Bal Rs.12,345.00', { amount: 75000, date: '2026-12-01' }],
  ['Withdrawn Rs.5,000 from ATM on 10-12-26 using Card XX1234. Avl Bal Rs.2,000', { amount: 5000, merchant: 'ATM withdrawal', date: '2026-12-10' }],
];
for (const [text, want] of MESSAGES) {
  test(`message: ${text.slice(0, 48)}…`, () => {
    const got = parseMessage(text, TODAY);
    assert.ok(got, 'should be a debit');
    for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, k);
  });
}

test('messages that are not money going out are left alone', () => {
  for (const text of [
    'Rs 5000.00 credited to A/c XX1234 on 12-12-26 by VPA friend@ybl (UPI Ref 123456789012)',
    'Your OTP for transaction of Rs.1,200 is 123456. Do not share.',
    'Rs.2,000 will be debited from your account on 15-12-26 for Netflix mandate',
    'Txn of Rs 150 declined at SWIGGY',
    'Refund of Rs.300 credited to your account',
    'Hello! Get 20% off on your next order',
  ]) assert.equal(parseMessage(text, TODAY), null, text);
});

test('amount skips the balance and the limit; date falls back to today', () => {
  assert.equal(parseAmount('Avl Bal Rs.9,999.00. Spent Rs.250 at X'), 250);
  assert.equal(parseAmount('no money here'), null);
  assert.equal(parseDate('on 31-02-26', TODAY), TODAY);                      // not a real date
  assert.equal(parseDate('no date', TODAY), TODAY);
  assert.equal(parseDate('on 5 Jan 2026', TODAY), '2026-01-05');
});

test('splitMessages / parseMessages: blank-line separated, one per line, repeats counted', () => {
  const blob = `Rs.100.00 debited from A/c XX1234 on 01-12-26 to VPA a@b (UPI Ref 100000000001)

Your OTP is 123456

Rs.100.00 debited from A/c XX1234 on 01-12-26 to VPA a@b (UPI Ref 100000000001)
Rs.200.00 debited from A/c XX1234 on 02-12-26 to VPA c@d (UPI Ref 100000000002)`;
  assert.equal(splitMessages(blob).length, 4);                               // the last two lines are two messages
  const r = parseMessages(blob, TODAY);
  assert.deepEqual([r.found.length, r.ignored, r.repeated], [2, 1, 1]);
  assert.equal(splitMessages('Rs.500 debited at X.\nAvl Bal Rs.2,000').length, 1);   // one message over two lines stays one
});

// ---------------- the month ----------------
const mk = () => ({ chits: [], expenses: [] });
const spend = (db, date, amount, category, merchant = '') => addExpense(db, { date, amount, category, merchant });

test('addExpense / updateExpense / removeExpense, with checks and learning', () => {
  const db = mk();
  assert.throws(() => addExpense(db, { date: '2026-12-01', amount: 0, category: 'food' }), /more than 0/);
  assert.throws(() => addExpense(db, { date: '', amount: 5, category: 'food' }), /date/);
  const e = spend(db, '2026-12-01', 300, 'food', ' Cafe X ');
  assert.equal(e.merchant, 'Cafe X');
  assert.equal(guessCategory(db, 'cafe x'), 'food');
  updateExpense(db, e.id, { ...e, amount: 350, category: 'fun' });
  assert.equal(expensesOf(db)[0].amount, 350);
  assert.equal(guessCategory(db, 'Cafe X'), 'fun');                          // the new choice is remembered
  removeExpense(db, e.id);
  assert.equal(expensesOf(db).length, 0);
});

test('shiftMonth / daysIn', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-03', -14), '2025-01');
  assert.equal(daysIn('2026-02'), 28);
  assert.equal(daysIn('2028-02'), 29);
});

test('monthSummary: spent vs saved, groups biggest first, days, kinds, per day', () => {
  const db = mk();
  spend(db, '2026-12-01', 3000, 'groceries');
  spend(db, '2026-12-01', 500, 'food');
  spend(db, '2026-12-10', 2500, 'food');
  spend(db, '2026-12-10', 5000, 'invest');                                   // saved, not spent
  spend(db, '2026-11-30', 999, 'food');                                      // another month
  const m = monthSummary(db, '2026-12', TODAY);
  assert.equal(m.spent, 6000);
  assert.equal(m.saved, 5000);
  assert.equal(m.count, 4);
  assert.deepEqual(m.categories.map((c) => [c.category.id, c.total]), [['invest', 5000], ['food', 3000], ['groceries', 3000]]);
  assert.equal(m.days[0], 3500);
  assert.equal(m.days[9], 2500);
  assert.deepEqual(m.byKind, { fixed: 0, need: 3000, want: 3000, saving: 5000 });
  assert.equal(m.perDay, 6000 / 31);
  assert.equal(monthSummary(db, '2026-12', '2026-12-10').perDay, 600);       // only the days so far count in the running month
});

test('monthSummary: chit payments are a separate line and count as saved', () => {
  const db = { ...mk(), chits: [{ id: 'c', name: 'C', value: 120000, members: 10, startDate: '2026-12-05', frequency: 1, entries: { 1: { paid: true } } }] };
  const m = monthSummary(db, '2026-12', TODAY);
  assert.equal(m.chit.paid, 12000);
  assert.equal(m.byKind.saving, 12000);
  assert.equal(m.spent, 0);
});

test('inbox: suggestions are added once, accepted into expenses, or skipped for good', () => {
  const db = mk();
  const found = parseMessages('Rs.250.00 debited from a/c **1234 on 20-12-26 to VPA swiggy@ybl (UPI Ref 998877665544)\n\nRs.80.00 debited from a/c **1234 on 21-12-26 to VPA chai@ybl (UPI Ref 998877665545)', TODAY).found;
  assert.deepEqual(addToInbox(db, found), { added: 2, known: 0 });
  assert.deepEqual(addToInbox(db, found), { added: 0, known: 2 });           // pasting again adds nothing
  const [a, b] = inboxOf(db);
  assert.equal(a.category, 'food');                                          // guessed from the merchant
  acceptSuggestion(db, a.id, { category: 'groceries' });
  assert.equal(expensesOf(db)[0].source, 'message');
  assert.equal(expensesOf(db)[0].category, 'groceries');
  skipSuggestion(db, b.id);
  assert.equal(inboxOf(db).length, 0);
  assert.deepEqual(addToInbox(db, found), { added: 0, known: 2 });           // neither the added nor the skipped one comes back
  assert.equal(guessCategory(db, 'Swiggy'), 'groceries');                    // and the choice was learned
});

// ---------------- advice ----------------
test('savingsAdvice: room, above-usual, income metrics', () => {
  const db = mk();
  db.income = 100000;
  for (const m of ['2026-09', '2026-10', '2026-11']) spend(db, `${m}-05`, 4000, 'shopping');
  spend(db, '2026-12-05', 9000, 'shopping');                                 // usual 4000, now 9000
  spend(db, '2026-12-06', 10000, 'food');                                    // no history: trim 20%
  spend(db, '2026-12-07', 20000, 'rent');                                    // fixed: no room
  spend(db, '2026-12-08', 5000, 'groceries');                                // need: 8% = 400
  const a = savingsAdvice(db, '2026-12', TODAY);
  assert.deepEqual(a.room.map((r) => [r.category.id, Math.round(r.potential), r.why]),
    [['shopping', 5000, 'above-usual'], ['food', 2000, 'trim'], ['groceries', 400, 'trim']]);
  assert.equal(a.potential, 7400);
  assert.equal(a.month.spent, 44000);
  assert.equal(a.rate, 0.56);
  assert.equal(a.gap, 0);                                                    // already saving more than 20%
  assert.equal(a.split.needs, 0.25);                                         // rent + groceries
  assert.equal(a.split.wants, 0.19);
  assert.equal(a.usedMonths, 3);
});

test('savingsAdvice: the gap to a 20% savings rate; no income = no rate', () => {
  const db = mk();
  spend(db, '2026-12-05', 90000, 'rent');
  assert.equal(savingsAdvice(db, '2026-12', TODAY).rate, null);
  db.income = 100000;
  const a = savingsAdvice(db, '2026-12', TODAY);
  assert.equal(a.rate, 0.1);
  assert.equal(a.gap, 10000);                                                // needs 20,000 kept, has 10,000
});

test('savingsAdvice: small payments, subscriptions, chit load', () => {
  const db = mk();
  db.income = 40000;
  for (let i = 1; i <= 7; i++) spend(db, `2026-12-0${i}`, 150, 'food', `Cafe ${i}`);
  for (const m of ['2026-10', '2026-11', '2026-12']) spend(db, `${m}-15`, 649, 'fun', 'Netflix');
  db.chits = [{ id: 'c', name: 'C', value: 300000, members: 10, startDate: '2026-12-20', frequency: 1, entries: {} }];   // 30,000 due in December
  const a = savingsAdvice(db, '2026-12', TODAY);
  assert.deepEqual(a.small.map((s) => [s.category.id, s.count, s.total]), [['food', 7, 1050]]);
  assert.deepEqual(a.recurring.map((r) => [r.merchant, r.amount, r.months]), [['Netflix', 649, 3]]);
  assert.equal(a.chitLoad.share, 0.75);
  assert.equal(a.chitLoad.high, true);
});

test('savingsAdvice: an empty month has nothing to say', () => {
  const a = savingsAdvice(mk(), '2026-12', TODAY);
  assert.equal(a.hasData, false);
  assert.deepEqual([a.room, a.small, a.recurring, a.potential, a.chitLoad], [[], [], [], 0, null]);
});

// ---------------- day by day list, filter, targets ----------------
test('entriesByDay: newest day first, day totals, investments counted as saved, one-group filter', () => {
  const db = mk();
  spend(db, '2026-12-01', 3000, 'groceries');
  spend(db, '2026-12-10', 500, 'food');
  spend(db, '2026-12-10', 2500, 'food');
  spend(db, '2026-12-10', 5000, 'invest');
  spend(db, '2026-11-30', 999, 'food');                                      // another month: not in the list
  const all = entriesByDay(db, '2026-12');
  assert.deepEqual(all.days.map((d) => d.date), ['2026-12-10', '2026-12-01']);
  assert.deepEqual(all.days[0].items.map((e) => e.amount), [5000, 2500, 500]);   // biggest first within a day
  assert.deepEqual([all.days[0].spent, all.days[0].saved], [3000, 5000]);
  assert.deepEqual([all.count, all.spent, all.saved], [4, 6000, 5000]);
  const food = entriesByDay(db, '2026-12', 'food');
  assert.deepEqual([food.days.length, food.count, food.spent, food.saved], [1, 2, 3000, 0]);
  const none = entriesByDay(db, '2026-12', 'pets');
  assert.deepEqual([none.days, none.count], [[], 0]);
});

test('targets: set, change, remove; bad values are refused', () => {
  const db = mk();
  assert.equal(targetOf(db, 'food'), null);
  setTarget(db, 'food', 8000);
  assert.equal(targetOf(db, 'food'), 8000);
  setTarget(db, 'food', 9000);
  assert.equal(targetOf(db, 'food'), 9000);
  setTarget(db, 'food', null);
  assert.equal(targetOf(db, 'food'), null);
  assert.throws(() => setTarget(db, 'food', -5), /more than 0/);
});

test('budgetRow: ok, near (80%+), over; saving groups are goals', () => {
  const food = { id: 'food', kind: 'want' };
  const save = { id: 'invest', kind: 'saving' };
  assert.equal(budgetRow(food, 1000, null).state, 'none');
  assert.equal(budgetRow(food, 7000, 10000).state, 'ok');
  assert.equal(budgetRow(food, 8000, 10000).state, 'near');
  assert.equal(budgetRow(food, 10000, 10000).state, 'near');                 // exactly on target is not over
  const over = budgetRow(food, 12500, 10000);
  assert.deepEqual([over.state, over.left, over.ratio], ['over', -2500, 1.25]);
  assert.equal(budgetRow(save, 4000, 5000).state, 'short');
  assert.equal(budgetRow(save, 5000, 5000).state, 'met');
});

test('groupBudgets: every group is listed, with this month\'s total and its target', () => {
  const db = mk();
  spend(db, '2026-12-03', 9000, 'food');
  spend(db, '2026-11-03', 1000, 'food');
  setTarget(db, 'food', 8000);
  setTarget(db, 'fun', 1000);
  const rows = groupBudgets(db, '2026-12');
  const food = rows.find((r) => r.category.id === 'food');
  assert.deepEqual([food.total, food.count, food.target, food.state, food.left], [9000, 1, 8000, 'over', -1000]);
  const fun = rows.find((r) => r.category.id === 'fun');
  assert.deepEqual([fun.total, fun.count, fun.state], [0, 0, 'ok']);        // a target but no spending yet
  assert.equal(rows.find((r) => r.category.id === 'rent').state, 'none');
  assert.equal(rows.length, categoryList(db).length);
});

test('savingsAdvice: going over a target you set is room, and it says so', () => {
  const db = mk();
  spend(db, '2026-12-05', 10000, 'food');                                    // trim alone: 2,000
  setTarget(db, 'food', 6000);                                               // over by 4,000
  const r = savingsAdvice(db, '2026-12', TODAY).room[0];
  assert.deepEqual([r.category.id, r.potential, r.why, r.over], ['food', 4000, 'over-target', 4000]);
  setTarget(db, 'food', 9500);                                               // over by 500: the 20% trim is bigger
  assert.equal(savingsAdvice(db, '2026-12', TODAY).room[0].why, 'trim');
});
