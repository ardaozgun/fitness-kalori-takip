import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hashPassword, verifyPassword, createSession, destroySession, sessionMiddleware, requireAuth, rateLimiter,
} from './auth.js';
import { FOODS, FOOD_BY_KEY } from './foods-data.js';
import { searchFoods } from './fuzzy.js';
import { parseMealText } from './parser.js';
import { computeTargets, navyBodyFat, bmi, round, ageFrom, ACTIVITY_LEVELS } from './nutrition.js';
import { buildAnalytics, latestBody, getProfile, addDays } from './analytics.js';
import { AIError, sanitizePer100 } from './ai.js';
import { registerFitnessSocialRoutes, userCleanupStatements } from './fitness-social.js';
import { registerTrackingRoutes, trackingCleanupStatements } from './tracking.js';
import { registerPeriodRoutes, periodCleanupStatements } from './periods.js';
import { registerCommunityRoutes, communityCleanupStatements } from './community.js';
import { registerTelegramRoutes, telegramCleanupStatements } from './telegram-bot.js';
import { createTelegramClient } from './telegram.js';
import { registerProductRoutes, createOffClient, PRODUCT_KEY_RE, datasetCandidates } from './products.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

/* Eski sürümde yönetim panelinden oluşturulan demo hesaplar (yalnızca temizlemek için) */
export const DEMO_DOMAIN = 'example.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/;
export const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (message) => new HttpError(400, message);

/** Telefon numarasını "+905321234567" biçimine getirir (SMS gönderilmez, yalnızca kaydedilir) */
export function normalizePhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let digits = raw.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(digits)) throw bad('Telefon numarası yalnızca rakamlardan oluşmalı (ör. 0532 123 45 67).');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = `90${digits.slice(1)}`; // 05321234567
  else if (/^5\d{9}$/.test(digits)) digits = `90${digits}`; // 5321234567
  if (digits.length < 10 || digits.length > 15) throw bad('Telefon numarası geçersiz (ör. 0532 123 45 67).');
  if (digits.startsWith('90') && !/^90\d{10}$/.test(digits)) throw bad('Türkiye numarası 10 haneli olmalı (ör. 0532 123 45 67).');
  return `+${digits}`;
}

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

/** Veritabanı zaman damgası → ISO metin (SQLite UTC metni ya da PostgreSQL Date) */
function isoTime(v) {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) return `${v.replace(' ', 'T')}Z`; // SQLite UTC
  return v ?? null;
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
    menu: Boolean(food.menu),
    product: Boolean(food.product),
    brand: food.brand || null,
    barcode: food.barcode || null,
    per100: food.per100,
    portions: food.portions,
  };
}

/**
 * Kayıtlı menüyü çözer: malzemelerin güncel besin değerleri, toplamlar ve menünün
 * kendisini tek bir "besin" gibi kullanmak için (anahtar m{id}, 1 porsiyon = tüm menü) özet.
 */
