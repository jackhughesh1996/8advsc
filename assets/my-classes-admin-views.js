import { escapeHtml } from '../elements-and-compounds/assets/modal.js';
import { renderSidebarCurriculumSection } from './portal-shell.js';
import {
  renderStatusBanner,
  renderPendingInvitesSection,
  renderTeacherNavIcon,
} from './my-classes-auth-views.js';

export function renderAdminLeftRail({ ui, ctx }) {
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

export function renderAdminWorkspace({ ui, ctx }) {
  return `
    <div class="sn-workspace-shell tcd-workspace-shell">
      <div class="sn-drawer-backdrop" data-portal-backdrop hidden></div>
      ${renderAdminLeftRail({ ui, ctx })}

      <main class="sn-main-stage">
        <div class="sn-stage-inner">
          ${renderStatusBanner(ui.status)}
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
