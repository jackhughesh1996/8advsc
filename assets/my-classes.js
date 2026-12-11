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
import {
  renderSouthOakleighCrestSvg,
  renderObsidianTopBar,
  renderStreakHeatmapWidget,
  wireStreakHeatmapInteraction,
  wirePortalSidebarDrawer,
} from './portal-shell.js';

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
  activeTab: null, // 'student' | 'teacher' | 'bank' | 'admin'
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

function getGreetingPrefix() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Welcome back';
}

async function refreshWorkspaceData() {
  const ctx = ui.ctx;
  if (!ctx || !ctx.verified) return;

  if (!ui.activeTab) {
    ui.activeTab = ctx.isTeacher ? 'teacher' : 'student';
  }

  const tasks = [];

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

function renderSignedOutTopBar() {
  return renderObsidianTopBar({
    homeHref: './course.html',
    homeAriaLabel: 'South Oakleigh College Year 8 Science home',
    programTitle: 'Year 8 Science',
    navHtml: `<a class="top-nav-btn" href="./course.html">Course catalogue</a>`,
    rightHtml: `<span class="top-user-meta">Portal Access</span>`,
    mobileLinksHtml: `<a class="mobile-drawer-btn" href="./course.html">Course catalogue</a>`,
    mobileFooterHtml: `<span>South Oakleigh College</span>`,
    clipId: 'socDiamondClipSignedOutNav',
  });
}

function renderSignedOutView() {
  const isReg = ui.authMode === 'register';
  rootEl.innerHTML = `
    ${renderSignedOutTopBar()}
    <div class="signin-grid">
      <div class="signin-editorial">
        <div>
          <div class="signin-crest-lockup">
            ${renderSouthOakleighCrestSvg({ size: 58, clipId: 'socDiamondClipHero', ariaLabel: 'South Oakleigh College Crest' })}
            <div>
              <div class="signin-wordmark-top">South Oakleigh</div>
              <div class="signin-wordmark-sub">College · Science Faculty</div>
            </div>
          </div>

          <h1 class="signin-headline">Year 8 Advanced Science</h1>
          <p class="signin-lead">
            Digital workbook, spaced retrieval practice, and classroom lesson hub for the
            <strong>Elements &amp; Compounds</strong> unit. Trace matter from subatomic structure
            and stellar nucleosynthesis through to Periodic Table trends and chemical bonding.
          </p>
        </div>

        <div class="signin-index-row">
          <div>
            <div class="kicker">Unit 01</div>
            <div class="signin-index-title">Elements &amp; Compounds</div>
            <div class="signin-index-desc">Interactive slideshows, printable worksheets &amp; LEARN lesson plans.</div>
          </div>
          <div>
            <div class="kicker">Daily Retrieval</div>
            <div class="signin-index-title">Spaced Practice</div>
            <div class="signin-index-desc">Targeted symbol, isotope &amp; decay recall with misconception review.</div>
          </div>
          <div>
            <div class="kicker">Class Access</div>
            <div class="signin-index-title">Classes &amp; Checks</div>
            <div class="signin-index-desc">Formative checks, class invitations &amp; Science Arcade SRS fluency.</div>
          </div>
        </div>
      </div>

      <div class="signin-form-col">
        <div class="signin-form-wrap">
          <div class="kicker">Portal Access</div>
          <h2 class="signin-form-heading">${isReg ? 'Create your account' : 'Sign in to continue'}</h2>
          <p class="meta-line" style="margin-top: 6px;">Use your school Google account or verified email.</p>

          ${renderStatusBanner()}

          <button type="button" class="google-btn" id="pilot-google-signin">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
              <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.73-2.46 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.03 21.14 7.19 24 12 24Z"/>
              <path fill="#FBBC05" d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.02A11.98 11.98 0 0 0 0 11.7c0 1.93.46 3.76 1.02 5.45l4.01-3.14Z"/>
              <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.03 2.86 1.02 6.85l4.01 3.14c.98-2.95 3.73-5.24 6.97-5.24Z"/>
            </svg>
            <span>Sign in with Google</span>
          </button>

          <div class="form-divider">Or continue with email</div>

          <form class="pilot-form" id="pilot-email-form">
            ${
              isReg
                ? `<div class="field-group">
                <div class="field-label-row"><label class="field-label" for="pilot-auth-name">Full name</label></div>
                <input class="input-field" id="pilot-auth-name" name="displayName" type="text" required maxlength="120" autocomplete="name" placeholder="Jordan Taylor" />
              </div>`
                : ''
            }
            <div class="field-group">
              <div class="field-label-row"><label class="field-label" for="pilot-auth-email">Email address</label></div>
              <input class="input-field" id="pilot-auth-email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="student@school.edu.au" />
            </div>
            <div class="field-group">
              <div class="field-label-row"><label class="field-label" for="pilot-auth-password">Password</label></div>
              <input class="input-field" id="pilot-auth-password" name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="••••••••" />
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 4px;" id="pilot-email-submit">${isReg ? 'Create account' : 'Sign in'}</button>
            <div style="margin-top: 10px; text-align: center;">
              <button type="button" class="text-action" id="pilot-auth-mode-toggle">${isReg ? 'Already have an account? Back to sign in' : 'Create account'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  wirePortalSidebarDrawer(rootEl);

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
    ${renderSignedOutTopBar()}
    <div class="signin-grid">
      <div class="signin-editorial">
        <div>
          <div class="signin-crest-lockup">
            ${renderSouthOakleighCrestSvg({ size: 58, clipId: 'socDiamondClipVerify', ariaLabel: 'South Oakleigh College Crest' })}
            <div>
              <div class="signin-wordmark-top">South Oakleigh</div>
              <div class="signin-wordmark-sub">College · Science Faculty</div>
            </div>
          </div>
          <h1 class="signin-headline">Email Verification Required</h1>
          <p class="signin-lead">
            Class memberships, invitations, and protected lessons require a verified email address so forwarded invitations cannot enrol the wrong account.
          </p>
        </div>
      </div>

      <div class="signin-form-col">
        <div class="signin-form-wrap">
          <div class="kicker">Verification Step</div>
          <h2 class="signin-form-heading">Verify ${escapeHtml(user.email || 'your account')}</h2>
          <p class="meta-line" style="margin-top: 6px;">Confirm the verification link sent to your inbox, then refresh below.</p>
          ${renderStatusBanner()}
          <div class="pilot-btn-stack" style="margin-top: 20px;">
            <button type="button" class="btn btn-primary" style="width: 100%;" id="pilot-refresh-verify">I have verified — Refresh</button>
            <button type="button" class="btn btn-outline" style="width: 100%;" id="pilot-resend-verify">Resend verification email</button>
            <button type="button" class="text-action text-action-muted" style="justify-content: center; margin-top: 6px;" id="pilot-signout">Sign out</button>
          </div>
        </div>
      </div>
    </div>
  `;

  wirePortalSidebarDrawer(rootEl);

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
    return `
      <section class="stage-section">
        <div class="focus-band" style="grid-template-columns: 1fr;">
          <div class="focus-pane">
            <h2 class="section-title">Invitations</h2>
            <p class="meta-line">Invitations could not be checked. Select Refresh classes to try again.</p>
          </div>
        </div>
      </section>
    `;
  }
  if (teacherInvites.length === 0 && classInvites.length === 0) return '';

  return `
    <section class="stage-section" aria-labelledby="pending-invites-heading">
      <div class="stage-section-header">
        <h2 class="section-title" id="pending-invites-heading">Pending invitations for ${escapeHtml(ctx.emailLower)}</h2>
      </div>
      <div class="list-table">
        ${teacherInvites
          .map(
            (inv, idx) => `
          <div class="list-row">
            <div class="list-row-index">STAFF</div>
            <div>
              <div class="list-row-title">Teacher Access Invitation (${escapeHtml(inv.displayName)})</div>
              <div class="list-row-meta">Granted to verified email ${escapeHtml(inv.emailLower)}</div>
            </div>
            <button type="button" class="btn btn-green btn-sm" data-claim-teacher="${escapeHtml(inv.inviteId)}">Claim teacher access</button>
          </div>`
          )
          .join('')}
        ${classInvites
          .map(
            (inv, idx) => `
          <div class="list-row">
            <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
            <div>
              <div class="list-row-title">${escapeHtml(inv.className)}</div>
              <div class="list-row-meta">Invited by ${escapeHtml(inv.teacherName)} <span class="meta-sep">·</span> Display name: ${escapeHtml(inv.initialDisplayName)}</div>
            </div>
            <button type="button" class="btn btn-green btn-sm" data-claim-class="${escapeHtml(inv.inviteId)}">Accept invite</button>
          </div>`
          )
          .join('')}
      </div>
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
    <nav class="subnav-strip" role="tablist" aria-label="Student workspace sections">
      ${tabs
        .map(
          (t) => `
        <button
          type="button"
          class="subnav-link ${ui.studentTab === t.id ? 'is-active' : ''} ${t.isLive ? 'is-live-tab' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === t.id ? 'true' : 'false'}"
          data-student-tab="${t.id}"
        >${escapeHtml(t.label)}</button>`
        )
        .join('')}
    </nav>
  `;
}

