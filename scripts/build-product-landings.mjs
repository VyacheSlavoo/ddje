#!/usr/bin/env node
/**
 * Генерация посадочных страниц p/{slug}.html для всех позиций каталога.
 * node scripts/build-product-landings.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'p');
const dataPath = path.join(root, 'assets/js/data.js');
const templatePath = path.join(root, 'assets/templates/product-landing.html');

const CAT_LABELS = {
  beton: 'Бетон',
  special: 'Спецбетон',
  rastvor: 'Растворы',
  armatura: 'Арматура',
  pesok: 'Песок',
  arenda: 'Аренда техники',
};

const CAT_EYEBROW = {
  beton: '02',
  special: '02',
  rastvor: '04',
  armatura: '05',
  pesok: '06',
  arenda: '03',
};

const GROUP_IMG = {
  beton: 'beton-tov',
  'beton-tov': 'beton-tov',
  granite: 'granite',
  'gravel-fine': 'gravel-fine',
  'scheme-g': 'scheme-g',
  pmd: 'pmd',
  fibro: 'fibro',
  keramzit: 'keramzit',
  gidro: 'gidro',
  toshiy: 'toshiy',
  pesobeton: 'pesobeton',
  suhoy: 'suhoy',
  armatura: 'armatura',
  pesok: 'pesok',
  'rastvor-klad': 'rastvor-klad',
  'rastvor-mont': 'rastvor-mont',
  'rastvor-cps': 'rastvor-cps',
  'arenda-abn': 'arenda-abn',
  'arenda-pumi': 'arenda-pumi',
  'arenda-hose': 'arenda-hose',
};

function loadCatalog() {
  const src = fs.readFileSync(dataPath, 'utf8');
  const productsMatch = src.match(/const PRODUCTS = (\[[\s\S]*?\n\]);/);
  if (!productsMatch) throw new Error('PRODUCTS not found in data.js');
  // Массив из data.js — валидный JS-литерал
  const products = Function(`"use strict"; return (${productsMatch[1]});`)();
  return { products };
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n) {
  return new Intl.NumberFormat('ru-RU').format(Math.round(n));
}

function truncate(s, max = 155) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}

function stripQuotes(use) {
  return String(use || '')
    .replace(/^«/, '')
    .replace(/»\s*—/, ' —')
    .replace(/»$/, '')
    .trim();
}

function priceNote(unit, cat) {
  if (unit === 'ч') return 'за 1 ч · ставка из прайса';
  if (unit === 'тн') return 'за 1 тн · цена с площадки';
  if (unit === 'шт') return 'за 1 шт · из прайса';
  if (unit === 'м') return 'за 1 м · аренда оборудования';
  if (cat === 'arenda') return 'ставка из прайса';
  return 'за 1 м³ · цена с площадки';
}

function priceUnitSuffix(unit) {
  if (unit === 'ч') return '₽/ч';
  if (unit === 'тн') return '₽/тн';
  if (unit === 'шт') return '₽/шт';
  if (unit === 'м') return '₽/м';
  return '₽';
}

function productImagePath(p) {
  const key = p.imgKey || 'beton-tov';
  const file = GROUP_IMG[key] || key;
  return `../assets/img/catalog/groups/${file}.jpg`;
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

function specChips(p) {
  return deriveSpecs(p).map((s) => `<span>${esc(s)}</span>`).join('');
}

function shortMark(p, max = 48) {
  const m = p.mark || '';
  return m.length > max ? `${m.slice(0, max - 1)}…` : m;
}

const HERO_TITLE_PREFIXES = [
  /^Бетон с ПМД-\d+/i,
  /^Бетон по схеме Г/i,
  /^Бетон на мелком щебне/i,
  /^Бетон на гравии/i,
  /^Бетон на граните/i,
  /^Гидротехнический бетон/i,
  /^Фибробетон/i,
  /^Бетон товарный/i,
  /^Кладочный раствор/i,
  /^Монтажный раствор/i,
  /^Пескобетон/i,
  /^Тощий бетон/i,
  /^Керамзитобетон/i,
  /^ЦПС/i,
  /^Сухой бетон/i,
  /^Аренда автобетононасоса/i,
  /^Аренда миксера/i,
  /^Аренда доп/i,
];

function heroTitleParts(p) {
  const m = (p.mark || '').replace(/\.\s*$/, '');
  if (m.length <= 32) return { main: m, specs: null };

  for (const re of HERO_TITLE_PREFIXES) {
    const hit = m.match(re);
    if (hit) {
      const main = hit[0];
      const specs = m.slice(main.length).trim();
      if (specs.length >= 4) return { main, specs };
    }
  }

  const split = m.match(/^(.+?)\s+(М\d{2,3}\b.+)$/i);
  if (split && split[2].length >= 8) return { main: split[1], specs: split[2] };

  const specs = deriveSpecs(p);
  if (specs.length >= 3) {
    const main = m.split(/\s+М\d/i)[0].trim();
    if (main && main.length < m.length) return { main, specs: specs.join(' ') };
  }

  return { main: m, specs: null };
}

function heroTitleHtml(p) {
  const { main, specs } = heroTitleParts(p);
  if (!specs) return esc(main);
  return `${esc(main)} <span class="lp-hero__title-specs">${esc(specs)}</span>`;
}

function markVariantGroup(p, allProducts) {
  const siblings = allProducts.filter((x) => x.mark === p.mark && x.price != null);
  if (siblings.length < 2) return null;
  const bySlug = [...siblings].sort((a, b) => a.slug.localeCompare(b.slug, 'ru'));
  const primary = bySlug.find((s) => !/-\d+$/.test(s.slug)) || bySlug[0];
  const byPrice = [...siblings].sort((a, b) => b.price - a.price);
  const tier = byPrice.findIndex((s) => s.slug === p.slug) + 1;
  const prices = siblings.map((s) => s.price);
  return {
    siblings: byPrice,
    primary,
    tier,
    total: siblings.length,
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    isPrimary: p.slug === primary.slug,
  };
}

function duplicateMarksInSection(current, allProducts) {
  const counts = new Map();
  for (const p of allProducts) {
    if (p.yandexSection !== current.yandexSection || p.price == null) continue;
    counts.set(p.mark, (counts.get(p.mark) || 0) + 1);
  }
  return counts;
}

function tableMarkLabel(p, dupCounts, variant) {
  const base = shortMark(p);
  if ((dupCounts.get(p.mark) || 0) > 1) {
    const tier = variant && variant.siblings.length > 1
      ? ` · тариф ${variant.tier}`
      : '';
    return `${base}${tier} · ${fmt(p.price)}`;
  }
  return base;
}

function variantPanelHtml(p, variant) {
  if (!variant) return '';
  const unit = priceUnitSuffix(p.unit).trim();
  const range =
    variant.minPrice === variant.maxPrice
      ? `${fmt(variant.minPrice)} ${unit}`
      : `${fmt(variant.minPrice)}–${fmt(variant.maxPrice)} ${unit}`;
  const rows = variant.siblings
    .map((s) => {
      const active = s.slug === p.slug ? ' is-active' : '';
      const label = fmt(s.price);
      return `<a class="lp-variant__item${active}" href="${esc(s.slug)}.html"><span class="lp-variant__price">${label}</span><span class="lp-variant__unit">${esc(unit)}</span></a>`;
    })
    .join('');
  const note = variant.isPrimary
    ? `В прайсе ${variant.total} тарифов на эту марку — ${range}. Выберите строку под ваш объект.`
    : `Тариф ${variant.tier} из ${variant.total} (${fmt(p.price)} ${unit}). <a class="lp-link" href="${esc(variant.primary.slug)}.html">Основная карточка марки</a> · диапазон ${range}.`;
  return `<section class="lp-section lp-section--variant" aria-label="Тарифы прайса">
  <div class="container">
    <div class="lp-variant">
      <div class="lp-variant__head">
        <div class="section-rule"></div>
        <h2 class="h2 h2--sm">Тарифы на ${esc(heroTitleParts(p).main || p.mark)}</h2>
        <p class="note">${note}</p>
      </div>
      <div class="lp-variant__grid" role="list">${rows}</div>
    </div>
  </div>
</section>`;
}

const USE_BY_MARK = {
  '100': 'Подбетонка, подготовка основания и лёгкие конструкции.',
  '150': 'Стяжки, дорожки, заборы и подушки под фундамент.',
  '200': 'Ленточные фундаменты, полы, лестницы и благоустройство.',
  '250': 'Фундаменты, плиты перекрытия и монолитные стены.',
  '300': 'Ответственный монолит: плиты, колонны и балки.',
  '350': 'Перекрытия, ригели и конструкции с повышенной нагрузкой.',
  '400': 'Монолит и ответственные конструкции.',
  '450': 'Спецобъекты с повышенным запасом прочности.',
  '500': 'Высокопрочный монолит и мостовые элементы.',
  '550': 'Максимальная марка для особо ответственных работ.',
  '600': 'Повышенная прочность для сложных конструкций.',
  '700': 'Высокие требования к прочности и долговечности.',
};

function capitalizeFirst(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function markNum(mark) {
  const m = String(mark || '').match(/М(\d{2,3})/i);
  return m ? m[1] : '';
}

function applicationFromUse(use) {
  const t = stripQuotes(use);
  const byMark = t.match(/Марка\s+М?(\d{2,3})\s*—\s*([^.,]+)/i);
  if (byMark) return byMark[2].trim();
  const afterDash = t.split('—').slice(1).join('—').trim();
  if (!afterDash) return '';
  const first = afterDash.split('.')[0].trim();
  return first.replace(/^это\s+/i, '').replace(/^[^,]+,\s*/, '').slice(0, 110);
}

