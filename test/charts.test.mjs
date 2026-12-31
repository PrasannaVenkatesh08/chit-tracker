import test from 'node:test';
import assert from 'node:assert/strict';
import { compact, niceScale, monthChart, chitChart, burdenChart } from '../js/charts.js';
import { schedule, withOtherChits } from '../js/decision.js';

// A tiny stand-in for the browser's DOM, just enough to build a chart and look inside it.
class Fake {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.className = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener() {}
  append(...nodes) { this.children.push(...nodes); }
  find(pred, out = []) {
    if (pred(this)) out.push(this);
    this.children.forEach((c) => c instanceof Fake && c.find(pred, out));
    return out;
  }
  get text() { return this.children.map((c) => (c instanceof Fake ? c.text : String(c))).join(''); }
}
globalThis.document = { createElement: (tag) => new Fake(tag), createElementNS: (ns, tag) => new Fake(tag) };
globalThis.window = { innerWidth: 390 };
const bars = (chart, cls) => chart.find((e) => e.tag === 'rect' && e.attrs.class === cls);
const labels = (chart) => chart.find((e) => e.tag === 'text').map((e) => e.text);

test('compact: Indian style short amounts', () => {
  assert.equal(compact(0), '0');
  assert.equal(compact(999), '999');
  assert.equal(compact(1000), '1K');
  assert.equal(compact(15000), '15K');
  assert.equal(compact(100000), '1L');
  assert.equal(compact(150000), '1.5L');
  assert.equal(compact(2500000), '25L');
  assert.equal(compact(10000000), '1Cr');
  assert.equal(compact(25000000), '2.5Cr');
});

test('niceScale: round steps, the top covers the biggest value', () => {
  assert.deepEqual(niceScale(400000), { step: 100000, top: 400000 });
  assert.deepEqual(niceScale(70000), { step: 20000, top: 80000 });
  assert.deepEqual(niceScale(540000), { step: 200000, top: 600000 });
  assert.deepEqual(niceScale(0), { step: 1, top: 1 });
  for (const max of [1, 37, 999, 12345, 98765, 5400000, 123456789]) {
    const { step, top } = niceScale(max);
    assert.ok(top >= max, `${top} covers ${max}`);
    assert.ok(top / step <= 5 + 1e-9, 'at most five steps');
  }
});

const months = [
  { key: '2026-03', paid: 50000, toPay: 0, received: 0 },
  { key: '2026-04', paid: 50000, toPay: 0, received: 400000 },
  { key: '2026-05', paid: 0, toPay: 70000, received: 0 },
];

test('monthChart draws a bar for every non-zero amount, with labels and tooltips', () => {
  const chart = monthChart(months);
  assert.equal(bars(chart, 'bar-paid').length, 2);
  assert.equal(bars(chart, 'bar-topay').length, 1);
  assert.equal(bars(chart, 'bar-received').length, 1);
  const names = labels(chart);
  for (const expected of ['₹0', '₹1L', '₹4L', 'Mar 26', 'Apr 26', 'May 26']) assert.ok(names.includes(expected), `${expected} in ${names}`);
  const tips = chart.find((e) => e.tag === 'title').map((e) => e.text);
  assert.ok(tips.includes('April 2026 · Received: ₹4,00,000'));
  assert.equal(chart.find((e) => e.tag === 'svg')[0].attrs.role, 'img');
});

test('monthChart: the tallest bar reaches the top of the plot and no bar has a negative size', () => {
  const rects = monthChart(months).find((e) => e.tag === 'rect');
  assert.ok(rects.every((r) => Number(r.attrs.height) > 0 && Number(r.attrs.y) >= 0));
  const tallest = bars(monthChart(months), 'bar-received')[0];
  assert.equal(Number(tallest.attrs.y), 12);                                       // top margin: the 4L tick is the top
});

test('chitChart: one row per chit with its name and total, and the right bars', () => {
  const chart = chitChart([
    { name: 'Alpha', paid: 200000, toPay: 300000, received: 400000 },
    { name: 'Beta', paid: 0, toPay: 40000, received: 0 },
  ]);
  const names = labels(chart);
  for (const expected of ['Alpha', 'Beta', '₹5,00,000', '₹40,000']) assert.ok(names.includes(expected), `${expected} in ${names}`);
  assert.equal(bars(chart, 'bar-paid').length, 1);
  assert.equal(bars(chart, 'bar-topay').length, 2);
  assert.equal(bars(chart, 'bar-received').length, 1);
});

test('burdenChart: two bars per auction (wait and take), the take auction is starred, tooltips carry the amounts', () => {
  const c = { value: 200000, members: 10, startDate: '2025-01-05', entries: {} };
  const chart = burdenChart(withOtherChits(c, schedule(c, 3, 170000).rows, new Map()), 3);   // dividend (2L - 1.7L) / 7
  assert.equal(bars(chart, 'bar-wait').length, 10);
  assert.equal(bars(chart, 'bar-take').length, 10);
  const names = labels(chart);
  assert.ok(names.includes('3*'), `3* in ${names}`);
  assert.ok(!names.includes('4*'));
  for (const n of ['1', '2', '10', '₹0']) assert.ok(names.includes(n), `${n} in ${names}`);
  const tips = chart.find((e) => e.tag === 'title').map((e) => e.text);
  assert.ok(tips.includes('Auction 5 · May 2025 · If you take at 3: ₹20,000'));
  assert.ok(tips.some((x) => x.startsWith('Auction 5 · May 2025 · If you wait: ₹15,')));          // 20,000 - 4,285.71 = 15,714
  const legendText = chart.find((e) => e.tag === 'li').map((e) => e.text);
  assert.deepEqual(legendText, ['If you wait', 'If you take at 3']);
});

test('burdenChart: before the take auction both paths pay the same amount, so each pair of bars is equal', () => {
  const c = { value: 200000, members: 10, startDate: '2025-01-05', entries: {} };
  const chart = burdenChart(withOtherChits(c, schedule(c, 4, 170000).rows, new Map()), 4);
  const wait = bars(chart, 'bar-wait');
  const take = bars(chart, 'bar-take');
  for (let i = 0; i < 3; i++) assert.equal(wait[i].attrs.height, take[i].attrs.height);   // auctions 1..3
  assert.ok(Number(take[4].attrs.height) > Number(wait[4].attrs.height));                // later: taking costs more
});

test('burdenChart: other chits in the same month lift both bars (the total across all chits)', () => {
  const c = { value: 200000, members: 10, startDate: '2025-01-05', entries: {} };
  const others = new Map([['2025-05', 30000]]);                                 // auction 5 falls in May 2025
  const rows = withOtherChits(c, schedule(c, 3, 170000).rows, others);
  const chart = burdenChart(rows, 3);
  const tips = chart.find((e) => e.tag === 'title').map((e) => e.text);
  assert.ok(tips.includes('Auction 5 · May 2025 · If you take at 3: ₹50,000'));   // 20,000 this chit + 30,000 others
  assert.ok(tips.some((x) => x.startsWith('Auction 5 · May 2025 · If you wait: ₹45,')));
  assert.ok(tips.includes('Auction 4 · April 2025 · If you take at 3: ₹20,000'));   // other months untouched
});
