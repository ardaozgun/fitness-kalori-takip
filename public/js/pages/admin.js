/**
 * Yönetim paneli (yalnızca site yöneticisi): tüm üyeler ve her üyenin verileri. Salt okunur.
 */
import { api } from '../api.js';
import {
  h, mount, MEALS, todayStr, addDays, fmt0, fmt1, fmtShortDate, fmtFullDate, relativeDay, stat, alertBox, loading,
  memberNo, errorToast, progressBar, formatPhone, fmtDuration, confirmDialog, toast, icon, emptyState, formDialog, field, iconTile,
} from '../ui.js';

const GOALS = { lose: 'Kilo vermek', maintain: 'Kiloyu korumak', gain: 'Kilo almak' };
const GENDERS = { male: 'Erkek', female: 'Kadın' };
const ACTIVITY = { sedentary: 'Hareketsiz', light: 'Az hareketli', moderate: 'Orta hareketli', active: 'Çok hareketli', very_active: 'Aşırı hareketli' };
const INSIGHT_ICON = { good: '✅', warn: '⚠️', info: '💡' };
const dateTime = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDateTime = (iso) => (iso ? dateTime.format(new Date(iso)) : '—');
const KIND = { register: 'Kayıt', login: 'Giriş', password: 'Şifre değişikliği' };
/** Uzun metinler (e-posta, telefon) için küçük yazılı kutu */
function textStat(label, value) {
  const el = stat(label, value);
  el.classList.add('stat-text');
  return el;
}
/** "3 dk önce", "2 sa önce", yoksa tarih */
function ago(iso) {
  if (!iso) return '—';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 90) return 'Şu an çevrimiçi';
  if (diff < 3600) return `${Math.round(diff / 60)} dk önce`;
  if (diff < 86400) return `${Math.round(diff / 3600)} sa önce`;
  if (diff < 7 * 86400) return `${Math.round(diff / 86400)} gün önce`;
  return fmtDateTime(iso);
}
const weekdayShort = new Intl.DateTimeFormat('tr-TR', { weekday: 'short', timeZone: 'UTC' });

export async function render(root, ctx) {
  if (!ctx.user.is_admin) {
    mount(root, h('div', { class: 'card' }, emptyState('lock', 'Bu sayfa yalnızca site yöneticisine açık.')));
    return undefined;
  }
  const id = Number(ctx.params.uye);
  if (id) return renderMember(root, ctx, id);
  return renderList(root, ctx);
}

/* ─────────────────────────── Üye listesi ─────────────────────────── */

