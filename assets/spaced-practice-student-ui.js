/**
 * Phase 5: Student Spaced Practice UI
 *
 * Provides two paths backed by the exact same shared question bank & Firestore scheduler:
 *  1. Plain Practice — calm, untimed retrieval with immediate explanations & next review dates,
 *     switching to schedule-safe random Free Play when all due/new cards are caught up.
 *  2. Science Arcade — plug-in games fed one question at a time in strict study-need order
 *     (lapses -> due -> new), seamlessly overflowing into random Free Play without mutating
 *     SM-2 schedules or science accuracy.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  buildDueQueue,
  createPracticeFeeder,
  detectNearSpellingMiss,
  buildMissedRevisionQueue,
  buildReviewedQuestionsList,
  evaluatePracticeResponse,
  summarizeStudentPractice,
  computeScProgression,
  formatNextReviewLabel,
  applyRevisionRepairCredits,
  applyProgressionUnlock,
  applyProgressionEquip,
  syncEarnedMilestoneUnlocks,
} from './spaced-practice-engine.js';
import {
  getPracticeNowMs,
  loadPracticeWorkspaceForStudent,
  recordPracticeReview,
  recordPracticeSessionSummary,
  saveStudentPracticeProgression,
  syncStudentGoalContribution,
} from './spaced-practice-service.js';
import { evaluateGamificationState } from './gamification-catalog.js';
import { wireStimulusFallbacks } from './question-stimulus-renderer.js';
import { openPeriodicTableModal } from './periodic-table-modal.js';
import { DEFAULT_GAME_ID, getArcadeGame, loadArcadeGamePlugin } from './games/registry.js';
import { createArcadeMusicPlayer } from './games/music-engine.js';
import { getArcadeMusicTrack } from './games/music-tracks.js';
import { createArcadeHost } from './srs-arcade-host.js';
import {
  normalizeFieldResultsMap,
  validateDraftAnswer,
  wireQuestionCardInputs,
} from './srs-question-terminal.js';
import { renderReviewedListMarkup } from './spaced-practice-student-mastery-views.js';
import {
  PLAIN_SESSION_LIMIT,
  computePerGameBestMap,
  renderOverview,
  renderActiveSession,
  renderSummary,
  renderLockerDialogBody,
} from './spaced-practice-student-practice-views.js';

const SFX_MUTED_STORAGE_KEY = 'soc_practice_sfx_muted';

function readSfxMutedPref() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SFX_MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSfxMutedPref(muted) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SFX_MUTED_STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage restriction errors in sandboxed frames
  }
}

function playPracticeChime(kind, muted) {
  if (muted || typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (typeof AudioCtx !== 'function') return;
  let ctx;
  try {
    ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq, startOffset, duration, gainPeak = 0.045, type = 'triangle') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'celebrate') {
      playTone(523.25, 0, 0.09, 0.045, 'triangle');
      playTone(659.25, 0.07, 0.09, 0.045, 'triangle');
      playTone(783.99, 0.14, 0.09, 0.045, 'triangle');
      playTone(1046.5, 0.21, 0.16, 0.05, 'triangle');
    } else if (kind === 'correct') {
      playTone(523.25, 0, 0.075, 0.04, 'triangle');
      playTone(659.25, 0.065, 0.1, 0.045, 'triangle');
    } else if (kind === 'subtleMiss') {
      playTone(233.08, 0, 0.11, 0.03, 'sine');
    }
    window.setTimeout(() => {
      try {
        ctx.close?.();
      } catch {
        // Ignore close errors
      }
    }, 550);
  } catch {
    try {
      ctx?.close?.();
    } catch {
      // Ignore cleanup errors
    }
  }
}

const DEFAULT_ADAPTER = {
  isSandbox: false,
  getNowMs: (uid) => getPracticeNowMs(uid),
  loadWorkspace: (classId, uid) => loadPracticeWorkspaceForStudent(classId, uid),
  recordReview: (args) => recordPracticeReview(args),
  recordSessionSummary: (args) => recordPracticeSessionSummary(args),
  saveProgression: (args) => saveStudentPracticeProgression(args),
  syncGoalContribution: (args) => syncStudentGoalContribution(args),
  onStateChange: null,
  onNavigateSection: null,
  onGoalContribSynced: null,
};

export function createStudentSpacedPracticeController({ adapter = null } = {}) {
  const io = {
    ...DEFAULT_ADAPTER,
    ...(adapter || {}),
    ...(adapter?.recordReview && !adapter?.saveProgression
      ? { saveProgression: ({ progress }) => Promise.resolve(progress || null) }
      : {}),
  };
  let mountEl = null;
  let loadToken = 0;
  let arcadeLoadSeq = 0;
  let activeArcadeHost = null;
  let lockerPreviewPlayer = null;
  let lockerDialogEl = null;
  let pointerDownOutsideLocker = false;
  let sessionKeydownHandler = null;

  const state = {
    uid: null,
    classes: [],
    selectedClassId: null,
    loading: false,
    error: '',
    nowMs: Date.now(),
    bank: null,
    progress: null,
    view: 'overview', // 'overview' | 'plain' | 'arcade' | 'revision' | 'summary'
    section: 'practice', // 'practice' | 'arcade' | 'mastery'
    masteryTab: 'sc', // 'sc' | 'history'
    scLessonFilter: 'all',
    scOpenLessonIds: null, // Set of expanded lessonIds (initialized once bank loads)
    plainScope: 'due', // 'due' | lessonId
    arcadeDeckScope: 'due', // 'due' | 'missed' | lessonId
    activeGameId: DEFAULT_GAME_ID,
    session: null,
    lastSummary: null,
    reviewFilter: 'needs_revision', // 'needs_revision' | 'last_wrong' | 'all'
    reviewLessonFilter: '',
    reviewSearch: '',
    expandedReviewIds: new Set(),
    sfxMuted: readSfxMutedPref(),
    lockerTab: 'avatars', // 'avatars' | 'themes' | 'tracks' | 'badges'
    lockerNotice: '',
    lockerNoticeTone: 'ok',
    previewTrackId: '',
  };

  function detachSessionKeyHandler() {
    if (sessionKeydownHandler && typeof document !== 'undefined') {
      document.removeEventListener('keydown', sessionKeydownHandler);
      sessionKeydownHandler = null;
    }
  }

  function syncSessionKeyHandler() {
    const activeInline =
      (state.view === 'plain' || state.view === 'revision') && Boolean(state.session);
    if (!activeInline) {
      detachSessionKeyHandler();
      return;
    }
    if (sessionKeydownHandler || typeof document === 'undefined') return;
    sessionKeydownHandler = (ev) => {
      if (ev.defaultPrevented || ev.repeat) return;
      if (ev.key !== 'Enter' || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
      if (state.view !== 'plain' && state.view !== 'revision') return;
      if (!state.session?.feedback || state.session?.saving) return;
      if (lockerDialogEl?.open) return;
      if (document.querySelector('dialog[open], .modal-backdrop.is-open')) return;
      const targetEl = ev.target instanceof Element ? ev.target : null;
      if (targetEl) {
        if (targetEl.closest('input, textarea, select, [contenteditable="true"]')) return;
        const hitAction = targetEl.closest('a, button');
        if (hitAction && hitAction.id !== 'sp-next-btn') return;
      }
      ev.preventDefault();
      advanceQuestion();
    };
    document.addEventListener('keydown', sessionKeydownHandler);
  }

  function stopLockerPreview({ refresh = false } = {}) {
    const wasPreviewing = Boolean(state.previewTrackId);
    state.previewTrackId = '';
    if (lockerPreviewPlayer) {
      try {
        lockerPreviewPlayer.stop({ fadeMs: 120 });
      } catch {
        // Ignore audio teardown errors
      }
    }
    if (refresh && wasPreviewing && lockerDialogEl?.open) {
      refreshLockerDialog();
    }
  }

  function toggleLockerTrackPreview(trackId) {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return;
    if (state.previewTrackId === cleanId) {
      stopLockerPreview({ refresh: true });
      const btn = lockerDialogEl?.querySelector(
        `[data-sp-preview-track="${globalThis.CSS?.escape ? globalThis.CSS.escape(cleanId) : cleanId}"]`
      );
      btn?.focus?.();
      return;
    }
    const track = getArcadeMusicTrack(cleanId);
    if (!track) return;
    if (!lockerPreviewPlayer) {
      lockerPreviewPlayer = createArcadeMusicPlayer({ volume: 0.55, muted: false });
    }
    state.previewTrackId = cleanId;
    try {
      lockerPreviewPlayer.setMuted(false);
      lockerPreviewPlayer.play(track);
      lockerPreviewPlayer.unlock();
    } catch {
      // Ignore Web Audio errors in headless/sandboxed environments
    }
    refreshLockerDialog();
    const btn = lockerDialogEl?.querySelector(
      `[data-sp-preview-track="${globalThis.CSS?.escape ? globalThis.CSS.escape(cleanId) : cleanId}"]`
    );
    btn?.focus?.();
  }

  function teardownArcade() {
    stopLockerPreview();
    arcadeLoadSeq += 1;
    if (activeArcadeHost) {
      activeArcadeHost.destroy();
      activeArcadeHost = null;
    }
  }

  function destroy() {
    detachSessionKeyHandler();
    teardownArcade();
    if (lockerPreviewPlayer) {
      try {
        lockerPreviewPlayer.destroy();
      } catch {
        // Ignore preview player cleanup errors
      }
      lockerPreviewPlayer = null;
    }
    if (lockerDialogEl) {
      try {
        if (lockerDialogEl.open) lockerDialogEl.close();
      } catch {
        // Ignore dialog close error
      }
      lockerDialogEl.remove();
      lockerDialogEl = null;
    }
    loadToken += 1;
    mountEl = null;
  }

  function getClassId(c) {
    return c?.id || c?.classId || null;
  }

  function currentClassObj() {
    return state.classes.find((c) => getClassId(c) === state.selectedClassId) || state.classes[0] || null;
  }

  function ensureScOpenDefaults(scLessons) {
    if (state.scOpenLessonIds instanceof Set) return;
    const defaults = new Set();
    for (const lesson of scLessons || []) {
      if (lesson.dueSubSkills > 0 || lesson.lessonNumber <= 2) {
        defaults.add(lesson.lessonId);
      }
    }
    if (defaults.size === 0 && scLessons?.length > 0) {
      defaults.add(scLessons[0].lessonId);
    }
    state.scOpenLessonIds = defaults;
  }

  function pickNextRecommendedSc(scLessons) {
    let bestDue = null;
    let bestProgress = null;
    let bestUnstarted = null;
    for (const lesson of scLessons || []) {
      for (const sc of lesson.criteria || []) {
        if (sc.practiseItemCount <= 0) continue;
        const candidate = {
          lessonId: lesson.lessonId,
          lessonNumber: lesson.lessonNumber,
          lessonTitle: lesson.title,
          ...sc,
        };
        if (sc.dueSubSkills > 0 && !bestDue) {
          bestDue = candidate;
        } else if (sc.masteredSubSkills < sc.totalSubSkills && sc.attainedLevel > 0 && !bestProgress) {
          bestProgress = candidate;
        } else if (sc.masteredSubSkills < sc.totalSubSkills && !bestUnstarted) {
          bestUnstarted = candidate;
        }
      }
    }
    return bestDue || bestProgress || bestUnstarted || null;
  }

  function buildSnapshot() {
    const bankEnabled = Boolean(state.bank?.enabled);
    if (!state.bank || !bankEnabled) {
      return {
        bank: state.bank,
        progress: state.progress,
        nowMs: state.nowMs,
        view: state.view,
        section: state.section,
        loading: state.loading,
        error: state.error || '',
        bankEnabled,
        hasClass: Boolean(currentClassObj()),
        selectedClassId: state.selectedClassId,
        summary: null,
        dueCount: 0,
        newCount: 0,
        readyCount: 0,
        needsRevisionCount: 0,
        dueQueueEntries: [],
        scLessons: [],
        totalSubSkills: 0,
        masteredSubSkills: 0,
        nextRecommendedSc: null,
        needsRevisionEntries: [],
        perGameBest: new Map(),
      };
    }
    const summary = summarizeStudentPractice({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    const dueInfo = buildDueQueue({
      bank: state.bank,
      cards: state.progress?.cards || {},
      nowMs: state.nowMs,
      limit: PLAIN_SESSION_LIMIT,
    });
    const revInfo = buildReviewedQuestionsList({
      bank: state.bank,
      progressDoc: state.progress,
      filter: 'needs_revision',
      nowMs: state.nowMs,
    });
    const scLessons = computeScProgression({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    ensureScOpenDefaults(scLessons);

    let totalSubSkills = 0;
    let masteredSubSkills = 0;
    for (const l of scLessons) {
      totalSubSkills += Number(l.totalSubSkills || 0);
      masteredSubSkills += Number(l.masteredSubSkills || 0);
    }

    const skillsById = new Map((state.bank.microSkills || []).map((s) => [s.skillId, s]));
    const cards = state.progress?.cards || {};
    const dueQueueEntries = (dueInfo.queue || []).slice(0, 6).map((entry) => {
      const item = entry.item;
      const card = cards[item.itemId] || null;
      const skill = skillsById.get(item.skillId) || null;
      const lessonNum = Number(String(item.lessonId || '').replace(/[^0-9]/g, '')) || null;
      const intervalLabel =
        entry.queueReason === 'new'
          ? 'New'
          : card?.intervalDays
            ? `${card.intervalDays} ${card.intervalDays === 1 ? 'day' : 'days'}`
            : 'Repair';
      return {
        item,
        queueReason: entry.queueReason,
        skill,
        lessonId: item.lessonId || '',
        lessonNumber: lessonNum,
        scId: item.scId || '',
        intervalLabel,
      };
    });

    return {
      bank: state.bank,
      progress: state.progress,
      nowMs: state.nowMs,
      view: state.view,
      section: state.section,
      loading: state.loading,
      error: state.error || '',
      bankEnabled: true,
      hasClass: Boolean(currentClassObj()),
      selectedClassId: state.selectedClassId,
      summary,
      dueCount: dueInfo.dueCount,
      newCount: dueInfo.newCount,
      readyCount: dueInfo.dueCount + dueInfo.newCount,
      needsRevisionCount: revInfo.counts.needsRevisionCount,
      dueQueueEntries,
      scLessons,
      totalSubSkills,
      masteredSubSkills,
      nextRecommendedSc: pickNextRecommendedSc(scLessons),
      needsRevisionEntries: (revInfo.entries || []).slice(0, 3),
      perGameBest: computePerGameBestMap(state.progress),
    };
  }

  function notifyHost() {
    if (typeof io.onStateChange === 'function') {
      io.onStateChange(buildSnapshot());
    }
  }

  let lockerBusy = false;

  async function syncMilestonesForCurrentState() {
    const cls = currentClassObj();
    const classId = getClassId(cls);
    if (!cls || !classId || !state.uid || !state.progress || !state.bank) {
      return { newlyUnlockedBadgeIds: [], newlyUnlockedAvatarIds: [] };
    }
    const scLessons = computeScProgression({
      bank: state.bank,
      progressDoc: state.progress,
      nowMs: state.nowMs,
    });
    const gam = evaluateGamificationState({
      progressDoc: state.progress,
      scLessons,
      nowMs: state.nowMs,
    });
    if (!gam.earnedMilestoneIds.length) {
      return { newlyUnlockedBadgeIds: [], newlyUnlockedAvatarIds: [] };
    }
    const syncRes = syncEarnedMilestoneUnlocks({
      classId,
      studentUid: state.uid,
      displayName: cls.displayName,
      existingProgress: state.progress,
      earnedIds: gam.earnedMilestoneIds,
    });
    if (syncRes.newlyUnlockedIds.length === 0) {
      return { newlyUnlockedBadgeIds: [], newlyUnlockedAvatarIds: [] };
    }
    try {
      const saved = await io.saveProgression({
        classId,
        studentUid: state.uid,
        displayName: cls.displayName,
        progress: syncRes.progress,
      });
      state.progress = saved || syncRes.progress;
      notifyHost();
    } catch (err) {
      state.error = err?.message || 'Could not sync unlocked milestones.';
    }
    return {
      newlyUnlockedBadgeIds: syncRes.newlyUnlockedIds.filter((id) => id.startsWith('badge:')),
      newlyUnlockedAvatarIds: syncRes.newlyUnlockedIds.filter((id) => id.startsWith('avatar:')),
    };
  }

  function refreshLockerDialog() {
    if (!lockerDialogEl) return;
    lockerDialogEl.innerHTML = renderLockerDialogBody({
      state,
      snap: buildSnapshot(),
    });
  }

  async function handleLockerUnlock({ unlockId, costCredits, equipSlot, equipValue }) {
    if (lockerBusy) return;
    const cls = currentClassObj();
    const classId = getClassId(cls);
    if (!cls || !classId || !state.uid || !unlockId) return;
    const res = applyProgressionUnlock({
      classId,
      studentUid: state.uid,
      displayName: cls.displayName,
      existingProgress: state.progress,
      unlockId,
      costCredits,
      equipSlot,
      equipValue,
    });
    if (!res.ok) {
      state.lockerNotice = res.error || 'Could not unlock item.';
      state.lockerNoticeTone = 'error';
      refreshLockerDialog();
      return;
    }
    lockerBusy = true;
    try {
      const saved = await io.saveProgression({
        classId,
        studentUid: state.uid,
        displayName: cls.displayName,
        progress: res.progress,
      });
      state.progress = saved || res.progress;
      state.lockerNotice = 'Unlocked and equipped!';
      state.lockerNoticeTone = 'ok';
      playPracticeChime('correct', state.sfxMuted);
      notifyHost();
      render();
      refreshLockerDialog();
    } catch (err) {
      state.lockerNotice = err?.message || 'Could not save unlock. Try again.';
      state.lockerNoticeTone = 'error';
      refreshLockerDialog();
    } finally {
      lockerBusy = false;
    }
  }

  async function handleLockerEquip(slot, value) {
    if (lockerBusy) return;
    const cls = currentClassObj();
    const classId = getClassId(cls);
    if (!cls || !classId || !state.uid) return;
    const res = applyProgressionEquip({
      classId,
      studentUid: state.uid,
      displayName: cls.displayName,
      existingProgress: state.progress,
      slot,
      value,
    });
    if (!res.ok) {
      state.lockerNotice = res.error || 'Could not equip option.';
      state.lockerNoticeTone = 'error';
      refreshLockerDialog();
      return;
    }
    lockerBusy = true;
    try {
      const saved = await io.saveProgression({
        classId,
        studentUid: state.uid,
        displayName: cls.displayName,
        progress: res.progress,
      });
      state.progress = saved || res.progress;
      state.lockerNotice = slot === 'avatar' ? 'Lab avatar equipped! Shows in Friday Live Games too.' : 'Equipped!';
      state.lockerNoticeTone = 'ok';
      playPracticeChime('correct', state.sfxMuted);
      notifyHost();
      render();
      refreshLockerDialog();
    } catch (err) {
      state.lockerNotice = err?.message || 'Could not save selection. Try again.';
      state.lockerNoticeTone = 'error';
      refreshLockerDialog();
    } finally {
      lockerBusy = false;
    }
  }

  function getOrCreateLockerDialog() {
    if (lockerDialogEl && document.body.contains(lockerDialogEl)) return lockerDialogEl;
    const dlg = document.createElement('dialog');
    dlg.className = 'sp-locker-dialog';
    dlg.setAttribute('aria-labelledby', 'sp-locker-title');
    dlg.setAttribute('closedby', 'any');

    if (typeof HTMLDialogElement === 'undefined' || !('closedBy' in HTMLDialogElement.prototype)) {
      dlg.addEventListener('pointerdown', (e) => {
        pointerDownOutsideLocker = e.target === dlg;
      });
      dlg.addEventListener('pointerup', (e) => {
        if (pointerDownOutsideLocker && e.target === dlg) {
          dlg.close();
        }
        pointerDownOutsideLocker = false;
      });
    }

    dlg.addEventListener('close', () => {
      stopLockerPreview();
      state.lockerNotice = '';
      render();
    });

    dlg.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      const tabBtn = target.closest('[data-sp-locker-tab]');
      if (tabBtn) {
        const nextTab = tabBtn.dataset.spLockerTab;
        if (['avatars', 'themes', 'tracks', 'badges'].includes(nextTab)) {
          if (nextTab !== 'tracks') stopLockerPreview();
          state.lockerTab = nextTab;
          state.lockerNotice = '';
          refreshLockerDialog();
        }
        return;
      }
      const previewBtn = target.closest('[data-sp-preview-track]');
      if (previewBtn) {
        toggleLockerTrackPreview(previewBtn.dataset.spPreviewTrack);
        return;
      }
      const unlockBtn = target.closest('[data-sp-unlock-item]');
      if (unlockBtn) {
        handleLockerUnlock({
          unlockId: unlockBtn.dataset.spUnlockItem,
          costCredits: Number(unlockBtn.dataset.spUnlockCost || 0),
          equipSlot: unlockBtn.dataset.spEquipSlot || null,
          equipValue: unlockBtn.dataset.spEquipValue ?? null,
        });
        return;
      }
      const equipAvatarBtn = target.closest('[data-sp-equip-avatar]');
      if (equipAvatarBtn) {
        handleLockerEquip('avatar', equipAvatarBtn.dataset.spEquipAvatar);
        return;
      }
      const equipThemeBtn = target.closest('[data-sp-equip-theme]');
      if (equipThemeBtn) {
        handleLockerEquip('theme', equipThemeBtn.dataset.spEquipTheme);
        return;
      }
      const equipTrackBtn = target.closest('[data-sp-equip-track]');
      if (equipTrackBtn) {
        handleLockerEquip('track', equipTrackBtn.dataset.spEquipTrack ?? '');
      }
    });

    document.body.appendChild(dlg);
    lockerDialogEl = dlg;
    return dlg;
  }

  function openLocker(tab = null) {
    if (!state.uid) return;
    if (tab && ['avatars', 'themes', 'tracks', 'badges'].includes(tab)) {
      state.lockerTab = tab;
    }
    state.lockerNotice = '';
    const dlg = getOrCreateLockerDialog();
    refreshLockerDialog();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') {
        dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }
    }
  }

  async function refreshClassData() {
    const cls = currentClassObj();
    const classId = getClassId(cls);
    if (!cls || !classId || !state.uid) {
      state.bank = null;
      state.progress = null;
      notifyHost();
      render();
      return;
    }
    const token = ++loadToken;
    state.loading = true;
    state.error = '';
    notifyHost();
    render();
    try {
      const [nowMs, workspace] = await Promise.all([
        io.getNowMs(state.uid),
        io.loadWorkspace(classId, state.uid),
      ]);
      if (token !== loadToken) return;
      state.nowMs = nowMs;
      state.bank = workspace.bank;
      state.progress = workspace.progress;
      state.loading = false;
      notifyHost();
      render();
    } catch (err) {
      if (token !== loadToken) return;
      state.loading = false;
      state.error = err?.message || 'Could not load spaced practice progress.';
      notifyHost();
      render();
    }
  }

  function reload({ resetView = true } = {}) {
    if (resetView) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
    }
    return refreshClassData();
  }

  function setNowMs(nextNowMs, { resetView = false } = {}) {
    if (!Number.isFinite(Number(nextNowMs))) return;
    state.nowMs = Number(nextNowMs);
    if (resetView && (state.view === 'plain' || state.view === 'arcade' || state.view === 'revision')) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
    }
    notifyHost();
    render();
  }

  function setSection(nextSection, { resetActive = false, masteryTab = null } = {}) {
    const valid = ['practice', 'arcade', 'mastery'].includes(nextSection) ? nextSection : 'practice';
    state.section = valid;
    if (masteryTab === 'sc' || masteryTab === 'history') {
      state.masteryTab = masteryTab;
    }
    if (resetActive && state.view !== 'overview') {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
    }
    notifyHost();
    render();
  }

  function setSelectedClass(classId) {
    if (!classId || classId === state.selectedClassId) return;
    if (!state.classes.some((c) => getClassId(c) === classId)) return;
    teardownArcade();
    state.selectedClassId = classId;
    state.view = 'overview';
    state.session = null;
    state.lastSummary = null;
    state.scOpenLessonIds = null;
    refreshClassData();
  }

  function mount({ mountEl: el, uid, classes, selectedClassId = null, section = null, forceReload = false }) {
    mountEl = el;
    if (!mountEl) return;
    const prevKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    state.uid = uid;
    state.classes = Array.isArray(classes) ? classes : [];
    if (selectedClassId && state.classes.some((c) => getClassId(c) === selectedClassId)) {
      state.selectedClassId = selectedClassId;
    } else if (!state.selectedClassId || !state.classes.some((c) => getClassId(c) === state.selectedClassId)) {
      state.selectedClassId = getClassId(state.classes[0]);
    }
    if (section && ['practice', 'arcade', 'mastery'].includes(section)) {
      state.section = section;
    }
    const nextKey = `${state.uid}:${state.classes.map((c) => getClassId(c)).join(',')}`;
    if (forceReload || prevKey !== nextKey || !state.bank) {
      teardownArcade();
      state.view = 'overview';
      state.session = null;
      state.lastSummary = null;
      state.scOpenLessonIds = null;
      refreshClassData();
    } else {
      notifyHost();
      render();
    }
  }

  function startPlainSession({ lessonId = null, scId = null, skillId = null, focusLabel = '' } = {}) {
    if (!state.bank || !state.uid) return;
    teardownArcade();

    const feeder = createPracticeFeeder({
      bank: state.bank,
      getCards: () => state.progress?.cards || {},
      getNowMs: () => state.nowMs,
      studentUid: state.uid,
      runId: `plain_${Date.now().toString(36)}`,
      lessonId,
      scId,
      skillId,
    });
    const status = feeder.getQueueStatus();
    if (status.totalEligible === 0) {
      state.error = focusLabel
        ? `No enabled spaced practice items are available yet for ${focusLabel}.`
        : 'No practice questions are enabled for this class yet.';
      render();
      return;
    }

    const items = [];
    const drawnIds = new Set();
    while (items.length < PLAIN_SESSION_LIMIT) {
      const entry = feeder.next({ allowFreePlay: false, excludeItemIds: drawnIds });
      if (!entry) break;
      drawnIds.add(entry.item.itemId);
      items.push(entry);
    }

    if (items.length === 0) {
      const freeLimit = Math.min(PLAIN_SESSION_LIMIT, status.totalEligible);
      while (items.length < freeLimit) {
        const entry = feeder.next({ allowFreePlay: true, excludeItemIds: drawnIds });
        if (!entry) break;
        drawnIds.add(entry.item.itemId);
        items.push(entry);
      }
    }

    if (items.length === 0) {
      state.error = 'No practice questions are available right now.';
      render();
      return;
    }

    const startedPerf = performance.now();
    state.session = {
      mode: 'plain',
      focusLabel,
      items,
      sessionItems: [],
      revisionSourceIds: [],
      index: 0,
      draftChoice: null,
      draftText: '',
      draftBlanks: {},
      spellingNudgeUsed: false,
      spellingWarning: '',
      feedback: null,
      saving: false,
      scienceAnswered: 0,
      scienceCorrect: 0,
      freePlayAnswered: 0,
      freePlayCorrect: 0,
      gameScore: 0,
      bonusPoints: 0,
      streak: 0,
      bestStreak: 0,
      responseTimesMs: [],
      questionStartedPerf: startedPerf,
      sessionCreditsEarned: 0,
      repairedCount: 0,
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      newlyMasteredSkillIds: [],
    };
    state.view = 'plain';
    state.error = '';
    render();
  }

  async function startArcadeGame(gameId = DEFAULT_GAME_ID) {
    if (!state.bank || !state.uid) return;
    const cls = currentClassObj();
    if (!cls) return;
    const gameMeta = getArcadeGame(gameId);
    if (!gameMeta) return;
    if (!Array.isArray(state.bank.items) || state.bank.items.length === 0) {
      state.error = 'No practice questions are enabled for this class yet.';
      render();
      return;
    }

    teardownArcade();
    const seq = ++arcadeLoadSeq;
    state.session = null;
    state.lastSummary = null;
    state.activeGameId = gameMeta.id;
    state.view = 'arcade';
    state.error = '';
    render();

    const arcadeHostEl = mountEl?.querySelector('[data-sp-arcade-mount]');
    if (!arcadeHostEl) return;
    arcadeHostEl.innerHTML = `<div class="pilot-card"><p class="pilot-muted">Loading ${escapeHtml(gameMeta.title)}...</p></div>`;

    let gamePlugin;
    try {
      gamePlugin = await loadArcadeGamePlugin(gameMeta.id);
    } catch (err) {
      if (seq !== arcadeLoadSeq || !mountEl || state.view !== 'arcade') return;
      state.view = 'overview';
      state.error = err?.message || `Could not load ${gameMeta.title}.`;
      render();
      return;
    }

    if (seq !== arcadeLoadSeq || !mountEl || state.view !== 'arcade' || !gamePlugin) return;
    const currentMountEl = mountEl.querySelector('[data-sp-arcade-mount]');
    if (!currentMountEl) return;
    currentMountEl.innerHTML = '';

    activeArcadeHost = createArcadeHost({
      mountEl: currentMountEl,
      gamePlugin,
      bank: state.bank,
      studentUid: state.uid,
      cls,
      getProgress: () => state.progress,
      setProgress: (nextProgress) => {
        state.progress = nextProgress;
        notifyHost();
      },
      getNowMs: () => state.nowMs,
      io,
      isSandbox: io.isSandbox,
      showPeriodicTable: true,
      onOpenPeriodicTable: () => openPeriodicTableModal({ showTimerButton: false }),
      onComplete: async (summary) => {
        teardownArcade();
        if (summary?.saveError) {
          state.error = summary.saveError;
        }
        const milestoneSync = await syncMilestonesForCurrentState();
        const baseDelta = summary?.progressionDelta || {};
        const mergedDelta = {
          ...baseDelta,
          newlyUnlockedBadgeIds: milestoneSync.newlyUnlockedBadgeIds,
          newlyUnlockedAvatarIds: milestoneSync.newlyUnlockedAvatarIds,
        };
        state.lastSummary = summary ? { ...summary, progressionDelta: mergedDelta } : summary;
        if (
          mergedDelta.dailyGoalJustCompleted ||
          mergedDelta.shieldEarned ||
          mergedDelta.newlyMasteredSkillIds?.length > 0 ||
          mergedDelta.newlyUnlockedBadgeIds.length > 0 ||
          mergedDelta.newlyUnlockedAvatarIds.length > 0
        ) {
          playPracticeChime('celebrate', state.sfxMuted);
        }
        if (summary?.goalContribSynced) {
          io.onGoalContribSynced?.({ classId: getClassId(cls) });
        }
        state.view = 'summary';
        render();
      },
    });
  }

  function startRevisionSession({ itemIds = null, lessonId = null, scId = null, focusLabel = '' } = {}) {
    if (!state.bank || !state.uid) return;
    teardownArcade();
    const cards = state.progress?.cards || {};
    const built = buildMissedRevisionQueue({
      bank: state.bank,
      cards,
      studentUid: state.uid,
      itemIds,
      lessonId,
      scId,
    });

    if (built.queue.length === 0) {
      state.error = 'No missed or lapsed questions are currently in your revision queue.';
      render();
      return;
    }

    const startedPerf = performance.now();
    state.session = {
      mode: 'revision',
      focusLabel: focusLabel || 'Missed & lapsed questions (practice only)',
      items: built.queue.map((entry) => ({ ...entry, affectsSchedule: false })),
      sessionItems: [],
      revisionSourceIds: built.queue.map((q) => q.item.itemId),
      index: 0,
      draftChoice: null,
      draftText: '',
      draftBlanks: {},
      spellingNudgeUsed: false,
      spellingWarning: '',
      feedback: null,
      saving: false,
      scienceAnswered: 0,
      scienceCorrect: 0,
      freePlayAnswered: 0,
      freePlayCorrect: 0,
      gameScore: 0,
      bonusPoints: 0,
      streak: 0,
      bestStreak: 0,
      responseTimesMs: [],
      questionStartedPerf: startedPerf,
      sessionCreditsEarned: 0,
      repairedCount: 0,
      dailyGoalJustCompleted: false,
      shieldEarned: false,
      newlyMasteredSkillIds: [],
    };
    state.view = 'revision';
    state.error = '';
    render();
  }

  async function submitCurrentAnswer() {
    const sess = state.session;
    const cls = currentClassObj();
    if (!sess || !cls || sess.saving || sess.feedback) return;
    const current = sess.items[sess.index];
    if (!current) return;

    const turn = current.turn;
    const validation = validateDraftAnswer({
      turn,
      draftChoice: sess.draftChoice,
      draftText: sess.draftText,
      draftBlanks: sess.draftBlanks,
    });
    if (!validation.ok) {
      state.error = validation.error;
      render();
      return;
    }

    if (!sess.spellingNudgeUsed) {
      const spellingRes = detectNearSpellingMiss({
        turn,
        response: validation.response,
      });
      if (spellingRes.isNearMiss) {
        state.error = '';
        sess.spellingNudgeUsed = true;
        sess.spellingWarning = 'Close! Check your spelling and try once more.';
        render();
        const flaggedKey = spellingRes.fieldKeys?.[0];
        const flaggedEl = flaggedKey
          ? mountEl?.querySelector(`[data-sp-blank-key="${flaggedKey.replace(/"/g, '\\"')}"]`)
          : mountEl?.querySelector('#sp-structured-input, [data-sp-blank-key]');
        flaggedEl?.focus?.({ preventScroll: true });
        return;
      }
    }

    state.error = '';
    sess.spellingWarning = '';
    sess.saving = true;
    render();

    const responseMs = Math.max(250, Math.round(performance.now() - sess.questionStartedPerf));
    const evalResult = evaluatePracticeResponse({
      turn,
      response: validation.response,
      bank: state.bank,
    });

    const isCorrect = Boolean(evalResult.isCorrect);
    const isRevision = sess.mode === 'revision';
    const affectsSchedule = !isRevision && current.affectsSchedule !== false;
    sess.responseTimesMs.push(responseMs);

    const fieldResultsMap = normalizeFieldResultsMap(evalResult.fieldResults);
    const answerFields = turn.renderedKind === 'multi_blank' ? { ...(sess.draftBlanks || {}) } : null;
    const fieldResultsBool =
      turn.renderedKind === 'multi_blank'
        ? Object.fromEntries(Object.entries(fieldResultsMap).map(([k, r]) => [k, Boolean(r?.isCorrect)]))
        : null;

    try {
      let nextReviewLabel = isRevision
        ? 'Practice only · Due date unchanged'
        : 'Free Play · Schedule unchanged';

      if (affectsSchedule) {
        const reviewSnapshot = {
          lastPrompt: turn.renderedPrompt || current.item.prompt || '',
          lastAnswerDisplay: evalResult.studentAnswerDisplay || '',
          lastExpectedDisplay: evalResult.expectedDisplay || '',
          lastAnswerFields: answerFields,
          lastFieldResults: fieldResultsBool,
          lastMisconceptionId: isCorrect ? null : (evalResult.misconceptionId || null),
          lastReviewNumber: current.reviewNumber,
          lastDayKey: current.dayKey,
        };
        const { progress, nextCard, progressionDelta } = await io.recordReview({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          item: current.item,
          isCorrect,
          misconceptionId: evalResult.misconceptionId,
          mode: 'plain',
          nowMs: state.nowMs,
          reviewSnapshot,
          bank: state.bank,
        });
        state.progress = progress;
        if (progressionDelta) {
          sess.sessionCreditsEarned =
            Number(sess.sessionCreditsEarned || 0) + Number(progressionDelta.creditsEarned || 0);
          if (progressionDelta.repairedLapse) {
            sess.repairedCount = Number(sess.repairedCount || 0) + 1;
          }
          if (progressionDelta.dailyGoalJustCompleted) {
            sess.dailyGoalJustCompleted = true;
          }
          if (progressionDelta.shieldEarned) {
            sess.shieldEarned = true;
          }
          if (
            progressionDelta.newlyMasteredSkillId &&
            !sess.newlyMasteredSkillIds.includes(progressionDelta.newlyMasteredSkillId)
          ) {
            sess.newlyMasteredSkillIds.push(progressionDelta.newlyMasteredSkillId);
          }
        }
        notifyHost();
        sess.scienceAnswered += 1;
        if (isCorrect) sess.scienceCorrect += 1;
        nextReviewLabel = formatNextReviewLabel(nextCard, state.nowMs);
      } else if (isRevision) {
        sess.scienceAnswered += 1;
        if (isCorrect) sess.scienceCorrect += 1;
      } else {
        sess.freePlayAnswered += 1;
        if (isCorrect) sess.freePlayCorrect += 1;
      }
      playPracticeChime(isCorrect ? 'correct' : 'subtleMiss', state.sfxMuted);

      sess.sessionItems.push({
        item: current.item,
        turn,
        isCorrect,
        queueReason: current.queueReason,
        affectsSchedule,
        studentAnswerDisplay: evalResult.studentAnswerDisplay || '',
        expectedDisplay: evalResult.expectedDisplay || '',
        explanation: evalResult.explanation || '',
        misconception: evalResult.misconception || null,
        fieldResults: fieldResultsMap,
        answerFields,
        responseText: turn.renderedKind === 'structured' ? String(sess.draftText || '') : '',
      });

      sess.feedback = {
        isCorrect,
        expectedDisplay: evalResult.expectedDisplay,
        explanation: evalResult.explanation || '',
        fieldResults: fieldResultsMap,
        misconception: evalResult.misconception,
        nextReviewLabel,
        pointsAwarded: 0,
        multiplier: 1,
        complexityWeight: 1,
      };
    } catch (err) {
      state.error = err?.message || 'Could not save review progress. Check your connection.';
    } finally {
      sess.saving = false;
      render();
      if (sess.feedback) {
        mountEl?.querySelector('#sp-next-btn')?.focus?.({ preventScroll: true });
      }
    }
  }

  function advanceQuestion() {
    const sess = state.session;
    if (!sess) return;
    if (sess.index + 1 >= sess.items.length) {
      finishSession();
      return;
    }
    sess.index += 1;
    sess.draftChoice = null;
    sess.draftText = '';
    sess.draftBlanks = {};
    sess.spellingNudgeUsed = false;
    sess.spellingWarning = '';
    sess.feedback = null;
    sess.questionStartedPerf = performance.now();
    render();
  }

  async function finishSession() {
    teardownArcade();
    const sess = state.session;
    const cls = currentClassObj();
    if (!sess || !cls) {
      state.view = 'overview';
      state.session = null;
      render();
      return;
    }

    const avgResponseMs =
      sess.responseTimesMs.length > 0
        ? Math.round(sess.responseTimesMs.reduce((a, b) => a + b, 0) / sess.responseTimesMs.length)
        : 0;

    const totalAnswered = sess.scienceAnswered + (sess.freePlayAnswered || 0);
    if (sess.mode !== 'revision' && totalAnswered > 0) {
      const beforeProg = state.progress?.progression || {};
      const creditsBefore = Number(beforeProg.labCredits || 0);
      const shieldsBefore = Number(beforeProg.streakShields || 0);
      const lastDailyBefore = String(beforeProg.lastDailyBonusDayKey || '');
      try {
        state.progress = await io.recordSessionSummary({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          mode: sess.mode,
          scienceAnswered: sess.scienceAnswered,
          scienceCorrect: sess.scienceCorrect,
          freePlayAnswered: sess.freePlayAnswered || 0,
          freePlayCorrect: sess.freePlayCorrect || 0,
          gameScore: 0,
          bonusPoints: 0,
          bestStreak: 0,
          avgResponseMs,
          nowMs: state.nowMs,
        });
        const afterProg = state.progress?.progression || {};
        const summaryCredits = Math.max(0, Number(afterProg.labCredits || 0) - creditsBefore);
        sess.sessionCreditsEarned = Number(sess.sessionCreditsEarned || 0) + summaryCredits;
        if (afterProg.lastDailyBonusDayKey && afterProg.lastDailyBonusDayKey !== lastDailyBefore) {
          sess.dailyGoalJustCompleted = true;
        }
        if (Number(afterProg.streakShields || 0) > shieldsBefore) {
          sess.shieldEarned = true;
        }
        if (!io.isSandbox && typeof io.syncGoalContribution === 'function') {
          await io.syncGoalContribution({
            classId: getClassId(cls),
            studentUid: state.uid,
            addedReviews: totalAnswered,
            dailyGoalJustHit: Boolean(sess.dailyGoalJustCompleted),
            nowMs: state.nowMs,
          }).catch(() => null);
          io.onGoalContribSynced?.({ classId: getClassId(cls) });
        }
        notifyHost();
      } catch (err) {
        state.error = err?.message || 'Could not save session summary.';
      }
    } else if (sess.mode === 'revision' && sess.scienceCorrect > 0) {
      try {
        const revRes = applyRevisionRepairCredits({
          classId: getClassId(cls),
          studentUid: state.uid,
          displayName: cls.displayName,
          existingProgress: state.progress,
          repairedCorrectCount: sess.scienceCorrect,
          nowMs: state.nowMs,
        });
        if (revRes.creditsEarned > 0) {
          const saved = await io.saveProgression({
            classId: getClassId(cls),
            studentUid: state.uid,
            displayName: cls.displayName,
            progress: revRes.progress,
          });
          state.progress = saved || revRes.progress;
          sess.sessionCreditsEarned =
            Number(sess.sessionCreditsEarned || 0) + revRes.creditsEarned;
          sess.repairedCount = Math.max(
            Number(sess.repairedCount || 0),
            Math.min(10, Number(sess.scienceCorrect || 0))
          );
          notifyHost();
        }
      } catch (err) {
        state.error = err?.message || 'Could not save revision repair credits.';
      }
    }

    const milestoneSync =
      totalAnswered > 0
        ? await syncMilestonesForCurrentState()
        : { newlyUnlockedBadgeIds: [], newlyUnlockedAvatarIds: [] };

    const progressionDelta = {
      creditsEarned: Number(sess.sessionCreditsEarned || 0),
      repairedCount: Number(sess.repairedCount || 0),
      dailyGoalJustCompleted: Boolean(sess.dailyGoalJustCompleted),
      shieldEarned: Boolean(sess.shieldEarned),
      newlyMasteredSkillIds: [...(sess.newlyMasteredSkillIds || [])],
      newlyUnlockedBadgeIds: milestoneSync.newlyUnlockedBadgeIds,
      newlyUnlockedAvatarIds: milestoneSync.newlyUnlockedAvatarIds,
    };

    if (
      progressionDelta.dailyGoalJustCompleted ||
      progressionDelta.shieldEarned ||
      progressionDelta.newlyMasteredSkillIds.length > 0 ||
      progressionDelta.newlyUnlockedBadgeIds.length > 0 ||
      progressionDelta.newlyUnlockedAvatarIds.length > 0
    ) {
      playPracticeChime('celebrate', state.sfxMuted);
    }

    const missedItemIds = sess.sessionItems.filter((x) => !x.isCorrect).map((x) => x.item.itemId);
    state.lastSummary = {
      mode: sess.mode,
      focusLabel: sess.focusLabel || '',
      scienceAnswered: sess.scienceAnswered,
      scienceCorrect: sess.scienceCorrect,
      sciencePct:
        sess.scienceAnswered > 0
          ? Math.round((sess.scienceCorrect / sess.scienceAnswered) * 100)
          : null,
      freePlayAnswered: sess.freePlayAnswered || 0,
      freePlayCorrect: sess.freePlayCorrect || 0,
      gameScore: 0,
      bonusPoints: 0,
      bestStreak: 0,
      avgResponseMs,
      endedByTimer: false,
      sessionItems: sess.sessionItems,
      missedItemIds,
      revisionSourceIds: sess.revisionSourceIds || [],
      progressionDelta,
    };
    state.session = null;
    state.view = 'summary';
    render();
  }

  function wireReviewedListEvents(containerEl) {
    if (!containerEl) return;
    containerEl.querySelectorAll('[data-sp-reviewed-item]').forEach((detailsEl) => {
      detailsEl.addEventListener('toggle', () => {
        const itemId = detailsEl.dataset.spReviewedItem;
        if (!itemId) return;
        const wasOpen = state.expandedReviewIds.has(itemId);
        if (detailsEl.open) {
          state.expandedReviewIds.add(itemId);
        } else {
          state.expandedReviewIds.delete(itemId);
        }
        if (detailsEl.open && !wasOpen) {
          refreshReviewedListDom();
        }
      });
    });

    containerEl.querySelectorAll('[data-sp-revise-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.spReviseItem;
        if (!itemId) return;
        startRevisionSession({ itemIds: [itemId], focusLabel: 'Single question revision' });
      });
    });
  }

  function refreshReviewedListDom() {
    const wrap = mountEl?.querySelector('[data-sp-reviewed-list-wrap]');
    if (!wrap || !state.bank) return;
    const reviewData = buildReviewedQuestionsList({
      bank: state.bank,
      progressDoc: state.progress,
      filter: state.reviewFilter,
      lessonId: state.reviewLessonFilter || null,
      search: state.reviewSearch,
      nowMs: state.nowMs,
    });
    wrap.innerHTML = renderReviewedListMarkup({ state, reviewData });
    wireStimulusFallbacks(wrap);
    wireReviewedListEvents(wrap);
  }

  function renderCurrentOverview() {
    return renderOverview({
      state,
      io,
      cls: currentClassObj(),
      buildSnapshot,
    });
  }

  function render() {
    if (!mountEl) return;
    if (state.view === 'arcade') {
      detachSessionKeyHandler();
      if (activeArcadeHost && mountEl.querySelector('[data-sp-arcade-mount]')) {
        return;
      }
      mountEl.innerHTML = '<div class="sp-arcade-host-wrap" data-sp-arcade-mount></div>';
      return;
    }
    if (state.view === 'plain' || state.view === 'revision') {
      mountEl.innerHTML = renderActiveSession({
        state,
        io,
        fallbackOverview: renderCurrentOverview,
      });
    } else if (state.view === 'summary') {
      mountEl.innerHTML = renderSummary({
        state,
        io,
        fallbackOverview: renderCurrentOverview,
      });
    } else {
      mountEl.innerHTML = renderCurrentOverview();
    }
    syncSessionKeyHandler();
    wireStimulusFallbacks(mountEl);
    wireEvents();
  }

  function wireEvents() {
    if (!mountEl) return;

    mountEl.querySelector('#sp-student-class-select')?.addEventListener('change', (e) => {
      state.selectedClassId = e.target.value;
      refreshClassData();
    });

    mountEl.querySelector('#sp-plain-scope-select')?.addEventListener('change', (e) => {
      state.plainScope = e.target.value || 'due';
    });

    mountEl.querySelector('#sp-start-plain-btn')?.addEventListener('click', () => {
      startPlainSession();
    });

    mountEl.querySelector('#sp-start-plain-scoped-btn')?.addEventListener('click', () => {
      const scope = mountEl?.querySelector('#sp-plain-scope-select')?.value || state.plainScope || 'due';
      state.plainScope = scope;
      if (scope === 'due') {
        startPlainSession();
      } else {
        startPlainSession({ lessonId: scope, focusLabel: `Lesson ${scope.replace(/[^0-9]/g, '')}` });
      }
    });

    mountEl.querySelector('[data-sp-start-freeplay]')?.addEventListener('click', () => {
      startPlainSession();
    });

    mountEl.querySelectorAll('[data-sp-goto-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSec = btn.dataset.spGotoSection;
        if (!nextSec) return;
        if (typeof io.onNavigateSection === 'function') {
          io.onNavigateSection(nextSec);
        } else {
          setSection(nextSec);
        }
      });
    });

    mountEl.querySelectorAll('[data-sp-mastery-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.spMasteryTab;
        if (!nextTab || state.masteryTab === nextTab) return;
        state.masteryTab = nextTab;
        render();
      });
    });

    mountEl.querySelectorAll('[data-sp-sc-lesson-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLesson = btn.dataset.spScLessonFilter || 'all';
        if (state.scLessonFilter === nextLesson) return;
        state.scLessonFilter = nextLesson;
        render();
      });
    });

    mountEl.querySelector('#sp-toggle-all-sc-btn')?.addEventListener('click', () => {
      const scLessons = computeScProgression({
        bank: state.bank,
        progressDoc: state.progress,
        nowMs: state.nowMs,
      });
      ensureScOpenDefaults(scLessons);
      const allOpen = scLessons.every((l) => state.scOpenLessonIds.has(l.lessonId));
      if (allOpen) {
        state.scOpenLessonIds.clear();
      } else {
        scLessons.forEach((l) => state.scOpenLessonIds.add(l.lessonId));
      }
      render();
    });

    mountEl.querySelectorAll('[data-sp-lesson-group]').forEach((detailsEl) => {
      detailsEl.addEventListener('toggle', () => {
        const lid = detailsEl.dataset.spLessonGroup;
        if (!lid) return;
        if (!(state.scOpenLessonIds instanceof Set)) state.scOpenLessonIds = new Set();
        if (detailsEl.open) state.scOpenLessonIds.add(lid);
        else state.scOpenLessonIds.delete(lid);
      });
    });

    mountEl.querySelectorAll('[data-sp-launch-game], [data-sp-featured-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        startArcadeGame(btn.dataset.spLaunchGame || btn.dataset.spFeaturedGame || DEFAULT_GAME_ID);
      });
    });

    mountEl.querySelector('#sp-revise-missed-btn')?.addEventListener('click', () => {
      startRevisionSession({
        lessonId: state.reviewLessonFilter || null,
        focusLabel: 'Missed & lapsed questions (practice only)',
      });
    });

    mountEl.querySelectorAll('[data-sp-start-revision-inline]').forEach((btn) => {
      btn.addEventListener('click', () => {
        startRevisionSession({
          focusLabel: 'Missed & lapsed questions (practice only)',
        });
      });
    });

    mountEl.querySelector('#sp-summary-revise-missed-btn')?.addEventListener('click', () => {
      const missedIds = state.lastSummary?.missedItemIds || [];
      if (missedIds.length === 0) return;
      startRevisionSession({
        itemIds: missedIds,
        focusLabel: 'Session missed questions (practice only)',
      });
    });

    mountEl.querySelector('#sp-summary-revise-again-btn')?.addEventListener('click', () => {
      const ids = state.lastSummary?.revisionSourceIds || [];
      if (ids.length === 0) return;
      startRevisionSession({
        itemIds: ids,
        focusLabel: state.lastSummary?.focusLabel || 'Practice-only revision',
      });
    });

    mountEl.querySelectorAll('[data-sp-review-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextFilter = btn.dataset.spReviewFilter;
        if (!nextFilter || state.reviewFilter === nextFilter) return;
        state.reviewFilter = nextFilter;
        render();
      });
    });

    mountEl.querySelector('#sp-review-lesson-select')?.addEventListener('change', (e) => {
      state.reviewLessonFilter = e.target.value || '';
      refreshReviewedListDom();
    });

    mountEl.querySelector('#sp-review-search')?.addEventListener('input', (e) => {
      state.reviewSearch = e.target.value || '';
      refreshReviewedListDom();
    });

    wireReviewedListEvents(mountEl);

    mountEl.querySelectorAll('[data-sp-practice-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lessonId, scId] = String(btn.dataset.spPracticeSc || '').split('::');
        const focusLabel = btn.dataset.spPracticeLabel || `${lessonId} ${scId}`;
        if (!lessonId) return;
        startPlainSession({ lessonId, scId: scId || null, focusLabel });
      });
    });

    mountEl.querySelectorAll('[data-sp-open-locker]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openLocker();
      });
    });

    mountEl.querySelectorAll('[data-sp-toggle-sfx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sfxMuted = !state.sfxMuted;
        writeSfxMutedPref(state.sfxMuted);
        if (!state.sfxMuted) {
          playPracticeChime('correct', false);
        }
        render();
      });
    });

    mountEl.querySelectorAll('[data-sp-tile-sc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = String(btn.dataset.spTileSc || '');
        const [lessonId] = val.split('::');
        if (!lessonId || !val) return;
        if (!(state.scOpenLessonIds instanceof Set)) state.scOpenLessonIds = new Set();
        state.scOpenLessonIds.add(lessonId);
        if (state.scLessonFilter !== 'all' && state.scLessonFilter !== lessonId) {
          state.scLessonFilter = 'all';
        }
        render();
        const escapedVal = val.replace(/"/g, '\\"');
        mountEl
          ?.querySelectorAll('.sn-sc-group.is-highlighted')
          .forEach((el) => el.classList.remove('is-highlighted'));
        const cardEl = mountEl?.querySelector(`[data-sp-sc-card="${escapedVal}"]`);
        if (cardEl) {
          cardEl.classList.add('is-highlighted');
          cardEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          const practiseBtn = cardEl.querySelector('[data-sp-practice-sc]');
          practiseBtn?.focus?.({ preventScroll: true });
        }
      });
    });

    mountEl.querySelector('[data-sp-open-pt]')?.addEventListener('click', () => {
      openPeriodicTableModal({ showTimerButton: false });
    });

    wireQuestionCardInputs({
      containerEl: mountEl,
      isLocked: () => Boolean(state.session?.feedback || state.session?.saving),
      onSelectMcq: (choice) => {
        if (state.session) state.session.draftChoice = choice;
      },
      onInputStructured: (val) => {
        if (state.session) {
          state.session.draftText = val;
          if (state.session.spellingWarning) {
            state.session.spellingWarning = '';
            mountEl?.querySelector('[data-sp-spelling-nudge]')?.remove();
          }
        }
      },
      onInputBlank: (key, val) => {
        if (state.session) {
          state.session.draftBlanks = { ...(state.session.draftBlanks || {}), [key]: val };
          if (state.session.spellingWarning) {
            state.session.spellingWarning = '';
            mountEl?.querySelector('[data-sp-spelling-nudge]')?.remove();
          }
        }
      },
      onCheck: () => submitCurrentAnswer(),
      onNext: () => advanceQuestion(),
    });

    mountEl.querySelector('#sp-exit-session-btn')?.addEventListener('click', () => {
      finishSession();
    });

    mountEl.querySelector('#sp-back-overview-btn')?.addEventListener('click', () => {
      teardownArcade();
      state.view = 'overview';
      state.lastSummary = null;
      refreshClassData();
    });
  }

  function startPlain(opts = {}) {
    if (!state.bank || !state.bank.enabled) return;
    startPlainSession(opts);
  }

  function startGame(gameId = DEFAULT_GAME_ID) {
    if (!state.bank || !state.bank.enabled) return;
    startArcadeGame(gameId || DEFAULT_GAME_ID);
  }

  function startRevision(opts = {}) {
    if (!state.bank || !state.bank.enabled) return;
    startRevisionSession({
      lessonId: opts.lessonId ?? (state.reviewLessonFilter || null),
      itemIds: opts.itemIds ?? null,
      scId: opts.scId ?? null,
      focusLabel: opts.focusLabel || 'Missed & lapsed questions (practice only)',
    });
  }

  return {
    mount,
    destroy,
    reload,
    setNowMs,
    setSection,
    setSelectedClass,
    startPlain,
    startGame,
    startRevision,
    openLocker,
    getSnapshot: buildSnapshot,
  };
}
