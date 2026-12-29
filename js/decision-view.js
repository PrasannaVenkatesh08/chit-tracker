import { h, money, pct } from './dom.js';
import { analyzeTakeNow, breakEvenBid } from './decision.js';
import { summarize, bidOf } from './calc.js';
import { getFdRate } from './store.js';

const kv = (label, value, tone = '') =>
  h('div', { class: `kv ${tone}` }, h('span', {}, label), h('strong', {}, value));

/** The "Should I take the chit?" card. Recomputes live as you type the bid. */
export function decisionCard(chit) {
  const s = summarize(chit);
  const N = chit.members;
  const heading = h('h2', {}, 'Should I take it?');

  if (s.takenMonth != null) {
    const msg = s.takenMonth === N
      ? `You are the last member: you get the full ${money(chit.value)} in month ${N}, with no discount.`
      : `You took this chit in month ${s.takenMonth}. From then on you pay the full installment every month.`;
    return h('section', { class: 'panel' }, heading, h('p', {}, msg));
  }

  const month = h('input', { type: 'number', min: 2, max: N - 1, step: 1, inputmode: 'numeric', value: s.auctionMonth ?? N - 1 });
  const bid = h('input', { type: 'number', min: 0, max: chit.value, step: 'any', inputmode: 'decimal',
    placeholder: `e.g. ${Math.round(chit.value * 0.9)}` });
  const out = h('div', { 'aria-live': 'polite' });
  const rate = getFdRate();

  const prefill = () => {
    const known = bidOf(chit, Number(month.value));
    if (known != null && month.value < N) bid.value = known;
  };

  const update = () => {
    const t = Number(month.value);
    const b = Number(bid.value);
    if (!bid.value || !Number.isInteger(t) || t < 2 || t >= N || b < 0 || b > chit.value) {
      out.replaceChildren(h('p', { class: 'hint' }, `Pick a month between 2 and ${N - 1} and enter the lowest bid you see.`));
      return;
    }
    const a = analyzeTakeNow(chit, t, b, rate / 100);
    const be = breakEvenBid(chit, t, rate / 100);
    out.replaceChildren(
      h('div', { class: `verdict ${a.take ? 'yes' : 'no'}` }, a.take ? 'Take it: the FD can not beat this' : 'Wait: you would lose money vs an FD'),
      kv('Discount', `${money(a.discount)} (${((a.discount / chit.value) * 100).toFixed(1)}%)`),
      kv('Dividend each non-taker gets', money(a.perHead)),
      kv(`Take now, FD @ ${rate}%, minus dividends you give up, grows to (month ${N})`, money(a.fvAtEnd)),
      kv(`Waiting gives you (month ${N})`, money(chit.value)),
      kv('Difference', `${a.gain >= 0 ? '+' : '-'}${money(Math.abs(a.gain))}`, a.gain >= 0 ? 'good' : 'bad'),
      kv('Yearly cost of taking it now', `${pct(a.annualRate)} vs FD ${rate}%`, a.take ? 'good' : 'bad'),
      kv('Do not accept a bid below', money(be)),
      h('p', { class: 'hint' }, 'Months with no recorded bid assume the same discount as this month.'));
  };

  month.addEventListener('input', () => { prefill(); update(); });
  bid.addEventListener('input', update);
  prefill();
  update();

  return h('section', { class: 'panel' }, heading,
    h('label', { class: 'field' }, 'Auction month', month),
    h('label', { class: 'field' }, 'Lowest bid in that auction (₹)', bid),
    out);
}
