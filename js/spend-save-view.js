// Save tab: how much you kept, and where there is room to keep more. The numbers come from savings.js; this only writes them out.
import { h, money, stat, line, table } from './dom.js';
import { savingsAdvice, TARGETS } from './savings.js';

const percent = (x) => `${Math.round(x * 100)}%`;

const roomText = (r) => (r.why === 'over-target'
  ? `${money(r.total)} this month, ${money(r.over)} over your target of ${money(r.target)}. Getting back to the target frees that.`
  : r.why === 'above-usual'
  ? `${money(r.total)} this month, ${money(r.above)} above your usual ${money(r.usual)}. Getting back to normal frees that.`
  : `${money(r.total)} this month. Trimming ${percent(r.trimPercent)} of it frees about ${money(r.potential)}.`);

const status = (ok) => (ok ? 'on track' : 'worth a look');

/** Needs / wants / saving against the 50 / 30 / 20 rule of thumb. */
const splitTable = (split) => table(['', 'You', 'Goal', ''], [
  ['Needs (incl. rent, EMI)', percent(split.needs), `up to ${percent(TARGETS.needs)}`, status(split.needs <= TARGETS.needs)],
  ['Wants', percent(split.wants), `up to ${percent(TARGETS.wants)}`, status(split.wants <= TARGETS.wants)],
  ['Kept (savings, chits, unspent)', percent(split.saving), `${percent(TARGETS.saving)} or more`, status(split.saving >= TARGETS.saving)],
], null, 'nums');

export function saveTab(db, key, today, ctx) {
  const advice = savingsAdvice(db, key, today);
  const income = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'e.g. 80000', value: advice.income ?? '', 'aria-label': 'Monthly income' });
  income.addEventListener('change', () => { db.income = income.value === '' ? null : Number(income.value); ctx.persist(); });

  const intro = h('div', {},
    h('label', { class: 'field' }, 'Your monthly income (₹, optional)', income),
    h('p', { class: 'hint' }, 'Stays on this phone. With it you also see your savings rate. Without it, the tips below still work.'));
  if (!advice.hasData) return h('div', {}, intro, h('div', { class: 'empty-card' }, h('strong', {}, 'Nothing to look at yet'), h('p', {}, 'Add this month\'s expenses (or paste your bank messages) and the advice appears here.')));

  const headline = advice.potential > 0
    ? `You could free up about ${money(advice.potential)} a month (${money(advice.potential * 12)} a year) without touching rent, EMIs or insurance.`
    : 'Nothing stands out this month: your spending looks steady. Keep an eye on the small things below.';
  const { rate, gap, split, chitLoad } = advice;

  return h('div', {},
    intro,
    h('div', { class: 'insight', role: 'status' }, headline),
    rate != null && h('div', { class: 'stats' },
      stat('Kept this month', money(Math.max(0, advice.income - advice.month.spent)), rate >= TARGETS.saving ? 'good' : ''),
      stat('Savings rate', percent(rate), rate >= TARGETS.saving ? 'good' : 'bad'),
      stat('Goal', percent(TARGETS.saving))),
    rate != null && (gap > 0
      ? h('p', { class: 'hint' }, `To keep ${percent(TARGETS.saving)} of your income you need to keep ${money(gap)} more this month.`)
      : h('p', { class: 'hint' }, 'You are keeping at least 20% of your income. Well done.')),
    split && [h('h2', {}, 'Needs, wants and savings'), splitTable(split),
      h('p', { class: 'hint' }, 'A common rule of thumb: about half of income for needs, up to 30% for wants, and 20% or more kept. It is a guide, not a law.')],

    advice.room.length > 0 && [
      h('h2', {}, 'Where you have room'),
      h('ul', { class: 'room' }, advice.room.slice(0, 5).map((r) => h('li', {},
        h('div', { class: 'room-top' }, h('strong', {}, r.category.name), h('strong', { class: 'good' }, `${money(r.potential)} / month`)),
        h('p', { class: 'hint' }, roomText(r))))),
      h('p', { class: 'hint' }, `Fixed costs (rent, EMIs, insurance, fees) are never touched. Wants can usually lose about 20%, needs about 8%. ${advice.usedMonths ? `"Usual" is your average of the last ${advice.usedMonths} month${advice.usedMonths === 1 ? '' : 's'} with expenses.` : 'Add a few months of expenses to see which categories are above your usual.'}`)],

    (advice.small.length > 0 || advice.recurring.length > 0 || chitLoad) && h('h2', {}, 'Worth a look'),
    advice.small.length > 0 && h('ul', { class: 'room' }, advice.small.map((s) => h('li', {},
      h('strong', {}, `${s.count} small payments in ${s.category.name}`),
      h('p', { class: 'hint' }, `Each is under ₹300 but together they are ${money(s.total)} this month. Small amounts are easy to miss.`)))),
    advice.recurring.length > 0 && h('div', { class: 'box' },
      h('h4', {}, 'Charges that repeat every month'),
      advice.recurring.map((r) => line(`${r.merchant} · ${r.months} months`, money(r.amount))),
      h('p', { class: 'hint' }, `${money(advice.recurring.reduce((s, r) => s + r.amount, 0))} a month in total. Cancel the ones you no longer use.`)),
    chitLoad && h('div', { class: `insight ${chitLoad.high ? 'warn' : ''}`, role: 'status' },
      `Chits take ${money(chitLoad.planned)} (${percent(chitLoad.share)} of your income) this month. ${chitLoad.high ? 'That is a lot to keep tied up: keep some cash aside for emergencies.' : 'That is a comfortable share. Chit payments count as savings here, because you get the money back.'}`),
    h('p', { class: 'hint' }, 'These are suggestions from your own numbers, not financial advice.'));
}
