/**
 * Haftalık antrenman planı: hangi gün hangi antrenman (ör. Pzt İtiş, Sal Çekiş, Çar Bacak)
 * ve bu haftanın takibi (yapıldı / kaçırıldı / bugün / planlı / dinlenme).
 */
import { api } from '../api.js';
import { h, icon, toast, errorToast, todayStr, exerciseAnim } from '../ui.js';

export const WEEKDAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const WEEKDAY_LONG = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const STATUS = {
  done: { icon: 'check', text: 'Yapıldı' },
  missed: { icon: 'x', text: 'Kaçırıldı' },
  today: { icon: 'play', text: 'Bugün' },
  planned: { icon: 'calendar', text: 'Planlı' },
  rest: { icon: 'moon', text: 'Dinlenme' },
};
// haftada kaç gün → hangi günler (0 = Pazartesi)
const PATTERNS = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

const dayNum = (date) => Number(date.slice(8, 10));

/** Geniş görünüm: 7 sütun (telefonda yatay kayar) */
export function weekStrip(schedule, { onDay } = {}) {
  return h('div', { class: 'week-plan' }, schedule.days.map((d) => {
    const st = STATUS[d.status];
    const href = d.session_id ? `#/antrenman/kayit?id=${d.session_id}` : null;
    // yapılmamış, bugün ya da geçmiş günler: o tarihe kayıt ekle
    const canLog = !href && d.date <= schedule.today && onDay;
    const tag = href ? 'a' : canLog ? 'button' : 'div';
    return h(tag, {
      class: `wp-day st-${d.status}`, href, type: canLog ? 'button' : null, onclick: canLog ? () => onDay(d) : null,
      title: d.day_name ? `${d.label}: ${d.day_name}${canLog ? ' · kaydetmek için dokun' : ''}` : `${d.label}: dinlenme`,
    },
      h('div', { class: 'wp-top' },
        h('span', { class: 'wp-wd' }, WEEKDAY_SHORT[d.weekday]),
        h('span', { class: 'wp-date num' }, dayNum(d.date))),
      h('div', { class: 'wp-name' }, d.day_name || 'Dinlenme'),
      d.preview.length ? h('div', { class: 'wp-thumbs' }, d.preview.slice(0, 3).map((e) => exerciseAnim(e.frames, { size: 'xs', alt: e.name }))) : null,
      h('span', { class: 'wp-status' }, icon(st.icon), st.text));
  }));
}

/** Küçük görünüm (panel): 7 yuvarlak */
export function weekDots(schedule) {
  return h('div', { class: 'week-dots', role: 'list', 'aria-label': 'Bu haftanın antrenman planı' }, schedule.days.map((d) => h('div', {
    class: `wd-dot st-${d.status}`, role: 'listitem', title: `${d.label}: ${d.day_name || 'Dinlenme'} · ${STATUS[d.status].text}`,
  },
  h('span', { class: 'c' }, d.status === 'done' ? icon('check') : d.status === 'missed' ? icon('x') : d.status === 'rest' ? '' : icon('dumbbell')),
  h('span', { class: 'l' }, WEEKDAY_SHORT[d.weekday]))));
}

/** Plan düzenleme penceresi */
export function editSchedule(programs, schedule, onSaved) {
  const dlg = h('dialog', { class: 'modal wide' });
  const close = () => { dlg.close(); dlg.remove(); };
  const optionsFor = () => [
    h('option', { value: '' }, 'Dinlenme'),
    ...programs.map((p) => h('optgroup', { label: p.name }, p.days.map((d, i) => h('option', { value: `${p.id}:${i}` }, d.name)))),
  ];
  const selects = schedule.days.map((d) => {
    const sel = h('select', { 'aria-label': `${WEEKDAY_LONG[d.weekday]} antrenmanı` }, optionsFor());
    sel.value = d.program_id ? `${d.program_id}:${d.day_index}` : '';
    return sel;
  });

  // otomatik doldur: program + haftada kaç gün
  const progSel = h('select', { 'aria-label': 'Program' }, programs.map((p) => h('option', { value: String(p.id) }, p.name)));
  const freqSel = h('select', { 'aria-label': 'Haftada kaç gün' }, [2, 3, 4, 5, 6].map((n) => h('option', { value: String(n) }, `Haftada ${n} gün`)));
  const syncFreq = () => {
    const p = programs.find((x) => String(x.id) === progSel.value);
    const n = p ? p.days.length : 3;
    freqSel.value = String(n === 1 ? 3 : n === 2 ? 3 : Math.min(6, n));
  };
  progSel.addEventListener('change', syncFreq);
  syncFreq();
  const autoFill = () => {
    const p = programs.find((x) => String(x.id) === progSel.value);
    if (!p) return;
    const days = PATTERNS[Number(freqSel.value)] || PATTERNS[3];
    selects.forEach((s) => { s.value = ''; });
    days.forEach((wd, i) => { selects[wd].value = `${p.id}:${i % p.days.length}`; });
    toast('Plan dolduruldu; istediğin günü değiştirip kaydet.');
  };

  const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('save'), 'Planı kaydet');
  const form = h('form', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('div', {}, h('h2', {}, 'Haftalık planın'), h('p', { class: 'small muted', style: { marginTop: '4px' } }, 'Her güne bir antrenman seç ya da dinlenme günü bırak.')),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
    programs.length ? h('div', { class: 'plan-auto' },
      h('span', { class: 'small', style: { fontWeight: 600 } }, 'Hızlı doldur:'), progSel, freqSel,
      h('button', { class: 'btn btn-sm btn-soft', type: 'button', onclick: autoFill }, icon('sparkles'), 'Doldur')) : null,
    h('div', { class: 'plan-rows' }, selects.map((sel, i) => h('label', { class: `plan-row${schedule.days[i].date === schedule.today ? ' is-today' : ''}` },
      h('span', { class: 'plan-day' }, WEEKDAY_LONG[i], schedule.days[i].date === schedule.today ? h('span', { class: 'badge brand' }, 'Bugün') : null),
      sel))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'), save));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      const days = selects.map((s, weekday) => {
        if (!s.value) return { weekday, program_id: null };
        const [pid, di] = s.value.split(':').map(Number);
        return { weekday, program_id: pid, day_index: di };
      });
      const res = await api(`/workouts/schedule?today=${todayStr()}`, { method: 'PUT', body: { days } });
      toast('Haftalık plan kaydedildi');
      close();
      onSaved?.(res);
    } catch (err) {
      errorToast(err);
      save.disabled = false;
    }
  });
  dlg.append(form);
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
