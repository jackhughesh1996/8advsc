import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatMelbourneDateTime } from './pilot-time.js';
import { publicLessonHref } from './pilot-service.js';
import { computePracticeActivityHeatmap } from './practice-heatmap.js';
import { getStudentRank } from './gamification-catalog.js';
import {
  renderStreakHeatmapWidget,
  renderWorkspaceNavGroups,
  renderWorkspaceNavIcon,
} from './portal-shell.js';
import {
  renderStatusBanner,
  renderPendingInvitesSection,
} from './my-classes-auth-views.js';

export function getStudentClassId(cls) {
  return cls?.id || cls?.classId || null;
}

export function getActiveStudentClass(ui) {
  if (!ui.studentClasses.length) return null;
  if (ui.selectedStudentClassId) {
    const match = ui.studentClasses.find((c) => getStudentClassId(c) === ui.selectedStudentClassId);
    if (match) return match;
  }
  return ui.studentClasses[0];
}

export function getVisibleStudentAssignments(ui) {
  const active = getActiveStudentClass(ui);
  const activeId = getStudentClassId(active);
  if (ui.studentClasses.length > 1 && activeId) {
    return ui.studentAssignments.filter((a) => a.classId === activeId);
  }
  return ui.studentAssignments;
}

function getGreetingPrefix() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Welcome back';
}

function formatEditorialDate(nowMs = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-AU', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date(nowMs));
  } catch {
    return '';
  }
}

function matchAssignmentToScLesson(assignment, scLessons) {
  if (!assignment || !Array.isArray(scLessons) || !scLessons.length) return null;
  const rid = String(assignment.resourceId || '').trim().toLowerCase();
  if (!rid) return null;
  return scLessons.find((l) => String(l.lessonId || '').toLowerCase() === rid) || null;
}

export function renderStudentNavIcon(name) {
  return renderWorkspaceNavIcon(name);
}

