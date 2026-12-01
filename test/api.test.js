import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, databaseConfig } from '../src/db.js';
import { createApp } from '../src/create-app.js';
import { createAI } from '../src/ai.js';
import { FOODS } from '../src/foods-data.js';
import { createOffClient, validBarcode, offToRow, datasetFood, datasetCandidates, datasetSize } from '../src/products.js';
import { parseMealText } from '../src/parser.js';
import { searchFoods } from '../src/fuzzy.js';
import jpeg from 'jpeg-js';
import { decodeBarcodeFromJpeg } from '../src/barcode-decode.js';

const fakeClient = {
  calls: [],
  beta: {
    messages: {
      async create(params) {
        fakeClient.calls.push(params);
        const photo = Array.isArray(params.messages[0].content);
        const payload = photo
          ? {
            is_food: true,
            summary: 'Pilav ve tavuk',
            items: [
              { name_tr: 'Pirinç pilavı', estimated_grams: 180, portion_description: '1 porsiyon', confidence: 0.9, kcal_per_100g: 999, protein_per_100g: 3, carbs_per_100g: 30, fat_per_100g: 3, fiber_per_100g: 0 },
              { name_tr: 'Ev yapımı acılı ezme', estimated_grams: 60, portion_description: '2 yemek kaşığı', confidence: 0.6, kcal_per_100g: 2000, protein_per_100g: 2, carbs_per_100g: 8, fat_per_100g: 5, fiber_per_100g: 2 },
            ],
          }
          : { items: [{ original_text: 'zzqq', name_tr: 'Hibiskus soğuk demleme', estimated_grams: 250, portion_description: '1 şişe', confidence: 0.7, kcal_per_100g: 15, protein_per_100g: 0, carbs_per_100g: 3.5, fat_per_100g: 0, fiber_per_100g: 0 }] };
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(payload) }] };
      },
    },
  },
};

let server;
let base;
let disabledServer;
let disabledBase;
const openedDbs = [];

// TEST_DATABASE_URL=postgresql://… verilirse testler PostgreSQL (Supabase ile aynı motor) üzerinde koşar
// TEST_DB=node-sqlite verilirse Vercel'deki geçici depolama adaptörüyle koşar
const PG_URL = process.env.TEST_DATABASE_URL;
async function freshDb() {
  let db;
  if (PG_URL) db = await openDatabase({ kind: 'postgres', url: PG_URL });
  else if (process.env.TEST_DB === 'node-sqlite') db = await openDatabase({ kind: 'node-sqlite', path: ':memory:' });
  else db = await openDatabase(':memory:');
  openedDbs.push(db);
  return db;
}

before(async () => {
  if (PG_URL) {
    const { default: pg } = await import('pg');
    const c = new pg.Client({ connectionString: PG_URL });
    await c.connect();
    await c.query('DROP TABLE IF EXISTS food_products, user_notices, telegram_pending, telegram_prompts, telegram_links, announcement_reads, announcements, diet_periods, progress_photos, steps, workout_schedule, messages, friendships, workout_sessions, workout_programs, activity, logins, counters, saved_menus, body_metrics, custom_foods, entries, meal_photos, profiles, sessions, users CASCADE');
    await c.end();
  }
  const listen = (app) => new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  server = await listen(createApp({ db: await freshDb(), ai: createAI({ client: fakeClient, foods: FOODS, model: 'test' }), authLimit: { windowMs: 60_000, max: 1000 } }));
  base = `http://127.0.0.1:${server.address().port}`;
  const prevKey = process.env.ANTHROPIC_API_KEY;
  const prevToken = process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  disabledServer = await listen(createApp({ db: await freshDb(), ai: createAI({ foods: FOODS }) }));
  if (prevKey !== undefined) process.env.ANTHROPIC_API_KEY = prevKey;
  if (prevToken !== undefined) process.env.ANTHROPIC_AUTH_TOKEN = prevToken;
  disabledBase = `http://127.0.0.1:${disabledServer.address().port}`;
});

after(async () => {
  server.close();
  disabledServer.close();
  await Promise.all(openedDbs.map((d) => d.close?.()));
});

function client(root = () => base) {
  let cookie = '';
  return async (path, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(`${root()}/api${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };
}

const today = new Date().toISOString().slice(0, 10);

test('kayıt, giriş, çıkış ve yetkisiz erişim', async () => {
  const api = client();
  assert.equal((await api('/entries')).status, 401);
  const reg = await api('/auth/register', { method: 'POST', body: { name: 'Ali', email: 'Ali@Test.com', password: '123456', phone: '0532 111 22 33' } });
  assert.equal(reg.status, 201);
  assert.match(reg.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal(reg.data.user.email, 'ali@test.com');
  assert.equal((await api('/auth/register', { method: 'POST', body: { name: 'Ali', email: 'ali@test.com', password: '123456', phone: '0532 111 22 33' } })).status, 409);
  assert.equal((await api('/auth/me')).data.user.name, 'Ali');
  assert.equal((await api('/auth/logout', { method: 'POST' })).status, 200);
  assert.equal((await api('/auth/me')).data.user, null);
  assert.equal((await api('/auth/login', { method: 'POST', body: { email: 'ali@test.com', password: 'yanlis' } })).status, 401);
  assert.equal((await api('/auth/login', { method: 'POST', body: { email: 'ali@test.com', password: '123456' } })).status, 200);
  assert.equal((await api('/entries')).status, 200);
});

test('kısa şifre ve geçersiz e-posta reddedilir', async () => {
  const api = client();
  assert.equal((await api('/auth/register', { method: 'POST', body: { name: 'Ay', email: 'x@y.co', password: '123' } })).status, 400);
  assert.equal((await api('/auth/register', { method: 'POST', body: { name: 'Ay', email: 'gecersiz', password: '123456', phone: '0532 111 22 33' } })).status, 400);
});

test('JSON olmayan gövde reddedilir (CSRF önlemi)', async () => {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'email=a' });
  assert.equal(res.status, 415);
});

test('kayıt ekleme: besin değerleri sunucuda hesaplanır', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Veli', email: 'veli@test.com', password: '123456', phone: '0532 111 22 33' } });
  const res = await api('/entries', {
    method: 'POST',
    body: {
      date: today,
      meal: 'breakfast',
      items: [
        // istemcinin gönderdiği sahte değerler yok sayılır
        { food_key: 'ekmek', grams: 50, per100: { kcal: 1, protein: 0, carbs: 0, fat: 0 } },
        { name: 'Ev yapımı reçel', grams: 20, per100: { kcal: 250, protein: 0, carbs: 62, fat: 0 } },
      ],
    },
  });
  assert.equal(res.status, 201);
  const [bread, jam] = res.data.entries;
  assert.equal(bread.kcal, 132.5);
  assert.equal(bread.name, 'Ekmek (beyaz)');
  assert.equal(jam.kcal, 50);
  assert.equal(res.data.totals.kcal, 182.5);

  // değerleri olmayan bilinmeyen kalem reddedilir
  assert.equal((await api('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ name: 'gizemli', grams: 10 }] } })).status, 400);

  // gram güncellemesi orantılı yeniden hesaplar
  const patched = await api(`/entries/${bread.id}`, { method: 'PATCH', body: { grams: 100 } });
  assert.equal(patched.data.entries.find((e) => e.id === bread.id).kcal, 265);
});

test('kullanıcılar birbirinin verisini göremez ve değiştiremez', async () => {
  const a = client();
  const b = client();
  await a('/auth/register', { method: 'POST', body: { name: 'Ayşe', email: 'ayse@test.com', password: '123456', phone: '0532 111 22 33' } });
  await b('/auth/register', { method: 'POST', body: { name: 'Burak', email: 'burak@test.com', password: '123456', phone: '0532 111 22 33' } });

  const created = await a('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ food_key: 'lahmacun', grams: 130 }] } });
  const entryId = created.data.entries[0].id;
  await a('/body', { method: 'POST', body: { date: today, weight_kg: 60 } });
  const custom = await a('/foods/custom', { method: 'POST', body: { name: 'Annemin keki', kcal: 380 } });
  assert.equal(custom.status, 201);

  const bDay = await b(`/entries?date=${today}`);
  assert.equal(bDay.data.entries.length, 0);
  assert.equal((await b(`/entries/${entryId}`, { method: 'DELETE' })).status, 404);
  assert.equal((await b(`/entries/${entryId}`, { method: 'PATCH', body: { grams: 1 } })).status, 404);
  assert.equal((await b('/body')).data.items.length, 0);
  assert.equal((await b(`/foods/item/${custom.data.food.key}`)).status, 404);
  assert.equal((await b('/foods/search?q=annemin keki')).data.results.some((r) => r.custom), false);
  // B, A'nın özel besinini anahtarıyla kaydedemez
  const sneaky = await b('/entries', { method: 'POST', body: { date: today, meal: 'snack', items: [{ food_key: custom.data.food.key, grams: 100 }] } });
  assert.equal(sneaky.status, 400);

  // A'nın verisi yerinde
  assert.equal((await a(`/entries?date=${today}`)).data.entries.length, 1);
  assert.equal((await a('/foods/search?q=anemin kek')).data.results[0].name, 'Annemin keki');
});

test('profil → hedefler, vücut ölçümü güncelleme, analiz', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Can', email: 'can@test.com', password: '123456', phone: '0532 111 22 33' } });
  const prof = await api('/profile', {
    method: 'PUT',
    body: { gender: 'male', birth_date: '1995-06-01', height_cm: 180, activity_level: 'moderate', goal: 'lose', target_weight_kg: 78, weekly_rate_kg: 0.5 },
  });
  assert.equal(prof.status, 200);
  assert.ok(prof.data.targets.missing.includes('kilo'));
  assert.equal((await api('/profile', { method: 'PUT', body: { protein_pct: 50, carbs_pct: 40, fat_pct: 30 } })).status, 400);

  const addDays = (n) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  for (let i = 20; i >= 0; i -= 2) {
    await api('/body', { method: 'POST', body: { date: addDays(-i), weight_kg: 86 - (20 - i) * 0.07, waist_cm: 95, neck_cm: 40 } });
  }
  // aynı gün tekrar → güncelleme
  const again = await api('/body', { method: 'POST', body: { date: today, weight_kg: 84.5, body_fat_pct: 22 } });
  assert.equal(again.data.item.weight_kg, 84.5);
  const list = await api('/body');
  assert.equal(list.data.items.filter((r) => r.date === today).length, 1);
  assert.ok(list.data.items[1].navy_body_fat_pct > 15);
  assert.equal(list.data.targets.bmr_method.startsWith('Katch'), true);

  for (let i = 13; i >= 0; i--) {
    await api('/entries', { method: 'POST', body: { date: addDays(-i), meal: 'dinner', items: [{ food_key: 'kofte', grams: 200 }, { food_key: 'pirinc_pilavi', grams: 300 }] } });
  }
  const a = await api(`/analytics?days=30&end=${today}`);
  assert.equal(a.status, 200);
  assert.equal(a.data.logged_days, 14);
  assert.equal(a.data.streak, 14);
  assert.equal(a.data.daily.length, 30);
  assert.equal(a.data.top_foods[0].name, 'Köfte (ızgara)');
  assert.ok(a.data.weight.weekly_rate < 0);
  assert.ok(a.data.energy.estimated_tdee > 0);
  assert.ok(a.data.insights.length > 0);
  assert.equal(a.data.meals.find((m) => m.meal === 'dinner').pct, 100);
});

test('metin ayrıştırma: yazım düzeltme ve yapay zeka yedeği', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Deniz', email: 'deniz@test.com', password: '123456', phone: '0532 111 22 33' } });
  const res = await api('/foods/parse', { method: 'POST', body: { text: 'kahvaltıda 2 dilim rkmek ve zzqq' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.meal, 'breakfast');
  assert.equal(res.data.ai_used, true);
  const bread = res.data.items.find((i) => i.food_key === 'ekmek');
  assert.equal(bread.grams, 50);
  assert.equal(bread.corrected, true);
  const ai = res.data.items.find((i) => i.source === 'ai_text');
  assert.equal(ai.name, 'Hibiskus soğuk demleme');
  assert.equal(ai.estimated, true);
});

test('fotoğraf analizi: veritabanı eşleşmesi ve değer sınırlama', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Ece', email: 'ece@test.com', password: '123456', phone: '0532 111 22 33' } });
  assert.equal((await api('/ai/photo', { method: 'POST', body: { image: 'data:text/plain;base64,aGVsbG8=' } })).status, 400);
  const image = `data:image/jpeg;base64,${Buffer.from('fake-jpeg').toString('base64')}`;
  const res = await api('/ai/photo', { method: 'POST', body: { image, note: 'yarısını yedim' } });
  assert.equal(res.status, 200);
  const [rice, ezme] = res.data.items;
  // eşleşen kalemde yapay zekanın 999 kcal tahmini değil, veritabanı değeri kullanılır
  assert.equal(rice.food_key, 'pirinc_pilavi');
  assert.equal(rice.per100.kcal, 165);
  assert.equal(ezme.food_key, null);
  assert.equal(ezme.per100.kcal, 950); // mantıksız tahmin sınırlandı
  const sent = fakeClient.calls.at(-1);
  assert.equal(sent.messages[0].content[0].type, 'image');
  assert.equal(sent.messages[0].content[0].source.media_type, 'image/jpeg');
  assert.match(sent.messages[0].content[1].text, /yarısını yedim/);
  assert.equal(sent.output_config.format.type, 'json_schema');

  // önizlemeyle kaydet → günlükte fotoğraf görünür
  const saved = await api('/entries', {
    method: 'POST',
    body: { date: today, meal: 'lunch', photo: image, items: res.data.items.map((i) => ({ food_key: i.food_key, name: i.name, grams: i.grams, per100: i.per100, source: 'photo' })) },
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.photos.length, 1);
  assert.ok(saved.data.entries.every((e) => e.photo_id === saved.data.photos[0].id));
});

test('API anahtarı yoksa fotoğraf analizi kapalıdır ama yerel ayrıştırma çalışır', async () => {
  const api = client(() => disabledBase);
  const me = await api('/auth/me');
  assert.equal(me.data.ai_enabled, false);
  await api('/auth/register', { method: 'POST', body: { name: 'Fırat', email: 'firat@test.com', password: '123456', phone: '0532 111 22 33' } });
  const image = `data:image/png;base64,${Buffer.from('x').toString('base64')}`;
  assert.equal((await api('/ai/photo', { method: 'POST', body: { image } })).status, 503);
  const parsed = await api('/foods/parse', { method: 'POST', body: { text: '1 kase yogrt' } });
  assert.equal(parsed.data.ai_used, false);
  assert.equal(parsed.data.items[0].food_key, 'yogurt');
  assert.equal(parsed.data.items[0].grams, 200);
});

test('gün şeridi: son günlerin toplam kalorisi', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Hale', email: 'hale@test.com', password: '123456', phone: '0532 111 22 33' } });
  const d = (n) => { const x = new Date(`${today}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  await api('/entries', { method: 'POST', body: { date: d(-2), meal: 'breakfast', items: [{ food_key: 'ekmek', grams: 100 }] } });
  await api('/entries', { method: 'POST', body: { date: d(-2), meal: 'snack', items: [{ food_key: 'elma', grams: 100 }] } });
  const res = await api(`/entries/days?end=${today}&days=7`);
  assert.equal(res.status, 200);
  assert.equal(res.data.days.length, 7);
  assert.equal(res.data.days.at(-1).date, today);
  const twoDaysAgo = res.data.days.find((x) => x.date === d(-2));
  assert.deepEqual(twoDaysAgo, { date: d(-2), kcal: 317, count: 2 });
  assert.equal(res.data.days.find((x) => x.date === today).count, 0);
  // eski bir günün kayıtları o güne göre gelir
  const old = await api(`/entries?date=${d(-2)}`);
  assert.deepEqual(old.data.entries.map((e) => e.meal), ['breakfast', 'snack']);
});

test('kayıtlı menüler: oluştur, ekle, ara, güncelle, sil ve kullanıcıya özel', async () => {
  const api = client();
  const other = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Irmak', email: 'irmak@test.com', password: '123456', phone: '0532 111 22 33' } });
  await other('/auth/register', { method: 'POST', body: { name: 'Jale', email: 'jale@test.com', password: '123456', phone: '0532 111 22 33' } });

  // 50 g yulaf + 200 g süt + 1 muz (120 g) + tahmini bir malzeme
  const body = {
    name: 'Yulaflı kahvaltı',
    items: [
      { food_key: 'yulaf', grams: 50, portion_label: '50 g', per100: { kcal: 1 } }, // istemci değeri yok sayılır
      { food_key: 'sut', grams: 200, portion_label: '1 su bardağı' },
      { food_key: 'muz', grams: 120, portion_label: '1 adet' },
      { name: 'Ev yapımı granola', grams: 30, per100: { kcal: 450, protein: 10, carbs: 60, fat: 18, fiber: 7 } },
    ],
  };
  const created = await api('/menus', { method: 'POST', body });
  assert.equal(created.status, 201);
  const menu = created.data.menu;
  // 189.5 + 122 + 106.8 + 135 = 553.3 kcal, 400 g
  assert.equal(menu.totals.kcal, 553.3);
  assert.equal(menu.totals.grams, 400);
  assert.equal(menu.items[0].name, 'Yulaf ezmesi');
  assert.equal(menu.items[3].food_key, null);
  assert.equal(menu.food.key, `m${menu.id}`);
  assert.deepEqual(menu.food.portions, [{ unit: 'porsiyon', grams: 400, label: '1 porsiyon' }]);

  // aynı ad iki kez olmaz
  assert.equal((await api('/menus', { method: 'POST', body })).status, 409);
  // menü içinde menü olmaz
  assert.equal((await api('/menus', { method: 'POST', body: { name: 'İç içe', items: [{ food_key: menu.food.key, grams: 400 }] } })).status, 400);

  // günlüğe tek kalem olarak eklenir: 1,5 porsiyon = 600 g
  const entry = await api('/entries', { method: 'POST', body: { date: today, meal: 'breakfast', items: [{ food_key: menu.food.key, grams: 600, portion_label: '1,5 porsiyon' }] } });
  assert.equal(entry.status, 201);
  assert.equal(entry.data.entries[0].name, 'Yulaflı kahvaltı');
  assert.ok(Math.abs(entry.data.entries[0].kcal - 553.3 * 1.5) <= 0.1, String(entry.data.entries[0].kcal));

  // aramada ve yazarak eklemede bulunur (yazım hatasıyla da)
  const found = await api('/foods/search?q=yulafli kahvalti');
  assert.equal(found.data.results[0].key, menu.food.key);
  assert.equal(found.data.results[0].menu, true);
  const parsed = await api('/foods/parse', { method: 'POST', body: { text: '1 porsiyon yulafli kahvalt', use_ai: false } });
  assert.equal(parsed.data.items[0].food_key, menu.food.key);
  assert.equal(parsed.data.items[0].grams, 400);

  // başka kullanıcı göremez ve kullanamaz
  assert.equal((await other('/menus')).data.menus.length, 0);
  assert.equal((await other(`/menus/${menu.id}`)).status, 404);
  assert.equal((await other(`/foods/item/${menu.food.key}`)).status, 404);
  assert.equal((await other('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ food_key: menu.food.key, grams: 400 }] } })).status, 400);
  assert.equal((await other(`/menus/${menu.id}`, { method: 'DELETE' })).status, 404);

  // güncelle: muzu çıkar, adı değiştir
  const updated = await api(`/menus/${menu.id}`, { method: 'PUT', body: { name: 'Sade yulaf', items: body.items.slice(0, 2) } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.menu.name, 'Sade yulaf');
  assert.equal(updated.data.menu.items.length, 2);
  assert.equal((await api('/menus')).data.menus.length, 1);

  // sil: günlükteki eski kayıt etkilenmez
  assert.equal((await api(`/menus/${menu.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api('/menus')).data.menus.length, 0);
  assert.ok(Math.abs((await api(`/entries?date=${today}`)).data.entries[0].kcal - 829.95) <= 0.1);
});

test('hesap silme tüm veriyi kaldırır', async () => {
  const api = client();
  await api('/auth/register', { method: 'POST', body: { name: 'Gül', email: 'gul@test.com', password: '123456', phone: '0532 111 22 33' } });
  await api('/entries', { method: 'POST', body: { date: today, meal: 'snack', items: [{ food_key: 'elma', grams: 170 }] } });
  assert.equal((await api('/auth/account', { method: 'DELETE', body: { password: 'yanlis1' } })).status, 400);
  assert.equal((await api('/auth/account', { method: 'DELETE', body: { password: '123456' } })).status, 200);
  assert.equal((await api('/entries')).status, 401);
  assert.equal((await api('/auth/login', { method: 'POST', body: { email: 'gul@test.com', password: '123456' } })).status, 401);
});

test('Vercel\'de veritabanı yoksa geçici depolamayla çalışır ve bunu bildirir', async () => {
  const cfg = databaseConfig({ VERCEL: '1' });
  assert.deepEqual(cfg, { kind: 'node-sqlite', path: '/tmp/kalori.db', temporary: true, remote: false });
  const app = createApp({ db: openDatabase({ ...cfg, path: ':memory:' }), ai: createAI({ client: fakeClient, foods: FOODS }), loginRequired: false });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const B = `http://127.0.0.1:${s.address().port}/api`;
  try {
    const me = await (await fetch(`${B}/auth/me`)).json();
    assert.equal(me.storage_temporary, true);
    assert.equal(me.login_required, false);
    const add = await fetch(`${B}/entries`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: today, meal: 'lunch', items: [{ food_key: 'lahmacun', grams: 130 }] }) });
    assert.equal(add.status, 201);
    assert.equal((await add.json()).totals.kcal, 305.5);
  } finally {
    s.close();
  }
  // geçersiz adres yine anlaşılır hata verir
  assert.match(databaseConfig({ VERCEL: '1', DATABASE_URL: 'abc' }).error, /postgresql/);
});

test('giriş kapalı (yerel mod): oturum olmadan tek yerel kullanıcıyla çalışır', async () => {
  const db = await freshDb();
  const app = createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }), loginRequired: false });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const B = `http://127.0.0.1:${s.address().port}/api`;
  const json = { 'Content-Type': 'application/json' };
  try {
    const me = await (await fetch(`${B}/auth/me`)).json();
    assert.equal(me.login_required, false);
    assert.equal(me.user.name, 'Kullanıcı');
    const add = await fetch(`${B}/entries`, { method: 'POST', headers: json, body: JSON.stringify({ date: today, meal: 'snack', items: [{ food_key: 'muz', grams: 120 }] }) });
    assert.equal(add.status, 201);
    // çerez yok ama aynı kullanıcı: kayıt görünür
    const day = await (await fetch(`${B}/entries?date=${today}`)).json();
    assert.equal(day.entries.length, 1);
    // ad değişikliği hemen yansır
    await fetch(`${B}/profile`, { method: 'PUT', headers: json, body: JSON.stringify({ name: 'Deniz' }) });
    assert.equal((await (await fetch(`${B}/auth/me`)).json()).user.name, 'Deniz');
  } finally {
    s.close();
  }
  // varsayılan (giriş açık) uygulamada oturumsuz istek reddedilir
  assert.equal((await client()('/entries')).status, 401);
});

test('giriş açılınca girişsiz moddaki veriler ilk açılan hesaba aktarılır', async () => {
  const db = await freshDb();
  const ai = createAI({ client: fakeClient, foods: FOODS });
  const listen = (app) => new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const json = { 'Content-Type': 'application/json' };
  // 1) girişsiz kullanım: bir kayıt gir
  const open = await listen(createApp({ db, ai, loginRequired: false }));
  const O = `http://127.0.0.1:${open.address().port}/api`;
  await fetch(`${O}/entries`, { method: 'POST', headers: json, body: JSON.stringify({ date: today, meal: 'breakfast', items: [{ food_key: 'simit', grams: 110 }] }) });
  open.close();
  // 2) giriş açık: ilk kayıt olan hesap bu veriyi alır, ikinci hesap boş başlar
  const secured = await listen(createApp({ db, ai, loginRequired: true }));
  const root = () => `http://127.0.0.1:${secured.address().port}`;
  try {
    const first = client(root);
    const reg = await first('/auth/register', { method: 'POST', body: { name: 'Kaan', email: 'kaan@test.com', password: '123456', phone: '0532 111 22 33' } });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.claimed_local_data, true);
    const mine = (await first(`/entries?date=${today}`)).data.entries;
    assert.ok(mine.some((e) => e.name === 'Simit'));
    // aynı hesapla ikinci cihazdan giriş: aynı veriler
    const phone = client(root);
    assert.equal((await phone('/auth/login', { method: 'POST', body: { email: 'kaan@test.com', password: '123456' } })).status, 200);
    assert.deepEqual((await phone(`/entries?date=${today}`)).data.entries.map((e) => e.id), mine.map((e) => e.id));
    const second = client(root);
    const reg2 = await second('/auth/register', { method: 'POST', body: { name: 'Lale', email: 'lale@test.com', password: '123456', phone: '0532 111 22 33' } });
    assert.equal(reg2.data.claimed_local_data, undefined);
    assert.equal((await second(`/entries?date=${today}`)).data.entries.length, 0);
  } finally {
    secured.close();
  }
});

