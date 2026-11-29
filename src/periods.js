/**
 * "Forma girme dönemi": kullanıcı kalori takibini belirli bir süre (gün/hafta) için açar.
 * Dönem bitince Kalori sayfası kapanır ve o dönemin analizi gösterilir.
 */
import { addDays, daysBetween, buildAnalytics } from './analytics.js';

export function registerPeriodRoutes(app, h) {
  const { getDb, HttpError, bad, optNum, isDate, todayLocal, isoTime } = h;
  const db = () => getDb();
  const todayOf = (req) => (isDate(req.query?.today) ? req.query.today : isDate(req.body?.today) ? req.body.today : todayLocal());
  const intParam = (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Bulunamadı.');
    return n;
  };

  /** Dönemin bugünkü durumu: active (sürüyor) | completed (süresi doldu) | ended (erken bitirildi) */
  function periodOut(row, today) {
    const state = row.status === 'ended' ? 'ended' : today > row.end_date ? 'completed' : 'active';
    const total = daysBetween(row.start_date, row.end_date) + 1;
    const dayNo = Math.min(total, Math.max(1, daysBetween(row.start_date, today) + 1));
    return {
      id: row.id,
      start_date: row.start_date,
      end_date: row.end_date,
      planned_days: Number(row.days),
      total_days: total,
      state,
      day_number: state === 'active' ? dayNo : null,
      days_left: state === 'active' ? total - dayNo : 0,
      progress: state === 'active' ? Math.round((dayNo / total) * 1000) / 1000 : 1,
      created_at: isoTime(row.created_at),
      ended_at: isoTime(row.ended_at),
    };
  }

  async function listFor(userId, today) {
    const rows = await db().all('SELECT * FROM diet_periods WHERE user_id = ? ORDER BY start_date DESC, id DESC LIMIT 50', userId);
    const all = rows.map((r) => periodOut(r, today));
    const active = all.find((p) => p.state === 'active') || null;
    const finished = all.filter((p) => p.state !== 'active');
    return { active, finished, latest_finished: finished[0] || null };
  }

  app.get('/api/periods', async (req, res) => res.json(await listFor(req.user.id, todayOf(req))));

  app.post('/api/periods', async (req, res) => {
    const today = todayOf(req);
    const days = optNum(req.body?.days, 'Süre', 1, 180);
    if (days === null) throw bad('Kaç gün süreceğini seç.');
    res.status(201).json({ period: await startPeriod(req.user.id, today, days) });
  });

  async function startPeriod(userId, today, days) {
    const { active } = await listFor(userId, today);
    if (active) throw new HttpError(409, 'Zaten devam eden bir dönemin var. Önce onu bitir.');
    const n = Math.round(days);
    const row = await db().get(
      'INSERT INTO diet_periods (user_id, start_date, end_date, days) VALUES (?, ?, ?, ?) RETURNING *',
      userId, today, addDays(today, n - 1), n,
    );
    return periodOut(row, today);
  }

  async function ownPeriod(userId, id) {
    const row = await db().get('SELECT * FROM diet_periods WHERE id = ? AND user_id = ?', intParam(id), userId);
    if (!row) throw new HttpError(404, 'Dönem bulunamadı.');
    return row;
  }

  // erken bitir: dönem bugün kapanır, analizi hazırlanır
  app.post('/api/periods/:id/end', async (req, res) => {
    const today = todayOf(req);
    const row = await ownPeriod(req.user.id, req.params.id);
    if (periodOut(row, today).state !== 'active') throw bad('Bu dönem zaten bitmiş.');
    const end = today < row.start_date ? row.start_date : today;
    const updated = await db().get(
      "UPDATE diet_periods SET status = 'ended', end_date = ?, ended_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? RETURNING *",
      end, row.id, req.user.id,
    );
    res.json({ period: periodOut(updated, today) });
  });

  app.delete('/api/periods/:id', async (req, res) => {
    const row = await ownPeriod(req.user.id, req.params.id);
    await db().run('DELETE FROM diet_periods WHERE id = ? AND user_id = ?', row.id, req.user.id);
    res.json({ ok: true });
  });

  /** Dönem analizi */
  async function report(userId, row, today) {
    const p = periodOut(row, today);
    const start = row.start_date;
    const end = p.state === 'active' ? (today < start ? start : today) : row.end_date;
    const n = daysBetween(start, end) + 1;
    const [a, w, st, wStart, wFirstIn, wEnd, fStart, fEnd, photos] = await Promise.all([
      buildAnalytics(db(), userId, { days: n, end }),
      db().get('SELECT COUNT(*) AS n, SUM(volume_kg) AS v, SUM(set_count) AS s, SUM(duration_min) AS m FROM workout_sessions WHERE user_id = ? AND date BETWEEN ? AND ?', userId, start, end),
      db().get('SELECT COUNT(*) AS n, SUM(steps) AS t, MAX(steps) AS mx FROM steps WHERE user_id = ? AND date BETWEEN ? AND ?', userId, start, end),
      db().get('SELECT date, weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL AND date <= ? ORDER BY date DESC LIMIT 1', userId, start),
      db().get('SELECT date, weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL AND date BETWEEN ? AND ? ORDER BY date ASC LIMIT 1', userId, start, end),
      db().get('SELECT date, weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL AND date BETWEEN ? AND ? ORDER BY date DESC LIMIT 1', userId, start, end),
      db().get('SELECT body_fat_pct FROM body_metrics WHERE user_id = ? AND body_fat_pct IS NOT NULL AND date <= ? ORDER BY date DESC LIMIT 1', userId, start),
      db().get('SELECT body_fat_pct FROM body_metrics WHERE user_id = ? AND body_fat_pct IS NOT NULL AND date BETWEEN ? AND ? ORDER BY date DESC LIMIT 1', userId, start, end),
      db().all('SELECT id, date, pose, thumb FROM progress_photos WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date ASC, id ASC', userId, start, end),
    ]);
    const startW = wStart || wFirstIn;
    const weight = startW && wEnd && wEnd.date > startW.date
      ? { start: startW.weight_kg, start_date: startW.date, end: wEnd.weight_kg, end_date: wEnd.date, change: Math.round((wEnd.weight_kg - startW.weight_kg) * 10) / 10 }
      : startW ? { start: startW.weight_kg, start_date: startW.date, end: null, end_date: null, change: null } : null;
    const bodyFat = fStart && fEnd ? { start: fStart.body_fat_pct, end: fEnd.body_fat_pct, change: Math.round((fEnd.body_fat_pct - fStart.body_fat_pct) * 10) / 10 } : null;
    const goal = a.targets?.calorie_goal || null;
    const workouts = { count: Number(w?.n || 0), volume_kg: Math.round(Number(w?.v || 0)), sets: Number(w?.s || 0), minutes: Number(w?.m || 0) };
    const steps = { logged_days: Number(st?.n || 0), total: Number(st?.t || 0), avg: st?.n ? Math.round(Number(st.t) / Number(st.n)) : null, best: st?.mx != null ? Number(st.mx) : null };
    const loggingPct = n ? a.logged_days / n : 0;
    const onTargetPct = a.logged_days ? a.adherence.on_target / a.logged_days : 0;
    const workoutTarget = Math.max(1, (n / 7) * 3); // haftada 3 antrenman hedef kabul edilir
    const score = Math.round(100 * (0.4 * loggingPct + 0.35 * onTargetPct + 0.25 * Math.min(1, workouts.count / workoutTarget)));

    // kısa yorumlar (kurala dayalı, ücretsiz)
    const fmt = (v) => Math.round(v).toLocaleString('tr-TR');
    const notes = [];
    notes.push({ type: loggingPct >= 0.8 ? 'good' : loggingPct >= 0.5 ? 'info' : 'warn', text: `${n} günün ${a.logged_days} gününde yediklerini kaydettin (%${Math.round(loggingPct * 100)}).` });
    if (a.averages && goal) {
      const diff = a.averages.kcal - goal;
      notes.push({
        type: Math.abs(diff) <= goal * 0.1 ? 'good' : 'warn',
        text: `Günde ortalama ${fmt(a.averages.kcal)} kcal aldın; hedefin ${fmt(goal)} kcal${Math.abs(diff) > 30 ? ` (günde ~${fmt(Math.abs(diff))} kcal ${diff < 0 ? 'altında' : 'üstünde'})` : ''}.`,
      });
      if (a.targets?.protein_g && a.averages.protein < a.targets.protein_g * 0.8) {
        notes.push({ type: 'warn', text: `Protein ortalaman ${fmt(a.averages.protein)} g; hedefin ${fmt(a.targets.protein_g)} g. Bir sonraki dönemde proteini artırmayı dene.` });
      }
    }
    if (weight?.change != null) {
      notes.push({ type: a.profile.goal === 'gain' ? (weight.change > 0 ? 'good' : 'info') : weight.change < 0 ? 'good' : 'info', text: `Kilon ${weight.start.toLocaleString('tr-TR')} kg → ${weight.end.toLocaleString('tr-TR')} kg (${weight.change > 0 ? '+' : ''}${weight.change.toLocaleString('tr-TR')} kg).` });
    } else {
      notes.push({ type: 'info', text: 'Kilo değişimini görmek için dönemin başında ve sonunda tartılmayı unutma.' });
    }
    notes.push({ type: workouts.count >= workoutTarget ? 'good' : workouts.count ? 'info' : 'warn', text: workouts.count ? `${workouts.count} antrenman yaptın${workouts.volume_kg ? `, toplam ${fmt(workouts.volume_kg)} kg kaldırdın` : ''}.` : 'Bu dönemde antrenman kaydı yok.' });
    if (steps.avg) notes.push({ type: steps.avg >= 8000 ? 'good' : 'info', text: `Günlük ortalama ${fmt(steps.avg)} adım attın.` });

    return {
      period: p,
      range: { start, end, days: n },
      score,
      summary: {
        logged_days: a.logged_days,
        logging_pct: Math.round(loggingPct * 100),
        on_target_days: a.adherence.on_target,
        over_days: a.adherence.over,
        under_days: a.adherence.under,
        avg_kcal: a.averages?.kcal ?? null,
        avg_protein: a.averages?.protein ?? null,
        calorie_goal: goal,
        protein_goal: a.targets?.protein_g ?? null,
        streak: a.streak,
      },
      weight,
      body_fat: bodyFat,
      workouts,
      steps,
      daily: a.daily.map((d) => ({ date: d.date, kcal: d.kcal, entries: d.entries })),
      macro_split: a.macro_split,
      top_foods: a.top_foods.slice(0, 5),
      best_day: a.best_day,
      highest_day: a.highest_day,
      photos: pickBeforeAfter(photos),
      notes,
      insights: a.insights,
    };
  }

  app.get('/api/periods/:id/report', async (req, res) => {
    const row = await ownPeriod(req.user.id, req.params.id);
    res.json(await report(req.user.id, row, todayOf(req)));
  });

  return { listFor, startPeriod };
}

/** Önce/sonra: aynı pozda, farklı tarihli ilk ve son fotoğraf; yoksa en son fotoğraf */
function pickBeforeAfter(photos) {
  if (!photos.length) return [];
  const byPose = new Map();
  for (const ph of photos) {
    if (!byPose.has(ph.pose)) byPose.set(ph.pose, []);
    byPose.get(ph.pose).push(ph);
  }
  let best = null;
  for (const list of byPose.values()) {
    const first = list[0];
    const last = list[list.length - 1];
    if (last.date > first.date && (!best || daysBetween(first.date, last.date) > daysBetween(best[0].date, best[1].date))) best = [first, last];
  }
  return best || [photos[photos.length - 1]];
}

export const periodCleanupStatements = (id) => [['DELETE FROM diet_periods WHERE user_id = ?', id]];
