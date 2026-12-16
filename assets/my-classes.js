import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  onPilotAuthChanged,
  normalizeEmail,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  requestPasswordReset,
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
  assignResourceToClass,
  saveCourseLessonVisibility,
  updateAssignmentSettings,
  withdrawAssignment,
  claimStudentInvite,
  loadStudentWork,
} from './pilot-service.js';
import { loadClassLessonLogs } from './lesson-observations-service.js';
import { invalidateUnitBankCache } from './question-bank-service.js';
import { computePracticeActivityHeatmap, getMelbourneIsoWeekKey } from './practice-heatmap.js';
import { summarizeClassReactor } from './spaced-practice-engine.js';
import { loadClassGoalContributions } from './spaced-practice-service.js';
import {
  renderStreakHeatmapWidget,
  wireStreakHeatmapInteraction,
  wirePortalSidebarDrawer,
  getStoredPerspective,
  setStoredPerspective,
  setStoredStudentShellMode,
  clearStoredPerspective,
  resolveSafeReturnTo,
} from './portal-shell.js';
import {
  renderStatusBannerHtml,
  renderSignedOutMarkup,
  renderUnverifiedMarkup,
  renderWorkspaceTopBar,
} from './my-classes-auth-views.js';
import {
  getStudentClassId,
  getActiveStudentClass,
  getVisibleStudentAssignments,
  renderStudentDeskFromUi,
  renderStudentLessonsListInner,
  renderStudentWorkspace,
} from './my-classes-student-views.js';
import {
  getTeacherAssignmentState,
  renderTeacherDeskInner,
  renderTeacherRosterListsInner,
  renderTeacherWorkspace,
} from './my-classes-teacher-views.js';
import { renderAdminWorkspace } from './my-classes-admin-views.js';

let teacherFormativeCtrl = null;
let studentFormativeCtrl = null;
let teacherPracticeCtrl = null;
let studentPracticeCtrl = null;
let teacherSandboxCtrl = null;
let questionBankCtrl = null;
let teacherTimelineCtrl = null;
let teacherReportsCtrl = null;
let studentTimelineCtrl = null;
let teacherLiveGamesCtrl = null;
let studentLiveGamesCtrl = null;
let mountedBankEl = null;

const controllerPromises = {
  teacherFormative: null,
  studentFormative: null,
  teacherPractice: null,
  studentPractice: null,
  teacherSandbox: null,
  questionBank: null,
  teacherTimeline: null,
  teacherReports: null,
  studentTimeline: null,
  teacherLiveGames: null,
  studentLiveGames: null,
};

function ensureTeacherFormativeCtrl() {
  if (teacherFormativeCtrl) return Promise.resolve(teacherFormativeCtrl);
  if (!controllerPromises.teacherFormative) {
    controllerPromises.teacherFormative = import('./formative-test-teacher-ui.js').then((m) => {
      teacherFormativeCtrl = m.createTeacherFormativeController();
      return teacherFormativeCtrl;
    });
  }
  return controllerPromises.teacherFormative;
}

function ensureTeacherPracticeCtrl() {
  if (teacherPracticeCtrl) return Promise.resolve(teacherPracticeCtrl);
  if (!controllerPromises.teacherPractice) {
    controllerPromises.teacherPractice = import('./spaced-practice-teacher-ui.js').then((m) => {
      teacherPracticeCtrl = m.createTeacherSpacedPracticeController();
      return teacherPracticeCtrl;
    });
  }
  return controllerPromises.teacherPractice;
}

function ensureStudentFormativeCtrl() {
  if (studentFormativeCtrl) return Promise.resolve(studentFormativeCtrl);
  if (!controllerPromises.studentFormative) {
    controllerPromises.studentFormative = import('./formative-test-student-ui.js').then((m) => {
      studentFormativeCtrl = m.createStudentFormativeController();
      return studentFormativeCtrl;
    });
  }
  return controllerPromises.studentFormative;
}

function ensureStudentPracticeCtrl() {
  if (studentPracticeCtrl) return Promise.resolve(studentPracticeCtrl);
  if (!controllerPromises.studentPractice) {
    controllerPromises.studentPractice = import('./spaced-practice-student-ui.js').then((m) => {
      studentPracticeCtrl = m.createStudentSpacedPracticeController({
        adapter: {
          onStateChange: (snapshot) => {
            ui.practiceSnapshot = snapshot;
            maybeConsumePendingReviseItems(snapshot);
            void refreshClassReactorForActiveClass({ forceRefresh: false });
            updatePracticeSidebarAndFocus();
          },
          onGoalContribSynced: () => {
            void refreshClassReactorForActiveClass({ forceRefresh: true });
          },
          onNavigateSection: (nextSec, opts = {}) => {
            if (['practice', 'arcade', 'mastery'].includes(nextSec)) {
              ui.studentTab = nextSec;
              applyStudentTabLayout({ userSwitch: true, masteryTab: opts.masteryTab || null });
            }
          },
        },
      });
      return studentPracticeCtrl;
    });
  }
  return controllerPromises.studentPractice;
}

function ensureTeacherSandboxCtrl() {
  if (teacherSandboxCtrl) return Promise.resolve(teacherSandboxCtrl);
  if (!controllerPromises.teacherSandbox) {
    controllerPromises.teacherSandbox = import('./spaced-practice-sandbox-ui.js').then((m) => {
      teacherSandboxCtrl = m.createTeacherStudentSandboxController();
      return teacherSandboxCtrl;
    });
  }
  return controllerPromises.teacherSandbox;
}

function ensureQuestionBankCtrl() {
  if (questionBankCtrl) return Promise.resolve(questionBankCtrl);
  if (!controllerPromises.questionBank) {
    controllerPromises.questionBank = import('./question-bank-review-ui.js').then((m) => {
      questionBankCtrl = m.createQuestionBankReviewController();
      return questionBankCtrl;
    });
  }
  return controllerPromises.questionBank;
}

function ensureTeacherTimelineCtrl() {
  if (teacherTimelineCtrl) return Promise.resolve(teacherTimelineCtrl);
  if (!controllerPromises.teacherTimeline) {
    controllerPromises.teacherTimeline = import('./timeline-teacher-ui.js').then((m) => {
      teacherTimelineCtrl = m.createTeacherTimelineController();
      return teacherTimelineCtrl;
    });
  }
  return controllerPromises.teacherTimeline;
}

function ensureStudentTimelineCtrl() {
  if (studentTimelineCtrl) return Promise.resolve(studentTimelineCtrl);
  if (!controllerPromises.studentTimeline) {
    controllerPromises.studentTimeline = import('./timeline-student-ui.js').then((m) => {
      studentTimelineCtrl = m.createStudentTimelineController();
      return studentTimelineCtrl;
    });
  }
  return controllerPromises.studentTimeline;
}

function ensureTeacherReportsCtrl() {
  if (teacherReportsCtrl) return Promise.resolve(teacherReportsCtrl);
  if (!controllerPromises.teacherReports) {
    controllerPromises.teacherReports = import('./teacher-reports-ui.js').then((m) => {
      teacherReportsCtrl = m.createTeacherReportsController();
      return teacherReportsCtrl;
    });
  }
  return controllerPromises.teacherReports;
}

function ensureTeacherLiveGamesCtrl() {
  if (teacherLiveGamesCtrl) return Promise.resolve(teacherLiveGamesCtrl);
  if (!controllerPromises.teacherLiveGames) {
    controllerPromises.teacherLiveGames = import('./live-game-teacher-ui.js').then((m) => {
      teacherLiveGamesCtrl = m.createTeacherLiveGameController();
      return teacherLiveGamesCtrl;
    });
  }
  return controllerPromises.teacherLiveGames;
}

function ensureStudentLiveGamesCtrl() {
  if (studentLiveGamesCtrl) return Promise.resolve(studentLiveGamesCtrl);
  if (!controllerPromises.studentLiveGames) {
    controllerPromises.studentLiveGames = import('./live-game-student-ui.js').then((m) => {
      studentLiveGamesCtrl = m.createStudentLiveGameController();
      return studentLiveGamesCtrl;
    });
  }
  return controllerPromises.studentLiveGames;
}

async function ensureActiveViewControllers(tabOverride = null) {
  const ctx = ui.ctx;
  if (!ctx || !ctx.verified) return;
  const targetTab = tabOverride || ui.activeTab;
  const loads = [];
  if (targetTab === 'teacher' && ctx.isTeacher) {
    loads.push(ensureTeacherFormativeCtrl(), ensureTeacherPracticeCtrl(), ensureTeacherLiveGamesCtrl());
    if (ui.teacherTab === 'bank') {
      loads.push(ensureQuestionBankCtrl());
    }
    if (ui.teacherTab === 'timeline') {
      loads.push(ensureTeacherTimelineCtrl());
    }
    if (ui.teacherTab === 'reports') {
      loads.push(ensureTeacherReportsCtrl());
    }
  } else if (targetTab === 'student' || (!ctx.isTeacher && targetTab !== 'admin')) {
    loads.push(ensureStudentFormativeCtrl(), ensureStudentPracticeCtrl());
    if (!ctx.isTeacher || ui.studentTab === 'live-games' || ui.pendingLiveJoinCode) {
      loads.push(ensureStudentLiveGamesCtrl());
    }
    if (ui.studentTab === 'timeline') {
      loads.push(ensureStudentTimelineCtrl());
    }
    if (ctx.isTeacher) {
      loads.push(ensureTeacherSandboxCtrl());
    }
  }
  if (loads.length > 0) {
    await Promise.all(loads);
  }
}

const rootEl = document.getElementById('pilot-app');
const loginEntry = document.body.hasAttribute('data-login-entry');

