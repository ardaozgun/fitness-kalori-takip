# FitTakip

Antrenman, kalori, makro, kilo ve vücut yağ oranı takip uygulaması. Arkadaş ekleme ve sohbet özellikleri de var. Her kullanıcı kendi hesabıyla giriş yapar. Arkadaşları yalnızca onun paylaşmayı seçtiği verileri görür.

## Özellikler

- **Antrenman:**
  - **Programlarım:** kendi programını oluştur. Programa ad ve açıklama verirsin, en fazla 7 gün eklersin. Her harekete **ısınma seti**, **ana set**, tekrar, kilo ve not yazarsın. Hareketlerin sırasını değiştirebilirsin.
  - **Haftalık plan:** her güne bir antrenman (ör. Pzt İtiş, Sal Çekiş, Çar Bacak) ya da dinlenme seç. "Hızlı doldur" programı haftaya otomatik yayar. Bu haftanın günleri yapıldı / kaçırıldı / bugün / planlı olarak görünür. Panelde "Bugünün antrenmanı" çıkar.
  - **Hazır programlar:** Tam vücut, İtiş/Çekiş/Bacak, Üst/Alt, Evde ağırlıksız ve Kardiyo. Tek dokunuşla programlarına eklenir ve istediğin gibi düzenlenir.
  - **Hareket kütüphanesi:** 100'den fazla hareket var. Her hareketin **mini animasyonu** (başlangıç ve bitiş pozisyonu sırayla oynar), kas grubu, ekipmanı ve Türkçe ipucu gösterilir. Yazım hatalı arama da çalışır ("benc pres" → Bench Press). Listede olmayan bir hareketi kendi adıyla ekleyebilirsin.
  - **Hızlı kaydet:** program kartındaki her günün altında **Kaydet** düğmesi var. Tarih varsayılan olarak bugündür; başka bir gün yaptıysan tarihi değiştirip kaydedersin. Setler programdaki gibi (varsa geçen seferki kilo ve tekrarlarla) kaydedilir. Aynı güne aynı antrenman ikinci kez kaydedilecekse uyarı verilir.
  - **Antrenman takvimi:** ay görünümünde antrenman yapılan günler yeşil ve gün adıyla ("İtiş", "Bacak") işaretlenir, planlı günler kesikli çerçeveyle görünür. Geçmiş bir güne dokununca o tarihe kayıt eklenir; yapılan güne dokununca kaydın detayı açılır.
  - **Antrenman kaydı (detaylı):**
    - Kaydet penceresinde "Detaylı gir"e bas ya da serbest antrenman aç.
    - Her seti kilo ve tekrarla gir, ✓ ile işaretle. Kardiyoda dakika ve km girilir.
    - **Isınma setleri** (I1, I2…) ayrı görünür; hacme ve rekorlara katılmaz.
    - "Geçen sefer" değerleri otomatik dolar.
    - Geçen süre ve toplam hacim üstte görünür.
    - Sayfa yenilense ya da kapansa bile devam eden antrenman kaybolmaz.
  - **İlerleme:**
    - son 12 haftanın antrenman sayıları
    - geçmiş antrenmanlar (detay, düzenle, tekrarla, sil)
    - **kişisel rekorlar** (en iyi set ve tahmini 1 tekrar maksimum)
    - yeni rekor kırınca bildirim
- **Forma girme dönemi (Kalori sayfası):**
  - Kalori sayfası normalde kapalıdır; yerinde **"Forma girmeye hazırım"** düğmesi durur.
  - Basınca süre seçilir: 1–12 hafta ya da istenen gün sayısı.
  - Dönem boyunca Kalori sayfası açıktır ve üstte "2 haftalık dönem · 6. gün / 14" ilerlemesi görünür. Dönem erken de bitirilebilir.
  - Süre bitince sayfa kapanır ve **dönem analizi** gelir:
    - puan ve kısa yorumlar
    - kayıt düzeni, ortalama kalori ve protein, hedefte geçen günler
    - kilo ve yağ oranı değişimi
    - antrenman sayısı ve hacmi, ortalama adım
    - önce/sonra form fotoğrafı
  - Geçmiş dönemlerin analizleri saklanır.
