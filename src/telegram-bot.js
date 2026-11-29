/**
 * Telegram botu:
 *  - Profil'den hesap bağlama (t.me/<bot>?start=<tek kullanımlık kod>)
 *  - Her gece (Vercel Cron, 23:59 Türkiye saati) "Bugün kaç adım attın?" sorusu.
 *    Cevap ne zaman yazılırsa yazılsın, sorunun sorulduğu güne kaydedilir
 *    (ör. 1 Ocak 23:59'da sorulan soruya 2 Ocak sabahı cevap verilse de 1 Ocak'a yazılır).
 *  - "Bugünkü programım": haftalık plandaki günün antrenmanı
 *  - /adim 8500: bugünün adımı
 */
import crypto from 'node:crypto';
import { addDays } from './analytics.js';

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const LINK_TTL_MS = 15 * 60_000;
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const trDate = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const n0 = (v) => Math.round(v).toLocaleString('tr-TR');

const BTN_PROGRAM = '📋 Bugünkü programım';
const BTN_STEPS = '👣 Adım gir';
const BTN_HELP = '❓ Yardım';
const KEYBOARD = { keyboard: [[{ text: BTN_PROGRAM }, { text: BTN_STEPS }], [{ text: BTN_HELP }]], resize_keyboard: true, is_persistent: true };

const HELP = [
  'FitTakip botu 🤖',
  '',
  `${BTN_PROGRAM} — bugün hangi antrenmanı yapacağını gösterir (haftalık planından).`,
  `${BTN_STEPS} — bugünün adım sayısını sorar.`,
  '/adim 8500 — bugüne 8.500 adım yazar.',
  '',
  'Her gece 23:59\'da günün adımını soracağım. Sadece sayıyı yazman yeterli (ör. 8500). Sabah yazsan da sorduğum güne kaydedilir.',
  '/durdur — gece sorusunu kapatır, /baslat — yeniden açar.',
].join('\n');

/** "8500", "8.500", "8 500", "8,500 adım" → 8500 */
export function parseStepCount(text) {
  const m = /^\s*(\d{1,3}(?:[.,\s]\d{3})+|\d{1,6})\s*(?:adım|adim)?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  return Number(m[1].replace(/[.,\s]/g, ''));
}

