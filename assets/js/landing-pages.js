/* Посадочные: цены и таблицы из PRODUCTS */
(function () {
  'use strict';
  if (typeof PRODUCTS === 'undefined') return;

  const fmt = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(n));
  const markRe = (m) => new RegExp('М' + String(m).replace(/\D/g, ''), 'i');

  function findTovarnBeton(mark) {
    return PRODUCTS.find(
      (p) => p.cat === 'beton' && p.price != null && /товарн/i.test(p.mark) && markRe(mark).test(p.mark)
    );
  }

  function findBetonByMark(mark, predicate) {
    return PRODUCTS.find(
      (p) =>
        p.cat === 'beton' &&
        p.price != null &&
        markRe(mark).test(p.mark) &&
        (!predicate || predicate(p))
    );
  }

  function findBySlug(slug) {
    return PRODUCTS.find((p) => p.slug === slug);
  }

  function specChipLabel(s) {
    if (/^B/i.test(s)) return `Класс ${s}`;
    if (/^М/i.test(s)) return `Марка ${s}`;
    if (/^Ø/.test(s)) return s;
    return s;
  }

  function deriveSpecs(p) {
    const specs = (p.specs || []).filter((s) => s && s !== '—');
    if (specs.length) return specs;
    const m = p.mark || '';
    if (p.cat === 'armatura') {
      const out = [];
      const d = m.match(/(\d+)\s*мм/i);
      const cls = m.match(/А500С|А500|25Г2С|А240|Н\/Д/i);
      if (d) out.push(`Ø${d[1]} мм`);
      if (cls) out.push(cls[0]);
      out.push('Рифленая');
      return out;
    }
    if (p.cat === 'arenda') {
      if (/pumi|миксер/i.test(m)) return ['PUMI', 'Миксер с насосом', '24/7'];
      if (/бетоновод/i.test(m)) return ['Бетоноводы', 'До 50 м', 'Аренда'];
      if (/труба/i.test(m)) return ['Труба 4–6 м', 'Жёсткая подача'];
      const reach = m.match(/(\d{2})-(\d{2})\s*м/i);
      if (reach) return [`АБН ${reach[1]}–${reach[2]} м`, 'Стрела', '24/7'];
      return ['Аренда', 'Москва и МО', '24/7'];
    }
    if (p.cat === 'pesok') return ['Строительный', 'м³', 'Москва и МО'];
    const mark = m.match(/М\d{2,3}/i);
    if (mark) return [mark[0].toUpperCase()];
    return ['Бето+', 'Москва и МО'];
  }

  function priceUnitLabel(p) {
    const u = p.unit || 'м³';
    if (u === 'ч') return ' ₽/ч';
    if (u === 'тн') return ' ₽/тн';
    if (u === 'шт') return ' ₽/шт';
    if (u === 'м') return ' ₽/м';
    return ' ₽';
  }

  function priceNoteFor(p) {
    const u = p.unit || 'м³';
    if (u === 'ч') return 'за 1 ч · ставка из прайса';
    if (u === 'тн') return 'за 1 тн · цена с площадки';
    if (u === 'шт') return 'за 1 шт · из прайса';
    if (u === 'м') return 'за 1 м · аренда оборудования';
    if (p.cat === 'arenda') return 'ставка из прайса';
    return 'за 1 м³ · цена с площадки';
  }

  function productPageHref(slug) {
    if (!slug) return null;
    const base = document.querySelector('main[data-landing="product"]') ? '' : 'p/';
    return `${base}${slug}.html`;
  }

  function renderProductMeta(p) {
    const specs = deriveSpecs(p);
    const kicker = document.querySelector('[data-lp-kicker-text]');
    if (kicker && p && p.yandexSection) {
      kicker.textContent = p.yandexSection;
    }
    const specsEl = document.querySelector('[data-lp-specs]');
    if (specsEl && p) {
      specsEl.innerHTML = specs.map((s) => `<span>${specChipLabel(s)}</span>`).join('');
    }
    const captionMeta = document.querySelector('[data-lp-caption-meta]');
    if (captionMeta && p) {
      captionMeta.textContent = specs.slice(0, 3).join(' · ');
    }
  }

  function fillPrices(p) {
    if (!p || p.price == null) return;
    const priceFmt = fmt(p.price);
    const unit = priceUnitLabel(p).trim();
    document.querySelectorAll('[data-lp-price]').forEach((el) => {
      el.textContent = priceFmt;
    });
    document.querySelectorAll('[data-lp-price-unit]').forEach((el) => {
      el.textContent = unit;
    });
    document.querySelectorAll('[data-lp-price-inline]').forEach((el) => {
      el.textContent = `${priceFmt} ${unit}`;
    });
    const note = document.querySelector('[data-lp-price-note]');
    if (note) note.textContent = priceNoteFor(p);
    const strip = document.querySelector('[data-lp-strip-label]');
    if (strip) strip.textContent = `${priceFmt} ${unit} · ${priceNoteFor(p)}`;
  }

  function shortMark(p, max = 48) {
    const m = p.mark || '';
    return m.length > max ? m.slice(0, max - 1) + '…' : m;
  }

  function tableSpecLabel(p) {
    return deriveSpecs(p).join(' · ');
  }

  const TABLE_LIMIT = 15;

  function pickTableItems(current, limit = TABLE_LIMIT) {
    const items = PRODUCTS.filter(
      (p) => p.yandexSection === current.yandexSection && p.price != null
    ).sort((a, b) => a.price - b.price);
    if (!items.length) return { rows: [current], total: 1 };
    if (items.length <= limit) return { rows: items, total: items.length };
    const idx = items.findIndex((p) => p.slug === current.slug);
    const half = Math.floor((limit - 1) / 2);
    let start = Math.max(0, idx - half);
    let end = start + limit;
    if (end > items.length) {
      end = items.length;
      start = Math.max(0, end - limit);
    }
    let rows = items.slice(start, end);
    if (!rows.some((p) => p.slug === current.slug)) {
      rows = [...items.slice(0, limit - 1), items[idx >= 0 ? idx : 0]];
      rows.sort((a, b) => a.price - b.price);
    }
    return { rows, total: items.length };
  }

  function duplicateMarksInSection(current) {
    const counts = new Map();
    for (const p of PRODUCTS) {
      if (p.yandexSection !== current.yandexSection || p.price == null) continue;
      counts.set(p.mark, (counts.get(p.mark) || 0) + 1);
    }
    return counts;
  }

  function tableMarkLabel(p, dupCounts) {
    const base = shortMark(p);
    if ((dupCounts.get(p.mark) || 0) > 1) return `${base} · ${fmt(p.price)}`;
    return base;
  }

  function sectionTableRows(current) {
    const { rows } = pickTableItems(current);
    const dupCounts = duplicateMarksInSection(current);
    return rows
      .map((p) => {
        const accent = p.slug === current.slug ? 'tr--accent' : '';
        const unit = priceUnitLabel(p);
        const label = tableMarkLabel(p, dupCounts);
        const name =
          p.slug === current.slug
            ? label
            : `<a href="${productPageHref(p.slug)}">${label}</a>`;
        return `<tr${accent ? ` class="${accent}"` : ''}><td class="mark">${name}</td><td>${tableSpecLabel(p)}</td><td class="price">${fmt(p.price)}${unit}</td></tr>`;
      })
      .join('');
  }

  function betonTableRows(highlightMark) {
    const marks = ['М100', 'М150', 'М200', 'М250', 'М300', 'М350', 'М400'];
    const use = {
      М100: 'Подбетонка, подготовка основания',
      М150: 'Дорожки, стяжка, заборы',
      М200: 'Ленточные фундаменты, полы',
      М250: 'Фундаменты, плиты, лестницы',
      М300: 'Универсальная: фундаменты, плиты',
      М350: 'Перекрытия, колонны',
      М400: 'Монолит, ответственные конструкции',
    };
    return marks
      .map((m) => {
        const p = findTovarnBeton(m.replace(/\D/g, ''));
        if (!p) return '';
        const cls = p.specs.find((s) => /^B/i.test(s)) || '—';
        const accent = highlightMark && markRe(highlightMark).test(m) ? 'tr--accent' : '';
        let link = m;
        if (m === 'М200') link = '<a href="beton-m200.html">М200</a>';
        else if (m === 'М300') link = '<a href="beton-m300.html">М300</a>';
        else if (p.slug) link = `<a href="p/${p.slug}.html">${m}</a>`;
        return `<tr${accent ? ` class="${accent}"` : ''}><td class="mark">${link}</td><td>${cls}</td><td>${use[m] || '—'}</td><td class="price">${fmt(p.price)}</td></tr>`;
      })
      .join('');
  }

  function arendaTableRows() {
    const items = PRODUCTS.filter((p) => p.cat === 'arenda' && p.price != null)
      .filter((p) => /абн|pumi|миксер|бетоновод|труба/i.test(p.mark))
      .sort((a, b) => a.price - b.price);
    const hints = {
      '16-18': 'Частные дома, дачи',
      '20-24': 'Фундаменты, коробки',
      '26-32': 'Средняя этажность',
      '34-38': 'Дальняя подача',
      '40-46': 'Высотные объекты',
      '48-52': 'Промышленные заливки',
      '54-58': 'Максимальный вылет',
      pumi: 'Доставка и подача одной машиной',
      бетоновод: 'Удлинение линии подачи',
      труба: 'Доп. секции трубы',
    };
    function hintFor(mark) {
      const low = mark.toLowerCase();
      for (const key of Object.keys(hints)) {
        if (low.includes(key)) return hints[key];
      }
      return 'Подача бетона на объект';
    }
    function labelFor(p) {
      const m = p.mark;
      if (/pumi|миксер/i.test(m)) return 'Миксер PUMI';
      if (/бетоновод/i.test(m)) return 'Доп. бетоноводы';
      if (/труба/i.test(m)) return 'Труба 4–6 м';
      const reach = m.match(/(\d{2})-(\d{2})м/i);
      if (reach) return `АБН ${reach[1]}–${reach[2]} м`;
      return m.replace(/Аренда\s+/i, '').slice(0, 32);
    }
    function paramsFor(p) {
      const m = p.mark;
      if (/pumi|миксер/i.test(m)) return 'миксер с насосом · прайс';
      if (/бетоновод/i.test(m)) return 'набор рукавов';
      if (/труба/i.test(m)) return 'секция 4–6 м';
      const reach = m.match(/(\d{2})-(\d{2})м/i);
      if (reach) return `стрела ${reach[1]}–${reach[2]} м`;
      return '—';
    }
    return items
      .map((p) => {
        const unit = p.unit === 'ч' ? ' ₽/ч' : p.unit === 'м' ? ' ₽/м' : p.unit === 'шт' ? ' ₽/шт' : ' ₽';
        const label = p.slug
          ? `<a href="p/${p.slug}.html">${labelFor(p)}</a>`
          : labelFor(p);
        return `<tr><td class="mark">${label}</td><td>${paramsFor(p)}</td><td>${hintFor(p.mark)}</td><td class="price">${fmt(p.price)}${unit}</td></tr>`;
      })
      .join('');
  }

  function initM300Compare(tov) {
    const gravel = findBetonByMark('300', (p) => /гравии/i.test(p.mark));
    const granite = findBetonByMark('300', (p) => /граните/i.test(p.mark));
    document.querySelectorAll('[data-lp-compare-gravel]').forEach((el) => {
      el.textContent = gravel
        ? `${fmt(gravel.price)} ₽/м³ · с площадки`
        : '—';
    });
    document.querySelectorAll('[data-lp-compare-granite]').forEach((el) => {
      el.textContent = granite
        ? `${fmt(granite.price)} ₽/м³ · с площадки`
        : '—';
    });
    const note = document.querySelector('[data-lp-aggregate-note]');
    if (note && tov) {
      const parts = [`Товарный М300 — ${fmt(tov.price)} ₽/м³ с площадки`];
      if (gravel) parts.push(`на гравии — ${fmt(gravel.price)} ₽/м³`);
      if (granite) parts.push(`на граните — ${fmt(granite.price)} ₽/м³`);
      note.textContent = parts.join('. ') + '. Доставка рассчитывается отдельно.';
    }
  }

  function initBeton(mark) {
    const p = findTovarnBeton(mark);
    if (!p) return;
    renderProductMeta(p);
    fillPrices(p);
    const table = document.querySelector('[data-lp-beton-table] tbody');
    if (table) table.innerHTML = betonTableRows(mark);
    if (mark === '300') initM300Compare(p);
  }

  function initArenda() {
    const table = document.querySelector('[data-lp-arenda-table] tbody');
    if (table) table.innerHTML = arendaTableRows();
    const pumps = PRODUCTS.filter(
      (p) => p.cat === 'arenda' && p.unit === 'ч' && p.price >= 3000
    );
    const min = pumps.length ? Math.min(...pumps.map((p) => p.price)) : 3000;
    const minFmt = fmt(min);
    document.querySelectorAll('[data-lp-arenda-min]').forEach((el) => {
      el.textContent = 'от ' + minFmt + ' ₽/ч';
    });
    document.querySelectorAll('[data-lp-arenda-value]').forEach((el) => {
      el.textContent = minFmt;
    });
  }

  function initProduct(slug) {
    const p = findBySlug(slug);
    if (!p) return;
    renderProductMeta(p);
    fillPrices(p);
    const table = document.querySelector('[data-lp-section-table] tbody');
    if (table) table.innerHTML = sectionTableRows(p);
    const sectionTitle = document.querySelector('[data-lp-section-title]');
    if (sectionTitle && p.yandexSection) sectionTitle.textContent = p.yandexSection;
    const { total: inSection } = pickTableItems(p);
    const sectionNote = document.querySelector('[data-lp-section-note]');
    if (sectionNote) {
      sectionNote.textContent =
        inSection <= 1
          ? 'Позиция из прайса — цена с площадки, доставка отдельно.'
          : inSection > TABLE_LIMIT
            ? `Показаны ${TABLE_LIMIT} из ${inSection} позиций — актуальная строка выделена.`
            : 'Цены из прайса — актуальная строка выделена.';
    }
  }

  const main = document.getElementById('main');
  if (!main) return;
  const kind = main.dataset.landing;
  if (kind === 'm200') initBeton('200');
  else if (kind === 'm300') initBeton('300');
  else if (kind === 'arenda') initArenda();
  else if (kind === 'product' && main.dataset.productSlug) initProduct(main.dataset.productSlug);
})();
