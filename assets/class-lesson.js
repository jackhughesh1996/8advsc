import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { startPresenter } from '../elements-and-compounds/assets/presenter.js';
import { loadProgress, saveProgress, getLessonState } from './unit-app.js';
import { formatMelbourneDateTime } from './pilot-time.js';
import { renderPrivateLessonToStage } from './private-lesson-schema.js';
import {
  initPilotConnection,
  onPilotAuthChanged,
  signInWithGoogle,
  signInWithEmail,
  loadProtectedAssignmentLesson,
  publicLessonHref,
  getPilotUser,
  getStaffRole,
} from './pilot-service.js';

const gateEl = document.getElementById('private-lesson-gate');
const workspaceEl = document.getElementById('slideshow-workspace');
const stageEl = document.getElementById('slideshow-stage');

const params = new URLSearchParams(window.location.search);
const classId = params.get('classId') || '';
const assignmentId = params.get('assignmentId') || '';

let presenterStarted = false;

function renderGateMessage({ eyebrow = 'Protected Class Lesson', title, message, showAuth = false, errorText = '' }) {
  if (!gateEl || !workspaceEl) return;
  workspaceEl.hidden = true;
  if (stageEl) stageEl.innerHTML = '';
  gateEl.hidden = false;

  gateEl.innerHTML = `
    <section class="private-gate-card" aria-live="polite">
      <p class="course-eyebrow">${escapeHtml(eyebrow)}</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="pilot-muted">${escapeHtml(message)}</p>
      ${errorText ? `<p class="pilot-status-msg" role="status" data-tone="error">${escapeHtml(errorText)}</p>` : ''}
      ${
        showAuth
          ? `
        <div class="pilot-btn-row">
          <button type="button" class="btn btn-primary" id="gate-google-signin">Sign in with Google</button>
        </div>
        <form class="pilot-form" id="gate-email-form" style="margin-top: 6px;">
          <div class="pilot-field">
            <label for="gate-email">Email</label>
            <input id="gate-email" name="email" type="email" required maxlength="254" />
          </div>
          <div class="pilot-field">
            <label for="gate-password">Password</label>
            <input id="gate-password" name="password" type="password" required />
          </div>
          <button type="submit" class="btn btn-outline">Sign in with email</button>
        </form>
      `
          : ''
      }
      <div class="pilot-btn-row">
        <a class="btn btn-outline btn-sm" href="./my-classes.html">Back to My Classes</a>
        <a class="btn btn-outline btn-sm" href="./course.html">Course Home</a>
      </div>
    </section>
  `;

  gateEl.querySelector('#gate-google-signin')?.addEventListener('click', async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      renderGateMessage({
        eyebrow,
        title,
        message,
        showAuth: true,
        errorText: err?.message || 'Sign-in failed.',
      });
    }
  });

  gateEl.querySelector('#gate-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await signInWithEmail(form.email.value, form.password.value);
    } catch (err) {
      renderGateMessage({
        eyebrow,
        title,
        message,
        showAuth: true,
        errorText: err?.message || 'Sign-in failed.',
      });
    }
  });
}

async function resolveAndLaunch() {
  if (presenterStarted) return;
  const result = await loadProtectedAssignmentLesson(classId, assignmentId);

  if (result.status === 'signed-out') {
    renderGateMessage({
      title: 'Sign in to open this class lesson',
      message: result.message,
      showAuth: true,
    });
    return;
  }

  if (result.status === 'unverified') {
    renderGateMessage({
      title: 'Email verification required',
      message: result.message,
    });
    return;
  }

  if (result.status === 'scheduled') {
    renderGateMessage({
      eyebrow: 'Scheduled Assignment',
      title: 'Lesson not yet released',
      message: `This lesson becomes available on ${formatMelbourneDateTime(result.releaseAt)}.`,
    });
    return;
  }

  if (result.status === 'withdrawn') {
    renderGateMessage({
      eyebrow: 'Assignment Withdrawn',
      title: 'Lesson withdrawn from class',
      message: result.message,
    });
    return;
  }

  if (result.status === 'unavailable' || result.status === 'invalid') {
    renderGateMessage({
      eyebrow: 'Access Unavailable',
      title: 'Lesson unavailable',
      message: result.message,
    });
    return;
  }

  if (result.status === 'public-redirect' && result.publicHref) {
    const { unitId, resourceId } = result.assignment;
    const path = params.get('resource') === 'worksheet'
      ? publicLessonHref(unitId, resourceId, 'worksheetHref')
      : result.publicHref;
    if (!path) {
      renderGateMessage({ title: 'Worksheet unavailable', message: 'This assigned lesson has no worksheet.' });
      return;
    }
    const url = new URL(path, location.href);
    url.searchParams.set('classId', classId);
    url.searchParams.set('assignmentId', assignmentId);
    location.replace(url);
    return;
  }

  if (result.status === 'ok' && stageEl && workspaceEl && gateEl) {
    presenterStarted = true;
    const { unitMeta, lessonMeta } = renderPrivateLessonToStage(stageEl, result.lesson, {
      className: result.assignment.className,
      classTitle: result.assignment.classTitle,
    });
    document.title = `${lessonMeta.title} · ${result.assignment.className}`;
    document.body.dataset.unitId = unitMeta.id;
    document.body.dataset.lessonId = lessonMeta.id;
    gateEl.hidden = true;
    workspaceEl.hidden = false;

    startPresenter(lessonMeta.id, {
      unitMeta,
      lessonMeta,
      courseHref: './course.html',
      hubHref: './my-classes.html',
      hubLabel: 'My classes',
      disableEditor: true,
      loadProgress: () => loadProgress(unitMeta),
      saveProgress: (state) => saveProgress(state, unitMeta),
      getLessonState: (id) => getLessonState(id, unitMeta),
      slideAdvanceHandlers: new Map(),
      slideRetreatHandlers: new Map(),
    });

    if (!result.isTeacherPreview) {
      getPilotUser()
        .then(async (user) => {
          if (!user?.emailVerified) return;
          const { isTeacher, isAdmin } = await getStaffRole(user);
          if (isTeacher || isAdmin) return;
          const { installLessonActivityCreditBridge } = await import('./lesson-activity-bridge.js');
          installLessonActivityCreditBridge({
            classId,
            studentUid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'Student',
          });
        })
        .catch(() => {});
    }
  }
}

initPilotConnection();
onPilotAuthChanged(() => {
  resolveAndLaunch().catch((err) => {
    renderGateMessage({
      eyebrow: 'Error',
      title: 'Could not verify lesson access',
      message: err?.message || 'Check your network connection and try again.',
    });
  });
});
