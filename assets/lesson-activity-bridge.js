/**
 * Phase 4.3: Signed-in Student In-Lesson Activity -> Lab Credits Bridge
 *
 * Loaded ONLY dynamically inside verified student class lesson contexts
 * (class-lesson.js and course-access.js student branch). Never imported on bare public pages.
 */

import { awardLessonActivityCredit } from './spaced-practice-service.js';

let toastEl = null;
let toastHideTimer = null;

function showActivityCreditToast({ creditsEarned = 10, dailyGoalJustCompleted = false } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!toastEl || !document.body.contains(toastEl)) {
    toastEl = document.createElement('div');
    toastEl.className = 'soc-activity-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.setAttribute('data-soc-activity-toast', '');
    document.body.appendChild(toastEl);
  }
  const suffix = dailyGoalJustCompleted ? ' · Daily 8/8 goal complete!' : '';
  toastEl.textContent = `✓ +${creditsEarned} Lab Credits saved${suffix}`;
  toastEl.hidden = false;
  toastEl.classList.add('is-visible');

  if (toastHideTimer) {
    window.clearTimeout(toastHideTimer);
  }
  toastHideTimer = window.setTimeout(() => {
    if (toastEl) {
      toastEl.classList.remove('is-visible');
      toastEl.hidden = true;
    }
  }, 4200);
}

export function installLessonActivityCreditBridge({
  classId,
  studentUid,
  displayName = 'Student',
} = {}) {
  if (typeof window === 'undefined' || !classId || !studentUid) {
    return () => {};
  }

  const inFlightKeys = new Set();
  const settledKeys = new Set();

  const onCompleted = async (event) => {
    const detail = event?.detail || {};
    const lessonId = String(detail.lessonId || '').trim();
    const activityId = String(detail.activityId || '').trim();
    if (!lessonId || !activityId) return;

    const dedupeKey = `${lessonId}::${activityId}`;
    if (inFlightKeys.has(dedupeKey) || settledKeys.has(dedupeKey)) return;

    inFlightKeys.add(dedupeKey);
    try {
      const res = await awardLessonActivityCredit({
        classId,
        studentUid,
        displayName,
        lessonId,
        activityId,
      });
      if (res?.awarded || res?.reason === 'already_awarded' || res?.reason === 'unlock_cap') {
        settledKeys.add(dedupeKey);
      }
      if (res?.awarded) {
        showActivityCreditToast({
          creditsEarned: res.creditsEarned,
          dailyGoalJustCompleted: res.dailyGoalJustCompleted,
        });
      }
    } catch {
      // Never interrupt classroom activity interaction on credit sync failure
    } finally {
      inFlightKeys.delete(dedupeKey);
    }
  };

  window.addEventListener('soc:activity-completed', onCompleted);
  return () => {
    window.removeEventListener('soc:activity-completed', onCompleted);
  };
}
