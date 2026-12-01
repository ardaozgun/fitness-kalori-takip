/**
 * Telegram botu:
 *  - Profil'den hesap bağlama (t.me/<bot>?start=<tek kullanımlık kod>)
 *  - Her gece (Vercel Cron, 23:59 Türkiye saati) "Bugün kaç adım attın?" sorusu.
 *    Cevap ne zaman yazılırsa yazılsın, sorunun sorulduğu güne kaydedilir.
 *  - 📋 Bugünkü programım: günün antrenmanı + programdaki günlerin düğmeleri (dokununca bugüne kaydedilir)
 *  - ⚖️ Kilo, 🍽️ Yemek ekle (isim yaz ya da barkod tara: numara ya da barkod fotoğrafı), ⭐ Menülerim, 👣 Adım
 */
import crypto from 'node:crypto';
import { addDays } from './analytics.js';
import { decodeBarcodeFromJpeg } from './barcode-decode.js';
import { cleanBarcode, validBarcode } from './products.js';

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
/** Sabit zamanlı metin karşılaştırması (gizli anahtarlar için; uzunluk farkını da sızdırmaz) */
const secretEquals = (a, b) => {
  const x = sha256(String(a ?? ''));
  const y = sha256(String(b ?? ''));
  return crypto.timingSafeEqual(Buffer.from(x), Buffer.from(y));
};
const LINK_TTL_MS = 15 * 60_000;
const ASK_TTL_MS = 2 * 60 * 60_000; // kilo/yemek sorusunun cevabı 2 saat beklenir
const PENDING_TTL_MS = 24 * 60 * 60_000; // yemek önizlemesi düğmeleri 24 saat geçerli
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const MEAL_LABEL = { breakfast: 'Sabah', lunch: 'Öğlen', dinner: 'Akşam', snack: 'Diğer' };
const trDate = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const n0 = (v) => Math.round(v).toLocaleString('tr-TR');
const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR');
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

const BTN_PROGRAM = '📋 Bugünkü programım';
const BTN_STEPS = '👣 Adım';
const BTN_WEIGHT = '⚖️ Kilo';
const BTN_FOOD = '🍽️ Yemek ekle';
const BTN_MENUS = '⭐ Menülerim';
const BTN_HELP = '❓ Yardım';
const BTN_CALORIES = '🔥 Bugünkü kalorim';
const BTN_PHOTO = '📸 Form fotoğrafı';
const POSE_LABEL = { front: 'Ön', side: 'Yan', back: 'Arka', other: 'Diğer' };
const PHOTO_MAX_BYTES = 1_500_000;
const BARCODE_PHOTO_MAX_BYTES = 5_000_000;
const THUMB_MAX_BYTES = 110_000;
const OLD_BTN_STEPS = '👣 Adım gir';
const KEYBOARD = {
  keyboard: [[{ text: BTN_PROGRAM }], [{ text: BTN_CALORIES }, { text: BTN_FOOD }], [{ text: BTN_MENUS }, { text: BTN_WEIGHT }], [{ text: BTN_STEPS }, { text: BTN_PHOTO }], [{ text: BTN_HELP }]],
  resize_keyboard: true,
  is_persistent: true,
};

export const BOT_COMMANDS = [
  { command: 'program', description: 'Bugünkü antrenmanım — dokun, kaydedeyim' },
  { command: 'kalori', description: 'Bugün aldığım kalori ve öğünlerim' },
  { command: 'yemek', description: 'Yemek ekle: isim yaz ya da barkod tara' },
  { command: 'menuler', description: 'Kayıtlı menülerimden ekle' },
  { command: 'kilo', description: 'Bugünkü kilomu yaz (ör. /kilo 82,4)' },
  { command: 'adim', description: 'Bugünkü adımımı yaz (ör. /adim 8500)' },
  { command: 'foto', description: 'Güncel form fotoğrafı gönder' },
  { command: 'yardim', description: 'Yardım' },
  { command: 'durdur', description: 'Gece adım sorusunu kapat' },
  { command: 'baslat', description: 'Gece adım sorusunu aç' },
];

const HELP = [
  'FitTakip botu 🤖',
  '',
  `${BTN_PROGRAM} (/program) — bugünkü antrenmanın. Programındaki günler (ör. İtiş, Çekiş, Bacak) düğme olarak gelir; yaptığına dokun, bugüne kaydedeyim.`,
  `${BTN_CALORIES} (/kalori) — bugün aldığın kalori, kalan, makrolar ve öğün öğün yediklerin.`,
  `${BTN_FOOD} (/yemek) — "50 gr yulaf, 1 muz" yaz ya da paketli ürünün barkodunu tara: barkodun fotoğrafını gönder veya altındaki numarayı yaz. Öğünü seç, ekleyeyim.`,
  `${BTN_MENUS} (/menuler) — kayıtlı menülerinden tek dokunuşla ekle.`,
  `${BTN_WEIGHT} (/kilo 82,4) — bugünkü kilon.`,
  `${BTN_STEPS} (/adim 8500) — bugünkü adımın.`,
  `${BTN_PHOTO} (/foto) — fotoğrafını gönder, pozunu seç; Form fotoğrafları'na kaydedeyim (yalnızca sen görürsün).`,
  '',
  'Her gece 23:59\'da günün adımını soracağım. Sadece sayıyı yaz; sabah yazsan da sorduğum güne kaydedilir.',
  '/durdur — gece sorusunu kapatır, /baslat — yeniden açar.',
].join('\n');

/** "8500", "8.500", "8 500", "8,500 adım" → 8500 */
export function parseStepCount(text) {
  const m = /^\s*(\d{1,3}(?:[.,\s]\d{3})+|\d{1,6})\s*(?:adım|adim)?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  return Number(m[1].replace(/[.,\s]/g, ''));
}
/** "82,4", "82.4 kg", "82 kilo" → 82.4 */
export function parseWeight(text) {
  const m = /^\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilo)?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return v >= 20 && v <= 400 ? v : null;
}

