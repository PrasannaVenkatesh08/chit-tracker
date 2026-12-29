import { h, money, pct, fmtDate } from './dom.js';
import { analyzeTakeNow, breakEvenBid, scenarios } from './decision.js';
import { summarize, bidOf, dueDate } from './calc.js';
import { getFdRate } from './store.js';

const WHAT_IF_PCTS = [10, 12, 15, 20];

const signed = (n) => `${n >= 0 ? '+' : '-'}${money(Math.abs(n))}`;
const kv = (label, value, tone = '') =>
  h('div', { class: `kv ${tone}` }, h('span', {}, label), h('strong', {}, value));
const tile = (label, value, tone = '') =>
  h('div', { class: `tile ${tone}` }, h('span', {}, label), h('strong', {}, value));

function table(headers, body, footer) {
  return h('div', { class: 'tbl-wrap' },
    h('table', {},
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, body.map((cells) => h('tr', {}, cells.map((c) => (c instanceof Node ? c : h('td', {}, c)))))),
      footer && h('tfoot', {}, h('tr', { class: 'total' }, footer.map((x) => h('td', {}, x))))));
}

/** Headline: verdict, the three numbers that matter, and the lowest bid worth accepting. */
function headline(chit, t, bid, rate, opts) {
  const { members: N, value: V } = chit;
  const a = analyzeTakeNow(chit, t, bid, rate / 100, opts);
  const be = breakEvenBid(chit, t, rate / 100, opts);
  const beText = be === null
    ? 'No bid works: waiting wins even with zero discount.'
    : be === 0 ? 'Any bid works.' : `${money(be)} (max discount ${(((V - be) / V) * 100).toFixed(1)}%)`;
  return { a, be, node: h('div', {},
    h('div', { class: `verdict ${a.take ? 'yes' : 'no'}` },
      h('strong', {}, a.take ? 'TAKE IT' : 'WAIT'),
      h('span', {}, a.take
        ? `Taking this beats an FD by ${money(a.gain)}.`
        : `Taking now leaves you ${money(-a.gain)} behind waiting.`)),
    h('div', { class: 'tiles' },
      tile(`Take at auction ${t}`, money(a.fvAtEnd)),
      tile(`Wait for auction ${N}`, money(V)),
      tile('Difference', signed(a.gain), a.gain >= 0 ? 'good' : 'bad')),
    kv('Cost of taking it now, per year', `${pct(a.impliedRate)} vs FD ${rate}%`, a.take ? 'good' : 'bad'),
    kv('Lowest bid worth accepting', beText)) };
}

/** Same question at 10 / 12 / 15 / 20 percent discount. */
function whatIf(chit, t, rate, opts) {
  const rows = scenarios(chit, t, rate / 100, WHAT_IF_PCTS, opts).map((s) => [
    h('td', {}, h('strong', {}, `${s.pct}%`), h('small', { class: 'sub-cell' }, `${money(s.perHead)} dividend each`)),
    money(s.bid), signed(s.gain),
    h('td', { class: s.take ? 'good' : 'bad' }, s.take ? 'Take' : 'Wait')]);
  return h('div', {},
    h('h3', {}, `If the discount in auction ${t} is...`),
    table(['Discount', 'Lowest bid', 'Vs waiting', 'Verdict'], rows));
}

