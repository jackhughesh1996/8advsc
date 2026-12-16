/**
 * Standalone Live Classroom Arena Entry (live-game.html)
 *
 * Handles auth verification, role routing (?role=host&classId=...&gameId=... vs ?code=...),
 * Canvas Confetti engine lifecycle, and mounting Teacher or Student Live Game controllers.
 */

import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  onPilotAuthChanged,
  resolveUserContext,
  listTeacherClasses,
  loadStudentWork,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  requestPasswordReset,
  resendVerification,
  refreshAuthUser,
  signOutPilot,
} from './pilot-service.js';
import { createConfettiEngine, renderBrandAtomSvg } from './live-game-art.js';
import { normalizeLiveJoinCode } from './live-game-engine.js';
import { createTeacherLiveGameController } from './live-game-teacher-ui.js';
import { createStudentLiveGameController } from './live-game-student-ui.js';

const appEl = document.getElementById('live-game-app');
const confettiCanvas = document.getElementById('confetti-canvas');
const confetti = createConfettiEngine(confettiCanvas);

let activeCtrl = null;
let authMode = 'signin'; // 'signin' | 'register' | 'reset'
let authStatus = null;
let authEmailPrefill = '';
let mountSeq = 0;
let mountedSessionKey = '';

function readArenaParams() {
  const params = new URLSearchParams(window.location.search);
  const role = String(params.get('role') || '').trim().toLowerCase();
  const classId = String(params.get('classId') || '').trim();
  const gameId = String(params.get('gameId') || '').trim();
  const code = normalizeLiveJoinCode(params.get('code') || params.get('liveCode') || '');
  return { role, classId, gameId, code };
}

function destroyActiveCtrl() {
  mountedSessionKey = '';
  if (activeCtrl) {
    activeCtrl.destroy?.();
    activeCtrl = null;
  }
}

