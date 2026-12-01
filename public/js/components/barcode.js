/**
 * Barkod okuyucu: kamerayla canlı okuma, fotoğraftan okuma ve elle numara girişi.
 *  - Tarayıcıda yerleşik BarcodeDetector varsa (Android Chrome) onu kullanır,
 *    yoksa (iPhone Safari, masaüstü) ZXing kütüphanesini (/vendor/zxing.min.js) yalnızca gerektiğinde yükler.
 *  - Desteklenen barkodlar: EAN-13, EAN-8, UPC-A (marketteki ürünlerin çizgili barkodları).
 */
import { h, icon, toast } from '../ui.js';

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a'];
const SCAN_EVERY_MS = 140;

let zxingPromise = null;
function loadZxing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (!zxingPromise) {
    zxingPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/zxing.min.js';
      s.async = true;
      s.onload = () => (window.ZXing ? resolve(window.ZXing) : reject(new Error('Barkod okuyucu yüklenemedi.')));
      s.onerror = () => {
        zxingPromise = null;
        s.remove();
        reject(new Error('Barkod okuyucu yüklenemedi. İnternet bağlantını kontrol et.'));
      };
      document.head.append(s);
    });
  }
  return zxingPromise;
}

/** Yerleşik BarcodeDetector (varsa) → (kaynak) => Promise<string|null> */
async function nativeDetector() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return null;
    const detector = new window.BarcodeDetector({ formats });
    return async (source) => {
      const found = await detector.detect(source);
      return found.find((b) => /^\d{8,14}$/.test(b.rawValue))?.rawValue || null;
    };
  } catch {
    return null;
  }
}

/** ZXing tabanlı çözücü → (canvas) => string|null */
async function zxingDecoder() {
  const ZX = await loadZxing();
  const hints = new Map();
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A]);
  hints.set(ZX.DecodeHintType.TRY_HARDER, true);
  // yalnızca çizgili (1B) barkod okuyucusu; MultiFormatReader her boş karede konsola uyarı yazıyor
  const reader = new ZX.MultiFormatOneDReader(hints);
  return (canvas) => {
    for (const Binarizer of [ZX.HybridBinarizer, ZX.GlobalHistogramBinarizer]) {
      try {
        const bitmap = new ZX.BinaryBitmap(new Binarizer(new ZX.HTMLCanvasElementLuminanceSource(canvas)));
        const text = reader.decode(bitmap, hints).getText();
        if (/^\d{8,14}$/.test(text)) return text;
      } catch { /* bu karede barkod yok */ } finally {
        reader.reset();
      }
    }
    return null;
  };
}

/** Görüntüyü (video/resim) en uzun kenarı maxSide olacak şekilde tuvale çizer */
function drawScaled(source, maxSide, canvas = document.createElement('canvas')) {
  const w = source.videoWidth || source.naturalWidth || source.width;
  const hgt = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.min(1, maxSide / Math.max(w, hgt));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(hgt * scale));
  const c2d = canvas.getContext('2d', { willReadFrequently: true });
  c2d.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** UPC-A (12 hane) → EAN-13 */
const normalizeCode = (code) => (code.length === 12 ? `0${code}` : code);

