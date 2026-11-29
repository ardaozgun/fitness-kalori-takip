# 🥗 Kalori Takip

Kalori, makro, kilo ve vücut yağ oranı takip uygulaması. Her kullanıcı kendi hesabıyla giriş yapar ve yalnızca kendi verisini görür.

## Özellikler

- **Kullanıcı hesabı:** kayıt, giriş, çıkış, şifre değiştirme ve hesabı silme. Veriler kullanıcıya özeldir; bir kullanıcı başkasının kaydını göremez, değiştiremez.
- **Kalori sayfası:** gün **Sabah**, **Öğlen**, **Akşam** ve **Diğer** (atıştırmalıklar) bölümlerine ayrılır. Her bölümün kendi **+ Ekle** düğmesi vardır. Üstteki tarih seçici ve son 14 günün şeridiyle (her günün toplam kalorisiyle birlikte) eski günlerde ne yediğini görebilir, geçmiş bir güne de kayıt ekleyebilirsin. Ekleme üç yoldan yapılır:
  - 📷 **Fotoğraf:** tabağın fotoğrafını çek veya galeriden seç. Yapay zeka (Claude) yiyecekleri tanır ve her birinin gramını tahmin eder. Sonra gram ya da porsiyonu (dilim, adet, kase…) elle düzeltebilirsin. Fotoğrafın küçük bir önizlemesi günlüğe kaydedilir.
  - ✍️ **Yazarak:** "kahvaltıda 2 dilim rkmek, 1 yumrta ve 1 bardak çay" gibi serbest metin yazabilirsin. Uygulama yazım hatalarını düzeltir (*rkmek → Ekmek*), miktarı ve birimi anlar (*2 dilim = 50 g*) ve öğünü cümleden çıkarır. Yerel arama bir yiyeceği bulamazsa, API anahtarı tanımlıysa yapay zekaya sorulur.
  - 🔍 **Ara:** 240'tan fazla besin içinden arayıp seçebilirsin. Sık yediklerin kısayol olarak görünür. Listede olmayan yiyecekler için kendi **özel besinini** oluşturabilirsin.
- **Menülerim:** sık yediğin yemekleri malzemeleri ve miktarlarıyla bir kez kaydet (ör. "Yulaflı kahvaltı" → 50 gr yulaf, 200 ml süt, 1 adet muz). Kalori sayfasında bir bölüme eklerken **⭐ Menülerim** sekmesinden tek dokunuşla eklersin.
  - Porsiyonu değiştirebilirsin (ör. 1,5 porsiyon).
  - 🧩 düğmesiyle menüyü malzemelerine ayırıp o günkü miktarları tek tek düzeltebilirsin.
  - Ekleme listesini **⭐ Menü olarak kaydet** ile doğrudan menüye çevirebilirsin.
  - Menünün adını yazarak da ekleyebilirsin ("1 porsiyon yulaflı kahvaltı").
- Kayıtları düzenleyebilir, silebilir, başka bir bölüme veya güne taşıyabilirsin. Fotoğrafla eklenen öğünlerin fotoğrafı bölümde görünür.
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

## İnternette yayınlama (Vercel + Supabase)

Vercel'de sunucunun diski kalıcı değildir. Bu yüzden kullanıcı hesapları ve kayıtlar bir bulut veritabanında tutulur; önerilen seçenek **Supabase**'tir (PostgreSQL, ücretsiz plan). Tablolar ilk istekte kendiliğinden oluşur.

