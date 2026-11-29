/**
 * Elle adım takibi ve güncel form (ilerleme) fotoğrafları.
 * Form fotoğrafları yalnızca sahibine görünür: arkadaşlara ve yönetim paneline gösterilmez (yalnızca sayısı).
 */
import { addDays } from './analytics.js';

const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const POSES = ['front', 'side', 'back', 'other'];
const MAX_IMAGE_BYTES = 1_600_000;
const MAX_THUMB_BYTES = 120_000;
const MAX_PHOTOS = 300;
const DEFAULT_STEP_GOAL = 10000;

/** Adım başına yaklaşık kalori: 70 kg için ~0,04 kcal, kiloyla orantılı */
export const kcalPerStep = (weightKg) => 0.04 * ((weightKg || 70) / 70);

export function registerTrackingRoutes(app, h) {
  const { getDb, HttpError, bad, str, optNum, isDate, todayLocal, isoTime } = h;
  const db = () => getDb();
  const intParam = (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Bulunamadı.');
    return n;
  };
  const latestWeight = async (userId, upTo) => (await db().get(
    'SELECT weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL AND date <= ? ORDER BY date DESC LIMIT 1', userId, upTo,
  ))?.weight_kg ?? null;
  const stepGoalOf = async (userId) => Number((await db().get('SELECT step_goal FROM profiles WHERE user_id = ?', userId))?.step_goal) || DEFAULT_STEP_GOAL;

  /* ── Adımlar ──────────────────────────────────────────────────── */
  async function stepsSummary(userId, end, days) {
    const start = addDays(end, -(days - 1));
    const [rows, goal, weight] = await Promise.all([
      db().all('SELECT date, steps FROM steps WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date', userId, start, end),
      stepGoalOf(userId),
      latestWeight(userId, end),
    ]);
    const byDate = new Map(rows.map((r) => [r.date, Number(r.steps)]));
    const list = Array.from({ length: days }, (_, i) => {
      const date = addDays(start, i);
      return { date, steps: byDate.get(date) ?? null };
    });
    const last7 = list.slice(-7).filter((d) => d.steps != null);
    const logged = list.filter((d) => d.steps != null);
    const best = logged.reduce((b, d) => (!b || d.steps > b.steps ? d : b), null);
    return {
      goal,
      kcal_per_step: Math.round(kcalPerStep(weight) * 10000) / 10000,
      today: { date: end, steps: byDate.get(end) ?? 0 },
      days: list,
      avg_7: last7.length ? Math.round(last7.reduce((t, d) => t + d.steps, 0) / last7.length) : null,
      total_7: last7.reduce((t, d) => t + d.steps, 0),
      goal_days_7: last7.filter((d) => d.steps >= goal).length,
      avg: logged.length ? Math.round(logged.reduce((t, d) => t + d.steps, 0) / logged.length) : null,
      best,
    };
  }

  app.get('/api/steps', async (req, res) => {
    const end = isDate(req.query.end) ? req.query.end : todayLocal();
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 366);
    res.json(await stepsSummary(req.user.id, end, days));
  });

  app.put('/api/steps', async (req, res) => {
    const date = req.body?.date ?? todayLocal();
    if (!isDate(date)) throw bad('Tarih geçersiz.');
    if (date > addDays(todayLocal(), 1)) throw bad('İleri bir tarihe adım girilemez.');
    const raw = optNum(req.body?.steps, 'Adım sayısı', 0, 150000);
    if (raw === null) throw bad('Adım sayısı gerekli.');
    const steps = Math.round(raw);
    if (steps === 0) {
      await db().run('DELETE FROM steps WHERE user_id = ? AND date = ?', req.user.id, date);
    } else {
      await db().run(`
        INSERT INTO steps (user_id, date, steps, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT (user_id, date) DO UPDATE SET steps = excluded.steps, updated_at = CURRENT_TIMESTAMP`,
      req.user.id, date, steps);
    }
    res.json({ date, steps, ...(await stepsSummary(req.user.id, isDate(req.body?.end) ? req.body.end : todayLocal(), 30)) });
  });

  app.put('/api/steps/goal', async (req, res) => {
    const goal = optNum(req.body?.goal, 'Günlük adım hedefi', 1000, 100000);
    if (goal === null) throw bad('Günlük adım hedefi gerekli.');
    await db().run(`
      INSERT INTO profiles (user_id, step_goal) VALUES (?, ?)
      ON CONFLICT (user_id) DO UPDATE SET step_goal = excluded.step_goal`, req.user.id, Math.round(goal));
    res.json({ goal: Math.round(goal) });
  });

  /* ── Form fotoğrafları ────────────────────────────────────────── */
  function checkImage(value, label, maxBytes) {
    const m = PHOTO_RE.exec(String(value || ''));
    if (!m) throw bad(`${label} geçersiz (JPEG, PNG ya da WebP olmalı).`);
    const bytes = Math.floor((m[2].length * 3) / 4);
    if (bytes > maxBytes) throw bad(`${label} çok büyük.`);
    return value;
  }
  const photoOut = (r, full = false) => ({
    id: r.id,
    date: r.date,
    pose: r.pose,
    note: r.note,
    weight_kg: r.weight_kg ?? null,
    thumb: r.thumb,
    ...(full ? { image: r.image } : {}),
    created_at: isoTime(r.created_at),
  });

  app.get('/api/progress-photos', async (req, res) => {
    const rows = await db().all('SELECT id, date, pose, note, weight_kg, thumb, created_at FROM progress_photos WHERE user_id = ? ORDER BY date DESC, id DESC', req.user.id);
    res.json({ photos: rows.map((r) => photoOut(r)) });
  });

  async function ownPhoto(userId, id, cols = '*') {
    const row = await db().get(`SELECT ${cols} FROM progress_photos WHERE id = ? AND user_id = ?`, intParam(id), userId);
    if (!row) throw new HttpError(404, 'Fotoğraf bulunamadı.');
    return row;
  }
  app.get('/api/progress-photos/:id', async (req, res) => {
    res.json({ photo: photoOut(await ownPhoto(req.user.id, req.params.id), true) });
  });

  const cleanMeta = (b) => {
    const date = b?.date ?? todayLocal();
    if (!isDate(date) || date > addDays(todayLocal(), 1)) throw bad('Tarih geçersiz.');
    const pose = POSES.includes(b?.pose) ? b.pose : 'front';
    return { date, pose, note: str(b?.note ?? '', 'Not', { max: 300 }) || null };
  };

  /** Form fotoğrafı ekler (uygulama ve Telegram botu ortak) */
  async function addPhoto(userId, body) {
    const meta = cleanMeta(body);
    const image = checkImage(body?.image, 'Fotoğraf', MAX_IMAGE_BYTES);
    const thumb = checkImage(body?.thumb, 'Küçük önizleme', MAX_THUMB_BYTES);
    const count = await db().get('SELECT COUNT(*) AS n FROM progress_photos WHERE user_id = ?', userId);
    if (Number(count?.n || 0) >= MAX_PHOTOS) throw bad(`En fazla ${MAX_PHOTOS} form fotoğrafı saklanabilir; eskilerden bazılarını sil.`);
    const weight = await latestWeight(userId, meta.date);
    const row = await db().get(
      'INSERT INTO progress_photos (user_id, date, pose, note, weight_kg, image, thumb) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id, date, pose, note, weight_kg, thumb, created_at',
      userId, meta.date, meta.pose, meta.note, weight, image, thumb,
    );
    return photoOut(row);
  }

  app.post('/api/progress-photos', async (req, res) => {
    res.status(201).json({ photo: await addPhoto(req.user.id, req.body) });
  });

  app.patch('/api/progress-photos/:id', async (req, res) => {
    const old = await ownPhoto(req.user.id, req.params.id, 'id, date, pose, note');
    const meta = cleanMeta({ date: old.date, pose: old.pose, note: old.note, ...req.body });
    const weight = await latestWeight(req.user.id, meta.date);
    const row = await db().get(
      'UPDATE progress_photos SET date = ?, pose = ?, note = ?, weight_kg = ? WHERE id = ? AND user_id = ? RETURNING id, date, pose, note, weight_kg, thumb, created_at',
      meta.date, meta.pose, meta.note, weight, old.id, req.user.id,
    );
    res.json({ photo: photoOut(row) });
  });

  app.delete('/api/progress-photos/:id', async (req, res) => {
    const row = await ownPhoto(req.user.id, req.params.id, 'id');
    await db().run('DELETE FROM progress_photos WHERE id = ? AND user_id = ?', row.id, req.user.id);
    res.json({ ok: true });
  });

  /** Yönetim paneli: son 14 günün adımları ve fotoğraf sayısı (fotoğrafların kendisi değil) */
  async function adminTracking(userId, today) {
    const [s, photos] = await Promise.all([
      stepsSummary(userId, today, 14),
      db().get('SELECT COUNT(*) AS n FROM progress_photos WHERE user_id = ?', userId),
    ]);
    return { steps: { goal: s.goal, avg_7: s.avg_7, days: s.days }, progress_photo_count: Number(photos?.n || 0) };
  }

  return { stepsSummary, adminTracking, addPhoto };
}

export const trackingCleanupStatements = (id) => [
  ['DELETE FROM steps WHERE user_id = ?', id],
  ['DELETE FROM progress_photos WHERE user_id = ?', id],
  ['DELETE FROM workout_schedule WHERE user_id = ?', id],
];
