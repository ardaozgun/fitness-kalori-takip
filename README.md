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
- Kayıtları düzenleyebilir, silebilir, başka bir bölüme veya güne taşıyabilirsin.
- **Üye numarası:** her üye kayıt sırasına göre kalıcı bir numara alır (#001, #002…). Silinen üyenin numarası başkasına verilmez. Numara profilde ve sağ üstte görünür.
- **Yönetim paneli (yalnızca yönetici):** varsayılan olarak **#001** numaralı üye yöneticidir. Yönetici tüm üyelerin listesini ve her üyenin verilerini **salt okunur** olarak görür:
  - telefon numarası (kayıtta istenir, SMS gönderilmez)
  - hangi cihaz ve tarayıcılardan girdiği, giriş geçmişi ve açık oturumları
  - sitede geçirdiği süre (bugün, 7 gün, 30 gün, toplam ve son 14 günün dakikaları) ve son görülme zamanı
  - profil, hedefler, gün gün yedikleri ve fotoğrafları, vücut ölçümleri, menüleri ve 30 günlük özeti
  
  Süre, sayfa açık ve ekranda görünürken dakikada bir sayılır.
- **Demo hesaplar:** Yönetim sayfasındaki **🧪 5 demo hesap oluştur** düğmesi rastgele isimli 5 hesap açar.
  - E-postalar `@example.com` uzantılıdır (bu alan adı test için ayrılmıştır, gerçek bir kişiye ait olamaz), şifre `123456`, telefon boştur.
  - Her hesaba son 7 güne ait rastgele yemek, kilo ve kullanım verisi eklenir.
  - Demo hesaplar sıradaki üye numaralarını alır. **Demo hesapları sil** yalnızca bu hesapları ve verilerini siler; silinen numaralar tekrar verilmez. Şifreler hiçbir zaman gösterilmez. Kayıt formunda kullanıcıya bu durum açıkça yazılır. Yöneticiyi e-postayla belirlemek için `ADMIN_EMAILS=ornek@mail.com` ayarlanabilir; virgülle birden fazla adres yazılabilir. Fotoğrafla eklenen öğünlerin fotoğrafı bölümde görünür.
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

Vercel'de sunucunun diski kalıcı değildir. Kullanıcı hesapları ve kayıtlar bu yüzden **Supabase** (PostgreSQL, ücretsiz plan) veritabanında tutulur; böylece aynı hesapla telefondan ve bilgisayardan girildiğinde aynı veriler görünür. Tablolar ilk istekte kendiliğinden oluşur.

1. **Projeyi Vercel'e aktar:** [vercel.com](https://vercel.com) → **Add New… → Project** → `fitness-kalori-takip` → **Import** → **Deploy**. Veritabanı bağlanana kadar sayfanın üstünde "Veritabanı bağlı değil" uyarısı görünür; o sürede açılan hesaplar geçicidir.
2. **Supabase'i bağla (en kolay yol, şifre kopyalamak gerekmez):** Vercel'de proje → **Storage** sekmesi → **Create Database** → **Supabase** → **Continue**.
   - Bölge sorulursa **Washington, D.C. (iad1)** gibi ABD Doğu'yu seç; Vercel sunucusu da varsayılan olarak oradadır.
   - Oluşturduktan sonra projeye **Connect** et.
   - Bu adım `POSTGRES_URL` dahil gerekli değişkenleri otomatik ekler.
3. **Fotoğraf analizi (isteğe bağlı, ücretli):** **Settings → Environment Variables** → `ANTHROPIC_API_KEY` ekle. Eklenmezse yapay zekaya hiç istek gönderilmez ve fotoğraf bölümü sitede **"Yakında"** olarak görünür.
4. **Yeniden yayınla:** **Deployments** → en üstteki yayın → **⋯** → **Redeploy**.
5. `https://<proje-adın>.vercel.app` adresini aç ve **Kayıt ol**. Telefondan aynı adrese girip aynı e-posta ve şifreyle **Giriş yap**.

Sarı "Veritabanı bağlı değil" uyarısı kaybolduysa bağlantı tamamdır. Kayıtları Supabase'de **Table Editor** bölümünden görebilirsin. Tablolarda Row Level Security açıktır: Supabase'in herkese açık API'si bu tablolara erişemez, uygulamanın kendi bağlantısı ise normal çalışır.

> **Var olan bir Supabase projesini kullanmak istersen:**
> 1. supabase.com'da projeyi aç → **Connect** → **Transaction pooler** adresini kopyala.
> 2. Adresteki `[YOUR-PASSWORD]` kısmını veritabanı şifrenle değiştir.
> 3. Vercel'de **Settings → Environment Variables** kısmına `DATABASE_URL` olarak ekle ve yeniden yayınla.
>
> Turso kullanmak istersen `TURSO_DATABASE_URL` ve `TURSO_AUTH_TOKEN` değişkenleri de desteklenir.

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

> **Kullanıcı hesapları:** Herkes kendi e-posta ve şifresiyle kayıt olur ve yalnızca kendi verisini görür. Aynı hesapla telefondan ve bilgisayardan girilebilir; kayıtlar ikisinde de görünür. Girişsiz, tek kullanıcılı kullanım için `LOGIN_REQUIRED=false` ayarla. O modda girilen veriler, giriş yeniden açıldığında oluşturulan **ilk hesaba** aktarılır.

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
| `ADMIN_EMAILS` | — | Yönetici e-posta(ları), virgülle ayrılır. Boşsa #001 numaralı üye yöneticidir |
| `LOGIN_REQUIRED` | `true` | `false` yapılırsa giriş sayfası kapanır, herkes tek bir ortak kullanıcıyla çalışır |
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
