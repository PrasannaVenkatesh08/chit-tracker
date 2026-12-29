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
export const money = (n) => inr.format(n ?? 0);
export const pct = (r) => (r == null ? '—' : `${(r * 100).toFixed(1)}%`);

export function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

/**
 * Generic modal form.
 * fields: [{key,label,type,step,required,min}], values: initial object.
 * extra: [{label, danger, run(values)}] additional buttons (e.g. Delete).
 * Resolves with the values object on save, or null when cancelled.
 */
export function openForm({ title, fields, values = {}, saveLabel = 'Save', extra = [] }) {
  return new Promise((resolve) => {
    const inputs = fields.map((f) =>
      h('label', { class: 'field' }, f.label,
        f.type === 'textarea'
          ? h('textarea', { name: f.key, rows: 3 }, values[f.key] ?? '')
          : h('input', {
              name: f.key, type: f.type ?? 'text', step: f.step, min: f.min,
              required: f.required, value: values[f.key] ?? '',
              inputmode: f.type === 'number' ? 'decimal' : null,
            })),
    );
    const read = (form) => {
      const out = {};
      for (const f of fields) {
        const raw = form.elements[f.key].value.trim();
        out[f.key] = f.type === 'number' ? (raw === '' ? null : Number(raw)) : raw;
      }
      return out;
    };
    const dlg = h('dialog', { class: 'sheet' });
    const form = h('form', { method: 'dialog' },
      h('h2', {}, title), inputs,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => dlg.close() }, 'Cancel'),
        extra.map((x) =>
          h('button', { type: 'button', class: `btn ${x.danger ? 'danger' : 'ghost'}`,
            onclick: () => { x.run(read(form)); resolve(null); dlg.close(); } }, x.label)),
        h('button', { type: 'submit', class: 'btn primary' }, saveLabel)),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      resolve(read(form));
      dlg.close();
    });
    dlg.addEventListener('close', () => { resolve(null); dlg.remove(); });
    dlg.append(form);
    document.body.append(dlg);
    dlg.showModal();
  });
}