export function renderStudentLeftRail({ ui, ctx }) {
  const isTeacher = Boolean(ctx?.isTeacher);
  const activeClass = getActiveStudentClass(ui);
  const activeClassId = getStudentClassId(activeClass);
  const visibleAssignments = getVisibleStudentAssignments(ui);
  const sum = ui.formativeSummary || {};
  const lgSum = ui.studentLiveGamesSummary || {};
  const snap = ui.practiceSnapshot;
  const sci = snap?.summary?.science || {};
  const dueText =
    snap && snap.bankEnabled
      ? snap.dueCount > 0
        ? `${snap.dueCount} due`
        : snap.newCount > 0
          ? `${snap.newCount} new`
          : 'Caught up'
      : '—';
  const accText =
    sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}%`;
  const testBadgeText = sum.hasLiveOrWaiting
    ? '● LIVE'
    : sum.totalTests > 0
      ? String(sum.totalTests)
      : 'None';
  const liveGamesBadgeText = lgSum.hasActiveLobbies ? '● LIVE' : 'Join';

  const heatmap = computePracticeActivityHeatmap({
    progressDoc: snap?.progress || null,
    nowMs: snap?.nowMs || Date.now(),
    days: 21,
  });

  const displayName = ctx?.user?.displayName || ctx?.emailLower || 'Student';

  return `
    <aside class="sn-left-rail" id="studentLeftRail" data-portal-sidebar aria-label="Student workspace navigation">
      <div class="sn-rail-mobile-head">
        <div>
          <div class="kicker">${isTeacher ? 'Student View' : 'Student Workspace'}</div>
          <div class="sn-rail-mobile-name">${escapeHtml(displayName)}</div>
        </div>
        <button type="button" class="sn-rail-close-btn" data-portal-drawer-close aria-label="Close workspace menu">✕</button>
      </div>

      <div class="sn-class-switcher">
        <button
          type="button"
          class="sn-class-switcher-btn ${ui.studentClassMenuOpen ? 'is-open' : ''}"
          data-student-class-toggle
          aria-expanded="${ui.studentClassMenuOpen ? 'true' : 'false'}"
          aria-controls="studentClassEnrolmentDrawer"
        >
          <span class="sn-class-switcher-kicker">
            <span>${ui.studentClasses.length > 1 ? `Active Class · ${ui.studentClasses.length} enrolled` : 'Enrolled Class'}</span>
            <span class="sn-class-chevron" aria-hidden="true">${ui.studentClassMenuOpen ? '▴' : '▾'}</span>
          </span>
          <span class="sn-class-switcher-name">${escapeHtml(activeClass?.name || 'No active class')}</span>
          <span class="sn-class-switcher-sub">
            Elements &amp; Compounds${activeClass?.teacherName ? ` · ${escapeHtml(activeClass.teacherName)}` : ''}
          </span>
        </button>

        <div class="sn-class-drawer" id="studentClassEnrolmentDrawer" data-student-class-drawer ${ui.studentClassMenuOpen ? '' : 'hidden'}>
          ${
            ui.studentClasses.length > 0
              ? `<div class="sn-class-drawer-list">
                  ${ui.studentClasses
                    .map((c) => {
                      const cid = getStudentClassId(c);
                      const isCurrent = cid === activeClassId;
                      return `
                        <button
                          type="button"
                          class="sn-class-option ${isCurrent ? 'is-active' : ''}"
                          data-student-switch-class="${escapeHtml(cid || '')}"
                          aria-pressed="${isCurrent ? 'true' : 'false'}"
                        >
                          <div class="sn-class-option-top">
                            <strong>${escapeHtml(c.name)}</strong>
                            ${isCurrent ? '<span class="sn-class-active-tag">● Active</span>' : '<span class="sn-class-switch-hint">Switch</span>'}
                          </div>
                          <div class="sn-class-option-meta">
                            Teacher: ${escapeHtml(c.teacherName || 'Assigned teacher')} · Name: ${escapeHtml(c.displayName || displayName)}
                          </div>
                        </button>
                      `;
                    })
                    .join('')}
                </div>`
              : `<p class="sn-class-drawer-empty">No active class enrolments yet. Accept a class invite above to get started.</p>`
          }
          <div class="sn-class-drawer-footer">
            <a class="text-action" href="./elements-and-compounds/">Open Unit Hub &rarr;</a>
            <span class="mono tabular-nums">${visibleAssignments.length} ${visibleAssignments.length === 1 ? 'lesson' : 'lessons'}</span>
          </div>
        </div>
      </div>

      ${renderWorkspaceNavGroups({
        mode: 'buttons',
        perspective: 'student',
        isTeacher,
        studentShellMode: 'enrolled',
        activeTab: ui.studentTab,
        badges: {
          lessons: {
            text: visibleAssignments.length,
            attr: 'data-rail-lessons-badge',
          },
          tests: {
            text: testBadgeText,
            attr: 'data-rail-tests-badge',
            className: sum.hasLiveOrWaiting ? 'is-ochre' : '',
            itemClassName: sum.hasLiveOrWaiting ? 'is-live-tab' : '',
          },
          'live-games': {
            text: liveGamesBadgeText,
            attr: 'data-rail-live-games-badge',
            className: lgSum.hasActiveLobbies ? 'is-ochre' : '',
            itemClassName: lgSum.hasActiveLobbies ? 'is-live-tab' : '',
          },
          practice: {
            text: dueText,
            attr: 'data-rail-due-badge',
            className: snap?.dueCount > 0 ? 'is-green' : '',
          },
          mastery: {
            text: accText,
            attr: 'data-rail-acc-badge',
          },
        },
      })}

      <div class="sn-rail-mobile-util">
        ${
          isTeacher
            ? `<button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="teacher">Teacher View &rarr;</button>
               ${ctx?.isAdmin ? '<button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="admin">Admin View &rarr;</button>' : ''}`
            : ''
        }
        <div class="sn-rail-util-row">
          <button type="button" class="sn-rail-util-btn" data-mobile-refresh>Refresh classes</button>
          <button type="button" class="sn-rail-util-btn" data-mobile-signout>Sign out</button>
        </div>
      </div>

      <div class="sn-rail-footer">
        <div data-portal-streak-host>
          ${renderStreakHeatmapWidget(heatmap, { title: '21-Day Activity', compact: true })}
        </div>
      </div>
    </aside>
  `;
}

function renderDeskLessonCard({ mode, assignments }) {
  if (mode === 'sandbox' || !Array.isArray(assignments) || assignments.length === 0) {
    const isSandbox = mode === 'sandbox';
    return `
      <article class="sn-card sn-card-obsidian-rule tcd-cmd-card" data-focus-lesson>
        <div>
          <div class="kicker">${isSandbox ? 'Unit Curriculum · Elements &amp; Compounds' : 'Latest Class Lesson'}</div>
          <h3 class="sn-card-title">${isSandbox ? 'Explore Unit Slideshows' : 'Browse Unit Slideshows'}</h3>
          <p class="sn-card-desc">
            ${
              isSandbox
                ? 'Open the published Year 8 Chemistry slideshows aligned to these sub-skills.'
                : 'No class lessons are assigned yet. Explore published lessons anytime in the Course Catalogue.'
            }
          </p>
        </div>
        <div class="sn-card-actions">
          <a class="btn btn-primary btn-sm" href="./elements-and-compounds/">Open Unit Hub &rarr;</a>
          <a class="btn btn-outline btn-sm" href="./course.html">Catalogue</a>
        </div>
      </article>
    `;
  }

  const nextLesson = assignments[0];
  const isPrivate = nextLesson.resourceVisibility === 'private';
  const query = new URLSearchParams({ classId: nextLesson.classId, assignmentId: nextLesson.assignmentId });
  const href = `./class-lesson.html?${query}`;
  const worksheet = !isPrivate && publicLessonHref(nextLesson.unitId, nextLesson.resourceId, 'worksheetHref');
  const scheduleNote = nextLesson.releaseAt
    ? `Released ${formatMelbourneDateTime(nextLesson.releaseAt)}`
    : 'Available now';

  return `
    <article class="sn-card sn-card-obsidian-rule tcd-cmd-card" data-focus-lesson>
      <div>
        <div class="kicker">Latest Class Lesson · ${escapeHtml(nextLesson.className)}</div>
        <h3 class="sn-card-title">${escapeHtml(nextLesson.classTitle)}</h3>
        <p class="sn-card-desc">${isPrivate ? 'Private class lesson' : 'Course lesson'} · ${escapeHtml(scheduleNote)}</p>
      </div>
      <div class="sn-card-actions">
        <a class="btn btn-primary btn-sm" href="${escapeHtml(href)}">Open Slideshow &rarr;</a>
        ${worksheet ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(`${href}&resource=worksheet`)}">Worksheet</a>` : ''}
        ${
          assignments.length > 1
            ? `<button type="button" class="text-action text-action-muted" data-focus-open-lessons>All (${assignments.length})</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderDeskPracticeCard({ hasClass, snap }) {
  if (!hasClass) {
    return `
      <article class="sn-card sn-card-green-rule tcd-cmd-card" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
        <div>
          <div class="kicker">Daily Retrieval Queue</div>
          <h3 class="sn-card-title">Join a class to start</h3>
          <p class="sn-card-desc">Accept a class invitation to unlock daily spaced repetition and the Science Arcade.</p>
        </div>
      </article>
    `;
  }

  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <article class="sn-card sn-card-green-rule tcd-cmd-card" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
        <div>
          <div class="kicker">Daily Retrieval Queue</div>
          <h3 class="sn-card-title">Loading due queue…</h3>
          <p class="sn-card-desc">Checking your review schedule and missed-question queue.</p>
        </div>
      </article>
    `;
  }

  if (snap.error) {
    return `
      <article class="sn-card sn-card-green-rule tcd-cmd-card" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
        <div>
          <div class="kicker">Daily Retrieval Queue</div>
          <h3 class="sn-card-title">Unable to load queue</h3>
          <p class="sn-card-desc">${escapeHtml(snap.error)}</p>
        </div>
      </article>
    `;
  }

  if (!snap.bankEnabled) {
    return `
      <article class="sn-card sn-card-green-rule tcd-cmd-card" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
        <div>
          <div class="kicker">Daily Retrieval Queue · Paused</div>
          <h3 class="sn-card-title">Practice paused</h3>
          <p class="sn-card-desc">Your teacher has currently paused spaced practice for this class.</p>
        </div>
      </article>
    `;
  }

  const sci = snap.summary?.science || {};
  const dueText =
    snap.dueCount > 0
      ? `${snap.dueCount} due now`
      : snap.newCount > 0
        ? `${snap.newCount} new ready`
        : 'All due items caught up';
  const headline =
    snap.dueCount > 0
      ? `${snap.dueCount} ${snap.dueCount === 1 ? 'question' : 'questions'} due today`
      : snap.needsRevisionCount > 0
        ? `${snap.needsRevisionCount} missed to revise`
        : snap.newCount > 0
          ? `${snap.newCount} new cards ready`
          : 'Schedule up to date';

  return `
    <article class="sn-card sn-card-green-rule tcd-cmd-card" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
      <div>
        <div class="kicker">Daily Retrieval Queue</div>
        <h3 class="sn-card-title tabular-nums">${escapeHtml(headline)}</h3>
        <p class="sn-card-desc tabular-nums">${escapeHtml(dueText)} · ${sci.masteredCount || 0} mastered · ${snap.needsRevisionCount || 0} missed or lapsed</p>
      </div>
      <div class="sn-card-actions">
        <button type="button" class="btn btn-green btn-sm" data-focus-start-plain>Start Plain Practice &rarr;</button>
        <button type="button" class="btn btn-outline btn-sm" data-focus-open-arcade>Science Arcade</button>
        ${
          snap.needsRevisionCount > 0
            ? `<button type="button" class="text-action text-action-muted" data-focus-start-revision>Revise Missed (${snap.needsRevisionCount})</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderDeskThirdCard({ mode, hasClass, snap, formativeSummary }) {
  if (mode === 'sandbox') {
    const nextSc = snap?.nextRecommendedSc || null;
    if (!snap || (snap.loading && !snap.bank)) {
      return `
        <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
          <div>
            <div class="kicker">Next Focus Criterion</div>
            <h3 class="sn-card-title">Checking mastery…</h3>
            <p class="sn-card-desc">Inspecting sub-skill progress for this sandbox scope.</p>
          </div>
          <div class="sn-card-actions">
            <button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Open Mastery &rarr;</button>
          </div>
        </article>
      `;
    }
    if (snap.error) {
      return `
        <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
          <div>
            <div class="kicker">Mastery &amp; Review</div>
            <h3 class="sn-card-title">Mastery unavailable</h3>
            <p class="sn-card-desc">${escapeHtml(snap.error)}</p>
          </div>
          <div class="sn-card-actions">
            <button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Open Mastery &rarr;</button>
          </div>
        </article>
      `;
    }
    if (!snap.bankEnabled) {
      return `
        <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
          <div>
            <div class="kicker">Mastery &amp; Review</div>
            <h3 class="sn-card-title">Practice bank paused</h3>
            <p class="sn-card-desc">This mirrored class currently has its practice bank paused.</p>
          </div>
          <div class="sn-card-actions">
            <button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Open Mastery &rarr;</button>
          </div>
        </article>
      `;
    }
    if (nextSc) {
      const nextScCode = nextSc.scId ? String(nextSc.scId).toUpperCase() : 'SC';
      const nextScLabel = `Lesson ${nextSc.lessonNumber} · ${nextScCode} — ${nextSc.label || ''}`;
      return `
        <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
          <div>
            <div class="kicker">Next Focus Criterion</div>
            <h3 class="sn-card-title">Lesson ${escapeHtml(String(nextSc.lessonNumber))} · ${escapeHtml(nextScCode)}</h3>
            <p class="sn-card-desc">${escapeHtml(nextSc.label || 'Focus criterion')} (${nextSc.masteredSubSkills}/${nextSc.totalSubSkills} sub-skills mastered)</p>
          </div>
          <div class="sn-card-actions">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-overview-practice-sc="${escapeHtml(nextSc.lessonId)}::${escapeHtml(nextSc.scId)}"
              data-overview-practice-label="${escapeHtml(nextScLabel)}"
            >Practise this SC &rarr;</button>
            <button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Mastery</button>
          </div>
        </article>
      `;
    }
    return `
      <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
        <div>
          <div class="kicker">Mastery &amp; Review</div>
          <h3 class="sn-card-title">All enabled SCs complete</h3>
          <p class="sn-card-desc">Every active Success Criterion in this sandbox scope is currently mastered.</p>
        </div>
        <div class="sn-card-actions">
          <button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Mastery &amp; Review &rarr;</button>
        </div>
      </article>
    `;
  }

  const ftSum = formativeSummary || {};
  if (!hasClass) {
    return `
      <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
        <div>
          <div class="kicker">Formative Assessments</div>
          <h3 class="sn-card-title">Class tests appear here</h3>
          <p class="sn-card-desc">Join a class to sit live diagnostic checks and view teacher-released feedback.</p>
        </div>
        <div class="sn-card-actions">
          <a class="btn btn-outline btn-sm" href="./elements-and-compounds/">Explore Unit Hub</a>
        </div>
      </article>
    `;
  }

  let ftKicker = 'Formative Assessments';
  let ftTitle = 'No class tests open';
  let ftDesc = 'Live, waiting, or released diagnostic tests from your teacher will appear here.';
  let ftBtnClass = 'btn btn-outline btn-sm';
  let ftBtnLabel = 'Formative Tests &rarr;';

  if (ftSum.hasLiveOrWaiting) {
    ftKicker = '● Live Assessment Open';
    ftTitle = ftSum.selectedTitle || 'Formative Test In Progress';
    ftDesc = 'Your teacher has opened a waiting room or live test session for your class.';
    ftBtnClass = 'btn btn-primary btn-sm';
    ftBtnLabel = 'Open Live Test &rarr;';
  } else if (ftSum.selectedPhase === 'released' && ftSum.selectedTitle) {
    ftKicker = 'Released Results';
    ftTitle = ftSum.selectedTitle;
    ftDesc = `Marks and feedback released · ${ftSum.totalTests || 1} test${ftSum.totalTests === 1 ? '' : 's'} in class.`;
    ftBtnLabel = 'View Results &rarr;';
  } else if (ftSum.totalTests > 0) {
    ftKicker = 'Formative Assessments';
    ftTitle = `${ftSum.totalTests} Class ${ftSum.totalTests === 1 ? 'Test' : 'Tests'}`;
    ftDesc = ftSum.selectedTitle ? `Latest: ${ftSum.selectedTitle}` : 'Review upcoming or completed class formative tests.';
    ftBtnLabel = 'Open Tests &rarr;';
  }

  return `
    <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
      <div>
        <div class="kicker">${escapeHtml(ftKicker)}</div>
        <h3 class="sn-card-title">${escapeHtml(ftTitle)}</h3>
        <p class="sn-card-desc">${escapeHtml(ftDesc)}</p>
      </div>
      <div class="sn-card-actions">
        <button type="button" class="${ftBtnClass}" data-goto-student-tab="tests">${ftBtnLabel}</button>
        ${
          ftSum.totalTests > 0 && ftSum.hasLiveOrWaiting
            ? `<button type="button" class="text-action text-action-muted" data-goto-student-tab="tests">All Tests (${ftSum.totalTests})</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderDeskKpiStrip({ hasClass, snap, heatmap }) {
  if (!hasClass) {
    return `
      <div class="sn-kpi-strip tcd-desk-kpi-strip" id="student-overview-kpis" aria-label="Study snapshot">
        <div class="sn-kpi-cell">
          <div class="kicker">Due Today</div>
          <div class="sn-kpi-val tabular-nums">—</div>
          <div class="sn-kpi-sub tcd-kpi-sub">Join a class to start</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="kicker">Science Accuracy</div>
          <div class="sn-kpi-val tabular-nums">—</div>
          <div class="sn-kpi-sub tcd-kpi-sub">Tracked from your reviews</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="kicker">Sub-Skills Mastered</div>
          <div class="sn-kpi-val tabular-nums">0 <span class="sn-kpi-denom"><span class="tcd-kpi-slash">/</span> 0</span></div>
          <div class="sn-kpi-sub tcd-kpi-sub">Elements &amp; Compounds</div>
        </div>
      </div>
    `;
  }

  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div class="sn-kpi-strip tcd-desk-kpi-strip" id="student-overview-kpis" aria-label="Study snapshot">
        <div class="sn-kpi-cell">
          <div class="kicker">Due Today</div>
          <div class="sn-kpi-val tabular-nums">…</div>
          <div class="sn-kpi-sub tcd-kpi-sub">Checking review queue</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="kicker">Science Accuracy</div>
          <div class="sn-kpi-val tabular-nums">…</div>
          <div class="sn-kpi-sub tcd-kpi-sub">Loading history</div>
        </div>
        <div class="sn-kpi-cell">
          <div class="kicker">Sub-Skills Mastered</div>
          <div class="sn-kpi-val tabular-nums">…</div>
          <div class="sn-kpi-sub tcd-kpi-sub">Calculating progress</div>
        </div>
      </div>
    `;
  }

  const sci = snap.summary?.science || {};
  const accText = sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}%`;
  const dueVal = snap.bankEnabled ? snap.dueCount : '—';
  const totalSub = Number(snap.totalSubSkills || 0);
  const masteredSub = Number(snap.masteredSubSkills || 0);
  const pct = totalSub > 0 ? Math.round((masteredSub / totalSub) * 100) : 0;

  return `
    <div class="sn-kpi-strip tcd-desk-kpi-strip" id="student-overview-kpis" aria-label="Study snapshot">
      <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="practice">
        <div class="kicker">Due Today</div>
        <div class="sn-kpi-val tabular-nums ${snap.dueCount > 0 ? 'is-green' : ''}">${escapeHtml(String(dueVal))}</div>
        <div class="sn-kpi-sub tcd-kpi-sub">
          ${snap.error ? 'Could not load queue' : snap.bankEnabled ? `${snap.needsRevisionCount || 0} missed · ${snap.newCount || 0} new ready` : 'Practice paused by teacher'}
        </div>
      </button>

      <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="mastery">
        <div class="kicker">Science Accuracy</div>
        <div class="sn-kpi-val tabular-nums">${escapeHtml(accText)}</div>
        <div class="sn-kpi-sub tcd-kpi-sub">${sci.totalAnswered || 0} checks · ${heatmap.streakDays || 0}d streak</div>
      </button>

      <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="mastery">
        <div class="kicker">Sub-Skills Mastered</div>
        <div class="sn-kpi-val tabular-nums">${masteredSub} <span class="sn-kpi-denom"><span class="tcd-kpi-slash">/</span> ${totalSub}</span></div>
        <div class="sn-progress-track" aria-hidden="true">
          <div class="sn-progress-fill" style="width: ${pct}%;"></div>
        </div>
        <div class="sn-kpi-sub tcd-kpi-sub">${pct}% of unit criteria</div>
      </button>
    </div>
  `;
}

function renderDeskFocusList({ hasClass, snap }) {
  if (!hasClass) {
    return `
      <div class="tcd-watchlist-head">
        <div class="kicker">Priority Study Focus</div>
        <a class="text-action text-action-muted" href="./course.html">Browse Course &rarr;</a>
      </div>
      <p class="pilot-muted tcd-watchlist-empty">Accept a class invitation to see your next recommended criterion and missed-item repairs.</p>
    `;
  }

  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div class="tcd-watchlist-head">
        <div class="kicker">Priority Study Focus</div>
      </div>
      <p class="pilot-muted tcd-watchlist-empty">Loading your recommended criteria and revision items…</p>
    `;
  }

  if (snap.error) {
    return `
      <div class="tcd-watchlist-head">
        <div class="kicker">Priority Study Focus</div>
      </div>
      <p class="pilot-muted tcd-watchlist-empty">${escapeHtml(snap.error)}</p>
    `;
  }

  if (!snap.bankEnabled) {
    return `
      <div class="tcd-watchlist-head">
        <div class="kicker">Priority Study Focus</div>
      </div>
      <p class="pilot-muted tcd-watchlist-empty">Spaced practice is currently paused by your teacher for this class.</p>
    `;
  }

  const nextSc = snap.nextRecommendedSc || null;
  const missedEntries = Array.isArray(snap.needsRevisionEntries) ? snap.needsRevisionEntries : [];
  const focusTips = Array.isArray(snap.summary?.science?.topMisconceptions)
    ? snap.summary.science.topMisconceptions.slice(0, 2)
    : [];

  const rowsHtml = [];

  if (nextSc) {
    const nextScCode = nextSc.scId ? String(nextSc.scId).toUpperCase() : 'SC';
    const nextScTitle = `Lesson ${nextSc.lessonNumber} · ${nextScCode} — ${nextSc.label || ''}`;
    rowsHtml.push(`
      <div class="list-row tcd-watchlist-row">
        <div class="tcd-watchlist-main">
          <div class="kicker tcd-focus-kicker">Next Recommended Criterion</div>
          <div class="list-row-title tcd-watchlist-name">${escapeHtml(nextScTitle)}</div>
          <div class="list-row-meta tcd-watchlist-meta">
            ${nextSc.masteredSubSkills}/${nextSc.totalSubSkills} sub-skills mastered${nextSc.dueSubSkills > 0 ? ` · ${nextSc.dueSubSkills} due now` : ''}
          </div>
        </div>
        <div class="tcd-watchlist-action">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-overview-practice-sc="${escapeHtml(nextSc.lessonId)}::${escapeHtml(nextSc.scId)}"
            data-overview-practice-label="${escapeHtml(nextScTitle)}"
          >Practise &rarr;</button>
        </div>
      </div>
    `);
  }

  for (const entry of missedEntries) {
    const snippet =
      String(entry.lastPrompt || entry.skill?.label || entry.item?.itemId || 'Review item').slice(0, 110);
    const lessonTag = entry.lessonNumber ? `Lesson ${entry.lessonNumber}` : entry.lessonId || '';
    const scTag = entry.scLabel || (entry.scId ? String(entry.scId).toUpperCase() : '');
    const itemId = entry.item?.itemId || '';
    rowsHtml.push(`
      <div class="list-row tcd-watchlist-row">
        <div class="tcd-watchlist-main">
          <div class="kicker tcd-focus-kicker tcd-focus-kicker-maroon">Needs Revision${lessonTag ? ` · ${escapeHtml(lessonTag)}` : ''}</div>
          <div class="list-row-title tcd-watchlist-name">${escapeHtml(snippet)}</div>
          <div class="list-row-meta tcd-watchlist-meta">
            ${escapeHtml(scTag ? `${scTag} · ` : '')}Missed or lapsed check · Practice-only repair
          </div>
        </div>
        <div class="tcd-watchlist-action">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-overview-revise-item="${escapeHtml(itemId)}"
          >Revise &rarr;</button>
        </div>
      </div>
    `);
  }

  for (const tip of focusTips) {
    const tipTitle = tip.title || 'Concept Focus';
    const lessonId = tip.lessonId || '';
    rowsHtml.push(`
      <div class="list-row tcd-watchlist-row">
        <div class="tcd-watchlist-main">
          <div class="kicker tcd-focus-kicker">Misconception Watch · ${tip.count || 1}&times;</div>
          <div class="list-row-title tcd-watchlist-name">${escapeHtml(tipTitle)}</div>
          ${tip.tip ? `<div class="list-row-meta tcd-watchlist-meta">${escapeHtml(tip.tip)}</div>` : ''}
        </div>
        <div class="tcd-watchlist-action">
          ${
            lessonId
              ? `<button type="button" class="btn btn-outline btn-sm" data-student-practise-lesson="${escapeHtml(lessonId)}" data-student-practise-label="${escapeHtml(tipTitle)}">Review &rarr;</button>`
              : `<button type="button" class="btn btn-outline btn-sm" data-goto-student-tab="mastery">Mastery &rarr;</button>`
          }
        </div>
      </div>
    `);
  }

  return `
    <div class="tcd-watchlist-head">
      <div class="kicker">Priority Study Focus</div>
      ${
        snap.needsRevisionCount > 0
          ? `<button type="button" class="text-action text-action-muted" data-focus-start-revision>Revise All Missed (${snap.needsRevisionCount}) &rarr;</button>`
          : `<button type="button" class="text-action text-action-muted" data-goto-student-tab="mastery">SC Checklist &rarr;</button>`
      }
    </div>
    ${
      rowsHtml.length === 0
        ? '<p class="pilot-muted tcd-watchlist-empty">All enabled Success Criteria are caught up and no missed items need repair right now.</p>'
        : `<div class="list-table tcd-watchlist-table">${rowsHtml.join('')}</div>`
    }
  `;
}

function renderDeskStudyLedger({ mode, activeClass, assignments, snap, heatmap, sandboxMeta }) {
  const sci = snap?.summary?.science || {};
  const game = snap?.summary?.game || {};
  const plainPct = sci.plainAccuracyPct === null || sci.plainAccuracyPct === undefined ? '—' : `${sci.plainAccuracyPct}%`;
  const gamePct = sci.gameScienceAccuracyPct === null || sci.gameScienceAccuracyPct === undefined ? '—' : `${sci.gameScienceAccuracyPct}%`;
  const streakDays = Number(heatmap?.streakDays || 0);
  const activeDays = Number(heatmap?.activeDaysInWindow || 0);
  const gamesPlayed = Number(game.gamesPlayed || 0);
  const bestScore = Number(game.bestScore || 0);

  if (mode === 'sandbox') {
    const scopeLabel = sandboxMeta?.scopeLabel || 'All Unit Sub-Skills (L1–L8)';
    const poolLabel = sandboxMeta?.poolLabel || 'Approved only';
    const dayLabel = sandboxMeta?.dayLabel || 'Day +0';
    return `
      <div class="kv-list tcd-ledger-list">
        <div class="kv-row">
          <span class="kv-key">Preview Scope</span>
          <span class="kv-val tcd-ledger-val"><span>${escapeHtml(scopeLabel)}</span></span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Question Pool</span>
          <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${escapeHtml(poolLabel)}</span></span>
        </div>
        <div class="kv-row">
          <span class="kv-key">21-Day Streak</span>
          <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${streakDays}d · ${activeDays}/21 active</span></span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Plain vs. Arcade %</span>
          <span class="kv-val tcd-ledger-val">
            <span class="mono tabular-nums">${escapeHtml(plainPct)} / ${escapeHtml(gamePct)}</span>
            <button type="button" class="text-action" data-focus-open-arcade>Arcade</button>
          </span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Arcade Activity</span>
          <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${gamesPlayed} ${gamesPlayed === 1 ? 'run' : 'runs'} · Best ${bestScore} pts</span></span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Simulated Clock</span>
          <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${escapeHtml(dayLabel)}</span></span>
        </div>
      </div>
    `;
  }

  return `
    <div class="kv-list tcd-ledger-list">
      <div class="kv-row">
        <span class="kv-key">Enrolled Class</span>
        <span class="kv-val tcd-ledger-val"><span>${escapeHtml(activeClass?.name || 'Not enrolled')}</span></span>
      </div>
      <div class="kv-row">
        <span class="kv-key">Assigned Lessons</span>
        <span class="kv-val tcd-ledger-val">
          <span class="mono tabular-nums">${assignments.length}</span>
          <button type="button" class="text-action" data-focus-open-lessons>Lessons</button>
        </span>
      </div>
      <div class="kv-row">
        <span class="kv-key">21-Day Streak</span>
        <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${streakDays}d · ${activeDays}/21 active</span></span>
      </div>
      <div class="kv-row">
        <span class="kv-key">Plain vs. Arcade %</span>
        <span class="kv-val tcd-ledger-val">
          <span class="mono tabular-nums">${escapeHtml(plainPct)} / ${escapeHtml(gamePct)}</span>
          <button type="button" class="text-action" data-focus-open-arcade>Arcade</button>
        </span>
      </div>
      <div class="kv-row">
        <span class="kv-key">Arcade Activity</span>
        <span class="kv-val tcd-ledger-val"><span class="mono tabular-nums">${gamesPlayed} ${gamesPlayed === 1 ? 'run' : 'runs'} · Best ${bestScore} pts</span></span>
      </div>
      <div class="kv-row">
        <span class="kv-key">Practice Bank</span>
        <span class="kv-val tcd-ledger-val"><span>${!snap ? 'Checking…' : snap.error ? 'Unavailable' : snap.bankEnabled === false ? 'Paused by teacher' : 'Active'}</span></span>
      </div>
      <div class="kv-row">
        <span class="kv-key">Course Roadmap</span>
        <span class="kv-val tcd-ledger-val">
          <span>Terms 1–4</span>
          <button type="button" class="text-action" data-goto-student-tab="timeline">Yearly Timeline &rarr;</button>
        </span>
      </div>
    </div>
  `;
}

function renderDeskHabitBar({ mode, hasClass, snap, heatmap }) {
  if (mode !== 'sandbox' && !hasClass) return '';
  const safeMap = heatmap || {};
  const todayCount = Number(safeMap.todayCount || 0);
  const dailyGoal = Math.max(1, Number(safeMap.dailyGoal || 8));
  const dailyGoalPct = Math.min(100, Math.max(0, Math.round(Number(safeMap.dailyGoalPct ?? (todayCount / dailyGoal) * 100))));
  const dailyGoalMet = Boolean(safeMap.dailyGoalMet ?? todayCount >= dailyGoal);
  const remaining = Math.max(0, dailyGoal - todayCount);
  const activeWeek = Number(safeMap.activeDaysThisWeek || 0);
  const weeklyTarget = Math.max(1, Number(safeMap.weeklyTarget || 4));
  const weeklyMet = Boolean(safeMap.weeklyGoalMet ?? activeWeek >= weeklyTarget);
  const shields = Math.max(0, Math.min(2, Number(safeMap.streakShields || 0)));
  const shieldProtected = Boolean(safeMap.shieldProtected);
  const prog = snap?.summary?.progression || snap?.progress?.progression || {};
  const labCredits = Number(prog.labCredits || 0);
  const rank = getStudentRank(prog.lifetimeCredits || 0);

  return `
    <section class="sp-desk-habit-bar" data-desk-habit-bar aria-label="Daily study goal and Lab Credits">
      <div class="sp-desk-habit-main">
        <div class="sp-goal-ring-wrap">
          <progress
            class="sp-goal-ring ${dailyGoalMet ? 'is-met' : ''}"
            value="${dailyGoalPct}"
            max="100"
            style="--value: ${dailyGoalPct};"
            aria-label="Daily study goal"
            aria-valuetext="${todayCount} of ${dailyGoal} today"
          ></progress>
          <span class="sp-goal-ring-content tabular-nums" aria-hidden="true">${todayCount}/${dailyGoal}</span>
        </div>
        <div class="sp-desk-habit-copy">
          <div class="kicker">Daily Study Goal · 4-Min Finish Line</div>
          <div class="sp-desk-habit-title tabular-nums">${
            dailyGoalMet
              ? 'Goal complete (+40 Lab Credits earned today!)'
              : `${todayCount} / ${dailyGoal} today · ${remaining} left for +40 Lab Credits`
          }</div>
        </div>
      </div>

      <div class="sp-desk-habit-metrics tabular-nums">
        <div class="sp-desk-metric">
          <span class="kicker">Weekly Consistency</span>
          <strong class="${weeklyMet ? 'is-green' : ''}">${activeWeek} / ${weeklyTarget} days</strong>
        </div>
        <div class="sp-desk-metric" data-desk-shields>
          <span class="kicker">Lab Shields</span>
          <strong>&#128737; ${shields} / 2${shieldProtected ? ' (Active)' : ''}</strong>
        </div>
        <div class="sp-desk-metric" data-desk-credits>
          <span class="kicker">Lv.${rank.level} ${escapeHtml(rank.title)}</span>
          <strong>&#10022; ${labCredits} Credits</strong>
        </div>
        ${
          snap?.bankEnabled
            ? `<button type="button" class="btn btn-outline btn-sm" data-focus-open-locker>Lab Locker &rarr;</button>`
            : ''
        }
      </div>
    </section>
  `;
}

function renderDeskClassReactor({ mode, hasClass, classReactor }) {
  const isSandboxPreview = mode === 'sandbox' || Boolean(classReactor?.isPreview);
  if ((!isSandboxPreview && !hasClass) || !classReactor?.enabled) return '';
  const target = Math.max(20, Number(classReactor.targetReviews || 250));
  const total = Math.max(0, Number(classReactor.totalReviews || 0));
  const pct = Math.min(100, Math.max(0, Number(classReactor.pct || 0)));
  const myContrib = Math.max(0, Number(classReactor.myContribution || 0));
  const reward = String(classReactor.rewardLabel || '').trim();
  const unlocked = Boolean(classReactor.goalMet);

  return `
    <section class="sp-class-reactor ${unlocked ? 'is-unlocked' : ''}${isSandboxPreview ? ' is-preview' : ''}" data-class-reactor${isSandboxPreview ? ' data-class-reactor-preview="sandbox"' : ''} aria-label="Weekly Class Reactor Co-op Goal">
      <div class="sp-reactor-head">
        <div class="sp-reactor-title-group">
          <div class="kicker">Class Reactor &middot; ${escapeHtml(classReactor.weekKey || '')}${isSandboxPreview ? ' &middot; <span class="sp-reactor-preview-badge">Sandbox Preview &middot; Local Only</span>' : ''}</div>
          <h3 class="sp-reactor-title">${unlocked ? 'Class Goal Unlocked!' : 'Weekly Class Co-op Battery'}</h3>
        </div>
        <div class="sp-reactor-readout tabular-nums">
          <strong>${total} / ${target}</strong>
          <span>reviews (${pct}%)</span>
        </div>
      </div>
      <progress
        class="sp-reactor-progress"
        value="${Math.min(total, target)}"
        max="${target}"
        aria-label="Class Reactor progress"
        aria-valuetext="${total} of ${target} class reviews"
      ></progress>
      <div class="sp-reactor-meta">
        <span class="tabular-nums">Your weekly contribution: <strong>${myContrib}</strong></span>
        ${reward ? `<span class="sp-reactor-reward">${unlocked ? 'Unlocked' : 'Target'}: ${escapeHtml(reward)}</span>` : ''}
      </div>
    </section>
  `;
}

function renderDeskSynthesisShortcut({ mode, hasClass, snap }) {
  const isSandbox = mode === 'sandbox';
  if (!isSandbox && !hasClass) return '';
  if (!snap?.bankEnabled) return '';
  const scLessons = Array.isArray(snap?.scLessons) ? snap.scLessons : [];
  let totalCriteria = 0;
  let masteredCriteria = 0;
  for (const lesson of scLessons) {
    for (const sc of lesson.criteria || []) {
      totalCriteria += 1;
      if (sc.totalSubSkills > 0 && sc.masteredSubSkills >= sc.totalSubSkills) {
        masteredCriteria += 1;
      }
    }
  }
  if (totalCriteria === 0) return '';
  const pct = Math.round((masteredCriteria / totalCriteria) * 100);

  return `
    <section class="sp-synthesis-shortcut" data-desk-synthesis-shortcut aria-label="Element Synthesis Grid shortcut">
      <div class="sp-synthesis-shortcut-copy">
        <div class="kicker">Unit Collector &middot; Element Synthesis Grid</div>
        <strong class="sp-synthesis-shortcut-title">Synthesise All ${totalCriteria} Unit Criteria</strong>
        <p class="sp-synthesis-shortcut-sub">Click any tile on your unit collector table to jump straight to that Success Criterion.</p>
      </div>
      <div class="sp-synthesis-shortcut-meter">
        <div class="sp-synthesis-shortcut-stats tabular-nums">
          <strong>${masteredCriteria} / ${totalCriteria}</strong>
          <span>mastered (${pct}%)</span>
        </div>
        <progress
          class="sp-synthesis-progress"
          value="${masteredCriteria}"
          max="${totalCriteria}"
          aria-label="Element Synthesis mastery progress"
        ></progress>
      </div>
      <button type="button" class="btn btn-outline btn-sm" data-focus-open-synthesis>Open Synthesis Grid &rarr;</button>
    </section>
  `;
}

export function renderStudentDeskInner({
  mode = 'enrolled',
  hasClass = false,
  activeClass = null,
  assignments = [],
  practiceSnapshot = null,
  formativeSummary = null,
  classReactor = null,
  sandboxMeta = null,
} = {}) {
  const snap = practiceSnapshot;
  const nowMs = snap?.nowMs || Date.now();
  const heatmap = computePracticeActivityHeatmap({
    progressDoc: snap?.progress || null,
    nowMs,
    days: 21,
  });

  return `
    ${renderDeskHabitBar({ mode, hasClass, snap, heatmap })}
    ${renderDeskClassReactor({ mode, hasClass, classReactor })}
    ${renderDeskSynthesisShortcut({ mode, hasClass, snap })}

    <div class="tcd-command-strip" aria-label="Study priority actions">
      ${renderDeskLessonCard({ mode, assignments })}
      ${renderDeskPracticeCard({ hasClass, snap })}
      ${renderDeskThirdCard({ mode, hasClass, snap, formativeSummary })}
    </div>

    <div class="tcd-split-grid">
      <section class="tcd-panel-box" aria-label="My retrieval snapshot and study focus">
        <div class="stage-section-header tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <div class="kicker">Your Progress · Personal Snapshot</div>
            <h2 class="section-title">My Retrieval Snapshot</h2>
          </div>
          <button type="button" class="text-action tcd-panel-action" data-goto-student-tab="mastery">Mastery &amp; Review &rarr;</button>
        </div>

        ${renderDeskKpiStrip({ hasClass, snap, heatmap })}
        ${renderDeskFocusList({ hasClass, snap })}
      </section>

      <section class="tcd-panel-box" aria-label="My study ledger">
        <div class="stage-section-header tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <div class="kicker">Study Habits &amp; Totals</div>
            <h2 class="section-title">My Study Ledger</h2>
          </div>
        </div>

        ${renderDeskStudyLedger({ mode, activeClass, assignments, snap, heatmap, sandboxMeta })}
      </section>
    </div>
  `;
}

export function renderStudentDeskFromUi(ui) {
  return renderStudentDeskInner({
    mode: 'enrolled',
    hasClass: ui.studentClasses.length > 0,
    activeClass: getActiveStudentClass(ui),
    assignments: getVisibleStudentAssignments(ui),
    practiceSnapshot: ui.practiceSnapshot,
    formativeSummary: ui.formativeSummary,
    classReactor: ui.classReactor || null,
  });
}

export function renderStudentLessonsListInner(ui) {
  const assignments = getVisibleStudentAssignments(ui);
  if (assignments.length === 0) {
    return '<p class="meta-line" style="padding: 16px 0;">No assignments are currently available for this class. Future-scheduled or withdrawn work will appear only when released by your teacher.</p>';
  }

  const scLessons = ui.practiceSnapshot?.scLessons || [];
  const bankEnabled = Boolean(ui.practiceSnapshot?.bankEnabled);
  const queryText = String(ui.studentLessonSearch || '').trim().toLowerCase();
  const filterMode = ui.studentLessonFilter || 'all';

  const enriched = assignments.map((a, idx) => {
    const matched = matchAssignmentToScLesson(a, scLessons);
    const hasDue = Boolean(matched && matched.dueSubSkills > 0);
    const isMastered = Boolean(
      matched && matched.totalSubSkills > 0 && matched.masteredSubSkills >= matched.totalSubSkills
    );
    return { a, idx, matched, hasDue, isMastered };
  });

  const filtered = enriched.filter(({ a, hasDue, isMastered }) => {
    if (filterMode === 'due' && !hasDue) return false;
    if (filterMode === 'mastered' && !isMastered) return false;
    if (queryText) {
      const hay = `${a.classTitle || ''} ${a.canonicalTitle || ''} ${a.className || ''}`.toLowerCase();
      if (!hay.includes(queryText)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return `<p class="meta-line" style="padding: 16px 0;">No class lessons match the current filter.</p>`;
  }

  return `
    <div class="list-table">
      ${filtered
        .map(({ a, idx, matched }) => {
          const isPrivate = a.resourceVisibility === 'private';
          const query = new URLSearchParams({ classId: a.classId, assignmentId: a.assignmentId });
          const href = './class-lesson.html?' + query;
          const worksheet = !isPrivate && publicLessonHref(a.unitId, a.resourceId, 'worksheetHref');
          const scheduleNote = a.releaseAt
            ? `Released ${escapeHtml(formatMelbourneDateTime(a.releaseAt))}`
            : 'Available now';
          const renamedNote =
            a.classTitle !== a.canonicalTitle ? ` · ${escapeHtml(a.canonicalTitle)}` : '';
          const scSummary = matched
            ? ` · ${matched.masteredSubSkills}/${matched.totalSubSkills} sub-skills${matched.dueSubSkills > 0 ? ` · ${matched.dueSubSkills} due` : ''}`
            : '';

          return `
            <div class="list-row sn-lesson-row" data-student-assignment="${escapeHtml(a.assignmentId)}">
              <div class="list-row-index tabular-nums">${String(idx + 1).padStart(2, '0')}</div>
              <div>
                <div class="list-row-title">${escapeHtml(a.classTitle)}</div>
                <div class="list-row-meta">
                  ${escapeHtml(a.className)} <span class="meta-sep">·</span> ${isPrivate ? 'Private class lesson' : 'Course lesson'} <span class="meta-sep">·</span> ${scheduleNote}${renamedNote}${escapeHtml(scSummary)}
                </div>
              </div>
              <div class="pilot-btn-row sn-lesson-actions">
                <a class="btn btn-outline btn-sm" href="${escapeHtml(href)}">Slideshow &rarr;</a>
                ${worksheet ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(href + '&resource=worksheet')}">Worksheet</a>` : ''}
                ${
                  matched && bankEnabled
                    ? `<button type="button" class="btn btn-green btn-sm" data-student-practise-lesson="${escapeHtml(matched.lessonId)}" data-student-practise-label="${escapeHtml(a.classTitle)}">Practise</button>`
                    : ''
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderStudentWorkspace({ ui, ctx }) {
  const isTeacher = Boolean(ctx?.isTeacher);
  const sandboxHtml = isTeacher
    ? '<section class="stage-section sp-sandbox-card" id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>'
    : '';

  if (isTeacher && ui.studentClasses.length === 0 && ui.studentAssignments.length === 0) {
    const statusHtml = renderStatusBanner(ui.status);
    const pendingHtml = renderPendingInvitesSection(ctx);
    return `
      ${statusHtml ? `<div class="sn-stage-inner" style="padding-bottom:0;">${statusHtml}</div>` : ''}
      ${pendingHtml ? `<div class="sn-stage-inner" style="padding-bottom:0;">${pendingHtml}</div>` : ''}
      <section id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>
    `;
  }

  const rawName = String(ctx?.user?.displayName || ctx?.emailLower?.split('@')[0] || 'Student').trim();
  const firstName = rawName.split(/\s+/)[0] || rawName;
  const activeClass = getActiveStudentClass(ui);
  const visibleAssignments = getVisibleStudentAssignments(ui);
  const dateLabel = formatEditorialDate(ui.practiceSnapshot?.nowMs || Date.now());

  return `
    <div class="sn-workspace-shell">
      <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>
      ${renderStudentLeftRail({ ui, ctx })}

      <main class="sn-main-stage">
        <div class="sn-stage-inner">
          ${renderStatusBanner(ui.status)}
          ${renderPendingInvitesSection(ctx)}
          ${sandboxHtml}

          <div class="pilot-student-stage">
            <section class="stage-section" id="student-formative-mount" data-student-panel="formative" aria-labelledby="student-formative-heading"></section>

            <section class="sn-overview-panel" id="student-overview-panel" data-student-panel="overview" aria-label="Today's Desk">
              <header class="sn-page-head tcd-cohort-head">
                <div class="sn-page-head-copy">
                  <div class="kicker">${activeClass ? `${escapeHtml(activeClass.name)} · ` : ''}Elements &amp; Compounds</div>
                  <h1 class="sn-page-title">${escapeHtml(getGreetingPrefix())}, ${escapeHtml(firstName)}.</h1>
                  <p class="sn-page-sub">
                    ${activeClass?.teacherName ? `Teacher: ${escapeHtml(activeClass.teacherName)} · ` : ''}${escapeHtml(dateLabel)}
                  </p>
                </div>
                ${
                  ui.studentClasses.length > 0
                    ? `<div class="pilot-btn-row">
                         <button type="button" class="btn btn-outline btn-sm" data-focus-open-lessons>Class Lessons</button>
                         <button type="button" class="btn btn-green btn-sm" data-overview-start-practice>Start Daily Practice &rarr;</button>
                       </div>`
                    : `<a class="btn btn-primary btn-sm" href="./course.html">Browse Catalogue &rarr;</a>`
                }
              </header>

              <div id="student-desk-slot">
                ${renderStudentDeskFromUi(ui)}
              </div>
            </section>

            <section class="sn-lessons-panel" id="student-work-section" data-student-panel="lessons" aria-labelledby="student-work-heading" hidden>
              <header class="sn-page-head">
                <div class="sn-page-head-copy">
                  <div class="kicker">Unit 01 · Elements &amp; Compounds</div>
                  <h1 class="sn-page-title" id="student-work-heading">Class Lessons</h1>
                  <p class="sn-page-sub">
                    ${visibleAssignments.length} assigned${activeClass?.name ? ` for ${escapeHtml(activeClass.name)}` : ''}${activeClass?.teacherName ? ` · Released by ${escapeHtml(activeClass.teacherName)}` : ''}
                  </p>
                </div>
                <a class="btn btn-outline btn-sm" href="./elements-and-compounds/">Open Unit Hub &rarr;</a>
              </header>

              <div class="sn-filter-bar">
                <div class="sn-filter-group" role="group" aria-label="Filter class lessons">
                  <button type="button" class="sn-filter-btn ${ui.studentLessonFilter === 'all' ? 'is-active' : ''}" data-lesson-filter="all" aria-pressed="${ui.studentLessonFilter === 'all'}">All</button>
                  <button type="button" class="sn-filter-btn ${ui.studentLessonFilter === 'due' ? 'is-active' : ''}" data-lesson-filter="due" aria-pressed="${ui.studentLessonFilter === 'due'}">Has Due Items</button>
                  <button type="button" class="sn-filter-btn ${ui.studentLessonFilter === 'mastered' ? 'is-active' : ''}" data-lesson-filter="mastered" aria-pressed="${ui.studentLessonFilter === 'mastered'}">Fully Mastered</button>
                </div>
                <input
                  type="search"
                  id="student-lesson-search"
                  class="sn-search-input"
                  value="${escapeHtml(ui.studentLessonSearch)}"
                  placeholder="Filter lessons by title…"
                  aria-label="Filter class lessons"
                />
              </div>

              <div id="student-lessons-list">
                ${renderStudentLessonsListInner(ui)}
              </div>
            </section>

            <section class="stage-section sn-practice-panel" id="student-practice-mount" data-student-panel="practice" aria-labelledby="student-practice-heading" hidden></section>

            <section class="stage-section" id="student-live-games-mount" data-student-panel="live-games" aria-label="Live Classroom Games" hidden></section>

            <section class="stage-section" id="student-timeline-mount" data-student-panel="timeline" aria-label="Yearly Timeline" hidden></section>
          </div>
        </div>
      </main>
    </div>
  `;
}