function renderLoadingCard(title = 'Opening Live Arena…', subtitle = 'Connecting to classroom session.') {
  if (!appEl) return;
  const existingShell = appEl.querySelector('[data-lg-loading-shell]');
  if (existingShell) {
    const titleEl = existingShell.querySelector('[data-lg-loading-title]');
    const subEl = existingShell.querySelector('[data-lg-loading-sub]');
    const errEl = existingShell.querySelector('[data-lg-loading-error]');
    const actionsEl = existingShell.querySelector('[data-lg-loading-actions]');
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = subtitle;
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
    if (actionsEl) actionsEl.hidden = true;
    return;
  }

  const { role } = readArenaParams();
  const defaultBackHref =
    role === 'host'
      ? './my-classes.html?view=teacher&tab=live-games'
      : './my-classes.html?view=student&tab=live-games';

  appEl.innerHTML = `
    <div class="lg-d-shell" data-lg-loading-shell>
      <div class="lg-auth-center">
        <div class="lg-auth-card lg-loading-card">
          <div class="brand-icon">${renderBrandAtomSvg(32)}</div>
          <h2 data-lg-loading-title>${escapeHtml(title)}</h2>
          <p class="lg-loading-sub" data-lg-loading-sub>${escapeHtml(subtitle)}</p>
          <div class="lg-alert-banner" role="alert" data-lg-loading-error hidden></div>
          <div class="lg-loading-actions" data-lg-loading-actions hidden>
            <a class="lg-d-btn btn-indigo" href="${escapeHtml(defaultBackHref)}" data-lg-loading-back>Back to My Classes</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderErrorCard(title, message, backHref = './my-classes.html') {
  if (!appEl) return;
  appEl.innerHTML = `
    <div class="lg-d-shell">
      <div class="lg-auth-center">
        <div class="lg-auth-card" style="text-align:center;">
          <div class="brand-icon" style="margin:0 auto;">${renderBrandAtomSvg(32)}</div>
          <h2>${escapeHtml(title)}</h2>
          <div class="lg-alert-banner">${escapeHtml(message)}</div>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <a class="lg-d-btn btn-indigo" href="${escapeHtml(backHref)}">Back to My Classes</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderSignedOutArena() {
  if (!appEl) return;
  const { role, code } = readArenaParams();
  const isReg = authMode === 'register';
  const isReset = authMode === 'reset';
  const heading = isReset ? 'Reset Password' : isReg ? 'Create Account' : 'Sign In To Play';
  const sub =
    role === 'host'
      ? 'Sign in with your verified teacher account to open this live projector room.'
      : code
        ? `Sign in with your school account to join Live Code ${code}.`
        : 'Sign in with your verified school account to join a live science match.';

  appEl.innerHTML = `
    <div class="lg-d-shell">
      <header class="lobby-topbar">
        <div class="game-brand">
          <div class="brand-icon">${renderBrandAtomSvg(30)}</div>
          <div class="brand-text">
            <div class="brand-title">SCIENCE <span>ARCADE LIVE</span></div>
            <div class="brand-sub">South Oakleigh College</div>
          </div>
        </div>
        <a class="lg-d-btn btn-cream btn-sm" href="./my-classes.html">&larr; My Classes</a>
      </header>

      <div class="lg-auth-center">
        <div class="lg-auth-card">
          <div>
            <h2>${escapeHtml(heading)}</h2>
            <p style="margin:6px 0 0;color:var(--ink-soft);font-weight:800;font-size:0.94rem;">${escapeHtml(sub)}</p>
          </div>

          ${
            authStatus
              ? `<div class="lg-alert-banner" role="status" data-tone="${escapeHtml(authStatus.tone || 'error')}">${escapeHtml(authStatus.text)}</div>`
              : ''
          }

          ${
            isReset
              ? `<form id="pilot-reset-form" style="display:grid;gap:12px;">
                  <div>
                    <label class="field-label" for="pilot-reset-email">Email address</label>
                    <input class="input-field" id="pilot-reset-email" name="email" type="email" required maxlength="254" autocomplete="email" value="${escapeHtml(authEmailPrefill)}" placeholder="student@school.edu.au" />
                  </div>
                  <button type="submit" class="lg-d-btn btn-emerald" id="pilot-reset-submit">Send reset link</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" id="pilot-auth-back-signin">Back to sign in</button>
                </form>`
              : `<button type="button" class="google-btn" id="pilot-google-signin" style="width:100%;justify-content:center;">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
                    <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.73-2.46 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.03 21.14 7.19 24 12 24Z"/>
                    <path fill="#FBBC05" d="M5.03 14.01c-.25-.73-.39-1.51-.39-2.31s.14-1.58.39-2.31V6.25H1.02A11.98 11.98 0 0 0 0 11.7c0 1.93.46 3.76 1.02 5.45l4.01-3.14Z"/>
                    <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.03 2.86 1.02 6.85l4.01 3.14c.98-2.95 3.73-5.24 6.97-5.24Z"/>
                  </svg>
                  <span>Sign in with Google</span>
                </button>

                <div style="text-align:center;font-weight:900;font-size:0.82rem;color:var(--ink-soft);text-transform:uppercase;letter-spacing:0.06em;">Or continue with email</div>

                <form id="pilot-email-form" style="display:grid;gap:12px;">
                  ${
                    isReg
                      ? `<div>
                          <label class="field-label" for="pilot-auth-name">Full name</label>
                          <input class="input-field" id="pilot-auth-name" name="displayName" type="text" required maxlength="120" autocomplete="name" placeholder="Jordan Taylor" />
                        </div>`
                      : ''
                  }
                  <div>
                    <label class="field-label" for="pilot-auth-email">Email address</label>
                    <input class="input-field" id="pilot-auth-email" name="email" type="email" required maxlength="254" autocomplete="email" value="${escapeHtml(authEmailPrefill)}" placeholder="student@school.edu.au" />
                  </div>
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                      <label class="field-label" for="pilot-auth-password">Password</label>
                      ${!isReg ? '<button type="button" class="text-action" id="pilot-forgot-password-btn">Forgot password?</button>' : ''}
                    </div>
                    <input class="input-field" id="pilot-auth-password" name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="••••••••" />
                  </div>
                  <button type="submit" class="lg-d-btn btn-emerald" id="pilot-email-submit">${isReg ? 'Create Account' : 'Sign In'}</button>
                  <button type="button" class="lg-d-btn btn-cream btn-sm" id="pilot-auth-mode-toggle">${isReg ? 'Already have an account? Sign in' : 'Create an account'}</button>
                </form>`
          }
        </div>
      </div>
    </div>
  `;

  appEl.querySelector('#pilot-google-signin')?.addEventListener('click', async () => {
    authStatus = null;
    try {
      await signInWithGoogle();
    } catch (err) {
      authStatus = { tone: 'error', text: err?.message || 'Google sign-in failed.' };
      renderSignedOutArena();
    }
  });

  appEl.querySelector('#pilot-auth-mode-toggle')?.addEventListener('click', () => {
    authEmailPrefill = appEl.querySelector('#pilot-auth-email')?.value || authEmailPrefill;
    authMode = authMode === 'register' ? 'signin' : 'register';
    authStatus = null;
    renderSignedOutArena();
  });

  appEl.querySelector('#pilot-forgot-password-btn')?.addEventListener('click', () => {
    authEmailPrefill = appEl.querySelector('#pilot-auth-email')?.value || authEmailPrefill;
    authMode = 'reset';
    authStatus = null;
    renderSignedOutArena();
  });

  appEl.querySelector('#pilot-auth-back-signin')?.addEventListener('click', () => {
    authEmailPrefill = appEl.querySelector('#pilot-reset-email')?.value || authEmailPrefill;
    authMode = 'signin';
    authStatus = null;
    renderSignedOutArena();
  });

  appEl.querySelector('#pilot-reset-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = appEl.querySelector('#pilot-reset-email')?.value || '';
    authEmailPrefill = email;
    try {
      await requestPasswordReset(email);
      authMode = 'signin';
      authStatus = { tone: 'ok', text: 'Password reset link sent if an account exists for that email.' };
      renderSignedOutArena();
    } catch (err) {
      authStatus = { tone: 'error', text: err?.message || 'Could not send reset email.' };
      renderSignedOutArena();
    }
  });

  appEl.querySelector('#pilot-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = appEl.querySelector('#pilot-auth-email')?.value || '';
    const password = appEl.querySelector('#pilot-auth-password')?.value || '';
    const displayName = appEl.querySelector('#pilot-auth-name')?.value || '';
    authEmailPrefill = email;
    authStatus = null;
    try {
      if (authMode === 'register') {
        await registerWithEmail({ email, password, displayName });
        authStatus = { tone: 'ok', text: 'Account created! Check your inbox for verification.' };
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      authStatus = { tone: 'error', text: err?.message || 'Authentication failed.' };
      renderSignedOutArena();
    }
  });
}