const ui = {
  ctx: null,
  status: null, // { text, tone: 'ok' | 'error' | 'info' }
  authMode: 'signin', // 'signin' | 'register' | 'reset'
  authEmailDraft: '',
  activeTab: null, // 'student' | 'teacher' | 'admin'
  // Admin data
  adminTab: 'teachers', // 'teachers' | 'private-lessons'
  adminTeachers: [],
  adminInvites: [],
  // Teacher data
  teacherClasses: [],
  selectedClassId: null,
  teacherTab: 'desk', // 'desk' | 'timeline' | 'tests' | 'bank' | 'practice-insights' | 'reports' | 'roster'
  teacherSubTab: 'student', // 'student' | 'question' | 'misconceptions' | 'settings'
  pendingTimelineReleasesDrawer: false,
  pendingTimelineReleasesMode: 'individual',
  pendingTimelineOpenLatestLog: false,
  timelineDrawerOpen: false,
  timelineDrawerMode: 'individual',
  teacherBankDirty: false,
  teacherClassMenuOpen: false,
  teacherCreateFormOpen: false,
  teacherFormativeSummary: null,
  teacherPracticeSummary: null,
  teacherLiveGamesSummary: null,
  rosterMemberships: [],
  rosterInvites: [],
  catalog: { publicLessons: [], privateLessons: [] },
  classAssignments: [],
  lessonLogs: [],
  editingMemberId: null,
  // Student data
  studentClasses: [],
  studentAssignments: [],
  selectedStudentClassId: null,
  studentClassMenuOpen: false,
  studentLessonFilter: 'all', // 'all' | 'due' | 'mastered'
  studentLessonSearch: '',
  studentTab: 'overview', // 'overview' | 'lessons' | 'timeline' | 'practice' | 'arcade' | 'mastery' | 'tests' | 'live-games'
  studentLiveGamesSummary: null,
  pendingLiveJoinCode: '',
  formativeSummary: {
    totalTests: 0,
    hasLiveOrWaiting: false,
    hasError: false,
    shouldPinTop: false,
  },
  practiceSnapshot: null,
  classReactor: null,
  _classReactorKey: '',
  pendingReviseItems: [],
  pendingReviseClassId: '',
  // Teacher Sandbox shortcut scope & mode
  sandboxPreferredScope: null,
  teacherStudentMode: 'enrolled', // 'enrolled' | 'sandbox'
};

const VALID_TEACHER_TABS = ['desk', 'timeline', 'tests', 'live-games', 'bank', 'practice-insights', 'reports', 'roster'];
const VALID_INSIGHT_SUBS = ['student', 'question', 'misconceptions', 'settings'];
const VALID_STUDENT_TABS = ['overview', 'lessons', 'timeline', 'practice', 'arcade', 'mastery', 'tests', 'live-games'];
const VALID_ADMIN_TABS = ['teachers', 'private-lessons'];

function normalizeTeacherRoute(rawTab, rawSub = '') {
  const cleanTab = String(rawTab || '').trim();
  const cleanSub = String(rawSub || '').trim();
  if (cleanTab === 'lessons') {
    return { tab: 'timeline', sub: null };
  }
  if (cleanTab === 'mastery') {
    return { tab: 'practice-insights', sub: VALID_INSIGHT_SUBS.includes(cleanSub) ? cleanSub : 'student' };
  }
  if (cleanTab === 'misconceptions') {
    return { tab: 'practice-insights', sub: 'misconceptions' };
  }
  if (cleanTab === 'settings') {
    return { tab: 'practice-insights', sub: 'settings' };
  }
  if (cleanTab === 'practice-insights') {
    return { tab: 'practice-insights', sub: VALID_INSIGHT_SUBS.includes(cleanSub) ? cleanSub : 'student' };
  }
  if (cleanTab === 'bank') {
    if (cleanSub === 'class-settings') {
      return { tab: 'practice-insights', sub: 'settings' };
    }
    return { tab: 'bank', sub: null };
  }
  if (VALID_TEACHER_TABS.includes(cleanTab)) {
    return { tab: cleanTab, sub: null };
  }
  return null;
}

function syncWorkspaceUrl({ replace = false } = {}) {
  if (loginEntry || !ui.ctx?.verified || typeof window === 'undefined' || !window.history) return;
  const view =
    ui.activeTab === 'admin' && ui.ctx.isAdmin
      ? 'admin'
      : ui.activeTab === 'teacher' && ui.ctx.isTeacher
        ? 'teacher'
        : 'student';

  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.delete('returnTo');
  nextUrl.searchParams.delete('view');
  nextUrl.searchParams.delete('tab');
  nextUrl.searchParams.delete('sub');
  nextUrl.searchParams.delete('drawer');
  nextUrl.searchParams.delete('liveCode');
  if (!ui.pendingReviseItems || ui.pendingReviseItems.length === 0) {
    nextUrl.searchParams.delete('reviseItems');
    nextUrl.searchParams.delete('classId');
  }

  nextUrl.searchParams.set('view', view);
  if (view === 'teacher') {
    const tab = VALID_TEACHER_TABS.includes(ui.teacherTab) ? ui.teacherTab : 'desk';
    nextUrl.searchParams.set('tab', tab);
    if (tab === 'practice-insights' && ui.teacherSubTab && ui.teacherSubTab !== 'student') {
      nextUrl.searchParams.set('sub', ui.teacherSubTab);
    } else if (tab === 'timeline' && (ui.timelineDrawerOpen || ui.pendingTimelineReleasesDrawer)) {
      nextUrl.searchParams.set('drawer', 'releases');
      const mode = ui.pendingTimelineReleasesDrawer ? ui.pendingTimelineReleasesMode : ui.timelineDrawerMode;
      if (mode === 'bulk') {
        nextUrl.searchParams.set('sub', 'bulk');
      }
    }
  } else if (view === 'student') {
    const tab = VALID_STUDENT_TABS.includes(ui.studentTab) ? ui.studentTab : 'overview';
    nextUrl.searchParams.set('tab', tab);
  } else if (view === 'admin') {
    const tab = VALID_ADMIN_TABS.includes(ui.adminTab) ? ui.adminTab : 'teachers';
    nextUrl.searchParams.set('tab', tab);
  }

  const nextHref = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
  const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextHref === currentHref) return;

  if (replace) {
    window.history.replaceState({ view, tab: nextUrl.searchParams.get('tab') }, '', nextHref);
  } else {
    window.history.pushState({ view, tab: nextUrl.searchParams.get('tab') }, '', nextHref);
  }
}

