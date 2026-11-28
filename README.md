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

## İnternette yayınlama (Vercel + Turso)

Vercel'de sunucunun diski kalıcı değildir, bu yüzden kullanıcı hesapları ve kayıtlar **Turso** bulut veritabanında tutulur. Turso, SQLite uyumludur ve ücretsiz planı vardır. Kurulum yaklaşık 5 dakika sürer.

1. **Projeyi Vercel'e aktar:** [vercel.com](https://vercel.com) → GitHub ile giriş yap → **Add New… → Project** → `fitness-kalori-takip` deposunu seçip **Import**'a bas.
   - Framework Preset "Express" olarak gelir; build ayarlarına dokunma.
   - **Deploy**'a bas.
   - İlk açılışta "Veritabanı ayarlanmamış" uyarısı görmen normaldir.
2. **Veritabanını bağla:** Vercel'de proje sayfası → **Storage** sekmesi → **Create Database** → **Turso** (Serverless SQLite) → ücretsiz plan → oluştur → projeye **Connect**.
   - Bu adım `TURSO_DATABASE_URL` ve `TURSO_AUTH_TOKEN` değişkenlerini otomatik ekler.
   - "Custom prefix" sorulursa boş bırak.
   - Tablolar ilk istekte kendiliğinden oluşur.
3. **Fotoğraf analizi (isteğe bağlı):** **Settings → Environment Variables** → `ANTHROPIC_API_KEY` değişkenini ekle.
4. **Yeniden yayınla:** **Deployments** → en son deploy → **⋯** → **Redeploy**. Yeni değişkenler ancak yeniden yayında etkin olur.
5. `https://<proje-adın>.vercel.app` adresini aç ve kayıt ol. Telefondan da aynı adresle girilir. Site HTTPS olduğu için tarayıcı içi kamera da çalışır.

> Storage listesinde Turso yoksa [turso.tech](https://turso.tech) üzerinden ücretsiz bir veritabanı aç. Ardından Vercel'de **Settings → Environment Variables** kısmına iki değişkeni elle ekle:
> - `TURSO_DATABASE_URL`: `libsql://...` ile başlayan adres
> - `TURSO_AUTH_TOKEN`: veritabanı token'ı

GitHub'a her push'tan sonra Vercel siteyi otomatik günceller.

## Kendi bilgisayarında çalıştırma

Gereksinim: **Node.js 20.12 veya üstü** ([nodejs.org](https://nodejs.org)).

```bash
npm install
```

```bash
npm start
```

Ardından tarayıcıda **http://localhost:3000** adresini aç. Yerelde veritabanı `data/kalori.db` dosyasıdır ve ilk çalıştırmada kendiliğinden oluşur. `.env` içine `TURSO_DATABASE_URL` ve `TURSO_AUTH_TOKEN` yazarsan yerelde de canlı veritabanını kullanırsın.

### Fotoğraftan yemek tanımayı açmak

Fotoğraf analizi için bir Anthropic API anahtarı gerekir ([console.anthropic.com](https://console.anthropic.com)):

1. Yerelde: `.env.example` dosyasını `.env` adıyla kopyala ve `ANTHROPIC_API_KEY=` satırına anahtarını yaz. Sonra sunucuyu yeniden başlat.
2. Vercel'de: anahtarı **Settings → Environment Variables** kısmına ekleyip yeniden yayınla.

Anahtar yoksa uygulamanın geri kalanı (yazarak ekleme, yazım hatası düzeltme, analizler) normal çalışır. Sadece fotoğraf analizi kapalı olur.

### Telefondan kullanmak

Vercel'de yayınladıysan telefondan `https://<proje-adın>.vercel.app` adresine girmen yeterli. Yerelde çalıştırıyorsan, bilgisayar ve telefon aynı Wi-Fi'dayken `http://<bilgisayarın-IP-adresi>:3000` adresini aç. Telefonda **Fotoğraf çek** düğmesi telefonun kendi kamera uygulamasını açtığı için HTTP'de de çalışır.

## Ayarlar (ortam değişkenleri)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `TURSO_DATABASE_URL` | — | Turso veritabanı adresi (`libsql://…`). Vercel'de zorunlu |
| `TURSO_AUTH_TOKEN` | — | Turso erişim token'ı |
| `ANTHROPIC_API_KEY` | — | Fotoğraf analizi ve yapay zeka yedeği için |
| `PORT` | `3000` | Sunucu portu (yalnızca yerel) |
| `DB_FILE` | `data/kalori.db` | Turso tanımlı değilken kullanılan yerel SQLite dosyası |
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
server.js              → giriş noktası (yerelde sunucuyu başlatır, Vercel'e Express uygulamasını verir)
vercel.json            → Vercel güvenlik başlıkları
src/
  create-app.js        → Express API (kimlik doğrulama, kayıtlar, ölçümler, analiz, fotoğraf)
  auth.js              → scrypt şifre özeti, oturum çerezi, deneme sınırı
  db.js                → veritabanı katmanı (yerelde SQLite dosyası, Vercel'de Turso) ve şema
  foods-data.js        → Türk mutfağı ağırlıklı besin veritabanı (100 g değerleri + porsiyonlar)
  fuzzy.js             → yazım hatasına dayanıklı arama (Türkçe Q klavye komşulukları, ek soyma)
  parser.js            → "2 dilim ekmek" gibi serbest metni ayrıştırma
  nutrition.js         → BMR/TDEE/VKİ/US Navy/hedef hesapları
  analytics.js         → trendler, enerji dengesi, öneriler
  ai.js                → Claude ile fotoğraf ve metin analizi (yapılandırılmış JSON çıktısı)
public/                → arayüz (bağımlılıksız JavaScript modülleri; public/vendor içinde Chart.js)
test/                  → node:test testleri
```

## Notlar

- Besin değerleri yaygın kaynaklardan derlenmiş **yaklaşık** ortalamalardır. Paketli ürünlerde etiketteki değerleri "özel besin" olarak girmek daha doğru sonuç verir.
- Fotoğraftan gram tahmini yaklaşık bir değerdir. Kaydetmeden önce miktarları kontrol et.
- Bu uygulama tıbbi tavsiye yerine geçmez.
