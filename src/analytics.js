/** Detaylı analiz: kalori/makro trendleri, kilo-yağ değişimi, enerji dengesi, öneriler. */
import { computeTargets, linearRegression, round, KCAL_PER_KG, navyBodyFat } from './nutrition.js';

export const MEAL_LABELS = { breakfast: 'Sabah', lunch: 'Öğlen', dinner: 'Akşam', snack: 'Diğer' };
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

const avg = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
const sum = (arr, k) => arr.reduce((s, r) => s + (r[k] || 0), 0);

/** Kullanıcının en son kilosu ve (son 90 günde ölçülmüşse) yağ oranı. */
export async function latestBody(db, userId, upTo = '9999-12-31') {
  const weightRow = await db.get(
    'SELECT * FROM body_metrics WHERE user_id = ? AND date <= ? AND weight_kg IS NOT NULL ORDER BY date DESC LIMIT 1',
    userId, upTo,
  );
  if (!weightRow) return null;
  const fatRow = await db.get(
    'SELECT date, body_fat_pct FROM body_metrics WHERE user_id = ? AND date <= ? AND body_fat_pct IS NOT NULL ORDER BY date DESC LIMIT 1',
    userId, upTo,
  );
  const fatFresh = fatRow && daysBetween(fatRow.date, weightRow.date) <= 90;
  return { ...weightRow, body_fat_pct: weightRow.body_fat_pct ?? (fatFresh ? fatRow.body_fat_pct : null) };
}

export async function getProfile(db, userId) {
  return (await db.get('SELECT * FROM profiles WHERE user_id = ?', userId)) || {};
}

