/**
 * Temel (markasız) besinler — 3. parti: tahıllar, peynirler, etler, balıklar, sebzeler, baklagiller,
 * meyveler, kuruyemişler, çorbalar, yöresel yemekler, tatlılar, soslar ve içecekler.
 * Değerler 100 g (sıvılarda ~100 ml) başınadır: [kcal, protein, karbonhidrat, yağ, lif]
 * (USDA FoodData Central ve yaygın Türk besin tablolarındaki ortalamalara göre yaklaşık).
 */
import { f } from './food-def.js';

const EK = 'Ekmek & Tahıl';
const SU = 'Yumurta & Süt';
const KV = 'Kahvaltılık';
const ET = 'Et & Tavuk';
const BL = 'Balık & Deniz';
const SB = 'Sebze';
const BK = 'Baklagil';
const MY = 'Meyve';
const KY = 'Kuruyemiş';
const CR = 'Çorba';
const EV = 'Ev Yemeği';
const HI = 'Hamur İşi';
const TT = 'Tatlı';
const SO = 'Yağ & Sos';
const IC = 'İçecek';
const SA = 'Salata';

export const EXTRA_FOODS = [
  // ── Tahıllar ve pilavlar ────────────────────────────────────────────────
  f('esmer_pirinc_pilavi', 'Esmer pirinç pilavı', EK, [125, 2.7, 25, 1.5, 1.8], [['porsiyon', 150], ['yemek kaşığı', 25]], ['esmer pirinç', 'kepekli pirinç']),
  f('basmati_pilav', 'Basmati pirinç pilavı', EK, [150, 3, 30, 2.5, 0.6], [['porsiyon', 150]], ['basmati']),
  f('sehriyeli_pilav', 'Şehriyeli pirinç pilavı', EK, [170, 3.3, 30, 4, 0.5], [['porsiyon', 150], ['yemek kaşığı', 25]], ['arpa şehriyeli pilav']),
  f('ic_pilav', 'İç pilav', EK, [190, 4, 28, 7, 1], [['porsiyon', 150]], ['iç pilav', 'fıstıklı pilav']),
  f('firik_pilavi', 'Firik pilavı', EK, [140, 4.5, 24, 3, 4], [['porsiyon', 150]], ['firik']),
  f('perde_pilavi', 'Perde pilavı', EK, [230, 9, 27, 9.5, 1], [['dilim', 200]]),
  f('domatesli_bulgur', 'Domatesli bulgur pilavı', EK, [135, 3.5, 24, 3.2, 4.5], [['porsiyon', 150]], ['sebzeli bulgur']),
  f('karabugday', 'Karabuğday (pişmiş)', EK, [92, 3.4, 20, 0.6, 2.7], [['porsiyon', 150]], ['greçka', 'karabuğday']),
  f('tam_bugday_makarna', 'Tam buğday makarna (haşlanmış)', EK, [150, 6, 30, 1.5, 4], [['porsiyon', 180]], ['tam buğday makarna', 'kepekli makarna']),
  f('sehriye', 'Arpa şehriye (pişmiş)', EK, [155, 5.5, 31, 1, 1.5], [['porsiyon', 150]], ['şehriye']),
  f('irmik', 'İrmik (kuru)', EK, [360, 12.7, 73, 1, 3.9], [['yemek kaşığı', 12], ['su bardağı', 170]]),
  f('misir_unu', 'Mısır unu', EK, [361, 7, 77, 3.9, 7.3], [['yemek kaşığı', 10], ['su bardağı', 120]]),
  f('galeta_unu', 'Galeta unu', EK, [395, 13, 72, 5.3, 4.5], [['yemek kaşığı', 8]]),
  f('nisasta', 'Nişasta', EK, [381, 0.3, 91, 0.1, 0.9], [['yemek kaşığı', 10]], ['mısır nişastası']),
  f('yulaf_lapasi', 'Yulaf lapası (sütlü)', EK, [110, 4.5, 16, 3, 1.7], [['kase', 250]], ['sütlü yulaf', 'porridge']),
  f('yulaf_lapasi_su', 'Yulaf lapası (sulu)', EK, [70, 2.5, 12, 1.4, 1.7], [['kase', 250]], ['sulu yulaf']),
  f('gece_yulafi', 'Gece yulafı (overnight oats)', EK, [130, 5, 18, 4, 2.5], [['kase', 250]], ['overnight oats', 'yulaf kasesi']),
  f('kepek', 'Yulaf kepeği', EK, [246, 17, 66, 7, 15], [['yemek kaşığı', 6]], ['buğday kepeği']),
  f('cavdar_unu', 'Çavdar unu', EK, [325, 9, 69, 1.8, 22.6], [['su bardağı', 110]]),
  f('tam_bugday_unu', 'Tam buğday unu', EK, [340, 13, 72, 2.5, 10.7], [['su bardağı', 110], ['yemek kaşığı', 10]]),
  f('asurelik_bugday', 'Aşurelik buğday (haşlanmış)', EK, [120, 4, 25, 0.6, 4], [['kase', 150]], ['dövme buğday', 'haşlanmış buğday']),
  f('patates_puresi', 'Patates püresi', SB, [113, 2, 16, 4.2, 1.5], [['porsiyon', 150], ['yemek kaşığı', 30]], ['püre']),
  f('tatli_patates', 'Tatlı patates (fırın)', SB, [90, 2, 21, 0.2, 3.3], [['adet', 150]], ['batat']),

  // ── Peynir, süt, yumurta ────────────────────────────────────────────────
  f('ezine_peyniri', 'Ezine peyniri', SU, [280, 17, 2, 22.5, 0], [['dilim', 30]], ['ezine']),
  f('keci_peyniri', 'Keçi peyniri', SU, [290, 19, 1.5, 23, 0], [['dilim', 30]]),
  f('otlu_peynir', 'Otlu peynir', SU, [290, 18, 2, 23, 0.2], [['dilim', 30]], ['van otlu peyniri']),
  f('cerkez_peyniri', 'Çerkez peyniri', SU, [320, 25, 1.5, 24, 0], [['dilim', 30]], ['çerkez füme']),
  f('mihalic', 'Mihaliç peyniri', SU, [360, 27, 1.5, 27.5, 0], [['dilim', 20]], ['kelle peyniri']),
  f('light_kasar', 'Kaşar peyniri (light)', SU, [260, 30, 1.5, 14.5, 0], [['dilim', 20]], ['light kaşar']),
  f('suzme_peynir', 'Süzme peynir (light)', SU, [90, 12, 4, 3, 0], [['yemek kaşığı', 20]], ['süzme peynir']),
  f('lor_light', 'Lor peyniri (yağsız)', SU, [75, 12, 3.5, 1.5, 0], [['yemek kaşığı', 20], ['porsiyon', 50]], ['yağsız lor']),
  f('rokfor', 'Rokfor / küflü peynir', SU, [369, 21.5, 2, 30.6, 0], [['dilim', 20]], ['gorgonzola']),
  f('yumurta_cig', 'Yumurta (çiğ / büyük)', SU, [143, 12.6, 0.7, 9.5, 0], [['adet', 60]], ['iri yumurta']),
  f('cilbir', 'Çılbır', KV, [170, 9, 4, 13, 0], [['porsiyon', 200]], ['yoğurtlu yumurta']),
  f('mihlama', 'Kuymak / mıhlama', KV, [330, 11, 18, 24, 1], [['porsiyon', 200]], ['kuymak', 'mıhlama']),
  f('yumurtali_ekmek', 'Yumurtalı ekmek', KV, [260, 9, 25, 14, 1.2], [['dilim', 60]], ['french toast']),
  f('laktozsuz_sut', 'Süt (laktozsuz)', SU, [47, 3.2, 4.8, 1.5, 0], [['su bardağı', 200]], ['laktozsuz']),
  f('light_ayran', 'Ayran (light)', SU, [27, 1.7, 2.6, 1, 0], [['su bardağı', 200], ['şişe', 300]], ['yağsız ayran']),
  f('meyveli_kefir', 'Kefir (meyveli)', SU, [75, 3, 11, 1.8, 0.3], [['şişe', 250]], ['çilekli kefir']),
  f('balli_kaymak', 'Bal-kaymak', KV, [420, 2.5, 35, 30, 0], [['yemek kaşığı', 25]], ['ballı kaymak']),
  f('yer_fistigi_ezmesi_sekersiz', 'Fıstık ezmesi (şekersiz)', KV, [600, 25, 16, 50, 6], [['yemek kaşığı', 16]], ['şekersiz fıstık ezmesi']),
  f('zeytin_ezmesi', 'Zeytin ezmesi', KV, [300, 1.5, 5, 30, 3], [['yemek kaşığı', 15]], ['siyah zeytin ezmesi']),
  f('domates_salatalik', 'Domates-salatalık (söğüş)', SB, [17, 0.8, 3.5, 0.2, 1], [['tabak', 200]], ['söğüş', 'kahvaltılık söğüş']),

  // ── Et, tavuk, sakatat ──────────────────────────────────────────────────
  f('dana_kiyma_cig', 'Dana kıyma (çiğ, %20 yağlı)', ET, [254, 17, 0, 20, 0], [['porsiyon', 100]], ['çiğ kıyma', 'yağlı kıyma']),
  f('yagsiz_kiyma', 'Yağsız kıyma (çiğ, %5)', ET, [137, 21, 0, 5, 0], [['porsiyon', 100]], ['az yağlı kıyma']),
  f('tavuk_gogsu_cig', 'Tavuk göğsü (çiğ)', ET, [120, 22.5, 0, 2.6, 0], [['porsiyon', 150]], ['çiğ tavuk göğsü', 'fileto']),
  f('tavuk_but_derisiz', 'Tavuk but (derisiz, pişmiş)', ET, [175, 24, 0, 8, 0], [['adet', 100]], ['derisiz but', 'baget']),
  f('hindi_but', 'Hindi but (pişmiş)', ET, [190, 28, 0, 8.5, 0], [['porsiyon', 150]]),
  f('ordek', 'Ördek eti (pişmiş)', ET, [337, 19, 0, 28, 0], [['porsiyon', 150]], ['ördek']),
  f('bildircin', 'Bıldırcın (ızgara)', ET, [230, 25, 0, 14, 0], [['adet', 100]]),
  f('antrikot', 'Antrikot (ızgara)', ET, [270, 25, 0, 19, 0], [['porsiyon', 200]], ['ribeye', 'dana antrikot']),
  f('kuzu_kaburga', 'Kuzu kaburga', ET, [320, 22, 0, 26, 0], [['porsiyon', 200]], ['kaburga']),
  f('kuzu_kol', 'Kuzu kol (fırın)', ET, [250, 26, 0, 16, 0], [['porsiyon', 200]]),
  f('dil', 'Dana dil (haşlanmış)', ET, [280, 19, 0, 22, 0], [['porsiyon', 100]], ['dil söğüş']),
  f('bobrek_yurek', 'Böbrek / yürek (ızgara)', ET, [158, 26, 0.5, 5.5, 0], [['porsiyon', 150]], ['yürek', 'böbrek']),
  f('mumbar', 'Mumbar dolması', ET, [260, 10, 18, 16, 1], [['porsiyon', 150]]),
  f('kuzu_ciger', 'Kuzu ciğer (tava)', ET, [220, 26, 5, 10, 0], [['porsiyon', 150]], ['ciğer tava']),
  f('tavuk_ciger', 'Tavuk ciğeri (sote)', ET, [172, 24, 1, 6.5, 0], [['porsiyon', 150]], ['tavuk ciğer']),
  f('tavuk_kofte', 'Tavuk köfte', ET, [190, 19, 6, 10, 0.5], [['adet', 30], ['porsiyon', 180]], ['tavuk köftesi']),
  f('hindi_kofte', 'Hindi köfte', ET, [170, 20, 5, 8, 0.5], [['adet', 30], ['porsiyon', 180]]),
  f('sis_kofte', 'Şiş köfte', ET, [260, 17, 5, 19, 0.5], [['şiş', 100], ['porsiyon', 200]], ['urfa kebap']),
  f('patlican_kebabi', 'Patlıcan kebabı', ET, [200, 11, 7, 14.5, 2.5], [['porsiyon', 300]]),
  f('kuzu_guvec', 'Kuzu güveç', EV, [160, 12, 7, 9.5, 1.5], [['porsiyon', 300]], ['testi kebabı']),

  // ── Balık ve deniz ürünleri ─────────────────────────────────────────────
  f('mezgit', 'Mezgit (tava)', BL, [210, 17, 9, 12, 0.3], [['porsiyon', 150]]),
  f('istavrit', 'İstavrit (tava)', BL, [230, 19, 8, 13.5, 0.3], [['porsiyon', 150]]),
  f('kalkan', 'Kalkan (ızgara)', BL, [140, 21, 0, 6, 0], [['porsiyon', 200]]),
  f('ton_taze', 'Ton balığı (taze, ızgara)', BL, [184, 30, 0, 6.3, 0], [['porsiyon', 150]], ['taze ton']),
  f('ton_suda', 'Ton balığı (suda, konserve)', BL, [116, 26, 0, 1, 0], [['kutu', 75]], ['light ton', 'suda ton']),
  f('midye_haslama', 'Midye (haşlanmış)', BL, [172, 24, 7.4, 4.5, 0], [['porsiyon', 100]], ['midye buğulama']),
  f('balik_kofte', 'Balık köftesi', BL, [200, 13, 12, 11, 0.8], [['adet', 40]]),
  f('hamsi_bugulama', 'Hamsi buğulama', BL, [150, 18, 2, 7.5, 0.5], [['porsiyon', 200]]),
  f('levrek_bugulama', 'Balık buğulama (sebzeli)', BL, [110, 14, 3, 4.5, 1], [['porsiyon', 300]], ['buğulama']),

  // ── Sebzeler ────────────────────────────────────────────────────────────
  f('bruksel_lahanasi', 'Brüksel lahanası', SB, [43, 3.4, 9, 0.3, 3.8], [['porsiyon', 150]]),
  f('kuskonmaz', 'Kuşkonmaz', SB, [20, 2.2, 3.9, 0.1, 2.1], [['porsiyon', 100]]),
  f('semizotu', 'Semizotu', SB, [20, 2, 3.4, 0.4, 0.9], [['porsiyon', 100]]),
  f('pazi', 'Pazı', SB, [19, 1.8, 3.7, 0.2, 1.6], [['porsiyon', 100]], ['pazı yemeği']),
  f('kara_lahana', 'Kara lahana', SB, [35, 2.9, 4.4, 1.5, 4.1], [['porsiyon', 100]]),
  f('taze_fasulye_cig', 'Taze fasulye (çiğ)', SB, [31, 1.8, 7, 0.2, 2.7], [['porsiyon', 100]]),
  f('pirasa_cig', 'Pırasa (çiğ)', SB, [61, 1.5, 14, 0.3, 1.8], [['adet', 90]]),
  f('enginar_cig', 'Enginar (haşlanmış)', SB, [53, 2.9, 12, 0.3, 8.6], [['adet', 120]]),
  f('yer_elmasi', 'Yer elması', SB, [73, 2, 17, 0, 1.6], [['porsiyon', 100]]),
  f('salgam_sebze', 'Şalgam (sebze)', SB, [28, 0.9, 6.4, 0.1, 1.8], [['adet', 120]]),
  f('koz_patlican', 'Közlenmiş patlıcan', SB, [35, 0.8, 8.7, 0.2, 2.5], [['porsiyon', 150]], ['köz patlıcan']),
  f('koz_biber', 'Közlenmiş biber', SB, [28, 1, 6, 0.3, 1.5], [['adet', 60]], ['köz biber']),
  f('mantar_sote', 'Mantar sote', SB, [70, 3.5, 4.5, 4.5, 1.5], [['porsiyon', 150]]),
  f('sebze_sote', 'Sebze sote', SB, [65, 1.8, 7, 3.5, 2.3], [['porsiyon', 200]], ['karışık sebze']),
  f('firin_sebze', 'Fırında sebze', SB, [80, 1.8, 9, 4.5, 2.5], [['porsiyon', 200]], ['közlenmiş sebze']),
  f('ispanak_haslama', 'Ispanak (haşlanmış)', SB, [23, 3, 3.8, 0.3, 2.4], [['porsiyon', 150]]),
  f('mor_lahana', 'Mor lahana', SB, [31, 1.4, 7.4, 0.2, 2.1], [['porsiyon', 100]]),
  f('cherry_domates', 'Çeri domates', SB, [18, 0.9, 3.9, 0.2, 1.2], [['adet', 15], ['avuç', 80]], ['cherry domates']),
  f('jalapeno', 'Turşu biber / jalapeno', SB, [28, 0.9, 5, 0.6, 2.6], [['adet', 15]], ['jalapeno']),
  f('kornison', 'Kornişon turşu', SB, [12, 0.5, 2.3, 0.2, 1.2], [['adet', 15]], ['salatalık turşusu']),

  // ── Baklagiller (çiğ) ───────────────────────────────────────────────────
  f('kirmizi_mercimek', 'Kırmızı mercimek (çiğ)', BK, [358, 24, 63, 2.2, 10.7], [['su bardağı', 180], ['yemek kaşığı', 12]]),
  f('yesil_mercimek', 'Yeşil mercimek (çiğ)', BK, [352, 25, 63, 1.1, 10.7], [['su bardağı', 180], ['yemek kaşığı', 12]]),
  f('kuru_fasulye_cig', 'Kuru fasulye (çiğ)', BK, [333, 23.4, 60, 0.8, 15], [['su bardağı', 180]]),
  f('nohut_cig', 'Nohut (çiğ)', BK, [364, 19, 61, 6, 17], [['su bardağı', 180]]),
  f('barbunya_haslama', 'Barbunya (haşlanmış)', BK, [127, 8.7, 22.8, 0.5, 7.4], [['kase', 170]]),
  f('kuru_fasulye_haslama', 'Kuru fasulye (haşlanmış)', BK, [127, 8.7, 22.8, 0.5, 6.4], [['kase', 170], ['yemek kaşığı', 15]], ['haşlanmış fasulye']),
  f('soya_fasulyesi', 'Soya fasulyesi (haşlanmış)', BK, [173, 16.6, 9.9, 9, 6], [['kase', 170]], ['edamame', 'soya']),
  f('konserve_nohut', 'Nohut (konserve)', BK, [139, 7, 22, 2.6, 6], [['kutu', 240], ['yemek kaşığı', 15]], ['haşlanmış nohut konserve']),

  // ── Meyveler ────────────────────────────────────────────────────────────
  f('nektarin', 'Nektarin', MY, [44, 1.1, 10.6, 0.3, 1.7], [['adet', 140]]),
  f('murdum_erik', 'Mürdüm eriği', MY, [46, 0.7, 11.4, 0.3, 1.4], [['adet', 25]], ['mürdüm']),
  f('can_erigi', 'Can eriği', MY, [35, 0.5, 8.5, 0.2, 1], [['avuç', 80], ['adet', 12]], ['yeşil erik']),
  f('kizilcik', 'Kızılcık', MY, [46, 0.5, 12, 0.1, 3.6], [['kase', 100]]),
  f('frenk_uzumu', 'Frenk üzümü', MY, [56, 1.4, 13.8, 0.2, 4.3], [['kase', 100]]),
  f('hindistan_cevizi_taze', 'Hindistan cevizi (taze)', MY, [354, 3.3, 15, 33.5, 9], [['dilim', 45]]),
  f('papaya', 'Papaya', MY, [43, 0.5, 11, 0.3, 1.7], [['dilim', 150]]),
  f('ejder_meyvesi', 'Ejder meyvesi', MY, [60, 1.2, 13, 0, 3], [['adet', 200]], ['pitaya']),
  f('lici', 'Liçi', MY, [66, 0.8, 16.5, 0.4, 1.3], [['adet', 10]]),
  f('carkifelek', 'Çarkıfelek (passion fruit)', MY, [97, 2.2, 23, 0.7, 10.4], [['adet', 18]], ['passion fruit']),
  f('muz_kurusu', 'Muz cipsi', KY, [519, 2.3, 58, 33.6, 7.7], [['avuç', 30]], ['kuru muz']),
  f('elma_kurusu', 'Elma kurusu', KY, [243, 0.9, 66, 0.3, 8.7], [['avuç', 30]], ['kuru elma']),

  // ── Kuruyemiş ve tohumlar ───────────────────────────────────────────────
  f('pekan', 'Pekan cevizi', KY, [691, 9.2, 13.9, 72, 9.6], [['avuç', 30]]),
  f('brezilya_cevizi', 'Brezilya cevizi', KY, [659, 14.3, 11.7, 67, 7.5], [['adet', 5]]),
  f('makademya', 'Makademya', KY, [718, 7.9, 13.8, 75.8, 8.6], [['avuç', 30]], ['macadamia']),
  f('cam_fistigi', 'Çam fıstığı', KY, [673, 13.7, 13, 68.4, 3.7], [['yemek kaşığı', 9]]),
  f('susam', 'Susam', KY, [573, 17.7, 23.4, 49.7, 11.8], [['yemek kaşığı', 9], ['tatlı kaşığı', 4]]),
  f('kavrulmus_badem', 'Badem (kavrulmuş, tuzlu)', KY, [598, 21, 21, 52.5, 11], [['avuç', 30]], ['tuzlu badem']),
  f('cig_kaju', 'Kaju (çiğ)', KY, [553, 18.2, 30, 43.9, 3.3], [['avuç', 30]]),
  f('kabuklu_fistik', 'Yer fıstığı (kabuklu, kavrulmuş)', KY, [410, 17, 15, 34, 6], [['avuç', 40]], ['kabuklu fıstık', 'kabuklu yer fıstığı']),
  f('kabuklu_antep', 'Antep fıstığı (kabuklu)', KY, [300, 11, 15, 24, 5.5], [['avuç', 40]], ['kabuklu antep fıstığı']),

  // ── Çorbalar ────────────────────────────────────────────────────────────
  f('toyga', 'Toyga çorbası', CR, [75, 3.5, 9, 2.8, 1], [['kase', 250]], ['toyga']),
  f('misir_corbasi', 'Mısır çorbası (sütlü)', CR, [80, 2.3, 11, 3, 1], [['kase', 250]]),
  f('patates_corbasi', 'Patates çorbası', CR, [70, 1.7, 9, 3, 1], [['kase', 250]]),
  f('lahana_corbasi', 'Lahana çorbası', CR, [40, 1.5, 5, 1.5, 1.5], [['kase', 250]], ['karalahana çorbası']),
  f('eriste_corba', 'Erişteli yeşil mercimek çorbası', CR, [80, 4.5, 12, 1.8, 3], [['kase', 250]], ['yeşil mercimek çorbası']),
  f('kremali_tavuk_corba', 'Kremalı tavuk çorbası', CR, [80, 4.5, 6, 4.5, 0.3], [['kase', 250]]),
  f('kremali_domates', 'Kremalı domates çorbası', CR, [65, 1.5, 8, 3.2, 1], [['kase', 250]]),
  f('bamya_corbasi', 'Bamya çorbası', CR, [55, 3, 5, 2.5, 1.5], [['kase', 250]]),
  f('kabak_corbasi', 'Balkabağı çorbası', CR, [50, 1, 7.5, 2, 1.2], [['kase', 250]], ['kabak çorbası']),

  // ── Yöresel ve ev yemekleri ─────────────────────────────────────────────
  f('eksili_kofte', 'Ekşili köfte', EV, [95, 6, 8, 4.5, 1], [['kase', 300]], ['ekşili köfte çorbası']),
  f('hunkar_tavuk', 'Tavuklu Hünkar beğendi', EV, [150, 11, 7, 8.5, 1.5], [['porsiyon', 300]]),
  f('tavuk_kapama', 'Tavuk kapama', EV, [165, 11, 18, 5.5, 0.6], [['porsiyon', 350]], ['kapama']),
  f('kuzu_kapama', 'Kuzu kapama', EV, [175, 10, 15, 8, 1], [['porsiyon', 350]]),
  f('hamsili_pilav', 'Hamsili pilav', EV, [200, 9, 25, 7, 0.6], [['dilim', 200]]),
  f('keskek', 'Keşkek', EV, [150, 9, 17, 5, 2.5], [['porsiyon', 250]]),
  f('tavuk_haslama_pilav', 'Tavuk pilav (etli tavuk)', EV, [180, 9, 23, 5.5, 0.4], [['porsiyon', 350]], ['nohutlu tavuk pilav']),
  f('etli_bezelye', 'Etli bezelye', EV, [110, 7, 10, 4.5, 3.5], [['porsiyon', 250]]),
  f('etli_taze_fasulye', 'Etli taze fasulye', EV, [90, 6, 6, 4.5, 2.5], [['porsiyon', 250]]),
  f('kiymali_ispanak', 'Kıymalı ıspanak', EV, [95, 6.5, 4, 6, 2], [['porsiyon', 250]]),
  f('kiymali_patates', 'Kıymalı patates', EV, [130, 6, 12, 6.5, 1.5], [['porsiyon', 250]], ['patates oturtma kıymalı']),
  f('kiymali_kabak', 'Kıymalı kabak', EV, [80, 5, 5, 4.5, 1.2], [['porsiyon', 250]], ['kabak oturtma']),
  f('kabak_dolmasi', 'Kabak dolması (etli)', EV, [110, 5, 10, 5.5, 1.3], [['adet', 150]]),
  f('domates_dolmasi', 'Domates dolması', EV, [110, 4.5, 11, 5, 1.3], [['adet', 150]]),
  f('zeytinyagli_dolma', 'Zeytinyağlı biber dolması', EV, [150, 2.5, 20, 7, 2], [['adet', 100]], ['zeytinyağlı dolma']),
  f('karides_sote', 'Karides sote', BL, [150, 18, 3, 7, 0.5], [['porsiyon', 200]]),
  f('tas_kofte', 'Fırında köfte patates', EV, [175, 10, 12, 9.5, 1.3], [['porsiyon', 300]], ['köfte patates']),
  f('tavuk_sis_pilav', 'Tavuk şiş + pilav (porsiyon)', EV, [170, 13, 18, 5, 0.6], [['porsiyon', 400]], ['pilav üstü tavuk']),
  f('kiymali_gozleme', 'Gözleme (kıymalı)', HI, [255, 11, 28, 11, 1.5], [['adet', 220]], ['kıymalı gözleme']),
  f('patatesli_gozleme', 'Gözleme (patatesli)', HI, [230, 5.5, 34, 8, 2], [['adet', 220]], ['patatesli gözleme']),
  f('lahmacun_findik', 'Fındık lahmacun', HI, [270, 11, 33, 10, 2], [['adet', 70]]),
  f('calzone', 'Calzone', HI, [255, 11, 29, 10.5, 1.8], [['adet', 300]]),
  f('vejetaryen_pizza', 'Pizza (vejetaryen)', HI, [230, 9, 30, 8, 2.3], [['dilim', 110]], ['sebzeli pizza']),
  f('pide_kasarli_sucuklu', 'Kaşarlı sucuklu pide', HI, [290, 12, 28, 14, 1.4], [['adet', 280], ['dilim', 70]], ['sucuklu kaşarlı pide']),
  f('peynirli_pide', 'Peynirli pide (beyaz peynir)', HI, [255, 11, 31, 9.5, 1.5], [['adet', 280], ['dilim', 70]]),

  // ── Tatlılar ────────────────────────────────────────────────────────────
  f('kadayif_dolma', 'Kadayıf dolma', TT, [430, 6.5, 52, 22, 1.5], [['adet', 50]], ['dolma kadayıf']),
  f('burma_kadayif', 'Burma kadayıf', TT, [440, 7, 50, 24, 2], [['adet', 60]]),
  f('su_muhallebisi', 'Su muhallebisi', TT, [110, 0.5, 26, 0.5, 0], [['kase', 150]]),
  f('kabak_tatlisi', 'Kabak tatlısı', TT, [160, 1.5, 33, 3, 1.5], [['porsiyon', 150]]),
  f('ayva_tatlisi', 'Ayva tatlısı', TT, [180, 0.8, 38, 3.5, 2.5], [['adet', 200]]),
  f('elmali_turta', 'Elmalı turta', TT, [265, 2.5, 37, 12.5, 1.6], [['dilim', 120]], ['elma tatlısı', 'apple pie']),
  f('un_helvasi', 'Un helvası', TT, [450, 5, 52, 25, 1.5], [['porsiyon', 80]]),
  f('saray_sarmasi', 'Saray sarması', TT, [440, 8, 50, 23, 2], [['adet', 35]]),
  f('sutlu_nuriye', 'Sütlü nuriye', TT, [300, 6, 38, 14, 1], [['adet', 70]]),
  f('cevizli_kurabiye', 'Cevizli kurabiye', TT, [500, 7, 55, 28, 2], [['adet', 20]]),
  f('limonlu_kek', 'Limonlu kek', TT, [380, 5.5, 52, 17, 1], [['dilim', 60]]),
  f('rulo_pasta', 'Rulo pasta', TT, [340, 5, 45, 16, 1], [['dilim', 70]], ['çikolatalı rulo']),
  f('cilekli_pasta', 'Çilekli pasta', TT, [270, 4.5, 35, 12.5, 1], [['dilim', 120]], ['meyveli pasta']),
  f('dondurmali_waffle', 'Dondurma (külahta, 2 top)', TT, [230, 4, 32, 9.5, 0.7], [['adet', 130]], ['külah dondurma 2 top']),
  f('paskalya_coregi', 'Paskalya çöreği', HI, [370, 9, 52, 14, 1.5], [['dilim', 80]], ['çörek']),
  f('meyve_tabagi_karisik', 'Meyve tabağı (karışık)', MY, [50, 0.7, 12.5, 0.2, 2], [['tabak', 300]], ['karışık meyve']),

  // ── Soslar ──────────────────────────────────────────────────────────────
  f('barbeku_sos', 'Barbekü sosu', SO, [172, 0.8, 41, 0.6, 0.9], [['yemek kaşığı', 17]], ['bbq sos']),
  f('ranch_sos', 'Ranch sos', SO, [430, 1.3, 6, 44.5, 0.3], [['yemek kaşığı', 15]], ['ranch']),
  f('sweet_chili', 'Sweet chili sos', SO, [210, 0.4, 51, 0.3, 0.8], [['yemek kaşığı', 17]], ['tatlı acı sos']),
  f('soya_sosu', 'Soya sosu', SO, [53, 8, 4.9, 0.6, 0.8], [['yemek kaşığı', 16]], ['soy sos']),
  f('nar_eksisi', 'Nar ekşisi', SO, [290, 0.5, 72, 0, 0], [['yemek kaşığı', 20], ['tatlı kaşığı', 8]], ['nar ekşili sos']),
  f('pesto', 'Pesto sos', SO, [450, 5, 6, 45, 2], [['yemek kaşığı', 16]]),
  f('besamel', 'Beşamel sos', SO, [150, 4, 11, 10, 0.3], [['yemek kaşığı', 20]], ['beşamel']),
  f('domates_sosu', 'Domates sosu (makarna)', SO, [50, 1.5, 8, 1.5, 1.8], [['yemek kaşığı', 20], ['kase', 125]], ['makarna sosu']),
  f('tartar_sos', 'Tartar sos', SO, [320, 1, 9, 31, 0.3], [['yemek kaşığı', 15]]),
  f('light_mayonez', 'Mayonez (light)', SO, [290, 0.5, 7, 29, 0], [['yemek kaşığı', 14]], ['light mayonez']),
  f('aci_sos', 'Acı sos', SO, [11, 0.5, 1.8, 0.4, 0.3], [['tatlı kaşığı', 5]], ['tabasco', 'acı biber sosu']),
  f('sarimsakli_yogurt', 'Sarımsaklı yoğurt', SO, [70, 3.5, 4.5, 4, 0.1], [['yemek kaşığı', 20], ['kase', 150]]),
  f('tereyagli_sos', 'Tereyağlı biber sosu (kızdırılmış)', SO, [700, 0.5, 1, 78, 0.3], [['yemek kaşığı', 10]], ['kızdırılmış tereyağı']),

  // ── İçecekler ───────────────────────────────────────────────────────────
  f('badem_sutu', 'Badem sütü (şekersiz)', IC, [15, 0.5, 0.3, 1.2, 0.2], [['su bardağı', 200]], ['badem sütü']),
  f('soya_sutu', 'Soya sütü', IC, [43, 3.3, 3, 1.8, 0.5], [['su bardağı', 200]]),
  f('yulaf_sutu', 'Yulaf sütü', IC, [46, 0.8, 6.6, 1.5, 0.8], [['su bardağı', 200]], ['oat milk']),
  f('hindistan_cevizi_sutu', 'Hindistan cevizi sütü (içecek)', IC, [20, 0.2, 2.8, 1, 0], [['su bardağı', 200]]),
  f('havuc_suyu', 'Havuç suyu', IC, [40, 0.9, 9.3, 0.2, 0.8], [['su bardağı', 200]]),
  f('domates_suyu', 'Domates suyu', IC, [17, 0.9, 3.5, 0.3, 0.4], [['su bardağı', 200]]),
  f('elma_suyu', 'Elma suyu', IC, [46, 0.1, 11.3, 0.1, 0.2], [['su bardağı', 200]], ['taze elma suyu']),
  f('nar_suyu', 'Nar suyu', IC, [54, 0.2, 13, 0.3, 0.1], [['su bardağı', 200]]),
  f('serbet', 'Şerbet', IC, [80, 0, 20, 0, 0], [['su bardağı', 200]], ['osmanlı şerbeti']),
  f('kombucha', 'Kombucha', IC, [15, 0, 3.5, 0, 0], [['şişe', 330]]),
  f('matcha_latte', 'Matcha latte', IC, [55, 3, 6, 2, 0.2], [['kupa', 350]], ['matcha']),
  f('balli_sut', 'Ballı süt (sıcak)', IC, [90, 3.2, 13, 3.1, 0], [['kupa', 250]], ['ballı ılık süt']),
  f('turk_kahvesi_sekerli', 'Türk kahvesi (şekerli)', IC, [40, 0.3, 9, 0.2, 0], [['fincan', 75]], ['şekerli kahve']),
  f('sicak_su_limon', 'Limonlu su', IC, [3, 0, 0.9, 0, 0], [['su bardağı', 200]], ['limonlu ılık su']),

  // ── Salatalar ───────────────────────────────────────────────────────────
  f('semizotu_salatasi', 'Yoğurtlu semizotu salatası', SA, [65, 3, 4.5, 4, 0.8], [['porsiyon', 200]], ['semizotu salatası']),
  f('roka_salatasi', 'Roka salatası', SA, [70, 2, 4, 5.5, 1.5], [['porsiyon', 150]]),
  f('akdeniz_salata', 'Akdeniz salatası (peynirli)', SA, [120, 4, 5, 9.5, 1.5], [['porsiyon', 250]], ['greek salad', 'yunan salatası']),
  f('mercimek_salatasi', 'Yeşil mercimek salatası', SA, [130, 7, 16, 4.5, 6], [['porsiyon', 200]]),
  f('nohut_salatasi', 'Nohut salatası', SA, [140, 6, 17, 5.5, 5], [['porsiyon', 200]]),
  f('kinoa_salatasi', 'Kinoa salatası', SA, [130, 4, 17, 5, 2.5], [['porsiyon', 200]]),
  f('bulgur_salatasi', 'Bulgur salatası (tabule)', SA, [120, 3, 17, 4.5, 3.5], [['porsiyon', 200]], ['tabule']),
];
