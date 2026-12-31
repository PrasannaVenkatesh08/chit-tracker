// "How can I save, and where is there room?" Pure rules on your own numbers, no DOM, no guessing about the future.
//
// For one month it works out:
//   room       the categories where money can realistically be freed, each with an amount per month:
//                - trim: want-categories can usually lose ~20%, need-categories ~8%, fixed ones (rent, EMI, insurance) 0
//                - above your usual: this month is 25%+ above your own average of the last 3 months
//                - over target: you went past the monthly target you set for that group
//              the amount is the bigger of the two (they describe the same money, so they are not added together)
//   potential  all the room added up
//   rate       share of income you kept (income - spent) / income, when you gave an income; target 20%
//   split      needs / wants / saving as a share of income (the 50 / 30 / 20 rule of thumb)
//   small      categories full of small payments (6+ under Rs 300): they hide in plain sight
//   recurring  the same merchant charging about the same amount in 2+ of the last 4 months (subscriptions)
//   chitLoad   how much of your income the chits take this month, flagged above 35%
import { KINDS } from './categories.js';
import { monthSummary, monthsBefore, targetOf } from './spending.js';

export const TARGETS = { saving: 0.2, needs: 0.5, wants: 0.3, chitLimit: 0.35 };
const MIN_ROOM = 200;           // a tip worth less than this a month is just noise
const ABOVE_USUAL = 0.25;
const SMALL = { count: 6, amount: 300 };
const TRIM = Object.fromEntries(KINDS.map((k) => [k.id, k.trim]));

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Where there is room in this month, biggest first. */
function roomIn(db, cur, past) {
  const rows = [];
  for (const row of cur.categories) {
    const { kind, id } = row.category;
    if (kind === 'saving') continue;
    const trim = row.total * TRIM[kind];
    const before = past.map((m) => m.categories.find((c) => c.category.id === id)?.total ?? 0);
    const usual = before.length ? mean(before) : null;
    const above = usual != null && usual > 0 && row.total > usual * (1 + ABOVE_USUAL) ? row.total - usual : 0;
    const target = targetOf(db, id);
    const over = target > 0 && row.total > target ? row.total - target : 0;
    const potential = Math.max(trim, above, over);
    const why = over === potential && over > 0 ? 'over-target' : above === potential && above > 0 ? 'above-usual' : 'trim';
    if (potential >= MIN_ROOM) rows.push({ category: row.category, total: row.total, usual, above, over, target, trim, potential, why, trimPercent: TRIM[kind] });
  }
  return rows.sort((a, b) => b.potential - a.potential);
}

/** Categories where lots of small payments add up. */
const smallSpends = (cur) => cur.categories
  .filter((r) => r.category.kind !== 'fixed' && r.category.kind !== 'saving')
  .map((r) => ({ category: r.category, small: r.items.filter((e) => e.amount < SMALL.amount) }))
  .filter((r) => r.small.length >= SMALL.count)
  .map((r) => ({ category: r.category, count: r.small.length, total: r.small.reduce((s, e) => s + e.amount, 0) }))
  .sort((a, b) => b.total - a.total);

/** The same merchant, about the same amount, in 2+ different months (subscriptions, memberships). Fixed bills are left out. */
function recurringCharges(months) {
  const by = new Map();
  for (const m of months) {
    for (const e of m.items) {
      if (!e.merchant || /^unknown$/i.test(e.merchant)) continue;
      const kind = m.categories.find((c) => c.category.id === e.category)?.category.kind;
      if (kind === 'fixed' || kind === 'saving') continue;
      const key = e.merchant.toLowerCase();
      const entry = by.get(key) ?? { merchant: e.merchant, hits: [] };
      entry.hits.push({ month: m.key, amount: e.amount });
      by.set(key, entry);
    }
  }
  const out = [];
  for (const { merchant, hits } of by.values()) {
    const amount = median(hits.map((h) => h.amount));
    const alike = hits.filter((h) => Math.abs(h.amount - amount) <= amount * 0.1);
    const monthsSeen = new Set(alike.map((h) => h.month)).size;
    if (monthsSeen >= 2) out.push({ merchant, amount, months: monthsSeen });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 6);
}

export function savingsAdvice(db, key, today) {
  const cur = monthSummary(db, key, today);
  const past = monthsBefore(db, key, 3).filter((m) => m.count > 0);
  const income = db.income > 0 ? Number(db.income) : null;
  const room = roomIn(db, cur, past);
  const split = income ? {
    needs: (cur.byKind.fixed + cur.byKind.need) / income,
    wants: cur.byKind.want / income,
    saving: Math.max(0, income - cur.spent) / income,
  } : null;
  const rate = income ? (income - cur.spent) / income : null;
  const planned = cur.chit.paid + cur.chit.toPay;
  return {
    month: cur, income, hasData: cur.count > 0, usedMonths: past.length,
    room, potential: room.reduce((s, r) => s + r.potential, 0),
    rate, gap: income ? Math.max(0, income * TARGETS.saving - (income - cur.spent)) : null, split,
    small: smallSpends(cur), recurring: recurringCharges([...past, cur]),
    chitLoad: income && planned > 0 ? { planned, share: planned / income, high: planned / income > TARGETS.chitLimit } : null,
  };
}
