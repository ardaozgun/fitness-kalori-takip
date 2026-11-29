/**
 * Hızlı antrenman kaydı: program gününü seç, tarihi (varsayılan bugün) ayarla, kaydet.
 * Setler programdaki gibi (geçen seferki kilo/tekrarlarla) "yapıldı" olarak kaydedilir;
 * kilo ve tekrarları tek tek girmek isteyen "Detaylı gir" ile kayıt ekranına geçer.
 */
import { api } from '../api.js';
import { h, icon, toast, errorToast, confirmDialog, todayStr, fmtFullDate, field, parseNum, exerciseAnim } from '../ui.js';

const firstNum = (text) => {
  const m = /\d+(?:[.,]\d+)?/.exec(String(text ?? ''));
  return m ? Number(m[0].replace(',', '.')) : null;
};

async function lastPerformance() {
  const st = await api(`/workouts/stats?today=${todayStr()}`);
  return new Map(Object.values(st.last || {}).map((l) => [l.name.toLocaleLowerCase('tr'), l]));
}

/** Program gününden kaydedilecek hareketler (ısınma + ana setler, hepsi yapıldı) */
function exercisesFor(day, lastBy) {
  return day.exercises.map((e) => {
    const last = lastBy.get(e.name.toLocaleLowerCase('tr'));
    if (e.type === 'cardio') {
      return { name: e.name, sets: Array.from({ length: Math.max(1, e.sets || 1) }, (_, i) => ({ minutes: last?.sets?.[i]?.minutes ?? firstNum(e.reps), km: last?.sets?.[i]?.km ?? null, done: true })) };
    }
    const warm = Array.from({ length: e.warmup_sets || 0 }, (_, i) => ({
      reps: last?.warmups?.[i]?.reps ?? [10, 6, 4, 3, 2][Math.min(i, 4)], weight_kg: last?.warmups?.[i]?.weight_kg ?? null, warmup: true, done: true,
    }));
    const work = Array.from({ length: Math.max(1, e.sets || 1) }, (_, i) => {
      const prev = last?.sets?.[i] || last?.sets?.[last.sets.length - 1];
      return { reps: prev?.reps ?? firstNum(e.reps), weight_kg: prev?.weight_kg ?? e.weight_kg ?? null, done: true };
    });
    return { name: e.name, sets: [...warm, ...work] };
  });
}

/**
 * @param {{programs: object[], programId?: number, dayIndex?: number, date?: string, navigate: Function, onSaved?: Function}} opts
 */
export async function quickLogDialog({ programs, programId, dayIndex = 0, date, navigate, onSaved }) {
  if (!programs.length) {
    toast('Önce bir program ekle ya da serbest antrenman kaydet.', 'error');
    return;
  }
  let lastBy;
  try {
    lastBy = await lastPerformance();
  } catch (err) {
    errorToast(err);
    return;
  }
  const today = todayStr();
  const dlg = h('dialog', { class: 'modal' });
  const close = () => { dlg.close(); dlg.remove(); };

  const pick = h('select', { 'aria-label': 'Antrenman' }, programs.map((p) => h('optgroup', { label: p.name }, p.days.map((d, i) => h('option', { value: `${p.id}:${i}` }, d.name)))));
  pick.value = `${programId ?? programs[0].id}:${dayIndex}`;
  if (!pick.value) pick.selectedIndex = 0;
  const dateInput = h('input', { type: 'date', value: date && date <= today ? date : today, max: today, required: true });
  const dur = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '600', placeholder: 'ör. 60' });
  const notes = h('input', { maxlength: '1000', placeholder: 'İsteğe bağlı' });
  const summary = h('div', { class: 'quick-summary' });
  const dateHint = h('div', { class: 'small muted' });

  const selected = () => {
    const [pid, di] = pick.value.split(':').map(Number);
    const p = programs.find((x) => x.id === pid) || programs[0];
    return { p, di: Math.min(di, p.days.length - 1), day: p.days[Math.min(di, p.days.length - 1)] };
  };
  const drawSummary = () => {
    const { day } = selected();
    summary.replaceChildren(...day.exercises.map((e) => h('div', { class: 'ex-row' },
      exerciseAnim(e.frames, { size: 'xs', alt: e.name }),
      h('div', { class: 'info' }, h('b', {}, e.name)),
      h('div', { class: 'sets' }, `${e.warmup_sets ? `${e.warmup_sets}I + ` : ''}${e.sets} × ${e.reps}`))));
  };
  const drawDate = () => {
    dateHint.textContent = dateInput.value === today ? 'Bugün yaptığın antrenman olarak kaydedilir.' : `${fmtFullDate(dateInput.value)} tarihine kaydedilir.`;
  };
  pick.addEventListener('change', drawSummary);
  dateInput.addEventListener('change', drawDate);

  const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('check'), 'Kaydet');
  const form = h('form', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('h2', {}, 'Antrenmanı kaydet'),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
    field('Antrenman', pick),
    h('div', { class: 'form-grid' }, h('div', {}, field('Tarih', dateInput), dateHint), field('Süre (dk)', dur), h('div', { class: 'wide' }, field('Not', notes))),
    h('div', { style: { maxHeight: '32vh', overflowY: 'auto' } }, summary),
    h('p', { class: 'tiny muted' }, 'Setler programdaki gibi (varsa geçen seferki kilo ve tekrarlarla) kaydedilir. Kilo ve tekrarları tek tek girmek istersen "Detaylı gir"i kullan.'),
    h('div', { class: 'modal-actions' },
      h('button', {
        class: 'btn btn-ghost', type: 'button',
        onclick: () => {
          const { p, di } = selected();
          close();
          navigate(`/antrenman/basla?program=${p.id}&day=${di}&date=${dateInput.value}`);
        },
      }, icon('pencil'), 'Detaylı gir'),
      save));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { p, di, day } = selected();
    const d = dateInput.value;
    if (!d || d > today) return toast('Tarih geçersiz.', 'error');
    save.disabled = true;
    try {
      const existing = (await api(`/workouts/sessions?from=${d}&to=${d}`)).sessions;
      if (existing.some((x) => x.day_name === day.name) && !(await confirmDialog(`${fmtFullDate(d)} günü için "${day.name}" zaten kayıtlı. Yine de bir kayıt daha eklensin mi?`, { okText: 'Ekle' }))) {
        save.disabled = false;
        return;
      }
      await api('/workouts/sessions', {
        method: 'POST',
        body: { date: d, program_id: p.id, program_name: p.name, day_name: day.name, duration_min: parseNum(dur.value), notes: notes.value, exercises: exercisesFor(day, lastBy) },
      });
      close();
      toast(`${day.name} · ${d === today ? 'bugüne' : fmtFullDate(d)} kaydedildi 💪`);
      onSaved?.();
    } catch (err) {
      errorToast(err);
      save.disabled = false;
    }
  });
  dlg.append(form);
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  drawSummary();
  drawDate();
}
