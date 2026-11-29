/**
 * Telegram botu kartı: bot ayarlı değilse "Yakında", ayarlıysa bağlama / bağlı durum.
 */
import { api } from '../api.js';
import { h, icon, toast, errorToast, confirmDialog } from '../ui.js';

const FEATURES = [
  ['dumbbell', 'Bugünkü programım', 'Günün antrenmanı; programındaki günler (İtiş, Çekiş, Bacak…) düğme olarak gelir, dokununca kaydedilir.'],
  ['footprints', 'Gece adım sorusu', 'Her gece 23:59\'da "bugün kaç adım attın?" diye sorar; sabah cevap versen de o güne yazar.'],
  ['utensils', 'Yemek ve menüler', '"50 gr yulaf, 1 muz" yaz ya da kayıtlı menüne dokun; öğünü seç, eklensin.'],
  ['flame', 'Bugünkü kalorim', 'O gün aldığın kalori, kalan, makrolar ve öğün öğün yediklerin.'],
  ['scale', 'Günlük kilo', '/kilo 82,4 ya da ⚖️ Kilo düğmesi.'],
  ['camera', 'Form fotoğrafı', 'Bota fotoğraf at, pozunu seç; Form fotoğrafları\'na kaydedilir.'],
];

export function telegramSoonDialog() {
  const dlg = h('dialog', { class: 'modal' });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(h('div', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('div', { class: 'row nowrap' }, h('span', { class: 'ico-tile tone-blue' }, icon('send')), h('div', {}, h('h2', {}, 'Telegram botu'), h('span', { class: 'badge info' }, 'Yakında'))),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
    h('p', { class: 'small muted' }, 'Site yöneticisi botu ayarladığında buradan bağlanabileceksin. Özellikler:'),
    h('div', { class: 'stack-sm' }, FEATURES.map(([ico, title, text]) => h('div', { class: 'row nowrap', style: { alignItems: 'flex-start' } },
      h('span', { class: 'ico-tile sm tone-gray' }, icon(ico)),
      h('div', {}, h('b', {}, title), h('div', { class: 'small muted' }, text))))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: close }, 'Tamam'))));
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** Profil / Daha sayfası kartı */
export function telegramCard() {
  const el = h('div', { class: 'card telegram-box' });
  let pollTimer = null;
  const stopPoll = () => { if (pollTimer) clearInterval(pollTimer); pollTimer = null; };

  const head = (status, badge) => h('div', { class: 'card-head' },
    h('div', { class: 'title-row' }, h('span', { class: 'ico-tile sm tone-blue' }, icon('send')),
      h('div', {}, h('h2', {}, 'Telegram botu'), h('div', { class: 'sub' }, status))),
    badge);

  async function draw() {
    let st;
    try {
      st = await api('/telegram/status');
    } catch {
      st = { enabled: false };
    }
    if (!st.enabled) {
      stopPoll();
      el.replaceChildren(
        head('Adımını, programını ve duyuruları Telegram\'dan takip et', h('span', { class: 'badge info' }, 'Yakında')),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: telegramSoonDialog }, icon('info'), 'Neler gelecek?'));
      return;
    }
    if (!st.linked) {
      const connect = h('button', { class: 'btn btn-primary', type: 'button' }, icon('send'), 'Telegram\'ı bağla');
      const area = h('div');
      connect.addEventListener('click', async () => {
        connect.disabled = true;
        try {
          const { url } = await api('/telegram/link', { method: 'POST' });
          area.replaceChildren(h('div', { class: 'alert info', style: { marginTop: '12px' } }, h('span', { class: 'ico' }, icon('info')),
            h('div', {},
              h('b', {}, 'Son adım: '), 'Aşağıdaki düğmeyle Telegram\'ı aç ve ', h('b', {}, 'BAŞLAT'), '\'a bas. Bağlantı 15 dakika geçerli.',
              h('div', { style: { marginTop: '10px' } }, h('a', { class: 'btn btn-primary', href: url, target: '_blank', rel: 'noopener' }, icon('send'), `@${st.bot_username} botunu aç`)))));
          stopPoll();
          const started = Date.now();
          pollTimer = setInterval(async () => {
            if (!el.isConnected || Date.now() - started > 15 * 60_000) return stopPoll();
            const now = await api('/telegram/status').catch(() => null);
            if (now?.linked) {
              stopPoll();
              toast('Telegram bağlandı ✓');
              draw();
            }
          }, 3000);
        } catch (err) {
          errorToast(err);
          connect.disabled = false;
        }
      });
      el.replaceChildren(
        head(`@${st.bot_username || 'bot'} · bağlı değil`, null),
        h('ul', { class: 'tg-features' }, FEATURES.map(([ico, title, text]) => h('li', {}, icon(ico), h('span', {}, h('b', {}, title), ' — ', text)))),
        connect,
        area);
      return;
    }
    stopPoll();
    const toggle = h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Gece adım sorusu' });
    toggle.checked = st.steps_reminder;
    toggle.addEventListener('change', async () => {
      try {
        await api('/telegram/settings', { method: 'PUT', body: { steps_reminder: toggle.checked } });
        toast(toggle.checked ? 'Gece adım sorusu açık' : 'Gece adım sorusu kapalı');
      } catch (err) {
        toggle.checked = !toggle.checked;
        errorToast(err);
      }
    });
    el.replaceChildren(
      head(`Bağlı${st.username ? ` · @${st.username}` : ''}`, h('span', { class: 'badge good' }, icon('check'), 'Bağlı')),
      h('label', { class: 'switch' }, h('div', { class: 'txt' }, h('b', {}, 'Her gece 23:59\'da adımımı sor'), h('span', {}, 'Sabah cevap versen de sorulduğu güne kaydedilir.')), toggle),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        st.bot_username ? h('a', { class: 'btn btn-sm', href: `https://t.me/${st.bot_username}`, target: '_blank', rel: 'noopener' }, icon('send'), 'Botu aç') : null,
        h('button', {
          class: 'btn btn-sm btn-ghost btn-danger', type: 'button',
          onclick: async () => {
            if (!(await confirmDialog('Telegram bağlantısı kaldırılsın mı? Bot artık sana mesaj göndermez.', { okText: 'Kaldır', danger: true }))) return;
            try {
              await api('/telegram/link', { method: 'DELETE' });
              toast('Telegram bağlantısı kaldırıldı');
              draw();
            } catch (err) {
              errorToast(err);
            }
          },
        }, 'Bağlantıyı kaldır')));
  }
  draw();
  return el;
}
