import { api } from '../api.js';
import {
  h, mount, MEALS, todayStr, addDays, relativeDay, fmt0, fmt1, toast, errorToast, confirmDialog,
  formDialog, field, parseNum, progressBar, fmtFullDate,
} from '../ui.js';
import { macroBars } from './dashboard.js';

const SOURCE_ICON = { photo: '📷', ai_text: '🤖', manual: '' };

export async function render(root, ctx) {
  const date = ctx.params.date || todayStr();
  let data = await api(`/entries?date=${date}`);

  const go = (d) => ctx.navigate(`/gunluk?date=${d}`);

  function editEntry(entry) {
    const grams = h('input', { type: 'number', inputmode: 'decimal', min: '0.1', step: 'any', value: String(entry.grams), required: true });
    const meal = h('select', {}, MEALS.map((m) => h('option', { value: m.key }, m.label)));
    meal.value = entry.meal;
    const day = h('input', { type: 'date', value: entry.date, max: todayStr() });
    formDialog(entry.name, h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, `Şu an: ${entry.portion_label || `${fmt0(entry.grams)} g`} · ${fmt0(entry.kcal)} kcal`),
      field('Miktar (gram)', grams), field('Öğün', meal), field('Tarih', day)), {
      async onSubmit() {
        try {
          data = await api(`/entries/${entry.id}`, {
            method: 'PATCH',
            body: { grams: parseNum(grams.value), meal: meal.value, date: day.value },
          });
          toast('Güncellendi');
          if (data.date !== date) go(data.date);
          else draw();
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  async function removeEntry(entry) {
    if (!(await confirmDialog(`"${entry.name}" silinsin mi?`, { okText: 'Sil', danger: true }))) return;
    try {
      data = await api(`/entries/${entry.id}`, { method: 'DELETE' });
      toast('Silindi');
      draw();
    } catch (err) {
      errorToast(err);
    }
  }

  function draw() {
    const t = data.targets;
    const photos = new Map(data.photos.map((p) => [p.id, p.data_url]));
    const dateInput = h('input', { type: 'date', value: date, max: todayStr(), onchange: (e) => e.target.value && go(e.target.value), 'aria-label': 'Tarih seç' });
    const remaining = t.calorie_goal - data.totals.kcal;

    const summary = h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', {}, h('h2', {}, `${fmt0(data.totals.kcal)} / ${fmt0(t.calorie_goal)} kcal`),
          h('div', { class: 'sub' }, remaining >= 0 ? `${fmt0(remaining)} kcal kaldı` : `${fmt0(-remaining)} kcal hedefin üzerinde`)),
        h('a', { class: 'btn btn-primary btn-sm', href: `#/ekle?date=${date}` }, '+ Yiyecek ekle')),
      progressBar(data.totals.kcal, t.calorie_goal, 'var(--brand)'),
      h('div', { style: { marginTop: '16px' } }, macroBars(data.totals, t)));

    const sections = MEALS.map((m) => {
      const list = data.entries.filter((e) => e.meal === m.key);
      const mealPhotos = [...new Set(list.map((e) => e.photo_id).filter(Boolean))].map((id) => photos.get(id)).filter(Boolean);
      const kcal = list.reduce((s, e) => s + e.kcal, 0);
      return h('div', { class: 'card meal-section' },
        h('div', { class: 'card-head' },
          h('h2', {}, `${m.emoji} ${m.label}`),
          h('div', { class: 'row' },
            h('span', { class: 'num', style: { fontWeight: 700 } }, list.length ? `${fmt0(kcal)} kcal` : ''),
            h('a', { class: 'btn btn-sm', href: `#/ekle?meal=${m.key}&date=${date}`, 'aria-label': `${m.label} ekle` }, '+ Ekle'))),
        mealPhotos.length ? h('div', { class: 'thumbs' }, mealPhotos.map((src) => h('img', { src, alt: `${m.label} fotoğrafı` }))) : null,
        list.length
          ? list.map((e) => h('div', { class: 'entry' },
            h('div', { class: 'info' },
              h('div', { class: 'name' }, SOURCE_ICON[e.source] ? `${SOURCE_ICON[e.source]} ` : '', e.name),
              h('div', { class: 'meta num' }, `${e.portion_label && !/^\d+([.,]\d+)? g$/.test(e.portion_label) ? `${e.portion_label} · ` : ''}${fmt0(e.grams)} g · P ${fmt1(e.protein_g)} · K ${fmt1(e.carbs_g)} · Y ${fmt1(e.fat_g)}`)),
            h('span', { class: 'kcal num' }, `${fmt0(e.kcal)} kcal`),
            h('button', { class: 'btn btn-icon btn-ghost', type: 'button', title: 'Düzenle', 'aria-label': `${e.name} düzenle`, onclick: () => editEntry(e) }, '✎'),
            h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Sil', 'aria-label': `${e.name} sil`, onclick: () => removeEntry(e) }, '✕')))
          : h('p', { class: 'small muted' }, 'Bu öğüne henüz bir şey eklenmedi.'));
    });

    mount(root,
      h('div', { class: 'page-head' },
        h('div', {}, h('h1', {}, 'Günlük'), h('p', { class: 'muted' }, `${relativeDay(date)} · ${fmtFullDate(date)}`)),
        h('div', { class: 'date-nav' },
          h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Önceki gün', onclick: () => go(addDays(date, -1)) }, '‹'),
          dateInput,
          h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Sonraki gün', disabled: date >= todayStr(), onclick: () => go(addDays(date, 1)) }, '›'),
          date !== todayStr() ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => go(todayStr()) }, 'Bugün') : null)),
      h('div', { class: 'stack' }, summary, ...sections));
  }

  draw();
}