export async function buildAnalytics(db, userId, { days, end }) {
  const start = addDays(end, -(days - 1));
  // birbirinden bağımsız sorgular paralel çalışır (uzak veritabanında gecikmeyi azaltır)
  const [profile, latest, dailyRows, loggedDates, mealRows, topFoodRows, bodyRows, baseline] = await Promise.all([
    getProfile(db, userId),
    latestBody(db, userId, end),
    db.all(`
      SELECT date, SUM(kcal) kcal, SUM(protein_g) protein, SUM(carbs_g) carbs, SUM(fat_g) fat, SUM(fiber_g) fiber, COUNT(*) entries
      FROM entries WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY date`, userId, start, end),
    db.all('SELECT DISTINCT date FROM entries WHERE user_id = ? AND date <= ? AND date >= ?', userId, end, addDays(end, -400)),
    db.all(`
      SELECT meal, SUM(kcal) kcal, COUNT(*) n FROM entries
      WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY meal`, userId, start, end),
    db.all(`
      SELECT name, COUNT(*) times, SUM(kcal) kcal, SUM(grams) grams, SUM(protein_g) protein
      FROM entries WHERE user_id = ? AND date BETWEEN ? AND ?
      GROUP BY name ORDER BY SUM(kcal) DESC LIMIT 10`, userId, start, end),
    db.all('SELECT * FROM body_metrics WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date', userId, start, end),
    db.get('SELECT * FROM body_metrics WHERE user_id = ? AND date < ? AND weight_kg IS NOT NULL ORDER BY date DESC LIMIT 1', userId, start),
  ]);
  const targets = computeTargets(profile, latest);
  const goal = targets.calorie_goal;

  // ── Günlük kalori & makro serisi ─────────────────────────────────────
  const byDate = new Map(dailyRows.map((r) => [r.date, r]));
  const daily = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const r = byDate.get(date);
    daily.push({
      date,
      kcal: round(r?.kcal || 0),
      protein: round(r?.protein || 0, 1),
      carbs: round(r?.carbs || 0, 1),
      fat: round(r?.fat || 0, 1),
      fiber: round(r?.fiber || 0, 1),
      entries: r?.entries || 0,
    });
  }
  const logged = daily.filter((d) => d.entries > 0);

  const averages = logged.length
    ? {
      kcal: round(avg(logged.map((d) => d.kcal))),
      protein: round(avg(logged.map((d) => d.protein)), 1),
      carbs: round(avg(logged.map((d) => d.carbs)), 1),
      fat: round(avg(logged.map((d) => d.fat)), 1),
      fiber: round(avg(logged.map((d) => d.fiber)), 1),
    }
    : null;

  const adherence = { under: 0, on_target: 0, over: 0 };
  for (const d of logged) {
    if (d.kcal < goal * 0.9) adherence.under++;
    else if (d.kcal > goal * 1.1) adherence.over++;
    else adherence.on_target++;
  }

  // ardışık kayıt serisi (bugün henüz girilmediyse dünden başlar)
  const allLogged = new Set(loggedDates.map((r) => r.date));
  let streak = 0;
  let cursor = allLogged.has(end) ? end : addDays(end, -1);
  while (allLogged.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }

  const totals = {
    protein: sum(logged, 'protein'),
    carbs: sum(logged, 'carbs'),
    fat: sum(logged, 'fat'),
  };
  const macroKcal = totals.protein * 4 + totals.carbs * 4 + totals.fat * 9;
  const macroSplit = macroKcal
    ? {
      protein_pct: round((totals.protein * 4 * 100) / macroKcal),
      carbs_pct: round((totals.carbs * 4 * 100) / macroKcal),
      fat_pct: round((totals.fat * 9 * 100) / macroKcal),
    }
    : null;

  // ── Öğün dağılımı & en çok tüketilenler ──────────────────────────────
  const mealTotal = mealRows.reduce((s, r) => s + r.kcal, 0);
  const meals = Object.keys(MEAL_LABELS).map((meal) => {
    const r = mealRows.find((m) => m.meal === meal);
    return {
      meal,
      label: MEAL_LABELS[meal],
      kcal: round(r?.kcal || 0),
      pct: mealTotal ? round(((r?.kcal || 0) * 100) / mealTotal) : 0,
      avg_per_day: logged.length ? round((r?.kcal || 0) / logged.length) : 0,
    };
  });

  const topFoods = topFoodRows.map((r) => ({
      name: r.name,
      times: r.times,
      kcal: round(r.kcal),
      grams: round(r.grams),
      protein: round(r.protein, 1),
      pct: mealTotal ? round((r.kcal * 100) / mealTotal, 1) : 0,
    }));

  const weekdayBuckets = WEEKDAYS.map(() => []);
  for (const d of logged) weekdayBuckets[new Date(`${d.date}T00:00:00Z`).getUTCDay()].push(d.kcal);
  // Pazartesi'den başlat
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((i) => ({
    day: WEEKDAYS[i],
    short: WEEKDAYS_SHORT[i],
    avg_kcal: weekdayBuckets[i].length ? round(avg(weekdayBuckets[i])) : null,
    days: weekdayBuckets[i].length,
  }));

  // ── Vücut ölçümleri ──────────────────────────────────────────────────

  const weightPoints = bodyRows.filter((r) => r.weight_kg);
  const weightSeries = weightPoints.map((r, i, arr) => {
    // 7 günlük hareketli ortalama (tarih penceresine göre)
    const windowPts = arr.filter((p) => daysBetween(p.date, r.date) >= 0 && daysBetween(p.date, r.date) < 7);
    return { date: r.date, weight: r.weight_kg, trend: round(avg(windowPts.map((p) => p.weight_kg)), 2) };
  });

  const bodyFatSeries = bodyRows
    .map((r) => {
      const est = r.body_fat_pct ?? navyBodyFat({
        gender: profile.gender, heightCm: profile.height_cm, waistCm: r.waist_cm, neckCm: r.neck_cm, hipCm: r.hip_cm,
      });
      if (!est) return null;
      // yağ oranı ölçülen gün kilo yoksa en yakın önceki kilo
      const w = r.weight_kg ?? [...weightPoints].reverse().find((p) => p.date <= r.date)?.weight_kg ?? baseline?.weight_kg;
      return {
        date: r.date,
        body_fat_pct: round(est, 1),
        estimated: r.body_fat_pct == null,
        lean_mass_kg: w ? round(w * (1 - est / 100), 1) : null,
        fat_mass_kg: w ? round((w * est) / 100, 1) : null,
      };
    })
    .filter(Boolean);

  const circumference = bodyRows
    .filter((r) => r.waist_cm || r.hip_cm || r.chest_cm || r.arm_cm || r.thigh_cm)
    .map((r) => ({ date: r.date, waist: r.waist_cm, hip: r.hip_cm, chest: r.chest_cm, arm: r.arm_cm, thigh: r.thigh_cm }));

  let weight = null;
  const regPts = [...(baseline && daysBetween(baseline.date, start) <= 14 ? [baseline] : []), ...weightPoints];
  if (regPts.length) {
    const first = regPts[0];
    const last = regPts.at(-1);
    const reg = linearRegression(regPts.map((p) => ({ x: daysBetween(start, p.date), y: p.weight_kg })));
    const spanDays = daysBetween(first.date, last.date);
    const slopePerDay = reg && spanDays >= 4 ? reg.slope : null;
    weight = {
      start: first.weight_kg,
      start_date: first.date,
      current: last.weight_kg,
      current_date: last.date,
      change: round(last.weight_kg - first.weight_kg, 2),
      min: Math.min(...regPts.map((p) => p.weight_kg)),
      max: Math.max(...regPts.map((p) => p.weight_kg)),
      weekly_rate: slopePerDay !== null ? round(slopePerDay * 7, 2) : null,
      span_days: spanDays,
    };

    // hedefe ulaşma tahmini
    const target = profile.target_weight_kg;
    if (target && slopePerDay) {
      const remaining = target - last.weight_kg;
      if (Math.abs(remaining) < 0.3) {
        weight.projection = { reached: true };
      } else if (Math.sign(remaining) === Math.sign(slopePerDay)) {
        const daysNeeded = Math.round(remaining / slopePerDay);
        if (daysNeeded > 0 && daysNeeded < 3650) {
          weight.projection = { reached: false, days: daysNeeded, date: addDays(last.date, daysNeeded), target };
        }
      } else {
        weight.projection = { reached: false, wrong_direction: true, target };
      }
    }
  }

  // ── Enerji dengesi ───────────────────────────────────────────────────
  let energy = null;
  if (averages) {
    energy = {
      avg_intake: averages.kcal,
      tdee: targets.tdee,
      avg_balance: targets.tdee ? round(averages.kcal - targets.tdee) : null,
      expected_weekly_change: targets.tdee ? round(((averages.kcal - targets.tdee) * 7) / KCAL_PER_KG, 2) : null,
      actual_weekly_change: weight?.weekly_rate ?? null,
      estimated_tdee: null,
    };
    // gerçek tüketime göre "uyarlanmış TDEE": alım − (kilo değişimi × 7700)
    if (weight?.weekly_rate !== null && weight?.weekly_rate !== undefined && weight.span_days >= 10 && logged.length >= 10) {
      const est = averages.kcal - ((weight.weekly_rate / 7) * KCAL_PER_KG);
      if (est > 800 && est < 6000) energy.estimated_tdee = round(est / 10) * 10;
    }
  }

  return {
    range: { start, end, days },
    targets,
    profile: {
      goal: profile.goal || 'maintain',
      target_weight_kg: profile.target_weight_kg ?? null,
      gender: profile.gender ?? null,
      height_cm: profile.height_cm ?? null,
    },
    daily,
    logged_days: logged.length,
    averages,
    adherence,
    streak,
    macro_split: macroSplit,
    meals,
    top_foods: topFoods,
    weekdays,
    weight,
    weight_series: weightSeries,
    body_fat_series: bodyFatSeries,
    circumference,
    energy,
    best_day: logged.length ? logged.reduce((a, b) => (Math.abs(a.kcal - goal) <= Math.abs(b.kcal - goal) ? a : b)) : null,
    highest_day: logged.length ? logged.reduce((a, b) => (a.kcal >= b.kcal ? a : b)) : null,
    insights: buildInsights({ days, logged, averages, goal, targets, macroSplit, weekdays, meals, topFoods, weight, energy, streak, profile }),
  };
}

