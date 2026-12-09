import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { formatMelbourneDateTime, parseMelbourneInputValue, toMelbourneInputValue, toDateValue } from './pilot-time.js';
import {
  onPilotAuthChanged,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resendVerification,
  refreshAuthUser,
  signOutPilot,
  resolveUserContext,
  listTeachersAndInvites,
  inviteTeacherByEmail,
  grantTeacherDirect,
  revokeTeacherAccess,
  claimTeacherInvite,
  publishPrivateMasterLesson,
  listTeacherClasses,
  createPilotClass,
  listClassRosterAndInvites,
  inviteStudentToClass,
  updateStudentClassDisplayName,
  removeStudentFromClass,
  revokeClassInvite,
  listTeacherResourceCatalog,
  listClassAssignments,
  publicLessonHref,
  assignResourceToClass,
  updateAssignmentSettings,
  withdrawAssignment,
  claimStudentInvite,
  loadStudentWork,
} from './pilot-service.js';
import { createTeacherFormativeController } from './formative-test-teacher-ui.js';
import { createStudentFormativeController } from './formative-test-student-ui.js';
import { createTeacherSpacedPracticeController } from './spaced-practice-teacher-ui.js';
import { createStudentSpacedPracticeController } from './spaced-practice-student-ui.js';
import { createTeacherStudentSandboxController } from './spaced-practice-sandbox-ui.js';
import { createQuestionBankReviewController } from './question-bank-review-ui.js';
import { computePracticeActivityHeatmap } from './spaced-practice-engine.js';
import { getInitials, renderStreakHeatmapWidget, wirePortalSidebarDrawer } from './portal-shell.js';

const teacherFormativeCtrl = createTeacherFormativeController();
const studentFormativeCtrl = createStudentFormativeController();
const teacherPracticeCtrl = createTeacherSpacedPracticeController();
const studentPracticeCtrl = createStudentSpacedPracticeController({
  adapter: {
    onStateChange: (snapshot) => {
      ui.practiceSnapshot = snapshot;
      updatePracticeSidebarAndFocus();
    },
  },
});
const teacherSandboxCtrl = createTeacherStudentSandboxController();
const questionBankCtrl = createQuestionBankReviewController();

const rootEl = document.getElementById('pilot-app');
const loginEntry = document.body.hasAttribute('data-login-entry');

const ui = {
  ctx: null,
  status: null, // { text, tone: 'ok' | 'error' | 'info' }
  authMode: 'signin', // 'signin' | 'register'
  activeTab: null, // 'student' | 'teacher' | 'admin'
  // Admin data
  adminTeachers: [],
  adminInvites: [],
  // Teacher data
  teacherClasses: [],
  selectedClassId: null,
  rosterMemberships: [],
  rosterInvites: [],
  catalog: { publicLessons: [], privateLessons: [] },
  classAssignments: [],
  editingMemberId: null,
  editingAssignmentId: null,
  selectedResourceKey: '',
  assignTitleDraft: '',
  assignScheduleMode: 'immediate',
  assignReleaseInput: '',
  // Student data
  studentClasses: [],
  studentAssignments: [],
  studentTab: 'overview', // 'overview' | 'practice' | 'lessons' | 'tests' | 'classes'
  formativeSummary: {
    totalTests: 0,
    hasLiveOrWaiting: false,
    hasError: false,
    shouldPinTop: false,
  },
  practiceSnapshot: null,
  // Teacher Sandbox shortcut scope
  sandboxPreferredScope: null,
};

function openStudentPreviewSandbox(preferredScope = null) {
  if (!ui.ctx?.isTeacher) return;
  ui.sandboxPreferredScope = preferredScope || null;
  ui.activeTab = 'student';
  render();
  const el = rootEl?.querySelector('#teacher-student-sandbox-mount');
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setStatus(text, tone = 'info') {
  ui.status = text ? { text, tone } : null;
}

function getAllCatalogResources() {
  return [...ui.catalog.publicLessons, ...ui.catalog.privateLessons];
}

function makeCatalogKey(res) {
  return `${res.visibility}:${res.unitId}:${res.resourceId}`;
}

function findCatalogResource(key) {
  return getAllCatalogResources().find((r) => makeCatalogKey(r) === key) || null;
}

async function refreshWorkspaceData() {
  const ctx = ui.ctx;
  if (!ctx || !ctx.verified) return;

  if (!ui.activeTab) {
    ui.activeTab = ctx.isTeacher ? 'teacher' : 'student';
  }

  const tasks = [];

  // Student view data (always available for verified users)
  tasks.push(
    loadStudentWork(ctx.user.uid)
      .then((res) => {
        ui.studentClasses = res.classes || [];
        ui.studentAssignments = res.assignments || [];
      })
      .catch((err) => {
        ui.studentClasses = [];
        ui.studentAssignments = [];
        setStatus('Could not load class assignments. Refresh to try again.', 'error');
        console.warn('Could not load student assignments', err.code || 'unknown');
      })
  );

  if (ctx.isTeacher) {
    tasks.push(
      Promise.all([
        listTeacherClasses(ctx.user.uid, ctx.isAdmin),
        listTeacherResourceCatalog(),
      ]).then(async ([classes, catalog]) => {
        ui.teacherClasses = classes;
        ui.catalog = catalog;

        const allRes = getAllCatalogResources();
        if (!ui.selectedResourceKey && allRes.length > 0) {
          ui.selectedResourceKey = makeCatalogKey(allRes[0]);
          ui.assignTitleDraft = allRes[0].canonicalTitle;
        }

        if (!ui.selectedClassId || !classes.some((c) => c.id === ui.selectedClassId)) {
          ui.selectedClassId = classes[0]?.id || null;
        }

        if (ui.selectedClassId) {
          const activeClass = classes.find((c) => c.id === ui.selectedClassId);
          const [roster, assignments] = await Promise.all([
            listClassRosterAndInvites(ui.selectedClassId, activeClass.teacherUid, ctx.isAdmin),
            listClassAssignments(ui.selectedClassId),
          ]);
          ui.rosterMemberships = roster.memberships;
          ui.rosterInvites = roster.invites;
          ui.classAssignments = assignments;
        } else {
          ui.rosterMemberships = [];
          ui.rosterInvites = [];
          ui.classAssignments = [];
        }
      })
    );
  }

  if (ctx.isAdmin) {
    tasks.push(
      listTeachersAndInvites()
        .then(({ teachers, invites }) => {
          ui.adminTeachers = teachers;
          ui.adminInvites = invites;
        })
        .catch((err) => {
          console.warn('Could not load admin teacher directory', err);
        })
    );
  }

  await Promise.all(tasks);
}

function renderStatusBanner() {
  if (!ui.status) return '';
  return `<p class="pilot-status-msg" role="status" aria-live="polite" data-tone="${escapeHtml(ui.status.tone)}">${escapeHtml(ui.status.text)}</p>`;
}

function renderSignedOutView() {
  const isReg = ui.authMode === 'register';
  rootEl.innerHTML = `
    <div class="pilot-auth-stage">
      <section class="pilot-auth-card-center">
        <div class="pilot-auth-logo-wrap">
          <img
            class="course-school-logo"
            alt="South Oakleigh College"
            src="./elements-and-compounds/assets/images/south-oakleigh-logo.png"
            referrerpolicy="no-referrer"
          />
          <p class="pilot-auth-kicker">Year 8 Advanced Science</p>
        </div>

        <div class="pilot-auth-intro">
          <h1>${isReg ? 'Create your account' : 'Welcome back'}</h1>
          <p class="pilot-muted">Sign in to view your classes, claim invitations, and start daily spaced practice.</p>
        </div>

        ${renderStatusBanner()}

        <button type="button" class="pilot-btn pilot-btn-google" id="pilot-google-signin">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
            <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.73-2.46 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.03 21.14 7.19 24 12 24Z"/>
            <path fill="#FBBC05" d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.02A11.98 11.98 0 0 0 0 11.7c0 1.93.46 3.76 1.02 5.45l4.01-3.14Z"/>
            <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.03 2.86 1.02 6.85l4.01 3.14c.98-2.95 3.73-5.24 6.97-5.24Z"/>
          </svg>
          <span>Sign in with Google</span>
        </button>

        <div class="pilot-auth-divider"><span>Or continue with email</span></div>

        <form class="pilot-form" id="pilot-email-form">
          ${
            isReg
              ? `<div class="pilot-field">
              <label for="pilot-auth-name">Full name</label>
              <input id="pilot-auth-name" name="displayName" type="text" required maxlength="120" autocomplete="name" placeholder="Jordan Taylor" />
            </div>`
              : ''
          }
          <div class="pilot-field">
            <label for="pilot-auth-email">Email address</label>
            <input id="pilot-auth-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="student@school.edu.au" />
          </div>
          <div class="pilot-field">
            <label for="pilot-auth-password">Password</label>
            <input id="pilot-auth-password" name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="••••••••" />
          </div>
          <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-full" id="pilot-email-submit">${isReg ? 'Create account' : 'Sign in'}</button>
          <button type="button" class="pilot-btn pilot-btn-ghost-link" id="pilot-auth-mode-toggle">${isReg ? 'Already have an account? Back to sign in' : 'Create account'}</button>
        </form>
      </section>
    </div>
  `;

  rootEl.querySelector('#pilot-google-signin')?.addEventListener('click', async () => {
    setStatus('Opening Google sign-in…');
    render();
    try {
      await signInWithGoogle();
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Google sign-in did not complete.', 'error');
      render();
    }
  });

  rootEl.querySelector('#pilot-auth-mode-toggle')?.addEventListener('click', () => {
    ui.authMode = isReg ? 'signin' : 'register';
    setStatus('');
    render();
  });

  rootEl.querySelector('#pilot-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = form.email.value.trim();
    const password = form.password.value;
    const displayName = form.displayName?.value?.trim() || '';
    try {
      if (isReg) {
        await registerWithEmail({ email, password, displayName });
        setStatus('Account created. Check your inbox and verify your email, then click Refresh below.', 'ok');
      } else {
        await signInWithEmail(email, password);
        setStatus('');
      }
    } catch (err) {
      setStatus(err?.message || 'Sign-in failed.', 'error');
      render();
    }
  });
}

