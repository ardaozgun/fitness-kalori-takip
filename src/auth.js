import crypto from 'node:crypto';
import { describeDevice } from './device.js';

const SESSION_COOKIE = 'kt_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltB64, hashB64] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT_PARAMS);
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[key] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function cookieOptions(req) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: SESSION_TTL_MS };
}

/**
 * Oturum açar; hangi cihazdan girildiğini oturuma ve giriş geçmişine yazar.
 * @param {'register'|'login'|'password'} kind
 */
export async function createSession(db, req, res, userId, kind = 'login') {
  const token = crypto.randomBytes(32).toString('base64url');
  const ua = String(req.headers['user-agent'] || '').slice(0, 400);
  const hint = req.body?.device_hint && typeof req.body.device_hint === 'object' ? req.body.device_hint : {};
  const device = describeDevice(ua, hint).label;
  const now = Date.now();
  await db.batch([
    ['INSERT INTO sessions (token_hash, user_id, expires_at, device, user_agent, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
      sha256(token), userId, now + SESSION_TTL_MS, device, ua, now],
    ['INSERT INTO logins (user_id, kind, device, user_agent) VALUES (?, ?, ?, ?)', userId, kind, device, ua],
    // süresi dolmuş oturumları ara ara temizle
    ['DELETE FROM sessions WHERE expires_at < ?', now],
  ]);
  res.cookie(SESSION_COOKIE, token, cookieOptions(req));
}

export async function destroySession(db, req, res) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  const { maxAge, ...opts } = cookieOptions(req);
  res.clearCookie(SESSION_COOKIE, opts);
}

/** req.user'ı (varsa) doldurur. getDb: veritabanını döndüren fonksiyon */
export function sessionMiddleware(getDb) {
  return async (req, _res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      const row = await getDb().get(`
        SELECT u.id, u.email, u.name, u.member_no, u.banned_at, s.expires_at
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`, sha256(token));
      // banlanan üyenin oturumu geçersizdir
      if (row && row.expires_at > Date.now() && !row.banned_at) {
        req.user = { id: row.id, email: row.email, name: row.name, member_no: row.member_no };
        req.sessionTokenHash = sha256(token);
      }
    }
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Lütfen giriş yapın.' });
  next();
}

/** Basit bellek içi deneme sınırlayıcı (giriş/kayıt kaba kuvvete karşı). */
export function rateLimiter({ windowMs, max, keyOf = (req) => req.ip, message = 'Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.' }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = keyOf(req);
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
    } else if (++entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }
    next();
  };
}
