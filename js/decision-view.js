import { h, money, pct, fmtDate, monthName, line, table } from './dom.js';
import { analyze, compareAuctions, burden, bidTrend, bidGuide, GUIDE_RATES, withOtherChits, burdenPeaks, RATES, DIVIDEND_SPREAD } from './decision.js';
import { burdenChart } from './charts.js';
import { summarize, bidOf, dueDate, requiredByMonth, trackFromOf } from './calc.js';
import { getTaxSlab, setTaxSlab, getTaxExtra, setTaxExtra, getInflation, setInflation } from './store.js';
import { effectiveTaxRate, taxBreakdown, LAKH } from './tax.js';

export const TAX_SLABS = [5, 10, 15, 20, 30];
const percentText = (fraction) => `${Number((fraction * 100).toFixed(2))}%`;

const dash = (n) => (n ? money(n) : '-');

const monthsText = (n) => `${n} month${n === 1 ? '' : 's'} (${(n / 12).toFixed(2)} year)`;

/** The break-even if later dividends are lower or higher than assumed. Nothing when every later dividend is already known. */
function rangeNote(a) {
  const [low, high] = [a.breakEvenLow, a.breakEvenHigh];
  if (low == null || high == null || high - low < 0.0005 || low > 10) return null;   // nothing to say if there is no spread, or both ends are off the chart (>1000%)
  return `If the dividends of later auctions turn out ${Math.round(DIVIDEND_SPREAD * 100)}% lower or higher than assumed, this moves between ${pct(low)} and ${pct(high)}.`;
}

/** The answer: TAKE, WAIT or DEPENDS, in two short lines and one very short summary. */
function verdictOf(a) {
  const winning = a.byRate.filter((r) => r.take).map((r) => r.rate);
  const [first, last] = [RATES[0], RATES.at(-1)];
  if (winning.length === RATES.length) {
    return {
      word: 'TAKE', short: 'taking wins at every return',
      lines: [`Taking now wins at every return from ${first}% to ${last}%.`, 'Take the money, invest it, and you end up with more than if you wait.'],
    };
  }
  if (winning.length) {
    return {
      word: 'DEPENDS', short: `taking wins above ${pct(a.breakEvenRate)}`,
      lines: [`Taking now wins only if your money earns more than ${pct(a.breakEvenRate)} a year.`, 'Below that, waiting is better.'],
    };
  }
  return {
    word: 'WAIT', short: `taking only pays above ${pct(a.breakEvenRate)}`,
    lines: [`Waiting wins at every return from ${first}% to ${last}%.`, `Taking early only pays if your money grows more than ${pct(a.breakEvenRate)} a year.`],
  };
}

function answer(a) {
  const v = verdictOf(a);
  return h('div', { class: `verdict ${v.word === 'WAIT' ? 'no' : 'yes'}` },
    h('strong', {}, v.word), h('span', {}, v.lines[0]), h('span', {}, v.lines[1]), h('small', {}, rangeNote(a)));
}

// Which accordions are open. The page redraws on every keystroke, so this is kept here instead of in the DOM.
const openSections = new Set();

/** A collapsible section: a title, a one-line summary, and the body. It stays open or closed while the numbers update. */
function accordion(id, title, note, ...body) {
  const onToggle = (e) => { if (e.target.open) openSections.add(id); else openSections.delete(id); };
  return h('details', { class: 'accordion', open: openSections.has(id), ontoggle: onToggle },
    h('summary', {}, h('span', { class: 'acc-title' }, title), h('small', { class: 'acc-note' }, note)),
    h('div', { class: 'acc-body' }, ...body));
}

