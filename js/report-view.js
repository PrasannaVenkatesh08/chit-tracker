import { h, money, fmtDate, monthName, line, stat, table } from './dom.js';
import { todayISO } from './calc.js';
import { PERIODS, periodRange, periodReport } from './report.js';
import { payeeIdOf, payeeList } from './payees.js';
import { monthChart, chitChart } from './charts.js';

// What you picked stays while you move around the app (it is only a view setting, not saved data).
const choice = { period: 'month', payee: 'all', custom: periodRange('month') };

const dash = (n) => (n ? money(n) : '-');
const netTone = (n) => (n > 0 ? 'good' : n < 0 ? 'bad' : '');
const share = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function pick(label, value, options, onPick, extraClass = '') {
  return h('label', { class: `field ${extraClass}` }, label,
    h('select', { onchange: (e) => onPick(e.target.value) },
      options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
}

/** Paid / still to pay / received for one period, as a small box. */
const snapshot = (title, rep, totalLabel) => h('div', { class: 'box' },
  h('h4', {}, title),
  line('Paid', money(rep.paid)),
  line('Still to pay', money(rep.toPay)),
  line('Received', money(rep.received)),
  line(totalLabel, money(rep.planned), 'total'));

/** One sentence that answers "what happened in this period". */
function headline(rep, when, who) {
  if (!rep.count) return `No chit payments in this period${who}.`;
  const parts = [`you paid ${money(rep.paid)}`];
  if (rep.toPay > 0) parts.push(`${money(rep.toPay)} is still to pay`);
  if (rep.received > 0) parts.push(`you received ${money(rep.received)}`);
  return `${when}${who}: ${parts.join(', ')}.`;
}

/** A few facts worth knowing, at the bottom. */
function insights(rep) {
  const facts = [];
  if (rep.planned > 0) facts.push(`${share(rep.paid, rep.planned)}% of what falls due in this period is already paid.`);
  if (rep.months.length > 1) {
    facts.push(`On average ${money(rep.average)} a month goes to chits.`);
    if (rep.busiest) facts.push(`${monthName(rep.busiest.key)} is the heaviest month: ${money(rep.busiest.planned)}.`);
  }
  if (rep.chits.length > 1) facts.push(`${rep.chits[0].chit.name} takes the biggest share: ${money(rep.chits[0].planned)} (${share(rep.chits[0].planned, rep.planned)}%).`);
  if (rep.dividend > 0) facts.push(`Dividends already lowered your payments by ${money(rep.dividend)}.`);
  return facts;
}

const monthRows = (rep) => rep.months.map((m) => [
  h('td', {}, monthName(m.key), rep.busiest && h('progress', { max: rep.busiest.planned, value: m.planned, 'aria-label': `${monthName(m.key)} total` })),
  dash(m.paid), dash(m.toPay), dash(m.received)]);

const sumRow = (label, rep) => [label, money(rep.paid), money(rep.toPay), money(rep.received)];
const personRow = (label, r) => [label, money(r.chitValue), money(r.paid), money(r.toPay), money(r.received)];

/** Chit payments: money paid and received over a period, for everyone or one payee, with charts. */
export function reportView(db, rerender) {
  const people = payeeList(db);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const today = todayISO();
  const range = periodRange(choice.period, today, choice.custom);
  const rep = periodReport(db.chits, { ...range, payee: choice.payee });
  const month = periodReport(db.chits, { ...periodRange('month', today), payee: choice.payee });
  const year = periodReport(db.chits, { ...periodRange('year', today), payee: choice.payee });
  const when = choice.period === 'custom' ? 'These dates' : PERIODS.find((p) => p.id === choice.period).label;
  const who = choice.payee === 'all' ? '' : ` (${names[choice.payee]})`;
  const set = (key) => (value) => { choice[key] = value; rerender(); };
  const setDate = (key) => (e) => { choice.custom = { ...choice.custom, [key]: e.target.value }; rerender(); };

  return h('section', {},
    h('h1', {}, 'Chit payments'),
    h('p', { class: 'sub' }, 'How much you paid into your chits, and how much came back, for any period.'),
    db.chits.length === 0 && h('div', { class: 'empty-card' }, h('strong', {}, 'No chits yet'), h('p', {}, 'Add a chit to see what you pay and receive.')),

    h('h2', {}, 'Right now'),
    h('div', { class: 'two' },
      snapshot(`This month${who}`, month, 'Needed this month'),
      snapshot(`This year${who}`, year, 'Needed this year')),

    h('h2', {}, 'Pick a period'),
    h('div', { class: 'filters' },
      pick('Period', choice.period, PERIODS.map((p) => [p.id, p.label]), (v) => { choice.period = v; rerender(); }),
      pick('Payee', choice.payee, [['all', 'Everyone'], ...people.map((p) => [p.id, p.name])], set('payee')),
      choice.period === 'custom' && h('label', { class: 'field' }, 'From', h('input', { type: 'date', value: range.from, onchange: setDate('from') })),
      choice.period === 'custom' && h('label', { class: 'field' }, 'To', h('input', { type: 'date', value: range.to, onchange: setDate('to') }))),
    choice.period !== 'all' && h('p', { class: 'hint' }, `${fmtDate(range.from)} to ${fmtDate(range.to)}`),

    h('div', { class: 'insight', role: 'status' }, headline(rep, when, who)),
    h('div', { class: 'stats' },
      stat('Paid', money(rep.paid)),
      stat('Still to pay', money(rep.toPay)),
      stat('Received', money(rep.received))),
    h('div', { class: 'stats' },
      stat('Total due', money(rep.planned)),
      stat('Received − paid', money(rep.net), netTone(rep.net)),
      stat('Per month', money(rep.average))),
    h('div', { class: 'stats' }, stat(`Total chit value${who}`, money(rep.chitValue))),

    rep.months.length > 0 && [
      h('h2', {}, 'Paid and received by month'),
      monthChart(rep.months)],
    rep.chits.length > 0 && [
      h('h2', {}, 'Where the money goes'),
      chitChart(rep.chits.map((c) => ({ name: c.chit.name, paid: c.paid, toPay: c.toPay, received: c.received })))],

    rep.months.length > 0 && [
      h('h2', {}, 'Month by month'),
      table(['Month', 'Paid', 'To pay', 'Received'], monthRows(rep), sumRow('Total', rep), 'nums')],
    rep.chits.length > 0 && [
      h('h2', {}, 'By chit'),
      table(['Chit', 'Paid', 'To pay', 'Received'],
        rep.chits.map((c) => [h('td', {}, c.chit.name, h('span', { class: 'sub-cell' }, names[payeeIdOf(c.chit)])), dash(c.paid), dash(c.toPay), dash(c.received)]),
        sumRow('Total', rep), 'nums')],
    choice.payee === 'all' && rep.payees.length > 0 && [
      h('h2', {}, 'By person'),
      table(['Payee', 'Chit value', 'Paid', 'To pay', 'Received'],
        rep.payees.map((p) => personRow(names[p.payee], p)),
        personRow('Total', rep), 'nums')],

    insights(rep).length > 0 && [
      h('h2', {}, 'Worth knowing'),
      h('ul', { class: 'insights' }, insights(rep).map((f) => h('li', {}, f)))]);
}
