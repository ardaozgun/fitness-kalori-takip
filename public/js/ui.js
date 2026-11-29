/** DOM ve biçimlendirme yardımcıları. Kullanıcı verisi her zaman textContent ile basılır. */

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** SVG öğesi */
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

export function mount(root, ...children) {
  root.replaceChildren();
  append(root, children);
}

export function toast(message, type = 'ok') {
  const wrap = document.getElementById('toasts');
  const el = h('div', { class: `toast${type === 'error' ? ' error' : ''}`, role: type === 'error' ? 'alert' : 'status' }, message);
  wrap.append(el);
  setTimeout(() => el.remove(), type === 'error' ? 5000 : 2800);
}

export function errorToast(err) {
  toast(err?.message || 'Bir hata oluştu.', 'error');
}

const nf0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
export const fmt0 = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : nf0.format(n));
export const fmt1 = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : nf1.format(n));
export const fmt2 = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : nf2.format(n));
export const signed = (n, f = fmt1) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : '±'}${f(Math.abs(n))}`);

export function parseNum(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function todayStr() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const longDate = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const fmtLongDate = (d) => longDate.format(new Date(`${d}T00:00:00Z`));
export const fmtShortDate = (d) => shortDate.format(new Date(`${d}T00:00:00Z`));
export const fmtFullDate = (d) => fullDate.format(new Date(`${d}T00:00:00Z`));

export function relativeDay(d) {
  const t = todayStr();
  if (d === t) return 'Bugün';
  if (d === addDays(t, -1)) return 'Dün';
  if (d === addDays(t, 1)) return 'Yarın';
  return fmtLongDate(d);
}

export const MEALS = [
  { key: 'breakfast', label: 'Sabah', hint: 'Kahvaltı', emoji: '🍳' },
  { key: 'lunch', label: 'Öğlen', hint: 'Öğle yemeği', emoji: '🥗' },
  { key: 'dinner', label: 'Akşam', hint: 'Akşam yemeği', emoji: '🍲' },
  { key: 'snack', label: 'Diğer', hint: 'Atıştırmalıklar ve ara öğünler', emoji: '🍪' },
];
export const MEAL_LABEL = Object.fromEntries(MEALS.map((m) => [m.key, m.label]));

export function mealForNow() {
  const hr = new Date().getHours();
  if (hr < 11) return 'breakfast';
  if (hr < 16) return 'lunch';
  if (hr < 21) return 'dinner';
  return 'snack';
}

export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  const render = (current) => {
    wrap.replaceChildren(...options.map((o) => h('button', {
      type: 'button',
      role: 'radio',
      'aria-checked': String(o.value === current),
      class: o.value === current ? 'active' : '',
      onclick: () => {
        render(o.value);
        onChange(o.value);
      },
    }, o.label)));
  };
  render(value);
  wrap.setValue = render;
  return wrap;
}

export function field(label, input, hint) {
  // segmentli düğmeler gibi form öğesi olmayan içerikler <label> içine konmaz (tıklama ilk düğmeye gider)
  const isControl = input instanceof HTMLInputElement || input instanceof HTMLSelectElement || input instanceof HTMLTextAreaElement;
  return h(isControl ? 'label' : 'div', { class: 'field' }, isControl ? label : h('span', {}, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
}

export function loading(text = 'Yükleniyor…') {
  return h('div', { class: 'loading-block' }, h('span', { class: 'spinner' }), text);
}

export function alertBox(type, icon, ...content) {
  return h('div', { class: `alert ${type}` }, h('span', { class: 'ico', 'aria-hidden': 'true' }, icon), h('div', {}, ...content));
}

/** Basit onay penceresi */
export function confirmDialog(message, { okText = 'Evet', danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'modal' });
    const close = (v) => {
      dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.append(h('div', { class: 'modal-body' },
      h('p', {}, message),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Vazgeç'),
        h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', onclick: () => close(true) }, okText))));
    dlg.addEventListener('cancel', () => close(false));
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** İçeriği verilen bir form penceresi; onSubmit true dönerse kapanır */
export function formDialog(title, body, { okText = 'Kaydet', onSubmit }) {
  const dlg = h('dialog', { class: 'modal' });
  const form = h('form', { class: 'modal-body', method: 'dialog' },
    h('h2', {}, title),
    body,
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => { dlg.close(); dlg.remove(); } }, 'Vazgeç'),
      h('button', { class: 'btn btn-primary', type: 'submit' }, okText)));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await onSubmit();
    if (ok !== false) {
      dlg.close();
      dlg.remove();
    }
  });
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.append(form);
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function progressBar(value, max, color) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(max)), 'aria-valuenow': String(Math.round(value)) },
    h('span', { style: { width: `${pct}%`, background: value > max * 1.1 ? 'var(--danger)' : color } }));
}

export function stat(label, value, unit, note, noteClass) {
  return h('div', { class: 'stat' },
    h('div', { class: 'label' }, label),
    h('div', { class: 'value' }, value, unit ? h('small', {}, ` ${unit}`) : null),
    note ? h('div', { class: `note ${noteClass || ''}` }, note) : null);
}

/** "+905321234567" → "+90 532 123 45 67" */
export function formatPhone(p) {
  if (!p) return '';
  const m = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(p);
  return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p;
}

/** "185" saniye → "3 dk", "4000" → "1 sa 7 dk" */
export function fmtDuration(seconds) {
  const min = Math.round((Number(seconds) || 0) / 60);
  if (min < 60) return `${min} dk`;
  const hrs = Math.floor(min / 60);
  return `${hrs} sa${min % 60 ? ` ${min % 60} dk` : ''}`;
}

/** Üye numarası: 1 → "#001" */
export function memberNo(n) {
  return n ? `#${String(n).padStart(3, '0')}` : '';
}

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toLocaleUpperCase('tr')).join('') || '?';
}
