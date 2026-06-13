/* ==========================================================================
   Бето+ — клиентская логика (vanilla JS)
   ========================================================================== */
(function(){
  'use strict';
  const $  = (s,c=document)=>c.querySelector(s);
  const $$ = (s,c=document)=>Array.from(c.querySelectorAll(s));
  const fmt = n => new Intl.NumberFormat('ru-RU').format(Math.round(n));
  /** \b не работает с кириллицей в JS — ищем марку без word boundary */
  const markFromText = (text) => (text && text.match(/М\d{2,3}/i)?.[0]) || '';
  const hasMark = (text, mark) => new RegExp('М' + mark.replace(/\D/g, ''), 'i').test(text || '');

  /* ---------- header: активный пункт меню + бургер ---------- */
  (function syncNavCurrent() {
    const page = (location.pathname.split('/').pop() || 'index.html').split('?')[0];
    $$('.nav a').forEach((a) => {
      const href = (a.getAttribute('href') || '').split('?')[0].split('#')[0];
      if (href === page) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  })();

  const header = $('.header'), burger = $('.burger');
  if(burger && header){
    burger.addEventListener('click',()=>{
      const open = header.classList.toggle('menu-open');
      burger.setAttribute('aria-expanded', open ? 'true':'false');
    });
  }

  /* ---------- год в футере ---------- */
  $$('[data-year]').forEach(el=>el.textContent=new Date().getFullYear());

  /* ---------- карточка товара (общий шаблон) ---------- */
  function priceHTML(p){
    if(p.price==null) return '<span class="card__price card__price--none">По запросу</span>';
    return `<span class="card__price">${fmt(p.price)}&nbsp;₽ <small>/ ${p.unit}</small></span>`;
  }

  function cardShortMark(p){
    const m = markFromText(p.mark);
    if(m) return m.toUpperCase();
    const b = p.mark.match(/\bB[\d,.]+/i);
    if(b) return b[0];
    return p.mark.length > 28 ? p.mark.slice(0, 26) + '…' : p.mark;
  }

  function cardPlaceholderHTML(p){
    const sm = cardShortMark(p);
    const cls = p.cls && p.cls !== '—' ? p.cls : (p.unit || '');
    return `<div class="card__ph card__ph--${p.cat}"><span class="card__ph-mark">${sm}</span><span class="card__ph-cls">${cls}</span></div>`;
  }

  function cardMediaHTML(p){
    const src = typeof productImage === 'function' ? productImage(p) : null;
    const alt = `${p.mark} — Бето+`.replace(/"/g, '');
    if(src){
      return `<img class="card__img" src="${src}" alt="${alt}" loading="lazy" width="400" height="300" decoding="async" data-cat="${p.cat}">`;
    }
    return cardPlaceholderHTML(p);
  }

  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img.classList || !img.classList.contains('card__img')) return;
    const wrap = img.closest('.card__media');
    if (!wrap || wrap.querySelector('.card__ph')) return;
    const cat = img.dataset.cat || 'beton';
    const alt = img.alt || '';
    const sm = markFromText(alt) || alt.slice(0, 24);
    img.replaceWith(Object.assign(document.createElement('div'), {
      className: `card__ph card__ph--${cat}`,
      innerHTML: `<span class="card__ph-mark">${sm}</span><span class="card__ph-cls"></span>`,
    }));
  }, true);

  function cardHTML(p, opts){
    opts = opts || {};
    if (opts.compact) return cardRowHTML(p);
    const showMedia = opts.showMedia !== false;
    const hotTag = p.popular ? '<span class="card__tag card__tag--hot">Хит</span>' : '';
    const use = p.use ? `<p class="card__use">${p.use}</p>` : '';
    const esc = s => String(s).replace(/"/g, '&quot;');
    const media = showMedia
      ? `<div class="card__media">${cardMediaHTML(p)}${hotTag}</div>`
      : '';
    return `<article class="card${showMedia ? '' : ' card--compact'}" data-slug="${esc(p.slug||'')}" data-img-key="${esc(p.imgKey||'')}">
      ${media}
      <div class="card__body">
        <h3 class="card__mark">${p.mark}</h3>
        <div class="card__specs">${p.specs.map(s=>`<span>${s}</span>`).join('')}</div>
        ${use}
        <div class="card__foot">
          ${priceHTML(p)}
          <button type="button" class="btn btn--sm" data-order="${esc(p.mark)}">Заказать</button>
        </div>
      </div>
    </article>`;
  }

  function highlightText(text, q){
    if (!q || q.length < 2) return text;
    const low = text.toLowerCase();
    const qi = q.toLowerCase();
    const i = low.indexOf(qi);
    if (i < 0) return text;
    return `${text.slice(0, i)}<mark class="catalog-hl">${text.slice(i, i + qi.length)}</mark>${text.slice(i + qi.length)}`;
  }

  function productPageHref(slug) {
    return slug ? `p/${slug}.html` : '#';
  }

  function catalogRowMark(p, items){
    const dup = items && items.filter((x) => x.mark === p.mark).length > 1;
    if (!dup || p.price == null) return p.mark;
    return `${p.mark} · ${fmt(p.price)} ₽`;
  }

  function cardRowHTML(p, opts){
    opts = opts || {};
    const esc = s => String(s).replace(/"/g, '&quot;');
    const hot = p.popular ? '<span class="catalog-row__hot">Хит</span>' : '';
    const rowMark = catalogRowMark(p, opts.items);
    const mark = opts.q ? highlightText(rowMark, opts.q) : rowMark;
    const specHtml = (s) => (opts.q && s.length >= 2 ? highlightText(s, opts.q) : s);
    const slug = esc(p.slug || '');
    const href = productPageHref(p.slug);
    return `<article class="catalog-row${p.popular ? ' catalog-row--hot' : ''}" data-slug="${slug}" data-product-slug="${slug}" data-img-key="${esc(p.imgKey||'')}" tabindex="0" title="Подробнее: ${esc(p.mark)}">
      <h3 class="catalog-row__mark"><a class="catalog-row__link" href="${href}">${mark}</a></h3>
      <div class="card__specs catalog-row__specs">${p.specs.map(s=>`<span>${specHtml(s)}</span>`).join('')}</div>
      <div class="catalog-row__meta">${hot}<div class="catalog-row__price">${priceHTML(p)}</div></div>
      <a class="btn btn--sm catalog-row__btn" href="${href}">Подробнее</a>
    </article>`;
  }

  function priceListHeaderHTML(){
    return `<div class="catalog-rows-hd" aria-hidden="true">
      <span>Наименование</span>
      <span>Характеристики</span>
      <span>Цена</span>
      <span></span>
    </div>`;
  }

  function groupBannerMarks(items) {
    const seen = new Set();
    const labels = [];
    for (const p of items) {
      const label = cardShortMark(p);
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
    return labels;
  }

  function groupBannerPriceHTML(items) {
    const priced = items.filter((p) => p.price != null && p.price > 0);
    if (!priced.length) return '';
    const unit = priced[0].unit || 'м³';
    const prices = priced.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    if (min === max) {
      return `<span class="catalog-group__price">${fmt(min)}&nbsp;₽<span class="catalog-group__unit">/${unit}</span></span>`;
    }
    return `<span class="catalog-group__price">${fmt(min)}–${fmt(max)}&nbsp;₽<span class="catalog-group__unit">/${unit}</span></span>`;
  }

  function groupBannerChipsHTML(labels) {
    if (!labels.length) return '';
    const maxChips = 10;
    const shown = labels.slice(0, maxChips);
    const extra = labels.length - shown.length;
    const chips = shown.map((m) => `<span class="catalog-group__chip">${m}</span>`).join('');
    const more =
      extra > 0 ? `<span class="catalog-group__chip catalog-group__chip--more">+${extra}</span>` : '';
    return `<div class="catalog-group__chips" aria-label="Марки в разделе">${chips}${more}</div>`;
  }

  function groupBannerHTML(title, items, sectionId){
    const rep = items[0];
    if (!rep) return `<h2 class="catalog-group__hd">${title} <span>0</span></h2>`;
    const src = typeof productImage === 'function' ? productImage(rep) : null;
    const alt = `${title} — Бето+`.replace(/"/g, '');
    const img = src
      ? `<div class="catalog-group__visual"><img src="${src}" alt="${alt}" loading="lazy" width="800" height="300" decoding="async"></div>`
      : `<div class="catalog-group__visual catalog-group__visual--ph card__ph card__ph--${rep.cat}"><span class="card__ph-mark">${cardShortMark(rep)}</span></div>`;
    const marks = groupBannerMarks(items);
    const priceHTML = groupBannerPriceHTML(items);
    const chipsHTML = groupBannerChipsHTML(marks);
    const countLabel =
      items.length === 1 ? 'позиция' : items.length < 5 ? 'позиции' : 'позиций';
    const cat =
      typeof CATEGORIES !== 'undefined' ? CATEGORIES.find((c) => c.id === rep.cat) : null;
    const sparse = marks.length <= 3 || items.length <= 4;
    const density = marks.length >= 7 ? 'is-dense' : sparse ? 'is-sparse' : '';
    const hint =
      sparse && cat?.desc
        ? `<p class="catalog-group__hint">${cat.desc}</p>`
        : '';
    const chipsRow = chipsHTML
      ? `<div class="catalog-group__chips-row">${chipsHTML}</div>`
      : hint
        ? `<div class="catalog-group__chips-row catalog-group__chips-row--hint">${hint}</div>`
        : '';
    const hintBelow = chipsHTML && sparse && cat?.desc ? hint : '';

    return `<div class="catalog-group__head">
      ${img}
      <div class="catalog-group__meta ${density}">
        <div class="catalog-group__bar">
          <div class="catalog-group__intro">
            <h2 class="catalog-group__hd"${sectionId ? ` id="${sectionId}-title"` : ''}>${title}</h2>
            <p class="catalog-group__sub"><span class="catalog-group__badge">${items.length}</span> ${countLabel} · таблица ниже</p>
          </div>
          <div class="catalog-group__aside">
            ${priceHTML ? `<div class="catalog-group__price-wrap">${priceHTML}</div>` : ''}
          </div>
        </div>
        ${chipsRow}
        ${hintBelow}
      </div>
    </div>`;
  }

  window.BetoCard = { fmt, cardHTML, cardRowHTML, groupBannerHTML, priceListHeaderHTML, cardMediaHTML, priceHTML, highlightText, productPageHref };

  /* ---------- подбор марки бетона по задаче ---------- */
  (function initGradePicker() {
    const root = $('[data-grade-picker]');
    if (!root) return;

    const data = {
      strip: {
        title: 'Бетон М200 (B15)',
        text: 'Подходит для ленточных фундаментов под легкие постройки, отмосток и подготовительных работ, когда нет высокой нагрузки от тяжелых стен.',
        cls: 'B15',
        frost: 'F150',
        water: 'W4',
        flow: 'P3–P4',
        check: 'Размеры опалубки, подъезд миксера и нужна ли подача насосом.',
        upgrade: 'Если дом тяжелый, грунты сложные или проект требует повышенную прочность.',
        order: 'Бетон М200 (B15)',
        extra: 'Задача: ленточный фундамент. Помогите проверить объем, доставку и нужна ли подача насосом.',
        href: 'catalog.html?q=М200',
      },
      slab: {
        title: 'Бетон М300 (B22.5)',
        text: 'Рабочий выбор для плитных фундаментов, гаражей и домов с более высокой нагрузкой. Часто берут для монолитной плиты под коттедж.',
        cls: 'B22.5',
        frost: 'F150–F200',
        water: 'W6',
        flow: 'P4',
        check: 'Толщину плиты, армирование, грунты, наличие проекта и требуемый объем в м³.',
        upgrade: 'Если проектом указана повышенная нагрузка или нужен бетон на граните — рассмотрите М350.',
        order: 'Бетон М300 (B22.5)',
        extra: 'Задача: плитный фундамент. Нужно рассчитать марку, объем и доставку.',
        href: 'catalog.html?q=М300',
      },
      screed: {
        title: 'Бетон М150–М250',
        text: 'Для обычной стяжки чаще достаточно М150. Для гаража, склада или пола с нагрузкой от автомобиля лучше рассмотреть М250.',
        cls: 'B12.5–B20',
        frost: 'F50–F150',
        water: 'W2–W4',
        flow: 'P3–P4',
        check: 'Толщину слоя, площадь помещения, будущую нагрузку и есть ли теплый пол.',
        upgrade: 'Если это гараж, въездная зона или пол под тяжелое оборудование.',
        order: 'Бетон М250 (B20)',
        extra: 'Задача: стяжка или пол. Помогите подобрать марку по нагрузке.',
        href: 'catalog.html?q=М250',
      },
      blind: {
        title: 'Бетон М200 (B15)',
        text: 'Подходит для отмосток, садовых дорожек, площадок и въездов при правильной подготовке основания и водоотведении.',
        cls: 'B15',
        frost: 'F150',
        water: 'W4',
        flow: 'P3–P4',
        check: 'Площадь, толщину слоя, основание, уклон и возможность подъезда миксера.',
        upgrade: 'Если по площадке будет регулярно ездить тяжелый транспорт.',
        order: 'Бетон М200 (B15)',
        extra: 'Задача: отмостка, дорожки или площадка. Нужно рассчитать объем и доставку.',
        href: 'catalog.html?q=М200',
      },
      monolith: {
        title: 'Бетон М350 (B25)',
        text: 'Для несущих монолитных конструкций обычно выбирают более прочные составы. М350 часто используют для колонн, стен, перекрытий и ответственных узлов.',
        cls: 'B25',
        frost: 'F200',
        water: 'W6–W8',
        flow: 'P4',
        check: 'Проектную марку, класс, подвижность, наполнитель, график подачи и необходимость бетононасоса.',
        upgrade: 'Если проект требует гранитный щебень, высокий W/F или непрерывную подачу большим объемом.',
        order: 'Бетон М350 (B25)',
        extra: 'Задача: монолитные конструкции. Нужен расчет марки, графика подачи и насоса.',
        href: 'catalog.html?q=М350',
      },
      winter: {
        title: 'Бетон с ПМД М300–М350',
        text: 'Для зимней заливки нужен состав с противоморозными добавками и согласованный режим подачи, чтобы смесь приехала к готовой площадке без простоев.',
        cls: 'B22.5–B25',
        frost: 'F150–F200',
        water: 'W6',
        flow: 'P3–P4',
        check: 'Температуру на объекте, время заливки, объем, прогрев, укрытие и готовность бригады.',
        upgrade: 'Если объект ответственный, есть низкие температуры или нужен запас по прочности.',
        order: 'Бетон с ПМД М300–М350',
        extra: 'Задача: зимняя заливка. Нужно подобрать ПМД, марку и время подачи.',
        href: 'catalog.html?q=ПМД',
      },
    };

    const title = $('[data-grade-title]', root);
    const text = $('[data-grade-text]', root);
    const cls = $('[data-grade-class]', root);
    const frost = $('[data-grade-frost]', root);
    const water = $('[data-grade-water]', root);
    const flow = $('[data-grade-flow]', root);
    const check = $('[data-grade-check]', root);
    const upgrade = $('[data-grade-upgrade]', root);
    const order = $('[data-grade-order]', root);
    const link = $('[data-grade-link]', root);
    const buttons = $$('[data-grade-option]', root);

    function setText(el, value) {
      if (el) el.textContent = value;
    }

    function apply(key) {
      const item = data[key] || data.strip;
      buttons.forEach((button) => {
        const active = button.dataset.gradeOption === key;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      setText(title, item.title);
      setText(text, item.text);
      setText(cls, item.cls);
      setText(frost, item.frost);
      setText(water, item.water);
      setText(flow, item.flow);
      setText(check, item.check);
      setText(upgrade, item.upgrade);

      if (order) {
        order.dataset.order = item.order;
        order.dataset.orderExtra = item.extra;
      }
      if (link) link.href = item.href;
    }

    buttons.forEach((button) => {
      button.addEventListener('click', () => apply(button.dataset.gradeOption || 'strip'));
    });

    apply(root.querySelector('.grade-option.is-active')?.dataset.gradeOption || 'strip');
  })();

  /* ---------- аренда техники: быстрый подбор сценария ---------- */
  (function initRentPicker() {
    const root = $('[data-rent-picker]');
    if (!root) return;

    const data = {
      private: {
        title: 'АБН 20–32 м',
        text: 'Подходит для большинства частных объектов: фундамент, плита, подача через участок или на небольшую высоту.',
        reach: '20–32 м',
        check: 'подъезд и точку подачи',
        order: 'аренда АБН 20–32 м',
        extra: 'Объект: частный дом. Нужно подобрать вылет и время подачи.',
      },
      tight: {
        title: 'PUMI или бетоноводы',
        text: 'Если обычный миксер или насос не проходит к точке заливки, смотрим PUMI, дополнительные бетоноводы и схему подачи.',
        reach: '28–32 м / линия',
        check: 'ширину проезда и препятствия',
        order: 'аренда PUMI или бетоноводов',
        extra: 'Объект: стесненный подъезд. Нужно подобрать PUMI или линию бетоноводов.',
      },
      floor: {
        title: 'АБН 34–46 м',
        text: 'Для перекрытий, этажей и подачи через препятствия нужен запас по стреле, чтобы не работать на предельном вылете.',
        reach: '34–46 м',
        check: 'высоту, оси и место установки',
        order: 'аренда АБН 34–46 м',
        extra: 'Объект: перекрытие или подача на этаж. Нужно подобрать вылет с запасом.',
      },
      big: {
        title: 'АБН 48–58 м',
        text: 'Для крупных монолитных заливок важны вылет, темп подачи, график миксеров и минимизация простоев на смене.',
        reach: '48–58 м',
        check: 'объем, график и смену',
        order: 'аренда АБН 48–58 м',
        extra: 'Объект: большой объем. Нужно согласовать насос, график миксеров и смену.',
      },
    };

    const title = $('[data-rent-title]', root);
    const text = $('[data-rent-text]', root);
    const reach = $('[data-rent-reach]', root);
    const check = $('[data-rent-check]', root);
    const order = $('[data-rent-order]', root);
    const buttons = $$('[data-rent-option]', root);

    function setText(el, value) {
      if (el) el.textContent = value;
    }

    function apply(key) {
      const item = data[key] || data.private;
      buttons.forEach((button) => {
        const active = button.dataset.rentOption === key;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      setText(title, item.title);
      setText(text, item.text);
      setText(reach, item.reach);
      setText(check, item.check);
      if (order) {
        order.dataset.order = item.order;
        order.dataset.orderExtra = item.extra;
      }
    }

    buttons.forEach((button) => {
      button.addEventListener('click', () => apply(button.dataset.rentOption || 'private'));
    });
    apply(root.querySelector('.rent-option.is-active')?.dataset.rentOption || 'private');
  })();

  /* ---------- заказ: выбор мессенджера ---------- */
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-order]');
    if (!o) return;
    e.preventDefault();
    const product = o.dataset.order;
    const extra = o.dataset.orderExtra || '';
    const label = product && product !== 'true' ? product : '';
    if (window.BetoMessengerPicker) {
      window.BetoMessengerPicker.open(label, extra);
      return;
    }
    const url = window.BetoTgOrderUrl
      ? window.BetoTgOrderUrl(label, extra)
      : 'https://t.me/+79516457971';
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  /* ---------- посадочные страницы в колонке «Каталог» ---------- */
  (function initFooterCatalogLinks() {
    const catalogCol = $('[data-footer-catalog]');
    if (!catalogCol || typeof PRODUCTS === 'undefined') return;

    const isProductPage = location.pathname.includes('/p/') || document.querySelector('main[data-landing="product"]');
    const isArticlePage = location.pathname.includes('/articles/');

    let baseProduct = 'p/';
    let baseRoot = '';

    if (isProductPage) {
      baseProduct = '';
      baseRoot = '../';
    } else if (isArticlePage) {
      baseProduct = '../p/';
      baseRoot = '../';
    }

    const categories = {
      beton: { title: 'Товарный бетон', links: [] },
      special: { title: 'Специальный бетон', links: [] },
      rastvor: { title: 'Растворы и ЦПС', links: [] },
      armatura: { title: 'Арматура', links: [] },
      pesok: { title: 'Строительный песок', links: [] },
      arenda: { title: 'Аренда техники', links: [] },
    };

    const seen = new Set();
    PRODUCTS.forEach((p) => {
      if (!p.slug || !p.mark) return;
      if (seen.has(p.mark)) return;
      seen.add(p.mark);

      const href = `${baseProduct}${p.slug}.html`;
      if (categories[p.cat]) {
        categories[p.cat].links.push({ href, name: p.mark });
      }
    });

    categories.beton.links.unshift(
      { href: `${baseRoot}beton-m200.html`, name: 'Бетон М200' },
      { href: `${baseRoot}beton-m300.html`, name: 'Бетон М300' }
    );
    categories.arenda.links.unshift(
      { href: `${baseRoot}arenda-tehniki.html`, name: 'Аренда автобетононасоса' }
    );

    let groupsHtml = '';
    for (const key in categories) {
      const cat = categories[key];
      if (!cat.links.length) continue;

      cat.links.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      const linksHtml = cat.links.map((l) => `<a href="${l.href}">${l.name}</a>`).join('');

      groupsHtml += `
        <details class="footer__catalog-group">
          <summary>${cat.title}</summary>
          <div class="footer__catalog-group-links">
            ${linksHtml}
          </div>
        </details>
      `;
    }

    if (!groupsHtml) return;

    const wrap = document.createElement('div');
    wrap.className = 'footer__catalog-groups';
    wrap.innerHTML = groupsHtml;
    catalogCol.appendChild(wrap);
  })();

  /* ---------- тост ---------- */
  function toast(msg){
    let t=$('.toast');
    if(!t){t=document.createElement('div');t.className='toast';document.body.appendChild(t);}
    t.textContent=msg; t.classList.add('show');
    setTimeout(()=>t.classList.remove('show'),3600);
  }
  window.BetoToast = toast;
})();