async function renderList(root, ctx) {
  mount(root, loading('Üyeler yükleniyor…'));
  const [data, tgInfo, anns] = await Promise.all([
    api(`/admin/users?today=${todayStr()}`),
    api('/admin/telegram').catch(() => ({ enabled: false })),
    api('/admin/announcements').catch(() => ({ announcements: [] })),
  ]);
  const t = data.totals;
  const search = h('input', { type: 'search', placeholder: 'Ad, e-posta, telefon ya da üye no ile ara…', autocomplete: 'off', 'aria-label': 'Üye ara' });
  const tbody = h('tbody');

  function draw() {
    const q = search.value.trim().toLocaleLowerCase('tr').replace(/^#/, '');
    const rows = data.users.filter((u) => !q
      || u.name.toLocaleLowerCase('tr').includes(q)
      || u.email.toLowerCase().includes(q)
      || (u.phone || '').includes(q.replace(/\D/g, '') || '¤')
      || String(u.member_no).padStart(3, '0').includes(q));
    tbody.replaceChildren(...(rows.length ? rows.map((u) => h('tr', {
      class: `clickable${u.banned_at ? ' banned-row' : ''}`, tabindex: '0',
      onclick: () => ctx.navigate(`/yonetim?uye=${u.id}`),
      onkeydown: (e) => { if (e.key === 'Enter') ctx.navigate(`/yonetim?uye=${u.id}`); },
    },
    h('td', { class: 'num' }, h('b', {}, memberNo(u.member_no))),
    h('td', {}, u.local ? 'Girişsiz mod kullanıcısı' : u.name,
      u.is_admin ? h('span', { class: 'badge info', style: { marginLeft: '6px' } }, 'Yönetici') : null,
      u.banned_at ? h('span', { class: 'badge danger', style: { marginLeft: '6px' }, title: u.ban_reason || '' }, 'Banlı') : null,
      Number(u.chat_muted) ? h('span', { class: 'badge warn', style: { marginLeft: '6px' }, title: 'Mesaj gönderemez' }, 'Mesaj kapalı') : null,
      Number(u.friend_requests_blocked) ? h('span', { class: 'badge warn', style: { marginLeft: '6px' }, title: 'Arkadaşlık isteği gönderemez' }, 'İstek kapalı') : null,
      Number(u.hidden_from_directory) ? h('span', { class: 'badge', style: { marginLeft: '6px' }, title: 'Tüm üyeler listesinde görünmez' }, 'Gizli') : null,
      u.telegram_linked ? h('span', { class: 'badge', style: { marginLeft: '6px' }, title: 'Telegram bağlı' }, icon('send')) : null,
      u.demo ? h('span', { class: 'badge warn', style: { marginLeft: '6px' } }, 'Demo') : null),
    h('td', { class: 'num' }, formatPhone(u.phone) || '—'),
    h('td', {}, u.local ? '—' : u.email),
    h('td', {}, ago(u.last_seen_at)),
    h('td', { class: 'num' }, u.active_seconds ? fmtDuration(u.active_seconds) : '—'),
    h('td', {}, u.last_device || '—'),
    h('td', {}, fmtDateTime(u.created_at)),
    h('td', {}, u.last_entry_date ? relativeDay(u.last_entry_date) : '—'),
    h('td', { class: 'num' }, fmt0(u.logged_days)),
    h('td', { class: 'num' }, u.last_weight_kg ? `${fmt1(u.last_weight_kg)} kg` : '—'),
    h('td', { class: 'num' }, fmt0(u.workout_count)),
    h('td', {}, u.last_workout_date ? relativeDay(u.last_workout_date) : '—'),
    h('td', { class: 'num' }, fmt0(u.program_count)),
    h('td', { class: 'num' }, fmt0(u.friend_count)),
    h('td', { class: 'num' }, fmt0(u.messages_sent)),
    h('td', { class: 'num' }, u.last_steps != null ? fmt0(u.last_steps) : '—'),
    h('td', { class: 'num' }, fmt0(u.photo_count)),
    h('td', {}, [GENDERS[u.gender], u.age ? `${u.age} yaş` : null, u.height_cm ? `${fmt0(u.height_cm)} cm` : null].filter(Boolean).join(' · ') || '—'),
    h('td', {}, GOALS[u.goal] || '—', u.target_weight_kg ? ` (${fmt1(u.target_weight_kg)} kg)` : ''),
    h('td', {}, h('span', { class: 'link' }, 'Görüntüle →'))))
      : [h('tr', {}, h('td', { colspan: '21', class: 'muted' }, 'Eşleşen üye yok.'))]));
  }
  search.addEventListener('input', draw);
  draw();

  /* ── demo hesaplar ── */
  const demoCount = data.users.filter((u) => u.demo).length;
  async function deleteDemos() {
    if (!(await confirmDialog(`${demoCount} demo hesap ve tüm verileri silinsin mi? Gerçek üyelere dokunulmaz.`, { okText: 'Sil', danger: true }))) return;
    try {
      const res = await api('/admin/demo-users', { method: 'DELETE' });
      toast(`${res.deleted} demo hesap silindi`);
      ctx.navigate('/yonetim');
    } catch (err) {
      errorToast(err);
    }
  }


  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Yönetim'), h('p', { class: 'muted' }, 'Tüm üyeler ve verileri. Bu sayfayı yalnızca sen görebilirsin.')),
      h('div', { class: 'row' },
        demoCount ? h('button', { class: 'btn btn-sm btn-ghost btn-danger', type: 'button', onclick: deleteDemos }, `Demo hesapları sil (${demoCount})`) : null)),
    h('div', { class: 'stack' },
      broadcastCard(ctx, anns.announcements, tgInfo),
      telegramAdminCard(ctx, tgInfo),
      h('div', { class: 'card' },
        h('div', { class: 'stat-tiles' },
          stat('Toplam üye', fmt0(t.users)),
          stat('Son 7 günde giren', fmt0(t.visitors_7d), null, `Toplam ${fmtDuration(t.minutes_7d * 60)} kullanım`),
          stat('Son 7 günde kayıt giren', fmt0(t.active_7d), null, 'Yemek kaydı giren üye'),
          stat('Toplam yemek kaydı', fmt0(t.entries)),
          stat('Kayıtlı menü', fmt0(t.menus)),
          stat('Vücut ölçümü', fmt0(t.body)),
          stat('Antrenman kaydı', fmt0(t.workouts)),
          stat('Arkadaşlık', fmt0(t.friendships)),
          stat('Mesaj', fmt0(t.messages), null, 'İçerikler gösterilmez'))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Üyeler'), h('span', { class: 'sub' }, 'Bir üyeye tıkla, tüm verilerini gör')),
        search,
        h('div', { class: 'table-wrap', style: { marginTop: '12px' } },
          h('table', { class: 'admin-table' },
            h('thead', {}, h('tr', {},
              ...['No', 'Ad', 'Telefon', 'E-posta', 'Son görülme', 'Toplam süre', 'Son cihaz', 'Kayıt tarihi', 'Son yemek kaydı', 'Kayıtlı gün', 'Son kilo', 'Antrenman', 'Son antrenman', 'Program', 'Arkadaş', 'Mesaj', 'Son adım', 'Form foto', 'Bilgiler', 'Hedef', ''].map((x) => h('th', {}, x)))),
            tbody))),
      productsCard(ctx)));
  setTimeout(() => search.focus(), 0);
  return undefined;
}

/* ─────────────────────────── Üye ayrıntısı ─────────────────────────── */

