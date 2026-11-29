import { api } from '../api.js';
import {
  h, s, mount, fmt0, fmt1, signed, todayStr, MEALS, progressBar, stat, alertBox, fmtShortDate, addDays, fmtLongDate, memberNo,
  icon, iconTile, emptyState, exerciseAnim,
} from '../ui.js';
import { makeChart, axes, colors, referenceLine, chartsAvailable } from '../charts.js';

export function calorieRing(consumed, goal) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const ratio = goal > 0 ? consumed / goal : 0;
  const offset = c * (1 - Math.min(ratio, 1));
  const remaining = goal - consumed;
  return h('div', { class: `ring${ratio > 1.05 ? ' over' : ''}`, role: 'img', 'aria-label': `${fmt0(consumed)} / ${fmt0(goal)} kcal` },
    s('svg', { viewBox: '0 0 160 160' },
      s('circle', { class: 'track', cx: 80, cy: 80, r, fill: 'none', 'stroke-width': 12 }),
      s('circle', {
        class: 'value', cx: 80, cy: 80, r, fill: 'none', 'stroke-width': 12, 'stroke-linecap': 'round',
        'stroke-dasharray': c.toFixed(1), 'stroke-dashoffset': offset.toFixed(1),
      })),
    h('div', { class: 'ring-center' },
      h('div', { class: 'big num' }, fmt0(Math.abs(remaining))),
      h('div', { class: 'small muted' }, remaining >= 0 ? 'kcal kaldı' : 'kcal fazla')));
}

export function macroBars(totals, targets) {
  const rows = [
    ['Protein', totals.protein_g, targets.protein_g, 'var(--protein)'],
    ['Karbonhidrat', totals.carbs_g, targets.carbs_g, 'var(--carbs)'],
    ['Yağ', totals.fat_g, targets.fat_g, 'var(--fat)'],
    ['Lif', totals.fiber_g, targets.fiber_g, 'var(--fiber)'],
  ];
  return h('div', { class: 'macro-bars' }, rows.map(([label, val, target, color]) => h('div', { class: 'macro-bar' },
    h('div', { class: 'top' },
      h('span', { class: 'row', style: { gap: '6px' } }, h('span', { class: 'dot', style: { background: color } }), label),
      h('span', { class: 'num' }, h('b', {}, fmt0(val)), ` / ${fmt0(target)} g`)),
    progressBar(val, target, color))));
}

