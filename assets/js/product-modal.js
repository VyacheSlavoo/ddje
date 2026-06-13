/* Модальное окно карточки товара в каталоге */
(function () {
  'use strict';
  if (typeof PRODUCTS === 'undefined' || !window.BetoCard) return;

  const modal = document.querySelector('[data-product-modal]');
  if (!modal) return;

  const bySlug = new Map(PRODUCTS.map((p) => [p.slug, p]));
  const { priceHTML } = window.BetoCard;
  const $ = (s, c = modal) => c.querySelector(s);

  const imgEl = $('[data-product-modal-img]');
  const groupEl = $('[data-product-modal-group]');
  const titleEl = $('[data-product-modal-title]');
  const specsEl = $('[data-product-modal-specs]');
  const descEl = $('[data-product-modal-desc]');
  const priceEl = $('[data-product-modal-price]');
  const orderBtn = $('[data-product-modal-order]');
  const scrollEl = $('[data-product-modal-scroll]');
  const closeBtns = modal.querySelectorAll('[data-product-modal-close]');

  const GROUP_TITLES = {
    beton: 'Товарный бетон',
    'beton-tov': 'Товарный бетон',
    granite: 'Бетон на граните',
    'gravel-fine': 'Бетон на мелком щебне',
    'scheme-g': 'Бетон по схеме Г',
    pmd: 'Бетон с ПМД',
    fibro: 'Фибробетон',
    keramzit: 'Керамзитобетон',
    gidro: 'Гидротехнический бетон',
    toshiy: 'Тощий бетон',
    pesobeton: 'Пескобетон',
    suhoy: 'Сухой бетон',
    'rastvor-cps': 'ЦПС',
    'rastvor-klad': 'Кладочный раствор',
    'rastvor-mont': 'Монтажный раствор',
    rastvor: 'Строительный раствор',
    armatura: 'Арматура',
    pesok: 'Песок',
    'arenda-abn': 'Аренда автобетононасоса',
    'arenda-pumi': 'Аренда миксера PUMI',
    'arenda-hose': 'Бетоноводы и трубы',
  };

  let lastFocus = null;

  function groupTitle(p) {
    return GROUP_TITLES[p.imgKey] || p.yandexSection || '';
  }

  function open(slug) {
    const p = bySlug.get(slug);
    if (!p) return;

    lastFocus = document.activeElement;

    const src = typeof productImage === 'function' ? productImage(p) : null;
    const alt = `${p.mark} — Бето+`.replace(/"/g, '');
    if (src) {
      imgEl.src = src;
      imgEl.alt = alt;
      imgEl.hidden = false;
    } else {
      imgEl.removeAttribute('src');
      imgEl.alt = '';
      imgEl.hidden = true;
    }

    groupEl.textContent = groupTitle(p);
    titleEl.textContent = p.mark;
    specsEl.innerHTML = p.specs.map((s) => `<span>${s}</span>`).join('');
    descEl.textContent = p.use || '';
    priceEl.innerHTML = priceHTML(p);
    orderBtn.dataset.order = p.mark;

    if (scrollEl) scrollEl.scrollTop = 0;

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    closeBtns[0]?.focus();
  }

  function close() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.is-open')) {
      document.body.classList.remove('modal-open');
    }
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    lastFocus = null;
  }

  window.BetoProductModal = { open, close };

  function productPageUrl(slug) {
    if (!slug) return null;
    const page = (location.pathname.split('/').pop() || 'index.html').split('?')[0];
    const inProductDir = page.endsWith('.html') && location.pathname.includes('/p/');
    return inProductDir ? `${slug}.html` : `p/${slug}.html`;
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-product-slug]');
    if (trigger && !e.target.closest('[data-order]')) {
      const slug = trigger.dataset.productSlug;
      if (slug) {
        e.preventDefault();
        location.href = productPageUrl(slug);
        return;
      }
    }
    if (modal.classList.contains('is-open') && (e.target === modal || e.target.closest('[data-product-modal-close]'))) {
      e.preventDefault();
      close();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !modal.classList.contains('is-open')) return;
    if (document.querySelector('[data-messenger-modal].is-open')) return;
    e.preventDefault();
    close();
  });
})();