async function renderMember(root, ctx, id) {
  mount(root, loading('Üye bilgileri yükleniyor…'));
  const today = todayStr();
  let data;
  try {
    data = await api(`/admin/users/${id}?today=${today}`);
  } catch (err) {
    mount(root, h('a', { class: 'back-link', href: '#/yonetim' }, icon('arrow-left'), 'Tüm üyeler'), alertBox('danger', null, err.message));
    return undefined;
  }
  const { user, profile: p, targets: t, body, menus, custom_foods: customFoods, analytics: a, usage, logins, sessions, workouts = [], programs = [], friends = [], messages = { sent: 0, received: 0 }, privacy, steps, progress_photo_count: photoCount = 0, schedule, periods } = data;

  /* ── hesap ve kullanım ── */
  const maxDay = Math.max(60, ...usage.daily.map((d) => d.seconds));
  const usageCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Hesap ve kullanım'), h('span', { class: 'sub' }, `Son görülme: ${ago(usage.last_seen_at)}`)),
    h('div', { class: 'stat-tiles' },
      textStat('Telefon', formatPhone(user.phone) || '—'),
      textStat('E-posta', user.local ? '—' : user.email),
      stat('Bugün', fmtDuration(usage.today_seconds)),
      stat('Son 7 gün', fmtDuration(usage.week_seconds)),
      stat('Son 30 gün', fmtDuration(usage.month_seconds)),
      stat('Toplam süre', fmtDuration(usage.total_seconds), null, `${usage.active_days} farklı günde`),
      stat('Giriş sayısı', fmt0(logins.length), null, logins.length >= 50 ? 'Son 50 gösteriliyor' : null)),
    h('div', { class: 'small muted', style: { margin: '16px 0 6px' } }, 'Son 14 gün, günlük kullanım (dakika)'),
    h('div', { class: 'mini-bars', role: 'img', 'aria-label': 'Son 14 günün günlük kullanım süreleri' }, usage.daily.map((d) => h('div', {
      class: 'mini-bar', title: `${fmtFullDate(d.date)}: ${fmtDuration(d.seconds)}`,
    },
    h('span', { class: 'v num' }, d.seconds ? Math.round(d.seconds / 60) : ''),
    h('i', { style: { height: `${Math.max(2, (d.seconds / maxDay) * 64)}px` } }),
    h('span', { class: 'd' }, fmtShortDate(d.date).split(' ')[0])))),
    h('div', { class: 'grid grid-2', style: { marginTop: '16px' } },
      h('div', {},
        h('h3', { style: { marginBottom: '8px' } }, `Açık oturumlar (${sessions.length})`),
        sessions.length ? h('div', { class: 'split-list' }, sessions.map((x) => h('div', { class: 'item' },
          h('span', { class: 'label' }, x.device || 'Bilinmeyen cihaz'),
          h('span', { class: 'small muted' }, ago(x.last_seen_at))))) : h('p', { class: 'small muted' }, 'Açık oturum yok.')),
      h('div', {},
        h('h3', { style: { marginBottom: '8px' } }, 'Giriş geçmişi'),
        logins.length ? h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Tarih'), h('th', {}, 'İşlem'), h('th', {}, 'Cihaz'))),
          h('tbody', {}, logins.map((l) => h('tr', { title: l.user_agent || '' },
            h('td', {}, fmtDateTime(l.created_at)), h('td', {}, KIND[l.kind] || l.kind), h('td', {}, l.device || '—')))))) : h('p', { class: 'small muted' }, 'Kayıt yok.'))));

  /* ── profil ── */
  const profileCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Profil ve hedefler'), p.updated_at ? h('span', { class: 'sub' }, `Güncelleme: ${fmtDateTime(p.updated_at)}`) : null),
    h('div', { class: 'stat-tiles' },
      stat('Cinsiyet', GENDERS[p.gender] || '—'),
      stat('Yaş', fmt0(t.age)),
      stat('Boy', p.height_cm ? fmt0(p.height_cm) : '—', p.height_cm ? 'cm' : null),
      stat('Güncel kilo', fmt1(t.weight_kg), t.weight_kg ? 'kg' : null),
      stat('Yağ oranı', t.body_fat_pct ? `%${fmt1(t.body_fat_pct)}` : '—', null, t.body_fat_category),
      stat('VKİ', fmt1(t.bmi), null, t.bmi_category),
      stat('Hedef', GOALS[p.goal] || '—', null, p.target_weight_kg ? `Hedef kilo ${fmt1(p.target_weight_kg)} kg` : null),
      stat('Aktivite', ACTIVITY[p.activity_level] || '—'),
      stat('Kalori hedefi', fmt0(t.calorie_goal), 'kcal', t.calorie_goal_is_custom ? 'Elle belirlenmiş' : 'Otomatik'),
      stat('BMR / TDEE', t.bmr ? `${fmt0(t.bmr)} / ${fmt0(t.tdee)}` : '—', t.bmr ? 'kcal' : null),
      stat('Makro hedefi', `${fmt0(t.protein_g)} / ${fmt0(t.carbs_g)} / ${fmt0(t.fat_g)}`, 'g', 'Protein / Karb. / Yağ')));

  /* ── 30 gün özeti ── */
  const w = a.weight;
  const summaryCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Son 30 gün'), h('span', { class: 'sub' }, `${fmtShortDate(a.range.start)} – ${fmtShortDate(a.range.end)}`)),
    h('div', { class: 'stat-tiles' },
      stat('Kayıtlı gün', `${a.logged_days}/30`, null, a.streak ? `${a.streak} günlük seri` : null),
      stat('Ortalama kalori', fmt0(a.averages?.kcal), a.averages ? 'kcal/gün' : null),
      stat('Ortalama protein', fmt0(a.averages?.protein), a.averages ? 'g/gün' : null),
      stat('Hedefte geçen gün', a.logged_days ? `%${Math.round((a.adherence.on_target / a.logged_days) * 100)}` : '—'),
      stat('Kilo değişimi', w ? `${w.change > 0 ? '+' : ''}${fmt1(w.change)}` : '—', w ? 'kg' : null, w ? `${fmt1(w.start)} → ${fmt1(w.current)} kg` : null),
      stat('Haftalık hız', w?.weekly_rate != null ? `${w.weekly_rate > 0 ? '+' : ''}${fmt1(w.weekly_rate)}` : '—', w?.weekly_rate != null ? 'kg/hafta' : null)),
    a.top_foods.length ? h('p', { class: 'small muted', style: { marginTop: '12px' } },
      'En çok kalori: ', a.top_foods.map((f) => `${f.name} (${fmt0(f.kcal)} kcal)`).join(', ')) : null,
    a.insights.length ? h('div', { class: 'insights', style: { marginTop: '12px' } },
      a.insights.map((i) => alertBox(i.type === 'warn' ? 'warn' : i.type === 'good' ? 'good' : 'info', INSIGHT_ICON[i.type], i.text))) : null);

  /* ── günlük (tarih tarih) ── */
  let date = today;
  const dayCard = h('div', { class: 'card' });
  async function drawDay() {
    dayCard.replaceChildren(loading('Gün yükleniyor…'));
    try {
      const [day, strip] = await Promise.all([
        api(`/admin/users/${id}/day?date=${date}`),
        api(`/admin/users/${id}/days?end=${date >= addDays(today, -13) ? today : [addDays(date, 6), today].sort()[0]}&days=14`),
      ]);
      const photos = new Map(day.photos.map((ph) => [ph.id, ph.data_url]));
      const go = (d) => { if (d && d <= today) { date = d; drawDay(); } };
      dayCard.replaceChildren(
        h('div', { class: 'card-head' }, h('h2', {}, 'Yedikleri'), h('span', { class: 'sub' }, `${relativeDay(date)} · ${fmtFullDate(date)}`)),
        h('div', { class: 'date-nav' },
          h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Önceki gün', onclick: () => go(addDays(date, -1)) }, icon('chevron-left')),
          h('input', { type: 'date', value: date, max: today, 'aria-label': 'Tarih seç', onchange: (e) => go(e.target.value) }),
          h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Sonraki gün', disabled: date >= today, onclick: () => go(addDays(date, 1)) }, icon('chevron-right'))),
        h('div', { class: 'day-strip' }, strip.days.map((d) => h('button', {
          type: 'button', class: `day-chip${d.date === date ? ' active' : ''}`, onclick: () => go(d.date),
        },
        h('span', { class: 'wd' }, d.date === today ? 'Bugün' : weekdayShort.format(new Date(`${d.date}T00:00:00Z`))),
        h('span', { class: 'dm' }, fmtShortDate(d.date)),
        h('span', { class: 'kc' }, d.count ? fmt0(d.kcal) : '—')))),
        h('div', { style: { margin: '14px 0 6px' } },
          h('b', {}, `${fmt0(day.totals.kcal)} / ${fmt0(day.targets.calorie_goal)} kcal`),
          h('span', { class: 'small muted' }, ` · P ${fmt0(day.totals.protein_g)} g · K ${fmt0(day.totals.carbs_g)} g · Y ${fmt0(day.totals.fat_g)} g`)),
        progressBar(day.totals.kcal, day.targets.calorie_goal, 'var(--brand)'),
        ...MEALS.map((m) => {
          const list = day.entries.filter((e) => e.meal === m.key);
          const mealPhotos = [...new Set(list.map((e) => e.photo_id).filter(Boolean))].map((pid) => photos.get(pid)).filter(Boolean);
          return h('div', { class: 'admin-meal' },
            h('div', { class: 'row' }, h('span', { class: `ico-tile sm tone-${m.tone}` }, icon(m.icon)), h('b', {}, m.label), h('span', { class: 'spacer' }),
              h('span', { class: 'num small' }, list.length ? `${fmt0(list.reduce((s, e) => s + e.kcal, 0))} kcal` : '')),
            mealPhotos.length ? h('div', { class: 'thumbs' }, mealPhotos.map((src) => h('img', { src, alt: `${m.label} fotoğrafı` }))) : null,
            list.length
              ? list.map((e) => h('div', { class: 'entry' },
                h('div', { class: 'info' },
                  h('div', { class: 'name' }, e.name),
                  h('div', { class: 'meta num' }, `${e.portion_label && !/^\d+([.,]\d+)? g$/.test(e.portion_label) ? `${e.portion_label} · ` : ''}${fmt0(e.grams)} g · P ${fmt1(e.protein_g)} · K ${fmt1(e.carbs_g)} · Y ${fmt1(e.fat_g)}`)),
                h('span', { class: 'kcal num' }, `${fmt0(e.kcal)} kcal`)))
              : h('p', { class: 'small muted' }, 'Kayıt yok.'));
        }));
    } catch (err) {
      dayCard.replaceChildren(alertBox('danger', null, err.message));
      errorToast(err);
    }
  }

  /* ── antrenman ve sosyal ── */
  const fitnessCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Antrenman ve arkadaşlar'), h('span', { class: 'sub' }, `${workouts.length} antrenman (son 30) · ${programs.length} program`)),
    h('div', { class: 'stat-tiles' },
      stat('Arkadaş', fmt0(friends.length), null, friends.length ? friends.slice(0, 4).map((f) => f.name).join(', ') : null),
      stat('Gönderilen mesaj', fmt0(messages.sent)),
      stat('Alınan mesaj', fmt0(messages.received), null, 'İçerikler gösterilmez'),
      steps ? stat('Adım (7 gün ort.)', steps.avg_7 != null ? fmt0(steps.avg_7) : '—', null, `Hedef ${fmt0(steps.goal)}`) : null,
      stat('Form fotoğrafı', fmt0(photoCount), null, 'Yalnızca sayısı gösterilir'),
      schedule ? textStat('Haftalık plan', schedule.has_plan ? schedule.days.map((d) => `${d.label.slice(0, 3)}: ${d.day_name || '—'}`).join(' · ') : 'Plan yok') : null,
      periods ? textStat('Forma girme dönemi', periods.active ? `Sürüyor: ${periods.active.day_number}/${periods.active.total_days}. gün` : periods.latest_finished ? `Son dönem ${fmtShortDate(periods.latest_finished.end_date)} bitti` : 'Hiç başlamadı') : null,
      privacy ? textStat('Paylaşım', [privacy.share_meals ? 'öğünler' : null, privacy.share_workouts ? 'antrenmanlar' : null, privacy.share_weight ? 'kilo' : null].filter(Boolean).join(', ') || 'Hiçbir şey') : null),
    workouts.length ? h('div', { class: 'table-wrap', style: { marginTop: '14px' } }, h('table', {},
      h('thead', {}, h('tr', {}, ...['Tarih', 'Antrenman', 'Hareketler', 'Set', 'Hacim', 'Süre'].map((x) => h('th', { class: ['Set', 'Hacim', 'Süre'].includes(x) ? 'num' : '' }, x)))),
      h('tbody', {}, workouts.map((w) => h('tr', {},
        h('td', {}, fmtShortDate(w.date)),
        h('td', {}, w.day_name || w.program_name || 'Serbest'),
        h('td', { style: { whiteSpace: 'normal', minWidth: '220px' } }, w.exercise_names.join(', ')),
        h('td', { class: 'num' }, fmt0(w.set_count)),
        h('td', { class: 'num' }, w.volume_kg ? `${fmt0(w.volume_kg)} kg` : '—'),
        h('td', { class: 'num' }, w.duration_min ? `${w.duration_min} dk` : '—')))))) : h('p', { class: 'small muted', style: { marginTop: '12px' } }, 'Antrenman kaydı yok.'),
    programs.length ? h('p', { class: 'small muted', style: { marginTop: '12px' } }, 'Programları: ', programs.map((x) => `${x.name} (${x.days.length} gün)`).join(' · ')) : null);

  /* ── ölçümler ── */
  const bodyCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Vücut ölçümleri'), h('span', { class: 'sub' }, `${body.length} ölçüm`)),
    body.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ...['Tarih', 'Kilo', 'Yağ %', 'VKİ', 'Yağsız', 'Kas', 'Bel', 'Kalça', 'Boyun', 'Not'].map((x) => h('th', { class: x === 'Tarih' || x === 'Not' ? '' : 'num' }, x)))),
      h('tbody', {}, body.slice(0, 60).map((r) => h('tr', {},
        h('td', {}, fmtShortDate(r.date)),
        h('td', { class: 'num' }, fmt1(r.weight_kg)),
        h('td', { class: 'num' }, r.body_fat_pct ? fmt1(r.body_fat_pct) : r.navy_body_fat_pct ? `~${fmt1(r.navy_body_fat_pct)}` : '—'),
        h('td', { class: 'num' }, fmt1(r.bmi)),
        h('td', { class: 'num' }, fmt1(r.lean_mass_kg)),
        h('td', { class: 'num' }, fmt1(r.muscle_mass_kg)),
        h('td', { class: 'num' }, fmt1(r.waist_cm)),
        h('td', { class: 'num' }, fmt1(r.hip_cm)),
        h('td', { class: 'num' }, fmt1(r.neck_cm)),
        h('td', {}, r.note || '')))))) : h('p', { class: 'small muted' }, 'Ölçüm yok.'));

  /* ── menüler ve özel besinler ── */
  const menusCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Menüleri'), h('span', { class: 'sub' }, `${menus.length} menü`)),
    menus.length ? h('div', { class: 'stack', style: { gap: '10px' } }, menus.map((m) => h('div', {},
      h('b', {}, m.name), h('span', { class: 'small muted' }, ` · ${fmt0(m.totals.kcal)} kcal · ${fmt0(m.totals.grams)} g`),
      h('div', { class: 'small muted' }, m.items.map((i) => `${i.name} ${fmt0(i.grams)} g`).join(' · '))))) : h('p', { class: 'small muted' }, 'Menü yok.'),
    customFoods.length ? h('div', { style: { marginTop: '14px' } },
      h('b', {}, 'Özel besinleri'),
      h('div', { class: 'small muted' }, customFoods.map((f) => `${f.name} (${fmt0(f.per100.kcal)} kcal/100 g)`).join(' · '))) : null);

  mount(root,
    h('a', { href: '#/yonetim', class: 'back-link' }, icon('arrow-left'), 'Tüm üyeler'),
    h('div', { class: 'page-head', style: { marginTop: '8px' } },
      h('div', {},
        h('h1', {}, `${memberNo(user.member_no)} · ${user.local ? 'Girişsiz mod kullanıcısı' : user.name}`,
          user.is_admin ? h('span', { class: 'badge info', style: { marginLeft: '8px', verticalAlign: 'middle' } }, 'Yönetici') : null),
        h('p', { class: 'muted' }, user.local ? 'Giriş kapalıyken kullanılan ortak hesap' : [user.email, formatPhone(user.phone)].filter(Boolean).join(' · '), ` · Kayıt: ${fmtDateTime(user.created_at)}`)),
      h('span', { class: 'badge' }, icon('eye'), 'Veriler salt okunur')),
    user.banned_at ? alertBox('danger', null, h('b', {}, 'Bu üye banlı. '), `${fmtDateTime(user.banned_at)} tarihinde banlandı.${user.ban_reason ? ` Sebep: ${user.ban_reason}` : ''} Giriş yapamaz, diğer üyelerin listelerinde görünmez.`) : null,
    h('div', { class: 'stack', style: { marginTop: user.banned_at ? '16px' : 0 } }, manageCard(ctx, user), usageCard, profileCard, fitnessCard, summaryCard, dayCard, bodyCard, menusCard));
  drawDay();
  return undefined;
}

