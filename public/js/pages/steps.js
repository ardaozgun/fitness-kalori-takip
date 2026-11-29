import { api } from '../api.js';
import {
  h, mount, icon, iconTile, bodyTabs, fmt0, fmt1, toast, errorToast, todayStr, addDays, relativeDay, fmtShortDate, fmtFullDate, parseNum, progressBar, field,
} from '../ui.js';
import { makeChart, axes, colors, referenceLine, chartsAvailable } from '../charts.js';

const KM_PER_STEP = 0.00075; // ortalama adım boyu ~75 cm

export async function render(root, ctx) {
  const today = todayStr();
  let date = /^\d{4}-\d{2}-\d{2}$/.test(ctx.params.date || '') && ctx.params.date <= today ? ctx.params.date : today;
  let data = await api(`/steps?end=${today}&days=30`);

  const wrap = h('div', { class: 'stack' });
  mount(root,
    bodyTabs('/adim'),
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Adım'), h('p', { class: 'muted' }, 'Telefonundaki ya da saatindeki adım sayısını buraya yaz; hedefini ve gidişatını takip et.'))),
    wrap);

  const valueFor = (d) => data.days.find((x) => x.date === d)?.steps ?? 0;

  async function save(steps) {
    try {
      data = await api('/steps', { method: 'PUT', body: { date, steps, end: today } });
      toast(steps ? `${relativeDay(date)}: ${fmt0(steps)} adım kaydedildi` : 'Adım kaydı silindi');
      draw();
    } catch (err) {
      errorToast(err);
    }
  }

  function draw() {
    const steps = valueFor(date);
    const goal = data.goal;
    const kcal = steps * data.kcal_per_step;
    const input = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '150000', step: '1', value: steps || '', placeholder: 'ör. 8500', 'aria-label': 'Toplam adım' });
    const dateInput = h('input', { type: 'date', value: date, max: today, 'aria-label': 'Tarih', style: { width: 'auto', height: '34px' }, onchange: (e) => { if (e.target.value && e.target.value <= today) { date = e.target.value; draw(); } } });
    const form = h('form', { class: 'steps-form' },
      field('Toplam adım', input),
      h('button', { class: 'btn btn-primary', type: 'submit' }, icon('save'), 'Kaydet'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = parseNum(input.value);
      if (v === null || v < 0) return toast('Geçerli bir adım sayısı yaz.', 'error');
      save(Math.round(v));
    });
    const add = (n) => save(Math.min(150000, steps + n));

    const goalInput = h('input', { type: 'number', inputmode: 'numeric', min: '1000', max: '100000', step: '500', value: goal });
    const goalForm = h('form', { class: 'steps-form' }, field('Günlük adım hedefi', goalInput), h('button', { class: 'btn', type: 'submit' }, 'Hedefi kaydet'));
    goalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/steps/goal', { method: 'PUT', body: { goal: parseNum(goalInput.value) } });
        data = await api(`/steps?end=${today}&days=30`);
        toast('Adım hedefi güncellendi');
        draw();
      } catch (err) {
        errorToast(err);
      }
    });

    const canvas = h('canvas', { role: 'img', 'aria-label': 'Son 30 günün adım grafiği' });
    wrap.replaceChildren(
      h('div', { class: 'grid grid-main' },
        h('div', { class: 'card' },
          h('div', { class: 'card-head' },
            h('div', { class: 'title-row' }, iconTile('footprints', 'green', 'sm'), h('h2', {}, relativeDay(date))),
            h('div', { class: 'row nowrap', style: { gap: '6px' } },
              h('button', { class: 'btn btn-icon btn-sm', type: 'button', 'aria-label': 'Önceki gün', onclick: () => { date = addDays(date, -1); draw(); } }, icon('chevron-left')),
              dateInput,
              h('button', { class: 'btn btn-icon btn-sm', type: 'button', 'aria-label': 'Sonraki gün', disabled: date >= today, onclick: () => { date = addDays(date, 1); draw(); } }, icon('chevron-right')))),
          h('div', { class: 'steps-hero' },
            h('div', {},
              h('div', { class: 'steps-big' }, fmt0(steps)),
              h('div', { class: 'steps-sub' }, `/ ${fmt0(goal)} adım hedef · ≈ ${fmt1(steps * KM_PER_STEP)} km · ≈ ${fmt0(kcal)} kcal`))),
          h('div', { style: { margin: '14px 0 18px' } }, progressBar(Math.min(steps, goal), goal, steps >= goal ? 'var(--good)' : 'var(--series-3)')),
          form,
          h('div', { class: 'quick-add', style: { marginTop: '10px' } },
            h('span', { class: 'small muted', style: { alignSelf: 'center' } }, 'Hızlı ekle:'),
            [500, 1000, 2000, 5000].map((n) => h('button', { class: 'chip', type: 'button', onclick: () => add(n) }, `+${fmt0(n)}`)),
            steps ? h('button', { class: 'chip', type: 'button', onclick: () => save(0) }, icon('trash'), 'Sıfırla') : null),
          h('p', { class: 'tiny muted', style: { marginTop: '14px' } }, 'İpucu: Telefonunda Sağlık (iPhone), Google Fit, Samsung Health ya da Huawei Sağlık uygulamasında günün toplam adımını görebilirsin.')),
        h('div', { class: 'stack' },
          h('div', { class: 'card' },
            h('div', { class: 'stat-tiles' },
              h('div', { class: 'stat' }, h('div', { class: 'label' }, '7 gün ortalaması'), h('div', { class: 'value' }, fmt0(data.avg_7))),
              h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Hedefe ulaşılan'), h('div', { class: 'value' }, `${data.goal_days_7}/7`), h('div', { class: 'note' }, 'son 7 günde')),
              h('div', { class: 'stat' }, h('div', { class: 'label' }, '30 gün ortalaması'), h('div', { class: 'value' }, fmt0(data.avg))),
              h('div', { class: 'stat' }, h('div', { class: 'label' }, 'En iyi gün'), h('div', { class: 'value' }, data.best ? fmt0(data.best.steps) : '—'), h('div', { class: 'note' }, data.best ? fmtFullDate(data.best.date) : '')))),
          h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Hedef')), goalForm))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Son 30 gün'), h('span', { class: 'sub' }, `Toplam ${fmt0(data.days.reduce((t, d) => t + (d.steps || 0), 0))} adım`)),
        chartsAvailable() ? h('div', { class: 'chart-box' }, canvas) : null,
        h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'swatch', style: { background: 'var(--series-3)' } }), 'Adım'),
          h('span', {}, h('i', { class: 'swatch dashed' }), `Hedef (${fmt0(goal)})`))));

    const c = colors();
    makeChart(canvas, {
      type: 'bar',
      data: {
        labels: data.days.map((d) => fmtShortDate(d.date)),
        datasets: [
          { label: 'Adım', data: data.days.map((d) => d.steps || 0), backgroundColor: data.days.map((d) => (d.date === date ? c.s1 : c.s3)), borderRadius: 5, maxBarThickness: 22, order: 1 },
          referenceLine('Hedef', goal, data.days.length),
        ],
      },
      options: {
        scales: axes({ yMin: 0, ySuggestedMax: goal * 1.2, xTicks: 10 }),
        onClick: (_e, els) => {
          const i = els?.[0]?.index;
          if (i != null && data.days[i]) { date = data.days[i].date; draw(); }
        },
        plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt0(it.raw)}` } } },
      },
    });
  }
  draw();
}
