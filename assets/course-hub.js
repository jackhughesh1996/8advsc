import { LIVE_UNITS, groupUnitsByTerm } from './course.js';
import { escapeHtml, formatChemHtml } from '../elements-and-compounds/assets/modal.js';
import { wirePortalSidebarDrawer, hydrateSignedInTopBar } from './portal-shell.js';

function resolveUnitUrl(unit, relativeHref) {
  const cleanRel = String(relativeHref || '').replace(/^\.\//, '');
  const baseHref = String(unit.href || './').endsWith('/') ? unit.href : `${unit.href}/`;
  return `${baseHref}${cleanRel}`;
}

function buildUnitCard(unit) {
  const publishedLessons = (unit.lessons || []).filter((lesson) => lesson.status === 'published');
  const safeId = String(unit.id || 'unit').replace(/[^a-z0-9_-]/gi, '-');
  const headingId = `unit-title-${safeId}`;
  const card = document.createElement('article');
  card.className = 'course-unit-card';
  card.dataset.unitId = unit.id;
  card.setAttribute('aria-labelledby', headingId);

  const countLabel = publishedLessons.length === 1 ? '1 published lesson' : `${publishedLessons.length} published lessons`;
  const lessonLinksHtml = publishedLessons
    .map(
      (lesson) => `
      <li>
        <a class="course-lesson-link" href="${escapeHtml(resolveUnitUrl(unit, lesson.href))}">
          <span class="course-lesson-num" aria-hidden="true">${String(lesson.number).padStart(2, '0')}</span>
          <span class="course-lesson-name">${formatChemHtml(lesson.title)}</span>
          <span class="course-lesson-arrow" aria-hidden="true">→</span>
        </a>

      </li>`
    )
    .join('');

  card.innerHTML = `
    <div class="course-unit-header">
      <div>
        ${unit.eyebrow ? `<p class="course-eyebrow">${escapeHtml(unit.eyebrow)}</p>` : ''}
        <h3 id="${escapeHtml(headingId)}" class="course-unit-title">${escapeHtml(unit.title)}</h3>
        <p class="course-description">${formatChemHtml(unit.summary)}</p>
      </div>
      <a class="course-primary" href="${escapeHtml(unit.href)}">Open unit hub <span aria-hidden="true">→</span></a>
    </div>
    <div class="course-unit-index">
      <div class="course-index-header"><strong>Open a slideshow</strong><span class="tabular-nums">${countLabel}</span></div>
      ${
        publishedLessons.length > 0
          ? `<ol class="course-lesson-list" aria-label="${escapeHtml(unit.title)} slideshows">${lessonLinksHtml}</ol>`
          : '<p class="course-empty-lessons">No published slideshows yet.</p>'
      }
    </div>
  `;

  return card;
}

export function renderCourseHub(container, units = LIVE_UNITS) {
  if (!container) return;
  container.innerHTML = '';

  const visibleUnits = (Array.isArray(units) ? units : LIVE_UNITS).filter((unit) => unit && unit.status !== 'fixture');
  const groups = groupUnitsByTerm(visibleUnits);
  groups.forEach((group) => {
    const section = document.createElement('div');
    section.className = 'course-term-group';
    if (group.term) {
      section.dataset.termGroup = group.term;
      const heading = document.createElement('h3');
      heading.className = 'course-term-heading';
      heading.textContent = group.term;
      section.appendChild(heading);
    }

    const grid = document.createElement('div');
    grid.className = 'course-unit-grid';
    group.units.forEach((unit) => {
      grid.appendChild(buildUnitCard(unit));
    });
    section.appendChild(grid);
    container.appendChild(section);
  });
}

function initCourseHomepage() {
  wirePortalSidebarDrawer(document);
  const container = document.getElementById('course-units-container');
  if (container) {
    renderCourseHub(container, LIVE_UNITS);
  }
  const manageBtn = document.querySelector('[data-manage-class-lessons]');
  void hydrateSignedInTopBar({
    courseRoot: document.documentElement.dataset.courseRoot || './',
    pageType: 'course',
    showPeriodicTable: true,
    onOpenPeriodicTable: async () => {
      try {
        const [{ ensurePeriodicTableModal }, { openModal }] = await Promise.all([
          import('./periodic-table-modal.js'),
          import('../elements-and-compounds/assets/modal.js'),
        ]);
        openModal(ensurePeriodicTableModal());
      } catch (err) {
        console.error('Could not open Periodic Table', err);
      }
    },
    onSignedOut: () => {
      if (manageBtn) manageBtn.hidden = true;
    },
  }).then((res) => {
    if (manageBtn) {
      manageBtn.hidden = !Boolean(res?.isTeacher);
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCourseHomepage);
} else {
  initCourseHomepage();
}

window.CourseHub = {
  renderCourseHub,
  LIVE_UNITS,
};
