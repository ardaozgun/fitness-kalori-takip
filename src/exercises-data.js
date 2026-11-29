/**
 * Egzersiz kütüphanesi ve hazır antrenman programları.
 * Kullanıcı listede olmayan bir hareketi de serbestçe yazabilir; liste arama ve öneri içindir.
 */

const E = (name, muscle, equipment, aliases = [], type = 'strength', img = null, tip = '') => ({ name, muscle, equipment, aliases, type, img, tip });
const C = (name, aliases, img, tip, equipment = 'Makine') => E(name, 'Kardiyo', equipment, aliases, 'cardio', img, tip);

export const MUSCLE_GROUPS = ['Göğüs', 'Sırt', 'Omuz', 'Biceps', 'Triceps', 'Ön kol', 'Bacak', 'Kalça', 'Karın', 'Tüm vücut', 'Kardiyo'];

export const EXERCISES = [
  // Göğüs
  E('Bench Press', 'Göğüs', 'Halter', ['göğüs press', 'düz bench', 'barbell bench press'], 'strength', 'bench-press', 'Kürek kemiklerini sıkıştır, barı göğüs çizgine kontrollü indir.'),
  E('Eğimli Bench Press', 'Göğüs', 'Halter', ['incline bench press', 'incline press'], 'strength', 'incline-bench-press', 'Sehpa 30-45°; bar üst göğse iner.'),
  E('Dambıl Bench Press', 'Göğüs', 'Dambıl', ['dumbbell bench press', 'dumbell press'], 'strength', 'db-bench-press', 'Dambılları göğüs hizasına kadar indir, yukarıda hafifçe yaklaştır.'),
  E('Eğimli Dambıl Press', 'Göğüs', 'Dambıl', ['incline dumbbell press', 'incline dambıl'], 'strength', 'incline-db-press', 'Dirsekler gövdeyle yaklaşık 45° açı yapsın.'),
  E('Dambıl Fly', 'Göğüs', 'Dambıl', ['dumbbell fly', 'açış', 'flye'], 'strength', 'db-fly', 'Dirsekler hafif bükük kalsın; göğüste gerilmeyi hisset.'),
  E('Kablo Crossover', 'Göğüs', 'Kablo', ['cable crossover', 'cable fly'], 'strength', 'cable-fly', 'Kolları sarılır gibi önde birleştir, yavaşça geri aç.'),
  E('Pec Deck', 'Göğüs', 'Makine', ['butterfly', 'kelebek'], 'strength', 'pec-deck', 'Omuzlar geride; kolları göğsü sıkarak kapat.'),
  E('Göğüs Press Makinesi', 'Göğüs', 'Makine', ['chest press', 'makine press'], 'strength', 'chest-press-machine', 'Tutamaçlar göğüs ortası hizasında olsun.'),
  E('Şınav', 'Göğüs', 'Vücut ağırlığı', ['push up', 'push-up', 'sinav'], 'strength', 'push-up', 'Vücut düz bir tahta gibi; göğüs yere yaklaşana kadar in.'),
  E('Dizüstü Şınav', 'Göğüs', 'Vücut ağırlığı', ['knee push up', 'kolay şınav'], 'strength', 'knee-push-ups', 'Dizler yerde, kalçadan başa düz çizgi.'),
  E('Eğimli Şınav', 'Göğüs', 'Vücut ağırlığı', ['incline push up', 'sehpada şınav'], 'strength', 'incline-push-ups', 'Eller sehpada; yeni başlayanlar için kolay sürüm.'),
  E('Elmas Şınav', 'Triceps', 'Vücut ağırlığı', ['diamond push up', 'dar şınav'], 'strength', 'diamond-push-ups', 'Eller göğüs altında elmas şeklinde birleşir.'),
  E('Dips', 'Göğüs', 'Vücut ağırlığı', ['paralel bar', 'dip'], 'strength', 'dips', 'Hafif öne eğil; omuz dirsek hizasına inene kadar alçal.'),
  // Sırt
  E('Deadlift', 'Sırt', 'Halter', ['ölü kaldırış', 'deadlif'], 'strength', 'deadlift', 'Bar bacaklara yakın, sırt düz; kalça ve dizlerle birlikte kalk.'),
  E('Sumo Deadlift', 'Sırt', 'Halter', ['sumo'], 'strength', 'sumo-deadlift', 'Geniş duruş, ayak uçları dışa; göğüs yukarıda.'),
  E('Barfiks', 'Sırt', 'Vücut ağırlığı', ['pull up', 'pull-up', 'barfix'], 'strength', 'pull-up', 'Çene bar üstüne çıkana kadar çek, kontrollü in.'),
  E('Chin Up', 'Sırt', 'Vücut ağırlığı', ['ters tutuş barfiks', 'chin-up'], 'strength', 'chin-ups', 'Avuçlar sana dönük; biceps daha çok çalışır.'),
  E('Destekli Barfiks', 'Sırt', 'Makine', ['assisted pull up', 'yardımlı barfiks'], 'strength', 'assisted-pull-ups', 'Barfikse geçiş için; destek ağırlığını zamanla azalt.'),
  E('Lat Pulldown', 'Sırt', 'Kablo', ['lat çekiş', 'önden çekiş', 'pulldown'], 'strength', 'lat-pulldown', 'Barı üst göğse çek, gövdeyi sallama.'),
  E('Barbell Row', 'Sırt', 'Halter', ['halter row', 'bent over row', 'eğilerek çekiş'], 'strength', 'barbell-row', 'Gövde öne eğik, sırt düz; barı karnına çek.'),
  E('Dambıl Row', 'Sırt', 'Dambıl', ['dumbbell row', 'tek kol row', 'one arm row'], 'strength', 'single-arm-db-row', 'Dirseği kalçana doğru çek, gövdeyi döndürme.'),
  E('Oturarak Kablo Row', 'Sırt', 'Kablo', ['seated cable row', 'cable row', 'kürek çekme'], 'strength', 'seated-cable-row', 'Göğüs dik; kürek kemiklerini sonunda sık.'),
  E('T-Bar Row', 'Sırt', 'Halter', ['tbar row'], 'strength', 't-bar-row', 'Göğüs yukarıda, barı göğsün altına çek.'),
  E('Ters Row', 'Sırt', 'Vücut ağırlığı', ['inverted row', 'australian pull up'], 'strength', 'inverted-row', 'Vücut düz; göğsü bara doğru çek.'),
  E('Face Pull', 'Omuz', 'Kablo', ['facepull', 'yüze çekiş'], 'strength', 'face-pull', 'İpi yüzüne doğru çek, elleri kulak hizasında aç.'),
  E('Hiperekstansiyon', 'Sırt', 'Makine', ['back extension', 'hyperextension', 'bel kaldırma'], 'strength', 'back-extension', 'Kalçadan menteşe yap, belini aşırı bükme.'),
  E('Superman', 'Sırt', 'Vücut ağırlığı', ['süpermen'], 'strength', 'superman', 'Yüzüstü; kol ve bacakları aynı anda kaldır, 1-2 sn tut.'),
  // Omuz
  E('Overhead Press', 'Omuz', 'Halter', ['ohp', 'military press', 'askeri press', 'omuz press'], 'strength', 'seated-barbell-overhead-press', 'Karın sıkı; barı başın üstüne düz bir çizgide it.'),
  E('Dambıl Omuz Press', 'Omuz', 'Dambıl', ['dumbbell shoulder press'], 'strength', 'dumbbell-shoulder-press', 'Dambıllar kulak hizasından yukarı itilir.'),
  E('Arnold Press', 'Omuz', 'Dambıl', ['arnold'], 'strength', 'arnold-press', 'Avuçlar sana dönükken başla, iterken dışa çevir.'),
  E('Makine Omuz Press', 'Omuz', 'Makine', ['machine shoulder press'], 'strength', 'machine-shoulder-press', 'Sırtını pede yasla, kolları tam kilitleme.'),
  E('Yana Açış', 'Omuz', 'Dambıl', ['lateral raise', 'yan açış', 'yana kaldırış'], 'strength', 'lateral-raise', 'Omuz hizasına kadar kaldır; ağırlığı sallama.'),
  E('Kablo Yana Açış', 'Omuz', 'Kablo', ['cable lateral raise'], 'strength', 'cable-lateral-raise', 'Tek kol; kablo hareket boyunca gergin kalır.'),
  E('Öne Kaldırış', 'Omuz', 'Dambıl', ['front raise'], 'strength', 'dumbbell-front-raise', 'Göz hizasına kadar kaldır, yavaş indir.'),
  E('Ters Fly', 'Omuz', 'Dambıl', ['reverse fly', 'arka omuz', 'rear delt fly'], 'strength', 'dumbbell-reverse-fly', 'Öne eğil, kolları yana aç; arka omzu hisset.'),
  E('Upright Row', 'Omuz', 'Halter', ['dik çekiş', 'çeneye çekiş'], 'strength', 'upright-row', 'Barı göğüs hizasına kadar çek, dirsekler önde.'),
  E('Shrug', 'Omuz', 'Dambıl', ['omuz silkme', 'trapez'], 'strength', 'db-shrug', 'Omuzları kulağa doğru kaldır, tepede 1 sn tut.'),
  // Kol
  E('Barbell Curl', 'Biceps', 'Halter', ['biceps curl', 'halter curl', 'pazu'], 'strength', 'barbell-curl', 'Dirsekler gövdeye yapışık; sallanmadan bük.'),
  E('Dambıl Curl', 'Biceps', 'Dambıl', ['dumbbell curl', 'alternatif curl'], 'strength', 'bicep-curl', 'Yukarıda bileği hafif dışa çevir, yavaş indir.'),
  E('Hammer Curl', 'Biceps', 'Dambıl', ['çekiç curl'], 'strength', 'hammer-curl', 'Avuçlar birbirine dönük, çekiç tutar gibi.'),
  E('Preacher Curl', 'Biceps', 'Halter', ['scott curl', 'skot curl'], 'strength', 'preacher-curl', 'Kollar pedde sabit; altta kolu tam açma.'),
  E('Konsantrasyon Curl', 'Biceps', 'Dambıl', ['concentration curl'], 'strength', 'concentration-curl', 'Dirsek uyluğun iç tarafına dayalı.'),
  E('Kablo Curl', 'Biceps', 'Kablo', ['cable curl'], 'strength', 'cable-curl', 'Kablo hareket boyunca kası gergin tutar.'),
  E('Triceps Pushdown', 'Triceps', 'Kablo', ['pushdown', 'triceps itiş', 'rope pushdown'], 'strength', 'tricep-pushdown', 'Dirsekler sabit; kolu aşağıda tamamen aç.'),
  E('Skull Crusher', 'Triceps', 'Halter', ['french press', 'lying triceps extension'], 'strength', 'skull-crusher', 'Barı alnına doğru indir, sadece dirsekten bük.'),
  E('Baş Üstü Triceps Extension', 'Triceps', 'Dambıl', ['overhead triceps extension', 'overhead extension'], 'strength', 'dumbbell-tricep-extension', 'Dirsekler tavana bakar, dambılı başın arkasına indir.'),
  E('Bench Dips', 'Triceps', 'Vücut ağırlığı', ['sehpa dips', 'bank dips'], 'strength', 'bench-dips', 'Eller sehpada; kalçayı sehpaya yakın indir.'),
  E('Dar Tutuş Bench Press', 'Triceps', 'Halter', ['close grip bench press'], 'strength', 'close-grip-bench-press', 'Eller omuz genişliğinde, dirsekler gövdeye yakın.'),
  E('Bilek Curl', 'Ön kol', 'Halter', ['wrist curl', 'ön kol'], 'strength', 'wrist-curl', 'Ön kollar dizde, sadece bilekten bük.'),
  // Bacak
  E('Squat', 'Bacak', 'Halter', ['çömelme', 'back squat', 'skuat'], 'strength', 'squat', 'Göğüs dik, dizler ayak uçları yönünde; kalça diz hizasına insin.'),
  E('Front Squat', 'Bacak', 'Halter', ['önden squat'], 'strength', 'front-squat', 'Bar ön omuzda, dirsekler yukarıda.'),
  E('Goblet Squat', 'Bacak', 'Dambıl', ['dambıl squat'], 'strength', 'goblet-squat', 'Ağırlığı göğsünde tut, dirsekler dizlerin içinden geçsin.'),
  E('Vücut Ağırlığıyla Squat', 'Bacak', 'Vücut ağırlığı', ['air squat', 'bodyweight squat'], 'strength', 'bodyweight-squat', 'Topuklar yerde; kollar dengeyi sağlar.'),
  E('Sumo Squat', 'Bacak', 'Dambıl', ['plie squat'], 'strength', 'sumo-squat', 'Geniş duruş; iç bacak ve kalça çalışır.'),
  E('Hack Squat', 'Bacak', 'Makine', ['hack squat makinesi'], 'strength', 'hack-squat', 'Sırt pede yaslı; derin ve kontrollü in.'),
  E('Leg Press', 'Bacak', 'Makine', ['bacak press'], 'strength', 'leg-press', 'Dizleri tam kilitleme, belini pedden kaldırma.'),
  E('Romanian Deadlift', 'Bacak', 'Halter', ['rdl', 'rumen deadlift'], 'strength', 'romanian-deadlift', 'Kalçayı geriye it, bar bacaklara yakın; arka bacağı hisset.'),
  E('Stiff Leg Deadlift', 'Bacak', 'Halter', ['düz bacak deadlift'], 'strength', 'stiff-leg-deadlift', 'Dizler neredeyse düz; esneyebildiğin kadar in.'),
  E('Lunge', 'Bacak', 'Dambıl', ['hamle', 'öne hamle'], 'strength', 'db-lunge', 'Öndeki diz ayak bileği üstünde, arka diz yere yaklaşsın.'),
  E('Yürüyerek Lunge', 'Bacak', 'Dambıl', ['walking lunge', 'yürüyerek hamle'], 'strength', 'walking-lunge', 'Her adımda öne hamle yaparak ilerle.'),
  E('Geri Lunge', 'Bacak', 'Vücut ağırlığı', ['reverse lunge', 'geri hamle'], 'strength', 'reverse-lunge', 'Geriye adım at; dizlere daha az yük bindirir.'),
  E('Bulgarian Split Squat', 'Bacak', 'Dambıl', ['bulgar squat', 'split squat'], 'strength', 'bulgarian-split-squat', 'Arka ayak sehpada; gövde hafif öne eğik.'),
  E('Step Up', 'Bacak', 'Dambıl', ['basamak çıkma', 'step-up'], 'strength', 'step-ups', 'Öndeki bacakla it, arka bacağa yüklenme.'),
  E('Leg Extension', 'Bacak', 'Makine', ['bacak açma', 'quadriceps'], 'strength', 'leg-extension', 'Yukarıda 1 sn sık, yavaşça indir.'),
  E('Leg Curl', 'Bacak', 'Makine', ['bacak bükme', 'hamstring curl', 'lying leg curl'], 'strength', 'leg-curl', 'Kalçayı pedden kaldırma; tam bük.'),
  E('Oturarak Leg Curl', 'Bacak', 'Makine', ['seated leg curl'], 'strength', 'seated-leg-curl', 'Uyluk pedi sabit; topuğu altına doğru çek.'),
  E('Duvarda Oturma', 'Bacak', 'Vücut ağırlığı', ['wall sit', 'duvar squat'], 'strength', 'wall-sit', 'Dizler 90°, sırt duvarda; süre tut.'),
  E('Hip Thrust', 'Kalça', 'Halter', ['kalça itişi'], 'strength', 'hip-thrust', 'Sırt sehpada; tepede kalçayı sık, çeneyi göğse yakın tut.'),
  E('Glute Bridge', 'Kalça', 'Vücut ağırlığı', ['köprü', 'kalça köprüsü'], 'strength', 'glute-bridge', 'Topuklardan it, kalçayı sıkarak kaldır.'),
  E('Kalf Raise', 'Bacak', 'Makine', ['calf raise', 'baldır', 'parmak ucu kalkış'], 'strength', 'standing-calf-raise', 'Parmak uçlarında tam yüksel, altta esnet.'),
  E('Oturarak Kalf Raise', 'Bacak', 'Makine', ['seated calf raise'], 'strength', 'seated-calf-raise', 'Yavaş tempo; tepede 1 sn bekle.'),
  E('Abductor Makinesi', 'Kalça', 'Makine', ['hip abduction', 'abduction', 'dış bacak'], 'strength', 'hip-abduction', 'Sırt pede yaslı; bacakları kontrollü aç.'),
  E('Good Morning', 'Bacak', 'Halter', ['günaydın'], 'strength', 'good-morning', 'Bar sırtta; kalçadan öne eğil, sırt düz.'),
  // Karın / core
  E('Plank', 'Karın', 'Vücut ağırlığı', ['plang', 'köprü duruşu'], 'strength', 'plank', 'Kalça düşmesin, kalkmasın; karnı sıkı tut.'),
  E('Yan Plank', 'Karın', 'Vücut ağırlığı', ['side plank'], 'strength', 'side-plank', 'Vücut yan yatarken düz çizgi; kalçayı yukarıda tut.'),
  E('Mekik', 'Karın', 'Vücut ağırlığı', ['crunch', 'karın kası'], 'strength', 'crunches', 'Omuzları yerden kaldır, belini yerde tut.'),
  E('Sit Up', 'Karın', 'Vücut ağırlığı', ['sit-up', 'tam mekik'], 'strength', 'sit-ups', 'Gövdeyi dizlere kadar kaldır, yavaş in.'),
  E('Bisiklet Mekik', 'Karın', 'Vücut ağırlığı', ['bicycle crunch'], 'strength', 'bicycle-crunch', 'Dirsek karşı dize; pedal çevirir gibi.'),
  E('Ters Mekik', 'Karın', 'Vücut ağırlığı', ['reverse crunch'], 'strength', 'reverse-crunches', 'Dizleri göğse çek, kalçayı yerden hafif kaldır.'),
  E('Kablo Crunch', 'Karın', 'Kablo', ['cable crunch', 'dua mekiği'], 'strength', 'cable-crunch', 'Diz çök, ipi başın yanında tut; karından bük.'),
  E('Bacak Kaldırma', 'Karın', 'Vücut ağırlığı', ['leg raise', 'yerde bacak kaldırma'], 'strength', 'lying-leg-raise', 'Bel yere yapışık; bacakları yavaş indir.'),
  E('Asılı Bacak Kaldırma', 'Karın', 'Vücut ağırlığı', ['hanging leg raise'], 'strength', 'hanging-leg-raise', 'Barda asılıyken sallanmadan bacakları kaldır.'),
  E('Russian Twist', 'Karın', 'Vücut ağırlığı', ['rus twist'], 'strength', 'russian-twist', 'Gövde geriye eğik; omuzlardan sağa sola dön.'),
  E('Ab Wheel', 'Karın', 'Ekipman', ['karın tekerleği'], 'strength', 'ab-wheel-rollout', 'Karnı sıkı tutarak öne yuvarlan, belini çökertme.'),
  E('Dead Bug', 'Karın', 'Vücut ağırlığı', ['ölü böcek'], 'strength', 'dead-bug', 'Sırtüstü; karşı kol ve bacağı yavaşça uzat.'),
  E('Bird Dog', 'Karın', 'Vücut ağırlığı', ['kuş köpek'], 'strength', 'bird-dog', 'Emekleme pozisyonu; karşı kol ve bacağı uzat.'),
  E('Mountain Climber', 'Karın', 'Vücut ağırlığı', ['dağ tırmanışı'], 'strength', 'mountain-climbers', 'Şınav pozisyonunda dizleri hızla göğse çek.'),
  // Tüm vücut
  E('Burpee', 'Tüm vücut', 'Vücut ağırlığı', ['börpi'], 'strength', 'burpees', 'Çömel, ayakları geri at, şınav, zıpla.'),
  E('Kettlebell Swing', 'Tüm vücut', 'Kettlebell', ['kettlebell salınım'], 'strength', 'kettlebell-swing', 'Güç kalçadan gelir; kolla kaldırma.'),
  E('Thruster', 'Tüm vücut', 'Halter', ['squat press'], 'strength', 'thruster', 'Squat yap, kalkarken barı başın üstüne it.'),
  E('Çiftçi Yürüyüşü', 'Tüm vücut', 'Dambıl', ['farmers walk', 'farmer walk'], 'strength', 'dumbbell-farmers-walk', 'Ağır dambıllarla dik ve kısa adımlarla yürü.'),
  E('Box Jump', 'Tüm vücut', 'Ekipman', ['kutu atlama'], 'strength', 'box-jump', 'Yumuşak iniş yap; kutudan inerken adım at.'),
  E('Zıplamalı Squat', 'Bacak', 'Vücut ağırlığı', ['jump squat'], 'strength', 'jump-squat', 'Squattan patlayıcı zıpla, yumuşak in.'),
  E('Jumping Jack', 'Tüm vücut', 'Vücut ağırlığı', ['zıplama', 'jumping jacks'], 'cardio', 'jumping-jacks', 'Kolları ve bacakları aynı anda açıp kapat.'),
  // Kardiyo
  C('Koşu', ['running', 'jogging', 'kosu'], 'running', 'Konuşabileceğin tempoda başla, mesafeyi yavaş artır.', 'Yok'),
  C('Koşu Bandı', ['treadmill', 'koşu bandı koşu'], 'treadmill-running', 'Tutunmadan koş; %1 eğim dışarıdaki koşuya yakındır.'),
  C('Eğimli Yürüyüş', ['incline walk', 'koşu bandı yürüyüş', '12-3-30'], 'incline-treadmill-walk', 'Yüksek eğim, orta hız; yağ yakımı için ideal.'),
  C('Tempolu Yürüyüş', ['yürüyüş', 'walking'], 'walking', 'Hızlı adımlarla, kollar sallanarak yürü.', 'Yok'),
  C('Bisiklet', ['kondisyon bisikleti', 'cycling', 'spinning'], 'stationary-bike', 'Sele kalça hizasında; diz altta hafif bükük.'),
  C('Eliptik', ['elliptical', 'eliptik bisiklet'], 'elliptical-trainer', 'Dizlere dostu; dik dur, tutamaçları it-çek.'),
  C('Kürek Makinesi', ['rowing machine', 'rower'], 'rowing-machine', 'Önce bacaklarla it, sonra kollarla çek.'),
  C('İp Atlama', ['jump rope', 'ip atlamak'], 'jump-rope', 'Bileklerden çevir, alçak ve hafif zıpla.', 'Ekipman'),
  C('Merdiven Makinesi', ['stair climber', 'stepper'], 'stair-climber', 'Tutamaçlara yüklenmeden dik çık.'),
  C('Battle Rope', ['savaş ipi', 'battle ropes'], 'battle-ropes', 'Dizler bükük; ipleri hızlı dalgalandır.', 'Ekipman'),
  C('Air Bike', ['assault bike', 'fan bike'], 'air-bike', 'Kol ve bacakla birlikte; kısa ve sert aralıklar.'),
  C('Yüzme', ['swimming'], null, 'Isınarak başla; nefes ritmini koru.', 'Yok'),
  C('HIIT', ['interval', 'tabata', 'aralıklı antrenman'], null, 'Kısa yüksek tempo + dinlenme aralıkları (ör. 30 sn / 60 sn).', 'Yok'),
];

