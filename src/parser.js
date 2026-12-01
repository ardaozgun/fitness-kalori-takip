/**
 * Serbest metin öğün ayrıştırıcı.
 *  "kahvaltıda 2 dilim rkmek, bir buçuk yumurta ve 200gr tavuk göğsü yedim"
 *   → [{ekmek, 2 dilim, 50 g}, {yumurta, 1.5 adet, 75 g}, {tavuk göğsü, 200 g}]
 */
import { GENERIC_UNIT_GRAMS } from './foods-data.js';
import { normalize, searchFoods, similarity } from './fuzzy.js';

// normalleştirilmiş yazım → standart birim
const UNIT_ALIASES = [
  [['su bardagi', 'su bardak', 'subardagi', 'sb'], 'su bardağı'],
  [['cay bardagi', 'cay bardak', 'caybardagi'], 'çay bardağı'],
  [['yemek kasigi', 'yemek kasik', 'yk'], 'yemek kaşığı'],
  [['tatli kasigi', 'tatli kasik', 'tk'], 'tatlı kaşığı'],
  [['cay kasigi', 'cay kasik', 'ck'], 'çay kaşığı'],
  [['g', 'gr', 'gram', 'grm', 'gramlik', 'grlik', 'gramm'], 'g'],
  [['kg', 'kilo', 'kilogram', 'kiloluk'], 'kg'],
  [['ml', 'mili', 'mililitre', 'cc'], 'ml'],
  [['cl'], 'cl'],
  [['l', 'lt', 'litre', 'litrelik'], 'l'],
  [['bardak', 'bardagi'], 'bardak'],
  [['kasik', 'kasigi'], 'kaşık'],
  [['dilim', 'dilimi', 'dilm'], 'dilim'],
  [['adet', 'tane', 'taneli', 'parca', 'parcasi', 'adt'], 'adet'],
  [['porsiyon', 'porsiyonluk', 'pors', 'porsyon', 'porsiyonu'], 'porsiyon'],
  [['kase', 'kasesi', 'kap', 'kase'], 'kase'],
  [['tabak', 'tabagi'], 'tabak'],
  [['kepce', 'kepcesi'], 'kepçe'],
  [['avuc', 'avucu'], 'avuç'],
  [['fincan', 'fincani'], 'fincan'],
  [['kupa', 'mug'], 'kupa'],
  [['kutu', 'kutusu'], 'kutu'],
  [['sise', 'sisesi'], 'şişe'],
  [['kadeh'], 'kadeh'],
  [['olcek', 'scoop'], 'ölçek'],
  [['kare'], 'kare'],
  [['top'], 'top'],
  [['paket', 'paketi'], 'paket'],
  [['salkim'], 'salkım'],
  [['dis'], 'diş'],
  [['sis'], 'şiş'],
  [['tablet'], 'paket'],
];
const UNIT_LOOKUP = new Map();
for (const [aliases, unit] of UNIT_ALIASES) for (const a of aliases) UNIT_LOOKUP.set(a, unit);
const MULTI_WORD_UNITS = [...UNIT_LOOKUP.keys()].filter((k) => k.includes(' '));
const FUZZY_UNITS = [...UNIT_LOOKUP.keys()].filter((k) => !k.includes(' ') && k.length >= 4);

const NUMBER_WORDS = {
  bir: 1, bi: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9,
  on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90,
  yuz: 100, bin: 1000, yarim: 0.5, ceyrek: 0.25, birkac: 2, bucuk: 0.5,
};

const FILLER = new Set([
  'yedim', 'ictim', 'yedik', 'ictik', 'yiyecegim', 'icecegim', 'yiyorum', 'iciyorum', 'yemistim',
  'kahvaltida', 'kahvalti', 'kahvaltim', 'sabah', 'sabahleyin', 'sabahki', 'oglen', 'ogle', 'oglende', 'aksam', 'aksamda', 'aksamki', 'gece',
  'ara', 'ogun', 'ogunde', 'atistirma', 'atistirmalik', 'olarak', 'yaninda', 'icinde', 'biraz', 'tam',
  'kadar', 'falan', 'filan', 'gibi', 'de', 'da', 'ben', 'bugun', 'sonra', 'once', 'x', 'tanesi',
]);

const MEAL_HINTS = [
  [/kahvalt|\bsabah/, 'breakfast'],
  [/\bogle|\boglen/, 'lunch'],
  [/\baksam/, 'dinner'],
  [/ara ogun|atistir|\bgece\b/, 'snack'],
];

