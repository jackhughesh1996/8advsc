import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { PUBLISHED_LESSONS } from '../elements-and-compounds/assets/lessons.js';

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

const ACTIVE_PERSPECTIVE_STORAGE_KEY = 'soc_active_perspective_v1';
const STUDENT_SHELL_MODE_STORAGE_KEY = 'soc_student_shell_mode_v1';
const VALID_PERSPECTIVES = new Set(['teacher', 'student', 'admin']);
const VALID_STUDENT_SHELL_MODES = new Set(['sandbox', 'enrolled']);

/**
 * Retrieve the signed-in user's last active workspace perspective ('teacher' | 'student' | 'admin')
 * from sessionStorage, scoped to the current user UID.
 */
export function getStoredPerspective(uid = '') {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_PERSPECTIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (uid && parsed.uid && parsed.uid !== uid) return null;
    return VALID_PERSPECTIVES.has(parsed.view) ? parsed.view : null;
  } catch {
    return null;
  }
}

/**
 * Persist the signed-in user's active workspace perspective across page navigations in the session.
 */
export function setStoredPerspective(uid = '', view = '') {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  if (!VALID_PERSPECTIVES.has(view)) return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_PERSPECTIVE_STORAGE_KEY,
      JSON.stringify({ uid: String(uid || ''), view })
    );
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}

/**
 * Retrieve whether the current user's Student View uses the 3-tab Teacher Preview Sandbox
 * ('sandbox') or the full 6-tab enrolled Student Workspace ('enrolled').
 */
export function getStoredStudentShellMode(uid = '') {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(STUDENT_SHELL_MODE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (uid && parsed.uid && parsed.uid !== uid) return null;
    return VALID_STUDENT_SHELL_MODES.has(parsed.mode) ? parsed.mode : null;
  } catch {
    return null;
  }
}

/**
 * Persist whether Student View renders the Teacher Preview Sandbox or enrolled Student Workspace.
 */
