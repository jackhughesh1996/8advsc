import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { parseMelbourneInputValue, toDateValue } from './pilot-time.js';
import {
  onPilotAuthChanged,
  normalizeEmail,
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
  assignResourceToClass,
  updateAssignmentSettings,
  withdrawAssignment,
  claimStudentInvite,
  loadStudentWork,
} from './pilot-service.js';
import { invalidateUnitBankCache } from './question-bank-service.js';
import { computePracticeActivityHeatmap } from './practice-heatmap.js';
import {
  renderStreakHeatmapWidget,
  wireStreakHeatmapInteraction,
  wirePortalSidebarDrawer,
  getStoredPerspective,
  setStoredPerspective,
  setStoredStudentShellMode,
  clearStoredPerspective,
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
  makeCatalogKey,
  getTeacherAssignmentState,
  renderTeacherDeskInner,
  renderTeacherAssignmentsListInner,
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
let studentTimelineCtrl = null;
let mountedBankEl = null;

const controllerPromises = {
  teacherFormative: null,
  studentFormative: null,
  teacherPractice: null,
  studentPractice: null,
  teacherSandbox: null,
  questionBank: null,
  teacherTimeline: null,
  studentTimeline: null,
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

async function ensureActiveViewControllers(tabOverride = null) {
  const ctx = ui.ctx;
  if (!ctx || !ctx.verified) return;
  const targetTab = tabOverride || ui.activeTab;
  const loads = [];
  if (targetTab === 'teacher' && ctx.isTeacher) {
    loads.push(ensureTeacherFormativeCtrl(), ensureTeacherPracticeCtrl());
    if (ui.teacherTab === 'bank') {
      loads.push(ensureQuestionBankCtrl());
    }
    if (ui.teacherTab === 'timeline') {
      loads.push(ensureTeacherTimelineCtrl());
    }
  } else if (targetTab === 'student' || (!ctx.isTeacher && targetTab !== 'admin')) {
    loads.push(ensureStudentFormativeCtrl(), ensureStudentPracticeCtrl());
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

async function openStudentPreviewSandbox(preferredScope = null) {
  if (!ui.ctx?.isTeacher) return;
  ui.sandboxPreferredScope = preferredScope || null;
  ui.activeTab = 'student';
  if (ui.ctx?.user?.uid) {
    setStoredPerspective(ui.ctx.user.uid, 'student');
  }
  await ensureActiveViewControllers('student');
  render();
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

function getAllCatalogResources() {
  return [...ui.catalog.publicLessons, ...ui.catalog.privateLessons];
}

function findCatalogResource(key) {
  return getAllCatalogResources().find((r) => makeCatalogKey(r) === key) || null;
}

function applyLoadedStudentWork(ctx, res) {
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
  rootEl.innerHTML = renderSignedOutMarkup({ authMode: ui.authMode, status: ui.status });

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
    clearStoredPerspective();
    signOutPilot();
  });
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

function applyStudentTabLayout({ userSwitch = false, masteryTab = null } = {}) {
  if (!rootEl) return;
  const stage = rootEl.querySelector('.pilot-student-stage');
  if (!stage) return;

  const validTabs = ['overview', 'lessons', 'timeline', 'practice', 'arcade', 'mastery', 'tests'];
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
    deskSlot.innerHTML = renderTeacherDeskInner(ui);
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
      ui.teacherTab = 'mastery';
      applyTeacherTabLayout({ userSwitch: true });
      teacherPracticeCtrl?.setView('mastery', { inspectStudentUid: uid });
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
  const practiceViewMode =
    ui.teacherTab === 'misconceptions' || ui.teacherTab === 'settings' ? ui.teacherTab : 'mastery';
  teacherPracticeCtrl?.mount({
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

  const validTabs = ['desk', 'lessons', 'tests', 'timeline', 'mastery', 'misconceptions', 'roster', 'settings', 'bank'];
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
  const timelinePanel = stage.querySelector('[data-teacher-panel="timeline"]');
  const practiceHubPanel = stage.querySelector('[data-teacher-panel="practice-hub"]');
  const rosterPanel = stage.querySelector('[data-teacher-panel="roster"]');
  const bankPanel = stage.querySelector('[data-teacher-panel="bank"]');

  if (deskPanel) deskPanel.hidden = tab !== 'desk';
  if (lessonsPanel) lessonsPanel.hidden = tab !== 'lessons';
  if (testsPanel) testsPanel.hidden = tab !== 'tests';
  if (timelinePanel) timelinePanel.hidden = tab !== 'timeline';
  if (rosterPanel) rosterPanel.hidden = tab !== 'roster';
  if (bankPanel) bankPanel.hidden = tab !== 'bank';

  if (tab === 'timeline' && timelinePanel) {
    const timelineMountEl = timelinePanel.querySelector('#teacher-timeline-mount');
    const activeClass = ui.teacherClasses.find((c) => c.id === ui.selectedClassId) || null;
    if (timelineMountEl && ui.ctx?.verified) {
      const mountOpts = {
        classId: activeClass?.id || null,
        className: activeClass?.name || '',
        teacherUid: ui.ctx.user.uid,
        assignments: ui.classAssignments,
      };
      if (teacherTimelineCtrl) {
        teacherTimelineCtrl.mount(timelineMountEl, mountOpts);
      } else {
        timelineMountEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading yearly timetable &amp; class timeline…</p></div>`;
        ensureTeacherTimelineCtrl()
          .then((ctrl) => {
            if (ui.teacherTab !== 'timeline' || !rootEl?.contains(timelineMountEl)) return;
            ctrl.mount(timelineMountEl, mountOpts);
          })
          .catch((err) => {
            timelineMountEl.innerHTML = `<div class="tl-banner tl-banner-danger" role="alert">${escapeHtml(err?.message || 'Could not load yearly timeline.')}</div>`;
          });
      }
    }
  }

  const isPracticeHub = tab === 'mastery' || tab === 'misconceptions' || tab === 'settings';
  if (practiceHubPanel) practiceHubPanel.hidden = !isPracticeHub;
  if (isPracticeHub) {
    teacherPracticeCtrl?.setView(tab, { inspectStudentUid });
  }

  if (tab === 'bank') {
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
    if (isPracticeHub) {
      teacherPracticeCtrl?.setView(tab, { inspectStudentUid });
    }
  }

  if (userSwitch && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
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

async function refreshTeacherAssignmentsOnly() {
  if (!ui.selectedClassId) return;
  ui.classAssignments = await listClassAssignments(ui.selectedClassId);
  teacherTimelineCtrl?.setAssignments(ui.classAssignments);
}

function updateTeacherAssignmentsPanelInPlace() {
  if (!rootEl) return;
  const slot = rootEl.querySelector('#teacher-assignments-list');
  if (slot) {
    slot.innerHTML = renderTeacherAssignmentsListInner(ui);
    wireTeacherAssignmentListActions();
  }
  const countEl = rootEl.querySelector('[data-teacher-assign-count]');
  if (countEl) countEl.textContent = `${ui.classAssignments.length} assigned`;
  const activeCount = ui.classAssignments.filter((a) => getTeacherAssignmentState(a) === 'active').length;
  const railBadge = rootEl.querySelector('[data-teacher-rail-lessons]');
  if (railBadge) railBadge.textContent = String(activeCount);
  updateTeacherRailBadgesAndDesk();
  updateStatusBannerInPlace();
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

function wireTeacherAssignmentListActions() {
  const container = rootEl?.querySelector('#teacher-assignments-list');
  if (!container) return;

  container.querySelectorAll('[data-edit-assign]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = btn.dataset.editAssign;
      updateTeacherAssignmentsPanelInPlace();
    });
  });

  container.querySelectorAll('[data-cancel-assign-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editingAssignmentId = null;
      updateTeacherAssignmentsPanelInPlace();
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
        await refreshTeacherAssignmentsOnly();
        setStatus('Assignment updated.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not update assignment.', 'error');
      }
      updateTeacherAssignmentsPanelInPlace();
    });
  });

  container.querySelectorAll('[data-withdraw-assign]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!ui.selectedClassId) return;
      try {
        await withdrawAssignment(ui.selectedClassId, btn.dataset.withdrawAssign);
        await refreshTeacherAssignmentsOnly();
        setStatus('Assignment withdrawn from class student view.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not withdraw assignment.', 'error');
      }
      updateTeacherAssignmentsPanelInPlace();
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
        await refreshTeacherAssignmentsOnly();
        setStatus('Assignment re-activated.', 'ok');
      } catch (err) {
        setStatus(err?.message || 'Could not re-activate assignment.', 'error');
      }
      updateTeacherAssignmentsPanelInPlace();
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
    render();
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
        slot.innerHTML = renderTeacherAssignmentsListInner(ui);
        wireTeacherAssignmentListActions();
      }
    });
  });

  rootEl.querySelector('#teacher-lesson-search')?.addEventListener('input', (e) => {
    ui.teacherLessonSearch = e.target.value || '';
    const slot = rootEl.querySelector('#teacher-assignments-list');
    if (slot) {
      slot.innerHTML = renderTeacherAssignmentsListInner(ui);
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

  rootEl.querySelector('#catalog-resource-select')?.addEventListener('change', (e) => {
    ui.selectedResourceKey = e.target.value;
    const res = findCatalogResource(ui.selectedResourceKey);
    if (res) {
      ui.assignTitleDraft = res.canonicalTitle;
      const titleInput = rootEl.querySelector('#assign-class-title');
      if (titleInput) titleInput.value = res.canonicalTitle;
    }
  });

  rootEl.querySelector('#assign-schedule-mode')?.addEventListener('change', (e) => {
    ui.assignScheduleMode = e.target.value;
    const isSched = ui.assignScheduleMode === 'scheduled';
    const dtField = rootEl.querySelector('#assign-release-dt-field');
    const dtInput = rootEl.querySelector('#assign-release-dt');
    if (dtField) dtField.hidden = !isSched;
    if (dtInput) dtInput.required = isSched;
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
      await refreshTeacherAssignmentsOnly();
      setStatus(`Saved assignment "${form.classTitle.value.trim()}" for ${activeClass.name}.`, 'ok');
    } catch (err) {
      setStatus(err?.message || 'Could not save assignment.', 'error');
    }
    updateTeacherAssignmentsPanelInPlace();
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

function render() {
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
    studentTimelineCtrl?.unmount();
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
    studentTimelineCtrl?.unmount();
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
    studentTimelineCtrl?.unmount();
    applyAdminTabLayout({ userSwitch: false });
  } else if (ui.activeTab === 'teacher' && ctx.isTeacher) {
    studentFormativeCtrl?.destroy();
    studentPracticeCtrl?.destroy();
    teacherSandboxCtrl?.destroy();
    questionBankCtrl?.destroy();
    studentTimelineCtrl?.unmount();
    ui.teacherBankDirty = false;
    mountTeacherClassControllers();
    applyTeacherTabLayout({ userSwitch: false });
    updateTeacherRailBadgesAndDesk();
  } else {
    teacherFormativeCtrl?.destroy();
    teacherPracticeCtrl?.destroy();
    questionBankCtrl?.destroy();
    teacherTimelineCtrl?.unmount();
    const hasRealStudentShell =
      !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
    setStoredStudentShellMode(ctx.user.uid, hasRealStudentShell ? 'enrolled' : 'sandbox');
    if (ctx.isTeacher && teacherSandboxCtrl) {
      const preferredScope = ui.sandboxPreferredScope;
      ui.sandboxPreferredScope = null;
      const sandboxSection = ['overview', 'timeline', 'practice', 'arcade', 'mastery'].includes(ui.studentTab)
        ? ui.studentTab
        : hasRealStudentShell
          ? null
          : 'overview';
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
        onNavigateTeacher: async () => {
          ui.activeTab = 'teacher';
          if (ctx?.user?.uid) setStoredPerspective(ctx.user.uid, 'teacher');
          await ensureActiveViewControllers('teacher');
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
      teacherSandboxCtrl?.destroy();
    }
    const formativeMount = rootEl.querySelector('#student-formative-mount');
    const practiceMount = rootEl.querySelector('#student-practice-mount');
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
    applyStudentTabLayout({ userSwitch: false });
    updatePracticeSidebarAndFocus();
  }
}

async function openWorkspace(user) {
  const emailLower = normalizeEmail(user?.email);
  if (loginEntry && user?.emailVerified && emailLower) {
    const loginSearch = window.location.search || '';
    window.location.replace(`./my-classes.html${loginSearch}`);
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
    const validTeacherTabs = ['desk', 'lessons', 'tests', 'timeline', 'mastery', 'misconceptions', 'roster', 'settings', 'bank'];
    const validStudentTabs = ['overview', 'lessons', 'timeline', 'practice', 'arcade', 'mastery', 'tests'];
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

  await Promise.all([refreshWorkspaceData(), ensureActiveViewControllers()]);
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