function ctaHeadline(p) {
  const m = (p.mark || '').replace(/\.\s*$/, '');
  if (p.cat === 'arenda') {
    if (/pumi|миксер/i.test(m)) return 'Закажите миксер PUMI с насосом';
    if (/бетоновод/i.test(m)) return 'Закажите доп. бетоноводы';
    if (/труба/i.test(m)) return 'Закажите трубу для подачи';
    const reach = m.match(/(\d{2})-(\d{2})/);
    if (reach) return `Закажите АБН ${reach[1]}–${reach[2]} м`;
    return 'Закажите аренду техники';
  }
  if (p.cat === 'armatura') {
    return `Закажите ${m.replace(/^Арматура/i, 'арматуру')}`;
  }
  if (p.cat === 'pesok') return 'Закажите песок строительный';
  const low = m.charAt(0).toLowerCase() + m.slice(1);
  if (/^(бетон|раствор|фибробетон|пескобетон|тощий|сухой|цпс|керамзитобетон|гидротехнический)/i.test(m)) {
    return `Закажите ${low}`;
  }
  return `Оформите заказ — ${shortMark(p, 40)}`;
}

function finishLead(body, p) {
  const tails = {
    arenda: 'Ставка из прайса, работа 24/7.',
    armatura: 'Отгрузка тоннами с площадки Бето+.',
    pesok: 'Отгрузка м³ с площадки, доставка самосвалом.',
    rastvor: 'Заводская рецептура, доставка миксером.',
    default: 'Отгрузка с Коммунарки и Красногорска, доставка миксером.',
  };
  let out = String(body || '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  const tail = tails[p.cat] || tails.default;
  if (!/доставк|отгрузк|24\/7|площадк|самосвал/i.test(out)) out += `. ${tail}`;
  else if (!out.endsWith('.')) out += '.';
  return truncate(out, 168);
}

function heroLead(p) {
  const m = p.mark || '';
  const mark = markNum(m);

  if (p.cat === 'armatura') {
    const d = m.match(/(\d+)\s*мм/i);
    const cls = (p.specs || []).find((s) => /А500|А240|25Г2С|Н\/Д/i.test(s)) || '';
    const use = applicationFromUse(p.use);
    const core = use
      ? capitalizeFirst(use.replace(/рифленая арматура/i, 'Рифленая').replace(/подходит для/i, 'для'))
      : `Рифленая арматура${d ? ` Ø${d[1]} мм` : ''}${cls ? `, ${cls}` : ''}.`;
    return finishLead(core, p);
  }

  if (p.cat === 'arenda') {
    if (/pumi|миксер/i.test(m)) {
      return finishLead('Миксер PUMI с насосом — доставка и подача бетона одной машиной', p);
    }
    if (/бетоновод/i.test(m)) {
      return finishLead('Дополнительные бетоноводы к насосу — удлиняют линию подачи', p);
    }
    if (/труба/i.test(m)) {
      return finishLead('Секции трубы 4–6 м для жёсткой подачи бетона на объект', p);
    }
    const reach = m.match(/(\d{2})-(\d{2})/);
    if (reach) {
      return finishLead(
        `Автобетононасос со стрелой ${reach[1]}–${reach[2]} м — подача бетона в опалубку без ручной тасканки`,
        p
      );
    }
    return finishLead('Аренда техники для подачи бетона на объект', p);
  }

  if (p.cat === 'pesok') {
    return finishLead('Мытый строительный песок для бетона, растворов, подушек и засыпки', p);
  }

  if (p.cat === 'rastvor') {
    if (/цпс/i.test(m)) {
      return finishLead(`Цементно-песчаная смесь${mark ? ` М${mark}` : ''} — готовая пропорция с завода`, p);
    }
    if (/кладоч/i.test(m)) {
      const hints = {
        '50': 'для лёгкой кладки и выравнивания',
        '75': 'для кирпичной кладки и блоков',
        '100': 'для кладки и штукатурных работ',
        '150': 'для кладки несущих стен',
        '200': 'для ответственной кладки',
      };
      const hint = hints[mark] || 'для кирпичной и блочной кладки';
      return finishLead(`Кладочный раствор${mark ? ` М${mark}` : ''} — ${hint}`, p);
    }
    if (/монтаж/i.test(m)) {
      return finishLead(`Монтажный раствор${mark ? ` М${mark}` : ''} — для стяжек и выравнивания`, p);
    }
    return finishLead('Раствор заводского приготовления с постоянной рецептурой', p);
  }

  if (/пмд/i.test(m)) {
    const pmd = m.match(/пмд-?(\d+)/i);
    const temp = pmd ? `до −${pmd[1]} °C` : 'в холодный сезон';
    const app = USE_BY_MARK[mark];
    const core = app
      ? `Зимний бетон с ПМД, заливка ${temp}. ${app}`
      : `Зимний бетон с противоморозными добавками, заливка ${temp}`;
    return finishLead(core, p);
  }

  if (/фибр/i.test(m)) {
    const app = USE_BY_MARK[mark];
    const core = app
      ? `Фибробетон М${mark} — ${app.charAt(0).toLowerCase()}${app.slice(1)}`
      : 'Фибробетон с фиброволокном для трещиностойкого монолита';
    return finishLead(core, p);
  }

  if (/керамзит/i.test(m)) {
    return finishLead('Керамзитобетон — лёгкий монолит с теплоизоляцией и пониженной нагрузкой', p);
  }

  if (/гидротех/i.test(m)) {
    return finishLead('Гидротехнический бетон для конструкций с повышенной влагостойкостью', p);
  }

  if (/тощ/i.test(m)) {
    return finishLead(USE_BY_MARK[mark] || 'Тощий бетон для подбетонки и выравнивающих слоёв', p);
  }

  if (/пескобетон/i.test(m)) {
    return finishLead(`Пескобетон${mark ? ` М${mark}` : ''} — для стяжек и невысоконагруженных работ`, p);
  }

  if (/сухой/i.test(m)) {
    return finishLead('Сухая бетонная смесь в мешках — для ремонта и небольших объёмов', p);
  }

  if (/схем/i.test(m)) {
    return finishLead('Бетон по схеме Г — для подготовительных и вспомогательных работ', p);
  }

  if (/мелком щебн/i.test(m)) {
    const app = USE_BY_MARK[mark] || applicationFromUse(p.use);
    return finishLead(
      app ? `Бетон на мелком щебне: ${app.replace(/\.$/, '')}` : 'Бетон на мелком щебне с завода',
      p
    );
  }

  if (/гранит|грнит/i.test(m)) {
    const app = USE_BY_MARK[mark] || applicationFromUse(p.use);
    return finishLead(
      app ? `Бетон на граните М${mark || ''}: ${app.replace(/\.$/, '')}` : 'Бетон на граните с повышенной прочностью',
      p
    );
  }

  if (/гравий/i.test(m)) {
    const app = USE_BY_MARK[mark] || applicationFromUse(p.use);
    return finishLead(
      app ? `Бетон на гравии М${mark || ''}: ${app.replace(/\.$/, '')}` : 'Бетон на гравии — универсальная заводская смесь',
      p
    );
  }

  if (/товарн/i.test(m) || p.cat === 'beton') {
    const app = USE_BY_MARK[mark] || applicationFromUse(p.use);
    return finishLead(
      app ? capitalizeFirst(app) : 'Товарный бетон с завода со стабильной рецептурой',
      p
    );
  }

  const fallback = applicationFromUse(p.use) || 'Продукция Бето+ с отгрузкой с производства';
  return finishLead(capitalizeFirst(fallback), p);
}

function tableSpecLabel(p) {
  const specs = deriveSpecs(p);
  return specs.join(' · ');
}

const TABLE_LIMIT = 15;

function sectionItems(current, allProducts) {
  return allProducts
    .filter((p) => p.yandexSection === current.yandexSection && p.price != null)
    .sort((a, b) => a.price - b.price);
}

function pickTableItems(current, allProducts, limit = TABLE_LIMIT) {
  const items = sectionItems(current, allProducts);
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

function sectionTableRowsHtml(current, allProducts, dupCounts, currentVariant) {
  const { rows } = pickTableItems(current, allProducts);
  if (!rows.length) {
    const label = tableMarkLabel(current, dupCounts, currentVariant);
    return `<tr class="tr--accent"><td class="mark">${esc(label)}</td><td>${esc(tableSpecLabel(current))}</td><td class="price">${fmt(current.price)} ${esc(priceUnitSuffix(current.unit))}</td></tr>`;
  }
  return rows
    .map((p) => {
      const accent = p.slug === current.slug ? ' class="tr--accent"' : '';
      const label = tableMarkLabel(p, dupCounts, markVariantGroup(p, allProducts));
      const name =
        p.slug === current.slug
          ? esc(label)
          : `<a href="${esc(p.slug)}.html">${esc(label)}</a>`;
      return `<tr${accent}><td class="mark">${name}</td><td>${esc(tableSpecLabel(p))}</td><td class="price">${fmt(p.price)} ${esc(priceUnitSuffix(p.unit))}</td></tr>`;
    })
    .join('\n        ');
}

function tableMoreHtml(p, total) {
  if (total <= TABLE_LIMIT) return '';
  const cat = esc(p.cat);
  return `<p class="lp-table-more"><a class="lp-link" href="../catalog.html?cat=${cat}">Смотреть весь раздел в каталоге (${total}) →</a></p>`;
}

function seoText(p, variant) {
  const priceFmt = p.price != null ? fmt(p.price) : '—';
  const unit = priceUnitSuffix(p.unit).trim();
  const mark = p.mark || '';

  if (variant) {
    const range = `${fmt(variant.minPrice)}–${fmt(variant.maxPrice)} ${unit}`;
    const intro = applicationFromUse(p.use) || 'рецепт по проектной документации';
    const tierLine = variant.isPrimary
      ? ` В прайсе ${variant.total} тарифов — от ${range}.`
      : ` Тариф ${variant.tier} из ${variant.total}, диапазон по марке ${range}.`;
    return `${mark} — ${capitalizeFirst(intro.replace(/\.$/, ''))}. Цена ${priceFmt} ${unit}.${tierLine} Площадка и доставка — по согласованию с менеджером.`;
  }

  if (p.cat === 'arenda') {
    if (/pumi|миксер/i.test(mark)) {
      return `Миксер PUMI с бетононасосом совмещает доставку и подачу бетона. Ставка ${priceFmt} ${unit} по прайсу Бето+, оператор в смене. Подберём окно подачи под график заливки на объекте в Москве и области.`;
    }
    if (/бетоновод/i.test(mark)) {
      return `Дополнительные бетоноводы удлиняют линию подачи от насоса до опалубки. Аренда от ${priceFmt} ${unit}. Уточним комплектацию и сроки на вашем объекте.`;
    }
    if (/труба/i.test(mark)) {
      return `Секции трубы 4–6 м для жёсткой подачи бетона. Ставка ${priceFmt} ${unit} из прайса Бето+. Согласуем количество и монтаж на площадке.`;
    }
    const reach = mark.match(/(\d{2})\s*[–-]\s*(\d{2})/);
    if (reach) {
      return `Автобетононасос со стрелой ${reach[1]}–${reach[2]} м подаёт бетон в опалубку без ручной разгрузки. Аренда от ${priceFmt} ${unit}, в смене работает оператор. Коммунарка и Красногорск — короткое плечо выезда.`;
    }
    return `${mark} — аренда спецтехники Бето+ в Москве и Московской области. Ставка ${priceFmt} ${unit}, работаем круглосуточно.`;
  }

  const body = applicationFromUse(p.use) || heroLead(p).replace(/\.\s*(Отгрузка|Ставка|Заводская).*$/i, '');
  const intro = capitalizeFirst(body.replace(/\.$/, ''));
  return `${mark} — ${intro}. От ${priceFmt} ${unit} с площадки Бето+. Доставка и объём согласуются с менеджером.`;
}

function seoPriceNoteHtml(p) {
  const priceFmt = p.price != null ? fmt(p.price) : '—';
  const unit = priceUnitSuffix(p.unit).trim();
  if (p.cat === 'arenda') {
    return `Ставка — <strong data-lp-price-inline>${priceFmt} ${unit}</strong>. Минимальная смена и выезд на объект уточняются у менеджера.`;
  }
  if (p.unit === 'тн') {
    return `Цена — <strong data-lp-price-inline>${priceFmt} ${unit}</strong>. Отгрузка с площадки, доставка рассчитывается отдельно.`;
  }
  if (p.unit === 'шт' || p.unit === 'м') {
    return `Цена — <strong data-lp-price-inline>${priceFmt} ${unit}</strong>. Условия аренды и комплектация — по запросу.`;
  }
  return `Актуальная цена — <strong data-lp-price-inline>${priceFmt} ${unit}</strong>. Доставка и минимальный объём уточняются у менеджера.`;
}

function sectionCount(current, allProducts) {
  return allProducts.filter(
    (p) => p.yandexSection === current.yandexSection && p.price != null
  ).length;
}

function renderProduct(p, template, allProducts) {
  const slug = p.slug;
  const catLabel = CAT_LABELS[p.cat] || 'Каталог';
  const eyebrow = CAT_EYEBROW[p.cat] || '02';
  const variant = markVariantGroup(p, allProducts);
  const canonicalSlug = variant && !variant.isPrimary ? variant.primary.slug : slug;
  const pagePath = `/p/${slug}.html`;
  const canonicalPath = `/p/${canonicalSlug}.html`;
  const robots = variant && !variant.isPrimary ? 'noindex,follow' : 'index,follow';
  const priceFmt = p.price != null ? fmt(p.price) : '—';
  const unitSuffix = priceUnitSuffix(p.unit);
  const img = productImagePath(p);
  const lead = heroLead(p);
  const seo = seoText(p, variant);
  const dupCounts = duplicateMarksInSection(p, allProducts);
  const orderLabel = esc(p.mark).replace(/"/g, '&quot;');
  const sectionTitle = esc(p.yandexSection || catLabel);
  const markCrumbs = esc(shortMark(p, 56));
  const inSection = sectionCount(p, allProducts);
  const { total: tableTotal } = pickTableItems(p, allProducts);
  const sectionNote =
    inSection <= 1
      ? 'Позиция из прайса — цена с площадки, доставка отдельно.'
      : tableTotal > TABLE_LIMIT
        ? `Показаны ${TABLE_LIMIT} из ${tableTotal} позиций — актуальная строка выделена.`
        : 'Цены из прайса — актуальная строка выделена.';
  const tableNote =
    inSection <= 1
      ? 'Цена с площадки, доставка рассчитывается отдельно.'
      : 'Цены с площадки, доставка рассчитывается отдельно. Выделена текущая позиция.';
  const stripLabel = esc(`${priceFmt} ${unitSuffix} · ${priceNote(p.unit, p.cat)}`);
  const captionMeta = esc(deriveSpecs(p).slice(0, 3).join(' · '));
  const sectionRows = sectionTableRowsHtml(p, allProducts, dupCounts, variant);
  const tableMore = tableMoreHtml(p, tableTotal);
  const variantPanel = variantPanelHtml(p, variant);

  const jsonProduct = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.mark,
    category: p.yandexSection || catLabel,
    image: `/assets/img/catalog/groups/${GROUP_IMG[p.imgKey] || p.imgKey || 'beton-tov'}.jpg`,
    description: truncate(seo, 300),
    brand: { '@type': 'Brand', name: 'Бето+' },
    offers: {
      '@type': 'Offer',
      price: String(p.price ?? ''),
      priceCurrency: 'RUB',
      availability: 'https://schema.org/InStock',
      url: pagePath,
    },
  });

  const jsonBreadcrumb = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Главная', item: '/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: catLabel,
        item: `/catalog.html?cat=${p.cat}`,
      },
      { '@type': 'ListItem', position: 3, name: p.mark, item: pagePath },
    ],
  });

  return template
    .replace(/\{\{SLUG\}\}/g, esc(slug))
    .replace(/\{\{TITLE\}\}/g, esc(`${p.mark} — от ${priceFmt} ${unitSuffix} | Бето+ Москва и МО`))
    .replace(/\{\{DESCRIPTION\}\}/g, esc(truncate(seo, 160)))
    .replace(/\{\{CANONICAL\}\}/g, canonicalPath)
    .replace(/\{\{ROBOTS\}\}/g, robots)
    .replace(/\{\{OG_TITLE\}\}/g, esc(`${p.mark} — ${priceFmt} ${unitSuffix} | Бето+`))
    .replace(/\{\{OG_DESCRIPTION\}\}/g, esc(truncate(seo, 120)))
    .replace(/\{\{OG_IMAGE\}\}/g, img.replace('../', '/'))
    .replace(/\{\{JSON_PRODUCT\}\}/g, jsonProduct)
    .replace(/\{\{JSON_BREADCRUMB\}\}/g, jsonBreadcrumb)
    .replace(/\{\{CAT\}\}/g, esc(p.cat))
    .replace(/\{\{CAT_LABEL\}\}/g, esc(catLabel))
    .replace(/\{\{EYEBROW\}\}/g, eyebrow)
    .replace(/\{\{HERO_TITLE\}\}/g, heroTitleHtml(p))
    .replace(/\{\{MARK\}\}/g, esc(p.mark))
    .replace(/\{\{MARK_CRUMB\}\}/g, markCrumbs)
    .replace(/\{\{SECTION\}\}/g, sectionTitle)
    .replace(/\{\{SECTION_NOTE\}\}/g, esc(sectionNote))
    .replace(/\{\{TABLE_NOTE\}\}/g, esc(tableNote))
    .replace(/\{\{LEAD\}\}/g, esc(lead))
    .replace(/\{\{SPECS\}\}/g, specChips(p))
    .replace(/\{\{PRICE\}\}/g, priceFmt)
    .replace(/\{\{PRICE_UNIT\}\}/g, esc(unitSuffix))
    .replace(/\{\{PRICE_NOTE\}\}/g, esc(priceNote(p.unit, p.cat)))
    .replace(/\{\{STRIP_LABEL\}\}/g, stripLabel)
    .replace(/\{\{IMG\}\}/g, img)
    .replace(/\{\{IMG_ALT\}\}/g, esc(`${p.mark} — Бето+`))
    .replace(/\{\{CAPTION_TITLE\}\}/g, esc(catLabel))
    .replace(/\{\{CAPTION_META\}\}/g, captionMeta)
    .replace(/\{\{ORDER_LABEL\}\}/g, orderLabel)
    .replace(/\{\{CTA_HEADLINE\}\}/g, esc(ctaHeadline(p)))
    .replace(/\{\{SEO_TEXT\}\}/g, esc(seo))
    .replace(/\{\{SEO_PRICE_NOTE\}\}/g, seoPriceNoteHtml(p))
    .replace(/\{\{TABLE_MORE\}\}/g, tableMore)
    .replace(/\{\{VARIANT_PANEL\}\}/g, variantPanel)
    .replace(/\{\{SECTION_TABLE_ROWS\}\}/g, sectionRows);
}

function main() {
  const { products } = loadCatalog();
  const template = fs.readFileSync(templatePath, 'utf8');
  fs.mkdirSync(outDir, { recursive: true });

  const slugs = new Set();
  let written = 0;
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.html')) fs.unlinkSync(path.join(outDir, f));
  }
  for (const p of products) {
    if (!p.slug) continue;
    if (slugs.has(p.slug)) {
      console.warn('Duplicate slug skipped:', p.slug);
      continue;
    }
    slugs.add(p.slug);
    const html = renderProduct(p, template, products);
    fs.writeFileSync(path.join(outDir, `${p.slug}.html`), html);
    written++;
  }

  const indexableSlugs = [...slugs]
    .filter((slug) => {
      const p = products.find((x) => x.slug === slug);
      const v = markVariantGroup(p, products);
      return !v || v.isPrimary;
    })
    .sort();

  const manifest = {
    generated: new Date().toISOString(),
    count: written,
    indexableCount: indexableSlugs.length,
    slugs: [...slugs].sort(),
    indexableSlugs,
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`OK: ${written} landing pages → p/`);
}

main();