/** Step 2: the two choices, before any interest. */
function twoChoices(chit, t, bid, a) {
  const N = chit.members;
  return h('div', {},
    h('h3', {}, 'Your two choices'),
    trackFromOf(chit) > 1 && h('p', { class: 'hint' }, `Earlier auctions are not tracked, so the totals below count from auction ${trackFromOf(chit)} on.`),
    h('div', { class: 'two' },
      h('div', { class: 'box' },
        h('h4', {}, `1. Wait till auction ${N}`),
        line('You pay in total', money(a.waitPaid)),
        line('How', `smaller payment from auction ${Math.max(2, trackFromOf(chit))} (dividend taken off)`),
        line(`Chit pays you at auction ${N}`, money(chit.value)),
        line('Savings you can invest', `${money(burden(a.rows, t).extraTotal)} (paying less than the taker)`),
        line('Profit', `${money(a.waitProfit)} + interest on savings`, 'total')),
      h('div', { class: 'box' },
        h('h4', {}, `2. Take now (auction ${t})`),
        line('You pay in total', money(a.takePaid)),
        line('How', `full installment from auction ${t}, no dividend`),
        line('You get today', money(bid)),
        line('You invest it for', monthsText(a.months)),
        line('How that adds up', `${a.auctionsLeft} auctions × ${a.gapMonths} month${a.gapMonths === 1 ? '' : 's'}`),
        line('Profit', `interest − ${money(a.takePaid - bid)}`, 'total'))));
}

/** Step 2b: what taking does to the amount you pay in each auction, and the total across all your chits. totals: withOtherChits(). */
function monthlyBurden(t, a, totals, hasOtherChits) {
  const b = burden(a.rows, t);
  const peaks = burdenPeaks(totals, t);
  const waitRange = b.waitMin === b.waitMax ? money(b.waitMin) : `${money(b.waitMin)} to ${money(b.waitMax)}`;
  const busiest = (p) => `${money(p.amount)} in ${monthName(p.month)}`;
  return accordion('burden', 'Monthly burden', `Take ${money(b.installment)} vs wait ${waitRange} a month`,
    h('h4', {}, 'This chit'),
    line(`Take at auction ${t}`, `${money(b.installment)} every auction from ${t}`, 'bad'),
    line('If you wait', `${waitRange} (dividend taken off)`, 'good'),
    line('Extra each auction', `${money(b.extraAvg)} on average, up to ${money(b.extraMax)}`),
    line('Extra in total', money(b.extraTotal)),
    h('h4', {}, 'All your chits together'),
    line('Busiest month if you take', busiest(peaks.take), 'bad'),
    line('Busiest month if you wait', busiest(peaks.wait), 'good'),
    !hasOtherChits && h('p', { class: 'hint' }, 'You have no other chits yet, so these totals are just this chit.'),
    burdenChart(totals, t));
}

/** Step 3: add interest at different returns and compare. One small card per return (no wide table). */
function rateCard(chit, bid, a, r) {
  const gap = Math.abs(r.takeProfit - r.waitProfit);
  const result = (label, amount, how) =>
    h('div', { class: 'rate-line' }, h('div', {}, h('span', {}, label), h('small', {}, how)), h('strong', {}, signed(amount)));
  const taxPart = a.tax > 0 ? ` − ${money(r.taxDue)} tax` : '';
  const waitTaxPart = a.tax > 0 ? ` − ${money(r.waitTaxDue)} tax` : '';
  return h('li', {},
    h('div', { class: 'rate-head' },
      h('span', {}, `If you earn ${r.rate}% a year`),
      h('span', { class: `badge ${r.take ? 'good' : 'bad'}` }, `${r.take ? 'Take' : 'Wait'} wins by ${money(gap)}`)),
    result('Take now', r.takeProfit, `${money(bid)} + ${money(r.interest)} interest − ${money(a.takePaid)} paid${taxPart}${inflationPart(a, r.takeInflation)}`),
    result('Wait', r.waitProfit, `${money(chit.value)} back + ${money(r.waitInterest)} savings − ${money(a.waitPaid)} paid${waitTaxPart}${inflationPart(a, r.waitInflation)}`));
}

const signed = (n) => (n < 0 ? `−${money(-n)}` : money(n));
// "− ₹X inflation" (or "+ ₹X" when inflation works in your favour). Empty when inflation is off.
const inflationPart = (a, amount) => (a.inflation > 0 ? ` ${amount < 0 ? '+' : '−'} ${money(Math.abs(amount))} inflation` : '');

const MODE_TITLE = { simple: 'Simple interest (SI)', compound: 'Compound interest (CI)' };

