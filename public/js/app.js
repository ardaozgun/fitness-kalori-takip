import { api, setUnauthorizedHandler } from './api.js';
import { h, mount, loading, errorToast, memberNo, todayStr, icon, avatar, emptyState } from './ui.js';
import { destroyCharts } from './charts.js';
import * as authPage from './pages/auth.js';
import * as dashboardPage from './pages/dashboard.js';
import * as mealsPage from './pages/meals.js';
import * as menusPage from './pages/menus.js';
import * as adminPage from './pages/admin.js';
import * as bodyPage from './pages/body.js';
import * as analyticsPage from './pages/analytics.js';
import * as profilePage from './pages/profile.js';
import * as workoutsPage from './pages/workouts.js';
import * as programEditorPage from './pages/program-editor.js';
import * as workoutLogPage from './pages/workout-log.js';
import * as sessionPage from './pages/session.js';
import * as friendsPage from './pages/friends.js';
import * as friendPage from './pages/friend.js';
import * as chatPage from './pages/chat.js';
import * as morePage from './pages/more.js';
import * as stepsPage from './pages/steps.js';
import * as photosPage from './pages/progress-photos.js';
import * as periodPage from './pages/period-report.js';

const NAV_ITEMS = {
  panel: { path: '/panel', label: 'Panel', ico: 'layout-dashboard' },
  kalori: { path: '/ekle', label: 'Kalori', ico: 'utensils', fab: true, match: ['/ekle', '/menuler', '/donem'] },
  antrenman: { path: '/antrenman', label: 'Antrenman', ico: 'dumbbell', match: ['/antrenman', '/antrenman/program', '/antrenman/basla', '/antrenman/kayit'] },
  arkadaslar: { path: '/arkadaslar', label: 'Arkadaşlar', ico: 'users', match: ['/arkadaslar', '/arkadas'], count: 'pending_requests' },
  vucut: { path: '/vucut', label: 'Vücut', ico: 'scale', match: ['/vucut', '/form', '/adim'] },
  analiz: { path: '/analiz', label: 'Analiz', ico: 'chart-line' },
  yonetim: { path: '/yonetim', label: 'Yönetim', ico: 'shield' },
  daha: { path: '/daha', label: 'Daha', ico: 'ellipsis', match: ['/daha', '/vucut', '/form', '/adim', '/analiz', '/profil', '/yonetim', '/sohbet'] },
};
const NAV = ['panel', 'kalori', 'antrenman', 'arkadaslar', 'vucut', 'analiz'];
// telefonda: Kalori ortadaki büyük düğme; Vücut, Analiz, Menülerim, Profil "Daha" altında
const MOBILE_NAV = ['panel', 'antrenman', 'kalori', 'arkadaslar', 'daha'];

const ROUTES = {
  '/giris': { page: authPage, public: true, title: 'Giriş' },
  '/kayit': { page: authPage, public: true, title: 'Kayıt ol' },
  '/panel': { page: dashboardPage, title: 'Panel' },
  '/ekle': { page: mealsPage, title: 'Kalori' },
  '/menuler': { page: menusPage, title: 'Menülerim' },
  '/antrenman': { page: workoutsPage, title: 'Antrenman' },
  '/antrenman/program': { page: programEditorPage, title: 'Program' },
  '/antrenman/basla': { page: workoutLogPage, title: 'Antrenman kaydı' },
  '/antrenman/kayit': { page: sessionPage, title: 'Antrenman' },
  '/arkadaslar': { page: friendsPage, title: 'Arkadaşlar' },
  '/arkadas': { page: friendPage, title: 'Arkadaş' },
  '/sohbet': { page: chatPage, title: 'Sohbet' },
  '/daha': { page: morePage, title: 'Daha fazla' },
  '/yonetim': { page: adminPage, title: 'Yönetim' },
  '/vucut': { page: bodyPage, title: 'Vücut Ölçümleri' },
  '/form': { page: photosPage, title: 'Form fotoğrafları' },
  '/adim': { page: stepsPage, title: 'Adım' },
  '/donem': { page: periodPage, title: 'Dönem analizi' },
  '/analiz': { page: analyticsPage, title: 'Analizler' },
  '/profil': { page: profilePage, title: 'Profil' },
};

const state = { user: null, aiEnabled: false, loginRequired: true, storageTemporary: false, cleanup: null, counts: { unread_messages: 0, pending_requests: 0 } };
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

