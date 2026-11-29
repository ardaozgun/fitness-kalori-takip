/**
 * Antrenman (programlar, antrenman kayıtları, ilerleme) ve sosyal özellikler
 * (arkadaşlar, gizlilik, sohbet) için API uçları.
 */
import { EXERCISES, TEMPLATES, MUSCLE_GROUPS } from './exercises-data.js';
import { EXERCISE_FRAMES } from './exercise-images.js';
import { normalize, searchFoods } from './fuzzy.js';
import { addDays } from './analytics.js';
import { rateLimiter } from './auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ── Hareket kütüphanesi ─────────────────────────────────────────── */
export const framesOf = (img) => (img && EXERCISE_FRAMES[img] ? EXERCISE_FRAMES[img].map((k) => `/img/hareket/${img}-${k}.webp`) : []);
const exerciseOut = (e) => ({ name: e.name, muscle: e.muscle, equipment: e.equipment, type: e.type, tip: e.tip, frames: framesOf(e.img) });
const LIBRARY = EXERCISES.map(exerciseOut);
const BY_NAME = new Map();
for (const e of EXERCISES) {
  for (const n of [e.name, ...e.aliases]) {
    const key = normalize(n);
    if (key && !BY_NAME.has(key)) BY_NAME.set(key, e);
  }
}
/** Kullanıcının yazdığı hareket adını kütüphanedeki harekete bağlar (görsel, kas grubu için) */
export function libraryExercise(name) {
  const e = BY_NAME.get(normalize(name || ''));
  return e ? exerciseOut(e) : null;
}
const withInfo = (ex) => {
  const lib = libraryExercise(ex.name);
  return { ...ex, muscle: lib?.muscle ?? null, type: lib?.type ?? 'strength', frames: lib?.frames ?? [], tip: lib?.tip ?? '' };
};

/** Haftanın pazartesi günü (YYYY-MM-DD) */
export function weekStart(date) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
}
/** Epley formülüyle tahmini tek tekrar maksimumu */
export const estimate1RM = (weight, reps) => (reps <= 1 ? weight : weight * (1 + reps / 30));