/* ─────────────────────────── Ban ─────────────────────────── */
function banUser(ctx, user) {
  const reason = h('input', { maxlength: '300', placeholder: 'İsteğe bağlı: ör. uygunsuz mesajlar' });
  formDialog(`${user.name} banlansın mı?`, h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Banlanan üye hemen tüm cihazlardan çıkarılır, tekrar giriş yapamaz ve diğer üyelerin listelerinde görünmez. Verileri silinmez; banı istediğin zaman kaldırabilirsin.'),
    field('Sebep (üyeye giriş yaparken gösterilir)', reason)), {
    okText: 'Banla',
    async onSubmit() {
      try {
        await api(`/admin/users/${user.id}/ban`, { method: 'POST', body: { reason: reason.value } });
        toast(`${user.name} banlandı`);
        ctx.navigate(`/yonetim?uye=${user.id}&keepScroll=1`);
        return true;
      } catch (err) {
        errorToast(err);
        return false;
      }
    },
  });
}

async function unbanUser(ctx, user) {
  if (!(await confirmDialog(`${user.name} kullanıcısının banı kaldırılsın mı?`, { okText: 'Banı kaldır' }))) return;
  try {
    await api(`/admin/users/${user.id}/unban`, { method: 'POST' });
    toast('Ban kaldırıldı');
    ctx.navigate(`/yonetim?uye=${user.id}&keepScroll=1`);
  } catch (err) {
    errorToast(err);
  }
}

