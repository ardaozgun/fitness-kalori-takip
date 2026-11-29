/** DOM ve biçimlendirme yardımcıları. Kullanıcı verisi her zaman textContent ile basılır. */
import { ICONS } from './icons.js';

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

/** Lucide simgesi (yalnızca sabit simge tanımları innerHTML ile basılır; kullanıcı verisi asla) */
export function icon(name, { size, cls = '', label } = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', `icon ${cls}`.trim());
  if (size) {
    el.setAttribute('width', size);
    el.setAttribute('height', size);
  }
  if (label) {
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', label);
  } else {
    el.setAttribute('aria-hidden', 'true');
  }
  el.innerHTML = ICONS[name] || ICONS.circle || '';
  return el;
}

/** Renkli yuvarlatılmış simge kutusu: tone = brand | blue | green | orange | pink | amber | violet | gray */
export function iconTile(name, tone = 'brand', size = 'md') {
  return h('span', { class: `ico-tile tone-${tone} ${size}` }, icon(name));
}

/** Boş durum: simge + başlık + açıklama + isteğe bağlı eylem */
export function emptyState(iconName, title, text, ...actions) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-ico' }, icon(iconName)),
    title ? h('div', { class: 'empty-title' }, title) : null,
    text ? h('p', { class: 'muted small' }, text) : null,
    actions.length ? h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '12px' } }, ...actions) : null);
}

/**
 * Hareketin mini animasyonu: başlangıç ve bitiş karesi sırayla, yumuşak geçişle oynar.
 * Tek kare varsa sabit görsel; hiç yoksa simge.
 */
export function exerciseAnim(frames = [], { size = 'md', alt = '' } = {}) {
  if (!frames.length) return h('div', { class: `ex-anim ${size} no-img`, 'aria-hidden': 'true' }, icon('dumbbell'));
  return h('div', { class: `ex-anim ${size}${frames.length > 1 ? ' play' : ''}`, role: 'img', 'aria-label': alt || 'Hareket görseli' },
    ...frames.slice(0, 2).map((src, i) => h('img', { src, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', class: i ? 'f2' : 'f1' })));
}

/** Vücut bölümünün alt sekmeleri: Ölçümler · Form fotoğrafları · Adım */
export function bodyTabs(active) {
  const items = [['/vucut', 'ruler', 'Ölçümler'], ['/form', 'camera', 'Form fotoğrafları'], ['/adim', 'footprints', 'Adım']];
  return h('nav', { class: 'subnav', 'aria-label': 'Vücut bölümleri' }, items.map(([path, ico, label]) => h('a', {
    href: `#${path}`, class: path === active ? 'active' : null, 'aria-current': path === active ? 'page' : null,
  }, icon(ico), label)));
}

/** Kullanıcıya göre sabit renkli avatar */
export function avatar(name, id = 0, size = '') {
  const hue = (Number(id) * 67 + 220) % 360;
  return h('span', { class: `avatar ${size}`.trim(), style: { '--av-h': String(hue) } }, initials(name));
}

/** "az önce", "5 dk önce", "3 sa önce", "dün", "12 Mar" */
export function timeAgo(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'az önce';
  if (min < 60) return `${min} dk önce`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} sa önce`;
  const days = Math.floor(hr / 24);
  if (days === 1) return 'dün';
  if (days < 7) return `${days} gün önce`;
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' }).format(new Date(t));
}

/** Son görülme: 3 dk içinde sinyal geldiyse çevrimiçi */
export function presence(iso) {
  if (!iso) return { online: false, text: 'Henüz görülmedi' };
  const online = Date.now() - new Date(iso).getTime() < 3 * 60_000;
  return { online, text: online ? 'Çevrimiçi' : `Son görülme ${timeAgo(iso)}` };
}

export function mount(root, ...children) {
  root.replaceChildren();
  append(root, children);
}

export function toast(message, type = 'ok') {
  const wrap = document.getElementById('toasts');
  const el = h('div', { class: `toast${type === 'error' ? ' error' : ''}`, role: type === 'error' ? 'alert' : 'status' },
    icon(type === 'error' ? 'alert' : 'circle-check'), h('span', {}, String(message).replace(/\s*✓$/, '')));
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
  { key: 'breakfast', label: 'Sabah', hint: 'Kahvaltı', emoji: '🍳', icon: 'sunrise', tone: 'amber' },
  { key: 'lunch', label: 'Öğlen', hint: 'Öğle yemeği', emoji: '🥗', icon: 'sun', tone: 'orange' },
  { key: 'dinner', label: 'Akşam', hint: 'Akşam yemeği', emoji: '🍲', icon: 'moon', tone: 'violet' },
  { key: 'snack', label: 'Diğer', hint: 'Atıştırmalıklar ve ara öğünler', emoji: '🍪', icon: 'cookie', tone: 'pink' },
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

const ALERT_ICON = { info: 'info', warn: 'alert', good: 'circle-check', danger: 'alert' };
/** Uyarı kutusu; ikinci parametre geriye uyumluluk için durur, simge türe göre seçilir */
export function alertBox(type, _legacyIcon, ...content) {
  return h('div', { class: `alert ${type}` }, h('span', { class: 'ico' }, icon(ALERT_ICON[type] || 'info')), h('div', {}, ...content));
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