/** One accordion per interest type: its own verdict and one card per return. */
function interestSection(chit, bid, a) {
  const years = (a.months / 12).toFixed(2);
  const how = a.mode === 'simple'
    ? `Interest = ${money(bid)} × rate × ${years} years: the same amount every year.`
    : 'Interest is added every year, so later years earn interest on interest.';
  const after = [a.tax > 0 && `${percentText(a.tax)} tax on interest`, a.inflation > 0 && `${percentText(a.inflation)} inflation`].filter(Boolean);
  const v = verdictOf(a);
  return accordion(a.mode, MODE_TITLE[a.mode], `${v.word} · ${v.short}`,
    h('p', { class: 'hint' }, `${after.length ? `After ${after.join(' and ')}. ` : ''}Final profit if you invest the ${money(bid)} for ${a.months} months. ${how}`),
    answer(a),
    h('ul', { class: 'rates' }, a.byRate.map((r) => rateCard(chit, bid, a, r))));
}

const profitHint = (a) => h('p', { class: 'hint' },
  `Final profit = money you get back − money you pay in total. The same return is used for both choices: if you take the chit you invest the bid; if you wait, you invest the money you save by paying less each month than the taker, and the interest on it is shown as "savings".${a.tax > 0 ? ' Tax is taken off all interest, at your tax rate.' : ''}${a.inflation > 0 ? ' Inflation: every amount is counted in today\'s rupees, so money paid or received later counts for less.' : ''} The better choice is the one with the bigger profit.`);

/** Everything else, tucked away. */
function moreDetails(chit, t, bid, si, a) {
  const N = chit.members;
  const minBid = (m) => (m === null ? 'never' : m === 0 ? 'any bid' : money(m));
  const bidRows = RATES.map((rate, i) => [`${rate}%`, minBid(si.byRate[i].minBid), minBid(a.byRate[i].minBid)]);
  const payRows = a.rows.filter((r) => r.tracked).map((r) => [
    `Auction ${r.m}${r.m === t ? ' *' : ''}`, money(r.waitPay), dash(r.waitGet), money(r.takePay), dash(r.takeGet)]);
  const others = (mode) => compareAuctions(chit, a.projected, { tax: a.tax, inflation: a.inflation, mode });
  const otherSi = others('simple');
  const otherRows = others('compound').map((r, i) => [
    `Auction ${r.t}${r.recorded ? ' (real)' : ''}`, money(r.bid), pct(otherSi[i].needs), pct(r.needs)]);
  return h('details', { class: 'workings' },
    h('summary', {}, 'More details'),
    h('h3', {}, 'Lowest bid at which taking would win'),
    table(['If you can earn', 'Bid for SI', 'Bid for CI'], bidRows),
    h('h3', {}, 'What you pay in each auction'),
    table(['', 'Wait: pay', 'Wait: get', `Take at ${t}: pay`, `Take at ${t}: get`], payRows,
      ['Total', money(a.waitPaid), money(a.waitGot), money(a.takePaid), money(a.takeGot)], 'dense'),
    h('p', { class: 'hint' }, `A dividend is not received in hand: from auction 2 you just pay less than the full installment (up to auction ${N - 1}). Auctions without a recorded bid use about ${money(a.assumedDividend)} (${a.assumedSource}). After you take the chit you pay the full installment. * = the auction you take.`),
    h('h3', {}, 'Yearly numbers'),
    line('Waiting earns you', `${pct(a.waitReturn)} a year`, 'good'),
    a.inflation > 0 && line('After inflation', `${pct(a.waitRealReturn)} a year`, 'good'),
    line('Taking early needs, simple interest', `${pct(si.breakEvenRate)} a year`, 'bad'),
    line('Taking early needs, compound interest', `${pct(a.breakEvenRate)} a year`, 'bad'),
    h('h3', {}, 'What if you take at a different auction?'),
    table(['Auction', 'Likely bid', 'SI needs', 'CI needs'], otherRows),
    h('p', { class: 'hint' }, `Assumes every person who has not taken the chit gets about ${money(a.assumedDividend)} (${a.assumedSource}) at an auction without a recorded bid, so the likely bid goes up as fewer people share it. Real recorded bids replace this.`));
}

const VERDICTS = {
  worth: ['good', 'Likely worth taking: even the low end of the likely winning bid is above the lowest bid worth taking.'],
  not: ['bad', 'Likely not worth taking: the likely winning bid is below the lowest bid worth taking, even if you earn 12% a year.'],
  close: ['', 'A close call: the likely winning bid overlaps the lowest bid worth taking. Type the real bid below once you know it.'],
};