/* ─────────────────────────── Herkese duyuru ─────────────────────────── */
function broadcastCard(ctx, announcements, tgInfo) {
  const body = h('textarea', { maxlength: '1000', placeholder: 'Tüm üyelere duyuru yaz… (Panel sayfasının en üstünde görünür)', style: { minHeight: '84px' } });
  const tgBox = h('input', { type: 'checkbox' });
  const send = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('send'), 'Herkese gönder');
  const form = h('form', { class: 'stack-sm' },
    body,
    h('div', { class: 'row', style: { justifyContent: 'space-between' } },
      tgInfo.enabled ? h('label', { class: 'row nowrap small', style: { gap: '8px', cursor: 'pointer' } }, tgBox, `Telegram'a da gönder (${fmt0(tgInfo.linked_users || 0)} bağlı üye)`) : h('span', { class: 'small muted' }, 'Telegram botu ayarlanınca oraya da gönderebilirsin.'),
      send));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (body.value.trim().length < 2) return toast('Duyuru metni yaz.', 'error');
    if (!(await confirmDialog('Bu duyuru tüm üyelere gösterilsin mi?', { okText: 'Gönder' }))) return;
    send.disabled = true;
    try {
      const res = await api('/admin/announcements', { method: 'POST', body: { body: body.value, telegram: tgBox.checked } });
      toast(`Duyuru yayınlandı${tgBox.checked ? ` · Telegram'da ${res.telegram_sent} kişiye gitti` : ''}`);
      ctx.navigate('/yonetim?keepScroll=1');
    } catch (err) {
      errorToast(err);
      send.disabled = false;
    }
  });
  const list = announcements.slice(0, 5);
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('bell', 'amber', 'sm'), h('div', {}, h('h2', {}, 'Herkese duyuru'), h('div', { class: 'sub' }, 'Üyeler Panel\'in en üstünde görür, kapatana kadar kalır')))),
    form,
    list.length ? h('div', { style: { marginTop: '14px' } }, list.map((a) => h('div', { class: 'period-hist' },
      h('div', { class: 'info' }, h('div', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, a.body),
        h('div', { class: 'meta' }, `${fmtDateTime(a.created_at)} · ${a.reads} kişi kapattı`)),
      a.active
        ? h('button', {
          class: 'btn btn-sm btn-ghost', type: 'button',
          onclick: async () => {
            try {
              await api(`/admin/announcements/${a.id}`, { method: 'DELETE' });
              toast('Duyuru kaldırıldı');
              ctx.navigate('/yonetim?keepScroll=1');
            } catch (err) {
              errorToast(err);
            }
          },
        }, 'Kaldır')
        : h('span', { class: 'badge' }, 'Kaldırıldı')))) : null);
}

