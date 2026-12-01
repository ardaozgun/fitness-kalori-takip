/**
 * Yazım hatasına dayanıklı Türkçe besin arama.
 *
 * - Türkçe karakterleri sadeleştirir (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u) → "ekmeği" ile "ekmegi" aynı olur
 * - Damerau-Levenshtein mesafesi; Türkçe Q klavyede yan yana olan tuşların
 *   karışması daha ucuzdur → "rkmek" (r, e'nin yanında) ≈ "ekmek"
 * - Kelime bazında eşleştirme ve önek eşleşmesi → "tavuk gögs" ≈ "tavuk göğsü"
 * - Türkçe ekleri (-i, -yi, -lı, -ler…) soyarak tekrar dener → "yumurtayı" ≈ "yumurta"
 */

const TR_FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

export function normalize(text) {
  return String(text ?? '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (ch) => TR_FOLD[ch] || ch)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

// Türkçe Q klavye (sadeleştirilmiş harflerle)
const KEYBOARD_ROWS = ['qwertyuiopgu', 'asdfghjklsi', 'zxcvbnmoc'];
const ADJACENT = (() => {
  const pos = new Map();
  KEYBOARD_ROWS.forEach((row, r) => [...row].forEach((ch, c) => {
    if (!pos.has(ch)) pos.set(ch, []);
    pos.get(ch).push([r, c]);
  }));
  const adj = new Map();
  for (const [a, pa] of pos) {
    const set = new Set();
    for (const [b, pb] of pos) {
      if (a === b) continue;
      if (pa.some(([r1, c1]) => pb.some(([r2, c2]) => {
        if (r1 === r2) return Math.abs(c1 - c2) === 1;
        if (Math.abs(r1 - r2) !== 1) return false;
        // alt satır yarım tuş sağa kaymıştır
        const [upperC, lowerC] = r1 < r2 ? [c1, c2] : [c2, c1];
        return lowerC === upperC || lowerC === upperC - 1;
      }))) set.add(b);
    }
    adj.set(a, set);
  }
  return adj;
})();

// Seslice/yazımsal olarak sık karışan harfler (ör. k↔g yumuşaması, ı↔i sadeleşmesi zaten var)
const SIMILAR = new Set(['kg', 'gk', 'td', 'dt', 'pb', 'bp', 'cs', 'sc', 'cj', 'jc', 'vw', 'wv', 'ou', 'uo', 'ie', 'ei']);

const isDigit = (ch) => ch >= '0' && ch <= '9';
const SUB_COST = new Map();
function substitutionCost(a, b) {
  if (a === b) return 0;
  const key = a + b;
  let cost = SUB_COST.get(key);
  if (cost === undefined) {
    if (ADJACENT.get(a)?.has(b)) cost = 0.5;
    else if (SIMILAR.has(key)) cost = 0.6;
    else if (isDigit(a) !== isDigit(b)) cost = 1.2;
    else cost = 1;
    SUB_COST.set(key, cost);
  }
  return cost;
}

/** Ağırlıklı Damerau-Levenshtein (bitişik harf yer değiştirmesi dahil). */
// tekrar kullanılan satır tamponları (her çağrıda yeni dizi ayırmamak için)
let ROW0 = new Float64Array(64);
let ROW1 = new Float64Array(64);
let ROW2 = new Float64Array(64);
export function editDistance(a, b) {
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  if (ROW0.length < m + 1) {
    ROW0 = new Float64Array(m + 1);
    ROW1 = new Float64Array(m + 1);
    ROW2 = new Float64Array(m + 1);
  }
  // d[i-2] = pp, d[i-1] = prev, d[i] = cur
  let pp = ROW0;
  let prev = ROW1;
  let cur = ROW2;
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    const ai = a[i - 1];
    // aynı harfin tekrarı ("ekmmek") ucuz silme
    const delCost = i > 1 && ai === a[i - 2] ? 0.5 : 1;
    for (let j = 1; j <= m; j++) {
      const insCost = j > 1 && b[j - 1] === b[j - 2] ? 0.5 : 1;
      let v = prev[j] + delCost;
      const ins = cur[j - 1] + insCost;
      if (ins < v) v = ins;
      const sub = prev[j - 1] + substitutionCost(ai, b[j - 1]);
      if (sub < v) v = sub;
      if (i > 1 && j > 1 && ai === b[j - 2] && a[i - 2] === b[j - 1]) {
        const tr = pp[j - 2] + 0.7;
        if (tr < v) v = tr;
      }
      cur[j] = v;
    }
    const t = pp;
    pp = prev;
    prev = cur;
    cur = t;
  }
  return prev[m];
}

export function similarity(a, b) {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (!maxLen) return 1;
  return Math.max(0, 1 - editDistance(a, b) / maxLen);
}

const SUFFIXES = [
  'larini', 'lerini', 'lari', 'leri', 'lar', 'ler',
  'sini', 'sunu', 'yla', 'yle', 'yi', 'yu', 'ya', 'ye',
  'li', 'lu', 'si', 'su', 'den', 'dan', 'ten', 'tan', 'de', 'da',
  'i', 'u', 'a', 'e',
];

const STEMS = new Map();
/** Kelimenin olası kök hâlleri: "ekmegi" → ["ekmegi", "ekmeg", "ekmek"] (önbellekli) */
function stemVariants(word) {
  let cached = STEMS.get(word);
  if (cached) return cached;
  cached = computeStems(word);
  if (STEMS.size > 20_000) STEMS.clear();
  STEMS.set(word, cached);
  return cached;
}
function computeStems(word) {
  const out = new Set([word]);
  for (const suf of SUFFIXES) {
    if (word.length - suf.length >= 3 && word.endsWith(suf)) {
      const stem = word.slice(0, -suf.length);
      out.add(stem);
      // ünsüz yumuşaması geri alma: g→k, d→t, b→p, c→ç(c)
      const last = stem.at(-1);
      const hard = { g: 'k', d: 't', b: 'p' }[last];
      if (hard) out.add(stem.slice(0, -1) + hard);
    }
  }
  return [...out];
}

// kelime çifti skorları önbelleği: ürün adlarında aynı kelimeler ("gofret", "çikolatalı") çok tekrarlanır
const WORD_SIM = new Map();
function wordSimilarity(q, c) {
  const key = `${q}|${c}`;
  let v = WORD_SIM.get(key);
  if (v === undefined) {
    v = computeWordSimilarity(q, c);
    if (WORD_SIM.size > 200_000) WORD_SIM.clear();
    WORD_SIM.set(key, v);
  }
  return v;
}
function computeWordSimilarity(q, c) {
  let best = 0;
  for (const v of stemVariants(q)) {
    // ek atılarak bulunan eşleşme, kelimenin kendisiyle eşleşmenin biraz gerisinde kalır
    // ("sosisli" → önce "Sosisli sandviç", sonra "Sosis")
    const w = v === q ? 1 : 0.97;
    best = Math.max(best, similarity(v, c) * w);
    // önek: "gogs" → "gogsu"
    if (v.length >= 3 && c.startsWith(v)) best = Math.max(best, (0.8 + 0.2 * (v.length / c.length)) * w);
    if (best === 1) break;
  }
  return best;
}

const STOP_WORDS = new Set(['ve', 'ile', 'bir', 'biraz', 'yedim', 'ictim', 'yiyecegim', 'icecegim', 'yemek', 'tane', 'adet', 'icin', 'de', 'da', 'ki', 'gibi', 'kadar', 'falan', 'filan', 'az', 'cok']);

/** Normalleştirilmiş sorgu ile aday adı arasındaki skor (0..1). */
export function scoreName(qNorm, cNorm) {
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1;

  let score = similarity(qNorm, cNorm);

  // tam önek: "tavuk" → "tavuk gogsu"
  if (qNorm.length >= 3 && cNorm.startsWith(qNorm)) {
    score = Math.max(score, 0.82 + 0.15 * (qNorm.length / cNorm.length));
  }

  const qWords = qNorm.split(' ').filter((w) => !STOP_WORDS.has(w));
  const cWords = cNorm.split(' ');
  if (qWords.length && cWords.length) {
    // her sorgu kelimesi için en iyi aday kelime
    const sims = qWords.map((qw) => cWords.map((cw) => wordSimilarity(qw, cw)));
    const qCoverage = sims.reduce((s, row) => s + Math.max(...row), 0) / qWords.length;
    // aday kelimelerinin ne kadarı karşılandı
    let cSum = 0;
    for (let j = 0; j < cWords.length; j++) {
      let best = 0;
      for (let i = 0; i < qWords.length; i++) if (sims[i][j] > best) best = sims[i][j];
      cSum += best;
    }
    const cCoverage = cSum / cWords.length;
    let tokenScore = qCoverage * 0.75 + cCoverage * 0.25;
    // hiçbir kelime gerçekten benzemiyorsa (yalnızca klavye komşuluğu tesadüfü) eşleşme sayılmaz
    if (qCoverage < 0.55) tokenScore *= 0.85;
    score = Math.max(score, tokenScore);
  }
  return Math.min(1, score);
}

/**
 * Sorguyu besin listesinde arar.
 * @param {string} query
 * @param {Array<{key:string,name:string,aliases?:string[]}>} foods
 * @returns {Array<{food:object, score:number, matched:string}>}
 */
export function searchFoods(query, foods, { limit = 8, minScore = 0.45 } = {}) {
  const q = normalize(query);
  if (!q) return [];
  const results = [];
  for (const [index, food] of foods.entries()) {
    let best = 0;
    let matched = food.name;
    for (const { norm, label, primary } of namesOf(food)) {
      // birincil ad eşitliği, eş anlamlı eşitliğinden biraz önde
      const s = scoreName(q, norm) * (primary ? 1 : 0.99);
      if (s > best) {
        best = s;
        matched = label;
      }
    }
    if (best >= minScore) results.push({ food, score: Math.round(best * 1000) / 1000, matched, index });
  }
  // eşit skorda listedeki sıra belirleyicidir (ör. "süt" → önce tam yağlı süt)
  results.sort((a, b) => b.score - a.score || a.index - b.index);
  return results.slice(0, limit).map(({ index, ...rest }) => rest);
}

const NAMES = new WeakMap();

/** Besinin aranabilir adları (ad, parantezsiz ad, eş anlamlılar) — önbellekli. */
function namesOf(food) {
  let names = NAMES.get(food);
  if (names) return names;
  names = [{ norm: normalize(food.name), label: food.name, primary: true }];
  const bareLabel = food.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const bare = normalize(bareLabel);
  // "Ekmek (beyaz)" → "ekmek" de birincil ad sayılır
  if (bare && bare !== names[0].norm) names.push({ norm: bare, label: bareLabel, primary: true });
  for (const alias of food.aliases || []) {
    const norm = normalize(alias);
    if (norm && !names.some((n) => n.norm === norm)) names.push({ norm, label: alias, primary: false });
  }
  NAMES.set(food, names);
  return names;
}
