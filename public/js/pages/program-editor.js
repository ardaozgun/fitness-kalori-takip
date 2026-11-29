import { api } from '../api.js';
import { h, mount, icon, exerciseAnim, toast, errorToast, confirmDialog, parseNum, field } from '../ui.js';
import { pickExercise, showExercise, loadLibrary, findInLibrary } from '../components/exercise-picker.js';
import { deleteProgram } from './workouts.js';

const blankDay = (i) => ({ name: `Gün ${i + 1}`, exercises: [] });

export async function render(root, ctx) {
  const id = ctx.params.id ? Number(ctx.params.id) : null;
  const [lib, existing] = await Promise.all([loadLibrary(), id ? api(`/workouts/programs/${id}`).then((r) => r.program) : null]);
  const program = existing
    ? { name: existing.name, description: existing.description || '', days: existing.days.map((d) => ({ name: d.name, exercises: d.exercises.map((e) => ({ ...e })) })) }
    : { name: '', description: '', days: [blankDay(0)] };
  let dirty = false;
  const markDirty = () => { dirty = true; };

  const name = h('input', { value: program.name, maxlength: '80', placeholder: 'ör. Haftalık programım, PPL, Evde antrenman', required: true, oninput: (e) => { program.name = e.target.value; markDirty(); } });
  const desc = h('input', { value: program.description, maxlength: '400', placeholder: 'İsteğe bağlı: hedef, hangi günler…', oninput: (e) => { program.description = e.target.value; markDirty(); } });
  const daysWrap = h('div');
  const saveBtn = h('button', { class: 'btn btn-primary btn-lg', type: 'button' }, icon('save'), existing ? 'Değişiklikleri kaydet' : 'Programı kaydet');

  const infoFor = (e) => findInLibrary(lib, e.name) || { name: e.name, frames: e.frames || [], muscle: e.muscle, type: e.type };

  function numInput(value, { label, min, max, step = '1', onChange, placeholder = '' }) {
    return h('label', { class: 'field' }, label,
      h('input', { type: 'number', inputmode: step === '1' ? 'numeric' : 'decimal', min, max, step, value: value ?? '', placeholder, oninput: (e) => { onChange(parseNum(e.target.value)); markDirty(); } }));
  }

  function exerciseEditor(day, ex, i) {
    const info = infoFor(ex);
    const cardio = info.type === 'cardio';
    const move = (dir) => {
      const j = i + dir;
      if (j < 0 || j >= day.exercises.length) return;
      [day.exercises[i], day.exercises[j]] = [day.exercises[j], day.exercises[i]];
      markDirty();
      renderDays();
    };
    return h('div', { class: 'editor-ex' },
      h('button', { type: 'button', class: 'btn-reset', style: { border: 0, padding: 0, background: 'none', cursor: 'pointer' }, title: 'Hareketi göster', onclick: () => showExercise(info) },
        exerciseAnim(info.frames, { size: 'sm', alt: ex.name })),
      h('div', { style: { minWidth: 0 } },
        h('div', { class: 'ex-name' }, ex.name),
        h('div', { class: 'tiny muted' }, [info.muscle, info.equipment].filter(Boolean).join(' · ') || 'Kendi hareketin'),
        h('div', { class: 'fields' },
          cardio ? null : numInput(ex.warmup_sets ?? 0, { label: 'Isınma seti', min: 0, max: 10, placeholder: '0', onChange: (v) => { ex.warmup_sets = v ?? 0; } }),
          numInput(ex.sets, { label: cardio ? 'Set' : 'Ana set', min: 1, max: 20, onChange: (v) => { ex.sets = v; } }),
          h('label', { class: 'field' }, cardio ? 'Süre / tekrar' : 'Tekrar',
            h('input', { value: ex.reps ?? '', maxlength: '40', placeholder: cardio ? '20 dk' : '8-12', oninput: (e) => { ex.reps = e.target.value; markDirty(); } })),
          numInput(ex.weight_kg, { label: 'Kilo (kg)', min: 0, max: 1000, step: '0.5', placeholder: '—', onChange: (v) => { ex.weight_kg = v; } })),
        h('input', { value: ex.note || '', maxlength: '200', placeholder: 'Not (isteğe bağlı): tempo, tutuş, süper set…', style: { marginTop: '8px', height: '36px', fontSize: '0.88rem' }, oninput: (e) => { ex.note = e.target.value; markDirty(); } })),
      h('div', { class: 'ord' },
        h('button', { class: 'btn btn-icon btn-sm btn-ghost', type: 'button', title: 'Yukarı taşı', 'aria-label': `${ex.name} yukarı`, disabled: i === 0, onclick: () => move(-1) }, icon('arrow-up')),
        h('button', { class: 'btn btn-icon btn-sm btn-ghost', type: 'button', title: 'Aşağı taşı', 'aria-label': `${ex.name} aşağı`, disabled: i === day.exercises.length - 1, onclick: () => move(1) }, icon('arrow-down')),
        h('button', { class: 'btn btn-icon btn-sm btn-ghost btn-danger', type: 'button', title: 'Kaldır', 'aria-label': `${ex.name} kaldır`, onclick: () => { day.exercises.splice(i, 1); markDirty(); renderDays(); } }, icon('trash'))));
  }

  function renderDays() {
    mount(daysWrap, ...program.days.map((day, di) => h('div', { class: 'editor-day' },
      h('div', { class: 'editor-day-head' },
        h('span', { class: 'badge brand' }, `${di + 1}. gün`),
        h('input', { value: day.name, maxlength: '60', 'aria-label': 'Gün adı', placeholder: 'ör. İtiş, Bacak, Pazartesi', oninput: (e) => { day.name = e.target.value; markDirty(); } }),
        program.days.length > 1 ? h('button', {
          class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Günü sil', 'aria-label': `${day.name} gününü sil`,
          onclick: async () => {
            if (day.exercises.length && !(await confirmDialog(`"${day.name}" günü ve içindeki ${day.exercises.length} hareket silinsin mi?`, { okText: 'Sil', danger: true }))) return;
            program.days.splice(di, 1);
            markDirty();
            renderDays();
          },
        }, icon('trash')) : null),
      day.exercises.length ? h('div', {}, day.exercises.map((ex, i) => exerciseEditor(day, ex, i)))
        : h('p', { class: 'small muted', style: { padding: '8px 2px' } }, 'Bu güne henüz hareket eklenmedi.'),
      h('button', {
        class: 'btn btn-soft btn-block', type: 'button', style: { marginTop: '10px' },
        onclick: () => pickExercise((picked) => {
          day.exercises.push({ name: picked.name, warmup_sets: 0, sets: 3, reps: picked.type === 'cardio' ? '20 dk' : '10', weight_kg: null, note: '' });
          markDirty();
          renderDays();
        }, { title: `${day.name}: hareket ekle` }),
      }, icon('plus'), 'Hareket ekle'))),
    program.days.length < 7 ? h('button', {
      class: 'btn btn-block', type: 'button', style: { marginTop: '12px', borderStyle: 'dashed' },
      onclick: () => { program.days.push(blankDay(program.days.length)); markDirty(); renderDays(); },
    }, icon('circle-plus'), 'Gün ekle') : null);
  }

  saveBtn.addEventListener('click', async () => {
    if (program.name.trim().length < 2) {
      toast('Programa bir ad ver.', 'error');
      name.focus();
      return;
    }
    saveBtn.disabled = true;
    try {
      const payload = { name: program.name, description: program.description, days: program.days };
      const res = existing
        ? await api(`/workouts/programs/${id}`, { method: 'PUT', body: payload })
        : await api('/workouts/programs', { method: 'POST', body: payload });
      dirty = false;
      toast(existing ? 'Program güncellendi' : `"${res.program.name}" kaydedildi`);
      ctx.navigate('/antrenman?tab=programlar');
    } catch (err) {
      errorToast(err);
      saveBtn.disabled = false;
    }
  });

  renderDays();
  mount(root,
    h('a', { class: 'back-link', href: '#/antrenman' }, icon('arrow-left'), 'Antrenman'),
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, existing ? 'Programı düzenle' : 'Yeni program'),
        h('p', { class: 'muted' }, 'Günleri ve hareketleri ekle; her hareket için ısınma seti, ana set, tekrar ve kiloyu yaz.')),
      existing ? h('button', {
        class: 'btn btn-danger', type: 'button',
        onclick: async () => {
          try {
            if (await deleteProgram(ctx, { id, name: existing.name })) {
              dirty = false;
              ctx.navigate('/antrenman');
            }
          } catch (err) {
            errorToast(err);
          }
        },
      }, icon('trash'), 'Programı sil') : null),
    h('div', { class: 'stack' },
      h('div', { class: 'card' }, h('div', { class: 'form-grid' },
        h('div', { class: 'wide' }, field('Program adı', name)),
        h('div', { class: 'wide' }, field('Açıklama', desc)))),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Günler ve hareketler'), h('span', { class: 'sub' }, 'En fazla 7 gün')), daysWrap),
      h('div', { class: 'sticky-save' }, h('div', { class: 'cart-total' },
        h('div', {}, h('div', { style: { fontWeight: 700 } }, program.name || 'Yeni program'), h('div', { class: 'small muted' }, 'Kaydetmeyi unutma')),
        h('span', { class: 'spacer' }),
        saveBtn))));
  if (!existing) name.focus();

  const beforeUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  return () => window.removeEventListener('beforeunload', beforeUnload);
}