/* ─────────────────────────── Barkodlu ürünler ─────────────────────────── */
/** Üyelerin barkod okutup eklediği ürünler (herkese açık liste): hatalı olanı silmek için */
function productsCard(ctx) {
  const body = h('div', {}, loading('Ürünler yükleniyor…'));
  const card = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('scan-barcode', 'brand', 'sm'),
      h('div', {}, h('h2', {}, 'Barkodlu ürünler'), h('div', { class: 'sub' }, 'Okutulan ürünler herkesin listesinde çıkar. Değerleri yanlış girilen ürünü buradan sil.')))),
    body);
  api('/admin/products').then(({ products, total, by_users: byUsers, builtin }) => {
    const builtinNote = builtin ? `Siteye gömülü ${fmt0(builtin)} Türkiye ürünü barkodla ve isimle her zaman bulunur. ` : '';
    if (!products.length) {
      body.replaceChildren(h('p', { class: 'small muted' }, `${builtinNote}Listede olmayan bir barkodu henüz kimse okutmadı.`));
      return;
    }
    body.replaceChildren(
      h('p', { class: 'small muted' }, `${builtinNote}Okutulup eklenen ${fmt0(total)} ürün: ${fmt0(byUsers)} tanesini üyeler ekledi (listeden eşleyerek ya da etiketten), diğerleri Open Food Facts'ten canlı geldi.`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'admin-table' },
        h('thead', {}, h('tr', {}, ...['Ürün', 'Barkod', '100 g', 'Kaynak', 'Ekleyen', 'Tarih', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, products.map((p) => h('tr', {},
          h('td', {}, p.brand ? `${p.brand} · ` : '', p.name),
          h('td', { class: 'small' }, p.barcode),
          h('td', {}, `${fmt0(p.kcal)} kcal`),
          h('td', {}, p.source === 'user' ? h('span', { class: 'badge warn' }, 'etiketten girildi')
            : p.source === 'match' ? h('span', { class: 'badge' }, 'listeden eşlendi') : h('span', { class: 'badge info' }, 'Open Food Facts')),
          h('td', { class: 'small' }, p.user_name ? `${p.user_name}${p.member_no ? ` (${memberNo(p.member_no)})` : ''}` : '—'),
          h('td', { class: 'small' }, fmtDateTime(p.created_at)),
          h('td', {}, h('button', {
            class: 'btn btn-sm btn-ghost btn-danger', type: 'button',
            onclick: async () => {
              if (!(await confirmDialog(`"${p.name}" ürünü silinsin mi? Okutulunca yeniden aranır.`, { okText: 'Sil', danger: true }))) return;
              try {
                await api(`/admin/products/${p.barcode}`, { method: 'DELETE' });
                toast('Ürün silindi');
                card.replaceWith(productsCard(ctx));
              } catch (err) {
                errorToast(err);
              }
            },
          }, 'Sil'))))))));
  }).catch((err) => body.replaceChildren(alertBox('danger', '', err.message)));
  return card;
}