export function registerTelegramRoutes(app, h) {
  const { getDb, HttpError, bad, clock, telegram, requireAdmin, scheduleFor, timeZone = 'Europe/Istanbul' } = h;
  const db = () => getDb();
  const webhookSecret = h.webhookSecret || (telegram.enabled && h.token ? sha256(`webhook:${h.token}`).slice(0, 48) : null);
  const cronSecret = h.cronSecret || null;

  /** Türkiye saatine göre bugünün tarihi ve saati (sunucu UTC'de çalışsa bile) */
  const todayTz = () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(clock()));
  const hourTz = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(new Date(clock())));
  const mealForNow = () => {
    const hr = hourTz();
    return hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : hr < 21 ? 'dinner' : 'snack';
  };

  let botNamePromise = null;
  const botUsername = () => {
    if (h.botUsername) return Promise.resolve(h.botUsername);
    if (!telegram.enabled) return Promise.resolve(null);
    if (!botNamePromise) botNamePromise = telegram.call('getMe').then((me) => me.username).catch((err) => { botNamePromise = null; throw err; });
    return botNamePromise;
  };
  const send = (chatId, text, extra = {}) => telegram.call('sendMessage', { chat_id: chatId, text, reply_markup: KEYBOARD, ...extra });
  const edit = (chatId, messageId, text, markup) => telegram.call('editMessageText', { chat_id: chatId, message_id: messageId, text, ...(markup ? { reply_markup: markup } : {}) });
  const inline = (rows) => ({ inline_keyboard: rows });
  const mealButtons = (prefix, suggested) => inline([
    ['breakfast', 'lunch'].map((m) => ({ text: `${m === suggested ? '✓ ' : ''}${MEAL_LABEL[m]}`, callback_data: `${prefix}:${m}` })),
    ['dinner', 'snack'].map((m) => ({ text: `${m === suggested ? '✓ ' : ''}${MEAL_LABEL[m]}`, callback_data: `${prefix}:${m}` })),
    [{ text: 'İptal', callback_data: 'x' }],
  ]);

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

  /* ── Sorular (adım / kilo / yemek) ─────────────────────────────── */
  /** Soruyu kaydeder; aynı gün aynı soru varsa (force ile) yeniden açar. Prompt id ya da null döner. */
  async function openPrompt(userId, kind, date, { force = false, expiresAt = null, ref = null } = {}) {
    const claimed = await db().get(
      'INSERT INTO telegram_prompts (user_id, kind, date, expires_at, ref) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, kind, date) DO NOTHING RETURNING id',
      userId, kind, date, expiresAt, ref,
    );
    if (claimed?.id) return claimed.id;
    if (!force) return null;
    const row = await db().get('SELECT id FROM telegram_prompts WHERE user_id = ? AND kind = ? AND date = ?', userId, kind, date);
    await db().run('UPDATE telegram_prompts SET answered_at = NULL, expires_at = ?, message_id = NULL, ref = ? WHERE id = ?', expiresAt, ref, row.id);
    return row.id;
  }
  async function sendPrompt(user, promptId, text, placeholder) {
    try {
      const msg = await send(user.telegram_chat_id, text, { reply_markup: { force_reply: true, input_field_placeholder: placeholder } });
      await db().run('UPDATE telegram_prompts SET message_id = ? WHERE id = ?', msg?.message_id ?? null, promptId);
      return 'sent';
    } catch (err) {
      await db().run('DELETE FROM telegram_prompts WHERE id = ?', promptId);
      if (err.code === 403) await db().run('UPDATE users SET telegram_chat_id = NULL WHERE id = ?', user.id); // bot engellendi
      return 'failed';
    }
  }

  /** Günün adım sorusu (aynı gün için ikinci kez sormaz) */
  async function askSteps(user, date, { force = false } = {}) {
    const promptId = await openPrompt(user.id, 'steps', date, { force });
    if (!promptId) return 'skipped';
    const existing = await db().get('SELECT steps FROM steps WHERE user_id = ? AND date = ?', user.id, date);
    const first = String(user.name || '').split(' ')[0];
    const text = existing
      ? `🌙 ${first}, ${trDate(date)} için ${n0(existing.steps)} adım girmişsin 👍\nDeğiştirmek istersen yeni sayıyı yaz.`
      : `🌙 İyi geceler ${first}! ${trDate(date)} günü kaç adım attın?\n\nSadece sayıyı yaz (ör. 8500). Sabah yazsan da ${trDate(date)} gününe kaydedilir.`;
    return sendPrompt(user, promptId, text, 'ör. 8500');
  }
  async function askWeight(user) {
    const date = todayTz();
    const promptId = await openPrompt(user.id, 'weight', date, { force: true, expiresAt: clock() + ASK_TTL_MS });
    const prev = await db().get('SELECT date, weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL ORDER BY date DESC LIMIT 1', user.id);
    return sendPrompt(user, promptId, `⚖️ Bugünkü kilon kaç?${prev ? ` (son: ${n1(prev.weight_kg)} kg, ${trDate(prev.date)})` : ''}\nÖrn. 82,4`, 'ör. 82,4');
  }
  async function askFood(user) {
    const promptId = await openPrompt(user.id, 'food', todayTz(), { force: true, expiresAt: clock() + ASK_TTL_MS });
    return sendPrompt(user, promptId, [
      '🍽️ Ne yedin?',
      '',
      '✍️ İsim yaz: miktarlarıyla, ör. "2 yumurta, 2 dilim ekmek, 1 bardak çay"',
      '📦 ya da barkod tara: paketin arkasındaki barkodun fotoğrafını gönder (📎 → Kamera) ya da altındaki numarayı yaz.',
    ].join('\n'), 'ör. 2 yumurta ya da barkod numarası');
  }

  /** Cevabın hangi soruya ait olduğunu bulur: yanıtlanan mesaj → bekleyen en son soru → yok */
  async function pendingPrompt(userId, replyToId) {
    if (replyToId) {
      const p = await db().get('SELECT id, kind, date, ref FROM telegram_prompts WHERE user_id = ? AND message_id = ?', userId, replyToId);
      if (p) return p;
    }
    return db().get(
      `SELECT id, kind, date, ref FROM telegram_prompts
       WHERE user_id = ? AND answered_at IS NULL AND ((kind = 'steps' AND date >= ?) OR (kind <> 'steps' AND expires_at >= ?))
       ORDER BY id DESC LIMIT 1`,
      userId, addDays(todayTz(), -7), clock(),
    );
  }
  const markAnswered = (id) => db().run('UPDATE telegram_prompts SET answered_at = CURRENT_TIMESTAMP WHERE id = ?', id);

  /* ── Kayıtlar ───────────────────────────────────────────────────── */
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

  async function saveWeight(userId, date, kg) {
    const prev = await db().get('SELECT date, weight_kg FROM body_metrics WHERE user_id = ? AND weight_kg IS NOT NULL AND date < ? ORDER BY date DESC LIMIT 1', userId, date);
    await db().run(`
      INSERT INTO body_metrics (user_id, date, weight_kg) VALUES (?, ?, ?)
      ON CONFLICT (user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg`, userId, date, kg);
    const diff = prev ? Math.round((kg - prev.weight_kg) * 10) / 10 : null;
    return `✅ ${trDate(date)}: ${n1(kg)} kg kaydedildi.${diff !== null ? `\nÖnceki ölçüme göre (${trDate(prev.date)}): ${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${n1(Math.abs(diff))} kg` : ''}`;
  }

  /** Kalori takibi yalnızca "forma girme dönemi" açıkken yapılır */
  async function activePeriod(user, chatId) {
    const { active } = await h.listPeriods(user.id, todayTz());
    if (active) return active;
    await send(chatId, '🔒 Kalori takibin şu an kapalı.\nForma girme dönemi başlatınca buradan yemek ekleyebilirsin. Kaç hafta?', {
      reply_markup: inline([[{ text: '1 hafta', callback_data: 'p:7' }, { text: '2 hafta', callback_data: 'p:14' }], [{ text: '4 hafta', callback_data: 'p:28' }, { text: '8 hafta', callback_data: 'p:56' }]]),
    });
    return null;
  }

  async function savePending(userId, payload) {
    const row = await db().get('INSERT INTO telegram_pending (user_id, payload, expires_at) VALUES (?, ?, ?) RETURNING id', userId, JSON.stringify(payload), clock() + PENDING_TTL_MS);
    await db().run('DELETE FROM telegram_pending WHERE expires_at < ?', clock());
    return row.id;
  }
  async function loadPending(userId, id) {
    const row = await db().get('SELECT payload, expires_at FROM telegram_pending WHERE id = ? AND user_id = ?', Number(id), userId);
    if (!row || Number(row.expires_at) < clock()) return null;
    return JSON.parse(row.payload);
  }

  /** Yazılan yemeği çözer, önizleme ve öğün düğmeleri gönderir. Eşleşme yoksa false döner. */
  async function foodPreview(user, chatId, text) {
    const foods = await h.foodsFor(user.id, String(text).slice(0, 500));
    const parsed = h.parseMealText(String(text).slice(0, 500), foods);
    const ok = parsed.items.filter((it) => it.food && it.score >= 0.62);
    if (!ok.length) return false;
    const missing = parsed.items.filter((it) => !ok.includes(it)).map((it) => it.input || it.query).filter(Boolean);
    const lines = ok.map((it) => {
      const kcal = (it.food.per100.kcal * it.grams) / 100;
      return `• ${it.food.name} — ${it.portion_label && !/^\d+([.,]\d+)? g$/.test(it.portion_label) ? `${it.portion_label} (${n0(it.grams)} g)` : `${n0(it.grams)} g`} · ${n0(kcal)} kcal`;
    });
    const total = ok.reduce((t, it) => t + (it.food.per100.kcal * it.grams) / 100, 0);
    const date = todayTz();
    const pid = await savePending(user.id, { type: 'food', date, items: ok.map((it) => ({ food_key: it.food.key, grams: it.grams, portion_label: it.portion_label })) });
    await send(chatId, [
      '🍽️ Anladığım:',
      ...lines,
      `Toplam ≈ ${n0(total)} kcal`,
      missing.length ? `\n⚠️ Bulamadıklarım: ${missing.join(', ')} (uygulamadan ekleyebilirsin)` : '',
      '\nHangi öğüne ekleyeyim?',
    ].filter((x) => x !== '').join('\n'), { reply_markup: mealButtons(`f:${pid}`, parsed.meal || mealForNow()) });
    return true;
  }

  /* ── Barkod ─────────────────────────────────────────────────────── */
  /** Barkodlu ürünün miktar birimi: küçük paket/kutu = 1 adet; büyük paket = 100 g (içecekte 200 ml) */
  function barcodeUnit(food) {
    const first = food.portions?.[0];
    if (first && !((first.unit === 'paket' && first.grams > 120) || (first.unit === 'kutu' && first.grams > 500))) {
      return { unit: first.unit, grams: first.grams };
    }
    return first?.unit === 'kutu' ? { unit: 'ml', grams: 200 } : { unit: 'g', grams: 100 };
  }
  const MULTS = { h: 0.5, 1: 1, 2: 2, 3: 3 };
  const multText = (m) => (m === 0.5 ? 'yarım' : String(m));
  /** Ürün kartı: miktar (½ / 1 / 2 / 3) ve öğün düğmeleri */
  function productCard(pid, p) {
    const grams = Math.round(p.unit.grams * p.mult * 10) / 10;
    const k = grams / 100;
    const amount = ['g', 'ml'].includes(p.unit.unit) ? `${n0(grams)} ${p.unit.unit}` : `${multText(p.mult)} ${p.unit.unit} (${n0(grams)} g)`;
    const text = [
      `📦 ${p.name}`,
      `${amount} → ${n0(p.per100.kcal * k)} kcal`,
      `Protein ${n1(p.per100.protein * k)} g · Karb. ${n1(p.per100.carbs * k)} g · Yağ ${n1(p.per100.fat * k)} g`,
      `(100 g: ${n0(p.per100.kcal)} kcal)`,
      p.note ? `\n${p.note}` : '',
      '\nMiktarı seç, sonra öğüne dokun 👇',
    ].filter((x) => x !== '').join('\n');
    const amountRow = Object.entries(MULTS).map(([code, m]) => ({
      text: `${m === p.mult ? '✓ ' : ''}${['g', 'ml'].includes(p.unit.unit) ? `${n0(p.unit.grams * m)} ${p.unit.unit}` : m === 0.5 ? '½' : `${m} ${p.unit.unit}`}`,
      callback_data: `fq:${pid}:${code}`,
    }));
    return { text, markup: inline([amountRow, ...mealButtons(`f:${pid}`, mealForNow()).inline_keyboard]) };
  }
  const itemFor = (p) => {
    const grams = Math.round(p.unit.grams * p.mult * 10) / 10;
    return { food_key: p.food_key, grams, portion_label: ['g', 'ml'].includes(p.unit.unit) ? `${n0(grams)} g` : `${multText(p.mult).replace('yarım', '0,5')} ${p.unit.unit}` };
  };
  /** Barkodlu ürünü öğün seçimi için hazırlar (yeni mesaj ya da mevcut mesajı düzenleyerek) */
  async function productPreview(user, chatId, food, { note = null, messageId = null } = {}) {
    const p = {
      type: 'food', date: todayTz(), food_key: food.key, name: food.name, per100: food.per100,
      unit: barcodeUnit(food), mult: 1, note,
    };
    p.items = [itemFor(p)];
    const pid = await savePending(user.id, p);
    const card = productCard(pid, p);
    if (messageId) return edit(chatId, messageId, card.text, card.markup);
    return send(chatId, card.text, { reply_markup: card.markup });
  }

  /** Okutulan / yazılan barkod: ürün bulunursa kartını, bulunamazsa "adını yaz" sorusunu gönderir */
  async function barcodeFlow(user, chatId, code) {
    if (!(await activePeriod(user, chatId))) return;
    const res = await h.lookupBarcode(code);
    if (res.food) {
      const note = res.estimated ? `ℹ️ Değerleri veritabanında yoktu; listedeki “${res.based_on}” değerleri kullanıldı.` : null;
      await productPreview(user, chatId, res.food, { note });
      return;
    }
    const why = {
      no_nutrition: `${res.name ? `“${res.name}”` : 'Ürün'} bulundu ama kalori bilgisi yok.`,
      unavailable: 'Ürün veritabanına şu an ulaşılamadı.',
    }[res.reason] || 'Bu barkodu tanımıyorum.';
    if (res.suggestions?.length) {
      const pid = await savePending(user.id, { type: 'bclink', code, name: res.name || null, keys: res.suggestions.map((f) => f.key) });
      await send(chatId, `📦 ${code}\n${why} Bunlardan biri mi?`, { reply_markup: linkButtons(pid, res.suggestions) });
    }
    const promptId = await openPrompt(user.id, 'barcode', todayTz(), { force: true, expiresAt: clock() + ASK_TTL_MS, ref: JSON.stringify({ code, name: res.name || null }) });
    await sendPrompt(user, promptId, res.suggestions?.length
      ? 'Listede yoksa ürünün adını yaz (ör. eti browni, ülker gofret); kalorisini ben bulurum.'
      : `📦 ${code}\n${why}\nÜrünün adını yaz (ör. eti browni, ülker gofret); listeden seçince kalorisini ben bulurum ve bu barkodu herkes için kaydederim.`, 'ör. eti browni');
  }
  const linkButtons = (pid, foods) => inline([
    ...foods.slice(0, 8).map((f, i) => [{ text: cut(`${f.name} · ${n0(f.per100.kcal)} kcal/100 g`, 60), callback_data: `bl:${pid}:${i}` }]),
    [{ text: 'İptal', callback_data: 'x' }],
  ]);
  /** Yazılan metin barkod numarası mı? */
  const barcodeIn = (text) => {
    const code = cleanBarcode(String(text || '').replace(/^\/(yemek|barkod)\b/i, '').trim());
    return /^\d{8}$|^\d{13,14}$/.test(code) && validBarcode(code) ? code : null;
  };
  /** Fotoğraftaki barkodu okur (indirilemezse ya da yoksa null) */
  async function barcodeInPhoto(msg) {
    const sizes = [...(msg.photo || [])].sort((a, b) => (b.width || 0) - (a.width || 0));
    const photo = sizes.find((x) => !x.file_size || x.file_size <= BARCODE_PHOTO_MAX_BYTES);
    if (!photo) return null;
    try {
      return decodeBarcodeFromJpeg(await telegram.downloadFile(photo.file_id));
    } catch (err) {
      console.error('Barkod fotoğrafı okunamadı:', err.message);
      return null;
    }
  }

  async function dayLine(userId, date) {
    const day = await h.dayPayload(userId, date);
    return `Bugün: ${n0(day.totals.kcal)} / ${n0(day.targets.calorie_goal)} kcal`;
  }

  /* ── Alınan kalori ──────────────────────────────────────────────── */
  const MEAL_ICON = { breakfast: '🌅', lunch: '☀️', dinner: '🌙', snack: '🍪' };
  const bar = (v, max) => {
    const filled = max > 0 ? Math.max(0, Math.min(10, Math.round((v / max) * 10))) : 0;
    return `${'▓'.repeat(filled)}${'░'.repeat(10 - filled)}`;
  };
  /** Bir günün kalori özeti + önceki/sonraki gün düğmeleri */
  async function calorieMessage(user, date) {
    const today = todayTz();
    const [day, periods] = await Promise.all([h.dayPayload(user.id, date), h.listPeriods(user.id, today)]);
    const t = day.totals;
    const goal = day.targets.calorie_goal;
    const left = goal - t.kcal;
    const title = date === today ? `🔥 Bugün (${trDate(date)}) aldığın kalori` : `🔥 ${trDate(date)} günü aldığın kalori`;
    const lines = [title, ''];
    if (!day.entries.length) {
      lines.push(date === today ? 'Bugün henüz bir şey eklemedin.' : 'Bu gün için kayıt yok.');
      lines.push(`Hedefin: ${n0(goal)} kcal`);
    } else {
      lines.push(`${n0(t.kcal)} / ${n0(goal)} kcal · ${left >= 0 ? `${n0(left)} kcal kaldı` : `hedefin ${n0(-left)} kcal üstünde`}`);
      lines.push(`${bar(t.kcal, goal)} %${goal ? Math.round((t.kcal / goal) * 100) : 0}`);
      lines.push(`Protein ${n0(t.protein_g)}/${n0(day.targets.protein_g)} g · Karb. ${n0(t.carbs_g)}/${n0(day.targets.carbs_g)} g · Yağ ${n0(t.fat_g)}/${n0(day.targets.fat_g)} g`);
      for (const meal of ['breakfast', 'lunch', 'dinner', 'snack']) {
        const list = day.entries.filter((e) => e.meal === meal);
        if (!list.length) continue;
        lines.push('', `${MEAL_ICON[meal]} ${MEAL_LABEL[meal]} — ${n0(list.reduce((x, e) => x + e.kcal, 0))} kcal`);
        for (const e of list.slice(0, 8)) {
          const amount = e.portion_label && !/^\d+([.,]\d+)? g$/.test(e.portion_label) ? e.portion_label : `${n0(e.grams)} g`;
          lines.push(`• ${cut(e.name, 34)} ${amount} · ${n0(e.kcal)} kcal`);
        }
        if (list.length > 8) lines.push(`• +${list.length - 8} kalem daha`);
      }
    }
    if (date === today && !periods.active) lines.push('', '🔒 Kalori dönemin kapalı; yemek eklemek için /yemek ile dönem başlatabilirsin.');
    const nav = [{ text: '◀ Önceki gün', callback_data: `k:${addDays(date, -1)}` }];
    if (date < today) nav.push({ text: date === addDays(today, -1) ? 'Bugün ▶' : 'Sonraki gün ▶', callback_data: `k:${addDays(date, 1)}` });
    const rows = date === today ? [[{ text: '➕ Yemek ekle (isim yaz / barkod tara)', callback_data: 'fa' }], nav] : [nav];
    return { text: lines.join('\n'), markup: inline(rows) };
  }

  /* ── Form fotoğrafı ─────────────────────────────────────────────── */
  /** Açıklamadan poz: "ön", "yan", "arka" */
  const poseFromCaption = (caption) => {
    const c = String(caption || '').toLocaleLowerCase('tr');
    // \b Türkçe harflerde çalışmadığından harf sınırı \p{L} ile kontrol edilir
    const word = (w) => new RegExp(`(?<!\\p{L})(${w})(?!\\p{L})`, 'u').test(c);
    if (word('ön|front')) return 'front';
    if (word('yan|side')) return 'side';
    if (word('arka|back')) return 'back';
    return null;
  };
  const dateOfMessage = (msg) => (msg?.date
    ? new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(msg.date * 1000))
    : todayTz());

  async function handlePhoto(user, chatId, msg) {
    if (!msg.photo?.length) {
      await send(chatId, '📎 Fotoğrafı "dosya" olarak değil, normal fotoğraf olarak gönder (ataş → Galeri / Kamera).');
      return;
    }
    // önce barkod var mı bak: varsa yemek ekleme, yoksa form fotoğrafı
    const prompt = await pendingPrompt(user.id, msg.reply_to_message?.message_id);
    // açıklamada poz yazıyorsa ("yan", "arka") form fotoğrafıdır
    const wantsBarcode = ((prompt?.kind === 'food' || prompt?.kind === 'barcode') && !poseFromCaption(msg.caption)) || /barkod/i.test(String(msg.caption || ''));
    const code = await barcodeInPhoto(msg);
    if (code) {
      if (prompt?.kind === 'food') await markAnswered(prompt.id);
      await barcodeFlow(user, chatId, code);
      return;
    }
    if (wantsBarcode) {
      await send(chatId, '📦 Fotoğrafta barkod bulamadım.\nBarkoda yakından, net ve düz çek (ışık yansımasın, barkod ekranı doldursun) ya da altındaki numarayı yaz.\nForm fotoğrafı gönderiyorsan açıklamasına "ön", "yan" ya da "arka" yaz.');
      return;
    }
    // Telegram aynı fotoğrafın birkaç boyutunu gönderir: büyüğü kayıt, ~320 px olanı önizleme için
    const sizes = [...msg.photo].sort((a, b) => (a.width || 0) - (b.width || 0));
    const big = [...sizes].reverse().find((x) => !x.file_size || x.file_size <= PHOTO_MAX_BYTES);
    if (!big) {
      await send(chatId, 'Bu fotoğraf çok büyük 🤔 Biraz daha küçük bir fotoğraf dene.');
      return;
    }
    const small = sizes.find((x) => (x.width || 0) >= 300 && (!x.file_size || x.file_size <= THUMB_MAX_BYTES)) || sizes[0];
    const payload = { type: 'photo', date: dateOfMessage(msg), file_id: big.file_id, thumb_id: small.file_id, note: String(msg.caption || '').trim().slice(0, 300) || null };
    const pose = poseFromCaption(msg.caption);
    if (pose) {
      await send(chatId, await savePhoto(user, payload, pose));
      return;
    }
    const pid = await savePending(user.id, payload);
    await send(chatId, '📸 Fotoğrafını aldım! Hangi poz?', {
      reply_markup: inline([
        [{ text: 'Ön', callback_data: `ph:${pid}:front` }, { text: 'Yan', callback_data: `ph:${pid}:side` }],
        [{ text: 'Arka', callback_data: `ph:${pid}:back` }, { text: 'Diğer', callback_data: `ph:${pid}:other` }],
        [{ text: 'İptal', callback_data: 'x' }],
      ]),
    });
  }

  async function savePhoto(user, p, pose) {
    try {
      const [big, small] = await Promise.all([telegram.downloadFile(p.file_id), telegram.downloadFile(p.thumb_id)]);
      if (big.length > PHOTO_MAX_BYTES) return 'Bu fotoğraf çok büyük 🤔 Biraz daha küçük bir fotoğraf dene.';
      const photo = await h.addProgressPhoto(user.id, {
        date: p.date, pose, note: p.note,
        image: `data:image/jpeg;base64,${big.toString('base64')}`,
        thumb: `data:image/jpeg;base64,${small.toString('base64')}`,
      });
      return `✅ Form fotoğrafın kaydedildi: ${trDate(photo.date)} · ${POSE_LABEL[pose]}${photo.weight_kg ? ` · ${n1(photo.weight_kg)} kg` : ''}\nUygulamada Vücut → Form fotoğrafları'nda görebilir, önce/sonra karşılaştırabilirsin. 🔒 Yalnızca sen görürsün.`;
    } catch (err) {
      console.error('Form fotoğrafı kaydedilemedi:', err.message);
      return `Fotoğraf kaydedilemedi: ${err.status && err.status < 500 ? err.message : 'bir hata oldu, tekrar dene.'}`;
    }
  }

  /* ── Antrenman programı ─────────────────────────────────────────── */
  async function programMessage(user) {
    const today = todayTz();
    const [s, programs] = await Promise.all([
      scheduleFor(user.id, today),
      db().all('SELECT id, name, days_json FROM workout_programs WHERE user_id = ? ORDER BY updated_at DESC, id DESC', user.id),
    ]);
    if (!programs.length) {
      return { text: 'Henüz antrenman programın yok 🤷\nUygulamada Antrenman → hazır programlardan birini ekle ya da kendi programını oluştur.' };
    }
    const d = s.days.find((x) => x.date === today);
    const lines = [];
    if (d?.program_id) {
      const prog = programs.find((p) => p.id === d.program_id);
      const day = prog ? JSON.parse(prog.days_json)[d.day_index] : null;
      lines.push(d.done ? '✅ Bugünkü antrenmanı tamamladın, eline sağlık!' : `📋 Bugün (${WEEKDAYS[d.weekday]})`);
      lines.push(`${d.day_name} — ${d.program_name}`, '');
      for (const e of day?.exercises || []) {
        lines.push(`• ${e.name} — ${e.warmup_sets ? `${e.warmup_sets} ısınma + ` : ''}${e.sets}×${e.reps}${e.weight_kg ? ` @ ${String(e.weight_kg).replace('.', ',')} kg` : ''}`);
      }
    } else if (s.has_plan) {
      lines.push(`😴 Bugün (${WEEKDAYS[d.weekday]}) dinlenme günü.`);
      if (s.next) lines.push(`Sıradaki: ${WEEKDAYS[s.next.weekday]} · ${s.next.day_name} (${s.next.program_name})`);
    } else {
      lines.push('Haftalık planın yok; hangi gün ne yapacağını uygulamada Antrenman → "Haftalık planın"dan seçebilirsin.');
    }
    // 1. adım: kayıtlı programlar düğme olarak (1 program → 1 düğme, 2 program → 2 düğme…)
    lines.push('', programs.length > 1 ? '👇 Bugün hangi programdan antrenman yaptın?' : '👇 Programına dokun, bugün yaptığın günü seç:');
    const rows = [];
    if (d?.program_id && !d.done && programs.some((p) => p.id === d.program_id)) {
      rows.push([{ text: cut(`⭐ Bugünün planı: ${d.day_name} — kaydet`, 60), callback_data: `w:${d.program_id}:${d.day_index}` }]);
    }
    for (const p of programs.slice(0, 12)) {
      const n = JSON.parse(p.days_json).length;
      rows.push([{ text: cut(`📋 ${p.name} · ${n} gün`, 60), callback_data: `wp:${p.id}` }]);
    }
    return { text: lines.join('\n'), markup: inline(rows) };
  }

  /** 2. adım: seçilen programın günleri (İtiş, Çekiş, Bacak…) → dokununca bugüne kaydedilir */
  async function programDaysMessage(user, pid) {
    const p = await db().get('SELECT id, name, days_json FROM workout_programs WHERE id = ? AND user_id = ?', Number(pid), user.id);
    if (!p) return { text: 'Bu program bulunamadı.', markup: inline([[{ text: '◀ Programlarım', callback_data: 'wl' }]]) };
    const today = todayTz();
    const s = await scheduleFor(user.id, today);
    const d = s.days.find((x) => x.date === today);
    const days = JSON.parse(p.days_json);
    const buttons = days.map((day, i) => ({
      text: cut(`${d?.program_id === p.id && d?.day_index === i ? '⭐ ' : ''}${day.name}`, 40),
      callback_data: `w:${p.id}:${i}`,
    }));
    const rows = [];
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    rows.push([{ text: '◀ Programlarım', callback_data: 'wl' }]);
    const lines = [`📋 ${p.name}`, '', ...days.map((day) => `• ${day.name} — ${day.exercises.length} hareket`), '', `Bugün (${trDate(today)}) hangisini yaptın? Dokun, kaydedeyim 👇`];
    return { text: lines.join('\n'), markup: inline(rows) };
  }

  async function logWorkout(user, chatId, messageId, pid, di, force) {
    const today = todayTz();
    const r = await h.logProgramDay(user.id, pid, di, today, { force });
    if (r.duplicate) {
      return edit(chatId, messageId, `Bugün zaten "${r.day_name}" kayıtlı. Yine de bir kayıt daha ekleyeyim mi?`,
        inline([[{ text: 'Evet, ekle', callback_data: `wf:${pid}:${di}` }, { text: 'Vazgeç', callback_data: 'x' }]]));
    }
    const s = r.session;
    const rec = r.records?.length ? `\n🏆 Yeni rekor: ${r.records.map((x) => `${x.name} ${n1(x.weight_kg)} kg × ${x.reps}`).join(', ')}` : '';
    return edit(chatId, messageId, `✅ ${r.day_name} (${r.program_name}) ${trDate(today)} gününe kaydedildi 💪\n${s.exercise_count} hareket · ${s.set_count} set${s.volume_kg ? ` · ${n0(s.volume_kg)} kg` : ''}${rec}\n\nKilo ve tekrarları değiştirmek istersen uygulamada Antrenman → takvimden düzenleyebilirsin.`);
  }

  /* ── Hesap bağlama ──────────────────────────────────────────────── */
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

  const userByChat = (chatId) => db().get('SELECT id, name, member_no, banned_at, telegram_chat_id FROM users WHERE telegram_chat_id = ?', chatId);

  /* ── Mesajlar ───────────────────────────────────────────────────── */
  async function handleMessage(msg) {
    if (!msg?.chat?.id || msg.chat.type !== 'private') return;
    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();
    if (msg.photo?.length || msg.document) {
      const owner = await userByChat(chatId);
      if (!owner || owner.banned_at) {
        await send(chatId, owner ? 'Hesabın askıya alınmış.' : 'Merhaba! 👋 Bu botu kullanmak için FitTakip uygulamasında Profil → "Telegram\'ı bağla" düğmesine bas.', { reply_markup: { remove_keyboard: true } });
        return;
      }
      await handlePhoto(owner, chatId, msg);
      return;
    }
    if (!text) return;
    const start = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{10,64}))?$/.exec(text);
    if (start?.[1]) {
      await link(chatId, msg.from, start[1]);
      return;
    }
    const user = await userByChat(chatId);
    if (!user) {
      await send(chatId, 'Merhaba! 👋 Bu botu kullanmak için FitTakip uygulamasında Profil → "Telegram\'ı bağla" düğmesine bas.', { reply_markup: { remove_keyboard: true } });
      return;
    }
    if (user.banned_at) {
      await send(chatId, 'Hesabın askıya alınmış.', { reply_markup: { remove_keyboard: true } });
      return;
    }
    const cmd = (re) => re.exec(text);
    if (/^\/(start|yardim|help)\b/i.test(text) || text === BTN_HELP) return send(chatId, HELP);
    if (/^\/(program|bugun|antrenman)\b/i.test(text) || text === BTN_PROGRAM) {
      const m = await programMessage(user);
      return send(chatId, m.text, m.markup ? { reply_markup: m.markup } : {});
    }
    if (/^\/durdur\b/i.test(text)) {
      await db().run('UPDATE users SET telegram_steps_reminder = 0 WHERE id = ?', user.id);
      return send(chatId, 'Tamam, gece adım sorusunu kapattım. Açmak için /baslat yaz.');
    }
    if (/^\/baslat\b/i.test(text)) {
      await db().run('UPDATE users SET telegram_steps_reminder = 1 WHERE id = ?', user.id);
      return send(chatId, 'Gece adım sorusu açık 👍 Her gece 23:59\'da soracağım.');
    }
    if (/^\/foto\b/i.test(text) || text === BTN_PHOTO) {
      return send(chatId, '📸 Güncel form fotoğrafını gönder (ataş 📎 → Galeri ya da Kamera). Ön, yan ya da arka pozunu soracağım.\nİpucu: açıklamaya "yan" ya da "arka" yazarsan direkt kaydederim.');
    }
        // alınan kalori
    const calCmd = cmd(/^\/kalori\b\s*(.*)$/i);
    if (calCmd || text === BTN_CALORIES) {
      const arg = (calCmd?.[1] || '').trim().toLocaleLowerCase('tr');
      const date = /^d[uü]n$/.test(arg) ? addDays(todayTz(), -1) : todayTz();
      const m = await calorieMessage(user, date);
      return send(chatId, m.text, { reply_markup: m.markup });
    }
    // adım
    const stepCmd = cmd(/^\/ad[iı]m\b\s*(.*)$/i);
    if (stepCmd || text === BTN_STEPS || text === OLD_BTN_STEPS) {
      const n = stepCmd ? parseStepCount(stepCmd[1]) : null;
      if (n === null) return askSteps(user, todayTz(), { force: true });
      if (n > 150000) return send(chatId, 'Bu sayı çok büyük görünüyor 🤔 Günlük adım en fazla 150.000 olabilir.');
      return send(chatId, await saveSteps(user.id, todayTz(), n));
    }
    // kilo
    const kgCmd = cmd(/^\/kilo\b\s*(.*)$/i);
    if (kgCmd || text === BTN_WEIGHT) {
      const kg = kgCmd ? parseWeight(kgCmd[1]) : null;
      if (kg === null) {
        if (kgCmd?.[1]?.trim()) return send(chatId, 'Kiloyu anlayamadım 🤔 Örn. /kilo 82,4');
        return askWeight(user);
      }
      return send(chatId, await saveWeight(user.id, todayTz(), kg));
    }
    // yemek
    const foodCmd = cmd(/^\/yemek\b\s*(.*)$/is);
    if (foodCmd || text === BTN_FOOD) {
      if (!(await activePeriod(user, chatId))) return undefined;
      const body = foodCmd?.[1]?.trim();
      if (!body) return askFood(user);
      if (barcodeIn(body)) return barcodeFlow(user, chatId, barcodeIn(body));
      if (!(await foodPreview(user, chatId, body))) return send(chatId, 'Bunu yiyecek listesinde bulamadım 🤔 Daha açık yaz, ör. "2 yumurta, 1 dilim ekmek".');
      return undefined;
    }
    // menüler
    if (/^\/men[uü]ler\b/i.test(text) || text === BTN_MENUS) {
      if (!(await activePeriod(user, chatId))) return undefined;
      const { menus } = await h.loadUserFoods(user.id);
      if (!menus.length) return send(chatId, 'Kayıtlı menün yok.\nUygulamada Kalori → Menülerim\'den sık yediklerini kaydedebilirsin.');
      return send(chatId, '⭐ Hangi menüyü ekleyeyim?', {
        reply_markup: inline(menus.slice(0, 20).map((m) => [{ text: cut(`${m.name} · ${n0(m.totals.kcal)} kcal`, 60), callback_data: `m:${m.id}` }])),
      });
    }

    // barkod numarası
    const code = barcodeIn(text);
    if (code) {
      const open = await pendingPrompt(user.id, msg.reply_to_message?.message_id);
      if (open?.kind === 'food') await markAnswered(open.id);
      return barcodeFlow(user, chatId, code);
    }

    // bekleyen soruya cevap (yanıtlanan mesaj ya da en son soru)
    const prompt = await pendingPrompt(user.id, msg.reply_to_message?.message_id);
    if (prompt?.kind === 'steps') {
      const n = parseStepCount(text);
      if (n !== null && (n >= 300 || n === 0 || parseWeight(text) === null)) {
        if (n > 150000) return send(chatId, 'Bu sayı çok büyük görünüyor 🤔 Günlük adım en fazla 150.000 olabilir.');
        const reply = await saveSteps(user.id, prompt.date, n);
        await markAnswered(prompt.id);
        return send(chatId, reply);
      }
    }
    if (prompt?.kind === 'weight') {
      const kg = parseWeight(text);
      if (kg !== null) {
        const reply = await saveWeight(user.id, prompt.date, kg);
        await markAnswered(prompt.id);
        return send(chatId, reply);
      }
    }
    if (prompt?.kind === 'barcode') {
      let ref = {};
      try {
        ref = JSON.parse(prompt.ref || '{}');
      } catch { /* bozuk kayıt */ }
      if (ref.code) {
        const found = await h.searchLinkable(text, 8);
        if (!found.length) return send(chatId, 'Bu isimde ürün bulamadım 🤔 Başka türlü yaz (ör. sadece markası ya da türü: "gofret", "cips", "kola").');
        const pid = await savePending(user.id, { type: 'bclink', code: ref.code, name: ref.name || null, keys: found.map((f) => f.key) });
        return send(chatId, `📦 ${ref.code} hangisi?`, { reply_markup: linkButtons(pid, found) });
      }
    }
    if (prompt?.kind === 'food') {
      if (!(await activePeriod(user, chatId))) return undefined;
      if (await foodPreview(user, chatId, text)) {
        await markAnswered(prompt.id);
        return undefined;
      }
      return send(chatId, 'Bunu yiyecek listesinde bulamadım 🤔 Daha açık yaz, ör. "2 yumurta, 1 dilim ekmek".');
    }

    // bağlamsız sayı: ondalıklı ya da "kg" → kilo; 300'den küçük tam sayı → kilo; büyük sayı → bugünün adımı
    const kg = parseWeight(text);
    const n = parseStepCount(text);
    if (kg !== null && (n === null || n < 300)) return send(chatId, await saveWeight(user.id, todayTz(), kg));
    if (n !== null) {
      if (n > 150000) return send(chatId, 'Bu sayı çok büyük görünüyor 🤔 Günlük adım en fazla 150.000 olabilir.');
      return send(chatId, await saveSteps(user.id, todayTz(), n));
    }
    // serbest metin: yemek gibi görünüyorsa önizleme
    const { active } = await h.listPeriods(user.id, todayTz());
    if (active && (await foodPreview(user, chatId, text))) return undefined;
    return send(chatId, `Bunu anlayamadım 🤔\nAşağıdaki düğmeleri kullanabilirsin.\n\n${HELP}`);
  }

  /* ── Düğmeler (callback) ────────────────────────────────────────── */
  async function handleCallback(cq) {
    const chatId = String(cq.message?.chat?.id ?? cq.from?.id ?? '');
    const messageId = cq.message?.message_id;
    const data = String(cq.data || '');
    const answer = (text) => telegram.call('answerCallbackQuery', { callback_query_id: cq.id, ...(text ? { text } : {}) }).catch(() => {});
    const user = chatId ? await userByChat(chatId) : null;
    if (!user || user.banned_at) {
      await answer('Hesap bulunamadı.');
      return;
    }
    let m;
    try {
      if ((m = /^ph:(\d+):(front|side|back|other)$/.exec(data))) {
        const p = await loadPending(user.id, m[1]);
        if (!p || p.type !== 'photo') {
          await answer('Bu seçimin süresi dolmuş.');
          await edit(chatId, messageId, 'Bu seçimin süresi dolmuş; fotoğrafı tekrar gönder.');
          return;
        }
        await answer('Kaydediliyor…');
        await db().run('DELETE FROM telegram_pending WHERE id = ?', Number(m[1]));
        await edit(chatId, messageId, await savePhoto(user, p, m[2]));
        return;
      }
      if (data === 'fa') {
        await answer();
        if (await activePeriod(user, chatId)) await askFood(user);
      } else if ((m = /^fq:(\d+):(h|1|2|3)$/.exec(data))) {
        const p = await loadPending(user.id, m[1]);
        if (!p?.unit) {
          await answer('Bu seçimin süresi dolmuş.');
          return;
        }
        p.mult = MULTS[m[2]];
        p.items = [itemFor(p)];
        await db().run('UPDATE telegram_pending SET payload = ? WHERE id = ? AND user_id = ?', JSON.stringify(p), Number(m[1]), user.id);
        await answer();
        const card = productCard(Number(m[1]), p);
        await edit(chatId, messageId, card.text, card.markup).catch(() => {}); // aynı miktara tekrar basılırsa Telegram "değişmedi" der
      } else if ((m = /^bl:(\d+):(\d+)$/.exec(data))) {
        const p = await loadPending(user.id, m[1]);
        const key = p?.type === 'bclink' ? p.keys?.[Number(m[2])] : null;
        if (!key) {
          await answer('Bu seçimin süresi dolmuş.');
          await edit(chatId, messageId, 'Bu seçimin süresi dolmuş; barkodu tekrar gönder.');
          return;
        }
        let food;
        try {
          food = (await h.linkBarcode(user.id, p.code, key, p.name)).food;
        } catch (err) {
          if (err.status !== 409) throw err;
          food = (await h.lookupBarcode(p.code)).food; // bu arada başka biri eşledi
        }
        await db().run('DELETE FROM telegram_pending WHERE id = ?', Number(m[1]));
        await db().run("UPDATE telegram_prompts SET answered_at = CURRENT_TIMESTAMP WHERE user_id = ? AND kind = 'barcode' AND answered_at IS NULL", user.id);
        await answer('Kaydedildi ✓');
        await productPreview(user, chatId, food, { note: `✅ Bu barkod artık “${food.name}” olarak kayıtlı; bir dahaki okutmada direkt gelir.`, messageId });
      } else if (data === 'x') {
        await answer();
        await edit(chatId, messageId, 'İptal edildi.');
      } else if ((m = /^wp:(\d+)$/.exec(data))) {
        await answer();
        const pm = await programDaysMessage(user, m[1]);
        await edit(chatId, messageId, pm.text, pm.markup);
      } else if (data === 'wl') {
        await answer();
        const pm = await programMessage(user);
        await edit(chatId, messageId, pm.text, pm.markup);
      } else if ((m = /^k:(\d{4}-\d{2}-\d{2})$/.exec(data))) {
        const today = todayTz();
        const date = m[1] > today ? today : m[1] < addDays(today, -365) ? addDays(today, -365) : m[1];
        await answer();
        const cm = await calorieMessage(user, date);
        await edit(chatId, messageId, cm.text, cm.markup);
      } else if ((m = /^(w|wf):(\d+):(\d+)$/.exec(data))) {
        await answer('Kaydediliyor…');
        await logWorkout(user, chatId, messageId, Number(m[2]), Number(m[3]), m[1] === 'wf');
      } else if ((m = /^f:(\d+):(breakfast|lunch|dinner|snack)$/.exec(data))) {
        const p = await loadPending(user.id, m[1]);
        if (!p) {
          await answer('Bu seçimin süresi dolmuş.');
          await edit(chatId, messageId, 'Bu seçimin süresi dolmuş; yemeği tekrar yaz.');
          return;
        }
        const prepared = await h.prepareEntryItems(user.id, p.items);
        await h.insertEntries(user.id, p.date, m[2], prepared);
        await db().run('DELETE FROM telegram_pending WHERE id = ?', Number(m[1]));
        await answer('Eklendi ✓');
        const kcal = prepared.reduce((t, x) => t + x.kcal, 0);
        await edit(chatId, messageId, `✅ ${MEAL_LABEL[m[2]]} öğününe eklendi (${trDate(p.date)}):\n${prepared.map((x) => `• ${x.name} ${n0(x.grams)} g`).join('\n')}\nToplam ${n0(kcal)} kcal\n\n${await dayLine(user.id, p.date)}`);
      } else if ((m = /^m:(\d+)$/.exec(data))) {
        const menu = (await h.loadUserFoods(user.id)).menus.find((x) => x.id === Number(m[1]));
        await answer();
        if (!menu) {
          await edit(chatId, messageId, 'Bu menü bulunamadı.');
          return;
        }
        await edit(chatId, messageId, `⭐ ${menu.name} (${n0(menu.totals.kcal)} kcal)\nHangi öğüne ekleyeyim?`, mealButtons(`mm:${menu.id}`, mealForNow()));
      } else if ((m = /^mm:(\d+):(breakfast|lunch|dinner|snack)$/.exec(data))) {
        const menu = (await h.loadUserFoods(user.id)).menus.find((x) => x.id === Number(m[1]));
        if (!menu) {
          await answer('Menü bulunamadı.');
          return;
        }
        if (!(await h.listPeriods(user.id, todayTz())).active) {
          await answer('Kalori takibin kapalı.');
          await edit(chatId, messageId, '🔒 Kalori takibin kapalı. /yemek yazarak dönem başlatabilirsin.');
          return;
        }
        const date = todayTz();
        const prepared = await h.prepareEntryItems(user.id, [{ food_key: `m${menu.id}`, grams: menu.totals.grams, portion_label: '1 porsiyon' }]);
        await h.insertEntries(user.id, date, m[2], prepared);
        await answer('Eklendi ✓');
        await edit(chatId, messageId, `✅ ${menu.name} ${MEAL_LABEL[m[2]]} öğününe eklendi (${n0(prepared[0].kcal)} kcal).\n\n${await dayLine(user.id, date)}`);
      } else if ((m = /^p:(\d+)$/.exec(data))) {
        const days = Number(m[1]);
        try {
          const period = await h.startPeriod(user.id, todayTz(), days);
          await answer('Dönem başladı 🔥');
          await edit(chatId, messageId, `🔥 ${days % 7 === 0 ? `${days / 7} haftalık` : `${days} günlük`} dönemin başladı! (${trDate(period.start_date)} – ${trDate(period.end_date)})\nArtık ${BTN_FOOD} ya da ${BTN_MENUS} ile yediklerini ekleyebilirsin.`);
        } catch (err) {
          await answer(err.message.slice(0, 180));
        }
      } else {
        await answer();
      }
    } catch (err) {
      console.error('Telegram düğmesi işlenemedi:', err);
      await answer(err.status && err.status < 500 ? err.message.slice(0, 180) : 'Bir hata oldu, tekrar dene.');
    }
  }

  async function handleUpdate(update) {
    if (update?.callback_query) return handleCallback(update.callback_query);
    return handleMessage(update?.message || update?.edited_message);
  }

  // Telegram buraya mesaj gönderir (giriş gerektirmez; gizli başlıkla doğrulanır)
  app.post('/api/telegram/webhook', async (req, res) => {
    if (!telegram.enabled) return res.status(404).json({ error: 'Bulunamadı.' });
    if (!webhookSecret || !secretEquals(req.get('x-telegram-bot-api-secret-token'), webhookSecret)) return res.status(401).json({ error: 'Yetkisiz.' });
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
    if (!cronSecret || !secretEquals(req.get('authorization'), `Bearer ${cronSecret}`)) return res.status(401).json({ error: 'Yetkisiz.' });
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
    const allowed = Array.isArray(webhook?.allowed_updates) ? webhook.allowed_updates : null;
    res.json({
      enabled: telegram.enabled,
      bot_username: botName,
      cron_ready: Boolean(cronSecret),
      linked_users: Number(linked?.n || 0),
      webhook: webhook && {
        url: webhook.url || '',
        pending: webhook.pending_update_count ?? 0,
        last_error: webhook.last_error_message || webhook.error || null,
        // eski kurulumda düğmeler (callback) açık değilse yenilenmeli
        needs_refresh: Boolean(webhook.url) && Boolean(allowed) && !allowed.includes('callback_query'),
      },
      time_zone: timeZone,
    });
  });

  app.post('/api/admin/telegram/setup', requireAdmin, async (req, res) => {
    if (!telegram.enabled) throw new HttpError(503, 'Önce Vercel\'de TELEGRAM_BOT_TOKEN ayarla.');
    const base = `${req.protocol}://${req.get('host')}`;
    const url = `${base}/api/telegram/webhook`;
    await telegram.call('setWebhook', { url, secret_token: webhookSecret, allowed_updates: ['message', 'edited_message', 'callback_query'], drop_pending_updates: true });
    await telegram.call('setMyCommands', { commands: BOT_COMMANDS }).catch(() => {});
    await telegram.call('setMyShortDescription', { short_description: 'FitTakip: adım, kilo, yemek ve antrenmanını Telegram\'dan kaydet.' }).catch(() => {});
    await telegram.call('setMyDescription', {
      description: 'FitTakip botu 💪\n\n• Her gece günün adımını sorar\n• Bugünkü antrenmanını gösterir, dokununca kaydeder\n• Yemek ve kayıtlı menülerini ekler\n• Günlük kilonu kaydeder\n\nBaşlamak için uygulamada Profil → "Telegram\'ı bağla".',
    }).catch(() => {});
    res.json({ ok: true, url });
  });

  // yönetici kendi Telegram'ına gece sorusunu şimdi göndererek dener
  app.post('/api/admin/telegram/test', requireAdmin, async (req, res) => {
    const me = await db().get('SELECT id, name, telegram_chat_id FROM users WHERE id = ?', req.user.id);
    if (!me?.telegram_chat_id) throw bad('Önce Profil\'den kendi Telegram\'ını bağla.');
    res.json({ result: await askSteps(me, todayTz(), { force: true }) });
  });

  /** Tek bir üyeye Telegram mesajı (bağlıysa); gönderildiyse true */
  async function sendTo(userId, text) {
    if (!telegram.enabled) return false;
    const u = await db().get('SELECT telegram_chat_id FROM users WHERE id = ? AND banned_at IS NULL', userId);
    if (!u?.telegram_chat_id) return false;
    try {
      await send(u.telegram_chat_id, text);
      return true;
    } catch {
      return false;
    }
  }

  return { broadcast, nightlyAsk, handleUpdate, todayTz, sendTo };
}

export const telegramCleanupStatements = (id) => [
  ['DELETE FROM telegram_links WHERE user_id = ?', id],
  ['DELETE FROM telegram_prompts WHERE user_id = ?', id],
  ['DELETE FROM telegram_pending WHERE user_id = ?', id],
];
