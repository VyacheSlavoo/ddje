/* Галерея работ: фото-сетка + карусель видео + lightbox */
(function () {
  'use strict';

  const section = document.querySelector('[data-works-block]');
  if (!section) return;

  const carousel = section.querySelector('[data-works-carousel]');
  const track = carousel?.querySelector('[data-works-track]');
  const mask = carousel?.querySelector('.about-works__track-mask');
  const prevBtn = section.querySelector('[data-works-prev]');
  const nextBtn = section.querySelector('[data-works-next]');
  const counter = section.querySelector('[data-works-counter]');
  const items = track ? Array.from(track.querySelectorAll('.about-works__item')) : [];
  let lightbox;
  let lastFocus;

  function scrollStep(dir) {
    if (!track) return;
    const item = track.querySelector('.about-works__item');
    const gap = parseFloat(getComputedStyle(track).gap) || 12;
    const amount = (item?.offsetWidth || 180) + gap;
    track.scrollBy({ left: dir * amount, behavior: 'smooth' });
  }

  function updateCarouselState() {
    if (!track || !items.length) return;

    const isGrid = window.matchMedia('(min-width: 901px)').matches;
    if (isGrid) return;

    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const scrollLeft = track.scrollLeft;

    if (prevBtn) prevBtn.disabled = scrollLeft <= 4;
    if (nextBtn) nextBtn.disabled = scrollLeft >= maxScroll - 4;

    mask?.classList.toggle('is-scroll-left', scrollLeft > 4);
    mask?.classList.toggle('is-scroll-right', maxScroll > 4 && scrollLeft < maxScroll - 4);

    let active = 0;
    items.forEach((item, index) => {
      const offset = item.offsetLeft - scrollLeft + item.offsetWidth * 0.35;
      if (offset >= 0 && offset < track.clientWidth) active = index;
    });

    if (counter) {
      const current = String(active + 1).padStart(2, '0');
      const total = String(items.length).padStart(2, '0');
      counter.textContent = `${current} / ${total}`;
    }
  }

  prevBtn?.addEventListener('click', () => scrollStep(-1));
  nextBtn?.addEventListener('click', () => scrollStep(1));

  track?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollStep(-1);
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollStep(1);
    }
  });

  track?.addEventListener('scroll', updateCarouselState, { passive: true });
  window.addEventListener('resize', updateCarouselState);
  updateCarouselState();

  function ensureLightbox() {
    if (lightbox) return lightbox;

    lightbox = document.createElement('div');
    lightbox.className = 'modal works-lightbox';
    lightbox.setAttribute('data-works-lightbox', '');
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-hidden', 'true');
    lightbox.setAttribute('aria-labelledby', 'works-lightbox-caption');
    lightbox.innerHTML = `
      <div class="works-lightbox__box" role="document">
        <button type="button" class="works-lightbox__close" data-works-lightbox-close aria-label="Закрыть">×</button>
        <div class="works-lightbox__media" data-works-lightbox-media></div>
        <p id="works-lightbox-caption" class="works-lightbox__caption" data-works-lightbox-caption></p>
      </div>`;
    document.body.appendChild(lightbox);

    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox || e.target.closest('[data-works-lightbox-close]')) {
        e.preventDefault();
        closeLightbox();
      }
    });

    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !lightbox.classList.contains('is-open')) return;
        e.preventDefault();
        closeLightbox();
      },
      true
    );

    return lightbox;
  }

  function clearMedia() {
    const mediaBox = lightbox.querySelector('[data-works-lightbox-media]');
    const video = mediaBox.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    mediaBox.innerHTML = '';
  }

  function openLightbox(item) {
    ensureLightbox();
    lastFocus = document.activeElement;

    const type = item.dataset.type;
    const src = item.dataset.src;
    const poster = item.dataset.poster;
    const caption = item.dataset.caption || '';
    const mediaBox = lightbox.querySelector('[data-works-lightbox-media]');
    const captionEl = lightbox.querySelector('[data-works-lightbox-caption]');

    clearMedia();

    if (type === 'video') {
      const video = document.createElement('video');
      video.controls = true;
      video.playsInline = true;
      video.autoplay = true;
      if (poster) video.poster = poster;
      video.src = src;
      mediaBox.appendChild(video);
    } else {
      const img = document.createElement('img');
      img.src = src;
      img.alt = caption;
      mediaBox.appendChild(img);
    }

    captionEl.textContent = caption;
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    lightbox.querySelector('.works-lightbox__close')?.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!lightbox) return;
    clearMedia();
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.is-open')) {
      document.body.classList.remove('modal-open');
    }
    if (lastFocus && typeof lastFocus.focus === 'function') {
      lastFocus.focus({ preventScroll: true });
    }
  }

  section.addEventListener('click', (e) => {
    const item = e.target.closest('[data-works-open]');
    if (!item) return;
    openLightbox(item);
  });
})();
