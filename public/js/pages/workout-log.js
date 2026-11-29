import { api } from '../api.js';
import {
  h, mount, icon, exerciseAnim, toast, errorToast, confirmDialog, parseNum, fmt0, fmt1, todayStr, field, debounce,
} from '../ui.js';
import { pickExercise, showExercise, loadLibrary, findInLibrary } from '../components/exercise-picker.js';
import { readDraft } from './workouts.js';

const DRAFT_KEY = 'workout-draft';
const saveDraftNow = (d) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch { /* depolama dolu/kapalı */ }
};
const clearDraft = () => {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch { /* yok say */ }
};
const firstNum = (text) => {
  const m = /\d+(?:[.,]\d+)?/.exec(String(text ?? ''));
  return m ? Number(m[0].replace(',', '.')) : null;
};
const clock = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${hh ? `${hh}:` : ''}${String(mm).padStart(hh ? 2 : 1, '0')}:${String(ss).padStart(2, '0')}`;
};

export async function render(root, ctx) {
  const [lib, stats] = await Promise.all([loadLibrary(), api(`/workouts/stats?today=${todayStr()}`)]);
  const lastByName = new Map(Object.values(stats.last || {}).map((l) => [l.name.toLocaleLowerCase('tr'), l]));
  const lastOf = (name) => lastByName.get(String(name).toLocaleLowerCase('tr')) || null;
  const recordByName = new Map((stats.records || []).map((r) => [r.name.toLocaleLowerCase('tr'), r]));
  const infoFor = (name, fallback = {}) => findInLibrary(lib, name) || { name, frames: fallback.frames || [], muscle: fallback.muscle || null, type: fallback.type || 'strength' };

  const round25 = (v) => Math.round(v / 2.5) * 2.5;
  /** Isınma setleri (warmup: true) + ana setler; değerler geçen seferden ya da programdan gelir */
  function setsFor(name, count, plan = {}, warmups = 0) {
    const last = lastOf(name);
    const cardio = infoFor(name).type === 'cardio';
    const work = Array.from({ length: Math.max(1, Math.min(30, count || 1)) }, (_, i) => {
      const prev = last?.sets?.[i] || last?.sets?.[last.sets.length - 1];
      return {
        reps: prev?.reps ?? firstNum(plan.reps),
        weight_kg: prev?.weight_kg ?? plan.weight_kg ?? null,
        minutes: prev?.minutes ?? (cardio ? firstNum(plan.reps) : null),
        km: prev?.km ?? null,
        warmup: false,
        done: false,
      };
    });
    const topWeight = work[0]?.weight_kg;
    const nWarm = cardio ? 0 : Math.max(0, Math.min(10, warmups || 0));
    const warm = Array.from({ length: nWarm }, (_, i) => {
      const prev = last?.warmups?.[i];
      const pct = nWarm === 1 ? 0.5 : 0.4 + (0.3 * i) / (nWarm - 1);
      return {
        reps: prev?.reps ?? [10, 6, 4, 3, 2][Math.min(i, 4)],
        weight_kg: prev?.weight_kg ?? (topWeight ? round25(topWeight * pct) : null),
        minutes: null,
        km: null,
        warmup: true,
        done: false,
      };
    });
    return [...warm, ...work];
  }
  const targetText = (e) => `${e.warmup_sets ? `${e.warmup_sets} ısınma + ` : ''}${e.sets} × ${e.reps}`;
  const fromPlan = (e) => ({
    name: e.name, target: targetText(e), target_reps: e.reps, note: e.note || '', sets: setsFor(e.name, e.sets, e, e.warmup_sets || 0),
  });

  // ── Taslağı belirle ──
  let draft = null;
  let editId = null;
  const existingDraft = readDraft();
  if (ctx.params.edit) {
    const { session } = await api(`/workouts/sessions/${Number(ctx.params.edit)}`);
    editId = session.id;
    draft = {
      started_at: null, date: session.date, duration_min: session.duration_min, notes: session.notes || '',
      program_id: session.program_id, program_name: session.program_name, day_name: session.day_name,
      exercises: session.exercises.map((e) => ({ name: e.name, target: '', note: e.note || '', sets: e.sets.map((s) => ({ ...s })) })),
    };
  } else if (ctx.params.program !== undefined || ctx.params.from) {
    const sameDay = existingDraft && !ctx.params.from && existingDraft.program_id === Number(ctx.params.program) && (existingDraft.day_index ?? 0) === (Number(ctx.params.day) || 0);
    if (sameDay) {
      draft = existingDraft;
    } else if (existingDraft && !(await confirmDialog('Devam eden bir antrenmanın var. Onu silip yenisine başlansın mı?', { okText: 'Yenisine başla', danger: true }))) {
      draft = existingDraft;
    } else if (ctx.params.from) {
      const { session } = await api(`/workouts/sessions/${Number(ctx.params.from)}`);
      draft = {
        started_at: Date.now(), date: todayStr(), notes: '', program_id: session.program_id, program_name: session.program_name, day_name: session.day_name,
        exercises: session.exercises.map((e) => ({ name: e.name, target: '', note: e.note || '', sets: e.sets.map((s) => ({ ...s, done: false })) })),
      };
    } else {
      const { program } = await api(`/workouts/programs/${Number(ctx.params.program)}`);
      const dayIdx = Math.min(Math.max(Number(ctx.params.day) || 0, 0), program.days.length - 1);
      const day = program.days[dayIdx];
      const pickedDate = /^\d{4}-\d{2}-\d{2}$/.test(ctx.params.date || '') && ctx.params.date <= todayStr() ? ctx.params.date : todayStr();
      draft = {
        started_at: pickedDate === todayStr() ? Date.now() : null, date: pickedDate, notes: '', program_id: program.id, program_name: program.name, day_name: day.name, day_index: dayIdx,
        exercises: day.exercises.map(fromPlan),
      };
    }
  } else {
    draft = existingDraft || { started_at: Date.now(), date: todayStr(), notes: '', program_id: null, program_name: null, day_name: null, exercises: [] };
  }
  const persist = editId ? () => {} : debounce(() => saveDraftNow(draft), 250);
  const persistNow = () => { if (!editId) saveDraftNow(draft); };
  if (!editId) {
    saveDraftNow(draft);
    // yenilemede taslaktan devam etsin (programdan yeniden başlatmasın)
    if (ctx.params.program !== undefined || ctx.params.from) history.replaceState(null, '', '#/antrenman/basla');
  }

  // ── Üst özet ──
  const clockEl = h('div', { class: 'clock' }, '0:00');
  const doneEl = h('div', { class: 'num', style: { fontWeight: 700 } });
  const volEl = h('div', { class: 'num', style: { fontWeight: 700 } });
  const finishBtn = h('button', { class: 'btn btn-primary', type: 'button' }, icon('check'), editId ? 'Kaydet' : 'Bitir');
  const exWrap = h('div');

  function totals() {
    let sets = 0;
    let warm = 0;
    let vol = 0;
    for (const e of draft.exercises) {
      for (const x of e.sets) {
        if (!x.done) continue;
        if (x.warmup) { warm++; continue; }
        sets++;
        if (x.reps && x.weight_kg) vol += x.reps * x.weight_kg;
      }
    }
    return { sets, warm, vol, any: sets + warm };
  }
  function updateHead() {
    const t = totals();
    doneEl.textContent = `${t.sets} set${t.warm ? ` +${t.warm} ısınma` : ''}`;
    volEl.textContent = `${fmt0(t.vol)} kg`;
    if (draft.started_at) clockEl.textContent = clock((Date.now() - draft.started_at) / 1000);
    else clockEl.textContent = draft.duration_min ? `${draft.duration_min} dk` : '—';
  }

  // ── Hareket kartları ──
  const repsHint = (ex) => firstNum(ex.target_reps ?? ex.target?.split('×')[1]);
  function setRow(ex, s, label, prev, cardio) {
    const row = h('tr', { class: [s.done ? 'done' : '', s.warmup ? 'warmup' : ''].join(' ').trim() || null });
    const inp = (key, { step = '1', max = 1000, placeholder = '' } = {}) => h('input', {
      type: 'number', inputmode: step === '1' ? 'numeric' : 'decimal', min: '0', max: String(max), step, value: s[key] ?? '', placeholder,
      'aria-label': `${ex.name} ${label} ${key === 'weight_kg' ? 'kilo' : key === 'reps' ? 'tekrar' : key === 'minutes' ? 'dakika' : 'kilometre'}`,
      oninput: (e) => { s[key] = parseNum(e.target.value); persist(); updateHead(); },
    });
    const check = h('button', {
      class: 'set-check', type: 'button', 'aria-pressed': String(Boolean(s.done)), 'aria-label': `${label} tamamla`,
      onclick: () => {
        s.done = !s.done;
        if (s.done && !cardio && s.reps == null && !s.warmup) s.reps = repsHint(ex) ?? null;
        row.classList.toggle('done', s.done);
        check.setAttribute('aria-pressed', String(s.done));
        persistNow();
        updateHead();
      },
    }, icon('check'));
    const hint = repsHint(ex);
    row.append(
      h('td', { class: 'set-no' }, s.warmup ? h('span', { class: 'warm-tag', title: 'Isınma seti' }, label) : label),
      h('td', { class: 'prev' }, prev ? (cardio ? `${prev.minutes ?? '–'} dk` : `${prev.weight_kg != null ? fmt1(prev.weight_kg) : '–'} × ${prev.reps ?? '–'}`) : '–'),
      cardio ? h('td', {}, inp('minutes', { step: '0.5', max: 600 })) : h('td', {}, inp('weight_kg', { step: '0.5', placeholder: 'kg' })),
      cardio ? h('td', {}, inp('km', { step: '0.1', max: 500 })) : h('td', {}, inp('reps', { placeholder: !s.warmup && hint != null ? String(hint) : '' })),
      h('td', {}, check));
    return row;
  }

  function exerciseCard(ex, ei) {
    const info = infoFor(ex.name);
    const cardio = info.type === 'cardio';
    const last = lastOf(ex.name);
    const rec = recordByName.get(ex.name.toLocaleLowerCase('tr'));
    let wi = 0;
    let ki = 0;
    const rows = ex.sets.map((x) => (x.warmup
      ? setRow(ex, x, `I${++wi}`, last?.warmups?.[wi - 1], cardio)
      : setRow(ex, x, String(++ki), last?.sets?.[ki - 1], cardio)));
    const fmtSet = (x) => (cardio ? `${x.minutes ?? '–'} dk` : `${x.weight_kg != null ? fmt1(x.weight_kg) : '–'}×${x.reps ?? '–'}`);
    return h('div', { class: 'card log-ex' },
      h('div', { class: 'log-ex-head' },
        h('button', { type: 'button', style: { border: 0, padding: 0, background: 'none', cursor: 'pointer' }, title: 'Hareketi göster', onclick: () => showExercise(info, { record: rec }) },
          exerciseAnim(info.frames, { size: 'sm', alt: ex.name })),
        h('div', { class: 'info' },
          h('b', {}, ex.name),
          h('div', { class: 'meta' }, [ex.target ? `Hedef ${ex.target}` : null, ex.note || null].filter(Boolean).join(' · ') || info.muscle || ''),
          last && last.sets.length ? h('div', { class: 'tiny muted', style: { marginTop: '2px' } }, `Geçen sefer (${new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${last.date}T00:00:00Z`))}): `,
            last.sets.map(fmtSet).join(', ')) : null),
        h('button', {
          class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Hareketi çıkar', 'aria-label': `${ex.name} çıkar`,
          onclick: async () => {
            if (ex.sets.some((x) => x.done) && !(await confirmDialog(`${ex.name} ve girdiğin setler çıkarılsın mı?`, { okText: 'Çıkar', danger: true }))) return;
            draft.exercises.splice(ei, 1);
            persist();
            renderExercises();
          },
        }, icon('trash'))),
      h('table', { class: 'set-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Set'), h('th', { class: 'prev' }, 'Önceki'), h('th', {}, cardio ? 'Dakika' : 'Kg'), h('th', {}, cardio ? 'Km' : 'Tekrar'), h('th', {}, h('span', { class: 'sr-only' }, 'Tamam'), icon('check')))),
        h('tbody', {}, rows)),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        cardio ? null : h('button', {
          class: 'btn btn-sm', type: 'button', title: 'Ana setlerden önce, hafif ağırlıkla yapılan set',
          onclick: () => {
            const warm = ex.sets.filter((x) => x.warmup);
            const firstWork = ex.sets.find((x) => !x.warmup);
            const base = warm[warm.length - 1];
            ex.sets.splice(warm.length, 0, {
              reps: base ? Math.max(1, (base.reps || 6) - 2) : 10,
              weight_kg: base?.weight_kg != null ? base.weight_kg + 10 : firstWork?.weight_kg ? round25(firstWork.weight_kg * 0.5) : null,
              minutes: null, km: null, warmup: true, done: false,
            });
            persist();
            renderExercises();
          },
        }, icon('flame'), 'Isınma seti'),
        h('button', {
          class: 'btn btn-sm btn-soft', type: 'button',
          onclick: () => {
            const work = ex.sets.filter((x) => !x.warmup);
            const lastSet = work[work.length - 1];
            ex.sets.push({ reps: lastSet?.reps ?? null, weight_kg: lastSet?.weight_kg ?? null, minutes: lastSet?.minutes ?? null, km: null, warmup: false, done: false });
            persist();
            renderExercises();
          },
        }, icon('plus'), 'Ana set'),
        ex.sets.length > 1 ? h('button', {
          class: 'btn btn-sm btn-ghost', type: 'button',
          onclick: () => { ex.sets.pop(); persist(); renderExercises(); },
        }, icon('minus'), 'Son seti sil') : null));
  }

  function renderExercises() {
    exWrap.replaceChildren(
      ...(draft.exercises.length ? draft.exercises.map(exerciseCard) : [h('div', { class: 'card' }, h('div', { class: 'empty' },
        h('div', { class: 'empty-ico' }, icon('dumbbell')), h('div', { class: 'empty-title' }, 'Hareket ekleyerek başla'),
        h('p', { class: 'muted small' }, 'Yaptığın her hareketi ekle, setlerini girip ✓ ile işaretle.')))]),
      h('button', {
        class: 'btn btn-block btn-lg', type: 'button', style: { marginTop: '12px', borderStyle: 'dashed' },
        onclick: () => pickExercise((picked) => {
          const info = infoFor(picked.name, picked);
          draft.exercises.push({ name: picked.name, target: '', note: '', sets: setsFor(picked.name, info.type === 'cardio' ? 1 : 3) });
          persist();
          renderExercises();
          setTimeout(() => exWrap.children[draft.exercises.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        }),
      }, icon('plus'), 'Hareket ekle'));
    updateHead();
  }

  // ── Bitir / kaydet ──
  finishBtn.addEventListener('click', () => {
    const t = totals();
    if (!t.any) {
      toast('Kaydetmek için en az bir seti ✓ ile işaretle.', 'error');
      return;
    }
    const minutes = draft.started_at ? Math.max(1, Math.round((Date.now() - draft.started_at) / 60_000)) : draft.duration_min ?? '';
    const date = h('input', { type: 'date', value: draft.date || todayStr(), max: todayStr() });
    const dur = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '600', value: minutes });
    const notes = h('textarea', { maxlength: '1000', placeholder: 'Nasıl geçti? (isteğe bağlı)' });
    notes.value = draft.notes || '';
    const dlg = h('dialog', { class: 'modal' });
    const close = () => { dlg.close(); dlg.remove(); };
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('check'), 'Kaydet');
    const form = h('form', { class: 'modal-body' },
      h('h2', {}, editId ? 'Antrenmanı güncelle' : 'Antrenmanı bitir'),
      h('div', { class: 'stat-tiles' },
        h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Tamamlanan set'), h('div', { class: 'value' }, fmt0(t.sets))),
        h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Toplam hacim'), h('div', { class: 'value' }, fmt0(t.vol), h('small', {}, ' kg')))),
      draft.exercises.some((e) => e.sets.some((s) => !s.done)) ? h('p', { class: 'small muted' }, 'İşaretlenmemiş setler kaydedilmez.') : null,
      h('div', { class: 'form-grid' }, field('Tarih', date), field('Süre (dk)', dur), h('div', { class: 'wide' }, field('Notlar', notes))),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'), save));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      const payload = {
        date: date.value, duration_min: parseNum(dur.value), notes: notes.value,
        program_id: draft.program_id, program_name: draft.program_name, day_name: draft.day_name,
        exercises: draft.exercises.map((x) => ({ name: x.name, note: x.note || undefined, sets: x.sets.filter((s) => s.done) })).filter((x) => x.sets.length),
      };
      try {
        const res = editId
          ? await api(`/workouts/sessions/${editId}`, { method: 'PUT', body: payload })
          : await api('/workouts/sessions', { method: 'POST', body: payload });
        close();
        if (!editId) clearDraft();
        if (res.records?.length) {
          toast(`Yeni rekor: ${res.records.map((r) => `${r.name} ${fmt1(r.weight_kg)} kg × ${r.reps}`).join(', ')} 🏆`);
        } else {
          toast(editId ? 'Antrenman güncellendi' : 'Antrenman kaydedildi 💪');
        }
        ctx.navigate(`/antrenman/kayit?id=${res.session.id}${res.records?.length ? '&rekor=1' : ''}`);
      } catch (err) {
        errorToast(err);
        save.disabled = false;
      }
    });
    dlg.append(form);
    dlg.addEventListener('cancel', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  });

  const cancelBtn = h('button', {
    class: 'btn btn-ghost', type: 'button',
    onclick: async () => {
      if (editId) {
        ctx.navigate(`/antrenman/kayit?id=${editId}`);
        return;
      }
      if (totals().sets && !(await confirmDialog('Bu antrenman kaydedilmeden silinsin mi?', { okText: 'Sil', danger: true }))) return;
      clearDraft();
      ctx.navigate('/antrenman');
    },
  }, editId ? 'Vazgeç' : 'İptal');

  renderExercises();
  mount(root, h('div', { class: 'log-wrap' },
    h('a', { class: 'back-link', href: '#/antrenman' }, icon('arrow-left'), 'Antrenman'),
    h('div', { class: 'page-head', style: { marginBottom: '14px' } },
      h('div', {},
        h('span', { class: 'eyebrow' }, editId ? 'Kaydı düzenle' : draft.program_name || 'Serbest antrenman'),
        h('h1', {}, draft.day_name || (editId ? 'Antrenman' : 'Bugünkü antrenman')))),
    h('div', { class: 'log-head' },
      h('div', {}, h('div', { class: 'lbl' }, editId ? 'Süre' : 'Geçen süre'), clockEl),
      h('div', { style: { borderLeft: '1px solid var(--border)', paddingLeft: '12px' } }, h('div', { class: 'lbl' }, 'Tamamlanan'), doneEl),
      h('div', { style: { borderLeft: '1px solid var(--border)', paddingLeft: '12px' } }, h('div', { class: 'lbl' }, 'Hacim'), volEl),
      h('span', { class: 'spacer' }),
      h('div', { class: 'actions' }, cancelBtn, finishBtn)),
    exWrap));

  const timer = setInterval(() => {
    updateHead();
  }, 1000);
  // sayfa yenilenir/kapanırsa son hâli kaydet
  const onHide = () => { if (readDraft()) persistNow(); };
  window.addEventListener('pagehide', onHide);
  return () => {
    window.removeEventListener('pagehide', onHide);
    clearInterval(timer);
    if (!editId && readDraft()) saveDraftNow(draft);
  };
}