export function detectMeal(text) {
  const n = normalize(text);
  for (const [re, meal] of MEAL_HINTS) if (re.test(n)) return meal;
  return null;
}

export function splitSegments(text) {
  return String(text || '')
    .split(/\s*(?:\n|;|\+|&|(?<!\d),|,(?!\d)|\bve\b|\bile\b|\bsonra\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function tokenize(segment) {
  const prepared = segment
    .toLocaleLowerCase('tr')
    .replace(/(\d)\s*[,.]\s*(\d)/g, '$1.$2') // 1,5 → 1.5
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => String(Number(a) / Number(b)))
    .replace(/(\d)([a-zçğıöşü])/g, '$1 $2') // 200gr → 200 gr
    .replace(/([a-zçğıöşü])(\d)/g, '$1 $2');
  return normalize(prepared.replace(/(\d)\.(\d)/g, '$1DOT$2'))
    .split(' ')
    .map((t) => t.replace(/dot/g, '.'))
    .filter(Boolean);
}

function matchUnitAt(tokens, i) {
  for (const mw of MULTI_WORD_UNITS) {
    const parts = mw.split(' ');
    if (parts.every((p, k) => tokens[i + k] === p)) return { unit: UNIT_LOOKUP.get(mw), length: parts.length };
  }
  // iki kelimelik birimlerde yazım hatası: "yemek kasgı"
  if (tokens[i + 1]) {
    const two = `${tokens[i]} ${tokens[i + 1]}`;
    for (const mw of MULTI_WORD_UNITS) {
      if (mw.length >= 8 && similarity(two, mw) >= 0.82) return { unit: UNIT_LOOKUP.get(mw), length: 2 };
    }
  }
  const t = tokens[i];
  if (!t) return null;
  if (UNIT_LOOKUP.has(t)) return { unit: UNIT_LOOKUP.get(t), length: 1 };
  if (t.length >= 4) {
    for (const u of FUZZY_UNITS) {
      if (similarity(t, u) >= 0.8) return { unit: UNIT_LOOKUP.get(u), length: 1 };
    }
  }
  return null;
}

/** Ardışık sayı kelimelerinden/rakamlardan miktarı okur. */
function readQuantity(tokens, i) {
  let total = 0;
  let current = 0;
  let used = 0;
  let any = false;
  while (i + used < tokens.length) {
    const t = tokens[i + used];
    if (/^\d+(\.\d+)?$/.test(t)) {
      if (any && current) break; // "2 3" gibi iki ayrı sayı
      current += Number(t);
      any = true;
      used++;
      continue;
    }
    if (t in NUMBER_WORDS) {
      // "yedi" (7) cümle sonunda "yedi" (yemek fiili) olabilir
      if (t === 'yedi' && i + used === tokens.length - 1) break;
      const v = NUMBER_WORDS[t];
      if (t === 'bucuk') {
        if (!any) break;
        current += 0.5;
      } else if (t === 'yarim' || t === 'ceyrek') {
        current = (current || 1) * v;
      } else if (v === 100 || v === 1000) {
        current = (current || 1) * v;
        if (v === 1000) { total += current; current = 0; }
      } else {
        current += v;
      }
      any = true;
      used++;
      continue;
    }
    break;
  }
  if (!any) return null;
  return { value: total + current, length: used };
}

function portionFor(food, unit) {
  const nu = normalize(unit);
  return food.portions.find((p) => normalize(p.unit) === nu);
}

/**
 * Miktar + birim + besinden gram hesabı.
 * @returns {{grams:number, label:string}}
 */
export function resolveGrams(food, qty, unit, nameTokens = []) {
  const density = food.density || 1;
  const q = qty ?? 1;
  const fmt = (n) => {
    if (n === 0.5) return 'yarım';
    if (n === 0.25) return 'çeyrek';
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ',');
  };
  switch (unit) {
    case 'g': return { grams: q, label: `${fmt(q)} g` };
    case 'kg': return { grams: q * 1000, label: `${fmt(q)} kg` };
    case 'ml': return { grams: q * density, label: `${fmt(q)} ml` };
    case 'cl': return { grams: q * 10 * density, label: `${fmt(q)} cl` };
    case 'l': return { grams: q * 1000 * density, label: `${fmt(q)} l` };
    default: break;
  }
  const def = food.portions[0] || { unit: 'porsiyon', grams: 100, label: '1 porsiyon' };
  let portion = null;
  if (unit === 'bardak') {
    portion = food.portions.find((p) => p.unit.includes('bardağı'));
    if (!portion) return { grams: q * GENERIC_UNIT_GRAMS['su bardağı'], label: `${fmt(q)} su bardağı` };
  } else if (unit === 'kaşık') {
    portion = food.portions.find((p) => p.unit.includes('kaşığı'));
    if (!portion) return { grams: q * GENERIC_UNIT_GRAMS['yemek kaşığı'], label: `${fmt(q)} yemek kaşığı` };
  } else if (unit) {
    portion = portionFor(food, unit);
    if (!portion && (unit === 'adet' || unit === 'porsiyon')) portion = def;
    if (!portion && GENERIC_UNIT_GRAMS[unit]) {
      return { grams: q * GENERIC_UNIT_GRAMS[unit], label: `${fmt(q)} ${unit}` };
    }
  } else {
    // birim yok: "yarım ekmek" → ekmeğin kendisi bir porsiyon birimi mi?
    // ya da "1 dürüm çiğ köfte" → besinin "dürüm" porsiyonu
    const joined = nameTokens.join(' ');
    portion = food.portions.find((p) => normalize(p.unit) === joined)
      || food.portions.find((p) => nameTokens.includes(normalize(p.unit)) && !normalize(food.name).includes(normalize(p.unit)))
      || def;
  }
  portion = portion || def;
  return { grams: q * portion.grams, label: `${fmt(q)} ${portion.unit}` };
}

/**
 * Tek bir parçayı ("2 dilim rkmek") ayrıştırır.
 * @param {string} segment
 * @param {Array} foods arama yapılacak besinler
 */
export function parseSegment(segment, foods) {
  const tokens = tokenize(segment);
  let qty = null;
  let unit = null;
  let fractionWord = null; // "yarım" / "çeyrek" — "yarım ekmek" gibi porsiyon adlarının parçası olabilir
  const rest = [];
  for (let i = 0; i < tokens.length;) {
    if (qty === null) {
      const q = readQuantity(tokens, i);
      if (q) {
        qty = q.value;
        if (q.length === 1 && (tokens[i] === 'yarim' || tokens[i] === 'ceyrek')) fractionWord = tokens[i];
        i += q.length;
        const u = matchUnitAt(tokens, i);
        if (u && !unit) {
          unit = u.unit;
          i += u.length;
        }
        continue;
      }
    }
    if (!unit) {
      const u = matchUnitAt(tokens, i);
      // birim kelimesi, besin adının ilk kelimesi değilse ya da sonrasında bir şey varsa birimdir
      if (u && (rest.length > 0 || i + u.length < tokens.length)) {
        unit = u.unit;
        i += u.length;
        continue;
      }
    }
    if (!FILLER.has(tokens[i])) rest.push(tokens[i]);
    i++;
  }

  // "yarım ekmek" özel durumu: yarım → qty 0.5, ekmek kelimesi besin adı olarak kalır
  const query = rest.join(' ');
  const matches = query ? searchFoods(query, foods, { limit: 6 }) : [];
  let best = matches[0];
  const base = { input: segment, query, qty, unit, suggestions: matches.map(toSuggestion) };
  if (!best) return { ...base, food: null, score: 0, grams: null, portion_label: null };

  // "yarım ekmek kokoreç", "çeyrek ekmek döner": "yarım ekmek" besinin kendi porsiyon adıysa onu kullan
  const fractionPortion = (food) => fractionWord && !unit
    && food.portions.find((p) => rest.some((t) => normalize(p.unit) === `${fractionWord} ${t}`));
  if (fractionWord && !unit && rest.length >= 2) {
    const alt = searchFoods(rest.slice(1).join(' '), foods, { limit: 1 })[0];
    if (alt && alt.score >= 0.85 && fractionPortion(alt.food)) best = alt;
  }
  const fp = fractionPortion(best.food);
  const { grams, label } = fp ? { grams: fp.grams, label: fp.unit } : resolveGrams(best.food, qty, unit, rest);
  return {
    ...base,
    food: best.food,
    score: best.score,
    corrected: normalize(best.matched) !== query,
    grams: Math.round(grams * 10) / 10,
    portion_label: label,
  };
}

function toSuggestion({ food, score, matched }) {
  return { key: food.key, name: food.name, score, matched };
}

export function parseMealText(text, foods) {
  return {
    meal: detectMeal(text),
    items: splitSegments(text).map((seg) => parseSegment(seg, foods)).filter((r) => r.query || r.qty !== null),
  };
}