/* ─────────────────────────── Telegram kurulumu ─────────────────────────── */
function telegramAdminCard(ctx, info) {
  if (!info.enabled) {
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('send', 'blue', 'sm'), h('div', {}, h('h2', {}, 'Telegram botu'), h('div', { class: 'sub' }, 'Kapalı')))),
      h('ol', { class: 'small', style: { margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px' } },
        h('li', {}, 'Telegram\'da ', h('b', {}, '@BotFather'), '\'a yaz → /newbot → bota bir ad ve kullanıcı adı ver (sonu "bot" ile bitmeli) → verdiği token\'ı kopyala.'),
        h('li', {}, 'Vercel → projen → Settings → Environment Variables: ', h('code', {}, 'TELEGRAM_BOT_TOKEN'), ' = token, ', h('code', {}, 'CRON_SECRET'), ' = uzun rastgele bir metin.'),
        h('li', {}, 'Deployments → son yayının yanındaki ⋯ → Redeploy.'),
        h('li', {}, 'Bu sayfaya dönüp "Webhook\'u kur"a bas.')));
  }
  const wh = info.webhook || {};
  const ok = Boolean(wh.url) && !wh.needs_refresh;
  const setup = async () => {
    try {
      const res = await api('/admin/telegram/setup', { method: 'POST' });
      toast(`Webhook kuruldu: ${res.url}`);
      ctx.navigate('/yonetim?keepScroll=1');
    } catch (err) {
      errorToast(err);
    }
  };
  const test = async () => {
    try {
      const res = await api('/admin/telegram/test', { method: 'POST' });
      toast(res.result === 'sent' ? 'Adım sorusu Telegram\'ına gönderildi' : 'Gönderilemedi');
    } catch (err) {
      errorToast(err);
    }
  };
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' },
      h('div', { class: 'title-row' }, iconTile('send', 'blue', 'sm'), h('div', {}, h('h2', {}, `Telegram botu${info.bot_username ? ` · @${info.bot_username}` : ''}`),
        h('div', { class: 'sub' }, `${fmt0(info.linked_users)} üye bağlı · saat dilimi ${info.time_zone}`))),
      h('div', { class: 'row' },
        h('button', { class: `btn btn-sm${ok ? '' : ' btn-primary'}`, type: 'button', onclick: setup }, icon('refresh-cw'), ok ? 'Webhook\'u yenile' : 'Webhook\'u kur'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: test, title: 'Gece sorusunu şimdi kendi Telegram\'ına gönder' }, icon('footprints'), 'Bana şimdi sor'))),
    wh.needs_refresh ? h('div', { class: 'alert warn', style: { marginBottom: '12px' } }, h('span', { class: 'ico' }, icon('alert')),
      h('div', {}, h('b', {}, 'Yeni bot özellikleri için "Webhook\'u kur"a bir kez bas. '), 'Programdaki gün düğmeleri, yemek ve menü düğmeleri ancak böyle çalışır; komut menüsü (/) de güncellenir.')) : null,
    h('div', { class: 'stat-tiles' },
      textStat('Webhook', wh.needs_refresh ? 'Yenilenmeli' : ok ? 'Kurulu ✓' : 'Kurulmadı'),
      textStat('Gece sorusu (23:59)', info.cron_ready ? 'Hazır ✓' : 'CRON_SECRET eksik'),
      wh.last_error ? textStat('Son hata', wh.last_error) : null),
    h('p', { class: 'tiny muted', style: { marginTop: '10px' } }, 'Not: Vercel\'in ücretsiz planında zamanlanmış görev belirtilen saatte değil, o saat içinde (23:00–23:59 arası) çalışabilir.'));
}

