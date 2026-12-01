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

function substitutionCost(a, b) {
  if (a === b) return 0;
  if (ADJACENT.get(a)?.has(b)) return 0.5;
  if (SIMILAR.has(a + b)) return 0.6;
  if (/[0-9]/.test(a) !== /[0-9]/.test(b)) return 1.2;
  return 1;
}

/** Ağırlıklı Damerau-Levenshtein (bitişik harf yer değiştirmesi dahil). */
export function editDistance(a, b) {
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  const d = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      // aynı harfin tekrarı ("ekmmek") ucuz silme
      const delCost = i > 1 && a[i - 1] === a[i - 2] ? 0.5 : 1;
      const insCost = j > 1 && b[j - 1] === b[j - 2] ? 0.5 : 1;
      let v = Math.min(
        d[i - 1][j] + delCost,
        d[i][j - 1] + insCost,
        d[i - 1][j - 1] + substitutionCost(a[i - 1], b[j - 1]),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2][j - 2] + 0.7);
      }
      d[i][j] = v;
    }
  }
  return d[n][m];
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

/** Kelimenin olası kök hâlleri: "ekmegi" → ["ekmegi", "ekmeg", "ekmek"] */
function stemVariants(word) {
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

function wordSimilarity(q, c) {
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
    const perQuery = qWords.map((qw) => Math.max(...cWords.map((cw) => wordSimilarity(qw, cw))));
    const qCoverage = perQuery.reduce((s, v) => s + v, 0) / qWords.length;
    // aday kelimelerinin ne kadarı karşılandı
    const perCand = cWords.map((cw) => Math.max(...qWords.map((qw) => wordSimilarity(qw, cw))));
    const cCoverage = perCand.reduce((s, v) => s + v, 0) / cWords.length;
    const tokenScore = qCoverage * 0.75 + cCoverage * 0.25;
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
