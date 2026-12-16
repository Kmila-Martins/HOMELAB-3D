// ============================================
// HOMELAB 3D - Dialogos e avisos com a identidade do site
// Substitui alert() / confirm() nativos por um modal consistente
// Expoe: window.uiAlert(message, options), window.uiConfirm(message, options)
// ============================================
(function () {
  const STYLE_ID = 'hl-feedback-style';
  const ICONS = {
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="11" x2="12" y2="16"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="8 12.5 11 15.5 16 9.5"></polyline></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L21 19.5H3L12 3.5Z"></path><line x1="12" y1="9.5" x2="12" y2="14"></line><line x1="12" y1="16.8" x2="12.01" y2="16.8"></line></svg>',
    question: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2-2.5 3.4"></path><line x1="12" y1="16.8" x2="12.01" y2="16.8"></line></svg>'
  };

  const CSS = `
    .hl-fb-overlay {
      position: fixed; inset: 0; z-index: 5000;
      display: flex; align-items: center; justify-content: center;
      padding: 20px;
      background: rgba(58, 50, 40, 0.55);
      -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px);
      opacity: 0; visibility: hidden;
      transition: opacity .2s ease, visibility .2s ease;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .hl-fb-overlay.open { opacity: 1; visibility: visible; }
    .hl-fb-dialog {
      position: relative; width: 100%; max-width: 420px;
      background: var(--white, #FFFFFF);
      color: var(--ink, #3A3228);
      border-radius: var(--radius, 14px);
      padding: 32px 28px 26px;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
      text-align: center;
      transform: translateY(12px) scale(.98);
      transition: transform .22s cubic-bezier(.4, 0, .2, 1);
    }
    .hl-fb-overlay.open .hl-fb-dialog { transform: none; }
    .hl-fb-icon {
      width: 56px; height: 56px; border-radius: 50%;
      margin: 0 auto 16px;
      display: flex; align-items: center; justify-content: center;
      background: rgba(184, 154, 122, 0.16);
      color: var(--clay-dark, #8B7355);
    }
    .hl-fb-icon svg { width: 26px; height: 26px; }
    .hl-fb-icon.success { background: rgba(147, 163, 130, 0.2); color: #5F7A4D; }
    .hl-fb-icon.error { background: rgba(169, 85, 75, 0.14); color: #A9554B; }
    .hl-fb-icon.warning { background: rgba(201, 151, 74, 0.18); color: #A6752A; }
    .hl-fb-title {
      font-family: 'Cormorant Garamond', Georgia, serif;
      font-size: 28px; font-weight: 600; line-height: 1.15;
      margin: 0 0 8px; color: var(--ink, #3A3228);
    }
    .hl-fb-message {
      font-size: 14px; line-height: 1.6; color: var(--ink-soft, #7A7168);
      white-space: pre-line; overflow-wrap: break-word;
    }
    .hl-fb-actions {
      display: flex; gap: 10px; justify-content: center; margin-top: 24px;
    }
    .hl-fb-btn {
      min-width: 120px; padding: 12px 22px; border-radius: 999px;
      font-family: inherit; font-size: 14px; font-weight: 600;
      cursor: pointer; border: 1px solid transparent;
      transition: background .2s ease, color .2s ease, border-color .2s ease;
    }
    .hl-fb-btn.primary { background: var(--ink, #3A3228); color: var(--cream, #FAF7F2); }
    .hl-fb-btn.primary:hover { background: var(--clay-dark, #8B7355); }
    .hl-fb-btn.primary.danger { background: #A9554B; color: #FFFFFF; }
    .hl-fb-btn.primary.danger:hover { background: #8C3A30; }
    .hl-fb-btn.secondary {
      background: transparent; color: var(--ink, #3A3228);
      border-color: var(--line, #E2D8CA);
    }
    .hl-fb-btn.secondary:hover { background: var(--cream, #FAF7F2); border-color: var(--clay, #B89A7A); }
    .hl-fb-btn:focus-visible { outline: 2px solid var(--clay, #B89A7A); outline-offset: 2px; }
    @media (max-width: 420px) {
      .hl-fb-dialog { padding: 28px 20px 22px; }
      .hl-fb-actions { flex-direction: column-reverse; }
      .hl-fb-btn { width: 100%; }
    }
  `;

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  let overlay = null;

  function ensureOverlay() {
    if (overlay && document.body.contains(overlay)) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'hl-fb-overlay';
    overlay.innerHTML =
      '<div class="hl-fb-dialog" role="alertdialog" aria-modal="true" aria-labelledby="hl-fb-title" aria-describedby="hl-fb-message">' +
        '<div class="hl-fb-icon" aria-hidden="true"></div>' +
        '<h2 class="hl-fb-title" id="hl-fb-title"></h2>' +
        '<p class="hl-fb-message" id="hl-fb-message"></p>' +
        '<div class="hl-fb-actions">' +
          '<button type="button" class="hl-fb-btn secondary" data-action="cancel">Cancelar</button>' +
          '<button type="button" class="hl-fb-btn primary" data-action="confirm">OK</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    return overlay;
  }

  let activeClose = null;

  function openDialog(opts) {
    injectStyles();

    return new Promise((resolve) => {
      const el = ensureOverlay();
      const icon = el.querySelector('.hl-fb-icon');
      const title = el.querySelector('.hl-fb-title');
      const message = el.querySelector('.hl-fb-message');
      const cancelBtn = el.querySelector('[data-action="cancel"]');
      const confirmBtn = el.querySelector('[data-action="confirm"]');

      const type = opts.type || 'info';
      icon.className = 'hl-fb-icon ' + type;
      icon.innerHTML = ICONS[type] || ICONS.info;
      title.textContent = opts.title || 'Aviso';
      message.textContent = opts.message == null ? '' : String(opts.message);
      confirmBtn.textContent = opts.confirmText || 'Entendi';
      confirmBtn.classList.toggle('danger', !!opts.danger);

      const hasCancel = !!opts.cancelText;
      cancelBtn.style.display = hasCancel ? '' : 'none';
      if (hasCancel) cancelBtn.textContent = opts.cancelText;

      if (activeClose) {
        activeClose(false);
      }

      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const close = (result) => {
        if (activeClose !== close) return;
        activeClose = null;
        document.removeEventListener('keydown', onKey);
        el.classList.remove('open');
        document.body.style.overflow = prevOverflow;
        resolve(result);
      };

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          close(false);
        } else if (e.key === 'Enter' && document.activeElement !== cancelBtn) {
          e.preventDefault();
          close(true);
        }
      };

      cancelBtn.onclick = () => close(false);
      confirmBtn.onclick = () => close(true);
      el.onclick = (e) => {
        if (e.target === el) close(hasCancel ? false : true);
      };

      activeClose = close;
      document.addEventListener('keydown', onKey);
      el.classList.add('open');
      confirmBtn.focus({ preventScroll: true });
    });
  }

  window.uiAlert = function (message, options) {
    const opts = options || {};
    const type = opts.type || 'info';
    const defaultTitles = {
      info: 'Aviso',
      success: 'Tudo certo',
      error: 'Ops!',
      warning: 'Atenção',
      question: 'Confirmar'
    };
    return openDialog({
      title: opts.title || defaultTitles[type] || 'Aviso',
      message: message,
      type: type,
      confirmText: opts.confirmText || 'Entendi',
      cancelText: null,
      danger: false
    });
  };

  window.uiConfirm = function (message, options) {
    const opts = options || {};
    return openDialog({
      title: opts.title || 'Confirmar',
      message: message,
      type: opts.type || 'question',
      confirmText: opts.confirmText || 'Confirmar',
      cancelText: opts.cancelText || 'Cancelar',
      danger: !!opts.danger
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStyles);
  } else {
    injectStyles();
  }
})();