- **Adım:** günlük adımı elle gir (telefonun ya da saatinin gösterdiği sayı), hızlı ekle (+1.000 gibi) ve hedef belirle. Yaklaşık km ve kalori hesaplanır; 30 günlük grafik gösterilir. Antrenman paylaşımı açıksa arkadaşların bugünkü adımını görür.
- **Form fotoğrafları:** ön, yan ve arka pozlarda güncel form fotoğrafı yükle. Fotoğraflar tarih sırasıyla görünür, o günkü kilo otomatik eklenir. **Önce / sonra** karşılaştırması yapılabilir. Fotoğraflar tarayıcıda küçültülür ve **yalnızca sahibine görünür**: arkadaşlar ve yönetici göremez, yönetici sadece sayısını görür.
- **Telegram botu** (kurulumu aşağıda):
  - Profil → **Telegram'ı bağla** ile hesap tek dokunuşla bağlanır.
  - Bot her gece **23:59'da** (Türkiye saati) "Bugün kaç adım attın?" diye sorar. Sadece sayıyı yazmak yeterlidir (8500, 8.500…). Cevap ertesi sabah yazılsa bile **sorunun sorulduğu güne** kaydedilir: 1 Ocak 23:59'da sorulan soruya 2 Ocak sabahı cevap verilirse 1 Ocak'a yazılır.
  - **📋 Bugünkü programım (/program):** haftalık plandaki günün antrenmanını ve hareketlerini gösterir (PPL'de Bacak, Üst/Alt'ta Alt gibi). Altında kullanıcının kaydettiği programlar düğme olarak çıkar (1 program → 1 düğme, PPL ve Üst/Alt kayıtlıysa 2 düğme). Programa dokununca günleri açılır (İtiş, Çekiş, Bacak…); yapılan güne dokununca bugüne kaydedilir. "◀ Programlarım" ile geri dönülür; haftalık planda bugün bir gün varsa en üstte "⭐ Bugünün planı — kaydet" kısayolu da çıkar. Setler geçen seferki kilo ve tekrarlarla dolar; aynı gün ikinci kayıt için onay sorulur.
  - **🔥 Bugünkü kalorim (/kalori):** o gün aldığın toplam kalori, hedef ve kalan, makrolar (protein/karbonhidrat/yağ) ve öğün öğün yediklerin. ◀ ▶ düğmeleriyle önceki günlere bakılır; `/kalori dün` de olur.
  - **🍽️ Yemek ekle (/yemek):** "50 gr yulaf, 1 muz" gibi yazılır. Bot anladığını kalorisiyle gösterir; öğün düğmesine (Sabah/Öğlen/Akşam/Diğer) basınca eklenir. Kalori dönemi kapalıysa bot dönem başlatma düğmeleri gösterir.
  - **⭐ Menülerim (/menuler):** kayıtlı menüler düğme olarak gelir; menüyü ve öğünü seçince eklenir.
  - **📸 Form fotoğrafı (/foto):** bota fotoğraf gönderilir, bot pozu sorar (Ön/Yan/Arka/Diğer) ve fotoğrafı uygulamadaki Form fotoğrafları'na o günün kilosuyla kaydeder. Açıklamaya "yan" ya da "arka" yazılırsa direkt kaydeder. Fotoğraf yalnızca sahibine görünür.
  - **⚖️ Kilo (/kilo 82,4):** günün kilosunu kaydeder ve önceki ölçümle farkı söyler.
  - **👣 Adım (/adim 8500):** bugüne yazar. `/durdur` ve `/baslat` gece sorusunu kapatıp açar.
  - Komutlar Telegram'da "/" menüsünde görünür. Yeni özelliklerden sonra Yönetim'de **"Webhook'u kur"a** bir kez basmak gerekir; komut menüsü ve düğmeler böylece güncellenir.
  - Yönetici duyuruları Telegram'a da gönderebilir.
