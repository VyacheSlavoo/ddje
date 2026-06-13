// Run via: npx agent-browser eval --stdin < scripts/scrape-yandex-prices.js
// Or paste return value in browser eval
(() => {
  const clean = (name) => {
    let s = (name || '').split('\n')[0].trim();
    const i = s.indexOf('раствор М100 Коммунарка');
    if (i > 0) s = s.slice(0, i).trim();
    return s.replace(/\s+/g, ' ').trim();
  };
  const normUnit = (u) => {
    if (!u) return 'м³';
    return u
      .replace(/^1\s+/, '')
      .replace(/m³/gi, 'м³')
      .replace(/tn/gi, 'тн')
      .replace(/hour/gi, 'ч')
      .trim() || 'м³';
  };
  const items = [];
  let currentCat = '';
  const panel = document.querySelector('[class*="business-card-view"]') || document.body;
  const nodes = panel.querySelectorAll(
    '.business-related-items-rubricator__category, [class*="related-product-view"], .related-item-list-view'
  );
  nodes.forEach((node) => {
    if (node.classList.contains('business-related-items-rubricator__category')) {
      currentCat = node.innerText.trim().split('\n')[0];
      if (currentCat === 'No category') currentCat = '';
      return;
    }
    if (node.classList.contains('related-item-list-view')) {
      const title = node.querySelector('.related-item-list-view__title');
      if (!title) return;
      const name = clean(title.innerText);
      const priceTxt = node.querySelector('.related-item-list-view__price')?.innerText || '';
      const pm = priceTxt.match(/([\d\s]+)/);
      const price = pm ? parseInt(pm[1].replace(/\s/g, ''), 10) : null;
      const unit = normUnit(node.querySelector('.related-item-list-view__volume')?.innerText);
      if (name && price) items.push({ yandexCategory: currentCat, name, price, unit });
      return;
    }
    const cls = String(node.className);
    if (cls.includes('related-product-view') && !cls.includes('__')) {
      let name = node.querySelector('[class*="title"]')?.innerText?.trim().split('\n')[0] || '';
      name = clean(name);
      const priceTxt = node.querySelector('[class*="price"]')?.innerText || '';
      const pm = priceTxt.match(/([\d\s]+)/);
      const price = pm ? parseInt(pm[1].replace(/\s/g, ''), 10) : null;
      const unit = normUnit(node.querySelector('[class*="volume"]')?.innerText);
      if (name && price && price < 200000) {
        items.push({ yandexCategory: currentCat, name, price, unit });
      }
    }
  });
  const seen = new Set();
  const uniq = items.filter((x) => {
    const k = x.name + '|' + x.price;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const categories = [...new Set(uniq.map((i) => i.yandexCategory).filter(Boolean))];
  return JSON.stringify({ count: uniq.length, categories, items: uniq });
})();
