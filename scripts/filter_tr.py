"""Open Food Facts CSV (stdin, tab ayrılmış) → Türkiye'de satılan, kalori bilgisi olan ürünler (JSONL, argv[1])."""
import csv, sys, json
csv.field_size_limit(10**9)
out = open(sys.argv[1], 'w', encoding='utf-8')
reader = csv.reader(sys.stdin, delimiter='\t', quoting=csv.QUOTE_NONE)
header = next(reader)
ix = {name: i for i, name in enumerate(header)}
want = ['code', 'product_name', 'abbreviated_product_name', 'generic_name', 'quantity', 'brands', 'categories_tags', 'countries_tags',
        'serving_size', 'serving_quantity', 'product_quantity', 'unique_scans_n', 'completeness', 'last_modified_t', 'main_category',
        'energy-kcal_100g', 'energy_100g', 'fat_100g', 'carbohydrates_100g', 'sugars_100g', 'fiber_100g', 'proteins_100g', 'salt_100g']
n = kept = 0
for row in reader:
    n += 1
    if n % 500000 == 0:
        print(f'{n} satır, {kept} ürün', file=sys.stderr, flush=True)
    if len(row) < len(header):
        continue
    if 'en:turkey' not in row[ix['countries_tags']] and not row[ix['code']].startswith('869'):
        continue
    rec = {k: row[ix[k]] for k in want}
    if not (rec['energy-kcal_100g'] or rec['energy_100g']):
        continue
    out.write(json.dumps(rec, ensure_ascii=False) + '\n')
    kept += 1
print(f'bitti: {n} satır, {kept} ürün', file=sys.stderr, flush=True)
