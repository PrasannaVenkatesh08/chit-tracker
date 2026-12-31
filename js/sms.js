// Reads bank / card SMS text and finds the money that LEFT your account. Pure functions, no DOM.
//
// iOS never lets an app read your messages, so the text arrives by paste (or from a Shortcut that copies it).
// Messages differ from bank to bank, so this is a set of small, forgiving rules:
//   debit  = a message that says debited / spent / paid / sent / withdrawn and has an amount
//   not    = credits, refunds, OTPs, "will be debited", failed or declined payments
// Everything it finds is only a SUGGESTION; nothing is saved until you add it.
import { merchantKey } from './categories.js';

const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;
const DEBIT_WORDS = /\b(debited|debit of|spent|withdrawn|withdrawal|purchase|paid|sent|payment of|charged)\b/i;
const NOT_A_PAYMENT = /\b(otp|will be debited|to be debited|is due|due on|failed|declined|unsuccessful|reversed|request|mandate|not been)\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const two = (n) => String(n).padStart(2, '0');

/** Real calendar date as YYYY-MM-DD, or null (so "31-02-26" is rejected). */
function isoOf(y, m, d) {
  const year = y < 100 ? 2000 + y : y;
  const date = new Date(Date.UTC(year, m - 1, d));
  return date.getUTCFullYear() === year && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${year}-${two(m)}-${two(d)}` : null;
}

/** The transaction date in the text (2026-12-12, 12-12-26, 12/12/2026, 12-Dec-26, 12Dec26, 12 Dec 2026), else `fallback`. */
export function parseDate(text, fallback) {
  let m = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (m) return isoOf(+m[1], +m[2], +m[3]) ?? fallback;
  m = text.match(/\b(\d{1,2})[-\s]?([a-z]{3})[a-z]*[-\s,.]*(\d{2,4})\b/i);
  if (m && MONTHS.includes(m[2].toLowerCase())) return isoOf(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]) ?? fallback;
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) return isoOf(+m[3], +m[2], +m[1]) ?? fallback;
  return fallback;
}

/** The amount that was paid: the first rupee figure that is not a balance or a limit. */
export function parseAmount(text) {
  for (const m of text.matchAll(AMOUNT)) {
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (/(avl|avail|bal|limit|outstanding)[^.]{0,18}$/i.test(before)) continue;
    const value = Number(m[1].replace(/,/g, ''));
    if (value > 0) return value;
  }
  return null;
}

const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** "swiggy@icici" -> "Swiggy"; a phone-number UPI id stays recognisable. */
function nameFromVpa(vpa) {
  const local = vpa.split('@')[0];
  if (/^\d{8,}$/.test(local)) return `UPI ${local}`;
  return titleCase(local.replace(/[._-]+/g, ' ').replace(/\d{3,}/g, '').trim()) || 'UPI payment';
}

// where a name stops: the next keyword, a bracket, a comma or semicolon, or a full stop that ends the sentence
const STOP = String.raw`(?=\s+(?:on|using|via|ref|refno|upi|avl|available|limit|if|not|call|dial|from|for)\b|[,;(]|\.\s|\.$|$)`;
const NAME = String.raw`([A-Za-z0-9&'.\- ]{2,40}?)`;

/** Who was paid. Tries the usual bank phrasings in order of how specific they are. */
export function parseMerchant(text) {
  const vpa = text.match(/\bVPA\s+([\w.\-]+@[\w]+)/i);
  if (vpa) return nameFromVpa(vpa[1]);
  const patterns = [
    new RegExp(String.raw`\b(?:at|@)\s+${NAME}${STOP}`, 'i'),                 // card spends: "at SWIGGY"
    new RegExp(String.raw`\b(?:trf to|transfer to|paid to|sent to|to)\s+${NAME}${STOP}`, 'i'),
    new RegExp(String.raw`;\s*${NAME}\s+credited`, 'i'),                       // "debited ...; SWIGGY credited"
    /\binfo[:\-]\s*([^\n.]{2,40})/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    const name = m?.[1]?.trim().replace(/^(?:a\/c|account|your|the)\b\s*/i, '');
    if (name && !/^\d+$/.test(name)) return /@/.test(name) ? nameFromVpa(name) : (name === name.toUpperCase() ? titleCase(name) : name);
  }
  return /\batm\b|cash withdrawal/i.test(text) ? 'ATM withdrawal' : 'Unknown';
}

const parseAccount = (text) => text.match(/(?:a\/c|acct?|account|card)\s*(?:no\.?|ending|number)?\s*(?:x+|\*+|#)?\s*(\d{3,4})\b/i)?.[1] ?? null;
const parseRef = (text) => text.match(/(?:ref(?:erence)?(?:\s*no\.?)?|rrn|utr|txn\s*id)[\s:.\-]*(\d{6,})/i)?.[1] ?? null;

/** Is this one message money going out? */
export const isDebit = (text) => DEBIT_WORDS.test(text) && !NOT_A_PAYMENT.test(text) && parseAmount(text) != null
  && !(/\b(credited|received|deposited|refund|cashback)\b/i.test(text) && !/\b(debited|spent|withdrawn|sent|paid)\b/i.test(text));

/** One message -> { key, date, amount, merchant, account, raw }, or null when it is not a debit. */
export function parseMessage(text, today) {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (!isDebit(raw)) return null;
  const amount = parseAmount(raw);
  const date = parseDate(raw, today);
  const merchant = parseMerchant(raw);
  const ref = parseRef(raw);
  return { key: ref ? `ref:${ref}` : `${date}|${amount}|${merchantKey(merchant)}`, date, amount, merchant, account: parseAccount(raw), raw };
}

/** A pasted blob -> separate messages: split on blank lines; lines stuck together are split when each is a payment message on its own. */
export function splitMessages(text) {
  const out = [];
  for (const block of String(text ?? '').split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const alone = (l) => DEBIT_WORDS.test(l) && parseAmount(l) != null;
    if (lines.length > 1 && lines.every(alone)) out.push(...lines);
    else out.push(lines.join(' '));
  }
  return out;
}

/** The whole pipeline: { found: [debits], ignored: how many messages were not debits, repeated: how many appear twice in the text }. */
export function parseMessages(text, today) {
  const seen = new Set();
  const found = [];
  let ignored = 0;
  let repeated = 0;
  for (const message of splitMessages(text)) {
    const parsed = parseMessage(message, today);
    if (!parsed) ignored += 1;
    else if (seen.has(parsed.key)) repeated += 1;
    else { seen.add(parsed.key); found.push(parsed); }
  }
  return { found, ignored, repeated };
}
