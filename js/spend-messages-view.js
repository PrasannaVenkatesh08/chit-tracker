// Messages tab: paste your bank SMS, see the debits it found as suggestions, add or skip each one.
// iOS never lets an app read your messages, so the text comes from you (paste) or from a Shortcut that copies it.
import { h, money, fmtDate, toast } from './dom.js';
import { todayISO } from './calc.js';
import { parseMessages } from './sms.js';
import { categoryList } from './categories.js';
import { addToInbox, inboxOf, acceptSuggestion, skipSuggestion } from './spending.js';
import { askExpense } from './spend-forms.js';

const HELP_STEPS = [
  'Open the Shortcuts app and tap + to make a new shortcut. Name it "Copy bank messages".',
  'Add the action "Find Messages". Set the filter to: Message contains "debited". Sort by Date, newest first, and limit it to about 30.',
  'Add "Get Details of Messages" and choose Content (the text of each message).',
  'Add "Combine Text" with the separator "New Lines", or choose Custom and type two new lines so each message is on its own.',
  'Add "Copy to Clipboard".',
  'Tap the shortcut (or add it to your Home Screen). Then open this tab and tap "Paste from clipboard".',
];

const summaryOf = ({ found, ignored, repeated }, { added, known }) => {
  const parts = [`${added} new`];
  if (known) parts.push(`${known} already added or skipped`);
  if (repeated) parts.push(`${repeated} repeated in the text`);
  if (ignored) parts.push(`${ignored} not a debit`);
  return `Found ${found.length} debit${found.length === 1 ? '' : 's'}: ${parts.join(', ')}.`;
};

function suggestionCard(db, s, ctx) {
  const choose = h('select', { 'aria-label': `Group for ${s.merchant}`, onchange: (e) => { s.category = e.target.value; ctx.saveOnly(); } },
    categoryList(db).map((c) => h('option', { value: c.id, selected: c.id === s.category }, c.name)));
  const edit = async () => {
    const res = await askExpense(db, { title: 'Check this expense', values: s, saveLabel: 'Add' });
    if (res) { acceptSuggestion(db, s.id, res); ctx.persist(); }
  };
  return h('li', { class: 'sugg' },
    h('div', { class: 'sugg-top' },
      h('strong', {}, s.merchant),
      h('strong', {}, money(s.amount))),
    h('p', { class: 'hint' }, [fmtDate(s.date), s.account && `A/c ${s.account}`].filter(Boolean).join(' · ')),
    h('label', { class: 'field' }, 'Group', choose),
    h('div', { class: 'row' },
      h('button', { class: 'btn small primary', onclick: () => { acceptSuggestion(db, s.id, { category: s.category }); ctx.persist(); } }, 'Add'),
      h('button', { class: 'btn small', onclick: edit }, 'Edit'),
      h('button', { class: 'btn small ghost', onclick: () => { skipSuggestion(db, s.id); ctx.persist(); } }, 'Skip')));
}

export function messagesTab(db, ctx) {
  const box = h('textarea', { rows: 6, placeholder: 'Paste your bank messages here. Several at once is fine, one after another.', 'aria-label': 'Bank messages' });
  const find = () => {
    const parsed = parseMessages(box.value, todayISO());
    if (!parsed.found.length) return toast(box.value.trim() ? 'No debit messages found in that text.' : 'Paste some messages first.');
    const added = addToInbox(db, parsed.found);
    toast(summaryOf(parsed, added));
    ctx.persist();
  };
  const paste = async () => {
    try { box.value = await navigator.clipboard.readText(); find(); } catch { toast('Could not read the clipboard. Press and hold in the box, then choose Paste.'); }
  };
  const waiting = inboxOf(db).slice().sort((a, b) => b.date.localeCompare(a.date));
  return h('div', {},
    h('p', { class: 'hint' }, 'Your iPhone does not let any app read your messages, so copy them and paste them here. Only debits (money going out) are picked up; credits, OTPs and failed payments are ignored. Nothing is added until you say so.'),
    h('div', { class: 'msg-box' }, box,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: find }, 'Find expenses'),
        h('button', { class: 'btn', onclick: paste }, 'Paste from clipboard'))),
    h('h2', {}, waiting.length ? `Waiting for you (${waiting.length})` : 'Waiting for you'),
    waiting.length
      ? [h('ul', { class: 'suggs' }, waiting.map((s) => suggestionCard(db, s, ctx))),
        h('button', { class: 'btn block', onclick: () => { waiting.forEach((s) => acceptSuggestion(db, s.id, { category: s.category })); ctx.persist(); } }, `Add all ${waiting.length}`)]
      : h('div', { class: 'empty-card' }, h('strong', {}, 'Nothing waiting'), h('p', {}, 'Paste some bank messages above and the expenses in them show up here.')),
    h('details', { class: 'workings' },
      h('summary', {}, 'Faster on iPhone: copy your messages with a Shortcut'),
      h('ol', { class: 'steps' }, HELP_STEPS.map((s) => h('li', {}, s))),
      h('p', { class: 'hint' }, 'Action names can differ a little between iOS versions. Messages stay on your phone: they are read here, in your browser, and not sent anywhere. A suggestion keeps its original text until you add or skip it; an added expense keeps only the amount, date and who you paid.')));
}
