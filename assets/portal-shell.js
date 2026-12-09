import { escapeHtml } from '../elements-and-compounds/assets/modal.js';

/**
 * Derive crisp 1-2 character uppercase initials from a student/teacher display name or email.
 */
export function getInitials(displayName = '', email = '') {
  const cleanName = String(displayName || '').trim();
  if (cleanName) {
    const parts = cleanName
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
  }
  const cleanEmail = String(email || '').trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return 'SC';
}

/**
 * Render the real 21-day spaced practice consistency heatmap + active streak widget.
 */
export function renderStreakHeatmapWidget(heatmap, { title = 'Consistency' } = {}) {
  const safe = heatmap || {
    streakDays: 0,
    activeDaysInWindow: 0,
    todayActive: false,
    cells: [],
  };
  const streakNum = Number(safe.streakDays || 0);
  const streakLabel = `${streakNum} ${streakNum === 1 ? 'Day' : 'Days'}`;
  const activeCount = Number(safe.activeDaysInWindow || 0);

  return `
    <div class="sp-streak-card" data-portal-streak-widget>
      <div class="sp-streak-head">
        <span class="sp-streak-title">${escapeHtml(title)}</span>
        <strong class="sp-streak-count tabular-nums">${escapeHtml(streakLabel)}</strong>
      </div>
      <div class="sp-streak-heatmap" role="img" aria-label="Last ${safe.cells.length || 21} days practice activity: ${streakNum} day streak, ${activeCount} active days">
        ${(safe.cells || [])
          .map(
            (cell) => `
          <span
            class="sp-streak-cell level-${cell.level} ${cell.isToday ? 'is-today' : ''}"
            title="${escapeHtml(cell.dayKey)}: ${cell.count} ${cell.count === 1 ? 'review' : 'reviews'}"
            aria-hidden="true"
          ></span>`
          )
          .join('')}
      </div>
      <div class="sp-streak-foot">
        <span>21-day history</span>
        <span class="tabular-nums">${activeCount} active ${activeCount === 1 ? 'day' : 'days'}</span>
      </div>
    </div>
  `;
}

/**
 * Wire responsive left-sidebar slide-over drawer behavior for < 880px viewports.
 * Keeps a single sidebar DOM element across desktop and mobile (no duplicate IDs or logos).
 */
export function wirePortalSidebarDrawer(root = document) {
  if (!root || typeof document === 'undefined') return;
  const sidebar = root.querySelector('[data-portal-sidebar]');
  const backdrop = root.querySelector('[data-portal-backdrop]');
  const openBtn = root.querySelector('[data-portal-drawer-open]');
  const closeBtn = root.querySelector('[data-portal-drawer-close]');
  if (!sidebar) return;

  function setOpen(nextOpen) {
    const isOpen = Boolean(nextOpen);
    sidebar.classList.toggle('is-open', isOpen);
    if (backdrop) {
      backdrop.hidden = !isOpen;
    }
    if (openBtn) {
      openBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
    if (!isOpen && document.activeElement && sidebar.contains(document.activeElement) && openBtn) {
      openBtn.focus();
    }
  }

  openBtn?.addEventListener('click', () => setOpen(true));
  closeBtn?.addEventListener('click', () => setOpen(false));
  backdrop?.addEventListener('click', () => setOpen(false));

  sidebar.querySelectorAll('a, button[data-student-tab], button[data-pilot-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      if (window.matchMedia && window.matchMedia('(max-width: 880px)').matches) {
        setOpen(false);
      }
    });
  });

  if (root === document && !document.body.dataset.portalEscWired) {
    document.body.dataset.portalEscWired = 'true';
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const activeSidebar = document.querySelector('[data-portal-sidebar].is-open');
        if (activeSidebar) {
          activeSidebar.classList.remove('is-open');
          const activeBackdrop = document.querySelector('[data-portal-backdrop]');
          if (activeBackdrop) activeBackdrop.hidden = true;
          const activeOpenBtn = document.querySelector('[data-portal-drawer-open]');
          if (activeOpenBtn) activeOpenBtn.setAttribute('aria-expanded', 'false');
        }
      }
    });
  }
}
