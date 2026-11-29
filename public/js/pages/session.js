import { api } from '../api.js';
import { h, mount, icon, exerciseAnim, fmt0, fmt1, fmtLongDate, toast, errorToast, confirmDialog, alertBox } from '../ui.js';
import { showExercise } from '../components/exercise-picker.js';

export async function render(root, ctx) {
  const { session: s } = await api(`/workouts/sessions/${Number(ctx.params.id)}`);
  const isCardio = (e) => e.type === 'cardio';

  const del = async () => {
    if (!(await confirmDialog('Bu antrenman kaydı silinsin mi?', { okText: 'Sil', danger: true }))) return;
    try {
      await api(`/workouts/sessions/${s.id}`, { method: 'DELETE' });
      toast('Antrenman silindi');
      ctx.navigate('/antrenman?tab=ilerleme');
    } catch (err) {
      errorToast(err);
    }
  };

  mount(root,
    h('a', { class: 'back-link', href: '#/antrenman?tab=ilerleme' }, icon('arrow-left'), 'Geçmiş antrenmanlar'),
    h('div', { class: 'page-head' },
      h('div', {},
        h('span', { class: 'eyebrow' }, s.program_name || 'Serbest antrenman'),
        h('h1', {}, s.day_name || 'Antrenman'),
        h('p', { class: 'muted' }, fmtLongDate(s.date))),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: `#/antrenman/basla?edit=${s.id}` }, icon('pencil'), 'Düzenle'),
        h('a', { class: 'btn btn-primary', href: `#/antrenman/basla?from=${s.id}` }, icon('repeat'), 'Tekrarla'),
        h('button', { class: 'btn btn-icon btn-danger', type: 'button', title: 'Sil', 'aria-label': 'Antrenmanı sil', onclick: del }, icon('trash')))),
    ctx.params.rekor ? alertBox('good', null, h('b', {}, 'Tebrikler! '), 'Bu antrenmanda yeni kişisel rekor kırdın 🏆') : null,
    h('div', { class: 'stat-tiles', style: { margin: '16px 0' } },
      h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Süre'), h('div', { class: 'value' }, s.duration_min ? fmt0(s.duration_min) : '—', s.duration_min ? h('small', {}, ' dk') : null)),
      h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Hareket'), h('div', { class: 'value' }, fmt0(s.exercise_count))),
      h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Set'), h('div', { class: 'value' }, fmt0(s.set_count))),
      h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Hacim'), h('div', { class: 'value' }, fmt0(s.volume_kg), h('small', {}, ' kg')))),
    s.notes ? h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'section-title' }, 'Notlar'), h('p', { style: { whiteSpace: 'pre-wrap' } }, s.notes)) : null,
    h('div', { class: 'grid grid-2' }, s.exercises.map((e) => {
      const vol = e.sets.reduce((t, x) => t + (x.done && !x.warmup && x.reps && x.weight_kg ? x.reps * x.weight_kg : 0), 0);
      return h('div', { class: 'card' },
        h('div', { class: 'log-ex-head' },
          h('button', { type: 'button', style: { border: 0, padding: 0, background: 'none', cursor: 'pointer' }, onclick: () => showExercise(e), title: 'Hareketi göster' },
            exerciseAnim(e.frames, { size: 'sm', alt: e.name })),
          h('div', { class: 'info' }, h('b', {}, e.name), h('div', { class: 'meta' }, [e.muscle, vol ? `${fmt0(vol)} kg hacim` : null].filter(Boolean).join(' · ')))),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Set'), h('th', { class: 'num' }, isCardio(e) ? 'Dakika' : 'Kg'), h('th', { class: 'num' }, isCardio(e) ? 'Km' : 'Tekrar'))),
          h('tbody', {}, (() => {
            let wi = 0;
            let ki = 0;
            return e.sets.map((x) => ({ x, label: x.warmup ? `Isınma ${++wi}` : String(++ki) }));
          })().map(({ x, label }) => h('tr', { class: x.warmup ? 'muted' : null },
            h('td', {}, label),
            h('td', { class: 'num' }, isCardio(e) ? (x.minutes != null ? fmt1(x.minutes) : '–') : (x.weight_kg != null ? fmt1(x.weight_kg) : '–')),
            h('td', { class: 'num' }, isCardio(e) ? (x.km != null ? fmt1(x.km) : '–') : (x.reps ?? '–')))))));
    })));
}
