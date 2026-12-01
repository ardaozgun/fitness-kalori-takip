# Gömülü ürün verisi

`tr-products.js`, [Open Food Facts](https://world.openfoodfacts.org) veritabanından süzülmüş
**Türkiye'de satılan paketli ürünleri** içerir (barkod, ad, marka, 100 g başına kalori, protein,
karbonhidrat, yağ, lif, porsiyon ve paket gramı).

- **Lisans:** Open Food Facts verisi [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
  ile, ürün içerikleri [Database Contents License](https://opendatacommons.org/licenses/dbcl/1-0/) ile sunulur.
  Bu dosya da aynı lisansla (ODbL) paylaşılır: "© Open Food Facts katkıcıları".
- **Nasıl üretildi:** Open Food Facts'in toplu CSV dışa aktarımından ülke etiketi Türkiye olan
  ya da barkodu 869 (Türkiye GS1 öneki) ile başlayan, kalorisi girilmiş ürünler alındı.
  Adı olmayanlar, değerleri eksik ya da aralık dışı olanlar ve kalorisi makrolarıyla
  tutarsız olanlar (4·protein + 4·karbonhidrat + 9·yağ'dan %35'ten fazla sapan) elendi.
- **Doğruluk:** Değerler kullanıcıların paket etiketlerinden girdiği verilerdir; nadiren hatalı olabilir.
  Hatalı bir ürün fark edilirse barkodu okutulup Yönetim → Barkodlu ürünler'den kontrol edilebilir.
- Uygulama bu listeye ek olarak, listede olmayan barkodları canlı olarak Open Food Facts'e sorar.

## Güncelleme

Open Food Facts verisi her gün güncellenir. Listeyi yenilemek için (yaklaşık 1,5 GB indirir, diske yazmadan süzer):

```bash
curl -sL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz | gunzip | python3 scripts/filter_tr.py tr.jsonl
python3 scripts/build_dataset.py tr.jsonl src/data/tr-products.js
```
