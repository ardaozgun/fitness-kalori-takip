/**
 * Veritabanı katmanı (libSQL / SQLite).
 *  - Yerelde: data/kalori.db dosyası
 *  - Vercel'de: Turso (TURSO_DATABASE_URL + TURSO_AUTH_TOKEN). Vercel'in diski kalıcı olmadığı için zorunludur.
 */
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name            TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at  INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
  `CREATE TABLE IF NOT EXISTS profiles (
    user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    gender           TEXT CHECK (gender IN ('male','female')),
    birth_date       TEXT,
    height_cm        REAL,
    activity_level   TEXT NOT NULL DEFAULT 'light',
    goal             TEXT NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose','maintain','gain')),
    target_weight_kg REAL,
    weekly_rate_kg   REAL NOT NULL DEFAULT 0.5,
    calorie_goal     INTEGER,
    protein_pct      INTEGER NOT NULL DEFAULT 30,
    carbs_pct        INTEGER NOT NULL DEFAULT 40,
    fat_pct          INTEGER NOT NULL DEFAULT 30,
    updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS meal_photos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    data_url    TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_photos_user ON meal_photos(user_id)',
  `CREATE TABLE IF NOT EXISTS entries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date        TEXT NOT NULL,
    meal        TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner','snack')),
    food_key    TEXT,
    name        TEXT NOT NULL,
    grams       REAL NOT NULL,
    portion_label TEXT,
    kcal        REAL NOT NULL,
    protein_g   REAL NOT NULL DEFAULT 0,
    carbs_g     REAL NOT NULL DEFAULT 0,
    fat_g       REAL NOT NULL DEFAULT 0,
    fiber_g     REAL NOT NULL DEFAULT 0,
    source      TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','photo','ai_text')),
    photo_id    INTEGER REFERENCES meal_photos(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, date)',
  `CREATE TABLE IF NOT EXISTS custom_foods (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    kcal        REAL NOT NULL,
    protein_g   REAL NOT NULL DEFAULT 0,
    carbs_g     REAL NOT NULL DEFAULT 0,
    fat_g       REAL NOT NULL DEFAULT 0,
    fiber_g     REAL NOT NULL DEFAULT 0,
    portion_g   REAL,
    portion_label TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS body_metrics (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date            TEXT NOT NULL,
    weight_kg       REAL,
    body_fat_pct    REAL,
    muscle_mass_kg  REAL,
    water_pct       REAL,
    waist_cm        REAL,
    hip_cm          REAL,
    neck_cm         REAL,
    chest_cm        REAL,
    arm_cm          REAL,
    thigh_cm        REAL,
    note            TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, date)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_body_user_date ON body_metrics(user_id, date)',
];

/**
 * Ortam değişkenlerinden veritabanı adresini belirler.
 * @returns {{url: string, authToken?: string, remote: boolean} | {error: string}}
 */
export function databaseConfig(env = process.env, rootDir = process.cwd()) {
  const url = env.TURSO_DATABASE_URL || env.LIBSQL_URL;
  if (url) return { url, authToken: env.TURSO_AUTH_TOKEN || env.LIBSQL_AUTH_TOKEN, remote: !url.startsWith('file:') };
  if (env.VERCEL) {
    return {
      error: 'Veritabanı ayarlanmamış: Vercel projesine Turso veritabanı bağlayın (TURSO_DATABASE_URL ve TURSO_AUTH_TOKEN). Ayrıntılar README dosyasında.',
    };
  }
  const file = env.DB_FILE || path.join(rootDir, 'data', 'kalori.db');
  return { url: file === ':memory:' ? ':memory:' : `file:${file}`, remote: false };
}

// Sorgu argümanlarını libSQL'in kabul ettiği türlere çevirir
function normArg(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

function toStatement(sql, args) {
  // run(sql, {isim: değer}) → adlandırılmış (@isim) parametreler
  if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    return { sql, args: Object.fromEntries(Object.entries(args[0]).map(([k, v]) => [k, normArg(v)])) };
  }
  return { sql, args: args.map(normArg) };
}

function rowsOf(rs) {
  return rs.rows.map((row) => {
    const o = {};
    rs.columns.forEach((c, i) => { o[c] = row[i]; });
    return o;
  });
}

function resultOf(rs) {
  return {
    rows: rowsOf(rs),
    changes: rs.rowsAffected,
    lastInsertRowid: rs.lastInsertRowid === undefined || rs.lastInsertRowid === null ? null : Number(rs.lastInsertRowid),
  };
}

/**
 * Veritabanını açar ve şemayı oluşturur.
 * Dönen nesnenin tüm metodları Promise döndürür.
 */
export async function openDatabase(config) {
  const cfg = typeof config === 'string' ? { url: config === ':memory:' ? ':memory:' : `file:${config}` } : config;
  if (cfg.error) throw new Error(cfg.error);
  let client;
  if (cfg.url === ':memory:' || cfg.url.startsWith('file:')) {
    if (cfg.url.startsWith('file:')) fs.mkdirSync(path.dirname(cfg.url.slice(5)), { recursive: true });
    const { createClient } = await import('@libsql/client');
    client = createClient({ url: cfg.url });
    await client.execute('PRAGMA foreign_keys = ON');
    if (cfg.url !== ':memory:') await client.execute('PRAGMA journal_mode = WAL');
  } else {
    // Vercel/sunucusuz ortamlar için yerel ikili gerektirmeyen HTTP istemcisi
    const { createClient } = await import('@libsql/client/web');
    client = createClient({ url: cfg.url, authToken: cfg.authToken });
  }
  await client.batch(SCHEMA, 'write');

  return {
    client,
    async all(sql, ...args) {
      return rowsOf(await client.execute(toStatement(sql, args)));
    },
    async get(sql, ...args) {
      return rowsOf(await client.execute(toStatement(sql, args)))[0];
    },
    async run(sql, ...args) {
      const { changes, lastInsertRowid } = resultOf(await client.execute(toStatement(sql, args)));
      return { changes, lastInsertRowid };
    },
    /** Tek işlemde (atomik) birden çok sorgu: [[sql, ...args], ...] */
    async batch(statements) {
      const results = await client.batch(statements.map(([sql, ...args]) => toStatement(sql, args)), 'write');
      return results.map(resultOf);
    },
    close() {
      client.close();
    },
  };
}
