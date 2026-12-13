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
  renderSidebarCurriculumSection,
  getStoredPerspective,
  setStoredPerspective,
  setStoredStudentShellMode,
  clearStoredPerspective,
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
    onNavigateSection: (nextSec, opts = {}) => {
      if (['practice', 'arcade', 'mastery'].includes(nextSec)) {
        ui.studentTab = nextSec;
        applyStudentTabLayout({ userSwitch: true, masteryTab: opts.masteryTab || null });
      }
    },
  },
});
const teacherSandboxCtrl = createTeacherStudentSandboxController();
const questionBankCtrl = createQuestionBankReviewController();
let mountedBankEl = null;

const rootEl = document.getElementById('pilot-app');
const loginEntry = document.body.hasAttribute('data-login-entry');

const ui = {
  ctx: null,
  status: null, // { text, tone: 'ok' | 'error' | 'info' }
  authMode: 'signin', // 'signin' | 'register'
  activeTab: null, // 'student' | 'teacher' | 'admin'
  // Admin data
  adminTab: 'teachers', // 'teachers' | 'private-lessons'
  adminTeachers: [],
  adminInvites: [],
  // Teacher data
  teacherClasses: [],
  selectedClassId: null,
  teacherTab: 'desk', // 'desk' | 'lessons' | 'tests' | 'mastery' | 'misconceptions' | 'roster' | 'settings' | 'bank'
  teacherBankDirty: false,
  teacherClassMenuOpen: false,
  teacherCreateFormOpen: false,
  teacherLessonFilter: 'all', // 'all' | 'active' | 'scheduled' | 'withdrawn'
  teacherLessonSearch: '',
  teacherFormativeSummary: null,
  teacherPracticeSummary: null,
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
  selectedStudentClassId: null,
  studentClassMenuOpen: false,
  studentLessonFilter: 'all', // 'all' | 'due' | 'mastered'
  studentLessonSearch: '',
  studentTab: 'overview', // 'overview' | 'lessons' | 'practice' | 'arcade' | 'mastery' | 'tests'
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
  if (ui.ctx?.user?.uid) {
    setStoredPerspective(ui.ctx.user.uid, 'student');
  }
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
        if (
          !ui.selectedStudentClassId ||
          !ui.studentClasses.some((c) => getStudentClassId(c) === ui.selectedStudentClassId)
        ) {
          ui.selectedStudentClassId = getStudentClassId(ui.studentClasses[0]);
        }
        const hasRealStudentShell =
          !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
        setStoredStudentShellMode(ctx.user.uid, hasRealStudentShell ? 'enrolled' : 'sandbox');
      })
      .catch((err) => {
        ui.studentClasses = [];
        ui.studentAssignments = [];
        ui.selectedStudentClassId = null;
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

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => {
    clearStoredPerspective();
    signOutPilot();
  });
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

function getStudentClassId(cls) {
  return cls?.id || cls?.classId || null;
}

function getActiveStudentClass() {
  if (!ui.studentClasses.length) return null;
  if (ui.selectedStudentClassId) {
    const match = ui.studentClasses.find((c) => getStudentClassId(c) === ui.selectedStudentClassId);
    if (match) return match;
  }
  return ui.studentClasses[0];
}

function getVisibleStudentAssignments() {
  const active = getActiveStudentClass();
  const activeId = getStudentClassId(active);
  if (ui.studentClasses.length > 1 && activeId) {
    return ui.studentAssignments.filter((a) => a.classId === activeId);
  }
  return ui.studentAssignments;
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
  return (
    scLessons.find((l) => String(l.lessonId || '').toLowerCase() === rid) ||
    null
  );
}

function renderNavIcon(name) {
  switch (name) {
    case 'overview':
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
    default:
      return '';
  }
}

function renderStudentLeftRail(ctx) {
  const isTeacher = Boolean(ctx?.isTeacher);
  const activeClass = getActiveStudentClass();
  const activeClassId = getStudentClassId(activeClass);
  const visibleAssignments = getVisibleStudentAssignments();
  const sum = ui.formativeSummary || {};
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

      <nav class="sn-rail-nav" role="tablist" aria-label="Student workspace sections">
        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'overview' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'overview' ? 'true' : 'false'}"
          data-student-tab="overview"
        >
          <span class="sn-rail-item-label">${renderNavIcon('overview')}<span>Overview</span></span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'lessons' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'lessons' ? 'true' : 'false'}"
          data-student-tab="lessons"
        >
          <span class="sn-rail-item-label">${renderNavIcon('lessons')}<span>Class Lessons</span></span>
          <span class="sn-rail-meta tabular-nums" data-rail-lessons-badge>${visibleAssignments.length}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'practice' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'practice' ? 'true' : 'false'}"
          data-student-tab="practice"
        >
          <span class="sn-rail-item-label">${renderNavIcon('practice')}<span>Spaced Practice</span></span>
          <span class="sn-rail-meta tabular-nums ${snap?.dueCount > 0 ? 'is-green' : ''}" data-rail-due-badge>${escapeHtml(dueText)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'arcade' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'arcade' ? 'true' : 'false'}"
          data-student-tab="arcade"
        >
          <span class="sn-rail-item-label">${renderNavIcon('arcade')}<span>Science Arcade</span></span>
          <span class="sn-rail-meta tabular-nums">9 games</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'mastery' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'mastery' ? 'true' : 'false'}"
          data-student-tab="mastery"
        >
          <span class="sn-rail-item-label">${renderNavIcon('mastery')}<span>Mastery &amp; Review</span></span>
          <span class="sn-rail-meta tabular-nums" data-rail-acc-badge>${escapeHtml(accText)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.studentTab === 'tests' ? 'is-active' : ''} ${sum.hasLiveOrWaiting ? 'is-live-tab' : ''}"
          role="tab"
          aria-selected="${ui.studentTab === 'tests' ? 'true' : 'false'}"
          data-student-tab="tests"
        >
          <span class="sn-rail-item-label">${renderNavIcon('tests')}<span>Formative Tests</span></span>
          <span class="sn-rail-meta tabular-nums ${sum.hasLiveOrWaiting ? 'is-ochre' : ''}" data-rail-tests-badge>${escapeHtml(testBadgeText)}</span>
        </button>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref: './course.html',
        unitHubHref: './elements-and-compounds/',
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

function renderOverviewKpisInner() {
  const snap = ui.practiceSnapshot;
  const hasClass = ui.studentClasses.length > 0;
  if (!hasClass) {
    return `
      <div class="sn-kpi-cell">
        <div class="kicker">Due Today</div>
        <div class="sn-kpi-val tabular-nums">—</div>
        <div class="sn-kpi-sub">Join a class to start</div>
      </div>
      <div class="sn-kpi-cell">
        <div class="kicker">Science Accuracy</div>
        <div class="sn-kpi-val tabular-nums">—</div>
        <div class="sn-kpi-sub">Tracked from your reviews</div>
      </div>
      <div class="sn-kpi-cell">
        <div class="kicker">Sub-Skills Mastered</div>
        <div class="sn-kpi-val tabular-nums">0 / 0</div>
        <div class="sn-kpi-sub">Elements &amp; Compounds</div>
      </div>
    `;
  }

  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div class="sn-kpi-cell">
        <div class="kicker">Due Today</div>
        <div class="sn-kpi-val tabular-nums">…</div>
        <div class="sn-kpi-sub">Checking review queue</div>
      </div>
      <div class="sn-kpi-cell">
        <div class="kicker">Science Accuracy</div>
        <div class="sn-kpi-val tabular-nums">…</div>
        <div class="sn-kpi-sub">Loading history</div>
      </div>
      <div class="sn-kpi-cell">
        <div class="kicker">Sub-Skills Mastered</div>
        <div class="sn-kpi-val tabular-nums">…</div>
        <div class="sn-kpi-sub">Calculating progress</div>
      </div>
    `;
  }

  const sci = snap.summary?.science || {};
  const accText = sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}%`;
  const dueVal = snap.bankEnabled ? snap.dueCount : '—';
  const totalSub = Number(snap.totalSubSkills || 0);
  const masteredSub = Number(snap.masteredSubSkills || 0);
  const pct = totalSub > 0 ? Math.round((masteredSub / totalSub) * 100) : 0;
  const heatmap = computePracticeActivityHeatmap({
    progressDoc: snap.progress || null,
    nowMs: snap.nowMs || Date.now(),
    days: 21,
  });

  return `
    <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="practice">
      <div class="kicker">Due Today</div>
      <div class="sn-kpi-val tabular-nums ${snap.dueCount > 0 ? 'is-green' : ''}">${escapeHtml(String(dueVal))}</div>
      <div class="sn-kpi-sub tabular-nums">
        ${snap.bankEnabled ? `${snap.needsRevisionCount || 0} missed · ${snap.newCount || 0} new ready` : 'Practice paused by teacher'}
      </div>
    </button>

    <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="mastery">
      <div class="kicker">Science Accuracy</div>
      <div class="sn-kpi-val tabular-nums">${escapeHtml(accText)}</div>
      <div class="sn-kpi-sub tabular-nums">${sci.totalAnswered || 0} reviews · ${heatmap.streakDays || 0}d streak</div>
    </button>

    <button type="button" class="sn-kpi-cell sn-kpi-btn" data-goto-student-tab="mastery">
      <div class="kicker">Sub-Skills Mastered</div>
      <div class="sn-kpi-val tabular-nums">${masteredSub} <span class="sn-kpi-denom">/ ${totalSub}</span></div>
      <div class="sn-progress-track" aria-hidden="true">
        <div class="sn-progress-fill" style="width: ${pct}%;"></div>
      </div>
      <div class="sn-kpi-sub tabular-nums">${pct}% of unit criteria</div>
    </button>
  `;
}

