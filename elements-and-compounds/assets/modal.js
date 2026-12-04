let lastFocusedElement = null;

function getModalHost() {
  return (
    document.fullscreenElement ||
    document.querySelector('.slideshow-workspace') ||
    document.body
  );
}

export function openModal(modal) {
  const host = getModalHost();
  if (modal.parentElement !== host) {
    host.appendChild(modal);
  }
  lastFocusedElement = document.activeElement;
  modal.classList.add('is-open');
  const closeBtn = modal.querySelector('[data-close-modal]');
  closeBtn?.focus();
}

export function closeModal(modal) {
  modal.classList.remove('is-open');
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
  }
}

export function wireModalClose(modal) {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal(modal);
  });
  modal.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(modal));
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.modal-backdrop.is-open').forEach((openEl) => {
    closeModal(openEl);
  });
});

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatChemHtml(str) {
  return escapeHtml(str).replace(/&lt;(\/?(?:sup|sub))&gt;/g, '<$1>');
}