/* ─────────────────────────── Yönetici işlemleri (üye detayı) ─────────────────────────── */
function manageCard(ctx, user) {
  const locked = user.is_admin || user.local;
  const reload = () => ctx.navigate(`/yonetim?uye=${user.id}&keepScroll=1`);
  const run = (fn, msg) => async () => {
    try {
      await fn();
      if (msg) toast(msg);
      reload();
    } catch (err) {
      errorToast(err);
    }
  };

  // kısıtlamalar (açık = izinli)
  const toggle = (key, title, desc, allowedNow) => {
    const input = h('input', { type: 'checkbox', role: 'switch', 'aria-label': title, disabled: locked });
    input.checked = allowedNow;
    input.addEventListener('change', async () => {
      try {
        const allowed = input.checked;
        // anahtarlar kısıtlamayı tutar (true = kapalı/gizli); düğme izni gösterir
        await api(`/admin/users/${user.id}/restrictions`, { method: 'PUT', body: { [key]: !allowed } });
        toast(allowed ? `${title}: açık` : `${title}: kapalı`);
      } catch (err) {
        input.checked = !input.checked;
        errorToast(err);
      }
    });
    return h('label', { class: 'switch' }, h('div', { class: 'txt' }, h('b', {}, title), h('span', {}, desc)), input);
  };

  // kişisel mesaj
  const sendNotice = () => {
    const body = h('textarea', { maxlength: '1000', placeholder: `${user.name} için mesajın…` });
    const tg = h('input', { type: 'checkbox' });
    formDialog(`${user.name} kişisine mesaj`, h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, 'Mesaj üyenin Panel sayfasının en üstünde "Yöneticiden mesaj" olarak görünür; okuyup kapatana kadar kalır.'),
      body,
      user.telegram_linked ? h('label', { class: 'row nowrap small', style: { gap: '8px', cursor: 'pointer' } }, tg, 'Telegram\'a da gönder') : null), {
      okText: 'Gönder',
      async onSubmit() {
        if (body.value.trim().length < 2) {
          toast('Mesaj yaz.', 'error');
          return false;
        }
        try {
          const res = await api(`/admin/users/${user.id}/notice`, { method: 'POST', body: { body: body.value, telegram: tg.checked } });
          toast(`Mesaj gönderildi${res.telegram_sent ? ' (Telegram\'a da)' : ''}`);
          reload();
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  };

  // şifre sıfırlama: geçici şifreyi göster
  const resetPassword = async () => {
    if (!(await confirmDialog(`${user.name} için yeni geçici şifre oluşturulsun mu? Eski şifresi çalışmaz ve tüm cihazlardan çıkış yapılır.`, { okText: 'Şifreyi sıfırla', danger: true }))) return;
    try {
      const { password } = await api(`/admin/users/${user.id}/reset-password`, { method: 'POST' });
      const dlg = h('dialog', { class: 'modal' });
      const close = () => { dlg.close(); dlg.remove(); };
      dlg.append(h('div', { class: 'modal-body' },
        h('h2', {}, 'Yeni geçici şifre'),
        h('p', { class: 'small muted' }, `Bu şifreyi ${user.name} kişisine ilet. Giriş yaptıktan sonra Profil → "Şifre değiştir"den kendi şifresini belirleyebilir. Bu pencere kapanınca şifre bir daha gösterilmez.`),
        h('div', { class: 'temp-pass num' }, password),
        h('div', { class: 'modal-actions' },
          h('button', {
            class: 'btn', type: 'button',
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(password);
                toast('Şifre kopyalandı');
              } catch {
                toast('Kopyalanamadı; elle yaz.', 'error');
              }
            },
          }, icon('copy'), 'Kopyala'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: close }, 'Tamam'))));
      dlg.addEventListener('cancel', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    } catch (err) {
      errorToast(err);
    }
  };

  // yönetici notu
  const note = h('textarea', { maxlength: '1000', placeholder: 'Sadece senin göreceğin not (ör. nereden tanıdık, hedefi…)', style: { minHeight: '64px' } });
  note.value = user.admin_note || '';
  const saveNote = h('button', {
    class: 'btn btn-sm', type: 'button',
    onclick: async () => {
      try {
        await api(`/admin/users/${user.id}/note`, { method: 'PUT', body: { note: note.value } });
        toast('Not kaydedildi');
      } catch (err) {
        errorToast(err);
      }
    },
  }, icon('save'), 'Notu kaydet');

  const notices = h('div', { class: 'small muted' });
  api(`/admin/users/${user.id}/notices`).then(({ notices: list }) => {
    if (!list.length) return;
    notices.replaceChildren(h('div', { class: 'section-title', style: { margin: '14px 0 6px' } }, 'Gönderdiğin mesajlar'),
      ...list.slice(0, 5).map((n) => h('div', { class: 'period-hist' },
        h('div', { class: 'info' }, h('div', { style: { whiteSpace: 'pre-wrap', color: 'var(--text)' } }, n.body),
          h('div', { class: 'meta' }, `${fmtDateTime(n.created_at)} · ${n.read_at ? `okundu (${fmtDateTime(n.read_at)})` : 'henüz okunmadı'}`)))));
  }).catch(() => {});

  return h('div', { class: 'card manage-card' },
    h('div', { class: 'card-head' },
      h('div', { class: 'title-row' }, iconTile('shield', 'brand', 'sm'), h('div', {}, h('h2', {}, 'Yönetici işlemleri'),
        h('div', { class: 'sub' }, locked ? 'Yönetici hesabına kısıtlama uygulanamaz' : 'Bu üyenin izinleri ve hesap işlemleri')))),
    h('div', { class: 'grid grid-2', style: { alignItems: 'start' } },
      h('div', {},
        toggle('chat_muted', 'Mesaj gönderebilir', 'Kapatırsan sohbette kimseye mesaj yazamaz (gelenleri okuyabilir).', !user.chat_muted),
        toggle('friend_requests_blocked', 'Arkadaşlık isteği gönderebilir', 'Kapatırsan kimseyi arkadaş olarak ekleyemez.', !user.friend_requests_blocked),
        toggle('hidden_from_directory', '"Tüm üyeler" listesinde görünsün', 'Kapatırsan diğer üyeler onu listede göremez.', !user.hidden_from_directory)),
      h('div', { class: 'stack-sm' },
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: sendNotice }, icon('message-circle'), 'Kişisel mesaj gönder'),
          locked ? null : h('button', { class: 'btn btn-sm', type: 'button', onclick: resetPassword }, icon('lock'), 'Şifreyi sıfırla'),
          locked ? null : h('button', {
            class: 'btn btn-sm', type: 'button',
            onclick: async () => {
              if (!(await confirmDialog(`${user.name} tüm cihazlardan çıkarılsın mı? Tekrar giriş yapması gerekecek.`, { okText: 'Çıkış yaptır' }))) return;
              run(async () => {
                const r = await api(`/admin/users/${user.id}/logout-all`, { method: 'POST' });
                toast(`${r.closed} oturum kapatıldı`);
              })();
            },
          }, icon('log-out'), 'Tüm cihazlardan çıkar'),
          user.telegram_linked ? h('button', {
            class: 'btn btn-sm', type: 'button',
            onclick: async () => {
              if (!(await confirmDialog('Bu üyenin Telegram bağlantısı kaldırılsın mı?', { okText: 'Kaldır' }))) return;
              run(() => api(`/admin/users/${user.id}/telegram-unlink`, { method: 'POST' }), 'Telegram bağlantısı kaldırıldı')();
            },
          }, icon('send'), 'Telegram bağlantısını kaldır') : null,
          locked ? null : user.banned_at
            ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => unbanUser(ctx, user) }, icon('rotate-ccw'), 'Banı kaldır')
            : h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: () => banUser(ctx, user) }, icon('user-x'), 'Banla')),
        h('div', { class: 'field', style: { marginTop: '6px' } }, h('span', {}, 'Yönetici notu (yalnızca sen görürsün)'), note),
        h('div', {}, saveNote))),
    notices);
}

