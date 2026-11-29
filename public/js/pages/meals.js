/**
 * Kalori sayfası: seçilen günün Sabah / Öğlen / Akşam / Diğer bölümleri,
 * her bölüme ekleme ve tarih tarih geçmiş.
 */
import { api } from '../api.js';
import {
  h, mount, MEALS, mealForNow, todayStr, addDays, relativeDay, fmt0, fmt1, toast, errorToast, confirmDialog,
  formDialog, field, parseNum, progressBar, fmtFullDate, icon,
} from '../ui.js';
import { macroBars } from './dashboard.js';
import { createAddPanel } from '../components/add-panel.js';
import { periodCta, periodBar, startPeriodDialog, scoreRing, scoreLabel, durationAdj } from '../components/period.js';

const SOURCE_BADGE = { photo: 'fotoğraf', ai_text: 'yapay zeka' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STRIP_DAYS = 14;
const weekdayShort = new Intl.DateTimeFormat('tr-TR', { weekday: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Dönem yokken: "Forma girmeye hazırım" daveti, biten dönemin analizi ve geçmiş dönemler */
async function renderClosed(root, ctx, periods) {
  const last = periods.latest_finished;
  const report = last ? await api(`/periods/${last.id}/report?today=${todayStr()}`).catch(() => null) : null;
  const start = () => startPeriodDialog(() => ctx.navigate('/ekle'));
  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Kalori'), h('p', { class: 'muted' }, 'Kalori takibi, seçtiğin süre boyunca açık kalır; süre bitince analizin hazırlanır.')),
      h('a', { class: 'btn btn-sm', href: '#/menuler' }, icon('bookmark'), 'Menülerim')),
    h('div', { class: 'stack' },
      report ? h('a', { class: 'card row nowrap', href: `#/donem?id=${last.id}`, style: { color: 'inherit', textDecoration: 'none', gap: '18px' } },
        scoreRing(report.score),
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('span', { class: 'badge good' }, 'Dönem bitti'),
          h('h2', { style: { marginTop: '6px' } }, `${durationAdj(last.total_days)} dönemin analizi hazır`),
          h('p', { class: 'small muted', style: { marginTop: '4px' } }, `${fmtFullDate(last.start_date)} – ${fmtFullDate(last.end_date)} · ${scoreLabel(report.score)}`),
          h('span', { class: 'small', style: { color: 'var(--brand-strong)', fontWeight: 600, display: 'inline-block', marginTop: '6px' } }, 'Analizi gör →'))) : null,
      periodCta(start),
      periods.finished.length > 1 ? h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Geçmiş dönemler')),
        periods.finished.map((x) => h('a', { class: 'period-hist', href: `#/donem?id=${x.id}` },
          h('span', { class: 'ico-tile sm tone-orange' }, icon('flame')),
          h('div', { class: 'info' }, h('b', {}, durationAdj(x.total_days), ' dönem'), h('div', { class: 'meta' }, `${fmtFullDate(x.start_date)} – ${fmtFullDate(x.end_date)}`)),
          icon('chevron-right', { cls: 'muted' })))) : null));
}