const n0 = (v) => Math.round(v).toLocaleString('tr-TR');
const n2 = (v) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function buildInsights({ days, logged, averages, goal, targets, macroSplit, weekdays, meals, topFoods, weight, energy, streak, profile }) {
  const out = [];
  const add = (type, text) => out.push({ type, text });

  if (!logged.length) {
    add('info', 'Bu aralıkta henüz yemek kaydın yok. Analizlerin oluşması için birkaç gün kayıt gir.');
    return out;
  }

  const ratio = logged.length / days;
  if (ratio < 0.5) add('warn', `${days} günün sadece ${logged.length} gününde kayıt var. Daha düzenli kayıt, analizleri çok daha doğru yapar.`);
  else if (ratio >= 0.85) add('good', `Harika düzen! ${days} günün ${logged.length} gününde kayıt girdin.`);
  if (streak >= 7) add('good', `${streak} gündür aralıksız kayıt giriyorsun 🔥`);

  const diff = averages.kcal - goal;
  if (Math.abs(diff) <= goal * 0.05) add('good', `Ortalama günlük alımın (${n0(averages.kcal)} kcal) hedefinle (${n0(goal)} kcal) neredeyse aynı.`);
  else if (diff > 0) add(profile.goal === 'gain' ? 'info' : 'warn', `Ortalama günlük alımın ${n0(averages.kcal)} kcal; hedefinin günde yaklaşık ${n0(diff)} kcal üzerinde.`);
  else add(profile.goal === 'lose' ? 'info' : 'warn', `Ortalama günlük alımın ${n0(averages.kcal)} kcal; hedefinin günde yaklaşık ${n0(-diff)} kcal altında.`);

  if (targets.weight_kg) {
    const ppk = averages.protein / targets.weight_kg;
    if (ppk < 0.8) add('warn', `Protein alımın düşük: kilogram başına ${n2(ppk)} g. Kas kaybını önlemek için en az 1,2–1,6 g/kg hedefle (≈ ${n0(targets.weight_kg * 1.4)} g/gün).`);
    else if (ppk < 1.2) add('info', `Protein alımın kilogram başına ${n2(ppk)} g. Aktif biri için 1,4–2 g/kg daha idealdir.`);
    else add('good', `Protein alımın yeterli: kilogram başına ${n2(ppk)} g.`);
  } else if (averages.protein < targets.protein_g * 0.8) {
    add('warn', `Protein ortalaman (${n0(averages.protein)} g) hedefinin (${n0(targets.protein_g)} g) altında.`);
  }

  if (averages.fiber < 20) add('warn', `Lif alımın düşük (ortalama ${n0(averages.fiber)} g). Sebze, meyve, baklagil ve tam tahıllarla 25–30 g hedefle.`);
  if (macroSplit && macroSplit.fat_pct > 40) add('warn', `Kalorinin %${macroSplit.fat_pct}'i yağdan geliyor; %20–35 aralığı önerilir.`);
  if (macroSplit && macroSplit.carbs_pct > 60) add('info', `Kalorinin %${macroSplit.carbs_pct}'i karbonhidrattan geliyor; protein payını artırmayı düşünebilirsin.`);

  const weekend = weekdays.filter((w) => ['Cumartesi', 'Pazar'].includes(w.day) && w.avg_kcal !== null);
  const weekday = weekdays.filter((w) => !['Cumartesi', 'Pazar'].includes(w.day) && w.avg_kcal !== null);
  if (weekend.length && weekday.length) {
    const delta = avg(weekend.map((w) => w.avg_kcal)) - avg(weekday.map((w) => w.avg_kcal));
    if (delta > 300) add('warn', `Hafta sonları hafta içine göre ortalama ${n0(delta)} kcal daha fazla yiyorsun.`);
  }

  const dinner = meals.find((m) => m.meal === 'dinner');
  if (dinner && dinner.pct > 45) add('info', `Günlük kalorinin %${dinner.pct}'i akşam yemeğinden geliyor; öğünleri daha dengeli dağıtmak tokluğu artırabilir.`);
  const snack = meals.find((m) => m.meal === 'snack');
  if (snack && snack.pct > 30) add('info', `Atıştırmalıklar (Diğer) kalorinin %${snack.pct}'ini oluşturuyor.`);
  if (topFoods[0] && topFoods[0].pct >= 15) add('info', `En çok kaloriyi "${topFoods[0].name}" yiyeceğinden aldın (toplamın %${n0(topFoods[0].pct)}'i).`);

  if (weight?.weekly_rate !== null && weight?.weekly_rate !== undefined) {
    const r = weight.weekly_rate;
    const txt = `${n2(Math.abs(r))} kg`;
    if (profile.goal === 'lose') {
      if (r > 0.1) add('warn', `Hedefin kilo vermek ama kilon haftada ${txt} artıyor.`);
      else if (r < -1) add('warn', `Haftada ${txt} kilo kaybediyorsun; bu hız kas kaybı riskini artırır. 0,5–1 kg/hafta daha sağlıklıdır.`);
      else if (r <= -0.2) add('good', `Haftada ${txt} veriyorsun — sağlıklı bir tempo.`);
    } else if (profile.goal === 'gain') {
      if (r < -0.1) add('warn', `Hedefin kilo almak ama kilon haftada ${txt} azalıyor.`);
      else if (r > 0.5) add('warn', `Haftada ${txt} kilo alıyorsun; yağlanmayı sınırlamak için 0,25–0,5 kg/hafta önerilir.`);
      else if (r >= 0.1) add('good', `Haftada ${txt} kilo alıyorsun — kontrollü bir artış.`);
    } else if (Math.abs(r) > 0.3) {
      add('info', `Kilon haftada ${txt} ${r > 0 ? 'artıyor' : 'azalıyor'}; koruma hedefin için kaloriyi biraz ${r > 0 ? 'azaltabilirsin' : 'artırabilirsin'}.`);
    }
  }
  if (weight?.projection?.date) {
    add('info', `Bu tempoyla ${weight.projection.target.toLocaleString('tr-TR')} kg hedefine yaklaşık ${n0(weight.projection.days)} gün sonra (${weight.projection.date.split('-').reverse().join('.')}) ulaşırsın.`);
  }
  if (energy?.estimated_tdee && energy.tdee && Math.abs(energy.estimated_tdee - energy.tdee) > 200) {
    add('info', `Kilo değişimine göre gerçek günlük harcaman ≈ ${n0(energy.estimated_tdee)} kcal; formül ${n0(energy.tdee)} kcal diyor. Kalori hedefini buna göre ayarlamayı düşünebilirsin.`);
  }
  return out;
}
