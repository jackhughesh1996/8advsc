import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatMelbourneDateTime, toMelbourneInputValue, toDateValue } from './pilot-time.js';
import { publicLessonHref } from './pilot-service.js';
import { renderSidebarCurriculumSection } from './portal-shell.js';
import {
  renderStatusBanner,
  renderPendingInvitesSection,
  renderTeacherNavIcon,
} from './my-classes-auth-views.js';

export function makeCatalogKey(res) {
  return `${res.visibility}:${res.unitId}:${res.resourceId}`;
}

export function getTeacherAssignmentState(a) {
  if (a.status === 'withdrawn') return 'withdrawn';
  const releaseDate = toDateValue(a.releaseAt);
  if (releaseDate && releaseDate.getTime() > Date.now()) return 'scheduled';
  return 'active';
}

export function renderTeacherLeftRail({ ui, ctx }) {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');
  const activeAssignments = ui.classAssignments.filter((a) => getTeacherAssignmentState(a) === 'active');

  const ftSum = ui.teacherFormativeSummary || {};
  const spSum = ui.teacherPracticeSummary || {};
  const testsBadge = ftSum.hasLiveOrWaiting
    ? '● LIVE'
    : ftSum.totalTests > 0
      ? String(ftSum.totalTests)
      : '0';
  const accBadge =
    spSum.classSciPct === null || spSum.classSciPct === undefined ? '—' : `${spSum.classSciPct}%`;
  const miscBadge = Number(spSum.misconceptionCount || 0);
  const skillsBadge =
    spSum.totalSkillCount > 0 ? `${spSum.enabledSkillCount}/${spSum.totalSkillCount}` : '—';
  const rosterBadge = `${activeMembers.length}${pendingClassInvites.length > 0 ? ` · ${pendingClassInvites.length}` : ''}`;

  const displayName = ctx?.user?.displayName || ctx?.emailLower || 'Teacher';

  return `
    <aside class="sn-left-rail tcd-left-rail" id="teacherLeftRail" data-portal-sidebar aria-label="Classroom command navigation">
      <div class="sn-rail-mobile-head">
        <div>
          <div class="kicker">Classroom Command Desk</div>
          <div class="sn-rail-mobile-name">${escapeHtml(displayName)}</div>
        </div>
        <button type="button" class="sn-rail-close-btn" data-portal-drawer-close aria-label="Close workspace menu">✕</button>
      </div>

      <div class="sn-class-switcher">
        <button
          type="button"
          class="sn-class-switcher-btn ${ui.teacherClassMenuOpen ? 'is-open' : ''}"
          data-teacher-class-toggle
          aria-expanded="${ui.teacherClassMenuOpen ? 'true' : 'false'}"
          aria-controls="teacherClassSwitcherDrawer"
        >
          <span class="sn-class-switcher-kicker">
            <span>${ui.teacherClasses.length > 0 ? `Teaching Cohort · ${ui.teacherClasses.length} ${ui.teacherClasses.length === 1 ? 'class' : 'classes'}` : 'No classes created'}</span>
            <span class="sn-class-chevron" aria-hidden="true">${ui.teacherClassMenuOpen ? '▴' : '▾'}</span>
          </span>
          <span class="sn-class-switcher-name">${escapeHtml(activeClass?.name || 'Create first class')}</span>
          <span class="sn-class-switcher-sub">
            ${activeClass ? `${activeMembers.length} active · ${pendingClassInvites.length} pending · Elements & Compounds` : 'Elements & Compounds · Year 8 Science'}
          </span>
        </button>

        <div class="sn-class-drawer" id="teacherClassSwitcherDrawer" data-teacher-class-drawer ${ui.teacherClassMenuOpen ? '' : 'hidden'}>
          ${
            ui.teacherClasses.length > 0
              ? `<div class="sn-class-drawer-list">
                  ${ui.teacherClasses
                    .map((c) => {
                      const isCurrent = c.id === ui.selectedClassId;
                      return `
                        <button
                          type="button"
                          class="sn-class-option ${isCurrent ? 'is-active' : ''}"
                          data-select-class="${escapeHtml(c.id)}"
                          aria-pressed="${isCurrent ? 'true' : 'false'}"
                        >
                          <div class="sn-class-option-top">
                            <strong>${escapeHtml(c.name)}</strong>
                            ${isCurrent ? '<span class="sn-class-active-tag">● Active</span>' : '<span class="sn-class-switch-hint">Switch</span>'}
                          </div>
                          <div class="sn-class-option-meta">
                            ${escapeHtml(c.description || `Owner: ${c.teacherEmail || ctx.emailLower}`)}
                          </div>
                        </button>
                      `;
                    })
                    .join('')}
                </div>`
              : '<p class="sn-class-drawer-empty">No teaching classes yet.</p>'
          }

          ${
            ui.teacherClasses.length > 0
              ? `<div class="tcd-drawer-create-wrap">
                  <button type="button" class="text-action" data-teacher-toggle-create-class aria-expanded="${ui.teacherCreateFormOpen ? 'true' : 'false'}">
                    ${ui.teacherCreateFormOpen ? 'Hide new class form' : '+ Create new class'}
                  </button>
                  <form class="pilot-form tcd-drawer-create-form" id="create-class-form" ${ui.teacherCreateFormOpen ? '' : 'hidden'}>
                    <div class="field-group">
                      <div class="field-label-row"><label class="field-label" for="new-class-name">Class name</label></div>
                      <input class="input-field" id="new-class-name" name="name" type="text" required maxlength="100" placeholder="e.g. 8A Advanced Science" />
                    </div>
                    <div class="field-group">
                      <div class="field-label-row"><label class="field-label" for="new-class-desc">Description (optional)</label></div>
                      <input class="input-field" id="new-class-desc" name="description" type="text" maxlength="300" placeholder="Term 2 cohort" />
                    </div>
                    <button type="submit" class="btn btn-primary btn-sm" style="width: 100%;">Create class</button>
                  </form>
                </div>`
              : ''
          }
        </div>
      </div>

      <nav class="sn-rail-nav tcd-rail-nav" role="tablist" aria-label="Teacher teaching sections">
        <div class="tcd-rail-group-label">Teach</div>
        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'desk' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'desk' ? 'true' : 'false'}"
          data-teacher-tab="desk"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('desk')}<span>Today&rsquo;s Desk</span></span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'lessons' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'lessons' ? 'true' : 'false'}"
          data-teacher-tab="lessons"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('lessons')}<span>Assigned Lessons</span></span>
          <span class="sn-rail-meta tabular-nums" data-teacher-rail-lessons>${activeAssignments.length}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'tests' ? 'is-active' : ''} ${ftSum.hasLiveOrWaiting ? 'is-live-tab' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'tests' ? 'true' : 'false'}"
          data-teacher-tab="tests"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('tests')}<span>Formative Tests</span></span>
          <span class="sn-rail-meta tabular-nums ${ftSum.hasLiveOrWaiting ? 'is-ochre' : ''}" data-teacher-rail-tests>${escapeHtml(testsBadge)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'timeline' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'timeline' ? 'true' : 'false'}"
          data-teacher-tab="timeline"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('timeline')}<span>Yearly Timeline</span></span>
          <span class="sn-rail-meta tabular-nums">4 Terms</span>
        </button>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref: './course.html',
        unitHubHref: './elements-and-compounds/',
        divider: false,
        extraItemsHtml: `
          <button
            type="button"
            class="sn-rail-item ${ui.teacherTab === 'bank' ? 'is-active' : ''}"
            aria-pressed="${ui.teacherTab === 'bank' ? 'true' : 'false'}"
            data-teacher-tab="bank"
          >
            <span class="sn-rail-item-label">${renderTeacherNavIcon('bank')}<span>Question Bank &amp; Review</span></span>
          </button>
        `,
      })}

      <nav class="sn-rail-nav tcd-rail-nav" role="tablist" aria-label="Teacher diagnosis and management sections">
        <div class="tcd-rail-group-label">Diagnose</div>
        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'mastery' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'mastery' ? 'true' : 'false'}"
          data-teacher-tab="mastery"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('mastery')}<span>Spaced Practice &amp; Mastery</span></span>
          <span class="sn-rail-meta tabular-nums" data-teacher-rail-acc>${escapeHtml(accBadge)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'misconceptions' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'misconceptions' ? 'true' : 'false'}"
          data-teacher-tab="misconceptions"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('misconceptions')}<span>Class Misconceptions</span></span>
          <span class="sn-rail-meta tabular-nums ${miscBadge > 0 ? 'is-maroon' : ''}" data-teacher-rail-misc>${miscBadge}</span>
        </button>

        <div class="tcd-rail-group-label">Manage</div>
        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'roster' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'roster' ? 'true' : 'false'}"
          data-teacher-tab="roster"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('roster')}<span>Roster &amp; Invites</span></span>
          <span class="sn-rail-meta tabular-nums" data-teacher-rail-roster>${escapeHtml(rosterBadge)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.teacherTab === 'settings' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.teacherTab === 'settings' ? 'true' : 'false'}"
          data-teacher-tab="settings"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('settings')}<span>Bank &amp; Skills Settings</span></span>
          <span class="sn-rail-meta tabular-nums" data-teacher-rail-skills>${escapeHtml(skillsBadge)}</span>
        </button>
      </nav>

      <div class="sn-rail-mobile-util">
        <button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="student">Student View &rarr;</button>
        ${ctx.isAdmin ? '<button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="admin">Admin View &rarr;</button>' : ''}
        <div class="sn-rail-util-row">
          <button type="button" class="sn-rail-util-btn" data-mobile-refresh>Refresh classes</button>
          <button type="button" class="sn-rail-util-btn" data-mobile-signout>Sign out</button>
        </div>
      </div>
    </aside>
  `;
}

