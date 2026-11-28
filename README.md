# 🥗 Kalori Takip

Kalori, makro, kilo ve vücut yağ oranı takip uygulaması. Her kullanıcı kendi hesabıyla giriş yapar ve yalnızca kendi verisini görür.

## Özellikler

- **Kullanıcı hesabı:** kayıt, giriş, çıkış, şifre değiştirme ve hesabı silme. Veriler kullanıcıya özeldir; bir kullanıcı başkasının kaydını göremez, değiştiremez.
- **Kalori Hesapla sayfası** üç yoldan çalışır:
  - 📷 **Fotoğraf:** tabağın fotoğrafını çek veya galeriden seç. Yapay zeka (Claude) yiyecekleri tanır ve her birinin gramını tahmin eder. Sonra gram ya da porsiyonu (dilim, adet, kase…) elle düzeltebilirsin. Fotoğrafın küçük bir önizlemesi günlüğe kaydedilir.
  - ✍️ **Yazarak:** "kahvaltıda 2 dilim rkmek, 1 yumrta ve 1 bardak çay" gibi serbest metin yazabilirsin. Uygulama yazım hatalarını düzeltir (*rkmek → Ekmek*), miktarı ve birimi anlar (*2 dilim = 50 g*) ve öğünü cümleden çıkarır. Yerel arama bir yiyeceği bulamazsa, API anahtarı tanımlıysa yapay zekaya sorulur.
  - 🔍 **Ara:** 240'tan fazla besin içinden arayıp seçebilirsin. Sık yediklerin kısayol olarak görünür. Listede olmayan yiyecekler için kendi **özel besinini** oluşturabilirsin.
- **Günlük:** öğün öğün kayıtlar ve fotoğraflar. Kayıtları düzenleyebilir, silebilir, başka öğüne veya güne taşıyabilirsin.
- **Vücut ölçümleri:** kilo, yağ oranı, kas kütlesi, su oranı, bel, kalça, boyun, göğüs, kol ve bacak ölçüleri. Bel, boyun ve kalça ölçülerinden **US Navy yöntemiyle yağ oranı** hesaplanır. Ayrıca VKİ, yağsız kütle, yağ kütlesi, FFMI, bel/boy oranı ve ideal kilo aralığı gösterilir.
- **Kişisel hedefler:** BMR (Mifflin-St Jeor; yağ oranı biliniyorsa Katch-McArdle), aktiviteye göre günlük harcama (TDEE), kilo verme/alma hızına göre kalori hedefi (güvenli alt sınırla birlikte), makro, lif ve su hedefleri.
- **Detaylı analizler (7 gün / 30 gün / 3 ay / 1 yıl):**
  - günlük kalori ve hedef grafiği
  - makro ve öğün dağılımı
  - kilo trendi (7 günlük ortalama, haftalık hız ve hedefe varış tarihi tahmini)
  - yağ oranı ve vücut kompozisyonu
  - günlük protein, haftanın günlerine göre ortalama ve çevre ölçüleri
  - en çok kalori alınan yiyecekler
  - enerji dengesi: kilo değişimine göre hesaplanan "gerçek" günlük harcama
  - kişiye özel öneriler (ör. protein düşük, hafta sonu fazla yiyorsun)
- Mobil uyumlu arayüz, açık ve koyu tema.

## Kurulum

Gereksinim: **Node.js 20.12 veya üstü** ([nodejs.org](https://nodejs.org)).

```bash
npm install
```

```bash
npm start
```

Ardından tarayıcıda **http://localhost:3000** adresini aç. Veritabanı (`data/kalori.db`, SQLite) ilk çalıştırmada kendiliğinden oluşur.

### Fotoğraftan yemek tanımayı açmak

Fotoğraf analizi için bir Anthropic API anahtarı gerekir ([console.anthropic.com](https://console.anthropic.com)):

1. `.env.example` dosyasını `.env` adıyla kopyala.
2. `ANTHROPIC_API_KEY=` satırına anahtarını yaz.
3. Sunucuyu yeniden başlat.

Anahtar yoksa uygulamanın geri kalanı (yazarak ekleme, yazım hatası düzeltme, analizler) normal çalışır. Sadece fotoğraf analizi kapalı olur.

### Telefondan kullanmak

Bilgisayar ve telefon aynı Wi-Fi ağındaysa telefonda `http://<bilgisayarın-IP-adresi>:3000` adresini aç. Telefonda **Fotoğraf çek** düğmesi telefonun kendi kamera uygulamasını açar ve HTTP üzerinden de çalışır. Masaüstünde tarayıcı içi canlı kamera ise yalnızca `localhost` veya HTTPS altında çalışır (tarayıcı kuralı).

## Ayarlar (ortam değişkenleri)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Fotoğraf analizi ve yapay zeka yedeği için |
| `PORT` | `3000` | Sunucu portu |
| `DB_FILE` | `data/kalori.db` | SQLite veritabanı yolu |
| `AI_MODEL` | `claude-opus-5-5` | Kullanılacak Claude modeli |
| `TRUST_PROXY` | `loopback` | Ters vekil (reverse proxy) arkasında çalışırken Express `trust proxy` ayarı |

## Testler

```bash
npm test
```

Testler şunları kapsar:

- yazım hatası düzeltme (*rkmek, yumrta, peynr, lahmacn…*)
- miktar ve birim ayrıştırma
- BMR, TDEE, US Navy ve hedef hesapları
- API davranışı: kullanıcılar arası veri izolasyonu, sunucu tarafında besin hesabı ve sahte bir Claude istemcisiyle fotoğraf/metin analizi

## Proje yapısı

```
server.js              → giriş noktası
src/
  app.js               → Express API (kimlik doğrulama, kayıtlar, ölçümler, analiz, fotoğraf)
  auth.js              → scrypt şifre özeti, oturum çerezi, deneme sınırı
  db.js                → SQLite şeması
  foods-data.js        → Türk mutfağı ağırlıklı besin veritabanı (100 g değerleri + porsiyonlar)
  fuzzy.js             → yazım hatasına dayanıklı arama (Türkçe Q klavye komşulukları, ek soyma)
  parser.js            → "2 dilim ekmek" gibi serbest metni ayrıştırma
  nutrition.js         → BMR/TDEE/VKİ/US Navy/hedef hesapları
  analytics.js         → trendler, enerji dengesi, öneriler
  ai.js                → Claude ile fotoğraf ve metin analizi (yapılandırılmış JSON çıktısı)
public/                → arayüz (bağımlılıksız JavaScript modülleri + Chart.js)
test/                  → node:test testleri
```

## Notlar

- Besin değerleri yaygın kaynaklardan derlenmiş **yaklaşık** ortalamalardır. Paketli ürünlerde etiketteki değerleri "özel besin" olarak girmek daha doğru sonuç verir.
- Fotoğraftan gram tahmini yaklaşık bir değerdir. Kaydetmeden önce miktarları kontrol et.
- Bu uygulama tıbbi tavsiye yerine geçmez.