/* ── Tema ── */
function currentTheme() {
  const t = document.documentElement.getAttribute('data-theme');
  if (t) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function setTheme(t) {
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  try {
    if (t === 'system') localStorage.removeItem('theme');
    else localStorage.setItem('theme', t);
  } catch { /* depolama kapalı */ }
  destroyCharts();
  render();
}

const countBadge = (n) => (n > 0 ? h('span', { class: 'count', 'aria-label': `${n} yeni` }, n > 99 ? '99+' : String(n)) : null);

function isActive(item, path) {
  return item.match ? item.match.includes(path) : path === item.path;
}

function renderChrome(path) {
  const nav = document.getElementById('nav');
  const bottom = document.getElementById('bottom-nav');
  const right = document.getElementById('topbar-right');
  if (!state.user) {
    nav.replaceChildren();
    right.replaceChildren();
    nav.hidden = true;
    bottom.classList.add('hidden');
    return;
  }
  nav.hidden = false;
  const items = [...NAV, ...(state.user.is_admin ? ['yonetim'] : [])].map((k) => NAV_ITEMS[k]);
  nav.replaceChildren(...items.map((item) => {
    const active = isActive(item, path);
    return h('a', { href: `#${item.path}`, class: active ? 'active' : null, 'aria-current': active ? 'page' : null, title: item.label },
      icon(item.ico), h('span', {}, item.label), item.count ? countBadge(state.counts[item.count]) : null);
  }));
  bottom.replaceChildren(...MOBILE_NAV.map((k) => {
    const item = NAV_ITEMS[k];
    const active = isActive(item, path);
    const n = k === 'daha' ? state.counts.unread_messages : item.count ? state.counts[item.count] : 0;
    return h('a', { href: `#${item.path}`, class: [active ? 'active' : '', item.fab ? 'fab' : ''].join(' ').trim() || null, 'aria-current': active ? 'page' : null },
      h('span', { class: 'ico' }, icon(item.fab ? 'plus' : item.ico), countBadge(n)),
      h('span', {}, item.label));
  }));
  bottom.classList.remove('hidden');
  const dark = currentTheme() === 'dark';
  right.replaceChildren(
    h('a', { class: `icon-btn${path === '/sohbet' ? ' active' : ''}`, href: '#/sohbet', title: 'Sohbet', 'aria-label': `Sohbet${state.counts.unread_messages ? ` (${state.counts.unread_messages} okunmamış)` : ''}` },
      icon('message-circle'), countBadge(state.counts.unread_messages)),
    h('button', { class: 'icon-btn theme-btn', type: 'button', title: dark ? 'Açık temaya geç' : 'Koyu temaya geç', 'aria-label': dark ? 'Açık temaya geç' : 'Koyu temaya geç', onclick: () => setTheme(dark ? 'light' : 'dark') },
      icon(dark ? 'sun' : 'moon')),
    h('a', { class: `user-chip${path === '/profil' ? ' active' : ''}`, href: '#/profil', title: `Profil ve ayarlar${state.user.member_no ? ` · Üye ${memberNo(state.user.member_no)}` : ''}` },
      avatar(state.user.name, state.user.id),
      h('span', { class: 'user-name' }, state.user.name.split(' ')[0]),
      state.loginRequired && state.user.member_no ? h('span', { class: 'member-no' }, memberNo(state.user.member_no)) : null),
  );
}

function setCounts(c) {
  if (!c) return;
  const next = { unread_messages: Number(c.unread_messages || 0), pending_requests: Number(c.pending_requests || 0) };
  if (next.unread_messages === state.counts.unread_messages && next.pending_requests === state.counts.pending_requests) return;
  state.counts = next;
  renderChrome(parseHash().path);
  document.dispatchEvent(new CustomEvent('counts', { detail: next }));
}
async function refreshCounts() {
  if (!state.user || !state.loginRequired) return;
  try {
    setCounts(await api('/social/summary'));
  } catch { /* sessiz */ }
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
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
  showTopbar();
  document.title = `${route.title} · App`;
  mount(root, loading());
  const ctx = {
    path,
    params,
    user: state.user,
    aiEnabled: state.aiEnabled,
    loginRequired: state.loginRequired,
    counts: state.counts,
    navigate,
    setTheme,
    theme: () => document.documentElement.getAttribute('data-theme') || 'system',
    setCounts,
    refreshCounts,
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
    const cleanup = await route.page.render(root, ctx);
    if (seq !== renderSeq) {
      if (typeof cleanup === 'function') cleanup();
      return;
    }
    state.cleanup = cleanup;
  } catch (err) {
    if (err?.status === 401) return; // oturum kapandı (ör. ban): giriş sayfasına yönlendirildi
    console.error(err);
    errorToast(err);
    mount(root, h('div', { class: 'card' }, emptyState('alert', 'Sayfa yüklenemedi', err.message,
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => render() }, icon('refresh-cw'), 'Tekrar dene'))));
  }
  root.focus({ preventScroll: true });
  if (!params.keepScroll) window.scrollTo(0, 0);
  if (path !== '/sohbet') refreshCounts();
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

/* ── Uygulamada geçirilen süre: sayfa görünürken dakikada bir sinyal (yanıtta okunmamış sayıları da gelir) ── */
let pingTimer = null;
function ping() {
  if (!state.user || document.visibilityState !== 'visible') return;
  api('/activity/ping', { method: 'POST', body: { date: todayStr() } }).then(setCounts).catch(() => {});
}
function startActivityPing() {
  if (pingTimer) return;
  ping();
  pingTimer = setInterval(ping, 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ping(); });
}

/* ── Üst çubuk: aşağı kaydırınca gizlen, yukarı kaydırınca geri gel ── */
const topbar = document.getElementById('topbar');
let lastY = window.scrollY;
let ticking = false;
function setTopbarHidden(hidden) {
  topbar.classList.toggle('is-hidden', hidden);
  document.body.classList.toggle('topbar-hidden', hidden);
}
function showTopbar() {
  setTopbarHidden(false);
  lastY = window.scrollY;
}
function onScroll() {
  const y = Math.max(0, window.scrollY);
  const delta = y - lastY;
  topbar.classList.toggle('is-scrolled', y > 4);
  if (y < 72) setTopbarHidden(false);
  else if (delta > 6 && !topbar.contains(document.activeElement)) setTopbarHidden(true);
  else if (delta < -6) setTopbarHidden(false);
  if (Math.abs(delta) > 6 || y < 72) lastY = y;
  ticking = false;
}
window.addEventListener('scroll', () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(onScroll);
  }
}, { passive: true });
topbar.addEventListener('focusin', () => setTopbarHidden(false));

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
