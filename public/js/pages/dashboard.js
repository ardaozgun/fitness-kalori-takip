import { api } from '../api.js';
import {
  h, s, mount, fmt0, fmt1, signed, todayStr, MEALS, progressBar, stat, alertBox, fmtShortDate, addDays, fmtLongDate, memberNo,
  icon, iconTile, emptyState, exerciseAnim, toast, errorToast,
} from '../ui.js';
import { weekDots } from '../components/week-plan.js';
import { quickLogDialog } from '../components/quick-log.js';
import { periodCta, periodBar, startPeriodDialog, durationAdj } from '../components/period.js';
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
  const [day, body, week, wstats, programs, recent, schedule, periods, stepsData, ann, personal] = await Promise.all([
    api(`/entries?date=${today}`),
    api('/body?limit=120'),
    api(`/analytics?days=7&end=${today}`),
    api(`/workouts/stats?today=${today}`),
    api('/workouts/programs'),
    api('/workouts/sessions?limit=5'),
    api(`/workouts/schedule?today=${today}`),
    api(`/periods?today=${today}`),
    api(`/steps?end=${today}&days=7`),
    api('/announcements/current').catch(() => ({ announcement: null })),
    api('/notices/current').catch(() => ({ notice: null })),
  ]);
  const t = day.targets;
  const consumed = day.totals.kcal;
  const period = periods.active;
  const hour = new Date().getHours();
  const greet = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const tw = wstats.this_week;

  /* ── sıradaki antrenman: önce haftalık plan, yoksa en son kullanılan programın sonraki günü ── */
  const { sessions } = recent;
  const progById = new Map(programs.programs.map((p) => [p.id, p]));
  let nextProgram = null;
  let nextDayIdx = 0;
  let nextLabel = null;
  const todayPlan = schedule.days.find((d) => d.date === today);
  if (schedule.has_plan && schedule.next) {
    nextProgram = progById.get(schedule.next.program_id) || null;
    nextDayIdx = schedule.next.day_index ?? 0;
    nextLabel = schedule.next.date === today ? 'Bugün' : schedule.next.label;
  } else if (!schedule.has_plan) {
    const lastWithProgram = sessions.find((x) => x.program_id && progById.has(x.program_id));
    nextProgram = lastWithProgram ? progById.get(lastWithProgram.program_id) : programs.programs[0] || null;
    if (nextProgram && lastWithProgram) {
      const idx = nextProgram.days.findIndex((d) => d.name === lastWithProgram.day_name);
      nextDayIdx = idx >= 0 ? (idx + 1) % nextProgram.days.length : 0;
    }
  }
  const nextDay = nextProgram?.days[nextDayIdx] || null;
  const startHref = nextDay ? `#/antrenman/basla?program=${nextProgram.id}&day=${nextDayIdx}` : '#/antrenman/basla';
  const trainedToday = sessions.some((x) => x.date === today);

  const hero = h('div', { class: 'hero' },
    h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
      h('div', {},
        h('h1', {}, `${greet}, ${ctx.user.name.split(' ')[0]} 👋`),
        h('p', { class: 'hero-sub' }, fmtLongDate(today), ctx.loginRequired && ctx.user.member_no ? ` · Üye ${memberNo(ctx.user.member_no)}` : '')),
      h('div', { class: 'row' },
        period ? h('a', { class: 'btn white', href: '#/ekle' }, icon('plus'), 'Yemek ekle') : null,
        h('a', { class: `btn${period ? '' : ' white'}`, href: '#/antrenman' }, icon('dumbbell'), 'Antrenman'))),
    h('div', { class: 'hero-stats' },
      period ? h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Kalan kalori'), h('div', { class: 'v' }, fmt0(Math.max(0, t.calorie_goal - consumed)), h('small', {}, ' kcal'))) : null,
      h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Bu hafta'), h('div', { class: 'v' }, fmt0(tw.sessions), h('small', {}, schedule.has_plan ? ` / ${schedule.completion.planned} antrenman` : ' antrenman'))),
      h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Adım'), h('div', { class: 'v' }, fmt0(stepsData.today.steps), h('small', {}, ` / ${fmt0(stepsData.goal)}`))),
      period ? h('div', { class: 'hero-stat' }, h('div', { class: 'l' }, 'Dönem'), h('div', { class: 'v' }, `${period.day_number}.`, h('small', {}, ` gün / ${period.total_days}`))) : null));

  const missing = period && t.missing?.length
    ? alertBox('info', null, 'Kişisel kalori hedefini hesaplayabilmemiz için profilinde eksikler var: ',
      h('b', {}, t.missing.join(', ')), '. ', h('a', { href: t.missing.includes('kilo') && t.missing.length === 1 ? '#/vucut' : '#/profil' }, 'Şimdi tamamla →'))
    : null;

  /* ── kalori (yalnızca dönem açıkken) ── */
  const calorieCard = period ? h('div', { class: 'card' },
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
    macroBars(day.totals, t)) : null;

  const meals = period ? h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('utensils', 'amber', 'sm'), h('h2', {}, 'Öğünler')), h('a', { href: '#/ekle', class: 'small' }, 'Tümünü gör →')),
    h('div', { class: 'meal-list' }, MEALS.map((m) => {
      const info = day.by_meal[m.key];
      return h('a', { class: 'meal-row', href: `#/ekle?meal=${m.key}` },
        h('span', { class: `ico-tile tone-${m.tone}` }, icon(m.icon)),
        h('div', { class: 'info' }, h('b', {}, m.label),
          h('div', { class: 'small muted' }, info.count ? `${info.count} kalem` : 'Henüz eklenmedi')),
        h('span', { class: 'kcal num' }, info.kcal ? `${fmt0(info.kcal)} kcal` : ''),
        h('span', { class: 'plus', 'aria-label': `${m.label} ekle` }, icon('plus')));
    }))) : null;

  const finished = periods.latest_finished;
  const recentlyFinished = finished && finished.end_date >= addDays(today, -7);
  const periodCard = period ? null : h('div', { class: 'stack' },
    recentlyFinished ? h('a', { class: 'card row nowrap', href: `#/donem?id=${finished.id}`, style: { color: 'inherit', textDecoration: 'none' } },
      iconTile('chart-line', 'green', 'lg'),
      h('div', { style: { flex: 1 } }, h('b', {}, `${durationAdj(finished.total_days)} dönemin bitti 🎉`), h('div', { class: 'small muted' }, 'Dönem analizin hazır, sonuçlarına bak.')),
      icon('chevron-right', { cls: 'muted' })) : null,
    periodCta(() => startPeriodDialog(() => ctx.navigate('/ekle')), { compact: true }));

  /* ── antrenman ── */
  const planBlock = schedule.has_plan ? h('div', {},
    h('div', { class: 'divider' }),
    weekDots(schedule),
    h('div', { class: 'small muted', style: { marginTop: '10px', textAlign: 'center' } },
      `Bu hafta ${schedule.completion.done}/${schedule.completion.due} planlı antrenman yapıldı`)) : null;
  let workoutTitle = 'Sıradaki antrenman';
  if (schedule.has_plan) {
    if (todayPlan?.status === 'done') workoutTitle = 'Bugünkü antrenman tamam 💪';
    else if (todayPlan?.status === 'rest') workoutTitle = 'Bugün dinlenme günü 😴';
    else if (todayPlan?.status === 'today') workoutTitle = 'Bugünün antrenmanı';
  } else if (trainedToday) workoutTitle = 'Bugün antrenman yaptın 💪';
  const workoutCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('dumbbell', 'brand', 'sm'), h('h2', {}, workoutTitle)),
      h('a', { href: '#/antrenman', class: 'small' }, 'Tümü →')),
    nextDay ? h('div', {},
      h('div', { class: 'small muted' }, [nextLabel && nextLabel !== 'Bugün' ? `Sıradaki: ${nextLabel}` : null, nextProgram.name].filter(Boolean).join(' · ')),
      h('div', { style: { fontWeight: 700, fontSize: '1.1rem', margin: '2px 0 10px' } }, nextDay.name),
      h('div', {}, nextDay.exercises.slice(0, 4).map((e) => h('div', { class: 'ex-row' },
        exerciseAnim(e.frames, { size: 'xs', alt: e.name }),
        h('div', { class: 'info' }, h('b', {}, e.name)),
        h('div', { class: 'sets' }, `${e.warmup_sets ? `${e.warmup_sets}I + ` : ''}${e.sets} × ${e.reps}`)))),
      nextDay.exercises.length > 4 ? h('div', { class: 'small muted', style: { marginTop: '6px' } }, `+${nextDay.exercises.length - 4} hareket daha`) : null,
      h('div', { class: 'row nowrap', style: { marginTop: '14px' } },
        h('button', {
          class: 'btn btn-primary', type: 'button', style: { flex: 1 },
          onclick: () => quickLogDialog({ programs: programs.programs, programId: nextProgram.id, dayIndex: nextDayIdx, navigate: ctx.navigate, onSaved: () => ctx.navigate('/panel') }),
        }, icon('check'), 'Bugüne kaydet'),
        h('a', { class: 'btn', href: startHref, title: 'Setleri kilo ve tekrarla tek tek gir' }, icon('pencil'), 'Detaylı')))
      : emptyState('dumbbell', 'Henüz programın yok', 'Hazır programlardan birini seç ya da kendi programını oluştur.',
        h('a', { class: 'btn btn-primary btn-sm', href: '#/antrenman' }, icon('plus'), 'Program seç')),
    planBlock || (programs.programs.length ? h('a', { class: 'small', href: '#/antrenman', style: { display: 'inline-block', marginTop: '12px' } }, 'Haftalık plan oluştur: hangi gün hangi antrenman →') : null));

  /* ── adım ── */
  const stepsWrap = h('div');
  const drawSteps = (d) => {
    const input = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '150000', placeholder: 'Bugünkü adım', value: d.today.steps || '', 'aria-label': 'Bugünkü adım', style: { flex: '1 1 120px' } });
    const form = h('form', { class: 'row nowrap', style: { marginTop: '12px' } }, input, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Kaydet'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Number(String(input.value).replace(',', '.'));
      if (!Number.isFinite(v) || v < 0) return;
      try {
        const res = await api('/steps', { method: 'PUT', body: { date: today, steps: Math.round(v), end: today } });
        toast(`${fmt0(res.today.steps)} adım kaydedildi`);
        drawSteps(res);
      } catch (err) {
        errorToast(err);
      }
    });
    mount(stepsWrap, h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('footprints', 'green', 'sm'), h('h2', {}, 'Adım')), h('a', { href: '#/adim', class: 'small' }, 'Geçmiş →')),
      h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } },
        h('span', { class: 'num', style: { fontSize: '1.8rem', fontWeight: 800, letterSpacing: '-0.03em' } }, fmt0(d.today.steps)),
        h('span', { class: 'muted' }, `/ ${fmt0(d.goal)} adım`),
        h('span', { class: 'spacer' }),
        d.avg_7 ? h('span', { class: 'small muted' }, `7 gün ort. ${fmt0(d.avg_7)}`) : null),
      h('div', { style: { marginTop: '8px' } }, progressBar(Math.min(d.today.steps, d.goal), d.goal, d.today.steps >= d.goal ? 'var(--good)' : 'var(--series-3)')),
      form));
  };
  drawSteps(stepsData);

  const quick = h('div', { class: 'quick-actions' },
    period ? h('a', { href: '#/ekle?tab=text' }, iconTile('utensils', 'orange', 'sm'), 'Yemek ekle')
      : h('a', { href: '#/ekle' }, iconTile('flame', 'orange', 'sm'), 'Forma gir'),
    h('a', { href: '#/antrenman' }, iconTile('dumbbell', 'brand', 'sm'), 'Antrenman kaydet'),
    h('a', { href: '#/form' }, iconTile('camera', 'pink', 'sm'), 'Form fotoğrafı'),
    h('a', { href: '#/vucut' }, iconTile('scale', 'green', 'sm'), 'Kilo / yağ gir'),
    h('a', { href: '#/arkadaslar' }, iconTile('users', 'violet', 'sm'), 'Arkadaşlar'));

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

  // son 7 gün grafiği (dönem açıkken)
  const canvas = h('canvas', { 'aria-label': 'Son 7 günün kalori grafiği', role: 'img' });
  const weekCard = period ? h('div', { class: 'card' },
    h('div', { class: 'card-head' },
      h('div', { class: 'title-row' }, iconTile('chart-column', 'blue', 'sm'), h('h2', {}, 'Son 7 gün')),
      h('span', { class: 'sub' }, week.averages ? `Ortalama ${fmt0(week.averages.kcal)} kcal/gün` : 'Kayıt yok')),
    chartsAvailable() ? h('div', { class: 'chart-box short' }, canvas) : null,
    h('div', { class: 'legend' },
      h('span', {}, h('i', { class: 'swatch', style: { background: 'var(--series-1)' } }), 'Alınan kalori'),
      h('span', {}, h('i', { class: 'swatch dashed' }), `Hedef (${fmt0(t.calorie_goal)} kcal)`)),
    h('a', { href: '#/analiz', class: 'small', style: { display: 'inline-block', marginTop: '10px' } }, 'Detaylı analiz →')) : null;

  const a = ann.announcement;
  const announceEl = a ? h('div', { class: 'announce', role: 'status' },
    h('span', { class: 'ico-tile sm tone-amber' }, icon('bell')),
    h('div', { class: 'txt' }, h('b', {}, 'Duyuru'), a.body),
    h('button', {
      class: 'btn btn-icon btn-sm btn-ghost', type: 'button', 'aria-label': 'Duyuruyu kapat', title: 'Kapat',
      onclick: async (e) => {
        e.currentTarget.closest('.announce').remove();
        api(`/announcements/${a.id}/dismiss`, { method: 'POST' }).catch(() => {});
      },
    }, icon('x'))) : null;

  const pn = personal.notice;
  const personalEl = pn ? h('div', { class: 'announce notice-personal', role: 'status' },
    h('span', { class: 'ico-tile sm tone-brand' }, icon('message-circle')),
    h('div', { class: 'txt' }, h('b', {}, 'Yöneticiden mesaj'), pn.body),
    h('button', {
      class: 'btn btn-sm btn-ghost', type: 'button', title: 'Okudum',
      onclick: async (e) => {
        e.currentTarget.closest('.announce').remove();
        api(`/notices/${pn.id}/read`, { method: 'POST' }).catch(() => {});
      },
    }, icon('check'), 'Okudum')) : null;

  mount(root,
    personalEl,
    announceEl,
    hero,
    h('div', { class: 'stack' },
      missing,
      quick,
      h('div', { class: 'grid grid-main' },
        h('div', { class: 'stack' }, period ? periodBar(period, { onNavigate: ctx.navigate }) : null, calorieCard, meals, periodCard, period ? null : bodyCard),
        h('div', { class: 'stack' }, workoutCard, stepsWrap, period ? bodyCard : null, weekCard))));

  if (!period) return;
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
