import { h, money, pct, fmtDate } from './dom.js';
import { analyze, compareAuctions, RATES } from './decision.js';
import { summarize, bidOf, dueDate } from './calc.js';

const dash = (n) => (n ? money(n) : '-');
const verdictCell = (win, text) => h('td', { class: win ? 'good' : 'bad' }, text);

function table(headers, body, footer, dense = false) {
  return h('div', { class: 'tbl-wrap' },
    h('table', { class: dense ? 'dense' : null },
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, body.map((cells) => h('tr', {}, cells.map((c) => (c instanceof Node ? c : h('td', {}, c)))))),
      footer && h('tfoot', {}, h('tr', { class: 'total' }, footer.map((x) => h('td', {}, x))))));
}

/** One-line answer on top. */
function verdictBox(a, t) {
  const winning = a.byRate.filter((r) => r.take).map((r) => r.rate);
  const [first, last] = [RATES[0], RATES.at(-1)];
  const waitLine = a.waitReturn == null ? '' : ` Waiting earns you about ${pct(a.waitReturn)} a year.`;
  let word = 'DEPENDS';
  let text = `Taking at auction ${t} wins only if you can invest at ${winning.join('%, ')}% or more.`;
  if (winning.length === 0) {
    word = 'WAIT';
    text = `Taking at auction ${t} does not beat waiting at any return from ${first}% to ${last}%. You would need about ${pct(a.takeCost)} a year.`;
  } else if (winning.length === RATES.length) {
    word = 'TAKE IT';
    text = `Taking at auction ${t} beats waiting even at ${first}%.`;
  }
  return h('div', { class: `verdict ${winning.length ? 'yes' : 'no'}` }, h('strong', {}, word), h('span', {}, text + waitLine));
}

/** The main answer: final amount at the end for each investment return. */
function finalAmountTable(chit, t, bid, a) {
  const N = chit.members;
  const rows = a.byRate.map((r) => [
    `${r.rate}%`,
    h('td', {}, h('strong', {}, money(r.takeFinal)), h('small', { class: 'sub-cell' }, `${money(r.bidFv)} - ${money(r.extraFv)}`)),
    money(r.waitFinal),
    verdictCell(r.take, r.take ? 'Take' : 'Wait'),
    r.minBid === null ? 'never' : r.minBid === 0 ? 'any' : money(r.minBid)]);
  return h('div', {},
    h('div', { class: 'facts' },
      h('p', {}, h('strong', {}, `Take at auction ${t}: `), `you get ${money(bid)} now and pay ${money(a.takePaid)} in total.`),
      h('p', {}, h('strong', {}, 'Wait: '), `you pay ${money(a.waitPaid)} in total and get ${money(chit.value)} at auction ${N}.`)),
    h('h3', {}, `Final amount after auction ${N}, if you invest the ${money(bid)}`),
    table(['Return', 'Take: you end with', 'Wait: you end with', 'Winner', 'Bid needed'], rows),
    h('p', { class: 'hint' }, `Take = the ${money(bid)} invested until auction ${N} (first number), minus the ${money(a.takePaid - a.waitPaid)} extra you pay compared with waiting, with interest (second number). Wait = the full ${money(chit.value)}. "Bid needed" is the lowest bid at which taking would win.`));
}

/** Auction-by-auction payments, for anyone who wants to check the sums. */
function paymentsDetail(chit, t, a) {
  const rows = a.rows.map((r) => [
    `Auction ${r.m}${r.m === t ? ' *' : ''}`, money(r.waitPay), dash(r.waitGet), money(r.takePay), dash(r.takeGet)]);
  return h('details', { class: 'workings' },
    h('summary', {}, 'Show what you pay in each auction'),
    table(['', 'Wait: pay', 'Wait: get', `Take at ${t}: pay`, `Take at ${t}: get`], rows,
      ['Total', money(a.waitPaid), money(a.waitGot), money(a.takePaid), money(a.takeGot)], true),
    h('p', { class: 'hint' }, `A waiter pays the installment minus a dividend of ${money(a.assumedDividend)} at auctions 2 to ${chit.members - 1} (${a.assumedSource}). * = the auction you take.`));
}

/** Taking at each other auction, at the likely bid. */
function otherAuctionsDetail(chit, dividend) {
  const rows = compareAuctions(chit, dividend).map((r) => [
    `Auction ${r.t}${r.recorded ? ' (real)' : ''}`, money(r.bid), pct(r.cost),
    r.winsAt.length ? `${r.winsAt.join('%, ')}%` : 'none']);
  return h('details', { class: 'workings' },
    h('summary', {}, 'What about taking at other auctions?'),
    table(['Auction', 'Likely bid', 'Cost a year', 'Worth it at'], rows),
    h('p', { class: 'hint' }, `Assumes every non-taker gets ${money(dividend)} at every auction, so the bid rises as fewer members share the discount. Recorded bids replace this.`));
}

const remembered = new Map(); // chit id -> { auction, bid, later }, so re-renders keep what you typed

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
  const bid = h('input', { type: 'number', min: 0, max: chit.value, step: 'any', inputmode: 'decimal', placeholder: `e.g. ${Math.round(chit.value * 0.9)}` });
  const later = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'same as this auction' });
  const out = h('div', { 'aria-live': 'polite' });
  const saved = remembered.get(chit.id);
  if (saved) { auction.value = saved.auction; later.value = saved.later; }

  const update = () => {
    const t = Number(auction.value);
    const b = Number(bid.value);
    remembered.set(chit.id, { auction: auction.value, bid: bid.value, later: later.value });
    if (bid.value === '' || b < 0 || b > chit.value) {
      out.replaceChildren(h('p', { class: 'hint' }, 'Enter the lowest bid in this auction to see the answer.'));
      return;
    }
    const a = analyze(chit, t, b, later.value.trim() === '' ? {} : { futureDividend: Number(later.value) });
    out.replaceChildren(verdictBox(a, t), finalAmountTable(chit, t, b, a), paymentsDetail(chit, t, a), otherAuctionsDetail(chit, a.assumedDividend));
  };

  auction.addEventListener('change', () => { bid.value = bidOf(chit, Number(auction.value)) ?? ''; update(); });
  [bid, later].forEach((el) => el.addEventListener('input', update));
  bid.value = saved?.bid ?? bidOf(chit, Number(auction.value)) ?? '';
  update();

  return h('section', { class: 'panel' },
    h('label', { class: 'field' }, 'Which auction?', auction),
    h('label', { class: 'field' }, 'Lowest bid in that auction (₹)', bid),
    h('details', { class: 'adv' },
      h('summary', {}, 'Change assumptions'),
      h('label', { class: 'field' }, 'Dividend per person in other auctions (₹)', later),
      h('p', { class: 'hint' }, 'By default every other auction pays each non-taker the same dividend as this one. Real recorded bids always replace it.')),
    out);
}
