/** Vücut ve enerji hesaplamaları. */

export const ACTIVITY_LEVELS = {
  sedentary: { factor: 1.2, label: 'Hareketsiz (masa başı, egzersiz yok)' },
  light: { factor: 1.375, label: 'Az hareketli (haftada 1-3 gün egzersiz)' },
  moderate: { factor: 1.55, label: 'Orta hareketli (haftada 3-5 gün egzersiz)' },
  active: { factor: 1.725, label: 'Çok hareketli (haftada 6-7 gün egzersiz)' },
  very_active: { factor: 1.9, label: 'Aşırı hareketli (ağır iş / günde 2 antrenman)' },
};

export const KCAL_PER_KG = 7700; // 1 kg vücut yağı ≈ 7700 kcal

export const round = (n, d = 0) => {
  if (n === null || n === undefined || Number.isNaN(n)) return null;
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

export function ageFrom(birthDate, today = new Date()) {
  if (!birthDate) return null;
  const b = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(b.getTime())) return null;
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
  return age;
}

export function bmi(weightKg, heightCm) {
  if (!weightKg || !heightCm) return null;
  return weightKg / (heightCm / 100) ** 2;
}

export function bmiCategory(value) {
  if (value === null || value === undefined) return null;
  if (value < 18.5) return 'Zayıf';
  if (value < 25) return 'Normal';
  if (value < 30) return 'Fazla kilolu';
  if (value < 35) return 'Obez (1. derece)';
  if (value < 40) return 'Obez (2. derece)';
  return 'Morbid obez';
}

/** ACE vücut yağ oranı sınıflandırması */
export function bodyFatCategory(pct, gender) {
  if (pct === null || pct === undefined || !gender) return null;
  const t = gender === 'female' ? [14, 21, 25, 32] : [6, 14, 18, 25];
  if (pct < t[0]) return 'Esansiyel yağ';
  if (pct < t[1]) return 'Atletik';
  if (pct < t[2]) return 'Fit';
  if (pct < t[3]) return 'Ortalama';
  return 'Yüksek (obezite)';
}

/** ABD Donanması (US Navy) çevre ölçümü yöntemi — santimetre. */
export function navyBodyFat({ gender, heightCm, waistCm, neckCm, hipCm }) {
  if (!gender || !heightCm || !waistCm || !neckCm) return null;
  let value;
  if (gender === 'male') {
    if (waistCm - neckCm <= 0) return null;
    value = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipCm || waistCm + hipCm - neckCm <= 0) return null;
    value = 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) - 450;
  }
  if (!Number.isFinite(value) || value < 2 || value > 70) return null;
  return value;
}

/**
 * Bazal metabolizma hızı.
 * Yağ oranı biliniyorsa Katch-McArdle, değilse Mifflin-St Jeor.
 */
export function bmr({ weightKg, heightCm, age, gender, bodyFatPct }) {
  if (!weightKg) return null;
  if (bodyFatPct) {
    const lbm = weightKg * (1 - bodyFatPct / 100);
    return { value: 370 + 21.6 * lbm, method: 'Katch-McArdle (yağsız kütleye göre)' };
  }
  if (!heightCm || !age || !gender) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return { value: base + (gender === 'male' ? 5 : -161), method: 'Mifflin-St Jeor' };
}

export function idealWeightRange(heightCm) {
  if (!heightCm) return null;
  const h = (heightCm / 100) ** 2;
  return { min: 18.5 * h, max: 24.9 * h };
}

/**
 * Profil + son ölçümden günlük hedefleri hesaplar.
 * @param {object} profile profiles satırı
 * @param {object|null} latest en son body_metrics satırı (kilo içeren)
 */
