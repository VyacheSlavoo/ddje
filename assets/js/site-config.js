/* Контакты, заказ и базовый URL сайта — единая точка правки */
window.BetoConfig = {
  /**
   * Домен продакшена без протокола — http/https подставится сам:
   * в браузере из адресной строки, для sitemap — https (см. scripts/generate-sitemap.mjs).
   * Пусто = только origin текущего открытия (удобно на localhost).
   */
  siteUrl: 'beton-vkrasnogorske.ru',
  telegramOrder: 'https://t.me/+79516457971',
  maxOrder: 'https://max.ru/79867037424',
  phone: '+74953204000',
  phoneDisplay: '+7 (495) 320-40-00',
};

/** Базовый origin сайта с учётом http/https */
window.BetoSiteOrigin = function () {
  const raw = (window.BetoConfig.siteUrl || '').trim().replace(/\/$/, '');
  const loc =
    typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? location
      : null;

  if (!raw) return loc ? loc.origin : '';

  if (/^https?:\/\//i.test(raw)) return raw;

  const host = raw.replace(/^https?:\/\//i, '').split('/')[0];
  if (loc && (loc.hostname === host || loc.hostname.endsWith('.' + host))) {
    return loc.origin;
  }
  return 'https://' + host;
};

/** Абсолютный URL страницы или файла. path: "/", "/catalog.html", "/assets/..." */
window.BetoSiteUrl = function (path) {
  const origin = window.BetoSiteOrigin();
  if (!path) return origin ? origin + '/' : '/';
  if (/^https?:\/\//i.test(path)) return path;
  const p = path.startsWith('/') ? path : '/' + path;
  return origin ? origin + p : p;
};

window.BetoTgOrderUrl = function (product, extra) {
  const base = window.BetoConfig.telegramOrder;
  let text = 'Здравствуйте! Хочу заказать';
  if (product && product !== 'true') text += ': ' + product;
  else text += ' бетон с доставкой';
  if (extra) text += '. ' + extra;
  return base + '?text=' + encodeURIComponent(text);
};

window.BetoMaxOrderUrl = function (product, extra) {
  const base = window.BetoConfig.maxOrder;
  let text = 'Здравствуйте! Хочу заказать';
  if (product && product !== 'true') text += ': ' + product;
  else text += ' бетон с доставкой';
  if (extra) text += '. ' + extra;
  return base + '?text=' + encodeURIComponent(text);
};
