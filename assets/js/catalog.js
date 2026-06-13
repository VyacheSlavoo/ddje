/* Каталог: фильтры, фасеты, пагинация, URL */
(function () {
  'use strict';
  if (typeof PRODUCTS === 'undefined' || !window.BetoCard) return;

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const { cardRowHTML, groupBannerHTML, priceListHeaderHTML, fmt } = window.BetoCard;
  const PER_PAGE_GRID = 24;
  const COLLAPSE_ROWS = 12;

  const grid = $('[data-catalog]');
  if (!grid) return;

  const shell = $('.catalog-shell');
  const activeEl = $('[data-active-filters]');
  const facetMarks = $('[data-facet-mark]');
  const searchEl = $('[data-search]');
  const searchClear = $('[data-search-clear]');
  const sortBarEl = $('[data-catalog-sort]');
  const countEl = $('[data-count]');
  const countTotalEl = $('[data-count-total]');
  const pagerEl = $('[data-pager]');
  const filterPanel = $('[data-filter-panel]');
  const filterToggle = $('[data-filter-toggle]');
  const filterClose = $('[data-filter-close]');
  const filterApply = $('[data-filter-apply]');
  const resetMarksBtn = $('[data-filter-reset]');
  const sectionNavEl = $('[data-section-nav]');
  const scrollTopBtn = $('[data-scroll-top]');
  const filterBadge = $('[data-filter-badge]');
  const catLinksEl = $('[data-cat-links]');
  const catalogHubEl = $('[data-catalog-hub]');
  const toolbarActionsEl = $('[data-catalog-toolbar-actions]');

  const expandedSections = new Set();
  let sectionObserver = null;

  const MARK_ORDER = ['М100', 'М150', 'М200', 'М250', 'М300', 'М350', 'М400', 'М450', 'М500', 'М550', 'М600', 'М700'];

  function productMarks(p) {
    return p.specs.filter((s) => /^М\d/i.test(s)).map((s) => s.toUpperCase());
  }

  function productText(p) {
    return (p.mark + ' ' + p.use + ' ' + p.specs.join(' ') + ' ' + p.yandexSection).toLowerCase();
  }

  function normalizeSort(raw) {
    if (raw === 'price-asc' || raw === 'price-desc' || raw === 'price') return 'price';
    return 'section';
  }

  function parseUrl() {
    const p = new URLSearchParams(location.search);
    return {
      cat: p.get('cat') || 'all',
      q: (p.get('q') || '').toLowerCase().trim(),
      sort: normalizeSort(p.get('sort')),
      page: Math.max(1, parseInt(p.get('page') || '1', 10) || 1),
      sections: (p.get('section') || '').split(',').filter(Boolean),
      marks: (p.get('mark') || '').split(',').filter(Boolean),
      units: (p.get('unit') || '').split(',').filter(Boolean),
      priceMin: p.get('priceMin') ? parseInt(p.get('priceMin'), 10) : null,
      priceMax: p.get('priceMax') ? parseInt(p.get('priceMax'), 10) : null,
    };
  }

  function perPage() {
    return PER_PAGE_GRID;
  }

  function isFlatPriceList() {
    return state.q || state.sections.length || state.marks.length || state.units.length
      || state.priceMin != null || state.priceMax != null;
  }

  function isFullPriceList() {
    return state.sort === 'section' && !isFlatPriceList();
  }

  function sectionDomId(title) {
    let h = 0;
    for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
    return 'cat-sec-' + h.toString(36);
  }

  function activeFilterCount() {
    return state.marks.length + (state.q ? 1 : 0);
  }

  function updateFilterBadge() {
    const n = activeFilterCount();
    if (filterBadge) {
      filterBadge.textContent = n > 0 ? String(n) : '';
      filterBadge.hidden = n === 0;
    }
  }

  function sectionsWithCollapse() {
    if (!isFullPriceList()) return [];
    return splitSectionGroups(filteredList())
      .filter((g) => g.items.length > COLLAPSE_ROWS)
      .map((g) => g.groupKey);
  }

  function expandAllSections() {
    sectionsWithCollapse().forEach((t) => expandedSections.add(t));
    renderGrid();
  }

  function collapseAllSections() {
    expandedSections.clear();
    renderGrid();
  }

  function renderCatalogHub() {
    if (!catalogHubEl) return;
    if (state.cat === 'beton') {
      catalogHubEl.hidden = false;
      catalogHubEl.innerHTML =
        '<a href="catalog.html?cat=beton">← Товарный бетон</a> · цены и марки М100–М700, доставка';
    } else if (state.cat === 'all' && !state.q && !state.marks.length) {
      catalogHubEl.hidden = false;
      catalogHubEl.innerHTML =
        'Популярное: <a href="beton.html">товарный бетон</a> · <a href="beton-m300.html">М300</a> · <a href="arenda-tehniki.html">аренда насоса</a>';
    } else {
      catalogHubEl.hidden = true;
      catalogHubEl.innerHTML = '';
    }
  }

  function renderCatLinks() {
    if (!catLinksEl || typeof CATEGORIES === 'undefined') return;
    const counts = countByCat();
    const short = {
      beton: 'Бетон',
      special: 'Спец-бетон',
      rastvor: 'Растворы',
      armatura: 'Арматура',
      pesok: 'Песок',
      arenda: 'Аренда',
    };
    catLinksEl.innerHTML =
      `<a class="catalog-catlinks__a${state.cat === 'all' ? ' is-active' : ''}" href="catalog.html">Все <span>${counts.all || 0}</span></a>` +
      CATEGORIES.map((c) => {
      const active = state.cat === c.id ? ' is-active' : '';
      const label = short[c.id] || c.name.split(' ')[0];
      return `<a class="catalog-catlinks__a${active}" href="catalog.html?cat=${c.id}">${label} <span>${counts[c.id] || 0}</span></a>`;
    }).join('');
  }

  function openFilterPanel() {
    filterPanel?.classList.add('is-open');
    document.body.classList.add('catalog-filters-open');
  }

  function renderToolbarActions() {
    if (!toolbarActionsEl) return;
    const parts = [];
    const collapsible = sectionsWithCollapse();
    if (collapsible.length) {
      const allOpen = collapsible.every((t) => expandedSections.has(t));
      parts.push(
        `<button type="button" class="btn btn--ghost btn--sm" data-expand-all ${allOpen ? 'disabled' : ''}>Развернуть все</button>`,
        `<button type="button" class="btn btn--ghost btn--sm" data-collapse-all ${expandedSections.size ? '' : 'disabled'}>Свернуть</button>`
      );
    }
    toolbarActionsEl.innerHTML = parts.join('');
    toolbarActionsEl.hidden = parts.length === 0;
  }

  function updateFilterApplyLabel() {
    if (!filterApply) return;
    const mobile = window.matchMedia('(max-width: 980px)').matches;
    filterApply.textContent = mobile ? 'Готово' : 'Применить';
  }

  function updateMobileCatalogUi() {
    updateFilterApplyLabel();
    if (!searchEl) return;
    const mobile = window.matchMedia('(max-width: 720px)').matches;
    searchEl.placeholder = mobile
      ? 'Поиск: М300, ПМД, арматура…'
      : 'Поиск: М300, ПМД, гравий, АБН 24м…';
  }

  function observeSectionNav() {
    if (!sectionNavEl || sectionNavEl.hidden) {
      sectionObserver?.disconnect();
      sectionObserver = null;
      return;
    }
    const links = $$('.catalog-jump__link', sectionNavEl);
    const sections = $$('.catalog-group[id]', grid);
    if (!sections.length || !links.length) return;
    sectionObserver?.disconnect();
    sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.id;
          links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + id));
        });
      },
      { rootMargin: '-80px 0px -55% 0px', threshold: 0 }
    );
    sections.forEach((s) => sectionObserver.observe(s));
  }

  let state = parseUrl();
  let debounceTimer;

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.q) p.set('q', state.q);
    if (state.sort === 'price') p.set('sort', 'price-asc');
    if (state.page > 1) p.set('page', String(state.page));
    if (state.sections.length) p.set('section', state.sections.join(','));
    if (state.marks.length) p.set('mark', state.marks.join(','));
    if (state.units.length) p.set('unit', state.units.join(','));
    if (state.priceMin != null) p.set('priceMin', String(state.priceMin));
    if (state.priceMax != null) p.set('priceMax', String(state.priceMax));
    const qs = p.toString();
    history.replaceState(null, '', qs ? '?' + qs : location.pathname);
  }

  function baseList() {
    let list = PRODUCTS.slice();
    if (state.cat !== 'all') list = list.filter((p) => p.cat === state.cat);
    return list;
  }

  function filteredList() {
    let list = baseList();
    if (state.q) list = list.filter((p) => productText(p).includes(state.q));
    if (state.sections.length) list = list.filter((p) => state.sections.includes(p.yandexSection));
    if (state.marks.length) {
      list = list.filter((p) => {
        const ms = productMarks(p);
        return state.marks.some((m) => ms.includes(m) || p.mark.toUpperCase().includes(m));
      });
    }
    if (state.units.length) list = list.filter((p) => state.units.includes(p.unit));
    if (state.priceMin != null) list = list.filter((p) => p.price != null && p.price >= state.priceMin);
    if (state.priceMax != null) list = list.filter((p) => p.price != null && p.price <= state.priceMax);
    return list;
  }

  function sortList(list) {
    const copy = list.slice();
    if (state.sort === 'price') return copy.sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9));
    /* section: по разделу прайса, затем по названию */
    const order = sectionOrder();
    return copy.sort((a, b) => {
      const ia = order.indexOf(a.yandexSection);
      const ib = order.indexOf(b.yandexSection);
      if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return a.mark.localeCompare(b.mark, 'ru');
    });
  }

  function sectionOrder() {
    const counts = {};
    baseList().forEach((p) => {
      counts[p.yandexSection] = (counts[p.yandexSection] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  }

  function countByCat() {
    const c = { all: PRODUCTS.length };
    CATEGORIES.forEach((cat) => {
      c[cat.id] = PRODUCTS.filter((p) => p.cat === cat.id).length;
    });
    return c;
  }

  function renderSort() {
    if (!sortBarEl) return;
    const modes = [
      { id: 'section', label: 'По разделам' },
      { id: 'price', label: 'Дешевле' },
    ];
    sortBarEl.innerHTML = modes
      .map((m) => {
        const on = state.sort === m.id;
        return `<button type="button" class="catalog-sort__btn${on ? ' is-active' : ''}" data-sort-val="${m.id}" aria-pressed="${on}">${m.label}</button>`;
      })
      .join('');
  }

  function renderFacets() {
    if (!facetMarks) return;
    const base = baseList();
    const markCounts = {};
    base.forEach((p) => {
      productMarks(p).forEach((m) => {
        markCounts[m] = (markCounts[m] || 0) + 1;
      });
    });
    const marks = MARK_ORDER.filter((m) => markCounts[m]).concat(
      Object.keys(markCounts).filter((m) => !MARK_ORDER.includes(m))
    );
    facetMarks.innerHTML = marks
      .map((m) => {
        const on = state.marks.includes(m) ? ' is-on' : '';
        return `<button type="button" class="facet-mark${on}" data-mark="${m}">${m} <span>${markCounts[m]}</span></button>`;
      })
      .join('');
  }

  function renderActiveTags() {
    if (!activeEl) return;
    const tags = [];
    if (state.q) tags.push({ type: 'q', label: `Поиск: ${state.q}` });
    state.marks.forEach((m) => tags.push({ type: 'mark', value: m, label: m }));

    if (!tags.length) {
      activeEl.hidden = true;
      activeEl.innerHTML = '';
      return;
    }
    activeEl.hidden = false;
    activeEl.innerHTML =
      tags
        .map(
          (t) =>
            `<button type="button" class="catalog-tag" data-remove="${t.type}" data-value="${t.value || ''}">${t.label} <span aria-hidden="true">×</span></button>`
        )
        .join('') +
      '<button type="button" class="catalog-tag catalog-tag--clear" data-remove="all">Сбросить</button>';
  }

  function renderPager(total, page) {
    if (!pagerEl) return;
    if (!total) {
      pagerEl.innerHTML = '';
      pagerEl.hidden = true;
      return;
    }
    const pp = perPage();
    const pages = Math.ceil(total / pp);
    if (pages <= 1) {
      pagerEl.innerHTML = '';
      pagerEl.hidden = true;
      return;
    }
    pagerEl.hidden = false;
    const cur = Math.min(page, pages);
    let html = `<button type="button" class="pager__btn" data-page="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>←</button>`;
    const windowSize = 5;
    let start = Math.max(1, cur - 2);
    let end = Math.min(pages, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    if (start > 1) html += `<button type="button" class="pager__num" data-page="1">1</button><span class="pager__gap">…</span>`;
    for (let i = start; i <= end; i++) {
      html += `<button type="button" class="pager__num${i === cur ? ' is-current' : ''}" data-page="${i}">${i}</button>`;
    }
    if (end < pages) html += `<span class="pager__gap">…</span><button type="button" class="pager__num" data-page="${pages}">${pages}</button>`;
    html += `<button type="button" class="pager__btn" data-page="${cur + 1}" ${cur >= pages ? 'disabled' : ''}>→</button>`;
    html += `<span class="pager__meta">Стр. ${cur} из ${pages}</span>`;
    pagerEl.innerHTML = html;
  }

  function imgKeyBandLabel(imgKey) {
    if (!imgKey) return '';
    if (imgKey === 'arenda-hose') return 'Бетоноводы и трубы';
    if (imgKey === 'arenda-pumi') return 'Миксер PUMI';
    if (imgKey === 'arenda-abn') return 'Автобетононасос';
    if (imgKey === 'rastvor-klad') return 'Кладочный';
    if (imgKey === 'rastvor-mont') return 'Монтажный';
    if (imgKey === 'rastvor-cps') return 'ЦПС';
    return '';
  }

  /** Раздел прайса → одна или несколько визуальных групп (imgKey) */
  function splitSectionGroups(pageItems) {
    const sectionMap = new Map();
    pageItems.forEach((p) => {
      if (!sectionMap.has(p.yandexSection)) sectionMap.set(p.yandexSection, []);
      sectionMap.get(p.yandexSection).push(p);
    });
    const out = [];
    for (const [sectionTitle, items] of sectionMap) {
      const byKey = new Map();
      items.forEach((p) => {
        const k = p.imgKey || 'default';
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(p);
      });
      const keys = [...byKey.keys()];
      if (keys.length === 1) {
        out.push({
          sectionTitle,
          displayTitle: sectionTitle,
          items: byKey.get(keys[0]),
          groupKey: sectionTitle,
          anchorId: sectionDomId(sectionTitle),
        });
      } else {
        keys.forEach((ik, i) => {
          const band = imgKeyBandLabel(ik);
          out.push({
            sectionTitle,
            displayTitle: band ? `${sectionTitle} · ${band}` : sectionTitle,
            items: byKey.get(ik),
            groupKey: `${sectionTitle}::${ik}`,
            anchorId: i === 0 ? sectionDomId(sectionTitle) : sectionDomId(`${sectionTitle}::${ik}`),
          });
        });
      }
    }
    return out;
  }

  function renderGroupRows(items, groupKey) {
    const rowOpts = { q: state.q, items };
    const expanded = expandedSections.has(groupKey) || items.length <= COLLAPSE_ROWS;
    const visible = expanded ? items : items.slice(0, COLLAPSE_ROWS);
    const hidden = expanded ? 0 : items.length - visible.length;
    let html = priceListHeaderHTML() + visible.map((p) => cardRowHTML(p, rowOpts)).join('');
    if (hidden > 0) {
      html += `<button type="button" class="catalog-group__more" data-expand-section="${groupKey.replace(/"/g, '&quot;')}">Показать еще ${hidden}</button>`;
    }
    return html;
  }

  function renderPriceView(pageItems) {
    if (isFlatPriceList()) {
      return `<div class="catalog-group__rows catalog-group__rows--flat">
        ${priceListHeaderHTML()}
        ${pageItems.map((p) => cardRowHTML(p, { q: state.q, items: pageItems })).join('')}
      </div>`;
    }
    return splitSectionGroups(pageItems)
      .map((g) => {
        const safe = g.sectionTitle.replace(/"/g, '&quot;');
        return `<section class="catalog-group" id="${g.anchorId}" data-section="${safe}" data-img-key="${(g.items[0]?.imgKey || '').replace(/"/g, '&quot;')}">
          ${groupBannerHTML(g.displayTitle, g.items, g.anchorId)}
          <div class="catalog-group__rows">${renderGroupRows(g.items, g.groupKey)}</div>
        </section>`;
      })
      .join('');
  }

  function renderSectionNav(pageItems) {
    if (!sectionNavEl) return;
    if (!isFullPriceList() || pageItems.length < 8) {
      sectionNavEl.hidden = true;
      sectionNavEl.innerHTML = '';
      return;
    }
    const groups = new Map();
    pageItems.forEach((p) => {
      if (!groups.has(p.yandexSection)) groups.set(p.yandexSection, 0);
      groups.set(p.yandexSection, groups.get(p.yandexSection) + 1);
    });
    sectionNavEl.hidden = false;
    sectionNavEl.innerHTML =
      '<p class="catalog-jump__label">На странице</p><ul class="catalog-jump__list">' +
      [...groups.entries()]
        .map(([title, n]) => {
          const short = title.length > 32 ? title.slice(0, 30) + '…' : title;
          return `<li><a href="#${sectionDomId(title)}" class="catalog-jump__link" title="${title.replace(/"/g, '&quot;')}">${short} <span>${n}</span></a></li>`;
        })
        .join('') +
      '</ul>';
  }

  function renderGrid() {
    grid.classList.add('is-loading');
    const sorted = sortList(filteredList());
    const total = sorted.length;
    const fullList = isFullPriceList();
    const pp = perPage();
    const pages = fullList ? 1 : Math.max(1, Math.ceil(total / pp));
    if (state.page > pages) state.page = pages;
    const start = fullList ? 0 : (state.page - 1) * pp;
    const pageItems = fullList ? sorted : sorted.slice(start, start + pp);

    if (countEl) {
      if (!total) countEl.textContent = 'Ничего не найдено';
      else if (fullList) countEl.textContent = `${total} позиц. · полный каталог`;
      else {
        const to = Math.min(start + pp, total);
        countEl.textContent = `Показано ${start + 1}–${to} из ${total}`;
      }
    }
    if (countTotalEl) countTotalEl.textContent = String(PRODUCTS.length);

    if (!total) {
      grid.className = 'catalog-output';
      grid.innerHTML = `<div class="catalog-empty">
        <p class="catalog-empty__title">По вашим фильтрам ничего нет</p>
        <p class="catalog-empty__text">Измените поиск, категорию или марку бетона.</p>
        <button type="button" class="btn btn--sm" data-filter-reset-all>Сбросить</button>
      </div>`;
    } else {
      grid.className = 'catalog-output catalog-output--price';
      grid.innerHTML = renderPriceView(pageItems);
    }

    renderPager(fullList ? 0 : total, state.page);
    renderSectionNav(pageItems);
    renderActiveTags();
    renderSort();
    renderCatLinks();
    renderCatalogHub();
    renderToolbarActions();
    updateFilterBadge();
    updateMobileCatalogUi();
    syncUrl();

    if (searchEl) searchEl.value = state.q;
    if (searchClear) searchClear.hidden = !state.q;

    requestAnimationFrame(() => {
      grid.classList.remove('is-loading');
      observeSectionNav();
    });
  }

  function setState(patch, resetPage = true) {
    Object.assign(state, patch);
    if (resetPage) state.page = 1;
    renderFacets();
    renderGrid();
  }

  function resetMarks() {
    setState({ marks: [] });
  }

  function resetAll() {
    expandedSections.clear();
    state = {
      cat: 'all',
      q: '',
      sort: 'section',
      page: 1,
      sections: [],
      marks: [],
      units: [],
      priceMin: null,
      priceMax: null,
    };
    renderFacets();
    renderGrid();
  }

  /* — события — */
  if (facetMarks) {
    facetMarks.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mark]');
      if (!btn) return;
      const m = btn.dataset.mark;
      const set = new Set(state.marks);
      if (set.has(m)) set.delete(m);
      else set.add(m);
      setState({ marks: [...set] });
    });
  }

  if (searchEl) {
    searchEl.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        setState({ q: searchEl.value.toLowerCase().trim() });
      }, 220);
    });
  }

  if (searchClear) {
    searchClear.addEventListener('click', () => {
      searchEl.value = '';
      setState({ q: '' });
      searchEl.focus();
    });
  }

  if (sortBarEl) {
    sortBarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sort-val]');
      if (!btn || btn.classList.contains('is-active')) return;
      setState({ sort: btn.dataset.sortVal });
    });
  }

  if (activeEl) {
    activeEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      if (btn.dataset.remove === 'all') return resetAll();
      const type = btn.dataset.remove;
      const val = btn.dataset.value;
      if (type === 'q') setState({ q: '' });
      if (type === 'mark') setState({ marks: state.marks.filter((m) => m !== val) });
    });
  }

  if (pagerEl) {
    pagerEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page]');
      if (!btn || btn.disabled) return;
      state.page = parseInt(btn.dataset.page, 10);
      renderGrid();
      grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  grid.addEventListener('click', (e) => {
    const expand = e.target.closest('[data-expand-section]');
    if (expand) {
      expandedSections.add(expand.dataset.expandSection);
      renderGrid();
      return;
    }
    const row = e.target.closest('.catalog-row');
    if (row && !e.target.closest('a, button') && row.dataset.productSlug) {
      window.BetoProductModal?.open(row.dataset.productSlug);
    }
  });

  grid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('.catalog-row');
    if (!row || e.target.closest('a, button') || !row.dataset.productSlug) return;
    e.preventDefault();
    window.BetoProductModal?.open(row.dataset.productSlug);
  });

  if (toolbarActionsEl) {
    toolbarActionsEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-expand-all]')) {
        e.preventDefault();
        expandAllSections();
      }
      if (e.target.closest('[data-collapse-all]')) {
        e.preventDefault();
        collapseAllSections();
      }
    });
  }

  if (catLinksEl) {
    catLinksEl.addEventListener('click', (e) => {
      const a = e.target.closest('.catalog-catlinks__a');
      if (!a || a.classList.contains('is-active')) return;
      e.preventDefault();
      const cat = new URL(a.href).searchParams.get('cat') || 'all';
      expandedSections.clear();
      setState({ cat, sections: [], q: '', marks: [], units: [], priceMin: null, priceMax: null });
    });
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-filter-reset-all]')) {
      e.preventDefault();
      resetAll();
    }
  });

  if (scrollTopBtn) {
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    const onScroll = () => {
      const show = window.scrollY > 480;
      scrollTopBtn.hidden = !show;
      scrollTopBtn.classList.toggle('is-visible', show);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchEl && !e.metaKey && !e.ctrlKey) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchEl?.focus();
    }
    if (e.key === 'Escape' && document.activeElement === searchEl) {
      searchEl.blur();
      if (state.q) setState({ q: '' });
    }
  });

  if (resetMarksBtn) {
    resetMarksBtn.addEventListener('click', (e) => {
      e.preventDefault();
      resetMarks();
    });
  }

  if (filterToggle && filterPanel) {
    filterToggle.addEventListener('click', () => openFilterPanel());
  }
  function closePanel() {
    filterPanel?.classList.remove('is-open');
    document.body.classList.remove('catalog-filters-open');
  }
  filterClose?.addEventListener('click', closePanel);
  filterApply?.addEventListener('click', closePanel);
  shell?.addEventListener('click', (e) => {
    if (e.target.matches('[data-filter-backdrop]')) closePanel();
  });

  window.addEventListener('resize', () => updateMobileCatalogUi());
  window.addEventListener('popstate', () => {
    state = parseUrl();
    renderFacets();
    renderGrid();
  });

  renderCatLinks();
  renderFacets();
  updateFilterBadge();
  updateMobileCatalogUi();
  renderGrid();
})();
