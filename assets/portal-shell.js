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
 * Compact inline South Oakleigh College diamond crest SVG for the dark obsidian top bar and sign-in lockup.
 */
export function renderSouthOakleighCrestSvg({
  size = 26,
  clipId = 'socDiamondClipNav',
  ariaLabel = '',
  className = 'brand-crest-svg',
} = {}) {
  const safeSize = Number(size) || 26;
  const safeClip = String(clipId || 'socDiamondClipNav').replace(/[^a-zA-Z0-9_-]/g, '');
  const ariaAttr = ariaLabel
    ? `role="img" aria-label="${escapeHtml(ariaLabel)}"`
    : 'aria-hidden="true"';
  return `
    <svg class="${escapeHtml(className)}" width="${safeSize}" height="${safeSize}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" ${ariaAttr}>
      <defs>
        <clipPath id="${safeClip}">
          <polygon points="24,5 45,26 24,47 3,26" />
        </clipPath>
      </defs>
      <g clip-path="url(#${safeClip})">
        <rect x="2" y="4" width="44" height="44" fill="#852923" />
        <path d="M24 47 C21 31 25 18 34 12 L46 26 L24 47 Z" fill="#0F6644" />
        <path d="M23 47 C13 33 12 20 17 9" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" />
        <path d="M24 47 C18 32 20 19 29 9" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" />
        <path d="M25 46 C22 33 26 22 36 14" stroke="#FFFFFF" stroke-width="2.3" stroke-linecap="round" />
        <path d="M19 32 C22 25 26 19 33 13" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" />
      </g>
      <path d="M20 58 L20 51.5 L60 13.5 L25 53 Z" fill="#C29B27" />
    </svg>
  `;
}

/**
 * Render Design 5's 56px dark obsidian sticky top bar + responsive mobile drawer.
 * Preserves [data-portal-drawer-open], [data-portal-sidebar], and [data-portal-drawer-close]
 * so responsive drawer navigation and automated checks work uniformly across pages.
 */
export function renderObsidianTopBar({
  homeHref = './course.html',
  homeAriaLabel = 'South Oakleigh College Year 8 Science home',
  programTitle = 'Year 8 Science',
  navHtml = '',
  rightHtml = '',
  mobileLinksHtml = '',
  mobileFooterHtml = '',
  clipId = 'socDiamondClipNav',
  includeMobileDrawer = true,
  drawerControlsId = 'mobileDrawer',
} = {}) {
  return `
    <header class="top-bar" id="topBar">
      <div class="top-bar-inner">
        <a class="brand-link" href="${escapeHtml(homeHref)}" aria-label="${escapeHtml(homeAriaLabel)}">
          <span class="brand-crest-tile" aria-hidden="true">
            ${renderSouthOakleighCrestSvg({ size: 26, clipId })}
          </span>
          <span class="brand-text-stack">
            <span class="brand-school">South Oakleigh College</span>
            <span class="brand-program">${escapeHtml(programTitle)}</span>
          </span>
        </a>

        ${navHtml ? `<nav class="top-nav" aria-label="Primary navigation">${navHtml}</nav>` : ''}

        ${rightHtml ? `<div class="top-bar-right">${rightHtml}</div>` : ''}

        <button
          type="button"
          class="mobile-menu-btn"
          data-portal-drawer-open
          aria-expanded="false"
          aria-controls="${escapeHtml(drawerControlsId)}"
        >
          Menu
        </button>
      </div>

      ${
        includeMobileDrawer
          ? `<div class="mobile-drawer" id="${escapeHtml(drawerControlsId)}" data-portal-sidebar>
              <div class="mobile-drawer-head">
                <span class="kicker" style="color: #9FA7B2;">Navigation</span>
                <button
                  type="button"
                  class="portal-drawer-close"
                  data-portal-drawer-close
                  aria-label="Close navigation menu"
                >✕</button>
              </div>
              <div class="mobile-drawer-list">
                ${mobileLinksHtml}
              </div>
              ${mobileFooterHtml ? `<div class="mobile-drawer-footer">${mobileFooterHtml}</div>` : ''}
            </div>`
          : ''
      }
    </header>
  `;
}

/**
 * Render the real 21-day spaced practice consistency heatmap + interactive day detail bar.
 */
