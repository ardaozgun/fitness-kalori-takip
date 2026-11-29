import { api, setUnauthorizedHandler } from './api.js';
import { h, mount, initials, loading, errorToast, memberNo, todayStr } from './ui.js';
import { destroyCharts } from './charts.js';
import * as authPage from './pages/auth.js';
import * as dashboardPage from './pages/dashboard.js';
import * as mealsPage from './pages/meals.js';
import * as menusPage from './pages/menus.js';
import * as adminPage from './pages/admin.js';
import * as bodyPage from './pages/body.js';
import * as analyticsPage from './pages/analytics.js';
import * as profilePage from './pages/profile.js';

const NAV_ITEMS = {
  panel: { path: '/panel', label: 'Panel', ico: '🏠' },
  kalori: { path: '/ekle', label: 'Kalori', ico: '🍽️', fab: true },
  menuler: { path: '/menuler', label: 'Menülerim', short: 'Menüler', ico: '⭐' },
  vucut: { path: '/vucut', label: 'Vücut', ico: '⚖️' },
  analiz: { path: '/analiz', label: 'Analiz', ico: '📊' },
  profil: { path: '/profil', label: 'Profil', ico: '👤' },
  yonetim: { path: '/yonetim', label: 'Yönetim', ico: '🛡️' },
};
const NAV = ['panel', 'kalori', 'menuler', 'vucut', 'analiz'].map((k) => NAV_ITEMS[k]);
// mobilde Kalori ortadaki büyük düğme; Profil'e sağ üstteki yuvarlak simgeden girilir
const MOBILE_NAV = ['panel', 'menuler', 'kalori', 'vucut', 'analiz'].map((k) => NAV_ITEMS[k]);

const ROUTES = {
  '/giris': { page: authPage, public: true, title: 'Giriş' },
  '/kayit': { page: authPage, public: true, title: 'Kayıt ol' },
  '/panel': { page: dashboardPage, title: 'Panel' },
  '/ekle': { page: mealsPage, title: 'Kalori' },
  '/menuler': { page: menusPage, title: 'Menülerim' },
  '/yonetim': { page: adminPage, title: 'Yönetim' },
  '/vucut': { page: bodyPage, title: 'Vücut Ölçümleri' },
  '/analiz': { page: analyticsPage, title: 'Analizler' },
  '/profil': { page: profilePage, title: 'Profil' },
};

const state = { user: null, aiEnabled: false, loginRequired: true, storageTemporary: false, cleanup: null };
const root = document.getElementById('app');

export function navigate(path) {
  if (location.hash === `#${path}`) render();
  else location.hash = path;
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/panel';
  const [path, query = ''] = raw.split('?');
  return { path, params: Object.fromEntries(new URLSearchParams(query)) };
}

function renderChrome(path) {
  const nav = document.getElementById('nav');
  const bottom = document.getElementById('bottom-nav');
  const right = document.getElementById('topbar-right');
  if (!state.user) {
    nav.replaceChildren();
    right.replaceChildren();
    bottom.classList.add('hidden');
    return;
  }
  const link = (item, mobile) => h('a', {
    href: `#${item.path}`,
    class: [path === item.path ? 'active' : '', mobile && item.fab ? 'fab' : ''].join(' ').trim() || null,
    'aria-current': path === item.path ? 'page' : null,
  }, h('span', { class: 'ico', 'aria-hidden': 'true' }, mobile && item.fab ? '+' : item.ico), h('span', {}, mobile ? (item.short || item.label) : item.label));
  nav.replaceChildren(...[...NAV, ...(state.user.is_admin ? [NAV_ITEMS.yonetim] : [])].map((i) => link(i, false)));
  bottom.replaceChildren(...MOBILE_NAV.map((i) => link(i, true)));
  bottom.classList.remove('hidden');
  right.replaceChildren(h('a', { class: 'user-chip', href: '#/profil', title: `Profil ve ayarlar${state.user.member_no ? ` · Üye ${memberNo(state.user.member_no)}` : ''}` },
    h('span', { class: 'avatar' }, initials(state.user.name)),
    h('span', { class: 'user-name' }, state.user.name),
    state.loginRequired && state.user.member_no ? h('span', { class: 'member-no' }, memberNo(state.user.member_no)) : null));
}

async function render() {
  const { path, params } = parseHash();
  let route = ROUTES[path];
  if (path === '/gunluk') {
    // eski Günlük sayfası artık Kalori sayfasının içinde
    location.replace(`#/ekle${params.date ? `?date=${params.date}` : ''}`);
    return;
  }
  if (!route) {
    navigate(state.user ? '/panel' : '/giris');
    return;
  }
  if (!route.public && !state.user) {
    navigate('/giris');
    return;
  }
  if (route.public && state.user) {
    navigate('/panel');
    return;
  }
  if (typeof state.cleanup === 'function') state.cleanup();
  state.cleanup = null;
  destroyCharts();
  renderChrome(path);
  document.title = `${route.title} · Kalori Takip`;
  mount(root, loading());
  const ctx = {
    path,
    params,
    user: state.user,
    aiEnabled: state.aiEnabled,
    loginRequired: state.loginRequired,
    navigate,
    setUser(user) {
      state.user = user;
      renderChrome(parseHash().path);
    },
    async afterAuth(target = '/panel') {
      await refreshSession();
      navigate(target);
    },
    async logout() {
      await api('/auth/logout', { method: 'POST' });
      state.user = null;
      navigate('/giris');
    },
  };
  try {
    state.cleanup = await route.page.render(root, ctx);
  } catch (err) {
    console.error(err);
    errorToast(err);
    mount(root, h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⚠️'), 'Sayfa yüklenemedi. ', h('a', { href: location.hash, onclick: () => setTimeout(render) }, 'Tekrar dene')));
  }
  root.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

export async function refreshSession() {
  const me = await api('/auth/me');
  state.user = me.user;
  if (state.user) startActivityPing();
  state.aiEnabled = me.ai_enabled;
  state.loginRequired = me.login_required !== false;
  state.storageTemporary = Boolean(me.storage_temporary);
  const notice = document.getElementById('notice');
  notice.classList.toggle('hidden', !state.storageTemporary);
  notice.textContent = !state.storageTemporary ? ''
    : state.loginRequired
      ? '⚠️ Veritabanı bağlı değil: hesaplar ve kayıtlar geçici, sunucu yeniden başlayınca silinebilir. Kalıcı olması için Vercel\'de Supabase bağlanmalı.'
      : '⚠️ Veritabanı bağlı değil: kayıtlar geçici, sunucu yeniden başlayınca silinebilir.';
}

/* ── Uygulamada geçirilen süre: sayfa görünürken dakikada bir sinyal ── */
let pingTimer = null;
function ping() {
  if (!state.user || document.visibilityState !== 'visible') return;
  api('/activity/ping', { method: 'POST', body: { date: todayStr() } }).catch(() => {});
}
function startActivityPing() {
  if (pingTimer) return;
  ping();
  pingTimer = setInterval(ping, 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ping(); });
}

setUnauthorizedHandler(() => {
  state.user = null;
  navigate('/giris');
});

window.addEventListener('hashchange', render);

(async () => {
  try {
    await refreshSession();
  } catch (err) {
    errorToast(err);
  }
  render();
})();