async function openStudentPreviewSandbox(preferredScope = null) {
  if (!ui.ctx?.isTeacher) return;
  ui.sandboxPreferredScope = preferredScope || null;
  ui.teacherStudentMode = 'sandbox';
  ui.activeTab = 'student';
  if (ui.ctx?.user?.uid) {
    setStoredPerspective(ui.ctx.user.uid, 'student');
  }
  await ensureActiveViewControllers('student');
  render();
  syncWorkspaceUrl({ replace: false });
  const el = rootEl?.querySelector('#teacher-student-sandbox-mount');
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setStatus(text, tone = 'info') {
  ui.status = text ? { text, tone } : null;
}

function updateStatusBannerInPlace() {
  if (!rootEl) return;
  const hosts = rootEl.querySelectorAll('[data-status-banner-host]');
  hosts.forEach((host) => {
    host.innerHTML = renderStatusBannerHtml(ui.status);
    host.hidden = !ui.status;
  });
}

function applyLoadedStudentWork(ctx, res) {
  ui.studentClasses = res.classes || [];
  ui.studentAssignments = res.assignments || [];
  if (
    ui.pendingReviseClassId &&
    ui.studentClasses.some((c) => getStudentClassId(c) === ui.pendingReviseClassId)
  ) {
    ui.selectedStudentClassId = ui.pendingReviseClassId;
  } else if (
    !ui.selectedStudentClassId ||
    !ui.studentClasses.some((c) => getStudentClassId(c) === ui.selectedStudentClassId)
  ) {
    ui.selectedStudentClassId = getStudentClassId(ui.studentClasses[0]);
  }
  const hasRealStudentShell =
    !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
  setStoredStudentShellMode(ctx.user.uid, hasRealStudentShell ? 'enrolled' : 'sandbox');
}

async function refreshWorkspaceData() {
  const ctx = ui.ctx;
  if (!ctx || !ctx.verified) return;

  if (!ui.activeTab) {
    ui.activeTab = ctx.isTeacher ? 'teacher' : 'student';
  }

  const tasks = [];

  const studentWorkTask = loadStudentWork(ctx.user.uid)
    .then((res) => {
      applyLoadedStudentWork(ctx, res);
    })
    .catch((err) => {
      ui.studentClasses = [];
      ui.studentAssignments = [];
      ui.selectedStudentClassId = null;
      if (!ctx.isTeacher || ui.activeTab === 'student') {
        setStatus('Could not load class assignments. Refresh to try again.', 'error');
      }
      console.warn('Could not load student assignments', err.code || 'unknown');
    })
    .finally(() => {
      if (ui._studentWorkPromise === studentWorkTask) {
        ui._studentWorkPromise = null;
      }
    });
  ui._studentWorkPromise = studentWorkTask;

  if (!ctx.isTeacher || ui.activeTab === 'student') {
    tasks.push(studentWorkTask);
  }

  if (ctx.isTeacher) {
    const teacherTask = Promise.all([
      listTeacherClasses(ctx.user.uid, ctx.isAdmin),
      listTeacherResourceCatalog(),
    ]).then(async ([classes, catalog]) => {
      ui.teacherClasses = classes;
      ui.catalog = catalog;

      if (!ui.selectedClassId || !classes.some((c) => c.id === ui.selectedClassId)) {
        ui.selectedClassId = classes[0]?.id || null;
      }

      if (ui.selectedClassId) {
        const activeClass = classes.find((c) => c.id === ui.selectedClassId);
        const [roster, assignments, logs] = await Promise.all([
          listClassRosterAndInvites(ui.selectedClassId, activeClass.teacherUid, ctx.isAdmin),
          listClassAssignments(ui.selectedClassId),
          loadClassLessonLogs(ui.selectedClassId).catch(() => []),
        ]);
        ui.rosterMemberships = roster.memberships;
        ui.rosterInvites = roster.invites;
        ui.classAssignments = assignments;
        ui.lessonLogs = Array.isArray(logs) ? logs : [];
      } else {
        ui.rosterMemberships = [];
        ui.rosterInvites = [];
        ui.classAssignments = [];
        ui.lessonLogs = [];
      }
    });
    tasks.push(teacherTask);
  }

  if (ctx.isAdmin) {
    const adminTask = listTeachersAndInvites()
      .then(({ teachers, invites }) => {
        ui.adminTeachers = teachers;
        ui.adminInvites = invites;
      })
      .catch((err) => {
        console.warn('Could not load admin teacher directory', err);
      })
      .finally(() => {
        if (ui._adminDirectoryPromise === adminTask) {
          ui._adminDirectoryPromise = null;
        }
      });
    ui._adminDirectoryPromise = adminTask;
    if (ui.activeTab === 'admin') {
      tasks.push(adminTask);
    }
  }

  await Promise.all(tasks);
}

function renderSignedOutView() {
  const isReg = ui.authMode === 'register';
  const isReset = ui.authMode === 'reset';
  rootEl.innerHTML = renderSignedOutMarkup({
    authMode: ui.authMode,
    status: ui.status,
    emailPrefill: ui.authEmailDraft,
  });

  wirePortalSidebarDrawer(rootEl);

  rootEl.querySelector('#pilot-google-signin')?.addEventListener('click', async () => {
    setStatus('Opening Google sign-in…');
    updateStatusBannerInPlace();
    try {
      await signInWithGoogle();
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Google sign-in did not complete.', 'error');
      updateStatusBannerInPlace();
    }
  });

  rootEl.querySelector('#pilot-auth-mode-toggle')?.addEventListener('click', () => {
    const emailInput = rootEl.querySelector('#pilot-auth-email');
    if (emailInput) ui.authEmailDraft = emailInput.value.trim();
    ui.authMode = isReg ? 'signin' : 'register';
    setStatus('');
    render();
  });

  rootEl.querySelector('#pilot-forgot-password-btn')?.addEventListener('click', () => {
    const emailInput = rootEl.querySelector('#pilot-auth-email');
    if (emailInput) ui.authEmailDraft = emailInput.value.trim();
    ui.authMode = 'reset';
    setStatus('');
    render();
    const resetEmailEl = rootEl.querySelector('#pilot-reset-email');
    if (resetEmailEl) resetEmailEl.focus();
  });

  rootEl.querySelector('#pilot-auth-back-signin')?.addEventListener('click', () => {
    const resetEmailInput = rootEl.querySelector('#pilot-reset-email');
    if (resetEmailInput) ui.authEmailDraft = resetEmailInput.value.trim();
    ui.authMode = 'signin';
    setStatus('');
    render();
  });

  if (isReset) {
    rootEl.querySelector('#pilot-reset-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const submitBtn = form.querySelector('button[type="submit"]');
      const email = String(form.email?.value || '').trim();
      ui.authEmailDraft = email;
      if (!email) {
        setStatus('Enter your account email address first.', 'error');
        updateStatusBannerInPlace();
        return;
      }
      if (submitBtn) submitBtn.disabled = true;
      setStatus('Sending password reset link…', 'info');
      updateStatusBannerInPlace();
      const neutralConfirmation =
        'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';
      try {
        await requestPasswordReset(email);
        setStatus(neutralConfirmation, 'ok');
      } catch (err) {
        if (err?.code === 'auth/user-not-found') {
          setStatus(neutralConfirmation, 'ok');
        } else if (err?.code === 'auth/invalid-email') {
          setStatus('Enter a valid email address.', 'error');
        } else if (err?.code === 'auth/too-many-requests') {
          setStatus('Too many reset requests. Wait a moment and try again.', 'error');
        } else {
          setStatus(err?.message || 'Could not send reset email. Please try again.', 'error');
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        updateStatusBannerInPlace();
      }
    });
    return;
  }

  rootEl.querySelector('#pilot-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = form.email.value.trim();
    ui.authEmailDraft = email;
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
      updateStatusBannerInPlace();
    }
  });
}

function renderUnverifiedView(user) {
  rootEl.innerHTML = renderUnverifiedMarkup({ user, status: ui.status });

  wirePortalSidebarDrawer(rootEl);

  rootEl.querySelector('#pilot-refresh-verify')?.addEventListener('click', async () => {
    try {
      const refreshed = await refreshAuthUser();
      if (await openWorkspace(refreshed)) return;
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
    updateStatusBannerInPlace();
  });

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => {
    handleWorkspaceSignOut();
  });
}

function handleWorkspaceSignOut() {
  ui.pendingLiveJoinCode = '';
  clearStoredPerspective();
  if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    url.searchParams.delete('tab');
    url.searchParams.delete('sub');
    url.searchParams.delete('drawer');
    url.searchParams.delete('liveCode');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }
  signOutPilot();
}

function wireFocusCardActions(scopeEl = rootEl) {
  if (!scopeEl) return;
  scopeEl.querySelectorAll('[data-focus-open-lessons]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'lessons';
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  scopeEl.querySelectorAll('[data-goto-student-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.gotoStudentTab;
      if (!target) return;
      ui.studentTab = target;
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  scopeEl.querySelectorAll('[data-focus-open-synthesis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'mastery';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.setSection?.('mastery', { resetActive: true, masteryTab: 'sc' });
      const gridEl = rootEl?.querySelector('[data-sp-element-grid]');
      gridEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
  });
  scopeEl.querySelectorAll('[data-focus-start-plain], [data-overview-start-practice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startPlain();
    });
  });
  scopeEl.querySelectorAll('[data-focus-open-arcade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'arcade';
      applyStudentTabLayout({ userSwitch: true });
    });
  });
  scopeEl.querySelectorAll('[data-focus-open-locker], [data-sp-open-locker]').forEach((btn) => {
    btn.addEventListener('click', () => {
      studentPracticeCtrl?.openLocker?.();
    });
  });
  scopeEl.querySelectorAll('[data-focus-start-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'arcade';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startGame();
    });
  });
  scopeEl.querySelectorAll('[data-focus-start-revision]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startRevision();
    });
  });
  scopeEl.querySelectorAll('[data-overview-practice-sc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [lessonId, scId] = String(btn.dataset.overviewPracticeSc || '').split('::');
      if (!lessonId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startPlain({
        lessonId,
        scId: scId || null,
        focusLabel: btn.dataset.overviewPracticeLabel || `${lessonId} ${scId}`,
      });
    });
  });
  scopeEl.querySelectorAll('[data-overview-revise-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemId = btn.dataset.overviewReviseItem;
      if (!itemId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startRevision({
        itemIds: [itemId],
        focusLabel: 'Targeted question revision (practice only)',
      });
    });
  });
  if (scopeEl !== rootEl) {
    scopeEl.querySelectorAll('[data-student-practise-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lessonId = btn.dataset.studentPractiseLesson;
        if (!lessonId) return;
        ui.studentTab = 'practice';
        applyStudentTabLayout({ userSwitch: false });
        studentPracticeCtrl?.startPlain({
          lessonId,
          focusLabel: btn.dataset.studentPractiseLabel || lessonId,
        });
      });
    });
  }
}

function wireLessonListActions() {
  rootEl?.querySelectorAll('[data-student-practise-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lessonId = btn.dataset.studentPractiseLesson;
      if (!lessonId) return;
      ui.studentTab = 'practice';
      applyStudentTabLayout({ userSwitch: false });
      studentPracticeCtrl?.startPlain({
        lessonId,
        focusLabel: btn.dataset.studentPractiseLabel || lessonId,
      });
    });
  });
}

function stripReviseParamsFromUrl() {
  if (typeof window === 'undefined' || !window.history || !window.location) return;
  try {
    const cleanUrl = new URL(window.location.href);
    if (!cleanUrl.searchParams.has('reviseItems') && !cleanUrl.searchParams.has('classId')) return;
    cleanUrl.searchParams.delete('reviseItems');
    cleanUrl.searchParams.delete('classId');
    window.history.replaceState(
      window.history.state,
      '',
      `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`
    );
  } catch {
    // Ignore history restrictions
  }
}

function maybeConsumePendingReviseItems(snapshot) {
  if (!Array.isArray(ui.pendingReviseItems) || ui.pendingReviseItems.length === 0) return;
  if (!snapshot || snapshot.loading || !snapshot.bankEnabled) return;
  const bankItems = Array.isArray(snapshot.bank?.items) ? snapshot.bank.items : [];
  if (bankItems.length === 0) return;

  if (
    ui.pendingReviseClassId &&
    ui.studentClasses.some((c) => getStudentClassId(c) === ui.pendingReviseClassId) &&
    snapshot.selectedClassId !== ui.pendingReviseClassId
  ) {
    return;
  }

  const requestedIds = [...ui.pendingReviseItems];
  ui.pendingReviseItems = [];
  ui.pendingReviseClassId = '';
  stripReviseParamsFromUrl();

  if (requestedIds.length === 0) return;

  ui.studentTab = 'practice';
  applyStudentTabLayout({ userSwitch: false });
  studentPracticeCtrl?.startRevision({
    itemIds: requestedIds,
    focusLabel: 'Live Match Repair',
  });
}

