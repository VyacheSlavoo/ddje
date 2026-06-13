/* Яндекс.Карты: две площадки + отзывы из yandex-org.json */
(function () {
  'use strict';

  const $ = (s, c) => (c || document).querySelector(s);
  const DELIVERY_RADIUS_KM = 50;
  const DELIVERY_RADIUS_M = DELIVERY_RADIUS_KM * 1000;

  function starsHtml(rating, max) {
    max = max || 5;
    let out = '';
    for (let i = 1; i <= max; i++) {
      const fill = i <= Math.round(rating) ? 'var(--accent)' : '#E0D0C0';
      out += `<svg class="star-svg" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1l1.5 4h4l-3.2 2.4 1.2 4L7 9l-3.5 2.4 1.2-4L1.5 5h4z" fill="currentColor" style="color:${fill}"/></svg>`;
    }
    return out;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    if (!d) return iso;
    const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    return `${Number(d)} ${months[Number(m) - 1] || ''} ${y}`;
  }

  function pluralRu(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  const isAboutPage = () =>
    document.body.classList.contains('about-page') ||
    !!document.querySelector('[data-landing="product"]');

  function dataJsonUrl() {
    const css = document.querySelector('link[href*="assets/css/styles.css"]');
    if (css) return new URL('../data/yandex-org.json', css.href).href;
    return 'assets/data/yandex-org.json';
  }

  function reviewCard(review) {
    const who = [review.author, review.level, formatDate(review.date)].filter(Boolean).join(' · ');
    const source = isAboutPage() ? 'Отзыв клиента' : 'Яндекс.Карты';
    return `<article class="review">
      <div class="review__top">
        <div class="review__stars" aria-label="${review.rating} из 5">${starsHtml(review.rating)}</div>
        <span class="review__source">${source}</span>
      </div>
      <p class="review__text">«${review.text}»</p>
      <span class="review__who">${who}</span>
    </article>`;
  }

  function getReviews() {
    return window.__betoReviews || [];
  }

  function aggregate() {
    const reviews = getReviews();
    const count = reviews.length;
    const rating = count
      ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / count
      : 4;
    return { rating, count };
  }

  function renderPlaces(orgs, activeId) {
    const box = $('[data-yandex-places]');
    if (!box) return;
    box.innerHTML = orgs
      .map((o) => {
        const active = o.id === activeId ? ' is-active' : '';
        const score = o.rating.toFixed(1).replace('.', ',');
        const mapLink = isAboutPage() ? 'Маршрут →' : 'На Яндекс.Картах →';
        return `<button type="button" class="yandex-place${active}" data-place-id="${o.id}">
          <span class="yandex-place__row">
            <strong class="yandex-place__city">${o.city}</strong>
            <span class="yandex-place__score">${score}</span>
          </span>
          <span class="yandex-place__addr">${o.address}</span>
          <span class="yandex-place__meta">${o.reviewCount} ${pluralRu(o.reviewCount, 'отзыв', 'отзыва', 'отзывов')}</span>
          <span class="yandex-place__coverage">Зона доставки до ${DELIVERY_RADIUS_KM} км</span>
          <a class="yandex-place__link" href="${o.url}" target="_blank" rel="nofollow noopener" onclick="event.stopPropagation()">${mapLink}</a>
        </button>`;
      })
      .join('');
    box.querySelectorAll('[data-place-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.placeId;
        renderPlaces(orgs, id);
        focusOrg(orgs, id);
      });
    });
  }

  function renderReviews() {
    const grid = $('[data-yandex-reviews]');
    if (!grid) return;
    const reviews = getReviews();
    grid.innerHTML =
      reviews.map((r) => reviewCard(r)).join('') ||
      '<p class="yandex-empty">Отзывы загружаются с Яндекс.Карт. Откройте карточку организации по ссылке выше.</p>';
  }

  function renderReviewsHead() {
    const bar = $('[data-yandex-reviews-head]');
    if (!bar) return;
    const agg = aggregate();
    const score = agg.rating.toFixed(1).replace('.', ',');
    bar.innerHTML = `
      <h3 class="yandex-reviews__title">Отзывы клиентов</h3>
      <div class="yandex-reviews-summary" aria-label="Средний рейтинг ${score} из 5">
        <span class="yandex-reviews-summary__stars" aria-hidden="true">${starsHtml(agg.rating)}</span>
        <span class="yandex-reviews-summary__score">${score}</span>
        <span class="yandex-reviews-summary__meta">${agg.count} ${pluralRu(agg.count, 'отзыв', 'отзыва', 'отзывов')}</span>
      </div>`;
  }

  function renderHead() {
    const head = $('[data-yandex-head]');
    if (!head) return;
    const agg = aggregate();
    const score = agg.rating.toFixed(1).replace('.', ',');
    const lead = isAboutPage()
      ? `Коммунарка и Красногорск — доставка в радиусе ${DELIVERY_RADIUS_KM} км от каждой точки`
      : `Две точки отгрузки в Москве и области · зона доставки до ${DELIVERY_RADIUS_KM} км · 24/7`;
    head.innerHTML = `
      <div class="yandex-head__main">
        <div class="section-rule"></div>
        <h2 class="h2 yandex-head__title">Площадки и отзывы</h2>
        <p class="yandex-head__lead">${lead}</p>
      </div>
      <div class="yandex-head__badge" aria-label="Средний рейтинг ${score} из 5, ${agg.count} отзывов">
        <div class="yandex-badge__stars" aria-hidden="true">${starsHtml(agg.rating)}</div>
        <span class="yandex-badge__score">${score}</span>
        <span class="yandex-badge__label">/ 5 · ${agg.count} ${pluralRu(agg.count, 'отзыв', 'отзыва', 'отзывов')}</span>
      </div>`;
  }

  function renderCoverageLegend() {
    const block = $('.yandex-map-block');
    if (!block || block.querySelector('.yandex-coverage')) return;
    const legend = document.createElement('div');
    legend.className = 'yandex-coverage';
    legend.innerHTML = `
      <span class="yandex-coverage__mark" aria-hidden="true"></span>
      <span><strong>Зона доставки:</strong> радиус ${DELIVERY_RADIUS_KM} км от каждой площадки</span>`;
    block.appendChild(legend);
  }

  let mapInstance;
  let placemarks = {};

  function focusOrg(orgs, id) {
    const org = orgs.find((o) => o.id === id);
    if (!org || !mapInstance || !window.ymaps) return;
    mapInstance.setCenter(org.coords, 9, { duration: 300 });
    const pm = placemarks[id];
    if (pm) pm.balloon.open();
  }

  function initMap(orgs) {
    const el = document.getElementById('yandexMap');
    if (!el) return;
    el.setAttribute('aria-label', `Карта площадок Бето+ с зонами доставки ${DELIVERY_RADIUS_KM} км`);

    const pts = orgs.map((o) => `${o.coords[1]},${o.coords[0]},pm2rdm`).join('~');
    const centerLat = (orgs[0].coords[0] + orgs[1].coords[0]) / 2;
    const centerLon = (orgs[0].coords[1] + orgs[1].coords[1]) / 2;

    function iframeFallback() {
      el.innerHTML = `<iframe src="https://yandex.ru/map-widget/v1/?ll=${centerLon},${centerLat}&z=8&pt=${pts}&l=map" width="100%" height="100%" frameborder="0" allowfullscreen loading="lazy" title="Бето+ на карте с зоной доставки ${DELIVERY_RADIUS_KM} км"></iframe>`;
    }

    if (!window.ymaps) {
      iframeFallback();
      return;
    }

    window.ymaps.ready(() => {
      mapInstance = new window.ymaps.Map(
        'yandexMap',
        { center: orgs[0].coords, zoom: 9, controls: ['zoomControl', 'fullscreenControl'] },
        { suppressMapOpenBlock: true }
      );
      orgs.forEach((o) => {
        const circle = new window.ymaps.Circle(
          [o.coords, DELIVERY_RADIUS_M],
          {
            hintContent: `Зона доставки ${o.city}: до ${DELIVERY_RADIUS_KM} км`,
            balloonContent: `<strong>Зона доставки ${o.city}</strong><br>Радиус ${DELIVERY_RADIUS_KM} км от площадки`,
          },
          {
            fillColor: '#D64A2B12',
            strokeColor: '#D64A2B',
            strokeOpacity: 0.35,
            strokeWidth: 1.5,
          }
        );
        mapInstance.geoObjects.add(circle);
      });
      orgs.forEach((o) => {
        const pm = new window.ymaps.Placemark(
          o.coords,
          {
            balloonContentHeader: o.name,
            balloonContentBody: `<p>${o.address}</p><p><a href="${o.url}" target="_blank" rel="noopener">${isAboutPage() ? 'Как добраться' : 'Открыть в Яндекс.Картах'}</a></p>`,
            hintContent: o.city,
          },
          { preset: 'islands#redCircleDotIcon' }
        );
        pm.events.add('click', () => {
          renderPlaces(orgs, o.id);
        });
        placemarks[o.id] = pm;
        mapInstance.geoObjects.add(pm);
      });
      const bounds = mapInstance.geoObjects.getBounds();
      if (bounds) mapInstance.setBounds(bounds, { checkZoomRange: true, zoomMargin: 48 });
    });
  }

  function loadYmaps() {
    return new Promise((resolve) => {
      if (window.ymaps) {
        resolve();
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://api-maps.yandex.ru/2.1/?lang=ru_RU';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }

  async function init() {
    const block = $('[data-yandex-block]');
    if (!block) return;

    let data;
    try {
      const res = await fetch(dataJsonUrl(), { cache: 'no-cache' });
      data = await res.json();
    } catch (e) {
      console.error('yandex-org.json', e);
      return;
    }

    const orgs = data.orgs || [];
    window.__betoYandexOrgs = orgs;
    window.__betoReviews = data.reviews || [];

    renderHead();
    renderCoverageLegend();
    renderReviewsHead();
    renderPlaces(orgs, orgs[0]?.id);
    renderReviews();

    await loadYmaps();
    initMap(orgs);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