export function registerTelegramRoutes(app, h) {
  const { getDb, HttpError, bad, clock, telegram, requireAdmin, scheduleFor, timeZone = 'Europe/Istanbul' } = h;
  const db = () => getDb();
  const webhookSecret = h.webhookSecret || (telegram.enabled && h.token ? sha256(`webhook:${h.token}`).slice(0, 48) : null);
  const cronSecret = h.cronSecret || null;

  /** Türkiye saatine göre bugünün tarihi (sunucu UTC'de çalışsa bile) */
  const todayTz = () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(clock()));

  let botNamePromise = null;
  const botUsername = () => {
    if (h.botUsername) return Promise.resolve(h.botUsername);
    if (!telegram.enabled) return Promise.resolve(null);
    if (!botNamePromise) botNamePromise = telegram.call('getMe').then((me) => me.username).catch((err) => { botNamePromise = null; throw err; });
    return botNamePromise;
  };
  const send = (chatId, text, extra = {}) => telegram.call('sendMessage', { chat_id: chatId, text, reply_markup: KEYBOARD, ...extra });

  /* ── Uygulama tarafı: bağla / durum / ayarlar ──────────────────── */
  app.get('/api/telegram/status', async (req, res) => {
    const u = await db().get('SELECT telegram_chat_id, telegram_username, telegram_linked_at, telegram_steps_reminder FROM users WHERE id = ?', req.user.id);
    res.json({
      enabled: telegram.enabled,
      bot_username: telegram.enabled ? await botUsername().catch(() => null) : null,
      linked: Boolean(u?.telegram_chat_id),
      username: u?.telegram_username ?? null,
      linked_at: u?.telegram_linked_at ?? null,
      steps_reminder: Number(u?.telegram_steps_reminder ?? 1) === 1,
    });
  });

  app.post('/api/telegram/link', async (req, res) => {
    if (!telegram.enabled) throw new HttpError(503, 'Telegram botu henüz ayarlanmadı.');
    const name = await botUsername().catch(() => null);
    if (!name) throw new HttpError(503, 'Telegram botuna ulaşılamadı. Biraz sonra tekrar dene.');
    const token = crypto.randomBytes(24).toString('base64url');
    const expires = clock() + LINK_TTL_MS;
    await db().batch([
      ['DELETE FROM telegram_links WHERE user_id = ? OR expires_at < ?', req.user.id, clock()],
      ['INSERT INTO telegram_links (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), req.user.id, expires],
    ]);
    res.json({ url: `https://t.me/${name}?start=${token}`, expires_at: new Date(expires).toISOString() });
  });

  app.delete('/api/telegram/link', async (req, res) => {
    await db().run('UPDATE users SET telegram_chat_id = NULL, telegram_username = NULL, telegram_linked_at = NULL WHERE id = ?', req.user.id);
    res.json({ ok: true });
  });

  app.put('/api/telegram/settings', async (req, res) => {
    if (typeof req.body?.steps_reminder !== 'boolean') throw bad('Ayar geçersiz.');
    await db().run('UPDATE users SET telegram_steps_reminder = ? WHERE id = ?', req.body.steps_reminder ? 1 : 0, req.user.id);
    res.json({ steps_reminder: req.body.steps_reminder });
  });

  /* ── Adım kaydı ve sorular ─────────────────────────────────────── */
  async function saveSteps(userId, date, steps) {
    if (steps === 0) await db().run('DELETE FROM steps WHERE user_id = ? AND date = ?', userId, date);
    else {
      await db().run(`
        INSERT INTO steps (user_id, date, steps, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT (user_id, date) DO UPDATE SET steps = excluded.steps, updated_at = CURRENT_TIMESTAMP`, userId, date, steps);
    }
    const goal = Number((await db().get('SELECT step_goal FROM profiles WHERE user_id = ?', userId))?.step_goal) || 10000;
    const pct = Math.round((steps / goal) * 100);
    return `✅ ${trDate(date)}: ${n0(steps)} adım kaydedildi.\nHedefin ${n0(goal)} adım → %${pct}${steps >= goal ? ' 🎯 Hedefe ulaştın!' : ''}`;
  }

  /** Bir günün adım sorusunu gönderir (aynı gün için ikinci kez sormaz) */
  async function askSteps(user, date, { force = false } = {}) {
    const claimed = await db().get(
      'INSERT INTO telegram_prompts (user_id, kind, date) VALUES (?, ?, ?) ON CONFLICT (user_id, kind, date) DO NOTHING RETURNING id',
      user.id, 'steps', date,
    );
    let promptId = claimed?.id;
    if (!promptId) {
      if (!force) return 'skipped';
      promptId = (await db().get("SELECT id FROM telegram_prompts WHERE user_id = ? AND kind = 'steps' AND date = ?", user.id, date)).id;
      await db().run('UPDATE telegram_prompts SET answered_at = NULL WHERE id = ?', promptId);
    }
    const existing = await db().get('SELECT steps FROM steps WHERE user_id = ? AND date = ?', user.id, date);
    const first = String(user.name || '').split(' ')[0];
    const text = existing
      ? `🌙 ${first}, ${trDate(date)} için ${n0(existing.steps)} adım girmişsin 👍\nDeğiştirmek istersen yeni sayıyı yaz.`
      : `🌙 İyi geceler ${first}! ${trDate(date)} günü kaç adım attın?\n\nSadece sayıyı yaz (ör. 8500). Sabah yazsan da ${trDate(date)} gününe kaydedilir.`;
    try {
      const msg = await send(user.telegram_chat_id, text, { reply_markup: { force_reply: true, input_field_placeholder: 'ör. 8500' } });
      await db().run('UPDATE telegram_prompts SET message_id = ? WHERE id = ?', msg?.message_id ?? null, promptId);
      return 'sent';
    } catch (err) {
      await db().run('DELETE FROM telegram_prompts WHERE id = ?', promptId);
      // kullanıcı botu engellediyse bağlantıyı kaldır
      if (err.code === 403) await db().run('UPDATE users SET telegram_chat_id = NULL WHERE id = ?', user.id);
      return 'failed';
    }
  }

  /** Cevabın hangi güne ait olduğunu bulur: yanıtlanan soru → bekleyen son soru (7 gün) → bugün */
  async function promptFor(userId, replyToId) {
    if (replyToId) {
      const p = await db().get("SELECT id, date FROM telegram_prompts WHERE user_id = ? AND kind = 'steps' AND message_id = ?", userId, replyToId);
      if (p) return p;
    }
    return db().get(
      "SELECT id, date FROM telegram_prompts WHERE user_id = ? AND kind = 'steps' AND answered_at IS NULL AND date >= ? ORDER BY date DESC, id DESC LIMIT 1",
      userId, addDays(todayTz(), -7),
    );
  }

  async function programText(user) {
    const today = todayTz();
    const s = await scheduleFor(user.id, today);
    if (!s.has_plan) return 'Haftalık planın yok 🤷\nUygulamada Antrenman → "Haftalık planın" bölümünden hangi gün hangi antrenmanı yapacağını seçebilirsin.';
    const d = s.days.find((x) => x.date === today);
    if (!d?.program_id) {
      const next = s.next;
      return `😴 Bugün (${WEEKDAYS[d.weekday]}) dinlenme günü.${next ? `\nSıradaki: ${WEEKDAYS[next.weekday]} · ${next.day_name} (${next.program_name})` : ''}`;
    }
    const row = await db().get('SELECT days_json FROM workout_programs WHERE id = ? AND user_id = ?', d.program_id, user.id);
    const day = row ? JSON.parse(row.days_json)[d.day_index] : null;
    const lines = (day?.exercises || []).map((e) => `• ${e.name} — ${e.warmup_sets ? `${e.warmup_sets} ısınma + ` : ''}${e.sets}×${e.reps}${e.weight_kg ? ` @ ${String(e.weight_kg).replace('.', ',')} kg` : ''}`);
    return [
      d.done ? '✅ Bugünkü antrenmanı tamamladın, eline sağlık!' : `📋 Bugün (${WEEKDAYS[d.weekday]})`,
      `${d.day_name} — ${d.program_name}`,
      '',
      ...lines,
      '',
      d.done ? '' : 'Bitirince uygulamada Antrenman → Kaydet ile işaretlemeyi unutma 💪',
    ].join('\n').trim();
  }

  async function link(chatId, from, token) {
    const row = await db().get('SELECT user_id, expires_at FROM telegram_links WHERE token_hash = ?', sha256(token));
    if (!row || Number(row.expires_at) < clock()) {
      return send(chatId, 'Bu bağlantı kodunun süresi dolmuş ⏳\nUygulamada Profil → "Telegram\'ı bağla" düğmesine tekrar bas.', { reply_markup: { remove_keyboard: true } });
    }
    const user = await db().get('SELECT id, name, member_no, banned_at FROM users WHERE id = ?', row.user_id);
    if (!user || user.banned_at) return send(chatId, 'Bu hesap kullanılamıyor.', { reply_markup: { remove_keyboard: true } });
    await db().batch([
      ['UPDATE users SET telegram_chat_id = NULL, telegram_username = NULL, telegram_linked_at = NULL WHERE telegram_chat_id = ? AND id <> ?', chatId, user.id],
      ['UPDATE users SET telegram_chat_id = ?, telegram_username = ?, telegram_linked_at = ? WHERE id = ?', chatId, from?.username ? String(from.username).slice(0, 64) : null, new Date(clock()).toISOString(), user.id],
      ['DELETE FROM telegram_links WHERE user_id = ?', user.id],
    ]);
    return send(chatId, `✅ Hesabın bağlandı: ${user.name} (#${String(user.member_no).padStart(3, '0')})\n\n${HELP}`);
  }

  async function handleUpdate(update) {
    const msg = update?.message || update?.edited_message;
    if (!msg?.chat?.id || msg.chat.type !== 'private') return;
    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();
    if (!text) return;
    const start = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{10,64}))?$/.exec(text);
    if (start?.[1]) {
      await link(chatId, msg.from, start[1]);
      return;
    }
    const user = await db().get('SELECT id, name, member_no, banned_at, telegram_chat_id FROM users WHERE telegram_chat_id = ?', chatId);
    if (!user) {
      await send(chatId, 'Merhaba! 👋 Bu botu kullanmak için FitTakip uygulamasında Profil → "Telegram\'ı bağla" düğmesine bas.', { reply_markup: { remove_keyboard: true } });
      return;
    }
    if (user.banned_at) {
      await send(chatId, 'Hesabın askıya alınmış.', { reply_markup: { remove_keyboard: true } });
      return;
    }
    if (/^\/start\b|^\/yardim\b|^\/help\b/i.test(text) || text === BTN_HELP) {
      await send(chatId, HELP);
      return;
    }
    if (/^\/program\b|^\/bugun\b/i.test(text) || text === BTN_PROGRAM) {
      await send(chatId, await programText(user));
      return;
    }
    if (/^\/durdur\b/i.test(text)) {
      await db().run('UPDATE users SET telegram_steps_reminder = 0 WHERE id = ?', user.id);
      await send(chatId, 'Tamam, gece adım sorusunu kapattım. Açmak için /baslat yaz.');
      return;
    }
    if (/^\/baslat\b/i.test(text)) {
      await db().run('UPDATE users SET telegram_steps_reminder = 1 WHERE id = ?', user.id);
      await send(chatId, 'Gece adım sorusu açık 👍 Her gece 23:59\'da soracağım.');
      return;
    }
    const cmd = /^\/ad[iı]m\b\s*(.*)$/i.exec(text);
    if (cmd || text === BTN_STEPS) {
      const n = cmd ? parseStepCount(cmd[1]) : null;
      if (n === null) {
        await askSteps(user, todayTz(), { force: true });
        return;
      }
      if (n > 150000) {
        await send(chatId, 'Bu sayı çok büyük görünüyor 🤔 Günlük adım en fazla 150.000 olabilir.');
        return;
      }
      await send(chatId, await saveSteps(user.id, todayTz(), n));
      return;
    }
    const n = parseStepCount(text);
    if (n !== null) {
      if (n > 150000) {
        await send(chatId, 'Bu sayı çok büyük görünüyor 🤔 Günlük adım en fazla 150.000 olabilir.');
        return;
      }
      const prompt = await promptFor(user.id, msg.reply_to_message?.message_id);
      const date = prompt?.date ?? todayTz();
      const reply = await saveSteps(user.id, date, n);
      if (prompt) await db().run('UPDATE telegram_prompts SET answered_at = CURRENT_TIMESTAMP WHERE id = ?', prompt.id);
      await send(chatId, reply);
      return;
    }
    await send(chatId, `Bunu anlayamadım 🤔\nAdım için sadece sayıyı yaz (ör. 8500) ya da aşağıdaki düğmeleri kullan.\n\n${HELP}`);
  }

  // Telegram buraya mesaj gönderir (giriş gerektirmez; gizli başlıkla doğrulanır)
  app.post('/api/telegram/webhook', async (req, res) => {
    if (!telegram.enabled) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!webhookSecret || req.get('x-telegram-bot-api-secret-token') !== webhookSecret) return res.status(401).json({ error: 'Yetkisiz.' });
    try {
      await handleUpdate(req.body);
    } catch (err) {
      console.error('Telegram güncellemesi işlenemedi:', err);
    }
    res.json({ ok: true }); // Telegram aynı mesajı tekrar tekrar göndermesin diye her zaman 200
  });

  /** Gece adım sorusu: Vercel Cron her gün 20:59 UTC'de (Türkiye 23:59) çağırır */
  async function nightlyAsk() {
    const date = todayTz();
    const users = await db().all('SELECT id, name, telegram_chat_id FROM users WHERE telegram_chat_id IS NOT NULL AND banned_at IS NULL AND telegram_steps_reminder = 1');
    const out = { date, sent: 0, skipped: 0, failed: 0 };
    for (const u of users) out[await askSteps(u, date)]++;
    return out;
  }

  app.get('/api/telegram/cron', async (req, res) => {
    if (!cronSecret || req.get('authorization') !== `Bearer ${cronSecret}`) return res.status(401).json({ error: 'Yetkisiz.' });
    if (!telegram.enabled) return res.json({ skipped: 'Telegram kapalı' });
    res.json(await nightlyAsk());
  });

  /** Herkese (Telegram'ı bağlı, banlı olmayan) mesaj; gönderilen kişi sayısını döner */
  async function broadcast(text) {
    if (!telegram.enabled) return 0;
    const users = await db().all('SELECT telegram_chat_id FROM users WHERE telegram_chat_id IS NOT NULL AND banned_at IS NULL');
    let sent = 0;
    for (const u of users) {
      try {
        await send(u.telegram_chat_id, text);
        sent++;
      } catch { /* engellenmiş sohbetler atlanır */ }
    }
    return sent;
  }

  /* ── Yönetim: kurulum ve deneme ─────────────────────────────────── */
  app.get('/api/admin/telegram', requireAdmin, async (_req, res) => {
    const linked = await db().get('SELECT COUNT(*) AS n FROM users WHERE telegram_chat_id IS NOT NULL');
    let webhook = null;
    let botName = null;
    if (telegram.enabled) {
      botName = await botUsername().catch(() => null);
      webhook = await telegram.call('getWebhookInfo').catch((err) => ({ error: err.message }));
    }
    res.json({
      enabled: telegram.enabled,
      bot_username: botName,
      cron_ready: Boolean(cronSecret),
      linked_users: Number(linked?.n || 0),
      webhook: webhook && { url: webhook.url || '', pending: webhook.pending_update_count ?? 0, last_error: webhook.last_error_message || webhook.error || null },
      time_zone: timeZone,
    });
  });

  app.post('/api/admin/telegram/setup', requireAdmin, async (req, res) => {
    if (!telegram.enabled) throw new HttpError(503, 'Önce Vercel\'de TELEGRAM_BOT_TOKEN ayarla.');
    const base = `${req.protocol}://${req.get('host')}`;
    const url = `${base}/api/telegram/webhook`;
    await telegram.call('setWebhook', { url, secret_token: webhookSecret, allowed_updates: ['message', 'edited_message'], drop_pending_updates: true });
    await telegram.call('setMyCommands', {
      commands: [
        { command: 'program', description: 'Bugünkü antrenman programım' },
        { command: 'adim', description: 'Bugünün adımını yaz (ör. /adim 8500)' },
        { command: 'yardim', description: 'Yardım' },
        { command: 'durdur', description: 'Gece adım sorusunu kapat' },
        { command: 'baslat', description: 'Gece adım sorusunu aç' },
      ],
    }).catch(() => {});
    res.json({ ok: true, url });
  });

  // yönetici kendi Telegram'ına gece sorusunu şimdi göndererek dener
  app.post('/api/admin/telegram/test', requireAdmin, async (req, res) => {
    const me = await db().get('SELECT id, name, telegram_chat_id FROM users WHERE id = ?', req.user.id);
    if (!me?.telegram_chat_id) throw bad('Önce Profil\'den kendi Telegram\'ını bağla.');
    res.json({ result: await askSteps(me, todayTz(), { force: true }) });
  });

  return { broadcast, nightlyAsk, handleUpdate, todayTz };
}

export const telegramCleanupStatements = (id) => [
  ['DELETE FROM telegram_links WHERE user_id = ?', id],
  ['DELETE FROM telegram_prompts WHERE user_id = ?', id],
];
