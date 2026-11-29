import { api } from '../api.js';
import {
  h, s, mount, icon, iconTile, avatar, memberNo, fmt0, fmt1, signed, toast, errorToast, confirmDialog, todayStr, presence, progressBar,
  MEALS, fmtShortDate, fmtFullDate, exerciseAnim,
} from '../ui.js';
import { sessionRow } from './workouts.js';

function weightSpark(series) {
  if (series.length < 2) return null;
  const W = 300;
  const H = 70;
  const ys = series.map((p) => p.weight_kg);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const pad = (max - min) * 0.15 || 0.5;
  const x = (i) => (i / (series.length - 1)) * W;
  const y = (v) => H - ((v - (min - pad)) / (max - min + 2 * pad)) * H;
  const pts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.weight_kg).toFixed(1)}`).join(' ');
  return s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', style: 'width:100%;height:80px;display:block', role: 'img', 'aria-label': `Kilo grafiği: ${fmt1(ys[0])} kg → ${fmt1(ys.at(-1))} kg` },
    s('polyline', { points: pts, fill: 'none', stroke: 'var(--series-1)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
}

const hidden = (name, what) => h('div', { class: 'card' }, h('div', { class: 'share-note' }, icon('lock'), `${name} ${what} paylaşmıyor.`));

export async function render(root, ctx) {
  const id = Number(ctx.params.id);
  const p = await api(`/friends/${id}/profile?today=${todayStr()}`);
  const u = p.user;
  const first = u.name.split(' ')[0];
  const pres = presence(u.last_seen_at);

  const unfriend = async () => {
    if (!(await confirmDialog(`${u.name} arkadaş listenden çıkarılsın mı? Mesajlaşma ve paylaşımlar kapanır.`, { okText: 'Çıkar', danger: true }))) return;
    try {
      await api(`/friends/${id}`, { method: 'DELETE' });
      toast(`${u.name} arkadaş listenden çıkarıldı`);
      ctx.navigate('/arkadaslar');
    } catch (err) {
      errorToast(err);
    }
  };

  // ── Bugünkü beslenme ──
  let mealsCard;
  if (p.meals) {
    const m = p.meals;
    const goal = m.calorie_goal || 0;
    const max = Math.max(goal, ...m.last7.map((d) => d.kcal), 1);
    mealsCard = h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('utensils', 'orange', 'sm'), h('h2', {}, 'Bugün yedikleri')),
        m.streak ? h('span', { class: 'badge warn' }, icon('flame'), `${m.streak} gün seri`) : null),
      h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } },
        h('span', { style: { fontSize: '1.8rem', fontWeight: 800, letterSpacing: '-0.03em' }, class: 'num' }, fmt0(m.totals.kcal)),
        h('span', { class: 'muted' }, goal ? `/ ${fmt0(goal)} kcal` : 'kcal')),
      goal ? h('div', { style: { margin: '8px 0 14px' } }, progressBar(m.totals.kcal, goal, 'var(--brand)')) : null,
      m.entries.length ? h('div', {}, MEALS.filter((ml) => m.entries.some((e) => e.meal === ml.key)).map((ml) => h('div', { style: { marginTop: '10px' } },
        h('div', { class: 'row', style: { gap: '8px', marginBottom: '2px' } }, h('span', { class: `ico-tile sm tone-${ml.tone}` }, icon(ml.icon)), h('b', {}, ml.label),
          h('span', { class: 'spacer' }), h('span', { class: 'small muted num' }, `${fmt0(m.by_meal[ml.key]?.kcal)} kcal`)),
        m.entries.filter((e) => e.meal === ml.key).map((e) => h('div', { class: 'entry' },
          h('div', { class: 'info' }, h('div', { class: 'name' }, e.name), h('div', { class: 'meta' }, e.portion_label || `${fmt0(e.grams)} g`)),
          h('div', { class: 'kcal num' }, `${fmt0(e.kcal)} kcal`))))))
        : h('p', { class: 'muted small' }, 'Bugün henüz bir şey eklememiş.'),
      h('div', { class: 'section-title', style: { marginTop: '20px' } }, 'Son 7 gün'),
      h('div', { class: 'mini-bars', style: { gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' } }, m.last7.map((d) => h('div', { class: 'mini-bar', title: `${fmtShortDate(d.date)}: ${fmt0(d.kcal)} kcal` },
        h('span', { class: 'v num' }, d.kcal ? fmt0(d.kcal) : ''),
        h('i', { style: { height: `${Math.max(3, (d.kcal / max) * 80)}px`, background: d.kcal > goal * 1.1 && goal ? 'var(--series-2)' : 'var(--series-1)' } }),
        h('span', { class: 'd' }, fmtShortDate(d.date).split(' ')[0])))));
  } else {
    mealsCard = hidden(first, 'öğünlerini');
  }

  // ── Antrenmanlar ──
  let workoutsCard;
  if (p.workouts) {
    const w = p.workouts;
    const copy = async (prog) => {
      try {
        await api(`/friends/${id}/programs/${prog.id}/copy`, { method: 'POST' });
        toast(`"${prog.name}" programlarına kopyalandı`);
      } catch (err) {
        errorToast(err);
      }
    };
    const st = p.steps;
    workoutsCard = h('div', { class: 'stack' },
      st ? h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('footprints', 'green', 'sm'), h('h2', {}, 'Adım')), h('span', { class: 'sub' }, `Hedef ${fmt0(st.goal)}`)),
        h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } },
          h('span', { class: 'num', style: { fontSize: '1.6rem', fontWeight: 800 } }, fmt0(st.today)), h('span', { class: 'muted' }, 'adım bugün')),
        h('div', { style: { margin: '8px 0 14px' } }, progressBar(Math.min(st.today, st.goal), st.goal, st.today >= st.goal ? 'var(--good)' : 'var(--series-3)')),
        h('div', { class: 'mini-bars', style: { gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' } }, st.last7.map((d) => h('div', { class: 'mini-bar', title: `${fmtShortDate(d.date)}: ${fmt0(d.steps)} adım` },
          h('span', { class: 'v num' }, d.steps ? `${Math.round(d.steps / 1000)}b` : ''),
          h('i', { style: { height: `${Math.max(3, (d.steps / Math.max(st.goal, ...st.last7.map((x) => x.steps))) * 70)}px`, background: 'var(--series-3)' } }),
          h('span', { class: 'd' }, fmtShortDate(d.date).split(' ')[0]))))) : null,
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('dumbbell', 'brand', 'sm'), h('h2', {}, 'Son antrenmanları'))),
        w.sessions.length ? h('div', {}, w.sessions.map((x) => {
          const row = sessionRow(x);
          row.removeAttribute('href');
          row.style.cursor = 'default';
          row.lastChild.remove();
          return row;
        })) : h('p', { class: 'muted small' }, 'Henüz antrenman kaydı yok.')),
      w.programs.length ? h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('list', 'violet', 'sm'), h('h2', {}, 'Programları')), h('span', { class: 'sub' }, 'Beğendiğini kopyala')),
        w.programs.map((prog) => h('div', { class: 'ex-row' },
          h('div', { style: { display: 'flex', gap: '4px' } }, prog.days.flatMap((d) => d.exercises).filter((e) => e.frames.length).slice(0, 3).map((e) => exerciseAnim(e.frames, { size: 'xs', alt: e.name }))),
          h('div', { class: 'info' }, h('b', {}, prog.name), h('div', { class: 'meta' }, `${prog.days.length} gün · ${prog.days.map((d) => d.name).join(', ')}`)),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => copy(prog) }, icon('copy'), 'Kopyala')))) : null);
  } else {
    workoutsCard = hidden(first, 'antrenmanlarını');
  }

  // ── Kilo ──
  let bodyCard = null;
  if (p.body) {
    const b = p.body;
    bodyCard = h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'title-row' }, iconTile('scale', 'green', 'sm'), h('h2', {}, 'Kilo')), h('span', { class: 'sub' }, 'Son 90 gün')),
      b.latest ? h('div', { class: 'stat-tiles' },
        h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Güncel'), h('div', { class: 'value' }, fmt1(b.latest.weight_kg), h('small', {}, ' kg')), h('div', { class: 'note' }, fmtShortDate(b.latest.date))),
        b.change_90d != null ? h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Değişim'), h('div', { class: `value ${b.change_90d < 0 ? 'delta-down' : b.change_90d > 0 ? 'delta-up' : ''}` }, signed(b.change_90d), h('small', {}, ' kg'))) : null,
        b.latest.body_fat_pct ? h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Yağ oranı'), h('div', { class: 'value' }, `%${fmt1(b.latest.body_fat_pct)}`)) : null,
        b.target_weight_kg ? h('div', { class: 'stat' }, h('div', { class: 'label' }, 'Hedef'), h('div', { class: 'value' }, fmt1(b.target_weight_kg), h('small', {}, ' kg'))) : null) : h('p', { class: 'muted small' }, 'Henüz kilo girmemiş.'),
      weightSpark(b.series));
  }

  mount(root,
    h('a', { class: 'back-link', href: '#/arkadaslar' }, icon('arrow-left'), 'Arkadaşlar'),
    h('div', { class: 'card', style: { marginBottom: '16px' } },
      h('div', { class: 'profile-hero' },
        h('span', { class: `av-wrap${pres.online ? ' online' : ''}` }, avatar(u.name, u.id, 'xl')),
        h('div', { class: 'txt' },
          h('h1', {}, u.name),
          h('div', { class: 'row', style: { gap: '8px', marginTop: '6px' } },
            h('span', { class: 'badge brand' }, `Üye ${memberNo(u.member_no)}`),
            h('span', { class: `small ${pres.online ? '' : 'muted'}`, style: pres.online ? { color: 'var(--good)', fontWeight: 600 } : null }, pres.text)),
          h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, `${fmtFullDate(p.friends_since.slice(0, 10))} tarihinden beri arkadaşsınız`)),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-primary', href: `#/sohbet?id=${u.id}` }, icon('message-circle'), 'Mesaj gönder'),
          h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Arkadaşlıktan çıkar', 'aria-label': 'Arkadaşlıktan çıkar', onclick: unfriend }, icon('user-x'))))),
    h('div', { class: 'grid grid-2' },
      h('div', { class: 'stack' }, mealsCard, bodyCard),
      workoutsCard));
}
