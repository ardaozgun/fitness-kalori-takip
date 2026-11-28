/**
 * Claude ile yemek fotoğrafı analizi ve serbest metin anlama.
 * ANTHROPIC_API_KEY tanımlı değilse bu özellikler kapalıdır; uygulamanın geri kalanı
 * (yazım hatasına dayanıklı yerel arama dahil) API anahtarı olmadan da çalışır.
 */
import Anthropic from '@anthropic-ai/sdk';
import { searchFoods } from './fuzzy.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const MATCH_THRESHOLD = 0.86;

export class AIError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const NUTRIENT_PROPS = {
  kcal_per_100g: { type: 'number', description: 'Hazırlandığı hâliyle 100 g başına kcal' },
  protein_per_100g: { type: 'number' },
  carbs_per_100g: { type: 'number' },
  fat_per_100g: { type: 'number' },
  fiber_per_100g: { type: 'number' },
};

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    name_tr: { type: 'string', description: 'Yiyeceğin Türkçe adı; referans listesinde varsa oradaki ad birebir' },
    estimated_grams: { type: 'number', description: 'Yenilebilir kısmın tahmini gramı' },
    portion_description: { type: 'string', description: 'Örn. "1 dilim", "1 kase", "2 adet"' },
    confidence: { type: 'number', description: '0 ile 1 arası güven' },
    ...NUTRIENT_PROPS,
  },
  required: ['name_tr', 'estimated_grams', 'portion_description', 'confidence', ...Object.keys(NUTRIENT_PROPS)],
  additionalProperties: false,
};

const PHOTO_SCHEMA = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean', description: 'Fotoğrafta yiyecek/içecek var mı' },
    summary: { type: 'string', description: 'Tabağın kısa Türkçe açıklaması' },
    items: { type: 'array', items: ITEM_SCHEMA },
  },
  required: ['is_food', 'summary', 'items'],
  additionalProperties: false,
};

const TEXT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          original_text: { type: 'string', description: 'Kullanıcının bu yiyecek için yazdığı parça' },
          ...ITEM_SCHEMA.properties,
        },
        required: ['original_text', ...ITEM_SCHEMA.required],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

function systemPrompt(foods) {
  const reference = foods.map((f) => `- ${f.name}`).join('\n');
  return `Türkçe bir kalori takip uygulamasının beslenme asistanısın. Kullanıcıların çoğu Türkiye'de yaşıyor; yemekleri Türk mutfağı ağırlıklıdır.

Görevin yenen yiyecekleri tek tek tespit etmek, her birinin yenilebilir kısmının gramını tahmin etmek ve 100 g başına besin değerlerini vermektir.

Kurallar:
- Bir yiyecek aşağıdaki referans listesindeki bir besinle örtüşüyorsa name_tr alanına o adı birebir yaz. Örtüşmüyorsa yaygın Türkçe adını yaz.
- Gram tahmininde tabak (yemek tabağı ~26 cm), kase, bardak, çatal-kaşık gibi ölçek ipuçlarını kullan. Kemik, kabuk ve çekirdek gibi yenmeyen kısımları dahil etme.
- Besin değerleri, yiyeceğin hazırlandığı hâline (pişirme yağı, sos dahil) göre 100 g başına olmalı.
- Aynı tabaktaki ayrı bileşenleri (ör. pilav ve üstündeki tavuk, yanındaki salata) ayrı kalemler olarak listele; tek bir karışık yemekse (ör. karnıyarık) tek kalem yeterlidir.
- Emin olmadığın tahminlerde confidence değerini düşük tut; uydurma kalem ekleme.
- Yazım hatalı metinleri doğru yiyeceğe eşle (ör. "rkmek" → Ekmek, "yogrt" → Yoğurt).

Referans besinler:
${reference}`;
}

export function isAIConfigured(env = process.env) {
  return Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
}

const clamp = (v, min, max) => (Number.isFinite(v) ? Math.min(Math.max(v, min), max) : min);