export function renderTeacherDeskInner(ui) {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  if (!activeClass) return '';
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');
  const activeAssignments = ui.classAssignments.filter((a) => getTeacherAssignmentState(a) === 'active');
  const scheduledAssignments = ui.classAssignments.filter((a) => getTeacherAssignmentState(a) === 'scheduled');
  const leadLesson = activeAssignments[0] || scheduledAssignments[0] || null;
  const leadLessonHref = leadLesson
    ? leadLesson.resourceVisibility === 'private'
      ? `./class-lesson.html?classId=${encodeURIComponent(leadLesson.classId)}&assignmentId=${encodeURIComponent(leadLesson.assignmentId)}`
      : publicLessonHref(leadLesson.unitId, leadLesson.resourceId)
    : './elements-and-compounds/';

  const ftSum = ui.teacherFormativeSummary || {};
  const spSum = ui.teacherPracticeSummary || {};
  const topMisc = spSum.topMisconception || null;
  const watchlist = Array.isArray(spSum.watchlistStudents) ? spSum.watchlistStudents : [];

  let ftKicker = 'Formative Assessment';
  let ftTitle = 'No tests created yet';
  let ftDesc = 'Create a fixed-order or timed adaptive diagnostic test for this cohort.';
  let ftActionHtml = '<button type="button" class="btn btn-primary btn-sm" data-desk-ft-new>+ New Formative Test</button>';

  if (ftSum.liveTest) {
    ftKicker = '● Live Test In Progress';
    ftTitle = ftSum.liveTest.title;
    ftDesc = `${ftSum.liveTest.durationMinutes} min · ${ftSum.liveTest.mode === 'adaptive' ? 'Timed adaptive' : `${ftSum.liveTest.questionCount} questions`}`;
    ftActionHtml = `<button type="button" class="btn btn-primary btn-sm" data-desk-ft-monitor="${escapeHtml(ftSum.liveTest.testId)}">Open Live Console &rarr;</button>`;
  } else if (ftSum.waitingTest) {
    ftKicker = 'Waiting Room Open';
    ftTitle = ftSum.waitingTest.title;
    ftDesc = `Students can join the waiting room before you press Start.`;
    ftActionHtml = `<button type="button" class="btn btn-primary btn-sm" data-desk-ft-monitor="${escapeHtml(ftSum.waitingTest.testId)}">Monitor Waiting Room &rarr;</button>`;
  } else if (ftSum.endedUnmarkedTest) {
    ftKicker = 'Ready for Marking & Release';
    ftTitle = ftSum.endedUnmarkedTest.title;
    ftDesc = `Session ended — review By Student or By Question analytics and release marks.`;
    ftActionHtml = `<button type="button" class="btn btn-green btn-sm" data-desk-ft-marking="${escapeHtml(ftSum.endedUnmarkedTest.testId)}">Mark &amp; Release &rarr;</button>`;
  } else if (ftSum.latestTest) {
    ftKicker = ftSum.latestTest.resultsReleased ? 'Latest Released Test' : 'Latest Test Draft';
    ftTitle = ftSum.latestTest.title;
    ftDesc = `${ftSum.totalTests} test${ftSum.totalTests === 1 ? '' : 's'} in ${activeClass.name}`;
    ftActionHtml = `<button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="tests">Open Formative Tests &rarr;</button>`;
  }

  return `
    <div class="tcd-command-strip" aria-label="Classroom priority actions">
      <article class="sn-card sn-card-obsidian-rule tcd-cmd-card">
        <div>
          <div class="kicker">${leadLesson ? (getTeacherAssignmentState(leadLesson) === 'scheduled' ? 'Next Scheduled Lesson' : 'Active Assigned Lesson') : 'Lesson Pacing'}</div>
          <h3 class="sn-card-title">${escapeHtml(leadLesson ? leadLesson.classTitle : 'No lessons assigned yet')}</h3>
          <p class="sn-card-desc">
            ${
              leadLesson
                ? `${leadLesson.resourceVisibility === 'private' ? 'Private class lesson' : 'Course lesson'} · ${activeAssignments.length} active${scheduledAssignments.length > 0 ? ` · ${scheduledAssignments.length} scheduled` : ''}`
                : 'Assign a public or private lesson slideshow for this class.'
            }
          </p>
        </div>
        <div class="sn-card-actions">
          ${
            leadLesson
              ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(leadLessonHref || './elements-and-compounds/')}">Open Slides &rarr;</a>
                 <button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="lessons">Manage Pacing</button>
                 <button type="button" class="text-action text-action-muted" data-goto-teacher-tab="timeline">Yearly Timeline &rarr;</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-goto-teacher-tab="lessons">Assign Lesson &rarr;</button>
                 <button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="timeline">Yearly Timeline &rarr;</button>`
          }
        </div>
      </article>

      <article class="sn-card sn-card-green-rule tcd-cmd-card">
        <div>
          <div class="kicker">${escapeHtml(ftKicker)}</div>
          <h3 class="sn-card-title">${escapeHtml(ftTitle)}</h3>
          <p class="sn-card-desc">${escapeHtml(ftDesc)}</p>
        </div>
        <div class="sn-card-actions">
          ${ftActionHtml}
          <button type="button" class="text-action text-action-muted" data-goto-teacher-tab="tests">All Tests (${ftSum.totalTests || 0})</button>
        </div>
      </article>

      <article class="sn-card tcd-card-maroon-rule tcd-cmd-card">
        <div>
          <div class="kicker">Class Misconception Watch</div>
          <h3 class="sn-card-title">${escapeHtml(topMisc ? topMisc.title : 'No misconceptions flagged')}</h3>
          <p class="sn-card-desc">
            ${
              topMisc
                ? `${topMisc.affectedCount} student${topMisc.affectedCount === 1 ? '' : 's'} · ${topMisc.totalSlips} slip${topMisc.totalSlips === 1 ? '' : 's'}${topMisc.lessonNumber ? ` · Lesson ${topMisc.lessonNumber}` : ''}`
                : 'Diagnostic slips appear automatically as students complete Spaced Practice and Arcade checks.'
            }
          </p>
        </div>
        <div class="sn-card-actions">
          ${
            topMisc?.reteachHref
              ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(topMisc.reteachHref)}">Reteach Slide &rarr;</a>`
              : ''
          }
          <button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="misconceptions">
            Misconceptions (${spSum.misconceptionCount || 0})
          </button>
        </div>
      </article>
    </div>

    <div class="tcd-split-grid">
      <section class="tcd-panel-box" aria-label="Class retrieval snapshot and watchlist">
        <div class="stage-section-header tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <div class="kicker">Retrieval Diagnostics · Plain vs. Arcade Separated</div>
            <h2 class="section-title">Class Retrieval Snapshot</h2>
          </div>
          <button type="button" class="text-action tcd-panel-action" data-goto-teacher-tab="mastery">Full Analytics &rarr;</button>
        </div>

        <div class="sn-kpi-strip tcd-desk-kpi-strip">
          <div class="sn-kpi-cell">
            <div class="kicker">Class Science %</div>
            <div class="sn-kpi-val tabular-nums">${spSum.classSciPct === null || spSum.classSciPct === undefined ? '—' : `${spSum.classSciPct}%`}</div>
            <div class="sn-kpi-sub tcd-kpi-sub">${spSum.classSciCorrect || 0}/${spSum.classSciTotal || 0} checks · ${spSum.classDueTotal || 0} due</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="kicker">Plain vs. Game %</div>
            <div class="sn-kpi-val tabular-nums">
              ${spSum.plainAccuracyPct === null || spSum.plainAccuracyPct === undefined ? '—' : `${spSum.plainAccuracyPct}%`}
              <span class="sn-kpi-denom"><span class="tcd-kpi-slash">/</span> ${spSum.gameSciAccuracyPct === null || spSum.gameSciAccuracyPct === undefined ? '—' : `${spSum.gameSciAccuracyPct}%`}</span>
            </div>
            <div class="sn-kpi-sub tcd-kpi-sub">Plain recall vs. Arcade science</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="kicker">Arcade Activity</div>
            <div class="sn-kpi-val tabular-nums">${spSum.totalGamesPlayed || 0}</div>
            <div class="sn-kpi-sub tcd-kpi-sub">${spSum.totalGamesPlayed === 1 ? 'run' : 'runs'} · Best ${spSum.topGameScore || 0} pts</div>
          </div>
        </div>

        <div class="tcd-watchlist-head">
          <div class="kicker">Priority Support Watchlist</div>
          <button type="button" class="text-action text-action-muted" data-goto-teacher-tab="mastery">By Student / By Question &rarr;</button>
        </div>
        ${
          watchlist.length === 0
            ? '<p class="pilot-muted tcd-watchlist-empty">No students currently flagged for low accuracy (&lt;65%) or overdue review backlogs.</p>'
            : `<div class="list-table tcd-watchlist-table">
                ${watchlist
                  .map(
                    (st) => `
                  <div class="list-row tcd-watchlist-row">
                    <div class="tcd-watchlist-main">
                      <div class="list-row-title tcd-watchlist-name">${escapeHtml(st.displayName)}</div>
                      <div class="list-row-meta tcd-watchlist-meta">
                        <span class="tcd-watchlist-stats">Accuracy: ${st.accuracyPct === null ? '—' : `${st.accuracyPct}%`} · ${st.dueCount} due</span>${st.topMisc ? ` · <span class="tcd-watchlist-watch">Watch: ${escapeHtml(st.topMisc)}</span>` : st.weakestSkill ? ` · <span class="tcd-watchlist-watch">Weakest: ${escapeHtml(st.weakestSkill)}</span>` : ''}
                      </div>
                    </div>
                    <div class="tcd-watchlist-action">
                      <button type="button" class="btn btn-outline btn-sm" data-desk-inspect-student="${escapeHtml(st.studentUid)}">Inspect &rarr;</button>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </section>

      <section class="tcd-panel-box" aria-label="Cohort status ledger">
        <div class="stage-section-header tcd-panel-header">
          <div class="tcd-panel-header-copy">
            <div class="kicker">Class Setup &amp; Health</div>
            <h2 class="section-title">Cohort Status Ledger</h2>
          </div>
        </div>

        <div class="kv-list tcd-ledger-list">
          <div class="kv-row">
            <span class="kv-key">Enrolled Students</span>
            <span class="kv-val tcd-ledger-val">
              <span class="mono tabular-nums">${activeMembers.length}</span>
              <button type="button" class="text-action" data-goto-teacher-tab="roster">Roster</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Pending Invitations</span>
            <span class="kv-val tcd-ledger-val">
              <span class="mono tabular-nums">${pendingClassInvites.length}</span>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Assigned Lessons</span>
            <span class="kv-val tcd-ledger-val">
              <span class="mono tabular-nums">${activeAssignments.length} active${scheduledAssignments.length > 0 ? ` · ${scheduledAssignments.length} sched` : ''}</span>
              <button type="button" class="text-action" data-goto-teacher-tab="lessons">Edit</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Practice Bank Skills</span>
            <span class="kv-val tcd-ledger-val">
              <span class="mono tabular-nums">${spSum.totalSkillCount ? `${spSum.enabledSkillCount}/${spSum.totalSkillCount} active` : 'Loading…'}</span>
              <button type="button" class="text-action" data-goto-teacher-tab="settings">Skills</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Bank Access</span>
            <span class="kv-val tcd-ledger-val">
              <span>${spSum.bankEnabled === false ? 'Paused for class' : 'Active for class'}</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  `;
}

export function renderTeacherAssignmentsListInner(ui) {
  if (ui.classAssignments.length === 0) {
    return '<p class="meta-line" style="padding: 14px 0;">No resources assigned to this class yet.</p>';
  }
  const query = String(ui.teacherLessonSearch || '').trim().toLowerCase();
  const filterMode = ui.teacherLessonFilter || 'all';

  const filtered = ui.classAssignments.filter((a) => {
    const st = getTeacherAssignmentState(a);
    if (filterMode !== 'all' && st !== filterMode) return false;
    if (query) {
      const hay = `${a.classTitle || ''} ${a.canonicalTitle || ''} ${a.resourceId || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return '<p class="meta-line" style="padding: 14px 0;">No assignments match your current filter.</p>';
  }

  return `
    <div class="list-table">
      ${filtered
        .map((a) => {
          const isPrivate = a.resourceVisibility === 'private';
          const isWithdrawn = a.status === 'withdrawn';
          const releaseDate = toDateValue(a.releaseAt);
          const isScheduledFuture = Boolean(releaseDate && releaseDate.getTime() > Date.now());
          const availText = isWithdrawn
            ? isPrivate
              ? 'Withdrawn (future access blocked)'
              : 'Withdrawn from class'
            : releaseDate
              ? `${isScheduledFuture ? 'Scheduled' : 'Released'}: ${formatMelbourneDateTime(releaseDate)}`
              : 'Available immediately';
          const previewHref = isPrivate
            ? `./class-lesson.html?classId=${encodeURIComponent(a.classId)}&assignmentId=${encodeURIComponent(a.assignmentId)}`
            : publicLessonHref(a.unitId, a.resourceId);
          const isEditing = ui.editingAssignmentId === a.assignmentId;
          return `
            <div class="assigned-row" data-teacher-assignment="${escapeHtml(a.assignmentId)}">
              <div style="flex: 1 1 280px; min-width: 0;">
                <div class="kicker">
                  ${isPrivate ? 'Private' : 'Public'} · ${isWithdrawn ? 'Withdrawn' : isScheduledFuture ? 'Scheduled' : 'Active'}
                </div>
                <div class="assigned-title">${escapeHtml(a.classTitle)}</div>
                <div class="assigned-meta">Canonical: ${escapeHtml(a.canonicalTitle)} <span class="meta-sep">·</span> ${escapeHtml(availText)}</div>
              </div>
              ${
                isEditing
                  ? `<form class="pilot-form" style="width: 100%; margin-top: 8px;" data-edit-assign-form="${escapeHtml(a.assignmentId)}">
                      <div class="pilot-field">
                        <label>Class-facing title</label>
                        <input class="input-field" name="classTitle" type="text" required maxlength="160" value="${escapeHtml(a.classTitle)}" />
                      </div>
                      <div class="pilot-field">
                        <label>Release time in Australia/Melbourne (leave blank for immediate)</label>
                        <input class="input-field" name="releaseAt" type="datetime-local" value="${escapeHtml(toMelbourneInputValue(a.releaseAt))}" />
                      </div>
                      <div class="pilot-btn-row">
                        <button type="submit" class="btn btn-primary btn-sm">Update</button>
                        <button type="button" class="btn btn-subtle btn-sm" data-cancel-assign-edit>Cancel</button>
                      </div>
                    </form>`
                  : `<div class="pilot-btn-row">
                      <a class="text-action" href="${escapeHtml(previewHref || './my-classes.html')}">Open</a>
                      <span class="meta-sep">·</span>
                      <button type="button" class="text-action text-action-muted" data-edit-assign="${escapeHtml(a.assignmentId)}">Edit</button>
                      <span class="meta-sep">·</span>
                      ${
                        isWithdrawn
                          ? `<button type="button" class="text-action" data-reactivate-assign="${escapeHtml(a.assignmentId)}">Re-activate</button>`
                          : `<button type="button" class="text-action text-action-danger" data-withdraw-assign="${escapeHtml(a.assignmentId)}">Withdraw</button>`
                      }
                    </div>`
              }
            </div>`;
        })
        .join('')}
    </div>
  `;
}