/** The full step-by-step maths, tucked inside a tap-to-open section. */
function workings(chit, t, bid, rate, a) {
  const { members: N, value: V } = chit;
  const rows = a.steps.map((s) => [
    `Auction ${s.m}${s.origin === 'recorded' ? ' (real)' : ''}`, String(s.sharers), money(s.discount), money(s.dividend), money(s.dividendFv)]);
  return h('details', { class: 'workings' },
    h('summary', {}, 'Show the step-by-step working'),
    h('h3', {}, `1. What happens in auction ${t}`),
    kv('Chit value', money(V)),
    kv('Lowest bid (what you would receive)', money(bid)),
    kv('Discount', `${money(a.discount)} (${((a.discount / V) * 100).toFixed(1)}%)`),
    kv('Members who have not taken it yet', String(N - t)),
    kv('Dividend each of them gets', `${money(a.perHead)} (${money(a.discount)} / ${N - t})`),
    h('h3', {}, '2. If you take it now'),
    h('p', {}, `You get ${money(bid)} and put it in an FD at ${rate}%. By auction ${N} it grows to ${money(a.bidFv)}.`),
    h('p', {}, `You also stop receiving dividends. Each later auction is assumed to pay ${money(a.assumedDividend)} per person (${a.assumedSource}). Real recorded bids replace the assumption. Fewer people share each time, so the implied discount shrinks:`),
    table(['Auction', 'People', 'Discount', 'Dividend you lose', `Worth at ${N} in FD`], rows,
      ['Total', '', '', money(a.totalDividend), money(a.lostFv)]),
    kv('Money you get, grown in FD', money(a.bidFv)),
    kv('Minus dividends you give up, grown in FD', `-${money(a.lostFv)}`),
    kv(`You end with at auction ${N}`, money(a.fvAtEnd), 'total'),
    h('h3', {}, '3. If you wait'),
    h('p', {}, `You keep every dividend above, and in auction ${N} you are the last member and get the full ${money(V)} with no discount.`),
    kv(`You end with at auction ${N}`, money(V), 'total'));
}

/** The "Should I take it?" tab. Recomputes live as you type. */
export function decisionCard(chit) {
  const s = summarize(chit);
  const N = chit.members;

  if (s.takenMonth != null) {
    return h('section', { class: 'panel' }, h('p', {}, s.takenMonth === N
      ? `You are the last member: you get the full ${money(chit.value)} in auction ${N}, with no discount.`
      : `You took this chit in auction ${s.takenMonth}. From then on you pay the full installment every time.`));
  }

  const auctions = Array.from({ length: N - 2 }, (_, i) => i + 2);
  const auction = h('select', {}, auctions.map((n) =>
    h('option', { value: n, selected: n === (s.auctionMonth ?? N - 1) }, `Auction ${n} · ${fmtDate(dueDate(chit, n))}`)));
  const bid = h('input', { type: 'number', min: 0, max: chit.value, step: 'any', inputmode: 'decimal',
    placeholder: `e.g. ${Math.round(chit.value * 0.9)}` });
  const later = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'same as this auction' });
  const out = h('div', { 'aria-live': 'polite' });
  const rate = getFdRate();

  const prefill = () => {
    const known = bidOf(chit, Number(auction.value));
    bid.value = known ?? '';
  };

  const update = () => {
    const t = Number(auction.value);
    const b = Number(bid.value);
    const opts = later.value.trim() === '' ? {} : { futureDividend: Number(later.value) };
    if (bid.value === '' || b < 0 || b > chit.value) {
      out.replaceChildren(h('p', { class: 'hint' }, 'Enter the lowest bid in this auction to see the answer.'), whatIf(chit, t, rate, opts));
      return;
    }
    const { a, node } = headline(chit, t, b, rate, opts);
    out.replaceChildren(node, whatIf(chit, t, rate, opts), workings(chit, t, b, rate, a));
  };

  auction.addEventListener('change', () => { prefill(); update(); });
  [bid, later].forEach((el) => el.addEventListener('input', update));
  prefill();
  update();

  return h('section', { class: 'panel' },
    h('label', { class: 'field' }, 'Which auction?', auction),
    h('label', { class: 'field' }, 'Lowest bid in that auction (₹)', bid),
    h('details', { class: 'adv' },
      h('summary', {}, 'Change assumptions'),
      h('label', { class: 'field' }, 'Dividend per person in later auctions (₹)', later),
      h('p', { class: 'hint' }, `By default every later auction pays each person the same dividend as this one. FD rate is ${rate}% (change it in Settings).`)),
    out);
}