async function refreshClassReactorForActiveClass({ forceRefresh = false } = {}) {
  const activeClass = getActiveStudentClass(ui);
  const classId = getStudentClassId(activeClass);
  const snap = ui.practiceSnapshot;
  const classGoal = snap?.bank?.classGoal;

  if (
    !ui.ctx?.verified ||
    ui.studentClasses.length === 0 ||
    !classId ||
    !snap?.bankEnabled ||
    !classGoal?.enabled ||
    snap?.selectedClassId !== classId
  ) {
    if (ui.classReactor !== null || ui._classReactorKey) {
      ui.classReactor = null;
      ui._classReactorKey = '';
      const deskSlot = rootEl?.querySelector('#student-desk-slot');
      if (deskSlot) {
        deskSlot.innerHTML = renderStudentDeskFromUi(ui);
        wireFocusCardActions(deskSlot);
      }
    }
    return;
  }

  const weekKey = getMelbourneIsoWeekKey(snap.nowMs || Date.now());
  const requestKey = `${classId}::${weekKey}`;
  if (!forceRefresh && ui._classReactorKey === requestKey && ui.classReactor) {
    const updated = summarizeClassReactor({
      classGoal,
      contribDocs: ui._lastContribDocs || [],
      weekKey,
      currentStudentUid: ui.ctx.user.uid,
    });
    if (
      updated.targetReviews === ui.classReactor.targetReviews &&
      updated.rewardLabel === ui.classReactor.rewardLabel &&
      updated.totalReviews === ui.classReactor.totalReviews
    ) {
      return;
    }
  }

  const contribDocs = await loadClassGoalContributions(classId, { forceRefresh });
  const currentActiveId = getStudentClassId(getActiveStudentClass(ui));
  if (currentActiveId !== classId || !ui.practiceSnapshot?.bank?.classGoal?.enabled) return;

  const latestGoal = ui.practiceSnapshot.bank.classGoal;
  const latestWeekKey = getMelbourneIsoWeekKey(ui.practiceSnapshot.nowMs || Date.now());
  ui._lastContribDocs = Array.isArray(contribDocs) ? contribDocs : [];
  ui._classReactorKey = `${classId}::${latestWeekKey}`;
  ui.classReactor = summarizeClassReactor({
    classGoal: latestGoal,
    contribDocs: ui._lastContribDocs,
    weekKey: latestWeekKey,
    currentStudentUid: ui.ctx.user.uid,
  });

  const deskSlot = rootEl?.querySelector('#student-desk-slot');
  if (deskSlot) {
    deskSlot.innerHTML = renderStudentDeskFromUi(ui);
    wireFocusCardActions(deskSlot);
  }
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

  const lockerBadge = rootEl.querySelector('[data-rail-locker-badge]');
  if (lockerBadge) {
    const credits = Number(
      snap?.summary?.progression?.labCredits ?? snap?.progress?.progression?.labCredits ?? 0
    );
    lockerBadge.textContent = `✦ ${credits}`;
  }

  const deskSlot = rootEl.querySelector('#student-desk-slot');
  if (deskSlot) {
    deskSlot.innerHTML = renderStudentDeskFromUi(ui);
    wireFocusCardActions(deskSlot);
  }

  const lessonsSlot = rootEl.querySelector('#student-lessons-list');
  if (lessonsSlot) {
    lessonsSlot.innerHTML = renderStudentLessonsListInner(ui);
    wireLessonListActions();
  }
}