function renderFocusLessonCard() {
  const assignments = getVisibleStudentAssignments();
  if (assignments.length === 0) {
    return `
      <article class="sn-card sn-card-obsidian-rule" data-focus-lesson>
        <div>
          <div class="kicker">Latest Class Lesson</div>
          <h3 class="sn-card-title">Browse Unit Slideshows</h3>
          <p class="sn-card-desc">No class lessons are assigned yet. Explore published lessons anytime in the Course Catalogue.</p>
        </div>
        <div class="sn-card-actions">
          <a class="btn btn-primary btn-sm" href="./course.html">Browse Unit Catalogue &rarr;</a>
        </div>
      </article>
    `;
  }

  const nextLesson = assignments[0];
  const isPrivate = nextLesson.resourceVisibility === 'private';
  const query = new URLSearchParams({ classId: nextLesson.classId, assignmentId: nextLesson.assignmentId });
  const href = './class-lesson.html?' + query;
  const worksheet = !isPrivate && publicLessonHref(nextLesson.unitId, nextLesson.resourceId, 'worksheetHref');
  const scheduleNote = nextLesson.releaseAt
    ? `Released ${formatMelbourneDateTime(nextLesson.releaseAt)}`
    : 'Available now';

  return `
    <article class="sn-card sn-card-obsidian-rule" data-focus-lesson>
      <div>
        <div class="kicker">Latest Class Lesson · ${escapeHtml(nextLesson.className)}</div>
        <h3 class="sn-card-title">${escapeHtml(nextLesson.classTitle)}</h3>
        <p class="sn-card-desc">${isPrivate ? 'Private class lesson' : 'Course lesson'} · ${escapeHtml(scheduleNote)}</p>
      </div>
      <div class="sn-card-actions">
        <a class="btn btn-primary btn-sm" href="${escapeHtml(href)}">Open Slideshow &rarr;</a>
        ${worksheet ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(href + '&resource=worksheet')}">Worksheet</a>` : ''}
      </div>
    </article>
  `;
}

function renderFocusPracticeInner() {
  const snap = ui.practiceSnapshot;
  if (ui.studentClasses.length === 0) {
    return `
      <div>
        <div class="kicker">Daily Retrieval Queue</div>
        <h3 class="sn-card-title">Join a class to start</h3>
        <p class="sn-card-desc">Accept a class invitation to unlock daily spaced repetition and the Science Arcade.</p>
      </div>
    `;
  }
  if (!snap || (snap.loading && !snap.bank)) {
    return `
      <div>
        <div class="kicker">Daily Retrieval Queue</div>
        <h3 class="sn-card-title">Loading due queue…</h3>
        <p class="sn-card-desc">Checking your review schedule and missed-question queue.</p>
      </div>
    `;
  }
  if (!snap.bankEnabled) {
    return `
      <div>
        <div class="kicker">Daily Retrieval Queue · Paused</div>
        <h3 class="sn-card-title">Practice paused</h3>
        <p class="sn-card-desc">Your teacher has currently paused spaced practice for this class.</p>
      </div>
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
  `;
}

function renderOverviewNeedsAttentionInner() {
  const snap = ui.practiceSnapshot;
  if (ui.studentClasses.length === 0 || !snap || !snap.bankEnabled) {
    return '';
  }

  const nextSc = snap.nextRecommendedSc;
  const missedEntries = Array.isArray(snap.needsRevisionEntries) ? snap.needsRevisionEntries : [];
  const focusTips = Array.isArray(snap.summary?.science?.topMisconceptions)
    ? snap.summary.science.topMisconceptions.slice(0, 2)
    : [];

  if (!nextSc && missedEntries.length === 0 && focusTips.length === 0) {
    return `
      <div class="sn-section-head">
        <h2 class="section-title">Needs Attention</h2>
      </div>
      <div class="sn-attention-empty">
        <p class="meta-line">All enabled Success Criteria are caught up and no missed items need repair right now.</p>
        <button type="button" class="text-action" data-goto-student-tab="mastery">Inspect Mastery Checklist &rarr;</button>
      </div>
    `;
  }

  const nextScCode = nextSc?.scId ? String(nextSc.scId).toUpperCase() : 'SC';
  const nextScTitle = nextSc
    ? `Lesson ${nextSc.lessonNumber} · ${nextScCode} — ${nextSc.label || ''}`
    : '';

  return `
    <div class="sn-section-head">
      <h2 class="section-title">Needs Attention</h2>
      <button type="button" class="text-action" data-goto-student-tab="mastery">Open Mastery &amp; Review &rarr;</button>
    </div>

    <div class="sn-attention-stack">
      ${
        nextSc
          ? `<div class="sn-attention-row sn-attention-sc">
              <div class="sn-attention-main">
                <div class="kicker">Next Recommended Success Criterion</div>
                <div class="sn-attention-title">${escapeHtml(nextScTitle)}</div>
                <div class="sn-attention-meta tabular-nums">${nextSc.masteredSubSkills}/${nextSc.totalSubSkills} sub-skills mastered${nextSc.dueSubSkills > 0 ? ` · ${nextSc.dueSubSkills} due now` : ''}</div>
              </div>
              <button
                type="button"
                class="btn btn-outline btn-sm"
                data-overview-practice-sc="${escapeHtml(nextSc.lessonId)}::${escapeHtml(nextSc.scId)}"
                data-overview-practice-label="${escapeHtml(nextScTitle)}"
              >Practise this SC &rarr;</button>
            </div>`
          : ''
      }

      ${
        missedEntries.length > 0
          ? `<div class="sn-attention-block">
              <div class="sn-attention-block-head">
                <div class="kicker" style="color: var(--soc-maroon);">● Missed &amp; Lapsed Questions (${snap.needsRevisionCount})</div>
                <button type="button" class="text-action" data-focus-start-revision>Revise All Missed &rarr;</button>
              </div>
              <div class="sn-attention-list">
                ${missedEntries
                  .map((entry) => {
                    const snippet =
                      String(entry.lastPrompt || entry.skill?.label || entry.item?.itemId || 'Review item').slice(0, 110);
                    const lessonTag = entry.lessonNumber ? `Lesson ${entry.lessonNumber}` : entry.lessonId || '';
                    const scTag = entry.scLabel || (entry.scId ? String(entry.scId).toUpperCase() : '');
                    const itemId = entry.item?.itemId || '';
                    return `
                      <div class="sn-attention-item">
                        <div class="sn-attention-item-copy">
                          <span class="sn-attention-item-prompt">${escapeHtml(snippet)}</span>
                          <span class="sn-attention-item-meta">${escapeHtml(lessonTag)}${scTag ? ` · ${escapeHtml(scTag)}` : ''}</span>
                        </div>
                        <button
                          type="button"
                          class="text-action"
                          data-overview-revise-item="${escapeHtml(itemId)}"
                        >Revise &rarr;</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        focusTips.length > 0
          ? `<div class="sn-attention-tips">
              ${focusTips
                .map(
                  (tip) => `
                  <div class="sn-focus-tip-row">
                    <span class="sn-focus-tip-dot" aria-hidden="true">●</span>
                    <div>
                      <div class="sn-focus-tip-title">${escapeHtml(tip.title || 'Focus area')} <span class="mono tabular-nums">(${tip.count}×)</span></div>
                      ${tip.tip ? `<p class="sn-focus-tip-body">${escapeHtml(tip.tip)}</p>` : ''}
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
          : ''
      }
    </div>
  `;
}

function renderStudentLessonsListInner() {
  const assignments = getVisibleStudentAssignments();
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

function wireFocusCardActions() {
  rootEl?.querySelectorAll('[data-focus-open-lessons]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'lessons';
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  rootEl?.querySelectorAll('[data-goto-student-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.gotoStudentTab;
      if (!target) return;
      ui.studentTab = target;
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  rootEl?.querySelectorAll('[data-focus-start-plain], [data-overview-start-practice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startPlain();
    });
  });
  rootEl?.querySelectorAll('[data-focus-open-arcade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'arcade';
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  rootEl?.querySelectorAll('[data-focus-start-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'arcade';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startGame();
    });
  });
  rootEl?.querySelectorAll('[data-focus-start-revision]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startRevision();
    });
  });
  rootEl?.querySelectorAll('[data-overview-practice-sc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [lessonId, scId] = String(btn.dataset.overviewPracticeSc || '').split('::');
      if (!lessonId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startPlain({
        lessonId,
        scId: scId || null,
        focusLabel: btn.dataset.overviewPracticeLabel || `${lessonId} ${scId}`,
      });
    });
  });
  rootEl?.querySelectorAll('[data-overview-revise-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemId = btn.dataset.overviewReviseItem;
      if (!itemId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startRevision({
        itemIds: [itemId],
        focusLabel: 'Targeted question revision (practice only)',
      });
    });
  });
}

function wireLessonListActions() {
  rootEl?.querySelectorAll('[data-student-practise-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lessonId = btn.dataset.studentPractiseLesson;
      if (!lessonId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl.startPlain({
        lessonId,
        focusLabel: btn.dataset.studentPractiseLabel || lessonId,
      });
    });
  });
}

function updatePracticeSidebarAndFocus() {
  if (!rootEl) return;
  const snap = ui.practiceSnapshot;
  const sci = snap?.summary?.science || {};

  const streakHost = rootEl.querySelector('[data-portal-streak-host]');
  if (streakHost) {
    const heatmap = computePracticeActivityHeatmap({
      progressDoc: snap?.progress || null,
      nowMs: snap?.nowMs || Date.now(),
      days: 21,
    });
    streakHost.innerHTML = renderStreakHeatmapWidget(heatmap, {
      title: '21-Day Activity',
      compact: true,
    });
    wireStreakHeatmapInteraction(streakHost);
  }

  const dueBadge = rootEl.querySelector('[data-rail-due-badge]');
  if (dueBadge) {
    const txt =
      snap && snap.bankEnabled
        ? snap.dueCount > 0
          ? `${snap.dueCount} due`
          : snap.newCount > 0
            ? `${snap.newCount} new`
            : 'Caught up'
        : '—';
    dueBadge.textContent = txt;
    dueBadge.classList.toggle('is-green', Boolean(snap?.bankEnabled && snap?.dueCount > 0));
  }

  const accBadge = rootEl.querySelector('[data-rail-acc-badge]');
  if (accBadge) {
    accBadge.textContent =
      sci.accuracyPct === null || sci.accuracyPct === undefined ? '—' : `${sci.accuracyPct}%`;
  }

  const kpiSlot = rootEl.querySelector('#student-overview-kpis');
  if (kpiSlot) {
    kpiSlot.innerHTML = renderOverviewKpisInner();
  }

  const focusPracticeSlot = rootEl.querySelector('#student-focus-practice-slot');
  if (focusPracticeSlot) {
    focusPracticeSlot.innerHTML = renderFocusPracticeInner();
  }

  const attentionSlot = rootEl.querySelector('#student-needs-attention-slot');
  if (attentionSlot) {
    const html = renderOverviewNeedsAttentionInner();
    attentionSlot.innerHTML = html;
    attentionSlot.hidden = !html;
  }

  const lessonsSlot = rootEl.querySelector('#student-lessons-list');
  if (lessonsSlot) {
    lessonsSlot.innerHTML = renderStudentLessonsListInner();
    wireLessonListActions();
  }

  wireFocusCardActions();
}

function applyStudentTabLayout({ userSwitch = false, masteryTab = null } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.pilot-student-stage');
  if (!stage) return;

  const validTabs = ['overview', 'lessons', 'practice', 'arcade', 'mastery', 'tests'];
  const tab = validTabs.includes(ui.studentTab) ? ui.studentTab : 'overview';
  ui.studentTab = tab;
  const sum = ui.formativeSummary || {};
  const pinnedTop = Boolean(sum.shouldPinTop);

  rootEl.querySelectorAll('[data-student-tab]').forEach((btn) => {
    const id = btn.dataset.studentTab;
    const active = id === tab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.classList.toggle('is-active', active);
    if (id === 'tests') {
      btn.classList.toggle('is-live-tab', Boolean(sum.hasLiveOrWaiting));
    }
  });

  const testsBadge = rootEl.querySelector('[data-rail-tests-badge]');
  if (testsBadge) {
    testsBadge.textContent = sum.hasLiveOrWaiting
      ? '● LIVE'
      : sum.totalTests > 0
        ? String(sum.totalTests)
        : 'None';
    testsBadge.classList.toggle('is-ochre', Boolean(sum.hasLiveOrWaiting));
  }

  const overviewEl = stage.querySelector('#student-overview-panel');
  const formativeEl = stage.querySelector('#student-formative-mount');
  const practiceEl = stage.querySelector('#student-practice-mount');
  const lessonsEl = stage.querySelector('#student-work-section');

  const isOverview = tab === 'overview';
  const isPracticeFamily = tab === 'practice' || tab === 'arcade' || tab === 'mastery';

  if (overviewEl) {
    overviewEl.hidden = !isOverview;
    overviewEl.style.order = pinnedTop ? '2' : '1';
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
    lessonsEl.hidden = tab !== 'lessons';
    lessonsEl.style.order = '2';
  }

  if (practiceEl) {
    practiceEl.hidden = !isPracticeFamily;
    practiceEl.style.order = '2';
  }

  if (isPracticeFamily) {
    const currentSnap = studentPracticeCtrl.getSnapshot();
    const needsSync = userSwitch || masteryTab || currentSnap?.section !== tab;
    if (needsSync) {
      studentPracticeCtrl.setSection(tab, {
        resetActive: Boolean(userSwitch),
        masteryTab: masteryTab || null,
      });
    }
  }

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function renderStudentWorkspace(ctx) {
  const isTeacher = Boolean(ctx?.isTeacher);
  const sandboxHtml = isTeacher
    ? '<section class="stage-section sp-sandbox-card" id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>'
    : '';

  if (isTeacher && ui.studentClasses.length === 0 && ui.studentAssignments.length === 0) {
    return `
      ${renderStatusBanner() ? `<div class="sn-stage-inner" style="padding-bottom:0;">${renderStatusBanner()}</div>` : ''}
      ${renderPendingInvitesSection(ctx) ? `<div class="sn-stage-inner" style="padding-bottom:0;">${renderPendingInvitesSection(ctx)}</div>` : ''}
      <section id="teacher-student-sandbox-mount" aria-label="Student Preview Sandbox"></section>
    `;
  }

  const rawName = String(ctx?.user?.displayName || ctx?.emailLower?.split('@')[0] || 'Student').trim();
  const firstName = rawName.split(/\s+/)[0] || rawName;
  const activeClass = getActiveStudentClass();
  const visibleAssignments = getVisibleStudentAssignments();
  const dateLabel = formatEditorialDate(ui.practiceSnapshot?.nowMs || Date.now());
  const attentionHtml = renderOverviewNeedsAttentionInner();

  return `
    <div class="sn-workspace-shell">
      <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>
      ${renderStudentLeftRail(ctx)}

      <main class="sn-main-stage">
        <div class="sn-stage-inner">
          ${renderStatusBanner()}
          ${renderPendingInvitesSection(ctx)}
          ${sandboxHtml}

          <div class="pilot-student-stage">
            <section class="stage-section" id="student-formative-mount" data-student-panel="formative" aria-labelledby="student-formative-heading"></section>

            <section class="sn-overview-panel" id="student-overview-panel" data-student-panel="overview">
              <header class="sn-page-head">
                <div class="sn-page-head-copy">
                  <div class="kicker">${activeClass ? `${escapeHtml(activeClass.name)} · ` : ''}Elements &amp; Compounds</div>
                  <h1 class="sn-page-title">${escapeHtml(getGreetingPrefix())}, ${escapeHtml(firstName)}.</h1>
                  <p class="sn-page-sub">
                    ${activeClass?.teacherName ? `Teacher: ${escapeHtml(activeClass.teacherName)} · ` : ''}${escapeHtml(dateLabel)}
                  </p>
                </div>
                ${
                  ui.studentClasses.length > 0
                    ? `<button type="button" class="btn btn-green" data-overview-start-practice>Start Daily Practice &rarr;</button>`
                    : `<a class="btn btn-primary" href="./course.html">Browse Catalogue &rarr;</a>`
                }
              </header>

              <div class="sn-kpi-strip" id="student-overview-kpis" aria-label="Study snapshot">
                ${renderOverviewKpisInner()}
              </div>

              <section class="sn-section" aria-label="Continue Learning">
                <div class="sn-section-head">
                  <h2 class="section-title">Continue Learning</h2>
                  ${
                    visibleAssignments.length > 0
                      ? `<button type="button" class="text-action" data-focus-open-lessons>All ${visibleAssignments.length} ${visibleAssignments.length === 1 ? 'lesson' : 'lessons'} &rarr;</button>`
                      : ''
                  }
                </div>
                <div class="sn-continue-grid">
                  ${renderFocusLessonCard()}
                  <article class="sn-card sn-card-green-rule" id="student-focus-practice-slot" data-focus-practice aria-label="Spaced practice focus">
                    ${renderFocusPracticeInner()}
                  </article>
                </div>
              </section>

              <section class="sn-section" id="student-needs-attention-slot" aria-label="Needs Attention" ${attentionHtml ? '' : 'hidden'}>
                ${attentionHtml}
              </section>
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
                ${renderStudentLessonsListInner()}
              </div>
            </section>

            <section class="stage-section sn-practice-panel" id="student-practice-mount" data-student-panel="practice" aria-labelledby="student-practice-heading" hidden></section>
          </div>
        </div>
      </main>
    </div>
  `;
}

function renderTeacherNavIcon(name) {
  switch (name) {
    case 'desk':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="5" height="5" /><rect x="9" y="2" width="5" height="5" /><rect x="2" y="9" width="5" height="5" /><rect x="9" y="9" width="5" height="5" /></svg>`;
    case 'lessons':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 3.5h4.5a1.5 1.5 0 0 1 1.5 1.5v8.5H2.5V3.5Z" /><path d="M13.5 3.5H9A1.5 1.5 0 0 0 7.5 5v8.5h6V3.5Z" /></svg>`;
    case 'tests':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="2.5" width="10" height="11" /><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" /></svg>`;
    case 'mastery':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 12.5h11" /><path d="M4 10l2.8-3 2.4 1.8L12.5 4.5" /></svg>`;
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

