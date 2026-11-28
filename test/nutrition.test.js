import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bmr, navyBodyFat, computeTargets, bmi, bmiCategory, linearRegression } from '../src/nutrition.js';

test('Mifflin-St Jeor BMR', () => {
  // erkek, 80 kg, 180 cm, 30 yaş → 10*80 + 6.25*180 - 5*30 + 5 = 1780
  assert.equal(bmr({ weightKg: 80, heightCm: 180, age: 30, gender: 'male' }).value, 1780);
  // kadın → -161
  assert.equal(bmr({ weightKg: 60, heightCm: 165, age: 25, gender: 'female' }).value, 10 * 60 + 6.25 * 165 - 125 - 161);
});

test('yağ oranı biliniyorsa Katch-McArdle', () => {
  const r = bmr({ weightKg: 80, bodyFatPct: 20 });
  assert.equal(r.value, 370 + 21.6 * 64);
  assert.match(r.method, /Katch/);
});

test('US Navy yağ oranı makul aralıkta', () => {
  const male = navyBodyFat({ gender: 'male', heightCm: 178, waistCm: 92, neckCm: 39 });
  assert.ok(male > 19 && male < 23, String(male));
  const female = navyBodyFat({ gender: 'female', heightCm: 165, waistCm: 80, neckCm: 33, hipCm: 102 });
  assert.ok(female > 30 && female < 36, String(female));
  assert.equal(navyBodyFat({ gender: 'female', heightCm: 165, waistCm: 80, neckCm: 33 }), null); // kalça yok
});

test('hedef kalori: açık ve güvenli alt sınır', () => {
  const profile = { gender: 'male', birth_date: '1996-01-01', height_cm: 180, activity_level: 'moderate', goal: 'lose', weekly_rate_kg: 0.5 };
  const t = computeTargets(profile, { weight_kg: 85 });
  assert.equal(t.goal_adjustment, -550);
  assert.equal(t.calorie_goal, Math.round((t.tdee - 550) / 10) * 10);
  assert.equal(t.protein_g, Math.round((t.calorie_goal * 0.3) / 4));

  const small = computeTargets({ gender: 'female', birth_date: '1950-01-01', height_cm: 150, activity_level: 'sedentary', goal: 'lose', weekly_rate_kg: 1 }, { weight_kg: 45 });
  assert.ok(small.calorie_goal <= 1200 && small.floor_applied, JSON.stringify(small));
  assert.ok(small.calorie_goal <= small.tdee + 10);
});

test('eksik profil varsayılan 2000 kcal ve eksik listesi', () => {
  const t = computeTargets({}, null);
  assert.equal(t.calorie_goal, 2000);
  assert.deepEqual(t.missing, ['kilo', 'boy', 'doğum tarihi', 'cinsiyet']);
});

test('VKİ ve regresyon', () => {
  assert.equal(Math.round(bmi(70, 175) * 10) / 10, 22.9);
  assert.equal(bmiCategory(31), 'Obez (1. derece)');
  const reg = linearRegression([{ x: 0, y: 80 }, { x: 7, y: 79.5 }, { x: 14, y: 79 }]);
  assert.ok(Math.abs(reg.slope * 7 + 0.5) < 1e-9);
});
