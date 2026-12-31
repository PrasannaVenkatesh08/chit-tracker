// Tiny DOM helpers. Everything goes through textContent/setAttribute -> no innerHTML, no XSS.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const money = (n) => inr.format(Math.round(n ?? 0));
export const pct = (r) => (r == null ? '—' : r > 10 ? '>1000%' : `${(r * 100).toFixed(1)}%`);

export function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 'December 2026' from '2026-12' (UTC so the month never slips by a day's time zone). */
export const monthName = (key) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** A label on the left, its value on the right. tone: 'good' | 'bad' | 'total'. */
export const line = (label, value, tone = '') =>
  h('div', { class: `kv ${tone}` }, h('span', {}, label), h('strong', {}, value));

/** A small boxed number with its label above. */
export const stat = (label, value, tone = '') =>
  h('div', { class: `stat ${tone}` }, h('span', { class: 'label' }, label), h('strong', {}, value));

/** Table from text cells. A cell can also be a ready-made <td>. footer = one total row. className: 'dense' | 'nums' (numbers right-aligned). */
export function table(headers, body, footer, className = null) {
  return h('div', { class: 'tbl-wrap' },
    h('table', { class: className },
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, body.map((cells) => h('tr', {}, cells.map((c) => (c instanceof Node ? c : h('td', {}, c)))))),
      footer && h('tfoot', {}, h('tr', { class: 'total' }, footer.map((x) => h('td', {}, x))))));
}

export function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

function control(f, value) {
  if (f.type === 'output') return h('output', { name: f.key, class: 'readout' }, '—');
  if (f.type === 'textarea') return h('textarea', { name: f.key, rows: 3 }, value ?? '');
  if (f.type === 'checkbox') return h('input', { name: f.key, type: 'checkbox', checked: !!value });
  if (f.type === 'select') {
    return h('select', { name: f.key },
      f.options.map((o) => h('option', { value: o.value, selected: String(value ?? '') === String(o.value) }, o.label)));
  }
  return h('input', {
    name: f.key, type: f.type ?? 'text', step: f.step, min: f.min, required: f.required,
    value: value ?? '', inputmode: f.type === 'number' ? 'decimal' : null,
  });
}

function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'output') continue;
    const el = form.elements[f.key];
    if (f.type === 'checkbox') out[f.key] = el.checked;
    else if (f.type === 'number' || f.numeric) out[f.key] = el.value.trim() === '' ? null : Number(el.value);
    else out[f.key] = el.value.trim();
  }
  return out;
}

/**
 * Generic modal form.
 * fields: [{key,label,type,step,required,min,options,follows}], values: initial object.
 * A field with `follows: 'otherKey'` copies that field's value whenever it changes, until you change this field yourself
 * (it starts out already changed when the two values differ).
 * A field of type 'output' is read-only: derive(values) gives its text and is re-run on every change.
 * extra: [{label, danger, run(values)}] additional buttons (e.g. Delete).
 * message: optional explanation under the title. danger: make the main button red (for confirmations).
 * focusFirst: false opens the sheet with nothing focused, so no keyboard or date picker pops up by itself.
 * Resolves with the values object on save, or null when cancelled.
 */
export function openForm({ title, message, fields, values = {}, saveLabel = 'Save', extra = [], danger = false, focusFirst = true }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'sheet' });
    const form = h('form', { method: 'dialog' },
      h('h2', focusFirst ? {} : { tabindex: '-1', autofocus: true }, title),   // the browser focuses this instead of the first field
      message && h('p', { class: 'hint' }, message),
      fields.map((f) =>
        h('label', { class: `field ${f.type === 'checkbox' ? 'check' : ''}` }, f.label, control(f, values[f.key]))),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => dlg.close() }, 'Cancel'),
        extra.map((x) =>
          h('button', {
            type: 'button', class: `btn ${x.danger ? 'danger' : 'ghost'}`,
            onclick: () => { x.run(readForm(form, fields)); resolve(null); dlg.close(); },
          }, x.label)),
        h('button', { type: 'submit', class: `btn ${danger ? 'danger-fill' : 'primary'}` }, saveLabel)),
    );
    for (const f of fields.filter((x) => x.follows)) {
      const source = form.elements[f.follows];
      const target = form.elements[f.key];
      let changedByYou = target.value !== source.value;
      target.addEventListener('change', () => { changedByYou = true; });      // setting .value from code does not fire this
      source.addEventListener('change', () => { if (!changedByYou) target.value = source.value; });
    }
    const outputs = fields.filter((f) => f.type === 'output');
    const refresh = () => {
      const now = readForm(form, fields);
      for (const f of outputs) form.elements[f.key].value = f.derive(now);
    };
    if (outputs.length) {
      form.addEventListener('input', refresh);
      form.addEventListener('change', refresh);
      refresh();
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      resolve(readForm(form, fields));
      dlg.close();
    });
    dlg.addEventListener('close', () => { resolve(null); dlg.remove(); });
    dlg.append(form);
    document.body.append(dlg);
    dlg.showModal();
    if (!focusFirst) {                       // some browsers ignore autofocus in a dialog and focus the first field (opens the date picker)
      dlg.tabIndex = -1;
      document.activeElement?.blur?.();
      dlg.focus({ preventScroll: true });
    }
  });
}

/** Yes/no sheet in the app's own style (the browser's confirm() looks out of place on iPhone). */
export async function confirmDialog({ title, message, confirmLabel = 'OK' }) {
  return (await openForm({ title, message, fields: [], saveLabel: confirmLabel, danger: true })) !== null;
}
