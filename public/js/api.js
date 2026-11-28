/** Sunucu API'si için küçük fetch sarmalayıcı. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* boş yanıt */
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
    if (res.status === 413) throw new ApiError(413, 'Gönderilen fotoğraf/veri çok büyük. Daha küçük bir fotoğraf deneyin.');
    throw new ApiError(res.status, data?.error || `İstek başarısız (${res.status}).`);
  }
  return data;
}