const CASES = { best: 'Best case', likely: 'Most likely', worst: 'Worst case' };
const CALL_TEXT = { worth: 'worth taking', close: 'close call', not: 'not worth it' };
const CALL_TONE = { worth: 'good', close: '', not: 'bad' };

/** The bid range for one auction, shown under the bid box before anything is typed. */
function bidGuideBox(chit, t, opts) {
  const g = bidGuide(chit, t, opts);
  const min = (m) => (m === null ? 'never' : m === 0 ? 'any bid' : money(m));
  const [fast, slow] = [Math.round(GUIDE_RATES.fast * 100), Math.round(GUIDE_RATES.slow * 100)];
  const worth = g.minFast === null && g.minSlow === null ? 'no bid is worth it'
    : g.minFast === g.minSlow ? min(g.minFast) : `${min(g.minFast)} at ${fast}%, ${min(g.minSlow)} at ${slow}%`;
  const e = g.expected;
  const source = !e ? '' : e.recorded ? 'This auction already has a recorded bid.'
    : `Worked out from the ${e.method === 'trend' ? 'bid trend' : 'average'} of ${e.sampleSize} recorded auction${e.sampleSize === 1 ? '' : 's'}. Best to worst is for taking the chit: the discount may be ${Math.round(DIVIDEND_SPREAD * 100)}% smaller (best, more cash) or bigger (worst).`;
  const [tone, verdict] = VERDICTS[g.verdict] ?? [];
  return h('div', { class: 'box bid-guide' },
    h('h4', {}, `Bid guide · Auction ${t}`),
    e?.recorded && line('Winning bid (recorded)', money(e.bid)),
    ...g.scenarios.map((s) => line(`${CASES[s.name]} · bid ${money(s.bid)}`, CALL_TEXT[s.call], CALL_TONE[s.call])),
    !e && h('p', { class: 'hint' }, 'Record the bids of a few auctions (3 or more gives a trend) to see the likely winning bid.'),
    line('Lowest bid worth taking', worth),
    h('p', { class: 'hint' }, `Worth taking = taking beats waiting, if the bid you receive can earn ${slow}% to ${fast}% a year. ${source}`),
    verdict && h('p', { class: `guide-verdict ${tone}`, role: 'status' }, verdict),
    h('p', { class: 'hint' }, 'The lowest bid wins an auction. To win you must bid at or below the winning bid; to be worth it, at or above the lowest bid worth taking.'));
}

/** The last section: the bids behind the dividends, how the discount is moving, and how the calculation used it. */
function bidTrendNote(chit, t, bid, a, opts) {
  const trend = bidTrend(chit, t, bid, opts);
  if (trend.seen.length < 2) return null;                                   // one bid is not a trend
  const [first, last] = [trend.seen[0], trend.seen.at(-1)];
  const direction = last.percent < first.percent ? 'shrinking' : last.percent > first.percent ? 'growing' : 'steady';
  const cells = (r, label) => [label, money(r.bid), money(r.discount), pct(r.percent), money(r.dividend)];
  const rows = [
    ...trend.seen.map((r) => cells(r, `Auction ${r.m}${r.origin === 'tested' ? ' * (tested)' : ''}`)),
    ...trend.ahead.map((r) => cells(r, `Auction ${r.m} (projected)`)),
  ];
  const used = {
    trend: 'This trend is used for the later auctions: the discount keeps changing by the same percentage each auction (the projected rows). Untick "Use the bid trend" under Change assumptions to use the plain average instead.',
    estimate: 'You typed your own dividend, so it is used for the later auctions instead of this trend.',
  }[a.method] ?? (opts.trend === false
    ? 'The bid trend is switched off, so the later auctions use the average dividend.'
    : 'A trend needs at least 3 auctions with a bid (this one included), so the later auctions use the average dividend for now.');
  return h('div', { class: 'bid-trend' },
    h('h3', {}, 'Bid trend'),
    h('p', { class: 'hint' }, `The discount went from ${pct(first.percent)} of the chit value at auction ${first.m} to ${pct(last.percent)} at auction ${last.m}: it is ${direction}.`),
    table(['Auction', 'Bid', 'Discount', 'Discount %', 'Dividend each'], rows, null, 'dense'),
    h('p', { class: 'hint' }, used));
}