// x(ad, ana set, tekrar, _eski dinlenme alanı, not); ısınma setleri aşağıda ağır temel hareketlere eklenir
const x = (name, sets, reps, _rest, note = '') => ({ name, warmup_sets: 0, sets, reps, weight_kg: null, note });
const HEAVY = new Set(['Squat', 'Bench Press', 'Deadlift', 'Overhead Press', 'Romanian Deadlift', 'Barbell Row', 'Front Squat', 'Leg Press']);

export const TEMPLATES = [
  {
    key: 'full-body-3',
    name: 'Tam Vücut – Başlangıç (haftada 3 gün)',
    description: 'Yeni başlayanlar için: haftada 3 gün, A ve B günlerini sırayla yap (ör. Pzt A, Çar B, Cum A).',
    days: [
      { name: 'Gün A', exercises: [x('Squat', 3, '8-10', 120), x('Bench Press', 3, '8-10', 120), x('Barbell Row', 3, '8-10', 90), x('Yana Açış', 2, '12-15', 60), x('Plank', 3, '30 sn', 45)] },
      { name: 'Gün B', exercises: [x('Deadlift', 3, '5', 150), x('Overhead Press', 3, '8-10', 90), x('Lat Pulldown', 3, '10-12', 90), x('Lunge', 2, '10 (her bacak)', 60), x('Mekik', 3, '15', 45)] },
    ],
  },
  {
    key: 'ppl',
    name: 'İtiş / Çekiş / Bacak (PPL)',
    description: 'Orta seviye: 3 günü sırayla yap, isteyen haftada 2 tur (6 gün) döner.',
    days: [
      { name: 'İtiş – Göğüs, Omuz, Triceps', exercises: [x('Bench Press', 4, '6-8', 150), x('Eğimli Dambıl Press', 3, '8-10', 90), x('Overhead Press', 3, '8-10', 90), x('Yana Açış', 3, '12-15', 60), x('Triceps Pushdown', 3, '10-12', 60)] },
      { name: 'Çekiş – Sırt, Biceps', exercises: [x('Deadlift', 3, '5', 180), x('Barfiks', 3, 'Maks', 120), x('Barbell Row', 3, '8-10', 90), x('Face Pull', 3, '12-15', 60), x('Dambıl Curl', 3, '10-12', 60)] },
      { name: 'Bacak', exercises: [x('Squat', 4, '6-8', 150), x('Romanian Deadlift', 3, '8-10', 120), x('Leg Press', 3, '10-12', 90), x('Leg Curl', 3, '10-12', 60), x('Kalf Raise', 4, '12-15', 45)] },
    ],
  },
  {
    key: 'upper-lower',
    name: 'Üst / Alt Vücut (haftada 4 gün)',
    description: 'Üst-Alt-dinlenme-Üst-Alt düzeni; her kas grubu haftada 2 kez çalışır.',
    days: [
      { name: 'Üst Vücut', exercises: [x('Bench Press', 4, '6-8', 150), x('Barbell Row', 4, '6-8', 120), x('Dambıl Omuz Press', 3, '8-10', 90), x('Lat Pulldown', 3, '10-12', 90), x('Barbell Curl', 2, '10-12', 60), x('Skull Crusher', 2, '10-12', 60)] },
      { name: 'Alt Vücut', exercises: [x('Squat', 4, '6-8', 150), x('Romanian Deadlift', 3, '8-10', 120), x('Bulgarian Split Squat', 3, '10 (her bacak)', 90), x('Leg Curl', 3, '10-12', 60), x('Kalf Raise', 3, '12-15', 45), x('Plank', 3, '45 sn', 45)] },
    ],
  },
  {
    key: 'home',
    name: 'Evde Ağırlıksız (haftada 3 gün)',
    description: 'Ekipman gerektirmez; devre şeklinde yapılabilir.',
    days: [
      { name: 'Tam Vücut', exercises: [x('Şınav', 3, 'Maks', 60), x('Vücut Ağırlığıyla Squat', 3, '15-20', 60), x('Lunge', 3, '12 (her bacak)', 60), x('Glute Bridge', 3, '15', 45), x('Plank', 3, '40 sn', 45), x('Burpee', 3, '10', 60)] },
    ],
  },
  {
    key: 'cardio',
    name: 'Kardiyo & Kondisyon',
    description: 'Yağ yakımı ve kondisyon için; haftada 2-4 gün.',
    days: [
      { name: 'Orta tempo', exercises: [x('Tempolu Yürüyüş', 1, '10 dk', 0, 'Isınma'), x('Koşu', 1, '20-30 dk', 0), x('Plank', 3, '30 sn', 30)] },
      { name: 'Aralıklı (HIIT)', exercises: [x('İp Atlama', 1, '5 dk', 0, 'Isınma'), x('HIIT', 8, '30 sn hızlı / 60 sn yavaş', 0), x('Mountain Climber', 3, '30 sn', 30)] },
    ],
  },
];

// ağır temel hareketler: günün ilk hareketiyse 2, değilse 1 ısınma seti
for (const t of TEMPLATES) {
  for (const d of t.days) {
    d.exercises.forEach((e, i) => {
      if (HEAVY.has(e.name)) e.warmup_sets = i === 0 ? 2 : 1;
    });
  }
}