const rnd = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function registerFitnessSocialRoutes(app, h) {
  const { getDb, HttpError, bad, str, optNum, isDate, todayLocal, dayPayload, daysSummary, isoTime, LOCAL_USER_EMAIL } = h;
  const db = () => getDb();
  const today = (req) => (isDate(req.query?.today) ? req.query.today : todayLocal());
  const json = (text, fallback) => {
    try {
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  };
  const intParam = (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Bulunamadı.');
    return n;
  };

  /* ── Programlar ─────────────────────────────────────────────────── */
  function cleanPlanExercise(e, dayLabel) {
    const name = str(e?.name, `${dayLabel}: hareket adı`, { min: 1, max: 80 });
    const sets = Math.round(optNum(e?.sets, `${name}: ana set sayısı`, 1, 20) ?? 3);
    const warmups = Math.round(optNum(e?.warmup_sets, `${name}: ısınma seti`, 0, 10) ?? 0);
    const reps = str(e?.reps == null ? '' : String(e.reps), `${name}: tekrar`, { max: 40 }) || '10';
    const weight = optNum(e?.weight_kg, `${name}: ağırlık`, 0, 1000);
    return { name, warmup_sets: warmups, sets, reps, weight_kg: weight, note: str(e?.note ?? '', `${name}: not`, { max: 200 }) };
  }
  function cleanProgram(b) {
    const name = str(b?.name, 'Program adı', { min: 2, max: 80 });
    const description = str(b?.description ?? '', 'Açıklama', { max: 400 }) || null;
    const days = Array.isArray(b?.days) ? b.days : [];
    if (!days.length) throw bad('Programa en az bir gün ekle.');
    if (days.length > 7) throw bad('Bir programda en fazla 7 gün olabilir.');
    const clean = days.map((d, i) => {
      const dayName = str(d?.name ?? '', 'Gün adı', { max: 60 }) || `Gün ${i + 1}`;
      const list = Array.isArray(d?.exercises) ? d.exercises : [];
      if (list.length > 30) throw bad(`${dayName}: bir günde en fazla 30 hareket olabilir.`);
      return { name: dayName, exercises: list.map((e) => cleanPlanExercise(e, dayName)) };
    });
    if (!clean.some((d) => d.exercises.length)) throw bad('Programa en az bir hareket ekle.');
    return { name, description, days: clean };
  }
  const programOut = (row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    days: json(row.days_json, []).map((d) => ({ ...d, exercises: d.exercises.map(withInfo) })),
    created_at: isoTime(row.created_at),
    updated_at: isoTime(row.updated_at),
  });
  const templateOut = (t) => ({ ...t, days: t.days.map((d) => ({ ...d, exercises: d.exercises.map(withInfo) })) });

  app.get('/api/workouts/exercises', (req, res) => {
    const q = String(req.query.q || '').slice(0, 80).trim();
    const muscle = MUSCLE_GROUPS.includes(req.query.muscle) ? req.query.muscle : null;
    let list = LIBRARY;
    if (muscle) list = list.filter((e) => e.muscle === muscle);
    if (q) {
      const pool = EXERCISES.filter((e) => !muscle || list.some((l) => l.name === e.name));
      list = searchFoods(q, pool, { limit: 20, minScore: 0.5 }).map((r) => exerciseOut(r.food));
    }
    res.json({ exercises: list, muscles: MUSCLE_GROUPS });
  });

  app.get('/api/workouts/templates', (_req, res) => res.json({ templates: TEMPLATES.map(templateOut) }));

  app.get('/api/workouts/programs', async (req, res) => {
    const rows = await db().all('SELECT * FROM workout_programs WHERE user_id = ? ORDER BY updated_at DESC, id DESC', req.user.id);
    res.json({ programs: rows.map(programOut) });
  });

  async function ownProgram(userId, id) {
    const row = await db().get('SELECT * FROM workout_programs WHERE id = ? AND user_id = ?', intParam(id), userId);
    if (!row) throw new HttpError(404, 'Program bulunamadı.');
    return row;
  }
  app.get('/api/workouts/programs/:id', async (req, res) => {
    res.json({ program: programOut(await ownProgram(req.user.id, req.params.id)) });
  });

  async function insertProgram(userId, p) {
    const count = await db().get('SELECT COUNT(*) AS n FROM workout_programs WHERE user_id = ?', userId);
    if (Number(count?.n || 0) >= 50) throw bad('En fazla 50 program kaydedebilirsin; kullanmadıklarını silebilirsin.');
    const row = await db().get(
      'INSERT INTO workout_programs (user_id, name, description, days_json) VALUES (?, ?, ?, ?) RETURNING *',
      userId, p.name, p.description, JSON.stringify(p.days),
    );
    return programOut(row);
  }

  app.post('/api/workouts/programs', async (req, res) => {
    let body = req.body || {};
    if (body.template) {
      const t = TEMPLATES.find((x) => x.key === body.template);
      if (!t) throw bad('Hazır program bulunamadı.');
      body = { name: body.name || t.name, description: t.description, days: t.days };
    }
    res.status(201).json({ program: await insertProgram(req.user.id, cleanProgram(body)) });
  });

  app.put('/api/workouts/programs/:id', async (req, res) => {
    const row = await ownProgram(req.user.id, req.params.id);
    const p = cleanProgram(req.body);
    const updated = await db().get(
      'UPDATE workout_programs SET name = ?, description = ?, days_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? RETURNING *',
      p.name, p.description, JSON.stringify(p.days), row.id, req.user.id,
    );
    res.json({ program: programOut(updated) });
  });

  app.delete('/api/workouts/programs/:id', async (req, res) => {
    const row = await ownProgram(req.user.id, req.params.id);
    await db().batch([
      ['DELETE FROM workout_schedule WHERE user_id = ? AND program_id = ?', req.user.id, row.id],
      ['DELETE FROM workout_programs WHERE id = ? AND user_id = ?', row.id, req.user.id],
    ]);
    res.json({ ok: true });
  });

  /* ── Haftalık plan: hangi gün hangi antrenman (ör. Pzt İtiş, Sal Çekiş) ── */
  const WEEKDAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
  async function scheduleFor(userId, end) {
    const ws = weekStart(end);
    const [rows, programs, sessions] = await Promise.all([
      db().all('SELECT weekday, program_id, day_index FROM workout_schedule WHERE user_id = ? ORDER BY weekday', userId),
      db().all('SELECT id, name, days_json FROM workout_programs WHERE user_id = ?', userId),
      db().all('SELECT id, date FROM workout_sessions WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY id', userId, ws, addDays(ws, 6)),
    ]);
    const progs = new Map(programs.map((p) => [p.id, { id: p.id, name: p.name, days: json(p.days_json, []) }]));
    const byWeekday = new Map(rows.map((r) => [Number(r.weekday), r]));
    const days = WEEKDAYS.map((label, i) => {
      const date = addDays(ws, i);
      const r = byWeekday.get(i);
      const p = r ? progs.get(r.program_id) : null;
      const day = p?.days?.[Number(r.day_index)] || null;
      const done = sessions.filter((x) => x.date === date);
      let status;
      if (done.length) status = 'done';
      else if (!day) status = 'rest';
      else if (date > end) status = 'planned';
      else if (date === end) status = 'today';
      else status = 'missed';
      return {
        weekday: i,
        label,
        date,
        program_id: day ? p.id : null,
        program_name: day ? p.name : null,
        day_index: day ? Number(r.day_index) : null,
        day_name: day?.name ?? null,
        exercise_count: day ? day.exercises.length : 0,
        preview: day ? day.exercises.slice(0, 4).map((e) => ({ name: e.name, sets: e.sets, reps: e.reps, frames: libraryExercise(e.name)?.frames ?? [] })) : [],
        done: done.length > 0,
        session_id: done[0]?.id ?? null,
        status,
      };
    });
    const planned = days.filter((d) => d.program_id);
    const due = planned.filter((d) => d.date <= end);
    let next = days.find((d) => d.date === end && d.program_id && !d.done) || days.find((d) => d.date > end && d.program_id) || null;
    if (!next && planned.length) next = { ...planned[0], date: addDays(planned[0].date, 7), status: 'planned', done: false, session_id: null };
    return {
      week_start: ws,
      today: end,
      has_plan: planned.length > 0,
      days,
      next,
      completion: { planned: planned.length, due: due.length, done: due.filter((d) => d.done).length, extra: days.filter((d) => !d.program_id && d.done).length },
    };
  }

  app.get('/api/workouts/schedule', async (req, res) => res.json(await scheduleFor(req.user.id, today(req))));

  app.put('/api/workouts/schedule', async (req, res) => {
    const list = Array.isArray(req.body?.days) ? req.body.days : null;
    if (!list || list.length > 7) throw bad('Haftalık plan geçersiz.');
    const seen = new Set();
    const programs = new Map();
    const inserts = [];
    for (const d of list) {
      const wd = Number(d?.weekday);
      if (!Number.isInteger(wd) || wd < 0 || wd > 6 || seen.has(wd)) throw bad('Haftalık plandaki gün geçersiz.');
      seen.add(wd);
      if (d.program_id == null || d.program_id === '') continue; // dinlenme günü
      const pid = Number(d.program_id);
      if (!programs.has(pid)) programs.set(pid, await db().get('SELECT id, days_json FROM workout_programs WHERE id = ? AND user_id = ?', pid, req.user.id));
      const p = programs.get(pid);
      if (!p) throw bad('Plandaki programlardan biri bulunamadı.');
      const di = Number(d.day_index ?? 0);
      if (!Number.isInteger(di) || di < 0 || di >= json(p.days_json, []).length) throw bad('Plandaki program günü geçersiz.');
      inserts.push(['INSERT INTO workout_schedule (user_id, weekday, program_id, day_index) VALUES (?, ?, ?, ?)', req.user.id, wd, p.id, di]);
    }
    await db().batch([['DELETE FROM workout_schedule WHERE user_id = ?', req.user.id], ...inserts]);
    res.json(await scheduleFor(req.user.id, today(req)));
  });

  /* ── Antrenman kayıtları ────────────────────────────────────────── */
  function cleanSet(s, name, i) {
    const label = `${name} ${i + 1}. set`;
    const reps = optNum(s?.reps, `${label}: tekrar`, 0, 1000);
    const weight = optNum(s?.weight_kg, `${label}: ağırlık`, 0, 1000);
    const minutes = optNum(s?.minutes, `${label}: süre`, 0, 600);
    const km = optNum(s?.km, `${label}: mesafe`, 0, 500);
    return {
      reps: reps == null ? null : Math.round(reps),
      weight_kg: weight == null ? null : rnd(weight, 2),
      minutes: minutes == null ? null : rnd(minutes, 1),
      km: km == null ? null : rnd(km, 2),
      warmup: s?.warmup === true,
      done: s?.done !== false,
    };
  }
  async function cleanSession(userId, b) {
    const date = b?.date ?? todayLocal();
    if (!isDate(date)) throw bad('Tarih geçersiz.');
    const list = Array.isArray(b?.exercises) ? b.exercises : [];
    if (!list.length) throw bad('Antrenmanda en az bir hareket olmalı.');
    if (list.length > 40) throw bad('Bir antrenmanda en fazla 40 hareket olabilir.');
    const exercises = list.map((e) => {
      const name = str(e?.name, 'Hareket adı', { min: 1, max: 80 });
      const sets = Array.isArray(e?.sets) ? e.sets : [];
      if (sets.length > 30) throw bad(`${name}: en fazla 30 set girilebilir.`);
      return { name, note: str(e?.note ?? '', `${name}: not`, { max: 200 }) || undefined, sets: sets.map((s, i) => cleanSet(s, name, i)) };
    });
    // ısınma setleri hacme ve set sayısına katılmaz
    let volume = 0;
    let setCount = 0;
    let doneAny = 0;
    for (const e of exercises) {
      for (const s of e.sets) {
        if (!s.done) continue;
        doneAny++;
        if (s.warmup) continue;
        setCount++;
        if (s.reps && s.weight_kg) volume += s.reps * s.weight_kg;
      }
    }
    if (!doneAny) throw bad('Kaydetmek için en az bir seti tamamlandı olarak işaretle.');
    let programId = null;
    if (b?.program_id != null && b.program_id !== '') {
      const p = await db().get('SELECT id FROM workout_programs WHERE id = ? AND user_id = ?', Number(b.program_id), userId);
      programId = p ? p.id : null;
    }
    return {
      date,
      program_id: programId,
      program_name: str(b?.program_name ?? '', 'Program adı', { max: 80 }) || null,
      day_name: str(b?.day_name ?? '', 'Gün adı', { max: 80 }) || null,
      duration_min: (() => {
        const d = optNum(b?.duration_min, 'Süre', 0, 600);
        return d == null ? null : Math.round(d);
      })(),
      notes: str(b?.notes ?? '', 'Notlar', { max: 1000 }) || null,
      exercises,
      volume_kg: rnd(volume, 1),
      set_count: setCount,
    };
  }
  const sessionOut = (row, { full = true } = {}) => {
    const exercises = json(row.exercises_json, []);
    const base = {
      id: row.id,
      date: row.date,
      program_id: row.program_id,
      program_name: row.program_name,
      day_name: row.day_name,
      duration_min: row.duration_min,
      notes: row.notes,
      volume_kg: Number(row.volume_kg || 0),
      set_count: Number(row.set_count || 0),
      exercise_count: exercises.length,
      exercise_names: exercises.map((e) => e.name),
      created_at: isoTime(row.created_at),
    };
    return full ? { ...base, exercises: exercises.map(withInfo) } : base;
  };

  app.get('/api/workouts/sessions', async (req, res) => {
    // ?from=&to= verilirse o tarih aralığı (takvim için), yoksa en son kayıtlar
    if (isDate(req.query.from) && isDate(req.query.to)) {
      const rows = await db().all('SELECT * FROM workout_sessions WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date, id LIMIT 500', req.user.id, req.query.from, req.query.to);
      return res.json({ sessions: rows.map((r) => sessionOut(r, { full: false })) });
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 200);
    const rows = await db().all('SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT ?', req.user.id, limit);
    res.json({ sessions: rows.map((r) => sessionOut(r)) });
  });

  async function ownSession(userId, id) {
    const row = await db().get('SELECT * FROM workout_sessions WHERE id = ? AND user_id = ?', intParam(id), userId);
    if (!row) throw new HttpError(404, 'Antrenman kaydı bulunamadı.');
    return row;
  }
  app.get('/api/workouts/sessions/:id', async (req, res) => {
    res.json({ session: sessionOut(await ownSession(req.user.id, req.params.id)) });
  });

  const insertSession = (userId, s) => db().get(`
      INSERT INTO workout_sessions (user_id, date, program_id, program_name, day_name, duration_min, notes, exercises_json, volume_kg, set_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
  userId, s.date, s.program_id, s.program_name, s.day_name, s.duration_min, s.notes, JSON.stringify(s.exercises), s.volume_kg, s.set_count);

  app.post('/api/workouts/sessions', async (req, res) => {
    const s = await cleanSession(req.user.id, req.body);
    const row = await insertSession(req.user.id, s);
    res.status(201).json({ session: sessionOut(row), records: await newRecords(req.user.id, row) });
  });

  /** Her hareketin son yapılışı (ana setler ve ısınma setleri ayrı) */
  async function lastPerformance(userId) {
    const rows = await db().all('SELECT exercises_json FROM workout_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 300', userId);
    const last = new Map();
    for (const r of rows) {
      for (const e of json(r.exercises_json, [])) {
        const key = normalize(e.name);
        if (last.has(key)) continue;
        const done = (e.sets || []).filter((x) => x.done);
        last.set(key, { sets: done.filter((x) => !x.warmup), warmups: done.filter((x) => x.warmup) });
      }
    }
    return last;
  }
  const firstNum = (text) => {
    const m = /\d+(?:[.,]\d+)?/.exec(String(text ?? ''));
    return m ? Number(m[0].replace(',', '.')) : null;
  };

  /**
   * Bir program gününü "yapıldı" olarak kaydeder (Telegram'daki gün düğmeleri için).
   * Setler programdaki gibi; varsa geçen seferki kilo ve tekrarlarla doldurulur.
   * Aynı gün aynı antrenman zaten varsa force olmadan kaydetmez.
   */
  async function logProgramDay(userId, programId, dayIndex, date, { force = false } = {}) {
    const row = await db().get('SELECT * FROM workout_programs WHERE id = ? AND user_id = ?', Number(programId), userId);
    if (!row) throw new HttpError(404, 'Program bulunamadı.');
    const day = json(row.days_json, [])[Number(dayIndex)];
    if (!day) throw new HttpError(404, 'Program günü bulunamadı.');
    if (!force) {
      const dup = await db().get('SELECT id FROM workout_sessions WHERE user_id = ? AND date = ? AND day_name = ?', userId, date, day.name);
      if (dup) return { duplicate: true, program_name: row.name, day_name: day.name };
    }
    const last = await lastPerformance(userId);
    const exercises = day.exercises.map((e) => {
      const l = last.get(normalize(e.name));
      if (libraryExercise(e.name)?.type === 'cardio') {
        return { name: e.name, sets: Array.from({ length: Math.max(1, e.sets || 1) }, (_, i) => ({ minutes: l?.sets?.[i]?.minutes ?? firstNum(e.reps), km: l?.sets?.[i]?.km ?? null, done: true })) };
      }
      const warm = Array.from({ length: e.warmup_sets || 0 }, (_, i) => ({ reps: l?.warmups?.[i]?.reps ?? [10, 6, 4, 3, 2][Math.min(i, 4)], weight_kg: l?.warmups?.[i]?.weight_kg ?? null, warmup: true, done: true }));
      const work = Array.from({ length: Math.max(1, e.sets || 1) }, (_, i) => {
        const prev = l?.sets?.[i] || l?.sets?.[l.sets.length - 1];
        return { reps: prev?.reps ?? firstNum(e.reps), weight_kg: prev?.weight_kg ?? e.weight_kg ?? null, done: true };
      });
      return { name: e.name, sets: [...warm, ...work] };
    });
    const s = await cleanSession(userId, { date, program_id: row.id, program_name: row.name, day_name: day.name, exercises });
    const inserted = await insertSession(userId, s);
    return { session: sessionOut(inserted, { full: false }), records: await newRecords(userId, inserted), program_name: row.name, day_name: day.name };
  }

  app.put('/api/workouts/sessions/:id', async (req, res) => {
    const old = await ownSession(req.user.id, req.params.id);
    const s = await cleanSession(req.user.id, { program_id: old.program_id, program_name: old.program_name, day_name: old.day_name, ...req.body });
    const row = await db().get(`
      UPDATE workout_sessions SET date = ?, program_id = ?, program_name = ?, day_name = ?, duration_min = ?, notes = ?, exercises_json = ?, volume_kg = ?, set_count = ?
      WHERE id = ? AND user_id = ? RETURNING *`,
    s.date, s.program_id, s.program_name, s.day_name, s.duration_min, s.notes, JSON.stringify(s.exercises), s.volume_kg, s.set_count, old.id, req.user.id);
    res.json({ session: sessionOut(row) });
  });

  app.delete('/api/workouts/sessions/:id', async (req, res) => {
    const row = await ownSession(req.user.id, req.params.id);
    await db().run('DELETE FROM workout_sessions WHERE id = ? AND user_id = ?', row.id, req.user.id);
    res.json({ ok: true });
  });

  /** Hareket bazında en iyi setler (ağırlık ve tahmini 1TM) */
  function bestSets(rows) {
    const best = new Map();
    for (const row of rows) {
      for (const e of json(row.exercises_json, [])) {
        const key = normalize(e.name);
        for (const s of e.sets || []) {
          if (!s.done || s.warmup || !s.weight_kg || !s.reps) continue;
          const e1rm = estimate1RM(s.weight_kg, s.reps);
          const cur = best.get(key);
          if (!cur || e1rm > cur.e1rm + 1e-9 || (Math.abs(e1rm - cur.e1rm) < 1e-9 && row.date < cur.date)) {
            best.set(key, { name: e.name, weight_kg: s.weight_kg, reps: s.reps, e1rm: rnd(e1rm, 1), date: row.date, session_id: row.id, max_weight: Math.max(cur?.max_weight || 0, s.weight_kg) });
          } else if (s.weight_kg > cur.max_weight) {
            cur.max_weight = s.weight_kg;
          }
        }
      }
    }
    return best;
  }
  /** Yeni kaydedilen antrenmanda kırılan rekorlar (önceki en iyi tahmini 1TM'yi geçen hareketler) */
  async function newRecords(userId, row) {
    const before = await db().all('SELECT id, date, exercises_json FROM workout_sessions WHERE user_id = ? AND id <> ?', userId, row.id);
    const prev = bestSets(before);
    const now = bestSets([row]);
    const out = [];
    for (const [key, b] of now) {
      const p = prev.get(key);
      if (p && b.e1rm > p.e1rm) out.push({ name: b.name, weight_kg: b.weight_kg, reps: b.reps, e1rm: b.e1rm, previous_e1rm: p.e1rm });
    }
    return out;
  }

  app.get('/api/workouts/stats', async (req, res) => {
    const end = today(req);
    const rows = await db().all('SELECT id, date, duration_min, volume_kg, set_count, exercises_json FROM workout_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 1000', req.user.id);
    const thisWeek = weekStart(end);
    const weeks = Array.from({ length: 12 }, (_, i) => ({ start: addDays(thisWeek, (i - 11) * 7), sessions: 0, volume_kg: 0, sets: 0, minutes: 0 }));
    const weekIdx = new Map(weeks.map((w, i) => [w.start, i]));
    const days = new Set();
    for (const r of rows) {
      days.add(r.date);
      const i = weekIdx.get(weekStart(r.date));
      if (i === undefined) continue;
      const w = weeks[i];
      w.sessions++;
      w.volume_kg += Number(r.volume_kg || 0);
      w.sets += Number(r.set_count || 0);
      w.minutes += Number(r.duration_min || 0);
    }
    for (const w of weeks) w.volume_kg = Math.round(w.volume_kg);
    // aralıksız haftalar: bu hafta (henüz antrenman yoksa geçen hafta) geriye doğru
    let streakWeeks = 0;
    let wk = rows.some((r) => weekStart(r.date) === thisWeek) ? thisWeek : addDays(thisWeek, -7);
    const weekSet = new Set(rows.map((r) => weekStart(r.date)));
    while (weekSet.has(wk)) {
      streakWeeks++;
      wk = addDays(wk, -7);
    }
    const best = bestSets(rows);
    // her hareketin son yapılışı (kayıt ekranında "geçen sefer" için)
    const last = {};
    const frequency = new Map();
    for (const r of rows) {
      for (const e of json(r.exercises_json, [])) {
        const key = normalize(e.name);
        frequency.set(key, (frequency.get(key) || 0) + 1);
        if (!last[key]) {
          const done = (e.sets || []).filter((s) => s.done);
          last[key] = { name: e.name, date: r.date, sets: done.filter((s) => !s.warmup), warmups: done.filter((s) => s.warmup) };
        }
      }
    }
    const records = [...best.entries()]
      .map(([key, b]) => ({ ...b, times: frequency.get(key) || 0, frames: libraryExercise(b.name)?.frames ?? [] }))
      .sort((a, b) => b.times - a.times || b.e1rm - a.e1rm)
      .slice(0, 40);
    res.json({
      total_sessions: rows.length,
      active_days_30: [...days].filter((d) => d > addDays(end, -30)).length,
      this_week: weeks[weeks.length - 1],
      last_week: weeks[weeks.length - 2],
      weeks,
      streak_weeks: streakWeeks,
      last_session_date: rows[0]?.date ?? null,
      records,
      last,
    });
  });

  /* ── Arkadaşlar ─────────────────────────────────────────────────── */
  const SHARE_KEYS = ['share_meals', 'share_workouts', 'share_weight'];
  const shareOf = (p) => ({
    share_meals: p?.share_meals == null ? true : Boolean(Number(p.share_meals)),
    share_workouts: p?.share_workouts == null ? true : Boolean(Number(p.share_workouts)),
    share_weight: p?.share_weight == null ? false : Boolean(Number(p.share_weight)),
  });

  app.get('/api/privacy', async (req, res) => {
    res.json(shareOf(await db().get('SELECT share_meals, share_workouts, share_weight FROM profiles WHERE user_id = ?', req.user.id)));
  });
  app.put('/api/privacy', async (req, res) => {
    const cur = shareOf(await db().get('SELECT share_meals, share_workouts, share_weight FROM profiles WHERE user_id = ?', req.user.id));
    const next = { ...cur };
    for (const k of SHARE_KEYS) if (typeof req.body?.[k] === 'boolean') next[k] = req.body[k];
    await db().run(`
      INSERT INTO profiles (user_id, share_meals, share_workouts, share_weight) VALUES (?, ?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET share_meals = excluded.share_meals, share_workouts = excluded.share_workouts, share_weight = excluded.share_weight`,
    req.user.id, Number(next.share_meals), Number(next.share_workouts), Number(next.share_weight));
    res.json(next);
  });

  const lastSeenOf = async (ids) => {
    if (!ids.length) return new Map();
    const rows = await db().all(`SELECT user_id, MAX(last_ping) AS t FROM activity WHERE user_id IN (${ids.map(() => '?').join(',')}) GROUP BY user_id`, ...ids);
    return new Map(rows.map((r) => [r.user_id, r.t ? new Date(Number(r.t)).toISOString() : null]));
  };
  async function friendRows(userId) {
    return db().all(`
      SELECT f.id, f.requester_id, f.addressee_id, f.status, f.created_at, f.responded_at,
        u.id AS uid, u.name, u.member_no,
        p.share_meals, p.share_workouts, p.share_weight
      FROM friendships f
      JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE (f.requester_id = ? OR f.addressee_id = ?) AND u.banned_at IS NULL
      ORDER BY u.name`, userId, userId, userId);
  }
  async function friendship(userId, otherId) {
    return db().get(
      'SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
      userId, otherId, otherId, userId,
    );
  }
  async function requireFriend(userId, otherId) {
    const f = await friendship(userId, otherId);
    if (!f || f.status !== 'accepted') throw new HttpError(404, 'Bu kişi arkadaş listende değil.');
    return f;
  }
  const personOut = (r) => ({ id: r.uid ?? r.id, name: r.name, member_no: r.member_no });

  app.get('/api/friends', async (req, res) => {
    const me = req.user.id;
    const end = today(req);
    const rows = await friendRows(me);
    const accepted = rows.filter((r) => r.status === 'accepted');
    const ids = accepted.map((r) => r.uid);
    const ph = ids.map(() => '?').join(',');
    const wk = weekStart(end);
    const [lastSeen, kcalRows, weekRows, feedRows, myWeek] = await Promise.all([
      lastSeenOf(ids),
      ids.length ? db().all(`SELECT user_id, SUM(kcal) AS kcal FROM entries WHERE date = ? AND user_id IN (${ph}) GROUP BY user_id`, end, ...ids) : [],
      ids.length ? db().all(`SELECT user_id, COUNT(*) AS n, SUM(volume_kg) AS v, SUM(duration_min) AS m FROM workout_sessions WHERE date >= ? AND date <= ? AND user_id IN (${ph}) GROUP BY user_id`, wk, end, ...ids) : [],
      ids.length ? db().all(`SELECT id, user_id, date, program_name, day_name, duration_min, volume_kg, set_count, exercises_json, created_at FROM workout_sessions WHERE date >= ? AND user_id IN (${ph}) ORDER BY date DESC, id DESC LIMIT 60`, addDays(end, -13), ...ids) : [],
      db().get('SELECT COUNT(*) AS n, SUM(volume_kg) AS v, SUM(duration_min) AS m FROM workout_sessions WHERE date >= ? AND date <= ? AND user_id = ?', wk, end, me),
    ]);
    const kcal = new Map(kcalRows.map((r) => [r.user_id, Math.round(Number(r.kcal || 0))]));
    const week = new Map(weekRows.map((r) => [r.user_id, r]));
    const byId = new Map(accepted.map((r) => [r.uid, r]));
    const friends = accepted.map((r) => {
      const share = shareOf(r);
      const w = week.get(r.uid);
      return {
        ...personOut(r),
        since: isoTime(r.responded_at || r.created_at),
        last_seen_at: lastSeen.get(r.uid) ?? null,
        share,
        today_kcal: share.share_meals ? kcal.get(r.uid) ?? 0 : null,
        week_workouts: share.share_workouts ? Number(w?.n || 0) : null,
      };
    });
    const board = [
      { ...personOut({ id: me, name: req.user.name, member_no: req.user.member_no }), me: true, sessions: Number(myWeek?.n || 0), volume_kg: Math.round(Number(myWeek?.v || 0)), minutes: Number(myWeek?.m || 0) },
      ...friends.filter((f) => f.share.share_workouts).map((f) => {
        const w = week.get(f.id);
        return { id: f.id, name: f.name, member_no: f.member_no, sessions: Number(w?.n || 0), volume_kg: Math.round(Number(w?.v || 0)), minutes: Number(w?.m || 0) };
      }),
    ].sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes || b.volume_kg - a.volume_kg);
    const feed = feedRows
      .filter((s) => shareOf(byId.get(s.user_id)).share_workouts)
      .slice(0, 20)
      .map((s) => ({
        id: s.id,
        user: personOut(byId.get(s.user_id)),
        date: s.date,
        title: s.day_name || s.program_name || 'Antrenman',
        program_name: s.program_name,
        duration_min: s.duration_min,
        volume_kg: Number(s.volume_kg || 0),
        set_count: Number(s.set_count || 0),
        exercise_names: json(s.exercises_json, []).map((e) => e.name),
        created_at: isoTime(s.created_at),
      }));
    res.json({
      me: { id: me, name: req.user.name, member_no: req.user.member_no },
      can_add_friends: !Number((await flagsOf(me)).friend_requests_blocked),
      friends,
      incoming: rows.filter((r) => r.status === 'pending' && r.addressee_id === me).map((r) => ({ request_id: r.id, user: personOut(r), created_at: isoTime(r.created_at) })),
      outgoing: rows.filter((r) => r.status === 'pending' && r.requester_id === me).map((r) => ({ request_id: r.id, user: personOut(r), created_at: isoTime(r.created_at) })),
      leaderboard: { week_start: wk, rows: board },
      feed,
    });
  });

  const flagsOf = async (userId) => (await db().get('SELECT chat_muted, friend_requests_blocked FROM users WHERE id = ?', userId)) || {};

  app.post('/api/friends/requests', async (req, res) => {
    const me = req.user.id;
    if (Number((await flagsOf(me)).friend_requests_blocked)) throw new HttpError(403, 'Arkadaşlık isteği gönderme özelliğin site yöneticisi tarafından kapatıldı.');
    const q = String(req.body?.query ?? '').trim().toLowerCase();
    let target;
    if (req.body?.user_id != null) target = await db().get('SELECT id, name, member_no, email, banned_at FROM users WHERE id = ?', Number(req.body.user_id) || 0);
    else if (/^#?\d{1,7}$/.test(q)) target = await db().get('SELECT id, name, member_no, email, banned_at FROM users WHERE member_no = ?', Number(q.replace('#', '')));
    else if (EMAIL_RE.test(q)) target = await db().get('SELECT id, name, member_no, email, banned_at FROM users WHERE email = ?', q);
    else throw bad('Arkadaşının üye numarasını (ör. #003) ya da e-postasını yaz.');
    if (!target || target.email === LOCAL_USER_EMAIL || target.banned_at) throw new HttpError(404, 'Bu numara ya da e-postayla bir üye bulunamadı.');
    if (target.id === me) throw bad('Kendini arkadaş olarak ekleyemezsin 🙂');
    const existing = await friendship(me, target.id);
    const person = { id: target.id, name: target.name, member_no: target.member_no };
    if (existing?.status === 'accepted') throw new HttpError(409, `${target.name} zaten arkadaşın.`);
    if (existing && existing.requester_id === me) throw new HttpError(409, `${target.name} kişisine zaten istek gönderdin; onaylamasını bekliyoruz.`);
    if (existing) {
      // karşı taraf zaten istek göndermişse doğrudan arkadaş olun
      await db().run("UPDATE friendships SET status = 'accepted', responded_at = CURRENT_TIMESTAMP WHERE id = ?", existing.id);
      return res.json({ status: 'accepted', user: person });
    }
    const pending = await db().get("SELECT COUNT(*) AS n FROM friendships WHERE requester_id = ? AND status = 'pending'", me);
    if (Number(pending?.n || 0) >= 50) throw bad('Bekleyen çok fazla isteğin var; bazılarını iptal edip tekrar dene.');
    try {
      await db().run('INSERT INTO friendships (requester_id, addressee_id) VALUES (?, ?)', me, target.id);
    } catch (err) {
      if (!/unique|duplicate key/i.test(String(err.message))) throw err;
    }
    res.status(201).json({ status: 'pending', user: person });
  });

  async function requestFor(req, role) {
    const row = await db().get('SELECT * FROM friendships WHERE id = ?', intParam(req.params.id));
    if (!row || row.status !== 'pending' || row[role] !== req.user.id) throw new HttpError(404, 'Arkadaşlık isteği bulunamadı.');
    return row;
  }
  app.post('/api/friends/requests/:id/accept', async (req, res) => {
    const row = await requestFor(req, 'addressee_id');
    await db().run("UPDATE friendships SET status = 'accepted', responded_at = CURRENT_TIMESTAMP WHERE id = ?", row.id);
    const u = await db().get('SELECT id, name, member_no FROM users WHERE id = ?', row.requester_id);
    res.json({ status: 'accepted', user: u });
  });
  app.post('/api/friends/requests/:id/decline', async (req, res) => {
    const row = await requestFor(req, 'addressee_id');
    await db().run('DELETE FROM friendships WHERE id = ?', row.id);
    res.json({ ok: true });
  });
  app.delete('/api/friends/requests/:id', async (req, res) => {
    const row = await requestFor(req, 'requester_id');
    await db().run('DELETE FROM friendships WHERE id = ?', row.id);
    res.json({ ok: true });
  });
  app.delete('/api/friends/:id', async (req, res) => {
    const f = await requireFriend(req.user.id, intParam(req.params.id));
    await db().run('DELETE FROM friendships WHERE id = ?', f.id);
    res.json({ ok: true });
  });

  app.get('/api/friends/:id/profile', async (req, res) => {
    const me = req.user.id;
    const id = intParam(req.params.id);
    const f = await requireFriend(me, id);
    const end = today(req);
    const [u, prof, lastSeen] = await Promise.all([
      db().get('SELECT id, name, member_no, created_at FROM users WHERE id = ?', id),
      db().get('SELECT share_meals, share_workouts, share_weight, goal, target_weight_kg FROM profiles WHERE user_id = ?', id),
      lastSeenOf([id]),
    ]);
    const share = shareOf(prof);
    const out = {
      user: { id: u.id, name: u.name, member_no: u.member_no, joined_at: isoTime(u.created_at), last_seen_at: lastSeen.get(id) ?? null },
      friends_since: isoTime(f.responded_at || f.created_at),
      share,
      goal: share.share_weight ? prof?.goal ?? null : null,
    };
    const jobs = [];
    if (share.share_meals) {
      jobs.push((async () => {
        const [day, days, dates] = await Promise.all([
          dayPayload(id, end),
          daysSummary(id, { end, days: 7 }),
          db().all('SELECT DISTINCT date FROM entries WHERE user_id = ? AND date <= ? AND date >= ? ORDER BY date DESC', id, end, addDays(end, -120)),
        ]);
        const set = new Set(dates.map((r) => r.date));
        let streak = 0;
        let d = set.has(end) ? end : addDays(end, -1);
        while (set.has(d)) {
          streak++;
          d = addDays(d, -1);
        }
        out.meals = {
          date: end,
          totals: day.totals,
          calorie_goal: day.targets?.calorie_goal ?? null,
          by_meal: day.by_meal,
          entries: day.entries.map((e) => ({ id: e.id, meal: e.meal, name: e.name, portion_label: e.portion_label ?? null, grams: e.grams, kcal: e.kcal })),
          last7: days.days,
          streak,
        };
      })());
    }
    if (share.share_workouts) {
      jobs.push((async () => {
        const [sessions, programs] = await Promise.all([
          db().all('SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 10', id),
          db().all('SELECT * FROM workout_programs WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20', id),
        ]);
        out.workouts = { sessions: sessions.map((r) => sessionOut(r)), programs: programs.map(programOut) };
        const [stepRows, goalRow] = await Promise.all([
          db().all('SELECT date, steps FROM steps WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date', id, addDays(end, -6), end),
          db().get('SELECT step_goal FROM profiles WHERE user_id = ?', id),
        ]);
        const byDate = new Map(stepRows.map((r) => [r.date, Number(r.steps)]));
        out.steps = {
          goal: Number(goalRow?.step_goal) || 10000,
          today: byDate.get(end) ?? 0,
          last7: Array.from({ length: 7 }, (_, i) => { const date = addDays(end, i - 6); return { date, steps: byDate.get(date) ?? 0 }; }),
        };
      })());
    }
    if (share.share_weight) {
      jobs.push((async () => {
        const rows = await db().all('SELECT date, weight_kg, body_fat_pct FROM body_metrics WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date', id, addDays(end, -90), end);
        const w = rows.filter((r) => r.weight_kg != null);
        out.body = {
          latest: w.length ? { date: w[w.length - 1].date, weight_kg: w[w.length - 1].weight_kg, body_fat_pct: [...rows].reverse().find((r) => r.body_fat_pct != null)?.body_fat_pct ?? null } : null,
          change_90d: w.length > 1 ? rnd(w[w.length - 1].weight_kg - w[0].weight_kg, 1) : null,
          series: w.map((r) => ({ date: r.date, weight_kg: r.weight_kg })),
          target_weight_kg: prof?.target_weight_kg ?? null,
        };
      })());
    }
    await Promise.all(jobs);
    res.json(out);
  });

  // arkadaşın paylaştığı programı kendi programlarına kopyala
  app.post('/api/friends/:id/programs/:pid/copy', async (req, res) => {
    const id = intParam(req.params.id);
    await requireFriend(req.user.id, id);
    const share = shareOf(await db().get('SELECT share_workouts FROM profiles WHERE user_id = ?', id));
    if (!share.share_workouts) throw new HttpError(403, 'Arkadaşın antrenmanlarını paylaşmıyor.');
    const row = await db().get('SELECT * FROM workout_programs WHERE id = ? AND user_id = ?', intParam(req.params.pid), id);
    if (!row) throw new HttpError(404, 'Program bulunamadı.');
    const owner = await db().get('SELECT name FROM users WHERE id = ?', id);
    const p = cleanProgram({ name: `${row.name}`.slice(0, 80), description: row.description || `${owner.name} kişisinden kopyalandı.`, days: json(row.days_json, []) });
    res.status(201).json({ program: await insertProgram(req.user.id, p) });
  });

  /* ── Sohbet ─────────────────────────────────────────────────────── */
  const messageOut = (m, me) => ({ id: m.id, mine: m.sender_id === me, body: m.body, created_at: isoTime(m.created_at), read: Boolean(m.read_at) });

  async function socialSummary(userId) {
    const [unread, pending] = await Promise.all([
      db().get('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND read_at IS NULL', userId),
      db().get("SELECT COUNT(*) AS n FROM friendships WHERE addressee_id = ? AND status = 'pending'", userId),
    ]);
    return { unread_messages: Number(unread?.n || 0), pending_requests: Number(pending?.n || 0) };
  }
  app.get('/api/social/summary', async (req, res) => res.json(await socialSummary(req.user.id)));

  app.get('/api/chat/threads', async (req, res) => {
    const me = req.user.id;
    const [rows, friends] = await Promise.all([
      db().all('SELECT id, sender_id, recipient_id, body, created_at, read_at FROM messages WHERE sender_id = ? OR recipient_id = ? ORDER BY id DESC LIMIT 3000', me, me),
      friendRows(me),
    ]);
    const accepted = friends.filter((f) => f.status === 'accepted');
    const lastSeen = await lastSeenOf(accepted.map((f) => f.uid));
    const threads = new Map();
    for (const m of rows) {
      const other = m.sender_id === me ? m.recipient_id : m.sender_id;
      let t = threads.get(other);
      if (!t) threads.set(other, (t = { last: messageOut(m, me), unread: 0 }));
      if (m.recipient_id === me && !m.read_at) t.unread++;
    }
    const list = accepted.map((f) => ({
      user: personOut(f),
      last_seen_at: lastSeen.get(f.uid) ?? null,
      last: threads.get(f.uid)?.last ?? null,
      unread: threads.get(f.uid)?.unread ?? 0,
    })).sort((a, b) => (b.last?.id ?? 0) - (a.last?.id ?? 0) || a.user.name.localeCompare(b.user.name, 'tr'));
    res.json({ threads: list });
  });

  app.get('/api/chat/:id/messages', async (req, res) => {
    const me = req.user.id;
    const other = intParam(req.params.id);
    await requireFriend(me, other);
    const after = Number(req.query.after) || 0;
    const before = Number(req.query.before) || 0;
    const pair = '((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))';
    let rows;
    let hasMore = false;
    if (after) {
      rows = await db().all(`SELECT * FROM messages WHERE ${pair} AND id > ? ORDER BY id ASC LIMIT 200`, me, other, other, me, after);
    } else {
      rows = await db().all(`SELECT * FROM messages WHERE ${pair} ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT 51`, me, other, other, me, ...(before ? [before] : []));
      hasMore = rows.length > 50;
      rows = rows.slice(0, 50).reverse();
    }
    if (rows.some((m) => m.recipient_id === me && !m.read_at)) {
      await db().run('UPDATE messages SET read_at = CURRENT_TIMESTAMP WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL', me, other);
    }
    // karşı tarafın okuduğu son mesaj (✓✓ için)
    const seen = await db().get('SELECT MAX(id) AS id FROM messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NOT NULL', me, other);
    const [u, lastSeen] = await Promise.all([db().get('SELECT id, name, member_no FROM users WHERE id = ?', other), lastSeenOf([other])]);
    res.json({
      can_send: !Number((await flagsOf(me)).chat_muted),
      friend: { ...u, last_seen_at: lastSeen.get(other) ?? null },
      messages: rows.map((m) => messageOut(m, me)),
      has_more: hasMore,
      read_up_to: seen?.id ?? null,
    });
  });

  const messageLimiter = rateLimiter({ windowMs: 60_000, max: 40, keyOf: (req) => `u${req.user?.id}`, message: 'Çok hızlı mesaj gönderiyorsun; biraz bekleyip tekrar dene.' });
  app.post('/api/chat/:id/messages', messageLimiter, async (req, res) => {
    const me = req.user.id;
    const other = intParam(req.params.id);
    await requireFriend(me, other);
    if (Number((await flagsOf(me)).chat_muted)) throw new HttpError(403, 'Mesaj gönderme özelliğin site yöneticisi tarafından kapatıldı.');
    const body = str(req.body?.body, 'Mesaj', { min: 1, max: 2000 });
    const row = await db().get('INSERT INTO messages (sender_id, recipient_id, body) VALUES (?, ?, ?) RETURNING *', me, other, body);
    res.status(201).json({ message: messageOut(row, me) });
  });

  /** Yönetim paneli için: üyenin antrenmanları, programları, arkadaşları ve mesaj sayıları (mesaj içerikleri değil) */
  async function adminOverview(userId) {
    const [sessions, programs, friends, sent, received] = await Promise.all([
      db().all('SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 30', userId),
      db().all('SELECT * FROM workout_programs WHERE user_id = ? ORDER BY updated_at DESC', userId),
      friendRows(userId),
      db().get('SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?', userId),
      db().get('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ?', userId),
    ]);
    const schedule = await scheduleFor(userId, todayLocal());
    return {
      schedule: { has_plan: schedule.has_plan, days: schedule.days.map((d) => ({ label: d.label, day_name: d.day_name, program_name: d.program_name, status: d.status })), completion: schedule.completion },
      workouts: sessions.map((r) => sessionOut(r)),
      programs: programs.map(programOut),
      friends: friends.filter((f) => f.status === 'accepted').map((f) => ({ ...personOut(f), since: isoTime(f.responded_at || f.created_at) })),
      pending_requests: friends.filter((f) => f.status === 'pending').length,
      privacy: shareOf(await db().get('SELECT share_meals, share_workouts, share_weight FROM profiles WHERE user_id = ?', userId)),
      messages: { sent: Number(sent?.n || 0), received: Number(received?.n || 0) },
    };
  }

  return { socialSummary, adminOverview, scheduleFor, logProgramDay };
}

/** Kullanıcı silinirken temizlenecek sosyal/antrenman satırları */
export const userCleanupStatements = (id) => [
  ['DELETE FROM workout_sessions WHERE user_id = ?', id],
  ['DELETE FROM workout_programs WHERE user_id = ?', id],
  ['DELETE FROM messages WHERE sender_id = ? OR recipient_id = ?', id, id],
  ['DELETE FROM friendships WHERE requester_id = ? OR addressee_id = ?', id, id],
];
