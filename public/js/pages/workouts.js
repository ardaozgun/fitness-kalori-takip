import { api } from '../api.js';
import {
  h, mount, icon, iconTile, emptyState, exerciseAnim, fmt0, fmt1, toast, errorToast, confirmDialog, todayStr, fmtShortDate, debounce,
} from '../ui.js';
import { showExercise, loadLibrary } from '../components/exercise-picker.js';
import { weekStrip, editSchedule } from '../components/week-plan.js';
import { quickLogDialog } from '../components/quick-log.js';
import { workoutCalendar } from '../components/workout-calendar.js';

const DRAFT_KEY = 'workout-draft';
export function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
  } catch {
    return null;
  }
}

const dayMonth = (d) => {
  const dt = new Date(`${d}T00:00:00Z`);
  return { day: dt.getUTCDate(), mon: new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'UTC' }).format(dt) };
};
const plural = (n, w) => `${fmt0(n)} ${w}`;
const totalSets = (day) => day.exercises.reduce((t, e) => t + (Number(e.sets) || 0), 0);

export function sessionRow(s) {
  const dm = dayMonth(s.date);
  return h('a', { class: 'session-row', href: `#/antrenman/kayit?id=${s.id}`, style: { color: 'inherit', textDecoration: 'none' } },
    h('div', { class: 'date-box' }, h('b', {}, dm.day), h('span', {}, dm.mon)),
    h('div', { class: 'info' },
      h('b', {}, s.day_name || s.program_name || 'Serbest antrenman'),
      h('div', { class: 'meta' }, s.exercise_names.slice(0, 4).join(' · ') + (s.exercise_names.length > 4 ? ` +${s.exercise_names.length - 4}` : ''))),
    h('div', { style: { textAlign: 'right' } },
      h('div', { class: 'num', style: { fontWeight: 700 } }, s.volume_kg ? `${fmt0(s.volume_kg)} kg` : plural(s.set_count, 'set')),
      h('div', { class: 'tiny muted' }, s.duration_min ? `${s.duration_min} dk` : plural(s.set_count, 'set'))),
    icon('chevron-right', { cls: 'muted' }));
}

function weekBars(weeks) {
  const max = Math.max(1, ...weeks.map((w) => w.sessions));
  return h('div', { class: 'week-bars', role: 'img', 'aria-label': `Son 12 haftada antrenman sayıları: ${weeks.map((w) => w.sessions).join(', ')}` },
    weeks.map((w, i) => h('div', { class: `week-bar${i === weeks.length - 1 ? ' current' : ''}`, title: `${fmtShortDate(w.start)} haftası: ${w.sessions} antrenman` },
      h('span', { class: 'num' }, w.sessions || ''),
      h('i', { class: w.sessions ? '' : 'zero', style: { height: `${Math.max(4, (w.sessions / max) * 82)}%` } }),
      h('span', {}, i === weeks.length - 1 ? 'Bu' : fmtShortDate(w.start).split(' ')[0]))));
}

