/** Fotoğrafı tarayıcıda küçültüp JPEG data URL'ye çevirir (sunucuya büyük dosya gitmesin). */
export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || 'image/')) {
      reject(new Error('Lütfen bir fotoğraf seç.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Fotoğraf açılamadı. Farklı bir fotoğraf dene (JPEG/PNG).'));
    };
    img.src = url;
  });
}

/** En uzun kenar maxSide olacak şekilde küçültür; boyut sınırını aşarsa kaliteyi düşürür */
export function toJpeg(img, maxSide, quality = 0.82, maxBytes = Infinity) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const hgt = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hgt;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, hgt);
  ctx.drawImage(img, 0, 0, w, hgt);
  let q = quality;
  let out = canvas.toDataURL('image/jpeg', q);
  while (out.length * 0.75 > maxBytes && q > 0.4) {
    q -= 0.08;
    out = canvas.toDataURL('image/jpeg', q);
  }
  return out;
}
