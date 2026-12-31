// Small SVG charts for the Expenses page. No chart library: the app stays tiny and works offline.
// Colours come from CSS classes (bar-paid, bar-topay, bar-received) so light and dark mode both work, and the
// numbers are always also in the tables on the page (a chart is a picture, the table is the exact answer).
import { h, money, monthName } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));   // the chart code nests lists inside lists
  return el;
}

const KINDS = [
  { key: 'paid', label: 'Paid', bar: 'bar-paid' },
  { key: 'toPay', label: 'Still to pay', bar: 'bar-topay' },
  { key: 'received', label: 'Received', bar: 'bar-received' },
];

const trim = (x) => String(Number(x.toFixed(1)));

/** Short rupee amounts for chart axes, Indian style: 15K, 1.5L (lakh), 2Cr (crore). */
export function compact(n) {
  if (n >= 1e7) return `${trim(n / 1e7)}Cr`;
  if (n >= 1e5) return `${trim(n / 1e5)}L`;
  if (n >= 1e3) return `${trim(n / 1e3)}K`;
  return String(Math.round(n));
}

/** A tidy axis for values up to `max`: { step, top } with about four steps (1, 2, 2.5, 5 x 10^n). */
export function niceScale(max) {
  if (!(max > 0)) return { step: 1, top: 1 };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  return { step, top: Math.ceil(max / step - 1e-9) * step };
}

// How much width the page leaves for a chart: nearly all of a phone, less on a desktop (the side menu takes some).
const roomForChart = () => Math.max(300, Math.min(760, window.innerWidth - (window.innerWidth >= 900 ? 340 : 48)));

const monthShort = (key) => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

const legend = () => h('ul', { class: 'legend' }, KINDS.map((k) => h('li', {}, h('span', { class: `swatch ${k.bar}` }), k.label)));

const frame = (label, drawing, wide) => h('figure', { class: 'chart' },
  h('div', { class: wide ? 'chart-scroll' : null }, drawing),
  legend(),
  h('figcaption', { class: 'hint' }, label));

/** Paid, still-to-pay and received bars for every month. months: [{ key: '2026-03', paid, toPay, received }] */
export function monthChart(months) {
  const height = 230;
  const [left, right, top, bottom] = [50, 8, 12, 32];
  const scale = niceScale(Math.max(0, ...months.flatMap((m) => KINDS.map((k) => m[k.key]))));
  const y = (v) => top + (height - top - bottom) * (1 - v / scale.top);
  const group = Math.max(56, (roomForChart() - left - right) / months.length);
  const width = left + right + group * months.length;
  const barW = Math.min(18, (group - 12) / 3);
  const ticks = [];
  for (let v = 0; v <= scale.top + 1e-9; v += scale.step) ticks.push(v);

  const drawing = svg('svg', {
    class: 'chart-svg', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img',
    'aria-label': 'Bar chart of what you paid, still have to pay and received in each month. The same numbers are in the table below.',
  },
  ticks.map((v) => [
    svg('line', { class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v) }),
    svg('text', { class: 'axis', x: left - 6, y: y(v) + 4, 'text-anchor': 'end' }, `₹${compact(v)}`),
  ]),
  months.map((m, i) => {
    const x0 = left + i * group + (group - (barW * 3 + 4)) / 2;
    return [
      KINDS.map((k, j) => m[k.key] > 0 && svg('rect', {
        class: k.bar, x: x0 + j * (barW + 2), y: y(m[k.key]), width: barW, height: y(0) - y(m[k.key]), rx: 2,
      }, svg('title', {}, `${monthName(m.key)} · ${k.label}: ${money(m[k.key])}`))),
      svg('text', { class: 'axis', x: left + i * group + group / 2, y: height - 12, 'text-anchor': 'middle' }, monthShort(m.key)),
    ];
  }));
  return frame('Scroll sideways to see every month.', drawing, true);
}

/** One row per chit: paid + still to pay as one bar, received as a thin bar under it. items: [{ name, paid, toPay, received }] */
export function chitChart(items) {
  const width = roomForChart();
  const [side, row] = [8, 46];
  const height = items.length * row + 8;
  const max = Math.max(1, ...items.flatMap((c) => [c.paid + c.toPay, c.received]));
  const len = (v) => ((width - 2 * side) * v) / max;
  const short = (s) => (s.length > 22 ? `${s.slice(0, 21)}…` : s);

  const drawing = svg('svg', {
    class: 'chart-svg', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img',
    'aria-label': 'Bar chart of what each chit needs from you and what it paid back. The same numbers are in the table below.',
  },
  items.map((c, i) => {
    const y0 = 4 + i * row;
    return [
      svg('text', { class: 'chart-label', x: side, y: y0 + 13 }, short(c.name)),
      svg('text', { class: 'axis', x: width - side, y: y0 + 13, 'text-anchor': 'end' }, money(c.paid + c.toPay)),
      c.paid > 0 && svg('rect', { class: 'bar-paid', x: side, y: y0 + 20, width: len(c.paid), height: 10, rx: 2 }, svg('title', {}, `${c.name} · Paid: ${money(c.paid)}`)),
      c.toPay > 0 && svg('rect', { class: 'bar-topay', x: side + len(c.paid), y: y0 + 20, width: len(c.toPay), height: 10, rx: 2 }, svg('title', {}, `${c.name} · Still to pay: ${money(c.toPay)}`)),
      c.received > 0 && svg('rect', { class: 'bar-received', x: side, y: y0 + 32, width: len(c.received), height: 7, rx: 2 }, svg('title', {}, `${c.name} · Received: ${money(c.received)}`)),
    ];
  }));
  return frame('The amount on the right is paid + still to pay.', drawing, false);
}