export function setStoredStudentShellMode(uid = '', mode = '') {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  if (!VALID_STUDENT_SHELL_MODES.has(mode)) return;
  try {
    window.sessionStorage.setItem(
      STUDENT_SHELL_MODE_STORAGE_KEY,
      JSON.stringify({ uid: String(uid || ''), mode })
    );
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}

/**
 * Clear stored workspace perspective and student shell mode on sign-out.
 */
export function clearStoredPerspective() {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(ACTIVE_PERSPECTIVE_STORAGE_KEY);
    window.sessionStorage.removeItem(STUDENT_SHELL_MODE_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}

/**
 * Resolve the effective workspace perspective validated against the user's live staff permissions.
 */
export function resolveEffectivePerspective(uid = '', { isAdmin = false, isTeacher = false } = {}) {
  const stored = getStoredPerspective(uid);
  if (stored === 'admin' && isAdmin) return 'admin';
  if (stored === 'teacher' && isTeacher) return 'teacher';
  if (stored === 'student') return 'student';
  return isTeacher ? 'teacher' : 'student';
}

function renderWorkspaceNavIcon(name) {
  switch (name) {
    case 'overview':
    case 'desk':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="5" height="5" /><rect x="9" y="2" width="5" height="5" /><rect x="2" y="9" width="5" height="5" /><rect x="9" y="9" width="5" height="5" /></svg>`;
    case 'lessons':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 3.5h4.5a1.5 1.5 0 0 1 1.5 1.5v8.5H2.5V3.5Z" /><path d="M13.5 3.5H9A1.5 1.5 0 0 0 7.5 5v8.5h6V3.5Z" /></svg>`;
    case 'practice':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.46-3.54" /><path d="M13 3v3h-3" /></svg>`;
    case 'arcade':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="4.5" width="12" height="7.5" rx="1.5" /><path d="M5.5 7v2.5M4.25 8.25h2.5" /><circle cx="10.75" cy="7.5" r="0.7" fill="currentColor" /><circle cx="12" cy="9" r="0.7" fill="currentColor" /></svg>`;
    case 'mastery':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 12.5h11" /><path d="M4 10l2.8-3 2.4 1.8L12.5 4.5" /></svg>`;
    case 'tests':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="2.5" width="10" height="11" /><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" /></svg>`;
    case 'misconceptions':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M8 2.5 14 13H2L8 2.5Z" /><path d="M8 6.5v3" /><circle cx="8" cy="11.2" r="0.6" fill="currentColor" /></svg>`;
    case 'roster':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="6" cy="5.5" r="2.2" /><path d="M2.5 13c0-2 1.6-3.2 3.5-3.2s3.5 1.2 3.5 3.2" /><circle cx="11.5" cy="6.2" r="1.6" /><path d="M10.5 13c.5-1.2 1.4-2.2 3-2.4" /></svg>`;
    case 'settings':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 4.5h10M3 8h10M3 11.5h10" /><circle cx="6" cy="4.5" r="1.3" fill="#fff" /><circle cx="10.5" cy="8" r="1.3" fill="#fff" /><circle cx="5.5" cy="11.5" r="1.3" fill="#fff" /></svg>`;
    case 'bank':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" /><path d="M5 6h6M5 8.8h3.5M10.5 9.8l1.2 1.2 2-2.4" /></svg>`;
    default:
      return '';
  }
}

/**
 * Render the shared Curriculum navigation group for all signed-in left-rail sidebars
 * (Course Catalogue + Unit Hub with lesson count metadata).
 */
export function renderSidebarCurriculumSection({
  courseHref = './course.html',
  unitHubHref = './elements-and-compounds/',
  lessonCount = PUBLISHED_LESSONS.length,
  divider = true,
  activePage = '',
  extraItemsHtml = '',
} = {}) {
  const safeCount = Number.isFinite(Number(lessonCount)) ? Number(lessonCount) : PUBLISHED_LESSONS.length;
  const lessonsLabel = safeCount === 1 ? '1 lesson' : `${safeCount} lessons`;
  const isCourse = activePage === 'course';
  const isUnit = activePage === 'unit';
  return `
    <nav class="sn-rail-nav tcd-rail-nav sn-rail-curriculum" aria-label="Curriculum">
      ${divider ? '<div class="tcd-rail-divider" aria-hidden="true"></div>' : ''}
      <div class="tcd-rail-group-label">Curriculum</div>
      <a class="sn-rail-item ${isCourse ? 'is-active' : ''}" href="${escapeHtml(courseHref)}"${isCourse ? ' aria-current="page"' : ''}>
        <span class="sn-rail-item-label">
          <svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <rect x="2.5" y="2.8" width="3" height="10.4" />
            <rect x="6.5" y="2.8" width="3" height="10.4" />
            <path d="M11 3.3l2.7 9.9" />
          </svg>
          <span>Course Catalogue</span>
        </span>
        <span class="sn-rail-meta" aria-hidden="true">&rarr;</span>
      </a>
      <a class="sn-rail-item ${isUnit ? 'is-active' : ''}" href="${escapeHtml(unitHubHref)}"${isUnit ? ' aria-current="page"' : ''}>
        <span class="sn-rail-item-label">
          <svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
            <ellipse cx="8" cy="8" rx="5.8" ry="2.4" transform="rotate(35 8 8)" />
            <ellipse cx="8" cy="8" rx="5.8" ry="2.4" transform="rotate(-35 8 8)" />
          </svg>
          <span>Unit Hub</span>
        </span>
        <span class="sn-rail-meta tabular-nums">${escapeHtml(lessonsLabel)}</span>
      </a>
      ${extraItemsHtml}
    </nav>
  `;
}

/**
 * Render the perspective-matched Lab Notebook left-rail sidebar for Course Catalogue
 * and Unit Hub, mirroring the user's active Teacher, Student, or Admin perspective.
 */
export function renderCurriculumLeftRail({
  perspective = 'student',
  studentShellMode = '',
  activePage = 'course',
  courseRoot = './',
  displayName = 'Member',
  emailLower = '',
  isAdmin = false,
  isTeacher = false,
  showPeriodicTable = false,
} = {}) {
  const rootPrefix = String(courseRoot || './').endsWith('/')
    ? String(courseRoot || './')
    : `${courseRoot}/`;
  const courseHref = `${rootPrefix}course.html`;
  const unitHubHref = `${rootPrefix}elements-and-compounds/`;
  const classesHref = `${rootPrefix}my-classes.html`;
  const tabHref = (view, tab) =>
    `${classesHref}?view=${encodeURIComponent(view)}&tab=${encodeURIComponent(tab)}`;
  const isSandboxStudentRail = perspective === 'student' && isTeacher && studentShellMode !== 'enrolled';

  const railLabel =
    perspective === 'admin'
      ? 'Admin workspace navigation'
      : perspective === 'teacher'
        ? 'Classroom command navigation'
        : isSandboxStudentRail
          ? 'Student preview workspace navigation'
          : 'Student workspace navigation';

  const mobileKicker =
    perspective === 'admin'
      ? 'Staff Administration'
      : perspective === 'teacher'
        ? 'Classroom Command Desk'
        : isSandboxStudentRail
          ? 'Student Preview Sandbox'
          : isTeacher
            ? 'Student View'
            : 'Student Workspace';

  let headerCardHtml = '';
  let sectionsHtml = '';
  let mobilePerspectiveLinksHtml = '';

  if (perspective === 'teacher') {
    headerCardHtml = `
      <a class="curriculum-context-card" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">
        <span class="sn-class-switcher-kicker">
          <span>Teacher View</span>
          <span aria-hidden="true">&rarr;</span>
        </span>
        <span class="sn-class-switcher-name">Classroom Command Desk</span>
        <span class="sn-class-switcher-sub">Return to My Classes</span>
      </a>
    `;

    sectionsHtml = `
      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Teacher teaching sections">
        <div class="tcd-rail-group-label">Teach</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'desk'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('desk')}<span>Today&rsquo;s Desk</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'timeline'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('timeline')}<span>Yearly Timeline</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'tests'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('tests')}<span>Formative Tests</span></span>
        </a>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref,
        unitHubHref,
        activePage,
        divider: false,
        extraItemsHtml: `
          <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'bank'))}" data-set-perspective="teacher">
            <span class="sn-rail-item-label">${renderWorkspaceNavIcon('bank')}<span>Question Bank &amp; Review</span></span>
          </a>
        `,
      })}

      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Teacher diagnosis and management sections">
        <div class="tcd-rail-group-label">Diagnose</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'mastery'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('mastery')}<span>Spaced Practice &amp; Mastery</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'misconceptions'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('misconceptions')}<span>Class Misconceptions</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'reports'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('reports')}<span>Mid-Semester Reports</span></span>
        </a>

        <div class="tcd-rail-group-label">Manage</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'roster'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('roster')}<span>Roster &amp; Invites</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('teacher', 'settings'))}" data-set-perspective="teacher">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('settings')}<span>Bank &amp; Skills Settings</span></span>
        </a>
      </nav>
    `;

    mobilePerspectiveLinksHtml = `
      <a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View &rarr;</a>
      ${isAdmin ? `<a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">Admin View &rarr;</a>` : ''}
    `;
  } else if (perspective === 'admin') {
    headerCardHtml = `
      <a class="curriculum-context-card" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">
        <span class="sn-class-switcher-kicker">
          <span>Verified Staff Admin</span>
          <span aria-hidden="true">&rarr;</span>
        </span>
        <span class="sn-class-switcher-name">Admin Console</span>
        <span class="sn-class-switcher-sub">${escapeHtml(emailLower || 'Return to Admin Console')}</span>
      </a>
    `;

    sectionsHtml = `
      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Admin workspace sections">
        <div class="tcd-rail-group-label">Administration</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('admin', 'teachers'))}" data-set-perspective="admin">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('roster')}<span>Teacher Access</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('admin', 'private-lessons'))}" data-set-perspective="admin">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('lessons')}<span>Private Lessons</span></span>
        </a>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref,
        unitHubHref,
        activePage,
        divider: true,
      })}
    `;

    mobilePerspectiveLinksHtml = `
      <a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">Teacher View &rarr;</a>
      <a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View &rarr;</a>
    `;
  } else if (isSandboxStudentRail) {
    headerCardHtml = `
      <a class="curriculum-context-card" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">
        <span class="sn-class-switcher-kicker">
          <span>Sandbox Scope · Local Only</span>
          <span aria-hidden="true">&rarr;</span>
        </span>
        <span class="sn-class-switcher-name">Student Preview Sandbox</span>
        <span class="sn-class-switcher-sub">Return to Student View</span>
      </a>
    `;

    sectionsHtml = `
      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Sandbox student desk">
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'overview'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('overview')}<span>Today&rsquo;s Desk</span></span>
        </a>
      </nav>

      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Sandbox student practice sections">
        <div class="tcd-rail-divider" aria-hidden="true"></div>
        <div class="tcd-rail-group-label">Practice</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'practice'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('practice')}<span>Spaced Practice</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'arcade'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('arcade')}<span>Science Arcade</span></span>
          <span class="sn-rail-meta tabular-nums">9 games</span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'mastery'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('mastery')}<span>Mastery &amp; Review</span></span>
        </a>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref,
        unitHubHref,
        activePage,
        divider: true,
      })}
    `;

    mobilePerspectiveLinksHtml = `
      <a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">Teacher View &rarr;</a>
      ${isAdmin ? `<a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">Admin View &rarr;</a>` : ''}
    `;
  } else {
    headerCardHtml = `
      <a class="curriculum-context-card" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">
        <span class="sn-class-switcher-kicker">
          <span>${isTeacher ? 'Student View · Preview' : 'Student Workspace'}</span>
          <span aria-hidden="true">&rarr;</span>
        </span>
        <span class="sn-class-switcher-name">My Classes</span>
        <span class="sn-class-switcher-sub">Elements &amp; Compounds · Year 8 Science</span>
      </a>
    `;

    sectionsHtml = `
      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Student desk">
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'overview'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('overview')}<span>Today&rsquo;s Desk</span></span>
        </a>
      </nav>

      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Student classroom sections">
        <div class="tcd-rail-divider" aria-hidden="true"></div>
        <div class="tcd-rail-group-label">Classroom</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'lessons'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('lessons')}<span>Class Lessons</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'tests'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('tests')}<span>Formative Tests</span></span>
        </a>
      </nav>

      <nav class="sn-rail-nav tcd-rail-nav" aria-label="Student practice sections">
        <div class="tcd-rail-divider" aria-hidden="true"></div>
        <div class="tcd-rail-group-label">Practice</div>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'practice'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('practice')}<span>Spaced Practice</span></span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'arcade'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('arcade')}<span>Science Arcade</span></span>
          <span class="sn-rail-meta tabular-nums">9 games</span>
        </a>
        <a class="sn-rail-item" href="${escapeHtml(tabHref('student', 'mastery'))}" data-set-perspective="student">
          <span class="sn-rail-item-label">${renderWorkspaceNavIcon('mastery')}<span>Mastery &amp; Review</span></span>
        </a>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref,
        unitHubHref,
        activePage,
        divider: true,
      })}
    `;

    mobilePerspectiveLinksHtml = isTeacher
      ? `
        <a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">Teacher View &rarr;</a>
        ${isAdmin ? `<a class="sn-rail-util-link" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">Admin View &rarr;</a>` : ''}
      `
      : '';
  }

  return `
    <aside
      class="sn-left-rail ${perspective !== 'student' ? 'tcd-left-rail' : ''} curriculum-left-rail"
      id="curriculumLeftRail"
      data-portal-sidebar
      data-perspective="${escapeHtml(perspective)}"
      aria-label="${escapeHtml(railLabel)}"
    >
      <div class="sn-rail-mobile-head">
        <div>
          <div class="kicker">${escapeHtml(mobileKicker)}</div>
          <div class="sn-rail-mobile-name">${escapeHtml(displayName)}</div>
        </div>
        <button type="button" class="sn-rail-close-btn" data-portal-drawer-close aria-label="Close workspace menu">✕</button>
      </div>

      ${headerCardHtml}

      ${sectionsHtml}

      <div class="sn-rail-mobile-util">
        ${mobilePerspectiveLinksHtml}
        <div class="sn-rail-util-row">
          ${showPeriodicTable ? '<button type="button" class="sn-rail-util-btn" data-open-periodic-table>Periodic Table</button>' : ''}
          <button type="button" class="sn-rail-util-btn" data-mobile-signout>Sign out</button>
        </div>
      </div>
    </aside>
  `;
}

/**
 * Mount the unified signed-in Obsidian top bar + perspective-matched left-rail sidebar
 * on Course Catalogue and Unit Hub, and reveal the page cleanly once hydrated.
 */
export async function hydrateSignedInTopBar({
  courseRoot = './',
  pageType = 'course',
  showPeriodicTable = false,
  onOpenPeriodicTable = null,
  onExportSummary = null,
  onOpenAiGuide = null,
  onSignedOut = null,
} = {}) {
  if (typeof document === 'undefined') return null;
  const initialTopBar = document.getElementById('topBar');
  if (!initialTopBar) {
    document.documentElement.classList.remove('checking-class-access');
    return null;
  }

  const rootPrefix = String(courseRoot || './').endsWith('/')
    ? String(courseRoot || './')
    : `${courseRoot}/`;
  const signInUrl = new URL(rootPrefix, window.location.href).href;

  function wireActions(container) {
    if (!container) return;
    if (typeof onOpenPeriodicTable === 'function') {
      container.querySelectorAll('[data-open-periodic-table]').forEach((btn) => {
        btn.addEventListener('click', onOpenPeriodicTable);
      });
    }
    if (typeof onExportSummary === 'function') {
      container.querySelectorAll('[data-export-summary]').forEach((btn) => {
        btn.addEventListener('click', onExportSummary);
      });
    }
    if (typeof onOpenAiGuide === 'function') {
      container.querySelectorAll('[data-open-ai-guide]').forEach((btn) => {
        btn.addEventListener('click', onOpenAiGuide);
      });
    }
  }

  try {
    const pilot = await import('./pilot-service.js');
    const user = await pilot.getPilotUser();
    if (!user?.emailVerified) {
      if (document.documentElement.dataset.requireSignedIn === 'true') {
        window.location.replace(signInUrl);
      } else {
        document.documentElement.classList.remove('checking-class-access');
      }
      return null;
    }

    const { isAdmin, isTeacher } = await pilot.getStaffRole(user);
    const perspective = resolveEffectivePerspective(user.uid, { isAdmin, isTeacher });
    const studentShellMode = getStoredStudentShellMode(user.uid) || (isTeacher ? 'sandbox' : 'enrolled');
    setStoredPerspective(user.uid, perspective);

    const currentTopBar = document.getElementById('topBar');
    if (!currentTopBar) {
      document.documentElement.classList.remove('checking-class-access');
      return null;
    }

    const homeHref = `${rootPrefix}course.html`;
    const unitHref = `${rootPrefix}elements-and-compounds/`;
    const classesHref = `${rootPrefix}my-classes.html`;
    const emailLower = pilot.normalizeEmail(user.email) || '';
    const displayName = user.displayName || emailLower || 'Member';
    const roleLabel = isAdmin ? 'Admin' : isTeacher ? 'Teacher' : 'Student';

    const navHtml = isTeacher
      ? `
        <a class="top-nav-btn ${perspective === 'teacher' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">Teacher View</a>
        <a class="top-nav-btn ${perspective === 'student' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View</a>
        ${isAdmin ? `<a class="top-nav-btn ${perspective === 'admin' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">Admin View</a>` : ''}
      `
      : `
        <a class="top-nav-btn is-active" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View</a>
      `;

    const workspaceShell = document.getElementById('curriculum-workspace-shell');
    const useLeftRailDrawer = Boolean(workspaceShell);

    const mobileLinksHtml = useLeftRailDrawer
      ? ''
      : `
        ${
          isTeacher
            ? `
              <a class="mobile-drawer-btn ${perspective === 'teacher' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=teacher`)}" data-set-perspective="teacher">Teacher View</a>
              <a class="mobile-drawer-btn ${perspective === 'student' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View</a>
              ${isAdmin ? `<a class="mobile-drawer-btn ${perspective === 'admin' ? 'is-active' : ''}" href="${escapeHtml(`${classesHref}?view=admin`)}" data-set-perspective="admin">Admin View</a>` : ''}
            `
            : `<a class="mobile-drawer-btn is-active" href="${escapeHtml(`${classesHref}?view=student`)}" data-set-perspective="student">Student View</a>`
        }
        <a class="mobile-drawer-btn ${pageType === 'course' ? 'is-active' : ''}" href="${escapeHtml(homeHref)}">Course Catalogue</a>
        <a class="mobile-drawer-btn ${pageType === 'unit' ? 'is-active' : ''}" href="${escapeHtml(unitHref)}">Unit Hub</a>
        ${showPeriodicTable ? '<button type="button" class="mobile-drawer-btn" data-open-periodic-table>Periodic Table</button>' : ''}
      `;

    const rightHtml = `
      ${showPeriodicTable ? '<button type="button" class="top-util-btn" data-open-periodic-table>Periodic Table</button><span class="top-divider" aria-hidden="true"></span>' : ''}
      <span class="top-user-meta"><strong>${escapeHtml(displayName)}</strong> <span aria-hidden="true">·</span> <span>${escapeHtml(roleLabel)}</span></span>
      <button type="button" class="top-util-btn" id="pilot-signout">Sign out</button>
    `;

    const mobileFooterHtml = useLeftRailDrawer
      ? ''
      : `
        <span>${escapeHtml(displayName)} · ${escapeHtml(roleLabel)}</span>
        <button type="button" class="top-util-btn" data-mobile-signout>Sign out</button>
      `;

    currentTopBar.outerHTML = renderObsidianTopBar({
      homeHref,
      homeAriaLabel: 'South Oakleigh College Year 8 Science home',
      programTitle: 'Year 8 Science',
      navHtml,
      rightHtml,
      mobileLinksHtml,
      mobileFooterHtml,
      clipId: pageType === 'unit' ? 'socDiamondClipSignedUnitNav' : 'socDiamondClipSignedCourseNav',
      includeMobileDrawer: !useLeftRailDrawer,
      drawerControlsId: useLeftRailDrawer ? 'curriculumLeftRail' : 'mobileDrawer',
    });

    if (workspaceShell) {
      document.body.classList.add('is-student-notebook');
      workspaceShell.querySelectorAll('#curriculumLeftRail, [data-portal-backdrop]').forEach((el) => el.remove());
      workspaceShell.insertAdjacentHTML(
        'afterbegin',
        `<div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>${renderCurriculumLeftRail({
          perspective,
          studentShellMode,
          activePage: pageType,
          courseRoot: rootPrefix,
          displayName,
          emailLower,
          isAdmin,
          isTeacher,
          showPeriodicTable,
        })}`
      );
    }

    const upgradedTopBar = document.getElementById('topBar');
    const leftRail = document.getElementById('curriculumLeftRail');
    if (upgradedTopBar) {
      upgradedTopBar.dataset.signedInBar = 'true';
      wireActions(upgradedTopBar);
    }
    if (leftRail) {
      wireActions(leftRail);
    }

    document.querySelectorAll('[data-set-perspective]').forEach((el) => {
      el.addEventListener('click', () => {
        const nextView = el.dataset.setPerspective;
        if (nextView) setStoredPerspective(user.uid, nextView);
      });
    });

    wirePortalSidebarDrawer(document);

    const handleSignOut = async () => {
      clearStoredPerspective();
      try {
        await pilot.signOutPilot();
      } catch {
        // Redirect to sign-in even if network signOut throws cleanly
      }
      onSignedOut?.();
      window.location.replace(signInUrl);
    };

    upgradedTopBar?.querySelector('#pilot-signout')?.addEventListener('click', handleSignOut);
    upgradedTopBar?.querySelector('[data-mobile-signout]')?.addEventListener('click', handleSignOut);
    leftRail?.querySelector('[data-mobile-signout]')?.addEventListener('click', handleSignOut);

    document.documentElement.classList.remove('checking-class-access');
    return { user, isAdmin, isTeacher, perspective };
  } catch {
    if (document.documentElement.dataset.requireSignedIn === 'true') {
      window.location.replace(signInUrl);
    } else {
      document.documentElement.classList.remove('checking-class-access');
    }
    return null;
  }
}

export const hydrateSignedInWorkspaceShell = hydrateSignedInTopBar;