function renderFocusLessonCard() {
  if (ui.studentAssignments.length === 0) {
    return `
      <article class="focus-pane" data-focus-lesson>
        <div>
          <div class="kicker">Next Class Lesson</div>
          <h3 class="focus-title">Browse Unit Slideshows</h3>
          <p class="focus-desc">No class lessons are assigned yet. Explore published lessons anytime in the Course Catalogue.</p>
        </div>
        <div class="focus-actions">
          <a class="btn btn-primary btn-sm" href="./course.html">Browse Unit Catalogue &rarr;</a>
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
    <article class="focus-pane" data-focus-lesson>
      <div>
        <div class="kicker">Next Class Lesson · ${escapeHtml(nextLesson.className)}</div>
        <h3 class="focus-title">${escapeHtml(nextLesson.classTitle)}</h3>
        <p class="focus-desc">${isPrivate ? 'Private class lesson' : 'Course lesson'} · ${escapeHtml(scheduleNote)}</p>
      </div>
      <div class="focus-actions">
        <a class="btn btn-primary btn-sm" href="${escapeHtml(href)}">Open lesson &rarr;</a>
        ${worksheet ? `<a class="text-action text-action-muted" href="${escapeHtml(href + '&resource=worksheet')}">Preview worksheet</a>` : ''}
        ${
          ui.studentAssignments.length > 1
            ? `<button type="button" class="text-action text-action-muted" data-focus-open-lessons>All ${ui.studentAssignments.length} lessons</button>`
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
      <div>
        <div class="kicker">Spaced Retrieval · Due Today</div>
        <h3 class="focus-title">Join a class to start</h3>
        <p class="focus-desc">Accept a class invitation to unlock daily spaced repetition and the Science Arcade.</p>
      </div>
    `;
  }
  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div>
        <div class="kicker">Spaced Retrieval · Due Today</div>
        <h3 class="focus-title">Loading due queue…</h3>
        <p class="focus-desc">Checking your review schedule and missed-question queue.</p>
      </div>
    `;
  }
  if (!snap.bankEnabled) {
    return `
      <div>
        <div class="kicker">Spaced Retrieval · Paused</div>
        <h3 class="focus-title">Practice paused</h3>
        <p class="focus-desc">Your teacher has currently paused spaced practice for this class.</p>
      </div>
    `;
  }

  const sci = snap.summary?.science || {};
  const accText = sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}%`;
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
    <div>
      <div class="kicker">Spaced Retrieval · Due Today</div>
      <h3 class="focus-title tabular-nums">${escapeHtml(headline)}</h3>
      <p class="focus-desc tabular-nums">${escapeHtml(dueText)} · ${sci.masteredCount || 0} mastered · ${snap.needsRevisionCount || 0} missed or lapsed</p>
    </div>
    <div class="focus-actions">
      <button type="button" class="btn btn-green btn-sm" data-focus-start-plain>Start Practice &rarr;</button>
      <button type="button" class="text-action text-action-muted" data-focus-start-game>Science Arcade</button>
      ${
        snap.needsRevisionCount > 0
          ? `<button type="button" class="text-action text-action-muted" data-focus-start-revision>Revise Missed (${snap.needsRevisionCount})</button>`
          : ''
      }
      <span class="meta-line mono tabular-nums">Science Accuracy ${escapeHtml(accText)}</span>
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
    streakHost.innerHTML = renderStreakHeatmapWidget(heatmap, { title: 'Activity Consistency · Last 21 Days' });
    wireStreakHeatmapInteraction(streakHost);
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
    const active = id === tab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.classList.toggle('is-active', active);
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

  // Sync top-bar active indicator for non-teacher Student View
  rootEl.querySelectorAll('[data-student-top-nav]').forEach((btn) => {
    const target = btn.dataset.studentTopNav;
    const isTopActive = target === 'practice' ? tab === 'practice' : tab !== 'practice';
    btn.classList.toggle('is-active', isTopActive);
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
    ? '<section class="stage-section sp-sandbox-card" id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>'
    : '';

  if (isTeacher && ui.studentClasses.length === 0 && ui.studentAssignments.length === 0) {
    return `
      <div class="broadsheet broadsheet-single">
        <main class="main-stage">
          <div class="masthead">
            <div class="kicker">Teacher Tools · Student Preview Sandbox</div>
            <div class="masthead-row">
              <h1 class="display-title">Student View Sandbox</h1>
              <a class="text-action" href="./course.html">Open Course Hub &rarr;</a>
            </div>
          </div>
          ${renderStatusBanner()}
          ${renderPendingInvitesSection(ctx)}
          ${sandboxHtml}
        </main>
      </div>
    `;
  }

  const rawName = String(ctx?.user?.displayName || ctx?.emailLower?.split('@')[0] || 'Student').trim();
  const firstName = rawName.split(/\s+/)[0] || rawName;
  const studentClassNames = ui.studentClasses.map((c) => c.name).filter(Boolean).join(' · ');
  const teacherNames = [...new Set(ui.studentClasses.map((c) => c.teacherName).filter(Boolean))].join(', ');
  const studentAliases = [...new Set(ui.studentClasses.map((c) => c.displayName).filter(Boolean))].join(', ');

  const heatmap = computePracticeActivityHeatmap({
    progressDoc: ui.practiceSnapshot?.progress || null,
    nowMs: ui.practiceSnapshot?.nowMs || Date.now(),
    days: 21,
  });

  const classesHtml =
    ui.studentClasses.length > 0
      ? `<div class="list-table" style="margin-top: 10px;">
          ${ui.studentClasses
            .map(
              (c, idx) => `
            <div class="list-row">
              <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
              <div>
                <div class="list-row-title">${escapeHtml(c.name)}</div>
                <div class="list-row-meta">Teacher: ${escapeHtml(c.teacherName || 'Assigned teacher')} <span class="meta-sep">·</span> Class name: <strong>${escapeHtml(c.displayName)}</strong></div>
              </div>
              <span class="meta-line mono" style="color: var(--soc-green);">Active enrolment</span>
            </div>`
            )
            .join('')}
        </div>`
      : '<p class="meta-line" style="margin-top: 8px;">You are not currently enrolled in any active classes.</p>';

  const assignmentsHtml =
    ui.studentAssignments.length > 0
      ? `<div class="list-table" style="margin-top: 10px;">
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
                <div class="list-row" data-student-assignment="${escapeHtml(a.assignmentId)}" ${isOverflow ? 'data-student-assignment-overflow="true"' : ''}>
                  <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
                  <div>
                    <div class="list-row-title">${escapeHtml(a.classTitle)}</div>
                    <div class="list-row-meta">
                      ${escapeHtml(a.className)} <span class="meta-sep">·</span> ${isPrivate ? 'Private class lesson' : 'Course lesson'} <span class="meta-sep">·</span> ${scheduleNote}${renamedNote}
                    </div>
                  </div>
                  <div class="pilot-btn-row">
                    <a class="text-action" href="${escapeHtml(href)}">Open lesson &rarr;</a>
                    ${worksheet ? `<a class="text-action text-action-muted" href="${escapeHtml(href + '&resource=worksheet')}">Worksheet</a>` : ''}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>`
      : '<p class="meta-line" style="margin-top: 8px;">No assignments are currently available. Future-scheduled or withdrawn work will appear only when released by your teacher.</p>';

  return `
    <div class="broadsheet">
      <main class="main-stage">
        <div class="masthead">
          <div class="kicker">Student Workspace${studentClassNames ? ` · ${escapeHtml(studentClassNames)}` : ''}</div>
          <div class="masthead-row">
            <h1 class="display-title">${escapeHtml(getGreetingPrefix())}, ${escapeHtml(firstName)}.</h1>
            <div class="meta-line mono">Elements &amp; Compounds</div>
          </div>
          ${renderStudentSubTabs()}
        </div>

        ${renderStatusBanner()}
        ${renderPendingInvitesSection(ctx)}
        ${sandboxHtml}

        <div class="pilot-student-stage">
          <div class="stage-section-header" id="student-focus-header" data-student-panel="focus-header">
            <h2 class="section-title">Today's Focus</h2>
            ${studentClassNames ? `<span class="meta-line mono">${escapeHtml(studentClassNames)}</span>` : ''}
          </div>

          <section class="focus-band stage-section" id="student-focus-grid" data-student-panel="focus-grid" aria-label="Today's Focus spotlight cards">
            ${renderFocusLessonCard()}
            <article class="focus-pane" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
              ${renderFocusPracticeInner()}
            </article>
          </section>

          <section class="stage-section" id="student-formative-mount" data-student-panel="formative" aria-labelledby="student-formative-heading"></section>

          <section class="stage-section" id="student-work-section" data-student-panel="lessons" aria-labelledby="student-work-heading">
            <div class="stage-section-header">
              <h2 class="section-title" id="student-work-heading">Available class work</h2>
              ${
                ui.studentAssignments.length > 4
                  ? `<button type="button" class="text-action" id="student-show-all-lessons-btn">All ${ui.studentAssignments.length} lessons &rarr;</button>`
                  : studentClassNames
                    ? `<span class="meta-line mono">${escapeHtml(studentClassNames)}</span>`
                    : ''
              }
            </div>
            ${assignmentsHtml}
          </section>

          <section class="stage-section" id="student-practice-mount" data-student-panel="practice" aria-labelledby="student-practice-heading"></section>

          <section class="stage-section" id="student-classes-section" data-student-panel="classes" aria-labelledby="student-classes-heading">
            <div class="stage-section-header">
              <h2 class="section-title" id="student-classes-heading">My enrolled classes</h2>
            </div>
            ${classesHtml}
          </section>
        </div>
      </main>

      <aside class="utility-rail" aria-label="Study Consistency and Class Summary">
        <div data-portal-streak-host>
          ${renderStreakHeatmapWidget(heatmap, { title: 'Activity Consistency · Last 21 Days' })}
        </div>

        <div class="rail-section">
          <div class="kicker">Class Summary</div>
          <div class="kv-list">
            <div class="kv-row">
              <span class="kv-key">Class</span>
              <span class="kv-val">${escapeHtml(studentClassNames || 'No active enrolment')}</span>
            </div>
            ${
              teacherNames
                ? `<div class="kv-row">
                    <span class="kv-key">Teacher</span>
                    <span class="kv-val">${escapeHtml(teacherNames)}</span>
                  </div>`
                : ''
            }
            ${
              studentAliases
                ? `<div class="kv-row">
                    <span class="kv-key">Class Name</span>
                    <span class="kv-val">${escapeHtml(studentAliases)}</span>
                  </div>`
                : ''
            }
            <div class="kv-row">
              <span class="kv-key">Unit Hub</span>
              <span class="kv-val"><a class="text-action" href="./elements-and-compounds/">Elements &amp; Compounds &rarr;</a></span>
            </div>
            <div class="kv-row">
              <span class="kv-key">Assigned Work</span>
              <span class="kv-val mono tabular-nums">${ui.studentAssignments.length} ${ui.studentAssignments.length === 1 ? 'item' : 'items'}</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function renderTeacherWorkspace(ctx) {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');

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
    <div class="broadsheet">
      <main class="main-stage">
        <div class="masthead">
          <div class="kicker">Staff Console · Year 8 Advanced Science · ${escapeHtml(ctx.emailLower)}</div>
          <div class="masthead-row">
            <h1 class="display-title">My Teaching Classes</h1>
            <div class="meta-line mono">Elements &amp; Compounds</div>
          </div>

          <div class="class-tabs" role="tablist" aria-label="Select teaching class">
            ${
              ui.teacherClasses.length > 0
                ? ui.teacherClasses
                    .map(
                      (c) => `
                  <button
                    type="button"
                    class="class-tab ${c.id === ui.selectedClassId ? 'is-active' : ''}"
                    role="tab"
                    aria-selected="${c.id === ui.selectedClassId ? 'true' : 'false'}"
                    data-select-class="${escapeHtml(c.id)}"
                  >${escapeHtml(c.name)}</button>`
                    )
                    .join('')
                : '<span class="meta-line">No classes created yet — create your first class in the right rail.</span>'
            }
          </div>
        </div>

        ${renderStatusBanner()}
        ${renderPendingInvitesSection(ctx)}

        ${
          activeClass
            ? `
          <section class="stage-section" aria-labelledby="active-class-heading">
            <div class="stage-section-header">
              <div>
                <div class="kicker">Active Cohort</div>
                <h2 class="section-title" id="active-class-heading">${escapeHtml(activeClass.name)}</h2>
              </div>
              <span class="meta-line mono">Owner: ${escapeHtml(activeClass.teacherEmail)}</span>
            </div>

            <div id="teacher-formative-mount" class="stage-section"></div>
            <div id="teacher-practice-mount" class="stage-section"></div>

            <section class="stage-section" aria-labelledby="roster-section-heading">
              <div class="stage-section-header">
                <h3 class="section-title" id="roster-section-heading">Roster &amp; Student Invitations</h3>
                <span class="meta-line mono tabular-nums">${activeMembers.length} active · ${pendingClassInvites.length} pending</span>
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
                  ? `<div style="margin-top: 18px;">
                      <div class="kicker" style="margin-bottom: 8px;">Class Invitations</div>
                      <div class="list-table">
                        ${ui.rosterInvites
                          .map(
                            (inv, idx) => `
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
            </section>

            <section class="stage-section" aria-labelledby="assign-section-heading">
              <div class="stage-section-header">
                <h3 class="section-title" id="assign-section-heading">Assigned Resources</h3>
                <span class="meta-line mono tabular-nums">${ui.classAssignments.length} assigned</span>
              </div>

              <div class="pilot-subpanel" style="margin-bottom: 16px;">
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
                    ${
                      ui.assignScheduleMode === 'scheduled'
                        ? `<div class="pilot-field">
                            <label for="assign-release-dt">Release date &amp; time (Australia/Melbourne)</label>
                            <input class="input-field" id="assign-release-dt" name="releaseAt" type="datetime-local" required value="${escapeHtml(ui.assignReleaseInput)}" />
                          </div>`
                        : '<div style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary btn-sm">Save class assignment</button></div>'
                    }
                  </div>
                  ${
                    ui.assignScheduleMode === 'scheduled'
                      ? '<div><button type="submit" class="btn btn-primary btn-sm">Save class assignment</button></div>'
                      : ''
                  }
                </form>
              </div>

              <div class="list-table">
                ${
                  ui.classAssignments.length > 0
                    ? ui.classAssignments
                        .map((a, idx) => {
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
                        .join('')
                    : '<p class="meta-line" style="padding: 14px 0;">No resources assigned to this class yet.</p>'
                }
              </div>
            </section>
          </section>
          `
            : ''
        }
      </main>

      <aside class="utility-rail" aria-label="Cohort Summary and Class Creation">
        ${
          activeClass
            ? `<div class="rail-section">
                <div class="kicker">Cohort Summary · ${escapeHtml(activeClass.name)}</div>
                <div class="kv-list">
                  <div class="kv-row">
                    <span class="kv-key">Enrolled Students</span>
                    <span class="kv-val mono tabular-nums">${activeMembers.length}</span>
                  </div>
                  <div class="kv-row">
                    <span class="kv-key">Pending Invitations</span>
                    <span class="kv-val mono tabular-nums">${pendingClassInvites.length}</span>
                  </div>
                  <div class="kv-row">
                    <span class="kv-key">Assigned Resources</span>
                    <span class="kv-val mono tabular-nums">${ui.classAssignments.length}</span>
                  </div>
                  <div class="kv-row">
                    <span class="kv-key">Class Teacher</span>
                    <span class="kv-val">${escapeHtml(activeClass.teacherName || ctx.user.displayName || 'Teacher')}</span>
                  </div>
                </div>
              </div>`
            : ''
        }

        <div class="rail-section">
          <div class="kicker">Create New Class</div>
          <form class="pilot-form" id="create-class-form" style="margin-top: 12px;">
            <div class="field-group" style="margin-bottom: 10px;">
              <div class="field-label-row"><label class="field-label" for="new-class-name">Class name</label></div>
              <input class="input-field" id="new-class-name" name="name" type="text" required maxlength="100" placeholder="e.g. 8A Advanced Science" />
            </div>
            <div class="field-group" style="margin-bottom: 12px;">
              <div class="field-label-row"><label class="field-label" for="new-class-desc">Description (optional)</label></div>
              <input class="input-field" id="new-class-desc" name="description" type="text" maxlength="300" placeholder="Term 2 cohort" />
            </div>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Create class</button>
          </form>
        </div>

        <div class="rail-section">
          <div class="kicker">Staff Shortcuts</div>
          <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 12px;">
            <a class="btn btn-outline" href="./course.html">Browse Unit Catalogue</a>
            <button type="button" class="btn btn-subtle" data-teacher-open-sandbox>Preview as Student</button>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function renderAdminWorkspace(ctx) {
  return `
    <div class="broadsheet broadsheet-single">
      <main class="main-stage">
        <div class="masthead">
          <div class="kicker">Staff Administration · Verified Admin Only</div>
          <div class="masthead-row">
            <h1 class="display-title">Admin Access &amp; Private Lessons</h1>
            <div class="meta-line mono">${escapeHtml(ctx.emailLower)}</div>
          </div>
        </div>

        ${renderStatusBanner()}
        ${renderPendingInvitesSection(ctx)}

        <section class="stage-section" aria-labelledby="admin-teachers-heading">
          <div class="stage-section-header">
            <h2 class="section-title" id="admin-teachers-heading">Provision &amp; Revoke Teacher Access</h2>
            <span class="meta-line">Global slide overrides and media publishing remain restricted to Admins.</span>
          </div>

          <div class="pilot-two-col">
            <div class="pilot-subpanel">
              <div class="kicker" style="margin-bottom: 8px;">Email Invitation</div>
              <h3>Invite teacher by verified email</h3>
              <form class="pilot-form" id="admin-invite-teacher-form" style="margin-top: 12px;">
                <div class="pilot-field">
                  <label for="admin-teacher-email">Teacher email</label>
                  <input class="input-field" id="admin-teacher-email" name="email" type="email" required maxlength="254" />
                </div>
                <div class="pilot-field">
                  <label for="admin-teacher-name">Display name</label>
                  <input class="input-field" id="admin-teacher-name" name="displayName" type="text" required maxlength="120" />
                </div>
                <button type="submit" class="btn btn-primary btn-sm">Send teacher invitation</button>
              </form>
            </div>

            <div class="pilot-subpanel">
              <div class="kicker" style="margin-bottom: 8px;">Direct Provisioning</div>
              <h3>Grant teacher directly by UID</h3>
              <form class="pilot-form" id="admin-grant-teacher-form" style="margin-top: 12px;">
                <div class="pilot-field">
                  <label for="admin-direct-uid">Firebase UID</label>
                  <input class="input-field" id="admin-direct-uid" name="uid" type="text" required maxlength="64" />
                </div>
                <div class="pilot-field">
                  <label for="admin-direct-email">Verified email</label>
                  <input class="input-field" id="admin-direct-email" name="email" type="email" required maxlength="254" />
                </div>
                <div class="pilot-field">
                  <label for="admin-direct-name">Display name</label>
                  <input class="input-field" id="admin-direct-name" name="displayName" type="text" required maxlength="120" />
                </div>
                <button type="submit" class="btn btn-primary btn-sm">Grant teacher access</button>
              </form>
            </div>
          </div>

          <h3 class="section-title" style="margin-top: 28px; margin-bottom: 10px;">Active teachers</h3>
          <div class="list-table">
            ${
              ui.adminTeachers.length > 0
                ? ui.adminTeachers
                    .map(
                      (t, idx) => `
                  <div class="list-row">
                    <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
                    <div>
                      <div class="list-row-title">${escapeHtml(t.displayName)} (${escapeHtml(t.emailLower)})</div>
                      <div class="list-row-meta mono">UID: ${escapeHtml(t.uid)}</div>
                    </div>
                    <button type="button" class="text-action text-action-danger" data-revoke-teacher-uid="${escapeHtml(t.uid)}" data-revoke-invite-id="${escapeHtml(t.claimedInviteId || '')}">Revoke access</button>
                  </div>`
                    )
                    .join('')
                : '<p class="meta-line" style="padding: 12px 0;">No provisioned teachers yet.</p>'
            }
          </div>

          <h3 class="section-title" style="margin-top: 28px; margin-bottom: 10px;">Teacher invitations</h3>
          <div class="list-table">
            ${
              ui.adminInvites.length > 0
                ? ui.adminInvites
                    .map(
                      (inv, idx) => `
                  <div class="list-row">
                    <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
                    <div>
                      <div class="list-row-title">${escapeHtml(inv.displayName)} (${escapeHtml(inv.emailLower)})</div>
                      <div class="list-row-meta">Status: ${escapeHtml(inv.status)}</div>
                    </div>
                    ${
                      inv.status === 'pending'
                        ? `<button type="button" class="text-action text-action-danger" data-revoke-teacher-invite="${escapeHtml(inv.inviteId)}">Revoke invite</button>`
                        : `<span class="meta-line mono">${escapeHtml(inv.status)}</span>`
                    }
                  </div>`
                    )
                    .join('')
                : '<p class="meta-line" style="padding: 12px 0;">No teacher invitations sent.</p>'
            }
          </div>
        </section>

        <section class="stage-section" aria-labelledby="admin-private-seed-heading">
          <div class="stage-section-header">
            <h2 class="section-title" id="admin-private-seed-heading">Import Private Class Lesson JSON</h2>
          </div>
          <p class="meta-line" style="margin-bottom: 12px;">Publish validated private lesson definitions directly to protected Firestore storage so they never enter public builds or course registries.</p>
          <form class="pilot-form" id="admin-import-lesson-form">
            <div class="pilot-field">
              <label for="admin-lesson-json">Private lesson JSON definition</label>
              <textarea id="admin-lesson-json" name="lessonJson" required placeholder='{"resourceId":"...","unitId":"...","lessonNumber":"P1","canonicalTitle":"...","slides":[...]}'></textarea>
            </div>
            <div>
              <button type="submit" class="btn btn-primary btn-sm">Publish private lesson to Firestore</button>
            </div>
          </form>
        </section>
      </main>
    </div>
  `;
}

function wireWorkspaceEvents(ctx) {
  wirePortalSidebarDrawer(rootEl);
  wireFocusCardActions();
  wireStreakHeatmapInteraction(rootEl);

  rootEl.querySelector('#pilot-refresh-classes')?.addEventListener('click', () => loadWorkspace(ctx.user));
  rootEl.querySelector('[data-mobile-refresh]')?.addEventListener('click', () => loadWorkspace(ctx.user));

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => signOutPilot());
  rootEl.querySelector('[data-mobile-signout]')?.addEventListener('click', () => signOutPilot());

  rootEl.querySelectorAll('[data-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.pilotTab;
      render();
    });
  });

  rootEl.querySelectorAll('[data-mobile-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.mobilePilotTab;
      render();
    });
  });

  rootEl.querySelectorAll('[data-student-top-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.studentTopNav;
      ui.studentTab = target === 'practice' ? 'practice' : 'overview';
      applyStudentTabLayout();
    });
  });

  rootEl.querySelector('[data-teacher-open-sandbox]')?.addEventListener('click', () => {
    openStudentPreviewSandbox(ui.selectedClassId);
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

function renderWorkspaceTopBar(ctx) {
  const displayName = ctx.user.displayName || ctx.emailLower;
  const studentClassNames = ui.studentClasses.map((c) => c.name).filter(Boolean).join(', ');

  let navHtml = '';
  let mobileLinksHtml = '';

  if (ctx.isTeacher) {
    navHtml = `
      <button type="button" class="top-nav-btn ${ui.activeTab === 'teacher' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'teacher'}" data-pilot-tab="teacher">My Teaching Classes</button>
      <button type="button" class="top-nav-btn ${ui.activeTab === 'bank' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'bank'}" data-pilot-tab="bank">Question Bank &amp; Review</button>
      ${ctx.isAdmin ? `<button type="button" class="top-nav-btn ${ui.activeTab === 'admin' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'admin'}" data-pilot-tab="admin">Admin Access &amp; Private Lessons</button>` : ''}
      <button type="button" class="top-nav-btn ${ui.activeTab === 'student' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'student'}" data-pilot-tab="student">Student View</button>
      <a class="top-nav-btn" href="./course.html">Course catalogue</a>
    `;
    mobileLinksHtml = `
      <button type="button" class="mobile-drawer-btn ${ui.activeTab === 'teacher' ? 'is-active' : ''}" data-mobile-pilot-tab="teacher">My Teaching Classes</button>
      <button type="button" class="mobile-drawer-btn ${ui.activeTab === 'bank' ? 'is-active' : ''}" data-mobile-pilot-tab="bank">Question Bank &amp; Review</button>
      ${ctx.isAdmin ? `<button type="button" class="mobile-drawer-btn ${ui.activeTab === 'admin' ? 'is-active' : ''}" data-mobile-pilot-tab="admin">Admin Access &amp; Private Lessons</button>` : ''}
      <button type="button" class="mobile-drawer-btn ${ui.activeTab === 'student' ? 'is-active' : ''}" data-mobile-pilot-tab="student">Student View</button>
      <a class="mobile-drawer-btn" href="./course.html">Course catalogue</a>
    `;
  } else {
    const onPractice = ui.studentTab === 'practice';
    navHtml = `
      <button type="button" class="top-nav-btn ${!onPractice ? 'is-active' : ''}" data-student-top-nav="overview">Dashboard</button>
      <button type="button" class="top-nav-btn ${onPractice ? 'is-active' : ''}" data-student-top-nav="practice">Spaced Practice</button>
      <a class="top-nav-btn" href="./course.html">Course catalogue</a>
    `;
    mobileLinksHtml = `
      <button type="button" class="mobile-drawer-btn ${!onPractice ? 'is-active' : ''}" data-student-top-nav="overview">Student Dashboard</button>
      <button type="button" class="mobile-drawer-btn ${onPractice ? 'is-active' : ''}" data-student-top-nav="practice">Spaced Practice</button>
      <a class="mobile-drawer-btn" href="./course.html">Course catalogue</a>
    `;
  }

  const rightHtml = `
    <button type="button" class="top-util-btn" id="pilot-refresh-classes">Refresh classes</button>
    <span class="top-divider" aria-hidden="true"></span>
    <span class="top-user-meta"><strong>${escapeHtml(displayName)}</strong> <span aria-hidden="true">·</span> <span>${escapeHtml(ctx.roleLabel)}</span>${studentClassNames ? ` <span aria-hidden="true">·</span> <span>${escapeHtml(studentClassNames)}</span>` : ''}</span>
    <button type="button" class="top-util-btn" id="pilot-signout">Sign out</button>
  `;

  const mobileFooterHtml = `
    <span>${escapeHtml(displayName)} · ${escapeHtml(ctx.roleLabel)}</span>
    <div style="display:flex;gap:14px;align-items:center;">
      <button type="button" class="top-util-btn" data-mobile-refresh>Refresh classes</button>
      <button type="button" class="top-util-btn" data-mobile-signout>Sign out</button>
    </div>
  `;

  return renderObsidianTopBar({
    homeHref: './course.html',
    homeAriaLabel: 'South Oakleigh College Year 8 Science home',
    programTitle: 'Year 8 Science',
    navHtml,
    rightHtml,
    mobileLinksHtml,
    mobileFooterHtml,
    clipId: 'socDiamondClipWorkspaceNav',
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

  let bodyHtml = '';
  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    bodyHtml = renderAdminWorkspace(ctx);
  } else if (ui.activeTab === 'bank' && ctx.isTeacher) {
    bodyHtml = `
      <div class="broadsheet broadsheet-single">
        <main class="main-stage">
          ${renderStatusBanner()}
          ${renderPendingInvitesSection(ctx)}
          <div id="teacher-question-bank-mount"></div>
        </main>
      </div>
    `;
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    bodyHtml = renderTeacherWorkspace(ctx);
  } else {
    bodyHtml = renderStudentWorkspace(ctx);
  }

  rootEl.innerHTML = `
    ${renderWorkspaceTopBar(ctx)}
    <div class="portal-workspace-body">
      ${bodyHtml}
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