function renderUnverifiedView(user) {
  rootEl.innerHTML = `
    <div class="pilot-auth-stage">
      <section class="pilot-auth-card-center">
        <div class="pilot-auth-logo-wrap">
          <img
            class="course-school-logo"
            alt="South Oakleigh College"
            src="./elements-and-compounds/assets/images/south-oakleigh-logo.png"
            referrerpolicy="no-referrer"
          />
          <p class="pilot-auth-kicker">Email Verification Required</p>
        </div>
        <div class="pilot-auth-intro">
          <h1>Verify ${escapeHtml(user.email || 'your account')}</h1>
          <p class="pilot-muted">Class memberships, invitations, and protected lessons require a verified email address so forwarded invitations cannot enrol the wrong account.</p>
        </div>
        ${renderStatusBanner()}
        <div class="pilot-btn-stack">
          <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-full" id="pilot-refresh-verify">I have verified — Refresh</button>
          <button type="button" class="pilot-btn pilot-btn-full" id="pilot-resend-verify">Resend verification email</button>
          <button type="button" class="pilot-btn pilot-btn-ghost-link" id="pilot-signout">Sign out</button>
        </div>
      </section>
    </div>
  `;

  rootEl.querySelector('#pilot-refresh-verify')?.addEventListener('click', async () => {
    try {
      const refreshed = await refreshAuthUser();
      await openWorkspace(refreshed);
      if (!ui.ctx?.verified) setStatus('Email is still unverified. Open the link in your email first.', 'error');
    } catch (error) {
      setStatus(error.message || 'Could not refresh verification.', 'error');
    }
    render();
  });

  rootEl.querySelector('#pilot-resend-verify')?.addEventListener('click', async () => {
    try {
      await resendVerification();
      setStatus('Verification email sent.', 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not resend verification email.', 'error');
    }
    render();
  });

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => signOutPilot());
}

function renderPendingInvitesSection(ctx) {
  const teacherInvites = ctx.pendingTeacherInvites || [];
  const classInvites = ctx.pendingClassInvites || [];
  if (ctx.invitationLoadFailed && teacherInvites.length + classInvites.length === 0) {
    return '<section class="pilot-card"><h2>Invitations</h2><p>Invitations could not be checked. Select Refresh classes to try again.</p></section>';
  }
  if (teacherInvites.length === 0 && classInvites.length === 0) return '';

  return `
    <section class="pilot-card" aria-labelledby="pending-invites-heading">
      <h2 id="pending-invites-heading">Pending invitations for ${escapeHtml(ctx.emailLower)}</h2>
      <ul class="pilot-list" style="margin-top: 12px;">
        ${teacherInvites
          .map(
            (inv) => `
          <li class="pilot-row">
            <div class="pilot-row-main">
              <span class="pilot-row-title">Teacher Access Invitation (${escapeHtml(inv.displayName)})</span>
              <span class="pilot-muted">Granted to verified email ${escapeHtml(inv.emailLower)}</span>
            </div>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-claim-teacher="${escapeHtml(inv.inviteId)}">Claim teacher access</button>
          </li>`
          )
          .join('')}
        ${classInvites
          .map(
            (inv) => `
          <li class="pilot-row">
            <div class="pilot-row-main">
              <span class="pilot-row-title">${escapeHtml(inv.className)}</span>
              <span class="pilot-muted">Invited by ${escapeHtml(inv.teacherName)} · Display name: ${escapeHtml(inv.initialDisplayName)}</span>
            </div>
            <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-claim-class="${escapeHtml(inv.inviteId)}">Accept invite</button>
          </li>`
          )
          .join('')}
      </ul>
    </section>
  `;
}

function renderStudentSubTabs() {
  const sum = ui.formativeSummary || {};
  const lessonCount = ui.studentAssignments.length;
  const testBadge = sum.hasLiveOrWaiting
    ? ' · Live'
    : sum.totalTests > 0
      ? ` (${sum.totalTests})`
      : '';
  const classCount = ui.studentClasses.length;
  const tabs = [
    { id: 'overview', label: "Today's Focus" },
    { id: 'lessons', label: lessonCount > 0 ? `Class Lessons (${lessonCount})` : 'Class Lessons' },
    { id: 'practice', label: 'Spaced Practice' },
    { id: 'tests', label: `Formative Tests${testBadge}`, isLive: Boolean(sum.hasLiveOrWaiting) },
    { id: 'classes', label: classCount > 0 ? `My Classes (${classCount})` : 'My Classes' },
  ];

  return `
    <div class="portal-nav-section pilot-student-tabs" role="tablist" aria-label="Student workspace sections">
      <p class="portal-nav-label">Student Learning</p>
      ${tabs
        .map(
          (t) => `
        <button
          type="button"
          class="portal-nav-btn pilot-tab-btn ${t.isLive ? 'is-live-tab' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === t.id ? 'true' : 'false'}"
          data-student-tab="${t.id}"
        >${escapeHtml(t.label)}</button>`
        )
        .join('')}
    </div>
  `;
}

