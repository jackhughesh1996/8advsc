/**
 * Teacher Student Preview Sandbox for Spaced Practice, Isotope Surge & SC Sub-Skill Checklist.
 *
 * Mounts the exact student spaced-practice controller with a local-only storage & clock adapter:
 *  - ZERO writes to Firestore practiceProgress or class rosters.
 *  - Instant simulated time travel (+1d, +3d, +7d, Today) to verify SM-2 due queues & mastery stages.
 *  - Toggle between Approved-only (exact live student bank) and Include Drafts (live teacher reviews).
 *  - Optional class-scope mirroring (or All Unit Sub-Skills L1–L8 by default) and one-click Reset.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  DAY_MS,
  toDayKey,
  resolveClassPracticeBank,
  createEmptyPracticeProgress,
  applyPracticeReviewUpdate,
  applyPracticeSessionSummaryUpdate,
} from './spaced-practice-engine.js';
import { loadClassPracticeConfig } from './spaced-practice-service.js';
import {
  loadUnitApprovedBankOverlays,
  loadUnitQuestionReviews,
} from './question-bank-service.js';
import { createStudentSpacedPracticeController } from './spaced-practice-student-ui.js';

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
  let stageEl = null;
  let baseNowMs = Date.now();

  const host = {
    uid: null,
    teacherClasses: [],
    data: defaultSandboxData(null),
    notice: '',
    section: 'practice', // 'practice' | 'arcade' | 'mastery'
    poolSummary: { total: 0, drafts: 0 },
    liveMeta: { dueCount: 0, accuracyPct: null },
  };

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

  function syncSandboxSectionTabs() {
    if (!mountEl) return;
    mountEl.querySelectorAll('[data-sandbox-section]').forEach((btn) => {
      const isActive = btn.dataset.sandboxSection === host.section;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    const dueEl = mountEl.querySelector('[data-sandbox-tab-due]');
    if (dueEl) {
      dueEl.textContent = host.liveMeta.dueCount > 0 ? `${host.liveMeta.dueCount} due` : 'Caught up';
    }
    const accEl = mountEl.querySelector('[data-sandbox-tab-acc]');
    if (accEl) {
      accEl.textContent =
        host.liveMeta.accuracyPct === null || host.liveMeta.accuracyPct === undefined
          ? '—'
          : `${host.liveMeta.accuracyPct}%`;
    }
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
      recordReview: async ({ item, isCorrect, misconceptionId, mode, nowMs, reviewSnapshot = null }) => {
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
        });
        host.data.progress = res.progress;
        persistHostData();
        return res;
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
        return nextProgress;
      },
      onNavigateSection: (nextSec) => {
        if (!['practice', 'arcade', 'mastery'].includes(nextSec)) return;
        host.section = nextSec;
        syncSandboxSectionTabs();
        studentCtrl.setSection(nextSec, { resetActive: true });
      },
      onStateChange: (snapshot) => {
        const bank = snapshot?.bank;
        if (bank && Array.isArray(bank.items)) {
          const total = bank.items.length;
          const drafts = bank.items.filter((it) => it.reviewStatus && it.reviewStatus !== 'approved').length;
          host.poolSummary = { total, drafts };
          updateControlStripReadouts();
        }
        if (snapshot?.section && ['practice', 'arcade', 'mastery'].includes(snapshot.section)) {
          host.section = snapshot.section;
        }
        host.liveMeta = {
          dueCount: Number(snapshot?.dueCount || 0),
          accuracyPct: snapshot?.summary?.science?.accuracyPct ?? null,
        };
        syncSandboxSectionTabs();
      },
    },
  });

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

    mountEl.innerHTML = `
      <div class="sp-sandbox-shell" data-student-preview-sandbox>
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
                <button type="button" class="pilot-btn pilot-btn-sm ft-tabular" data-sandbox-advance-days="1">+1 day</button>
                <button type="button" class="pilot-btn pilot-btn-sm ft-tabular" data-sandbox-advance-days="3">+3 days</button>
                <button type="button" class="pilot-btn pilot-btn-sm ft-tabular" data-sandbox-advance-days="7">+7 days</button>
                <button type="button" class="pilot-btn pilot-btn-sm" data-sandbox-reset-day ${host.data.simulatedDayOffset === 0 ? 'disabled' : ''}>Today</button>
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
              <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-sandbox-reset-all>Reset progress</button>
            </div>
          </div>

          <p class="sp-sandbox-notice" role="status" data-sandbox-notice ${host.notice ? '' : 'hidden'}>${escapeHtml(host.notice)}</p>
        </div>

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

    stageEl = mountEl.querySelector('[data-sandbox-student-stage]');
    wireControlStripEvents();
  }

  function wireControlStripEvents() {
    if (!mountEl) return;

    mountEl.querySelectorAll('[data-sandbox-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSec = btn.dataset.sandboxSection;
        if (!['practice', 'arcade', 'mastery'].includes(nextSec)) return;
        host.section = nextSec;
        syncSandboxSectionTabs();
        studentCtrl.setSection(nextSec, { resetActive: true });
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
          section: host.section,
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
        studentCtrl.setNowMs(effectiveNowMs(), { resetView: true });
      });
    });

    mountEl.querySelector('[data-sandbox-reset-day]')?.addEventListener('click', () => {
      host.data.simulatedDayOffset = 0;
      host.notice = `Simulated clock returned to Today (${toDayKey(effectiveNowMs())}).`;
      persistHostData();
      updateControlStripReadouts();
      studentCtrl.setNowMs(effectiveNowMs(), { resetView: true });
    });

    mountEl.querySelector('[data-sandbox-scope]')?.addEventListener('change', (e) => {
      host.data.scope = e.target.value || 'all';
      const scoped = resolveScopeClassObj();
      host.notice = scoped
        ? `Mirroring enabled sub-skills & custom items for ${scoped.name}.`
        : 'Previewing all unit sub-skills across Lessons 1–8.';
      persistHostData();
      updateControlStripReadouts();
      studentCtrl.mount({
        mountEl: stageEl,
        uid: host.uid,
        classes: [buildVirtualSandboxClass()],
        section: host.section,
        forceReload: true,
      });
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

  function mount({ mountEl: el, uid, teacherClasses = [], preferredScope = null }) {
    mountEl = el;
    if (!mountEl || !uid) return;
    const uidChanged = host.uid !== uid;
    host.uid = uid;
    host.teacherClasses = Array.isArray(teacherClasses) ? teacherClasses : [];
    baseNowMs = Date.now();

    if (uidChanged) {
      host.data = loadSandboxStorage(uid);
      host.notice = '';
      host.section = 'practice';
    }
    if (preferredScope) {
      setPreferredScope(preferredScope);
    }

    renderHostChrome();
    studentCtrl.mount({
      mountEl: stageEl,
      uid: host.uid,
      classes: [buildVirtualSandboxClass()],
      section: host.section,
      forceReload: true,
    });
  }

  function destroy() {
    studentCtrl.destroy();
    mountEl = null;
    stageEl = null;
  }

  return { mount, destroy, setPreferredScope };
}
