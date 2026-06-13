/* Выбор мессенджера для заказа (Telegram / MAX) */
(function () {
  'use strict';

  let modal;
  let pending = { product: '', extra: '' };

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal messenger-modal';
    modal.setAttribute('data-messenger-modal', '');
    modal.setAttribute('aria-hidden', 'true');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'messenger-modal-title');
    modal.innerHTML = `
      <div class="modal__box messenger-modal__box" role="document">
        <button type="button" class="modal__close messenger-modal__close" data-messenger-modal-close aria-label="Закрыть">×</button>
        <div class="modal__hd messenger-modal__hd" tabindex="-1">
          <p class="messenger-modal__label">Связь с менеджером</p>
          <h2 id="messenger-modal-title" class="messenger-modal__title">Оформить заказ</h2>
          <p class="messenger-modal__sub">Напишите в удобном мессенджере — ответим и рассчитаем доставку</p>
        </div>
        <div class="modal__bd messenger-modal__bd">
          <div class="messenger-modal__choices" role="group" aria-label="Мессенджеры">
            <a class="messenger-modal__choice" href="#" data-messenger-pick="telegram" rel="noopener noreferrer" target="_blank">
              <span class="messenger-modal__choice-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
              </span>
              <span class="messenger-modal__choice-name">Telegram</span>
            </a>
            <a class="messenger-modal__choice" href="#" data-messenger-pick="max" rel="noopener noreferrer" target="_blank">
              <span class="messenger-modal__choice-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4z"/></svg>
              </span>
              <span class="messenger-modal__choice-name">MAX</span>
            </a>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-messenger-modal-close]')) {
        e.preventDefault();
        close();
      }
    });

    modal.querySelectorAll('[data-messenger-pick]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const kind = link.dataset.messengerPick;
        const url =
          kind === 'max'
            ? window.BetoMaxOrderUrl?.(pending.product, pending.extra) || window.BetoConfig?.maxOrder
            : window.BetoTgOrderUrl?.(pending.product, pending.extra) || window.BetoConfig?.telegramOrder;
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
        close();
      });
    });

    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !modal.classList.contains('is-open')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      },
      true
    );

    return modal;
  }

  function open(product, extra) {
    ensureModal();
    pending = { product: product || '', extra: extra || '' };
    const sub = modal.querySelector('.messenger-modal__sub');
    if (sub) {
      sub.textContent = pending.product
        ? `Позиция: ${pending.product}. Куда удобнее написать?`
        : 'Напишите в удобном мессенджере — ответим и рассчитаем доставку';
    }
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    modal.querySelector('.messenger-modal__hd')?.focus({ preventScroll: true });
  }

  function close() {
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal.is-open')) {
      document.body.classList.remove('modal-open');
    }
  }

  window.BetoMessengerPicker = { open, close };
})();