const remembered = new Map(); // chit id -> { auction, bid, later }, so re-renders keep what you typed

/** The "Should I take it?" tab. Recomputes live as you type. */
export function decisionCard(chit, otherChits = []) {
  const s = summarize(chit);
  const N = chit.members;

  if (s.takenMonth != null) {
    return h('section', { class: 'panel' }, h('p', {}, s.takenMonth === N
      ? `You are the last member: you get the full ${money(chit.value)} in auction ${N}, with no discount.`
      : `You took this chit in auction ${s.takenMonth}. From then on you pay the full installment every time.`));
  }

  const first = Math.max(2, trackFromOf(chit));                          // earlier auctions are history nobody has
  const auctions = Array.from({ length: Math.max(0, N - first) }, (_, i) => i + first);
  if (!auctions.length) return h('section', { class: 'panel' }, h('p', {}, 'There is no auction left to decide on.'));
  const auction = h('select', {}, auctions.map((n) =>
    h('option', { value: n, selected: n === (s.auctionMonth ?? N - 1) }, `Auction ${n} · ${fmtDate(dueDate(chit, n))}`)));
  const bid = h('input', { type: 'number', min: 0, max: chit.value, step: 'any', inputmode: 'decimal', placeholder: `e.g. ${Math.round(chit.value * 0.9)}` });
  const later = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'average of the known ones' });
  const out = h('div', { 'aria-live': 'polite' });
  const guide = h('div', {});
  const taxOn = h('input', { type: 'checkbox', checked: getTaxSlab() != null });
  const slab = h('select', {}, TAX_SLABS.map((n) => h('option', { value: n, selected: n === (getTaxSlab() ?? 30) }, `${n}%`)));
  const extra = getTaxExtra();
  const income = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'e.g. 60', value: extra.income ? extra.income / LAKH : '' });
  const cess = h('input', { type: 'number', min: 0, max: 20, step: 'any', inputmode: 'decimal', value: extra.cess });
  const taxSteps = h('div', { class: 'tax-steps', 'aria-live': 'polite' });
  const taxBox = h('div', { hidden: !taxOn.checked },
    h('label', { class: 'field' }, 'Tax slab', slab),
    h('label', { class: 'field' }, 'Annual income (₹ lakh)', income),
    h('label', { class: 'field' }, 'Cess & education (%)', cess),
    taxSteps,
    h('details', { class: 'adv' },
      h('summary', {}, 'What are surcharge and cess?'),
      h('p', { class: 'hint' }, 'Slab: the income tax rate on your interest. Surcharge: extra tax, charged as a % of that tax, only when your yearly income is 50 lakh or more (10% from 50 lakh, 15% from 1 crore, 25% from 2 crore). Cess: the 4% Health & Education cess, charged on the tax plus the surcharge, for everyone. This tax is only on the interest your money earns, not on the chit money.')));
  const incomeRupees = () => (income.value === '' ? null : Number(income.value) * LAKH);
  const cessPercent = () => (cess.value === '' ? 0 : Number(cess.value));
  const taxParts = () => ({ slab: Number(slab.value), income: incomeRupees(), cess: cessPercent() });
  const taxFraction = () => (taxOn.checked ? effectiveTaxRate(taxParts()) : 0);
  /** The tax rate built up step by step, on 100 rupees of interest. */
  const showTaxRate = () => {
    const b = taxBreakdown(taxParts());
    const rupees = (n) => `₹${n.toFixed(2)}`;
    taxSteps.replaceChildren(
      h('p', { class: 'hint' }, 'On every ₹100 of interest you earn:'),
      line(`Income tax (${b.tax}% slab)`, rupees(b.tax)),
      line(b.surchargeRate ? `+ Surcharge (${Math.round(b.surchargeRate * 100)}% of that tax)` : '+ Surcharge (income is under 50 lakh)', rupees(b.surcharge)),
      line(`+ Cess (${b.cessRate}% of tax + surcharge)`, rupees(b.cess)),
      line(`= Total tax (${percentText(b.total / 100)})`, rupees(b.total), 'total'),
      h('p', { class: 'hint' }, `You keep ${rupees(100 - b.total)} of every ₹100.`));
  };
  const infl = getInflation();
  const inflOn = h('input', { type: 'checkbox', checked: infl.on });
  const inflRate = h('input', { type: 'number', min: 0, max: 50, step: 'any', inputmode: 'decimal', value: infl.rate });
  const inflBox = h('label', { class: 'field', hidden: !infl.on }, 'Inflation (% a year)', inflRate);
  const inflationFraction = () => (inflOn.checked && inflRate.value !== '' ? Math.max(0, Number(inflRate.value)) / 100 : 0);
  const saved = remembered.get(chit.id);
  if (saved) { auction.value = saved.auction; later.value = saved.later; }
  const trendOn = h('input', { type: 'checkbox', checked: saved?.trend ?? true });
  const othersByMonth = requiredByMonth(otherChits);

  const update = () => {
    const t = Number(auction.value);
    const b = Number(bid.value);
    remembered.set(chit.id, { auction: auction.value, bid: bid.value, later: later.value, trend: trendOn.checked });
    const opts = { tax: taxFraction(), inflation: inflationFraction(), trend: trendOn.checked, ...(later.value.trim() === '' ? {} : { futureDividend: Number(later.value) }) };
    guide.replaceChildren(bidGuideBox(chit, t, opts));                       // needs no typed bid
    if (bid.value === '' || b < 0 || b > chit.value) {
      out.replaceChildren(h('p', { class: 'hint' }, 'Type the lowest bid of this auction to see the answer.'));
      return;
    }
    const si = analyze(chit, t, b, { ...opts, mode: 'simple' });
    const ci = analyze(chit, t, b, { ...opts, mode: 'compound' });
    out.replaceChildren(
      twoChoices(chit, t, b, ci), interestSection(chit, b, si), interestSection(chit, b, ci), profitHint(ci),
      moreDetails(chit, t, b, si, ci), bidTrendNote(chit, t, b, ci, opts),
      monthlyBurden(t, ci, withOtherChits(chit, ci.rows, othersByMonth).filter((r) => r.tracked), otherChits.length > 0));
  };

  auction.addEventListener('change', () => { bid.value = bidOf(chit, Number(auction.value)) ?? ''; update(); });
  [bid, later].forEach((el) => el.addEventListener('input', update));
  trendOn.addEventListener('change', update);
  const saveTax = () => {
    taxBox.hidden = !taxOn.checked;
    setTaxSlab(taxOn.checked ? Number(slab.value) : null);
    setTaxExtra({ income: incomeRupees(), cess: cessPercent() });
    showTaxRate();
    update();
  };
  [taxOn, slab].forEach((el) => el.addEventListener('change', saveTax));
  [income, cess].forEach((el) => el.addEventListener('input', saveTax));
  const saveInflation = () => {
    inflBox.hidden = !inflOn.checked;
    setInflation({ on: inflOn.checked, rate: inflRate.value === '' ? 0 : Number(inflRate.value) });
    update();
  };
  inflOn.addEventListener('change', saveInflation);
  inflRate.addEventListener('input', saveInflation);
  showTaxRate();
  bid.value = saved?.bid ?? bidOf(chit, Number(auction.value)) ?? '';
  update();

  return h('section', { class: 'panel decide' },
    h('div', { class: 'inputs' },
      h('label', { class: 'field' }, 'Which auction?', auction),
      h('label', { class: 'field' }, 'Lowest bid in that auction (₹)', bid),
      guide,
      h('label', { class: 'field check' }, taxOn, 'Include income tax'),
      taxBox,
      h('label', { class: 'field check' }, inflOn, 'Include inflation'),
      inflBox,
      h('details', { class: 'adv' },
        h('summary', {}, 'Change assumptions'),
        h('label', { class: 'field' }, 'Dividend per person in other auctions (₹)', later),
        h('label', { class: 'field check' }, trendOn, 'Use the bid trend for later auctions'),
        h('p', { class: 'hint' }, 'Later auctions follow the trend of the bids so far (needs 3 auctions including this one); otherwise they use the average dividend. A number typed above beats both, and real recorded bids always win.'))),
    out);
}
