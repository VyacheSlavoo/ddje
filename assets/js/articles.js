(function () {
  'use strict';

  const root = document.querySelector('.articles-catalog');
  if (!root) return;

  const cards = Array.from(root.querySelectorAll('.articles-card'));
  const search = root.querySelector('[data-articles-search]');
  const filters = Array.from(root.querySelectorAll('[data-topic]'));
  const count = root.querySelector('[data-articles-count]');
  const empty = root.querySelector('[data-articles-empty]');
  const reset = root.querySelector('[data-articles-reset]');
  let activeTopic = 'all';

  function normalize(value) {
    return String(value || '').trim().toLowerCase();
  }

  function applyFilters() {
    const q = normalize(search && search.value);
    let visible = 0;

    cards.forEach((card) => {
      const topicOk = activeTopic === 'all' || card.dataset.topic === activeTopic;
      const searchOk = !q || (card.dataset.search || '').includes(q);
      const show = topicOk && searchOk;
      card.hidden = !show;
      if (show) visible += 1;
    });

    if (count) count.textContent = visible;
    if (empty) empty.hidden = visible > 0;
    if (reset) reset.hidden = activeTopic === 'all' && !q;
  }

  filters.forEach((button) => {
    button.addEventListener('click', () => {
      activeTopic = button.dataset.topic || 'all';
      filters.forEach((item) => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      applyFilters();
    });
  });

  if (search) search.addEventListener('input', applyFilters);

  if (reset) {
    reset.addEventListener('click', () => {
      activeTopic = 'all';
      if (search) search.value = '';
      filters.forEach((item) => {
        const active = item.dataset.topic === 'all';
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      applyFilters();
      if (search) search.focus();
    });
  }
})();
