/**
 * Besin tanımı yardımcısı.
 * f(key, ad, kategori, [kcal, protein, karbonhidrat, yağ, lif], porsiyonlar, eş anlamlılar, ekstra)
 * Değerler 100 g (sıvılarda ~100 ml) başınadır.
 * porsiyon: [birim, gram, (isteğe bağlı) gösterim etiketi] — ilk porsiyon varsayılandır.
 */
export function f(key, name, category, [kcal, protein, carbs, fat, fiber = 0], portions = [], aliases = [], extra = {}) {
  return {
    key,
    name,
    category,
    per100: { kcal, protein, carbs, fat, fiber },
    portions: portions.map(([unit, grams, label]) => ({ unit, grams, label: label || `1 ${unit}` })),
    aliases,
    ...extra,
  };
}