function renderUnverifiedArena(user) {
  if (!appEl) return;
  appEl.innerHTML = `
    <div class="lg-d-shell">
      <header class="lobby-topbar">
        <div class="game-brand">
          <div class="brand-icon">${renderBrandAtomSvg(30)}</div>
          <div class="brand-text">
            <div class="brand-title">SCIENCE <span>ARCADE LIVE</span></div>
            <div class="brand-sub">Email Verification</div>
          </div>
        </div>
        <a class="lg-d-btn btn-cream btn-sm" href="./my-classes.html">&larr; My Classes</a>
      </header>

      <div class="lg-auth-center">
        <div class="lg-auth-card">
          <div>
            <h2>Verify ${escapeHtml(user.email || 'Your Account')}</h2>
            <p style="margin:6px 0 0;color:var(--ink-soft);font-weight:800;">Live classroom matches require a verified email address.</p>
          </div>
          ${
            authStatus
              ? `<div class="lg-alert-banner" role="status" data-tone="${escapeHtml(authStatus.tone || 'error')}">${escapeHtml(authStatus.text)}</div>`
              : ''
          }
          <div style="display:grid;gap:10px;">
            <button type="button" class="lg-d-btn btn-emerald" id="pilot-refresh-verify">I have verified — Refresh</button>
            <button type="button" class="lg-d-btn btn-cream" id="pilot-resend-verify">Resend verification email</button>
            <button type="button" class="lg-d-btn btn-coral btn-sm" id="pilot-signout">Sign out</button>
          </div>
        </div>
      </div>
    </div>
  `;

  appEl.querySelector('#pilot-refresh-verify')?.addEventListener('click', async () => {
    try {
      const updated = await refreshAuthUser();
      if (updated?.emailVerified) {
        await handleAuthState(updated);
      } else {
        authStatus = { tone: 'error', text: 'Email is not verified yet. Confirm the inbox link and try again.' };
        renderUnverifiedArena(user);
      }
    } catch (err) {
      authStatus = { tone: 'error', text: err?.message || 'Could not refresh status.' };
      renderUnverifiedArena(user);
    }
  });

  appEl.querySelector('#pilot-resend-verify')?.addEventListener('click', async () => {
    try {
      await resendVerification();
      authStatus = { tone: 'ok', text: 'Verification email sent.' };
      renderUnverifiedArena(user);
    } catch (err) {
      authStatus = { tone: 'error', text: err?.message || 'Could not send verification email.' };
      renderUnverifiedArena(user);
    }
  });

  appEl.querySelector('#pilot-signout')?.addEventListener('click', () => {
    signOutPilot().catch(() => {});
  });
}

