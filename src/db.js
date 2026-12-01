/**
 * Veritabanı katmanı. Aynı arayüzle (get/all/run/batch) üç seçenek:
 *  - Yerelde: data/kalori.db (SQLite dosyası)
 *  - Supabase / PostgreSQL: DATABASE_URL veya POSTGRES_URL (postgresql://…)
 *  - Turso (libSQL): TURSO_DATABASE_URL + TURSO_AUTH_TOKEN
 * Vercel'in diski kalıcı olmadığı için Vercel'de Supabase veya Turso zorunludur.
 * Sorgular SQLite sözdizimiyle yazılır; PostgreSQL'de ? ve @isim parametreleri $1, $2… biçimine çevrilir.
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
  `CREATE TABLE IF NOT EXISTS saved_menus (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    items_json  TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS counters (
    name   TEXT PRIMARY KEY,
    value  INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS logins (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL DEFAULT 'login',
    device      TEXT,
    user_agent  TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_logins_user ON logins(user_id, id)',
  `CREATE TABLE IF NOT EXISTS activity (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    seconds    INTEGER NOT NULL DEFAULT 0,
    last_ping  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS workout_programs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    description TEXT,
    days_json   TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_programs_user ON workout_programs(user_id)',
  `CREATE TABLE IF NOT EXISTS workout_sessions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date           TEXT NOT NULL,
    program_id     INTEGER,
    program_name   TEXT,
    day_name       TEXT,
    duration_min   INTEGER,
    notes          TEXT,
    exercises_json TEXT NOT NULL,
    volume_kg      REAL NOT NULL DEFAULT 0,
    set_count      INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON workout_sessions(user_id, date)',
  `CREATE TABLE IF NOT EXISTS friendships (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    responded_at  TEXT,
    UNIQUE (requester_id, addressee_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_friend_addressee ON friendships(addressee_id, status)',
  `CREATE TABLE IF NOT EXISTS messages (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body          TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    read_at       TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, recipient_id, id)',
  'CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(recipient_id, read_at)',
  `CREATE TABLE IF NOT EXISTS workout_schedule (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    program_id INTEGER NOT NULL,
    day_index  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, weekday)
  )`,
  `CREATE TABLE IF NOT EXISTS steps (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    steps      INTEGER NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS progress_photos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    pose       TEXT,
    note       TEXT,
    weight_kg  REAL,
    image      TEXT NOT NULL,
    thumb      TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_progress_photos_user ON progress_photos(user_id, date)',
  `CREATE TABLE IF NOT EXISTS diet_periods (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    end_date   TEXT NOT NULL,
    days       INTEGER NOT NULL,
    status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    ended_at   TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_diet_periods_user ON diet_periods(user_id, start_date)',
  `CREATE TABLE IF NOT EXISTS announcements (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id  INTEGER,
    body       TEXT NOT NULL,
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS announcement_reads (
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    announcement_id INTEGER NOT NULL,
    PRIMARY KEY (user_id, announcement_id)
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_links (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_prompts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL,
    date        TEXT NOT NULL,
    message_id  BIGINT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    answered_at TEXT,
    UNIQUE (user_id, kind, date)
  )`,
  `CREATE TABLE IF NOT EXISTS user_notices (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    read_at    TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_pending (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payload    TEXT NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS food_products (
    barcode    TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    brand      TEXT,
    kcal       REAL NOT NULL,
    protein_g  REAL NOT NULL DEFAULT 0,
    carbs_g    REAL NOT NULL DEFAULT 0,
    fat_g      REAL NOT NULL DEFAULT 0,
    fiber_g    REAL NOT NULL DEFAULT 0,
    serving_g  REAL,
    package_g  REAL,
    liquid     INTEGER NOT NULL DEFAULT 0,
    source     TEXT NOT NULL DEFAULT 'off' CHECK (source IN ('off','user','match')),
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
];

const PG_TABLES = ['users', 'sessions', 'profiles', 'meal_photos', 'entries', 'custom_foods', 'body_metrics', 'saved_menus', 'counters', 'logins', 'activity',
  'workout_programs', 'workout_sessions', 'friendships', 'messages', 'workout_schedule', 'steps', 'progress_photos', 'diet_periods',
  'announcements', 'announcement_reads', 'telegram_links', 'telegram_prompts', 'telegram_pending', 'user_notices', 'food_products'];
const PG_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id              INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  BIGINT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS profiles (
  user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  gender           TEXT CHECK (gender IN ('male','female')),
  birth_date       TEXT,
  height_cm        DOUBLE PRECISION,
  activity_level   TEXT NOT NULL DEFAULT 'light',
  goal             TEXT NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose','maintain','gain')),
  target_weight_kg DOUBLE PRECISION,
  weekly_rate_kg   DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  calorie_goal     INTEGER,
  protein_pct      INTEGER NOT NULL DEFAULT 30,
  carbs_pct        INTEGER NOT NULL DEFAULT 40,
  fat_pct          INTEGER NOT NULL DEFAULT 30,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS meal_photos (
  id          INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data_url    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_photos_user ON meal_photos(user_id);
CREATE TABLE IF NOT EXISTS entries (
  id            INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date          TEXT NOT NULL,
  meal          TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner','snack')),
  food_key      TEXT,
  name          TEXT NOT NULL,
  grams         DOUBLE PRECISION NOT NULL,
  portion_label TEXT,
  kcal          DOUBLE PRECISION NOT NULL,
  protein_g     DOUBLE PRECISION NOT NULL DEFAULT 0,
  carbs_g       DOUBLE PRECISION NOT NULL DEFAULT 0,
  fat_g         DOUBLE PRECISION NOT NULL DEFAULT 0,
  fiber_g       DOUBLE PRECISION NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','photo','ai_text')),
  photo_id      INTEGER REFERENCES meal_photos(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, date);
CREATE TABLE IF NOT EXISTS custom_foods (
  id            INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  kcal          DOUBLE PRECISION NOT NULL,
  protein_g     DOUBLE PRECISION NOT NULL DEFAULT 0,
  carbs_g       DOUBLE PRECISION NOT NULL DEFAULT 0,
  fat_g         DOUBLE PRECISION NOT NULL DEFAULT 0,
  fiber_g       DOUBLE PRECISION NOT NULL DEFAULT 0,
  portion_g     DOUBLE PRECISION,
  portion_label TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE TABLE IF NOT EXISTS body_metrics (
  id              INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date            TEXT NOT NULL,
  weight_kg       DOUBLE PRECISION,
  body_fat_pct    DOUBLE PRECISION,
  muscle_mass_kg  DOUBLE PRECISION,
  water_pct       DOUBLE PRECISION,
  waist_cm        DOUBLE PRECISION,
  hip_cm          DOUBLE PRECISION,
  neck_cm         DOUBLE PRECISION,
  chest_cm        DOUBLE PRECISION,
  arm_cm          DOUBLE PRECISION,
  thigh_cm        DOUBLE PRECISION,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS idx_body_user_date ON body_metrics(user_id, date);
CREATE TABLE IF NOT EXISTS saved_menus (
  id          INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  items_json  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE TABLE IF NOT EXISTS counters (
  name   TEXT PRIMARY KEY,
  value  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS logins (
  id          INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'login',
  device      TEXT,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_logins_user ON logins(user_id, id);
CREATE TABLE IF NOT EXISTS activity (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  seconds    INTEGER NOT NULL DEFAULT 0,
  last_ping  BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS workout_programs (
  id          INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  days_json   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_programs_user ON workout_programs(user_id);
CREATE TABLE IF NOT EXISTS workout_sessions (
  id             INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date           TEXT NOT NULL,
  program_id     INTEGER,
  program_name   TEXT,
  day_name       TEXT,
  duration_min   INTEGER,
  notes          TEXT,
  exercises_json TEXT NOT NULL,
  volume_kg      DOUBLE PRECISION NOT NULL DEFAULT 0,
  set_count      INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON workout_sessions(user_id, date);
CREATE TABLE IF NOT EXISTS friendships (
  id            INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  requester_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at  TIMESTAMPTZ,
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS idx_friend_addressee ON friendships(addressee_id, status);
CREATE TABLE IF NOT EXISTS messages (
  id            INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  sender_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, recipient_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(recipient_id, read_at);
CREATE TABLE IF NOT EXISTS workout_schedule (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  program_id INTEGER NOT NULL,
  day_index  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, weekday)
);
CREATE TABLE IF NOT EXISTS steps (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  steps      INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS progress_photos (
  id         INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  pose       TEXT,
  note       TEXT,
  weight_kg  DOUBLE PRECISION,
  image      TEXT NOT NULL,
  thumb      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_progress_photos_user ON progress_photos(user_id, date);
CREATE TABLE IF NOT EXISTS diet_periods (
  id         INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date   TEXT NOT NULL,
  days       INTEGER NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_diet_periods_user ON diet_periods(user_id, start_date);
CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  author_id  INTEGER,
  body       TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS announcement_reads (
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  announcement_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, announcement_id)
);
CREATE TABLE IF NOT EXISTS telegram_links (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS telegram_prompts (
  id          INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  date        TEXT NOT NULL,
  message_id  BIGINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at TIMESTAMPTZ,
  UNIQUE (user_id, kind, date)
);
CREATE TABLE IF NOT EXISTS user_notices (
  id         INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS telegram_pending (
  id         INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payload    TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS food_products (
  barcode    TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  brand      TEXT,
  kcal       DOUBLE PRECISION NOT NULL,
  protein_g  DOUBLE PRECISION NOT NULL DEFAULT 0,
  carbs_g    DOUBLE PRECISION NOT NULL DEFAULT 0,
  fat_g      DOUBLE PRECISION NOT NULL DEFAULT 0,
  fiber_g    DOUBLE PRECISION NOT NULL DEFAULT 0,
  serving_g  DOUBLE PRECISION,
  package_g  DOUBLE PRECISION,
  liquid     INTEGER NOT NULL DEFAULT 0,
  source     TEXT NOT NULL DEFAULT 'off' CHECK (source IN ('off','user','match')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Supabase, public şemadaki tabloları kendi REST API'siyle dışarı açar. RLS açık ve hiç politika yokken
-- bu API üzerinden erişim tamamen kapanır; uygulamanın kendi bağlantısı (tablo sahibi) etkilenmez.
-- Yalnızca kapalı olan tablolarda açılır: ALTER TABLE tabloyu tamamen kilitler, her açılışta çalışırsa
-- aynı anda açılan sunucu örnekleri birbirini kilitleyebilir (deadlock).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[${PG_TABLES.map((t) => `'${t}'`).join(', ')}] LOOP
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE c.relname = t AND n.nspname = current_schema() AND NOT c.relrowsecurity) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;
`;

const POSTGRES_URL_RE = /^postgres(ql)?:\/\//i;

/**
 * Ortam değişkenlerinden veritabanı adresini belirler.
 * @returns {{url: string, authToken?: string, remote: boolean} | {error: string}}
 */
