import { LIVE_UNITS, groupUnitsByTerm } from './course.js';
import { escapeHtml, formatChemHtml } from '../elements-and-compounds/assets/modal.js';

function resolveUnitUrl(unit, relativeHref) {
  const cleanRel = String(relativeHref || '').replace(/^\.\//, '');
  const baseHref = unit.href.endsWith('/') ? unit.href : `${unit.href}/`;
  return `${baseHref}${cleanRel}`;
}

function buildUnitCard(unit) {
  const publishedLessons = (unit.lessons || []).filter((lesson) => lesson.status === 'published');
  const firstLesson = publishedLessons[0] || unit.lessons?.[0];
  const card = document.createElement('article');
  card.className = 'course-unit-card';
  card.dataset.unitId = unit.id;

  const storylineHtml = Array.isArray(unit.storyline) && unit.storyline.length > 0
    ? `<div class="storyline-strip" aria-label="${escapeHtml(unit.title)} storyline">
        <span class="storyline-label">Storyline:</span>
        ${unit.storyline
          .map((item, idx) => `${idx > 0 ? '<span class="storyline-arrow" aria-hidden="true">→</span>' : ''}<span>${escapeHtml(item)}</span>`)
          .join('')}
      </div>`
    : '';

  const lessonLinksHtml = publishedLessons
    .map(
      (lesson) => `
      <li class="course-lesson-item">
        <a class="course-lesson-link" href="${escapeHtml(resolveUnitUrl(unit, lesson.href))}">
          <span class="course-lesson-num tabular-nums">Lesson ${String(lesson.number).padStart(2, '0')}</span>
          <span class="course-lesson-name">${escapeHtml(lesson.title)}</span>
        </a>
      </li>`
    )
    .join('');

  card.innerHTML = `
    <div class="course-unit-card-head">
      <div>
        ${unit.eyebrow ? `<p class="eyebrow-text">${escapeHtml(unit.eyebrow)}</p>` : ''}
        <h3 class="course-unit-title">${escapeHtml(unit.title)}</h3>
      </div>
      <div class="course-unit-meta">
        <span class="tabular-nums">${publishedLessons.length} published lessons</span>
      </div>
    </div>

    <p class="lead-text course-unit-summary">${formatChemHtml(unit.summary)}</p>

    ${storylineHtml}

    <div class="course-unit-lessons">
      <span class="criteria-heading">Published Lessons</span>
      <ul class="course-lesson-list">${lessonLinksHtml}</ul>
    </div>

    <div class="course-unit-actions">
      <a class="btn btn-primary" href="${escapeHtml(unit.href)}">Open Unit Hub</a>
      ${firstLesson ? `<a class="btn btn-secondary" href="${escapeHtml(resolveUnitUrl(unit, firstLesson.href))}">Start Lesson ${firstLesson.number}</a>` : ''}
    </div>
  `;

  return card;
}

export function renderCourseHub(container, units = LIVE_UNITS) {
  if (!container) return;
  container.innerHTML = '';

  const groups = groupUnitsByTerm(units);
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
  const container = document.getElementById('course-units-container');
  if (container) {
    renderCourseHub(container, LIVE_UNITS);
  }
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
