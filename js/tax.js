// Income tax rate on the interest your invested bid earns: slab, plus surcharge on high incomes, plus cess.
// Pure maths, no DOM, no storage.
export const LAKH = 100000;
export const DEFAULT_CESS = 4; // Health & Education Cess, percent of the tax

// Surcharge on the tax once yearly income reaches the limit. Capped at 25% (the new-regime maximum).
const SURCHARGE = [[200 * LAKH, 0.25], [100 * LAKH, 0.15], [50 * LAKH, 0.10]];

/** Surcharge fraction for a yearly income in rupees (0.1 = 10%). 50 lakh or more starts it. */
export const surchargeRate = (income) => SURCHARGE.find(([from]) => (income ?? 0) >= from)?.[1] ?? 0;

/**
 * Tax fraction to apply on interest (0.3432 = 34.32%).
 * slab: percent (30), income: yearly rupees or null, cess: percent of the tax.
 */
export function effectiveTaxRate({ slab, income = null, cess = DEFAULT_CESS }) {
  const rate = (slab / 100) * (1 + surchargeRate(income)) * (1 + Math.max(0, cess) / 100);
  return Math.min(0.99, rate);
}