test('üye numaraları ve yönetici (#001) yetkisi', async () => {
  const db = await freshDb();
  if (PG_URL) { // paylaşılan PostgreSQL'de temiz başla
    await db.run('DELETE FROM users');
    await db.run('UPDATE counters SET value = 0');
  }
  const app = createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }) });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const root = () => `http://127.0.0.1:${s.address().port}`;
  try {
    const admin = client(root);
    const ayse = client(root);
    const can = client(root);
    const r1 = await admin('/auth/register', { method: 'POST', body: { name: 'Site Sahibi', email: 'sahip@test.com', password: '123456', phone: '0532 111 22 33' } });
    const r2 = await ayse('/auth/register', { method: 'POST', body: { name: 'Ayşe', email: 'ayse2@test.com', password: '123456', phone: '0532 111 22 33' } });
    assert.equal(r1.data.user.member_no, 1);
    assert.equal(r2.data.user.member_no, 2);
    assert.equal((await admin('/auth/me')).data.user.is_admin, true);
    assert.equal((await ayse('/auth/me')).data.user.is_admin, false);

    // silinen üyenin numarası tekrar kullanılmaz
    await can('/auth/register', { method: 'POST', body: { name: 'Can', email: 'can2@test.com', password: '123456', phone: '0532 111 22 33' } });
    await can('/auth/account', { method: 'DELETE', body: { password: '123456' } });
    const r4 = await client(root)('/auth/register', { method: 'POST', body: { name: 'Deniz', email: 'deniz2@test.com', password: '123456', phone: '0532 111 22 33' } });
    assert.equal(r4.data.user.member_no, 4);

    // Ayşe veri girer; yönetici görür, Ayşe yönetim uçlarına giremez
    await ayse('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ food_key: 'lahmacun', grams: 130 }] } });
    await ayse('/body', { method: 'POST', body: { date: today, weight_kg: 61.5 } });
    await ayse('/menus', { method: 'POST', body: { name: 'Öğle menüsü', items: [{ food_key: 'ayran', grams: 200 }] } });
    for (const path of ['/admin/users', '/admin/users/1', '/admin/users/1/day', '/admin/users/1/days']) {
      assert.equal((await ayse(path)).status, 403, path);
    }

    const list = await admin(`/admin/users?today=${today}`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.data.users.map((u) => u.member_no), [1, 2, 4]);
    assert.equal(list.data.totals.users, 3);
    assert.equal(list.data.totals.active_7d, 1);
    const ayseRow = list.data.users.find((u) => u.email === 'ayse2@test.com');
    assert.equal(ayseRow.entry_count, 1);
    assert.equal(ayseRow.last_weight_kg, 61.5);
    assert.equal(ayseRow.menu_count, 1);
    assert.match(ayseRow.created_at, /^\d{4}-\d{2}-\d{2}T/);
    // şifre ya da oturum bilgisi asla dönmez
    assert.ok(!JSON.stringify(list.data).includes('password'));
    assert.ok(!JSON.stringify(list.data).includes('scrypt$'));

    const detail = await admin(`/admin/users/${ayseRow.id}?today=${today}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.user.member_no, 2);
    assert.equal(detail.data.body[0].weight_kg, 61.5);
    assert.equal(detail.data.menus[0].name, 'Öğle menüsü');
    assert.equal(detail.data.analytics.logged_days, 1);
    assert.ok(!JSON.stringify(detail.data).includes('scrypt$'));
    const day = await admin(`/admin/users/${ayseRow.id}/day?date=${today}`);
    assert.equal(day.data.entries[0].name, 'Lahmacun');
    assert.equal((await admin(`/admin/users/${ayseRow.id}/days?end=${today}&days=7`)).data.days.at(-1).count, 1);
    assert.equal((await admin('/admin/users/99999')).status, 404);
    // yönetici başkasının verisini değiştiremez: yönetim uçları salt okunur
    assert.equal((await admin(`/admin/users/${ayseRow.id}`, { method: 'DELETE' })).status, 404);
  } finally {
    s.close();
  }
});

test('ADMIN_EMAILS ile yönetici belirlenebilir; girişsiz modda yönetici yoktur', async () => {
  const db = await freshDb();
  const ai = createAI({ client: fakeClient, foods: FOODS });
  const listen = (app) => new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const s = await listen(createApp({ db, ai, adminEmails: ['Patron@Test.com'] }));
  const root = () => `http://127.0.0.1:${s.address().port}`;
  try {
    const first = client(root);
    const boss = client(root);
    await first('/auth/register', { method: 'POST', body: { name: 'İlk', email: 'ilk@test.com', password: '123456', phone: '0532 111 22 33' } });
    await boss('/auth/register', { method: 'POST', body: { name: 'Patron', email: 'patron@test.com', password: '123456', phone: '0532 111 22 33' } });
    assert.equal((await first('/admin/users')).status, 403);
    assert.equal((await boss('/admin/users')).status, 200);
  } finally {
    s.close();
  }
  const open = await listen(createApp({ db, ai, loginRequired: false }));
  try {
    const me = await (await fetch(`http://127.0.0.1:${open.address().port}/api/auth/me`)).json();
    assert.equal(me.user.is_admin, false);
    assert.equal((await fetch(`http://127.0.0.1:${open.address().port}/api/admin/users`)).status, 403);
  } finally {
    open.close();
  }
});

test('telefon numarası: kayıtta zorunlu, biçimlenir, profilden güncellenir', async () => {
  const api = client();
  const base = { name: 'Mert', email: 'mert@test.com', password: '123456' };
  assert.equal((await api('/auth/register', { method: 'POST', body: base })).status, 400);
  assert.equal((await api('/auth/register', { method: 'POST', body: { ...base, phone: '12ab' } })).status, 400);
  assert.equal((await api('/auth/register', { method: 'POST', body: { ...base, phone: '0532 12' } })).status, 400);
  assert.equal((await api('/auth/register', { method: 'POST', body: { ...base, phone: '0 (532) 123-45-67' } })).status, 201);
  assert.equal((await api('/profile')).data.user.phone, '+905321234567');
  await api('/profile', { method: 'PUT', body: { phone: '+49 151 23456789' } });
  assert.equal((await api('/profile')).data.user.phone, '+4915123456789');
});

test('cihaz, giriş geçmişi ve uygulamada geçirilen süre yöneticiye görünür', async () => {
  const db = await freshDb();
  if (PG_URL) {
    await db.run('DELETE FROM users');
    await db.run('UPDATE counters SET value = 0');
  }
  let now = 1_800_000_000_000;
  const app = createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }), clock: () => now });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const root = () => `http://127.0.0.1:${s.address().port}`;
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  try {
    const admin = client(root);
    await admin('/auth/register', { method: 'POST', body: { name: 'Yönetici', email: 'yon@test.com', password: '123456', phone: '05320000001' } });
    const nil = client(root);
    await nil('/auth/register', { method: 'POST', body: { name: 'Nil', email: 'nil@test.com', password: '123456', phone: '05551234567' }, headers: { 'User-Agent': IPHONE } });
    const pc = client(root);
    await pc('/auth/login', { method: 'POST', body: { email: 'nil@test.com', password: '123456', device_hint: { platformVersion: '15.0.0' } }, headers: { 'User-Agent': WIN } });

    // 3 dakika aktif: ilk sinyal + iki dakika sonra iki sinyal; araya giren hızlı sinyal sayılmaz
    await nil('/activity/ping', { method: 'POST', body: { date: today } });
    now += 10_000;
    await pc('/activity/ping', { method: 'POST', body: { date: today } }); // ikinci sekme/cihaz, 10 sn sonra: sayılmaz
    now += 60_000;
    await nil('/activity/ping', { method: 'POST', body: { date: today } });
    now += 60_000;
    await pc('/activity/ping', { method: 'POST', body: { date: today } });

    const list = await admin(`/admin/users?today=${today}`);
    const row = list.data.users.find((u) => u.email === 'nil@test.com');
    assert.equal(row.phone, '+905551234567');
    assert.equal(row.active_seconds, 180);
    assert.equal(row.login_count, 2);
    assert.equal(row.last_device, '💻 Windows 11 · Chrome');
    assert.equal(row.last_seen_at, new Date(now).toISOString());
    assert.equal(list.data.totals.minutes_7d, 3);

    const detail = await admin(`/admin/users/${row.id}?today=${today}`);
    assert.equal(detail.data.user.phone, '+905551234567');
    assert.equal(detail.data.usage.today_seconds, 180);
    assert.equal(detail.data.usage.daily.at(-1).seconds, 180);
    assert.deepEqual(detail.data.logins.map((l) => [l.kind, l.device]), [['login', '💻 Windows 11 · Chrome'], ['register', '📱 iPhone · iOS 18.1 · Safari']]);
    assert.equal(detail.data.sessions.length, 2);
    // sıradan üye bu bilgileri göremez
    assert.equal((await nil(`/admin/users/${row.id}`)).status, 403);
  } finally {
    s.close();
  }
});

