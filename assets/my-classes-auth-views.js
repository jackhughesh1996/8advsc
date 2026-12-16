import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import {
  renderSouthOakleighCrestSvg,
  renderObsidianTopBar,
} from './portal-shell.js';

export function renderStatusBannerHtml(status) {
  if (!status) return '';
  return `<p class="pilot-status-msg" role="status" aria-live="polite" data-tone="${escapeHtml(status.tone)}">${escapeHtml(status.text)}</p>`;
}

export function renderStatusBanner(status) {
  return `<div data-status-banner-host ${status ? '' : 'hidden'}>${renderStatusBannerHtml(status)}</div>`;
}

export function renderSignedOutTopBar() {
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

export function renderSignedOutMarkup({ authMode, status, emailPrefill = '' }) {
  const isReg = authMode === 'register';
  const isReset = authMode === 'reset';
  const headingText = isReset
    ? 'Reset your password'
    : isReg
      ? 'Create your account'
      : 'Sign in to continue';
  const leadText = isReset
    ? 'Enter the email address for your account and we\u2019ll send a password reset link.'
    : 'Use your school Google account or verified email.';

  return `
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
          <h2 class="signin-form-heading">${headingText}</h2>
          <p class="meta-line" style="margin-top: 6px;">${leadText}</p>

          ${renderStatusBanner(status)}

          ${
            isReset
              ? `<form class="pilot-form" id="pilot-reset-form" style="margin-top: 18px;">
                  <div class="field-group">
                    <div class="field-label-row"><label class="field-label" for="pilot-reset-email">Email address</label></div>
                    <input class="input-field" id="pilot-reset-email" name="email" type="email" required maxlength="254" autocomplete="email" value="${escapeHtml(emailPrefill)}" placeholder="student@school.edu.au" />
                  </div>
                  <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 4px;" id="pilot-reset-submit">Send reset link</button>
                  <div style="margin-top: 12px; text-align: center;">
                    <button type="button" class="text-action" id="pilot-auth-back-signin">Back to sign in</button>
                  </div>
                </form>`
              : `<button type="button" class="google-btn" id="pilot-google-signin">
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
                    <input class="input-field" id="pilot-auth-email" name="email" type="email" required maxlength="254" autocomplete="email" value="${escapeHtml(emailPrefill)}" placeholder="student@school.edu.au" />
                  </div>
                  <div class="field-group">
                    <div class="field-label-row">
                      <label class="field-label" for="pilot-auth-password">Password</label>
                      ${!isReg ? '<button type="button" class="text-action text-action-muted" id="pilot-forgot-password-btn">Forgot password?</button>' : ''}
                    </div>
                    <input class="input-field" id="pilot-auth-password" name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="••••••••" />
                  </div>
                  <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 4px;" id="pilot-email-submit">${isReg ? 'Create account' : 'Sign in'}</button>
                  <div style="margin-top: 10px; text-align: center;">
                    <button type="button" class="text-action" id="pilot-auth-mode-toggle">${isReg ? 'Already have an account? Back to sign in' : 'Create account'}</button>
                  </div>
                </form>`
          }
        </div>
      </div>
    </div>
  `;
}

export function renderUnverifiedMarkup({ user, status }) {
  return `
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
          ${renderStatusBanner(status)}
          <div class="pilot-btn-stack" style="margin-top: 20px;">
            <button type="button" class="btn btn-primary" style="width: 100%;" id="pilot-refresh-verify">I have verified — Refresh</button>
            <button type="button" class="btn btn-outline" style="width: 100%;" id="pilot-resend-verify">Resend verification email</button>
            <button type="button" class="text-action text-action-muted" style="justify-content: center; margin-top: 6px;" id="pilot-signout">Sign out</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderPendingInvitesSection(ctx) {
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
            (inv) => `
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

export function renderWorkspaceTopBar({ ctx, ui, activeStudentClass }) {
  const displayName = ctx.user.displayName || ctx.emailLower;
  const activeClassName =
    ctx.isTeacher && ui.activeTab === 'teacher'
      ? (ui.teacherClasses.find((c) => c.id === ui.selectedClassId)?.name || '')
      : (activeStudentClass?.name || '');

  let navHtml = '';
  let mobileLinksHtml = '';
  const hasRealStudentShell =
    !ctx.isTeacher || ui.studentClasses.length > 0 || ui.studentAssignments.length > 0;
  const teacherUsingSandbox =
    ctx.isTeacher && (!hasRealStudentShell || ui.teacherStudentMode === 'sandbox');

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
    <button type="button" class="top-util-btn" data-open-periodic-table>Periodic Table</button>
    <span class="top-divider" aria-hidden="true"></span>
    <button type="button" class="top-util-btn" id="pilot-refresh-classes">Refresh classes</button>
    <span class="top-divider" aria-hidden="true"></span>
    <span class="top-user-meta"><strong>${escapeHtml(displayName)}</strong> <span aria-hidden="true">·</span> <span>${escapeHtml(ctx.roleLabel)}</span>${activeClassName ? ` <span aria-hidden="true">·</span> <span>${escapeHtml(activeClassName)}</span>` : ''}</span>
    <button type="button" class="top-util-btn" id="pilot-signout">Sign out</button>
  `;

  const mobileFooterHtml = `
    <span>${escapeHtml(displayName)} · ${escapeHtml(ctx.roleLabel)}</span>
    <div style="display:flex;gap:14px;align-items:center;">
      <button type="button" class="top-util-btn" data-open-periodic-table>Periodic Table</button>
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
      drawerControlsId = teacherUsingSandbox ? 'sandboxLeftRail' : 'studentLeftRail';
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

export function renderTeacherNavIcon(name) {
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
    case 'timeline':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="12" height="10.5" rx="1" /><path d="M5 1.8v2.4M11 1.8v2.4M2 6.5h12" /><path d="M5 9.2h2M9 9.2h2M5 11.4h4" /></svg>`;
    case 'reports':
      return `<svg class="sn-nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 2.5h10v11H3z" /><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" /><path d="M10.5 10.5l1 1 2-2" /></svg>`;
    default:
      return '';
  }
}