function getTeacherAssignmentState(a) {
  if (a.status === 'withdrawn') return 'withdrawn';
  const releaseDate = toDateValue(a.releaseAt);
  if (releaseDate && releaseDate.getTime() > Date.now()) return 'scheduled';
  return 'active';
}

function renderTeacherLeftRail(ctx) {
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

function renderTeacherDeskInner() {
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
                 <button type="button" class="btn btn-outline btn-sm" data-goto-teacher-tab="lessons">Manage Pacing</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-goto-teacher-tab="lessons">Assign Lesson &rarr;</button>`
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

    <div class="tcd-split-grid" style="margin-top: 22px;">
      <section class="tcd-panel-box" aria-label="Class retrieval snapshot and watchlist">
        <div class="stage-section-header" style="margin-bottom: 12px;">
          <div>
            <div class="kicker">Retrieval Diagnostics · Plain vs. Arcade Separated</div>
            <h2 class="section-title">Class Retrieval Snapshot</h2>
          </div>
          <button type="button" class="text-action" data-goto-teacher-tab="mastery">Full Analytics &rarr;</button>
        </div>

        <div class="sn-kpi-strip" style="margin-bottom: 16px;">
          <div class="sn-kpi-cell">
            <div class="kicker">Class Science %</div>
            <div class="sn-kpi-val tabular-nums">${spSum.classSciPct === null || spSum.classSciPct === undefined ? '—' : `${spSum.classSciPct}%`}</div>
            <div class="sn-kpi-sub tabular-nums">${spSum.classSciCorrect || 0}/${spSum.classSciTotal || 0} checks · ${spSum.classDueTotal || 0} due</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="kicker">Plain vs. Game %</div>
            <div class="sn-kpi-val tabular-nums" style="font-size: 1.3rem;">
              ${spSum.plainAccuracyPct === null || spSum.plainAccuracyPct === undefined ? '—' : `${spSum.plainAccuracyPct}%`}
              <span class="sn-kpi-denom">/ ${spSum.gameSciAccuracyPct === null || spSum.gameSciAccuracyPct === undefined ? '—' : `${spSum.gameSciAccuracyPct}%`}</span>
            </div>
            <div class="sn-kpi-sub">Plain recall vs. Arcade science</div>
          </div>
          <div class="sn-kpi-cell">
            <div class="kicker">Arcade Activity</div>
            <div class="sn-kpi-val tabular-nums">${spSum.totalGamesPlayed || 0}</div>
            <div class="sn-kpi-sub tabular-nums">runs · Best ${spSum.topGameScore || 0} pts</div>
          </div>
        </div>

        <div class="tcd-watchlist-head">
          <div class="kicker">Priority Support Watchlist</div>
          <button type="button" class="text-action text-action-muted" data-goto-teacher-tab="mastery">By Student / By Question &rarr;</button>
        </div>
        ${
          watchlist.length === 0
            ? '<p class="pilot-muted" style="margin-top: 8px;">No students currently flagged for low accuracy (&lt;65%) or overdue review backlogs.</p>'
            : `<div class="list-table" style="margin-top: 8px;">
                ${watchlist
                  .map(
                    (st) => `
                  <div class="list-row">
                    <div>
                      <div class="list-row-title">${escapeHtml(st.displayName)}</div>
                      <div class="list-row-meta tabular-nums">
                        Accuracy: ${st.accuracyPct === null ? '—' : `${st.accuracyPct}%`} · ${st.dueCount} due${st.topMisc ? ` · Watch: ${escapeHtml(st.topMisc)}` : st.weakestSkill ? ` · Weakest: ${escapeHtml(st.weakestSkill)}` : ''}
                      </div>
                    </div>
                    <button type="button" class="pilot-btn pilot-btn-sm" data-desk-inspect-student="${escapeHtml(st.studentUid)}">Inspect &rarr;</button>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </section>

      <section class="tcd-panel-box" aria-label="Cohort status ledger">
        <div class="stage-section-header" style="margin-bottom: 12px;">
          <div>
            <div class="kicker">Class Setup &amp; Health</div>
            <h2 class="section-title">Cohort Status Ledger</h2>
          </div>
        </div>

        <div class="kv-list">
          <div class="kv-row">
            <span class="kv-key">Enrolled Students</span>
            <span class="kv-val mono tabular-nums">
              ${activeMembers.length}
              <button type="button" class="text-action" style="margin-left: 8px;" data-goto-teacher-tab="roster">Roster</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Pending Invitations</span>
            <span class="kv-val mono tabular-nums">${pendingClassInvites.length}</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Assigned Lessons</span>
            <span class="kv-val mono tabular-nums">
              ${activeAssignments.length} active${scheduledAssignments.length > 0 ? ` · ${scheduledAssignments.length} sched` : ''}
              <button type="button" class="text-action" style="margin-left: 8px;" data-goto-teacher-tab="lessons">Edit</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Practice Bank Skills</span>
            <span class="kv-val mono tabular-nums">
              ${spSum.totalSkillCount ? `${spSum.enabledSkillCount}/${spSum.totalSkillCount} active` : 'Loading…'}
              <button type="button" class="text-action" style="margin-left: 8px;" data-goto-teacher-tab="settings">Skills</button>
            </span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Bank Access</span>
            <span class="kv-val">${spSum.bankEnabled === false ? 'Paused for class' : 'Active for class'}</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderTeacherAssignmentsListInner() {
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

function updateTeacherRailBadgesAndDesk() {
  if (!rootEl || ui.activeTab !== 'teacher') return;
  const ftSum = ui.teacherFormativeSummary || {};
  const spSum = ui.teacherPracticeSummary || {};
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');

  const testsBadge = rootEl.querySelector('[data-teacher-rail-tests]');
  if (testsBadge) {
    testsBadge.textContent = ftSum.hasLiveOrWaiting
      ? '● LIVE'
      : ftSum.totalTests > 0
        ? String(ftSum.totalTests)
        : '0';
    testsBadge.classList.toggle('is-ochre', Boolean(ftSum.hasLiveOrWaiting));
  }
  const testsNavBtn = rootEl.querySelector('[data-teacher-tab="tests"]');
  if (testsNavBtn) {
    testsNavBtn.classList.toggle('is-live-tab', Boolean(ftSum.hasLiveOrWaiting));
  }

  const accBadge = rootEl.querySelector('[data-teacher-rail-acc]');
  if (accBadge) {
    accBadge.textContent =
      spSum.classSciPct === null || spSum.classSciPct === undefined ? '—' : `${spSum.classSciPct}%`;
  }
  const miscBadge = rootEl.querySelector('[data-teacher-rail-misc]');
  if (miscBadge) {
    const count = Number(spSum.misconceptionCount || 0);
    miscBadge.textContent = String(count);
    miscBadge.classList.toggle('is-maroon', count > 0);
  }
  const skillsBadge = rootEl.querySelector('[data-teacher-rail-skills]');
  if (skillsBadge && spSum.totalSkillCount > 0) {
    skillsBadge.textContent = `${spSum.enabledSkillCount}/${spSum.totalSkillCount}`;
  }
  const rosterBadge = rootEl.querySelector('[data-teacher-rail-roster]');
  if (rosterBadge) {
    rosterBadge.textContent = `${activeMembers.length}${pendingClassInvites.length > 0 ? ` · ${pendingClassInvites.length}` : ''}`;
  }

  const deskSlot = rootEl.querySelector('#teacher-desk-slot');
  if (deskSlot) {
    deskSlot.innerHTML = renderTeacherDeskInner();
    wireTeacherDeskActions();
  }
}

function wireTeacherDeskActions() {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-goto-teacher-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.gotoTeacherTab;
      if (!target) return;
      ui.teacherTab = target;
      applyTeacherTabLayout({ userSwitch: true });
    });
  });

  rootEl.querySelector('[data-desk-ft-new]')?.addEventListener('click', () => {
    ui.teacherTab = 'tests';
    applyTeacherTabLayout({ userSwitch: true });
    teacherFormativeCtrl.openNewTest();
  });

  rootEl.querySelectorAll('[data-desk-ft-monitor]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherTab = 'tests';
      applyTeacherTabLayout({ userSwitch: true });
      teacherFormativeCtrl.openTestMonitor(btn.dataset.deskFtMonitor);
    });
  });

  rootEl.querySelectorAll('[data-desk-ft-marking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherTab = 'tests';
      applyTeacherTabLayout({ userSwitch: true });
      teacherFormativeCtrl.openTestMarking(btn.dataset.deskFtMarking);
    });
  });

  rootEl.querySelectorAll('[data-desk-inspect-student]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.deskInspectStudent;
      ui.teacherTab = 'mastery';
      applyTeacherTabLayout({ userSwitch: true });
      teacherPracticeCtrl.setView('mastery', { inspectStudentUid: uid });
    });
  });
}

function mountTeacherClassControllers() {
  if (!rootEl || !ui.ctx?.isTeacher || ui.activeTab !== 'teacher') return;
  const ctx = ui.ctx;
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  teacherFormativeCtrl.mount({
    mountEl: rootEl.querySelector('#teacher-formative-mount'),
    uid: ctx.user.uid,
    isAdmin: ctx.isAdmin,
    classObj: activeClass,
    rosterMemberships: ui.rosterMemberships,
    onSummaryChange: (sum) => {
      ui.teacherFormativeSummary = sum;
      updateTeacherRailBadgesAndDesk();
    },
  });
  const practiceViewMode =
    ui.teacherTab === 'misconceptions' || ui.teacherTab === 'settings' ? ui.teacherTab : 'mastery';
  teacherPracticeCtrl.mount({
    mountEl: rootEl.querySelector('#teacher-practice-mount'),
    uid: ctx.user.uid,
    classObj: activeClass,
    rosterMemberships: ui.rosterMemberships,
    viewMode: practiceViewMode,
    onPreviewAsStudent: () => openStudentPreviewSandbox(activeClass?.id || null),
    onSummaryChange: (sum) => {
      ui.teacherPracticeSummary = sum;
      updateTeacherRailBadgesAndDesk();
    },
    onOpenSettings: (targetTab, inspectUid) => {
      ui.teacherTab = targetTab || 'mastery';
      applyTeacherTabLayout({ userSwitch: true, inspectStudentUid: inspectUid });
    },
  });
}

function applyTeacherTabLayout({ userSwitch = false, inspectStudentUid = undefined } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.tcd-teacher-stage');
  if (!stage) return;

  const validTabs = ['desk', 'lessons', 'tests', 'mastery', 'misconceptions', 'roster', 'settings', 'bank'];
  const tab = validTabs.includes(ui.teacherTab) ? ui.teacherTab : 'desk';
  ui.teacherTab = tab;

  rootEl.querySelectorAll('[data-teacher-tab]').forEach((btn) => {
    const active = btn.dataset.teacherTab === tab;
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    } else {
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    btn.classList.toggle('is-active', active);
  });

  const mainStage = rootEl.querySelector('.sn-main-stage');
  const stageInner = rootEl.querySelector('.sn-stage-inner');
  if (mainStage) mainStage.classList.toggle('tcd-main-stage-wide', tab === 'bank');
  if (stageInner) stageInner.classList.toggle('tcd-stage-wide', tab === 'bank');

  const cohortHead = rootEl.querySelector('.tcd-cohort-head');
  const emptyCard = rootEl.querySelector('.tcd-empty-class-card');
  if (cohortHead) cohortHead.hidden = tab === 'bank';
  if (emptyCard) emptyCard.hidden = tab === 'bank';

  const deskPanel = stage.querySelector('[data-teacher-panel="desk"]');
  const lessonsPanel = stage.querySelector('[data-teacher-panel="lessons"]');
  const testsPanel = stage.querySelector('[data-teacher-panel="tests"]');
  const practiceHubPanel = stage.querySelector('[data-teacher-panel="practice-hub"]');
  const rosterPanel = stage.querySelector('[data-teacher-panel="roster"]');
  const bankPanel = stage.querySelector('[data-teacher-panel="bank"]');

  if (deskPanel) deskPanel.hidden = tab !== 'desk';
  if (lessonsPanel) lessonsPanel.hidden = tab !== 'lessons';
  if (testsPanel) testsPanel.hidden = tab !== 'tests';
  if (rosterPanel) rosterPanel.hidden = tab !== 'roster';
  if (bankPanel) bankPanel.hidden = tab !== 'bank';

  const isPracticeHub = tab === 'mastery' || tab === 'misconceptions' || tab === 'settings';
  if (practiceHubPanel) practiceHubPanel.hidden = !isPracticeHub;
  if (isPracticeHub) {
    teacherPracticeCtrl.setView(tab, { inspectStudentUid });
  }

  if (tab === 'bank') {
    const bankMountEl = stage.querySelector('#teacher-question-bank-mount');
    if (bankMountEl && mountedBankEl !== bankMountEl && ui.ctx?.verified) {
      mountedBankEl = bankMountEl;
      questionBankCtrl.mount({
        mountEl: bankMountEl,
        uid: ui.ctx.user.uid,
        email: ui.ctx.emailLower,
        onPreviewAsStudent: () => openStudentPreviewSandbox(null),
        onBankChanged: () => {
          ui.teacherBankDirty = true;
        },
      });
    }
  } else if (ui.teacherBankDirty) {
    ui.teacherBankDirty = false;
    mountTeacherClassControllers();
    if (isPracticeHub) {
      teacherPracticeCtrl.setView(tab, { inspectStudentUid });
    }
  }

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function renderTeacherWorkspace(ctx) {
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
      ${renderTeacherLeftRail(ctx)}

      <main class="sn-main-stage ${isBankTab ? 'tcd-main-stage-wide' : ''}">
        <div class="sn-stage-inner ${isBankTab ? 'tcd-stage-wide' : ''}">
          ${renderStatusBanner()}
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
                    <div id="teacher-desk-slot">${renderTeacherDeskInner()}</div>
                  </section>

                  <section data-teacher-panel="lessons" aria-labelledby="assign-section-heading" hidden>
                    <div class="stage-section-header">
                      <div>
                        <div class="kicker">Unit Delivery &amp; Pacing</div>
                        <h2 class="section-title" id="assign-section-heading">Assigned Lessons &amp; Resources</h2>
                      </div>
                      <span class="meta-line mono tabular-nums">${ui.classAssignments.length} assigned</span>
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
                      ${renderTeacherAssignmentsListInner()}
                    </div>
                  </section>

                  <section data-teacher-panel="tests" aria-label="Formative Tests" hidden>
                    <div id="teacher-formative-mount"></div>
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

function renderAdminLeftRail(ctx) {
  const displayName = ctx?.user?.displayName || ctx?.emailLower || 'Admin';
  const pendingInvitesCount = ui.adminInvites.filter((i) => i.status === 'pending').length;
  const teachersBadge = `${ui.adminTeachers.length}${pendingInvitesCount > 0 ? ` · ${pendingInvitesCount}` : ''}`;
  const privateCount = ui.catalog.privateLessons.length;

  return `
    <aside class="sn-left-rail tcd-left-rail" id="adminLeftRail" data-portal-sidebar aria-label="Admin workspace navigation">
      <div class="sn-rail-mobile-head">
        <div>
          <div class="kicker">Staff Administration</div>
          <div class="sn-rail-mobile-name">${escapeHtml(displayName)}</div>
        </div>
        <button type="button" class="sn-rail-close-btn" data-portal-drawer-close aria-label="Close workspace menu">✕</button>
      </div>

      <div class="tcd-admin-identity-card">
        <span class="sn-class-switcher-kicker">
          <span>Verified Staff Admin</span>
        </span>
        <span class="sn-class-switcher-name">Admin Console</span>
        <span class="sn-class-switcher-sub">${escapeHtml(ctx.emailLower)}</span>
      </div>

      <nav class="sn-rail-nav tcd-rail-nav" role="tablist" aria-label="Admin workspace sections">
        <div class="tcd-rail-group-label">Administration</div>
        <button
          type="button"
          class="sn-rail-item ${ui.adminTab === 'teachers' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.adminTab === 'teachers' ? 'true' : 'false'}"
          data-admin-tab="teachers"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('roster')}<span>Teacher Access</span></span>
          <span class="sn-rail-meta tabular-nums">${escapeHtml(teachersBadge)}</span>
        </button>

        <button
          type="button"
          class="sn-rail-item ${ui.adminTab === 'private-lessons' ? 'is-active' : ''}"
          role="tab"
          aria-selected="${ui.adminTab === 'private-lessons' ? 'true' : 'false'}"
          data-admin-tab="private-lessons"
        >
          <span class="sn-rail-item-label">${renderTeacherNavIcon('lessons')}<span>Private Lessons</span></span>
          <span class="sn-rail-meta tabular-nums">${privateCount}</span>
        </button>
      </nav>

      ${renderSidebarCurriculumSection({
        courseHref: './course.html',
        unitHubHref: './elements-and-compounds/',
      })}

      <div class="sn-rail-mobile-util">
        <button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="teacher">Teacher View &rarr;</button>
        <button type="button" class="sn-rail-util-btn" data-mobile-pilot-tab="student">Student View &rarr;</button>
        <div class="sn-rail-util-row">
          <button type="button" class="sn-rail-util-btn" data-mobile-refresh>Refresh classes</button>
          <button type="button" class="sn-rail-util-btn" data-mobile-signout>Sign out</button>
        </div>
      </div>
    </aside>
  `;
}

function applyAdminTabLayout({ userSwitch = false } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.tcd-admin-stage');
  if (!stage) return;

  const validTabs = ['teachers', 'private-lessons'];
  const tab = validTabs.includes(ui.adminTab) ? ui.adminTab : 'teachers';
  ui.adminTab = tab;

  rootEl.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const active = btn.dataset.adminTab === tab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.classList.toggle('is-active', active);
  });

  const teachersPanel = stage.querySelector('[data-admin-panel="teachers"]');
  const privatePanel = stage.querySelector('[data-admin-panel="private-lessons"]');
  if (teachersPanel) teachersPanel.hidden = tab !== 'teachers';
  if (privatePanel) privatePanel.hidden = tab !== 'private-lessons';

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function renderAdminWorkspace(ctx) {
  return `
    <div class="sn-workspace-shell tcd-workspace-shell">
      <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>
      ${renderAdminLeftRail(ctx)}

      <main class="sn-main-stage">
        <div class="sn-stage-inner">
          ${renderStatusBanner()}
          ${renderPendingInvitesSection(ctx)}

          <header class="sn-page-head">
            <div class="sn-page-head-copy">
              <div class="kicker">Staff Administration · Verified Admin Only</div>
              <h1 class="sn-page-title">Admin View</h1>
              <p class="sn-page-sub">Manage verified teacher access and protected private master lessons.</p>
            </div>
            <div class="meta-line mono">${escapeHtml(ctx.emailLower)}</div>
          </header>

          <div class="tcd-admin-stage">
            <section class="stage-section" data-admin-panel="teachers" aria-labelledby="admin-teachers-heading" ${ui.adminTab === 'teachers' ? '' : 'hidden'}>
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

            <section class="stage-section" data-admin-panel="private-lessons" aria-labelledby="admin-private-seed-heading" ${ui.adminTab === 'private-lessons' ? '' : 'hidden'}>
              <div class="stage-section-header">
                <h2 class="section-title" id="admin-private-seed-heading">Import Private Class Lesson JSON</h2>
                <span class="meta-line mono tabular-nums">${ui.catalog.privateLessons.length} published</span>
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

              <h3 class="section-title" style="margin-top: 28px; margin-bottom: 10px;">Published Private Master Lessons</h3>
              <div class="list-table">
                ${
                  ui.catalog.privateLessons.length > 0
                    ? ui.catalog.privateLessons
                        .map(
                          (res, idx) => `
                      <div class="list-row">
                        <div class="list-row-index">${String(idx + 1).padStart(2, '0')}</div>
                        <div>
                          <div class="list-row-title">${escapeHtml(res.canonicalTitle)}</div>
                          <div class="list-row-meta mono">Lesson ${escapeHtml(res.lessonNumber)} · Unit: ${escapeHtml(res.unitId)} · ID: ${escapeHtml(res.resourceId)}</div>
                        </div>
                        <span class="meta-line mono">Private</span>
                      </div>`
                        )
                        .join('')
                    : '<p class="meta-line" style="padding: 12px 0;">No private master lessons published yet.</p>'
                }
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  `;
}

function wireTeacherAssignmentListActions() {
  const container = rootEl?.querySelector('#teacher-assignments-list');
  if (!container) return;

  container.querySelectorAll('[data-edit-assign]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = btn.dataset.editAssign;
      render();
    });
  });

  container.querySelectorAll('[data-cancel-assign-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = null;
      render();
    });
  });

  container.querySelectorAll('[data-edit-assign-form]').forEach((form) => {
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

  container.querySelectorAll('[data-withdraw-assign]').forEach((btn) => {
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

  container.querySelectorAll('[data-reactivate-assign]').forEach((btn) => {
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
}

function wireWorkspaceEvents(ctx) {
  wirePortalSidebarDrawer(rootEl);
  wireFocusCardActions();
  wireLessonListActions();
  wireStreakHeatmapInteraction(rootEl);

  rootEl.querySelector('#pilot-refresh-classes')?.addEventListener('click', () => loadWorkspace(ctx.user));
  rootEl.querySelector('[data-mobile-refresh]')?.addEventListener('click', () => loadWorkspace(ctx.user));

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => {
    clearStoredPerspective();
    signOutPilot();
  });
  rootEl.querySelector('[data-mobile-signout]')?.addEventListener('click', () => {
    clearStoredPerspective();
    signOutPilot();
  });

  rootEl.querySelectorAll('[data-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.pilotTab;
      if (ui.ctx?.user?.uid && ui.activeTab) {
        setStoredPerspective(ui.ctx.user.uid, ui.activeTab);
      }
      render();
    });
  });

  rootEl.querySelectorAll('[data-mobile-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.mobilePilotTab;
      if (ui.ctx?.user?.uid && ui.activeTab) {
        setStoredPerspective(ui.ctx.user.uid, ui.activeTab);
      }
      render();
    });
  });

  rootEl.querySelector('[data-teacher-open-sandbox]')?.addEventListener('click', () => {
    openStudentPreviewSandbox(ui.selectedClassId);
  });

  wireTeacherDeskActions();

  rootEl.querySelectorAll('[data-teacher-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherTab = btn.dataset.teacherTab || 'desk';
      applyTeacherTabLayout({ userSwitch: true });
    });
  });

  rootEl.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.adminTab = btn.dataset.adminTab || 'teachers';
      applyAdminTabLayout({ userSwitch: true });
    });
  });

  rootEl.querySelector('[data-teacher-class-toggle]')?.addEventListener('click', () => {
    ui.teacherClassMenuOpen = !ui.teacherClassMenuOpen;
    const toggleBtn = rootEl.querySelector('[data-teacher-class-toggle]');
    const drawerEl = rootEl.querySelector('[data-teacher-class-drawer]');
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-open', ui.teacherClassMenuOpen);
      toggleBtn.setAttribute('aria-expanded', ui.teacherClassMenuOpen ? 'true' : 'false');
      const chev = toggleBtn.querySelector('.sn-class-chevron');
      if (chev) chev.textContent = ui.teacherClassMenuOpen ? '▴' : '▾';
    }
    if (drawerEl) drawerEl.hidden = !ui.teacherClassMenuOpen;
  });

  rootEl.querySelector('[data-teacher-toggle-create-class]')?.addEventListener('click', () => {
    ui.teacherCreateFormOpen = !ui.teacherCreateFormOpen;
    const btn = rootEl.querySelector('[data-teacher-toggle-create-class]');
    const formEl = rootEl.querySelector('.tcd-drawer-create-form');
    if (btn) {
      btn.setAttribute('aria-expanded', ui.teacherCreateFormOpen ? 'true' : 'false');
      btn.textContent = ui.teacherCreateFormOpen ? 'Hide new class form' : '+ Create new class';
    }
    if (formEl) formEl.hidden = !ui.teacherCreateFormOpen;
  });

  rootEl.querySelectorAll('[data-teacher-lesson-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherLessonFilter = btn.dataset.teacherLessonFilter || 'all';
      rootEl.querySelectorAll('[data-teacher-lesson-filter]').forEach((b) => {
        const isAct = b.dataset.teacherLessonFilter === ui.teacherLessonFilter;
        b.classList.toggle('is-active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });
      const slot = rootEl.querySelector('#teacher-assignments-list');
      if (slot) {
        slot.innerHTML = renderTeacherAssignmentsListInner();
        wireTeacherAssignmentListActions();
      }
    });
  });

  rootEl.querySelector('#teacher-lesson-search')?.addEventListener('input', (e) => {
    ui.teacherLessonSearch = e.target.value || '';
    const slot = rootEl.querySelector('#teacher-assignments-list');
    if (slot) {
      slot.innerHTML = renderTeacherAssignmentsListInner();
      wireTeacherAssignmentListActions();
    }
  });

  rootEl.querySelectorAll('[data-student-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = btn.dataset.studentTab || 'overview';
      applyStudentTabLayout({ userSwitch: true });
    });
  });

  rootEl.querySelector('[data-student-class-toggle]')?.addEventListener('click', () => {
    ui.studentClassMenuOpen = !ui.studentClassMenuOpen;
    const toggleBtn = rootEl.querySelector('[data-student-class-toggle]');
    const drawerEl = rootEl.querySelector('[data-student-class-drawer]');
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-open', ui.studentClassMenuOpen);
      toggleBtn.setAttribute('aria-expanded', ui.studentClassMenuOpen ? 'true' : 'false');
      const chev = toggleBtn.querySelector('.sn-class-chevron');
      if (chev) chev.textContent = ui.studentClassMenuOpen ? '▴' : '▾';
    }
    if (drawerEl) {
      drawerEl.hidden = !ui.studentClassMenuOpen;
    }
  });

  rootEl.querySelectorAll('[data-student-switch-class]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextClassId = btn.dataset.studentSwitchClass;
      if (!nextClassId || nextClassId === ui.selectedStudentClassId) {
        ui.studentClassMenuOpen = false;
        const drawerEl = rootEl.querySelector('[data-student-class-drawer]');
        if (drawerEl) drawerEl.hidden = true;
        return;
      }
      ui.selectedStudentClassId = nextClassId;
      ui.studentClassMenuOpen = false;
      studentPracticeCtrl.setSelectedClass(nextClassId);
      render();
    });
  });

  rootEl.querySelectorAll('[data-lesson-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentLessonFilter = btn.dataset.lessonFilter || 'all';
      rootEl.querySelectorAll('[data-lesson-filter]').forEach((b) => {
        const isAct = b.dataset.lessonFilter === ui.studentLessonFilter;
        b.classList.toggle('is-active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });
      const slot = rootEl.querySelector('#student-lessons-list');
      if (slot) {
        slot.innerHTML = renderStudentLessonsListInner();
        wireLessonListActions();
      }
    });
  });

  rootEl.querySelector('#student-lesson-search')?.addEventListener('input', (e) => {
    ui.studentLessonSearch = e.target.value || '';
    const slot = rootEl.querySelector('#student-lessons-list');
    if (slot) {
      slot.innerHTML = renderStudentLessonsListInner();
      wireLessonListActions();
    }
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
      ui.teacherClassMenuOpen = false;
      ui.teacherCreateFormOpen = false;
      ui.teacherFormativeSummary = null;
      ui.teacherPracticeSummary = null;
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
      ui.teacherClassMenuOpen = false;
      ui.teacherCreateFormOpen = false;
      if (ui.teacherTab === 'bank') {
        ui.teacherTab = 'desk';
      }
      ui.teacherFormativeSummary = null;
      ui.teacherPracticeSummary = null;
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

  wireTeacherAssignmentListActions();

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
  const activeStudentClass = getActiveStudentClass();
  const activeClassName =
    ctx.isTeacher && ui.activeTab === 'teacher'
      ? (ui.teacherClasses.find((c) => c.id === ui.selectedClassId)?.name || '')
      : (activeStudentClass?.name || '');

  let navHtml = '';
  let mobileLinksHtml = '';
  const hasRealStudentShell =
    !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;

  if (ctx.isTeacher) {
    navHtml = `
      <button type="button" class="top-nav-btn ${ui.activeTab === 'teacher' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'teacher'}" data-pilot-tab="teacher">Teacher View</button>
      <button type="button" class="top-nav-btn ${ui.activeTab === 'student' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'student'}" data-pilot-tab="student">Student View</button>
      ${ctx.isAdmin ? `<button type="button" class="top-nav-btn ${ui.activeTab === 'admin' ? 'is-active' : ''}" role="tab" aria-selected="${ui.activeTab === 'admin'}" data-pilot-tab="admin">Admin View</button>` : ''}
    `;
    mobileLinksHtml = `
      <button type="button" class="mobile-drawer-btn ${ui.activeTab === 'teacher' ? 'is-active' : ''}" data-mobile-pilot-tab="teacher">Teacher View</button>
      <button type="button" class="mobile-drawer-btn ${ui.activeTab === 'student' ? 'is-active' : ''}" data-mobile-pilot-tab="student">Student View</button>
      ${ctx.isAdmin ? `<button type="button" class="mobile-drawer-btn ${ui.activeTab === 'admin' ? 'is-active' : ''}" data-mobile-pilot-tab="admin">Admin View</button>` : ''}
    `;
  }

  const rightHtml = `
    <button type="button" class="top-util-btn" id="pilot-refresh-classes">Refresh classes</button>
    <span class="top-divider" aria-hidden="true"></span>
    <span class="top-user-meta"><strong>${escapeHtml(displayName)}</strong> <span aria-hidden="true">·</span> <span>${escapeHtml(ctx.roleLabel)}</span>${activeClassName ? ` <span aria-hidden="true">·</span> <span>${escapeHtml(activeClassName)}</span>` : ''}</span>
    <button type="button" class="top-util-btn" id="pilot-signout">Sign out</button>
  `;

  const mobileFooterHtml = `
    <span>${escapeHtml(displayName)} · ${escapeHtml(ctx.roleLabel)}</span>
    <div style="display:flex;gap:14px;align-items:center;">
      <button type="button" class="top-util-btn" data-mobile-refresh>Refresh classes</button>
      <button type="button" class="top-util-btn" data-mobile-signout>Sign out</button>
    </div>
  `;

  const includeMobileDrawer = false;
  let drawerControlsId = 'studentLeftRail';
  if (ctx.isTeacher) {
    if (ui.activeTab === 'admin' && ctx.isAdmin) {
      drawerControlsId = 'adminLeftRail';
    } else if (ui.activeTab === 'student') {
      drawerControlsId = hasRealStudentShell ? 'studentLeftRail' : 'sandboxLeftRail';
    } else {
      drawerControlsId = 'teacherLeftRail';
    }
  }

  return renderObsidianTopBar({
    homeHref: './course.html',
    homeAriaLabel: 'South Oakleigh College Year 8 Science home',
    programTitle: 'Year 8 Science',
    navHtml,
    rightHtml,
    mobileLinksHtml,
    mobileFooterHtml,
    clipId: 'socDiamondClipWorkspaceNav',
    includeMobileDrawer,
    drawerControlsId,
  });
}

function render() {
  if (!rootEl) return;
  const ctx = ui.ctx;
  if (!ctx || !ctx.user) {
    document.body.classList.remove('is-student-notebook');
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
    document.body.classList.remove('is-student-notebook');
    teacherFormativeCtrl.destroy();
    studentFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
    renderUnverifiedView(ctx.user);
    return;
  }

  mountedBankEl = null;

  let bodyHtml = '';
  const isLabNotebookView = true;
  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    bodyHtml = renderAdminWorkspace(ctx);
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    bodyHtml = renderTeacherWorkspace(ctx);
  } else {
    bodyHtml = renderStudentWorkspace(ctx);
  }

  document.body.classList.toggle('is-student-notebook', isLabNotebookView);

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
    applyAdminTabLayout({ userSwitch: false });
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    studentFormativeCtrl.destroy();
    studentPracticeCtrl.destroy();
    teacherSandboxCtrl.destroy();
    questionBankCtrl.destroy();
    ui.teacherBankDirty = false;
    mountTeacherClassControllers();
    applyTeacherTabLayout({ userSwitch: false });
    updateTeacherRailBadgesAndDesk();
  } else {
    teacherFormativeCtrl.destroy();
    teacherPracticeCtrl.destroy();
    questionBankCtrl.destroy();
    const hasRealStudentShell =
      !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
    setStoredStudentShellMode(ctx.user.uid, hasRealStudentShell ? 'enrolled' : 'sandbox');
    if (ctx.isTeacher) {
      const preferredScope = ui.sandboxPreferredScope;
      ui.sandboxPreferredScope = null;
      const sandboxSection = ['practice', 'arcade', 'mastery'].includes(ui.studentTab)
        ? ui.studentTab
        : null;
      teacherSandboxCtrl.mount({
        mountEl: rootEl.querySelector('#teacher-student-sandbox-mount'),
        uid: ctx.user.uid,
        teacherClasses: ui.teacherClasses,
        preferredScope,
        section: sandboxSection,
        compact: hasRealStudentShell,
        onSectionChange: (nextSec) => {
          ui.studentTab = nextSec;
        },
        onNavigateTeacher: () => {
          ui.activeTab = 'teacher';
          if (ctx?.user?.uid) setStoredPerspective(ctx.user.uid, 'teacher');
          render();
        },
        onNavigateAdmin: ctx.isAdmin
          ? () => {
              ui.activeTab = 'admin';
              if (ctx?.user?.uid) setStoredPerspective(ctx.user.uid, 'admin');
              render();
            }
          : null,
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
          if (changed) applyStudentTabLayout({ userSwitch: false });
        },
        onOpenTestsTab: () => {
          ui.studentTab = 'tests';
          applyStudentTabLayout({ userSwitch: true });
        },
      });
    } else {
      studentFormativeCtrl.destroy();
    }
    if (practiceMount) {
      const activeStudentClassId = getStudentClassId(getActiveStudentClass());
      const practiceSec = ['practice', 'arcade', 'mastery'].includes(ui.studentTab)
        ? ui.studentTab
        : 'practice';
      studentPracticeCtrl.mount({
        mountEl: practiceMount,
        uid: ctx.user.uid,
        classes: ui.studentClasses,
        selectedClassId: activeStudentClassId,
        section: practiceSec,
      });
    } else {
      studentPracticeCtrl.destroy();
    }
    applyStudentTabLayout({ userSwitch: false });
    updatePracticeSidebarAndFocus();
  }
}

async function openWorkspace(user) {
  const isNewUser = ui.ctx?.user?.uid !== user?.uid;
  if (isNewUser) {
    ui.ctx = null;
    ui.selectedClassId = null;
    ui.teacherClasses = [];
    ui.teacherTab = 'desk';
    ui.teacherBankDirty = false;
    ui.teacherClassMenuOpen = false;
    ui.teacherCreateFormOpen = false;
    ui.teacherLessonFilter = 'all';
    ui.teacherLessonSearch = '';
    ui.teacherFormativeSummary = null;
    ui.teacherPracticeSummary = null;
    ui.rosterMemberships = [];
    ui.rosterInvites = [];
    ui.classAssignments = [];
    ui.adminTab = 'teachers';
    ui.adminTeachers = [];
    ui.adminInvites = [];
    ui.catalog = { publicLessons: [], privateLessons: [] };
    ui.studentClasses = [];
    ui.studentAssignments = [];
    ui.selectedStudentClassId = null;
    ui.studentClassMenuOpen = false;
    ui.studentLessonFilter = 'all';
    ui.studentLessonSearch = '';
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
    const loginSearch = window.location.search || '';
    window.location.replace(`./my-classes.html${loginSearch}`);
    return true;
  }

  const params = new URLSearchParams(window.location.search);
  const requestedView = params.get('view');
  const requestedTab = params.get('tab');
  const resolvedView =
    requestedView === 'admin' && ui.ctx.isAdmin
      ? 'admin'
      : requestedView === 'student' && ui.ctx.verified
        ? 'student'
        : requestedView === 'teacher' && ui.ctx.isTeacher
          ? 'teacher'
          : null;

  if (resolvedView) {
    ui.activeTab = resolvedView;
  } else if (
    isNewUser ||
    !ui.activeTab ||
    (ui.activeTab === 'admin' && !ui.ctx.isAdmin) ||
    (ui.activeTab === 'teacher' && !ui.ctx.isTeacher)
  ) {
    const storedView = ui.ctx.verified ? getStoredPerspective(ui.ctx.user?.uid) : null;
    if (storedView === 'admin' && ui.ctx.isAdmin) {
      ui.activeTab = 'admin';
    } else if (storedView === 'teacher' && ui.ctx.isTeacher) {
      ui.activeTab = 'teacher';
    } else if (storedView === 'student' && ui.ctx.verified) {
      ui.activeTab = 'student';
    } else {
      ui.activeTab = ui.ctx.isTeacher ? 'teacher' : 'student';
    }
  }

  if (ui.ctx.verified && ui.ctx.user?.uid && ui.activeTab) {
    setStoredPerspective(ui.ctx.user.uid, ui.activeTab);
  }

  if (requestedTab) {
    const validTeacherTabs = ['desk', 'lessons', 'tests', 'mastery', 'misconceptions', 'roster', 'settings', 'bank'];
    const validStudentTabs = ['overview', 'lessons', 'practice', 'arcade', 'mastery', 'tests'];
    const validAdminTabs = ['teachers', 'private-lessons'];
    if (ui.activeTab === 'teacher' && validTeacherTabs.includes(requestedTab)) {
      ui.teacherTab = requestedTab;
    } else if (ui.activeTab === 'student' && validStudentTabs.includes(requestedTab)) {
      ui.studentTab = requestedTab;
    } else if (ui.activeTab === 'admin' && validAdminTabs.includes(requestedTab)) {
      ui.adminTab = requestedTab;
    }
  }

  if (ui.ctx.verified && (params.has('view') || params.has('tab'))) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('view');
    nextUrl.searchParams.delete('tab');
    window.history.replaceState(null, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
  }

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
