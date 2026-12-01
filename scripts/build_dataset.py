"""Süzülmüş Open Food Facts satırlarını (JSONL) temizler → src/data/tr-products.js (gzip+base64 sıkıştırılmış JSON).
Kullanım: python3 -I build_dataset.py girdi.jsonl çıktı.js"""
import json, sys, re, gzip, base64

def num(v):
    try:
        x = float(str(v).replace(',', '.'))
        return x if x == x else None
    except Exception:
        return None

TR_UPPER = {'i': 'İ', 'ı': 'I'}
def tr_lower(s):
    return s.replace('I', 'ı').replace('İ', 'i').lower()
def tr_title(s):
    out = []
    for w in tr_lower(s).split(' '):
        if not w:
            continue
        first = TR_UPPER.get(w[0], w[0].upper())
        out.append(first + w[1:])
    return ' '.join(out)

def cap_first(s):
    if s and s[0].islower():
        return TR_UPPER.get(s[0], s[0].upper()) + s[1:]
    return s

QTY_RE = re.compile(r'\s*[-–,/]?\s*\(?\s*\d+(?:[.,]\d+)?\s*(?:x\s*\d+\s*)?(?:g|gr|grm|gram|kg|ml|cl|l|lt|litre|liter)\.?\s*\)?\s*$', re.I)
def clean_text(s, maxlen):
    s = re.sub(r'[\x00-\x1f\x7f]', ' ', str(s or ''))
    s = re.sub(r'\s+', ' ', s).strip(' -–,;.')
    return s[:maxlen].strip()

def clean_name(s):
    s = clean_text(s, 120)
    for _ in range(2):
        s = QTY_RE.sub('', s).strip(' -–,;.')
    letters = [ch for ch in s if ch.isalpha()]
    if len(letters) < 2:
        return None
    if s.upper() == s and len(letters) > 3:
        s = tr_title(s)
    s = cap_first(s)
    return s[:70].strip()

def clean_brand(s):
    b = clean_text(str(s or '').split(',')[0], 40)
    if not b:
        return None
    if b.upper() == b and len(b) > 3:
        b = tr_title(b)
    return cap_first(b)

rows = {}
stats = {}
def drop(why):
    stats[why] = stats.get(why, 0) + 1

for line in open(sys.argv[1], encoding='utf-8'):
    r = json.loads(line)
    code = re.sub(r'\D', '', r.get('code') or '')
    if len(code) == 12:
        code = '0' + code
    if len(code) not in (8, 13, 14):
        drop('kod'); continue
    cats = r.get('categories_tags') or ''
    if 'pet-food' in cats or 'non-food' in cats:
        drop('gıda değil'); continue
    name = clean_name(r.get('product_name') or r.get('abbreviated_product_name') or r.get('generic_name'))
    if not name:
        drop('ad yok'); continue
    # Türkçe/Latin harfli olmayan adlar (Kiril, Yunan, Arap… — ihraç ürünleri) alınmaz
    if re.search(r'[Ͱ-ϿЀ-ԯ֐-ۿ฀-๿぀-鿿가-힯]', name):
        drop('Latin harfli değil'); continue
    kcal = num(r.get('energy-kcal_100g'))
    if kcal is None and num(r.get('energy_100g')) is not None:
        kcal = num(r.get('energy_100g')) / 4.184
    p, c, f = num(r.get('proteins_100g')), num(r.get('carbohydrates_100g')), num(r.get('fat_100g'))
    fib = num(r.get('fiber_100g')) or 0
    if kcal is None or p is None or c is None or f is None:
        drop('eksik değer'); continue
    if not (0 <= kcal <= 900) or min(p, c, f, fib) < 0 or p + c + f > 101 or fib > 60:
        drop('aralık dışı'); continue
    est = 4 * p + 4 * c + 9 * f
    if (kcal > 40 and abs(est - kcal) / kcal > 0.35) or (kcal <= 40 and abs(est - kcal) > 20):
        drop('kalori-makro tutarsız'); continue
    qty = str(r.get('quantity') or '')
    liquid = 1 if re.search(r'\d\s*(ml|cl|l|lt|litre)\b', qty, re.I) else 0
    serving = num(r.get('serving_quantity'))
    package = num(r.get('product_quantity'))
    serving = round(serving, 1) if serving and 1 <= serving <= 2000 else None
    package = round(package, 1) if package and 1 <= package <= 5000 else None
    scans = int(num(r.get('unique_scans_n')) or 0)
    rec = [code, name, clean_brand(r.get('brands')), round(kcal, 1), round(p, 1), round(c, 1), round(f, 1), round(fib, 1), serving, package, liquid, scans]
    prev = rows.get(code)
    if prev is None or scans > prev[11]:
        rows[code] = rec

data = sorted(rows.values(), key=lambda x: (-x[11], x[1]))
payload = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8'), 9)).decode('ascii')
with open(sys.argv[2], 'w', encoding='utf-8') as out:
    out.write('/**\n')
    out.write(' * Türkiye\'de satılan paketli ürünler — Open Food Facts verisinden süzülüp temizlendi.\n')
    out.write(' * Kaynak: https://world.openfoodfacts.org (Open Database License, ODbL 1.0). Ayrıntı: src/data/README.md\n')
    out.write(' * Biçim: gzip + base64 sıkıştırılmış JSON dizisi; her satır\n')
    out.write(' *   [barkod, ad, marka, kcal, protein, karbonhidrat, yağ, lif, porsiyon_g, paket_g, sıvı(0/1), tarama_sayısı]\n')
    out.write(' * Bu dosya otomatik üretilir; elle düzenleme.\n */\n')
    out.write(f'export const TR_PRODUCTS_COUNT = {len(data)};\n')
    out.write(f"export const TR_PRODUCTS_GZ_BASE64 = '{payload}';\n")
print(len(data), 'ürün yazıldı;', 'elenen:', stats, '; boyut:', len(payload) // 1024, 'KB')
