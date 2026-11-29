/**
 * Forma girme dönemi: Kalori sayfası yalnızca seçilen süre boyunca açıktır.
 */
import { api } from '../api.js';
import { h, s, icon, toast, errorToast, confirmDialog, todayStr, fmtFullDate, fmtShortDate, progressBar } from '../ui.js';

const PRESETS = [
  { days: 7, big: '1', unit: 'hafta' },
  { days: 14, big: '2', unit: 'hafta', note: 'önerilen' },
  { days: 21, big: '3', unit: 'hafta' },
  { days: 28, big: '4', unit: 'hafta' },
  { days: 42, big: '6', unit: 'hafta' },
  { days: 56, big: '8', unit: 'hafta' },
  { days: 84, big: '12', unit: 'hafta' },
];

export const durationText = (days) => (days % 7 === 0 ? `${days / 7} hafta` : `${days} gün`);
/** "2 haftalık", "10 günlük" */
export const durationAdj = (days) => (days % 7 === 0 ? `${days / 7} haftalık` : `${days} günlük`);

/** Süre seçme penceresi → dönem başlar */
export function startPeriodDialog(onStarted) {
  let days = 14;
  const dlg = h('dialog', { class: 'modal' });
  const close = () => { dlg.close(); dlg.remove(); };
  const grid = h('div', { class: 'duration-grid' });
  const custom = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '180', placeholder: 'ör. 10', 'aria-label': 'Özel süre' });
  const unit = h('select', { 'aria-label': 'Birim' }, h('option', { value: '1' }, 'gün'), h('option', { value: '7' }, 'hafta'));
  const summary = h('p', { class: 'small muted' });
  const endOf = (n) => {
    const d = new Date(`${todayStr()}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n - 1);
    return d.toISOString().slice(0, 10);
  };
  const update = () => {
    summary.textContent = `${durationText(days)} · ${fmtFullDate(todayStr())} – ${fmtFullDate(endOf(days))}. Bu sürede yediklerini kaydedeceksin; dönem bitince sayfa kapanır ve analizin hazırlanır.`;
    grid.replaceChildren(...PRESETS.map((p) => h('button', {
      type: 'button', class: `duration-opt${p.days === days ? ' active' : ''}`,
      onclick: () => { days = p.days; custom.value = ''; update(); },
    }, h('b', {}, p.big), h('span', {}, p.unit), p.note ? h('span', { class: 'badge brand' }, p.note) : null)));
  };
  const onCustom = () => {
    const n = Math.round(Number(custom.value) * Number(unit.value));
    if (n >= 1 && n <= 180) { days = n; update(); }
  };
  custom.addEventListener('input', onCustom);
  unit.addEventListener('change', onCustom);
  const go = h('button', { class: 'btn btn-gradient btn-lg', type: 'submit' }, icon('flame'), 'Başlat');
  const form = h('form', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('h2', {}, 'Kaç hafta yapacaksın?'),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
    grid,
    h('div', { class: 'row nowrap' }, h('span', { class: 'small', style: { fontWeight: 600, whiteSpace: 'nowrap' } }, 'ya da'), custom, unit),
    summary,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'), go));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    go.disabled = true;
    try {
      const res = await api(`/periods?today=${todayStr()}`, { method: 'POST', body: { days } });
      close();
      toast(`${durationAdj(days)} dönemin başladı. Başarılar! 💪`);
      onStarted?.(res.period);
    } catch (err) {
      errorToast(err);
      go.disabled = false;
    }
  });
  dlg.append(form);
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  update();
}

/** Dönem yokken Kalori sayfasının yerinde duran davet */
export function periodCta(onStart, { compact = false } = {}) {
  return h('div', { class: 'period-cta', style: compact ? { padding: '26px 20px' } : null },
    h('div', { class: 'cta-ico' }, icon('flame')),
    h('h2', {}, 'Forma girmeye hazır mısın?'),
    h('p', {}, 'Kaç hafta süreceğini seç; bu sürede yediklerini kaydet, kalorini ve makrolarını takip et. Süre bitince sana özel dönem analizin hazırlanır.'),
    compact ? null : h('div', { class: 'features' },
      h('span', {}, icon('utensils'), 'Kalori & makro takibi'),
      h('span', {}, icon('target'), 'Kişisel hedef'),
      h('span', {}, icon('chart-line'), 'Dönem sonu analiz')),
    h('button', { class: 'btn btn-cta', type: 'button', onclick: onStart }, icon('flame'), 'Forma girmeye hazırım'));
}

/** Dönem sürerken Kalori sayfasının üstündeki ilerleme şeridi */
export function periodBar(p, { onChanged, onNavigate } = {}) {
  const end = async () => {
    if (!(await confirmDialog('Dönemi bugün bitirmek istiyor musun? Kalori sayfası kapanır ve şimdiye kadarki analizin hazırlanır.', { okText: 'Dönemi bitir', danger: true }))) return;
    try {
      await api(`/periods/${p.id}/end?today=${todayStr()}`, { method: 'POST' });
      toast('Dönem bitti; analizin hazır');
      onNavigate?.(`/donem?id=${p.id}`);
    } catch (err) {
      errorToast(err);
    }
  };
  return h('div', { class: 'period-bar' },
    h('span', { class: 'ico-tile tone-orange' }, icon('flame')),
    h('div', { class: 'txt' },
      h('div', {}, h('b', {}, `${durationAdj(p.total_days)} dönem · ${p.day_number}. gün`), h('span', { class: 'small muted' }, ` / ${p.total_days}`)),
      h('div', { class: 'small muted' }, p.days_left ? `${p.days_left} gün kaldı · ${fmtShortDate(p.end_date)} günü biter` : 'Bugün son gün! Yarın analizin hazır olacak.'),
      progressBar(p.day_number, p.total_days, 'var(--brand)')),
    h('div', { class: 'row' },
      h('a', { class: 'btn btn-sm', href: `#/donem?id=${p.id}` }, icon('chart-line'), 'Ara analiz'),
      h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: end }, 'Bitir')));
  void onChanged;
}

/** Puan halkası (0–100) */
export function scoreRing(score) {
  const r = 50;
  const c = 2 * Math.PI * r;
  return h('div', { class: 'score-ring', role: 'img', 'aria-label': `Dönem puanı ${score}/100` },
    s('svg', { viewBox: '0 0 120 120' },
      s('circle', { class: 'track', cx: 60, cy: 60, r, fill: 'none', 'stroke-width': 10 }),
      s('circle', { class: 'value', cx: 60, cy: 60, r, fill: 'none', 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-dasharray': c.toFixed(1), 'stroke-dashoffset': (c * (1 - score / 100)).toFixed(1) })),
    h('div', { class: 'c' }, h('b', {}, score), h('span', {}, 'puan')));
}

export const scoreLabel = (score) => (score >= 85 ? 'Harika bir dönem! 🏆' : score >= 70 ? 'Çok iyi gidiyorsun 💪' : score >= 50 ? 'İyi bir başlangıç 👍' : 'Bir sonraki dönem daha iyi olacak 🌱');
