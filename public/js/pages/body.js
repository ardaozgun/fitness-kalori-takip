import { api } from '../api.js';
import {
  h, mount, field, todayStr, fmt0, fmt1, fmt2, signed, toast, errorToast, confirmDialog, parseNum, stat, alertBox, fmtShortDate,
  fmtFullDate, icon, emptyState, bodyTabs,
} from '../ui.js';
import { makeChart, axes, colors, referenceLine, chartsAvailable } from '../charts.js';

/** US Navy çevre yöntemi (cm) — sunucudaki formülün aynısı */
export function navyBodyFat({ gender, heightCm, waistCm, neckCm, hipCm }) {
  if (!gender || !heightCm || !waistCm || !neckCm) return null;
  let v;
  if (gender === 'male') {
    if (waistCm - neckCm <= 0) return null;
    v = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipCm || waistCm + hipCm - neckCm <= 0) return null;
    v = 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) - 450;
  }
  return Number.isFinite(v) && v >= 2 && v <= 70 ? v : null;
}

const FIELDS = [
  ['weight_kg', 'Kilo', 'kg', '0.1'],
  ['body_fat_pct', 'Yağ oranı', '%', '0.1'],
  ['muscle_mass_kg', 'Kas kütlesi', 'kg', '0.1'],
  ['water_pct', 'Su oranı', '%', '0.1'],
  ['waist_cm', 'Bel', 'cm', '0.5'],
  ['hip_cm', 'Kalça', 'cm', '0.5'],
  ['neck_cm', 'Boyun', 'cm', '0.5'],
  ['chest_cm', 'Göğüs', 'cm', '0.5'],
  ['arm_cm', 'Kol', 'cm', '0.5'],
  ['thigh_cm', 'Bacak', 'cm', '0.5'],
];

