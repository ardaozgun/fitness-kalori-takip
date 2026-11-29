/**
 * Telegram Bot API istemcisi (bağımlılıksız). Token yoksa kapalıdır.
 * Testlerde aynı arayüzde sahte bir istemci verilir: { enabled, call(method, payload) }.
 */
export function createTelegramClient({ token, fetchImpl = globalThis.fetch } = {}) {
  const enabled = Boolean(token);
  async function call(method, payload = {}) {
    if (!enabled) throw new Error('Telegram botu ayarlanmamış (TELEGRAM_BOT_TOKEN yok).');
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) {
      const err = new Error(data?.description || `Telegram ${method} isteği başarısız (${res.status}).`);
      err.code = data?.error_code ?? res.status;
      throw err;
    }
    return data.result;
  }
  return { enabled, call };
}