1. **Projeyi Vercel'e aktar:** [vercel.com](https://vercel.com) → **Add New… → Project** → `fitness-kalori-takip` → **Import** → **Deploy**. Ayarlara dokunma. Site hemen çalışır, ama veritabanı bağlanana kadar kayıtlar geçicidir (sayfanın üstünde sarı uyarı görünür) ve sunucu yeniden başlayınca silinebilir.
2. **Supabase bağlantı adresini al:** [supabase.com](https://supabase.com) → projen (yoksa **New project**; şifreyi not al) → üstteki **Connect** düğmesi.
   - **Transaction pooler** bölümündeki adresi kopyala. Şuna benzer: `postgresql://postgres.abcd:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`
   - `[YOUR-PASSWORD]` kısmını köşeli parantezlerle birlikte silip yerine veritabanı şifreni yaz.
   - Şifreni hatırlamıyorsan: **Project Settings → Database → Reset database password**. Yeni şifre yalnızca harf ve rakamdan oluşsun.
   - "Direct connection" adresini kullanma; Vercel ona bağlanamaz.
3. **Vercel'e ekle:** proje → **Settings → Environment Variables** → Key: `DATABASE_URL`, Value: az önce düzenlediğin adres → **Save**.
4. **Fotoğraf analizi (isteğe bağlı):** aynı yere `ANTHROPIC_API_KEY` ekle.
5. **Yeniden yayınla:** **Deployments** → en üstteki yayın → **⋯** → **Redeploy**. Yeni değişkenler ancak yeniden yayında etkin olur.
6. `https://<proje-adın>.vercel.app` adresini aç ve kayıt ol. Telefondan da aynı adresle girilir; site HTTPS olduğu için tarayıcı içi kamera da çalışır.

Kayıtları Supabase'de **Table Editor** bölümünden görebilirsin. Tablolarda Row Level Security açıktır; bu sayede Supabase'in herkese açık API'si bu tablolara erişemez, uygulamanın kendi bağlantısı ise normal çalışır.

> **Alternatifler:** Vercel'de **Storage → Create Database → Supabase** ile yeni bir Supabase projesi oluşturup bağlarsan adres (`POSTGRES_URL`) otomatik eklenir. Turso kullanmak istersen `TURSO_DATABASE_URL` ve `TURSO_AUTH_TOKEN` değişkenleri de desteklenir.

GitHub'a her push'tan sonra Vercel siteyi otomatik günceller.

## Kendi bilgisayarında çalıştırma

Gereksinim: **Node.js 20.12 veya üstü** ([nodejs.org](https://nodejs.org)).

```bash
npm install
```

```bash
npm start
```

Ardından tarayıcıda **http://localhost:3000** adresini aç. Site doğrudan panelle açılır.

> **Giriş şimdilik kapalı:** Giriş sayfası yoktur (bilgisayarında da, Vercel'de de); herkes tek bir ortak kullanıcıyla çalışır. Adını Profil sayfasından değiştirebilirsin. Kullanıcı hesaplarını açmak için `LOGIN_REQUIRED=true` ayarla: bilgisayarında `.env` dosyasına, Vercel'de **Settings → Environment Variables** kısmına yaz. Giriş kapalıyken site adresini bilen herkes aynı verileri görür ve değiştirebilir, bu yüzden adresi paylaşma.

 Yerelde veritabanı `data/kalori.db` dosyasıdır ve ilk çalıştırmada kendiliğinden oluşur. `.env` içine `DATABASE_URL` yazarsan yerelde de canlı (Supabase) veritabanını kullanırsın.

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
| `DATABASE_URL` | — | Supabase/PostgreSQL bağlantı adresi (`postgresql://…`). Vercel'de bu ya da Turso zorunlu |
| `POSTGRES_URL` | — | Vercel'in Supabase entegrasyonunun eklediği adres (otomatik tanınır) |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | — | Supabase yerine Turso kullanılacaksa |
| `ANTHROPIC_API_KEY` | — | Fotoğraf analizi ve yapay zeka yedeği için |
| `LOGIN_REQUIRED` | `false` | `true` yapılırsa giriş sayfası ve kullanıcı hesapları açılır |
| `PORT` | `3000` | Sunucu portu (yalnızca yerel) |
| `DB_FILE` | `data/kalori.db` | Bulut veritabanı tanımlı değilken kullanılan yerel SQLite dosyası |
| `AI_MODEL` | `claude-opus-5-5` | Kullanılacak Claude modeli |
| `TRUST_PROXY` | `loopback` | Ters vekil (reverse proxy) arkasında çalışırken Express `trust proxy` ayarı |

## Testler

```bash
npm test
```

Aynı testleri bir PostgreSQL veritabanında çalıştırmak için (tabloları silip yeniden oluşturur, canlı veritabanında çalıştırma):

```bash
TEST_DATABASE_URL=postgresql://kullanici:sifre@localhost:5432/test_db npm test
```

Testler şunları kapsar:

- yazım hatası düzeltme (*rkmek, yumrta, peynr, lahmacn…*)
- miktar ve birim ayrıştırma
- BMR, TDEE, US Navy ve hedef hesapları
- API davranışı: kullanıcılar arası veri izolasyonu, sunucu tarafında besin hesabı ve sahte bir Claude istemcisiyle fotoğraf/metin analizi
- veritabanı yapılandırması ve SQLite → PostgreSQL sorgu çevirisi

## Proje yapısı

```
server.js              → giriş noktası (yerelde sunucuyu başlatır, Vercel'e Express uygulamasını verir)
vercel.json            → Vercel güvenlik başlıkları
src/
  create-app.js        → Express API (kimlik doğrulama, kayıtlar, ölçümler, analiz, fotoğraf)
  auth.js              → scrypt şifre özeti, oturum çerezi, deneme sınırı
  db.js                → veritabanı katmanı (yerelde SQLite, Vercel'de Supabase/PostgreSQL veya Turso) ve şema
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