- **Tüm üyeler ve çevrimiçi sayısı:** Arkadaşlar sayfasında anlık çevrimiçi üye sayısı (son 3 dakikada uygulamayı açık tutanlar) ve tüm üyelerin listesi görünür. Listede **+** ile arkadaşlık isteği gönderilir; gelen isteği oradan kabul etmek de mümkündür.
- **Arkadaşlar:**
  - Arkadaşını **üye numarasıyla** (#003) ya da e-postasıyla ekle. İstekler kabul edilebilir, reddedilebilir ya da iptal edilebilir. Karşılıklı istek gönderilirse doğrudan arkadaş olursunuz.
  - **Arkadaş akışı:** arkadaşların son 14 günde yaptığı antrenmanlar.
  - **Haftanın liderleri:** antrenman sayısına göre haftalık sıralama.
  - **Arkadaş profili:** bugün yedikleri, son 7 günün kalorisi, kayıt serisi, son antrenmanları, programları ve kilo grafiği. Beğendiğin programı tek dokunuşla kendi programlarına kopyalayabilirsin.
  - **Gizlilik:** profilde neyin paylaşılacağı seçilir: öğünler, antrenmanlar, kilo. Varsayılan olarak öğünler ve antrenmanlar açık, kilo kapalıdır. Arkadaş olmayan üyeler hiçbir şeyi göremez.
- **Sohbet:**
  - Yalnızca arkadaşlar arasında mesajlaşma.
  - Yeni mesajlar sayfayı yenilemeden birkaç saniyede gelir.
  - Okunmamış mesaj ve arkadaşlık isteği sayıları menüde rozet olarak görünür.
  - Okundu bilgisi (✓✓) ve son görülme gösterilir.
- **Arayüz:**
  - Masaüstünde üst menü, telefonda alt menü (Panel · Antrenman · + Kalori · Arkadaşlar · Daha).
  - Üst çubuk **aşağı kaydırınca gizlenir, yukarı kaydırınca geri gelir**.
  - Açık, koyu ve sistem teması.
- **Kullanıcı hesabı:** kayıt, giriş, çıkış, şifre değiştirme ve hesabı silme. Veriler kullanıcıya özeldir; bir kullanıcı başkasının kaydını göremez, değiştiremez.
- **Kalori sayfası:** gün **Sabah**, **Öğlen**, **Akşam** ve **Diğer** (atıştırmalıklar) bölümlerine ayrılır. Her bölümün kendi **+ Ekle** düğmesi vardır. Üstteki tarih seçici ve son 14 günün şeridiyle (her günün toplam kalorisiyle birlikte) eski günlerde ne yediğini görebilir, geçmiş bir güne de kayıt ekleyebilirsin. Ekleme dört yoldan yapılır:
  - 📷 **Fotoğraf:** tabağın fotoğrafını çek veya galeriden seç. Yapay zeka (Claude) yiyecekleri tanır ve her birinin gramını tahmin eder. Sonra gram ya da porsiyonu (dilim, adet, kase…) elle düzeltebilirsin. Fotoğrafın küçük bir önizlemesi günlüğe kaydedilir.
  - ✍️ **Yazarak:** "kahvaltıda 2 dilim rkmek, 1 yumrta ve 1 bardak çay" gibi serbest metin yazabilirsin. Uygulama yazım hatalarını düzeltir (*rkmek → Ekmek*), miktarı ve birimi anlar (*2 dilim = 50 g*) ve öğünü cümleden çıkarır. Yerel arama bir yiyeceği bulamazsa, API anahtarı tanımlıysa yapay zekaya sorulur.
  - 🔍 **Ara:** yaklaşık **13.600 yiyecek** içinden arayıp seçebilirsin. Bunların ~12.900'ü Türkiye'de satılan paketli ürünler (Eti, Ülker, Torku, Pınar, Sütaş, Tat, Tukaş, Knorr, Dardanel, Filiz, Uno, Çaykur…; etiketteki gerçek değerlerle, Open Food Facts'ten). Geri kalan ~780 tanesi elle derlenen temel besinler: ev yemekleri, sokak lezzetleri (döner, kumru, kokoreç, ıslak burger…), fast food (Big Mac, Whopper, pizza…), cipsler (Lay's, Ruffles, Doritos, Pringles…), çikolata ve gofretler (Ülker Çikolatalı Gofret, Albeni, Dido, Eti Karam, Snickers…), bisküvi ve kekler (Eti Browni, Popkek, Burçak, Biskrem, Halley…), içecekler, kahveler, dondurmalar, tatlılar. Sık yediklerin kısayol olarak görünür. Listede olmayan yiyecekler için kendi **özel besinini** oluşturabilirsin.
  - 📦 **Barkod:** paketli ürünün arkasındaki çizgili barkodu telefon kamerasıyla okut (ya da fotoğrafını çek veya numarasını yaz). Kalori ve besin değerleri kendiliğinden gelir:
    - Ürün önce siteye gömülü ~12.900 Türkiye ürünü ve üyelerin okuttuğu ürünler arasında, yoksa canlı olarak [Open Food Facts](https://world.openfoodfacts.org)'te (ücretsiz, açık veri) aranır ve kaydedilir.
    - Ürünün adı biliniyor ama kalori bilgisi yoksa, listedeki en benzer ürünün değerleri kullanılır.
    - Hiç bulunamazsa uygulama sadece **"Bu hangi ürün?"** diye sorar. Listeden seçersin; değer girmen gerekmez. Barkodun firma önekinden (Ülker, Eti) o markanın ürünleri öne çıkar.
    - Bu eşleşme **herkes için** kaydedilir; o barkodu bir sonraki okutan direkt bulur. İstersen değerleri paketin etiketinden kendin de girebilirsin.
    - Yönetici, hatalı eşlenen ürünü Yönetim sayfasındaki **Barkodlu ürünler** kartından silebilir.
    - Kamera Android'de tarayıcının yerleşik okuyucusuyla, iPhone'da ve bilgisayarda ZXing kütüphanesiyle çalışır. ZXing yalnızca barkod ekranı açılınca yüklenir.
- **Telegram'dan barkod:** 🍽️ Yemek ekle'ye (ya da 🔥 Bugünkü kalorim'deki ➕ düğmesine) basınca bot "isim yaz ya da barkod tara" der.
  - Barkodun **fotoğrafını** gönderirsen sunucu barkodu fotoğraftan okur.
  - Altındaki **numarayı** yazarsan da olur.
  - Ürün kartında ½ / 1 / 2 / 3 adet seçip öğüne dokunursun.
  - Tanınmayan barkodda bot ürünün adını sorar; listeden seçince barkod herkes için kaydedilir.
- **Menülerim:** sık yediğin yemekleri malzemeleri ve miktarlarıyla bir kez kaydet (ör. "Yulaflı kahvaltı" → 50 gr yulaf, 200 ml süt, 1 adet muz). Kalori sayfasında bir bölüme eklerken **⭐ Menülerim** sekmesinden tek dokunuşla eklersin.
  - Porsiyonu değiştirebilirsin (ör. 1,5 porsiyon).
  - 🧩 düğmesiyle menüyü malzemelerine ayırıp o günkü miktarları tek tek düzeltebilirsin.
  - Ekleme listesini **⭐ Menü olarak kaydet** ile doğrudan menüye çevirebilirsin.
  - Menünün adını yazarak da ekleyebilirsin ("1 porsiyon yulaflı kahvaltı").
- Kayıtları düzenleyebilir, silebilir, başka bir bölüme veya güne taşıyabilirsin.
- **Verilerimi sıfırla (sıfırdan başla):** Profil sayfasından, şifre ve "SIFIRLA" onayıyla tüm kayıtları (yemek, kilo/ölçüm, antrenman, program, haftalık plan, adım, form fotoğrafı, menü, dönem) siler ve hedefleri varsayılana döndürür. Hesap, üye numarası, arkadaşlar ve mesajlar korunur.
- **Üye numarası:** her üye kayıt sırasına göre kalıcı bir numara alır (#001, #002…). Silinen üyenin numarası başkasına verilmez. Numara profilde ve sağ üstte görünür.
- **Yönetim paneli (yalnızca yönetici):** varsayılan olarak **#001** numaralı üye yöneticidir. Yönetici tüm üyelerin listesini ve her üyenin verilerini **salt okunur** olarak görür:
  - telefon numarası (kayıtta istenir, SMS gönderilmez)
  - hangi cihaz ve tarayıcılardan girdiği, giriş geçmişi ve açık oturumları
  - sitede geçirdiği süre (bugün, 7 gün, 30 gün, toplam ve son 14 günün dakikaları) ve son görülme zamanı
  - profil, hedefler, gün gün yedikleri ve fotoğrafları, vücut ölçümleri, menüleri ve 30 günlük özeti
  - antrenmanları ve programları, arkadaşları, paylaşım ayarları ve mesaj **sayıları** (mesaj içerikleri yönetim panelinde gösterilmez)
  - **Herkese duyuru:** Yönetim sayfasının en üstünden yazılır. Üyeler Panel'in en üstünde görür ve kapatana kadar kalır. İstenirse Telegram'a da gönderilir.
  - **Yönetici işlemleri (üye detayının en üstünde):**
    - Mesaj gönderme, arkadaşlık isteği gönderme ve "Tüm üyeler" listesinde görünme açılıp kapatılır. Mesajı kapatılan üye gelenleri okuyabilir ama yazamaz; uygulamada bunu belirten bir uyarı görür.
    - **Kişisel mesaj:** üyenin Panel'inin en üstünde "Yöneticiden mesaj" olarak görünür, istenirse Telegram'a da gider. Okunup okunmadığı görülür.
    - **Şifreyi sıfırla:** geçici bir şifre üretir ve tüm oturumları kapatır. Şifresini unutan üyeye bu şifre iletilir.
    - **Tüm cihazlardan çıkar**, **Telegram bağlantısını kaldır** ve yalnızca yöneticinin gördüğü **yönetici notu**.
    - Bu işlemler yönetici hesaplarına uygulanamaz.
  - **Ban:** üye detayında "Banla" (isteğe bağlı sebep) ve "Banı kaldır" düğmeleri var. Banlanan üye tüm cihazlardan çıkarılır, giriş yapamaz (sebep gösterilir), diğer üyelerin listelerinde görünmez ve botu kullanamaz. Verileri silinmez.
  
  Süre, sayfa açık ve ekranda görünürken dakikada bir sayılır. Şifreler hiçbir zaman gösterilmez. Kayıt formunda kullanıcıya bu durum açıkça yazılır. Yöneticiyi e-postayla belirlemek için `ADMIN_EMAILS=ornek@mail.com` ayarlanabilir; virgülle birden fazla adres yazılabilir. Fotoğrafla eklenen öğünlerin fotoğrafı bölümde görünür.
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

## Telegram botunu kurmak

1. Telegram'da **@BotFather**'a yaz → `/newbot` → bota bir ad ver (ör. FitTakip) → kullanıcı adı ver (sonu `bot` ile bitmeli, ör. `FitTakipArdaBot`). BotFather'ın verdiği **token**'ı kopyala.
2. Vercel → projen → **Settings → Environment Variables**:
   - `TELEGRAM_BOT_TOKEN` = token
   - `CRON_SECRET` = uzun, rastgele bir metin (ör. 40 karakterlik harf-rakam karışımı). Vercel gece görevini bu anahtarla çağırır.
3. **Deployments** → son yayının yanındaki ⋯ → **Redeploy**.
4. Siteye yönetici olarak gir → **Yönetim → Telegram botu → "Webhook'u kur"**.
5. **Profil → "Telegram'ı bağla"** → açılan bağlantıyla botu aç → **BAŞLAT**. Denemek için Yönetim'deki "Bana şimdi sor" düğmesine bas.

Gece sorusu `vercel.json` içindeki zamanlanmış görevle (her gün 20:59 UTC = 23:59 Türkiye) gönderilir. Vercel'in ücretsiz planında görev tam o dakikada değil, o saat içinde (23:00–23:59 arası) çalışabilir. Cevap her durumda o günün tarihine yazılır.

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
| `TELEGRAM_BOT_TOKEN` | — | Telegram botu (@BotFather). Boşsa bot kapalıdır |
| `CRON_SECRET` | — | Gece adım sorusu görevini koruyan anahtar (Vercel Cron) |
| `APP_TIMEZONE` | Europe/Istanbul | Gece sorusunun ve "bugün"ün saat dilimi |
| `ADMIN_EMAILS` | — | Yönetici e-posta(ları), virgülle ayrılır. Boşsa #001 numaralı üye yöneticidir |
| `LOGIN_REQUIRED` | `true` | `false` yapılırsa giriş sayfası kapanır, herkes tek bir ortak kullanıcıyla çalışır |
| `PORT` | `3000` | Sunucu portu (yalnızca yerel) |
| `DB_FILE` | `data/kalori.db` | Bulut veritabanı tanımlı değilken kullanılan yerel SQLite dosyası |
| `AI_MODEL` | `claude-opus-5-5` | Kullanılacak Claude modeli |
| `OFF_USER_AGENT` | `CalorieTracker/1.0 (hobby project)` | Open Food Facts'e gönderilen uygulama adı (isteğe bağlı) |
| `OFF_DISABLED` | — | `1` yapılırsa barkod sorgusu Open Food Facts'e gitmez (yalnızca sitenin kendi ürün listesi) |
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
  create-app.js        → Express API (kimlik doğrulama, kayıtlar, ölçümler, analiz, fotoğraf, yönetim)
  fitness-social.js    → antrenman programları/kayıtları/rekorlar, haftalık plan, arkadaşlar, gizlilik ve sohbet API'si
  tracking.js          → adım takibi ve form fotoğrafları
  periods.js           → forma girme dönemi ve dönem analizi
  community.js         → tüm üyeler, çevrimiçi sayısı, herkese duyuru, ban
  telegram.js          → Telegram Bot API istemcisi
  telegram-bot.js      → bot: hesap bağlama, gece adım sorusu, bugünkü program, webhook ve zamanlanmış görev
  exercises-data.js    → hareket kütüphanesi (Türkçe adlar, eş anlamlılar, ipuçları) ve hazır programlar
  exercise-images.js   → hangi harekete hangi görsel karelerinin ait olduğu
  auth.js              → scrypt şifre özeti, oturum çerezi, deneme sınırı
  db.js                → veritabanı katmanı (yerelde SQLite, Vercel'de Supabase/PostgreSQL veya Turso) ve şema
  foods-data.js        → Türk mutfağı ağırlıklı besin veritabanı (100 g değerleri + porsiyonlar)
  foods-more.js        → atıştırmalıklar, markalı ürünler, fast food, sokak lezzetleri, tatlılar
  foods-extra.js       → temel besinler 3. parti (tahıl, peynir, et, balık, sebze, baklagil, çorba, tatlı, sos, içecek)
  products.js          → barkodlu ürünler: gömülü Türkiye listesi + kelime dizini, Open Food Facts sorgusu, ortak ürün listesi, "bu hangi ürün" eşleme
  barcode-decode.js    → Telegram'a gönderilen fotoğraftaki barkodu sunucuda okuma (ZXing + jpeg-js)
  data/tr-products.js  → Open Food Facts'ten süzülmüş ~12.900 Türkiye ürünü (ODbL, bkz. src/data/README.md)
scripts/               → Türkiye ürün listesini yeniden üreten betikler
  fuzzy.js             → yazım hatasına dayanıklı arama (Türkçe Q klavye komşulukları, ek soyma)
  parser.js            → "2 dilim ekmek" gibi serbest metni ayrıştırma
  nutrition.js         → BMR/TDEE/VKİ/US Navy/hedef hesapları
  analytics.js         → trendler, enerji dengesi, öneriler
  ai.js                → Claude ile fotoğraf ve metin analizi (yapılandırılmış JSON çıktısı)
public/                → arayüz (bağımlılıksız JavaScript modülleri)
  img/hareket/         → hareket görselleri (RepDB)
  vendor/              → Chart.js, ZXing (barkod okuyucu), Inter yazı tipi
test/                  → node:test testleri
```

## Notlar

- **Hareket görselleri:** [RepDB](https://repdb.co) ücretsiz sürümünden alındı ("Exercise data by RepDB (repdb.co)"). Uygulama içinde kullanımı atıfla serbesttir. Görseller ayrı bir veri seti olarak yeniden dağıtılamaz. Lisans metni: `public/img/hareket/LICENSE-RepDB.md`. Atıf bağlantısı uygulamada hareket listesinde ve hareket ayrıntısında görünür.
- **Simgeler:** [Lucide](https://lucide.dev) (ISC lisansı, `public/vendor/LICENSE-lucide.txt`).
- **Barkodlu ürün verileri:** © [Open Food Facts](https://world.openfoodfacts.org) katkıcıları, Open Database License (ODbL). Siteye gömülü Türkiye ürün listesi (`src/data/tr-products.js`) bu veriden süzülmüştür ve aynı lisansla paylaşılır. Barkod sorgusunda listede olmayan ürün canlı olarak alınır.
- **Barkod okuyucu:** [ZXing (zxing-js)](https://github.com/zxing-js/library) (Apache-2.0, `public/vendor/LICENSE-zxing.txt`). Sunucuda JPEG çözmek için [jpeg-js](https://github.com/jpeg-js/jpeg-js) (BSD-3-Clause).
- **Yazı tipi:** Inter (SIL Open Font License, `public/vendor/fonts/LICENSE-Inter.txt`).

- Besin değerleri yaygın kaynaklardan derlenmiş **yaklaşık** ortalamalardır. Listedeki markalı ürünlerin (Ülker, Eti…) değerleri tipik paket etiketlerine göre yaklaşıktır. Üreticiler tarifleri değiştirebilir. Paketli üründe en doğru sonuç için barkodu okut.
- Fotoğraftan gram tahmini yaklaşık bir değerdir. Kaydetmeden önce miktarları kontrol et.
- Bu uygulama tıbbi tavsiye yerine geçmez.