/** Claude kalemlerini yerel veritabanıyla eşleştirir; eşleşme yoksa tahmini değerleri kullanır. */
export function mapItemsToFoods(items, foods) {
  return items.map((it) => {
    const grams = Math.round(clamp(it.estimated_grams, 1, 3000));
    const best = searchFoods(it.name_tr, foods, { limit: 1 })[0];
    if (best && best.score >= MATCH_THRESHOLD) {
      return {
        food_key: best.food.key,
        name: best.food.name,
        grams,
        portion_label: it.portion_description || null,
        confidence: clamp(it.confidence, 0, 1),
        estimated: false,
        original_text: it.original_text,
        per100: best.food.per100,
        portions: best.food.portions,
      };
    }
    return {
      food_key: null,
      name: String(it.name_tr || 'Bilinmeyen yiyecek').slice(0, 80),
      grams,
      portion_label: it.portion_description || null,
      confidence: clamp(it.confidence, 0, 1),
      estimated: true,
      original_text: it.original_text,
      per100: sanitizePer100({
        kcal: it.kcal_per_100g,
        protein: it.protein_per_100g,
        carbs: it.carbs_per_100g,
        fat: it.fat_per_100g,
        fiber: it.fiber_per_100g,
      }),
      portions: [],
    };
  });
}

export function sanitizePer100(p = {}) {
  const r = (v) => Math.round(v * 10) / 10;
  return {
    kcal: r(clamp(Number(p.kcal), 0, 950)),
    protein: r(clamp(Number(p.protein), 0, 100)),
    carbs: r(clamp(Number(p.carbs), 0, 100)),
    fat: r(clamp(Number(p.fat), 0, 100)),
    fiber: r(clamp(Number(p.fiber), 0, 100)),
  };
}

/**
 * @param {{client?: Anthropic, model?: string, foods: Array}} opts
 */
export function createAI({ client, model = DEFAULT_MODEL, foods }) {
  const enabled = Boolean(client) || isAIConfigured();
  const api = client || (enabled ? new Anthropic({ timeout: 90_000, maxRetries: 2 }) : null);
  const system = [{ type: 'text', text: systemPrompt(foods), cache_control: { type: 'ephemeral' } }];

  async function call({ content, schema, effort }) {
    if (!api) throw new AIError('Yapay zeka özelliği kapalı: sunucuda ANTHROPIC_API_KEY tanımlı değil.', 503);
    let response;
    try {
      response = await api.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content }],
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new AIError('Yapay zeka API anahtarı geçersiz.', 503);
      if (err instanceof Anthropic.RateLimitError) throw new AIError('Yapay zeka şu an yoğun, lütfen biraz sonra tekrar deneyin.', 429);
      if (err instanceof Anthropic.BadRequestError) throw new AIError('Yapay zeka isteği reddedildi (görsel çok büyük veya geçersiz olabilir).', 400);
      if (err instanceof Anthropic.APIError) throw new AIError(`Yapay zeka servisi hata verdi (${err.status ?? 'bağlantı'}).`, 502);
      throw err;
    }
    if (response.stop_reason === 'refusal') throw new AIError('Yapay zeka bu isteği işleyemedi.', 422);
    if (response.stop_reason === 'max_tokens') throw new AIError('Yapay zeka yanıtı yarım kaldı, lütfen tekrar deneyin.', 502);
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      return JSON.parse(text);
    } catch {
      throw new AIError('Yapay zeka yanıtı okunamadı, lütfen tekrar deneyin.', 502);
    }
  }

  return {
    enabled,
    model,

    /**
     * @param {{data: string, mediaType: string, note?: string, matchFoods?: Array}} image base64 (önekten arındırılmış)
     *   matchFoods: eşleştirmede kullanılacak liste (kullanıcının özel besinleri dahil)
     */
    async analyzePhoto({ data, mediaType, note, matchFoods = foods }) {
      const result = await call({
        effort: 'medium',
        schema: PHOTO_SCHEMA,
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
          {
            type: 'text',
            text: `Bu fotoğraftaki yiyecek ve içecekleri tespit et; her birinin gramını ve 100 g besin değerlerini ver.${note ? `\nKullanıcının notu: ${note.slice(0, 300)}` : ''}`,
          },
        ],
      });
      return {
        is_food: Boolean(result.is_food),
        summary: String(result.summary || ''),
        items: result.is_food ? mapItemsToFoods(result.items || [], matchFoods) : [],
      };
    },

    async parseText(text, matchFoods = foods) {
      const result = await call({
        effort: 'low',
        schema: TEXT_SCHEMA,
        content: `Kullanıcı yediklerini şöyle yazdı (yazım hataları olabilir):\n"""${text.slice(0, 1500)}"""\nHer yiyeceği ayrı kalem olarak çıkar. Miktar belirtilmemişse tek, standart bir porsiyon varsay.`,
      });
      return mapItemsToFoods(result.items || [], matchFoods);
    },
  };
}
