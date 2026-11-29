import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS } from '../src/foods-data.js';
import { parseMealText, splitSegments } from '../src/parser.js';

const parse = (t) => parseMealText(t, FOODS);
const one = (t) => parse(t).items[0];

test('parçalara ayırır ama ondalık virgülü bozmaz', () => {
  assert.deepEqual(splitSegments('1,5 porsiyon pilav, 2 yumurta ve çay\nelma + muz'), ['1,5 porsiyon pilav', '2 yumurta', 'çay', 'elma', 'muz']);
});

test('örnek cümle: öğün, miktar, birim ve yazım düzeltmesi', () => {
  const r = parse('kahvaltıda 2 dilim rkmek, bir buçuk yumurta ve 200gr tavuk göğsü yedim');
  assert.equal(r.meal, 'breakfast');
  assert.deepEqual(r.items.map((i) => [i.food.key, i.grams]), [['ekmek', 50], ['yumurta', 75], ['tavuk_gogsu', 200]]);
  assert.equal(r.items[0].corrected, true);
});

test('birimler ve porsiyonlar', () => {
  assert.equal(one('2 su bardağı süt').grams, 400);
  assert.equal(one('bir bardak çay').grams, 100); // çayda bardak = çay bardağı
  assert.equal(one('1 kase yoğurt').grams, 200);
  assert.equal(one('1 tatlı kaşığı bal').grams, 10);
  assert.equal(one('1 yemek kasgı zeytinyağı').grams, 13.5); // birimde yazım hatası
  assert.equal(one('yarım ekmek').grams, 125);
  assert.equal(one('ekmek 3 dilim').grams, 75);
  assert.equal(one('iki yüz gram makarna').grams, 200);
  assert.equal(one('yarım kilo karpuz').grams, 500);
  assert.equal(one('1 tabak makarna').grams, 250);
  assert.equal(one('1 dürüm çiğ köfte').grams, 250);
  assert.equal(one('2 muz').grams, 240);
  assert.equal(one('elma').grams, 170); // miktar yoksa 1 varsayılan porsiyon
});

test('öğün ipuçlarını yakalar', () => {
  assert.equal(parse('öğlen mercimek çorbası').meal, 'lunch');
  assert.equal(parse('akşam yemeğinde köfte').meal, 'dinner');
  assert.equal(parse('ara öğün elma').meal, 'snack');
  assert.equal(parse('sabah 2 yumurta').meal, 'breakfast');
  assert.equal(parse('sabah 2 yumurta').items[0].food.key, 'yumurta');
  assert.equal(parse('elma').meal, null);
});

test('bulunamayan yiyecek boş döner', () => {
  const it = one('qwxz zzzt');
  assert.equal(it.food, null);
  assert.equal(it.grams, null);
});