test('cihaz etiketi tanıma', async () => {
  const { describeDevice } = await import('../src/device.js');
  assert.equal(describeDevice('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36').label, '📱 Samsung SM-S918B · Android 14 · Chrome');
  assert.equal(describeDevice('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', { model: 'ELE-L29', platformVersion: '12' }).label, '📱 Huawei ELE-L29 · Android 12 · Chrome');
  assert.equal(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15').label, '💻 macOS · Safari');
  assert.equal(describeDevice('').label, '❔ Bilinmeyen cihaz');
});

test('Turso adresi verilince uzak bağlantı seçilir', () => {
  const cfg = databaseConfig({ TURSO_DATABASE_URL: 'libsql://ornek.turso.io', TURSO_AUTH_TOKEN: 'x', VERCEL: '1' });
  assert.deepEqual(cfg, { kind: 'libsql', url: 'libsql://ornek.turso.io', authToken: 'x', remote: true });
  assert.equal(databaseConfig({}, '/proje').url, 'file:/proje/data/kalori.db');
});

test('Supabase/PostgreSQL adresi seçilir ve sorgular çevrilir', async () => {
  const supa = 'postgresql://postgres.abc:sifre@aws-0-eu-central-1.pooler.supabase.com:6543/postgres';
  assert.equal(databaseConfig({ DATABASE_URL: ` ${supa} `, VERCEL: '1' }).kind, 'postgres');
  assert.equal(databaseConfig({ POSTGRES_URL: supa }).url, supa);
  assert.match(databaseConfig({ DATABASE_URL: 'https://abc.supabase.co', VERCEL: '1' }).error, /postgresql/);
  const { toPostgres } = await import('../src/db.js');
  assert.deepEqual(toPostgres('SELECT * FROM t WHERE a = ? AND b IN (?, ?)', [1, 'x', undefined]), { text: 'SELECT * FROM t WHERE a = $1 AND b IN ($2, $3)', values: [1, 'x', null] });
  assert.deepEqual(toPostgres('UPDATE t SET a=@a, b=@b WHERE id=@id AND a<>@a', [{ id: 3, a: true, b: 'y' }]), { text: 'UPDATE t SET a=$1, b=$2 WHERE id=$3 AND a<>$1', values: [1, 'y', 3] });
});

/* ── Antrenman ─────────────────────────────────────────────────────── */
const reg = async (api, name, email) => (await api('/auth/register', { method: 'POST', body: { name, email, password: '123456', phone: '0532 111 22 33' } })).data.user;

test('hareket kütüphanesi: yazım hatalı arama, kas grubu filtresi ve görseller', async () => {
  const api = client();
  await reg(api, 'Sporcu', 'sporcu@test.com');
  const search = await api(`/workouts/exercises?q=${encodeURIComponent('benc pres')}`);
  assert.equal(search.status, 200);
  assert.equal(search.data.exercises[0].name, 'Bench Press');
  assert.deepEqual(search.data.exercises[0].frames, ['/img/hareket/bench-press-start.webp', '/img/hareket/bench-press-peak.webp']);
  assert.equal((await api(`/workouts/exercises?q=${encodeURIComponent('sınav')}`)).data.exercises[0].name, 'Şınav');
  const legs = await api(`/workouts/exercises?muscle=${encodeURIComponent('Bacak')}`);
  assert.ok(legs.data.exercises.length > 10 && legs.data.exercises.every((e) => e.muscle === 'Bacak'));
  const all = await api('/workouts/exercises');
  assert.ok(all.data.exercises.length >= 100);
  // görseli olan her hareketin dosyası gerçekten var
  const { existsSync } = await import('node:fs');
  for (const e of all.data.exercises) for (const f of e.frames) assert.ok(existsSync(`public${f}`), f);
  const tpl = await api('/workouts/templates');
  assert.ok(tpl.data.templates.length >= 5);
  assert.ok(tpl.data.templates[0].days[0].exercises[0].frames.length > 0);
});

test('antrenman programları: hazır şablondan, elle, düzenleme ve silme; kullanıcıya özel', async () => {
  const api = client();
  const other = client();
  await reg(api, 'Program', 'program@test.com');
  await reg(other, 'Başkası', 'baskasi-program@test.com');
  const fromTpl = await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } });
  assert.equal(fromTpl.status, 201);
  assert.equal(fromTpl.data.program.days.length, 3);
  assert.equal((await api('/workouts/programs', { method: 'POST', body: { name: 'Boş', days: [{ name: 'A', exercises: [] }] } })).status, 400);
  assert.equal((await api('/workouts/programs', { method: 'POST', body: { name: 'X', days: [{ exercises: [{ name: 'Squat', sets: 50 }] }] } })).status, 400);
  const mine = await api('/workouts/programs', {
    method: 'POST',
    body: { name: 'Benim programım', days: [{ name: 'Pazartesi', exercises: [{ name: 'squat', sets: 5, reps: '5', weight_kg: 80, rest_sec: 180 }, { name: 'Kendi hareketim', sets: 3, reps: 12 }] }] },
  });
  assert.equal(mine.status, 201);
  const ex = mine.data.program.days[0].exercises;
  assert.equal(ex[0].muscle, 'Bacak');
  assert.ok(ex[0].frames.length === 2);
  assert.equal(ex[1].frames.length, 0);
  assert.equal(ex[1].reps, '12');
  const id = mine.data.program.id;
  assert.equal((await other(`/workouts/programs/${id}`)).status, 404);
  assert.equal((await other(`/workouts/programs/${id}`, { method: 'PUT', body: { name: 'Hack', days: [{ exercises: [{ name: 'Squat' }] }] } })).status, 404);
  const upd = await api(`/workouts/programs/${id}`, { method: 'PUT', body: { name: 'Güncel program', days: [{ name: 'A', exercises: [{ name: 'Deadlift', sets: 3, reps: '5' }] }, { name: 'B', exercises: [{ name: 'Barfiks', sets: 3, reps: 'Maks' }] }] } });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.program.days.length, 2);
  assert.equal((await api('/workouts/programs')).data.programs.length, 2);
  assert.equal((await other('/workouts/programs')).data.programs.length, 0);
  assert.equal((await other(`/workouts/programs/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await api(`/workouts/programs/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api('/workouts/programs')).data.programs.length, 1);
});