export function renderTeacherRosterListsInner(ui) {
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  return `
    <div class="list-table">
      ${
        activeMembers.length > 0
          ? activeMembers
              .map((m, idx) => {
                const isEditing = ui.editingMemberId === m.membershipId;
                return `
                  <div class="list-row">
                    <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
                    <div>
                      <div class="list-row-title">${escapeHtml(m.displayName)}</div>
                      <div class="list-row-meta">Account email: ${escapeHtml(m.studentEmail)}</div>
                    </div>
                    ${
                      isEditing
                        ? `<form class="pilot-btn-row" data-save-alias-form="${escapeHtml(m.membershipId)}">
                            <input class="input-field" type="text" name="displayName" value="${escapeHtml(m.displayName)}" required maxlength="120" aria-label="Edit student class display name" style="width: auto; min-width: 150px; padding: 6px 8px;" />
                            <button type="submit" class="btn btn-primary btn-sm">Save</button>
                            <button type="button" class="btn btn-subtle btn-sm" data-cancel-alias>Cancel</button>
                          </form>`
                        : `<div class="pilot-btn-row">
                            <button type="button" class="text-action text-action-muted" data-edit-alias="${escapeHtml(m.membershipId)}">Edit class name</button>
                            <span class="meta-sep">·</span>
                            <button type="button" class="text-action text-action-danger" data-remove-member="${escapeHtml(m.membershipId)}">Remove</button>
                          </div>`
                    }
                  </div>`;
              })
              .join('')
          : '<p class="meta-line" style="padding: 14px 0;">No active students yet.</p>'
      }
    </div>

    ${
      ui.rosterInvites.length > 0
        ? `<div style="margin-top: 22px;">
            <div class="kicker" style="margin-bottom: 8px;">Class Invitations</div>
            <div class="list-table">
              ${ui.rosterInvites
                .map(
                  (inv) => `
                <div class="list-row">
                  <div class="list-row-index">INV</div>
                  <div>
                    <div class="list-row-title">${escapeHtml(inv.initialDisplayName)} (${escapeHtml(inv.emailLower)})</div>
                    <div class="list-row-meta">Status: ${escapeHtml(inv.status)}</div>
                  </div>
                  ${
                    inv.status === 'pending'
                      ? `<button type="button" class="text-action text-action-danger" data-revoke-class-invite="${escapeHtml(inv.inviteId)}">Revoke</button>`
                      : `<span class="meta-line mono">${escapeHtml(inv.status)}</span>`
                  }
                </div>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }
  `;
}

export function renderTeacherWorkspace({ ui, ctx }) {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');
  const isBankTab = ui.teacherTab === 'bank';

  const publicOpts = ui.catalog.publicLessons
    .map(
      (r) =>
        `<option value="${escapeHtml(makeCatalogKey(r))}" ${ui.selectedResourceKey === makeCatalogKey(r) ? 'selected' : ''}>[Public] Lesson ${escapeHtml(r.lessonNumber)}: ${escapeHtml(r.canonicalTitle)}</option>`
    )
    .join('');
  const privateOpts = ui.catalog.privateLessons
    .map(
      (r) =>
        `<option value="${escapeHtml(makeCatalogKey(r))}" ${ui.selectedResourceKey === makeCatalogKey(r) ? 'selected' : ''}>[Private] Lesson ${escapeHtml(r.lessonNumber)}: ${escapeHtml(r.canonicalTitle)}</option>`
    )
    .join('');

  return `
    <div class="sn-workspace-shell tcd-workspace-shell">
      <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>
      ${renderTeacherLeftRail({ ui, ctx })}

      <main class="sn-main-stage ${isBankTab ? 'tcd-main-stage-wide' : ''}">
        <div class="sn-stage-inner ${isBankTab ? 'tcd-stage-wide' : ''}">
          ${renderStatusBanner(ui.status)}
          ${renderPendingInvitesSection(ctx)}

          ${
            !activeClass
              ? `
                <section class="tcd-empty-class-card" aria-labelledby="tcd-create-first-heading" ${isBankTab ? 'hidden' : ''}>
                  <div class="kicker">Classroom Setup · Elements &amp; Compounds</div>
                  <h1 class="sn-page-title" id="tcd-create-first-heading">Create your first teaching class</h1>
                  <p class="sn-page-sub" style="margin-top: 6px;">Create a cohort to assign lessons, run live formative tests, and monitor Spaced Practice analytics.</p>
                  <form class="pilot-form" id="create-class-form" style="margin-top: 18px; max-width: 480px;">
                    <div class="field-group" style="margin-bottom: 12px;">
                      <div class="field-label-row"><label class="field-label" for="new-class-name">Class name</label></div>
                      <input class="input-field" id="new-class-name" name="name" type="text" required maxlength="100" placeholder="e.g. 8A Advanced Science" />
                    </div>
                    <div class="field-group" style="margin-bottom: 14px;">
                      <div class="field-label-row"><label class="field-label" for="new-class-desc">Description (optional)</label></div>
                      <input class="input-field" id="new-class-desc" name="description" type="text" maxlength="300" placeholder="Term 2 cohort" />
                    </div>
                    <button type="submit" class="btn btn-primary">Create class</button>
                  </form>
                </section>
                <div class="tcd-teacher-stage">
                  <section data-teacher-panel="bank" aria-label="Question Bank and Review" ${isBankTab ? '' : 'hidden'}>
                    <div id="teacher-question-bank-mount"></div>
                  </section>
                </div>
              `
              : `
                <header class="sn-page-head tcd-cohort-head" ${isBankTab ? 'hidden' : ''}>
                  <div class="sn-page-head-copy">
                    <div class="kicker">Classroom Command Desk · Elements &amp; Compounds · Owner: ${escapeHtml(activeClass.teacherEmail)}</div>
                    <h1 class="sn-page-title" id="active-class-heading">${escapeHtml(activeClass.name)}</h1>
                    ${activeClass.description ? `<p class="sn-page-sub">${escapeHtml(activeClass.description)}</p>` : ''}
                  </div>
                  <div class="pilot-btn-row">
                    <button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="lessons">+ Assign Lesson</button>
                    <button type="button" class="btn btn-primary btn-sm" data-desk-ft-new>+ New Formative Test</button>
                  </div>
                </header>

                <div class="tcd-teacher-stage">
                  <section data-teacher-panel="desk" aria-label="Today's Desk" ${ui.teacherTab === 'desk' ? '' : 'hidden'}>
                    <div id="teacher-desk-slot">${renderTeacherDeskInner(ui)}</div>
                  </section>

                  <section data-teacher-panel="lessons" aria-labelledby="assign-section-heading" hidden>
                    <div class="stage-section-header">
                      <div>
                        <div class="kicker">Unit Delivery &amp; Pacing</div>
                        <h2 class="section-title" id="assign-section-heading">Assigned Lessons &amp; Resources</h2>
                      </div>
                      <span class="meta-line mono tabular-nums" data-teacher-assign-count>${ui.classAssignments.length} assigned</span>
                    </div>

                    <div class="pilot-subpanel" style="margin-bottom: 18px;">
                      <form class="pilot-form" id="assign-resource-form">
                        <div class="pilot-two-col">
                          <div class="pilot-field">
                            <label for="catalog-resource-select">Resource from catalogue</label>
                            <select class="select-field" id="catalog-resource-select" name="resourceKey" required>
                              <optgroup label="Public Course Lessons (public URL stays open if withdrawn)">
                                ${publicOpts}
                              </optgroup>
                              ${
                                privateOpts
                                  ? `<optgroup label="Private Class Lessons (protected class delivery only)">
                                      ${privateOpts}
                                    </optgroup>`
                                  : ''
                              }
                            </select>
                          </div>
                          <div class="pilot-field">
                            <label for="assign-class-title">Class-facing title (preserves canonical title)</label>
                            <input class="input-field" id="assign-class-title" name="classTitle" type="text" required maxlength="160" value="${escapeHtml(ui.assignTitleDraft)}" />
                          </div>
                        </div>
                        <div class="pilot-two-col">
                          <div class="pilot-field">
                            <label for="assign-schedule-mode">Availability</label>
                            <select class="select-field" id="assign-schedule-mode" name="scheduleMode">
                              <option value="immediate" ${ui.assignScheduleMode === 'immediate' ? 'selected' : ''}>Available immediately</option>
                              <option value="scheduled" ${ui.assignScheduleMode === 'scheduled' ? 'selected' : ''}>Schedule release (Australia/Melbourne)</option>
                            </select>
                          </div>
                          <div class="pilot-field" id="assign-release-dt-field" ${ui.assignScheduleMode === 'scheduled' ? '' : 'hidden'}>
                            <label for="assign-release-dt">Release date &amp; time (Australia/Melbourne)</label>
                            <input class="input-field" id="assign-release-dt" name="releaseAt" type="datetime-local" ${ui.assignScheduleMode === 'scheduled' ? 'required' : ''} value="${escapeHtml(ui.assignReleaseInput)}" />
                          </div>
                        </div>
                        <div><button type="submit" class="btn btn-primary btn-sm">Save class assignment</button></div>
                      </form>
                    </div>

                    <div class="sn-filter-bar">
                      <div class="sn-filter-group" role="group" aria-label="Filter assigned lessons">
                        <button type="button" class="sn-filter-btn ${ui.teacherLessonFilter === 'all' ? 'is-active' : ''}" data-teacher-lesson-filter="all" aria-pressed="${ui.teacherLessonFilter === 'all'}">All</button>
                        <button type="button" class="sn-filter-btn ${ui.teacherLessonFilter === 'active' ? 'is-active' : ''}" data-teacher-lesson-filter="active" aria-pressed="${ui.teacherLessonFilter === 'active'}">Active</button>
                        <button type="button" class="sn-filter-btn ${ui.teacherLessonFilter === 'scheduled' ? 'is-active' : ''}" data-teacher-lesson-filter="scheduled" aria-pressed="${ui.teacherLessonFilter === 'scheduled'}">Scheduled</button>
                        <button type="button" class="sn-filter-btn ${ui.teacherLessonFilter === 'withdrawn' ? 'is-active' : ''}" data-teacher-lesson-filter="withdrawn" aria-pressed="${ui.teacherLessonFilter === 'withdrawn'}">Withdrawn</button>
                      </div>
                      <input
                        type="search"
                        id="teacher-lesson-search"
                        class="sn-search-input"
                        value="${escapeHtml(ui.teacherLessonSearch)}"
                        placeholder="Search assigned resources…"
                        aria-label="Search assigned resources"
                      />
                    </div>

                    <div id="teacher-assignments-list">
                      ${renderTeacherAssignmentsListInner(ui)}
                    </div>
                  </section>

                  <section data-teacher-panel="tests" aria-label="Formative Tests" hidden>
                    <div id="teacher-formative-mount"></div>
                  </section>

                  <section data-teacher-panel="timeline" aria-label="Yearly Timeline" hidden>
                    <div id="teacher-timeline-mount"></div>
                  </section>

                  <section data-teacher-panel="practice-hub" aria-label="Spaced Practice, Misconceptions and Settings" hidden>
                    <div id="teacher-practice-mount"></div>
                  </section>

                  <section data-teacher-panel="roster" aria-labelledby="roster-section-heading" hidden>
                    <div class="stage-section-header">
                      <div>
                        <div class="kicker">Cohort Membership</div>
                        <h2 class="section-title" id="roster-section-heading">Roster &amp; Student Invitations</h2>
                      </div>
                      <span class="meta-line mono tabular-nums" data-teacher-roster-count>${activeMembers.length} active · ${pendingClassInvites.length} pending</span>
                    </div>

                    <div class="pilot-subpanel" style="margin-bottom: 18px;">
                      <form class="pilot-form-inline" id="invite-student-form">
                        <div class="pilot-field" style="flex: 1 1 200px;">
                          <label for="invite-student-email">Student verified email</label>
                          <input class="input-field" id="invite-student-email" name="email" type="email" required maxlength="254" placeholder="student@school.edu.au" />
                        </div>
                        <div class="pilot-field" style="flex: 1 1 180px;">
                          <label for="invite-student-alias">Class display name</label>
                          <input class="input-field" id="invite-student-alias" name="displayName" type="text" required maxlength="120" placeholder="Preferred name" />
                        </div>
                        <button type="submit" class="btn btn-primary btn-sm">Invite student</button>
                      </form>
                    </div>

                    <div id="teacher-roster-lists">
                      ${renderTeacherRosterListsInner(ui)}
                    </div>
                  </section>

                  <section data-teacher-panel="bank" aria-label="Question Bank and Review" ${isBankTab ? '' : 'hidden'}>
                    <div id="teacher-question-bank-mount"></div>
                  </section>
                </div>
              `
          }
        </div>
      </main>
    </div>
  `;
}