function renderFocusLessonCard() {
  if (ui.studentAssignments.length === 0) {
    return `
      <article class="sp-focus-card sp-focus-lesson" data-focus-lesson>
        <div class="sp-focus-eyebrow">Up Next · Class Lesson</div>
        <h3>Browse Unit Slideshows</h3>
        <p class="pilot-muted">No class lessons are assigned yet. Explore published lessons anytime in the Course Catalogue.</p>
        <div class="sp-focus-actions">
          <a class="pilot-btn pilot-btn-primary pilot-btn-sm" href="./course.html">Open Course Catalogue →</a>
        </div>
      </article>
    `;
  }

  const nextLesson = ui.studentAssignments[0];
  const isPrivate = nextLesson.resourceVisibility === 'private';
  const query = new URLSearchParams({ classId: nextLesson.classId, assignmentId: nextLesson.assignmentId });
  const href = './class-lesson.html?' + query;
  const worksheet = !isPrivate && publicLessonHref(nextLesson.unitId, nextLesson.resourceId, 'worksheetHref');
  const scheduleNote = nextLesson.releaseAt
    ? `Released ${formatMelbourneDateTime(nextLesson.releaseAt)}`
    : 'Available now';

  return `
    <article class="sp-focus-card sp-focus-lesson" data-focus-lesson>
      <div class="sp-focus-top">
        <span class="sp-focus-eyebrow">Up Next · Class Lesson</span>
        <span class="sp-focus-meta">${escapeHtml(nextLesson.className)}</span>
      </div>
      <h3>${escapeHtml(nextLesson.classTitle)}</h3>
      <p class="pilot-muted">${isPrivate ? 'Private class lesson' : 'Course lesson'} · ${escapeHtml(scheduleNote)}</p>
      <div class="sp-focus-actions">
        <a class="pilot-btn pilot-btn-primary pilot-btn-sm" href="${escapeHtml(href)}">Open lesson →</a>
        ${worksheet ? `<a class="pilot-btn pilot-btn-sm" href="${escapeHtml(href + '&resource=worksheet')}">Worksheet</a>` : ''}
        ${
          ui.studentAssignments.length > 1
            ? `<button type="button" class="pilot-btn pilot-btn-sm" data-focus-open-lessons>All ${ui.studentAssignments.length} lessons</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderFocusPracticeInner() {
  const snap = ui.practiceSnapshot;
  if (ui.studentClasses.length === 0) {
    return `
      <div class="sp-focus-eyebrow">Daily Retrieval · Spaced Practice</div>
      <h3>Join a class to start</h3>
      <p class="pilot-muted">Accept a class invitation to unlock daily spaced repetition and Isotope Surge.</p>
    `;
  }
  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div class="sp-focus-eyebrow">Daily Retrieval · Spaced Practice</div>
      <h3>Loading due queue…</h3>
      <p class="pilot-muted">Checking your review schedule and missed-question queue.</p>
    `;
  }
  if (!snap.bankEnabled) {
    return `
      <div class="sp-focus-eyebrow">Daily Retrieval · Spaced Practice</div>
      <h3>Practice paused</h3>
      <p class="pilot-muted">Your teacher has currently paused spaced practice for this class.</p>
    `;
  }

  const sci = snap.summary?.science || {};
  const accText = sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}% accuracy`;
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
    <div class="sp-focus-top">
      <span class="sp-focus-eyebrow">Daily Retrieval · Spaced Practice</span>
      <span class="sp-focus-meta tabular-nums">${escapeHtml(accText)}</span>
    </div>
    <h3>${escapeHtml(headline)}</h3>
    <p class="pilot-muted tabular-nums">${escapeHtml(dueText)} · ${sci.masteredCount || 0} mastered · ${snap.needsRevisionCount || 0} missed or lapsed</p>
    <div class="sp-focus-actions">
      <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-focus-start-plain>Start Practice →</button>
      <button type="button" class="pilot-btn pilot-btn-sm" data-focus-start-game>Isotope Surge</button>
      ${
        snap.needsRevisionCount > 0
          ? `<button type="button" class="pilot-btn pilot-btn-sm" data-focus-start-revision>Revise Missed (${snap.needsRevisionCount})</button>`
          : ''
      }
    </div>
  `;
}

function wireFocusCardActions() {
  rootEl?.querySelector('[data-focus-open-lessons]')?.addEventListener('click', () => {
    ui.studentTab = 'lessons';
    applyStudentTabLayout();
  });
  rootEl?.querySelector('[data-focus-start-plain]')?.addEventListener('click', () => {
    ui.studentTab = 'practice';
    applyStudentTabLayout();
    studentPracticeCtrl.startPlain();
  });
  rootEl?.querySelector('[data-focus-start-game]')?.addEventListener('click', () => {
    ui.studentTab = 'practice';
    applyStudentTabLayout();
    studentPracticeCtrl.startGame();
  });
  rootEl?.querySelector('[data-focus-start-revision]')?.addEventListener('click', () => {
    ui.studentTab = 'practice';
    applyStudentTabLayout();
    studentPracticeCtrl.startRevision();
  });
}

function updatePracticeSidebarAndFocus() {
  if (!rootEl) return;
  const streakHost = rootEl.querySelector('[data-portal-streak-host]');
  if (streakHost) {
    const heatmap = computePracticeActivityHeatmap({
      progressDoc: ui.practiceSnapshot?.progress || null,
      nowMs: ui.practiceSnapshot?.nowMs || Date.now(),
      days: 21,
    });
    streakHost.innerHTML = renderStreakHeatmapWidget(heatmap, { title: 'Consistency' });
  }
  const focusPracticeSlot = rootEl.querySelector('#student-focus-practice-slot');
  if (focusPracticeSlot) {
    focusPracticeSlot.innerHTML = renderFocusPracticeInner();
    wireFocusCardActions();
  }
}

function applyStudentTabLayout() {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.pilot-student-stage');
  if (!stage) return;

  const tab = ui.studentTab || 'overview';
  const sum = ui.formativeSummary || {};
  const pinnedTop = Boolean(sum.shouldPinTop);

  rootEl.querySelectorAll('[data-student-tab]').forEach((btn) => {
    const id = btn.dataset.studentTab;
    btn.setAttribute('aria-selected', id === tab ? 'true' : 'false');
    if (id === 'tests') {
      const testBadge = sum.hasLiveOrWaiting
        ? ' · Live'
        : sum.totalTests > 0
          ? ` (${sum.totalTests})`
          : '';
      btn.textContent = `Formative Tests${testBadge}`;
      btn.classList.toggle('is-live-tab', Boolean(sum.hasLiveOrWaiting));
    }
  });

  const focusHeaderEl = stage.querySelector('#student-focus-header');
  const focusGridEl = stage.querySelector('#student-focus-grid');
  const formativeEl = stage.querySelector('#student-formative-mount');
  const practiceEl = stage.querySelector('#student-practice-mount');
  const lessonsEl = stage.querySelector('#student-work-section');
  const classesEl = stage.querySelector('#student-classes-section');
  const showAllLessonsBtn = stage.querySelector('#student-show-all-lessons-btn');

  const isOverview = tab === 'overview';
  if (focusHeaderEl) {
    focusHeaderEl.hidden = !isOverview;
    focusHeaderEl.style.order = pinnedTop ? '2' : '1';
  }
  if (focusGridEl) {
    focusGridEl.hidden = !isOverview;
    focusGridEl.style.order = pinnedTop ? '3' : '2';
  }

  if (formativeEl) {
    const showFormative = tab === 'tests' || isOverview || pinnedTop;
    formativeEl.hidden = !showFormative;
    formativeEl.classList.toggle('is-pinned-top', pinnedTop && tab !== 'tests');
    formativeEl.classList.toggle('is-quiet-strip-card', !pinnedTop && isOverview);
    formativeEl.style.order = tab === 'tests' || pinnedTop ? '1' : '5';
    studentFormativeCtrl.setDisplayMode(tab === 'tests' || pinnedTop ? 'full' : 'pinned');
  }

  if (lessonsEl) {
    const showLessons = isOverview || tab === 'lessons';
    lessonsEl.hidden = !showLessons;
    lessonsEl.classList.toggle('is-compact-overview', isOverview);
    lessonsEl.style.order = '4';
    const overflowItems = lessonsEl.querySelectorAll('[data-student-assignment-overflow="true"]');
    overflowItems.forEach((el) => {
      el.hidden = isOverview;
    });
    if (showAllLessonsBtn) {
      showAllLessonsBtn.hidden = !isOverview || overflowItems.length === 0;
    }
  }

  if (practiceEl) {
    const showPractice = isOverview || tab === 'practice';
    practiceEl.hidden = !showPractice;
    practiceEl.style.order = '4';
  }

  if (classesEl) {
    classesEl.hidden = tab !== 'classes';
    classesEl.style.order = '6';
  }

  // Keep Overview order crisp: focus(1,2) -> lessons(3) -> practice(4) -> quiet formative(5)
  if (isOverview && !pinnedTop) {
    if (lessonsEl) lessonsEl.style.order = '3';
    if (practiceEl) practiceEl.style.order = '4';
  } else if (isOverview && pinnedTop) {
    if (lessonsEl) lessonsEl.style.order = '4';
    if (practiceEl) practiceEl.style.order = '5';
  }
}

function renderStudentWorkspace(ctx) {
  const isTeacher = Boolean(ctx?.isTeacher);
  const sandboxHtml = isTeacher
    ? '<section class="pilot-card sp-sandbox-card" id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>'
    : '';

  if (isTeacher && ui.studentClasses.length === 0 && ui.studentAssignments.length === 0) {
    return sandboxHtml;
  }

  const rawName = String(ctx?.user?.displayName || ctx?.emailLower?.split('@')[0] || 'Student').trim();
  const firstName = rawName.split(/\s+/)[0] || rawName;
  const studentClassNames = ui.studentClasses.map((c) => c.name).filter(Boolean).join(' · ');

  const classesHtml =
    ui.studentClasses.length > 0
      ? `<ul class="pilot-list" style="margin-top: 10px;">
          ${ui.studentClasses
            .map(
              (c) => `
            <li class="pilot-row">
              <div class="pilot-row-main">
                <span class="pilot-row-title">${escapeHtml(c.name)}</span>
                <span class="pilot-muted">Teacher: ${escapeHtml(c.teacherName || 'Assigned teacher')} · Your class name: <strong>${escapeHtml(c.displayName)}</strong></span>
              </div>
              <span class="pilot-badge pilot-badge-public">Active enrolment</span>
            </li>`
            )
            .join('')}
        </ul>`
      : '<p class="pilot-muted" style="margin-top: 8px;">You are not currently enrolled in any active classes.</p>';

  const assignmentsHtml =
    ui.studentAssignments.length > 0
      ? `<ul class="pilot-list pilot-lessons-grid" style="margin-top: 10px;">
          ${ui.studentAssignments
            .map((a, idx) => {
              const isPrivate = a.resourceVisibility === 'private';
              const query = new URLSearchParams({ classId: a.classId, assignmentId: a.assignmentId });
              const href = './class-lesson.html?' + query;
              const worksheet = !isPrivate && publicLessonHref(a.unitId, a.resourceId, 'worksheetHref');
              const scheduleNote = a.releaseAt
                ? `Released ${escapeHtml(formatMelbourneDateTime(a.releaseAt))}`
                : 'Available now';
              const renamedNote =
                a.classTitle !== a.canonicalTitle ? ` · ${escapeHtml(a.canonicalTitle)}` : '';
              const isOverflow = idx >= 4;
              return `
                <li class="pilot-row pilot-lesson-row" data-student-assignment="${escapeHtml(a.assignmentId)}" ${isOverflow ? 'data-student-assignment-overflow="true"' : ''}>
                  <div class="pilot-row-main">
                    <div class="pilot-lesson-meta">
                      <span>${escapeHtml(a.className)}</span>
                      <span aria-hidden="true">·</span>
                      <span>${isPrivate ? 'Private class lesson' : 'Course lesson'}</span>
                    </div>
                    <span class="pilot-row-title">${escapeHtml(a.classTitle)}</span>
                    <span class="pilot-muted">${scheduleNote}${renamedNote}</span>
                  </div>
                  <div class="pilot-btn-row">
                    <a class="pilot-btn pilot-btn-primary pilot-btn-sm" href="${escapeHtml(href)}">Open lesson →</a>
                    ${worksheet ? `<a class="pilot-btn pilot-btn-sm" href="${escapeHtml(href + '&resource=worksheet')}">Worksheet</a>` : ''}
                  </div>
                </li>
              `;
            })
            .join('')}
        </ul>`
      : '<p class="pilot-muted" style="margin-top: 8px;">No assignments are currently available. Future-scheduled or withdrawn work will appear only when released by your teacher.</p>';

  return `
    ${sandboxHtml}
    <div class="pilot-student-stage">
      <header class="sp-focus-hero" id="student-focus-header" data-student-panel="focus-header">
        <div>
          <p class="course-eyebrow">Year 8 Advanced Science</p>
          <h1>Today's Focus</h1>
          <p class="pilot-muted">Welcome back, ${escapeHtml(firstName)}${studentClassNames ? ` · ${escapeHtml(studentClassNames)}` : ''}</p>
        </div>
      </header>
      <section class="sp-focus-grid" id="student-focus-grid" data-student-panel="focus-grid" aria-label="Today's Focus spotlight cards">
        ${renderFocusLessonCard()}
        <article class="sp-focus-card sp-focus-practice" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
          ${renderFocusPracticeInner()}
        </article>
      </section>
      <section class="pilot-card" id="student-formative-mount" data-student-panel="formative" aria-labelledby="student-formative-heading"></section>
      <section class="pilot-card" id="student-work-section" data-student-panel="lessons" aria-labelledby="student-work-heading">
        <div class="pilot-header-row">
          <h2 id="student-work-heading">Available class work</h2>
          ${
            ui.studentAssignments.length > 4
              ? `<button type="button" class="pilot-btn pilot-btn-sm" id="student-show-all-lessons-btn">All ${ui.studentAssignments.length} lessons →</button>`
              : ''
          }
        </div>
        ${assignmentsHtml}
      </section>
      <section class="pilot-card" id="student-practice-mount" data-student-panel="practice" aria-labelledby="student-practice-heading"></section>
      <section class="pilot-card" id="student-classes-section" data-student-panel="classes" aria-labelledby="student-classes-heading">
        <h2 id="student-classes-heading">My enrolled classes</h2>
        ${classesHtml}
      </section>
    </div>
  `;
}

function renderTeacherWorkspace() {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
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
    <section class="pilot-card" aria-labelledby="teacher-classes-heading">
      <div class="pilot-header-row">
        <h2 id="teacher-classes-heading">My teaching classes</h2>
      </div>
      <div class="pilot-two-col" style="margin-top: 14px;">
        <div>
          <h3>Select class</h3>
          ${
            ui.teacherClasses.length > 0
              ? `<div class="pilot-class-grid">
                  ${ui.teacherClasses
                    .map(
                      (c) => `
                    <button type="button" class="pilot-class-btn ${c.id === ui.selectedClassId ? 'is-selected' : ''}" data-select-class="${escapeHtml(c.id)}">
                      <strong>${escapeHtml(c.name)}</strong>
                      <span class="pilot-muted">${escapeHtml(c.description || c.teacherName)}</span>
                    </button>`
                    )
                    .join('')}
                </div>`
              : '<p class="pilot-muted" style="margin-top: 8px;">Create your first class on the right.</p>'
          }
        </div>
        <div class="pilot-subpanel">
          <h3>Create a new class</h3>
          <form class="pilot-form" id="create-class-form" style="margin-top: 10px;">
            <div class="pilot-field">
              <label for="new-class-name">Class name</label>
              <input id="new-class-name" name="name" type="text" required maxlength="100" placeholder="e.g. 8A Advanced Science" />
            </div>
            <div class="pilot-field">
              <label for="new-class-desc">Description (optional)</label>
              <input id="new-class-desc" name="description" type="text" maxlength="300" placeholder="Term 2 pilot cohort" />
            </div>
            <button type="submit" class="pilot-btn pilot-btn-primary">Create class</button>
          </form>
        </div>
      </div>
    </section>

    ${
      activeClass
        ? `
      <section class="pilot-card" aria-labelledby="active-class-heading">
        <div class="pilot-header-row">
          <div>
            <p class="course-eyebrow">Class Workspace</p>
            <h2 id="active-class-heading">${escapeHtml(activeClass.name)}</h2>
          </div>
          <span class="pilot-muted">Owner: ${escapeHtml(activeClass.teacherEmail)}</span>
        </div>

        <div class="pilot-two-col" style="margin-top: 18px;">
          <div class="pilot-subpanel">
            <h3>Roster &amp; Student Invitations</h3>
            <form class="pilot-form" id="invite-student-form" style="margin-block: 10px 16px;">
              <div class="pilot-field">
                <label for="invite-student-email">Student verified email</label>
                <input id="invite-student-email" name="email" type="email" required maxlength="254" placeholder="student@school.edu.au" />
              </div>
              <div class="pilot-field">
                <label for="invite-student-alias">Class display name</label>
                <input id="invite-student-alias" name="displayName" type="text" required maxlength="120" placeholder="Preferred name shown in this class" />
              </div>
              <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Invite student</button>
            </form>

            <h4>Enrolled students</h4>
            <ul class="pilot-list" style="margin-block: 8px 14px;">
              ${
                ui.rosterMemberships.filter((m) => m.status === 'active').length > 0
                  ? ui.rosterMemberships
                      .filter((m) => m.status === 'active')
                      .map((m) => {
                        const isEditing = ui.editingMemberId === m.membershipId;
                        return `
                          <li class="pilot-row">
                            <div class="pilot-row-main">
                              <span class="pilot-row-title">${escapeHtml(m.displayName)}</span>
                              <span class="pilot-muted">Account email (unchanged): ${escapeHtml(m.studentEmail)}</span>
                            </div>
                            ${
                              isEditing
                                ? `<form class="pilot-btn-row" data-save-alias-form="${escapeHtml(m.membershipId)}">
                                    <input type="text" name="displayName" value="${escapeHtml(m.displayName)}" required maxlength="120" aria-label="Edit student class display name" style="min-height: 34px; padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px;" />
                                    <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Save</button>
                                    <button type="button" class="pilot-btn pilot-btn-sm" data-cancel-alias>Cancel</button>
                                  </form>`
                                : `<div class="pilot-btn-row">
                                    <button type="button" class="pilot-btn pilot-btn-sm" data-edit-alias="${escapeHtml(m.membershipId)}">Edit class name</button>
                                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-remove-member="${escapeHtml(m.membershipId)}">Remove</button>
                                  </div>`
                            }
                          </li>`;
                      })
                      .join('')
                  : '<li class="pilot-muted">No active students yet.</li>'
              }
            </ul>

            <h4>Invitations</h4>
            <ul class="pilot-list" style="margin-top: 8px;">
              ${
                ui.rosterInvites.length > 0
                  ? ui.rosterInvites
                      .map(
                        (inv) => `
                    <li class="pilot-row">
                      <div class="pilot-row-main">
                        <span class="pilot-row-title">${escapeHtml(inv.initialDisplayName)} (${escapeHtml(inv.emailLower)})</span>
                        <span class="pilot-muted">Status: ${escapeHtml(inv.status)}</span>
                      </div>
                      ${
                        inv.status === 'pending'
                          ? `<button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-revoke-class-invite="${escapeHtml(inv.inviteId)}">Revoke</button>`
                          : ''
                      }
                    </li>`
                      )
                      .join('')
                  : '<li class="pilot-muted">No invitations sent yet.</li>'
              }
            </ul>
          </div>

          <div class="pilot-subpanel">
            <h3>Assign Resource from Course Catalogue</h3>
            <form class="pilot-form" id="assign-resource-form" style="margin-block: 10px 18px;">
              <div class="pilot-field">
                <label for="catalog-resource-select">Resource</label>
                <select id="catalog-resource-select" name="resourceKey" required>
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
                <input id="assign-class-title" name="classTitle" type="text" required maxlength="160" value="${escapeHtml(ui.assignTitleDraft)}" />
              </div>
              <div class="pilot-field">
                <label for="assign-schedule-mode">Availability</label>
                <select id="assign-schedule-mode" name="scheduleMode">
                  <option value="immediate" ${ui.assignScheduleMode === 'immediate' ? 'selected' : ''}>Available immediately</option>
                  <option value="scheduled" ${ui.assignScheduleMode === 'scheduled' ? 'selected' : ''}>Schedule release (Australia/Melbourne)</option>
                </select>
              </div>
              ${
                ui.assignScheduleMode === 'scheduled'
                  ? `<div class="pilot-field">
                      <label for="assign-release-dt">Release date &amp; time (Australia/Melbourne)</label>
                      <input id="assign-release-dt" name="releaseAt" type="datetime-local" required value="${escapeHtml(ui.assignReleaseInput)}" />
                    </div>`
                  : ''
              }
              <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Save class assignment</button>
            </form>

            <h4>Assigned resources</h4>
            <ul class="pilot-list" style="margin-top: 8px;">
              ${
                ui.classAssignments.length > 0
                  ? ui.classAssignments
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
                          <li class="pilot-row" data-teacher-assignment="${escapeHtml(a.assignmentId)}">
                            <div class="pilot-row-main">
                              <div class="pilot-role-row">
                                <span class="pilot-badge ${isPrivate ? 'pilot-badge-private' : 'pilot-badge-public'}">${isPrivate ? 'Private' : 'Public'}</span>
                                <span class="pilot-badge ${isWithdrawn ? 'pilot-badge-withdrawn' : isScheduledFuture ? 'pilot-badge-warn' : ''}">${isWithdrawn ? 'Withdrawn' : isScheduledFuture ? 'Scheduled' : 'Active'}</span>
                              </div>
                              <span class="pilot-row-title">${escapeHtml(a.classTitle)}</span>
                              <span class="pilot-muted">Canonical: ${escapeHtml(a.canonicalTitle)} · ${escapeHtml(availText)}</span>
                            </div>
                            ${
                              isEditing
                                ? `<form class="pilot-form" style="width: 100%; margin-top: 8px;" data-edit-assign-form="${escapeHtml(a.assignmentId)}">
                                    <div class="pilot-field">
                                      <label>Class-facing title</label>
                                      <input name="classTitle" type="text" required maxlength="160" value="${escapeHtml(a.classTitle)}" />
                                    </div>
                                    <div class="pilot-field">
                                      <label>Release time in Australia/Melbourne (leave blank for immediate)</label>
                                      <input name="releaseAt" type="datetime-local" value="${escapeHtml(toMelbourneInputValue(a.releaseAt))}" />
                                    </div>
                                    <div class="pilot-btn-row">
                                      <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Update</button>
                                      <button type="button" class="pilot-btn pilot-btn-sm" data-cancel-assign-edit>Cancel</button>
                                    </div>
                                  </form>`
                                : `<div class="pilot-btn-row">
                                    <a class="pilot-btn pilot-btn-sm" href="${escapeHtml(previewHref || './my-classes.html')}">Open</a>
                                    <button type="button" class="pilot-btn pilot-btn-sm" data-edit-assign="${escapeHtml(a.assignmentId)}">Edit</button>
                                    ${
                                      isWithdrawn
                                        ? `<button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-reactivate-assign="${escapeHtml(a.assignmentId)}">Re-activate</button>`
                                        : `<button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-withdraw-assign="${escapeHtml(a.assignmentId)}">Withdraw</button>`
                                    }
                                  </div>`
                            }
                          </li>`;
                      })
                      .join('')
                  : '<li class="pilot-muted">No resources assigned to this class yet.</li>'
              }
            </ul>
          </div>
        </div>

        <div id="teacher-formative-mount" style="margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--border-hairline);"></div>
        <div id="teacher-practice-mount" style="margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--border-hairline);"></div>
      </section>
      `
        : ''
    }
  `;
}

function renderAdminWorkspace() {
  return `
    <section class="pilot-card" aria-labelledby="admin-teachers-heading">
      <h2 id="admin-teachers-heading">Admin: Provision &amp; Revoke Teacher Access</h2>
      <p class="pilot-muted">Only verified Admins can provision or revoke teachers. Global slide overrides and media publishing remain restricted to Admins.</p>

      <div class="pilot-two-col" style="margin-top: 14px;">
        <div class="pilot-subpanel">
          <h3>Invite teacher by verified email</h3>
          <form class="pilot-form" id="admin-invite-teacher-form" style="margin-top: 10px;">
            <div class="pilot-field">
              <label for="admin-teacher-email">Teacher email</label>
              <input id="admin-teacher-email" name="email" type="email" required maxlength="254" />
            </div>
            <div class="pilot-field">
              <label for="admin-teacher-name">Display name</label>
              <input id="admin-teacher-name" name="displayName" type="text" required maxlength="120" />
            </div>
            <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Send teacher invitation</button>
          </form>
        </div>

        <div class="pilot-subpanel">
          <h3>Grant teacher directly by UID</h3>
          <form class="pilot-form" id="admin-grant-teacher-form" style="margin-top: 10px;">
            <div class="pilot-field">
              <label for="admin-direct-uid">Firebase UID</label>
              <input id="admin-direct-uid" name="uid" type="text" required maxlength="64" />
            </div>
            <div class="pilot-field">
              <label for="admin-direct-email">Verified email</label>
              <input id="admin-direct-email" name="email" type="email" required maxlength="254" />
            </div>
            <div class="pilot-field">
              <label for="admin-direct-name">Display name</label>
              <input id="admin-direct-name" name="displayName" type="text" required maxlength="120" />
            </div>
            <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Grant teacher access</button>
          </form>
        </div>
      </div>

      <h3 style="margin-top: 18px;">Active teachers</h3>
      <ul class="pilot-list" style="margin-top: 8px;">
        ${
          ui.adminTeachers.length > 0
            ? ui.adminTeachers
                .map(
                  (t) => `
              <li class="pilot-row">
                <div class="pilot-row-main">
                  <span class="pilot-row-title">${escapeHtml(t.displayName)} (${escapeHtml(t.emailLower)})</span>
                  <span class="pilot-muted">UID: ${escapeHtml(t.uid)}</span>
                </div>
                <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-revoke-teacher-uid="${escapeHtml(t.uid)}" data-revoke-invite-id="${escapeHtml(t.claimedInviteId || '')}">Revoke access</button>
              </li>`
                )
                .join('')
            : '<li class="pilot-muted">No provisioned teachers yet.</li>'
        }
      </ul>

      <h3 style="margin-top: 18px;">Teacher invitations</h3>
      <ul class="pilot-list" style="margin-top: 8px;">
        ${
          ui.adminInvites.length > 0
            ? ui.adminInvites
                .map(
                  (inv) => `
              <li class="pilot-row">
                <div class="pilot-row-main">
                  <span class="pilot-row-title">${escapeHtml(inv.displayName)} (${escapeHtml(inv.emailLower)})</span>
                  <span class="pilot-muted">Status: ${escapeHtml(inv.status)}</span>
                </div>
                ${
                  inv.status === 'pending'
                    ? `<button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-revoke-teacher-invite="${escapeHtml(inv.inviteId)}">Revoke invite</button>`
                    : ''
                }
              </li>`
                )
                .join('')
            : '<li class="pilot-muted">No teacher invitations sent.</li>'
        }
      </ul>
    </section>

    <section class="pilot-card" aria-labelledby="admin-private-seed-heading">
      <h2 id="admin-private-seed-heading">Admin: Import Private Class Lesson JSON</h2>
      <p class="pilot-muted">Publish validated private lesson definitions directly to protected Firestore storage so they never enter public builds or course registries.</p>
      <form class="pilot-form" id="admin-import-lesson-form" style="margin-top: 12px;">
        <div class="pilot-field">
          <label for="admin-lesson-json">Private lesson JSON definition</label>
          <textarea id="admin-lesson-json" name="lessonJson" required placeholder='{"resourceId":"...","unitId":"...","lessonNumber":"P1","canonicalTitle":"...","slides":[...]}'></textarea>
        </div>
        <button type="submit" class="pilot-btn pilot-btn-primary pilot-btn-sm">Publish private lesson to Firestore</button>
      </form>
    </section>
  `;
}

function wireWorkspaceEvents(ctx) {
  wirePortalSidebarDrawer(rootEl);
  wireFocusCardActions();

  rootEl.querySelector('#pilot-refresh-classes')?.addEventListener('click', () => loadWorkspace(ctx.user));

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => signOutPilot());

  rootEl.querySelectorAll('[data-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.pilotTab;
      render();
    });
  });

  rootEl.querySelectorAll('[data-student-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = btn.dataset.studentTab || 'overview';
      applyStudentTabLayout();
    });
  });

  rootEl.querySelector('#student-show-all-lessons-btn')?.addEventListener('click', () => {
    ui.studentTab = 'lessons';
    applyStudentTabLayout();
  });

  rootEl.querySelectorAll('[data-claim-teacher]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const invite = ctx.pendingTeacherInvites.find((i) => i.inviteId === btn.dataset.claimTeacher);
      if (!invite) return;
      try {
        await claimTeacherInvite(invite);
        ui.ctx = await resolveUserContext(ui.ctx.user);
        ui.activeTab = 'teacher';
        await refreshWorkspaceData();
        setStatus('Teacher access activated.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not claim teacher access.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-claim-class]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const invite = ctx.pendingClassInvites.find((i) => i.inviteId === btn.dataset.claimClass);
      if (!invite) return;
      try {
        await claimStudentInvite(invite);
        ui.ctx = await resolveUserContext(ui.ctx.user);
        await refreshWorkspaceData();
        setStatus(`Joined ${invite.className}.`, 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not accept invitation.', 'error');
      }
      render();
    });
  });

  // Teacher Class Events
  rootEl.querySelector('#create-class-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      const created = await createPilotClass({
        name: form.name.value,
        description: form.description.value,
        teacherName: ctx.user.displayName || ctx.emailLower.split('@')[0],
      });
      ui.selectedClassId = created.id;
      await refreshWorkspaceData();
      setStatus(`Created class "${created.name}".`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not create class.', 'error');
    }
    render();
  });

  rootEl.querySelectorAll('[data-select-class]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      ui.selectedClassId = btn.dataset.selectClass;
      ui.editingMemberId = null;
      ui.editingAssignmentId = null;
      await refreshWorkspaceData();
      render();
    });
  });

  rootEl.querySelector('#invite-student-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId);
    if (!activeClass) return;
    try {
      const res = await inviteStudentToClass(activeClass, {
        email: form.email.value,
        initialDisplayName: form.displayName.value,
      });
      await refreshWorkspaceData();
      setStatus(
        res.status === 'already-active'
          ? 'Student is already enrolled in this class (no duplicate created).'
          : `Invitation ready for ${form.email.value.trim().toLowerCase()}.`,
        'ok'
      );
    } catch (err) {
      setStatus(err?.message || 'Could not send invitation.', 'error');
    }
    render();
  });

  rootEl.querySelectorAll('[data-edit-alias]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingMemberId = btn.dataset.editAlias;
      render();
    });
  });

  rootEl.querySelectorAll('[data-cancel-alias]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingMemberId = null;
      render();
    });
  });

  rootEl.querySelectorAll('[data-save-alias-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await updateStudentClassDisplayName(form.dataset.saveAliasForm, form.displayName.value);
        ui.editingMemberId = null;
        await refreshWorkspaceData();
        setStatus('Updated student class display name.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not update display name.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-remove-member]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const membership = ui.rosterMemberships.find((m) => m.membershipId === btn.dataset.removeMember);
      if (!membership) return;
      try {
        await removeStudentFromClass(membership);
        await refreshWorkspaceData();
        setStatus(`Removed ${membership.displayName} from this class.`, 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not remove student.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-revoke-class-invite]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await revokeClassInvite(btn.dataset.revokeClassInvite);
        await refreshWorkspaceData();
        setStatus('Invitation revoked.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not revoke invitation.', 'error');
      }
      render();
    });
  });

  rootEl.querySelector('#catalog-resource-select')?.addEventListener('change', (e) => {
    ui.selectedResourceKey = e.target.value;
    const res = findCatalogResource(ui.selectedResourceKey);
    if (res) ui.assignTitleDraft = res.canonicalTitle;
    render();
  });

  rootEl.querySelector('#assign-schedule-mode')?.addEventListener('change', (e) => {
    ui.assignScheduleMode = e.target.value;
    render();
  });

  rootEl.querySelector('#assign-resource-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId);
    const resource = findCatalogResource(form.resourceKey.value);
    if (!activeClass || !resource) return;
    try {
      const releaseAtDate =
        form.scheduleMode.value === 'scheduled' && form.releaseAt?.value
          ? parseMelbourneInputValue(form.releaseAt.value)
          : null;
      await assignResourceToClass({
        classObj: activeClass,
        resource,
        classTitle: form.classTitle.value,
        releaseAtDate,
      });
      await refreshWorkspaceData();
      setStatus(`Saved assignment "${form.classTitle.value.trim()}" for ${activeClass.name}.`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not save assignment.', 'error');
    }
    render();
  });

  rootEl.querySelectorAll('[data-edit-assign]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = btn.dataset.editAssign;
      render();
    });
  });

  rootEl.querySelectorAll('[data-cancel-assign-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = null;
      render();
    });
  });

  rootEl.querySelectorAll('[data-edit-assign-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ui.selectedClassId) return;
      const a = ui.classAssignments.find((item) => item.assignmentId === form.dataset.editAssignForm);
      if (!a) return;
      try {
        const releaseAtDate = form.releaseAt?.value ? parseMelbourneInputValue(form.releaseAt.value) : null;
        await updateAssignmentSettings(ui.selectedClassId, a.assignmentId, {
          classTitle: form.classTitle.value,
          releaseAtDate,
          status: a.status,
        });
        ui.editingAssignmentId = null;
        await refreshWorkspaceData();
        setStatus('Assignment updated.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not update assignment.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-withdraw-assign]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!ui.selectedClassId) return;
      try {
        await withdrawAssignment(ui.selectedClassId, btn.dataset.withdrawAssign);
        await refreshWorkspaceData();
        setStatus('Assignment withdrawn from class student view.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not withdraw assignment.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-reactivate-assign]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!ui.selectedClassId) return;
      const a = ui.classAssignments.find((item) => item.assignmentId === btn.dataset.reactivateAssign);
      if (!a) return;
      try {
        await updateAssignmentSettings(ui.selectedClassId, a.assignmentId, {
          classTitle: a.classTitle,
          releaseAtDate: toDateValue(a.releaseAt),
          status: 'active',
        });
        await refreshWorkspaceData();
        setStatus('Assignment re-activated.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not re-activate assignment.', 'error');
      }
      render();
    });
  });

  // Admin Events
  rootEl.querySelector('#admin-invite-teacher-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await inviteTeacherByEmail({ email: form.email.value, displayName: form.displayName.value });
      await refreshWorkspaceData();
      setStatus(`Sent teacher invitation to ${form.email.value.trim().toLowerCase()}.`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not invite teacher.', 'error');
    }
    render();
  });

  rootEl.querySelector('#admin-grant-teacher-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await grantTeacherDirect({
        uid: form.uid.value,
        email: form.email.value,
        displayName: form.displayName.value,
      });
      await refreshWorkspaceData();
      setStatus('Granted teacher access.', 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not grant teacher access.', 'error');
    }
    render();
  });

  rootEl.querySelectorAll('[data-revoke-teacher-uid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await revokeTeacherAccess({
          teacherUid: btn.dataset.revokeTeacherUid,
          inviteId: btn.dataset.revokeInviteId || null,
        });
        await refreshWorkspaceData();
        setStatus('Teacher access revoked.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not revoke teacher access.', 'error');
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-revoke-teacher-invite]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await revokeTeacherAccess({ teacherUid: null, inviteId: btn.dataset.revokeTeacherInvite });
        await refreshWorkspaceData();
        setStatus('Teacher invitation revoked.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not revoke invitation.', 'error');
      }
      render();
    });
  });

  rootEl.querySelector('#admin-import-lesson-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      const parsed = JSON.parse(form.lessonJson.value);
      await publishPrivateMasterLesson(parsed);
      await refreshWorkspaceData();
      setStatus(`Published private master lesson "${parsed.canonicalTitle}".`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Invalid JSON or permission denied.', 'error');
    }
    render();
  });
}

function render() {
  if (!rootEl) return;
  const ctx = ui.ctx;
  if (!ctx || !ctx.user) {
    teacherFormativeCtrl.destroy();
    studentFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
    renderSignedOutView();
    return;
  }
  if (!ctx.verified) {
    teacherFormativeCtrl.destroy();
    studentFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
    renderUnverifiedView(ctx.user);
    return;
  }

  const displayName = ctx.user.displayName || ctx.emailLower;
  const initials = getInitials(ctx.user.displayName, ctx.emailLower);
  const studentClassNames = ui.studentClasses.map((c) => c.name).filter(Boolean).join(', ');
  const hasStudentData = ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
  const showStudentStreak = !ctx.isTeacher || (ui.activeTab === 'student' && hasStudentData);
  const showStudentNav = !ctx.isTeacher || (ui.activeTab === 'student' && hasStudentData);

  const staffTabsHtml = ctx.isTeacher
    ? `
      <div class="portal-nav-section" role="tablist" aria-label="Workspace sections">
        <p class="portal-nav-label">Staff Workspace</p>
        <button type="button" class="portal-nav-btn pilot-tab-btn" role="tab" aria-selected="${ui.activeTab === 'teacher'}" data-pilot-tab="teacher">My Teaching Classes</button>
        <button type="button" class="portal-nav-btn pilot-tab-btn" role="tab" aria-selected="${ui.activeTab === 'bank'}" data-pilot-tab="bank">Question Bank &amp; Review</button>
        ${ctx.isAdmin ? `<button type="button" class="portal-nav-btn pilot-tab-btn" role="tab" aria-selected="${ui.activeTab === 'admin'}" data-pilot-tab="admin">Admin Access &amp; Private Lessons</button>` : ''}
        <button type="button" class="portal-nav-btn pilot-tab-btn" role="tab" aria-selected="${ui.activeTab === 'student'}" data-pilot-tab="student">Student View</button>
      </div>
    `
    : '';

  const heatmap = showStudentStreak
    ? computePracticeActivityHeatmap({
        progressDoc: ui.practiceSnapshot?.progress || null,
        nowMs: ui.practiceSnapshot?.nowMs || Date.now(),
        days: 21,
      })
    : null;

  let bodyHtml = '';
  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    bodyHtml = `
      <header class="portal-page-header">
        <div>
          <p class="course-eyebrow">Staff Administration</p>
          <h1>Admin Access &amp; Private Lessons</h1>
        </div>
      </header>
      ${renderAdminWorkspace()}
    `;
  } else if (ui.activeTab === 'bank' && ctx.isTeacher) {
    bodyHtml = '<div id="teacher-question-bank-mount"></div>';
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    bodyHtml = `
      <header class="portal-page-header">
        <div>
          <p class="course-eyebrow">Staff Console · Year 8 Advanced Science</p>
          <h1>My Teaching Classes</h1>
        </div>
      </header>
      ${renderTeacherWorkspace()}
    `;
  } else {
    bodyHtml = renderStudentWorkspace(ctx);
  }

  rootEl.innerHTML = `
    <div class="portal-app-layout">
      <div class="portal-sidebar-backdrop" data-portal-backdrop hidden></div>
      <aside class="portal-sidebar" data-portal-sidebar aria-label="Portal navigation">
        <div class="portal-brand-row">
          <a class="portal-brand-link" href="./course.html" aria-label="Year 8 Science home">
            <img
              class="course-school-logo"
              alt="South Oakleigh College"
              src="./elements-and-compounds/assets/images/south-oakleigh-logo.png"
              referrerpolicy="no-referrer"
            />
            <span class="portal-brand-text">Year 8 Science</span>
          </a>
          <button type="button" class="portal-drawer-close" data-portal-drawer-close aria-label="Close navigation menu">✕</button>
        </div>

        <div class="portal-profile-card">
          <div class="portal-avatar" aria-hidden="true">${escapeHtml(initials)}</div>
          <div class="portal-profile-meta">
            <div class="portal-profile-name">${escapeHtml(displayName)}</div>
            <div class="portal-profile-sub">
              <span>${escapeHtml(ctx.roleLabel)}</span>${studentClassNames ? ` <span aria-hidden="true">·</span> <span>${escapeHtml(studentClassNames)}</span>` : ''}
            </div>
          </div>
        </div>

        ${showStudentStreak ? `<div data-portal-streak-host>${renderStreakHeatmapWidget(heatmap, { title: 'Consistency' })}</div>` : ''}

        <nav class="portal-nav" aria-label="Dashboard sections">
          ${staffTabsHtml}
          ${showStudentNav ? renderStudentSubTabs() : ''}
          <div class="portal-nav-section">
            <p class="portal-nav-label">Resources</p>
            <a class="portal-nav-link" href="./course.html">Course catalogue</a>
          </div>
        </nav>

        <div class="portal-sidebar-footer">
          <button type="button" class="pilot-btn pilot-btn-sm portal-sidebar-action" id="pilot-refresh-classes">Refresh classes</button>
          <button type="button" class="pilot-btn pilot-btn-sm portal-sidebar-action" id="pilot-signout">Sign out</button>
        </div>
      </aside>

      <div class="portal-main-column">
        <header class="portal-mobile-bar">
          <button type="button" class="portal-mobile-menu-btn" data-portal-drawer-open aria-expanded="false" aria-label="Open menu">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
          </button>
          <span class="portal-mobile-title">My classes</span>
          <span class="portal-mobile-role">${escapeHtml(ctx.roleLabel)}</span>
        </header>

        <div class="portal-main-canvas">
          ${renderStatusBanner()}
          ${renderPendingInvitesSection(ctx)}
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;

  wireWorkspaceEvents(ctx);

  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    teacherFormativeCtrl.destroy();
    studentFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
  } else if (ui.activeTab === 'bank' && ctx.isTeacher) {
    teacherFormativeCtrl.destroy();
    studentFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.mount({
      mountEl: rootEl.querySelector('#teacher-question-bank-mount'),
      uid: ctx.user.uid,
      email: ctx.emailLower,
      onPreviewAsStudent: () => openStudentPreviewSandbox(null),
    });
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    studentFormativeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
    const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
    teacherFormativeCtrl.mount({
      mountEl: rootEl.querySelector('#teacher-formative-mount'),
      uid: ctx.user.uid,
      isAdmin: ctx.isAdmin,
      classObj: activeClass,
      rosterMemberships: ui.rosterMemberships,
    });
    teacherPracticeCtrl.mount({
      mountEl: rootEl.querySelector('#teacher-practice-mount'),
      uid: ctx.user.uid,
      classObj: activeClass,
      rosterMemberships: ui.rosterMemberships,
      onPreviewAsStudent: () => openStudentPreviewSandbox(activeClass?.id || null),
    });
  } else {
    teacherFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    questionBankCtrl.destroy();
    if (ctx.isTeacher) {
      const preferredScope = ui.sandboxPreferredScope;
      ui.sandboxPreferredScope = null;
      teacherSandboxCtrl.mount({
        mountEl: rootEl.querySelector('#teacher-student-sandbox-mount'),
        uid: ctx.user.uid,
        teacherClasses: ui.teacherClasses,
        preferredScope,
      });
    } else {
      teacherSandboxCtrl.destroy();
    }
    const formativeMount = rootEl.querySelector('#student-formative-mount');
    const practiceMount = rootEl.querySelector('#student-practice-mount');
    if (formativeMount) {
      studentFormativeCtrl.mount({
        mountEl: formativeMount,
        uid: ctx.user.uid,
        classes: ui.studentClasses,
        displayMode: ui.studentTab === 'tests' || ui.formativeSummary?.shouldPinTop ? 'full' : 'pinned',
        onSummaryChange: (summaryState) => {
          const prev = ui.formativeSummary || {};
          const changed =
            prev.totalTests !== summaryState.totalTests ||
            prev.hasLiveOrWaiting !== summaryState.hasLiveOrWaiting ||
            prev.hasError !== summaryState.hasError ||
            prev.shouldPinTop !== summaryState.shouldPinTop;
          ui.formativeSummary = summaryState;
          if (changed) applyStudentTabLayout();
        },
        onOpenTestsTab: () => {
          ui.studentTab = 'tests';
          applyStudentTabLayout();
        },
      });
    } else {
      studentFormativeCtrl.destroy();
    }
    if (practiceMount) {
      studentPracticeCtrl.mount({
        mountEl: practiceMount,
        uid: ctx.user.uid,
        classes: ui.studentClasses,
      });
    } else {
      studentPracticeCtrl.destroy();
    }
    applyStudentTabLayout();
    updatePracticeSidebarAndFocus();
  }
}

