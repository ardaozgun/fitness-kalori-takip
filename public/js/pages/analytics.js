import { api } from '../api.js';
import {
  h, mount, segmented, todayStr, fmt0, fmt1, fmt2, signed, stat, alertBox, fmtShortDate, fmtFullDate, loading,
} from '../ui.js';
import { makeChart, axes, colors, referenceLine, chartsAvailable, destroyCharts } from '../charts.js';

const RANGES = [
  { value: 7, label: '7 gün' },
  { value: 30, label: '30 gün' },
  { value: 90, label: '3 ay' },
  { value: 365, label: '1 yıl' },
];
const INSIGHT_ICON = { good: '✅', warn: '⚠️', info: '💡' };

let lastRange = 30;

function legend(items) {
  return h('div', { class: 'legend' }, items.map(([label, color, kind]) => h('span', {},
    h('i', { class: `swatch${kind ? ` ${kind}` : ''}`, style: kind === 'dashed' ? {} : { background: color } }), label)));
}

function chartCard(title, sub, canvas, { legendItems, empty, tall, extra } = {}) {
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, title), sub ? h('span', { class: 'sub' }, sub) : null),
    empty ? h('p', { class: 'small muted' }, empty) : chartsAvailable() ? h('div', { class: `chart-box${tall ? ' tall' : ''}` }, canvas) : null,
    !empty && legendItems ? legend(legendItems) : null,
    extra || null);
}