export async function render(root, ctx) {
  const tab = ['programlar', 'ilerleme', 'hareketler'].includes(ctx.params.tab) ? ctx.params.tab : 'programlar';
  const [programs, stats, templates, sessions, schedule] = await Promise.all([
    api('/workouts/programs'),
    api(`/workouts/stats?today=${todayStr()}`),
    api('/workouts/templates'),
    api('/workouts/sessions?limit=20'),
    api(`/workouts/schedule?today=${todayStr()}`),
  ]);
  const draft = readDraft();

  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    [['programlar', 'list', 'Programlarım'], ['ilerleme', 'trending-up', 'İlerleme'], ['hareketler', 'dumbbell', 'Hareketler']].map(([k, ico, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(k === tab), class: k === tab ? 'active' : '',
      onclick: () => ctx.navigate(`/antrenman?tab=${k}`),
    }, icon(ico), label)));

  const tw = stats.this_week;
  const summary = h('div', { class: 'stat-tiles', style: { marginBottom: '18px' } },
    h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Bu hafta'), h('div', { class: 'value' }, fmt0(tw.sessions), h('small', {}, ' antrenman')),
      h('div', { class: 'note' }, `Geçen hafta ${fmt0(stats.last_week.sessions)}`)),
    h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Haftalık hacim'), h('div', { class: 'value' }, fmt0(tw.volume_kg), h('small', {}, ' kg')),
      h('div', { class: 'note' }, `${fmt0(tw.sets)} set · ${fmt0(tw.minutes)} dk`)),
    h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Seri'), h('div', { class: 'value' }, fmt0(stats.streak_weeks), h('small', {}, ' hafta')),
      h('div', { class: 'note' }, stats.streak_weeks ? 'Aralıksız antrenman haftası' : 'Bu hafta başla!')),
    h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Toplam'), h('div', { class: 'value' }, fmt0(stats.total_sessions), h('small', {}, ' antrenman')),
      h('div', { class: 'note' }, stats.last_session_date ? `Son: ${fmtShortDate(stats.last_session_date)}` : 'Henüz kayıt yok')));

  const body = h('div');

  async function addTemplate(t) {
    try {
      const res = await api('/workouts/programs', { method: 'POST', body: { template: t.key } });
      toast(`"${res.program.name}" programlarına eklendi`);
      ctx.navigate('/antrenman?tab=programlar');
    } catch (err) {
      errorToast(err);
    }
  }

  function templateDialog(t) {
    const dlg = h('dialog', { class: 'modal wide' });
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.append(h('div', { class: 'modal-body' },
      h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } }, h('h2', {}, t.name),
        h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: close }, icon('x'))),
      h('p', { class: 'muted small' }, t.description),
      h('div', { style: { maxHeight: '55vh', overflowY: 'auto' } }, t.days.map((d) => h('div', { style: { marginBottom: '14px' } },
        h('div', { class: 'section-title', style: { margin: '6px 0' } }, d.name),
        d.exercises.map((e) => h('div', { class: 'ex-row' },
          exerciseAnim(e.frames, { size: 'sm', alt: e.name }),
          h('div', { class: 'info' }, h('b', {}, e.name), h('div', { class: 'meta' }, [e.muscle, e.note].filter(Boolean).join(' · '))),
          h('div', { class: 'sets' }, `${e.warmup_sets ? `${e.warmup_sets}I + ` : ''}${e.sets} × ${e.reps}`)))))),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { close(); addTemplate(t); } }, icon('plus'), 'Programlarıma ekle'))));
    dlg.addEventListener('cancel', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  function programCard(p) {
    const exCount = p.days.reduce((t, d) => t + d.exercises.length, 0);
    return h('div', { class: 'card program-card' },
      h('div', { class: 'p-head' },
        iconTile('dumbbell', 'brand'),
        h('div', { class: 'txt' },
          h('h2', {}, p.name),
          p.description ? h('p', { class: 'small muted', style: { marginTop: '4px' } }, p.description) : null,
          h('div', { class: 'p-meta' },
            h('span', { class: 'badge' }, plural(p.days.length, 'gün')),
            h('span', { class: 'badge' }, plural(exCount, 'hareket')))),
        h('a', { class: 'btn btn-sm btn-ghost', href: `#/antrenman/program?id=${p.id}`, title: 'Düzenle' }, icon('pencil'), h('span', {}, 'Düzenle'))),
      h('div', { class: 'day-pills' }, p.days.map((d, i) => h('div', { class: 'day-pill' },
        h('b', { title: d.name }, d.name),
        h('span', {}, `${d.exercises.length} hareket · ${totalSets(d)} set`),
        h('div', { class: 'thumbs-row' }, d.exercises.slice(0, 4).map((e) => exerciseAnim(e.frames, { size: 'xs', alt: e.name }))),
        h('button', {
          class: 'btn btn-sm btn-primary', type: 'button', style: { marginTop: '10px' },
          onclick: () => quickLogDialog({ programs: programs.programs, programId: p.id, dayIndex: i, navigate: ctx.navigate, onSaved: reloadKeep }),
        }, icon('check'), 'Kaydet')))));
  }

  function planCard() {
    const list = programs.programs;
    if (!list.length) return null;
    const c = schedule.completion;
    const reload = reloadKeep;
    const edit = () => editSchedule(list, schedule, reload);
    return h('div', { class: 'card', style: { marginBottom: '16px' } },
      h('div', { class: 'card-head' },
        h('div', { class: 'title-row' }, iconTile('calendar-days', 'brand', 'sm'),
          h('div', {}, h('h2', {}, 'Haftalık planın'),
            h('div', { class: 'sub' }, schedule.has_plan
              ? `Bu hafta ${c.done}/${c.due} antrenman yapıldı · toplam ${c.planned} gün planlı${c.extra ? ` · +${c.extra} ekstra` : ''}`
              : 'Hangi gün hangi antrenmanı yapacağını seç'))),
        h('button', { class: `btn btn-sm${schedule.has_plan ? '' : ' btn-primary'}`, type: 'button', onclick: edit }, icon(schedule.has_plan ? 'pencil' : 'plus'), schedule.has_plan ? 'Planı düzenle' : 'Plan oluştur')),
      schedule.has_plan ? weekStrip(schedule, {
        onDay: (d) => quickLogDialog({ programs: list, programId: d.program_id ?? undefined, dayIndex: d.day_index ?? 0, date: d.date, navigate: ctx.navigate, onSaved: reloadKeep }),
      }) : h('div', { class: 'week-plan-empty' },
        h('p', { class: 'small muted' }, 'Örnek: Pazartesi İtiş, Salı Çekiş, Çarşamba Bacak, Perşembe dinlenme… Plan yapınca o günün antrenmanı panelde seni bekler; yaptığın ve kaçırdığın günleri buradan takip edersin.')));
  }

  function reloadKeep() {
    ctx.navigate('/antrenman?tab=programlar&keepScroll=1');
  }

  async function renderPrograms() {
    const list = programs.programs;
    mount(body,
      planCard(),
      draft ? h('div', { class: 'alert info', style: { marginBottom: '16px' } }, h('span', { class: 'ico' }, icon('timer')),
        h('div', { style: { flex: 1 } }, h('b', {}, 'Devam eden bir antrenmanın var: '), draft.day_name || draft.program_name || 'Serbest antrenman', '. '),
        h('a', { href: '#/antrenman/basla', class: 'btn btn-sm btn-primary' }, 'Devam et')) : null,
      h('div', { class: 'grid grid-main' },
        list.length
          ? h('div', { class: 'stack' }, list.map(programCard))
          : h('div', { class: 'card' }, emptyState('list', 'Henüz programın yok',
            'Kendi programını oluştur ya da aşağıdaki hazır programlardan biriyle başla. Programsız serbest antrenman da kaydedebilirsin.',
            h('a', { class: 'btn btn-primary', href: '#/antrenman/program' }, icon('plus'), 'Program oluştur'))),
        workoutCalendar({ programs: list, schedule, navigate: ctx.navigate, onChanged: reloadKeep })),
      h('div', { class: 'section-title', style: { marginTop: '28px' } }, 'Hazır programlar'),
      h('div', { class: 'template-grid' }, templates.templates.map((t) => h('button', { type: 'button', class: 'template-card', onclick: () => templateDialog(t) },
        h('div', { class: 'imgs' }, t.days.flatMap((d) => d.exercises).filter((e) => e.frames.length).slice(0, 4).map((e) => exerciseAnim(e.frames, { size: 'sm', alt: e.name }))),
        h('b', {}, t.name),
        h('p', {}, t.description),
        h('span', { class: 'small', style: { color: 'var(--brand-strong)', fontWeight: 600 } }, 'İncele ve ekle →')))));
  }

  function renderProgress() {
    const records = stats.records;
    body.replaceChildren(h('div', { class: 'grid grid-main' },
      h('div', { class: 'stack' },
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Haftalık antrenman'), h('span', { class: 'sub' }, 'Son 12 hafta')),
          weekBars(stats.weeks)),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Geçmiş antrenmanlar'), h('span', { class: 'sub' }, `${fmt0(stats.total_sessions)} kayıt`)),
          sessions.sessions.length ? h('div', {}, sessions.sessions.map(sessionRow))
            : emptyState('calendar', 'Henüz antrenman kaydın yok', 'Bir program gününde "Kaydet"e bas ya da serbest antrenman kaydet.',
              h('a', { class: 'btn btn-primary', href: '#/antrenman/basla' }, icon('play'), 'Antrenmana başla')))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('trophy', 'amber', 'sm'), h('h2', {}, 'Kişisel rekorlar')), h('span', { class: 'sub' }, 'En iyi set')),
        records.length ? h('div', {}, records.map((r) => h('div', { class: 'pr-row' },
          exerciseAnim(r.frames, { size: 'xs', alt: r.name }),
          h('div', { class: 'info' }, h('b', {}, r.name), h('div', { class: 'tiny muted' }, `${fmtShortDate(r.date)} · ${r.times} antrenman`)),
          h('div', { class: 'val' }, h('b', {}, `${fmt1(r.weight_kg)} kg × ${r.reps}`), h('span', {}, `≈ 1TM ${fmt1(r.e1rm)} kg`)))))
          : emptyState('trophy', 'Rekor yok', 'Ağırlıklı setler kaydettikçe en iyi setlerin burada görünür.'))));
  }

  async function renderLibrary() {
    const lib = await loadLibrary();
    const recordByName = new Map(stats.records.map((r) => [r.name.toLocaleLowerCase('tr'), r]));
    let muscle = ctx.params.kas || '';
    const q = h('input', { type: 'search', placeholder: 'Hareket ara…', 'aria-label': 'Hareket ara' });
    const chips = h('div', { class: 'chips' });
    const grid = h('div', { class: 'ex-lib' });
    const card = (ex) => h('button', { type: 'button', class: 'ex-card', onclick: () => showExercise(ex, { record: recordByName.get(ex.name.toLocaleLowerCase('tr')) }) },
      exerciseAnim(ex.frames, { size: 'md', alt: ex.name }), h('b', {}, ex.name), h('span', {}, [ex.muscle, ex.equipment].filter(Boolean).join(' · ')));
    const renderChips = () => chips.replaceChildren(...['', ...lib.muscles].map((m) => h('button', {
      type: 'button', class: `chip${m === muscle ? ' active' : ''}`, onclick: () => { muscle = m; renderChips(); refresh(); },
    }, m || 'Tümü')));
    const refresh = debounce(async () => {
      const text = q.value.trim();
      const list = text
        ? (await api(`/workouts/exercises?q=${encodeURIComponent(text)}${muscle ? `&muscle=${encodeURIComponent(muscle)}` : ''}`)).exercises
        : lib.exercises.filter((e) => !muscle || e.muscle === muscle);
      grid.replaceChildren(...(list.length ? list.map(card) : [h('p', { class: 'muted' }, 'Sonuç yok.')]));
    }, 180);
    q.addEventListener('input', refresh);
    renderChips();
    refresh();
    body.replaceChildren(h('div', { class: 'card' },
      h('div', { class: 'stack-sm', style: { marginBottom: '14px' } }, h('div', { class: 'input-icon' }, icon('search'), q), chips),
      grid,
      h('p', { class: 'tiny muted', style: { marginTop: '14px' } }, `${lib.exercises.length} hareket · Görseller: `, h('a', { href: 'https://repdb.co', target: '_blank', rel: 'noopener' }, 'RepDB (repdb.co)'))));
  }

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Antrenman'), h('p', { class: 'muted' }, 'Programını oluştur, setlerini kaydet, ilerlemeni izle.')),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: '#/antrenman/program' }, icon('plus'), 'Yeni program'),
        h('a', { class: 'btn btn-primary', href: '#/antrenman/basla' }, icon('play'), draft ? 'Antrenmana devam et' : 'Serbest antrenman'))),
    summary,
    tabs,
    body);

  if (tab === 'programlar') await renderPrograms();
  else if (tab === 'ilerleme') renderProgress();
  else await renderLibrary();
}

export async function deleteProgram(ctx, p) {
  if (!(await confirmDialog(`"${p.name}" programı silinsin mi? Bu programla yaptığın antrenman kayıtları silinmez.`, { okText: 'Sil', danger: true }))) return false;
  await api(`/workouts/programs/${p.id}`, { method: 'DELETE' });
  toast('Program silindi');
  return true;
}