export function databaseConfig(env = process.env, rootDir = process.cwd()) {
  // Supabase/Vercel entegrasyonu POSTGRES_URL, elle eklenen bağlantı genelde DATABASE_URL olur
  const pgUrl = [env.DATABASE_URL, env.POSTGRES_URL, env.SUPABASE_DB_URL].find((u) => u && POSTGRES_URL_RE.test(u.trim()));
  if (pgUrl) return { kind: 'postgres', url: pgUrl.trim(), remote: true };
  const url = env.TURSO_DATABASE_URL || env.LIBSQL_URL;
  if (url) return { kind: 'libsql', url, authToken: env.TURSO_AUTH_TOKEN || env.LIBSQL_AUTH_TOKEN, remote: !url.startsWith('file:') };
  if (env.DATABASE_URL) {
    return { error: 'DATABASE_URL geçersiz: "postgresql://" ile başlayan Supabase bağlantı adresini girin. Ayrıntılar README dosyasında.' };
  }
  if (env.VERCEL) {
    // Bulut veritabanı bağlanana kadar geçici depolama: sunucu yeniden başlayınca veriler silinebilir
    return { kind: 'node-sqlite', path: '/tmp/kalori.db', temporary: true, remote: false };
  }
  const file = env.DB_FILE || path.join(rootDir, 'data', 'kalori.db');
  return { kind: 'libsql', url: file === ':memory:' ? ':memory:' : `file:${file}`, remote: false };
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
  if (cfg.kind === 'postgres') return openPostgres(cfg);
  if (cfg.kind === 'node-sqlite') return openNodeSqlite(cfg);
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

  return migrate({
    kind: 'libsql',
    client,
    async all(sql, ...args) {
      return rowsOf(await client.execute(toStatement(sql, args)));
    },
    async get(sql, ...args) {
      return rowsOf(await client.execute(toStatement(sql, args)))[0];
    },
    async run(sql, ...args) {
      return resultOf(await client.execute(toStatement(sql, args)));
    },
    /** Tek işlemde (atomik) birden çok sorgu: [[sql, ...args], ...] */
    async batch(statements) {
      const results = await client.batch(statements.map(([sql, ...args]) => toStatement(sql, args)), 'write');
      return results.map(resultOf);
    },
    close() {
      client.close();
    },
  });
}