export async function render(root, ctx) {
  let data = await api('/body?limit=730');

  async function reload() {
    data = await api('/body?limit=730');
    draw();
  }

  function draw() {
    const { items, targets: t, profile } = data;
    const asc = [...items].reverse();
    const latestWeight = items.find((i) => i.weight_kg);
    const latestWaist = items.find((i) => i.waist_to_height);

    /* ── özet kutuları ── */
    const firstWeight = asc.find((i) => i.weight_kg);
    const totalChange = latestWeight && firstWeight && latestWeight !== firstWeight ? latestWeight.weight_kg - firstWeight.weight_kg : null;
    const toTarget = latestWeight && profile.target_weight_kg ? profile.target_weight_kg - latestWeight.weight_kg : null;
    const whtr = latestWaist?.waist_to_height;
    const tiles = h('div', { class: 'stat-tiles' },
      stat('Güncel kilo', fmt1(latestWeight?.weight_kg), latestWeight ? 'kg' : null,
        totalChange !== null ? `${signed(totalChange)} kg (başlangıçtan beri)` : latestWeight ? fmtShortDate(latestWeight.date) : 'Ölçüm yok',
        totalChange === null ? '' : totalChange < 0 ? 'delta-down' : totalChange > 0 ? 'delta-up' : ''),
      stat('Hedef kilo', fmt1(profile.target_weight_kg), profile.target_weight_kg ? 'kg' : null,
        toTarget !== null ? (Math.abs(toTarget) < 0.3 ? 'Hedefe ulaştın 🎉' : `${fmt1(Math.abs(toTarget))} kg ${toTarget < 0 ? 'vermen' : 'alman'} gerek`) : 'Profilden belirle'),
      stat('Yağ oranı', t.body_fat_pct ? `%${fmt1(t.body_fat_pct)}` : '—', null, t.body_fat_category || 'Ölçüm yok'),
      stat('VKİ (BMI)', fmt1(t.bmi), null, t.bmi_category || 'Boy bilgisi gerekli'),
      stat('Yağsız kütle', fmt1(t.lean_mass_kg), t.lean_mass_kg ? 'kg' : null, t.lean_mass_kg ? 'Kas + kemik + su' : 'Yağ oranı gerekli'),
      stat('Yağ kütlesi', fmt1(t.fat_mass_kg), t.fat_mass_kg ? 'kg' : null),
      stat('FFMI', fmt1(t.ffmi), null, t.ffmi ? (t.ffmi >= 22 ? 'Çok kaslı' : t.ffmi >= 19 ? 'Ortalamanın üstü' : 'Ortalama') : 'Yağsız kütle indeksi'),
      stat('Bel / boy oranı', fmt2(whtr), null, whtr ? (whtr < 0.5 ? 'Sağlıklı (<0,50)' : whtr < 0.6 ? 'Artmış risk' : 'Yüksek risk') : 'Bel ölçüsü gerekli',
        whtr ? (whtr < 0.5 ? 'delta-down' : 'delta-up') : ''),
      stat('İdeal kilo aralığı', t.ideal_weight_min ? `${fmt0(t.ideal_weight_min)}–${fmt0(t.ideal_weight_max)}` : '—', t.ideal_weight_min ? 'kg' : null, 'VKİ 18,5–24,9'));

    /* ── form ── */
    const inputs = Object.fromEntries(FIELDS.map(([key, , , step]) => [key, h('input', { type: 'number', inputmode: 'decimal', step, min: '0', name: key })]));
    const dateInput = h('input', { type: 'date', value: todayStr(), max: todayStr(), required: true });
    const note = h('input', { maxlength: '300', placeholder: 'ör. sabah aç karnına' });
    const navyInfo = h('div');
    const fill = (row) => {
      dateInput.value = row?.date || todayStr();
      for (const [key] of FIELDS) inputs[key].value = row?.[key] ?? '';
      note.value = row?.note || '';
    };
    dateInput.addEventListener('change', () => {
      const existing = items.find((i) => i.date === dateInput.value);
      if (existing) {
        fill(existing);
        toast('Bu tarihteki ölçüm düzenleme için yüklendi');
      }
    });

    function calcNavy() {
      if (!profile.gender || !profile.height_cm) {
        navyInfo.replaceChildren(alertBox('warn', 'ℹ️', 'Hesaplama için profilinde cinsiyet ve boy olmalı. ', h('a', { href: '#/profil' }, 'Profile git')));
        return;
      }
      const v = navyBodyFat({
        gender: profile.gender, heightCm: profile.height_cm, waistCm: parseNum(inputs.waist_cm.value),
        neckCm: parseNum(inputs.neck_cm.value), hipCm: parseNum(inputs.hip_cm.value),
      });
      if (!v) {
        navyInfo.replaceChildren(alertBox('warn', 'ℹ️', profile.gender === 'female' ? 'Bel, boyun ve kalça ölçülerini gir.' : 'Bel ve boyun ölçülerini gir.'));
        return;
      }
      inputs.body_fat_pct.value = (Math.round(v * 10) / 10).toString();
      navyInfo.replaceChildren(alertBox('good', null, `US Navy yöntemiyle tahmini yağ oranın: %${fmt1(v)}. Yağ oranı alanına yazıldı.`));
    }

    const form = h('form', { class: 'stack' },
      h('div', { class: 'form-grid' },
        field('Tarih', dateInput),
        ...FIELDS.map(([key, label, unit]) => field(`${label} (${unit})`, inputs[key])),
        h('div', { class: 'wide' }, field('Not', note))),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Ölçümü kaydet'),
        h('button', { class: 'btn', type: 'button', onclick: calcNavy }, 'Yağ oranını hesapla (US Navy)'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { fill(null); navyInfo.replaceChildren(); } }, 'Temizle')),
      navyInfo,
      h('p', { class: 'small muted' },
        'Yağ oranını tartından/biyoempedans cihazından girebilir ya da şerit metreyle bel (göbek hizası), boyun (gırtlağın altı) ve kadınlar için kalça (en geniş yer) ölçülerinden hesaplatabilirsin. Kilonu her gün aynı saatte tartılman trendi daha doğru gösterir.'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = { date: dateInput.value, note: note.value };
      for (const [key] of FIELDS) body[key] = parseNum(inputs[key].value);
      try {
        await api('/body', { method: 'POST', body });
        toast('Ölçüm kaydedildi');
        await reload();
      } catch (err) {
        errorToast(err);
      }
    });

    /* ── grafikler ── */
    const wCanvas = h('canvas', { role: 'img', 'aria-label': 'Kilo grafiği' });
    const fCanvas = h('canvas', { role: 'img', 'aria-label': 'Yağ oranı grafiği' });
    const weightPts = asc.filter((i) => i.weight_kg);
    const wVals = weightPts.map((p) => p.weight_kg);
    const tw = profile.target_weight_kg;
    const showTarget = tw && wVals.length && tw >= Math.min(...wVals) - 4 && tw <= Math.max(...wVals) + 4;
    const fatPts = asc.filter((i) => i.body_fat_pct || i.navy_body_fat_pct);
    const charts = h('div', { class: 'grid grid-2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Kilo'), h('span', { class: 'sub' }, `${weightPts.length} ölçüm`)),
        weightPts.length > 1 && chartsAvailable() ? h('div', { class: 'chart-box' }, wCanvas) : h('p', { class: 'small muted' }, 'Grafik için en az 2 kilo ölçümü gir.'),
        showTarget && weightPts.length > 1 ? h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'swatch line', style: { background: 'var(--series-1)' } }), 'Kilo'),
          h('span', {}, h('i', { class: 'swatch dashed' }), `Hedef (${fmt1(tw)} kg)`)) : null),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Yağ oranı'), h('span', { class: 'sub' }, `${fatPts.length} ölçüm`)),
        fatPts.length > 1 && chartsAvailable() ? h('div', { class: 'chart-box' }, fCanvas) : h('p', { class: 'small muted' }, 'Grafik için en az 2 yağ oranı ölçümü (veya bel/boyun ölçüsü) gir.'),
        fatPts.some((p) => !p.body_fat_pct) ? h('p', { class: 'tiny muted', style: { marginTop: '8px' } }, 'Boş noktalar bel/boyun ölçüsünden US Navy yöntemiyle tahmin edilmiştir.') : null));

    /* ── geçmiş tablosu ── */
    const table = items.length
      ? h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {},
          h('th', {}, 'Tarih'), h('th', { class: 'num' }, 'Kilo'), h('th', { class: 'num' }, 'Yağ %'), h('th', { class: 'num' }, 'VKİ'),
          h('th', { class: 'num' }, 'Yağsız'), h('th', { class: 'num' }, 'Kas'), h('th', { class: 'num' }, 'Bel'), h('th', { class: 'num' }, 'Kalça'),
          h('th', { class: 'num' }, 'Boyun'), h('th', {}, 'Not'), h('th', {}, ''))),
        h('tbody', {}, items.map((r) => h('tr', {},
          h('td', {}, fmtShortDate(r.date)),
          h('td', { class: 'num' }, fmt1(r.weight_kg)),
          h('td', { class: 'num' }, r.body_fat_pct ? fmt1(r.body_fat_pct) : r.navy_body_fat_pct ? `~${fmt1(r.navy_body_fat_pct)}` : '—'),
          h('td', { class: 'num' }, fmt1(r.bmi)),
          h('td', { class: 'num' }, fmt1(r.lean_mass_kg)),
          h('td', { class: 'num' }, fmt1(r.muscle_mass_kg)),
          h('td', { class: 'num' }, fmt1(r.waist_cm)),
          h('td', { class: 'num' }, fmt1(r.hip_cm)),
          h('td', { class: 'num' }, fmt1(r.neck_cm)),
          h('td', { style: { maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' } }, r.note || ''),
          h('td', {},
            h('button', { class: 'btn btn-icon btn-ghost', type: 'button', title: 'Düzenle', onclick: () => { fill(r); form.scrollIntoView({ behavior: 'smooth' }); }, 'aria-label': 'Düzenle' }, icon('pencil')),
            h('button', {
              class: 'btn btn-icon btn-ghost btn-danger', type: 'button', title: 'Sil',
              onclick: async () => {
                if (!(await confirmDialog(`${fmtFullDate(r.date)} ölçümü silinsin mi?`, { okText: 'Sil', danger: true }))) return;
                try {
                  await api(`/body/${r.id}`, { method: 'DELETE' });
                  toast('Silindi');
                  await reload();
                } catch (err) {
                  errorToast(err);
                }
              },
            }, icon('trash'))))))))
      : emptyState('ruler', 'Henüz ölçüm yok', 'Kilonu ve istersen yağ oranını, bel/boyun ölçülerini yukarıdan gir.');

    mount(root,
      bodyTabs('/vucut'),
      h('div', { class: 'page-head' },
        h('div', {}, h('h1', {}, 'Vücut Ölçümleri'), h('p', { class: 'muted' }, 'Kilo, yağ oranı ve çevre ölçülerini takip et.'))),
      h('div', { class: 'stack' },
        !profile.height_cm || !profile.gender
          ? alertBox('info', null, 'VKİ, ideal kilo ve yağ oranı hesapları için profiline boy ve cinsiyet ekle. ', h('a', { href: '#/profil' }, 'Profile git →'))
          : null,
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Özet')), tiles),
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Yeni ölçüm'), h('span', { class: 'sub' }, 'Aynı güne tekrar girersen güncellenir')), form),
        charts,
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Geçmiş')), table)));

    const c = colors();
    if (weightPts.length > 1) {
      makeChart(wCanvas, {
        type: 'line',
        data: {
          labels: weightPts.map((p) => fmtShortDate(p.date)),
          datasets: [
            {
              label: 'Kilo', data: weightPts.map((p) => p.weight_kg), borderColor: c.s1, backgroundColor: c.s1,
              borderWidth: 2, pointRadius: weightPts.length > 40 ? 0 : 3, pointHoverRadius: 5, tension: 0.25,
            },
            showTarget ? referenceLine('Hedef', tw, weightPts.length) : null,
          ].filter(Boolean),
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ xTicks: 6 }),
          plugins: { tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmt1(it.raw)} kg` } } },
        },
      });
    }
    if (fatPts.length > 1) {
      makeChart(fCanvas, {
        type: 'line',
        data: {
          labels: fatPts.map((p) => fmtShortDate(p.date)),
          datasets: [{
            label: 'Yağ oranı',
            data: fatPts.map((p) => p.body_fat_pct ?? p.navy_body_fat_pct),
            borderColor: c.s2,
            backgroundColor: fatPts.map((p) => (p.body_fat_pct ? c.s2 : c.surface)),
            pointBorderColor: c.s2,
            borderWidth: 2,
            pointRadius: fatPts.length > 40 ? 0 : 3.5,
            pointHoverRadius: 5,
            tension: 0.25,
          }],
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: axes({ xTicks: 6 }),
          plugins: { tooltip: { callbacks: { label: (it) => `Yağ oranı: %${fmt1(it.raw)}${fatPts[it.dataIndex].body_fat_pct ? '' : ' (tahmini)'}` } } },
        },
      });
    }
  }

  draw();
}
