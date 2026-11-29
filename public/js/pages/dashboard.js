import { api } from '../api.js';
import {
  h, s, mount, fmt0, fmt1, signed, todayStr, relativeDay, MEALS, progressBar, stat, alertBox, fmtShortDate, addDays, fmtLongDate, memberNo,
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
      s('circle', { class: 'track', cx: 80, cy: 80, r, fill: 'none', 'stroke-width': 14 }),
      s('circle', {
        class: 'value', cx: 80, cy: 80, r, fill: 'none', 'stroke-width': 14, 'stroke-linecap': 'round',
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
  const [day, body, week] = await Promise.all([
    api(`/entries?date=${today}`),
    api('/body?limit=120'),
    api(`/analytics?days=7&end=${today}`),
  ]);
  const t = day.targets;
  const consumed = day.totals.kcal;

  const missing = t.missing?.length
    ? alertBox('info', '🎯', 'Kişisel kalori hedefini hesaplayabilmemiz için profilinde eksikler var: ',
      h('b', {}, t.missing.join(', ')), '. ', h('a', { href: t.missing.includes('kilo') && t.missing.length === 1 ? '#/vucut' : '#/profil' }, 'Şimdi tamamla →'))
    : null;

  const calorieCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Bugünkü kalori'), h('span', { class: 'sub' }, relativeDay(today))),
    h('div', { class: 'ring-wrap' },
      calorieRing(consumed, t.calorie_goal),
      h('div', { class: 'ring-stats' },
        h('div', {}, h('div', { class: 'label' }, 'Hedef'), h('div', { class: 'val num' }, fmt0(t.calorie_goal))),
        h('div', {}, h('div', { class: 'label' }, 'Alınan'), h('div', { class: 'val num' }, fmt0(consumed))),
        h('div', {}, h('div', { class: 'label' }, 'Kalan'), h('div', { class: 'val num' }, fmt0(Math.max(0, t.calorie_goal - consumed)))),
        t.tdee ? h('div', { style: { gridColumn: '1 / -1' }, class: 'small muted' },
          `Günlük harcaman ≈ ${fmt0(t.tdee)} kcal · BMR ${fmt0(t.bmr)} kcal`) : null)));

  const macroCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Makrolar'), h('span', { class: 'sub' }, `%${t.macro_pct.protein} P · %${t.macro_pct.carbs} K · %${t.macro_pct.fat} Y`)),
    macroBars(day.totals, t));

  const quick = h('div', { class: 'card' },
    h('div', { class: 'quick-actions' },
      ctx.aiEnabled
        ? h('a', { href: '#/ekle?tab=photo' }, h('span', { class: 'ico' }, '📷'), 'Fotoğrafla ekle')
        : h('div', { class: 'soon', 'aria-disabled': 'true', title: 'Fotoğraftan kalori hesaplama yakında' },
          h('span', { class: 'ico' }, '📷'), 'Fotoğrafla ekle', h('span', { class: 'badge info' }, 'Yakında')),
      h('a', { href: '#/ekle?tab=text' }, h('span', { class: 'ico' }, '✍️'), 'Yazarak ekle'),
      h('a', { href: '#/vucut' }, h('span', { class: 'ico' }, '⚖️'), 'Kilo / yağ gir')));

  const meals = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Öğünler'), h('a', { href: '#/ekle', class: 'small' }, 'Tümünü gör →')),
    h('div', { class: 'meal-list' }, MEALS.map((m) => {
      const info = day.by_meal[m.key];
      return h('a', { class: 'meal-row', href: `#/ekle?meal=${m.key}` },
        h('span', { class: 'emoji', 'aria-hidden': 'true' }, m.emoji),
        h('div', { class: 'info' }, h('div', { style: { fontWeight: 600 } }, m.label),
          h('div', { class: 'small muted' }, info.count ? `${info.count} kalem` : 'Henüz eklenmedi')),
        h('span', { class: 'kcal num' }, info.kcal ? `${fmt0(info.kcal)} kcal` : ''),
        h('span', { class: 'plus', 'aria-label': `${m.label} ekle` }, '+'));
    })));

  // vücut özeti
  const weights = body.items.filter((b) => b.weight_kg);
  const latest = weights[0];
  const monthAgo = weights.find((w) => w.date <= addDays(today, -28)) || weights.at(-1);
  const change = latest && monthAgo && monthAgo !== latest ? latest.weight_kg - monthAgo.weight_kg : null;
  const bt = body.targets;
  const bodyCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Vücut'), h('a', { href: '#/vucut', class: 'small' }, 'Ölçüm ekle →')),
    latest
      ? h('div', { class: 'stat-tiles' },
        stat('Kilo', fmt1(latest.weight_kg), 'kg', change !== null ? `${signed(change)} kg (${fmtShortDate(monthAgo.date)}'den beri)` : fmtShortDate(latest.date),
          change === null ? '' : change < 0 ? 'delta-down' : change > 0 ? 'delta-up' : ''),
        stat('Yağ oranı', bt.body_fat_pct ? `%${fmt1(bt.body_fat_pct)}` : '—', null, bt.body_fat_category || 'Ölçüm yok'),
        stat('VKİ (BMI)', fmt1(bt.bmi), null, bt.bmi_category || 'Boy bilgisi gerekli'),
        stat('Yağsız kütle', fmt1(bt.lean_mass_kg), bt.lean_mass_kg ? 'kg' : null, bt.fat_mass_kg ? `Yağ kütlesi ${fmt1(bt.fat_mass_kg)} kg` : 'Yağ oranı gerekli'))
      : h('div', { class: 'empty' }, h('div', { class: 'big' }, '⚖️'), 'Henüz ölçüm yok. ', h('a', { href: '#/vucut' }, 'İlk kilonu gir')));

  // son 7 gün grafiği
  const canvas = h('canvas', { 'aria-label': 'Son 7 günün kalori grafiği', role: 'img' });
  const weekCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' },
      h('h2', {}, 'Son 7 gün'),
      h('span', { class: 'sub' }, week.averages ? `Ortalama ${fmt0(week.averages.kcal)} kcal/gün` : 'Kayıt yok')),
    chartsAvailable() ? h('div', { class: 'chart-box short' }, canvas) : null,
    h('div', { class: 'legend' },
      h('span', {}, h('i', { class: 'swatch', style: { background: 'var(--series-1)' } }), 'Alınan kalori'),
      h('span', {}, h('i', { class: 'swatch dashed' }), `Hedef (${fmt0(t.calorie_goal)} kcal)`)),
    h('a', { href: '#/analiz', class: 'small', style: { display: 'inline-block', marginTop: '10px' } }, 'Detaylı analiz →'));

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, `Merhaba, ${ctx.user.name.split(' ')[0]} 👋`),
        h('p', { class: 'muted' }, fmtLongDate(today), ctx.loginRequired && ctx.user.member_no ? ` · Üye ${memberNo(ctx.user.member_no)}` : '')),
      ctx.user.is_admin ? h('a', { class: 'btn btn-sm', href: '#/yonetim' }, '🛡️ Yönetim') : null),
    h('div', { class: 'stack' },
      missing,
      h('div', { class: 'grid grid-2' }, calorieCard, macroCard),
      quick,
      h('div', { class: 'grid grid-2' }, meals, h('div', { class: 'stack' }, bodyCard, weekCard))));

  const c = colors();
  makeChart(canvas, {
    type: 'bar',
    data: {
      labels: week.daily.map((d) => fmtShortDate(d.date)),
      datasets: [
        { label: 'Kalori', data: week.daily.map((d) => d.kcal), backgroundColor: c.s1, borderRadius: 4, maxBarThickness: 28, order: 1 },
        referenceLine('Hedef', t.calorie_goal, week.daily.length),
      ],
    },
    options: {
      scales: axes({ yMin: 0, ySuggestedMax: t.calorie_goal * 1.1, xTicks: 7 }),
      plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)} kcal` } } },
    },
  });
}