async function openWorkspace(user) {
  if (ui.ctx?.user?.uid !== user?.uid) {
    ui.ctx = null;
    ui.selectedClassId = null;
    ui.teacherClasses = [];
    ui.rosterMemberships = [];
    ui.rosterInvites = [];
    ui.classAssignments = [];
    ui.adminTeachers = [];
    ui.adminInvites = [];
    ui.catalog = { publicLessons: [], privateLessons: [] };
    ui.studentClasses = [];
    ui.studentAssignments = [];
    ui.studentTab = 'overview';
    ui.practiceSnapshot = null;
    ui.formativeSummary = {
      totalTests: 0,
      hasLiveOrWaiting: false,
      hasError: false,
      shouldPinTop: false,
    };
  }
  ui.ctx = await resolveUserContext(user);
  if (loginEntry && ui.ctx.verified) {
    window.location.replace('./my-classes.html');
    return true;
  }
  ui.activeTab = ui.ctx.isTeacher ? 'teacher' : 'student';
  render();
  await refreshWorkspaceData();
}

async function loadWorkspace(user) {
  setStatus('');
  try {
    if (await openWorkspace(user)) return;
  } catch (error) {
    setStatus(error.message || 'Could not load class access. Refresh to try again.', 'error');
  }
  render();
}

onPilotAuthChanged(loadWorkspace, () => {
  setStatus('Sign-in is unavailable. Check your connection and reload.', 'error');
  render();
});