async function handleAuthState(user) {
  const { role, classId, gameId, code } = readArenaParams();
  const nextSessionKey = user
    ? `${user.uid}:${Boolean(user.emailVerified)}:${role}:${classId}:${gameId}:${code}`
    : 'signed-out';

  if (activeCtrl && user && mountedSessionKey === nextSessionKey) {
    return;
  }

  const seq = ++mountSeq;
  destroyActiveCtrl();

  if (!user) {
    renderSignedOutArena();
    return;
  }

  renderLoadingCard('Opening Live Arena…', 'Verifying your classroom account.');
  try {
    const ctx = await resolveUserContext(user);
    if (seq !== mountSeq) return;

    if (!ctx.verified) {
      renderUnverifiedArena(user);
      return;
    }

    if (role === 'host') {
      if (!ctx.isTeacher) {
        renderErrorCard(
          'Teacher Access Required',
          'Only verified teachers can host or project live classroom rooms.',
          './my-classes.html?view=student&tab=live-games'
        );
        return;
      }
      if (!classId || !gameId) {
        renderErrorCard(
          'Room Reference Missing',
          'Launch or resume a live match from your teacher Live Games tab in My Classes.',
          './my-classes.html?view=teacher&tab=live-games'
        );
        return;
      }
      const teacherClasses = await listTeacherClasses(ctx.user.uid, ctx.isAdmin);
      if (seq !== mountSeq) return;
      const classObj = teacherClasses.find((c) => c.id === classId) || null;
      if (!classObj) {
        renderErrorCard(
          'Class Room Not Found',
          'That class room could not be found for your teacher account.',
          './my-classes.html?view=teacher&tab=live-games'
        );
        return;
      }
      const ctrl = createTeacherLiveGameController();
      activeCtrl = ctrl;
      mountedSessionKey = `${ctx.user.uid}:${Boolean(ctx.verified)}:${role}:${classId}:${gameId}:${code}`;
      ctrl.mount({
        mountEl: appEl,
        uid: ctx.user.uid,
        classObj,
        gameId,
        standalone: true,
        confetti,
      });
      return;
    }

    const studentWork = await loadStudentWork(ctx.user.uid).catch(() => ({ classes: [], assignments: [] }));
    if (seq !== mountSeq) return;

    const displayName = ctx.user.displayName || ctx.emailLower?.split('@')[0] || 'Student';
    const ctrl = createStudentLiveGameController();
    activeCtrl = ctrl;
    mountedSessionKey = `${ctx.user.uid}:${Boolean(ctx.verified)}:${role}:${classId}:${gameId}:${code}`;
    ctrl.mount({
      mountEl: appEl,
      uid: ctx.user.uid,
      displayName,
      classes: studentWork?.classes || [],
      initialCode: code,
      standalone: true,
      confetti,
    });
  } catch (err) {
    if (seq !== mountSeq) return;
    mountedSessionKey = '';
    const errBackHref =
      role === 'host'
        ? './my-classes.html?view=teacher&tab=live-games'
        : './my-classes.html?view=student&tab=live-games';
    renderErrorCard('Could Not Open Live Arena', err?.message || 'Connection failed.', errBackHref);
  }
}

renderLoadingCard();
onPilotAuthChanged(
  (user) => {
    handleAuthState(user);
  },
  (err) => {
    renderErrorCard('Live Arena Unavailable', err?.message || 'Could not connect to classroom services.');
  }
);

window.addEventListener('beforeunload', () => {
  destroyActiveCtrl();
  confetti?.destroy?.();
});
