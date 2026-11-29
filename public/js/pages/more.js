import { h, mount, icon, iconTile, avatar, memberNo, segmented, confirmDialog, errorToast } from '../ui.js';
import { telegramCard } from '../components/telegram.js';

export async function render(root, ctx) {
  const n = ctx.counts?.unread_messages || 0;
  const tile = (href, ico, tone, label, sub, count) => h('a', { class: 'more-tile', href },
    iconTile(ico, tone), h('span', {}, label), sub ? h('span', { class: 'sub' }, sub) : null,
    count ? h('span', { class: 'count' }, count > 99 ? '99+' : count) : null);

  const theme = segmented([
    { value: 'system', label: 'Sistem' },
    { value: 'light', label: 'Açık' },
    { value: 'dark', label: 'Koyu' },
  ], ctx.theme(), (v) => ctx.setTheme(v));

  mount(root,
    h('a', { class: 'card flat row nowrap', href: '#/profil', style: { color: 'inherit', textDecoration: 'none', marginBottom: '16px' } },
      avatar(ctx.user.name, ctx.user.id, 'lg'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { fontWeight: 700, fontSize: '1.1rem' } }, ctx.user.name),
        h('div', { class: 'small muted' }, ctx.loginRequired && ctx.user.member_no ? `Üye ${memberNo(ctx.user.member_no)} · Profil ve ayarlar` : 'Profil ve ayarlar')),
      icon('chevron-right', { cls: 'muted' })),
    h('div', { class: 'more-grid' },
      tile('#/sohbet', 'message-circle', 'brand', 'Sohbet', 'Arkadaşlarınla mesajlaş', n),
      tile('#/vucut', 'scale', 'green', 'Vücut', 'Kilo, yağ oranı, ölçüler'),
      tile('#/adim', 'footprints', 'blue', 'Adım', 'Günlük adımını gir'),
      tile('#/form', 'camera', 'pink', 'Form fotoğrafları', 'Önce / sonra karşılaştır'),
      tile('#/analiz', 'chart-line', 'blue', 'Analiz', 'Trendler ve öneriler'),
      tile('#/menuler', 'bookmark', 'amber', 'Menülerim', 'Kayıtlı yemeklerin'),
      tile('#/antrenman?tab=hareketler', 'dumbbell', 'violet', 'Hareketler', 'Görselli hareket kütüphanesi'),
      tile('#/profil', 'settings', 'gray', 'Profil', 'Hedefler ve gizlilik'),
      ctx.user.is_admin ? tile('#/yonetim', 'shield', 'pink', 'Yönetim', 'Tüm üyeler') : null),
    h('div', { style: { marginTop: '16px' } }, telegramCard()),
    h('div', { class: 'card', style: { marginTop: '16px' } },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('moon', 'violet', 'sm'), h('h2', {}, 'Görünüm'))),
      theme),
    ctx.loginRequired ? h('button', {
      class: 'btn btn-block btn-danger', type: 'button', style: { marginTop: '16px' },
      onclick: async () => {
        if (!(await confirmDialog('Çıkış yapılsın mı?', { okText: 'Çıkış yap' }))) return;
        try {
          await ctx.logout();
        } catch (err) {
          errorToast(err);
        }
      },
    }, icon('log-out'), 'Çıkış yap') : null);
}
