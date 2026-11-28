import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hashPassword, verifyPassword, createSession, destroySession, sessionMiddleware, requireAuth, rateLimiter,
} from './auth.js';
import { FOODS, FOOD_BY_KEY } from './foods-data.js';
import { searchFoods } from './fuzzy.js';
import { parseMealText } from './parser.js';
import { computeTargets, navyBodyFat, bmi, round, ACTIVITY_LEVELS } from './nutrition.js';
import { buildAnalytics, latestBody, getProfile, addDays } from './analytics.js';
import { AIError, sanitizePer100 } from './ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (message) => new HttpError(400, message);

function isDate(v) {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function todayLocal() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** İsteğe bağlı sayı alanı: boş → null, geçersiz → hata */
function optNum(value, label, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${label} ${min}–${max} aralığında olmalı.`);
  return n;
}

function reqNum(value, label, min, max) {
  const n = optNum(value, label, min, max);
  if (n === null) throw bad(`${label} gerekli.`);
  return n;
}

function str(value, label, { min = 0, max = 200 } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min) throw bad(min > 1 ? `${label} en az ${min} karakter olmalı.` : `${label} gerekli.`);
  if (s.length > max) throw bad(`${label} en fazla ${max} karakter olabilir.`);
  return s;
}

function customToFood(row) {
  return {
    key: `c${row.id}`,
    id: row.id,
    name: row.name,
    category: 'Özel besinlerim',
    custom: true,
    per100: { kcal: row.kcal, protein: row.protein_g, carbs: row.carbs_g, fat: row.fat_g, fiber: row.fiber_g },
    portions: row.portion_g ? [{ unit: row.portion_label || 'porsiyon', grams: row.portion_g, label: `1 ${row.portion_label || 'porsiyon'}` }] : [],
    aliases: [],
  };
}

function foodSummary(food) {
  return {
    key: food.key,
    name: food.name,
    category: food.category,
    custom: Boolean(food.custom),
    per100: food.per100,
    portions: food.portions,
  };
}

function scaleNutrients(per100, grams) {
  const k = grams / 100;
  return {
    kcal: round(per100.kcal * k, 1),
    protein_g: round(per100.protein * k, 1),
    carbs_g: round(per100.carbs * k, 1),
    fat_g: round(per100.fat * k, 1),
    fiber_g: round((per100.fiber || 0) * k, 1),
  };
}

function entryOut(row) {
  return {
    id: row.id,
    date: row.date,
    meal: row.meal,
    food_key: row.food_key,
    name: row.name,
    grams: row.grams,
    portion_label: row.portion_label,
    kcal: row.kcal,
    protein_g: row.protein_g,
    carbs_g: row.carbs_g,
    fat_g: row.fat_g,
    fiber_g: row.fiber_g,
    source: row.source,
    photo_id: row.photo_id,
    created_at: row.created_at,
  };
}

/**
 * @param {{db: import('better-sqlite3').Database, ai: ReturnType<typeof import('./ai.js').createAI>}} deps
 */
export function createApp({ db, ai }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    });
    next();
  });

  app.use('/api/ai/photo', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(sessionMiddleware(db));

  // Gövdeli tüm API istekleri JSON olmalı (form tabanlı CSRF'e karşı ek önlem)
  app.use('/api', (req, _res, next) => {
    const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && hasBody && !req.is('application/json')) {
      return next(new HttpError(415, 'İstek JSON olmalı.'));
    }
    next();
  });

  const authLimiter = rateLimiter({ windowMs: 15 * 60_000, max: 30 });

  // ── Kimlik doğrulama ────────────────────────────────────────────────
  const insertUser = db.prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)');
  const insertProfile = db.prepare('INSERT INTO profiles (user_id) VALUES (?)');
  const userByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const DUMMY_HASH = hashPassword('zamanlama-esitleme');

  app.post('/api/auth/register', authLimiter, (req, res) => {
    const name = str(req.body?.name, 'Ad', { min: 2, max: 60 });
    const email = str(req.body?.email, 'E-posta', { min: 1, max: 120 }).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!EMAIL_RE.test(email)) throw bad('Geçerli bir e-posta adresi girin.');
    if (password.length < 6) throw bad('Şifre en az 6 karakter olmalı.');
    if (password.length > 200) throw bad('Şifre çok uzun.');
    if (userByEmail.get(email)) throw new HttpError(409, 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı deneyin.');
    const userId = db.transaction(() => {
      const { lastInsertRowid } = insertUser.run(email, name, hashPassword(password));
      insertProfile.run(lastInsertRowid);
      return Number(lastInsertRowid);
    })();
    createSession(db, req, res, userId);
    res.status(201).json({ user: { id: userId, email, name } });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = email ? userByEmail.get(email) : null;
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'E-posta veya şifre hatalı.');
    createSession(db, req, res, user.id);
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post('/api/auth/logout', (req, res) => {
    destroySession(db, req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user || null, ai_enabled: ai.enabled });
  });

  app.post('/api/auth/password', requireAuth, authLimiter, (req, res) => {
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(String(req.body?.current || ''), row.password_hash)) throw bad('Mevcut şifre hatalı.');
    const next = String(req.body?.next || '');
    if (next.length < 6) throw bad('Yeni şifre en az 6 karakter olmalı.');
    if (next.length > 200) throw bad('Şifre çok uzun.');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.user.id);
    // diğer cihazlardaki oturumları kapat, bu cihazda yenisini aç
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
    createSession(db, req, res, req.user.id);
    res.json({ ok: true });
  });

  app.delete('/api/auth/account', requireAuth, authLimiter, (req, res) => {
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(String(req.body?.password || ''), row.password_hash)) throw bad('Şifre hatalı.');
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
    destroySession(db, req, res);
    res.json({ ok: true });
  });

  // Bundan sonraki tüm /api uçları giriş gerektirir
  app.use('/api', (req, res, next) => (req.path.startsWith('/auth/') ? next() : requireAuth(req, res, next)));

  // ── Profil & hedefler ───────────────────────────────────────────────
  function targetsFor(userId, upTo) {
    return computeTargets(getProfile(db, userId), latestBody(db, userId, upTo));
  }

  app.get('/api/profile', (req, res) => {
    const profile = getProfile(db, req.user.id);
    res.json({
      user: req.user,
      profile,
      targets: targetsFor(req.user.id),
      activity_levels: Object.entries(ACTIVITY_LEVELS).map(([key, v]) => ({ key, ...v })),
    });
  });

  app.put('/api/profile', (req, res) => {
    const b = req.body || {};
    const gender = b.gender === 'male' || b.gender === 'female' ? b.gender : null;
    const birth = b.birth_date ? String(b.birth_date) : null;
    if (birth && (!isDate(birth) || birth > todayLocal() || birth < '1900-01-01')) throw bad('Doğum tarihi geçersiz.');
    const activity = ACTIVITY_LEVELS[b.activity_level] ? b.activity_level : 'light';
    const goal = ['lose', 'maintain', 'gain'].includes(b.goal) ? b.goal : 'maintain';
    const protein = optNum(b.protein_pct, 'Protein oranı', 5, 70) ?? 30;
    const carbs = optNum(b.carbs_pct, 'Karbonhidrat oranı', 5, 80) ?? 40;
    const fat = optNum(b.fat_pct, 'Yağ oranı', 5, 70) ?? 30;
    if (Math.round(protein + carbs + fat) !== 100) throw bad('Makro oranlarının toplamı %100 olmalı.');
    const values = {
      gender,
      birth_date: birth,
      height_cm: optNum(b.height_cm, 'Boy', 100, 250),
      activity_level: activity,
      goal,
      target_weight_kg: optNum(b.target_weight_kg, 'Hedef kilo', 30, 300),
      weekly_rate_kg: optNum(b.weekly_rate_kg, 'Haftalık hedef', 0.1, 1) ?? 0.5,
      calorie_goal: optNum(b.calorie_goal, 'Kalori hedefi', 800, 6000),
      protein_pct: Math.round(protein),
      carbs_pct: Math.round(carbs),
      fat_pct: Math.round(fat),
    };
    if (b.name !== undefined) {
      const name = str(b.name, 'Ad', { min: 2, max: 60 });
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.id);
      req.user.name = name;
    }
    db.prepare(`
      INSERT INTO profiles (user_id, gender, birth_date, height_cm, activity_level, goal, target_weight_kg, weekly_rate_kg, calorie_goal, protein_pct, carbs_pct, fat_pct, updated_at)
      VALUES (@user_id, @gender, @birth_date, @height_cm, @activity_level, @goal, @target_weight_kg, @weekly_rate_kg, @calorie_goal, @protein_pct, @carbs_pct, @fat_pct, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET gender=@gender, birth_date=@birth_date, height_cm=@height_cm, activity_level=@activity_level,
        goal=@goal, target_weight_kg=@target_weight_kg, weekly_rate_kg=@weekly_rate_kg, calorie_goal=@calorie_goal,
        protein_pct=@protein_pct, carbs_pct=@carbs_pct, fat_pct=@fat_pct, updated_at=datetime('now')
    `).run({ user_id: req.user.id, ...values });
    res.json({ user: req.user, profile: getProfile(db, req.user.id), targets: targetsFor(req.user.id) });
  });

  // ── Besinler ────────────────────────────────────────────────────────
  const customFoodsOf = db.prepare('SELECT * FROM custom_foods WHERE user_id = ? ORDER BY name');
  function foodsFor(userId) {
    return [...customFoodsOf.all(userId).map(customToFood), ...FOODS];
  }
  function findFood(userId, key) {
    if (!key) return null;
    if (/^c\d+$/.test(key)) {
      const row = db.prepare('SELECT * FROM custom_foods WHERE id = ? AND user_id = ?').get(Number(key.slice(1)), userId);
      return row ? customToFood(row) : null;
    }
    return FOOD_BY_KEY.get(key) || null;
  }

  app.get('/api/foods/search', (req, res) => {
    const q = String(req.query.q || '').slice(0, 100);
    const results = searchFoods(q, foodsFor(req.user.id), { limit: 10 });
    res.json({
      query: q,
      results: results.map((r) => ({ ...foodSummary(r.food), score: r.score, matched: r.matched })),
    });
  });

  app.get('/api/foods/item/:key', (req, res) => {
    const food = findFood(req.user.id, String(req.params.key));
    if (!food) throw new HttpError(404, 'Besin bulunamadı.');
    res.json({ food: foodSummary(food) });
  });

  app.get('/api/foods/recent', (req, res) => {
    const rows = db.prepare(`
      SELECT food_key, name, COUNT(*) n, MAX(date) last_date,
             SUM(kcal) / SUM(grams) * 100 kcal100, AVG(grams) avg_grams
      FROM entries WHERE user_id = ? AND date >= ? AND grams > 0
      GROUP BY name ORDER BY n DESC, last_date DESC LIMIT 12`).all(req.user.id, addDays(todayLocal(), -60));
    const foods = rows.map((r) => {
      const food = findFood(req.user.id, r.food_key);
      return food
        ? { ...foodSummary(food), times: r.n, typical_grams: round(r.avg_grams) }
        : null;
    }).filter(Boolean);
    res.json({ foods });
  });

  app.post('/api/foods/parse', async (req, res) => {
    const text = str(req.body?.text, 'Metin', { min: 1, max: 1500 });
    const foods = foodsFor(req.user.id);
    const parsed = parseMealText(text, foods);
    let items = parsed.items.map((it) => ({
      input: it.input,
      food_key: it.food?.key ?? null,
      name: it.food?.name ?? it.query,
      grams: it.grams,
      portion_label: it.portion_label,
      score: it.score,
      corrected: Boolean(it.corrected),
      per100: it.food?.per100 ?? null,
      portions: it.food?.portions ?? [],
      suggestions: it.suggestions,
      estimated: false,
      source: 'manual',
    }));

    // yerel eşleşmesi zayıf kalemler için (varsa) yapay zekaya danış
    let aiUsed = false;
    let aiError = null;
    const weak = items.filter((it) => !it.food_key || it.score < 0.62);
    if (weak.length && ai.enabled && req.body?.use_ai !== false) {
      try {
        const aiItems = await ai.parseText(weak.map((w) => w.input).join('\n'), foods);
        aiUsed = true;
        const strong = items.filter((it) => !weak.includes(it));
        items = [
          ...strong,
          ...aiItems.map((a) => ({
            input: a.original_text || '',
            food_key: a.food_key,
            name: a.name,
            grams: a.grams,
            portion_label: a.portion_label,
            score: a.food_key ? 0.9 : a.confidence,
            corrected: true,
            per100: a.per100,
            portions: a.portions,
            suggestions: a.food_key ? [] : searchFoods(a.name, foods, { limit: 4 }).map((s) => ({ key: s.food.key, name: s.food.name, score: s.score })),
            estimated: a.estimated,
            source: 'ai_text',
          })),
        ];
      } catch (err) {
        if (!(err instanceof AIError)) throw err;
        aiError = err.message;
      }
    }
    res.json({ meal: parsed.meal, items, ai_used: aiUsed, ai_error: aiError, ai_available: ai.enabled });
  });

  app.get('/api/foods/custom', (req, res) => {
    res.json({ foods: customFoodsOf.all(req.user.id).map(customToFood) });
  });

  app.post('/api/foods/custom', (req, res) => {
    const b = req.body || {};
    const name = str(b.name, 'Besin adı', { min: 2, max: 80 });
    const row = {
      user_id: req.user.id,
      name,
      kcal: reqNum(b.kcal, 'Kalori (100 g)', 0, 950),
      protein_g: optNum(b.protein, 'Protein', 0, 100) ?? 0,
      carbs_g: optNum(b.carbs, 'Karbonhidrat', 0, 100) ?? 0,
      fat_g: optNum(b.fat, 'Yağ', 0, 100) ?? 0,
      fiber_g: optNum(b.fiber, 'Lif', 0, 100) ?? 0,
      portion_g: optNum(b.portion_g, 'Porsiyon gramı', 1, 3000),
      portion_label: b.portion_label ? str(b.portion_label, 'Porsiyon adı', { max: 30 }) : null,
    };
    try {
      const { lastInsertRowid } = db.prepare(`
        INSERT INTO custom_foods (user_id, name, kcal, protein_g, carbs_g, fat_g, fiber_g, portion_g, portion_label)
        VALUES (@user_id, @name, @kcal, @protein_g, @carbs_g, @fat_g, @fiber_g, @portion_g, @portion_label)`).run(row);
      res.status(201).json({ food: customToFood({ id: Number(lastInsertRowid), ...row }) });
    } catch (err) {
      if (String(err.code).startsWith('SQLITE_CONSTRAINT')) throw new HttpError(409, 'Bu adla bir özel besinin zaten var.');
      throw err;
    }
  });

  app.delete('/api/foods/custom/:id', (req, res) => {
    const info = db.prepare('DELETE FROM custom_foods WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    if (!info.changes) throw new HttpError(404, 'Besin bulunamadı.');
    res.json({ ok: true });
  });

  // ── Yapay zeka: fotoğraf analizi ────────────────────────────────────
  app.get('/api/ai/status', (_req, res) => res.json({ enabled: ai.enabled, model: ai.enabled ? ai.model : null }));

  app.post('/api/ai/photo', async (req, res) => {
    if (!ai.enabled) throw new HttpError(503, 'Fotoğraf analizi için sunucuda ANTHROPIC_API_KEY tanımlanmalı. Şimdilik yiyecekleri yazarak ekleyebilirsin.');
    const match = IMAGE_DATA_URL_RE.exec(String(req.body?.image || ''));
    if (!match) throw bad('Geçerli bir fotoğraf gönderin (JPEG, PNG veya WebP).');
    const [, mediaType, data] = match;
    if (data.length > 7_000_000) throw bad('Fotoğraf çok büyük. Lütfen daha küçük bir fotoğraf deneyin.');
    const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 300) : '';
    try {
      const result = await ai.analyzePhoto({ data, mediaType, note, matchFoods: foodsFor(req.user.id) });
      res.json(result);
    } catch (err) {
      if (err instanceof AIError) throw new HttpError(err.status, err.message);
      throw err;
    }
  });

  // ── Günlük kayıtlar ─────────────────────────────────────────────────
  function dayPayload(userId, date) {
    const rows = db.prepare('SELECT * FROM entries WHERE user_id = ? AND date = ? ORDER BY id').all(userId, date);
    const entries = rows.map(entryOut);
    const totals = entries.reduce((t, e) => ({
      kcal: t.kcal + e.kcal,
      protein_g: t.protein_g + e.protein_g,
      carbs_g: t.carbs_g + e.carbs_g,
      fat_g: t.fat_g + e.fat_g,
      fiber_g: t.fiber_g + e.fiber_g,
    }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
    for (const k of Object.keys(totals)) totals[k] = round(totals[k], 1);
    const byMeal = Object.fromEntries(MEALS.map((m) => {
      const list = entries.filter((e) => e.meal === m);
      return [m, { kcal: round(list.reduce((s, e) => s + e.kcal, 0)), count: list.length }];
    }));
    const photoIds = [...new Set(entries.map((e) => e.photo_id).filter(Boolean))];
    const photos = photoIds.length
      ? db.prepare(`SELECT id, data_url FROM meal_photos WHERE user_id = ? AND id IN (${photoIds.map(() => '?').join(',')})`).all(userId, ...photoIds)
      : [];
    return { date, entries, totals, by_meal: byMeal, photos, targets: targetsFor(userId, date) };
  }

  app.get('/api/entries', (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : todayLocal();
    res.json(dayPayload(req.user.id, date));
  });

  app.post('/api/entries', (req, res) => {
    const b = req.body || {};
    if (!isDate(b.date)) throw bad('Tarih geçersiz.');
    if (!MEALS.includes(b.meal)) throw bad('Öğün seçin.');
    if (!Array.isArray(b.items) || !b.items.length) throw bad('Eklenecek yiyecek yok.');
    if (b.items.length > 40) throw bad('Tek seferde en fazla 40 kalem eklenebilir.');

    const prepared = b.items.map((it, i) => {
      const grams = reqNum(it?.grams, `${i + 1}. kalemin gramı`, 0.1, 5000);
      const food = findFood(req.user.id, it?.food_key);
      let name;
      let per100;
      if (food) {
        name = food.name;
        per100 = food.per100; // veritabanındaki değerler esas alınır
      } else {
        name = str(it?.name, `${i + 1}. kalemin adı`, { min: 1, max: 80 });
        if (!it?.per100) throw bad(`"${name}" için besin değeri yok. Listeden bir besin seçin veya özel besin oluşturun.`);
        per100 = sanitizePer100(it.per100);
      }
      const source = ['manual', 'photo', 'ai_text'].includes(it?.source) ? it.source : 'manual';
      const label = typeof it?.portion_label === 'string' ? it.portion_label.slice(0, 40) : null;
      return { food_key: food ? food.key : null, name, grams, label, source, ...scaleNutrients(per100, grams) };
    });

    let photoId = null;
    if (b.photo) {
      const m = IMAGE_DATA_URL_RE.exec(String(b.photo));
      if (!m || b.photo.length > 400_000) throw bad('Fotoğraf önizlemesi geçersiz veya çok büyük.');
    }
    const insert = db.prepare(`
      INSERT INTO entries (user_id, date, meal, food_key, name, grams, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g, source, photo_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    db.transaction(() => {
      if (b.photo) {
        photoId = Number(db.prepare('INSERT INTO meal_photos (user_id, data_url) VALUES (?, ?)').run(req.user.id, b.photo).lastInsertRowid);
      }
      for (const p of prepared) {
        insert.run(req.user.id, b.date, b.meal, p.food_key, p.name, p.grams, p.label, p.kcal, p.protein_g, p.carbs_g, p.fat_g, p.fiber_g, p.source, photoId);
      }
    })();
    res.status(201).json(dayPayload(req.user.id, b.date));
  });

  app.patch('/api/entries/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
    if (!row) throw new HttpError(404, 'Kayıt bulunamadı.');
    const b = req.body || {};
    const grams = b.grams !== undefined ? reqNum(b.grams, 'Gram', 0.1, 5000) : row.grams;
    const meal = b.meal !== undefined ? (MEALS.includes(b.meal) ? b.meal : null) : row.meal;
    if (!meal) throw bad('Öğün geçersiz.');
    const date = b.date !== undefined ? (isDate(b.date) ? b.date : null) : row.date;
    if (!date) throw bad('Tarih geçersiz.');
    const factor = grams / row.grams;
    const label = grams !== row.grams ? `${round(grams)} g` : row.portion_label;
    db.prepare(`UPDATE entries SET grams = ?, meal = ?, date = ?, portion_label = ?, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fiber_g = ?
                WHERE id = ? AND user_id = ?`)
      .run(grams, meal, date, label, round(row.kcal * factor, 1), round(row.protein_g * factor, 1), round(row.carbs_g * factor, 1),
        round(row.fat_g * factor, 1), round(row.fiber_g * factor, 1), row.id, req.user.id);
    res.json(dayPayload(req.user.id, date));
  });

  app.delete('/api/entries/:id', (req, res) => {
    const row = db.prepare('SELECT date, photo_id FROM entries WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
    if (!row) throw new HttpError(404, 'Kayıt bulunamadı.');
    db.transaction(() => {
      db.prepare('DELETE FROM entries WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
      if (row.photo_id) {
        const still = db.prepare('SELECT 1 FROM entries WHERE photo_id = ? LIMIT 1').get(row.photo_id);
        if (!still) db.prepare('DELETE FROM meal_photos WHERE id = ? AND user_id = ?').run(row.photo_id, req.user.id);
      }
    })();
    res.json(dayPayload(req.user.id, row.date));
  });

  // ── Vücut ölçümleri ─────────────────────────────────────────────────
  function bodyOut(row, profile) {
    const navy = navyBodyFat({
      gender: profile.gender, heightCm: profile.height_cm, waistCm: row.waist_cm, neckCm: row.neck_cm, hipCm: row.hip_cm,
    });
    const fat = row.body_fat_pct ?? null;
    return {
      ...row,
      bmi: round(bmi(row.weight_kg, profile.height_cm), 1),
      navy_body_fat_pct: round(navy, 1),
      lean_mass_kg: row.weight_kg && fat ? round(row.weight_kg * (1 - fat / 100), 1) : null,
      fat_mass_kg: row.weight_kg && fat ? round((row.weight_kg * fat) / 100, 1) : null,
      waist_to_height: row.waist_cm && profile.height_cm ? round(row.waist_cm / profile.height_cm, 2) : null,
      waist_to_hip: row.waist_cm && row.hip_cm ? round(row.waist_cm / row.hip_cm, 2) : null,
    };
  }

  app.get('/api/body', (req, res) => {
    const profile = getProfile(db, req.user.id);
    const limit = Math.min(Math.max(Number(req.query.limit) || 365, 1), 2000);
    const rows = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? ORDER BY date DESC LIMIT ?').all(req.user.id, limit);
    res.json({ items: rows.map((r) => bodyOut(r, profile)), targets: targetsFor(req.user.id), profile });
  });

  app.post('/api/body', (req, res) => {
    const b = req.body || {};
    if (!isDate(b.date)) throw bad('Tarih geçersiz.');
    if (b.date > addDays(todayLocal(), 1)) throw bad('İleri tarihli ölçüm girilemez.');
    const values = {
      weight_kg: optNum(b.weight_kg, 'Kilo', 20, 400),
      body_fat_pct: optNum(b.body_fat_pct, 'Yağ oranı', 2, 70),
      muscle_mass_kg: optNum(b.muscle_mass_kg, 'Kas kütlesi', 5, 200),
      water_pct: optNum(b.water_pct, 'Su oranı', 20, 80),
      waist_cm: optNum(b.waist_cm, 'Bel', 30, 250),
      hip_cm: optNum(b.hip_cm, 'Kalça', 30, 250),
      neck_cm: optNum(b.neck_cm, 'Boyun', 15, 80),
      chest_cm: optNum(b.chest_cm, 'Göğüs', 40, 250),
      arm_cm: optNum(b.arm_cm, 'Kol', 10, 80),
      thigh_cm: optNum(b.thigh_cm, 'Bacak', 20, 120),
      note: typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 300) : null,
    };
    if (Object.entries(values).every(([k, v]) => k === 'note' || v === null)) throw bad('En az bir ölçüm girin (ör. kilo veya yağ oranı).');
    db.prepare(`
      INSERT INTO body_metrics (user_id, date, weight_kg, body_fat_pct, muscle_mass_kg, water_pct, waist_cm, hip_cm, neck_cm, chest_cm, arm_cm, thigh_cm, note)
      VALUES (@user_id, @date, @weight_kg, @body_fat_pct, @muscle_mass_kg, @water_pct, @waist_cm, @hip_cm, @neck_cm, @chest_cm, @arm_cm, @thigh_cm, @note)
      ON CONFLICT(user_id, date) DO UPDATE SET
        weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct, muscle_mass_kg = excluded.muscle_mass_kg,
        water_pct = excluded.water_pct, waist_cm = excluded.waist_cm, hip_cm = excluded.hip_cm, neck_cm = excluded.neck_cm,
        chest_cm = excluded.chest_cm, arm_cm = excluded.arm_cm, thigh_cm = excluded.thigh_cm, note = excluded.note
    `).run({ user_id: req.user.id, date: b.date, ...values });
    const row = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?').get(req.user.id, b.date);
    res.status(201).json({ item: bodyOut(row, getProfile(db, req.user.id)), targets: targetsFor(req.user.id) });
  });

  app.delete('/api/body/:id', (req, res) => {
    const info = db.prepare('DELETE FROM body_metrics WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    if (!info.changes) throw new HttpError(404, 'Ölçüm bulunamadı.');
    res.json({ ok: true });
  });

  // ── Analiz ──────────────────────────────────────────────────────────
  app.get('/api/analytics', (req, res) => {
    const days = [7, 14, 30, 90, 180, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const end = isDate(req.query.end) ? req.query.end : todayLocal();
    res.json(buildAnalytics(db, req.user.id, { days, end }));
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Bulunamadı.')));

  // ── Statik dosyalar ─────────────────────────────────────────────────
  app.get('/vendor/chart.umd.js', (_req, res) => {
    res.sendFile(path.join(ROOT, 'node_modules/chart.js/dist/chart.umd.min.js'), { maxAge: '7d' });
  });
  app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', maxAge: 0 }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(ROOT, 'public/index.html')));

  // ── Hata yakalayıcı ─────────────────────────────────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Gönderilen veri çok büyük.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Geçersiz JSON.' });
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Sunucu hatası. Lütfen tekrar deneyin.' : err.message });
  });

  return app;
}
