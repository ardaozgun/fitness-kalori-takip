import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS } from '../src/foods-data.js';
import { normalize, searchFoods, editDistance } from '../src/fuzzy.js';

const top = (q) => searchFoods(q, FOODS, { limit: 1 })[0]?.food.key;

test('Türkçe karakterleri sadeleştirir', () => {
  assert.equal(normalize('  EKMEĞİ  Çay, Şeker! '), 'ekmegi cay seker');
  assert.equal(normalize('Iğdır'), 'igdir');
});

test('klavyede komşu tuş hatası daha ucuzdur', () => {
  // r, e'nin yanında; z değil
  assert.ok(editDistance('rkmek', 'ekmek') < editDistance('zkmek', 'ekmek'));
});

test('yazım hatalı girişleri doğru besine eşler', () => {
  const cases = {
    rkmek: 'ekmek',
    ekmk: 'ekmek',
    'ekmeği': 'ekmek',
    yumrta: 'yumurta',
    'yumurtayı': 'yumurta',
    'tavuk gögsü': 'tavuk_gogsu',
    tavk: 'tavuk_gogsu',
    pilaf: 'pirinc_pilavi',
    'mercmek çorbası': 'mercimek_corbasi',
    lahmacn: 'lahmacun',
    iskendr: 'iskender',
    yougrt: 'yogurt',
    simid: 'simit',
    baklva: 'baklava',
    makarana: 'makarna',
    pizaa: 'pizza',
    peynr: 'beyaz_peynir',
    hamburgr: 'hamburger',
    menemn: 'menemen',
    ayarn: 'ayran',
    'fstk ezmesi': 'fistik_ezmesi',
    sut: 'sut',
    cay: 'cay',
  };
  for (const [query, expected] of Object.entries(cases)) {
    assert.equal(top(query), expected, `"${query}" → ${expected} bekleniyordu, ${top(query)} geldi`);
  }
});

test('alakasız metin eşleşmez', () => {
  assert.equal(searchFoods('xyzqw', FOODS).length, 0);
});

test('besin anahtarları benzersiz ve porsiyonlar geçerli', () => {
  const keys = new Set();
  for (const f of FOODS) {
    assert.ok(!keys.has(f.key), `tekrar eden anahtar: ${f.key}`);
    keys.add(f.key);
    assert.ok(f.per100.kcal >= 0 && f.per100.kcal <= 900, f.key);
    assert.ok(f.per100.protein + f.per100.carbs + f.per100.fat <= 100.5, f.key);
    for (const p of f.portions) assert.ok(p.grams > 0, `${f.key} porsiyonu`);
  }
});