function resolveMenu(row, customByKey) {
  let stored = [];
  try {
    stored = JSON.parse(row.items_json);
  } catch { /* bozuk kayıt: boş menü */ }
  const items = stored.map((it) => {
    const food = it.food_key ? (FOOD_BY_KEY.get(it.food_key) || customByKey.get(it.food_key)) : null;
    return {
      food_key: food ? food.key : null,
      name: food ? food.name : it.name,
      grams: it.grams,
      portion_label: it.portion_label || null,
      per100: food ? food.per100 : sanitizePer100(it.per100),
      portions: food ? food.portions : [],
    };
  });
  const sum = { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const it of items) {
    sum.grams += it.grams;
    for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber']) sum[k] += ((it.per100[k] || 0) * it.grams) / 100;
  }
  const per = (v) => (sum.grams > 0 ? round((v * 100) / sum.grams, 4) : 0);
  const totals = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, round(v, 1)]));
  return {
    id: row.id,
    name: row.name,
    items,
    totals,
    food: {
      key: `m${row.id}`,
      id: row.id,
      name: row.name,
      category: 'Menülerim',
      menu: true,
      per100: { kcal: per(sum.kcal), protein: per(sum.protein), carbs: per(sum.carbs), fat: per(sum.fat), fiber: per(sum.fiber) },
      portions: [{ unit: 'porsiyon', grams: totals.grams, label: '1 porsiyon' }],
      aliases: [],
    },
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

export const LOCAL_USER_EMAIL = 'yerel@kalori.local';

/**
 * Tüm rotaları verilen Express uygulamasına kurar.
 * @param {{app?: import('express').Express, db: (() => Promise<object>)|Promise<object>|object, ai: ReturnType<typeof import('./ai.js').createAI>, loginRequired?: boolean}} deps
 *   db: veritabanı, ona çözülen Promise ya da onu açan fonksiyon. Fonksiyon verilirse bağlantı
 *   başarısız olduğunda bir sonraki istekte yeniden denenir (sunucusuz ortamda geçici hatalara karşı).
 *   loginRequired: false ise giriş istenmez; tüm istekler tek bir yerel kullanıcıya ait olur.
 */
export function createApp({ app = express(), db: dbSource, ai, loginRequired = true, adminEmails = [], clock = () => Date.now(), authLimit = { windowMs: 15 * 60_000, max: 30 },
  telegram = createTelegramClient(), telegramConfig = {}, off = createOffClient() }) {
  const ADMIN_EMAILS = adminEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  /** Yönetici: ADMIN_EMAILS tanımlıysa o e-postalar, değilse 1 numaralı üye (#001). Girişsiz modda kimse. */
  const isAdminUser = (u) => loginRequired && Boolean(u) && (ADMIN_EMAILS.length ? ADMIN_EMAILS.includes(String(u.email).toLowerCase()) : u.member_no === 1);
  let db = null;
  let pending = null;
  function dbReady() {
    if (db) return Promise.resolve(db);
    if (!pending) {
      pending = Promise.resolve(typeof dbSource === 'function' ? dbSource() : dbSource)
        .then((d) => { db = d; return d; })
        .catch((err) => {
          if (typeof dbSource === 'function') pending = null; // sonraki istekte tekrar dene
          throw err;
        });
    }
    return pending;
  }
  dbReady().catch(() => {}); // erken başlat; hata ilk istekte kullanıcıya iletilir

  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY ?? (process.env.VERCEL ? true : 'loopback'));

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'Content-Security-Policy': CSP,
    });
    next();
  });

  app.use('/api/ai/photo', express.json({ limit: '6mb' }));
  app.use('/api/progress-photos', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Gövdeli tüm API istekleri JSON olmalı (form tabanlı CSRF'e karşı ek önlem)
  app.use('/api', (req, _res, next) => {
    const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && hasBody && !req.is('application/json')) {
      return next(new HttpError(415, 'İstek JSON olmalı.'));
    }
    next();
  });

  // Veritabanı hazır olana kadar bekle (ilk istek / soğuk başlangıç)
  app.use('/api', async (_req, _res, next) => {
    try {
      await dbReady();
      next();
    } catch (err) {
      console.error('Veritabanı açılamadı:', err.message);
      next(new HttpError(503, err.message.startsWith('Veritabanı') ? err.message : 'Veritabanına bağlanılamadı. Lütfen biraz sonra tekrar deneyin.'));
    }
  });
  app.use('/api', sessionMiddleware(() => db));

  class EmailTakenError extends HttpError {
    constructor() {
      super(409, 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı deneyin.');
    }
  }
  /** Kullanıcıyı sıradaki üye numarasıyla (#001, #002…) ekler; aynı anda iki kayıtta numara çakışırsa yeniden dener */
  async function insertUserWithNumber(email, name, passwordHash, phone = null) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        // sayaç ve kullanıcı tek işlemde: e-posta alınmışsa sayaç da geri alınır
        const [, created] = await db.batch([
          ['UPDATE counters SET value = value + 1 WHERE name = ?', 'member_no'],
          ['INSERT INTO users (email, name, password_hash, phone, member_no) VALUES (?, ?, ?, ?, (SELECT value FROM counters WHERE name = ?)) RETURNING id, member_no',
            email, name, passwordHash, phone, 'member_no'],
          ['INSERT INTO profiles (user_id) SELECT id FROM users WHERE email = ?', email],
        ]);
        return created.rows[0];
      } catch (err) {
        if (!/unique|duplicate key/i.test(String(err.message))) throw err;
        if (await db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new EmailTakenError();
      }
    }
    throw new HttpError(503, 'Kayıt şu an tamamlanamadı, lütfen tekrar deneyin.');
  }

  // Giriş kapalıysa (yerel mod) oturumu olmayan her istek tek yerel kullanıcıya bağlanır
  let localUserCache = null;
  async function localUser() {
    if (localUserCache) return { ...localUserCache };
    const find = () => db.get('SELECT id, email, name, member_no FROM users WHERE email = ?', LOCAL_USER_EMAIL);
    let row = await find();
    if (!row) {
      try {
        // rastgele, kimsenin bilmediği bir şifre: bu hesapla giriş formundan oturum açılamaz
        await insertUserWithNumber(LOCAL_USER_EMAIL, 'Kullanıcı', hashPassword(crypto.randomBytes(24).toString('hex')));
      } catch (err) {
        if (!(err instanceof EmailTakenError)) throw err; // aynı anda iki istek oluşturduysa sorun değil
      }
      row = await find();
    }
    localUserCache = row;
    return { ...row };
  }
  if (!loginRequired) {
    app.use('/api', async (req, _res, next) => {
      if (!req.user) req.user = await localUser();
      next();
    });
  }
  app.use('/api', (req, _res, next) => {
    if (req.user) req.user.is_admin = isAdminUser(req.user);
    next();
  });

  const authLimiter = rateLimiter(authLimit);

  // ── Kimlik doğrulama ────────────────────────────────────────────────
  const DUMMY_HASH = hashPassword('zamanlama-esitleme');
  const userByEmail = (email) => db.get('SELECT * FROM users WHERE email = ?', email);

  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const name = str(req.body?.name, 'Ad', { min: 2, max: 60 });
    const phone = normalizePhone(req.body?.phone);
    if (!phone) throw bad('Telefon numaranı gir (ör. 0532 123 45 67).');
    const email = str(req.body?.email, 'E-posta', { min: 1, max: 120 }).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!EMAIL_RE.test(email)) throw bad('Geçerli bir e-posta adresi girin.');
    if (password.length < 6) throw bad('Şifre en az 6 karakter olmalı.');
    if (password.length > 200) throw bad('Şifre çok uzun.');
    if (await userByEmail(email)) throw new EmailTakenError();
    let userId;
    // Giriş kapalıyken (tek kullanıcı modu) girilen veriler, giriş açıldıktan sonra açılan ilk hesaba aktarılır
    const local = await db.get('SELECT id FROM users WHERE email = ?', LOCAL_USER_EMAIL);
    if (local) {
      const [claimed] = await db.batch([
        ['UPDATE users SET email = ?, name = ?, password_hash = ?, phone = ? WHERE id = ? AND email = ?', email, name, hashPassword(password), phone, local.id, LOCAL_USER_EMAIL],
        ['DELETE FROM sessions WHERE user_id = ?', local.id],
      ]);
      if (claimed.changes) {
        localUserCache = null;
        await createSession(db, req, res, local.id, 'register');
        const { member_no: memberNo } = await db.get('SELECT member_no FROM users WHERE id = ?', local.id);
        return res.status(201).json({ user: { id: local.id, email, name, member_no: memberNo }, claimed_local_data: true });
      }
    }
    const created = await insertUserWithNumber(email, name, hashPassword(password), phone);
    userId = created.id;
    await createSession(db, req, res, userId, 'register');
    res.status(201).json({ user: { id: userId, email, name, member_no: created.member_no } });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = email ? await userByEmail(email) : null;
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'E-posta veya şifre hatalı.');
    if (user.banned_at) throw new HttpError(403, `Hesabın site yöneticisi tarafından askıya alındı.${user.ban_reason ? ` Sebep: ${user.ban_reason}` : ''}`);
    await createSession(db, req, res, user.id, 'login');
    res.json({ user: { id: user.id, email: user.email, name: user.name, member_no: user.member_no } });
  });

  app.post('/api/auth/logout', async (req, res) => {
    await destroySession(db, req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user || null, ai_enabled: ai.enabled, login_required: loginRequired, storage_temporary: Boolean(db?.temporary) });
  });

  app.post('/api/auth/password', requireAuth, authLimiter, async (req, res) => {
    const row = await db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(String(req.body?.current || ''), row.password_hash)) throw bad('Mevcut şifre hatalı.');
    const next = String(req.body?.next || '');
    if (next.length < 6) throw bad('Yeni şifre en az 6 karakter olmalı.');
    if (next.length > 200) throw bad('Şifre çok uzun.');
    // diğer cihazlardaki oturumları kapat, bu cihazda yenisini aç
    await db.batch([
      ['UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), req.user.id],
      ['DELETE FROM sessions WHERE user_id = ?', req.user.id],
    ]);
    await createSession(db, req, res, req.user.id, 'password');
    res.json({ ok: true });
  });

  app.delete('/api/auth/account', requireAuth, authLimiter, async (req, res) => {
    const row = await db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(String(req.body?.password || ''), row.password_hash)) throw bad('Şifre hatalı.');
    const id = req.user.id;
    // uzak veritabanında yabancı anahtar zinciri garanti olmadığından açıkça silinir
    await db.batch([
      ...userCleanupStatements(id),
      ...trackingCleanupStatements(id),
      ...periodCleanupStatements(id),
      ...communityCleanupStatements(id),
      ...telegramCleanupStatements(id),
      ['DELETE FROM entries WHERE user_id = ?', id],
      ['DELETE FROM meal_photos WHERE user_id = ?', id],
      ['DELETE FROM custom_foods WHERE user_id = ?', id],
      ['DELETE FROM saved_menus WHERE user_id = ?', id],
      ['DELETE FROM logins WHERE user_id = ?', id],
      ['DELETE FROM activity WHERE user_id = ?', id],
      ['DELETE FROM body_metrics WHERE user_id = ?', id],
      ['DELETE FROM profiles WHERE user_id = ?', id],
      ['DELETE FROM sessions WHERE user_id = ?', id],
      ['DELETE FROM users WHERE id = ?', id],
    ]);
    await destroySession(db, req, res);
    res.json({ ok: true });
  });

  // Verileri sıfırla: hesap, arkadaşlar ve mesajlar kalır; tüm kayıtlar (yemek, kilo, antrenman,
  // program, plan, adım, fotoğraf, menü, dönem) silinir ve hedefler varsayılana döner — "sıfırdan başla".
  app.post('/api/auth/reset', requireAuth, authLimiter, async (req, res) => {
    if (localUser && req.user.email === LOCAL_USER_EMAIL) throw bad('Bu işlem bu hesaba uygulanamaz.');
    const row = await db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(String(req.body?.password || ''), row.password_hash)) throw bad('Şifre hatalı.');
    const id = req.user.id;
    await db.batch([
      ['DELETE FROM entries WHERE user_id = ?', id],
      ['DELETE FROM meal_photos WHERE user_id = ?', id],
      ['DELETE FROM custom_foods WHERE user_id = ?', id],
      ['DELETE FROM saved_menus WHERE user_id = ?', id],
      ['DELETE FROM body_metrics WHERE user_id = ?', id],
      ['DELETE FROM workout_sessions WHERE user_id = ?', id],
      ['DELETE FROM workout_programs WHERE user_id = ?', id],
      ['DELETE FROM workout_schedule WHERE user_id = ?', id],
      ['DELETE FROM steps WHERE user_id = ?', id],
      ['DELETE FROM progress_photos WHERE user_id = ?', id],
      ['DELETE FROM diet_periods WHERE user_id = ?', id],
      ['DELETE FROM activity WHERE user_id = ?', id],
      ['DELETE FROM telegram_prompts WHERE user_id = ?', id],
      ['DELETE FROM telegram_pending WHERE user_id = ?', id],
      // profil hedefleri varsayılana döner (satırı silip boş bir satır eklenir → tablo varsayılanları)
      ['DELETE FROM profiles WHERE user_id = ?', id],
      ['INSERT INTO profiles (user_id) VALUES (?)', id],
    ]);
    res.json({ ok: true });
  });

  // Bundan sonraki tüm /api uçları giriş gerektirir
  // (Telegram webhook'u ve gece görevi oturumla değil, gizli anahtarla doğrulanır)
  const PUBLIC_API = new Set(['/telegram/webhook', '/telegram/cron']);
  app.use('/api', (req, res, next) => (req.path.startsWith('/auth/') || PUBLIC_API.has(req.path) ? next() : requireAuth(req, res, next)));
  const requireAdmin = (req, _res, next) => next(req.user?.is_admin ? undefined : new HttpError(403, 'Bu sayfa yalnızca site yöneticisine açık.'));

  // ── Uygulamada geçirilen süre ───────────────────────────────────────
  // Sayfa açık ve görünürken tarayıcı dakikada bir sinyal gönderir; her sinyal 1 dakika sayılır.
  // Aynı anda birden çok sekme açıksa 55 saniyeden sık gelen sinyaller sayılmaz.
  app.post('/api/activity/ping', async (req, res) => {
    const date = isDate(req.body?.date) ? req.body.date : todayLocal();
    const now = clock();
    const statements = [[`
      INSERT INTO activity (user_id, date, seconds, last_ping) VALUES (?, ?, 60, ?)
      ON CONFLICT (user_id, date) DO UPDATE SET
        seconds = activity.seconds + CASE WHEN ? - activity.last_ping >= 55000 THEN 60 ELSE 0 END,
        last_ping = CASE WHEN ? - activity.last_ping >= 55000 THEN ? ELSE activity.last_ping END`,
    req.user.id, date, now, now, now, now]];
    if (req.sessionTokenHash) statements.push(['UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?', now, req.sessionTokenHash]);
    await db.batch(statements);
    res.json({ ok: true, ...(await social.socialSummary(req.user.id)) });
  });

  // ── Profil & hedefler ───────────────────────────────────────────────
  async function targetsFor(userId, upTo) {
    const [profile, latest] = await Promise.all([getProfile(db, userId), latestBody(db, userId, upTo)]);
    return computeTargets(profile, latest);
  }

  const phoneOf = async (userId) => (await db.get('SELECT phone FROM users WHERE id = ?', userId))?.phone ?? null;

  app.get('/api/profile', async (req, res) => {
    const [profile, targets, phone] = await Promise.all([getProfile(db, req.user.id), targetsFor(req.user.id), phoneOf(req.user.id)]);
    res.json({
      user: { ...req.user, phone },
      profile,
      targets,
      activity_levels: Object.entries(ACTIVITY_LEVELS).map(([key, v]) => ({ key, ...v })),
    });
  });

  app.put('/api/profile', async (req, res) => {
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
      await db.run('UPDATE users SET name = ? WHERE id = ?', name, req.user.id);
      req.user.name = name;
      localUserCache = null;
    }
    if (b.phone !== undefined) {
      await db.run('UPDATE users SET phone = ? WHERE id = ?', normalizePhone(b.phone), req.user.id);
    }
    await db.run(`
      INSERT INTO profiles (user_id, gender, birth_date, height_cm, activity_level, goal, target_weight_kg, weekly_rate_kg, calorie_goal, protein_pct, carbs_pct, fat_pct, updated_at)
      VALUES (@user_id, @gender, @birth_date, @height_cm, @activity_level, @goal, @target_weight_kg, @weekly_rate_kg, @calorie_goal, @protein_pct, @carbs_pct, @fat_pct, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET gender=@gender, birth_date=@birth_date, height_cm=@height_cm, activity_level=@activity_level,
        goal=@goal, target_weight_kg=@target_weight_kg, weekly_rate_kg=@weekly_rate_kg, calorie_goal=@calorie_goal,
        protein_pct=@protein_pct, carbs_pct=@carbs_pct, fat_pct=@fat_pct, updated_at=CURRENT_TIMESTAMP
    `, { user_id: req.user.id, ...values });
    const [profile, targets] = await Promise.all([getProfile(db, req.user.id), targetsFor(req.user.id)]);
    res.json({ user: { ...req.user, phone: await phoneOf(req.user.id) }, profile, targets });
  });

  // ── Besinler ────────────────────────────────────────────────────────
  // barkodlu (markalı) ürünler: herkesin ortak listesi + Open Food Facts
  const products = registerProductRoutes(app, { getDb: () => db, HttpError, bad, str, off, clock, requireAdmin, rateLimiter, isoTime });

  /** Menülerdeki barkodlu ürün anahtarları */
  const productKeysIn = (menuRows) => menuRows.flatMap((r) => {
    try {
      return JSON.parse(r.items_json).map((it) => it.food_key).filter((k) => PRODUCT_KEY_RE.test(String(k || '')));
    } catch {
      return [];
    }
  });
  /** Kullanıcının özel besinleri ve kayıtlı menüleri */
  async function loadUserFoods(userId) {
    const [customRows, menuRows] = await Promise.all([
      db.all('SELECT * FROM custom_foods WHERE user_id = ? ORDER BY name', userId),
      db.all('SELECT * FROM saved_menus WHERE user_id = ? ORDER BY name', userId),
    ]);
    const custom = customRows.map(customToFood);
    const customByKey = new Map(custom.map((f) => [f.key, f]));
    const lookupMap = new Map([...customByKey, ...(await products.productsByKeys(productKeysIn(menuRows)))]);
    return { custom, customByKey, menus: menuRows.map((r) => resolveMenu(r, lookupMap)) };
  }
  /**
   * Arama/ayrıştırma için besin listesi: menüler, özel besinler, temel liste, üyelerin okuttuğu ürünler
   * ve (metin verilirse) gömülü Türkiye ürün listesinden metindeki kelimelere uyanlar.
   */
  async function foodsFor(userId, text = '') {
    const [{ custom, menus }, branded] = await Promise.all([loadUserFoods(userId), products.allProducts()]);
    return [...menus.map((m) => m.food), ...custom, ...FOODS, ...branded, ...(text ? datasetCandidates(text) : [])];
  }
  async function findMenu(userId, id) {
    const row = await db.get('SELECT * FROM saved_menus WHERE id = ? AND user_id = ?', Number(id), userId);
    if (!row) return null;
    const { customByKey } = await loadUserFoods(userId);
    const lookupMap = new Map([...customByKey, ...(await products.productsByKeys(productKeysIn([row])))]);
    return resolveMenu(row, lookupMap);
  }
  async function findFood(userId, key) {
    if (!key || typeof key !== 'string') return null;
    if (PRODUCT_KEY_RE.test(key)) return products.findProduct(key);
    if (/^c\d+$/.test(key)) {
      const row = await db.get('SELECT * FROM custom_foods WHERE id = ? AND user_id = ?', Number(key.slice(1)), userId);
      return row ? customToFood(row) : null;
    }
    if (/^m\d+$/.test(key)) return (await findMenu(userId, key.slice(1)))?.food ?? null;
    return FOOD_BY_KEY.get(key) || null;
  }

  app.get('/api/foods/search', async (req, res) => {
    const q = String(req.query.q || '').slice(0, 100);
    const results = searchFoods(q, await foodsFor(req.user.id, q), { limit: 10 });
    res.json({
      query: q,
      results: results.map((r) => ({ ...foodSummary(r.food), score: r.score, matched: r.matched })),
    });
  });

  app.get('/api/foods/item/:key', async (req, res) => {
    const food = await findFood(req.user.id, String(req.params.key));
    if (!food) throw new HttpError(404, 'Besin bulunamadı.');
    res.json({ food: foodSummary(food) });
  });

  app.get('/api/foods/recent', async (req, res) => {
    const rows = await db.all(`
      SELECT MAX(food_key) food_key, name, COUNT(*) n, MAX(date) last_date, AVG(grams) avg_grams
      FROM entries WHERE user_id = ? AND date >= ? AND grams > 0
      GROUP BY name ORDER BY n DESC, last_date DESC LIMIT 12`, req.user.id, addDays(todayLocal(), -60));
    const foods = (await Promise.all(rows.map(async (r) => {
      const food = await findFood(req.user.id, r.food_key);
      return food ? { ...foodSummary(food), times: r.n, typical_grams: round(r.avg_grams) } : null;
    }))).filter(Boolean);
    res.json({ foods });
  });

  app.post('/api/foods/parse', async (req, res) => {
    const text = str(req.body?.text, 'Metin', { min: 1, max: 1500 });
    const foods = await foodsFor(req.user.id, text);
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

  app.get('/api/foods/custom', async (req, res) => {
    const rows = await db.all('SELECT * FROM custom_foods WHERE user_id = ? ORDER BY name', req.user.id);
    res.json({ foods: rows.map(customToFood) });
  });

  app.post('/api/foods/custom', async (req, res) => {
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
    const duplicate = new HttpError(409, 'Bu adla bir özel besinin zaten var.');
    if (await db.get('SELECT 1 FROM custom_foods WHERE user_id = ? AND name = ?', req.user.id, name)) throw duplicate;
    try {
      const { rows } = await db.run(`
        INSERT INTO custom_foods (user_id, name, kcal, protein_g, carbs_g, fat_g, fiber_g, portion_g, portion_label)
        VALUES (@user_id, @name, @kcal, @protein_g, @carbs_g, @fat_g, @fiber_g, @portion_g, @portion_label) RETURNING id`, row);
      res.status(201).json({ food: customToFood({ id: rows[0].id, ...row }) });
    } catch (err) {
      if (/UNIQUE/i.test(String(err.message))) throw duplicate;
      throw err;
    }
  });

  app.delete('/api/foods/custom/:id', async (req, res) => {
    const info = await db.run('DELETE FROM custom_foods WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!info.changes) throw new HttpError(404, 'Besin bulunamadı.');
    res.json({ ok: true });
  });

  // ── Kayıtlı menüler (ör. "Yulaflı kahvaltı" = 50 g yulaf + 200 ml süt + 1 muz) ──
  async function menuFromBody(userId, b, currentId = null) {
    const name = str(b?.name, 'Menü adı', { min: 1, max: 60 });
    if (!Array.isArray(b?.items) || !b.items.length) throw bad('Menüye en az bir malzeme ekle.');
    if (b.items.length > 40) throw bad('Bir menüde en fazla 40 malzeme olabilir.');
    const items = await Promise.all(b.items.map(async (it, i) => {
      const grams = reqNum(it?.grams, `${i + 1}. malzemenin gramı`, 0.1, 5000);
      const label = typeof it?.portion_label === 'string' ? it.portion_label.slice(0, 40) : null;
      if (typeof it?.food_key === 'string' && /^m\d+$/.test(it.food_key)) {
        throw bad('Menünün içine başka bir menü eklenemez; önce "Malzemelere ayır" ile malzemelerine ayır.');
      }
      const food = await findFood(userId, it?.food_key);
      if (food) return { food_key: food.key, name: food.name, grams, portion_label: label, per100: food.per100 };
      if (!it?.per100) throw bad(`${i + 1}. malzeme bulunamadı. Listeden tekrar seç.`);
      return { food_key: null, name: str(it?.name, `${i + 1}. malzemenin adı`, { min: 1, max: 80 }), grams, portion_label: label, per100: sanitizePer100(it.per100) };
    }));
    const dup = await db.get('SELECT id FROM saved_menus WHERE user_id = ? AND name = ? AND id <> ?', userId, name, currentId ?? -1);
    if (dup) throw new HttpError(409, `"${name}" adında bir menün zaten var. Farklı bir ad seç.`);
    return { name, itemsJson: JSON.stringify(items) };
  }

  app.get('/api/menus', async (req, res) => {
    const { menus } = await loadUserFoods(req.user.id);
    res.json({ menus });
  });

  app.get('/api/menus/:id', async (req, res) => {
    const menu = await findMenu(req.user.id, req.params.id);
    if (!menu) throw new HttpError(404, 'Menü bulunamadı.');
    res.json({ menu });
  });

  app.post('/api/menus', async (req, res) => {
    const { name, itemsJson } = await menuFromBody(req.user.id, req.body);
    const { rows } = await db.run('INSERT INTO saved_menus (user_id, name, items_json) VALUES (?, ?, ?) RETURNING id', req.user.id, name, itemsJson);
    res.status(201).json({ menu: await findMenu(req.user.id, rows[0].id) });
  });

  app.put('/api/menus/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!(await db.get('SELECT 1 FROM saved_menus WHERE id = ? AND user_id = ?', id, req.user.id))) throw new HttpError(404, 'Menü bulunamadı.');
    const { name, itemsJson } = await menuFromBody(req.user.id, req.body, id);
    await db.run('UPDATE saved_menus SET name = ?, items_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?', name, itemsJson, id, req.user.id);
    res.json({ menu: await findMenu(req.user.id, id) });
  });

  app.delete('/api/menus/:id', async (req, res) => {
    const info = await db.run('DELETE FROM saved_menus WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!info.changes) throw new HttpError(404, 'Menü bulunamadı.');
    res.json({ ok: true });
  });

  // ── Yapay zeka: fotoğraf analizi ────────────────────────────────────
  app.get('/api/ai/status', (_req, res) => res.json({ enabled: ai.enabled, model: ai.enabled ? ai.model : null }));

  app.post('/api/ai/photo', async (req, res) => {
    if (!ai.enabled) throw new HttpError(503, 'Fotoğraftan kalori hesaplama yakında geliyor. Şimdilik yiyeceklerini yazarak ekleyebilirsin.');
    const match = IMAGE_DATA_URL_RE.exec(String(req.body?.image || ''));
    if (!match) throw bad('Geçerli bir fotoğraf gönderin (JPEG, PNG veya WebP).');
    const [, mediaType, data] = match;
    if (data.length > 4_000_000) throw bad('Fotoğraf çok büyük. Lütfen daha küçük bir fotoğraf deneyin.');
    const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 300) : '';
    try {
      const result = await ai.analyzePhoto({ data, mediaType, note, matchFoods: await foodsFor(req.user.id) });
      res.json(result);
    } catch (err) {
      if (err instanceof AIError) throw new HttpError(err.status, err.message);
      throw err;
    }
  });

  // ── Günlük kayıtlar ─────────────────────────────────────────────────
  async function dayPayload(userId, date) {
    const [rows, targets] = await Promise.all([
      db.all('SELECT * FROM entries WHERE user_id = ? AND date = ? ORDER BY id', userId, date),
      targetsFor(userId, date),
    ]);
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
      ? await db.all(`SELECT id, data_url FROM meal_photos WHERE user_id = ? AND id IN (${photoIds.map(() => '?').join(',')})`, userId, ...photoIds)
      : [];
    return { date, entries, totals, by_meal: byMeal, photos, targets };
  }

  // Gün şeridi için: son N günün toplam kalorisi
  async function daysSummary(userId, query) {
    const end = isDate(query.end) ? query.end : todayLocal();
    const days = Math.min(Math.max(Number(query.days) || 14, 1), 62);
    const start = addDays(end, -(days - 1));
    const [rows, targets] = await Promise.all([
      db.all('SELECT date, SUM(kcal) kcal, COUNT(*) n FROM entries WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY date', userId, start, end),
      targetsFor(userId, end),
    ]);
    const byDate = new Map(rows.map((r) => [r.date, r]));
    return {
      calorie_goal: targets.calorie_goal,
      days: Array.from({ length: days }, (_, i) => {
        const date = addDays(start, i);
        const r = byDate.get(date);
        return { date, kcal: round(r?.kcal || 0), count: r?.n || 0 };
      }),
    };
  }

  app.get('/api/entries/days', async (req, res) => {
    res.json(await daysSummary(req.user.id, req.query));
  });

  app.get('/api/entries', async (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : todayLocal();
    res.json(await dayPayload(req.user.id, date));
  });

  /** Eklenecek kalemleri doğrular ve besin değerlerini sunucuda hesaplar (uygulama ve Telegram botu ortak) */
  function prepareEntryItems(userId, items) {
    return Promise.all(items.map(async (it, i) => {
      const grams = reqNum(it?.grams, `${i + 1}. kalemin gramı`, 0.1, 5000);
      const food = await findFood(userId, it?.food_key);
      let name;
      let per100;
      if (food) {
        name = food.name;
        per100 = food.per100; // veritabanındaki değerler esas alınır
      } else {
        // silinmiş özel besin/menü: istemci değerleri gönderdiyse onlarla kaydet
        if (it?.food_key && !it?.per100) throw bad(`${i + 1}. kalem bulunamadı. Listeden tekrar seçin.`);
        name = str(it?.name, `${i + 1}. kalemin adı`, { min: 1, max: 80 });
        if (!it?.per100) throw bad(`"${name}" için besin değeri yok. Listeden bir besin seçin veya özel besin oluşturun.`);
        per100 = sanitizePer100(it.per100);
      }
      const source = ['manual', 'photo', 'ai_text'].includes(it?.source) ? it.source : 'manual';
      const label = typeof it?.portion_label === 'string' ? it.portion_label.slice(0, 40) : null;
      return { food_key: food ? food.key : null, name, grams, label, source, ...scaleNutrients(per100, grams) };
    }));
  }
  /** Hazırlanan kalemleri bir güne/öğüne yazar (fotoğrafsız) */
  async function insertEntries(userId, date, meal, prepared) {
    await db.batch(prepared.map((p) => [`
      INSERT INTO entries (user_id, date, meal, food_key, name, grams, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g, source, photo_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    userId, date, meal, p.food_key, p.name, p.grams, p.label, p.kcal, p.protein_g, p.carbs_g, p.fat_g, p.fiber_g, p.source]));
  }

  app.post('/api/entries', async (req, res) => {
    const b = req.body || {};
    if (!isDate(b.date)) throw bad('Tarih geçersiz.');
    if (!MEALS.includes(b.meal)) throw bad('Öğün seçin.');
    if (!Array.isArray(b.items) || !b.items.length) throw bad('Eklenecek yiyecek yok.');
    if (b.items.length > 40) throw bad('Tek seferde en fazla 40 kalem eklenebilir.');

    const prepared = await prepareEntryItems(req.user.id, b.items);

    const hasPhoto = Boolean(b.photo);
    if (hasPhoto && (String(b.photo).length > 400_000 || !IMAGE_DATA_URL_RE.test(String(b.photo)))) {
      throw bad('Fotoğraf önizlemesi geçersiz veya çok büyük.');
    }
    // tek işlemde: önce fotoğraf, sonra ona bağlı kalemler
    const statements = [];
    if (hasPhoto) statements.push(['INSERT INTO meal_photos (user_id, data_url) VALUES (?, ?)', req.user.id, b.photo]);
    for (const p of prepared) {
      statements.push([`
        INSERT INTO entries (user_id, date, meal, food_key, name, grams, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g, source, photo_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${hasPhoto ? '(SELECT MAX(id) FROM meal_photos WHERE user_id = ?)' : 'NULL'})`,
      req.user.id, b.date, b.meal, p.food_key, p.name, p.grams, p.label, p.kcal, p.protein_g, p.carbs_g, p.fat_g, p.fiber_g, p.source,
      ...(hasPhoto ? [req.user.id] : [])]);
    }
    await db.batch(statements);
    res.status(201).json(await dayPayload(req.user.id, b.date));
  });

  app.patch('/api/entries/:id', async (req, res) => {
    const row = await db.get('SELECT * FROM entries WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!row) throw new HttpError(404, 'Kayıt bulunamadı.');
    const b = req.body || {};
    const grams = b.grams !== undefined ? reqNum(b.grams, 'Gram', 0.1, 5000) : row.grams;
    const meal = b.meal !== undefined ? (MEALS.includes(b.meal) ? b.meal : null) : row.meal;
    if (!meal) throw bad('Öğün geçersiz.');
    const date = b.date !== undefined ? (isDate(b.date) ? b.date : null) : row.date;
    if (!date) throw bad('Tarih geçersiz.');
    const factor = grams / row.grams;
    const label = grams !== row.grams ? `${round(grams)} g` : row.portion_label;
    await db.run(`UPDATE entries SET grams = ?, meal = ?, date = ?, portion_label = ?, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fiber_g = ?
                  WHERE id = ? AND user_id = ?`,
    grams, meal, date, label, round(row.kcal * factor, 1), round(row.protein_g * factor, 1), round(row.carbs_g * factor, 1),
    round(row.fat_g * factor, 1), round(row.fiber_g * factor, 1), row.id, req.user.id);
    res.json(await dayPayload(req.user.id, date));
  });

  app.delete('/api/entries/:id', async (req, res) => {
    const row = await db.get('SELECT id, date, photo_id FROM entries WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!row) throw new HttpError(404, 'Kayıt bulunamadı.');
    const statements = [['DELETE FROM entries WHERE id = ? AND user_id = ?', row.id, req.user.id]];
    if (row.photo_id) {
      // fotoğrafa bağlı başka kalem kalmadıysa fotoğrafı da sil
      statements.push(['DELETE FROM meal_photos WHERE id = ? AND user_id = ? AND NOT EXISTS (SELECT 1 FROM entries WHERE photo_id = ?)',
        row.photo_id, req.user.id, row.photo_id]);
    }
    await db.batch(statements);
    res.json(await dayPayload(req.user.id, row.date));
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

  app.get('/api/body', async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 365, 1), 2000);
    const [profile, rows, targets] = await Promise.all([
      getProfile(db, req.user.id),
      db.all('SELECT * FROM body_metrics WHERE user_id = ? ORDER BY date DESC LIMIT ?', req.user.id, limit),
      targetsFor(req.user.id),
    ]);
    res.json({ items: rows.map((r) => bodyOut(r, profile)), targets, profile });
  });

  app.post('/api/body', async (req, res) => {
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
    await db.run(`
      INSERT INTO body_metrics (user_id, date, weight_kg, body_fat_pct, muscle_mass_kg, water_pct, waist_cm, hip_cm, neck_cm, chest_cm, arm_cm, thigh_cm, note)
      VALUES (@user_id, @date, @weight_kg, @body_fat_pct, @muscle_mass_kg, @water_pct, @waist_cm, @hip_cm, @neck_cm, @chest_cm, @arm_cm, @thigh_cm, @note)
      ON CONFLICT(user_id, date) DO UPDATE SET
        weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct, muscle_mass_kg = excluded.muscle_mass_kg,
        water_pct = excluded.water_pct, waist_cm = excluded.waist_cm, hip_cm = excluded.hip_cm, neck_cm = excluded.neck_cm,
        chest_cm = excluded.chest_cm, arm_cm = excluded.arm_cm, thigh_cm = excluded.thigh_cm, note = excluded.note
    `, { user_id: req.user.id, date: b.date, ...values });
    const [row, profile, targets] = await Promise.all([
      db.get('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?', req.user.id, b.date),
      getProfile(db, req.user.id),
      targetsFor(req.user.id),
    ]);
    res.status(201).json({ item: bodyOut(row, profile), targets });
  });

  app.delete('/api/body/:id', async (req, res) => {
    const info = await db.run('DELETE FROM body_metrics WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
    if (!info.changes) throw new HttpError(404, 'Ölçüm bulunamadı.');
    res.json({ ok: true });
  });

  // ── Analiz ──────────────────────────────────────────────────────────
  app.get('/api/analytics', async (req, res) => {
    const days = [7, 14, 30, 90, 180, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const end = isDate(req.query.end) ? req.query.end : todayLocal();
    res.json(await buildAnalytics(db, req.user.id, { days, end }));
  });

  // ── Antrenman, arkadaşlar ve sohbet ────────────────────────────────
  const social = registerFitnessSocialRoutes(app, {
    getDb: () => db, HttpError, bad, str, optNum, isDate, todayLocal, dayPayload, daysSummary, isoTime, LOCAL_USER_EMAIL,
  });
  const tracking = registerTrackingRoutes(app, { getDb: () => db, HttpError, bad, str, optNum, isDate, todayLocal, isoTime });
  const periods = registerPeriodRoutes(app, { getDb: () => db, HttpError, bad, optNum, isDate, todayLocal, isoTime });

  // ── Yönetim (yalnızca site yöneticisi; salt okunur) ────────────────

  // ── Telegram botu, tüm üyeler, duyurular, ban ─────────────────────
  const tg = registerTelegramRoutes(app, {
    getDb: () => db, HttpError, bad, clock, telegram, requireAdmin, scheduleFor: social.scheduleFor, ...telegramConfig,
    // bot da uygulamayla aynı kayıt fonksiyonlarını kullanır
    foodsFor, parseMealText, prepareEntryItems, insertEntries, loadUserFoods, dayPayload,
    logProgramDay: social.logProgramDay, listPeriods: periods.listFor, startPeriod: periods.startPeriod,
    addProgressPhoto: tracking.addPhoto,
    lookupBarcode: products.lookup, linkBarcode: products.linkBarcode, searchLinkable: products.searchLinkable,
  });
  registerCommunityRoutes(app, {
    getDb: () => db, HttpError, bad, str, isoTime, clock, requireAdmin, isAdminUser, LOCAL_USER_EMAIL, broadcastTelegram: tg.broadcast, sendTelegramTo: tg.sendTo,
  });
  async function adminTarget(req) {
    const u = await db.get(`SELECT id, member_no, name, email, phone, created_at, banned_at, ban_reason, telegram_chat_id, telegram_username,
      chat_muted, friend_requests_blocked, hidden_from_directory, admin_note FROM users WHERE id = ?`, Number(req.params.id));
    if (!u) throw new HttpError(404, 'Üye bulunamadı.');
    const { telegram_chat_id: chat, ...rest } = u;
    return {
      ...rest,
      chat_muted: Boolean(Number(u.chat_muted)),
      friend_requests_blocked: Boolean(Number(u.friend_requests_blocked)),
      hidden_from_directory: Boolean(Number(u.hidden_from_directory)),
      telegram_linked: Boolean(chat), created_at: isoTime(u.created_at), is_admin: isAdminUser(u), local: u.email === LOCAL_USER_EMAIL,
    };
  }

  app.get('/api/admin/users', requireAdmin, async (req, res) => {
    const today = isDate(req.query.today) ? req.query.today : todayLocal();
    const [users, totals, active] = await Promise.all([
      db.all(`
        SELECT u.id, u.member_no, u.name, u.email, u.phone, u.created_at, u.banned_at, u.ban_reason,
          u.chat_muted, u.friend_requests_blocked, u.hidden_from_directory,
          CASE WHEN u.telegram_chat_id IS NULL THEN 0 ELSE 1 END AS telegram_linked,
          p.gender, p.birth_date, p.height_cm, p.goal, p.target_weight_kg,
          (SELECT SUM(a.seconds) FROM activity a WHERE a.user_id = u.id) AS active_seconds,
          (SELECT MAX(a.last_ping) FROM activity a WHERE a.user_id = u.id) AS last_ping,
          (SELECT l.device FROM logins l WHERE l.user_id = u.id ORDER BY l.id DESC LIMIT 1) AS last_device,
          (SELECT COUNT(*) FROM logins l WHERE l.user_id = u.id) AS login_count,
          (SELECT COUNT(*) FROM entries e WHERE e.user_id = u.id) AS entry_count,
          (SELECT COUNT(DISTINCT e.date) FROM entries e WHERE e.user_id = u.id) AS logged_days,
          (SELECT MAX(e.date) FROM entries e WHERE e.user_id = u.id) AS last_entry_date,
          (SELECT b.weight_kg FROM body_metrics b WHERE b.user_id = u.id AND b.weight_kg IS NOT NULL ORDER BY b.date DESC LIMIT 1) AS last_weight_kg,
          (SELECT COUNT(*) FROM saved_menus m WHERE m.user_id = u.id) AS menu_count,
          (SELECT COUNT(*) FROM workout_sessions w WHERE w.user_id = u.id) AS workout_count,
          (SELECT MAX(w.date) FROM workout_sessions w WHERE w.user_id = u.id) AS last_workout_date,
          (SELECT COUNT(*) FROM workout_programs w WHERE w.user_id = u.id) AS program_count,
          (SELECT COUNT(*) FROM friendships f WHERE f.status = 'accepted' AND (f.requester_id = u.id OR f.addressee_id = u.id)) AS friend_count,
          (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id) AS messages_sent,
          (SELECT s.steps FROM steps s WHERE s.user_id = u.id ORDER BY s.date DESC LIMIT 1) AS last_steps,
          (SELECT COUNT(*) FROM progress_photos f WHERE f.user_id = u.id) AS photo_count
        FROM users u LEFT JOIN profiles p ON p.user_id = u.id
        ORDER BY u.member_no`),
      db.get(`SELECT (SELECT COUNT(*) FROM entries) AS entries, (SELECT COUNT(*) FROM saved_menus) AS menus, (SELECT COUNT(*) FROM body_metrics) AS body,
        (SELECT COUNT(*) FROM workout_sessions) AS workouts, (SELECT COUNT(*) FROM messages) AS messages,
        (SELECT COUNT(*) FROM friendships WHERE status = 'accepted') AS friendships`),
      db.get('SELECT COUNT(DISTINCT user_id) AS n FROM entries WHERE date >= ?', addDays(today, -6)),
    ]);
    const usage = await db.get('SELECT SUM(seconds) AS s, COUNT(DISTINCT user_id) AS n FROM activity WHERE date >= ?', addDays(today, -6));
    res.json({
      totals: {
        users: users.length,
        active_7d: active?.n || 0,
        visitors_7d: usage?.n || 0,
        minutes_7d: Math.round(Number(usage?.s || 0) / 60),
        entries: totals?.entries || 0,
        menus: totals?.menus || 0,
        body: totals?.body || 0,
        workouts: totals?.workouts || 0,
        messages: totals?.messages || 0,
        friendships: totals?.friendships || 0,
      },
      users: users.map(({ last_ping: lastPing, ...u }) => ({
        ...u,
        active_seconds: Number(u.active_seconds || 0),
        last_seen_at: lastPing ? new Date(Number(lastPing)).toISOString() : null,
        created_at: isoTime(u.created_at),
        age: ageFrom(u.birth_date),
        is_admin: isAdminUser(u),
        local: u.email === LOCAL_USER_EMAIL,
        demo: u.email.endsWith(`@${DEMO_DOMAIN}`),
      })),
    });
  });

  app.get('/api/admin/users/:id', requireAdmin, async (req, res) => {
    const user = await adminTarget(req);
    const today = isDate(req.query.today) ? req.query.today : todayLocal();
    const [profile, targets, body, foods, analytics, activityRows, logins, sessions, fitness, trackingData, periodData] = await Promise.all([
      getProfile(db, user.id),
      targetsFor(user.id),
      db.all('SELECT * FROM body_metrics WHERE user_id = ? ORDER BY date DESC LIMIT 365', user.id),
      loadUserFoods(user.id),
      buildAnalytics(db, user.id, { days: 30, end: today }),
      db.all('SELECT date, seconds, last_ping FROM activity WHERE user_id = ? ORDER BY date DESC', user.id),
      db.all('SELECT kind, device, user_agent, created_at FROM logins WHERE user_id = ? ORDER BY id DESC LIMIT 50', user.id),
      db.all('SELECT device, created_at, last_seen_at, expires_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC', user.id, Date.now()),
      social.adminOverview(user.id),
      tracking.adminTracking(user.id, today),
      periods.listFor(user.id, today),
    ]);
    const secondsSince = (from) => activityRows.filter((r) => r.date >= from).reduce((t, r) => t + Number(r.seconds), 0);
    const byDay = new Map(activityRows.map((r) => [r.date, Number(r.seconds)]));
    const lastPing = activityRows.reduce((m, r) => Math.max(m, Number(r.last_ping || 0)), 0);
    const usage = {
      total_seconds: activityRows.reduce((t, r) => t + Number(r.seconds), 0),
      today_seconds: byDay.get(today) || 0,
      week_seconds: secondsSince(addDays(today, -6)),
      month_seconds: secondsSince(addDays(today, -29)),
      active_days: activityRows.length,
      last_seen_at: lastPing ? new Date(lastPing).toISOString() : null,
      daily: Array.from({ length: 14 }, (_, i) => {
        const date = addDays(today, i - 13);
        return { date, seconds: byDay.get(date) || 0 };
      }),
    };
    res.json({
      user,
      profile: { ...profile, updated_at: isoTime(profile.updated_at) },
      targets,
      body: body.map((r) => ({ ...bodyOut(r, profile), created_at: isoTime(r.created_at) })),
      menus: foods.menus,
      custom_foods: foods.custom,
      usage,
      ...fitness,
      ...trackingData,
      periods: periodData,
      logins: logins.map((l) => ({ ...l, created_at: isoTime(l.created_at) })),
      sessions: sessions.map((x) => ({
        device: x.device,
        created_at: isoTime(x.created_at),
        last_seen_at: x.last_seen_at ? new Date(Number(x.last_seen_at)).toISOString() : null,
      })),
      analytics: {
        range: analytics.range,
        averages: analytics.averages,
        logged_days: analytics.logged_days,
        streak: analytics.streak,
        adherence: analytics.adherence,
        macro_split: analytics.macro_split,
        weight: analytics.weight,
        top_foods: analytics.top_foods.slice(0, 5),
        insights: analytics.insights,
      },
    });
  });

  app.get('/api/admin/users/:id/day', requireAdmin, async (req, res) => {
    const user = await adminTarget(req);
    const date = isDate(req.query.date) ? req.query.date : todayLocal();
    res.json(await dayPayload(user.id, date));
  });

  app.get('/api/admin/users/:id/days', requireAdmin, async (req, res) => {
    const user = await adminTarget(req);
    res.json(await daysSummary(user.id, req.query));
  });

  // ── Eski demo hesapları temizleme (yalnızca yönetici) ─────────────
  app.delete('/api/admin/demo-users', requireAdmin, async (req, res) => {
    const demo = await db.all('SELECT id FROM users WHERE email LIKE ?', `%@${DEMO_DOMAIN}`);
    for (const { id } of demo) {
      await db.batch([...userCleanupStatements(id), ...trackingCleanupStatements(id), ...periodCleanupStatements(id), ...communityCleanupStatements(id), ...telegramCleanupStatements(id), ...['entries', 'meal_photos', 'custom_foods', 'saved_menus', 'logins', 'activity', 'body_metrics', 'profiles', 'sessions']
        .map((t) => [`DELETE FROM ${t} WHERE user_id = ?`, id])
        .concat([['DELETE FROM users WHERE id = ?', id]])]);
    }
    res.json({ deleted: demo.length });
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Bulunamadı.')));

  // ── Statik dosyalar (Vercel'de public/ klasörünü CDN sunar; yerelde Express) ──
  app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', maxAge: 0 }));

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