/** Seçilen fotoğraftaki barkodu okur; bulamazsa null */
export async function decodeImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Fotoğraf açılamadı.'));
      el.src = url;
    });
    const native = await nativeDetector();
    if (native) {
      const code = await native(drawScaled(img, 1600)).catch(() => null);
      if (code) return normalizeCode(code);
    }
    const decode = await zxingDecoder();
    for (const side of [1200, 1800, 800]) {
      const code = decode(drawScaled(img, side));
      if (code) return normalizeCode(code);
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Barkod okutma penceresi. Okunan ya da yazılan barkodla onCode çağrılır.
 * @param {{onCode:(code:string)=>void, title?:string}} opts
 */
export function openBarcodeScanner({ onCode, title = 'Barkod okut' }) {
  const dlg = h('dialog', { class: 'modal scan-modal' });
  const video = h('video', { playsinline: '', muted: '', autoplay: '', 'aria-label': 'Kamera görüntüsü' });
  video.muted = true;
  const status = h('div', { class: 'scan-status', role: 'status' }, 'Kamera açılıyor…');
  const viewport = h('div', { class: 'scan-view' }, video, h('div', { class: 'scan-frame' }, h('span', { class: 'scan-laser' })));
  const fileInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'sr-only' });
  const manual = h('input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '16', placeholder: 'ör. 8690504017015',
    'aria-label': 'Barkod numarası', pattern: '[0-9 ]*',
  });
  let stream = null;
  let timer = null;
  let closed = false;
  let lastRead = null;

  function stop() {
    clearTimeout(timer);
    timer = null;
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    video.srcObject = null;
  }
  function close() {
    if (closed) return;
    closed = true;
    stop();
    if (dlg.open) dlg.close();
    dlg.remove();
  }
  function finish(code) {
    const clean = normalizeCode(String(code).replace(/\D/g, ''));
    if (!/^\d{8}$|^\d{13,14}$/.test(clean)) {
      toast('Barkod 8 veya 13 haneli olmalı.', 'error');
      return;
    }
    navigator.vibrate?.(60);
    close();
    onCode(clean);
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      viewport.hidden = true;
      status.textContent = window.isSecureContext
        ? 'Bu tarayıcı canlı kamerayı desteklemiyor. Fotoğraf çekip okutabilir ya da numarayı yazabilirsin.'
        : 'Canlı kamera için güvenli bağlantı (https) gerekli. Fotoğraf çekip okutabilir ya da numarayı yazabilirsin.';
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (closed) return stop();
      video.srcObject = stream;
      await video.play().catch(() => {});
      // destekleyen telefonlarda yakından odaklanmayı iste
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() || {};
      if (caps.focusMode?.includes?.('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      status.textContent = 'Barkodu çerçevenin içine hizala…';
      scanLoop();
    } catch (err) {
      viewport.hidden = true;
      status.textContent = err?.name === 'NotAllowedError'
        ? 'Kamera izni verilmedi. Tarayıcı ayarlarından kamera iznini açabilir, fotoğraf çekip okutabilir ya da numarayı yazabilirsin.'
        : 'Kamera açılamadı. Fotoğraf çekip okutabilir ya da numarayı yazabilirsin.';
    }
  }

  async function scanLoop() {
    let decode;
    let native = await nativeDetector();
    if (!native) {
      try {
        decode = await zxingDecoder();
      } catch (err) {
        status.textContent = err.message;
        return;
      }
    }
    const canvas = document.createElement('canvas');
    const tick = async () => {
      if (closed || !stream) return;
      if (video.readyState >= 2 && video.videoWidth) {
        let code = null;
        try {
          code = native ? await native(video) : decode(drawScaled(video, 960, canvas));
        } catch {
          // yerleşik okuyucu hata verirse ZXing'e geç
          if (native) {
            native = null;
            decode = await zxingDecoder().catch(() => null);
            if (!decode) return;
          }
        }
        if (code) {
          // yanlış okumaya karşı: aynı numara art arda iki kez okunursa kabul et
          if (lastRead && lastRead.code === code && Date.now() - lastRead.at < 2500) return finish(code);
          lastRead = { code, at: Date.now() };
          status.textContent = `Okunuyor: ${code}…`;
        }
      }
      if (!closed) timer = setTimeout(tick, SCAN_EVERY_MS);
    };
    tick();
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    status.textContent = 'Fotoğraf inceleniyor…';
    try {
      const code = await decodeImageFile(file);
      if (code) finish(code);
      else status.textContent = 'Fotoğrafta barkod bulunamadı. Barkoda daha yakından, net ve düz bir fotoğraf çek ya da numarayı yaz.';
    } catch (err) {
      status.textContent = err.message;
    }
  });

  const manualForm = h('form', { class: 'scan-manual' },
    manual,
    h('button', { class: 'btn btn-primary', type: 'submit' }, icon('search'), 'Bul'));
  manualForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = manual.value.replace(/\D/g, '');
    if (!v) return manual.focus();
    finish(v);
  });

  dlg.append(h('div', { class: 'modal-body' },
    h('div', { class: 'scan-head' },
      h('h2', {}, title),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Kapat', title: 'Kapat', onclick: close }, icon('x'))),
    viewport,
    status,
    h('div', { class: 'row scan-actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, icon('camera'), 'Fotoğraftan oku'),
      fileInput),
    h('div', { class: 'small muted' }, 'Kamera çalışmazsa barkodun altındaki numarayı yaz:'),
    manualForm));
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  document.body.append(dlg);
  dlg.showModal();
  startCamera();
  return { close };
}
