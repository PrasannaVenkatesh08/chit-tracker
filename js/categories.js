// Expense groups ("categories"). Pure data and rules, no DOM.
//
// Every category has a KIND, which is what the savings advice needs:
//   fixed  = rent, EMIs, insurance, school fees: can not be trimmed this month
//   need   = groceries, transport, bills, health: trimmed only a little
//   want   = eating out, shopping, entertainment, travel: where most room to save is
//   saving = investments: not "spent", it is money you kept
// You can add your own categories (db.customCategories) and pick a kind for each.

export const KINDS = [
  { id: 'fixed', label: 'Fixed', trim: 0 },
  { id: 'need', label: 'Need', trim: 0.08 },
  { id: 'want', label: 'Want', trim: 0.2 },
  { id: 'saving', label: 'Saving', trim: 0 },
];

export const DEFAULT_CATEGORIES = [
  { id: 'food', name: 'Food & dining', kind: 'want' },
  { id: 'groceries', name: 'Groceries', kind: 'need' },
  { id: 'transport', name: 'Transport & fuel', kind: 'need' },
  { id: 'bills', name: 'Bills & recharge', kind: 'need' },
  { id: 'rent', name: 'Rent & home', kind: 'fixed' },
  { id: 'emi', name: 'EMI & loans', kind: 'fixed' },
  { id: 'insurance', name: 'Insurance', kind: 'fixed' },
  { id: 'education', name: 'Education', kind: 'fixed' },
  { id: 'health', name: 'Health', kind: 'need' },
  { id: 'shopping', name: 'Shopping', kind: 'want' },
  { id: 'fun', name: 'Entertainment & subscriptions', kind: 'want' },
  { id: 'travel', name: 'Travel', kind: 'want' },
  { id: 'cash', name: 'Cash withdrawal', kind: 'need' },
  { id: 'invest', name: 'Investments & savings', kind: 'saving' },
  { id: 'other', name: 'Other', kind: 'want' },
];

export const DEFAULT_CATEGORY = 'other';

/** Words in a merchant name that point to a category. The first category with a matching word wins. */
const KEYWORDS = [
  ['invest', ['zerodha', 'groww', 'mutual fund', 'sip ', 'upstox', 'kuvera', 'coin by', 'nps', 'ppf', 'etmoney']],
  ['emi', ['emi', 'loan', 'bajaj fin', 'finserv', 'credit card payment', 'cred club', 'cred.club']],
  ['insurance', ['insurance', 'lic of', 'lic ', 'policybazaar', 'premium', 'star health', 'acko']],
  ['rent', ['rent', 'landlord', 'nobroker', 'housing society', 'maintenance']],
  ['education', ['school', 'college', 'tuition', 'udemy', 'coursera', 'byju', 'unacademy', 'university']],
  ['health', ['pharmacy', 'apollo', 'medplus', 'hospital', 'clinic', 'pharmeasy', '1mg', 'netmeds', 'diagnostic', 'lab', 'doctor', 'dental']],
  ['groceries', ['bigbasket', 'blinkit', 'zepto', 'dmart', 'grocer', 'supermarket', 'reliance fresh', 'instamart', 'more retail', 'milk', 'vegetable', 'kirana', 'provision']],
  ['food', ['swiggy', 'zomato', 'restaurant', 'cafe', 'domino', 'mcdonald', 'kfc', 'pizza', 'burger', 'starbucks', 'biryani', 'dining', 'eatsure', 'bakery', 'hotel ']],
  ['transport', ['uber', 'ola', 'rapido', 'fuel', 'petrol', 'diesel', 'indian oil', 'bharat petrol', 'hpcl', 'bpcl', 'metro', 'fastag', 'irctc', 'parking', 'redbus']],
  ['fun', ['netflix', 'hotstar', 'spotify', 'prime video', 'bookmyshow', 'youtube', 'sonyliv', 'zee5', 'gaming', 'cinema', 'pvr', 'inox', 'apple.com', 'google play']],
  ['travel', ['makemytrip', 'goibibo', 'oyo', 'indigo', 'air india', 'vistara', 'airlines', 'cleartrip', 'ixigo', 'resort', 'airbnb']],
  ['bills', ['electricity', 'bescom', 'tneb', 'airtel', 'jio', 'vodafone', 'vi ', 'broadband', 'bsnl', 'recharge', 'dth', 'tata sky', 'water bill', 'gas', 'postpaid', 'bill payment', 'billdesk', 'act fibernet']],
  ['shopping', ['amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho', 'decathlon', 'lifestyle', 'westside', 'croma', 'reliance digital', 'ikea', 'shoppers stop']],
  ['cash', ['atm', 'cash withdrawal', 'cash wdl']],
];

/** Lower-case letters and digits only, so "SWIGGY " and "Swiggy." are the same merchant. */
export const merchantKey = (merchant) => String(merchant ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** All categories: the built-in ones, then the ones you added. */
export const categoryList = (db) => [...DEFAULT_CATEGORIES, ...(db.customCategories ?? [])];

/** One category by id; an unknown id (for example a deleted one) falls back to Other. */
export const categoryOf = (db, id) => categoryList(db).find((c) => c.id === id) ?? DEFAULT_CATEGORIES.find((c) => c.id === DEFAULT_CATEGORY);

export const kindOf = (db, id) => categoryOf(db, id).kind;

/** The category for a merchant: what you chose for it before, else a keyword match, else Other. */
export function guessCategory(db, merchant) {
  const key = merchantKey(merchant);
  if (!key) return DEFAULT_CATEGORY;
  const learned = db.merchantCategory?.[key];
  if (learned && categoryList(db).some((c) => c.id === learned)) return learned;
  const padded = ` ${key} `;
  // a keyword matches at the start of a word ("rent" finds "Rental", not "Current"); a short one must be a whole word ("vi", "atm")
  const matches = (w) => { const word = w.trim(); return padded.includes(word.length <= 3 ? ` ${word} ` : ` ${word}`); };
  const hit = KEYWORDS.find(([, words]) => words.some(matches));
  return hit ? hit[0] : DEFAULT_CATEGORY;
}

/** Remembers the category you picked for a merchant, so the next message from it is sorted for you. */
export function learnCategory(db, merchant, categoryId) {
  const key = merchantKey(merchant);
  if (!key || key === 'unknown') return;
  (db.merchantCategory ??= {})[key] = categoryId;
}

/** A new custom category from a typed name and kind. Returns the category, or throws a message you can show. */
export function addCategory(db, name, kind) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new Error('Type a name for the category.');
  if (!KINDS.some((k) => k.id === kind)) throw new Error('Pick a kind for the category.');
  if (categoryList(db).some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new Error(`"${clean}" already exists.`);
  const category = { id: `c-${merchantKey(clean).replace(/ /g, '-')}-${Date.now().toString(36)}`, name: clean, kind };
  (db.customCategories ??= []).push(category);
  return category;
}
