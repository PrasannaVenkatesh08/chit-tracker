import { h, money, pct } from './dom.js';
import { analyzeTakeNow, breakEvenBid, scenarios } from './decision.js';
import { summarize, bidOf } from './calc.js';
import { getFdRate } from './store.js';

const WHAT_IF_PCTS = [10, 12, 15, 20];
const SOURCE_LABEL = {
  'tested bid': 'this auction', recorded: 'recorded bid',
  'your estimate': 'your estimate', 'average of recorded': 'average of recorded', 'same as this auction': 'same as this auction',
};

const kv = (label, value, tone = '') =>
  h('div', { class: `kv ${tone}` }, h('span', {}, label), h('strong', {}, value));

const signed = (n) => `${n >= 0 ? '+' : '-'}${money(Math.abs(n))}`;

function table(headers, body, footer) {
  return h('div', { class: 'tbl-wrap' },
    h('table', {},
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, body.map((cells) => h('tr', {}, cells.map((c) => (c instanceof Node ? c : h('td', {}, c)))))),
      footer && h('tfoot', {}, h('tr', { class: 'total' }, footer.map((x) => h('td', {}, x))))));
}

const toneCell = (text, good) => h('td', { class: good ? 'good' : 'bad' }, text);

/** Step-by-step explanation for one auction + bid. */
function walkthrough(chit, t, bid, rate, opts) {
  const { members: N, value: V } = chit;
  const a = analyzeTakeNow(chit, t, bid, rate / 100, opts);
  const be = breakEvenBid(chit, t, rate / 100, opts);
  const dividendRows = a.steps.map((s) => [
    `Auction ${s.m}`, money(s.discount), String(s.sharers), money(s.dividend), SOURCE_LABEL[s.origin], money(s.dividendFv)]);
  const total = ['Total', '', '', money(a.totalDividend), '', money(a.lostFv)];

  return h('div', {},
    h('div', { class: `verdict ${a.take ? 'yes' : 'no'}` }, a.take
      ? `TAKE IT. At this bid, taking the money and putting it in an FD beats waiting by ${money(a.gain)}.`
      : `WAIT. Taking auction ${t} at ${money(bid)} would leave you ${money(-a.gain)} behind waiting for auction ${N}.`),

    h('h3', {}, `Step 1: what happens in auction ${t}`),
    kv('Chit value', money(V)),
    kv('Lowest bid (what you would receive)', money(bid)),
    kv('Discount (value minus bid)', `${money(a.discount)} (${((a.discount / V) * 100).toFixed(1)}%)`),
    kv(`People who have not taken the chit after auction ${t}`, String(N - t)),
    kv('Dividend each of them gets', `${money(a.perHead)}  (${money(a.discount)} / ${N - t})`),

    h('h3', {}, 'Step 2: if you TAKE it now'),
    h('p', {}, `You receive ${money(bid)} in auction ${t} and put it in an FD at ${rate}% a year. By auction ${N} it grows to ${money(a.bidFv)}.`),
    h('p', {}, 'The price: from this auction on you stop getting dividends. Dividends are not all equal. The same discount is shared by fewer people each time, so each person\'s share keeps growing:'),
    table(['Auction', 'Discount', 'People sharing', 'Dividend you give up', 'Based on', `Worth at auction ${N} in FD`], dividendRows, total),
    kv('Average dividend you give up per auction', money(a.avgDividend)),
    h('p', { class: 'hint' }, `Auctions that have not happened yet are estimated at an average discount of ${a.futureDiscountPct.toFixed(1)}% (${SOURCE_LABEL[a.futureSource]}). Change this above if you expect something different.`),
    kv('FD growth of the money you receive', money(a.bidFv)),
    kv('Minus: dividends you give up (grown in FD)', `-${money(a.lostFv)}`),
    kv(`You end with, at auction ${N}`, money(a.fvAtEnd), 'total'),

    h('h3', {}, 'Step 3: if you WAIT'),
    h('p', {}, `You keep collecting every dividend above, then in auction ${N} you are the last member and get the full ${money(V)}, with no discount.`),
    kv(`You end with, at auction ${N}`, money(V), 'total'),

    h('h3', {}, 'Step 4: compare'),
    kv('Take now', money(a.fvAtEnd)),
    kv('Wait', money(V)),
    kv('Difference (take minus wait)', signed(a.gain), a.gain >= 0 ? 'good' : 'bad'),
    kv('Yearly cost of taking the pot now', `${pct(a.impliedRate)} vs FD ${rate}%`, a.take ? 'good' : 'bad'),
    h('p', { class: 'hint' }, 'Yearly cost is the interest rate you effectively pay for getting the pot early. Taking it only makes sense when that is below your FD rate.'),

    h('h3', {}, 'Step 5: the lowest bid you should accept'),
    be === null
      ? h('p', {}, 'No bid is low enough. Even with zero discount, waiting wins, because the dividends you would give up in later auctions are worth more than the FD interest. Lower the later-discount estimate above to see when taking early could work.')
      : [
        kv(`Lowest bid in auction ${t} that still beats the FD`, be === 0 ? 'Any bid' : money(be), 'good'),
        kv('That is a maximum discount of', be === 0 ? '-' : `${(((V - be) / V) * 100).toFixed(1)}%`),
      ]);
}