test('antrenman kaydı: hacim, rekorlar, haftalık özet ve "geçen sefer"', async () => {
  const api = client();
  const other = client();
  await reg(api, 'Kaldırıcı', 'kaldirici@test.com');
  await reg(other, 'Diğer', 'diger-kaldirici@test.com');
  const prog = (await api('/workouts/programs', { method: 'POST', body: { template: 'full-body-3' } })).data.program;
  const d1 = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await api('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'Squat', sets: [{ reps: 5, weight_kg: 100, done: false }] }] } })).status, 400);
  const first = await api('/workouts/sessions', {
    method: 'POST',
    body: {
      date: d1, program_id: prog.id, program_name: prog.name, day_name: 'Gün A', duration_min: 55,
      exercises: [
        { name: 'Squat', sets: [{ reps: 5, weight_kg: 100 }, { reps: 5, weight_kg: 100 }, { reps: 3, weight_kg: 110, done: false }] },
        { name: 'Plank', sets: [{ minutes: 1 }] },
      ],
    },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.session.volume_kg, 1000);
  assert.equal(first.data.session.set_count, 3);
  assert.deepEqual(first.data.records, []);
  const second = await api('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'squat', sets: [{ reps: 5, weight_kg: 105 }] }, { name: 'Bench Press', sets: [{ reps: 8, weight_kg: 60 }] }] } });
  assert.equal(second.status, 201);
  assert.equal(second.data.records.length, 1);
  assert.equal(second.data.records[0].name, 'squat');
  assert.ok(second.data.records[0].e1rm > second.data.records[0].previous_e1rm);
  const stats = (await api(`/workouts/stats?today=${today}`)).data;
  assert.equal(stats.total_sessions, 2);
  assert.equal(stats.this_week.sessions, 1);
  assert.equal(stats.weeks.length, 12);
  assert.equal(stats.streak_weeks >= 1, true);
  const squat = stats.records.find((r) => r.name.toLowerCase() === 'squat');
  assert.equal(squat.weight_kg, 105);
  assert.equal(squat.times, 2);
  assert.equal(stats.last.squat.sets[0].weight_kg, 105);
  assert.equal(stats.last.squat.date, today);
  // listeleme, düzenleme, silme ve başkasına kapalı olması
  const list = (await api('/workouts/sessions')).data.sessions;
  assert.equal(list.length, 2);
  assert.equal(list[0].date, today);
  const sid = second.data.session.id;
  assert.equal((await other(`/workouts/sessions/${sid}`)).status, 404);
  const edited = await api(`/workouts/sessions/${sid}`, { method: 'PUT', body: { date: today, notes: 'İyi geçti', exercises: [{ name: 'Squat', sets: [{ reps: 10, weight_kg: 50 }] }] } });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.session.volume_kg, 500);
  assert.equal(edited.data.session.notes, 'İyi geçti');
  assert.equal((await other(`/workouts/sessions/${sid}`, { method: 'DELETE' })).status, 404);
  assert.equal((await api(`/workouts/sessions/${sid}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api('/workouts/sessions')).data.sessions.length, 1);
});

/* ── Arkadaşlar ve sohbet ──────────────────────────────────────────── */
test('arkadaşlık: üye numarası/e-postayla istek, kabul, karşılıklı istek, gizlilik ve profil', async () => {
  const a = client();
  const b = client();
  const c = client();
  const d = client();
  const ua = await reg(a, 'Ayşe', 'ayse-arkadas@test.com');
  const ub = await reg(b, 'Burak', 'burak-arkadas@test.com');
  const uc = await reg(c, 'Cem', 'cem-arkadas@test.com');
  await reg(d, 'Deniz', 'deniz-arkadas@test.com');
  assert.equal((await a('/friends/requests', { method: 'POST', body: { query: `#${String(ua.member_no).padStart(3, '0')}` } })).status, 400);
  assert.equal((await a('/friends/requests', { method: 'POST', body: { query: '#99999' } })).status, 404);
  assert.equal((await a('/friends/requests', { method: 'POST', body: { query: 'merhaba' } })).status, 400);
  const sent = await a('/friends/requests', { method: 'POST', body: { query: `#${String(ub.member_no).padStart(3, '0')}` } });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.status, 'pending');
  assert.equal((await a('/friends/requests', { method: 'POST', body: { query: String(ub.member_no) } })).status, 409);
  assert.equal((await b('/social/summary')).data.pending_requests, 1);
  assert.equal((await b('/activity/ping', { method: 'POST', body: { date: today } })).data.pending_requests, 1);
  const inbox = (await b('/friends')).data;
  assert.equal(inbox.incoming.length, 1);
  assert.equal(inbox.incoming[0].user.name, 'Ayşe');
  // arkadaş olmadan profil ve sohbet kapalı
  assert.equal((await a(`/friends/${ub.id}/profile`)).status, 404);
  assert.equal((await a(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: 'selam' } })).status, 404);
  assert.equal((await c(`/friends/requests/${inbox.incoming[0].request_id}/accept`, { method: 'POST' })).status, 404);
  assert.equal((await b(`/friends/requests/${inbox.incoming[0].request_id}/accept`, { method: 'POST' })).status, 200);
  assert.equal((await a('/friends')).data.friends[0].name, 'Burak');
  // karşılıklı istek → doğrudan arkadaş
  assert.equal((await a('/friends/requests', { method: 'POST', body: { query: 'CEM-arkadas@test.com' } })).data.status, 'pending');
  assert.equal((await c('/friends/requests', { method: 'POST', body: { query: 'ayse-arkadas@test.com' } })).data.status, 'accepted');
  assert.equal((await a('/friends')).data.friends.length, 2);
  // istek iptali ve reddetme
  const toD = await b('/friends/requests', { method: 'POST', body: { query: 'deniz-arkadas@test.com' } });
  assert.equal(toD.status, 201);
  const bOut = (await b('/friends')).data.outgoing;
  assert.equal(bOut.length, 1);
  assert.equal((await b(`/friends/requests/${bOut[0].request_id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await d('/friends')).data.incoming.length, 0);

  // Burak yemek, antrenman ve kilo girer
  await b('/entries', { method: 'POST', body: { date: today, meal: 'breakfast', items: [{ food_key: 'elma', grams: 200 }] } });
  await b('/body', { method: 'POST', body: { date: today, weight_kg: 82.5 } });
  const bProg = (await b('/workouts/programs', { method: 'POST', body: { template: 'home' } })).data.program;
  await b('/workouts/sessions', { method: 'POST', body: { date: today, day_name: 'Tam Vücut', duration_min: 30, exercises: [{ name: 'Şınav', sets: [{ reps: 20 }] }] } });
  let prof = (await a(`/friends/${ub.id}/profile?today=${today}`)).data;
  assert.equal(prof.user.name, 'Burak');
  assert.ok(prof.meals.totals.kcal > 0);
  assert.equal(prof.meals.entries.length, 1);
  assert.equal(prof.meals.last7.length, 7);
  assert.equal(prof.workouts.sessions.length, 1);
  assert.equal(prof.workouts.programs.length, 1);
  assert.equal(prof.body, undefined); // kilo varsayılan olarak gizli
  assert.equal(prof.share.share_weight, false);
  const list = (await a(`/friends?today=${today}`)).data;
  const burak = list.friends.find((f) => f.id === ub.id);
  assert.ok(burak.today_kcal > 0);
  assert.equal(burak.week_workouts, 1);
  assert.equal(list.feed.length, 1);
  assert.equal(list.feed[0].user.name, 'Burak');
  assert.equal(list.leaderboard.rows[0].name, 'Burak');
  assert.ok(list.leaderboard.rows.some((r) => r.me));
  // programı kopyala
  const copy = await a(`/friends/${ub.id}/programs/${bProg.id}/copy`, { method: 'POST' });
  assert.equal(copy.status, 201);
  assert.equal((await a('/workouts/programs')).data.programs.length, 1);
  // gizlilik ayarları
  assert.deepEqual((await b('/privacy')).data, { share_meals: true, share_workouts: true, share_weight: false });
  assert.deepEqual((await b('/privacy', { method: 'PUT', body: { share_meals: false, share_weight: true, share_workouts: 'evet' } })).data, { share_meals: false, share_workouts: true, share_weight: true });
  prof = (await a(`/friends/${ub.id}/profile?today=${today}`)).data;
  assert.equal(prof.meals, undefined);
  assert.equal(prof.body.latest.weight_kg, 82.5);
  assert.equal((await a(`/friends?today=${today}`)).data.friends.find((f) => f.id === ub.id).today_kcal, null);
  await b('/privacy', { method: 'PUT', body: { share_workouts: false } });
  assert.equal((await a(`/friends/${ub.id}/programs/${bProg.id}/copy`, { method: 'POST' })).status, 403);
  assert.equal((await a(`/friends?today=${today}`)).data.feed.length, 0);
  // arkadaşlıktan çıkar
  assert.equal((await d(`/friends/${ub.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await a(`/friends/${ub.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await a(`/friends/${ub.id}/profile`)).status, 404);
  assert.equal((await b('/friends')).data.friends.length, 0);
  void uc;
});

test('sohbet: yalnızca arkadaşlar arasında, okunmadı sayısı ve okundu bilgisi', async () => {
  const a = client();
  const b = client();
  const stranger = client();
  const ua = await reg(a, 'Selin', 'selin-sohbet@test.com');
  const ub = await reg(b, 'Mert', 'mert-sohbet@test.com');
  await reg(stranger, 'Yabancı', 'yabanci-sohbet@test.com');
  await a('/friends/requests', { method: 'POST', body: { query: 'mert-sohbet@test.com' } });
  const reqId = (await b('/friends')).data.incoming[0].request_id;
  await b(`/friends/requests/${reqId}/accept`, { method: 'POST' });
  assert.equal((await a(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: '   ' } })).status, 400);
  assert.equal((await a(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: 'x'.repeat(2001) } })).status, 400);
  const m1 = await a(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: 'Selam! Bugün antrenman var mı? 💪' } });
  assert.equal(m1.status, 201);
  assert.equal(m1.data.message.mine, true);
  await a(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: '<script>alert(1)</script>' } });
  assert.equal((await stranger(`/chat/${ua.id}/messages`, { method: 'POST', body: { body: 'merhaba' } })).status, 404);
  assert.equal((await stranger(`/chat/${ua.id}/messages`)).status, 404);
  assert.equal((await b('/social/summary')).data.unread_messages, 2);
  const threads = (await b('/chat/threads')).data.threads;
  assert.equal(threads[0].user.name, 'Selin');
  assert.equal(threads[0].unread, 2);
  assert.equal(threads[0].last.body, '<script>alert(1)</script>');
  // A henüz okunmadığını görür
  assert.equal((await a(`/chat/${ub.id}/messages`)).data.read_up_to, null);
  const conv = (await b(`/chat/${ua.id}/messages`)).data;
  assert.equal(conv.messages.length, 2);
  assert.equal(conv.messages[0].mine, false);
  assert.equal(conv.friend.name, 'Selin');
  assert.equal((await b('/social/summary')).data.unread_messages, 0);
  const reply = await b(`/chat/${ua.id}/messages`, { method: 'POST', body: { body: 'Var, akşam 7 🙂' } });
  const aConv = (await a(`/chat/${ub.id}/messages`)).data;
  assert.equal(aConv.messages.length, 3);
  assert.equal(aConv.read_up_to, aConv.messages[1].id); // Mert ikisini de okudu
  // yeni mesajları yoklama
  const newer = (await a(`/chat/${ub.id}/messages?after=${aConv.messages[1].id}`)).data.messages;
  assert.deepEqual(newer.map((m) => m.id), [reply.data.message.id]);
  assert.equal((await a(`/chat/${ub.id}/messages?after=${reply.data.message.id}`)).data.messages.length, 0);
});

test('hesap silinince arkadaşlıklar, mesajlar, programlar ve antrenmanlar da silinir', async () => {
  const a = client();
  const b = client();
  const ua = await reg(a, 'Kalan', 'kalan@test.com');
  const ub = await reg(b, 'Giden', 'giden@test.com');
  await a('/friends/requests', { method: 'POST', body: { query: 'giden@test.com' } });
  await b(`/friends/requests/${(await b('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
  await b(`/chat/${ua.id}/messages`, { method: 'POST', body: { body: 'görüşürüz' } });
  await b('/workouts/programs', { method: 'POST', body: { template: 'home' } });
  await b('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'Şınav', sets: [{ reps: 10 }] }] } });
  assert.equal((await a('/social/summary')).data.unread_messages, 1);
  assert.equal((await b('/auth/account', { method: 'DELETE', body: { password: '123456' } })).status, 200);
  assert.equal((await a('/friends')).data.friends.length, 0);
  assert.equal((await a('/social/summary')).data.unread_messages, 0);
  assert.equal((await a('/chat/threads')).data.threads.length, 0);
  void ub;
});

test('yönetici paneli antrenman, program, arkadaş ve mesaj sayılarını görür (mesaj içeriği değil)', async () => {
  const db = await freshDb();
  const listen = (app) => new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const s = await listen(createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }), adminEmails: ['yonetici-fit@test.com'] }));
  const root = () => `http://127.0.0.1:${s.address().port}`;
  try {
    const boss = client(root);
    const u = client(root);
    const ub = await reg(boss, 'Yönetici', 'yonetici-fit@test.com');
    const uu = await reg(u, 'Üye', 'uye-fit@test.com');
    await u('/friends/requests', { method: 'POST', body: { query: 'yonetici-fit@test.com' } });
    await boss(`/friends/requests/${(await boss('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
    await u(`/chat/${ub.id}/messages`, { method: 'POST', body: { body: 'gizli mesaj' } });
    await u('/workouts/programs', { method: 'POST', body: { template: 'ppl' } });
    await u('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'Bench Press', sets: [{ reps: 8, weight_kg: 50 }] }] } });
    const list = (await boss('/admin/users')).data;
    const row = list.users.find((x) => x.id === uu.id);
    assert.equal(row.workout_count, 1);
    assert.equal(row.program_count, 1);
    assert.equal(row.friend_count, 1);
    assert.equal(row.messages_sent, 1);
    assert.ok(list.totals.workouts >= 1);
    const detail = (await boss(`/admin/users/${uu.id}`)).data;
    assert.equal(detail.workouts.length, 1);
    assert.equal(detail.programs.length, 1);
    assert.equal(detail.friends[0].name, 'Yönetici');
    assert.deepEqual(detail.messages, { sent: 1, received: 0 });
    assert.ok(!JSON.stringify(detail).includes('gizli mesaj'));
  } finally {
    s.close();
  }
});

/* ── Haftalık plan, adımlar, form fotoğrafları ─────────────────────── */
const mondayOf = (d) => {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
};
const plusDays = (d, n) => {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};

test('haftalık plan: günlere antrenman atama, yapıldı/kaçırıldı takibi ve sıradaki antrenman', async () => {
  const api = client();
  const other = client();
  await reg(api, 'Planlı', 'planli@test.com');
  await reg(other, 'Başka Planlı', 'baska-planli@test.com');
  const ppl = (await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } })).data.program;
  const otherProg = (await other('/workouts/programs', { method: 'POST', body: { template: 'home' } })).data.program;
  // Çarşamba "bugün" sayılır: Pzt İtiş, Sal Çekiş, Çar Bacak, Cum İtiş
  const mon = mondayOf(today);
  const wed = plusDays(mon, 2);
  const empty = (await api(`/workouts/schedule?today=${wed}`)).data;
  assert.equal(empty.has_plan, false);
  assert.equal(empty.days.length, 7);
  assert.equal(empty.days[0].label, 'Pazartesi');
  assert.equal((await api(`/workouts/schedule?today=${wed}`, { method: 'PUT', body: { days: [{ weekday: 0, program_id: otherProg.id, day_index: 0 }] } })).status, 400);
  assert.equal((await api(`/workouts/schedule?today=${wed}`, { method: 'PUT', body: { days: [{ weekday: 0, program_id: ppl.id, day_index: 9 }] } })).status, 400);
  assert.equal((await api(`/workouts/schedule?today=${wed}`, { method: 'PUT', body: { days: [{ weekday: 7, program_id: ppl.id }] } })).status, 400);
  const put = await api(`/workouts/schedule?today=${wed}`, {
    method: 'PUT',
    body: { days: [{ weekday: 0, program_id: ppl.id, day_index: 0 }, { weekday: 1, program_id: ppl.id, day_index: 1 }, { weekday: 2, program_id: ppl.id, day_index: 2 }, { weekday: 3, program_id: null }, { weekday: 4, program_id: ppl.id, day_index: 0 }] },
  });
  assert.equal(put.status, 200);
  const d = put.data.days;
  assert.equal(d[0].day_name, ppl.days[0].name);
  assert.equal(d[1].day_name, ppl.days[1].name);
  assert.ok(d[2].preview.length > 0 && d[2].preview[0].frames.length > 0);
  assert.deepEqual(d.map((x) => x.status), ['missed', 'missed', 'today', 'rest', 'planned', 'rest', 'rest']);
  assert.equal(put.data.next.weekday, 2);
  // Pazartesi antrenman yapıldı → done; bugün yapıldı → sıradaki Cuma
  await api('/workouts/sessions', { method: 'POST', body: { date: mon, program_id: ppl.id, day_name: ppl.days[0].name, exercises: [{ name: 'Bench Press', sets: [{ reps: 5, weight_kg: 60 }] }] } });
  await api('/workouts/sessions', { method: 'POST', body: { date: wed, program_id: ppl.id, day_name: ppl.days[2].name, exercises: [{ name: 'Squat', sets: [{ reps: 5, weight_kg: 80 }] }] } });
  const after = (await api(`/workouts/schedule?today=${wed}`)).data;
  assert.deepEqual(after.days.map((x) => x.status), ['done', 'missed', 'done', 'rest', 'planned', 'rest', 'rest']);
  assert.deepEqual(after.completion, { planned: 4, due: 3, done: 2, extra: 0 });
  assert.equal(after.next.weekday, 4);
  // başkası göremez; program silinince plandan da çıkar
  assert.equal((await other(`/workouts/schedule?today=${wed}`)).data.has_plan, false);
  await api(`/workouts/programs/${ppl.id}`, { method: 'DELETE' });
  assert.equal((await api(`/workouts/schedule?today=${wed}`)).data.has_plan, false);
});

test('adımlar: elle giriş, güncelleme, hedef, özet ve arkadaşa görünmesi', async () => {
  const api = client();
  const friend = client();
  const u = await reg(api, 'Yürüyen', 'yuruyen@test.com');
  await reg(friend, 'Arkadaşı', 'yuruyen-arkadas@test.com');
  const y = plusDays(today, -1);
  assert.equal((await api('/steps', { method: 'PUT', body: { date: today, steps: -5 } })).status, 400);
  assert.equal((await api('/steps', { method: 'PUT', body: { date: plusDays(today, 5), steps: 100 } })).status, 400);
  assert.equal((await api('/steps', { method: 'PUT', body: { date: y, steps: 12000 } })).status, 200);
  const put = await api('/steps', { method: 'PUT', body: { date: today, steps: 6543.4, end: today } });
  assert.equal(put.data.today.steps, 6543);
  assert.equal(put.data.goal, 10000);
  assert.equal(put.data.days.length, 30);
  assert.equal(put.data.avg_7, Math.round((12000 + 6543) / 2));
  assert.equal(put.data.goal_days_7, 1);
  assert.equal(put.data.best.steps, 12000);
  await api('/steps', { method: 'PUT', body: { date: today, steps: 8000 } });
  assert.equal((await api(`/steps?end=${today}&days=7`)).data.today.steps, 8000);
  assert.equal((await api('/steps/goal', { method: 'PUT', body: { goal: 500 } })).status, 400);
  assert.equal((await api('/steps/goal', { method: 'PUT', body: { goal: 7500 } })).data.goal, 7500);
  const s = (await api(`/steps?end=${today}&days=7`)).data;
  assert.equal(s.goal, 7500);
  assert.equal(s.goal_days_7, 2);
  // 0 girilirse o günün kaydı silinir
  await api('/steps', { method: 'PUT', body: { date: y, steps: 0 } });
  assert.equal((await api(`/steps?end=${today}&days=7`)).data.days.find((x) => x.date === y).steps, null);
  // arkadaşı (antrenman paylaşımı açıkken) bugünkü adımları görür
  await friend('/friends/requests', { method: 'POST', body: { query: 'yuruyen@test.com' } });
  await api(`/friends/requests/${(await api('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
  const prof = (await friend(`/friends/${u.id}/profile?today=${today}`)).data;
  assert.equal(prof.steps.today, 8000);
  assert.equal(prof.steps.goal, 7500);
  await api('/privacy', { method: 'PUT', body: { share_workouts: false } });
  assert.equal((await friend(`/friends/${u.id}/profile?today=${today}`)).data.steps, undefined);
});

test('form fotoğrafları: yükleme, kilo eşleme, yalnızca sahibine görünür, boyut sınırı ve silme', async () => {
  const api = client();
  const other = client();
  const u = await reg(api, 'Formda', 'formda@test.com');
  await reg(other, 'Meraklı', 'merakli@test.com');
  const tiny = `data:image/jpeg;base64,${Buffer.from('fake-jpeg-bytes').toString('base64')}`;
  await api('/body', { method: 'POST', body: { date: plusDays(today, -3), weight_kg: 80.5 } });
  assert.equal((await api('/progress-photos', { method: 'POST', body: { date: today, image: 'data:text/html;base64,PGI+', thumb: tiny } })).status, 400);
  const big = `data:image/jpeg;base64,${'A'.repeat(2_200_000)}`;
  assert.equal((await api('/progress-photos', { method: 'POST', body: { date: today, image: big, thumb: tiny } })).status, 400);
  const created = await api('/progress-photos', { method: 'POST', body: { date: today, pose: 'side', note: '8. hafta', image: tiny, thumb: tiny } });
  assert.equal(created.status, 201);
  assert.equal(created.data.photo.pose, 'side');
  assert.equal(created.data.photo.weight_kg, 80.5);
  assert.equal(created.data.photo.image, undefined);
  const id = created.data.photo.id;
  const list = (await api('/progress-photos')).data.photos;
  assert.equal(list.length, 1);
  assert.equal(list[0].thumb, tiny);
  assert.equal((await api(`/progress-photos/${id}`)).data.photo.image, tiny);
  // başkası göremez, değiştiremez, silemez
  assert.equal((await other(`/progress-photos/${id}`)).status, 404);
  assert.equal((await other('/progress-photos')).data.photos.length, 0);
  assert.equal((await other(`/progress-photos/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await other(`/progress-photos/${id}`, { method: 'PATCH', body: { note: 'x' } })).status, 404);
  // arkadaş olsa bile profilinde görünmez
  await other('/friends/requests', { method: 'POST', body: { query: 'formda@test.com' } });
  await api(`/friends/requests/${(await api('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
  assert.ok(!JSON.stringify((await other(`/friends/${u.id}/profile?today=${today}`)).data).includes('fake'));
  const patched = await api(`/progress-photos/${id}`, { method: 'PATCH', body: { pose: 'front', date: plusDays(today, -5) } });
  assert.equal(patched.data.photo.pose, 'front');
  assert.equal(patched.data.photo.weight_kg, null); // o tarihte kilo kaydı yok
  assert.equal((await api(`/progress-photos/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api('/progress-photos')).data.photos.length, 0);
});

test('hesap silinince adımlar, form fotoğrafları ve haftalık plan da silinir; yönetici yalnızca sayıları görür', async () => {
  const db = await freshDb();
  const listen = (app) => new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const s = await listen(createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }), adminEmails: ['yonetici-takip@test.com'] }));
  const root = () => `http://127.0.0.1:${s.address().port}`;
  try {
    const boss = client(root);
    const u = client(root);
    await reg(boss, 'Yönetici', 'yonetici-takip@test.com');
    const uu = await reg(u, 'Takipçi', 'takipci@test.com');
    const tiny = `data:image/jpeg;base64,${Buffer.from('gizli-form-foto').toString('base64')}`;
    await u('/steps', { method: 'PUT', body: { date: today, steps: 4321 } });
    await u('/progress-photos', { method: 'POST', body: { date: today, image: tiny, thumb: tiny } });
    const prog = (await u('/workouts/programs', { method: 'POST', body: { template: 'home' } })).data.program;
    await u('/workouts/schedule', { method: 'PUT', body: { days: [{ weekday: 0, program_id: prog.id, day_index: 0 }] } });
    const row = (await boss('/admin/users')).data.users.find((x) => x.id === uu.id);
    assert.equal(row.last_steps, 4321);
    assert.equal(row.photo_count, 1);
    const detail = (await boss(`/admin/users/${uu.id}?today=${today}`)).data;
    assert.equal(detail.progress_photo_count, 1);
    assert.equal(detail.steps.days.at(-1).steps, 4321);
    assert.equal(detail.schedule.has_plan, true);
    assert.ok(!JSON.stringify(detail).includes(tiny.slice(-12)));
    assert.equal((await u('/auth/account', { method: 'DELETE', body: { password: '123456' } })).status, 200);
    for (const t of ['steps', 'progress_photos', 'workout_schedule']) {
      assert.equal(Number((await db.get(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, uu.id)).n), 0, t);
    }
  } finally {
    s.close();
  }
});

test('ısınma setleri: programda ayrı tutulur, hacme ve rekora katılmaz', async () => {
  const api = client();
  await reg(api, 'Isınan', 'isinan@test.com');
  const p = (await api('/workouts/programs', { method: 'POST', body: { name: 'Isınmalı', days: [{ name: 'A', exercises: [{ name: 'Squat', warmup_sets: 2, sets: 3, reps: '5', rest_sec: 120 }] }] } })).data.program;
  assert.equal(p.days[0].exercises[0].warmup_sets, 2);
  assert.equal(p.days[0].exercises[0].rest_sec, undefined);
  assert.equal((await api('/workouts/programs', { method: 'POST', body: { name: 'X', days: [{ exercises: [{ name: 'Squat', warmup_sets: 11 }] }] } })).status, 400);
  const tpl = (await api('/workouts/templates')).data.templates.find((t) => t.key === 'ppl');
  assert.equal(tpl.days[0].exercises[0].warmup_sets, 2);
  const s = await api('/workouts/sessions', {
    method: 'POST',
    body: { date: today, exercises: [{ name: 'Squat', sets: [{ reps: 10, weight_kg: 40, warmup: true }, { reps: 5, weight_kg: 300, warmup: true }, { reps: 5, weight_kg: 100 }] }] },
  });
  assert.equal(s.data.session.volume_kg, 500);
  assert.equal(s.data.session.set_count, 1);
  assert.equal(s.data.session.exercises[0].sets[0].warmup, true);
  const stats = (await api(`/workouts/stats?today=${today}`)).data;
  assert.equal(stats.records[0].weight_kg, 100); // 300 kg ısınma seti rekor sayılmaz
  assert.equal(stats.last.squat.sets.length, 1);
  assert.equal(stats.last.squat.warmups.length, 2);
  // yalnızca ısınma setleri de kaydedilebilir (ör. hafif gün)
  const only = await api('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'Squat', sets: [{ reps: 10, weight_kg: 40, warmup: true }] }] } });
  assert.equal(only.status, 201);
  assert.equal(only.data.session.set_count, 0);
});

test('forma girme dönemi: başlat, ilerleme, erken bitir, süre dolunca analiz', async () => {
  const api = client();
  const other = client();
  await reg(api, 'Dönemci', 'donemci@test.com');
  await reg(other, 'Diğer Dönemci', 'diger-donemci@test.com');
  const start = plusDays(today, -13);
  assert.equal((await api(`/periods?today=${start}`)).data.active, null);
  assert.equal((await api(`/periods?today=${start}`, { method: 'POST', body: { days: 0 } })).status, 400);
  assert.equal((await api(`/periods?today=${start}`, { method: 'POST', body: { days: 181 } })).status, 400);
  const made = await api(`/periods?today=${start}`, { method: 'POST', body: { days: 14 } });
  assert.equal(made.status, 201);
  assert.equal(made.data.period.end_date, today);
  assert.equal(made.data.period.state, 'active');
  assert.equal(made.data.period.day_number, 1);
  assert.equal((await api(`/periods?today=${start}`, { method: 'POST', body: { days: 7 } })).status, 409);
  // dönem içinde kayıtlar
  await api('/body', { method: 'POST', body: { date: start, weight_kg: 90 } });
  await api('/entries', { method: 'POST', body: { date: start, meal: 'lunch', items: [{ food_key: 'elma', grams: 300 }] } });
  await api('/entries', { method: 'POST', body: { date: plusDays(start, 3), meal: 'lunch', items: [{ food_key: 'elma', grams: 200 }] } });
  await api('/workouts/sessions', { method: 'POST', body: { date: plusDays(start, 2), exercises: [{ name: 'Squat', sets: [{ reps: 5, weight_kg: 100 }] }] } });
  await api('/steps', { method: 'PUT', body: { date: plusDays(start, 1), steps: 9000 } });
  await api('/body', { method: 'POST', body: { date: plusDays(start, 10), weight_kg: 88.4 } });
  // 6. gün: sürüyor
  const mid = (await api(`/periods?today=${plusDays(start, 5)}`)).data.active;
  assert.equal(mid.day_number, 6);
  assert.equal(mid.days_left, 8);
  // son gün hâlâ açık, ertesi gün kapanır ve analiz gelir
  assert.equal((await api(`/periods?today=${today}`)).data.active.day_number, 14);
  const after = (await api(`/periods?today=${plusDays(today, 1)}`)).data;
  assert.equal(after.active, null);
  assert.equal(after.latest_finished.state, 'completed');
  const id = made.data.period.id;
  const rep = (await api(`/periods/${id}/report?today=${plusDays(today, 1)}`)).data;
  assert.equal(rep.range.days, 14);
  assert.equal(rep.summary.logged_days, 2);
  assert.equal(rep.summary.logging_pct, 14);
  assert.equal(rep.weight.start, 90);
  assert.equal(rep.weight.end, 88.4);
  assert.equal(rep.weight.change, -1.6);
  assert.equal(rep.workouts.count, 1);
  assert.equal(rep.steps.avg, 9000);
  assert.equal(rep.daily.length, 14);
  assert.ok(rep.score >= 0 && rep.score <= 100);
  assert.ok(rep.notes.length >= 3);
  assert.equal((await other(`/periods/${id}/report`)).status, 404);
  // yeni dönem ve erken bitirme
  const second = (await api(`/periods?today=${plusDays(today, 1)}`, { method: 'POST', body: { days: 21 } })).data.period;
  const ended = await api(`/periods/${second.id}/end?today=${plusDays(today, 3)}`, { method: 'POST' });
  assert.equal(ended.data.period.state, 'ended');
  assert.equal(ended.data.period.end_date, plusDays(today, 3));
  assert.equal((await api(`/periods/${second.id}/end?today=${plusDays(today, 3)}`, { method: 'POST' })).status, 400);
  const list = (await api(`/periods?today=${plusDays(today, 3)}`)).data;
  assert.equal(list.active, null);
  assert.equal(list.finished.length, 2);
  assert.equal(list.latest_finished.id, second.id);
  assert.equal((await other(`/periods/${second.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await api(`/periods/${second.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api(`/periods?today=${plusDays(today, 3)}`)).data.finished.length, 1);
});

test('antrenman takvimi: tarih aralığındaki kayıtlar ve geçmiş bir güne kayıt', async () => {
  const api = client();
  const other = client();
  await reg(api, 'Takvimci', 'takvimci@test.com');
  await reg(other, 'Başka Takvimci', 'baska-takvimci@test.com');
  const p = (await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } })).data.program;
  const d1 = plusDays(today, -3);
  const d2 = plusDays(today, -40);
  for (const date of [d1, d2, today]) {
    await api('/workouts/sessions', { method: 'POST', body: { date, program_id: p.id, program_name: p.name, day_name: p.days[0].name, exercises: [{ name: 'Bench Press', sets: [{ reps: 8, weight_kg: 60 }] }] } });
  }
  await other('/workouts/sessions', { method: 'POST', body: { date: d1, exercises: [{ name: 'Squat', sets: [{ reps: 5, weight_kg: 80 }] }] } });
  const month = (await api(`/workouts/sessions?from=${plusDays(today, -10)}&to=${today}`)).data.sessions;
  assert.deepEqual(month.map((x) => x.date), [d1, today]);
  assert.equal(month[0].day_name, p.days[0].name);
  assert.equal(month[0].exercises, undefined); // takvim için kısa özet
  assert.equal((await api(`/workouts/sessions?from=${plusDays(today, 1)}&to=${plusDays(today, 5)}`)).data.sessions.length, 0);
  assert.equal((await api('/workouts/sessions?limit=2')).data.sessions.length, 2);
});

/* ── Ban, duyuru, üye listesi ──────────────────────────────────────── */
async function adminServer(extra = {}) {
  const db = await freshDb();
  const listen = (app) => new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const s = await listen(createApp({ db, ai: createAI({ client: fakeClient, foods: FOODS }), authLimit: { windowMs: 60_000, max: 1000 }, ...extra }));
  return { db, s, root: () => `http://127.0.0.1:${s.address().port}` };
}

test('tüm üyeler listesi, çevrimiçi sayısı ve listeden arkadaş ekleme', async () => {
  const { s, root } = await adminServer();
  try {
    const a = client(root);
    const b = client(root);
    const c = client(root);
    const ua = await reg(a, 'Liste A', 'liste-a@test.com');
    const ub = await reg(b, 'Liste B', 'liste-b@test.com');
    await reg(c, 'Liste C', 'liste-c@test.com');
    await a('/activity/ping', { method: 'POST', body: { date: today } });
    await b('/activity/ping', { method: 'POST', body: { date: today } });
    const list = (await c('/users')).data;
    assert.ok(list.users.length >= 3);
    assert.ok(list.online_count >= 2);
    assert.equal(list.users.find((u) => u.id === ua.id).online, true);
    assert.equal(list.users.find((u) => u.name === 'Liste C').relation, 'me');
    assert.equal((await c('/users/online')).data.online_count, list.online_count);
    // + ile ekle
    const sent = await c('/friends/requests', { method: 'POST', body: { user_id: ub.id } });
    assert.equal(sent.status, 201);
    assert.equal((await c('/users')).data.users.find((u) => u.id === ub.id).relation, 'outgoing');
    const fromB = (await b('/users')).data.users.find((u) => u.name === 'Liste C');
    assert.equal(fromB.relation, 'incoming');
    await b(`/friends/requests/${fromB.request_id}/accept`, { method: 'POST' });
    assert.equal((await c('/users')).data.users.find((u) => u.id === ub.id).relation, 'friend');
    assert.equal((await c('/friends/requests', { method: 'POST', body: { user_id: 999999 } })).status, 404);
  } finally {
    s.close();
  }
});

test('yönetici: ban (giriş ve oturum kapanır, listelerden çıkar), ban kaldırma ve herkese duyuru', async () => {
  const { s, root } = await adminServer({ adminEmails: ['patron-ban@test.com'] });
  try {
    const boss = client(root);
    const u = client(root);
    const friend = client(root);
    const ub = await reg(boss, 'Patron', 'patron-ban@test.com');
    const uu = await reg(u, 'Kural Bozan', 'kural@test.com');
    await reg(friend, 'Arkadaşı', 'kural-arkadas@test.com');
    await friend('/friends/requests', { method: 'POST', body: { user_id: uu.id } });
    await u(`/friends/requests/${(await u('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
    assert.equal((await u('/friends/requests', { method: 'POST', body: { user_id: ub.id } })).status, 201);
    assert.equal((await u(`/admin/users/${ub.id}/ban`, { method: 'POST', body: {} })).status, 403);
    assert.equal((await boss(`/admin/users/${ub.id}/ban`, { method: 'POST', body: {} })).status, 400); // kendini banlayamaz
    assert.equal((await boss(`/admin/users/${uu.id}/ban`, { method: 'POST', body: { reason: 'Spam' } })).status, 200);
    assert.equal((await u('/entries')).status, 401); // oturum kapandı
    const login = await u('/auth/login', { method: 'POST', body: { email: 'kural@test.com', password: '123456' } });
    assert.equal(login.status, 403);
    assert.match(login.data.error, /Spam/);
    assert.ok(!(await friend('/users')).data.users.some((x) => x.id === uu.id));
    assert.equal((await friend('/friends')).data.friends.length, 0);
    assert.equal((await friend('/friends/requests', { method: 'POST', body: { user_id: uu.id } })).status, 404);
    const row = (await boss('/admin/users')).data.users.find((x) => x.id === uu.id);
    assert.ok(row.banned_at);
    assert.equal(row.ban_reason, 'Spam');
    assert.equal((await boss(`/admin/users/${uu.id}/unban`, { method: 'POST' })).status, 200);
    assert.equal((await u('/auth/login', { method: 'POST', body: { email: 'kural@test.com', password: '123456' } })).status, 200);

    // duyuru
    assert.equal((await friend('/admin/announcements', { method: 'POST', body: { body: 'Merhaba' } })).status, 403);
    assert.equal((await friend('/announcements/current')).data.announcement, null);
    const ann = await boss('/admin/announcements', { method: 'POST', body: { body: 'Pazar günü toplu yürüyüş var! 🚶' } });
    assert.equal(ann.status, 201);
    const cur = (await friend('/announcements/current')).data.announcement;
    assert.equal(cur.body, 'Pazar günü toplu yürüyüş var! 🚶');
    await friend(`/announcements/${cur.id}/dismiss`, { method: 'POST' });
    assert.equal((await friend('/announcements/current')).data.announcement, null);
    assert.equal((await u('/announcements/current')).data.announcement.id, cur.id);
    assert.equal((await boss('/admin/announcements')).data.announcements[0].reads, 1);
    await boss(`/admin/announcements/${cur.id}`, { method: 'DELETE' });
    assert.equal((await u('/announcements/current')).data.announcement, null);
  } finally {
    s.close();
  }
});

/* ── Telegram botu ─────────────────────────────────────────────────── */
test('Telegram: bağlama, 23:59 adım sorusu (cevap sorulan güne yazılır), /adim, bugünkü program, duyuru', async () => {
  const sent = [];
  let mid = 1000;
  const fakeTg = {
    enabled: true,
    async call(method, payload = {}) {
      sent.push({ method, ...payload });
      if (method === 'getMe') return { username: 'FitTestBot' };
      if (method === 'sendMessage') return { message_id: ++mid };
      if (method === 'getWebhookInfo') return { url: '', pending_update_count: 0 };
      return true;
    },
  };
  // 1 Ocak 2027 23:59 (Türkiye) = 20:59 UTC
  let now = Date.parse('2027-01-01T20:59:00Z');
  const { s, root } = await adminServer({
    adminEmails: ['tg-yonetici@test.com'],
    clock: () => now,
    telegram: fakeTg,
    telegramConfig: { token: 't', webhookSecret: 'kanca', cronSecret: 'gece', timeZone: 'Europe/Istanbul' },
  });
  const hook = (text, extra = {}) => fetch(`${root()}/api/telegram/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'kanca' },
    body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: 555, type: 'private' }, from: { id: 555, username: 'arda' }, text, ...extra } }),
  });
  const lastText = () => sent.filter((m) => m.method === 'sendMessage').at(-1)?.text || '';
  const cron = (auth = 'Bearer gece') => fetch(`${root()}/api/telegram/cron`, { headers: auth ? { authorization: auth } : {} });
  try {
    const boss = client(root);
    const api = client(root);
    await reg(boss, 'TG Yönetici', 'tg-yonetici@test.com');
    await reg(api, 'Arda Tg', 'arda-tg@test.com');
    let st = (await api('/telegram/status')).data;
    assert.deepEqual([st.enabled, st.linked, st.bot_username], [true, false, 'FitTestBot']);
    const link = (await api('/telegram/link', { method: 'POST' })).data;
    const token = /start=([A-Za-z0-9_-]+)/.exec(link.url)[1];
    assert.match(link.url, /^https:\/\/t\.me\/FitTestBot\?start=/);
    // gizli başlık olmadan reddedilir
    assert.equal((await fetch(`${root()}/api/telegram/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    // bağlanmamış sohbet
    await hook('merhaba');
    assert.match(lastText(), /Telegram'ı bağla/);
    await hook(`/start ${token}`);
    assert.match(lastText(), /Hesabın bağlandı: Arda Tg/);
    st = (await api('/telegram/status')).data;
    assert.deepEqual([st.linked, st.username, st.steps_reminder], [true, 'arda', true]);
    await hook(`/start ${token}`); // kod tek kullanımlık
    assert.match(lastText(), /süresi dolmuş/);

    // gece sorusu
    assert.equal((await cron(null)).status, 401);
    assert.equal((await cron('Bearer yanlis')).status, 401);
    const r1 = await (await cron()).json();
    assert.deepEqual(r1, { date: '2027-01-01', sent: 1, skipped: 0, failed: 0 });
    const q = sent.filter((m) => m.method === 'sendMessage').at(-1);
    assert.equal(q.chat_id, '555');
    assert.match(q.text, /1 Ocak günü kaç adım attın/);
    assert.equal(q.reply_markup.force_reply, true);
    assert.equal((await (await cron()).json()).skipped, 1); // aynı gün ikinci kez sormaz

    // ertesi sabah 09:00 cevap → 1 Ocak'a yazılır
    now = Date.parse('2027-01-02T06:00:00Z');
    await hook('8.500');
    assert.match(lastText(), /1 Ocak: 8\.500 adım kaydedildi/);
    assert.equal((await api('/steps?end=2027-01-01&days=1')).data.days[0].steps, 8500);
    // bekleyen soru kalmadı → yeni sayı bugüne (2 Ocak)
    await hook('3000');
    assert.match(lastText(), /2 Ocak: 3\.000 adım/);
    await hook('/adim 4200');
    assert.equal((await api('/steps?end=2027-01-02&days=1')).data.days[0].steps, 4200);
    await hook('/adim 999999');
    assert.match(lastText(), /çok büyük/);

    // 2 Ocak gecesi sorulan soruya 3 Ocak'ta "yanıtla" ile cevap
    now = Date.parse('2027-01-02T20:59:30Z');
    await cron();
    const q2 = mid;
    now = Date.parse('2027-01-03T08:00:00Z');
    await hook('12000', { reply_to_message: { message_id: q2 } });
    assert.match(lastText(), /2 Ocak: 12\.000 adım/);
    assert.equal((await api('/steps?end=2027-01-02&days=1')).data.days[0].steps, 12000);

    // bugünkü programım
    await hook('📋 Bugünkü programım');
    assert.match(lastText(), /Henüz antrenman programın yok/);
    const prog = (await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } })).data.program;
    // 3 Ocak 2027 Pazar → weekday 6
    await api('/workouts/schedule?today=2027-01-03', { method: 'PUT', body: { days: [{ weekday: 6, program_id: prog.id, day_index: 2 }] } });
    await hook('/program');
    assert.match(lastText(), new RegExp(`Bugün \\(Pazar\\)\\n${prog.days[2].name}`));
    assert.match(lastText(), /Squat — 2 ısınma \+ 4×6-8/);
    await hook('bunu anlamaz');
    assert.match(lastText(), /anlayamadım/);

    // /durdur → gece sorulmaz
    await hook('/durdur');
    now = Date.parse('2027-01-03T20:59:00Z');
    assert.equal((await (await cron()).json()).sent, 0);
    await hook('/baslat');
    assert.equal((await (await cron()).json()).sent, 1);

    // duyuru Telegram'a da gider
    const ann = await boss('/admin/announcements', { method: 'POST', body: { body: 'Yarın bakım var', telegram: true } });
    assert.equal(ann.data.telegram_sent, 1);
    assert.match(lastText(), /📣 Duyuru\n\nYarın bakım var/);

    // yönetim: kurulum
    const setup = await boss('/admin/telegram/setup', { method: 'POST' });
    assert.equal(setup.status, 200);
    const wh = sent.find((m) => m.method === 'setWebhook');
    assert.match(wh.url, /\/api\/telegram\/webhook$/);
    assert.equal(wh.secret_token, 'kanca');
    const info = (await boss('/admin/telegram')).data;
    assert.deepEqual([info.enabled, info.cron_ready, info.linked_users], [true, true, 1]);
    assert.equal((await api('/admin/telegram')).status, 403);

    // banlanan üye botu kullanamaz
    const uid = (await api('/auth/me')).data.user.id;
    await boss(`/admin/users/${uid}/ban`, { method: 'POST', body: {} });
    await hook('5000');
    assert.match(lastText(), /askıya/);
    now = Date.parse('2027-01-04T20:59:00Z');
    assert.equal((await (await cron()).json()).sent, 0);
    // bağlantıyı kaldır
    await boss(`/admin/users/${uid}/unban`, { method: 'POST' });
    await api('/auth/login', { method: 'POST', body: { email: 'arda-tg@test.com', password: '123456' } });
    await api('/telegram/link', { method: 'DELETE' });
    assert.equal((await api('/telegram/status')).data.linked, false);
  } finally {
    s.close();
  }
});

test('Telegram kapalıyken bağlama ve webhook çalışmaz', async () => {
  const api = client();
  await reg(api, 'Tgsiz', 'tgsiz@test.com');
  assert.equal((await api('/telegram/status')).data.enabled, false);
  assert.equal((await api('/telegram/link', { method: 'POST' })).status, 503);
  assert.equal((await fetch(`${base}/api/telegram/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/api/telegram/cron`)).status, 401);
});

test('Telegram: kilo, yemek (dönem başlatma ve öğün seçimi), menülerim ve antrenman düğmeleri', async () => {
  const sent = [];
  let mid = 5000;
  const fakeTg = {
    enabled: true,
    async call(method, payload = {}) {
      sent.push({ method, ...payload });
      if (method === 'getMe') return { username: 'FitTestBot' };
      if (method === 'sendMessage') return { message_id: ++mid };
      if (method === 'getWebhookInfo') return { url: 'https://x/api/telegram/webhook', allowed_updates: ['message', 'edited_message'] };
      return true;
    },
  };
  let now = Date.parse('2027-02-10T09:00:00Z'); // 10 Şubat 2027 Çarşamba, 12:00 Türkiye
  const { s, root } = await adminServer({
    adminEmails: ['tg2-yonetici@test.com'], clock: () => now, telegram: fakeTg,
    telegramConfig: { token: 't', webhookSecret: 'kanca2', cronSecret: 'gece', timeZone: 'Europe/Istanbul' },
  });
  const post = (body) => fetch(`${root()}/api/telegram/webhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'kanca2' }, body: JSON.stringify(body),
  });
  const hook = (text, extra = {}) => post({ message: { message_id: 1, chat: { id: 777, type: 'private' }, from: { id: 777, username: 'sporcu' }, text, ...extra } });
  const tap = (data, messageId = 42, chat = 777) => post({ callback_query: { id: `cb${Math.random()}`, from: { id: chat }, message: { message_id: messageId, chat: { id: chat, type: 'private' } }, data } });
  const lastSend = () => sent.filter((m) => m.method === 'sendMessage').at(-1);
  const lastEdit = () => sent.filter((m) => m.method === 'editMessageText').at(-1);
  const buttons = (m) => (m.reply_markup?.inline_keyboard || []).flat();
  try {
    const boss = client(root);
    const api = client(root);
    await reg(boss, 'Yönetici 2', 'tg2-yonetici@test.com');
    await reg(api, 'Sporcu Tg', 'sporcu-tg@test.com');
    const token = /start=([A-Za-z0-9_-]+)/.exec((await api('/telegram/link', { method: 'POST' })).data.url)[1];
    await hook(`/start ${token}`);
    const kb = lastSend().reply_markup.keyboard.flat().map((b) => b.text);
    assert.deepEqual(kb, ['📋 Bugünkü programım', '🔥 Bugünkü kalorim', '🍽️ Yemek ekle', '⭐ Menülerim', '⚖️ Kilo', '👣 Adım', '📸 Form fotoğrafı', '❓ Yardım']);
    await hook('🔥 Bugünkü kalorim');
    assert.match(lastSend().text, /Bugün henüz bir şey eklemedin/);
    assert.match(lastSend().text, /Kalori dönemin kapalı/);

    // kilo
    await hook('/kilo 82,4');
    assert.match(lastSend().text, /10 Şubat: 82,4 kg kaydedildi/);
    await hook('⚖️ Kilo');
    assert.match(lastSend().text, /Bugünkü kilon kaç\? \(son: 82,4 kg/);
    await hook('81.9');
    assert.match(lastSend().text, /81,9 kg kaydedildi/);
    let body = (await api('/body?limit=5')).data.items;
    assert.equal(body[0].weight_kg, 81.9);
    await hook('80'); // bağlamsız küçük sayı → kilo
    assert.match(lastSend().text, /80 kg kaydedildi/);
    await hook('/kilo abc');
    assert.match(lastSend().text, /anlayamadım/);

    // yemek: dönem kapalıyken başlatma düğmeleri
    await hook('/yemek 50 gr yulaf');
    assert.match(lastSend().text, /Kalori takibin şu an kapalı/);
    assert.ok(buttons(lastSend()).some((b) => b.callback_data === 'p:14'));
    await tap('p:14');
    assert.match(lastEdit().text, /2 haftalık dönemin başladı/);
    assert.equal((await api('/periods?today=2027-02-10')).data.active.total_days, 14);
    await hook('/yemek 50 gr yulaf, 1 muz');
    const prev = lastSend();
    assert.match(prev.text, /Yulaf ezmesi — 50 g/);
    assert.match(prev.text, /Hangi öğüne/);
    const lunch = buttons(prev).find((b) => /:lunch$/.test(b.callback_data));
    assert.match(lunch.text, /^✓ Öğlen/); // saat 12 → öğlen önerilir
    await tap(lunch.callback_data, prev.message_id ?? 43);
    assert.match(lastEdit().text, /Öğlen öğününe eklendi \(10 Şubat\)/);
    assert.match(lastEdit().text, /Bugün: \d/);
    let day = (await api('/entries?date=2027-02-10')).data;
    assert.equal(day.entries.length, 2);
    assert.ok(day.entries.every((e) => e.meal === 'lunch'));
    await tap(lunch.callback_data); // aynı seçim ikinci kez işlenmez
    assert.match(lastEdit().text, /süresi dolmuş/);
    // düğmeyle sor → serbest yazı
    await hook('🍽️ Yemek ekle');
    assert.match(lastSend().text, /Ne yedin/);
    await hook('2 yumurta');
    const prev2 = lastSend();
    assert.match(prev2.text, /Yumurta/);
    await tap(buttons(prev2).find((b) => /:breakfast$/.test(b.callback_data)).callback_data);
    day = (await api('/entries?date=2027-02-10')).data;
    assert.equal(day.entries.filter((e) => e.meal === 'breakfast').length, 1);
    await hook('🍽️ Yemek ekle');
    await tap('x');
    assert.equal(lastEdit().text, 'İptal edildi.');

    // menülerim
    await hook('⭐ Menülerim');
    assert.match(lastSend().text, /Kayıtlı menün yok/);
    const menu = (await api('/menus', { method: 'POST', body: { name: 'Yulaflı kahvaltı', items: [{ food_key: 'yulaf', grams: 50 }, { food_key: 'muz', grams: 120 }] } })).data.menu;
    await hook('/menuler');
    const mb = buttons(lastSend());
    assert.match(mb[0].text, /^Yulaflı kahvaltı · \d+ kcal$/);
    await tap(mb[0].callback_data);
    assert.match(lastEdit().text, /Hangi öğüne/);
    const mm = buttons(lastEdit()).find((b) => /:dinner$/.test(b.callback_data));
    await tap(mm.callback_data);
    assert.match(lastEdit().text, /Yulaflı kahvaltı Akşam öğününe eklendi/);
    day = (await api('/entries?date=2027-02-10')).data;
    const dinner = day.entries.find((e) => e.meal === 'dinner');
    assert.equal(dinner.food_key, `m${menu.id}`);
    assert.equal(dinner.portion_label, '1 porsiyon');

    // alınan kalori: toplam, kalan, makrolar, öğün öğün
    await hook('/kalori');
    const km = lastSend();
    assert.match(km.text, /Bugün \(10 Şubat\) aldığın kalori/);
    assert.match(km.text, /\d+ \/ \d[\d.]* kcal · [\d.]+ kcal kaldı/);
    assert.match(km.text, /▓/);
    assert.match(km.text, /Protein \d+\/\d+ g/);
    assert.match(km.text, /🌅 Sabah — \d+ kcal\n• Yumurta/);
    assert.match(km.text, /☀️ Öğlen — \d+ kcal/);
    assert.match(km.text, /🌙 Akşam — \d+ kcal\n• Yulaflı kahvaltı 1 porsiyon/);
    assert.doesNotMatch(km.text, /dönemin kapalı/);
    const navBtns = buttons(km);
    assert.deepEqual(navBtns.map((b) => b.callback_data), ['fa', 'k:2027-02-09']);
    await tap('k:2027-02-09');
    assert.match(lastEdit().text, /9 Şubat günü aldığın kalori\n\nBu gün için kayıt yok/);
    assert.deepEqual(buttons(lastEdit()).map((b) => b.callback_data), ['k:2027-02-08', 'k:2027-02-10']);
    assert.equal(buttons(lastEdit())[1].text, 'Bugün ▶');
    await hook('/kalori dün');
    assert.match(lastSend().text, /9 Şubat günü/);
    await tap('k:2099-01-01'); // ileri tarih bugüne çekilir
    assert.match(lastEdit().text, /Bugün \(10 Şubat\)/);

    // antrenman düğmeleri
    const ppl = (await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } })).data.program;
    await api('/workouts/schedule?today=2027-02-10', { method: 'PUT', body: { days: [{ weekday: 2, program_id: ppl.id, day_index: 1 }] } }); // Çarşamba = Çekiş
    await hook('/program');
    const pm = lastSend();
    assert.match(pm.text, /Bugün \(Çarşamba\)/);
    assert.match(pm.text, /Programına dokun/);
    // 1 program → bugünün planı kısayolu + 1 program düğmesi
    let pb = buttons(pm);
    assert.deepEqual(pb.map((b) => b.callback_data), [`w:${ppl.id}:1`, `wp:${ppl.id}`]);
    assert.match(pb[0].text, /^⭐ Bugünün planı: /);
    // 2. program eklenince 2 program düğmesi
    const ul = (await api('/workouts/programs', { method: 'POST', body: { template: 'upper-lower' } })).data.program;
    await hook('📋 Bugünkü programım');
    pb = buttons(lastSend());
    assert.deepEqual(pb.slice(1).map((b) => b.callback_data).sort(), [`wp:${ppl.id}`, `wp:${ul.id}`].sort());
    assert.match(lastSend().text, /hangi programdan/);
    // programa dokun → günleri açılır (İtiş, Çekiş, Bacak) + geri düğmesi
    await tap(`wp:${ppl.id}`);
    assert.match(lastEdit().text, /hangisini yaptın/);
    const days = buttons(lastEdit());
    assert.deepEqual(days.map((b) => b.callback_data), [`w:${ppl.id}:0`, `w:${ppl.id}:1`, `w:${ppl.id}:2`, 'wl']);
    assert.match(days[1].text, /^⭐ /); // bugünün planlı günü
    await tap('wl');
    assert.ok(buttons(lastEdit()).some((b) => b.callback_data === `wp:${ul.id}`));
    await tap(`wp:${ul.id}`);
    assert.deepEqual(buttons(lastEdit()).map((b) => b.callback_data), [`w:${ul.id}:0`, `w:${ul.id}:1`, 'wl']);
    await tap(`wp:${ppl.id}`);
    pb = buttons(lastEdit());
    await tap(pb[2].callback_data); // Bacak'ı kaydet
    assert.match(lastEdit().text, new RegExp(`${ppl.days[2].name} \\(.+\\) 10 Şubat gününe kaydedildi`));
    let sessions = (await api('/workouts/sessions?from=2027-02-10&to=2027-02-10')).data.sessions;
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].day_name, ppl.days[2].name);
    assert.ok(sessions[0].set_count >= 15);
    await tap(pb[2].callback_data); // aynı gün tekrar → onay
    assert.match(lastEdit().text, /zaten .* kayıtlı/);
    await tap(`wf:${ppl.id}:2`);
    sessions = (await api('/workouts/sessions?from=2027-02-10&to=2027-02-10')).data.sessions;
    assert.equal(sessions.length, 2);
    // bağlanmamış sohbetten gelen düğme işlenmez
    await tap(`w:${ppl.id}:0`, 1, 999);
    assert.equal((await api('/workouts/sessions?from=2027-02-10&to=2027-02-10')).data.sessions.length, 2);

    // kurulum: düğmeler için callback_query açılır, komut menüsü ayarlanır
    assert.equal((await boss('/admin/telegram')).data.webhook.needs_refresh, true);
    await boss('/admin/telegram/setup', { method: 'POST' });
    const wh = sent.filter((m) => m.method === 'setWebhook').at(-1);
    assert.ok(wh.allowed_updates.includes('callback_query'));
    const cmds = sent.filter((m) => m.method === 'setMyCommands').at(-1).commands.map((c) => c.command);
    assert.deepEqual(cmds, ['program', 'kalori', 'yemek', 'menuler', 'kilo', 'adim', 'foto', 'yardim', 'durdur', 'baslat']);
    void now;
  } finally {
    s.close();
  }
});

test('Telegram: fotoğraf gönderince poz sorar ve Form fotoğrafları\'na kaydeder', async () => {
  const sent = [];
  let mid = 9000;
  const fakeTg = {
    enabled: true,
    async call(method, payload = {}) {
      sent.push({ method, ...payload });
      if (method === 'getMe') return { username: 'FitTestBot' };
      if (method === 'sendMessage') return { message_id: ++mid };
      return true;
    },
    async downloadFile(fileId) {
      return Buffer.from(`jpeg-${fileId}`);
    },
  };
  const now = Date.now();
  const trToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  const { s, root } = await adminServer({ clock: () => now, telegram: fakeTg, telegramConfig: { token: 't', webhookSecret: 'kanca3', timeZone: 'Europe/Istanbul' } });
  const post = (body) => fetch(`${root()}/api/telegram/webhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'kanca3' }, body: JSON.stringify(body),
  });
  const photoMsg = (extra = {}, chat = 888) => post({
    message: {
      message_id: 3, date: Math.floor(now / 1000), chat: { id: chat, type: 'private' }, from: { id: chat },
      photo: [{ file_id: 'kucuk', width: 90, height: 120, file_size: 1500 }, { file_id: 'orta', width: 320, height: 427, file_size: 21000 }, { file_id: 'buyuk', width: 1280, height: 1707, file_size: 240000 }],
      ...extra,
    },
  });
  const tap = (data) => post({ callback_query: { id: 'c1', from: { id: 888 }, message: { message_id: 55, chat: { id: 888, type: 'private' } }, data } });
  const lastSend = () => sent.filter((m) => m.method === 'sendMessage').at(-1);
  const lastEdit = () => sent.filter((m) => m.method === 'editMessageText').at(-1);
  try {
    const api = client(root);
    const other = client(root);
    await reg(api, 'Fotoğrafçı', 'fotografci@test.com');
    await reg(other, 'Başka', 'baska-foto@test.com');
    await photoMsg(); // bağlanmamış sohbet
    assert.match(lastSend().text, /Telegram'ı bağla/);
    const token = /start=([A-Za-z0-9_-]+)/.exec((await api('/telegram/link', { method: 'POST' })).data.url)[1];
    await post({ message: { message_id: 1, chat: { id: 888, type: 'private' }, from: { id: 888 }, text: `/start ${token}` } });
    assert.ok(lastSend().reply_markup.keyboard.flat().some((b) => b.text === '📸 Form fotoğrafı'));
    await post({ message: { message_id: 2, chat: { id: 888, type: 'private' }, from: { id: 888 }, text: '📸 Form fotoğrafı' } });
    assert.match(lastSend().text, /form fotoğrafını gönder/);
    await api('/body', { method: 'POST', body: { date: plusDays(trToday, -2), weight_kg: 84.2 } });

    // poz sorar → Yan
    await photoMsg({ caption: '6. hafta' });
    const q = lastSend();
    assert.match(q.text, /Hangi poz/);
    const side = q.reply_markup.inline_keyboard.flat().find((b) => /:side$/.test(b.callback_data));
    await tap(side.callback_data);
    assert.match(lastEdit().text, /Form fotoğrafın kaydedildi: \d+ \S+ · Yan · 84,2 kg/);
    let photos = (await api('/progress-photos')).data.photos;
    assert.equal(photos.length, 1);
    assert.deepEqual([photos[0].date, photos[0].pose, photos[0].note, photos[0].weight_kg], [trToday, 'side', '6. hafta', 84.2]);
    assert.equal(photos[0].thumb, `data:image/jpeg;base64,${Buffer.from('jpeg-orta').toString('base64')}`);
    const full = (await api(`/progress-photos/${photos[0].id}`)).data.photo;
    assert.equal(full.image, `data:image/jpeg;base64,${Buffer.from('jpeg-buyuk').toString('base64')}`);
    await tap(side.callback_data); // ikinci kez işlenmez
    assert.match(lastEdit().text, /süresi dolmuş/);

    // açıklamada poz varsa direkt kaydeder
    await photoMsg({ caption: 'arka' });
    assert.match(lastSend().text, /kaydedildi: \d+ \S+ · Arka/);
    photos = (await api('/progress-photos')).data.photos;
    assert.equal(photos.length, 2);
    assert.ok(photos.some((p) => p.pose === 'back'));
    // "yanlış" gibi kelimeler poz sayılmaz → soru gelir
    await photoMsg({ caption: 'ışık yanlış oldu' });
    assert.match(lastSend().text, /Hangi poz/);
    await tap('x');
    assert.equal((await api('/progress-photos')).data.photos.length, 2);

    // dosya olarak gönderilirse uyarır; çok büyükse kaydetmez
    await post({ message: { message_id: 4, chat: { id: 888, type: 'private' }, from: { id: 888 }, document: { file_id: 'd', mime_type: 'image/jpeg' } } });
    assert.match(lastSend().text, /"dosya" olarak değil/);
    await photoMsg({ photo: [{ file_id: 'dev', width: 4000, file_size: 9_000_000 }] });
    assert.match(lastSend().text, /çok büyük/);
    // başkası göremez
    assert.equal((await other('/progress-photos')).data.photos.length, 0);
  } finally {
    s.close();
  }
});

test('yönetici işlemleri: mesaj/arkadaşlık kısıtlaması, listede gizleme, kişisel mesaj, şifre sıfırlama, oturum kapatma, not', async () => {
  const { s, root } = await adminServer({ adminEmails: ['mod-yonetici@test.com'] });
  try {
    const boss = client(root);
    const u = client(root);
    const f = client(root);
    const ub = await reg(boss, 'Mod Yönetici', 'mod-yonetici@test.com');
    const uu = await reg(u, 'Mod Üye', 'mod-uye@test.com');
    const uf = await reg(f, 'Mod Arkadaş', 'mod-arkadas@test.com');
    await f('/friends/requests', { method: 'POST', body: { user_id: uu.id } });
    await u(`/friends/requests/${(await u('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });

    // yetki ve yöneticiye uygulanamama
    assert.equal((await u(`/admin/users/${uf.id}/restrictions`, { method: 'PUT', body: { chat_muted: true } })).status, 403);
    assert.equal((await boss(`/admin/users/${ub.id}/restrictions`, { method: 'PUT', body: { chat_muted: true } })).status, 400);
    assert.equal((await boss(`/admin/users/${uu.id}/restrictions`, { method: 'PUT', body: {} })).status, 400);

    // mesaj gönderme kapalı
    let r = await boss(`/admin/users/${uu.id}/restrictions`, { method: 'PUT', body: { chat_muted: true } });
    assert.deepEqual(r.data, { chat_muted: true, friend_requests_blocked: false, hidden_from_directory: false });
    assert.equal((await u(`/chat/${uf.id}/messages`, { method: 'POST', body: { body: 'selam' } })).status, 403);
    assert.equal((await u(`/chat/${uf.id}/messages`)).data.can_send, false);
    assert.equal((await f(`/chat/${uu.id}/messages`, { method: 'POST', body: { body: 'sen yazamıyorsun ama ben yazabilirim' } })).status, 201);
    await boss(`/admin/users/${uu.id}/restrictions`, { method: 'PUT', body: { chat_muted: false } });
    assert.equal((await u(`/chat/${uf.id}/messages`, { method: 'POST', body: { body: 'tekrar açıldı' } })).status, 201);

    // arkadaşlık isteği kapalı + listede gizli
    await boss(`/admin/users/${uu.id}/restrictions`, { method: 'PUT', body: { friend_requests_blocked: true, hidden_from_directory: true } });
    assert.equal((await u('/friends/requests', { method: 'POST', body: { user_id: ub.id } })).status, 403);
    assert.equal((await u('/friends')).data.can_add_friends, false);
    assert.equal((await u('/users')).data.can_add_friends, false);
    assert.ok((await u('/users')).data.users.some((x) => x.id === uu.id)); // kendini görür
    assert.ok(!(await f('/users')).data.users.some((x) => x.id === uu.id)); // başkaları görmez
    const row = (await boss('/admin/users')).data.users.find((x) => x.id === uu.id);
    assert.ok(row.friend_requests_blocked && row.hidden_from_directory);
    const det = (await boss(`/admin/users/${uu.id}`)).data.user;
    assert.deepEqual([det.chat_muted, det.friend_requests_blocked, det.hidden_from_directory], [false, true, true]);

    // kişisel mesaj → üyenin panelinde, okununca kaybolur
    assert.equal((await u('/notices/current')).data.notice, null);
    const n = await boss(`/admin/users/${uu.id}/notice`, { method: 'POST', body: { body: 'Lütfen sohbette kibar ol 🙂', telegram: true } });
    assert.equal(n.status, 201);
    assert.equal(n.data.telegram_sent, false); // Telegram bağlı değil
    const cur = (await u('/notices/current')).data.notice;
    assert.equal(cur.body, 'Lütfen sohbette kibar ol 🙂');
    assert.equal((await f('/notices/current')).data.notice, null);
    await f(`/notices/${cur.id}/read`, { method: 'POST' }); // başkası okundu yapamaz
    assert.ok((await u('/notices/current')).data.notice);
    await u(`/notices/${cur.id}/read`, { method: 'POST' });
    assert.equal((await u('/notices/current')).data.notice, null);
    const hist = (await boss(`/admin/users/${uu.id}/notices`)).data.notices;
    assert.ok(hist[0].read_at);

    // yönetici notu
    assert.equal((await boss(`/admin/users/${uu.id}/note`, { method: 'PUT', body: { note: 'Spor salonundan tanıdık' } })).data.note, 'Spor salonundan tanıdık');
    assert.equal((await boss(`/admin/users/${uu.id}`)).data.user.admin_note, 'Spor salonundan tanıdık');
    assert.equal((await u(`/admin/users/${uu.id}/note`, { method: 'PUT', body: { note: 'x' } })).status, 403);

    // tüm cihazlardan çıkış
    const lo = await boss(`/admin/users/${uu.id}/logout-all`, { method: 'POST' });
    assert.ok(lo.data.closed >= 1);
    assert.equal((await u('/entries')).status, 401);

    // şifre sıfırlama: eski şifre çalışmaz, geçici şifre çalışır
    const rp = await boss(`/admin/users/${uu.id}/reset-password`, { method: 'POST' });
    assert.match(rp.data.password, /^[a-z2-9]{8}$/);
    assert.equal((await u('/auth/login', { method: 'POST', body: { email: 'mod-uye@test.com', password: '123456' } })).status, 401);
    assert.equal((await u('/auth/login', { method: 'POST', body: { email: 'mod-uye@test.com', password: rp.data.password } })).status, 200);
    assert.equal((await boss(`/admin/users/${ub.id}/reset-password`, { method: 'POST' })).status, 400);
  } finally {
    s.close();
  }
});

test('verilerimi sıfırla: tüm kayıtlar silinir, hesap/arkadaş/mesaj kalır, hedefler varsayılana döner', async () => {
  const api = client();
  const f = client();
  const u = await reg(api, 'Sıfırcı', 'sifirci@test.com');
  const uf = await reg(f, 'Dostu', 'sifirci-dost@test.com');
  // çeşit çeşit veri gir
  await api('/profile', { method: 'PUT', body: { gender: 'male', height_cm: 180, activity_level: 'active', goal: 'lose', calorie_goal: 2100, protein_pct: 40, carbs_pct: 30, fat_pct: 30 } });
  await api('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ food_key: 'elma', grams: 150 }] } });
  await api('/body', { method: 'POST', body: { date: today, weight_kg: 85 } });
  await api('/steps', { method: 'PUT', body: { date: today, steps: 9000 } });
  await api('/menus', { method: 'POST', body: { name: 'Menüm', items: [{ food_key: 'yulaf', grams: 50 }] } });
  const prog = (await api('/workouts/programs', { method: 'POST', body: { template: 'ppl' } })).data.program;
  await api('/workouts/schedule', { method: 'PUT', body: { days: [{ weekday: 0, program_id: prog.id, day_index: 0 }] } });
  await api('/workouts/sessions', { method: 'POST', body: { date: today, exercises: [{ name: 'Squat', sets: [{ reps: 5, weight_kg: 100 }] }] } });
  await api(`/periods?today=${today}`, { method: 'POST', body: { days: 14 } });
  // arkadaşlık ve mesaj
  await f('/friends/requests', { method: 'POST', body: { user_id: u.id } });
  await api(`/friends/requests/${(await api('/friends')).data.incoming[0].request_id}/accept`, { method: 'POST' });
  await api(`/chat/${uf.id}/messages`, { method: 'POST', body: { body: 'selam dostum' } });

  // yanlış şifre reddedilir
  assert.equal((await api('/auth/reset', { method: 'POST', body: { password: 'yanlis1' } })).status, 400);
  // sıfırla
  assert.equal((await api('/auth/reset', { method: 'POST', body: { password: '123456' } })).status, 200);

  // tüm kayıtlar gitti
  assert.equal((await api(`/entries?date=${today}`)).data.entries.length, 0);
  assert.equal((await api('/body?limit=10')).data.items.length, 0);
  assert.equal((await api(`/steps?end=${today}&days=7`)).data.today.steps, 0);
  assert.equal((await api('/menus')).data.menus.length, 0);
  assert.equal((await api('/workouts/programs')).data.programs.length, 0);
  assert.equal((await api('/workouts/sessions')).data.sessions.length, 0);
  assert.equal((await api(`/workouts/schedule?today=${today}`)).data.has_plan, false);
  assert.equal((await api(`/periods?today=${today}`)).data.active, null);
  // hedefler varsayılana döndü (profil boş)
  const prof = (await api('/profile')).data;
  assert.equal(prof.profile.height_cm, null);
  assert.equal(prof.profile.goal, 'maintain');
  assert.equal(prof.profile.protein_pct, 30);
  // hesap, giriş, üye no korunur
  assert.equal((await api('/auth/me')).data.user.member_no, u.member_no);
  assert.equal((await api('/auth/login', { method: 'POST', body: { email: 'sifirci@test.com', password: '123456' } })).status, 200);
  // arkadaşlık ve mesaj korunur
  assert.equal((await api('/friends')).data.friends.length, 1);
  assert.equal((await api(`/chat/${uf.id}/messages`)).data.messages.length, 1);
});

test('barkod: Open Food Facts ürünü, önbellek, bulunamayanı üye ekler (herkese açık), arama, kayıt, menü ve yönetici silme', async () => {
  const BROWNI = '8690526018195';
  const COLA = '5449000999993';
  const MISSING = '8691111111116';
  const NO_NUTRITION = '8692222222227';
  const DOWN = '4000000000006';
  const ETI_UNKNOWN = '8690526999999'; // Eti'nin barkod öneki, veritabanında yok
  const BURCAK = '8693333333338'; // adı var, değerleri yok → listedeki Eti Burçak'tan alınır
  // test barkodları gömülü Türkiye ürün listesinde olmamalı (yoksa internete hiç sorulmaz)
  for (const code of [BROWNI, COLA, MISSING, NO_NUTRITION, DOWN, ETI_UNKNOWN, BURCAK]) assert.equal(datasetFood(code), null, code);
  const calls = [];
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const fakeFetch = async (url, opts) => {
    calls.push(url);
    assert.match(opts.headers['User-Agent'], /CalorieTracker/);
    const code = /\/api\/v2\/product\/(\d+)\?/.exec(url)?.[1];
    if (code === BROWNI) {
      return json(200, { status: 1, product: { product_name: 'Browni Intense', brands: 'Eti', quantity: '45 g', product_quantity: 45, serving_quantity: '45', nutriments: { 'energy-kcal_100g': 462, proteins_100g: 5.6, carbohydrates_100g: 53, fat_100g: 25, fiber_100g: 2.4 } } });
    }
    if (code === COLA) {
      // yalnızca kJ verilmiş ürün; uzun şirket adı isme eklenmez
      return json(200, { status: 1, product: { product_name: 'Coca-Cola Original', brands: 'COCA-COLA SERVICES SA/NV', quantity: '330 ml', product_quantity: '330', serving_size: '1 portion (330 ml)', serving_quantity: 330, nutriments: { energy_100g: 180, carbohydrates_100g: 10.6 } } });
    }
    if (code === NO_NUTRITION) return json(200, { status: 1, product: { product_name: 'Gizemli Ürün', nutriments: {} } });
    if (code === BURCAK) return json(200, { status: 1, product: { product_name: 'Burçak', brands: 'Eti', nutriments: {} } });
    if (code === DOWN) return new Response('<html>503</html>', { status: 503 });
    return json(404, { status: 0, status_verbose: 'product not found' });
  };
  // PostgreSQL testlerinde veritabanı ortak olduğundan yönetici e-postayla belirlenir
  const app = createApp({ db: await freshDb(), ai: createAI({ foods: FOODS }), adminEmails: ['admin@bar.com'], authLimit: { windowMs: 60_000, max: 1000 }, off: createOffClient({ fetchImpl: fakeFetch }) });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const root = `http://127.0.0.1:${srv.address().port}`;
    const admin = client(() => root);
    const api = client(() => root);
    await admin('/auth/register', { method: 'POST', body: { name: 'Yönetici', email: 'admin@bar.com', password: '123456', phone: '0532 111 22 33' } });
    await api('/auth/register', { method: 'POST', body: { name: 'Barkodcu', email: 'barkod@bar.com', password: '123456', phone: '0532 111 22 33' } });

    // Open Food Facts'ten gelir ve kaydedilir
    const first = await api(`/foods/barcode/${BROWNI}`);
    assert.equal(first.status, 200);
    assert.equal(first.data.food.key, `b:${BROWNI}`);
    assert.equal(first.data.food.name, 'Eti Browni Intense');
    assert.equal(first.data.food.product, true);
    assert.equal(first.data.food.per100.kcal, 462);
    assert.deepEqual(first.data.food.portions[0], { unit: 'paket', grams: 45, label: '1 paket' });
    assert.equal(calls.length, 1);
    // ikinci okutmada internete gidilmez
    assert.equal((await admin(`/foods/barcode/${BROWNI}`)).data.food.name, 'Eti Browni Intense');
    assert.equal(calls.length, 1);
    // boşluklu/tireli yazım kabul edilir; kontrol hanesi yanlışsa reddedilir
    assert.equal((await api('/foods/barcode/8690526-018195')).data.food.key, `b:${BROWNI}`);
    assert.equal((await api('/foods/barcode/8690526018190')).status, 400);
    assert.equal((await api('/foods/barcode/12345')).status, 400);

    // kJ → kcal, içecekte "kutu" porsiyonu, uzun şirket adı eklenmez
    const cola = (await api(`/foods/barcode/${COLA}`)).data.food;
    assert.equal(cola.name, 'Coca-Cola Original');
    assert.equal(cola.per100.kcal, 43);
    assert.deepEqual(cola.portions[0], { unit: 'kutu', grams: 330, label: '1 kutu' });

    // bulunamayan barkod tekrar tekrar sorulmaz
    const missing = await api(`/foods/barcode/${MISSING}`);
    assert.deepEqual([missing.data.food, missing.data.reason], [null, 'not_found']);
    const before = calls.length;
    assert.equal((await api(`/foods/barcode/${MISSING}`)).data.reason, 'not_found');
    assert.equal(calls.length, before);
    // kalori bilgisi olmayan ürün ve erişilemeyen sunucu
    const noNut = (await api(`/foods/barcode/${NO_NUTRITION}`)).data;
    assert.deepEqual([noNut.food, noNut.reason, noNut.name], [null, 'no_nutrition', 'Gizemli Ürün']);
    assert.ok(Array.isArray(noNut.suggestions));

    // adı belli ama değerleri yok: listedeki çok benzer üründen değerler kendiliğinden alınır
    const burcak = (await api(`/foods/barcode/${BURCAK}`)).data;
    assert.equal(burcak.estimated, true);
    assert.equal(burcak.based_on, 'Eti Burçak');
    assert.equal(burcak.food.name, 'Eti Burçak');
    assert.equal(burcak.food.per100.kcal, FOODS.find((f) => f.key === 'eti_burcak').per100.kcal);
    assert.equal(burcak.food.source, 'match');

    // hiç bilinmeyen barkod: firma önekinden (Eti) öneri listesi gelir; kullanıcı sadece seçer, değer girmez
    const etiUnknown = (await api(`/foods/barcode/${ETI_UNKNOWN}`)).data;
    assert.equal(etiUnknown.reason, 'not_found');
    assert.equal(etiUnknown.query, 'Eti');
    assert.ok(etiUnknown.suggestions.length >= 3);
    assert.ok(etiUnknown.suggestions.every((f) => f.name.startsWith('Eti')), etiUnknown.suggestions.map((f) => f.name).join(','));
    assert.equal((await api('/foods/products/link', { method: 'POST', body: { barcode: ETI_UNKNOWN, food_key: 'yok_boyle_bir_sey' } })).status, 400);
    assert.equal((await api('/foods/products/link', { method: 'POST', body: { barcode: ETI_UNKNOWN, food_key: 'c1' } })).status, 400); // özel besin bağlanamaz
    const linked = await api('/foods/products/link', { method: 'POST', body: { barcode: ETI_UNKNOWN, food_key: 'eti_popkek' } });
    assert.equal(linked.status, 201);
    assert.equal(linked.data.food.name, 'Eti Popkek');
    assert.equal(linked.data.food.key, `b:${ETI_UNKNOWN}`);
    assert.deepEqual(linked.data.food.portions[0], { unit: 'paket', grams: 60, label: '1 paket' });
    assert.equal((await api('/foods/products/link', { method: 'POST', body: { barcode: ETI_UNKNOWN, food_key: 'eti_cin' } })).status, 409);
    // başka üye okutunca direkt gelir
    assert.equal((await admin(`/foods/barcode/${ETI_UNKNOWN}`)).data.food.name, 'Eti Popkek');
    // barkodlu ürüne de bağlanabilir (aynı ürünün farklı barkodu)
    const SECOND = '8690000000012';
    assert.equal((await api(`/foods/barcode/${SECOND}`)).data.reason, 'not_found');
    const linked2 = await api('/foods/products/link', { method: 'POST', body: { barcode: SECOND, food_key: `b:${COLA}` } });
    assert.equal(linked2.data.food.name, 'Coca-Cola Original');
    assert.deepEqual(linked2.data.food.portions[0], { unit: 'kutu', grams: 330, label: '1 kutu' });
    const down = (await api(`/foods/barcode/${DOWN}`)).data;
    assert.deepEqual([down.food, down.reason], [null, 'unavailable']);
    assert.match(down.message, /503/);

    // üye etiketten girer → herkes için kaydedilir
    const productBody = { barcode: MISSING, name: 'Banada', brand: 'Torku', kcal: 550, protein: 5, carbs: 57, fat: 34, package_g: 400 };
    assert.equal((await api('/foods/products', { method: 'POST', body: { ...productBody, kcal: undefined } })).status, 400);
    assert.equal((await api('/foods/products', { method: 'POST', body: { ...productBody, carbs: 80 } })).status, 400); // toplam > 100 g
    assert.equal((await api('/foods/products', { method: 'POST', body: { ...productBody, barcode: '8691111111110' } })).status, 400);
    const added = await api('/foods/products', { method: 'POST', body: productBody });
    assert.equal(added.status, 201);
    assert.equal(added.data.food.name, 'Torku Banada');
    assert.equal(added.data.food.source, 'user');
    assert.equal((await api('/foods/products', { method: 'POST', body: productBody })).status, 409);
    assert.equal((await api('/foods/products', { method: 'POST', body: { ...productBody, barcode: BROWNI } })).status, 409);
    // başka üye okutunca bulur (önceki "bulunamadı" hafızası temizlenir)
    assert.equal((await admin(`/foods/barcode/${MISSING}`)).data.food.name, 'Torku Banada');

    // isimle aramada ve yazarak eklemede barkodlu ürünler de çıkar
    const search = (await api(`/foods/search?q=${encodeURIComponent('coca cola original')}`)).data.results;
    assert.equal(search[0].key, `b:${COLA}`);
    assert.equal(search[0].brand, 'COCA-COLA SERVICES SA/NV');
    const parsed = (await api('/foods/parse', { method: 'POST', body: { text: '1 kutu coca cola original' } })).data.items;
    assert.equal(parsed[0].food_key, `b:${COLA}`);
    assert.equal(parsed[0].grams, 330);

    // günlüğe kayıt: değerler sunucudaki üründen hesaplanır
    const entry = await api('/entries', { method: 'POST', body: { date: today, meal: 'snack', items: [{ food_key: `b:${BROWNI}`, grams: 45, per100: { kcal: 1 } }] } });
    assert.equal(entry.status, 201);
    assert.equal(entry.data.entries[0].name, 'Eti Browni Intense');
    assert.equal(entry.data.entries[0].kcal, 207.9);
    assert.ok((await api('/foods/recent')).data.foods.some((f) => f.key === `b:${BROWNI}`));

    // menüde barkodlu ürün çözülür
    const menu = await api('/menus', { method: 'POST', body: { name: 'Atıştırma', items: [{ food_key: `b:${BROWNI}`, grams: 45 }, { food_key: `b:${COLA}`, grams: 330 }] } });
    assert.equal(menu.status, 201);
    assert.equal(menu.data.menu.items[0].food_key, `b:${BROWNI}`);
    assert.equal(menu.data.menu.totals.kcal, 349.8);
    assert.equal((await api('/menus')).data.menus[0].items[1].food_key, `b:${COLA}`);

    // gömülü Türkiye ürün listesi: barkod internete sorulmadan bulunur, isimle de aranır
    const builtin = datasetCandidates('ayran')[0];
    const callsBefore = calls.length;
    const fromDataset = (await api(`/foods/barcode/${builtin.barcode}`)).data.food;
    assert.equal(fromDataset.name, builtin.name);
    assert.equal(calls.length, callsBefore);
    const ayran = (await api(`/foods/search?q=${encodeURIComponent(builtin.name)}`)).data.results;
    assert.ok(ayran.some((f) => f.key === `b:${builtin.barcode}` && f.product), ayran.map((f) => f.name).join(','));
    const ent = await api('/entries', { method: 'POST', body: { date: today, meal: 'lunch', items: [{ food_key: `b:${builtin.barcode}`, grams: 200 }] } });
    assert.equal(ent.status, 201);
    assert.equal(ent.data.entries.find((e) => e.meal === 'lunch').kcal, Math.round(builtin.per100.kcal * 2 * 10) / 10);

    // yönetici listesi ve silme
    assert.equal((await api('/admin/products')).status, 403);
    const list = (await admin('/admin/products')).data;
    assert.equal(list.builtin, datasetSize());
    assert.equal(list.total, 6);
    assert.equal(list.by_users, 4);
    const banada = list.products.find((p) => p.barcode === MISSING);
    assert.equal(banada.user_name, 'Barkodcu');
    assert.equal(banada.source, 'user');
    assert.ok(!Number.isNaN(Date.parse(banada.created_at)));
    assert.equal((await api(`/admin/products/${MISSING}`, { method: 'DELETE' })).status, 403);
    assert.equal((await admin(`/admin/products/${MISSING}`, { method: 'DELETE' })).status, 200);
    assert.equal((await admin(`/admin/products/${MISSING}`, { method: 'DELETE' })).status, 404);
    assert.equal((await api(`/foods/barcode/${MISSING}`)).data.reason, 'not_found');
    // önceden girilen kayıt değerlerini korur
    assert.equal((await api(`/entries?date=${today}`)).data.entries[0].kcal, 207.9);
  } finally {
    srv.close();
  }
});

test('barkod yardımcıları ve genişletilmiş besin listesi', () => {
  assert.equal(validBarcode('3017620422003'), true);
  assert.equal(validBarcode('86900003'), true); // EAN-8
  assert.equal(validBarcode('3017620422004'), false);
  assert.equal(offToRow('1', { product_name: 'X', nutriments: { 'energy-kcal_100g': 1200 } }), null); // saçma değer
  assert.equal(offToRow('1', { product_name: '', nutriments: { 'energy-kcal_100g': 100 } }), null);

  // anahtarlar benzersiz, değerler makul
  const keys = new Set();
  for (const f of FOODS) {
    assert.ok(!keys.has(f.key), `tekrarlanan anahtar: ${f.key}`);
    keys.add(f.key);
    const { kcal, protein, carbs, fat } = f.per100;
    assert.ok(kcal >= 0 && kcal <= 900, f.key);
    assert.ok(protein + carbs + fat <= 100.5, f.key);
    assert.ok(f.portions.every((p) => p.grams > 0), f.key);
  }
  assert.ok(FOODS.length >= 550);
  assert.ok(datasetSize() >= 4000, String(datasetSize()));

  // markalı ve atıştırmalık ürünler aranabilir
  const top = (q) => searchFoods(q, FOODS, { limit: 1 })[0]?.food.key;
  assert.equal(top('ülker çikolatalı gofret'), 'ulker_cikolatali_gofret');
  assert.equal(top('eti browni'), 'eti_browni');
  assert.equal(top('lays'), 'lays_klasik');
  assert.equal(top('fanta'), 'fanta');
  assert.equal(top('sosisli'), 'sosisli');
  assert.equal(top('cips'), 'cips');
  // "yarım ekmek X" porsiyonları
  const one = (t) => parseMealText(t, FOODS).items[0];
  assert.deepEqual([one('yarım ekmek döner').food.key, one('yarım ekmek döner').grams], ['doner_ekmek', 320]);
  assert.deepEqual([one('çeyrek ekmek kokoreç').food.key, one('çeyrek ekmek kokoreç').grams], ['kokorec', 150]);
  assert.deepEqual([one('2 paket lays').food.key, one('2 paket lays').grams], ['lays_klasik', 100]);
  assert.equal(one('yarım elma').grams, 85);
});

/** Test için EAN-13 barkodlu JPEG fotoğrafı üretir (barkod yoksa düz gri) */
function barcodeJpeg(code) {
  const W = 640;
  const H = 480;
  const data = Buffer.alloc(W * H * 4, 0);
  for (let i = 0; i < W * H; i++) data.fill(code ? 236 : 128, i * 4, i * 4 + 3), (data[i * 4 + 3] = 255);
  if (code) {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = L.map((p) => p.split('').reverse().map((b) => (b === '1' ? '0' : '1')).join(''));
    const R = L.map((p) => p.split('').map((b) => (b === '1' ? '0' : '1')).join(''));
    const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const d = code.split('').map(Number);
    let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (PARITY[d[0]][i - 1] === 'L' ? L : G)[d[i]];
    bits += '01010';
    for (let i = 7; i <= 12; i++) bits += R[d[i]];
    bits += '101';
    const x0 = Math.floor((W - bits.length * 4) / 2);
    for (let x = 0; x < bits.length * 4; x++) {
      if (bits[Math.floor(x / 4)] !== '1') continue;
      for (let y = 160; y < 320; y++) data.fill(15, ((y * W) + x0 + x) * 4, ((y * W) + x0 + x) * 4 + 3);
    }
  }
  return jpeg.encode({ data, width: W, height: H }, 85).data;
}

test('fotoğraftaki barkod sunucuda okunur', () => {
  assert.equal(decodeBarcodeFromJpeg(barcodeJpeg('3017620422003')), '3017620422003');
  assert.equal(decodeBarcodeFromJpeg(barcodeJpeg(null)), null);
  assert.equal(decodeBarcodeFromJpeg(Buffer.from('jpeg değil')), null);
});

test('Telegram: yemek ekle → isim yaz ya da barkod tara (numara, fotoğraf, bulunamayanı isimle eşleme)', async () => {
  const sent = [];
  let mid = 100;
  const NUTELLA = '3017620422003';
  const BROWNI = '8690526018195';
  const UNKNOWN = '8690526999883';
  const fakeTg = {
    enabled: true,
    async call(method, payload = {}) {
      sent.push({ method, ...payload });
      if (method === 'getMe') return { username: 'FitTestBot' };
      if (method === 'sendMessage') return { message_id: ++mid };
      return true;
    },
    async downloadFile(fileId) {
      if (fileId === 'barkod-buyuk') return barcodeJpeg(NUTELLA);
      return barcodeJpeg(null);
    },
  };
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const off = createOffClient({
    fetchImpl: async (url) => {
      const code = /\/product\/(\d+)\?/.exec(url)?.[1];
      if (code === NUTELLA) return json(200, { status: 1, product: { product_name: 'Nutella', brands: 'Ferrero', quantity: '400 g', product_quantity: 400, nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 } } });
      if (code === BROWNI) return json(200, { status: 1, product: { product_name: 'Browni Intense', brands: 'Eti', quantity: '45 g', product_quantity: 45, nutriments: { 'energy-kcal_100g': 462, proteins_100g: 5.6, carbohydrates_100g: 53, fat_100g: 25 } } });
      return json(404, { status: 0 });
    },
  });
  const { s, root } = await adminServer({ telegram: fakeTg, off, telegramConfig: { token: 't', webhookSecret: 'kanca-bc', timeZone: 'Europe/Istanbul' } });
  const post = (body) => fetch(`${root()}/api/telegram/webhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'kanca-bc' }, body: JSON.stringify(body),
  });
  let msgId = 10;
  const say = (text) => post({ message: { message_id: ++msgId, chat: { id: 777, type: 'private' }, from: { id: 777 }, text } });
  const photo = (prefix, extra = {}) => post({
    message: {
      message_id: ++msgId, date: Math.floor(Date.now() / 1000), chat: { id: 777, type: 'private' }, from: { id: 777 },
      photo: [{ file_id: `${prefix}-kucuk`, width: 320, height: 240, file_size: 9000 }, { file_id: `${prefix}-buyuk`, width: 640, height: 480, file_size: 40000 }], ...extra,
    },
  });
  const tap = (data) => post({ callback_query: { id: 'cb', from: { id: 777 }, message: { message_id: 55, chat: { id: 777, type: 'private' } }, data } });
  const lastSend = () => sent.filter((m) => m.method === 'sendMessage').at(-1);
  const lastEdit = () => sent.filter((m) => m.method === 'editMessageText').at(-1);
  const buttons = (m) => (m.reply_markup?.inline_keyboard || []).flat();
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  try {
    const api = client(root);
    await reg(api, 'Barkodlu', 'tg-barkod@test.com');
    const token = /start=([A-Za-z0-9_-]+)/.exec((await api('/telegram/link', { method: 'POST' })).data.url)[1];
    await say(`/start ${token}`);
    assert.equal((await api('/periods', { method: 'POST', body: { days: 14 } })).status, 201);

    // kalori mesajında "yemek ekle" düğmesi → isim yaz ya da barkod tara
    await say('🔥 Bugünkü kalorim');
    assert.ok(buttons(lastSend()).some((b) => b.callback_data === 'fa'));
    await tap('fa');
    assert.match(lastSend().text, /İsim yaz/);
    assert.match(lastSend().text, /barkod tara/);
    assert.ok(lastSend().reply_markup.force_reply);

    // barkod numarası → ürün kartı, miktar ve öğün düğmeleri
    await say(BROWNI);
    let card = lastSend();
    assert.match(card.text, /📦 Eti Browni Intense/);
    assert.match(card.text, /1 paket \(45 g\) → 208 kcal/);
    const two = buttons(card).find((b) => /^fq:\d+:2$/.test(b.callback_data));
    assert.ok(two);
    await tap(two.callback_data);
    assert.match(lastEdit().text, /2 paket \(90 g\) → 416 kcal/);
    const pid = two.callback_data.split(':')[1];
    await tap(`f:${pid}:snack`);
    assert.match(lastEdit().text, /Diğer öğününe eklendi/);
    let entries = (await api(`/entries?date=${date}`)).data.entries;
    assert.deepEqual([entries[0].name, entries[0].grams, entries[0].meal, entries[0].kcal], ['Eti Browni Intense', 90, 'snack', 415.8]);

    // barkodun fotoğrafı → okunur; büyük kavanozda varsayılan 100 g
    await photo('barkod');
    card = lastSend();
    assert.match(card.text, /📦 Ferrero Nutella/);
    assert.match(card.text, /1 porsiyon \(100 g\) → 539 kcal/);
    await tap(`f:${buttons(card).find((b) => b.callback_data.startsWith('f:')).callback_data.split(':')[1]}:breakfast`);
    entries = (await api(`/entries?date=${date}`)).data.entries;
    assert.ok(entries.some((e) => e.name === 'Ferrero Nutella' && e.grams === 100 && e.meal === 'breakfast'));

    // barkodsuz fotoğraf: yemek sorusu açıkken "bulamadım", değilse form fotoğrafı akışı
    await say('🍽️ Yemek ekle');
    await photo('manzara');
    assert.match(lastSend().text, /barkod bulamadım/);
    await say('/kalori'); // soruyla ilgisiz bir mesaj
    await photo('form', { caption: 'barkodsuz' });
    assert.match(lastSend().text, /barkod bulamadım/); // açıklamada "barkod" geçiyor
    await photo('form2');
    // yemek sorusu hâlâ açık: barkod beklenir, form fotoğrafı için poz yazması önerilir
    assert.match(lastSend().text, /barkod bulamadım[\s\S]*"ön", "yan" ya da "arka"/);
    await photo('form3', { caption: 'yan' });
    assert.match(lastSend().text, /Form fotoğrafın kaydedildi: .* · Yan/);
    assert.equal((await api('/progress-photos')).data.photos.length, 1);

    // tanınmayan barkod: firma önekinden öneriler + "adını yaz" sorusu; isimle bulup eşleme
    await say(UNKNOWN);
    const msgs = sent.filter((m) => m.method === 'sendMessage').slice(-2);
    assert.match(msgs[0].text, /Bunlardan biri mi/);
    assert.ok(buttons(msgs[0]).some((b) => /Eti /.test(b.text)));
    assert.match(msgs[1].text, /adını yaz/);
    await say('popkek');
    const choose = lastSend();
    assert.match(choose.text, /hangisi/);
    const popkek = buttons(choose).find((b) => /Eti Popkek/.test(b.text));
    await tap(popkek.callback_data);
    assert.match(lastEdit().text, /📦 Eti Popkek/);
    assert.match(lastEdit().text, /artık “Eti Popkek” olarak kayıtlı/);
    assert.equal((await api(`/foods/barcode/${UNKNOWN}`)).data.food.name, 'Eti Popkek');
    // aynı seçime tekrar basılırsa süresi dolmuştur
    await tap(popkek.callback_data);
    assert.match(lastEdit().text, /süresi dolmuş/);
  } finally {
    s.close();
  }
});