export function renderStreakHeatmapWidget(
  heatmap,
  { title = 'Activity Consistency · Last 21 Days', compact = false } = {}
) {
  const safe = heatmap || {
    streakDays: 0,
    activeDaysInWindow: 0,
    todayActive: false,
    firstDayLabel: '',
    lastDayLabel: '',
    cells: [],
  };
  const streakNum = Number(safe.streakDays || 0);
  const streakLabel = `${streakNum} ${streakNum === 1 ? 'Day' : 'Days'}`;
  const activeCount = Number(safe.activeDaysInWindow || 0);
  const totalDays = safe.days || 21;
  const cells = Array.isArray(safe.cells) ? safe.cells : [];
  const defaultCell = cells.find((c) => c.isToday) || cells[cells.length - 1] || null;
  const formatCellDetail = (cell) => {
    if (!cell) return 'No practice activity recorded yet.';
    const label = cell.dayLabel || cell.dayKey || 'Day';
    const suffix = cell.isToday ? ' (Today)' : '';
    const countLabel =
      cell.count === 0
        ? 'Rest day · 0 reviews'
        : `${cell.count} ${cell.count === 1 ? 'review' : 'reviews'}`;
    return `${label}${suffix} · ${countLabel}`;
  };

  const rangeText =
    safe.firstDayLabel && safe.lastDayLabel
      ? `${safe.firstDayLabel} — ${safe.lastDayLabel}`
      : `Last ${totalDays} days`;

  if (compact) {
    return `
      <div class="sn-rail-heatmap sp-streak-card" data-portal-streak-widget>
        <div class="sn-heatmap-header">
          <span class="kicker">${escapeHtml(title)}</span>
          <span class="mono sn-heatmap-hint">Click day</span>
        </div>
        <div class="sn-heatmap-stats tabular-nums">
          <span class="sn-heatmap-streak ${streakNum > 0 ? 'is-green' : ''}">${escapeHtml(streakLabel)} streak</span>
          <span>${activeCount} / ${totalDays} active</span>
        </div>

        <div class="heatmap-weekdays" aria-hidden="true">
          <span class="heatmap-wd">M</span>
          <span class="heatmap-wd">T</span>
          <span class="heatmap-wd">W</span>
          <span class="heatmap-wd">T</span>
          <span class="heatmap-wd">F</span>
          <span class="heatmap-wd">S</span>
          <span class="heatmap-wd">S</span>
        </div>

        <div
          class="heatmap-grid"
          role="grid"
          aria-label="Last ${cells.length || totalDays} days practice activity: ${streakNum} day streak, ${activeCount} active days"
        >
          ${cells
            .map((cell) => {
              const detail = formatCellDetail(cell);
              const lvl = Math.min(3, Number(cell.level || 0));
              return `
                <button
                  type="button"
                  class="heatmap-cell ${cell.isToday ? 'is-selected' : ''}"
                  data-level="${lvl}"
                  data-streak-today="${cell.isToday ? 'true' : 'false'}"
                  data-heatmap-detail="${escapeHtml(detail)}"
                  title="${escapeHtml(detail)}"
                  aria-label="${escapeHtml(detail)}"
                ></button>
              `;
            })
            .join('')}
        </div>

        <div class="sn-heatmap-detail" data-portal-streak-detail aria-live="polite">
          ${escapeHtml(formatCellDetail(defaultCell))}
        </div>

        <div class="sn-heatmap-legend" aria-label="Activity scale">
          <span>Rest</span>
          <span class="legend-swatch" style="background: #EBEEF2;"></span>
          <span class="legend-swatch" style="background: #B8DACB;"></span>
          <span class="legend-swatch" style="background: #3E8E6E;"></span>
          <span class="legend-swatch" style="background: #0F6644;"></span>
          <span>High</span>
        </div>
      </div>
    `;
  }

  return `
    <div class="rail-section sp-streak-card" data-portal-streak-widget>
      <div class="kicker">${escapeHtml(title)}</div>
      <div class="streak-stats">
        <div>
          <div class="streak-big ${streakNum > 0 ? 'is-green' : ''} tabular-nums">${escapeHtml(streakLabel)}</div>
          <div class="meta-line">Current streak</div>
        </div>
        <div>
          <div class="streak-big tabular-nums">${activeCount} / ${totalDays}</div>
          <div class="meta-line">Active days</div>
        </div>
      </div>

      <div class="heatmap-weekdays" aria-hidden="true">
        <span class="heatmap-wd">M</span>
        <span class="heatmap-wd">T</span>
        <span class="heatmap-wd">W</span>
        <span class="heatmap-wd">T</span>
        <span class="heatmap-wd">F</span>
        <span class="heatmap-wd">S</span>
        <span class="heatmap-wd">S</span>
      </div>

      <div
        class="heatmap-grid"
        role="grid"
        aria-label="Last ${cells.length || totalDays} days practice activity: ${streakNum} day streak, ${activeCount} active days"
      >
        ${cells
          .map((cell) => {
            const detail = formatCellDetail(cell);
            const lvl = Math.min(3, Number(cell.level || 0));
            return `
              <button
                type="button"
                class="heatmap-cell ${cell.isToday ? 'is-selected' : ''}"
                data-level="${lvl}"
                data-streak-today="${cell.isToday ? 'true' : 'false'}"
                data-heatmap-detail="${escapeHtml(detail)}"
                title="${escapeHtml(detail)}"
                aria-label="${escapeHtml(detail)}"
              ></button>
            `;
          })
          .join('')}
      </div>

      <div class="heatmap-footer">
        <span class="meta-line mono" style="font-size: 11px;">${escapeHtml(rangeText)}</span>
        <div class="heatmap-legend" aria-label="Activity scale">
          <span>Rest</span>
          <span class="legend-swatch" style="background: #EBEEF2;"></span>
          <span class="legend-swatch" style="background: #B8DACB;"></span>
          <span class="legend-swatch" style="background: #3E8E6E;"></span>
          <span class="legend-swatch" style="background: #0F6644;"></span>
          <span>High</span>
        </div>
      </div>

      <div class="heatmap-detail" data-portal-streak-detail aria-live="polite">
        ${escapeHtml(formatCellDetail(defaultCell))}
      </div>
    </div>
  `;
}