function applyStudentTabLayout({ userSwitch = false, masteryTab = null, skipUrlSync = false } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.pilot-student-stage');
  if (!stage) return;

  const tab = VALID_STUDENT_TABS.includes(ui.studentTab) ? ui.studentTab : 'overview';
  ui.studentTab = tab;
  if (!skipUrlSync) {
    syncWorkspaceUrl({ replace: !userSwitch });
  }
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
  const liveGamesEl = stage.querySelector('#student-live-games-mount');
  const timelineEl = stage.querySelector('#student-timeline-mount');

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
    studentFormativeCtrl?.setDisplayMode(tab === 'tests' || pinnedTop ? 'full' : 'pinned');
  }

  if (lessonsEl) {
    lessonsEl.hidden = tab !== 'lessons';
    lessonsEl.style.order = '2';
  }

  if (practiceEl) {
    practiceEl.hidden = !isPracticeFamily;
    practiceEl.style.order = '2';
  }

  if (liveGamesEl) {
    liveGamesEl.hidden = tab !== 'live-games';
    liveGamesEl.style.order = '2';
    if (tab === 'live-games' && ui.ctx?.verified) {
      if (studentLiveGamesCtrl) {
        if (ui.pendingLiveJoinCode) {
          studentLiveGamesCtrl.setPendingJoinCode(ui.pendingLiveJoinCode);
          ui.pendingLiveJoinCode = '';
        }
        studentLiveGamesCtrl.refreshLobbies();
      } else {
        liveGamesEl.innerHTML = `<div class="pilot-card"><p class="pilot-muted">Loading Live Games Arena…</p></div>`;
        ensureStudentLiveGamesCtrl()
          .then((ctrl) => {
            if (ui.studentTab !== 'live-games' || !rootEl?.contains(liveGamesEl) || !ui.ctx?.verified) return;
            ctrl.mount({
              mountEl: liveGamesEl,
              uid: ui.ctx.user.uid,
              displayName: ui.ctx.user.displayName || ui.ctx.emailLower?.split('@')[0] || 'Student',
              classes: ui.studentClasses,
              onSummaryChange: (lgSum) => {
                ui.studentLiveGamesSummary = lgSum;
                updateStudentLiveGamesBadge();
              },
            });
            if (ui.pendingLiveJoinCode) {
              ctrl.setPendingJoinCode(ui.pendingLiveJoinCode);
              ui.pendingLiveJoinCode = '';
            }
          })
          .catch((err) => {
            liveGamesEl.innerHTML = `<div class="pilot-card"><p class="pilot-status-msg" role="alert" data-tone="error">${escapeHtml(err?.message || 'Could not load Live Games.')}</p></div>`;
          });
      }
    }
  }

  if (timelineEl) {
    timelineEl.hidden = tab !== 'timeline';
    timelineEl.style.order = '2';
    if (tab === 'timeline') {
      const activeStudentClass = getActiveStudentClass(ui);
      const activeStudentClassId = getStudentClassId(activeStudentClass);
      const visibleAssignments = getVisibleStudentAssignments(ui);
      const mountOpts = {
        classId: activeStudentClassId,
        className: activeStudentClass?.name || '',
        assignments: visibleAssignments,
      };
      if (studentTimelineCtrl) {
        studentTimelineCtrl.mount(timelineEl, mountOpts);
      } else {
        timelineEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading yearly roadmap…</p></div>`;
        ensureStudentTimelineCtrl()
          .then((ctrl) => {
            if (ui.studentTab !== 'timeline' || !rootEl?.contains(timelineEl)) return;
            ctrl.mount(timelineEl, mountOpts);
          })
          .catch((err) => {
            timelineEl.innerHTML = `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(err?.message || 'Could not load yearly roadmap.')}</div>`;
          });
      }
    }
  }

  if (isPracticeFamily && studentPracticeCtrl) {
    const currentSnap = studentPracticeCtrl.getSnapshot();
    const needsSync = userSwitch || masteryTab || currentSnap?.section !== tab;
    if (needsSync) {
      studentPracticeCtrl.setSection(tab, {
        resetActive: Boolean(userSwitch),
        masteryTab: masteryTab || null,
      });
    }
  } else if (!isPracticeFamily && userSwitch && studentPracticeCtrl?.getSnapshot()?.view === 'arcade') {
    studentPracticeCtrl.setSection('practice', { resetActive: true });
  }

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function updateStudentLiveGamesBadge() {
  if (!rootEl || ui.activeTab !== 'student') return;
  const lgSum = ui.studentLiveGamesSummary || {};
  const badge = rootEl.querySelector('[data-rail-live-games-badge]');
  if (badge) {
    badge.textContent = lgSum.hasActiveLobbies ? '● LIVE' : 'Join';
    badge.classList.toggle('is-ochre', Boolean(lgSum.hasActiveLobbies));
  }
  const navBtn = rootEl.querySelector('[data-student-tab="live-games"]');
  if (navBtn) {
    navBtn.classList.toggle('is-live-tab', Boolean(lgSum.hasActiveLobbies));
  }
  const deskSlot = rootEl.querySelector('#student-desk-slot');
  if (deskSlot) {
    const hasBannerNow = Boolean(deskSlot.querySelector('[data-desk-live-game-banner]'));
    if (hasBannerNow !== Boolean(lgSum.hasActiveLobbies)) {
      deskSlot.innerHTML = renderStudentDeskFromUi(ui);
      wireFocusCardActions(deskSlot);
    }
  }
}

function updateTeacherRailBadgesAndDesk() {
  if (!rootEl || ui.activeTab !== 'teacher') return;
  const ftSum = ui.teacherFormativeSummary || {};
  const spSum = ui.teacherPracticeSummary || {};
  const lgSum = ui.teacherLiveGamesSummary || {};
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

  const liveGamesBadge = rootEl.querySelector('[data-teacher-rail-live-games]');
  if (liveGamesBadge) {
    liveGamesBadge.textContent = lgSum.hasLive
      ? '● LIVE'
      : lgSum.totalMatches > 0
        ? String(lgSum.totalMatches)
        : 'Host';
    liveGamesBadge.classList.toggle('is-ochre', Boolean(lgSum.hasLive));
  }
  const liveGamesNavBtn = rootEl.querySelector('[data-teacher-tab="live-games"]');
  if (liveGamesNavBtn) {
    liveGamesNavBtn.classList.toggle('is-live-tab', Boolean(lgSum.hasLive));
  }

  const accBadge = rootEl.querySelector('[data-teacher-rail-acc]');
  if (accBadge) {
    const miscCount = Number(spSum.misconceptionCount || 0);
    const accText =
      spSum.classSciPct === null || spSum.classSciPct === undefined ? '—' : `${spSum.classSciPct}%`;
    accBadge.textContent = miscCount > 0 && accText === '—' ? `${miscCount} flag${miscCount === 1 ? '' : 's'}` : accText;
    accBadge.classList.toggle('is-maroon', miscCount > 0);
  }
  const tlBadge = rootEl.querySelector('[data-teacher-rail-lessons]');
  if (tlBadge) {
    tlBadge.textContent = '4 Terms';
  }
  const reportsBadge = rootEl.querySelector('[data-teacher-rail-reports]');
  if (reportsBadge) {
    const logsCount = Array.isArray(ui.lessonLogs) ? ui.lessonLogs.length : 0;
    reportsBadge.textContent = `${logsCount} ${logsCount === 1 ? 'log' : 'logs'}`;
  }
  const rosterBadge = rootEl.querySelector('[data-teacher-rail-roster]');
  if (rosterBadge) {
    rosterBadge.textContent = `${activeMembers.length}${pendingClassInvites.length > 0 ? ` · ${pendingClassInvites.length}` : ''}`;
  }

  const deskSlot = rootEl.querySelector('#teacher-desk-slot');
  if (deskSlot) {
    deskSlot.innerHTML = renderTeacherDeskInner(ui);
    wireTeacherDeskActions();
  }
}

function openTimelineReleasesDrawer(mode = 'individual') {
  ui.teacherTab = 'timeline';
  ui.timelineDrawerOpen = true;
  ui.timelineDrawerMode = mode === 'bulk' ? 'bulk' : 'individual';
  applyTeacherTabLayout({ userSwitch: true, openReleases: true, releasesMode: ui.timelineDrawerMode });
}

function openTodayLessonLog() {
  ui.teacherTab = 'timeline';
  ui.timelineDrawerOpen = false;
  ui.pendingTimelineOpenLatestLog = true;
  applyTeacherTabLayout({ userSwitch: true });
}

function wireTeacherDeskActions() {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-goto-teacher-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.gotoTeacherTab;
      const sub = btn.dataset.gotoTeacherSub || '';
      if (!target) return;
      const normalized = normalizeTeacherRoute(target, sub);
      if (!normalized) return;
      ui.teacherTab = normalized.tab;
      if (normalized.tab === 'practice-insights' && normalized.sub) {
        ui.teacherSubTab = normalized.sub;
      }
      applyTeacherTabLayout({ userSwitch: true });
    });
  });

  rootEl.querySelectorAll('[data-desk-open-releases]').forEach((btn) => {
    btn.addEventListener('click', () => openTimelineReleasesDrawer('individual'));
  });

  rootEl.querySelectorAll('[data-desk-log-today]').forEach((btn) => {
    btn.addEventListener('click', () => openTodayLessonLog());
  });

  rootEl.querySelector('[data-desk-ft-new]')?.addEventListener('click', () => {
    ui.teacherTab = 'tests';
    applyTeacherTabLayout({ userSwitch: true });
    teacherFormativeCtrl?.openNewTest();
  });

  rootEl.querySelectorAll('[data-desk-ft-monitor]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherTab = 'tests';
      applyTeacherTabLayout({ userSwitch: true });
      teacherFormativeCtrl?.openTestMonitor(btn.dataset.deskFtMonitor);
    });
  });

  rootEl.querySelectorAll('[data-desk-ft-marking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.teacherTab = 'tests';
      applyTeacherTabLayout({ userSwitch: true });
      teacherFormativeCtrl?.openTestMarking(btn.dataset.deskFtMarking);
    });
  });

  rootEl.querySelectorAll('[data-desk-inspect-student]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.deskInspectStudent;
      ui.teacherTab = 'practice-insights';
      ui.teacherSubTab = 'student';
      applyTeacherTabLayout({ userSwitch: true, inspectStudentUid: uid });
    });
  });
}

function mountTeacherClassControllers() {
  if (!rootEl || !ui.ctx?.isTeacher || ui.activeTab !== 'teacher') return;
  const ctx = ui.ctx;
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  teacherFormativeCtrl?.mount({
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
  teacherLiveGamesCtrl?.mount({
    mountEl: rootEl.querySelector('#teacher-live-games-mount'),
    uid: ctx.user.uid,
    classObj: activeClass,
    onSummaryChange: (sum) => {
      ui.teacherLiveGamesSummary = sum;
      updateTeacherRailBadgesAndDesk();
    },
  });
  teacherPracticeCtrl?.mount({
    mountEl: rootEl.querySelector('#teacher-practice-mount'),
    uid: ctx.user.uid,
    classObj: activeClass,
    rosterMemberships: ui.rosterMemberships,
    viewMode: 'practice-insights',
    analyticsTab: ui.teacherSubTab,
    onPreviewAsStudent: () => openStudentPreviewSandbox(activeClass?.id || null),
    onSummaryChange: (sum) => {
      ui.teacherPracticeSummary = sum;
      updateTeacherRailBadgesAndDesk();
    },
    onSubViewChange: (nextSub) => {
      if (VALID_INSIGHT_SUBS.includes(nextSub) && ui.teacherSubTab !== nextSub) {
        ui.teacherSubTab = nextSub;
        syncWorkspaceUrl({ replace: false });
      }
    },
    onOpenSettings: (targetTab, inspectUid, subTab) => {
      const normalized = normalizeTeacherRoute(targetTab || 'practice-insights', subTab || '');
      if (!normalized) return;
      ui.teacherTab = normalized.tab;
      if (normalized.tab === 'practice-insights' && normalized.sub) {
        ui.teacherSubTab = normalized.sub;
      }
      applyTeacherTabLayout({ userSwitch: true, inspectStudentUid: inspectUid });
    },
  });
}

function buildTeacherTimelineMountOpts() {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  return {
    classId: activeClass?.id || null,
    className: activeClass?.name || '',
    teacherUid: ui.ctx?.user?.uid || null,
    assignments: ui.classAssignments,
    rosterMemberships: ui.rosterMemberships,
    catalog: ui.catalog,
    lessonLogs: ui.lessonLogs,
    onAssignResource: async ({ resource, classTitle, releaseAtDate, status = 'active' }) => {
      if (!activeClass) return;
      await assignResourceToClass({
        classObj: activeClass,
        resource,
        classTitle,
        releaseAtDate,
        status,
      });
      await refreshTeacherAssignmentsOnly();
      updateTeacherRailBadgesAndDesk();
    },
    onBulkSaveVisibility: async (changes) => {
      if (!activeClass || !Array.isArray(changes) || changes.length === 0) return;
      await saveCourseLessonVisibility(activeClass, changes);
      await refreshTeacherAssignmentsOnly();
      updateTeacherRailBadgesAndDesk();
    },
    onUpdateAssignment: async ({ assignmentId, classTitle, releaseAtDate, status }) => {
      if (!activeClass) return;
      await updateAssignmentSettings(activeClass.id, assignmentId, {
        classTitle,
        releaseAtDate,
        status,
      });
      await refreshTeacherAssignmentsOnly();
      updateTeacherRailBadgesAndDesk();
    },
    onWithdrawAssignment: async (assignmentId) => {
      if (!activeClass) return;
      await withdrawAssignment(activeClass.id, assignmentId);
      await refreshTeacherAssignmentsOnly();
      updateTeacherRailBadgesAndDesk();
    },
    onLessonLogsChanged: (nextLogs) => {
      ui.lessonLogs = Array.isArray(nextLogs) ? nextLogs : [];
      teacherReportsCtrl?.setLessonLogs(ui.lessonLogs);
      updateTeacherRailBadgesAndDesk();
    },
    onDrawerChange: (drawerName, drawerMode = 'individual') => {
      const isReleases = drawerName === 'releases';
      const nextMode = drawerMode === 'bulk' ? 'bulk' : 'individual';
      if (ui.timelineDrawerOpen !== isReleases || (isReleases && ui.timelineDrawerMode !== nextMode)) {
        ui.timelineDrawerOpen = isReleases;
        if (isReleases) ui.timelineDrawerMode = nextMode;
        syncWorkspaceUrl({ replace: false });
      }
    },
  };
}

function applyTeacherTabLayout({
  userSwitch = false,
  inspectStudentUid = undefined,
  openReleases = false,
  releasesMode = undefined,
  skipUrlSync = false,
} = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.tcd-teacher-stage');
  if (!stage) return;

  const normalized = normalizeTeacherRoute(ui.teacherTab, ui.teacherSubTab);
  const tab = normalized?.tab || 'desk';
  ui.teacherTab = tab;
  if (tab === 'practice-insights' && normalized?.sub) {
    ui.teacherSubTab = normalized.sub;
  }
  if (tab !== 'timeline') {
    ui.timelineDrawerOpen = false;
  }

  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  const isBankStudio = tab === 'bank';

  const shouldOpenReleases = tab === 'timeline' && (openReleases || ui.pendingTimelineReleasesDrawer);
  const effectiveReleasesMode =
    releasesMode || (ui.pendingTimelineReleasesDrawer ? ui.pendingTimelineReleasesMode : ui.timelineDrawerMode) || 'individual';
  if (shouldOpenReleases) {
    ui.pendingTimelineReleasesDrawer = false;
    ui.timelineDrawerOpen = true;
    ui.timelineDrawerMode = effectiveReleasesMode;
  }

  if (!skipUrlSync) {
    syncWorkspaceUrl({ replace: !userSwitch });
  }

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
  if (mainStage) mainStage.classList.toggle('tcd-main-stage-wide', isBankStudio);
  if (stageInner) stageInner.classList.toggle('tcd-stage-wide', isBankStudio);

  const cohortHead = rootEl.querySelector('.tcd-cohort-head');
  const emptyCard = rootEl.querySelector('.tcd-empty-class-card');
  if (cohortHead) cohortHead.hidden = tab !== 'desk';
  if (emptyCard) emptyCard.hidden = tab === 'bank';

  const deskPanel = stage.querySelector('[data-teacher-panel="desk"]');
  const testsPanel = stage.querySelector('[data-teacher-panel="tests"]');
  const liveGamesPanel = stage.querySelector('[data-teacher-panel="live-games"]');
  const timelinePanel = stage.querySelector('[data-teacher-panel="timeline"]');
  const practiceHubPanel = stage.querySelector('[data-teacher-panel="practice-hub"]');
  const reportsPanel = stage.querySelector('[data-teacher-panel="reports"]');
  const rosterPanel = stage.querySelector('[data-teacher-panel="roster"]');
  const bankPanel = stage.querySelector('[data-teacher-panel="bank"]');

  if (deskPanel) deskPanel.hidden = tab !== 'desk';
  if (testsPanel) testsPanel.hidden = tab !== 'tests';
  if (liveGamesPanel) liveGamesPanel.hidden = tab !== 'live-games';
  if (timelinePanel) timelinePanel.hidden = tab !== 'timeline';
  if (reportsPanel) reportsPanel.hidden = tab !== 'reports';
  if (rosterPanel) rosterPanel.hidden = tab !== 'roster';
  if (bankPanel) bankPanel.hidden = tab !== 'bank';

  if (tab === 'live-games' && liveGamesPanel && !teacherLiveGamesCtrl && ui.ctx?.verified) {
    const liveGamesMountEl = liveGamesPanel.querySelector('#teacher-live-games-mount');
    if (liveGamesMountEl) {
      liveGamesMountEl.innerHTML = `<div class="pilot-card"><p class="pilot-muted">Loading Live Classroom Games…</p></div>`;
      ensureTeacherLiveGamesCtrl()
        .then((ctrl) => {
          if (ui.teacherTab !== 'live-games' || !rootEl?.contains(liveGamesMountEl) || !ui.ctx?.verified) return;
          const curClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
          ctrl.mount({
            mountEl: liveGamesMountEl,
            uid: ui.ctx.user.uid,
            classObj: curClass,
            onSummaryChange: (sum) => {
              ui.teacherLiveGamesSummary = sum;
              updateTeacherRailBadgesAndDesk();
            },
          });
        })
        .catch((err) => {
          liveGamesMountEl.innerHTML = `<div class="pilot-card"><p class="pilot-status-msg" role="alert" data-tone="error">${escapeHtml(err?.message || 'Could not load Live Games.')}</p></div>`;
        });
    }
  }

  if (tab === 'timeline' && timelinePanel) {
    const timelineMountEl = timelinePanel.querySelector('#teacher-timeline-mount');
    if (timelineMountEl && ui.ctx?.verified) {
      const mountOpts = buildTeacherTimelineMountOpts();
      const openLatestLogNow = Boolean(ui.pendingTimelineOpenLatestLog);
      ui.pendingTimelineOpenLatestLog = false;
      if (teacherTimelineCtrl) {
        teacherTimelineCtrl.mount(timelineMountEl, mountOpts);
        if (shouldOpenReleases) {
          teacherTimelineCtrl.openReleasesDrawer({ mode: effectiveReleasesMode });
        } else if (openLatestLogNow) {
          teacherTimelineCtrl.openLatestLessonLog?.();
        }
      } else {
        timelineMountEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading yearly timetable &amp; class timeline…</p></div>`;
        ensureTeacherTimelineCtrl()
          .then((ctrl) => {
            if (ui.teacherTab !== 'timeline' || !rootEl?.contains(timelineMountEl)) return;
            ctrl.mount(timelineMountEl, mountOpts);
            if (shouldOpenReleases) {
              ctrl.openReleasesDrawer({ mode: effectiveReleasesMode });
            } else if (openLatestLogNow) {
              ctrl.openLatestLessonLog?.();
            }
          })
          .catch((err) => {
            timelineMountEl.innerHTML = `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(err?.message || 'Could not load yearly timeline.')}</div>`;
          });
      }
    }
  }

  if (tab === 'reports' && reportsPanel) {
    const reportsMountEl = reportsPanel.querySelector('#teacher-reports-mount');
    if (reportsMountEl && ui.ctx?.verified) {
      const mountOpts = {
        classId: activeClass?.id || null,
        className: activeClass?.name || '',
        teacherUid: ui.ctx.user.uid,
        rosterMemberships: ui.rosterMemberships,
        lessonLogs: ui.lessonLogs,
        onNavigateTimeline: () => {
          ui.teacherTab = 'timeline';
          applyTeacherTabLayout({ userSwitch: true });
        },
        onLogTodayLesson: () => {
          openTodayLessonLog();
        },
      };
      if (teacherReportsCtrl) {
        teacherReportsCtrl.mount(reportsMountEl, mountOpts);
      } else {
        reportsMountEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading Mid-Semester Reports…</p></div>`;
        ensureTeacherReportsCtrl()
          .then((ctrl) => {
            if (ui.teacherTab !== 'reports' || !rootEl?.contains(reportsMountEl)) return;
            ctrl.mount(reportsMountEl, mountOpts);
          })
          .catch((err) => {
            reportsMountEl.innerHTML = `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(err?.message || 'Could not load Mid-Semester Reports.')}</div>`;
          });
      }
    }
  }

  const showPracticeInsights = tab === 'practice-insights' && Boolean(activeClass);
  if (practiceHubPanel) practiceHubPanel.hidden = !showPracticeInsights;
  if (showPracticeInsights) {
    teacherPracticeCtrl?.setView('practice-insights', {
      subTab: ui.teacherSubTab,
      inspectStudentUid,
    });
  }

  if (isBankStudio) {
    const bankMountEl = stage.querySelector('#teacher-question-bank-mount');
    if (bankMountEl && mountedBankEl !== bankMountEl && ui.ctx?.verified) {
      mountedBankEl = bankMountEl;
      const bankMountOptions = {
        mountEl: bankMountEl,
        uid: ui.ctx.user.uid,
        email: ui.ctx.emailLower,
        onPreviewAsStudent: () => openStudentPreviewSandbox(null),
        onBankChanged: () => {
          ui.teacherBankDirty = true;
        },
      };
      if (questionBankCtrl) {
        questionBankCtrl.mount(bankMountOptions);
      } else {
        bankMountEl.innerHTML = `<div class="pilot-card"><p class="pilot-muted">Loading Question Bank &amp; Review Studio...</p></div>`;
        ensureQuestionBankCtrl()
          .then((ctrl) => {
            if (ui.teacherTab !== 'bank' || mountedBankEl !== bankMountEl || !ui.ctx?.verified) return;
            ctrl.mount(bankMountOptions);
          })
          .catch((err) => {
            if (mountedBankEl === bankMountEl) {
              bankMountEl.innerHTML = `<div class="pilot-card"><p class="pilot-status-msg" role="alert" data-tone="error">${escapeHtml(err?.message || 'Could not load Question Bank Studio.')}</p></div>`;
            }
          });
      }
    }
  } else if (ui.teacherBankDirty) {
    ui.teacherBankDirty = false;
    mountTeacherClassControllers();
    if (showPracticeInsights) {
      teacherPracticeCtrl?.setView('practice-insights', {
        subTab: ui.teacherSubTab,
        inspectStudentUid,
      });
    }
  }

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function applyAdminTabLayout({ userSwitch = false, skipUrlSync = false } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.tcd-admin-stage');
  if (!stage) return;

  const tab = VALID_ADMIN_TABS.includes(ui.adminTab) ? ui.adminTab : 'teachers';
  ui.adminTab = tab;
  if (!skipUrlSync) {
    syncWorkspaceUrl({ replace: !userSwitch });
  }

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

async function refreshTeacherAssignmentsOnly() {
  if (!ui.selectedClassId) return;
  ui.classAssignments = await listClassAssignments(ui.selectedClassId);
  teacherTimelineCtrl?.setAssignments(ui.classAssignments);
}

async function refreshTeacherRosterOnly() {
  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId);
  if (!activeClass || !ui.ctx) return;
  const roster = await listClassRosterAndInvites(ui.selectedClassId, activeClass.teacherUid, ui.ctx.isAdmin);
  ui.rosterMemberships = roster.memberships;
  ui.rosterInvites = roster.invites;
}

function updateTeacherRosterPanelInPlace() {
  if (!rootEl) return;
  const activeMembers = ui.rosterMemberships.filter((m) => m.status === 'active');
  const pendingClassInvites = ui.rosterInvites.filter((i) => i.status === 'pending');

  const countEl = rootEl.querySelector('[data-teacher-roster-count]');
  if (countEl) countEl.textContent = `${activeMembers.length} active · ${pendingClassInvites.length} pending`;

  const host = rootEl.querySelector('#teacher-roster-lists');
  if (host) {
    host.innerHTML = renderTeacherRosterListsInner(ui);
    wireTeacherRosterListActions();
  }

  const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
  const subEl = rootEl.querySelector('[data-teacher-class-toggle] .sn-class-switcher-sub');
  if (subEl && activeClass) {
    subEl.textContent = `${activeMembers.length} active · ${pendingClassInvites.length} pending · Elements & Compounds`;
  }

  mountTeacherClassControllers();
  updateTeacherRailBadgesAndDesk();
  updateStatusBannerInPlace();
  if (ui.teacherTab === 'timeline' || ui.teacherTab === 'reports') {
    applyTeacherTabLayout({ userSwitch: false });
  }
}

function wireTeacherRosterListActions() {
  const container = rootEl?.querySelector('#teacher-roster-lists');
  if (!container) return;

  container.querySelectorAll('[data-edit-alias]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingMemberId = btn.dataset.editAlias;
      updateTeacherRosterPanelInPlace();
    });
  });

  container.querySelectorAll('[data-cancel-alias]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingMemberId = null;
      updateTeacherRosterPanelInPlace();
    });
  });

  container.querySelectorAll('[data-save-alias-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await updateStudentClassDisplayName(form.dataset.saveAliasForm, form.displayName.value);
        ui.editingMemberId = null;
        await refreshTeacherRosterOnly();
        setStatus('Updated student class display name.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not update display name.', 'error');
      }
      updateTeacherRosterPanelInPlace();
    });
  });

  container.querySelectorAll('[data-remove-member]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const membership = ui.rosterMemberships.find((m) => m.membershipId === btn.dataset.removeMember);
      if (!membership) return;
      try {
        await removeStudentFromClass(membership);
        await refreshTeacherRosterOnly();
        setStatus(`Removed ${membership.displayName} from this class.`, 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not remove student.', 'error');
      }
      updateTeacherRosterPanelInPlace();
    });
  });

  container.querySelectorAll('[data-revoke-class-invite]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await revokeClassInvite(btn.dataset.revokeClassInvite);
        await refreshTeacherRosterOnly();
        setStatus('Invitation revoked.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not revoke invitation.', 'error');
      }
      updateTeacherRosterPanelInPlace();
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

  rootEl.querySelectorAll('[data-open-periodic-table]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const [{ ensurePeriodicTableModal }, { openModal }] = await Promise.all([
          import('./periodic-table-modal.js'),
          import('../elements-and-compounds/assets/modal.js'),
        ]);
        openModal(ensurePeriodicTableModal());
      } catch (err) {
        console.error('Could not open Periodic Table', err);
      }
    });
  });

  rootEl.querySelectorAll('[data-teacher-student-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.teacherStudentMode === 'sandbox' ? 'sandbox' : 'enrolled';
      if (ui.teacherStudentMode === nextMode) return;
      ui.teacherStudentMode = nextMode;
      render();
    });
  });

  rootEl.querySelector('#pilot-signout')?.addEventListener('click', () => {
    handleWorkspaceSignOut();
  });
  rootEl.querySelector('[data-mobile-signout]')?.addEventListener('click', () => {
    handleWorkspaceSignOut();
  });

  async function switchTopPerspective(nextTab) {
    if (!nextTab) return;
    ui.activeTab = nextTab;
    if (ui.ctx?.user?.uid) {
      setStoredPerspective(ui.ctx.user.uid, nextTab);
    }
    const controllerPromise = ensureActiveViewControllers(nextTab);
    if (nextTab === 'student' && ui._studentWorkPromise) {
      await ui._studentWorkPromise;
    } else if (nextTab === 'admin' && ui._adminDirectoryPromise) {
      await ui._adminDirectoryPromise;
    }
    await controllerPromise;
    render({ pushUrl: true });
  }

  rootEl.querySelectorAll('[data-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void switchTopPerspective(btn.dataset.pilotTab);
    });
  });

  rootEl.querySelectorAll('[data-mobile-pilot-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void switchTopPerspective(btn.dataset.mobilePilotTab);
    });
  });

  rootEl.querySelector('[data-teacher-open-sandbox]')?.addEventListener('click', () => {
    openStudentPreviewSandbox(ui.selectedClassId);
  });

  wireTeacherDeskActions();

  rootEl.querySelectorAll('[data-teacher-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.teacherTab || 'desk';
      if (nextTab === 'timeline' && ui.timelineDrawerOpen) {
        ui.timelineDrawerOpen = false;
        teacherTimelineCtrl?.closeReleasesDrawer?.();
      }
      if (nextTab === 'practice-insights' && ui.teacherSubTab === 'settings') {
        ui.teacherSubTab = 'student';
      }
      ui.teacherTab = nextTab;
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
      ui.classReactor = null;
      ui._classReactorKey = '';
      studentPracticeCtrl?.setSelectedClass(nextClassId);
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
        slot.innerHTML = renderStudentLessonsListInner(ui);
        wireLessonListActions();
      }
    });
  });

  rootEl.querySelector('#student-lesson-search')?.addEventListener('input', (e) => {
    ui.studentLessonSearch = e.target.value || '';
    const slot = rootEl.querySelector('#student-lessons-list');
    if (slot) {
      slot.innerHTML = renderStudentLessonsListInner(ui);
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
        if (ui.ctx?.user?.uid) {
          setStoredPerspective(ui.ctx.user.uid, 'teacher');
        }
        await Promise.all([refreshWorkspaceData(), ensureActiveViewControllers('teacher')]);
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
        await Promise.all([refreshWorkspaceData(), ensureActiveViewControllers()]);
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
      ui.teacherLiveGamesSummary = null;
      ui.editingMemberId = null;
      await refreshWorkspaceData();
      render();
    });
  });

  rootEl.querySelector('#invite-student-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId);
    if (!activeClass) return;
    const invitedEmail = form.email.value.trim().toLowerCase();
    try {
      const res = await inviteStudentToClass(activeClass, {
        email: form.email.value,
        initialDisplayName: form.displayName.value,
      });
      await refreshTeacherRosterOnly();
      form.reset();
      setStatus(
        res.status === 'already-active'
          ? 'Student is already enrolled in this class (no duplicate created).'
          : `Invitation ready for ${invitedEmail}.`,
        'ok'
      );
    } catch (err) {
      setStatus(err?.message || 'Could not send invitation.', 'error');
    }
    updateTeacherRosterPanelInPlace();
  });

  wireTeacherRosterListActions();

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

function render({ pushUrl = false, skipUrlSync = false } = {}) {
  if (!rootEl) return;
  const ctx = ui.ctx;
  if (!ctx || !ctx.user) {
    document.body.classList.remove('is-student-notebook');
    teacherFormativeCtrl?.destroy();
    studentFormativeCtrl?.destroy();
    teacherPracticeCtrl?.destroy();
    studentPracticeCtrl?.destroy();
    teacherSandboxCtrl?.destroy();
    questionBankCtrl?.destroy();
    teacherTimelineCtrl?.unmount();
    teacherReportsCtrl?.destroy();
    studentTimelineCtrl?.unmount();
    teacherLiveGamesCtrl?.destroy();
    studentLiveGamesCtrl?.destroy();
    renderSignedOutView();
    return;
  }
  if (!ctx.verified) {
    document.body.classList.remove('is-student-notebook');
    teacherFormativeCtrl?.destroy();
    studentFormativeCtrl?.destroy();
    teacherPracticeCtrl?.destroy();
    studentPracticeCtrl?.destroy();
    teacherSandboxCtrl?.destroy();
    questionBankCtrl?.destroy();
    teacherTimelineCtrl?.unmount();
    teacherReportsCtrl?.destroy();
    studentTimelineCtrl?.unmount();
    teacherLiveGamesCtrl?.destroy();
    studentLiveGamesCtrl?.destroy();
    renderUnverifiedView(ctx.user);
    return;
  }

  mountedBankEl = null;

  let bodyHtml = '';
  const isLabNotebookView = true;
  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    bodyHtml = renderAdminWorkspace({ ui, ctx });
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    bodyHtml = renderTeacherWorkspace({ ui, ctx });
  } else {
    bodyHtml = renderStudentWorkspace({ ui, ctx });
  }

  document.body.classList.toggle('is-student-notebook', isLabNotebookView);

  rootEl.innerHTML = `
    ${renderWorkspaceTopBar({ ctx, ui, activeStudentClass: getActiveStudentClass(ui) })}
    <div class="portal-workspace-body">
      ${bodyHtml}
    </div>
  `;

  wireWorkspaceEvents(ctx);

  if (ui.activeTab === 'admin' && ctx.isAdmin) {
    teacherFormativeCtrl?.destroy();
    studentFormativeCtrl?.destroy();
    teacherPracticeCtrl?.destroy();
    studentPracticeCtrl?.destroy();
    teacherSandboxCtrl?.destroy();
    questionBankCtrl?.destroy();
    teacherTimelineCtrl?.unmount();
    teacherReportsCtrl?.destroy();
    studentTimelineCtrl?.unmount();
    teacherLiveGamesCtrl?.destroy();
    studentLiveGamesCtrl?.destroy();
    applyAdminTabLayout({ userSwitch: false, skipUrlSync: true });
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    studentFormativeCtrl?.destroy();
    studentPracticeCtrl?.destroy();
    teacherSandboxCtrl?.destroy();
    questionBankCtrl?.destroy();
    studentTimelineCtrl?.unmount();
    studentLiveGamesCtrl?.destroy();
    ui.teacherBankDirty = false;
    mountTeacherClassControllers();
    applyTeacherTabLayout({ userSwitch: false, skipUrlSync: true });
    updateTeacherRailBadgesAndDesk();
  } else {
    teacherFormativeCtrl?.destroy();
    teacherPracticeCtrl?.destroy();
    questionBankCtrl?.destroy();
    teacherTimelineCtrl?.unmount();
    teacherReportsCtrl?.destroy();
    teacherLiveGamesCtrl?.destroy();
    const hasEnrolledWork = ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
    const teacherUsingSandbox = Boolean(ctx.isTeacher && (!hasEnrolledWork || ui.teacherStudentMode === 'sandbox'));
    setStoredStudentShellMode(ctx.user.uid, teacherUsingSandbox ? 'sandbox' : 'enrolled');
    if (teacherUsingSandbox && teacherSandboxCtrl) {
      studentFormativeCtrl?.destroy();
      studentPracticeCtrl?.destroy();
      studentLiveGamesCtrl?.destroy();
      studentTimelineCtrl?.unmount();
      const preferredScope = ui.sandboxPreferredScope;
      ui.sandboxPreferredScope = null;
      const sandboxSection = ['overview', 'timeline', 'practice', 'arcade', 'mastery'].includes(ui.studentTab)
        ? ui.studentTab
        : 'overview';
      teacherSandboxCtrl.mount({
        mountEl: rootEl.querySelector('#teacher-student-sandbox-mount'),
        uid: ctx.user.uid,
        teacherClasses: ui.teacherClasses,
        preferredScope,
        section: sandboxSection,
        compact: false,
        onSectionChange: (nextSec) => {
          ui.studentTab = nextSec;
          syncWorkspaceUrl({ replace: false });
        },
        onNavigateTeacher: async () => {
          ui.activeTab = 'teacher';
          if (ctx?.user?.uid) setStoredPerspective(ctx.user.uid, 'teacher');
          await ensureActiveViewControllers('teacher');
          render({ pushUrl: true });
        },
        onNavigateAdmin: ctx.isAdmin
          ? () => {
              ui.activeTab = 'admin';
              if (ctx?.user?.uid) setStoredPerspective(ctx.user.uid, 'admin');
              render({ pushUrl: true });
            }
          : null,
      });
    } else {
      teacherSandboxCtrl?.destroy();
      const formativeMount = rootEl.querySelector('#student-formative-mount');
      const practiceMount = rootEl.querySelector('#student-practice-mount');
      const liveGamesMount = rootEl.querySelector('#student-live-games-mount');
      if (formativeMount && studentFormativeCtrl) {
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
              prev.shouldPinTop !== summaryState.shouldPinTop ||
              prev.selectedPhase !== summaryState.selectedPhase ||
              prev.selectedTitle !== summaryState.selectedTitle;
            ui.formativeSummary = summaryState;
            if (changed) {
              applyStudentTabLayout({ userSwitch: false });
              const deskSlot = rootEl?.querySelector('#student-desk-slot');
              if (deskSlot) {
                deskSlot.innerHTML = renderStudentDeskFromUi(ui);
                wireFocusCardActions(deskSlot);
              }
            }
          },
          onOpenTestsTab: () => {
            ui.studentTab = 'tests';
            applyStudentTabLayout({ userSwitch: true });
          },
        });
      } else {
        studentFormativeCtrl?.destroy();
      }
      if (practiceMount && studentPracticeCtrl) {
        const activeStudentClassId = getStudentClassId(getActiveStudentClass(ui));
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
        studentPracticeCtrl?.destroy();
      }
      if (liveGamesMount && studentLiveGamesCtrl) {
        studentLiveGamesCtrl.mount({
          mountEl: liveGamesMount,
          uid: ctx.user.uid,
          displayName: ctx.user.displayName || ctx.emailLower?.split('@')[0] || 'Student',
          classes: ui.studentClasses,
          onSummaryChange: (lgSum) => {
            ui.studentLiveGamesSummary = lgSum;
            updateStudentLiveGamesBadge();
          },
        });
        if (ui.pendingLiveJoinCode) {
          studentLiveGamesCtrl.setPendingJoinCode(ui.pendingLiveJoinCode);
          ui.pendingLiveJoinCode = '';
        }
        updateStudentLiveGamesBadge();
      } else {
        studentLiveGamesCtrl?.destroy();
      }
      applyStudentTabLayout({ userSwitch: false, skipUrlSync: true });
      updatePracticeSidebarAndFocus();
    }
  }

  if (!skipUrlSync) {
    syncWorkspaceUrl({ replace: !pushUrl });
  }
}

function applyRouteParamsToState(params, { isNewUser = false } = {}) {
  const requestedView = params.get('view');
  const requestedTab = params.get('tab');
  const requestedSub = params.get('sub') || '';
  const requestedDrawer = params.get('drawer') || '';
  const requestedLiveCode = String(params.get('liveCode') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const rawReviseItems = String(params.get('reviseItems') || '').trim();
  const requestedReviseClassId = String(params.get('classId') || '').trim();
  if (rawReviseItems) {
    const parsedRevise = [];
    const seenRevise = new Set();
    for (const part of rawReviseItems.split(',')) {
      const cleanId = part.trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanId) || seenRevise.has(cleanId)) continue;
      seenRevise.add(cleanId);
      parsedRevise.push(cleanId);
      if (parsedRevise.length >= 24) break;
    }
    ui.pendingReviseItems = parsedRevise;
    ui.pendingReviseClassId =
      parsedRevise.length > 0 && /^[a-zA-Z0-9_-]{1,64}$/.test(requestedReviseClassId)
        ? requestedReviseClassId
        : '';
  }
  if (requestedLiveCode) {
    ui.pendingLiveJoinCode = requestedLiveCode;
  }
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

  ui.pendingTimelineReleasesDrawer = false;
  ui.pendingTimelineReleasesMode = 'individual';
  ui.timelineDrawerOpen = false;

  if (requestedTab) {
    if (ui.activeTab === 'teacher') {
      const normalized = normalizeTeacherRoute(requestedTab, requestedSub);
      if (normalized) {
        ui.teacherTab = normalized.tab;
        if (normalized.tab === 'practice-insights' && normalized.sub) {
          ui.teacherSubTab = normalized.sub;
        }
      }
    } else if (ui.activeTab === 'student' && VALID_STUDENT_TABS.includes(requestedTab)) {
      ui.studentTab = requestedTab;
    } else if (ui.activeTab === 'admin' && VALID_ADMIN_TABS.includes(requestedTab)) {
      ui.adminTab = requestedTab;
    }
  } else if (requestedLiveCode && ui.activeTab === 'student') {
    ui.studentTab = 'live-games';
  }

  if (ui.activeTab === 'teacher' && ui.teacherTab === 'timeline' && requestedDrawer === 'releases') {
    ui.pendingTimelineReleasesDrawer = true;
    ui.pendingTimelineReleasesMode = requestedSub === 'bulk' ? 'bulk' : 'individual';
    ui.timelineDrawerOpen = true;
    ui.timelineDrawerMode = ui.pendingTimelineReleasesMode;
  }
}

async function openWorkspace(user) {
  const params = new URLSearchParams(window.location.search);
  const safeReturnTo = resolveSafeReturnTo(params.get('returnTo'));
  const emailLower = normalizeEmail(user?.email);

  if (user?.emailVerified && emailLower && safeReturnTo) {
    window.location.replace(safeReturnTo);
    return true;
  }

  if (loginEntry && user?.emailVerified && emailLower) {
    const forwardParams = new URLSearchParams(window.location.search);
    forwardParams.delete('returnTo');
    const qs = forwardParams.toString();
    window.location.replace(`./my-classes.html${qs ? `?${qs}` : ''}`);
    return true;
  }

  const isNewUser = ui.ctx?.user?.uid !== user?.uid;
  if (isNewUser) {
    invalidateUnitBankCache();
    ui.ctx = null;
    ui._studentWorkPromise = null;
    ui._adminDirectoryPromise = null;
    ui.selectedClassId = null;
    ui.teacherClasses = [];
    ui.teacherTab = 'desk';
    ui.teacherSubTab = 'student';
    ui.pendingTimelineReleasesDrawer = false;
    ui.pendingTimelineReleasesMode = 'individual';
    ui.pendingTimelineOpenLatestLog = false;
    ui.timelineDrawerOpen = false;
    ui.timelineDrawerMode = 'individual';
    ui.teacherBankDirty = false;
    ui.teacherClassMenuOpen = false;
    ui.teacherCreateFormOpen = false;
    ui.teacherFormativeSummary = null;
    ui.teacherPracticeSummary = null;
    ui.teacherLiveGamesSummary = null;
    ui.rosterMemberships = [];
    ui.rosterInvites = [];
    ui.classAssignments = [];
    ui.lessonLogs = [];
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
    ui.studentLiveGamesSummary = null;
    ui.pendingLiveJoinCode = '';
    ui.pendingReviseItems = [];
    ui.pendingReviseClassId = '';
    ui.practiceSnapshot = null;
    ui.classReactor = null;
    ui._classReactorKey = '';
    ui.teacherStudentMode = 'enrolled';
    ui.formativeSummary = {
      totalTests: 0,
      hasLiveOrWaiting: false,
      hasError: false,
      shouldPinTop: false,
    };
  }
  ui.ctx = await resolveUserContext(user);
  if (ui.ctx.verified && safeReturnTo) {
    window.location.replace(safeReturnTo);
    return true;
  }
  if (loginEntry && ui.ctx.verified) {
    const forwardParams = new URLSearchParams(window.location.search);
    forwardParams.delete('returnTo');
    const qs = forwardParams.toString();
    window.location.replace(`./my-classes.html${qs ? `?${qs}` : ''}`);
    return true;
  }

  applyRouteParamsToState(params, { isNewUser });

  await Promise.all([refreshWorkspaceData(), ensureActiveViewControllers()]);
}

async function handlePopStateRoute() {
  if (loginEntry || !ui.ctx?.verified) return;
  const prevPerspective = ui.activeTab;
  const params = new URLSearchParams(window.location.search);
  applyRouteParamsToState(params, { isNewUser: false });

  if (ui.activeTab !== prevPerspective) {
    await ensureActiveViewControllers(ui.activeTab);
    render({ skipUrlSync: true });
    return;
  }

  if (ui.activeTab === 'teacher' && ui.ctx.isTeacher) {
    if (ui.teacherTab === 'timeline' && !ui.timelineDrawerOpen) {
      teacherTimelineCtrl?.closeReleasesDrawer?.();
    }
    applyTeacherTabLayout({
      userSwitch: false,
      skipUrlSync: true,
      openReleases: ui.pendingTimelineReleasesDrawer,
      releasesMode: ui.pendingTimelineReleasesMode,
    });
  } else if (ui.activeTab === 'admin' && ui.ctx.isAdmin) {
    applyAdminTabLayout({ userSwitch: false, skipUrlSync: true });
  } else {
    const hasEnrolledWork = ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
    const teacherUsingSandbox = Boolean(ui.ctx.isTeacher && (!hasEnrolledWork || ui.teacherStudentMode === 'sandbox'));
    if (teacherUsingSandbox) {
      render({ skipUrlSync: true });
    } else {
      applyStudentTabLayout({ userSwitch: false, skipUrlSync: true });
    }
  }
}

if (typeof window !== 'undefined' && !loginEntry) {
  window.addEventListener('popstate', () => {
    void handlePopStateRoute();
  });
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
