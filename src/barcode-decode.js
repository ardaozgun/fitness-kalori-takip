/**
 * Fotoğraftaki (JPEG) ürün barkodunu sunucuda okur — Telegram botuna gönderilen fotoğraflar için.
 * EAN-13, EAN-8 ve UPC-A desteklenir. Okunamazsa null döner.
 */
import ZX from '@zxing/library';
import jpeg from 'jpeg-js';

const FORMATS = [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A];

// Yalnızca çizgili (1B) barkod okuyucusu: MultiFormatReader her başarısız denemede konsola uyarı yazıyor
const HINTS = new Map([[ZX.DecodeHintType.POSSIBLE_FORMATS, FORMATS], [ZX.DecodeHintType.TRY_HARDER, true]]);
const makeReader = () => new ZX.MultiFormatOneDReader(HINTS);

/** RGBA → gri tonlama; en uzun kenar maxSide olacak şekilde küçültür */
function toLuminance({ data, width, height }, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const hgt = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(w * hgt);
  for (let y = 0; y < hgt; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const i = (sy * width + sx) * 4;
      out[y * w + x] = (data[i] * 306 + data[i + 1] * 601 + data[i + 2] * 117) >> 10;
    }
  }
  return { lum: out, w, h: hgt };
}

/** 90° döndürür (dikey çekilmiş barkodlar için) */
function rotate90({ lum, w, h }) {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = lum[y * w + x];
  return { lum: out, w: h, h: w };
}

function tryDecode(reader, { lum, w, h }) {
  for (const Binarizer of [ZX.HybridBinarizer, ZX.GlobalHistogramBinarizer]) {
    try {
      const bitmap = new ZX.BinaryBitmap(new Binarizer(new ZX.RGBLuminanceSource(lum, w, h)));
      const text = reader.decode(bitmap, HINTS).getText();
      if (/^\d{8,14}$/.test(text)) return text.length === 12 ? `0${text}` : text;
    } catch { /* bu denemede barkod yok */ } finally {
      reader.reset();
    }
  }
  return null;
}

/**
 * @param {Buffer} buffer JPEG verisi
 * @returns {string|null} barkod numarası
 */
export function decodeBarcodeFromJpeg(buffer) {
  let image;
  try {
    image = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 30, maxMemoryUsageInMB: 256 });
  } catch {
    return null;
  }
  const reader = makeReader();
  for (const side of [1280, 800, 1800]) {
    const base = toLuminance(image, side);
    const code = tryDecode(reader, base) || tryDecode(reader, rotate90(base));
    if (code) return code;
  }
  return null;
}
