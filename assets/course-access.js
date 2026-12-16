function buildSignInRedirectUrl(rootUrl) {
  const signInUrl = new URL(rootUrl.href);
  try {
    const current = new URL(location.href);
    if (current.origin === rootUrl.origin && current.pathname.startsWith(rootUrl.pathname)) {
      const relPath = current.pathname.slice(rootUrl.pathname.length);
      const cleanRel = relPath.replace(/^\/+/, '');
      const isRootPage = !cleanRel || cleanRel === 'index.html';
      if (!isRootPage) {
        signInUrl.searchParams.set('returnTo', `${cleanRel}${current.search}${current.hash}`);
      }
    }
  } catch {
    // Fall back to clean root URL
  }
  return signInUrl;
}

async function showResource() {
  const params = new URLSearchParams(location.search);
  const classId = params.get('classId');
  const assignmentId = params.get('assignmentId');
  const requireSignedIn = document.documentElement.dataset.requireSignedIn === 'true';
  const waitForShell = document.documentElement.dataset.waitForWorkspaceShell === 'true';

  // Bare public URLs (including existing Compass lesson launchers) open directly without a sign-in barrier.
  if (!classId && !assignmentId && !requireSignedIn) {
    document.documentElement.classList.remove('checking-class-access');
    return;
  }

  const { getPilotUser, getStaffRole, loadProtectedAssignmentLesson, publicLessonHref } = await import(
    './pilot-service.js'
  );
  const root = new URL(document.documentElement.dataset.courseRoot || './', location.href);
  const classes = new URL('my-classes.html', root);
  const user = await getPilotUser();
  if (!user?.emailVerified) {
    location.replace(buildSignInRedirectUrl(root));
    return;
  }

  if (!classId && !assignmentId) {
    if (waitForShell) {
      window.setTimeout(() => {
        document.documentElement.classList.remove('checking-class-access');
      }, 2500);
      return;
    }
    document.documentElement.classList.remove('checking-class-access');
    return;
  }

  const { isTeacher } = await getStaffRole(user);
  if (!isTeacher) {
    const result = await loadProtectedAssignmentLesson(classId, assignmentId);
    if (result.status !== 'public-redirect') {
      location.replace(classes);
      return;
    }
    const { unitId, resourceId } = result.assignment;
    const allowed = [result.publicHref, publicLessonHref(unitId, resourceId, 'worksheetHref')]
      .filter(Boolean)
      .map((href) => new URL(href, root).pathname);
    if (!allowed.includes(location.pathname)) {
      location.replace(classes);
      return;
    }
    document.documentElement.classList.add('student-resource');
    import('./lesson-activity-bridge.js')
      .then(({ installLessonActivityCreditBridge }) => {
        installLessonActivityCreditBridge({
          classId,
          studentUid: user.uid,
          displayName: user.displayName || user.email?.split('@')[0] || 'Student',
        });
      })
      .catch(() => {});

    const syncClassSessionLinks = () => {
      document.querySelectorAll('.ws-toolbar a[href]').forEach((anchor) => {
        try {
          const url = new URL(anchor.href);
          if (url.origin !== location.origin) return;
          if (allowed.includes(url.pathname)) {
            url.searchParams.set('classId', classId);
            url.searchParams.set('assignmentId', assignmentId);
            anchor.href = url.href;
          } else {
            anchor.href = classes.href;
            anchor.textContent = '← My Classes';
          }
        } catch {
          // Ignore malformed hrefs cleanly
        }
      });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', syncClassSessionLinks, { once: true });
    } else {
      syncClassSessionLinks();
    }

    document.addEventListener('click', (event) => {
      const anchor = event.target.closest?.('a[href]');
      if (!anchor) return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || !url.pathname.endsWith('.html')) return;
      if (url.pathname === classes.pathname) return;
      if (allowed.includes(url.pathname)) {
        url.searchParams.set('classId', classId);
        url.searchParams.set('assignmentId', assignmentId);
        anchor.href = url.href;
      } else {
        event.preventDefault();
        location.assign(classes);
      }
    });
  }
  document.documentElement.classList.remove('checking-class-access');
}

showResource().catch(() => {
  const params = new URLSearchParams(location.search);
  const requireSignedIn = document.documentElement.dataset.requireSignedIn === 'true';
  const root = new URL(document.documentElement.dataset.courseRoot || './', location.href);
  if (requireSignedIn) {
    location.replace(buildSignInRedirectUrl(root));
    return;
  }
  if (!params.get('classId') && !params.get('assignmentId')) {
    document.documentElement.classList.remove('checking-class-access');
    return;
  }
  location.replace(new URL('my-classes.html', root));
});