/**
 * Wire interactive day selection on the 21-day consistency heatmap.
 */
export function wireStreakHeatmapInteraction(root = document) {
  if (!root) return;
  const widget = root.querySelector('[data-portal-streak-widget]');
  if (!widget) return;
  const detailEl = widget.querySelector('[data-portal-streak-detail]');
  const cells = Array.from(widget.querySelectorAll('.heatmap-cell'));
  cells.forEach((cell) => {
    cell.addEventListener('click', () => {
      cells.forEach((c) => c.classList.remove('is-selected'));
      cell.classList.add('is-selected');
      if (detailEl && cell.dataset.heatmapDetail) {
        detailEl.textContent = cell.dataset.heatmapDetail;
      }
    });
  });
}

/**
 * Wire responsive obsidian mobile drawer behavior for < 860px viewports.
 * Preserves [data-portal-sidebar], [data-portal-drawer-open], [data-portal-drawer-close].
 */
export function wirePortalSidebarDrawer(root = document) {
  if (!root || typeof document === 'undefined') return;
  const drawer = root.querySelector('[data-portal-sidebar]');
  const backdrop = root.querySelector('[data-portal-backdrop]');
  const openBtn = root.querySelector('[data-portal-drawer-open]');
  const closeBtn = root.querySelector('[data-portal-drawer-close]');
  if (!drawer) return;

  function setOpen(nextOpen) {
    const isOpen = Boolean(nextOpen);
    drawer.classList.toggle('is-open', isOpen);
    if (backdrop) {
      backdrop.hidden = !isOpen;
    }
    if (openBtn) {
      openBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
    if (!isOpen && document.activeElement && drawer.contains(document.activeElement) && openBtn) {
      openBtn.focus();
    }
  }

  openBtn?.addEventListener('click', () => {
    const currentlyOpen = drawer.classList.contains('is-open');
    setOpen(!currentlyOpen);
  });
  closeBtn?.addEventListener('click', () => setOpen(false));
  backdrop?.addEventListener('click', () => setOpen(false));

  drawer.querySelectorAll('a, button[data-student-tab], button[data-teacher-tab], button[data-admin-tab], button[data-pilot-tab], button[data-mobile-pilot-tab], button[data-sandbox-section], button[data-select-class], button[data-open-periodic-table], button[data-mobile-refresh], button[data-mobile-signout]').forEach((el) => {
    el.addEventListener('click', () => {
      if (window.matchMedia && window.matchMedia('(max-width: 860px)').matches) {
        setOpen(false);
      }
    });
  });

  if (root === document && !document.body.dataset.portalEscWired) {
    document.body.dataset.portalEscWired = 'true';
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const activeDrawer = document.querySelector('[data-portal-sidebar].is-open');
        if (activeDrawer) {
          activeDrawer.classList.remove('is-open');
          const activeBackdrop = document.querySelector('[data-portal-backdrop]');
          if (activeBackdrop) activeBackdrop.hidden = true;
          const activeOpenBtn = document.querySelector('[data-portal-drawer-open]');
          if (activeOpenBtn) activeOpenBtn.setAttribute('aria-expanded', 'false');
        }
      }
    });
  }
}
