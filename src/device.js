/**
 * Tarayıcının User-Agent bilgisinden (ve varsa tarayıcının bildirdiği model bilgisinden)
 * okunur bir cihaz etiketi üretir: "📱 iPhone · iOS 18.1 · Safari", "💻 Windows · Chrome".
 */

const BRAND_BY_MODEL = [
  [/^SM-|Galaxy|Samsung/i, 'Samsung'],
  [/^(Redmi|POCO|M\d{4}|2\d{3}[A-Z0-9]{4,})|Xiaomi|Mi \d/i, 'Xiaomi'],
  [/HUAWEI|^(ANE|ELE|VOG|LYA|NOH|JAD|ABR|ALN|BRA|CDY|NAM)-/i, 'Huawei'],
  [/HONOR|^(ANY|NTH|REA|PGT)-/i, 'Honor'],
  [/^(CPH|RMX)\d|OPPO|realme/i, 'Oppo/Realme'],
  [/^V\d{4}|vivo/i, 'Vivo'],
  [/Pixel/i, 'Google Pixel'],
  [/OnePlus|^(NE|CPH)\d{4}/i, 'OnePlus'],
  [/moto|Motorola/i, 'Motorola'],
  [/TECNO|Infinix|itel/i, 'Transsion'],
  [/General Mobile|GM \d/i, 'General Mobile'],
  [/Reeder/i, 'Reeder'],
];

function cleanVersion(v) {
  return v ? v.replace(/_/g, '.').replace(/(\.0)+$/, '') : '';
}

/**
 * @param {string} ua User-Agent
 * @param {{model?: string, platform?: string, platformVersion?: string, mobile?: boolean}} [hint] tarayıcının istemci ipuçları
 * @returns {{label: string, type: 'phone'|'tablet'|'desktop'|'unknown', os: string, browser: string, model: string}}
 */
export function describeDevice(ua = '', hint = {}) {
  const s = String(ua || '');
  let type = 'desktop';
  let os = '';
  let model = typeof hint?.model === 'string' ? hint.model.trim().slice(0, 40) : '';

  let m;
  if ((m = /iPhone OS ([\d_]+)/.exec(s)) || /iPhone/.test(s)) {
    type = 'phone';
    os = `iOS ${cleanVersion(m?.[1])}`.trim();
    model = model || 'iPhone';
  } else if (/iPad/.test(s) || (/Macintosh/.test(s) && /Mobile\//.test(s))) {
    type = 'tablet';
    m = /OS ([\d_]+) like Mac/.exec(s);
    os = `iPadOS ${cleanVersion(m?.[1])}`.trim();
    model = model || 'iPad';
  } else if ((m = /HarmonyOS[ /]?([\d.]*)/i.exec(s))) {
    type = /Tablet|MatePad/i.test(s) ? 'tablet' : 'phone';
    os = `HarmonyOS ${m[1] || ''}`.trim();
  } else if ((m = /Android ([\d.]+)/.exec(s)) || /Android/.test(s)) {
    type = /Mobile/.test(s) ? 'phone' : 'tablet';
    os = `Android ${m?.[1] || ''}`.trim();
    if (!model) {
      const mm = /Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build\/|\))/i.exec(s);
      if (mm && mm[1] && mm[1] !== 'K' && !/^wv$/i.test(mm[1])) model = mm[1].trim();
    }
  } else if ((m = /Windows NT ([\d.]+)/.exec(s))) {
    os = 'Windows';
  } else if ((m = /Mac OS X ([\d_]+)/.exec(s))) {
    os = 'macOS';
  } else if (/CrOS/.test(s)) {
    os = 'ChromeOS';
  } else if (/Linux/.test(s)) {
    os = 'Linux';
  } else {
    type = 'unknown';
  }
  // Chrome telefonda gerçek sürümü gizler ("Android 10"); tarayıcı ipucu varsa onu kullan
  if (hint?.platformVersion && /^Android/.test(os)) os = `Android ${String(hint.platformVersion).split('.')[0]}`;
  if (hint?.platformVersion && os === 'Windows') os = Number(hint.platformVersion.split('.')[0]) >= 13 ? 'Windows 11' : 'Windows 10';

  let browser = '';
  if (/HuaweiBrowser\//.test(s)) browser = 'Huawei Browser';
  else if (/SamsungBrowser\//.test(s)) browser = 'Samsung Internet';
  else if (/MiuiBrowser\//.test(s)) browser = 'Mi Browser';
  else if (/YaBrowser\//.test(s)) browser = 'Yandex';
  else if (/OPR\/|Opera/.test(s)) browser = 'Opera';
  else if (/Edg[A-Z]?\//.test(s)) browser = 'Edge';
  else if (/FxiOS|Firefox\//.test(s)) browser = 'Firefox';
  else if (/CriOS|Chrome\//.test(s)) browser = 'Chrome';
  else if (/Safari\//.test(s) && /Version\//.test(s)) browser = 'Safari';
  if (/; wv\)/.test(s) || /Instagram|FBAN|FBAV/.test(s)) browser = /Instagram/.test(s) ? 'Instagram içi tarayıcı' : /FBA[NV]/.test(s) ? 'Facebook içi tarayıcı' : `${browser || 'Uygulama'} (uygulama içi)`;

  const brand = model && !/^(iPhone|iPad)$/.test(model) ? BRAND_BY_MODEL.find(([re]) => re.test(model))?.[1] : null;
  const icon = { phone: '📱', tablet: '📱', desktop: '💻', unknown: '❔' }[type];
  const parts = [
    type === 'unknown' ? 'Bilinmeyen cihaz' : null,
    model && model !== 'iPhone' && model !== 'iPad' ? (brand && !model.toLowerCase().includes(brand.toLowerCase().split('/')[0]) ? `${brand} ${model}` : model) : model || null,
    os || null,
    browser || null,
  ].filter(Boolean);
  // iPhone/iPad modeli zaten işletim sistemi adında geçiyor
  const label = `${icon} ${[...new Set(parts)].join(' · ')}`.slice(0, 120);
  return { label, type, os, browser, model };
}