/** The same question for fixed discount percentages. */
function whatIf(chit, t, rate, opts) {
  const rows = scenarios(chit, t, rate / 100, WHAT_IF_PCTS, opts).map((s) => [
    `${s.pct}%`, money(s.bid), money(s.perHead), money(s.fvAtEnd), signed(s.gain),
    pct(s.impliedRate), toneCell(s.take ? 'Take' : 'Wait', s.take),
  ]);
  return h('div', {},
    h('h3', {}, `What if the discount in auction ${t} is...`),
    table(['Discount', 'Lowest bid', 'Dividend each', `Take now ends with`, 'Vs waiting', 'Yearly cost', 'Verdict'], rows),
    h('p', { class: 'hint' }, `"Waiting" ends with ${money(chit.value)} in every row. FD rate ${rate}%. Later auctions use the estimate above.`));
}

/** The "Should I take it?" card. Recomputes live as you type. */
export function decisionCard(chit) {
  const s = summarize(chit);
  const N = chit.members;
  const heading = h('h2', {}, 'Should I take it?');

  if (s.takenMonth != null) {
    const msg = s.takenMonth === N
      ? `You are the last member: you get the full ${money(chit.value)} in auction ${N}, with no discount.`
      : `You took this chit in auction ${s.takenMonth}. From then on you pay the full installment every time.`;
    return h('section', { class: 'panel' }, heading, h('p', {}, msg));
  }

  const num = (extra) => h('input', { type: 'number', step: 'any', inputmode: 'decimal', ...extra });
  const month = num({ min: 2, max: N - 1, step: 1, inputmode: 'numeric', value: s.auctionMonth ?? N - 1 });
  const bid = num({ min: 0, max: chit.value, placeholder: `e.g. ${Math.round(chit.value * 0.9)}` });
  const future = num({ min: 0, max: 100, placeholder: 'auto' });
  const out = h('div', { 'aria-live': 'polite' });
  const rate = getFdRate();

  const prefill = () => {
    const known = bidOf(chit, Number(month.value));
    if (known != null && Number(month.value) < N) bid.value = known;
  };

  const update = () => {
    const t = Number(month.value);
    if (!Number.isInteger(t) || t < 2 || t >= N) {
      out.replaceChildren(h('p', { class: 'hint' }, `Pick an auction between 2 and ${N - 1}.`));
      return;
    }
    const b = Number(bid.value);
    const opts = future.value.trim() === '' ? {} : { futurePct: Number(future.value) };
    const bidOk = bid.value !== '' && b >= 0 && b <= chit.value;
    out.replaceChildren(
      bidOk ? walkthrough(chit, t, b, rate, opts) : h('p', { class: 'hint' }, 'Enter the lowest bid you see in this auction to get the full explanation.'),
      whatIf(chit, t, rate, opts));
  };

  month.addEventListener('input', () => { prefill(); update(); });
  [bid, future].forEach((el) => el.addEventListener('input', update));
  prefill();
  update();

  return h('section', { class: 'panel' }, heading,
    h('label', { class: 'field' }, 'Auction number', month),
    h('label', { class: 'field' }, 'Lowest bid in that auction (₹)', bid),
    h('label', { class: 'field' }, 'Average discount you expect in later auctions (%), blank = auto', future),
    out);
}
