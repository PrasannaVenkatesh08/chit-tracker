// Income tax rate on the interest your invested bid earns: slab, plus surcharge on high incomes, plus cess.
// Pure maths, no DOM, no storage.
export const LAKH = 100000;
export const DEFAULT_CESS = 4; // Health & Education Cess, percent of the tax

// Surcharge on the tax once yearly income reaches the limit. Capped at 25% (the new-regime maximum).
const SURCHARGE = [[200 * LAKH, 0.25], [100 * LAKH, 0.15], [50 * LAKH, 0.10]];

/** Surcharge fraction for a yearly income in rupees (0.1 = 10%). 50 lakh or more starts it. */
export const surchargeRate = (income) => SURCHARGE.find(([from]) => (income ?? 0) >= from)?.[1] ?? 0;

/**
 * The tax on 100 rupees of interest, step by step (so the screen can show how the rate is built):
 * { tax (slab), surchargeRate, surcharge, cessRate, cess, total }. Surcharge is a % OF THE TAX; cess is a % of tax + surcharge.
 * slab: percent (30), income: yearly rupees or null, cess: percent.
 */
export function taxBreakdown({ slab, income = null, cess = DEFAULT_CESS }) {
  const rate = surchargeRate(income);
  const surcharge = slab * rate;
  const cessRate = Math.max(0, cess);
  const cessAmount = ((slab + surcharge) * cessRate) / 100;
  return { tax: slab, surchargeRate: rate, surcharge, cessRate, cess: cessAmount, total: slab + surcharge + cessAmount };
}

/** Tax fraction to apply on interest (0.3432 = 34.32%). */
export const effectiveTaxRate = (parts) => Math.min(0.99, taxBreakdown(parts).total / 100);
