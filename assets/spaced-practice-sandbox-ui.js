/**
 * Teacher Student Preview Sandbox for Spaced Practice, Science Arcade & Mastery Checklist.
 *
 * Mounts the exact student spaced-practice controller with a local-only storage & clock adapter:
 *  - ZERO writes to Firestore practiceProgress or class rosters.
 *  - Full Lab Notebook 252px left-rail shell (when opened as standalone Student View) with
 *    Sandbox Scope Switcher card, vertical section nav, and live 21-day local heatmap.
 *  - Instant simulated time travel (+1d, +3d, +7d, Today) to verify SM-2 due queues & mastery stages.
 *  - Toggle between Approved-only (exact live student bank) and Include Drafts (live teacher reviews).
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  DAY_MS,
  toDayKey,
  resolveClassPracticeBank,
  createEmptyPracticeProgress,
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
  computePracticeActivityHeatmap,
  computeWeeklyStudentContrib,
} from './spaced-practice-engine.js';
import { loadClassPracticeConfig } from './spaced-practice-service.js';
import {
  loadUnitApprovedBankOverlays,
  loadUnitQuestionReviews,
} from './question-bank-service.js';
import { createStudentSpacedPracticeController } from './spaced-practice-student-ui.js';
import {
  renderStreakHeatmapWidget,
  wireStreakHeatmapInteraction,
  wirePortalSidebarDrawer,
  renderWorkspaceNavGroups,
} from './portal-shell.js';
import {
  renderStudentDeskInner,
} from './my-classes-student-views.js';

const STORAGE_PREFIX = 'soc_sp_sandbox_v1:';
const SANDBOX_CLASS_ID = '__teacher_sandbox__';
const MAX_OFFSET_DAYS = 365;

function clampOffsetDays(val) {
  const n = Number.parseInt(String(val ?? 0), 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_OFFSET_DAYS, n));
}

function defaultSandboxData(uid) {
  return {
    version: 1,
    simulatedDayOffset: 0,
    includeDrafts: false,
    scope: 'all',
    progress: createEmptyPracticeProgress({
      classId: SANDBOX_CLASS_ID,
      studentUid: uid || 'sandbox-teacher',
      displayName: 'Student Preview',
    }),
  };
}

function loadSandboxStorage(uid) {
  const fallback = defaultSandboxData(uid);
  if (!uid) return fallback;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      version: 1,
      simulatedDayOffset: clampOffsetDays(parsed.simulatedDayOffset),
      includeDrafts: Boolean(parsed.includeDrafts),
      scope: typeof parsed.scope === 'string' && parsed.scope ? parsed.scope : 'all',
      progress:
        parsed.progress && typeof parsed.progress === 'object'
          ? {
              ...fallback.progress,
              ...parsed.progress,
              cards: parsed.progress.cards && typeof parsed.progress.cards === 'object' ? parsed.progress.cards : {},
              misconceptionCounts:
                parsed.progress.misconceptionCounts && typeof parsed.progress.misconceptionCounts === 'object'
                  ? parsed.progress.misconceptionCounts
                  : {},
              dailyActivity:
                parsed.progress.dailyActivity && typeof parsed.progress.dailyActivity === 'object'
                  ? parsed.progress.dailyActivity
                  : {},
              progression: {
                ...fallback.progress.progression,
                ...(parsed.progress.progression && typeof parsed.progress.progression === 'object'
                  ? parsed.progress.progression
                  : {}),
              },
              scienceStats: {
                ...fallback.progress.scienceStats,
                ...(parsed.progress.scienceStats || {}),
              },
              gameStats: {
                ...fallback.progress.gameStats,
                ...(parsed.progress.gameStats || {}),
              },
              recentRuns: Array.isArray(parsed.progress.recentRuns) ? parsed.progress.recentRuns : [],
            }
          : fallback.progress,
    };
  } catch {
    return fallback;
  }
}

function saveSandboxStorage(uid, data) {
  if (!uid) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota / private-mode restrictions; in-memory state still works cleanly.
  }
}

export function createTeacherStudentSandboxController() {
  let mountEl = null;
  let deskSlotEl = null;
  let timelineSlotEl = null;
  let stageEl = null;
  let sandboxTimelineCtrl = null;
  let sandboxTimelinePromise = null;
  let baseNowMs = Date.now();

  const host = {
    uid: null,
    teacherClasses: [],
    data: defaultSandboxData(null),
    notice: '',
    section: 'overview', // 'overview' | 'timeline' | 'practice' | 'arcade' | 'mastery'
    scopeMenuOpen: false,
    compact: false,
    onNavigateTeacher: null,
    onNavigateAdmin: null,
    onSectionChange: null,
    poolSummary: { total: 0, drafts: 0 },
    liveMeta: { dueCount: 0, accuracyPct: null },
    latestSnapshot: null,
  };

  function validSectionsList() {
    return host.compact
      ? ['practice', 'arcade', 'mastery']
      : ['overview', 'timeline', 'practice', 'arcade', 'mastery'];
  }

  function effectiveStudentSection() {
    return host.section === 'overview' || host.section === 'timeline' ? 'practice' : host.section;
  }

  function effectiveNowMs() {
    return baseNowMs + host.data.simulatedDayOffset * DAY_MS;
  }

  function resolveScopeClassObj() {
    if (host.data.scope && host.data.scope !== 'all') {
      const match = host.teacherClasses.find((c) => c.id === host.data.scope);
      if (match) return match;
    }
    return null;
  }

  function buildVirtualSandboxClass() {
    const scoped = resolveScopeClassObj();
    return {
      id: scoped ? scoped.id : SANDBOX_CLASS_ID,
      classId: scoped ? scoped.id : SANDBOX_CLASS_ID,
      name: scoped ? `${scoped.name} (Sandbox)` : 'All Unit Sub-Skills (L1–L8)',
      displayName: 'Student Preview',
    };
  }

  function persistHostData() {
    saveSandboxStorage(host.uid, host.data);
  }

  function updateHeatmapRail() {
    if (!mountEl || host.compact) return;
    const streakHost = mountEl.querySelector('[data-sandbox-streak-host]');
    if (!streakHost) return;
    const heatmap = computePracticeActivityHeatmap({
      progressDoc: host.data.progress,
      nowMs: effectiveNowMs(),
      days: 21,
    });
    streakHost.innerHTML = renderStreakHeatmapWidget(heatmap, {
      title: '21-Day Activity (Local)',
      compact: true,
    });
    wireStreakHeatmapInteraction(streakHost);
  }

  function syncSandboxSectionTabs() {
    if (!mountEl) return;
    mountEl.querySelectorAll('[data-sandbox-section]').forEach((btn) => {
      const isActive = btn.dataset.sandboxSection === host.section;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    if (!host.compact && deskSlotEl && stageEl) {
      const isOverview = host.section === 'overview';
      const isTimeline = host.section === 'timeline';
      deskSlotEl.hidden = !isOverview;
      if (timelineSlotEl) timelineSlotEl.hidden = !isTimeline;
      stageEl.hidden = isOverview || isTimeline;
    }
    const dueEl = mountEl.querySelector('[data-sandbox-tab-due]');
    if (dueEl) {
      dueEl.textContent = host.liveMeta.dueCount > 0 ? `${host.liveMeta.dueCount} due` : 'Caught up';
      dueEl.classList.toggle('is-green', host.liveMeta.dueCount > 0);
    }
    const accEl = mountEl.querySelector('[data-sandbox-tab-acc]');
    if (accEl) {
      accEl.textContent =
        host.liveMeta.accuracyPct === null || host.liveMeta.accuracyPct === undefined
          ? '—'
          : `${host.liveMeta.accuracyPct}%`;
    }
    const lockerEl = mountEl.querySelector('[data-sandbox-tab-locker]');
    if (lockerEl) {
      const credits = Number(
        host.latestSnapshot?.summary?.progression?.labCredits ??
          host.data?.progress?.progression?.labCredits ??
          0
      );
      lockerEl.textContent = `✦ ${credits}`;
    }
    updateHeatmapRail();
  }

  const studentCtrl = createStudentSpacedPracticeController({
    adapter: {
      isSandbox: true,
      getNowMs: async () => effectiveNowMs(),
      loadWorkspace: async () => {
        const scoped = resolveScopeClassObj();
        const classConfig = scoped ? await loadClassPracticeConfig(scoped.id) : null;
        let bank;
        if (host.data.includeDrafts) {
          const reviewOverlays = await loadUnitQuestionReviews('elements-and-compounds');
          bank = resolveClassPracticeBank(classConfig, {
            reviewOverlays,
            includeUnapproved: true,
          });
        } else {
          const approvedOverlays = await loadUnitApprovedBankOverlays('elements-and-compounds');
          bank = resolveClassPracticeBank(classConfig, {
            approvedOverlays,
            includeUnapproved: false,
          });
        }
        return {
          config: classConfig,
          bank,
          progress: host.data.progress,
        };
      },
      recordReview: async ({ item, isCorrect, misconceptionId, mode, nowMs, reviewSnapshot = null, bank = null }) => {
        const res = applyPracticeReviewUpdate({
          classId: SANDBOX_CLASS_ID,
          studentUid: host.uid || 'sandbox-teacher',
          displayName: 'Student Preview',
          existingProgress: host.data.progress,
          item,
          isCorrect,
          misconceptionId,
          mode,
          nowMs,
          reviewSnapshot,
          bank,
        });
        host.data.progress = res.progress;
        persistHostData();
        updateHeatmapRail();
        return res;
      },
      saveProgression: async ({ progress }) => {
        if (!progress) return host.data.progress;
        host.data.progress = progress;
        persistHostData();
        updateHeatmapRail();
        return host.data.progress;
      },
      recordSessionSummary: async ({
        mode,
        gameId = '',
        gameTitle = '',
        scienceAnswered,
        scienceCorrect,
        freePlayAnswered = 0,
        freePlayCorrect = 0,
        gameScore,
        bonusPoints,
        bestStreak,
        avgResponseMs,
        nowMs,
      }) => {
        const nextProgress = applyPracticeSessionSummaryUpdate({
          classId: SANDBOX_CLASS_ID,
          studentUid: host.uid || 'sandbox-teacher',
          displayName: 'Student Preview',
          existingProgress: host.data.progress,
          mode,
          gameId,
          gameTitle,
          scienceAnswered,
          scienceCorrect,
          freePlayAnswered,
          freePlayCorrect,
          gameScore,
          bonusPoints,
          bestStreak,
          avgResponseMs,
          nowMs,
        });
        host.data.progress = nextProgress;
        persistHostData();
        updateHeatmapRail();
        return nextProgress;
      },
      syncGoalContribution: async () => null,
      onNavigateSection: (nextSec, opts = {}) => {
        if (!validSectionsList().includes(nextSec)) return;
        navigateSandboxSection(nextSec, {
          resetActive: true,
          masteryTab: opts.masteryTab || null,
        });
      },
      onStateChange: (snapshot) => {
        host.latestSnapshot = snapshot;
        const bank = snapshot?.bank;
        if (bank && Array.isArray(bank.items)) {
          const total = bank.items.length;
          const drafts = bank.items.filter((it) => it.reviewStatus && it.reviewStatus !== 'approved').length;
          host.poolSummary = { total, drafts };
          updateControlStripReadouts();
        }
        if (
          host.section !== 'overview' &&
          snapshot?.section &&
          ['practice', 'arcade', 'mastery'].includes(snapshot.section)
        ) {
          host.section = snapshot.section;
        }
        host.liveMeta = {
          dueCount: Number(snapshot?.dueCount || 0),
          accuracyPct: snapshot?.summary?.science?.accuracyPct ?? null,
        };
        renderSandboxDeskSlot();
        syncSandboxSectionTabs();
      },
    },
  });

  function mountSandboxTimeline() {
    if (!timelineSlotEl || host.compact) return;
    const scoped = resolveScopeClassObj();
    const mountOpts = {
      classId: scoped ? scoped.id : null,
      className: scoped ? scoped.name : 'Year 8 Science (Draft Preview)',
      assignments: [],
    };
    if (sandboxTimelineCtrl) {
      sandboxTimelineCtrl.mount(timelineSlotEl, mountOpts);
      return;
    }
    timelineSlotEl.innerHTML = `<div class="tcd-sub-panel"><p class="tl-muted-hint">Loading Student View yearly roadmap…</p></div>`;
    if (!sandboxTimelinePromise) {
      sandboxTimelinePromise = import('./timeline-student-ui.js').then((m) => {
        sandboxTimelineCtrl = m.createStudentTimelineController();
        return sandboxTimelineCtrl;
      });
    }
    sandboxTimelinePromise.then((ctrl) => {
      if (!timelineSlotEl || host.section !== 'timeline') return;
      ctrl.mount(timelineSlotEl, mountOpts);
    });
  }

  function navigateSandboxSection(nextSec, opts = {}) {
    if (!validSectionsList().includes(nextSec)) return;
    host.section = nextSec;
    host.onSectionChange?.(nextSec);
    syncSandboxSectionTabs();
    if (nextSec === 'overview') {
      if (studentCtrl.getSnapshot()?.view !== 'overview') {
        studentCtrl.setSection('practice', { resetActive: true });
      }
      renderSandboxDeskSlot();
      return;
    }
    if (nextSec === 'timeline') {
      mountSandboxTimeline();
      return;
    }
    studentCtrl.setSection(nextSec, {
      resetActive: Boolean(opts.resetActive),
      masteryTab: opts.masteryTab || null,
    });
  }

  function wireSandboxDeskActions(container) {
    if (!container) return;
    container.querySelectorAll('[data-goto-student-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.gotoStudentTab;
        if (!['timeline', 'practice', 'arcade', 'mastery'].includes(target)) return;
        navigateSandboxSection(target, { resetActive: true });
      });
    });
    container.querySelectorAll('[data-focus-open-synthesis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('mastery', { resetActive: true, masteryTab: 'sc' });
        const gridEl = mountEl?.querySelector('[data-sp-element-grid]');
        gridEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    });
    container.querySelectorAll('[data-focus-start-plain], [data-overview-start-practice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('practice', { resetActive: false });
        studentCtrl.startPlain();
      });
    });
    container.querySelectorAll('[data-focus-open-arcade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('arcade', { resetActive: true });
      });
    });
    container.querySelectorAll('[data-focus-open-locker]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('arcade', { resetActive: true });
        studentCtrl.openLocker?.();
      });
    });
    container.querySelectorAll('[data-focus-start-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('arcade', { resetActive: false });
        studentCtrl.startGame();
      });
    });
    container.querySelectorAll('[data-focus-start-revision]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateSandboxSection('practice', { resetActive: false });
        studentCtrl.startRevision();
      });
    });
    container.querySelectorAll('[data-overview-practice-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = String(btn.dataset.overviewPracticeSc || '').split('::');
        if (!lessonId) return;
        navigateSandboxSection('practice', { resetActive: false });
        studentCtrl.startPlain({
          lessonId,
          scId: scId || null,
          focusLabel: btn.dataset.overviewPracticeLabel || `${lessonId} ${scId}`,
        });
      });
    });
    container.querySelectorAll('[data-overview-revise-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.overviewReviseItem;
        if (!itemId) return;
        navigateSandboxSection('practice', { resetActive: false });
        studentCtrl.startRevision({
          itemIds: [itemId],
          focusLabel: 'Targeted question revision (practice only)',
        });
      });
    });
    container.querySelectorAll('[data-student-practise-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lessonId = btn.dataset.studentPractiseLesson;
        if (!lessonId) return;
        navigateSandboxSection('practice', { resetActive: false });
        studentCtrl.startPlain({
          lessonId,
          focusLabel: btn.dataset.studentPractiseLabel || lessonId,
        });
      });
    });
  }

  function renderSandboxDeskSlot() {
    if (host.compact || !deskSlotEl) return;
    const scoped = resolveScopeClassObj();
    const activeScopeTitle = scoped ? scoped.name : 'All Unit Sub-Skills (L1–L8)';
    const { total, drafts } = host.poolSummary;
    const poolLabel = host.data.includeDrafts
      ? `${total} items (${drafts} ${drafts === 1 ? 'draft' : 'drafts'})`
      : `${total} approved items`;
    const dayLabel = `Day +${host.data.simulatedDayOffset} · ${toDayKey(effectiveNowMs())}`;

    const headerHtml = `
      <header class="sn-page-head tcd-cohort-head sp-sandbox-desk-head">
        <div class="sn-page-head-copy">
          <div class="kicker">Student Preview Sandbox · ${escapeHtml(scoped ? scoped.name : 'Elements & Compounds')}</div>
          <h1 class="sn-page-title">Student View, Preview.</h1>
          <p class="sn-page-sub">${escapeHtml(activeScopeTitle)} · ${escapeHtml(poolLabel)} · ${escapeHtml(dayLabel)}</p>
        </div>
      </header>
    `;

    const localContrib = computeWeeklyStudentContrib({
      progressDoc: host.data.progress,
      nowMs: effectiveNowMs(),
    });
    const previewTarget = 250;
    const previewReviews = localContrib.reviewCount;
    const previewClassReactor = {
      enabled: true,
      isPreview: true,
      weekKey: localContrib.weekKey,
      targetReviews: previewTarget,
      totalReviews: previewReviews,
      pct: Math.min(100, Math.round((previewReviews / previewTarget) * 100)),
      goalMet: previewReviews >= previewTarget,
      contributorCount: previewReviews > 0 ? 1 : 0,
      myContribution: previewReviews,
      myDailyGoalsHit: localContrib.dailyGoalsHit,
      rewardLabel: '5-min Science Trivia on Friday (Preview)',
    };

    const deskHtml = renderStudentDeskInner({
      mode: 'sandbox',
      hasClass: true,
      activeClass: scoped,
      assignments: [],
      practiceSnapshot: host.latestSnapshot,
      classReactor: previewClassReactor,
      sandboxMeta: {
        scopeLabel: activeScopeTitle,
        poolLabel: host.data.includeDrafts ? 'Approved + Drafts' : 'Approved only',
        dayLabel,
      },
    });

    deskSlotEl.innerHTML = `${headerHtml}${deskHtml}`;
    wireSandboxDeskActions(deskSlotEl);
  }

  function updateControlStripReadouts() {
    if (!mountEl) return;
    const dayReadout = mountEl.querySelector('[data-sandbox-day-readout]');
    if (dayReadout) {
      dayReadout.textContent = `Day +${host.data.simulatedDayOffset} · ${toDayKey(effectiveNowMs())}`;
    }
    const poolReadout = mountEl.querySelector('[data-sandbox-pool-readout]');
    if (poolReadout) {
      const { total, drafts } = host.poolSummary;
      poolReadout.textContent = host.data.includeDrafts
        ? `${total} items (${drafts} ${drafts === 1 ? 'draft' : 'drafts'})`
        : `${total} approved items`;
    }
    const resetDayBtn = mountEl.querySelector('[data-sandbox-reset-day]');
    if (resetDayBtn) {
      resetDayBtn.disabled = host.data.simulatedDayOffset === 0;
    }
    const noticeEl = mountEl.querySelector('[data-sandbox-notice]');
    if (noticeEl) {
      noticeEl.textContent = host.notice || '';
      noticeEl.hidden = !host.notice;
    }
  }

  function applyScopeSelection(nextScope) {
    host.data.scope = nextScope || 'all';
    host.scopeMenuOpen = false;
    const scoped = resolveScopeClassObj();
    host.notice = scoped
      ? `Mirroring enabled sub-skills & custom items for ${scoped.name}.`
      : 'Previewing all unit sub-skills across Lessons 1–8.';
    persistHostData();
    renderHostChrome();
    studentCtrl.mount({
      mountEl: stageEl,
      uid: host.uid,
      classes: [buildVirtualSandboxClass()],
      section: effectiveStudentSection(),
      forceReload: true,
    });
  }

  function renderSandboxControlStripHtml(poolText) {
    return `
      <div class="sp-sandbox-bar" role="region" aria-label="Student Preview Sandbox Controls">
        <div class="sp-sandbox-bar-top">
          <div class="sp-sandbox-status-line">
            <strong class="sp-sandbox-flag">● SANDBOX PREVIEW</strong>
            <span class="pilot-muted">Local browser storage only — never writes to real student records</span>
          </div>
          <div class="sp-sandbox-telemetry ft-tabular">
            <span data-sandbox-day-readout>Day +${host.data.simulatedDayOffset} · ${escapeHtml(toDayKey(effectiveNowMs()))}</span>
            <span aria-hidden="true">·</span>
            <span data-sandbox-pool-readout>${escapeHtml(poolText)}</span>
          </div>
        </div>

        <div class="sp-sandbox-controls-row">
          <div class="sp-sandbox-control-group">
            <span class="sp-sandbox-ctrl-label">Question pool</span>
            <div class="qb-segmented" role="group" aria-label="Sandbox question pool visibility">
              <button type="button" class="qb-seg-btn ${!host.data.includeDrafts ? 'is-active' : ''}" aria-pressed="${!host.data.includeDrafts}" data-sandbox-pool="approved">Approved only</button>
              <button type="button" class="qb-seg-btn ${host.data.includeDrafts ? 'is-active' : ''}" aria-pressed="${host.data.includeDrafts}" data-sandbox-pool="drafts">Include Drafts</button>
            </div>
          </div>

          <div class="sp-sandbox-control-group">
            <span class="sp-sandbox-ctrl-label">Simulate time</span>
            <div class="pilot-btn-row">
              <button type="button" class="btn btn-outline btn-sm ft-tabular" data-sandbox-advance-days="1">+1 day</button>
              <button type="button" class="btn btn-outline btn-sm ft-tabular" data-sandbox-advance-days="3">+3 days</button>
              <button type="button" class="btn btn-outline btn-sm ft-tabular" data-sandbox-advance-days="7">+7 days</button>
              <button type="button" class="btn btn-outline btn-sm" data-sandbox-reset-day ${host.data.simulatedDayOffset === 0 ? 'disabled' : ''}>Today</button>
            </div>
          </div>

          <div class="sp-sandbox-control-group">
            <label class="sp-sandbox-ctrl-label" for="sp-sandbox-scope-select">Scope</label>
            <select id="sp-sandbox-scope-select" class="sp-sandbox-select" data-sandbox-scope>
              <option value="all" ${host.data.scope === 'all' ? 'selected' : ''}>All Unit Sub-Skills (L1–L8)</option>
              ${host.teacherClasses
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}" ${host.data.scope === c.id ? 'selected' : ''}>Class: ${escapeHtml(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="sp-sandbox-control-group sp-sandbox-control-actions">
            <button type="button" class="btn btn-danger btn-sm" data-sandbox-reset-all>Reset progress</button>
          </div>
        </div>

        <p class="sp-sandbox-notice" role="status" data-sandbox-notice ${host.notice ? '' : 'hidden'}>${escapeHtml(host.notice)}</p>
      </div>
    `;
  }

  function renderSandboxNavSectionsHtml(dueLabel, accLabel) {
    const credits = Number(
      host.latestSnapshot?.summary?.progression?.labCredits ??
        host.data?.progress?.progression?.labCredits ??
        0
    );
    return renderWorkspaceNavGroups({
      mode: 'buttons',
      perspective: 'student',
      isTeacher: true,
      studentShellMode: 'sandbox',
      activeTab: host.section,
      badges: {
        practice: {
          text: dueLabel,
          attr: 'data-sandbox-tab-due',
          className: host.liveMeta.dueCount > 0 ? 'is-green' : '',
        },
        mastery: {
          text: accLabel,
          attr: 'data-sandbox-tab-acc',
        },
        locker: {
          text: `✦ ${credits}`,
          attr: 'data-sandbox-tab-locker',
        },
      },
    });
  }

  function renderHostChrome() {
    if (!mountEl) return;
    const scoped = resolveScopeClassObj();
    if (host.data.scope !== 'all' && !scoped) {
      host.data.scope = 'all';
      persistHostData();
    }

    const { total, drafts } = host.poolSummary;
    const poolText = host.data.includeDrafts
      ? `${total} items (${drafts} ${drafts === 1 ? 'draft' : 'drafts'})`
      : `${total} approved items`;
    const dueLabel = host.liveMeta.dueCount > 0 ? `${host.liveMeta.dueCount} due` : 'Caught up';
    const accLabel =
      host.liveMeta.accuracyPct === null || host.liveMeta.accuracyPct === undefined
        ? '—'
        : `${host.liveMeta.accuracyPct}%`;

    if (host.compact) {
      mountEl.innerHTML = `
        <div class="sp-sandbox-shell" data-student-preview-sandbox>
          ${renderSandboxControlStripHtml(poolText)}
          <nav class="sn-sandbox-tabs" role="tablist" aria-label="Sandbox student views">
            <button
              type="button"
              class="sn-sandbox-tab ${host.section === 'practice' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${host.section === 'practice' ? 'true' : 'false'}"
              data-sandbox-section="practice"
            >
              <span>Spaced Practice</span>
              <span class="sn-sandbox-tab-meta tabular-nums" data-sandbox-tab-due>${escapeHtml(dueLabel)}</span>
            </button>
            <button
              type="button"
              class="sn-sandbox-tab ${host.section === 'arcade' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${host.section === 'arcade' ? 'true' : 'false'}"
              data-sandbox-section="arcade"
            >
              <span>Science Arcade</span>
              <span class="sn-sandbox-tab-meta tabular-nums">9 games</span>
            </button>
            <button
              type="button"
              class="sn-sandbox-tab ${host.section === 'mastery' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${host.section === 'mastery' ? 'true' : 'false'}"
              data-sandbox-section="mastery"
            >
              <span>Mastery &amp; Review</span>
              <span class="sn-sandbox-tab-meta tabular-nums" data-sandbox-tab-acc>${escapeHtml(accLabel)}</span>
            </button>
          </nav>
          <div class="sp-sandbox-stage" data-sandbox-student-stage></div>
        </div>
      `;
      deskSlotEl = null;
      stageEl = mountEl.querySelector('[data-sandbox-student-stage]');
      wireControlStripEvents();
      return;
    }

    const activeScopeTitle = scoped ? scoped.name : 'All Unit Sub-Skills (L1–L8)';
    const activeScopeSub = scoped
      ? `Mirroring class bank & custom items`
      : `Full Elements & Compounds unit`;
    const heatmap = computePracticeActivityHeatmap({
      progressDoc: host.data.progress,
      nowMs: effectiveNowMs(),
      days: 21,
    });

    mountEl.innerHTML = `
      <div class="sn-workspace-shell sp-sandbox-workspace" data-student-preview-sandbox>
        <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>

        <aside class="sn-left-rail" id="sandboxLeftRail" data-portal-sidebar aria-label="Student preview workspace navigation">
          <div class="sn-rail-mobile-head">
            <div>
              <div class="kicker">Student Preview Sandbox</div>
              <div class="sn-rail-mobile-name">Exact Student Experience</div>
            </div>
            <button type="button" class="sn-rail-close-btn" data-portal-drawer-close aria-label="Close workspace menu">✕</button>
          </div>

          <div class="sn-class-switcher">
            <button
              type="button"
              class="sn-class-switcher-btn ${host.scopeMenuOpen ? 'is-open' : ''}"
              data-sandbox-scope-toggle
              aria-expanded="${host.scopeMenuOpen ? 'true' : 'false'}"
              aria-controls="sandboxScopeDrawer"
            >
              <span class="sn-class-switcher-kicker">
                <span>Sandbox Scope · Local Only</span>
                <span class="sn-class-chevron" aria-hidden="true">${host.scopeMenuOpen ? '▴' : '▾'}</span>
              </span>
              <span class="sn-class-switcher-name">${escapeHtml(activeScopeTitle)}</span>
              <span class="sn-class-switcher-sub">${escapeHtml(activeScopeSub)}</span>
            </button>

            <div class="sn-class-drawer" id="sandboxScopeDrawer" data-sandbox-scope-drawer ${host.scopeMenuOpen ? '' : 'hidden'}>
              <div class="sn-class-drawer-list">
                <button
                  type="button"
                  class="sn-class-option ${host.data.scope === 'all' ? 'is-active' : ''}"
                  data-sandbox-scope-opt="all"
                  aria-pressed="${host.data.scope === 'all' ? 'true' : 'false'}"
                >
                  <div class="sn-class-option-top">
                    <strong>All Unit Sub-Skills (L1–L8)</strong>
                    ${host.data.scope === 'all' ? '<span class="sn-class-active-tag">● Active</span>' : '<span class="sn-class-switch-hint">Select</span>'}
                  </div>
                  <div class="sn-class-option-meta">Full Elements &amp; Compounds unit pool</div>
                </button>
                ${host.teacherClasses
                  .map((c) => {
                    const isCur = host.data.scope === c.id;
                    return `
                      <button
                        type="button"
                        class="sn-class-option ${isCur ? 'is-active' : ''}"
                        data-sandbox-scope-opt="${escapeHtml(c.id)}"
                        aria-pressed="${isCur ? 'true' : 'false'}"
                      >
                        <div class="sn-class-option-top">
                          <strong>${escapeHtml(c.name)}</strong>
                          ${isCur ? '<span class="sn-class-active-tag">● Active</span>' : '<span class="sn-class-switch-hint">Mirror</span>'}
                        </div>
                        <div class="sn-class-option-meta">Mirror enabled sub-skills &amp; custom items</div>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <div class="sn-class-drawer-footer">
                <a class="text-action" href="./elements-and-compounds/">Open Unit Hub &rarr;</a>
                <span class="mono tabular-nums">${host.teacherClasses.length} ${host.teacherClasses.length === 1 ? 'class' : 'classes'}</span>
              </div>
            </div>
          </div>

          ${renderSandboxNavSectionsHtml(dueLabel, accLabel)}

          <div class="sn-rail-mobile-util">
            ${
              host.onNavigateTeacher
                ? '<button type="button" class="sn-rail-util-btn" data-sandbox-back-teacher>Teacher View &rarr;</button>'
                : ''
            }
            ${
              host.onNavigateAdmin
                ? '<button type="button" class="sn-rail-util-btn" data-sandbox-goto-admin>Admin View &rarr;</button>'
                : ''
            }
          </div>

          <div class="sn-rail-footer">
            <div data-sandbox-streak-host>
              ${renderStreakHeatmapWidget(heatmap, { title: '21-Day Activity (Local)', compact: true })}
            </div>
          </div>
        </aside>

        <main class="sn-main-stage">
          <div class="sn-stage-inner">
            ${renderSandboxControlStripHtml(poolText)}
            <div class="sp-sandbox-stage" data-sandbox-student-stage>
              <div class="sp-sandbox-desk-slot" data-sandbox-desk-slot ${host.section === 'overview' ? '' : 'hidden'}></div>
              <div class="sp-sandbox-timeline-slot" data-sandbox-timeline-slot ${host.section === 'timeline' ? '' : 'hidden'}></div>
              <div class="sp-sandbox-practice-slot" data-sandbox-practice-slot ${host.section === 'overview' || host.section === 'timeline' ? 'hidden' : ''}></div>
            </div>
          </div>
        </main>
      </div>
    `;

    deskSlotEl = mountEl.querySelector('[data-sandbox-desk-slot]');
    timelineSlotEl = mountEl.querySelector('[data-sandbox-timeline-slot]');
    stageEl = mountEl.querySelector('[data-sandbox-practice-slot]');
    renderSandboxDeskSlot();
    if (host.section === 'timeline') {
      mountSandboxTimeline();
    }
    wireControlStripEvents();
  }

  function wireControlStripEvents() {
    if (!mountEl) return;

    if (!host.compact) {
      wirePortalSidebarDrawer(document);
      wireStreakHeatmapInteraction(mountEl);

      mountEl.querySelector('[data-sandbox-scope-toggle]')?.addEventListener('click', () => {
        host.scopeMenuOpen = !host.scopeMenuOpen;
        const btn = mountEl.querySelector('[data-sandbox-scope-toggle]');
        const drawer = mountEl.querySelector('[data-sandbox-scope-drawer]');
        if (btn) {
          btn.classList.toggle('is-open', host.scopeMenuOpen);
          btn.setAttribute('aria-expanded', host.scopeMenuOpen ? 'true' : 'false');
          const chev = btn.querySelector('.sn-class-chevron');
          if (chev) chev.textContent = host.scopeMenuOpen ? '▴' : '▾';
        }
        if (drawer) drawer.hidden = !host.scopeMenuOpen;
      });

      mountEl.querySelectorAll('[data-sandbox-scope-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          applyScopeSelection(btn.dataset.sandboxScopeOpt || 'all');
        });
      });

      mountEl.querySelector('[data-sandbox-back-teacher]')?.addEventListener('click', () => {
        host.onNavigateTeacher?.();
      });

      mountEl.querySelector('[data-sandbox-goto-admin]')?.addEventListener('click', () => {
        host.onNavigateAdmin?.();
      });
    }

    mountEl.querySelectorAll('[data-sandbox-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSec = btn.dataset.sandboxSection;
        if (!validSectionsList().includes(nextSec)) return;
        navigateSandboxSection(nextSec, { resetActive: true });
      });
    });

    mountEl.querySelectorAll('#sandboxLeftRail [data-focus-open-locker], #sandboxLeftRail [data-sp-open-locker]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studentCtrl.openLocker?.();
      });
    });

    mountEl.querySelectorAll('[data-sandbox-pool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wantDrafts = btn.dataset.sandboxPool === 'drafts';
        if (host.data.includeDrafts === wantDrafts) return;
        host.data.includeDrafts = wantDrafts;
        host.notice = wantDrafts
          ? 'Showing Approved + Draft items from Question Bank & Review.'
          : 'Showing Approved-only items (exact live student pool).';
        persistHostData();
        renderHostChrome();
        studentCtrl.mount({
          mountEl: stageEl,
          uid: host.uid,
          classes: [buildVirtualSandboxClass()],
          section: effectiveStudentSection(),
          forceReload: true,
        });
      });
    });

    mountEl.querySelectorAll('[data-sandbox-advance-days]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number.parseInt(btn.dataset.sandboxAdvanceDays || '0', 10);
        if (!Number.isFinite(delta) || delta <= 0) return;
        host.data.simulatedDayOffset = clampOffsetDays(host.data.simulatedDayOffset + delta);
        host.notice = `Simulated clock advanced to Day +${host.data.simulatedDayOffset} (${toDayKey(effectiveNowMs())}).`;
        persistHostData();
        updateControlStripReadouts();
        updateHeatmapRail();
        studentCtrl.setNowMs(effectiveNowMs(), { resetView: true });
      });
    });

    mountEl.querySelector('[data-sandbox-reset-day]')?.addEventListener('click', () => {
      host.data.simulatedDayOffset = 0;
      host.notice = `Simulated clock returned to Today (${toDayKey(effectiveNowMs())}).`;
      persistHostData();
      updateControlStripReadouts();
      updateHeatmapRail();
      studentCtrl.setNowMs(effectiveNowMs(), { resetView: true });
    });

    mountEl.querySelector('[data-sandbox-scope]')?.addEventListener('change', (e) => {
      applyScopeSelection(e.target.value || 'all');
    });

    mountEl.querySelector('[data-sandbox-reset-all]')?.addEventListener('click', () => {
      host.data.simulatedDayOffset = 0;
      host.data.progress = createEmptyPracticeProgress({
        classId: SANDBOX_CLASS_ID,
        studentUid: host.uid || 'sandbox-teacher',
        displayName: 'Student Preview',
      });
      host.notice = 'Sandbox progress cleared and clock reset to Day +0.';
      persistHostData();
      updateControlStripReadouts();
      updateHeatmapRail();
      studentCtrl.reload({ resetView: true });
    });
  }

  function setPreferredScope(classId = 'all') {
    const nextScope = classId && classId !== 'all' ? String(classId) : 'all';
    if (host.data.scope !== nextScope) {
      host.data.scope = nextScope;
      persistHostData();
    }
  }

  function mount({
    mountEl: el,
    uid,
    teacherClasses = [],
    preferredScope = null,
    section = null,
    compact = false,
    onNavigateTeacher = null,
    onNavigateAdmin = null,
    onSectionChange = null,
  }) {
    mountEl = el;
    if (!mountEl || !uid) return;
    const uidChanged = host.uid !== uid;
    host.uid = uid;
    host.teacherClasses = Array.isArray(teacherClasses) ? teacherClasses : [];
    host.compact = Boolean(compact);
    host.onNavigateTeacher = typeof onNavigateTeacher === 'function' ? onNavigateTeacher : null;
    host.onNavigateAdmin = typeof onNavigateAdmin === 'function' ? onNavigateAdmin : null;
    host.onSectionChange = typeof onSectionChange === 'function' ? onSectionChange : null;
    const validSections = validSectionsList();
    const requestedSection = validSections.includes(section) ? section : null;
    const defaultSection = host.compact ? 'practice' : 'overview';
    baseNowMs = Date.now();

    if (uidChanged) {
      host.data = loadSandboxStorage(uid);
      host.notice = '';
      host.section = requestedSection || defaultSection;
      host.scopeMenuOpen = false;
      host.latestSnapshot = null;
    } else if (requestedSection) {
      host.section = requestedSection;
    } else if (!validSections.includes(host.section)) {
      host.section = defaultSection;
    }
    if (preferredScope) {
      setPreferredScope(preferredScope);
    }

    renderHostChrome();
    studentCtrl.mount({
      mountEl: stageEl,
      uid: host.uid,
      classes: [buildVirtualSandboxClass()],
      section: effectiveStudentSection(),
      forceReload: true,
    });
  }

  function destroy() {
    studentCtrl.destroy();
    sandboxTimelineCtrl?.unmount();
    mountEl = null;
    deskSlotEl = null;
    timelineSlotEl = null;
    stageEl = null;
  }

  return { mount, destroy, setPreferredScope };
}
