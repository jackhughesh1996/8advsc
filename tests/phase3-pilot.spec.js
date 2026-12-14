import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { PILOT_PRIVATE_LESSON_FIXTURE } from '../scripts/pilot-seed-data.mjs';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

test('signed-out visitors start at sign-in and cannot open catalogue or unit hub while bare Compass links open directly', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.route(/\/pilot-firebase[^/]*\.js(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: 'export default { auth: { currentUser: null, async authStateReady() {} }, testConnection() {}, onAuthStateChanged(_, callback) { callback(null); } };',
  }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.locator('.course-unit-card')).toHaveCount(0);

  // Course Catalogue and Unit Hub require verified sign-in and preserve returnTo
  await page.goto('/course.html');
  await expect(page).toHaveURL(/\/(?:index\.html)?\?returnTo=course\.html$/);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();

  await page.goto('/elements-and-compounds/');
  await expect(page).toHaveURL(/\/(?:index\.html)?\?returnTo=elements-and-compounds%2F$/);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();

  // Bare Compass lesson and worksheet launchers still open directly without a sign-in barrier
  await page.goto('/elements-and-compounds/what-is-an-element.html');
  await expect(page.locator('.slide.is-active')).toContainText('Do Now');
  await expect(page.locator('.proj-course-link')).toHaveAttribute('href', '../course.html');

  await page.goto('/elements-and-compounds/lesson-2-worksheet.html');
  await expect(page.locator('.worksheet-page')).toBeVisible();

  // Class-scoped URLs and private class lessons still require verified sign-in
  await page.goto('/elements-and-compounds/what-is-an-element.html?classId=class-8a&assignmentId=elements-and-compounds__lesson-1');
  await expect(page).toHaveURL(/\/(?:index\.html)?\?returnTo=/);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('public build dist and registries exclude private pilot lessons and answers', async ({ baseURL }) => {
  const courseSource = fs.readFileSync(path.resolve('assets/course.js'), 'utf8');
  const lessonsSource = fs.readFileSync(path.resolve('elements-and-compounds/assets/lessons.js'), 'utf8');
  expect(courseSource).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);
  expect(lessonsSource).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);

  if (baseURL?.includes(':4173') && fs.existsSync(path.resolve('dist'))) {
    const walkFiles = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walkFiles(full) : [full];
      });
    for (const file of walkFiles(path.resolve('dist'))) {
      if (/\.(html|js)$/.test(file)) {
        const contents = fs.readFileSync(file, 'utf8');
        expect(contents, file).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);
        expect(contents, file).not.toContain('Isotopes, Ions & Mass Number Practice (Pilot Private)');
      }
    }
  }
});

