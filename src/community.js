/**
 * Topluluk: tüm üyeler listesi (çevrimiçi durumu, arkadaş ekleme), herkese duyuru ve yönetici banı.
 */
const ONLINE_MS = 3 * 60_000; // son 3 dakikada sinyal geldiyse çevrimiçi

export function registerCommunityRoutes(app, h) {
  const { getDb, HttpError, bad, str, isoTime, clock, requireAdmin, isAdminUser, LOCAL_USER_EMAIL, broadcastTelegram } = h;
  const db = () => getDb();
  const intParam = (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, 'Bulunamadı.');
    return n;
  };

  async function onlineCount() {
    const row = await db().get(`
      SELECT COUNT(*) AS n FROM users u
      WHERE u.banned_at IS NULL AND u.email <> ?
        AND (SELECT MAX(a.last_ping) FROM activity a WHERE a.user_id = u.id) >= ?`, LOCAL_USER_EMAIL, clock() - ONLINE_MS);
    return Number(row?.n || 0);
  }

  /* ── Tüm üyeler ─────────────────────────────────────────────────── */
  app.get('/api/users', async (req, res) => {
    const me = req.user.id;
    const [rows, rels] = await Promise.all([
      db().all(`
        SELECT u.id, u.name, u.member_no, (SELECT MAX(a.last_ping) FROM activity a WHERE a.user_id = u.id) AS last_ping
        FROM users u WHERE u.banned_at IS NULL AND u.email <> ? ORDER BY u.member_no`, LOCAL_USER_EMAIL),
      db().all('SELECT id, requester_id, addressee_id, status FROM friendships WHERE requester_id = ? OR addressee_id = ?', me, me),
    ]);
    const relBy = new Map();
    for (const f of rels) {
      const other = f.requester_id === me ? f.addressee_id : f.requester_id;
      relBy.set(other, f.status === 'accepted' ? { relation: 'friend' } : { relation: f.requester_id === me ? 'outgoing' : 'incoming', request_id: f.id });
    }
    const now = clock();
    const users = rows.map((u) => ({
      id: u.id,
      name: u.name,
      member_no: u.member_no,
      me: u.id === me,
      online: Boolean(u.last_ping) && now - Number(u.last_ping) < ONLINE_MS,
      relation: u.id === me ? 'me' : relBy.get(u.id)?.relation ?? null,
      request_id: relBy.get(u.id)?.request_id ?? null,
    }));
    res.json({ users, online_count: users.filter((u) => u.online).length, total: users.length });
  });

  app.get('/api/users/online', async (_req, res) => res.json({ online_count: await onlineCount() }));

  /* ── Duyurular ──────────────────────────────────────────────────── */
  const annOut = (a) => ({ id: a.id, body: a.body, created_at: isoTime(a.created_at), active: Boolean(Number(a.active)) });

  app.get('/api/announcements/current', async (req, res) => {
    const row = await db().get(`
      SELECT a.* FROM announcements a
      WHERE a.active = 1 AND NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.user_id = ? AND r.announcement_id = a.id)
      ORDER BY a.id DESC LIMIT 1`, req.user.id);
    res.json({ announcement: row ? annOut(row) : null });
  });

  app.post('/api/announcements/:id/dismiss', async (req, res) => {
    const id = intParam(req.params.id);
    await db().run('INSERT INTO announcement_reads (user_id, announcement_id) VALUES (?, ?) ON CONFLICT DO NOTHING', req.user.id, id);
    res.json({ ok: true });
  });

  app.get('/api/admin/announcements', requireAdmin, async (_req, res) => {
    const rows = await db().all(`
      SELECT a.*, (SELECT COUNT(*) FROM announcement_reads r WHERE r.announcement_id = a.id) AS reads
      FROM announcements a ORDER BY a.id DESC LIMIT 50`);
    res.json({ announcements: rows.map((a) => ({ ...annOut(a), reads: Number(a.reads || 0) })) });
  });

  app.post('/api/admin/announcements', requireAdmin, async (req, res) => {
    const body = str(req.body?.body, 'Duyuru', { min: 2, max: 1000 });
    const row = await db().get('INSERT INTO announcements (author_id, body) VALUES (?, ?) RETURNING *', req.user.id, body);
    let telegramSent = 0;
    if (req.body?.telegram === true && broadcastTelegram) telegramSent = await broadcastTelegram(`📣 Duyuru\n\n${body}`);
    res.status(201).json({ announcement: annOut(row), telegram_sent: telegramSent });
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, async (req, res) => {
    await db().run('UPDATE announcements SET active = 0 WHERE id = ?', intParam(req.params.id));
    res.json({ ok: true });
  });

  /* ── Ban ────────────────────────────────────────────────────────── */
  async function targetUser(req) {
    const u = await db().get('SELECT id, email, name, member_no, banned_at FROM users WHERE id = ?', intParam(req.params.id));
    if (!u) throw new HttpError(404, 'Üye bulunamadı.');
    return u;
  }

  app.post('/api/admin/users/:id/ban', requireAdmin, async (req, res) => {
    const u = await targetUser(req);
    if (u.id === req.user.id) throw bad('Kendini banlayamazsın.');
    if (isAdminUser(u)) throw bad('Yönetici banlanamaz.');
    const reason = str(req.body?.reason ?? '', 'Sebep', { max: 300 }) || null;
    await db().batch([
      ['UPDATE users SET banned_at = ?, ban_reason = ? WHERE id = ?', new Date(clock()).toISOString(), reason, u.id],
      ['DELETE FROM sessions WHERE user_id = ?', u.id], // tüm cihazlardan çıkış
    ]);
    res.json({ ok: true, banned: true });
  });

  app.post('/api/admin/users/:id/unban', requireAdmin, async (req, res) => {
    const u = await targetUser(req);
    await db().run('UPDATE users SET banned_at = NULL, ban_reason = NULL WHERE id = ?', u.id);
    res.json({ ok: true, banned: false });
  });

  return { onlineCount };
}

export const communityCleanupStatements = (id) => [['DELETE FROM announcement_reads WHERE user_id = ?', id]];
