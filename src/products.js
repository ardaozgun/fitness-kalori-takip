/**
 * Barkodlu (markalı) ürünler.
 *  - Barkod okutulunca önce kendi veritabanımıza (food_products) bakılır, yoksa
 *    Open Food Facts'ten (açık veri, ODbL) çekilip kaydedilir.
 *  - Open Food Facts'te olmayan ürünü bir üye etiketten girerse herkes için kaydedilir;
 *    sonraki okutmalarda ve isimle aramada herkes bulur.
 * Besin anahtarı: "b:<barkod>".
 */
import zlib from 'node:zlib';
import { normalize, searchFoods } from './fuzzy.js';
import { FOODS, FOOD_BY_KEY } from './foods-data.js';
import { TR_PRODUCTS_GZ_BASE64 } from './data/tr-products.js';

export const PRODUCT_KEY_RE = /^b:(\d{8,14})$/;
export const productKey = (barcode) => `b:${barcode}`;

/** GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) kontrol hanesi doğrulaması */
export function validBarcode(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop();
  let sum = 0;
  digits.reverse().forEach((d, i) => { sum += d * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}

/** Kullanıcının yazdığı/okuttuğu barkodu temizler: boşluk ve tireleri atar; UPC-A (12 hane) → EAN-13 */
export function cleanBarcode(value) {
  const code = String(value ?? '').replace(/[\s-]/g, '').slice(0, 20);
  return /^\d{12}$/.test(code) ? `0${code}` : code;
}

const num = (v) => {
  const n = typeof v === 'string' ? Number.parseFloat(v.replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? n : null;
};
const clamp = (v, lo, hi) => (v == null ? null : Math.min(hi, Math.max(lo, v)));
const round1 = (v) => Math.round(v * 10) / 10;
const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function displayName(name, brand) {
  if (!brand) return name;
  const nb = normalize(brand);
  if (!nb || normalize(name).includes(nb)) return name;
  // "COCA-COLA SERVICES SA/NV" gibi uzun şirket adlarını isme ekleme
  if (brand.length > 20 || brand.split(' ').length > 2) return name;
  return `${brand} ${name}`.slice(0, 80);
}

const isLiquid = (quantity) => /\d\s*(ml|cl|l|lt)\b/i.test(String(quantity || ''));

/** Veritabanı satırı → uygulamanın besin nesnesi */
export function productToFood(row) {
  const portions = [];
  const pkg = num(row.package_g);
  const srv = num(row.serving_g);
  const pkgUnit = row.liquid ? 'kutu' : 'paket';
  const pkgPortion = pkg ? { unit: pkgUnit, grams: pkg, label: `1 ${pkgUnit}` } : null;
  let srvPortion = srv && srv !== pkg ? { unit: 'porsiyon', grams: srv, label: '1 porsiyon' } : null;
  const smallPack = pkg && (row.liquid ? pkg <= 500 : pkg <= 120);
  // büyük pakette (1 L ayran, 400 g kavanoz) porsiyon bilinmiyorsa makul bir porsiyon: 1 su bardağı / 100 g
  if (pkgPortion && !smallPack && !srvPortion) {
    srvPortion = row.liquid ? { unit: 'su bardağı', grams: 200, label: '1 su bardağı' } : { unit: 'porsiyon', grams: 100, label: '1 porsiyon (100 g)' };
  }
  // tek seferde yenen küçük paketlerde (gofret, cips, kutu içecek) varsayılan 1 paket
  if (smallPack) portions.push(pkgPortion, srvPortion);
  else portions.push(srvPortion, pkgPortion);
  return {
    key: productKey(row.barcode),
    name: displayName(row.name, row.brand),
    category: 'Markalı ürün',
    product: true,
    barcode: row.barcode,
    brand: row.brand || null,
    source: row.source,
    per100: {
      kcal: Number(row.kcal),
      protein: Number(row.protein_g) || 0,
      carbs: Number(row.carbs_g) || 0,
      fat: Number(row.fat_g) || 0,
      fiber: Number(row.fiber_g) || 0,
    },
    portions: portions.filter(Boolean),
    aliases: row.brand ? [`${row.brand} ${row.name}`] : [],
  };
}

/** Open Food Facts ürününü tablo satırına çevirir; kalori bilgisi yoksa null */
export function offToRow(barcode, p) {
  const name = cleanText(p.product_name_tr || p.product_name || p.generic_name_tr || p.generic_name || p.product_name_en, 80);
  if (!name) return null;
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g) / 4.184; // kJ → kcal
  if (kcal == null || kcal < 0 || kcal > 950) return null;
  const macro = (k) => round1(clamp(num(n[k]), 0, 100) ?? 0);
  const brand = cleanText(String(p.brands || '').split(',')[0], 40) || null;
  const serving = clamp(num(p.serving_quantity), 0, 3000);
  const pkg = clamp(num(p.product_quantity), 0, 5000);
  return {
    barcode,
    name,
    brand,
    kcal: round1(kcal),
    protein_g: macro('proteins_100g'),
    carbs_g: macro('carbohydrates_100g'),
    fat_g: macro('fat_100g'),
    fiber_g: macro('fiber_100g'),
    serving_g: serving >= 1 ? round1(serving) : null,
    package_g: pkg >= 1 ? round1(pkg) : null,
    liquid: isLiquid(p.quantity) || isLiquid(p.serving_size) ? 1 : 0,
    source: 'off',
  };
}

/* ── Gömülü Türkiye ürün listesi (Open Food Facts'ten süzülmüş, src/data/tr-products.js) ── */
let DATASET = null;
const PREFIX = 3;
/** İlk kullanımda açılır: barkod haritası, arama listesi ve kelime önek dizini */
function dataset() {
  if (DATASET) return DATASET;
  const rows = JSON.parse(zlib.gunzipSync(Buffer.from(TR_PRODUCTS_GZ_BASE64, 'base64')).toString('utf8'));
  const byCode = new Map();
  const foods = [];
  const index = new Map();
  const seen = new Set();
  for (const [barcode, name, brand, kcal, protein, carbs, fat, fiber, serving, pkg, liquid] of rows) {
    const food = productToFood({
      barcode, name, brand, kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, fiber_g: fiber,
      serving_g: serving, package_g: pkg, liquid, source: 'off',
    });
    byCode.set(barcode, food);
    // aynı adlı ürünün farklı barkodları (boyutları) aramada bir kez görünür: en çok okutulan
    const sig = normalize(food.name);
    if (seen.has(sig)) continue;
    seen.add(sig);
    const i = foods.push(food) - 1;
    const words = new Set(normalize(`${food.name} ${brand || ''}`).split(' ').filter((w) => w.length >= PREFIX && !/^\d/.test(w)));
    for (const w of words) {
      const k = w.slice(0, PREFIX);
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(i);
    }
  }
  DATASET = { byCode, foods, index };
  return DATASET;
}
/** Gömülü listedeki ürün sayısı (aramada görünen) */
export const datasetSize = () => dataset().foods.length;
/** Barkoda göre gömülü listedeki ürün */
export const datasetFood = (barcode) => dataset().byCode.get(barcode) || null;
const NOISE = new Set(['gram', 'adet', 'tane', 'paket', 'kutu', 'sise', 'porsiyon', 'dilim', 'bardak', 'kasik', 'yarim', 'ceyrek', 'bir', 'iki', 'uc', 'dort', 'bes', 'yedim', 'ictim', 'icin', 'ile', 'kahvalti', 'ogle', 'aksam']);
/**
 * Metindeki kelimelerle ilk 3 harfi tutan ürünler (aramada tüm listeyi taramamak için).
 * Ör. "ülker çikolatalı gofret" → "ulk", "cik", "gof" ile başlayan kelimeleri olan ürünler.
 */
export function datasetCandidates(text, max = 150) {
  const { foods, index } = dataset();
  const words = normalize(text).split(' ').filter((w) => w.length >= PREFIX && !/^\d/.test(w) && !NOISE.has(w));
  if (!words.length) return [];
  const lists = [...new Set(words.map((w) => w.slice(0, PREFIX)))].map((k) => index.get(k) || []).filter((l) => l.length);
  if (!lists.length) return [];
  // listeler en çok okutulandan aza sıralı; önce birden çok kelimeyi birden tutanlar
  const hits = new Map();
  for (const list of lists) for (const i of list) hits.set(i, (hits.get(i) || 0) + 1);
  const ranked = [...hits].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, max);
  return ranked.map(([i]) => foods[i]);
}

export class OffUnavailable extends Error {}

/**
 * Open Food Facts istemcisi (yalnızca barkodla ürün sorgusu; isimle arama
 * anonim kullanıcılara kapalı olduğu için kullanılmaz).
 */
export function createOffClient({
  fetchImpl = globalThis.fetch,
  baseUrl = process.env.OFF_BASE_URL || 'https://world.openfoodfacts.org',
  userAgent = process.env.OFF_USER_AGENT || 'CalorieTracker/1.0 (hobby project)',
  timeoutMs = 6000,
  enabled = process.env.OFF_DISABLED !== '1',
} = {}) {
  const FIELDS = 'code,product_name,product_name_tr,product_name_en,generic_name,generic_name_tr,brands,nutriments,serving_size,serving_quantity,product_quantity,quantity';
  return {
    enabled: Boolean(enabled && fetchImpl),
    /** @returns {Promise<{status:'found', row:object}|{status:'not_found'}|{status:'no_nutrition', name:string|null}>} */
    async product(barcode) {
      if (!this.enabled) throw new OffUnavailable('Ürün veritabanı kapalı.');
      let res;
      try {
        res = await fetchImpl(`${baseUrl}/api/v2/product/${barcode}?fields=${FIELDS}`, {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        throw new OffUnavailable(err.name === 'TimeoutError' ? 'Ürün veritabanı geç yanıt verdi.' : 'Ürün veritabanına bağlanılamadı.');
      }
      if (res.status === 404) return { status: 'not_found' };
      if (!res.ok) throw new OffUnavailable(`Ürün veritabanı şu an yanıt vermiyor (hata ${res.status}).`);
      let data;
      try {
        data = await res.json();
      } catch {
        throw new OffUnavailable('Ürün veritabanından geçersiz yanıt geldi.');
      }
      if (!data || data.status !== 1 || !data.product) return { status: 'not_found' };
      const row = offToRow(barcode, data.product);
      if (!row) {
        return {
          status: 'no_nutrition',
          name: cleanText(data.product.product_name_tr || data.product.product_name, 80) || null,
          brand: cleanText(String(data.product.brands || '').split(',')[0], 40) || null,
        };
      }
      return { status: 'found', row };
    },
  };
}

/** Türk firmalarının GS1 barkod önekleri: bulunamayan üründe listeyi o markayla açmak için */
const BRAND_PREFIXES = [['8690504', 'Ülker'], ['8690526', 'Eti']];
const brandFromBarcode = (barcode) => BRAND_PREFIXES.find(([p]) => barcode.startsWith(p))?.[1] || null;

/** Listedeki bir besinin değerlerini barkoda bağlanacak ürün satırına çevirir */
function rowFromFood(barcode, food, name) {
  const first = food.portions?.[0];
  const packaged = first && ['paket', 'kutu', 'şişe', 'adet'].includes(first.unit);
  const liquid = (first && ['kutu', 'şişe'].includes(first.unit)) || food.category === 'İçecek';
  return {
    barcode,
    name: (name || food.name).slice(0, 80),
    brand: null,
    kcal: food.per100.kcal,
    protein_g: food.per100.protein || 0,
    carbs_g: food.per100.carbs || 0,
    fat_g: food.per100.fat || 0,
    fiber_g: food.per100.fiber || 0,
    serving_g: first && !packaged ? first.grams : null,
    package_g: packaged ? first.grams : null,
    liquid: liquid ? 1 : 0,
    source: 'match',
  };
}

/** Listedeki besinlerin "ad|kalori" imzaları (eşlenen kopyaları aramada tekrar göstermemek için) */
const LOCAL_NAMES = FOODS.map((f) => `${normalize(f.name)}|${Math.round(f.per100.kcal)}`);

const suggestionOut = (f) => ({ key: f.key, name: f.name, category: f.category, per100: f.per100, portions: f.portions });

/**
 * Ürün rotaları ve yardımcıları.
 * @returns {{findProduct:(key:string)=>Promise<object|null>, allProducts:()=>Promise<object[]>, productsByKeys:(keys:string[])=>Promise<Map>}}
 */
export function registerProductRoutes(app, { getDb, HttpError, bad, str, off, clock, requireAdmin, rateLimiter, isoTime = (v) => v }) {
  const db = () => getDb();
  const COLS = 'barcode, name, brand, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_g, package_g, liquid, source, created_by';

  // isimle aramada kullanılan ürün listesi: örnek başına kısa süreli önbellek
  let cache = null;
  let cacheAt = 0;
  async function allProducts() {
    if (cache && clock() - cacheAt < 60_000) return cache;
    const rows = await db().all(`SELECT ${COLS} FROM food_products ORDER BY created_at, barcode LIMIT 5000`);
    // aynı ürünün farklı barkodları ve listeden eşlenen kopyalar aramada bir kez görünür
    const seen = new Set(LOCAL_NAMES);
    cache = [];
    for (const food of rows.map(productToFood)) {
      if (datasetFood(food.barcode)) continue; // gömülü listede zaten var
      const k = `${normalize(food.name)}|${Math.round(food.per100.kcal)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      cache.push(food);
    }
    cacheAt = clock();
    return cache;
  }
  const invalidate = () => { cache = null; };

  async function getRow(barcode) {
    return db().get(`SELECT ${COLS} FROM food_products WHERE barcode = ?`, barcode);
  }
  async function saveRow(r, userId = null) {
    await db().run(`
      INSERT INTO food_products (barcode, name, brand, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_g, package_g, liquid, source, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (barcode) DO NOTHING`,
    r.barcode, r.name, r.brand, r.kcal, r.protein_g, r.carbs_g, r.fat_g, r.fiber_g, r.serving_g, r.package_g, r.liquid ? 1 : 0, r.source, userId);
    invalidate();
    return getRow(r.barcode);
  }

  // aynı bulunamayan barkodu tekrar tekrar sormamak için kısa süreli hafıza
  const misses = new Map();
  const MISS_MS = 10 * 60_000;

  /**
   * Bulunamayan ürün için: kullanıcıya "bu hangi ürün?" diye gösterilecek liste.
   * Adı biliniyorsa ona, bilinmiyorsa barkodun firma önekine (Ülker, Eti…) göre aranır.
   */
  function notFound(barcode, reason, { name = null, brand = null, message } = {}) {
    const prefixBrand = name ? null : brandFromBarcode(barcode);
    const query = name ? [brand, name].filter(Boolean).join(' ') : prefixBrand || '';
    let suggestions = [];
    if (prefixBrand) {
      // markası belli: o markanın listedeki tüm ürünleri
      const nb = `${normalize(prefixBrand)} `;
      suggestions = FOODS.filter((f) => normalize(f.name).startsWith(nb)).slice(0, 40).map(suggestionOut);
    } else if (query) {
      suggestions = searchFoods(query, FOODS, { limit: 8, minScore: 0.5 }).map((r) => suggestionOut(r.food));
    }
    return { food: null, reason, name, query, suggestions, ...(message ? { message } : {}) };
  }

  /** Barkodu çözer: veritabanı → Open Food Facts → (değeri yoksa) listedeki en benzer ürün. */
  async function lookup(barcode) {
    const row = await getRow(barcode);
    if (row) return { food: productToFood(row) };
    const known = datasetFood(barcode);
    if (known) return { food: known };
    const miss = misses.get(barcode);
    if (miss && clock() - miss.at < MISS_MS) return notFound(barcode, miss.reason, miss);
    if (!off?.enabled) return notFound(barcode, 'unavailable', { message: 'Ürün veritabanı bağlantısı kapalı.' });
    let result;
    try {
      result = await off.product(barcode);
    } catch (err) {
      if (err instanceof OffUnavailable) return notFound(barcode, 'unavailable', { message: err.message });
      throw err;
    }
    if (result.status === 'found') return { food: productToFood(await saveRow(result.row)) };
    if (result.status === 'no_nutrition' && result.name) {
      // adı belli ama değerleri girilmemiş: listede çok benzeri varsa değerleri ondan al
      const best = searchFoods([result.brand, result.name].filter(Boolean).join(' '), FOODS, { limit: 1 })[0];
      if (best && best.score >= 0.8) {
        const saved = await saveRow(rowFromFood(barcode, best.food, displayName(result.name, result.brand)));
        return { food: productToFood(saved), estimated: true, based_on: best.food.name };
      }
    }
    if (misses.size > 500) misses.clear();
    misses.set(barcode, { at: clock(), reason: result.status, name: result.name ?? null, brand: result.brand ?? null });
    return notFound(barcode, result.status, result);
  }

  /** "b:<barkod>" anahtarlı besini bulur (kayıtlı değilse Open Food Facts'e sorar) */
  async function findProduct(key) {
    const m = PRODUCT_KEY_RE.exec(String(key || ''));
    if (!m) return null;
    const row = await getRow(m[1]);
    if (row) return productToFood(row);
    return datasetFood(m[1]) || (await lookup(m[1])).food;
  }

  /** Kayıtlı ürünleri anahtar listesiyle toplu getirir (menüler için; ağ isteği yapmaz) */
  async function productsByKeys(keys) {
    const codes = [...new Set(keys.map((k) => PRODUCT_KEY_RE.exec(String(k || ''))?.[1]).filter(Boolean))];
    if (!codes.length) return new Map();
    const rows = await db().all(`SELECT ${COLS} FROM food_products WHERE barcode IN (${codes.map(() => '?').join(', ')})`, ...codes);
    const out = new Map(codes.map((c) => datasetFood(c)).filter(Boolean).map((f) => [f.key, f]));
    for (const r of rows) {
      const f = productToFood(r);
      out.set(f.key, f);
    }
    return out;
  }

  const lookupLimiter = rateLimiter({ windowMs: 60_000, max: 40, keyOf: (req) => `bc:${req.user.id}`, message: 'Çok hızlı barkod sorguluyorsun. Biraz bekleyip tekrar dene.' });
  app.get('/api/foods/barcode/:code', lookupLimiter, async (req, res) => {
    const barcode = cleanBarcode(req.params.code);
    if (!validBarcode(barcode)) throw bad('Barkod hatalı görünüyor. Ürünün arkasındaki çizgili barkodun altındaki 8 veya 13 haneli numarayı kontrol et.');
    res.json({ barcode, ...(await lookup(barcode)) });
  });

  const addLimiter = rateLimiter({ windowMs: 60 * 60_000, max: 30, keyOf: (req) => `pa:${req.user.id}`, message: 'Bir saatte en fazla 30 ürün ekleyebilirsin.' });
  app.post('/api/foods/products', addLimiter, async (req, res) => {
    const b = req.body || {};
    const barcode = cleanBarcode(b.barcode);
    if (!validBarcode(barcode)) throw bad('Barkod hatalı görünüyor.');
    const val = (v, label, max, required = false) => {
      const n = num(v);
      if (n == null) {
        if (required) throw bad(`${label} gerekli.`);
        return 0;
      }
      if (n < 0 || n > max) throw bad(`${label} 0–${max} arasında olmalı.`);
      return round1(n);
    };
    const row = {
      barcode,
      name: str(b.name, 'Ürün adı', { min: 2, max: 80 }),
      brand: b.brand ? str(b.brand, 'Marka', { min: 1, max: 40 }) : null,
      kcal: val(b.kcal, '100 g kalori', 950, true),
      protein_g: val(b.protein, 'Protein', 100),
      carbs_g: val(b.carbs, 'Karbonhidrat', 100),
      fat_g: val(b.fat, 'Yağ', 100),
      fiber_g: val(b.fiber, 'Lif', 100),
      serving_g: num(b.serving_g) > 0 ? val(b.serving_g, 'Porsiyon', 3000) : null,
      package_g: num(b.package_g) > 0 ? val(b.package_g, 'Paket', 5000) : null,
      liquid: b.liquid ? 1 : 0,
      source: 'user',
    };
    if (row.protein_g + row.carbs_g + row.fat_g + row.fiber_g > 100.5) throw bad('Protein + karbonhidrat + yağ toplamı 100 g\'ı geçemez. Değerlerin "100 g için" sütunundan olduğundan emin ol.');
    if (await getRow(barcode)) throw new HttpError(409, 'Bu barkod zaten kayıtlı. Tekrar okutursan ürün gelir.');
    misses.delete(barcode);
    const saved = await saveRow(row, req.user.id);
    res.status(201).json({ food: productToFood(saved) });
  });

  /** Bulunamayan barkodu listedeki bir ürüne bağlar: değerler o üründen alınır, herkes için kaydedilir */
  /** Barkodu listedeki bir ürüne bağlar (uygulama ve Telegram botu ortak) */
  async function linkBarcode(userId, rawBarcode, foodKey, rawName) {
    const barcode = cleanBarcode(rawBarcode);
    if (!validBarcode(barcode)) throw bad('Barkod hatalı görünüyor.');
    const key = String(foodKey || '');
    const code = PRODUCT_KEY_RE.exec(key)?.[1];
    const productRow = code ? await getRow(code) : null;
    const food = FOOD_BY_KEY.get(key) || (productRow ? productToFood(productRow) : null) || (code ? datasetFood(code) : null);
    if (!food) throw bad('Listeden bir ürün seç.');
    if (await getRow(barcode)) throw new HttpError(409, 'Bu barkod zaten kayıtlı. Tekrar okutursan ürün gelir.');
    const name = typeof rawName === 'string' && rawName.trim().length >= 2 ? cleanText(rawName, 80) : null;
    misses.delete(barcode);
    const saved = await saveRow(rowFromFood(barcode, food, name), userId);
    return { food: productToFood(saved), based_on: food.name };
  }
  app.post('/api/foods/products/link', addLimiter, async (req, res) => {
    res.status(201).json(await linkBarcode(req.user.id, req.body?.barcode, req.body?.food_key, req.body?.name));
  });

  /** Barkoda bağlanabilecek ürünleri isimle arar (özel besin/menü hariç) */
  async function searchLinkable(query, limit = 8) {
    const q = String(query || '').slice(0, 100);
    return searchFoods(q, [...FOODS, ...(await allProducts()), ...datasetCandidates(q)], { limit, minScore: 0.5 }).map((r) => r.food);
  }

  // ── Yönetici: üyelerin eklediği ürünler ──
  app.get('/api/admin/products', requireAdmin, async (req, res) => {
    const rows = await db().all(`
      SELECT p.barcode, p.name, p.brand, p.kcal, p.source, p.created_at, u.name AS user_name, u.member_no
      FROM food_products p LEFT JOIN users u ON u.id = p.created_by
      ORDER BY p.created_at DESC LIMIT 200`);
    const counts = await db().get("SELECT COUNT(*) AS total, SUM(CASE WHEN source <> 'off' THEN 1 ELSE 0 END) AS by_users FROM food_products");
    res.json({
      builtin: datasetSize(),
      products: rows.map((r) => ({ ...r, kcal: Number(r.kcal), created_at: isoTime(r.created_at) })),
      total: Number(counts?.total || 0),
      by_users: Number(counts?.by_users || 0),
    });
  });
  app.delete('/api/admin/products/:barcode', requireAdmin, async (req, res) => {
    const info = await db().run('DELETE FROM food_products WHERE barcode = ?', cleanBarcode(req.params.barcode));
    if (!info.changes) throw new HttpError(404, 'Ürün bulunamadı.');
    invalidate();
    misses.delete(cleanBarcode(req.params.barcode));
    res.json({ ok: true });
  });

  return { findProduct, allProducts, productsByKeys, lookup, linkBarcode, searchLinkable };
}
