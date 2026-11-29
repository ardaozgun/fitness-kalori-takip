/** Telegram botu: şimdilik "Yakında" tanıtımı (bağlantı henüz yok). */
import { h, icon } from '../ui.js';

const FEATURES = [
  ['utensils', 'Yediğini yaz', '"2 yumurta, 1 dilim ekmek" yaz; bot anlayıp Kalori sayfana eklesin.'],
  ['bookmark', 'Menülerim', 'Kayıtlı menülerini düğme olarak gör, tek dokunuşla ekle.'],
  ['dumbbell', 'Bugünkü programım', 'Haftalık planındaki günün antrenmanı (ör. PPL → Bacak, Üst/Alt → Alt) ve hareketleri.'],
  ['footprints', 'Adım ve kilo', 'Günün adımını ya da kilonu tek mesajla gir.'],
  ['bell', 'Hatırlatmalar', 'Antrenman günü ve öğün kaydı hatırlatmaları.'],
];

export function telegramSoonDialog() {
  const dlg = h('dialog', { class: 'modal' });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(h('div', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('div', { class: 'row nowrap' }, h('span', { class: 'ico-tile tone-blue' }, icon('send')), h('div', {}, h('h2', {}, 'Telegram botu'), h('span', { class: 'badge info' }, 'Yakında'))),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
    h('p', { class: 'small muted' }, 'Uygulamayı açmadan Telegram\'dan kullanabileceksin. Planlanan özellikler:'),
    h('div', { class: 'stack-sm' }, FEATURES.map(([ico, title, text]) => h('div', { class: 'row nowrap', style: { alignItems: 'flex-start' } },
      h('span', { class: 'ico-tile sm tone-gray' }, icon(ico)),
      h('div', {}, h('b', {}, title), h('div', { class: 'small muted' }, text))))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: close }, 'Tamam'))));
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Kart görünümü (Daha ve Profil sayfaları) */
export function telegramCard() {
  return h('button', { type: 'button', class: 'card flat row nowrap telegram-card', onclick: telegramSoonDialog },
    h('span', { class: 'ico-tile tone-blue' }, icon('send')),
    h('div', { style: { flex: 1, minWidth: 0, textAlign: 'left' } },
      h('div', { class: 'row', style: { gap: '8px' } }, h('b', {}, 'Telegram botu'), h('span', { class: 'badge info' }, 'Yakında')),
      h('div', { class: 'small muted' }, 'Yemeğini yaz, menülerinden ekle, bugünkü antrenman programını gör.')),
    icon('chevron-right', { cls: 'muted' }));
}
