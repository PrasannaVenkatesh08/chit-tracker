// Small SVG charts for the Chit Payments and Expenses pages. No chart library: the app stays tiny and works offline.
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

const legend = (series) => h('ul', { class: 'legend' }, series.map((s) => h('li', {}, h('span', { class: `swatch ${s.bar}` }), s.label)));

const frame = (label, drawing, series, wide) => h('figure', { class: 'chart' },
  h('div', { class: wide ? 'chart-scroll' : null }, drawing),
  legend(series),
  h('figcaption', { class: 'hint' }, label));

/**
 * Bars side by side for every group, on a rupee axis that starts at 0. A chart wider than the screen scrolls sideways.
 * groups: [{ label (x axis), name (tooltip), values: { [series.key]: rupees } }]; series: [{ key, label, bar (css class) }].
 */
function groupedBars({ groups, series, ariaLabel, caption, minGroup = 56 }) {
  const height = 230;
  const [left, right, top, bottom] = [50, 8, 12, 32];
  const scale = niceScale(Math.max(0, ...groups.flatMap((g) => series.map((s) => g.values[s.key]))));
  const y = (v) => top + (height - top - bottom) * (1 - v / scale.top);
  const group = Math.max(minGroup, (roomForChart() - left - right) / groups.length);
  const width = left + right + group * groups.length;
  const barW = Math.min(18, (group - 12) / series.length);
  const ticks = [];
  for (let v = 0; v <= scale.top + 1e-9; v += scale.step) ticks.push(v);

  const drawing = svg('svg', {
    class: 'chart-svg', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': ariaLabel,
  },
  ticks.map((v) => [
    svg('line', { class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v) }),
    svg('text', { class: 'axis', x: left - 6, y: y(v) + 4, 'text-anchor': 'end' }, `₹${compact(v)}`),
  ]),
  groups.map((g, i) => {
    const x0 = left + i * group + (group - (barW * series.length + 2 * (series.length - 1))) / 2;
    return [
      series.map((s, j) => g.values[s.key] > 0 && svg('rect', {
        class: s.bar, x: x0 + j * (barW + 2), y: y(g.values[s.key]), width: barW, height: y(0) - y(g.values[s.key]), rx: 2,
      }, svg('title', {}, `${g.name} · ${s.label}: ${money(g.values[s.key])}`))),
      svg('text', { class: 'axis', x: left + i * group + group / 2, y: height - 12, 'text-anchor': 'middle' }, g.label),
    ];
  }));
  return frame(caption, drawing, series, true);
}

/** Paid, still-to-pay and received bars for every month. months: [{ key: '2026-03', paid, toPay, received }] */
export function monthChart(months) {
  return groupedBars({
    groups: months.map((m) => ({ label: monthShort(m.key), name: monthName(m.key), values: m })),
    series: KINDS,
    ariaLabel: 'Bar chart of what you paid, still have to pay and received in each month. The same numbers are in the table below.',
    caption: 'Scroll sideways to see every month.',
  });
}

/**
 * What you pay in total, across all your chits, in the month of each auction of this chit: waiting versus taking this chit at
 * auction t. rows: decision.withOtherChits(schedule rows, ...).
 */
export function burdenChart(rows, t) {
  return groupedBars({
    groups: rows.map((r) => ({ label: `${r.m}${r.m === t ? '*' : ''}`, name: `Auction ${r.m} · ${monthName(r.month)}`, values: { wait: r.waitTotal, take: r.takeTotal } })),
    series: [{ key: 'wait', label: 'If you wait', bar: 'bar-wait' }, { key: 'take', label: `If you take at ${t}`, bar: 'bar-take' }],
    ariaLabel: `Bar chart of the total you pay across all your chits in the month of each auction, if you wait and if you take this chit at auction ${t}.`,
    caption: 'Each bar is the total you pay that month across all your chits. Auction number of this chit along the bottom, * = the auction you take. Scroll sideways to see them all.',
    minGroup: 40,
  });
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
  return frame('The amount on the right is paid + still to pay.', drawing, KINDS, false);
}
