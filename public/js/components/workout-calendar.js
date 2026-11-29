/**
 * Antrenman takvimi: ayın günleri; antrenman yapılan günler işaretli (gün adıyla),
 * haftalık plandaki günler soluk. Geçmiş bir güne dokununca o tarihe kayıt eklenir.
 */
import { api } from '../api.js';
import { h, icon, todayStr, errorToast } from '../ui.js';
import { quickLogDialog } from './quick-log.js';

const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const monthName = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const short = (name) => {
  const w = String(name || 'Antrenman').split(/[\s–-]+/).filter(Boolean)[0] || 'Antrenman';
  return w.length > 9 ? `${w.slice(0, 8)}.` : w;
};

/**
 * @param {{programs: object[], schedule?: object, navigate: Function, onChanged?: Function}} opts
 */
export function workoutCalendar({ programs, schedule, navigate, onChanged }) {
  const today = todayStr();
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7)) - 1;
  const el = h('div', { class: 'card wcal' });
  // haftalık plan: haftanın günü → program günü
  const planBy = new Map((schedule?.days || []).filter((d) => d.program_id).map((d) => [d.weekday, d]));

  async function draw() {
    const first = new Date(Date.UTC(year, month, 1));
    const daysIn = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const from = iso(year, month, 1);
    const to = iso(year, month, daysIn);
    let sessions = [];
    try {
      sessions = (await api(`/workouts/sessions?from=${from}&to=${to}`)).sessions;
    } catch (err) {
      errorToast(err);
    }
    const byDate = new Map();
    for (const s of sessions) {
      if (!byDate.has(s.date)) byDate.set(s.date, []);
      byDate.get(s.date).push(s);
    }
    const lead = (first.getUTCDay() + 6) % 7; // Pazartesi başlangıç
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(h('div', { class: 'wc-cell empty', 'aria-hidden': 'true' }));
    for (let d = 1; d <= daysIn; d++) {
      const date = iso(year, month, d);
      const list = byDate.get(date) || [];
      const weekday = (lead + d - 1) % 7;
      const plan = planBy.get(weekday);
      const past = date <= today;
      const cls = ['wc-cell', list.length ? 'done' : '', date === today ? 'today' : '', !list.length && plan && date >= today ? 'planned' : '', !past ? 'future' : ''].filter(Boolean).join(' ');
      const label = list.length ? short(list[0].day_name || list[0].program_name) : !list.length && plan && date >= today ? short(plan.day_name) : '';
      const title = list.length ? `${date}: ${list.map((s) => s.day_name || s.program_name || 'Antrenman').join(', ')}` : plan ? `${date}: planlı ${plan.day_name}` : date;
      cells.push(h(past || list.length ? 'button' : 'div', {
        type: past || list.length ? 'button' : null,
        class: cls,
        title,
        'aria-label': title,
        onclick: past || list.length ? () => {
          if (list.length === 1) navigate(`/antrenman/kayit?id=${list[0].id}`);
          else if (list.length > 1) navigate(`/antrenman/kayit?id=${list[list.length - 1].id}`);
          else quickLogDialog({ programs, programId: plan?.program_id, dayIndex: plan?.day_index ?? 0, date, navigate, onSaved: () => { draw(); onChanged?.(); } });
        } : null,
      },
      h('span', { class: 'n' }, d),
      label ? h('span', { class: 'lbl' }, label) : null,
      list.length > 1 ? h('span', { class: 'more' }, `+${list.length - 1}`) : null));
    }
    const count = sessions.length;
    const isCurrent = year === Number(today.slice(0, 4)) && month === Number(today.slice(5, 7)) - 1;
    el.replaceChildren(
      h('div', { class: 'card-head' },
        h('div', { class: 'title-row' }, h('span', { class: 'ico-tile sm tone-green' }, icon('calendar')),
          h('div', {}, h('h2', {}, 'Antrenman takvimi'), h('div', { class: 'sub' }, `${monthName.format(first)} · ${count} antrenman`))),
        h('div', { class: 'row nowrap', style: { gap: '4px' } },
          h('button', { class: 'btn btn-icon btn-sm btn-ghost', type: 'button', 'aria-label': 'Önceki ay', onclick: () => { month -= 1; if (month < 0) { month = 11; year -= 1; } draw(); } }, icon('chevron-left')),
          h('button', { class: 'btn btn-icon btn-sm btn-ghost', type: 'button', 'aria-label': 'Sonraki ay', disabled: isCurrent, onclick: () => { month += 1; if (month > 11) { month = 0; year += 1; } draw(); } }, icon('chevron-right')))),
      h('div', { class: 'wc-grid' }, ...WD.map((w) => h('div', { class: 'wc-wd' }, w)), ...cells),
      h('div', { class: 'legend', style: { marginTop: '12px' } },
        h('span', {}, h('i', { class: 'swatch', style: { background: 'var(--good)' } }), 'Antrenman yapıldı'),
        planBy.size ? h('span', {}, h('i', { class: 'swatch', style: { background: 'transparent', border: '1.5px dashed var(--brand)' } }), 'Planlı') : null,
        h('span', { class: 'small muted' }, 'Geçmiş bir güne dokunarak o tarihe kayıt ekleyebilirsin.')));
  }
  draw();
  return el;
}