export async function render(root, ctx) {
  const today = todayStr();
  const [day, body, week, wstats, programs, recent] = await Promise.all([
    api(`/entries?date=${today}`),
    api('/body?limit=120'),
    api(`/analytics?days=7&end=${today}`),
    api(`/workouts/stats?today=${today}`),
    api('/workouts/programs'),
    api('/workouts/sessions?limit=5'),
  ]);
  const t = day.targets;
  const consumed = day.totals.kcal;
  const hour = new Date().getHours();
  const greet = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';

  const missing = t.missing?.length
    ? alertBox('info', null, 'Kişisel kalori hedefini hesaplayabilmemiz için profilinde eksikler var: ',
      h('b', {}, t.missing.join(', ')), '. ', h('a', { href: t.missing.includes('kilo') && t.missing.length === 1 ? '#/vucut' : '#/profil' }, 'Şimdi tamamla →'))
    : null;

  // sıradaki antrenman: en son kullanılan programın bir sonraki günü
  const { sessions } = recent;
  const lastWithProgram = sessions.find((x) => x.program_id && programs.programs.some((p) => p.id === x.program_id));
  const nextProgram = lastWithProgram ? programs.programs.find((p) => p.id === lastWithProgram.program_id) : programs.programs[0];
  let nextDayIdx = 0;
  if (nextProgram && lastWithProgram) {
    const idx = nextProgram.days.findIndex((d) => d.name === lastWithProgram.day_name);
    nextDayIdx = idx >= 0 ? (idx + 1) % nextProgram.days.length : 0;
  }
  const nextDay = nextProgram?.days[nextDayIdx];
  const trainedToday = sessions.some((x) => x.date === today);
  const tw = wstats.this_week;

  const hero = h('div', { class: 'hero' },
    h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
      h('div', {},
        h('h1', {}, `${greet}, ${ctx.user.name.split(' ')[0]} 👋`),
        h('p', { class: 'hero-sub' }, fmtLongDate(today), ctx.loginRequired && ctx.user.member_no ? ` · Üye ${memberNo(ctx.user.member_no)}` : '')),
      h('div', { class: 'row' },
        h('a', { class: 'btn white', href: '#/ekle' }, icon('plus'), 'Yemek ekle'),
        h('a', { class: 'btn', href: nextDay ? `#/antrenman/basla?program=${nextProgram.id}&day=${nextDayIdx}` : '#/antrenman/basla' }, icon('play'), 'Antrenman'))),
    h('div', { class: 'hero-stats' },
      h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Kalan kalori'), h('div', { class: 'v' }, fmt0(Math.max(0, t.calorie_goal - consumed)), h('small', {}, ' kcal'))),
      h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Bu hafta'), h('div', { class: 'v' }, fmt0(tw.sessions), h('small', {}, ' antrenman'))),
      h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Protein'), h('div', { class: 'v' }, fmt0(day.totals.protein_g), h('small', {}, ` / ${fmt0(t.protein_g)} g`))),
      week.streak ? h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Kayıt serisi'), h('div', { class: 'v' }, `${week.streak} 🔥`)) : null));

  const calorieCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('flame', 'orange', 'sm'), h('h2', {}, 'Bugünkü kalori')), h('a', { href: '#/ekle', class: 'small' }, 'Kalori sayfası →')),
    h('div', { class: 'ring-wrap' },
      calorieRing(consumed, t.calorie_goal),
      h('div', { class: 'ring-stats' },
        h('div', {}, h('div', { class: 'label' }, 'Hedef'), h('div', { class: 'val num' }, fmt0(t.calorie_goal))),
        h('div', {}, h('div', { class: 'label' }, 'Alınan'), h('div', { class: 'val num' }, fmt0(consumed))),
        h('div', {}, h('div', { class: 'label' }, 'Kalan'), h('div', { class: 'val num' }, fmt0(Math.max(0, t.calorie_goal - consumed)))),
        t.tdee ? h('div', { style: { gridColumn: '1 / -1' }, class: 'small muted' },
          `Günlük harcaman ≈ ${fmt0(t.tdee)} kcal · BMR ${fmt0(t.bmr)} kcal`) : null)),
    h('div', { class: 'divider' }),
    macroBars(day.totals, t));

  const workoutCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('dumbbell', 'brand', 'sm'), h('h2', {}, trainedToday ? 'Bugün antrenman yaptın 💪' : 'Sıradaki antrenman')),
      h('a', { href: '#/antrenman', class: 'small' }, 'Tümü →')),
    nextDay ? h('div', {},
      h('div', { class: 'small muted' }, nextProgram.name),
      h('div', { style: { fontWeight: 700, fontSize: '1.1rem', margin: '2px 0 10px' } }, nextDay.name),
      h('div', {}, nextDay.exercises.slice(0, 4).map((e) => h('div', { class: 'ex-row' },
        exerciseAnim(e.frames, { size: 'xs', alt: e.name }),
        h('div', { class: 'info' }, h('b', {}, e.name)),
        h('div', { class: 'sets' }, `${e.sets} × ${e.reps}`)))),
      nextDay.exercises.length > 4 ? h('div', { class: 'small muted', style: { marginTop: '6px' } }, `+${nextDay.exercises.length - 4} hareket daha`) : null,
      h('a', { class: 'btn btn-primary btn-block', style: { marginTop: '14px' }, href: `#/antrenman/basla?program=${nextProgram.id}&day=${nextDayIdx}` }, icon('play'), 'Başla'))
      : emptyState('dumbbell', 'Henüz programın yok', 'Hazır programlardan birini seç ya da kendi programını oluştur.',
        h('a', { class: 'btn btn-primary btn-sm', href: '#/antrenman' }, icon('plus'), 'Program seç')),
    h('div', { class: 'divider' }),
    h('div', { class: 'row', style: { justifyContent: 'space-between' } },
      h('div', {}, h('div', { class: 'tiny muted' }, 'Bu hafta'), h('b', { class: 'num' }, `${fmt0(tw.sessions)} antrenman · ${fmt0(tw.volume_kg)} kg`)),
      wstats.streak_weeks ? h('span', { class: 'badge warn' }, icon('flame'), `${wstats.streak_weeks} hafta seri`) : null));

  const quick = h('div', { class: 'quick-actions' },
    ctx.aiEnabled
      ? h('a', { href: '#/ekle?tab=photo' }, iconTile('camera', 'pink', 'sm'), 'Fotoğrafla ekle')
      : h('div', { class: 'soon', 'aria-disabled': 'true', title: 'Fotoğraftan kalori hesaplama yakında' },
        iconTile('camera', 'gray', 'sm'), h('span', {}, 'Fotoğrafla ekle ', h('span', { class: 'badge info' }, 'Yakında'))),
    h('a', { href: '#/ekle?tab=text' }, iconTile('keyboard', 'blue', 'sm'), 'Yazarak ekle'),
    h('a', { href: '#/menuler' }, iconTile('bookmark', 'amber', 'sm'), 'Menülerim'),
    h('a', { href: '#/vucut' }, iconTile('scale', 'green', 'sm'), 'Kilo / yağ gir'),
    h('a', { href: '#/arkadaslar' }, iconTile('users', 'violet', 'sm'), 'Arkadaşlar'));

  const meals = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('utensils', 'amber', 'sm'), h('h2', {}, 'Öğünler')), h('a', { href: '#/ekle', class: 'small' }, 'Tümünü gör →')),
    h('div', { class: 'meal-list' }, MEALS.map((m) => {
      const info = day.by_meal[m.key];
      return h('a', { class: 'meal-row', href: `#/ekle?meal=${m.key}` },
        h('span', { class: `ico-tile tone-${m.tone}` }, icon(m.icon)),
        h('div', { class: 'info' }, h('b', {}, m.label),
          h('div', { class: 'small muted' }, info.count ? `${info.count} kalem` : 'Henüz eklenmedi')),
        h('span', { class: 'kcal num' }, info.kcal ? `${fmt0(info.kcal)} kcal` : ''),
        h('span', { class: 'plus', 'aria-label': `${m.label} ekle` }, icon('plus')));
    })));

  // vücut özeti
  const weights = body.items.filter((b) => b.weight_kg);
  const latest = weights[0];
  const monthAgo = weights.find((w) => w.date <= addDays(today, -28)) || weights.at(-1);
  const change = latest && monthAgo && monthAgo !== latest ? latest.weight_kg - monthAgo.weight_kg : null;
  const bt = body.targets;
  const bodyCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('scale', 'green', 'sm'), h('h2', {}, 'Vücut')), h('a', { href: '#/vucut', class: 'small' }, 'Ölçüm ekle →')),
    latest
      ? h('div', { class: 'stat-tiles' },
        stat('Kilo', fmt1(latest.weight_kg), 'kg', change !== null ? `${signed(change)} kg (${fmtShortDate(monthAgo.date)}'den beri)` : fmtShortDate(latest.date),
          change === null ? '' : change < 0 ? 'delta-down' : change > 0 ? 'delta-up' : ''),
        stat('Yağ oranı', bt.body_fat_pct ? `%${fmt1(bt.body_fat_pct)}` : '—', null, bt.body_fat_category || 'Ölçüm yok'),
        stat('VKİ (BMI)', fmt1(bt.bmi), null, bt.bmi_category || 'Boy bilgisi gerekli'),
        stat('Yağsız kütle', fmt1(bt.lean_mass_kg), bt.lean_mass_kg ? 'kg' : null, bt.fat_mass_kg ? `Yağ kütlesi ${fmt1(bt.fat_mass_kg)} kg` : 'Yağ oranı gerekli'))
      : emptyState('scale', 'Henüz ölçüm yok', null, h('a', { class: 'btn btn-sm btn-primary', href: '#/vucut' }, icon('plus'), 'İlk kilonu gir')));

  // son 7 gün grafiği
  const canvas = h('canvas', { 'aria-label': 'Son 7 günün kalori grafiği', role: 'img' });
  const weekCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' },
      h('div', { class: 'title-row' }, iconTile('chart-column', 'blue', 'sm'), h('h2', {}, 'Son 7 gün')),
      h('span', { class: 'sub' }, week.averages ? `Ortalama ${fmt0(week.averages.kcal)} kcal/gün` : 'Kayıt yok')),
    chartsAvailable() ? h('div', { class: 'chart-box short' }, canvas) : null,
    h('div', { class: 'legend' },
      h('span', {}, h('i', { class: 'swatch', style: { background: 'var(--series-1)' } }), 'Alınan kalori'),
      h('span', {}, h('i', { class: 'swatch dashed' }), `Hedef (${fmt0(t.calorie_goal)} kcal)`)),
    h('a', { href: '#/analiz', class: 'small', style: { display: 'inline-block', marginTop: '10px' } }, 'Detaylı analiz →'));

  mount(root,
    hero,
    h('div', { class: 'stack' },
      missing,
      quick,
      h('div', { class: 'grid grid-main' },
        h('div', { class: 'stack' }, calorieCard, meals),
        h('div', { class: 'stack' }, workoutCard, bodyCard, weekCard))));

  const c = colors();
  makeChart(canvas, {
    type: 'bar',
    data: {
      labels: week.daily.map((d) => fmtShortDate(d.date)),
      datasets: [
        { label: 'Kalori', data: week.daily.map((d) => d.kcal), backgroundColor: c.s1, borderRadius: 6, maxBarThickness: 28, order: 1 },
        referenceLine('Hedef', t.calorie_goal, week.daily.length),
      ],
    },
    options: {
      scales: axes({ yMin: 0, ySuggestedMax: t.calorie_goal * 1.1, xTicks: 7 }),
      plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)} kcal` } } },
    },
  });
}
