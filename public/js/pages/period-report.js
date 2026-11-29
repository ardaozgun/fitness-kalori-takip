import { api } from '../api.js';
import {
  h, mount, icon, iconTile, alertBox, fmt0, fmt1, signed, todayStr, fmtFullDate, fmtShortDate, confirmDialog, toast, errorToast,
} from '../ui.js';
import { makeChart, axes, colors, referenceLine, chartsAvailable } from '../charts.js';
import { scoreRing, scoreLabel, durationAdj, startPeriodDialog } from '../components/period.js';

const STATE_TEXT = { active: 'Devam ediyor', completed: 'Tamamlandı', ended: 'Erken bitirildi' };

export async function render(root, ctx) {
  const today = todayStr();
  const list = await api(`/periods?today=${today}`);
  const id = Number(ctx.params.id) || list.latest_finished?.id || list.active?.id;
  if (!id) {
    ctx.navigate('/ekle');
    return;
  }
  const r = await api(`/periods/${id}/report?today=${today}`);
  const p = r.period;
  const s = r.summary;

  const del = async () => {
    if (!(await confirmDialog('Bu dönem kaydı silinsin mi? Yemek kayıtların silinmez, yalnızca dönem ve analizi kaldırılır.', { okText: 'Sil', danger: true }))) return;
    try {
      await api(`/periods/${p.id}`, { method: 'DELETE' });
      toast('Dönem silindi');
      ctx.navigate('/ekle');
    } catch (err) {
      errorToast(err);
    }
  };

  const canvas = h('canvas', { role: 'img', 'aria-label': 'Dönem boyunca günlük kalori' });
  const tile = (label, value, unit, note, cls = '') => h('div', { class: 'stat' },
    h('div', { class: 'label' }, label), h('div', { class: `value ${cls}` }, value, unit ? h('small', {}, ` ${unit}`) : null), note ? h('div', { class: 'note' }, note) : null);

  mount(root,
    h('a', { class: 'back-link', href: '#/ekle' }, icon('arrow-left'), 'Kalori'),
    h('div', { class: 'card', style: { marginBottom: '16px' } },
      h('div', { class: 'report-head' },
        scoreRing(r.score),
        h('div', { class: 'txt' },
          h('span', { class: `badge ${p.state === 'active' ? 'brand' : 'good'}` }, STATE_TEXT[p.state]),
          h('h2', { style: { marginTop: '8px' } }, p.state === 'active' ? 'Ara analiz' : `${durationAdj(p.total_days)} dönemin bitti 🎉`),
          h('p', { class: 'muted', style: { marginTop: '4px' } }, `${fmtFullDate(r.range.start)} – ${fmtFullDate(r.range.end)} · ${r.range.days} gün`),
          h('p', { style: { marginTop: '8px', fontWeight: 600 } }, scoreLabel(r.score))),
        h('div', { class: 'row' },
          p.state !== 'active' && !list.active ? h('button', { class: 'btn btn-gradient', type: 'button', onclick: () => startPeriodDialog(() => ctx.navigate('/ekle')) }, icon('flame'), 'Yeni dönem başlat') : null,
          p.state === 'active' ? h('a', { class: 'btn btn-primary', href: '#/ekle' }, icon('utensils'), 'Kalori sayfası') : null,
          h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Dönemi sil', 'aria-label': 'Dönemi sil', onclick: del }, icon('trash'))))),
    h('div', { class: 'stat-tiles', style: { marginBottom: '16px' } },
      tile('Kayıt girilen gün', `${s.logged_days}/${r.range.days}`, null, `%${s.logging_pct} düzen`),
      tile('Ortalama kalori', fmt0(s.avg_kcal), s.avg_kcal != null ? 'kcal' : null, s.calorie_goal ? `Hedef ${fmt0(s.calorie_goal)} kcal` : null),
      tile('Hedefte geçen gün', fmt0(s.on_target_days), null, `${s.over_days} gün üstünde · ${s.under_days} gün altında`),
      tile('Ortalama protein', fmt0(s.avg_protein), s.avg_protein != null ? 'g' : null, s.protein_goal ? `Hedef ${fmt0(s.protein_goal)} g` : null),
      tile('Kilo değişimi', r.weight?.change != null ? signed(r.weight.change) : '—', r.weight?.change != null ? 'kg' : null,
        r.weight?.change != null ? `${fmt1(r.weight.start)} → ${fmt1(r.weight.end)} kg` : 'Başta ve sonda tartıl', r.weight?.change < 0 ? 'delta-down' : r.weight?.change > 0 ? 'delta-up' : ''),
      tile('Antrenman', fmt0(r.workouts.count), null, r.workouts.volume_kg ? `${fmt0(r.workouts.volume_kg)} kg hacim` : null),
      tile('Ortalama adım', r.steps.avg ? fmt0(r.steps.avg) : '—', null, r.steps.logged_days ? `${r.steps.logged_days} gün girildi` : 'Adım girilmedi'),
      r.body_fat ? tile('Yağ oranı', signed(r.body_fat.change), 'puan', `%${fmt1(r.body_fat.start)} → %${fmt1(r.body_fat.end)}`, r.body_fat.change < 0 ? 'delta-down' : '') : null),
    h('div', { class: 'grid grid-main' },
      h('div', { class: 'stack' },
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('sparkles', 'violet', 'sm'), h('h2', {}, 'Dönem yorumu'))),
          h('div', { class: 'insights' }, [...r.notes, ...r.insights.filter((i) => !/kayıt|ortalama günlük alım|günlük ortalama/i.test(i.text)).slice(0, 4)]
            .map((n) => alertBox(n.type === 'good' ? 'good' : n.type === 'warn' ? 'warn' : 'info', null, n.text)))),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('flame', 'orange', 'sm'), h('h2', {}, 'Günlük kalori')),
            s.calorie_goal ? h('span', { class: 'sub' }, `Hedef ${fmt0(s.calorie_goal)} kcal`) : null),
          chartsAvailable() ? h('div', { class: 'chart-box' }, canvas) : null)),
      h('div', { class: 'stack' },
        r.photos.length ? h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('camera', 'pink', 'sm'), h('h2', {}, 'Form fotoğrafları')), h('a', { class: 'small', href: '#/form' }, 'Tümü →')),
          h('div', { class: 'compare' }, r.photos.map((ph, i) => h('figure', {},
            h('img', { src: ph.thumb, alt: `${fmtShortDate(ph.date)} form fotoğrafı` }),
            h('figcaption', {}, h('b', {}, r.photos.length > 1 ? (i ? 'Sonra' : 'Önce') : 'Fotoğraf'), ` · ${fmtShortDate(ph.date)}`))))) : null,
        r.top_foods.length ? h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'En çok kalori gelen')),
          h('div', { class: 'split-list' }, r.top_foods.map((f) => h('div', { class: 'item' }, h('span', { class: 'label' }, f.name), h('span', { class: 'val' }, `${fmt0(f.kcal)} kcal`))))) : null,
        list.finished.length > 1 || (list.finished.length && p.state === 'active') ? h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Geçmiş dönemler')),
          list.finished.map((x) => h('a', { class: 'period-hist', href: `#/donem?id=${x.id}` },
            h('span', { class: 'ico-tile sm tone-orange' }, icon('flame')),
            h('div', { class: 'info' }, h('b', {}, durationAdj(x.total_days), ' dönem'), h('div', { class: 'meta' }, `${fmtShortDate(x.start_date)} – ${fmtShortDate(x.end_date)} · ${STATE_TEXT[x.state]}`)),
            x.id === p.id ? h('span', { class: 'badge brand' }, 'Görüntüleniyor') : icon('chevron-right', { cls: 'muted' })))) : null)));

  const c = colors();
  makeChart(canvas, {
    type: 'bar',
    data: {
      labels: r.daily.map((d) => fmtShortDate(d.date)),
      datasets: [
        {
          label: 'Kalori',
          data: r.daily.map((d) => d.kcal),
          backgroundColor: r.daily.map((d) => (!s.calorie_goal || !d.entries ? c.s1 : d.kcal > s.calorie_goal * 1.1 ? c.s2 : c.s1)),
          borderRadius: 5,
          maxBarThickness: 26,
          order: 1,
        },
        ...(s.calorie_goal ? [referenceLine('Hedef', s.calorie_goal, r.daily.length)] : []),
      ],
    },
    options: {
      scales: axes({ yMin: 0, ySuggestedMax: (s.calorie_goal || 2000) * 1.15, xTicks: 10 }),
      plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)} kcal` } } },
    },
  });
}