export function computeTargets(profile, latest) {
  const p = profile || {};
  const weight = latest?.weight_kg ?? null;
  const bodyFat = latest?.body_fat_pct ?? null;
  const age = ageFrom(p.birth_date);
  const activity = ACTIVITY_LEVELS[p.activity_level] || ACTIVITY_LEVELS.light;
  const base = bmr({ weightKg: weight, heightCm: p.height_cm, age, gender: p.gender, bodyFatPct: bodyFat });
  const tdee = base ? base.value * activity.factor : null;

  const rate = Math.min(Math.max(p.weekly_rate_kg ?? 0.5, 0.1), 1);
  let goalKcal = null;
  let adjustment = 0;
  let floorApplied = false;
  if (tdee) {
    if (p.goal === 'lose') adjustment = -(rate * KCAL_PER_KG) / 7;
    if (p.goal === 'gain') adjustment = (Math.min(rate, 0.5) * KCAL_PER_KG) / 7;
    goalKcal = tdee + adjustment;
    // güvenli alt sınır: kadın 1200, erkek 1500 kcal (TDEE bunun altındaysa TDEE)
    const floor = p.gender === 'female' ? 1200 : 1500;
    if (p.goal === 'lose' && goalKcal < floor) {
      goalKcal = Math.min(tdee, floor);
      adjustment = goalKcal - tdee;
      floorApplied = true;
    }
  }
  const autoGoal = goalKcal ? Math.round(goalKcal / 10) * 10 : null;
  const calorieGoal = p.calorie_goal || autoGoal || 2000;

  const pct = {
    protein: p.protein_pct ?? 30,
    carbs: p.carbs_pct ?? 40,
    fat: p.fat_pct ?? 30,
  };
  const macros = {
    protein_g: Math.round((calorieGoal * pct.protein) / 100 / 4),
    carbs_g: Math.round((calorieGoal * pct.carbs) / 100 / 4),
    fat_g: Math.round((calorieGoal * pct.fat) / 100 / 9),
  };

  const bmiValue = bmi(weight, p.height_cm);
  const lbm = weight && bodyFat ? weight * (1 - bodyFat / 100) : null;
  const ideal = idealWeightRange(p.height_cm);

  return {
    age,
    weight_kg: weight,
    body_fat_pct: bodyFat,
    bmr: round(base?.value),
    bmr_method: base?.method ?? null,
    activity_factor: activity.factor,
    tdee: round(tdee),
    goal_adjustment: round(adjustment),
    auto_calorie_goal: autoGoal,
    floor_applied: floorApplied,
    calorie_goal: calorieGoal,
    calorie_goal_is_custom: Boolean(p.calorie_goal),
    macro_pct: pct,
    ...macros,
    protein_per_kg: weight ? round(macros.protein_g / weight, 1) : null,
    fiber_g: Math.round((calorieGoal / 1000) * 14),
    water_l: weight ? round(weight * 0.033, 1) : null,
    bmi: round(bmiValue, 1),
    bmi_category: bmiCategory(bmiValue),
    body_fat_category: bodyFatCategory(bodyFat, p.gender),
    lean_mass_kg: round(lbm, 1),
    fat_mass_kg: lbm ? round(weight - lbm, 1) : null,
    ffmi: lbm && p.height_cm ? round(lbm / (p.height_cm / 100) ** 2, 1) : null,
    ideal_weight_min: round(ideal?.min, 1),
    ideal_weight_max: round(ideal?.max, 1),
    missing: [
      !weight && 'kilo',
      !p.height_cm && 'boy',
      !p.birth_date && 'doğum tarihi',
      !p.gender && 'cinsiyet',
    ].filter(Boolean),
  };
}

/** Basit doğrusal regresyon: [{x, y}] → eğim/kesim */
export function linearRegression(points) {
  const n = points.length;
  if (n < 2) return null;
  const sx = points.reduce((s, p) => s + p.x, 0);
  const sy = points.reduce((s, p) => s + p.y, 0);
  const sxx = points.reduce((s, p) => s + p.x * p.x, 0);
  const sxy = points.reduce((s, p) => s + p.x * p.y, 0);
  const denom = n * sxx - sx * sx;
  if (!denom) return null;
  const slope = (n * sxy - sx * sy) / denom;
  return { slope, intercept: (sy - slope * sx) / n };
}