export async function render(root) {
  const body = h('div');
  const seg = segmented(RANGES, lastRange, (v) => {
    lastRange = v;
    load();
  });

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Analizler'), h('p', { class: 'muted' }, 'Kalori, makro, kilo ve vücut kompozisyonu trendlerin.')),
      seg),
    body);

  async function load() {
    destroyCharts();
    body.replaceChildren(loading('Analiz hazırlanıyor…'));
    try {
      const data = await api(`/analytics?days=${lastRange}&end=${todayStr()}`);
      draw(data);
    } catch (err) {
      body.replaceChildren(alertBox('danger', '⚠️', err.message));
    }
  }

  function draw(a) {
    const c = colors();
    const t = a.targets;
    const goal = t.calorie_goal;
    const days = a.range.days;

    /* ── KPI ── */
    const avgDiff = a.averages ? a.averages.kcal - goal : null;
    const onTargetPct = a.logged_days ? Math.round((a.adherence.on_target / a.logged_days) * 100) : null;
    const kpis = h('div', { class: 'stat-tiles' },
      stat('Ortalama kalori', fmt0(a.averages?.kcal), a.averages ? 'kcal/gün' : null,
        avgDiff !== null ? `Hedefe göre ${signed(avgDiff, fmt0)} kcal` : 'Kayıt yok'),
      stat('Kayıtlı gün', `${a.logged_days}/${days}`, null, a.streak ? `🔥 ${a.streak} günlük seri` : 'Seri yok'),
      stat('Hedefte geçen gün', onTargetPct !== null ? `%${onTargetPct}` : '—', null,
        a.logged_days ? `${a.adherence.on_target} hedefte · ${a.adherence.over} fazla · ${a.adherence.under} az` : '±%10 aralığı'),
      stat('Ortalama protein', fmt0(a.averages?.protein), a.averages ? 'g/gün' : null,
        t.weight_kg && a.averages ? `${fmt1(a.averages.protein / t.weight_kg)} g/kg · hedef ${fmt0(t.protein_g)} g` : `Hedef ${fmt0(t.protein_g)} g`),
      stat('Kilo değişimi', a.weight ? signed(a.weight.change) : '—', a.weight ? 'kg' : null,
        a.weight ? `${fmt1(a.weight.start)} → ${fmt1(a.weight.current)} kg` : 'Kilo ölçümü yok',
        a.weight ? (a.weight.change < 0 ? 'delta-down' : a.weight.change > 0 ? 'delta-up' : '') : ''),
      stat('Haftalık hız', a.weight?.weekly_rate !== null && a.weight?.weekly_rate !== undefined ? signed(a.weight.weekly_rate, fmt2) : '—',
        a.weight?.weekly_rate !== null && a.weight?.weekly_rate !== undefined ? 'kg/hafta' : null, 'Doğrusal trend'),
      stat('Günlük harcama (TDEE)', fmt0(t.tdee), t.tdee ? 'kcal' : null,
        a.energy?.estimated_tdee ? `Gerçek verine göre ≈ ${fmt0(a.energy.estimated_tdee)} kcal` : t.tdee ? 'Formülle hesaplandı' : 'Profil eksik'),
      stat('Lif ortalaması', fmt0(a.averages?.fiber), a.averages ? 'g/gün' : null, 'Önerilen 25–30 g'));

    /* ── öneriler ── */
    const insights = h('div', { class: 'insights' }, a.insights.map((i) => alertBox(i.type === 'warn' ? 'warn' : i.type === 'good' ? 'good' : 'info', INSIGHT_ICON[i.type], i.text)));

    /* ── enerji dengesi ── */
    const e = a.energy;
    const energyCard = e && e.tdee ? h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Enerji dengesi'), h('span', { class: 'sub' }, '1 kg yağ ≈ 7700 kcal')),
      h('div', { class: 'stat-tiles' },
        stat('Ortalama alım', fmt0(e.avg_intake), 'kcal'),
        stat('Hesaplanan harcama', fmt0(e.tdee), 'kcal'),
        stat('Günlük fark', signed(e.avg_balance, fmt0), 'kcal', e.avg_balance < 0 ? 'Kalori açığı' : 'Kalori fazlası'),
        stat('Beklenen değişim', signed(e.expected_weekly_change, fmt2), 'kg/hafta', 'Alım − harcama farkından'),
        stat('Gerçekleşen değişim', e.actual_weekly_change !== null ? signed(e.actual_weekly_change, fmt2) : '—',
          e.actual_weekly_change !== null ? 'kg/hafta' : null, e.actual_weekly_change !== null ? 'Tartı verinden' : 'En az 2 kilo ölçümü gerekir')),
      e.estimated_tdee ? h('p', { class: 'small muted', style: { marginTop: '10px' } },
        `Kayıtlarına ve kilo değişimine göre vücudunun gerçek günlük harcaması yaklaşık ${fmt0(e.estimated_tdee)} kcal görünüyor. `,
        'Bu tahmin kayıtların ne kadar eksiksiz olduğuna bağlıdır.') : null) : null;

    /* ── grafikler ── */
    const kcalCanvas = h('canvas', { role: 'img', 'aria-label': 'Günlük kalori grafiği' });
    const macroCanvas = h('canvas', { role: 'img', 'aria-label': 'Makro dağılımı' });
    const weightCanvas = h('canvas', { role: 'img', 'aria-label': 'Kilo trendi' });
    const compCanvas = h('canvas', { role: 'img', 'aria-label': 'Vücut kompozisyonu' });
    const fatCanvas = h('canvas', { role: 'img', 'aria-label': 'Yağ oranı' });
    const mealCanvas = h('canvas', { role: 'img', 'aria-label': 'Öğün dağılımı' });
    const weekdayCanvas = h('canvas', { role: 'img', 'aria-label': 'Haftanın günlerine göre ortalama' });
    const proteinCanvas = h('canvas', { role: 'img', 'aria-label': 'Günlük protein' });
    const circCanvas = h('canvas', { role: 'img', 'aria-label': 'Çevre ölçüleri' });

    const ms = a.macro_split;
    const macroList = ms ? h('div', { class: 'split-list', style: { marginTop: '12px' } },
      [['Protein', ms.protein_pct, t.macro_pct.protein, a.averages.protein, 'var(--series-1)'],
        ['Karbonhidrat', ms.carbs_pct, t.macro_pct.carbs, a.averages.carbs, 'var(--series-2)'],
        ['Yağ', ms.fat_pct, t.macro_pct.fat, a.averages.fat, 'var(--series-3)']].map(([label, pct, target, grams, color]) => h('div', { class: 'item' },
        h('span', { class: 'dot', style: { background: color } }),
        h('span', { class: 'label' }, label, h('span', { class: 'small muted' }, ` · ort. ${fmt0(grams)} g/gün`)),
        h('span', { class: 'val' }, `%${pct}`),
        h('span', { class: 'small muted', style: { width: '76px', textAlign: 'right' } }, `hedef %${target}`)))) : null;

    const mealList = h('div', { class: 'split-list', style: { marginTop: '12px' } }, a.meals.map((m, i) => h('div', { class: 'item' },
      h('span', { class: 'dot', style: { background: `var(--series-${i + 1})` } }),
      h('span', { class: 'label' }, m.label, h('span', { class: 'small muted' }, ` · ort. ${fmt0(m.avg_per_day)} kcal/gün`)),
      h('span', { class: 'val' }, `%${m.pct}`))));

    const topFoods = a.top_foods.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Yiyecek'), h('th', { class: 'num' }, 'Kez'), h('th', { class: 'num' }, 'Toplam gram'),
        h('th', { class: 'num' }, 'Toplam kcal'), h('th', { class: 'num' }, 'Pay'), h('th', { class: 'num' }, 'Protein'))),
      h('tbody', {}, a.top_foods.map((f, i) => h('tr', {},
        h('td', {}, String(i + 1)), h('td', {}, f.name), h('td', { class: 'num' }, fmt0(f.times)), h('td', { class: 'num' }, fmt0(f.grams)),
        h('td', { class: 'num' }, fmt0(f.kcal)), h('td', { class: 'num' }, `%${fmt1(f.pct)}`), h('td', { class: 'num' }, `${fmt0(f.protein)} g`))))))
      : h('p', { class: 'small muted' }, 'Bu aralıkta kayıt yok.');

    const projection = a.weight?.projection;
    const projText = projection?.date ? `Bu tempoyla hedef: ${fmtFullDate(projection.date)}`
      : projection?.reached ? 'Hedef kiloya ulaştın 🎉'
        : projection?.wrong_direction ? 'Kilo, hedefin tersi yönde ilerliyor' : null;

    const hasComp = a.body_fat_series.some((p) => p.lean_mass_kg);
    // hedef kilo çizgisi yalnızca ölçümlere yakınsa çizilir (yoksa grafik düzleşir)
    const tw = a.profile.target_weight_kg;
    const showTarget = tw && a.weight && tw >= a.weight.min - 4 && tw <= a.weight.max + 4;
    const circKeys = [['waist', 'Bel', c.s1], ['hip', 'Kalça', c.s2], ['chest', 'Göğüs', c.s3], ['arm', 'Kol', c.s4]]
      .filter(([k]) => a.circumference.some((r) => r[k]));
    body.replaceChildren(h('div', { class: 'stack' },
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Özet'), h('span', { class: 'sub' }, `${fmtShortDate(a.range.start)} – ${fmtShortDate(a.range.end)}`)), kpis),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Değerlendirme & öneriler')), insights),
      chartCard('Günlük kalori', `Hedef ${fmt0(goal)} kcal`, kcalCanvas, {
        tall: true,
        empty: a.logged_days ? null : 'Bu aralıkta kayıt yok.',
        legendItems: [['Alınan kalori', c.s1], [`Hedef (${fmt0(goal)} kcal)`, null, 'dashed']],
      }),
      h('div', { class: 'grid grid-2' },
        chartCard('Makro dağılımı', 'Kalorilerin kaynağı', macroCanvas, { empty: ms ? null : 'Kayıt yok.', extra: macroList }),
        chartCard('Öğün dağılımı', 'Kalorilerin öğünlere dağılımı', mealCanvas, { empty: a.logged_days ? null : 'Kayıt yok.', extra: a.logged_days ? mealList : null })),
      chartCard('Kilo trendi', [projText || (a.weight ? `${fmt1(a.weight.min)}–${fmt1(a.weight.max)} kg aralığı` : ''), tw && !showTarget ? `Hedef ${fmt1(tw)} kg` : ''].filter(Boolean).join(' · '), weightCanvas, {
        tall: true,
        empty: a.weight_series.length > 1 ? null : 'Grafik için bu aralıkta en az 2 kilo ölçümü gerekli.',
        legendItems: [['Ölçülen kilo', c.s1], ['7 günlük ortalama', c.s2, 'line'], showTarget ? [`Hedef (${fmt1(tw)} kg)`, null, 'dashed'] : null].filter(Boolean),
      }),
      h('div', { class: 'grid grid-2' },
        chartCard('Yağ oranı', 'Vücut yağ yüzdesi', fatCanvas, {
          empty: a.body_fat_series.length > 1 ? null : 'Grafik için en az 2 yağ oranı (veya bel/boyun) ölçümü gerekli.',
          legendItems: [['Yağ oranı (%)', c.s2]],
        }),
        chartCard('Vücut kompozisyonu', 'Yağsız kütle ve yağ kütlesi', compCanvas, {
          empty: hasComp && a.body_fat_series.length > 1 ? null : 'Kilo ve yağ oranı birlikte ölçüldükçe oluşur.',
          legendItems: [['Yağsız kütle (kg)', c.s1], ['Yağ kütlesi (kg)', c.s2]],
        })),
      h('div', { class: 'grid grid-2' },
        chartCard('Günlük protein', `Hedef ${fmt0(t.protein_g)} g`, proteinCanvas, {
          empty: a.logged_days ? null : 'Kayıt yok.',
          legendItems: [['Protein (g)', c.s1], [`Hedef (${fmt0(t.protein_g)} g)`, null, 'dashed']],
        }),
        chartCard('Haftanın günleri', 'Güne göre ortalama kalori', weekdayCanvas, {
          empty: a.logged_days ? null : 'Kayıt yok.',
          legendItems: [['Ortalama kalori', c.s1], [`Hedef (${fmt0(goal)} kcal)`, null, 'dashed']],
        })),
      a.circumference.length > 1 ? chartCard('Çevre ölçüleri', 'cm', circCanvas, {
        legendItems: circKeys.map(([, label, color]) => [label, color]),
      }) : null,
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'En çok kalori aldığın yiyecekler')), topFoods),
      energyCard,
      a.best_day ? h('p', { class: 'small muted' },
        `Hedefe en yakın gün: ${fmtFullDate(a.best_day.date)} (${fmt0(a.best_day.kcal)} kcal) · En yüksek gün: ${fmtFullDate(a.highest_day.date)} (${fmt0(a.highest_day.kcal)} kcal)`) : null));

    /* ── çizimler ── */
    const labels = a.daily.map((d) => fmtShortDate(d.date));
    if (a.logged_days) {
      makeChart(kcalCanvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Kalori', data: a.daily.map((d) => d.kcal || null), backgroundColor: c.s1, borderRadius: 4, maxBarThickness: 26, order: 1 },
            referenceLine('Hedef', goal, labels.length),
          ],
        },
        options: {
          scales: axes({ yMin: 0, ySuggestedMax: goal * 1.15, xTicks: days > 31 ? 8 : 10 }),
          plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)} kcal` } } },
        },
      });
      makeChart(proteinCanvas, {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: 'Protein', data: a.daily.map((d) => (d.entries ? d.protein : null)), borderColor: c.s1, backgroundColor: c.s1, borderWidth: 2, pointRadius: days > 31 ? 0 : 3, spanGaps: true, tension: 0.25 },
            referenceLine('Hedef', t.protein_g, labels.length),
          ],
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ yMin: 0, xTicks: 6 }),
          plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)} g` } } },
        },
      });
      makeChart(weekdayCanvas, {
        type: 'bar',
        data: {
          labels: a.weekdays.map((w) => w.short),
          datasets: [
            { label: 'Ortalama', data: a.weekdays.map((w) => w.avg_kcal), backgroundColor: c.s1, borderRadius: 4, maxBarThickness: 30, order: 1 },
            referenceLine('Hedef', goal, 7),
          ],
        },
        options: {
          scales: axes({ yMin: 0 }),
          plugins: {
            tooltip: {
              callbacks: {
                title: (items) => a.weekdays[items[0].dataIndex].day,
                label: (it) => (it.datasetIndex === 0 ? `Ortalama: ${fmt0(it.raw)} kcal (${a.weekdays[it.dataIndex].days} gün)` : `Hedef: ${fmt0(it.raw)} kcal`),
              },
            },
          },
        },
      });
      makeChart(mealCanvas, {
        type: 'doughnut',
        data: {
          labels: a.meals.map((m) => m.label),
          datasets: [{ data: a.meals.map((m) => m.kcal), backgroundColor: [c.s1, c.s2, c.s3, c.s4], borderColor: c.surface, borderWidth: 2 }],
        },
        options: { cutout: '62%', plugins: { tooltip: { callbacks: { label: (it) => `${it.label}: ${fmt0(it.raw)} kcal (%${a.meals[it.dataIndex].pct})` } } } },
      });
    }
    if (ms) {
      makeChart(macroCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Protein', 'Karbonhidrat', 'Yağ'],
          datasets: [{ data: [ms.protein_pct, ms.carbs_pct, ms.fat_pct], backgroundColor: [c.s1, c.s2, c.s3], borderColor: c.surface, borderWidth: 2 }],
        },
        options: { cutout: '62%', plugins: { tooltip: { callbacks: { label: (it) => `${it.label}: %${it.raw}` } } } },
      });
    }
    if (a.weight_series.length > 1) {
      const wl = a.weight_series.map((p) => fmtShortDate(p.date));
      makeChart(weightCanvas, {
        type: 'line',
        data: {
          labels: wl,
          datasets: [
            { label: 'Kilo', data: a.weight_series.map((p) => p.weight), borderColor: c.s1, backgroundColor: c.s1, showLine: false, pointRadius: 3.5, pointHoverRadius: 6 },
            { label: '7 günlük ort.', data: a.weight_series.map((p) => p.trend), borderColor: c.s2, backgroundColor: c.s2, borderWidth: 2, pointRadius: 0, tension: 0.3 },
            showTarget ? referenceLine('Hedef', tw, wl.length) : null,
          ].filter(Boolean),
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ xTicks: 8 }),
          plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt1(it.raw)} kg` } } },
        },
      });
    }
    if (a.body_fat_series.length > 1) {
      const fl = a.body_fat_series.map((p) => fmtShortDate(p.date));
      makeChart(fatCanvas, {
        type: 'line',
        data: {
          labels: fl,
          datasets: [{
            label: 'Yağ oranı', data: a.body_fat_series.map((p) => p.body_fat_pct), borderColor: c.s2,
            backgroundColor: a.body_fat_series.map((p) => (p.estimated ? c.surface : c.s2)), pointBorderColor: c.s2,
            borderWidth: 2, pointRadius: 3.5, tension: 0.25,
          }],
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ xTicks: 6 }),
          plugins: { tooltip: { callbacks: { label: (it) => `Yağ oranı: %${fmt1(it.raw)}${a.body_fat_series[it.dataIndex].estimated ? ' (tahmini)' : ''}` } } },
        },
      });
      if (hasComp) {
        makeChart(compCanvas, {
          type: 'line',
          data: {
            labels: fl,
            datasets: [
              { label: 'Yağsız kütle', data: a.body_fat_series.map((p) => p.lean_mass_kg), borderColor: c.s1, backgroundColor: c.s1, borderWidth: 2, pointRadius: 3, tension: 0.25, spanGaps: true },
              { label: 'Yağ kütlesi', data: a.body_fat_series.map((p) => p.fat_mass_kg), borderColor: c.s2, backgroundColor: c.s2, borderWidth: 2, pointRadius: 3, tension: 0.25, spanGaps: true },
            ],
          },
          options: {
            interaction: { mode: 'index', intersect: false },
            scales: axes({ xTicks: 6 }),
            plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt1(it.raw)} kg` } } },
          },
        });
      }
    }
    if (a.circumference.length > 1) {
      makeChart(circCanvas, {
        type: 'line',
        data: {
          labels: a.circumference.map((r) => fmtShortDate(r.date)),
          datasets: circKeys.map(([k, label, color]) => ({
            label, data: a.circumference.map((r) => r[k]), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 3, spanGaps: true, tension: 0.25,
          })),
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ xTicks: 6 }),
          plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt1(it.raw)} cm` } } },
        },
      });
    }
  }

  load();
}