test('full Phase 3 pilot lifecycle: admin provisioning, 2 teachers, 2 classes, rosters, time-gated private & public assignments, and presenter delivery', async ({ page, browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  // 1. Admin signs in, provisions Teacher 1 (email invite) & Teacher 2 (direct UID), and seeds private lesson
  await mountVirtualFirebase(page, harness);
  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await expect(page).toHaveURL(/my-classes\.html$/);
  await expect(page.getByText('Admin', { exact: true }).first()).toBeVisible();
  await page.locator('[data-pilot-tab="admin"]').click();
  await expect(page.locator('#adminLeftRail[data-portal-sidebar]')).toBeVisible();
  await expect(page.locator('#adminLeftRail .tcd-rail-footer')).toHaveCount(0);
  await expect(page.locator('#adminLeftRail .sn-rail-curriculum a[href="./course.html"]')).toBeVisible();
  await expect(page.locator('#adminLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]')).toBeVisible();

  await page.locator('#admin-teacher-email').fill('teacher1@pilot.test');
  await page.locator('#admin-teacher-name').fill('Ms Patel');
  await page.locator('#admin-invite-teacher-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Sent teacher invitation');

  const t2Uid = `uid-${shaHex('teacher2@pilot.test').slice(0, 12)}`;
  await page.locator('#admin-direct-uid').fill(t2Uid);
  await page.locator('#admin-direct-email').fill('teacher2@pilot.test');
  await page.locator('#admin-direct-name').fill('Mr Okafor');
  await page.locator('#admin-grant-teacher-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Granted teacher access');

  await page.locator('[data-admin-tab="private-lessons"]').click();
  await page.locator('#admin-lesson-json').fill(JSON.stringify(PILOT_PRIVATE_LESSON_FIXTURE));
  await page.locator('#admin-import-lesson-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Published private master lesson');
  await expect(page.locator('[data-admin-panel="private-lessons"]')).toContainText('Isotopes, Ions & Mass Number Practice');

  // 2. Teacher 1 signs in, claims teacher invite, creates 8A, invites student-a twice idempotently, assigns public & private lessons
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('teacher1@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await page.getByRole('button', { name: 'Claim teacher access' }).click();
  await expect(page.getByRole('status')).toContainText('Teacher access activated');

  await page.locator('#new-class-name').fill('8A Advanced Science');
  await page.locator('#new-class-desc').fill('Cohort A Pilot');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8A Advanced Science');

  // Invite student-a
  await page.locator('[data-teacher-tab="roster"]').click();
  await page.locator('#invite-student-email').fill('student-a@pilot.test');
  await page.locator('#invite-student-alias').fill('Alex K.');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Invitation ready');

  // Assign public lesson (with class-facing title)
  await page.locator('[data-teacher-tab="timeline"]').click();
  await page.locator('[data-tl-open-drawer="releases"]').click();
  const catalogSelect = page.locator('#catalog-resource-select');
  await catalogSelect.selectOption('public:elements-and-compounds:lesson-1');
  await page.locator('#assign-class-title').fill('Class 8A: Elements Kickoff');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toContainText('Class 8A: Elements Kickoff');

  // Assign private lesson immediately
  await catalogSelect.selectOption('private:elements-and-compounds:isotopes-and-ions-private');
  await page.locator('#assign-class-title').fill('Week 4 Private Extension');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toContainText('Week 4 Private Extension');

  // 3. Teacher 2 signs in, sees NO Teacher 1 classes, creates 8B, schedules same private lesson in the future (Australia/Melbourne)
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('teacher2@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await expect(page.locator('[data-select-class]')).toHaveCount(0);
  await page.locator('#new-class-name').fill('8B Advanced Science');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8B Advanced Science');

  await page.locator('[data-teacher-tab="roster"]').click();
  await page.locator('#invite-student-email').fill('student-b@pilot.test');
  await page.locator('#invite-student-alias').fill('Samira R.');
  await page.locator('#invite-student-form button[type="submit"]').click();

  await page.locator('[data-teacher-tab="timeline"]').click();
  await page.locator('[data-tl-open-drawer="releases"]').click();
  await page.locator('#catalog-resource-select').selectOption('private:elements-and-compounds:isotopes-and-ions-private');
  await page.locator('#assign-class-title').fill('8B Scheduled Isotopes');
  await page.locator('#assign-schedule-mode').selectOption('scheduled');
  await page.locator('#assign-release-dt').fill('2099-05-01T09:00');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toContainText('Scheduled');

  // 4. Student A claims invite, opens private lesson in presenter, verifies Do Now, LI/SC, reveals, SC labels & timer
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('student-a@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await page.getByRole('button', { name: 'Accept invite' }).click();
  await expect(page.getByRole('status')).toContainText('Joined 8A Advanced Science');

  await page.locator('[data-student-tab="lessons"]').click();
  await expect(page.locator('[data-student-assignment]')).toHaveCount(2);
  await page.locator('[data-student-assignment="elements-and-compounds__lesson-1"] a').first().click();
  await expect(page).toHaveURL(/what-is-an-element\.html\?classId=/);
  await expect(page.locator('.slide.is-active')).toBeVisible();
  const classScopedSearch = new URL(page.url()).search;
  // A class-scoped link pointing at an unassigned lesson redirects back to My classes
  await page.goto(`/elements-and-compounds/inside-the-atom.html${classScopedSearch}`);
  await expect(page).toHaveURL(/my-classes\.html$/);

  await page.locator('[data-student-tab="lessons"]').click();
  await page.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"] a').first().click();
  await expect(page).toHaveURL(/class-lesson\.html\?/);

  // Slide 01 Do Now -> reveal answers -> advance to Slide 02 -> Slide 03
  await expect(page.locator('.slide.is-active h2')).toHaveText('Do Now');
  const firstReveal = page.locator('.slide.is-active [data-reveal-step]').first();
  await expect(firstReveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(firstReveal).not.toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight'); // reveals Q2
  await page.keyboard.press('ArrowRight'); // advances to Slide 02
  await expect(page.locator('.slide.is-active h1')).toHaveText('Week 4 Private Extension');
  await expect(page.locator('.slide.is-active')).toContainText('Canonical lesson: Isotopes, Ions & Mass Number Practice');

  await page.locator('.slide-num-btn[data-slide-idx="2"]').click();
  await expect(page.locator('.slide.is-active .slide-section-badge')).toContainText('SC 1 + 2');
  await expect(page.locator('.slide.is-active figure.slide-panel svg')).toHaveCount(1);

  await page.locator('#proj-timer-toggle').click();
  await expect(page.locator('#timer-popover')).toHaveClass(/is-open/);

  const privateLessonUrl = page.url();

  // 5. Unrelated Student B cannot see Class 8A or open Student A's direct private lesson bookmark
  const studentBPage = await browser.newPage({ baseURL });
  try {
    await mountVirtualFirebase(studentBPage, harness);
    await studentBPage.goto('/my-classes.html');
    await studentBPage.locator('#pilot-auth-email').fill('student-b@pilot.test');
    await studentBPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentBPage.locator('#pilot-email-submit').click();
    await studentBPage.getByRole('button', { name: 'Accept invite' }).click();

    // Scheduled 8B assignment is hidden until release time!
    await expect(studentBPage.locator('[data-student-assignment]')).toHaveCount(0);

    // Direct bookmark to Class 8A's private lesson is denied
    await studentBPage.goto(privateLessonUrl);
    await expect(studentBPage.locator('#private-lesson-gate')).toBeVisible();
    await expect(studentBPage.locator('#private-lesson-gate')).toContainText('Lesson unavailable');
    await expect(studentBPage.locator('#slideshow-stage')).toBeEmpty();
  } finally {
    await studentBPage.close();
  }

  // 6. Teacher 1 edits Student A class display name, retries invite (idempotent), withdraws both assignments
  await page.goto('/my-classes.html');
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('teacher1@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  // Verify pure perspective switcher topbar omits Course catalogue / Question Bank and keeps Teacher/Student View
  await expect(page.locator('.top-bar .top-nav a.top-nav-btn')).toHaveCount(0);
  await expect(page.locator('.top-bar [data-pilot-tab="teacher"]')).toBeVisible();
  await expect(page.locator('.top-bar [data-pilot-tab="student"]')).toBeVisible();
  await expect(page.locator('.top-bar [data-pilot-tab="bank"]')).toHaveCount(0);
  await expect(page.locator('#teacherLeftRail .tcd-rail-footer')).toHaveCount(0);
  await expect(page.locator('#teacherLeftRail .sn-rail-curriculum a[href="./course.html"]')).toBeVisible();
  await expect(page.locator('#teacherLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]')).toBeVisible();
  await expect(page.locator('#teacherLeftRail .sn-rail-curriculum [data-teacher-tab="bank"]')).toBeVisible();
  await expect(page.locator('#teacherLeftRail .tcd-rail-group-label')).toHaveText(['Teach', 'Curriculum', 'Diagnose', 'Manage']);

  await page.locator('[data-teacher-tab="roster"]').click();
  await page.locator('#invite-student-email').fill('student-a@pilot.test');
  await page.locator('#invite-student-alias').fill('Alex K.');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('already enrolled');
  expect(harness.getState().memberships.filter((m) => m.studentEmail === 'student-a@pilot.test')).toHaveLength(1);

  await page.locator('[data-edit-alias]').first().click();
  await page.locator('[data-save-alias-form] input[name="displayName"]').fill('Alex K. (Front Row)');
  await page.locator('[data-save-alias-form] button[type="submit"]').click();
  await expect(page.locator('[data-teacher-panel="roster"]').getByText('Alex K. (Front Row)').first()).toBeVisible();
  await expect(page.locator('[data-teacher-panel="roster"]').getByText('student-a@pilot.test').first()).toBeVisible();

  await page.locator('.top-bar a.brand-link').click();
  await expect(page.locator('#topBar[data-signed-in-bar="true"]')).toBeVisible();
  await expect(page.locator('#topBar .top-nav a[href$="my-classes.html?view=teacher"]')).toBeVisible();
  await expect(page.locator('#topBar .top-nav a[href$="my-classes.html?view=student"]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage class lessons' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Manage class lessons' })).toHaveAttribute(
    'href',
    './my-classes.html?view=teacher&tab=timeline&drawer=releases&sub=bulk',
  );
  await page.getByRole('link', { name: 'Manage class lessons' }).click();
  await expect(page).toHaveURL(/my-classes\.html\?view=teacher&tab=timeline&sub=bulk&drawer=releases|my-classes\.html\?view=teacher&tab=timeline&drawer=releases&sub=bulk/);
  const bulkPanel = page.locator('[data-tl-bulk-panel]');
  await expect(bulkPanel).toBeVisible();
  const lesson1 = bulkPanel.getByRole('checkbox', { name: /^1\./ });
  const lesson2 = bulkPanel.getByRole('checkbox', { name: /^2\./ });
  const lesson3 = bulkPanel.getByRole('checkbox', { name: /^3\./ });
  await expect(lesson1).toBeChecked();
  await expect(lesson2).not.toBeChecked();
  await lesson2.check();
  await lesson3.check();
  await expect(bulkPanel.locator('[data-tl-bulk-status]')).toHaveText('2 unsaved changes');
  await bulkPanel.locator('[data-tl-bulk-save]').click();
  await expect(page.locator('.tl-banner-ok')).toContainText('Saved 2 lesson visibility changes');

  await page.goto('/elements-and-compounds/index.html');
  await expect(page.locator('#topBar[data-signed-in-bar="true"]')).toBeVisible();
  await expect(page.locator('#topBar .top-bar-right [data-open-periodic-table]')).toBeVisible();
  await expect(page.locator('.hub-back-link')).toHaveAttribute('href', '../course.html');
  await expect(page.locator('.lesson-card button[data-quick-lesson]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Manage class lessons' })).toHaveAttribute(
    'href',
    '../my-classes.html?view=teacher&tab=timeline&drawer=releases&sub=bulk',
  );
  await page.getByRole('link', { name: 'Manage class lessons' }).click();
  await expect(bulkPanel).toBeVisible();
  await expect(lesson2).toBeChecked();
  await expect(lesson3).toBeChecked();
  await bulkPanel.locator('[data-tl-bulk-none]').click();
  await bulkPanel.locator('[data-tl-bulk-save]').click();
  await expect(page.locator('.tl-banner-ok')).toContainText('Saved 3 lesson visibility changes');
  await lesson1.check();
  await bulkPanel.locator('[data-tl-bulk-save]').click();
  await expect(page.locator('.tl-banner-ok')).toContainText('Saved 1 lesson visibility change');
  await page.locator('[data-releases-mode="individual"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toContainText('Class 8A: Elements Kickoff');
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-2"]')).toContainText('Withdrawn');
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-3"]')).toContainText('Withdrawn');

  await page.locator('[data-withdraw-assign="elements-and-compounds__lesson-1"]').click();
  await page.locator('[data-withdraw-assign="elements-and-compounds__isotopes-and-ions-private"]').click();

  // Public URL stays open even when withdrawn from class; private bookmark is blocked for Student A
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('student-a@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page.locator('[data-student-assignment]')).toHaveCount(0);

  await page.goto(privateLessonUrl);
  await expect(page.locator('#private-lesson-gate')).toContainText('Lesson unavailable');
  await page.goto('/elements-and-compounds/what-is-an-element.html');
  await expect(page.locator('.slide.is-active')).toContainText('Do Now');
});

test('direct links respect access rules after a student changes class from 8A to 8B', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);
  const harness = createVirtualFirebaseHarness();
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  const [adminPage, teacher1Page, teacher2Page, studentPage] = await Promise.all(
    contexts.map((ctx) => ctx.newPage())
  );

  try {
    for (const p of [adminPage, teacher1Page, teacher2Page, studentPage]) {
      await mountVirtualFirebase(p, harness);
    }

    // Admin grants Teacher 1 & Teacher 2 and imports private master lesson
    await adminPage.goto('/my-classes.html');
    await adminPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await adminPage.locator('#pilot-auth-password').fill('pilot-pass');
    await adminPage.locator('#pilot-email-submit').click();
    await adminPage.locator('[data-pilot-tab="admin"]').click();

    for (const [email, name] of [
      ['teacher1@pilot.test', 'Ms Patel'],
      ['teacher2@pilot.test', 'Mr Okafor'],
    ]) {
      const uid = `uid-${shaHex(email).slice(0, 12)}`;
      await adminPage.locator('#admin-direct-uid').fill(uid);
      await adminPage.locator('#admin-direct-email').fill(email);
      await adminPage.locator('#admin-direct-name').fill(name);
      await adminPage.locator('#admin-grant-teacher-form button[type="submit"]').click();
      await expect(adminPage.getByRole('status')).toContainText('Granted teacher access');
    }

    await adminPage.locator('[data-admin-tab="private-lessons"]').click();
    await adminPage.locator('#admin-lesson-json').fill(JSON.stringify(PILOT_PRIVATE_LESSON_FIXTURE));
    await adminPage.locator('#admin-import-lesson-form button[type="submit"]').click();
    await expect(adminPage.getByRole('status')).toContainText('Published private master lesson');

    // Teacher 1 creates 8A, enrols student-move, assigns private + public lesson 1
    await teacher1Page.goto('/my-classes.html');
    await teacher1Page.locator('#pilot-auth-email').fill('teacher1@pilot.test');
    await teacher1Page.locator('#pilot-auth-password').fill('pilot-pass');
    await teacher1Page.locator('#pilot-email-submit').click();
    await teacher1Page.locator('#new-class-name').fill('8A Science');
    await teacher1Page.locator('#create-class-form button[type="submit"]').click();
    await expect(teacher1Page.locator('#active-class-heading')).toHaveText('8A Science');

    await teacher1Page.locator('[data-teacher-tab="roster"]').click();
    await teacher1Page.locator('#invite-student-email').fill('student-move@pilot.test');
    await teacher1Page.locator('#invite-student-alias').fill('Jordan M.');
    await teacher1Page.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher1Page.getByRole('status')).toContainText('Invitation ready');
    await teacher1Page.locator('[data-teacher-tab="timeline"]').click();
    await teacher1Page.locator('[data-tl-open-drawer="releases"]').click();
    await teacher1Page.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-1');
    await teacher1Page.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacher1Page.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();
    await teacher1Page.locator('#catalog-resource-select').selectOption('private:elements-and-compounds:isotopes-and-ions-private');
    await teacher1Page.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacher1Page.locator('[data-teacher-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toBeVisible();

    // Teacher 2 creates 8B and assigns public lesson 2
    await teacher2Page.goto('/my-classes.html');
    await teacher2Page.locator('#pilot-auth-email').fill('teacher2@pilot.test');
    await teacher2Page.locator('#pilot-auth-password').fill('pilot-pass');
    await teacher2Page.locator('#pilot-email-submit').click();
    await teacher2Page.locator('#new-class-name').fill('8B Science');
    await teacher2Page.locator('#create-class-form button[type="submit"]').click();
    await expect(teacher2Page.locator('#active-class-heading')).toHaveText('8B Science');
    await teacher2Page.locator('[data-teacher-tab="timeline"]').click();
    await teacher2Page.locator('[data-tl-open-drawer="releases"]').click();
    await teacher2Page.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-2');
    await teacher2Page.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacher2Page.locator('[data-teacher-assignment="elements-and-compounds__lesson-2"]')).toBeVisible();

    // Student joins 8A and bookmarks direct URLs to both 8A assignments
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-move@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await expect(studentPage.locator('[data-student-assignment]')).toHaveCount(2);

    await studentPage.locator('[data-student-assignment="elements-and-compounds__lesson-1"] a').first().click();
    await expect(studentPage).toHaveURL(/what-is-an-element\.html\?classId=/);
    const class8APublicUrl = studentPage.url();

    await studentPage.goto('/my-classes.html');
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await studentPage.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"] a').first().click();
    await expect(studentPage.locator('.slide.is-active h2')).toHaveText('Do Now');
    const class8APrivateUrl = studentPage.url();

    // Move student from 8A to 8B
    await teacher1Page.getByRole('button', { name: 'Refresh classes' }).click();
    await teacher1Page.locator('[data-teacher-tab="roster"]').click();
    await teacher1Page.locator('[data-remove-member]').first().click();
    await expect(teacher1Page.getByRole('status')).toContainText('Removed Jordan M.');

    await teacher2Page.locator('[data-teacher-tab="roster"]').click();
    await teacher2Page.locator('#invite-student-email').fill('student-move@pilot.test');
    await teacher2Page.locator('#invite-student-alias').fill('Jordan M.');
    await teacher2Page.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher2Page.getByRole('status')).toContainText('Invitation ready');

    await studentPage.goto('/my-classes.html');
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentPage.getByRole('status')).toContainText('Joined 8B Science');
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await expect(studentPage.locator('[data-student-assignment="elements-and-compounds__lesson-2"]')).toBeVisible();
    await expect(studentPage.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toHaveCount(0);

    // Direct bookmarks to 8A private and class-scoped public assignments are now blocked
    await studentPage.goto(class8APrivateUrl);
    await expect(studentPage.locator('#private-lesson-gate')).toContainText('Lesson unavailable');
    await expect(studentPage.locator('#slideshow-stage')).toBeEmpty();

    await studentPage.goto(class8APublicUrl);
    await expect(studentPage).toHaveURL(/my-classes\.html$/);
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
});

test('syncServerClock falls back to cached clockSync on transient server-read failure without emitting Firestore Error logs @core', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4174'), 'Imports unbundled /assets/pilot-service.js directly on source server');
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  try {
    await page.route('**/assets/pilot-firebase.js*', async (route) => {
      const code = `
        let writeCount = 0;
        const cached = { uid: 'uid-clock-test', syncedAt: { seconds: 1797000000, nanoseconds: 0 } };
        export default {
          auth: { currentUser: { uid: 'uid-clock-test', email: 'jackhughes.h@gmail.com', emailVerified: true } },
          db: {},
          OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
          doc: (_db, ...parts) => ({ path: parts.join('/') }),
          serverTimestamp: () => ({ __type: 'serverTimestamp' }),
          setDoc: async () => { writeCount += 1; },
          getDocFromServer: async () => {
            const err = new Error('Failed to get document from server. (However, this document does exist in the local cache. Run again without setting source to "server" to retrieve the cached document.)');
            err.code = 'unavailable';
            throw err;
          },
          getDoc: async () => ({ exists: () => true, data: () => cached }),
          handleFirestoreError: (err, op, path) => {
            console.error('Firestore Error: ' + JSON.stringify({ error: err.message, operationType: op, path }));
            throw err;
          },
          __getWriteCount: () => writeCount,
        };
      `;
      await route.fulfill({ contentType: 'application/javascript', body: code });
    });

    await page.goto('/my-classes.html');
    const result = await page.evaluate(async () => {
      const [{ syncServerClock }, storeMod] = await Promise.all([
        import('/assets/pilot-service.js'),
        import('/assets/pilot-firebase.js'),
      ]);
      const [t1, t2] = await Promise.all([
        syncServerClock('uid-clock-test'),
        syncServerClock('uid-clock-test'),
      ]);
      return {
        seconds1: t1?.seconds,
        seconds2: t2?.seconds,
        writes: storeMod.default.__getWriteCount(),
      };
    });

    expect(result.seconds1).toBe(1797000000);
    expect(result.seconds2).toBe(1797000000);
    expect(result.writes).toBe(1);
    expect(consoleErrors.filter((e) => e.includes('Firestore Error:'))).toEqual([]);
  } finally {
    await ctx.close();
  }
});