/* ───────────────────────────── PostgreSQL (Supabase) ───────────────────────────── */

/** SQLite tarzı sorguyu PostgreSQL'e çevirir: ? → $1…, @isim → $n */
export function toPostgres(sql, args) {
  if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    const names = [];
    const text = sql.replace(/@([a-z_][a-z0-9_]*)/gi, (_, name) => {
      let i = names.indexOf(name);
      if (i < 0) i = names.push(name) - 1;
      return `$${i + 1}`;
    });
    return { text, values: names.map((n) => normArg(args[0][n])) };
  }
  let i = 0;
  return { text: sql.replace(/\?/g, () => `$${++i}`), values: args.map(normArg) };
}

/** Sık yapılan Supabase bağlantı hatalarını anlaşılır Türkçe mesaja çevirir */
export function explainPgError(err, url) {
  const msg = String(err?.message || '');
  const host = url?.hostname || '';
  if (err?.code === '28P01' || /password authentication failed/i.test(msg)) {
    return 'Veritabanı şifresi yanlış: DATABASE_URL içindeki şifreyi kontrol et (Supabase → Project Settings → Database bölümünden şifreyi sıfırlayabilirsin).';
  }
  if (/tenant or user not found/i.test(msg)) {
    return 'Veritabanı kullanıcı adı hatalı: adresi Supabase\'de Connect → "Transaction pooler" bölümünden olduğu gibi kopyala.';
  }
  if (/^db\.[^.]+\.supabase\.co$/i.test(host) && ['ENOTFOUND', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'ECONNREFUSED'].includes(err?.code)) {
    return 'Veritabanına bağlanılamadı: Supabase\'de "Direct connection" yerine "Transaction pooler" adresini (…pooler.supabase.com:6543) kullan.';
  }
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(err?.code)) {
    return `Veritabanı sunucusu bulunamadı (${host}). DATABASE_URL adresini kontrol et.`;
  }
  return `Veritabanına bağlanılamadı: ${msg.slice(0, 160)}`;
}

