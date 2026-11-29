import { api } from '../api.js';
import { h, icon, exerciseAnim, debounce, errorToast, fmt1 } from '../ui.js';

let libraryCache = null;
/** Hareket kütüphanesi (bir kez yüklenir) */
export async function loadLibrary() {
  if (!libraryCache) libraryCache = api('/workouts/exercises').catch((err) => { libraryCache = null; throw err; });
  return libraryCache;
}

/** Adı kütüphanedeki hareketle eşleştir (görsel ve kas grubu için) */
export function findInLibrary(lib, name) {
  const n = String(name || '').toLocaleLowerCase('tr').trim();
  return lib.exercises.find((e) => e.name.toLocaleLowerCase('tr') === n) || null;
}

function closeDialog(dlg) {
  dlg.close();
  dlg.remove();
}

/** Hareket detayı: büyük animasyon, kas grubu, ekipman, ipucu ve kişisel rekor */
export function showExercise(ex, { record, onAdd } = {}) {
  const dlg = h('dialog', { class: 'modal' });
  dlg.append(h('div', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('h2', {}, ex.name),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: () => closeDialog(dlg) }, icon('x'))),
    exerciseAnim(ex.frames, { size: 'lg', alt: `${ex.name} hareketi` }),
    h('div', { class: 'row' },
      ex.muscle ? h('span', { class: 'badge brand' }, ex.muscle) : null,
      ex.equipment ? h('span', { class: 'badge' }, ex.equipment) : null,
      ex.type === 'cardio' ? h('span', { class: 'badge info' }, 'Kardiyo') : null),
    ex.tip ? h('div', { class: 'alert info' }, h('span', { class: 'ico' }, icon('info')), h('div', {}, ex.tip)) : null,
    record ? h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Kişisel rekorun'),
      h('div', { class: 'value' }, `${fmt1(record.weight_kg)} kg × ${record.reps}`),
      h('div', { class: 'note' }, `Tahmini 1 tekrar maks: ${fmt1(record.e1rm)} kg`)) : null,
    ex.frames?.length ? h('p', { class: 'tiny muted' }, 'Görsel: ', h('a', { href: 'https://repdb.co', target: '_blank', rel: 'noopener' }, 'RepDB (repdb.co)')) : null,
    onAdd ? h('div', { class: 'modal-actions' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { closeDialog(dlg); onAdd(ex); } }, icon('plus'), 'Ekle')) : null));
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(dlg); });
  document.body.append(dlg);
  dlg.showModal();
}

/**
 * Hareket seçici penceresi: arama, kas grubu filtresi, görselli kartlar.
 * Listede olmayan bir hareket de yazılan adla eklenebilir.
 * @param {(ex: {name: string, frames: string[], muscle?: string, type?: string}) => void} onPick
 */
export async function pickExercise(onPick, { title = 'Hareket ekle' } = {}) {
  let lib;
  try {
    lib = await loadLibrary();
  } catch (err) {
    errorToast(err);
    return;
  }
  const dlg = h('dialog', { class: 'modal wide' });
  let muscle = '';
  const q = h('input', { type: 'search', placeholder: 'Hareket ara (ör. bench, squat, şınav)…', 'aria-label': 'Hareket ara', autocomplete: 'off' });
  const grid = h('div', { class: 'ex-lib' });
  const customBox = h('div');
  const chips = h('div', { class: 'chips' });
  const pick = (ex) => {
    closeDialog(dlg);
    onPick(ex);
  };
  const renderChips = () => chips.replaceChildren(...['', ...lib.muscles].map((m) => h('button', {
    type: 'button', class: `chip${m === muscle ? ' active' : ''}`,
    onclick: () => { muscle = m; renderChips(); refresh(); },
  }, m || 'Tümü')));
  const card = (ex) => h('button', { type: 'button', class: 'ex-card', onclick: () => pick(ex), title: ex.tip || ex.name },
    exerciseAnim(ex.frames, { size: 'md', alt: ex.name }),
    h('b', {}, ex.name),
    h('span', {}, [ex.muscle, ex.equipment].filter(Boolean).join(' · ')));
  const refresh = debounce(async () => {
    const text = q.value.trim();
    let list;
    if (text) {
      try {
        list = (await api(`/workouts/exercises?q=${encodeURIComponent(text)}${muscle ? `&muscle=${encodeURIComponent(muscle)}` : ''}`)).exercises;
      } catch (err) {
        errorToast(err);
        return;
      }
    } else {
      list = muscle ? lib.exercises.filter((e) => e.muscle === muscle) : lib.exercises;
    }
    grid.replaceChildren(...list.map(card));
    customBox.replaceChildren(...[text && !list.some((e) => e.name.toLocaleLowerCase('tr') === text.toLocaleLowerCase('tr'))
      ? h('button', { type: 'button', class: 'result-item', onclick: () => pick({ name: text.slice(0, 80), frames: [], muscle: null, type: 'strength' }) },
        h('span', { class: 'ico-tile sm tone-gray' }, icon('plus')),
        h('div', { class: 'info' }, h('div', { class: 'name' }, `"${text}" adıyla kendi hareketini ekle`), h('div', { class: 'small muted' }, 'Listede yoksa istediğin adı verebilirsin.')))
      : null].filter(Boolean));
    if (!list.length && !text) grid.replaceChildren(h('p', { class: 'muted small' }, 'Bu grupta hareket yok.'));
  }, 180);
  q.addEventListener('input', refresh);
  dlg.append(h('div', { class: 'modal-body' },
    h('div', { class: 'row nowrap', style: { justifyContent: 'space-between' } },
      h('h2', {}, title),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', onclick: () => closeDialog(dlg) }, icon('x'))),
    h('div', { class: 'input-icon' }, icon('search'), q),
    chips,
    customBox,
    h('div', { style: { maxHeight: 'min(56vh, 520px)', overflowY: 'auto', margin: '0 -4px', padding: '2px 4px' } }, grid),
    h('p', { class: 'tiny muted' }, 'Hareket görselleri: ', h('a', { href: 'https://repdb.co', target: '_blank', rel: 'noopener' }, 'RepDB (repdb.co)'))));
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  renderChips();
  refresh();
  q.focus();
}
