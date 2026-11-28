import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './src/db.js';
import { createApp } from './src/app.js';
import { createAI, DEFAULT_MODEL } from './src/ai.js';
import { FOODS } from './src/foods-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// .env dosyası varsa ortam değişkenlerini oradan oku (Node 20.12+)
const envFile = path.join(here, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') process.loadEnvFile(envFile);
const dbFile = process.env.DB_FILE || path.join(here, 'data', 'kalori.db');
const port = Number(process.env.PORT) || 3000;

const db = openDatabase(dbFile);
const ai = createAI({ model: process.env.AI_MODEL || DEFAULT_MODEL, foods: FOODS });
const app = createApp({ db, ai });

app.listen(port, () => {
  console.log(`Kalori Takip çalışıyor → http://localhost:${port}`);
  console.log(`Veritabanı: ${dbFile}`);
  console.log(ai.enabled
    ? `Fotoğraf analizi AÇIK (model: ${ai.model})`
    : 'Fotoğraf analizi KAPALI — açmak için ANTHROPIC_API_KEY ortam değişkenini ayarlayın.');
});
