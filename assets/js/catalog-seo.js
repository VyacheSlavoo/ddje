/* SEO: title, description, canonical и h1 для catalog.html?cat= */
(function () {
  'use strict';

  const DEFAULT_IMAGE = '/assets/img/photos/hero.jpg';

  const CAT = {
    all: {
      title: 'Каталог бетона, растворов и арматуры — цены | Бето+ Москва и МО',
      description:
        'Каталог Бето+: товарный бетон М100–М700, бетон с ПМД, фибробетон, керамзитобетон, растворы, ЦПС, арматура, песок, аренда техники. Цены, характеристики, заказ с доставкой по Москве и МО.',
      h1: 'Каталог материалов и техники',
    },
    beton: {
      title: 'Товарный бетон М100–М700 — цены с площадки | Бето+',
      description:
        'Товарный бетон М100–М700: цены с площадки в Коммунарке и Красногорске. Составы на гравии и граните — отдельные позиции. Доставка по Москве и МО рассчитывается отдельно.',
      h1: 'Товарный бетон',
    },
    special: {
      title: 'Спецбетон: ПМД, фибра, керамзит, гидро — цены | Бето+',
      description:
        'Бетон с противоморозными добавками, фибробетон, керамзитобетон, сухие и тощие смеси. Производство и доставка по Москве и области.',
      h1: 'Спецбетон и сухие смеси',
    },
    rastvor: {
      title: 'Растворы и ЦПС с доставкой — цены | Бето+',
      description:
        'Кладочный и монтажный раствор, цементно-песчаные смеси ЦПС М100–М200. Доставка по Москве и Московской области, круглосуточно.',
      h1: 'Растворы и ЦПС',
    },
    armatura: {
      title: 'Арматура А240, А500, А500С — цены с доставкой | Бето+',
      description:
        'Арматура строительная: А240, А500, А500С, 25Г2С, немерная. Поставка по Москве и МО с площадок Бето+.',
      h1: 'Арматура',
    },
    pesok: {
      title: 'Песок строительный с доставкой — цены | Бето+',
      description:
        'Строительный песок с доставкой по Москве и Московской области. Отгрузка и доставка с площадок в Коммунарке и Красногорске.',
      h1: 'Песок строительный',
    },
    arenda: {
      title: 'Аренда техники в каталоге — АБН, PUMI | Бето+',
      description:
        'Аренда автобетононасосов, PUMI и бетоноводов — позиции и цены в каталоге Бето+. Подробнее на странице аренды техники.',
      h1: 'Аренда техники',
    },
  };

  function setMeta(name, content, attr) {
    attr = attr || 'name';
    if (!content) return;
    let el = document.querySelector(`meta[${attr}="${name}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, name);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  }

  function apply(cat) {
    const meta = CAT[cat] || CAT.all;
    const canonicalPath =
      cat === 'all' ? '/catalog.html' : '/catalog.html?cat=' + encodeURIComponent(cat);
    const canonical =
      typeof window.BetoSiteUrl === 'function' ? window.BetoSiteUrl(canonicalPath) : canonicalPath;
    const ogImage =
      typeof window.BetoSiteUrl === 'function' ? window.BetoSiteUrl(DEFAULT_IMAGE) : DEFAULT_IMAGE;

    document.title = meta.title;
    setMeta('description', meta.description);
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = canonical;

    setMeta('og:title', meta.title, 'property');
    setMeta('og:description', meta.description, 'property');
    setMeta('og:url', canonical, 'property');
    setMeta('og:image', ogImage, 'property');

    const h1 = document.querySelector('.catalog-page__title');
    if (h1) h1.textContent = meta.h1;
  }

  const cat = new URLSearchParams(location.search).get('cat') || 'all';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply(cat));
  else apply(cat);
})();