export async function render(root, ctx) {
  const today = todayStr();
  const periods = await api(`/periods?today=${today}`);
  if (!periods.active) return renderClosed(root, ctx, periods);
  const period = periods.active;
  let date = DATE_RE.test(ctx.params.date || '') && ctx.params.date <= today && ctx.params.date >= period.start_date ? ctx.params.date : today;
  let day = null;
  let strip = null;
  let panel = null; // { meal, el, destroy }

  // ?meal=… ya da ?tab=… ile gelindiyse ilgili bölümün ekleme paneli açık başlar
  const startMeal = MEALS.some((m) => m.key === ctx.params.meal) ? ctx.params.meal : ctx.params.tab ? mealForNow() : null;

  const head = h('div', { class: 'page-head' });
  const dateCard = h('div', { class: 'card' });
  const summaryCard = h('div', { class: 'card' });
  const sections = Object.fromEntries(MEALS.map((m) => [m.key, h('section', { class: 'card meal-card', id: `ogun-${m.key}` })]));

  mount(root, head, periodBar(period, { onNavigate: ctx.navigate }), h('div', { class: 'stack' }, dateCard, summaryCard, ...MEALS.map((m) => sections[m.key])));

  function stripEnd() {
    // seçili gün şeritte görünsün: son 14 gün içindeyse bugünle biter, değilse seçili günü ortalar
    return date >= addDays(today, -(STRIP_DAYS - 1)) ? today : [addDays(date, 6), today].sort()[0];
  }

  async function loadDay() {
    day = await api(`/entries?date=${date}`);
  }
  async function loadStrip() {
    strip = await api(`/entries/days?end=${stripEnd()}&days=${STRIP_DAYS}`);
  }

  async function goTo(newDate) {
    if (!newDate || newDate > today || newDate < period.start_date) return;
    closePanel();
    date = newDate;
    history.replaceState(null, '', `#/ekle?date=${date}`);
    try {
      await Promise.all([loadDay(), loadStrip()]);
      drawAll();
    } catch (err) {
      errorToast(err);
    }
  }

  function openPanel(meal, tab, presetMenuId = null) {
    if (panel?.meal === meal) return;
    closePanel();
    const p = createAddPanel(ctx, {
      date,
      meal,
      tab,
      presetMenuId,
      onSaved: async (newDay) => {
        closePanel();
        day = newDay;
        drawSummary();
        drawSections();
        try {
          await loadStrip();
          drawDate();
        } catch { /* şerit güncellenemezse sorun değil */ }
      },
      onCancel: () => {
        closePanel();
        drawSections();
      },
    });
    panel = { meal, ...p };
    drawSections();
    setTimeout(() => p.el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  function closePanel() {
    if (!panel) return;
    panel.destroy();
    panel.el.remove();
    panel = null;
  }

  /* ── Başlık ve tarih ── */
  function drawDate() {
    head.replaceChildren(...[
      h('div', {},
        h('h1', {}, 'Kalori'),
        h('p', { class: 'muted' }, date === today ? `Bugün · ${fmtFullDate(date)}` : `${relativeDay(date)} · ${fmtFullDate(date)}`)),
      h('div', { class: 'row' },
        date !== today ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => goTo(today) }, icon('rotate-ccw'), 'Bugüne dön') : null,
        h('a', { class: 'btn btn-sm', href: '#/menuler' }, icon('bookmark'), 'Menülerim')),
    ].filter(Boolean));

    const input = h('input', { type: 'date', value: date, max: today, min: period.start_date, 'aria-label': 'Tarih seç', onchange: (e) => goTo(e.target.value) });
    const chips = (strip?.days || []).filter((d) => d.date >= period.start_date).map((d) => {
      const goal = strip.calorie_goal;
      const status = !d.count ? '' : d.kcal > goal * 1.1 ? 'over' : d.kcal < goal * 0.9 ? 'under' : 'on';
      return h('button', {
        type: 'button',
        class: `day-chip${d.date === date ? ' active' : ''}${d.count ? ' has-data' : ''}`,
        'aria-pressed': String(d.date === date),
        'aria-label': `${fmtFullDate(d.date)}: ${d.count ? `${fmt0(d.kcal)} kcal` : 'kayıt yok'}`,
        onclick: () => goTo(d.date),
      },
      h('span', { class: 'wd' }, d.date === today ? 'Bugün' : weekdayShort.format(new Date(`${d.date}T00:00:00Z`))),
      h('span', { class: 'dm' }, dayMonth.format(new Date(`${d.date}T00:00:00Z`))),
      h('span', { class: `kc ${status}` }, d.count ? fmt0(d.kcal) : '—'));
    });
    const stripEl = h('div', { class: 'day-strip', role: 'list' }, chips);

    dateCard.replaceChildren(
      h('div', { class: 'date-nav' },
        h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Önceki gün', disabled: date <= period.start_date, onclick: () => goTo(addDays(date, -1)) }, icon('chevron-left')),
        input,
        h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Sonraki gün', disabled: date >= today, onclick: () => goTo(addDays(date, 1)) }, icon('chevron-right')),
        h('span', { class: 'small muted date-hint' }, 'Dönemin önceki günlerini görmek için bir gün seç')),
      stripEl,
    );
    // seçili gün görünür olsun
    setTimeout(() => stripEl.querySelector('.day-chip.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }), 0);
  }

  /* ── Günün özeti ── */
  function drawSummary() {
    const t = day.targets;
    const remaining = t.calorie_goal - day.totals.kcal;
    summaryCard.replaceChildren(
      h('div', { class: 'card-head' },
        h('div', {},
          h('h2', {}, `${fmt0(day.totals.kcal)} / ${fmt0(t.calorie_goal)} kcal`),
          h('div', { class: 'sub' }, remaining >= 0 ? `${fmt0(remaining)} kcal kaldı` : `${fmt0(-remaining)} kcal hedefin üzerinde`)),
        h('div', { class: 'meal-mini' }, MEALS.map((m) => h('span', { title: m.label }, `${m.label} ${fmt0(day.by_meal[m.key].kcal)}`)))),
      progressBar(day.totals.kcal, t.calorie_goal, 'var(--brand)'),
      h('details', { class: 'macro-details' },
        h('summary', {}, `Makrolar · P ${fmt0(day.totals.protein_g)} g · K ${fmt0(day.totals.carbs_g)} g · Y ${fmt0(day.totals.fat_g)} g`),
        h('div', { style: { marginTop: '12px' } }, macroBars(day.totals, t))),
    );
  }

  /* ── Öğün bölümleri ── */
  function editEntry(entry) {
    const grams = h('input', { type: 'number', inputmode: 'decimal', min: '0.1', step: 'any', value: String(entry.grams), required: true });
    const meal = h('select', {}, MEALS.map((m) => h('option', { value: m.key }, m.label)));
    meal.value = entry.meal;
    const dayInput = h('input', { type: 'date', value: entry.date, max: today });
    formDialog(entry.name, h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, `Şu an: ${entry.portion_label || `${fmt0(entry.grams)} g`} · ${fmt0(entry.kcal)} kcal`),
      field('Miktar (gram)', grams), field('Bölüm', meal), field('Tarih', dayInput)), {
      async onSubmit() {
        try {
          await api(`/entries/${entry.id}`, { method: 'PATCH', body: { grams: parseNum(grams.value), meal: meal.value, date: dayInput.value } });
          toast('Güncellendi');
          await Promise.all([loadDay(), loadStrip()]);
          drawAll();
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
      day = await api(`/entries/${entry.id}`, { method: 'DELETE' });
      toast('Silindi');
      drawSummary();
      drawSections();
      await loadStrip();
      drawDate();
    } catch (err) {
      errorToast(err);
    }
  }

  function drawSections() {
    const photos = new Map(day.photos.map((p) => [p.id, p.data_url]));
    for (const m of MEALS) {
      const list = day.entries.filter((e) => e.meal === m.key);
      const kcal = list.reduce((s, e) => s + e.kcal, 0);
      const mealPhotos = [...new Set(list.map((e) => e.photo_id).filter(Boolean))].map((id) => photos.get(id)).filter(Boolean);
      const isOpen = panel?.meal === m.key;
      sections[m.key].replaceChildren(...[
        h('div', { class: 'meal-card-head' },
          h('span', { class: `ico-tile tone-${m.tone}` }, icon(m.icon)),
          h('div', { class: 'meal-title' },
            h('h2', {}, m.label),
            h('div', { class: 'small muted' }, m.hint)),
          h('span', { class: 'meal-kcal num' }, list.length ? `${fmt0(kcal)} kcal` : ''),
          isOpen ? null : h('button', {
            class: 'btn btn-primary btn-sm', type: 'button', 'aria-label': `${m.label} bölümüne ekle`,
            onclick: () => openPanel(m.key),
          }, icon('plus'), 'Ekle')),
        mealPhotos.length ? h('div', { class: 'thumbs' }, mealPhotos.map((src) => h('img', { src, alt: `${m.label} fotoğrafı` }))) : null,
        list.length
          ? h('div', { class: 'entry-list' }, list.map((e) => h('div', { class: 'entry' },
            h('div', { class: 'info' },
              h('div', { class: 'name' }, e.name, SOURCE_BADGE[e.source] ? h('span', { class: 'badge info', style: { marginLeft: '6px' } }, SOURCE_BADGE[e.source]) : null),
              h('div', { class: 'meta num' }, `${e.portion_label && !/^\d+([.,]\d+)? g$/.test(e.portion_label) ? `${e.portion_label} · ` : ''}${fmt0(e.grams)} g · P ${fmt1(e.protein_g)} · K ${fmt1(e.carbs_g)} · Y ${fmt1(e.fat_g)}`)),
            h('span', { class: 'kcal num' }, `${fmt0(e.kcal)} kcal`),
            h('button', { class: 'btn btn-icon btn-ghost', type: 'button', title: 'Düzenle', 'aria-label': `${e.name} düzenle`, onclick: () => editEntry(e) }, icon('pencil')),
            h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Sil', 'aria-label': `${e.name} sil`, onclick: () => removeEntry(e) }, icon('trash')))))
          : isOpen ? null : h('p', { class: 'small muted empty-meal' }, date === today ? 'Henüz bir şey eklenmedi.' : 'Bu gün bu bölüme kayıt yok.'),
        isOpen ? panel.el : null,
      ].filter(Boolean));
    }
  }

  function drawAll() {
    drawDate();
    drawSummary();
    drawSections();
  }

  await Promise.all([loadDay(), loadStrip()]);
  drawAll();
  if (startMeal) {
    // Menülerim'den "… bölümüne ekle" ile gelindiyse menü listeye hazır eklenir
    openPanel(startMeal, ctx.params.tab, /^\d+$/.test(ctx.params.menu || '') ? Number(ctx.params.menu) : null);
    // adres çubuğundan meal/tab'ı temizle (yenilemede panel tekrar açılmasın)
    history.replaceState(null, '', `#/ekle${date !== today ? `?date=${date}` : ''}`);
  }

  return () => closePanel();
}
