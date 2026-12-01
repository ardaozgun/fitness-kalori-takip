import { api } from '../api.js';
import {
  h, field, MEALS, fmt0, fmt1, toast, errorToast, alertBox,
  debounce, formDialog, parseNum, loading, icon, emptyState,
} from '../ui.js';
import { openBarcodeScanner } from './barcode.js';

const WEAK_SCORE = 0.62;
let uid = 0;

/* ──────────────────────────── Görüntü yardımcıları ─────────────────────────── */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Fotoğraf açılamadı. Farklı bir fotoğraf deneyin.'));
    img.src = src;
  });
}

function resizeTo(source, maxSide, quality) {
  const w = source.videoWidth || source.naturalWidth || source.width;
  const hgt = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.min(1, maxSide / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function prepareImage(source) {
  return {
    full: resizeTo(source, 1152, 0.82), // yapay zeka analizi için (Vercel istek sınırı 4,5 MB)
    thumb: resizeTo(source, 360, 0.72), // günlükte saklanan önizleme
  };
}

/* ──────────────────────────── Sepet kalemleri ─────────────────────────── */

function makeItem(data) {
  const item = {
    id: ++uid,
    food_key: data.food_key ?? data.key ?? null,
    name: data.name,
    grams: data.grams ?? data.portions?.[0]?.grams ?? 100,
    per100: data.per100 ?? null,
    portions: data.portions ?? [],
    portion_label: data.portion_label ?? null,
    source: data.source || 'manual',
    input: data.input || data.original_text || '',
    corrected: Boolean(data.corrected),
    score: data.score ?? 1,
    suggestions: data.suggestions || [],
    estimated: Boolean(data.estimated),
    confidence: data.confidence ?? null,
    unit: 'g',
    qty: null,
  };
  pickUnit(item);
  return item;
}

/** Gramı en anlamlı porsiyon birimiyle gösterir ("50 g" yerine "2 dilim") */
function pickUnit(item) {
  item.unit = 'g';
  item.qty = round1(item.grams);
  const label = (item.portion_label || '').toLocaleLowerCase('tr');
  item.portions.forEach((p, i) => {
    const q = item.grams / p.grams;
    const nice = Math.abs(q * 4 - Math.round(q * 4)) < 0.01 && q > 0 && q <= 20;
    if (item.unit === 'g' && nice && (label.includes(p.unit.toLocaleLowerCase('tr')) || (!label && i === 0))) {
      item.unit = String(i);
      item.qty = Math.round(q * 100) / 100;
    }
  });
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Listeye eklenecek kalem: barkodlu üründe paket büyükse (kavanoz, aile boyu, 1 L şişe)
 * varsayılan miktar tüm paket değil 100 g (içecekte 200 ml) olur.
 */
function foodItem(food) {
  const first = food.portions?.[0];
  const big = food.product && first && ((first.unit === 'paket' && first.grams > 120) || (first.unit === 'kutu' && first.grams > 500));
  return { ...food, food_key: food.key, ...(big ? { grams: first.unit === 'kutu' ? 200 : 100, portion_label: first.unit === 'kutu' ? '200 ml' : '100 g' } : {}) };
}

function nutrients(item) {
  if (!item.per100) return null;
  const k = item.grams / 100;
  return {
    kcal: item.per100.kcal * k,
    protein: item.per100.protein * k,
    carbs: item.per100.carbs * k,
    fat: item.per100.fat * k,
    fiber: (item.per100.fiber || 0) * k,
  };
}

function portionLabelOf(item) {
  if (item.unit === 'g') return `${fmt0(item.grams)} g`;
  const p = item.portions[Number(item.unit)];
  return `${fmt1(item.qty)} ${p.unit}`;
}

/* ──────────────────────────── Ekleme paneli ─────────────────────────── */

/**
 * Yiyecek ekleme paneli (fotoğraf / yazarak / ara / menülerim + düzenlenebilir liste).
 *  - mode 'meal': seçilen güne ve bölüme (Sabah, Öğlen…) kaydeder
 *  - mode 'menu': malzemelerden kayıtlı bir menü oluşturur ya da düzenler
 * @param {object} ctx sayfa bağlamı (aiEnabled)
 * @param {{mode?: 'meal'|'menu', date?: string, meal?: string, tab?: string, menu?: object, presetMenuId?: number,
 *   onSaved?: (day: object) => void, onMenuSaved?: (menu: object) => void, onCancel: () => void}} opts
 * @returns {{el: HTMLElement, destroy: () => void}}
 */
export function createAddPanel(ctx, {
  mode = 'meal', date, meal, tab, menu = null, presetMenuId = null, onSaved, onMenuSaved, onCancel,
}) {
  const isMenu = mode === 'menu';
  const mealInfo = MEALS.find((m) => m.key === meal) || MEALS[0];
  // Fotoğraftan tanıma yapay zeka (ücretli API) ister; anahtar yokken "Yakında" olarak sona alınır
  const photoSoon = !ctx.aiEnabled;
  const TABS = isMenu
    ? [['text', 'Yazarak', 'keyboard'], ['search', 'Ara', 'search'], ['barcode', 'Barkod', 'scan-barcode']]
    : photoSoon
      ? [['text', 'Yazarak', 'keyboard'], ['search', 'Ara', 'search'], ['barcode', 'Barkod', 'scan-barcode'], ['menus', 'Menülerim', 'bookmark'], ['photo', 'Yakında', 'camera']]
      : [['photo', 'Fotoğraf', 'camera'], ['text', 'Yazarak', 'keyboard'], ['search', 'Ara', 'search'], ['barcode', 'Barkod', 'scan-barcode'], ['menus', 'Menülerim', 'bookmark']];
  const state = {
    date,
    meal: mealInfo.key,
    tab: TABS.some(([k]) => k === tab) ? tab : presetMenuId ? 'menus' : 'text',
    cart: [],
    photo: null, // { full, thumb }
    stream: null,
  };
  const menuNameInput = h('input', { value: menu?.name || '', placeholder: 'Menünün adı (ör. Yulaflı kahvaltı)', maxlength: '60', 'aria-label': 'Menü adı' });

  /* ── sepet ── */
  const cartList = h('div', { class: 'cart' });
  const cartTotal = h('div');
  const saveBtn = h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: save },
    icon(isMenu ? 'save' : 'check'), isMenu ? 'Menüyü kaydet' : `${mealInfo.label} bölümüne kaydet`);
  const saveAsMenuBtn = isMenu ? null : h('button', {
    class: 'btn btn-sm', type: 'button', title: 'Bu listeyi bir dahaki sefere tek dokunuşla eklemek için kaydet', onclick: () => saveCartAsMenu(),
  }, icon('bookmark'), 'Menü olarak kaydet');
  const cartCard = h('div', { class: 'add-cart' },
    h('div', { class: 'card-head' }, h('h3', {}, isMenu ? 'Malzemeler' : 'Eklenecekler'),
      h('div', { class: 'row', style: { gap: '6px' } },
        saveAsMenuBtn,
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => { state.cart = []; renderCart(); } }, 'Temizle'))),
    cartList,
    h('div', { class: 'sticky-save', style: { marginTop: '12px' } }, cartTotal));

  function addItems(items, { scroll = true } = {}) {
    for (const it of items) state.cart.push(makeItem(it));
    renderCart();
    if (scroll) cartCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderCart() {
    if (!state.cart.length) {
      cartList.replaceChildren(emptyState(isMenu ? 'soup' : 'utensils', null,
        isMenu
          ? 'Menünün malzemelerini yukarıdan yazarak ya da arayarak ekle (ör. "50 gr yulaf, 200 ml süt, 1 adet muz"). Miktarları buradan düzeltebilirsin.'
          : 'Yazarak anlat, listeden ya da Menülerim\'den seç — yediklerin burada toplanır. Gram ve porsiyonları buradan düzeltebilirsin.'));
      cartTotal.replaceChildren();
      if (saveAsMenuBtn) saveAsMenuBtn.hidden = true;
      return;
    }
    cartList.replaceChildren(...state.cart.map(itemView));
    // menü içinde menü olmaz; tek kalemlik bir menüyü tekrar menü yapmanın da anlamı yok
    if (saveAsMenuBtn) saveAsMenuBtn.hidden = state.cart.some((it) => isMenuItem(it)) && state.cart.length === 1;
    renderTotals();
  }

  function renderTotals() {
    if (!state.cart.length) return;
    const tot = state.cart.reduce((t, it) => {
      const n = nutrients(it);
      if (n) for (const k of Object.keys(t)) t[k] += n[k];
      return t;
    }, { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
    const missing = state.cart.filter((it) => !it.per100).length;
    saveBtn.disabled = missing > 0;
    cartTotal.replaceChildren(h('div', { class: 'cart-total' },
      h('div', {},
        h('div', { class: 'kcal num' }, `${fmt0(tot.kcal)} kcal`),
        h('div', { class: 'macro-line' },
          h('span', {}, h('i', { class: 'dot', style: { background: 'var(--protein)' } }), `Protein ${fmt1(tot.protein)} g`),
          h('span', {}, h('i', { class: 'dot', style: { background: 'var(--carbs)' } }), `Karb. ${fmt1(tot.carbs)} g`),
          h('span', {}, h('i', { class: 'dot', style: { background: 'var(--fat)' } }), `Yağ ${fmt1(tot.fat)} g`))),
      h('span', { class: 'spacer' }),
      missing ? h('span', { class: 'small', style: { color: 'var(--danger)' } }, `${missing} kalem eşleşmedi`) : null,
      saveBtn));
  }

  function itemView(item) {
    const n = nutrients(item);
    const weak = item.per100 && item.score < WEAK_SCORE;
    const wrap = h('div', { class: `cart-item${!item.per100 ? ' missing' : weak ? ' weak' : ''}` });

    const qtyInput = h('input', {
      type: 'number', inputmode: 'decimal', min: '0', step: item.unit === 'g' ? '1' : '0.25', value: String(item.qty),
      'aria-label': `${item.name} miktarı`,
      oninput: (e) => {
        const v = parseNum(e.target.value);
        if (v === null || v <= 0) return;
        item.qty = v;
        item.grams = item.unit === 'g' ? v : v * item.portions[Number(item.unit)].grams;
        item.portion_label = portionLabelOf(item);
        updateNumbers();
        renderTotals();
      },
    });
    const unitSelect = h('select', {
      'aria-label': 'Birim',
      onchange: (e) => {
        item.unit = e.target.value;
        if (item.unit === 'g') item.qty = round1(item.grams);
        else {
          const p = item.portions[Number(item.unit)];
          item.qty = Math.max(0.25, Math.round((item.grams / p.grams) * 4) / 4);
          item.grams = item.qty * p.grams;
        }
        item.portion_label = portionLabelOf(item);
        renderCart();
      },
    },
    h('option', { value: 'g' }, 'gram'),
    item.portions.map((p, i) => h('option', { value: String(i) }, `${p.unit} (${fmt0(p.grams)} g)`)));
    unitSelect.value = item.unit;

    const kcalEl = h('div', { class: 'kcal num' });
    const macroEl = h('div', { class: 'macro-line' });
    function updateNumbers() {
      const m = nutrients(item);
      kcalEl.textContent = m ? `${fmt0(m.kcal)} kcal` : '—';
      macroEl.replaceChildren(...(m ? [
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--protein)' } }), `P ${fmt1(m.protein)} g`),
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--carbs)' } }), `K ${fmt1(m.carbs)} g`),
        h('span', {}, h('i', { class: 'dot', style: { background: 'var(--fat)' } }), `Y ${fmt1(m.fat)} g`),
        item.unit !== 'g' ? h('span', {}, `= ${fmt0(item.grams)} g`) : null,
        h('span', {}, `100 g: ${fmt0(item.per100.kcal)} kcal`),
      ].filter(Boolean) : []));
    }
    updateNumbers();

    const sourceBadge = {
      photo: h('span', { class: 'badge info' }, '📷 fotoğraftan'),
      ai_text: h('span', { class: 'badge info' }, '🤖 yapay zeka'),
    }[item.source];

    const notes = [];
    if (item.input && item.corrected) {
      notes.push(h('div', { class: 'src' }, `“${item.input}” → `, h('b', {}, item.name), ' olarak anlaşıldı'));
    } else if (item.input && item.source !== 'photo') {
      notes.push(h('div', { class: 'src' }, `“${item.input}”`));
    }
    if (item.estimated) notes.push(h('div', { class: 'src' }, 'Besin değerleri tahminidir (veritabanında birebir karşılığı yok).'));
    if (item.source === 'photo' && item.confidence !== null && item.confidence < 0.5) {
      notes.push(h('div', { class: 'src' }, '⚠️ Fotoğraftan emin olunamadı, lütfen kontrol et.'));
    }

    // alternatifler yalnızca eşleşme kesin değilse ya da yazım düzeltildiyse gösterilir
    const showAlternatives = !item.per100 || weak || (item.corrected && item.score < 0.97);
    const alternatives = showAlternatives ? item.suggestions.filter((sug) => sug.key !== item.food_key).slice(0, 4) : [];
    const altChips = alternatives.length
      ? h('div', { class: 'chips' }, h('span', { class: 'small muted' }, item.per100 ? (weak ? 'Emin değilim, bunlardan biri mi?' : 'Başka bir şey mi?') : 'Bunu mu demek istedin?'),
        alternatives.map((sug) => h('button', { class: 'chip', type: 'button', onclick: () => replaceFood(item, sug.key) }, sug.name)))
      : null;

    wrap.append(...[
      h('div', { class: 'head' },
        h('div', { class: 'title' },
          h('div', { class: 'row', style: { gap: '6px' } }, h('span', { class: 'name' }, item.per100 ? item.name : `“${item.name}” bulunamadı`), sourceBadge,
            isMenuItem(item) ? h('span', { class: 'badge info' }, 'menü') : null,
            item.estimated ? h('span', { class: 'badge warn' }, 'tahmini') : null,
            item.corrected && item.per100 && item.source === 'manual' ? h('span', { class: 'badge good' }, 'düzeltildi') : null),
          notes),
        isMenuItem(item) ? h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: 'Malzemelere ayır (miktarları tek tek değiştirmek için)', 'aria-label': 'Malzemelere ayır', onclick: () => splitMenu(item) }, icon('layers'), 'Ayır') : null,
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: 'Değiştir', 'aria-label': `${item.name} değiştir`, onclick: () => openSearchDialog(item) }, icon('repeat')),
        h('button', {
          class: 'btn btn-sm btn-ghost btn-danger', type: 'button', title: 'Kaldır', 'aria-label': `${item.name} kaldır`,
          onclick: () => { state.cart = state.cart.filter((x) => x !== item); renderCart(); },
        }, icon('x'))),
      item.per100
        ? h('div', { class: 'amount-row' }, qtyInput, unitSelect, kcalEl)
        : h('div', { class: 'row' },
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openSearchDialog(item) }, icon('search'), 'Listeden seç'),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCustomFoodDialog(item) }, icon('plus'), 'Özel besin oluştur')),
      item.per100 ? macroEl : null,
      altChips,
    ].filter(Boolean));
    return wrap;
  }

  async function replaceFood(item, key) {
    try {
      const { food } = await api(`/foods/item/${encodeURIComponent(key)}`);
      applyFood(item, food);
    } catch (err) {
      errorToast(err);
    }
  }

  function applyFood(item, food) {
    const keepGrams = item.per100 ? item.grams : null;
    item.food_key = food.key;
    item.name = food.name;
    item.per100 = food.per100;
    item.portions = food.portions;
    item.estimated = false;
    item.score = 1;
    item.corrected = Boolean(item.input);
    item.grams = keepGrams ?? food.portions[0]?.grams ?? 100;
    item.portion_label = null;
    pickUnit(item);
    renderCart();
  }

  /* ── arama penceresi (kalem değiştirmek için) ── */
  function openSearchDialog(item) {
    const input = h('input', { type: 'search', placeholder: 'Yiyecek ara…', value: item.input || item.name, autocomplete: 'off' });
    const list = h('div', { class: 'result-list', style: { maxHeight: '50vh', overflowY: 'auto' } });
    let dlg;
    const run = debounce(async () => {
      try {
        const res = await api(`/foods/search?q=${encodeURIComponent(input.value)}`);
        list.replaceChildren(...(res.results.length ? res.results.map((f) => foodButton(f, () => { applyFood(item, f); dlg.close(); dlg.remove(); }))
          : [h('div', { class: 'empty small' }, 'Sonuç yok. Özel besin oluşturabilirsin.')]));
      } catch (err) {
        errorToast(err);
      }
    }, 180);
    input.addEventListener('input', run);
    dlg = formDialog('Yiyecek seç', h('div', { class: 'stack' }, input, list), {
      okText: 'Özel besin oluştur',
      onSubmit: () => { openCustomFoodDialog(item, input.value); return true; },
    });
    run();
    input.select();
  }

  function openCustomFoodDialog(item, presetName) {
    const f = {
      name: h('input', { required: true, minlength: '2', maxlength: '80', value: presetName || (item?.per100 ? '' : item?.name) || '' }),
      kcal: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '950', required: true }),
      protein: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      carbs: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      fat: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      portion_g: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '1' }),
      portion_label: h('input', { placeholder: 'ör. dilim, adet', maxlength: '30' }),
    };
    formDialog('Özel besin oluştur', h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, 'Değerleri paketin üzerindeki "100 g için" tablosundan girebilirsin. Bu besin sadece senin hesabında görünür.'),
      field('Besin adı', f.name),
      h('div', { class: 'form-grid' },
        field('Kalori (100 g)', f.kcal), field('Protein (g)', f.protein), field('Karbonhidrat (g)', f.carbs), field('Yağ (g)', f.fat),
        field('1 porsiyon (g)', f.portion_g), field('Porsiyon adı', f.portion_label))), {
      okText: 'Oluştur',
      async onSubmit() {
        try {
          const { food } = await api('/foods/custom', {
            method: 'POST',
            body: {
              name: f.name.value, kcal: parseNum(f.kcal.value), protein: parseNum(f.protein.value), carbs: parseNum(f.carbs.value),
              fat: parseNum(f.fat.value), portion_g: parseNum(f.portion_g.value), portion_label: f.portion_label.value || null,
            },
          });
          toast('Özel besin oluşturuldu');
          if (item) applyFood(item, food);
          else addItems([{ ...food, food_key: food.key }]);
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  function foodButton(f, onClick, action = '+ ekle') {
    const p = f.portions?.[0];
    return h('button', { class: 'result-item', type: 'button', onclick: onClick },
      h('div', { class: 'info' },
        h('div', { class: 'name' }, f.menu ? '⭐ ' : '', f.name,
          f.custom ? h('span', { class: 'badge', style: { marginLeft: '6px' } }, 'özel') : null,
          f.product ? h('span', { class: 'badge info', style: { marginLeft: '6px' }, title: `Barkod: ${f.barcode}` }, icon('scan-barcode'), 'ürün') : null),
        h('div', { class: 'small muted' }, `100 g: ${fmt0(f.per100.kcal)} kcal · P ${fmt1(f.per100.protein)} · K ${fmt1(f.per100.carbs)} · Y ${fmt1(f.per100.fat)}`,
          p ? ` · ${p.label} = ${fmt0(p.grams)} g` : '')),
      h('span', { class: 'badge' }, action));
  }

  /* ── Fotoğraf sekmesi ── */
  const photoPane = h('div', { class: 'camera-box' });
  const fileInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'sr-only', id: 'photo-file' });
  const galleryInput = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'photo-gallery' });
  const noteInput = h('input', { placeholder: 'İsteğe bağlı not: ör. "yarısını yedim", "yağsız pişti"', maxlength: '300' });
  let photoResult = h('div');

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return errorToast(new Error('Lütfen bir fotoğraf seçin.'));
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      state.photo = await prepareImage(img);
      photoResult = h('div');
      renderPhotoPane();
      if (ctx.aiEnabled) analyzePhoto();
    } catch (err) {
      errorToast(err);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  fileInput.addEventListener('change', onFile);
  galleryInput.addEventListener('change', onFile);

  async function openCamera(facing = 'environment') {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      fileInput.click();
      return;
    }
    try {
      state.facing = facing;
      state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      renderPhotoPane();
    } catch (err) {
      console.warn(err);
      toast(window.isSecureContext ? 'Kameraya erişilemedi; fotoğraf seçme penceresi açılıyor.' : 'Canlı kamera için HTTPS gerekli; telefonun kamera uygulaması açılıyor.', 'error');
      fileInput.click();
    }
  }

  // Telefonlarda yerel kamera uygulaması (HTTPS gerektirmez, daha kaliteli); masaüstünde canlı kamera
  function takePhoto() {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch || !navigator.mediaDevices?.getUserMedia) fileInput.click();
    else openCamera();
  }

  function stopCamera() {
    if (state.stream) for (const tr of state.stream.getTracks()) tr.stop();
    state.stream = null;
  }

  async function capture(video) {
    if (!video.videoWidth) return;
    state.photo = await prepareImage(video);
    stopCamera();
    photoResult = h('div');
    renderPhotoPane();
    if (ctx.aiEnabled) analyzePhoto();
  }

  async function analyzePhoto() {
    if (!state.photo) return;
    const preview = photoPane.querySelector('.photo-preview');
    preview?.append(h('div', { class: 'scan' }));
    photoResult.replaceChildren(loading('Yapay zeka tabağını inceliyor… (10-30 sn sürebilir)'));
    try {
      const res = await api('/ai/photo', { method: 'POST', body: { image: state.photo.full, note: noteInput.value } });
      if (!res.is_food || !res.items.length) {
        photoResult.replaceChildren(alertBox('warn', '🤔', 'Fotoğrafta yiyecek bulunamadı. Daha yakından ve aydınlık bir fotoğraf dene ya da yazarak ekle.'));
      } else {
        photoResult.replaceChildren(alertBox('good', '✅', h('b', {}, `${res.items.length} yiyecek bulundu. `), res.summary,
          h('div', { class: 'small', style: { marginTop: '4px' } }, 'Aşağıdaki listeden gram/porsiyonları kontrol edip düzeltebilirsin.')));
        addItems(res.items.map((it) => ({ ...it, source: 'photo' })));
      }
    } catch (err) {
      photoResult.replaceChildren(alertBox('danger', '⚠️', err.message));
    } finally {
      preview?.querySelector('.scan')?.remove();
    }
  }

  function renderPhotoPane() {
    if (photoSoon) {
      const go = (tab) => () => { state.tab = tab; renderTabs(); };
      photoPane.replaceChildren(h('div', { class: 'soon-card' },
        h('div', { class: 'empty-ico' }, icon('camera')),
        h('span', { class: 'badge info' }, 'Yakında'),
        h('h3', {}, 'Fotoğraftan kalori hesaplama yakında geliyor'),
        h('p', { class: 'small muted' }, 'Tabağının fotoğrafını çektiğinde yiyecekler ve gramajları otomatik bulunacak. Şimdilik yediklerini yazarak, arayarak ya da kayıtlı menülerinden ekleyebilirsin.'),
        h('div', { class: 'row', style: { justifyContent: 'center' } },
          h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: go('text') }, icon('keyboard'), 'Yazarak ekle'),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: go('menus') }, icon('bookmark'), 'Menülerim'))));
      return;
    }
    const parts = [];
    if (state.stream) {
      const video = h('video', { autoplay: true, playsinline: true, muted: true });
      video.srcObject = state.stream;
      parts.push(h('div', { class: 'video-wrap' }, video,
        h('div', { class: 'video-controls' },
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { stopCamera(); renderPhotoPane(); } }, 'Kapat'),
          h('button', { class: 'shutter', type: 'button', 'aria-label': 'Fotoğraf çek', onclick: () => capture(video) }),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCamera(state.facing === 'user' ? 'environment' : 'user'), 'aria-label': 'Kamerayı çevir' }, icon('refresh-cw')))));
    } else if (state.photo) {
      parts.push(h('div', { class: 'photo-preview' }, h('img', { src: state.photo.full, alt: 'Çekilen yemek fotoğrafı' })));
      parts.push(field('Not', noteInput));
      parts.push(h('div', { class: 'row' },
        ctx.aiEnabled ? h('button', { class: 'btn btn-primary', type: 'button', onclick: analyzePhoto }, icon('scan-line'), 'Tekrar analiz et') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => takePhoto() }, icon('camera'), 'Yeni fotoğraf'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { state.photo = null; photoResult = h('div'); renderPhotoPane(); } }, 'Fotoğrafı kaldır')));
      parts.push(photoResult);
    } else {
      parts.push(h('div', { class: 'camera-actions' },
        h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => takePhoto() }, icon('camera'), 'Fotoğraf çek'),
        h('label', { class: 'btn btn-lg', for: 'photo-gallery' }, icon('image'), 'Galeriden seç')));
      parts.push(h('p', { class: 'small muted' },
        'İpucu: Tabağı yukarıdan, iyi ışıkta ve tamamı görünecek şekilde çek. Yanına çatal/kaşık koymak gramaj tahminini iyileştirir.'));
    }
    photoPane.replaceChildren(...parts, fileInput, galleryInput);
  }

  /* ── Yazarak ekleme sekmesi ── */
  const textArea = h('textarea', {
    placeholder: isMenu
      ? 'Menünün malzemeleri ve miktarları. Örn: 50 gr yulaf, 200 ml süt, 1 adet muz\n(ya da: muz 100 gr, 1 tatlı kaşığı bal)'
      : 'Ne yedin? Örn: 2 dilim ekmek, 1 haşlanmış yumurta, 200 gr tavuk göğsü, 1 bardak çay\nYazım hatası olsa da olur: "rkmek", "yumrta"…',
    rows: '4',
  });
  const textBtn = h('button', { class: 'btn btn-primary', type: 'button' }, icon('sparkles'), 'Anla ve listeye ekle');
  const textInfo = h('div');
  async function parseText() {
    const text = textArea.value.trim();
    if (!text) return textArea.focus();
    textBtn.disabled = true;
    textInfo.replaceChildren(loading('Anlamaya çalışıyorum…'));
    try {
      const res = await api('/foods/parse', { method: 'POST', body: { text } });
      // menü oluştururken başka bir menü malzeme olamaz
      if (isMenu) res.items = res.items.filter((i) => !/^m\d+$/.test(i.food_key || ''));
      textInfo.replaceChildren();
      if (!res.items.length) {
        textInfo.replaceChildren(alertBox('warn', '🤔', 'Bir yiyecek bulamadım. Biraz daha açık yazmayı dene.'));
      } else {
        const corrected = res.items.filter((i) => i.corrected && i.food_key).length;
        const missing = res.items.filter((i) => !i.per100).length;
        textInfo.replaceChildren(alertBox(missing ? 'warn' : 'good', missing ? '⚠️' : '✅',
          `${res.items.length} yiyecek listeye eklendi.`,
          corrected ? ` ${corrected} tanesinin yazımı düzeltildi.` : '',
          missing ? ` ${missing} tanesi eşleşmedi — listeden seçebilir veya özel besin oluşturabilirsin.` : '',
          res.ai_used ? ' (Yapay zeka yardımıyla)' : '',
          res.ai_error ? h('div', { class: 'small' }, res.ai_error) : null));
        addItems(res.items);
        textArea.value = '';
      }
    } catch (err) {
      textInfo.replaceChildren(alertBox('danger', '⚠️', err.message));
    } finally {
      textBtn.disabled = false;
    }
  }
  textBtn.addEventListener('click', parseText);
  textArea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) parseText();
  });
  const textPane = h('div', { class: 'stack' },
    textArea,
    h('div', { class: 'row' }, textBtn, h('span', { class: 'small muted' }, 'Virgül, "ve" veya yeni satırla ayırabilirsin.')),
    textInfo);

  /* ── Arama sekmesi ── */
  const searchInput = h('input', { type: 'search', placeholder: 'Yiyecek ara… (ör. lahmacun, yoğurt)', autocomplete: 'off' });
  const searchList = h('div', { class: 'result-list' });
  const recentWrap = h('div', { class: 'stack', style: { gap: '8px', marginTop: '12px' } });
  const runSearch = debounce(async () => {
    const q = searchInput.value.trim();
    if (!q) return searchList.replaceChildren();
    // yazılan şey barkod numarasıysa doğrudan ürünü sor
    const digits = q.replace(/[\s-]/g, '');
    if (/^\d{8,14}$/.test(digits)) {
      searchList.replaceChildren(h('button', { class: 'result-item', type: 'button', onclick: () => lookupBarcode(digits) },
        h('div', { class: 'info' }, h('div', { class: 'name' }, icon('scan-barcode'), ' Barkodla ara: ', digits),
          h('div', { class: 'small muted' }, 'Paketli ürünün barkod numarası')),
        h('span', { class: 'badge' }, 'bul')));
      return;
    }
    try {
      const res = await api(`/foods/search?q=${encodeURIComponent(q)}`);
      searchList.replaceChildren(...(res.results.length
        ? res.results.map((f) => foodButton(f, () => { addItems([foodItem(f)]); toast(`${f.name} eklendi`); }))
        : [h('div', { class: 'empty small' }, 'Sonuç bulunamadı. ',
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCustomFoodDialog(null, q) }, icon('plus'), 'Özel besin oluştur'),
          ' ',
          h('button', { class: 'btn btn-sm', type: 'button', onclick: openScanner }, icon('scan-barcode'), 'Barkod okut'))]));
    } catch (err) {
      errorToast(err);
    }
  }, 180);
  searchInput.addEventListener('input', runSearch);
  const searchPane = h('div', {}, searchInput, searchList, recentWrap);
  api('/foods/recent').then(({ foods }) => {
    if (!foods.length) return;
    recentWrap.replaceChildren(h('div', { class: 'small muted' }, 'Sık yediklerin'),
      h('div', { class: 'chips' }, foods.map((f) => h('button', {
        class: 'chip', type: 'button',
        onclick: () => { addItems([{ ...f, food_key: f.key, grams: f.typical_grams || f.portions[0]?.grams }]); toast(`${f.name} eklendi`); },
      }, f.name))));
  }).catch(() => {});

  /* ── Barkod sekmesi ── */
  const barcodeInfo = h('div');
  const manualCode = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '16', placeholder: 'Barkod numarası (ör. 8690504017015)', 'aria-label': 'Barkod numarası' });
  const manualForm = h('form', { class: 'scan-manual' }, manualCode, h('button', { class: 'btn', type: 'submit' }, icon('search'), 'Bul'));
  manualForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = manualCode.value.replace(/\D/g, '');
    if (v) lookupBarcode(v);
    else manualCode.focus();
  });
  const barcodePane = h('div', { class: 'stack barcode-pane' },
    h('div', { class: 'barcode-hero' },
      h('span', { class: 'barcode-ico' }, icon('scan-barcode')),
      h('div', {},
        h('b', {}, 'Paketli ürünü barkodundan ekle'),
        h('p', { class: 'small muted' }, 'Ürünün arkasındaki çizgili barkodu kameraya göster; kalorisi ve besin değerleri kendiliğinden gelsin. Ürün bulunamazsa sadece listeden hangisi olduğunu seçersin.'))),
    h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => openScanner() }, icon('camera'), 'Kamerayı aç ve okut'),
    manualForm,
    barcodeInfo,
    h('p', { class: 'small muted' }, 'Ürün bilgileri: ', h('a', { href: 'https://world.openfoodfacts.org', target: '_blank', rel: 'noopener' }, 'Open Food Facts'), ' (açık veri) ve üyelerin eklediği ürünler.'));

  function openScanner() {
    openBarcodeScanner({ onCode: lookupBarcode });
  }

  let lookingUp = false;
  async function lookupBarcode(code) {
    if (lookingUp) return;
    lookingUp = true;
    barcodeInfo.replaceChildren(loading(`${code} aranıyor…`));
    try {
      const res = await api(`/foods/barcode/${encodeURIComponent(code)}`);
      barcodeInfo.replaceChildren();
      if (res.food) {
        addItems([foodItem(res.food)]);
        manualCode.value = '';
        toast(`${res.food.name} eklendi`);
        barcodeInfo.replaceChildren(alertBox('good', '', h('b', {}, res.food.name), ` listeye eklendi (100 g: ${fmt0(res.food.per100.kcal)} kcal).`,
          res.estimated ? ` Bu ürünün değerleri veritabanında yoktu; listedeki “${res.based_on}” ürününün değerleri kullanıldı.` : '',
          ' Miktarını aşağıdan ayarlayabilirsin.'));
      } else {
        openPickDialog(res);
      }
    } catch (err) {
      barcodeInfo.replaceChildren(alertBox('danger', '', err.message));
    } finally {
      lookingUp = false;
    }
  }

  /**
   * Barkodu bulunamayan ürün: kullanıcı sadece listeden hangi ürün olduğunu seçer,
   * kalori ve besin değerleri o üründen gelir. Eşleşme herkes için kaydedilir.
   */
  function openPickDialog(res) {
    const dlg = h('dialog', { class: 'modal' });
    const close = () => { dlg.close(); dlg.remove(); };
    const why = {
      not_found: 'Bu barkod ürün veritabanında yok.',
      no_nutrition: `${res.name ? `“${res.name}”` : 'Ürün'} bulundu ama kalori bilgisi yok.`,
      unavailable: res.message || 'Ürün veritabanına şu an ulaşılamadı.',
    }[res.reason] || 'Ürün bulunamadı.';
    const input = h('input', { type: 'search', placeholder: 'Ürünün adını yaz… (ör. eti browni, ülker gofret)', autocomplete: 'off', value: res.query || '' });
    const list = h('div', { class: 'result-list', style: { maxHeight: '46vh', overflowY: 'auto' } });
    let picking = false;
    async function pick(f) {
      if (picking) return;
      picking = true;
      try {
        const { food } = await api('/foods/products/link', { method: 'POST', body: { barcode: res.barcode, food_key: f.key, name: res.name || undefined } });
        close();
        addItems([foodItem(food)]);
        manualCode.value = '';
        toast(`${food.name} eklendi`);
        barcodeInfo.replaceChildren(alertBox('good', '', h('b', {}, food.name), ` listeye eklendi. Bu barkod artık “${f.name}” olarak tanınıyor; bir dahaki okutmada direkt gelir.`));
      } catch (err) {
        errorToast(err);
      } finally {
        picking = false;
      }
    }
    const show = (results) => list.replaceChildren(...(results.length
      ? results.map((f) => foodButton(f, () => pick(f), 'bu'))
      : [h('div', { class: 'empty small' }, 'Sonuç yok. Ürünün adını farklı yazmayı dene (ör. sadece markası ya da türü: "gofret", "cips").')]));
    const run = debounce(async () => {
      const q = input.value.trim();
      if (!q) return show(res.suggestions || []);
      try {
        const r = await api(`/foods/search?q=${encodeURIComponent(q)}`);
        show(r.results.filter((f) => !f.custom && !f.menu));
      } catch (err) {
        errorToast(err);
      }
    }, 180);
    input.addEventListener('input', run);
    dlg.append(h('div', { class: 'modal-body' },
      h('h2', {}, 'Bu hangi ürün?'),
      alertBox(res.reason === 'unavailable' ? 'warn' : 'info', '', why, ' Listeden ürünü seç; kalorisini ve besin değerlerini ben doldururum. Seçimin bu barkoda kaydedilir, bir dahaki okutmada herkes için direkt gelir.'),
      input,
      list,
      h('div', { class: 'modal-actions', style: { justifyContent: 'space-between', flexWrap: 'wrap' } },
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => { close(); openLabelDialog(res); } }, 'Listede yok, etiketten gireceğim'),
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Vazgeç'))));
    dlg.addEventListener('cancel', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    if (res.suggestions?.length && res.query) show(res.suggestions);
    else run();
    if (!window.matchMedia('(pointer: coarse)').matches) input.focus();
  }

  /** İsteğe bağlı: ürünü paketin üzerindeki değerlerle elle kaydetme */
  function openLabelDialog(res) {
    const f = {
      name: h('input', { required: true, minlength: '2', maxlength: '80', value: res.name || '', placeholder: 'ör. Browni Intense' }),
      brand: h('input', { maxlength: '40', placeholder: 'ör. Eti' }),
      kcal: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '950', required: true }),
      protein: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      carbs: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      fat: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '0', max: '100' }),
      package_g: h('input', { type: 'number', inputmode: 'decimal', step: 'any', min: '1', max: '5000', placeholder: 'ör. 45' }),
      liquid: h('input', { type: 'checkbox' }),
    };
    formDialog('Etiketten ekle', h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, 'Paketin arkasındaki besin değerleri tablosunda "100 g için" (içeceklerde 100 ml) yazan sütundaki değerleri gir. Kaydettiğin ürünü bu barkodu okutan herkes bulur.'),
      h('div', { class: 'form-grid' }, field('Ürün adı', f.name), field('Marka', f.brand)),
      h('div', { class: 'form-grid' },
        field('Kalori (100 g)', f.kcal), field('Protein (g)', f.protein), field('Karbonhidrat (g)', f.carbs), field('Yağ (g)', f.fat),
        field('Paket (g / ml)', f.package_g, 'Paketin üstündeki net miktar')),
      h('label', { class: 'check-row' }, f.liquid, 'Bu bir içecek (ml)')), {
      okText: 'Kaydet ve ekle',
      async onSubmit() {
        try {
          const { food } = await api('/foods/products', {
            method: 'POST',
            body: {
              barcode: res.barcode, name: f.name.value, brand: f.brand.value || undefined,
              kcal: parseNum(f.kcal.value), protein: parseNum(f.protein.value), carbs: parseNum(f.carbs.value), fat: parseNum(f.fat.value),
              package_g: parseNum(f.package_g.value), liquid: f.liquid.checked,
            },
          });
          addItems([foodItem(food)]);
          toast(`${food.name} kaydedildi ve eklendi`);
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
  }

  /* ── Menülerim sekmesi ── */
  const menusPane = h('div');
  function menuSummary(m) {
    return m.items.map((i) => `${i.name.replace(/\s*\(.*?\)/g, '')} ${i.portion_label && !/^\d+([.,]\d+)? g$/.test(i.portion_label) ? i.portion_label : `${fmt0(i.grams)} g`}`).join(' · ');
  }
  async function renderMenusPane() {
    menusPane.replaceChildren(loading('Menüler yükleniyor…'));
    try {
      const { menus } = await api('/menus');
      if (!menus.length) {
        menusPane.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'big' }, '⭐'),
          'Henüz kayıtlı menün yok. ', h('a', { href: '#/menuler' }, 'Menülerim'),
          ' sayfasından oluşturabilir ya da yediklerini listeye ekleyip "⭐ Menü olarak kaydet"e basabilirsin.'));
        return;
      }
      menusPane.replaceChildren(
        h('p', { class: 'small muted' }, 'Bir menüye dokun, tamamı tek kalem olarak eklensin. Porsiyonu aşağıdan değiştirebilir, 🧩 ile malzemelerine ayırabilirsin.'),
        h('div', { class: 'result-list' }, menus.map((m) => h('button', {
          class: 'result-item', type: 'button',
          onclick: () => {
            addItems([{ ...m.food, food_key: m.food.key, portion_label: '1 porsiyon' }]);
            toast(`${m.name} eklendi`);
          },
        },
        h('div', { class: 'info' },
          h('div', { class: 'name' }, '⭐ ', m.name),
          h('div', { class: 'small muted' }, menuSummary(m))),
        h('span', { class: 'badge' }, `${fmt0(m.totals.kcal)} kcal`)))),
        h('a', { href: '#/menuler', class: 'small', style: { display: 'inline-block', marginTop: '10px' } }, 'Menüleri düzenle →'));
    } catch (err) {
      menusPane.replaceChildren(alertBox('danger', '⚠️', err.message));
    }
  }

  /* ── sekmeler ── */
  const panes = { photo: photoPane, text: textPane, search: searchPane, barcode: barcodePane, menus: menusPane };
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const paneWrap = h('div');
  function renderTabs() {
    tabBar.replaceChildren(...TABS.map(([key, label, ico]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(state.tab === key), class: state.tab === key ? 'active' : '',
      onclick: () => {
        state.tab = key;
        if (key !== 'photo') stopCamera();
        renderTabs();
        if (key === 'barcode') openScanner();
      },
    }, icon(ico), label)));
    paneWrap.replaceChildren(panes[state.tab]);
    if (state.tab === 'photo') renderPhotoPane();
    if (state.tab === 'text') setTimeout(() => textArea.focus(), 0);
    if (state.tab === 'search') setTimeout(() => searchInput.focus(), 0);
    if (state.tab === 'menus') renderMenusPane();
  }

  /* ── menü yardımcıları ── */
  function isMenuItem(item) {
    return /^m\d+$/.test(item.food_key || '');
  }

  function cartPayload() {
    return state.cart.map((it) => ({
      food_key: it.food_key,
      name: it.name,
      grams: Math.round(it.grams * 10) / 10,
      portion_label: portionLabelOf(it),
      per100: it.food_key ? undefined : it.per100,
      source: it.source,
    }));
  }

  /** "1 su bardağı" × 2 → "2 su bardağı"; sayıyla başlamayan etiketler ölçeklenmez */
  function scaleLabel(label, factor) {
    if (!label || Math.abs(factor - 1) < 0.001) return label || null;
    const m = /^(\d+(?:[.,]\d+)?)\s+(.+)$/.exec(label);
    if (!m) return null;
    const n = Math.round(Number(m[1].replace(',', '.')) * factor * 100) / 100;
    return `${String(n).replace('.', ',')} ${m[2]}`;
  }

  /** Listedeki menüyü malzemelerine ayırır (porsiyona göre ölçekleyerek) */
  async function splitMenu(item) {
    try {
      const { menu: m } = await api(`/menus/${item.food_key.slice(1)}`);
      const factor = m.totals.grams > 0 ? item.grams / m.totals.grams : 1;
      const parts = m.items.map((i) => makeItem({
        food_key: i.food_key,
        name: i.name,
        grams: Math.round(i.grams * factor * 10) / 10,
        per100: i.per100,
        portions: i.portions,
        portion_label: scaleLabel(i.portion_label, factor),
        source: item.source,
        estimated: !i.food_key,
      }));
      state.cart.splice(state.cart.indexOf(item), 1, ...parts);
      renderCart();
      toast(`${m.name} malzemelerine ayrıldı`);
    } catch (err) {
      errorToast(err);
    }
  }

  function checkCart() {
    if (!state.cart.length) throw new Error('Liste boş.');
    if (state.cart.some((it) => !it.per100)) throw new Error('Eşleşmeyen kalemleri düzelt veya kaldır.');
  }

  /** Günlüğe eklenecek listeyi kayıtlı menü yapar */
  function saveCartAsMenu() {
    try {
      checkCart();
      if (state.cart.some(isMenuItem)) throw new Error('Listede kayıtlı bir menü var; önce 🧩 ile malzemelerine ayır.');
    } catch (err) {
      errorToast(err);
      return;
    }
    const kcal = state.cart.reduce((t, it) => t + (nutrients(it)?.kcal || 0), 0);
    const name = h('input', { required: true, maxlength: '60', placeholder: 'ör. Yulaflı kahvaltı' });
    formDialog('Menü olarak kaydet', h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, `${state.cart.length} malzeme · ${fmt0(kcal)} kcal. Kaydettikten sonra bir dahaki sefere "⭐ Menülerim" sekmesinden tek dokunuşla ekleyebilirsin.`),
      field('Menünün adı', name)), {
      okText: 'Kaydet',
      async onSubmit() {
        try {
          const { menu: saved } = await api('/menus', { method: 'POST', body: { name: name.value, items: cartPayload() } });
          toast(`⭐ "${saved.name}" menülerine kaydedildi`);
          if (state.tab === 'menus') renderMenusPane();
          return true;
        } catch (err) {
          errorToast(err);
          return false;
        }
      },
    });
    setTimeout(() => name.focus(), 50);
  }

  /* ── kaydet ── */
  async function save() {
    if (isMenu) return saveMenu();
    if (!state.cart.length) return;
    if (state.cart.some((it) => !it.per100)) return errorToast(new Error('Eşleşmeyen kalemleri düzelt veya kaldır.'));
    saveBtn.disabled = true;
    try {
      const hasPhoto = state.photo && state.cart.some((it) => it.source === 'photo' || !ctx.aiEnabled);
      const day = await api('/entries', {
        method: 'POST',
        body: {
          date: state.date,
          meal: state.meal,
          photo: hasPhoto ? state.photo.thumb : undefined,
          items: cartPayload(),
        },
      });
      const count = state.cart.length;
      toast(`${count} kalem ${mealInfo.label} bölümüne eklendi ✓`);
      state.cart = [];
      state.photo = null;
      stopCamera();
      onSaved(day);
    } catch (err) {
      errorToast(err);
      saveBtn.disabled = false;
    }
  }

  async function saveMenu() {
    const name = menuNameInput.value.trim();
    try {
      if (!name) {
        menuNameInput.focus();
        throw new Error('Menüye bir ad ver (ör. Yulaflı kahvaltı).');
      }
      checkCart();
    } catch (err) {
      errorToast(err);
      return;
    }
    saveBtn.disabled = true;
    try {
      const body = { name, items: cartPayload() };
      const res = menu ? await api(`/menus/${menu.id}`, { method: 'PUT', body }) : await api('/menus', { method: 'POST', body });
      toast(menu ? 'Menü güncellendi ✓' : `⭐ "${res.menu.name}" kaydedildi`);
      onMenuSaved?.(res.menu);
    } catch (err) {
      errorToast(err);
      saveBtn.disabled = false;
    }
  }

  const el = h('div', { class: 'add-panel' },
    h('div', { class: 'add-panel-head' },
      h('strong', {}, isMenu ? (menu ? `${menu.name} menüsünü düzenle` : 'Yeni menü') : `${mealInfo.label} bölümüne ekle`),
      h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => { stopCamera(); onCancel(); } }, icon('x'), 'Kapat')),
    isMenu ? h('div', { class: 'menu-name' }, field('Menünün adı', menuNameInput)) : null,
    tabBar, paneWrap, cartCard);
  renderTabs();
  if (menu) addItems(menu.items.map((i) => ({ ...i, estimated: !i.food_key })), { scroll: false });
  else renderCart();
  if (presetMenuId) {
    api(`/foods/item/m${presetMenuId}`)
      .then(({ food }) => addItems([{ ...food, food_key: food.key, portion_label: '1 porsiyon' }]))
      .catch(errorToast);
  }

  return { el, destroy: stopCamera };
}