function pgResult(res) {
  return { rows: res.rows, changes: res.rowCount ?? 0, lastInsertRowid: res.rows?.[0]?.id ?? null };
}

// 23505/42P07: aynı nesneyi iki örnek birden oluşturdu · 40P01: kilitlenme (deadlock) · 40001: serileştirme hatası
const RETRYABLE_PG = new Set(['23505', '42P07', '40P01', '40001']);

async function openPostgres(cfg) {
  const { default: pg } = await import('pg');
  // COUNT/SUM (int8) ve AVG (numeric) değerleri metin yerine sayı olarak gelsin
  pg.types.setTypeParser(20, (v) => Number(v));
  pg.types.setTypeParser(1700, (v) => Number(v));

  if (/\[?YOUR[-_](DATABASE[-_])?PASSWORD\]?/i.test(cfg.url)) {
    throw new Error('Veritabanı adresinde [YOUR-PASSWORD] / [YOUR-DATABASE-PASSWORD] kısmını Supabase veritabanı şifrenle değiştirmelisin (köşeli parantezler olmadan).');
  }
  let url;
  try {
    url = new URL(cfg.url);
  } catch {
    throw new Error('Veritabanı adresi (DATABASE_URL) okunamadı. Şifrende @ # / ? % gibi özel karakterler varsa Supabase\'de şifreyi yalnızca harf ve rakamdan oluşan bir şifreyle sıfırla.');
  }
  url.searchParams.delete('sslmode'); // SSL aşağıda ayarlanır (Supabase sertifikası için)
  const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const pool = new pg.Pool({
    connectionString: url.toString(),
    ssl: local ? false : { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (err) => console.error('PostgreSQL bağlantı hatası:', err.message));

  try {
    // aynı anda açılan sunucu örnekleri şemayı birlikte oluşturmaya çalışırsa (çakışma/kilitlenme) tekrar dene
    for (let attempt = 1; ; attempt++) {
      try {
        await pool.query(PG_SCHEMA);
        break;
      } catch (err) {
        if (attempt >= 4 || !RETRYABLE_PG.has(err.code)) throw err;
        await new Promise((r) => setTimeout(r, 150 * attempt + Math.random() * 200));
      }
    }
  } catch (err) {
    await pool.end().catch(() => {});
    throw new Error(explainPgError(err, url), { cause: err });
  }

  return migrate({
    kind: 'postgres',
    async all(sql, ...args) {
      const { text, values } = toPostgres(sql, args);
      return (await pool.query(text, values)).rows;
    },
    async get(sql, ...args) {
      const { text, values } = toPostgres(sql, args);
      return (await pool.query(text, values)).rows[0];
    },
    async run(sql, ...args) {
      const { text, values } = toPostgres(sql, args);
      return pgResult(await pool.query(text, values));
    },
    async batch(statements) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = [];
        for (const [sql, ...args] of statements) {
          const { text, values } = toPostgres(sql, args);
          out.push(pgResult(await client.query(text, values)));
        }
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close() {
      return pool.end();
    },
  });
}

/* ───────────────────── Geçici depolama (Node'un dahili SQLite'ı) ───────────────────── */

/** Vercel'de bulut veritabanı yokken /tmp altında çalışır; yerel ikili dosya gerektirmez. */
async function openNodeSqlite(cfg) {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    throw new Error('Veritabanı ayarlanmamış: Vercel projesinde DATABASE_URL (Supabase bağlantı adresi) tanımlayın ve yeniden yayınlayın.');
  }
  if (cfg.path !== ':memory:') fs.mkdirSync(path.dirname(cfg.path), { recursive: true });
  const sqlite = new DatabaseSync(cfg.path);
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const statement of SCHEMA) sqlite.exec(statement);

  const plain = (row) => ({ ...row });
  function params(sql, args) {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      // yalnızca sorguda geçen @isimler bağlanır (fazlası hata verir)
      const used = new Set([...sql.matchAll(/@([a-z_][a-z0-9_]*)/gi)].map((m) => m[1]));
      return [Object.fromEntries([...used].map((k) => [k, normArg(args[0][k])]))];
    }
    return args.map(normArg);
  }
  function exec(sql, args) {
    const stmt = sqlite.prepare(sql);
    if (/\bRETURNING\b/i.test(sql) || /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) {
      const rows = stmt.all(...params(sql, args)).map(plain);
      return { rows, changes: rows.length, lastInsertRowid: rows[0]?.id ?? null };
    }
    const r = stmt.run(...params(sql, args));
    return { rows: [], changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }

  return migrate({
    kind: 'node-sqlite',
    temporary: Boolean(cfg.temporary),
    async all(sql, ...args) {
      return exec(sql, args).rows;
    },
    async get(sql, ...args) {
      return exec(sql, args).rows[0];
    },
    async run(sql, ...args) {
      return exec(sql, args);
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = statements.map(([sql, ...args]) => exec(sql, args));
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    close() {
      sqlite.close();
    },
  });
}

/* ───────────────────────────── Şema güncellemeleri ───────────────────────────── */

/**
 * Var olan veritabanlarını güncel şemaya getirir (her açılışta güvenle çalışır).
 *  - users.member_no: kayıt sırasına göre kalıcı üye numarası (#001, #002…)
 */
async function ensureColumn(db, table, column, type) {
  try {
    if (db.kind === 'postgres') {
      // ALTER TABLE, sütun varken bile tabloyu kilitler; önce katalogdan bak
      const exists = await db.get(
        'SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?',
        table, column,
      );
      if (!exists) await db.run(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`);
    } else {
      const cols = await db.all(`PRAGMA table_info(${table})`);
      if (!cols.some((c) => c.name === column)) await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type === 'BIGINT' ? 'INTEGER' : type}`);
    }
  } catch (err) {
    // aynı anda açılan başka bir sunucu örneği sütunu eklemiş olabilir
    if (!/duplicate column|already exists/i.test(String(err.message))) throw err;
  }
}

export async function migrate(db) {
  await ensureColumn(db, 'users', 'member_no', 'INTEGER');
  await ensureColumn(db, 'users', 'phone', 'TEXT');
  await ensureColumn(db, 'sessions', 'device', 'TEXT');
  await ensureColumn(db, 'sessions', 'user_agent', 'TEXT');
  await ensureColumn(db, 'sessions', 'last_seen_at', 'BIGINT');
  // arkadaşların neyi görebileceği (1 = paylaş)
  await ensureColumn(db, 'profiles', 'share_meals', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'profiles', 'share_workouts', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'profiles', 'share_weight', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'profiles', 'step_goal', 'INTEGER NOT NULL DEFAULT 10000');
  // yönetici banı ve Telegram bağlantısı
  await ensureColumn(db, 'users', 'banned_at', 'TEXT');
  await ensureColumn(db, 'users', 'ban_reason', 'TEXT');
  await ensureColumn(db, 'users', 'telegram_chat_id', 'TEXT');
  await ensureColumn(db, 'users', 'telegram_username', 'TEXT');
  await ensureColumn(db, 'users', 'telegram_linked_at', 'TEXT');
  await ensureColumn(db, 'users', 'telegram_steps_reminder', 'INTEGER NOT NULL DEFAULT 1');
  await ensureColumn(db, 'telegram_prompts', 'expires_at', 'BIGINT');
  await ensureColumn(db, 'telegram_prompts', 'ref', 'TEXT'); // ör. isim sorulan barkod
  // yönetici kısıtlamaları ve notu
  await ensureColumn(db, 'users', 'chat_muted', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'users', 'friend_requests_blocked', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'users', 'hidden_from_directory', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'users', 'admin_note', 'TEXT');
  await db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_no ON users(member_no)');
  // numarası olmayan (eski) üyelere kayıt sırasıyla numara ver
  const missing = await db.all('SELECT id FROM users WHERE member_no IS NULL ORDER BY id');
  if (missing.length) {
    let next = Number((await db.get('SELECT MAX(member_no) AS m FROM users'))?.m || 0);
    for (const { id } of missing) {
      try {
        await db.run('UPDATE users SET member_no = ? WHERE id = ? AND member_no IS NULL', ++next, id);
      } catch {
        break; // başka bir örnek aynı anda numaralandırıyor; bir sonraki açılışta tamamlanır
      }
    }
  }
  // üye numarası sayacı: hiç geri gitmez, silinen üyenin numarası yeniden verilmez
  const max = Number((await db.get('SELECT MAX(member_no) AS m FROM users'))?.m || 0);
  await db.run('INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT (name) DO NOTHING', 'member_no', max);
  await db.run('UPDATE counters SET value = ? WHERE name = ? AND value < ?', max, 'member_no', max);
  return db;
}
