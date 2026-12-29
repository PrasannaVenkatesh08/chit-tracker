import { h, money, pct, fmtDate } from './dom.js';
import { analyze, compareAuctions, RATES } from './decision.js';
import { summarize, bidOf, dueDate } from './calc.js';

const signed = (n) => `${n >= 0 ? '+' : '-'}${money(Math.abs(n))}`;
const dash = (n) => (n ? money(n) : '-');
const kv = (label, value, tone = '') =>
  h('div', { class: `kv ${tone}` }, h('span', {}, label), h('strong', {}, value));
const verdictCell = (win, text) => h('td', { class: win ? 'good' : 'bad' }, text);

function table(headers, body, footer, dense = false) {
  return h('div', { class: 'tbl-wrap' },
    h('table', { class: dense ? 'dense' : null },
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, body.map((cells) => h('tr', {}, cells.map((c) => (c instanceof Node ? c : h('td', {}, c)))))),
      footer && h('tfoot', {}, h('tr', { class: 'total' }, footer.map((x) => h('td', {}, x))))));
}

function verdictBox(a, t, bid) {
  const winning = a.byRate.filter((r) => r.take).map((r) => r.rate);
  const first = RATES[0];
  const last = RATES.at(-1);
  let word;
  let text;
  if (winning.length === 0) {
    word = 'WAIT';
    text = `Taking auction ${t} at ${money(bid)} costs about ${pct(a.takeCost)} a year. Waiting beats investing the money at any rate from ${first}% to ${last}%.`;
  } else if (winning.length === RATES.length) {
    word = 'TAKE IT';
    text = `Taking auction ${t} at ${money(bid)} beats waiting even if you invest at only ${first}%.`;
  } else {
    word = 'DEPENDS';
    text = `Taking auction ${t} at ${money(bid)} wins only if you can earn ${winning.join('%, ')}% or more. Its cost is about ${pct(a.takeCost)} a year.`;
  }
  return h('div', { class: `verdict ${winning.length ? 'yes' : 'no'}` }, h('strong', {}, word), h('span', {}, text));
}

/** 1) What you put in and get, auction by auction, for both paths. */
function cashFlowSection(chit, t, bid, a) {
  const V = chit.value;
  const rows = a.rows.map((r) => [
    `Auction ${r.m}${r.m === t ? ' *' : ''}`, money(r.waitPay), dash(r.waitGet), money(r.takePay), dash(r.takeGet)]);
  return h('div', {},
    h('h3', {}, 'What you pay and get, auction by auction'),
    table(['', 'Wait: you pay', 'Wait: you get', `Take at ${t}: you pay`, `Take at ${t}: you get`], rows,
      ['Total', money(a.waitPaid), money(a.waitGot), money(a.takePaid), money(a.takeGot)], true),
    h('p', { class: 'hint' }, `Auctions 2 to ${chit.members - 1}: a waiter pays the installment minus a dividend of ${money(a.assumedDividend)} (${a.assumedSource}). * = the auction you take.`),
    h('div', { class: 'two' },
      h('div', { class: 'box' }, h('h4', {}, `Wait for auction ${chit.members}`),
        kv('You put in', money(a.waitPaid)), kv('You get', money(V)), kv('Profit', money(a.waitProfit), 'good'),
        kv('Interest you earn', `${pct(a.waitReturn)} a year`, 'good')),
      h('div', { class: 'box' }, h('h4', {}, `Take at auction ${t}`),
        kv('You put in', money(a.takePaid)), kv('You get', money(bid)), kv('You pay extra', money(a.takePaid - bid), 'bad'),
        kv('Cost vs waiting', `${pct(a.takeCost)} a year`, 'bad'))));
}

/** 2) The same comparison if the money is invested at 8/10/12/15/18 percent. */
function investSection(chit, t, a) {
  const rows = a.byRate.map((r) => [
    `${r.rate}%`, signed(r.takeProfit), signed(r.waitProfit), verdictCell(r.take, r.take ? 'Take' : 'Wait'),
    r.minBid === null ? 'never' : r.minBid === 0 ? 'any' : money(r.minBid)]);
  return h('div', {},
    h('h3', {}, 'If you invest the money elsewhere'),
    table(['Return', `Take at ${t}`, `Wait for ${chit.members}`, 'Better', 'Take only if bid is'], rows),
    h('p', { class: 'hint' }, `Profit compared with investing every installment at that return. Take = you get the pot at auction ${t} and invest it. Wait = you take the pot at auction ${chit.members}. Higher is better.`));
}

/** 3) Taking at each other auction, at the likely bid. */
function otherAuctions(chit, dividend) {
  const rows = compareAuctions(chit, dividend).map((r) => [
    `Auction ${r.t}${r.recorded ? ' (real)' : ''}`, money(r.bid), pct(r.cost),
    r.winsAt.length ? `${r.winsAt.join('%, ')}%` : 'none']);
  return h('div', {},
    h('h3', {}, 'What about the other auctions?'),
    table(['Auction', 'Likely bid', 'Cost a year', 'Worth it at'], rows),
    h('p', { class: 'hint' }, `Assumes every non-taker gets ${money(dividend)} at every auction, so the bid rises as fewer members share the discount. "Worth it at" lists the returns from ${RATES[0]}% to ${RATES.at(-1)}% where taking beats waiting.`));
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
    const opts = later.value.trim() === '' ? {} : { futureDividend: Number(later.value) };
    const a = analyze(chit, t, b, opts);
    out.replaceChildren(verdictBox(a, t, b), cashFlowSection(chit, t, b, a), investSection(chit, t, a), otherAuctions(chit, a.assumedDividend));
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
