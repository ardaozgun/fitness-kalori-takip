/**
 * Uygulamanın giriş noktası.
 *  - Yerelde: `npm start` → http://localhost:3000
 *  - Vercel'de: bu dosyadaki varsayılan dışa aktarılan Express uygulaması tek bir fonksiyon olarak çalışır.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, databaseConfig } from './src/db.js';
import { createApp } from './src/create-app.js';
import { createAI, DEFAULT_MODEL } from './src/ai.js';
import { FOODS } from './src/foods-data.js';
import { createTelegramClient } from './src/telegram.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// .env dosyası varsa ortam değişkenlerini oradan oku (yerel geliştirme)
const envFile = path.join(here, '.env');
if (!process.env.VERCEL && fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') process.loadEnvFile(envFile);

const dbConfig = databaseConfig(process.env, here);
const db = () => openDatabase(dbConfig); // ilk istekte açılır; geçici hatada yeniden denenir
const ai = createAI({ model: process.env.AI_MODEL || DEFAULT_MODEL, foods: FOODS });
// Kullanıcı hesapları (giriş/kayıt) açık. Tek kullanıcılı, girişsiz kullanım için: LOGIN_REQUIRED=false
const loginRequired = process.env.LOGIN_REQUIRED !== 'false';
// Site yöneticisi: varsayılan olarak 1 numaralı üye (#001). İstenirse ADMIN_EMAILS=a@b.com,c@d.com ile belirlenir.
const adminEmails = (process.env.ADMIN_EMAILS || '').split(',');
// Telegram botu (isteğe bağlı): @BotFather'dan alınan token. Gece adım sorusu için Vercel Cron + CRON_SECRET.
const telegram = createTelegramClient({ token: process.env.TELEGRAM_BOT_TOKEN });
const telegramConfig = {
  token: process.env.TELEGRAM_BOT_TOKEN,
  webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET,
  cronSecret: process.env.CRON_SECRET,
  botUsername: process.env.TELEGRAM_BOT_USERNAME,
  timeZone: process.env.APP_TIMEZONE || 'Europe/Istanbul',
};
const app = createApp({ app: express(), db, ai, loginRequired, adminEmails, telegram, telegramConfig });

export default app;

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Kalori Takip çalışıyor → http://localhost:${port}`);
    console.log(`Veritabanı: ${dbConfig.error ? `HATA — ${dbConfig.error}` : dbConfig.remote ? 'Turso (uzak)' : dbConfig.url}`);
    console.log(loginRequired ? 'Giriş: AÇIK (kullanıcı hesapları)' : 'Giriş: KAPALI (tek kullanıcı modu) — açmak için LOGIN_REQUIRED ayarını kaldır');
    console.log(telegram.enabled ? 'Telegram botu: AÇIK' : 'Telegram botu: KAPALI (TELEGRAM_BOT_TOKEN yok)');
    console.log(ai.enabled
      ? `Fotoğraf analizi AÇIK (model: ${ai.model})`
      : 'Fotoğraf analizi KAPALI — açmak için ANTHROPIC_API_KEY ortam değişkenini ayarlayın.');
  });
}
