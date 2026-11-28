import { api } from '../api.js';
import {
  h, mount, field, segmented, MEALS, mealForNow, todayStr, fmt0, fmt1, toast, errorToast, alertBox,
  debounce, formDialog, parseNum, loading,
} from '../ui.js';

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

/* ──────────────────────────── Sayfa ─────────────────────────── */

export async function render(root, ctx) {
  const state = {
    date: ctx.params.date || todayStr(),
    meal: MEALS.some((m) => m.key === ctx.params.meal) ? ctx.params.meal : mealForNow(),
    mealTouched: Boolean(ctx.params.meal),
    tab: ['photo', 'text', 'search'].includes(ctx.params.tab) ? ctx.params.tab : 'photo',
    cart: [],
    photo: null, // { full, thumb }
    stream: null,
  };

  /* ── üst kontroller ── */
  const dateInput = h('input', { type: 'date', value: state.date, max: todayStr(), onchange: (e) => { state.date = e.target.value || todayStr(); } });
  const mealSeg = segmented(MEALS.map((m) => ({ value: m.key, label: `${m.emoji} ${m.label.replace(' yemeği', '')}` })), state.meal, (v) => {
    state.meal = v;
    state.mealTouched = true;
  });

  /* ── sepet ── */
  const cartList = h('div', { class: 'cart' });
  const cartTotal = h('div');
  const saveBtn = h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: save }, '✓ Günlüğe kaydet');
  const cartCard = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Eklenecekler'),
      h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => { state.cart = []; renderCart(); } }, 'Temizle')),
    cartList,
    h('div', { class: 'sticky-save', style: { marginTop: '12px' } }, cartTotal));

  function addItems(items) {
    for (const it of items) state.cart.push(makeItem(it));
    renderCart();
    cartCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderCart() {
    if (!state.cart.length) {
      cartList.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'big' }, '🍽️'),
        'Fotoğraf çek, yazarak anlat ya da listeden seç — yediklerin burada toplanır. Gram ve porsiyonları buradan düzeltebilirsin.'));
      cartTotal.replaceChildren();
      return;
    }
    cartList.replaceChildren(...state.cart.map(itemView));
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
            item.estimated ? h('span', { class: 'badge warn' }, 'tahmini') : null,
            item.corrected && item.per100 && item.source === 'manual' ? h('span', { class: 'badge good' }, 'düzeltildi') : null),
          notes),
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: 'Değiştir', onclick: () => openSearchDialog(item) }, '🔁'),
        h('button', {
          class: 'btn btn-sm btn-ghost btn-danger', type: 'button', title: 'Kaldır', 'aria-label': `${item.name} kaldır`,
          onclick: () => { state.cart = state.cart.filter((x) => x !== item); renderCart(); },
        }, '✕')),
      item.per100
        ? h('div', { class: 'amount-row' }, qtyInput, unitSelect, kcalEl)
        : h('div', { class: 'row' },
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openSearchDialog(item) }, '🔍 Listeden seç'),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCustomFoodDialog(item) }, '➕ Özel besin oluştur')),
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

  function foodButton(f, onClick) {
    const p = f.portions?.[0];
    return h('button', { class: 'result-item', type: 'button', onclick: onClick },
      h('div', { class: 'info' },
        h('div', { class: 'name' }, f.name, f.custom ? h('span', { class: 'badge', style: { marginLeft: '6px' } }, 'özel') : null),
        h('div', { class: 'small muted' }, `100 g: ${fmt0(f.per100.kcal)} kcal · P ${fmt1(f.per100.protein)} · K ${fmt1(f.per100.carbs)} · Y ${fmt1(f.per100.fat)}`,
          p ? ` · ${p.label} = ${fmt0(p.grams)} g` : '')),
      h('span', { class: 'badge' }, '+ ekle'));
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
    const parts = [];
    if (!ctx.aiEnabled) {
      parts.push(alertBox('warn', 'ℹ️', h('b', {}, 'Otomatik fotoğraf tanıma kapalı. '),
        'Yöneticinin sunucuda ANTHROPIC_API_KEY ayarlaması gerekiyor. Yine de fotoğraf çekip yiyecekleri yazarak ekleyebilirsin; fotoğraf günlüğüne kaydedilir.'));
    }
    if (state.stream) {
      const video = h('video', { autoplay: true, playsinline: true, muted: true });
      video.srcObject = state.stream;
      parts.push(h('div', { class: 'video-wrap' }, video,
        h('div', { class: 'video-controls' },
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { stopCamera(); renderPhotoPane(); } }, 'Kapat'),
          h('button', { class: 'shutter', type: 'button', 'aria-label': 'Fotoğraf çek', onclick: () => capture(video) }),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCamera(state.facing === 'user' ? 'environment' : 'user') }, '🔄'))));
    } else if (state.photo) {
      parts.push(h('div', { class: 'photo-preview' }, h('img', { src: state.photo.full, alt: 'Çekilen yemek fotoğrafı' })));
      parts.push(field('Not', noteInput));
      parts.push(h('div', { class: 'row' },
        ctx.aiEnabled ? h('button', { class: 'btn btn-primary', type: 'button', onclick: analyzePhoto }, '🔍 Tekrar analiz et') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => takePhoto() }, '📷 Yeni fotoğraf'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { state.photo = null; photoResult = h('div'); renderPhotoPane(); } }, 'Fotoğrafı kaldır')));
      parts.push(photoResult);
    } else {
      parts.push(h('div', { class: 'camera-actions' },
        h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => takePhoto() }, '📷 Fotoğraf çek'),
        h('label', { class: 'btn btn-lg', for: 'photo-gallery' }, '🖼️ Galeriden seç')));
      parts.push(h('p', { class: 'small muted' },
        'İpucu: Tabağı yukarıdan, iyi ışıkta ve tamamı görünecek şekilde çek. Yanına çatal/kaşık koymak gramaj tahminini iyileştirir.'));
    }
    photoPane.replaceChildren(...parts, fileInput, galleryInput);
  }

  /* ── Yazarak ekleme sekmesi ── */
  const textArea = h('textarea', {
    placeholder: 'Ne yedin? Örn: 2 dilim ekmek, 1 haşlanmış yumurta, 200 gr tavuk göğsü, 1 bardak çay\nYazım hatası olsa da olur: "rkmek", "yumrta"…',
    rows: '4',
  });
  const textBtn = h('button', { class: 'btn btn-primary', type: 'button' }, '✨ Anla ve listeye ekle');
  const textInfo = h('div');
  async function parseText() {
    const text = textArea.value.trim();
    if (!text) return textArea.focus();
    textBtn.disabled = true;
    textInfo.replaceChildren(loading('Anlamaya çalışıyorum…'));
    try {
      const res = await api('/foods/parse', { method: 'POST', body: { text } });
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
        if (res.meal && !state.mealTouched) {
          state.meal = res.meal;
          mealSeg.setValue(res.meal);
        }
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
    try {
      const res = await api(`/foods/search?q=${encodeURIComponent(q)}`);
      searchList.replaceChildren(...(res.results.length
        ? res.results.map((f) => foodButton(f, () => { addItems([{ ...f, food_key: f.key }]); toast(`${f.name} eklendi`); }))
        : [h('div', { class: 'empty small' }, 'Sonuç bulunamadı. ',
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCustomFoodDialog(null, q) }, '➕ Özel besin oluştur'))]));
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

  /* ── sekmeler ── */
  const panes = { photo: photoPane, text: textPane, search: searchPane };
  const tabBar = h('div', { class: 'tabs', role: 'tablist' });
  const paneWrap = h('div');
  function renderTabs() {
    tabBar.replaceChildren(...[
      ['photo', '📷 Fotoğraf'],
      ['text', '✍️ Yazarak'],
      ['search', '🔍 Ara'],
    ].map(([key, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(state.tab === key), class: state.tab === key ? 'active' : '',
      onclick: () => {
        state.tab = key;
        if (key !== 'photo') stopCamera();
        renderTabs();
      },
    }, label)));
    paneWrap.replaceChildren(panes[state.tab]);
    if (state.tab === 'photo') renderPhotoPane();
    if (state.tab === 'text') setTimeout(() => textArea.focus(), 0);
    if (state.tab === 'search') setTimeout(() => searchInput.focus(), 0);
  }

  /* ── kaydet ── */
  async function save() {
    if (!state.cart.length) return;
    if (state.cart.some((it) => !it.per100)) return errorToast(new Error('Eşleşmeyen kalemleri düzelt veya kaldır.'));
    saveBtn.disabled = true;
    try {
      const hasPhoto = state.photo && state.cart.some((it) => it.source === 'photo' || !ctx.aiEnabled);
      await api('/entries', {
        method: 'POST',
        body: {
          date: state.date,
          meal: state.meal,
          photo: hasPhoto ? state.photo.thumb : undefined,
          items: state.cart.map((it) => ({
            food_key: it.food_key,
            name: it.name,
            grams: Math.round(it.grams * 10) / 10,
            portion_label: portionLabelOf(it),
            per100: it.food_key ? undefined : it.per100,
            source: it.source,
          })),
        },
      });
      toast(`${state.cart.length} kalem günlüğe eklendi ✓`);
      state.cart = [];
      state.photo = null;
      photoResult = h('div');
      renderCart();
      if (state.tab === 'photo') renderPhotoPane();
      ctx.navigate(`/gunluk?date=${state.date}`);
    } catch (err) {
      errorToast(err);
      saveBtn.disabled = false;
    }
  }

  mount(root,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Kalori Hesapla'),
        h('p', { class: 'muted' }, 'Fotoğrafını çek ya da yediklerini yaz; kalorisini ve makrolarını biz hesaplayalım.'))),
    h('div', { class: 'stack' },
      h('div', { class: 'card' },
        h('div', { class: 'add-controls' }, field('Tarih', dateInput), field('Öğün', mealSeg))),
      h('div', { class: 'card' }, tabBar, paneWrap),
      cartCard));
  renderTabs();
  renderCart();

  return () => stopCamera();
}
