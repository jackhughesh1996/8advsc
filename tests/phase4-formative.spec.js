import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

test('public homepage, course catalogue, unit hub, and lesson decks contain zero formative test UI', async ({ page, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);

  // Sign in as Student A (enrolled in a course) and verify course pages stay test-free
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/my-classes\.html$/);

  for (const route of ['/course.html', '/elements-and-compounds/', '/elements-and-compounds/what-is-an-element.html']) {
    await page.goto(route);
    await expect(page.locator('#student-formative-mount')).toHaveCount(0);
    await expect(page.locator('#teacher-formative-mount')).toHaveCount(0);
    await expect(page.locator('#ft-new-test-btn')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Formative tests');
  }
});

test('Phase 4 live class formative test: draft, preview, waiting room, one shared clock (with skew), scoped paste block, refresh recovery, visibility tracking, cutoff distinction, marking, and release', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentAPage = await browser.newPage({ baseURL });
  const studentCContext = await browser.newContext({ baseURL });
  // Skew Student C's local clock +45 minutes ahead of server clock
  await studentCContext.addInitScript(() => {
    const offset = 45 * 60 * 1000;
    const RealDate = Date;
    const OrigNow = Date.now.bind(Date);
    class SkewedDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(OrigNow() + offset);
        else super(...args);
      }
      static now() {
        return OrigNow() + offset;
      }
    }
    window.Date = SkewedDate;
  });
  const studentCPage = await studentCContext.newPage();
  const studentBPage = await browser.newPage({ baseURL });

  try {
    // 1. Admin setup: provision teacher1 & teacher2
    await mountVirtualFirebase(teacherPage, harness);
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('[data-pilot-tab="admin"]').click();

    for (const [email, name] of [
      ['teacher1@pilot.test', 'Ms Patel'],
      ['teacher2@pilot.test', 'Mr Okafor'],
    ]) {
      await teacherPage.locator('#admin-direct-uid').fill(`uid-${shaHex(email).slice(0, 12)}`);
      await teacherPage.locator('#admin-direct-email').fill(email);
      await teacherPage.locator('#admin-direct-name').fill(name);
      await teacherPage.locator('#admin-grant-teacher-form button[type="submit"]').click();
      await expect(teacherPage.getByRole('status')).toContainText('Granted teacher access');
    }

    // Teacher 2 creates Class 8B & invites Student B
    await teacherPage.locator('#pilot-signout').click();
    await teacherPage.locator('#pilot-auth-email').fill('teacher2@pilot.test');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('#new-class-name').fill('8B Advanced Science');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-b@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Samira R.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Teacher 1 signs in, creates Class 8A, assigns lesson-1, and invites Student A + Student C
    await teacherPage.locator('#pilot-signout').click();
    await teacherPage.locator('#pilot-auth-email').fill('teacher1@pilot.test');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('#new-class-name').fill('8A Advanced Science');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8A Advanced Science');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-a@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Alex K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('student-a@pilot.test');
    await teacherPage.locator('#invite-student-email').fill('student-c@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan T.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('student-c@pilot.test');
    await teacherPage.locator('[data-teacher-tab="timeline"]').click();
    await teacherPage.locator('[data-tl-open-drawer="releases"]').click();
    await teacherPage.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-1');
    await teacherPage.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-timeline-root]').getByRole('status')).toContainText('Saved assignment');

    // Student A, C, and outside Student B claim invites
    await mountVirtualFirebase(studentAPage, harness);
    await studentAPage.goto('/my-classes.html');
    await studentAPage.locator('#pilot-auth-email').fill('student-a@pilot.test');
    await studentAPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentAPage.locator('#pilot-email-submit').click();
    await studentAPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentAPage.getByRole('status')).toContainText('Joined 8A Advanced Science');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('No live or waiting formative tests right now');

    // Verify default Overview places Overview focus content BEFORE the quiet Formative bar when idle
    const cardBoxes = await studentAPage.evaluate(() => {
      const ids = ['#student-overview-panel', '#student-formative-mount'];
      return ids.map((id) => {
        const el = document.querySelector(id);
        return el ? el.getBoundingClientRect().top : -1;
      });
    });
    expect(cardBoxes[0]).toBeGreaterThan(0);
    expect(cardBoxes[1]).toBeGreaterThan(cardBoxes[0]);

    // Verify Lab Notebook left rail tabs exist
    await expect(studentAPage.locator('[data-student-tab="overview"]')).toHaveAttribute('aria-selected', 'true');
    await expect(studentAPage.locator('[data-student-tab="tests"]')).toBeVisible();

    await mountVirtualFirebase(studentCPage, harness);
    await studentCPage.goto('/my-classes.html');
    await studentCPage.locator('#pilot-auth-email').fill('student-c@pilot.test');
    await studentCPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentCPage.locator('#pilot-email-submit').click();
    await studentCPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentCPage.getByRole('status')).toContainText('Joined 8A Advanced Science');
    await expect(studentCPage.locator('#student-formative-mount')).toContainText('No live or waiting formative tests right now');
    // Leave My classes temporarily so Student C joins the live test late after Teacher starts it
    await studentCPage.goto('about:blank');

    await mountVirtualFirebase(studentBPage, harness);
    await studentBPage.goto('/my-classes.html');
    await studentBPage.locator('#pilot-auth-email').fill('student-b@pilot.test');
    await studentBPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentBPage.locator('#pilot-email-submit').click();
    await studentBPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentBPage.getByRole('status')).toContainText('Joined 8B Advanced Science');

    // 2. Teacher 1 creates draft with 1 MCQ and 1 written question, tests teacher paste + preview
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-draft-title').fill('Week 4 Atomic Check');
    await teacherPage.locator('#ft-draft-duration').fill('2');
    await teacherPage.locator('[data-ft-q-prompt="0"]').fill('What does the atomic number represent?');
    await teacherPage.locator('[data-ft-q-opt="0:0"]').fill('Number of protons');
    await teacherPage.locator('[data-ft-q-opt="0:1"]').fill('Number of neutrons');
    await teacherPage.locator('[data-ft-action="add-written"]').click();
    await teacherPage.locator('[data-ft-q-marks="1"]').fill('2');
    await teacherPage.locator('[data-ft-q-prompt="1"]').fill('Explain why chlorine isotopes have identical chemical reactions.');
    await teacherPage.locator('[data-ft-q-guide="1"]').fill('Identical electron arrangement in valence shell');

    // Teacher editor allows paste event cleanly (unblocked)
    const teacherPasteBlocked = await teacherPage.locator('[data-ft-q-prompt="1"]').evaluate((el) => {
      const evt = new Event('paste', { cancelable: true, bubbles: true });
      el.dispatchEvent(evt);
      return evt.defaultPrevented;
    });
    expect(teacherPasteBlocked).toBe(false);

    // Preview hides private marking guide & answer key
    await teacherPage.locator('[data-ft-action="preview-draft"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]')).toContainText('Teacher Preview — Not Started');
    await expect(teacherPage.locator('[data-teacher-formative-section]')).not.toContainText('Identical electron arrangement in valence shell');

    // 3. Open waiting room -> Student A checks in (questions locked) -> outside Student B sees nothing
    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await expect(teacherPage.locator('#ft-start-for-class-btn')).toBeVisible();
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Waiting room open');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Week 4 Atomic Check');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('2 minutes');
    await expect(studentAPage.locator('#student-formative-mount')).not.toContainText('What does the atomic number represent?');
    // When waiting room is open, Formative tests pins ABOVE Overview content
    const pinnedBoxes = await studentAPage.evaluate(() => {
      const f = document.querySelector('#student-formative-mount')?.getBoundingClientRect().top ?? 9999;
      const w = document.querySelector('#student-overview-panel')?.getBoundingClientRect().top ?? -1;
      return { f, w };
    });
    expect(pinnedBoxes.f).toBeLessThan(pinnedBoxes.w);
    await expect(studentBPage.locator('#student-formative-mount')).toContainText('No live or waiting formative tests right now');
    await expect(teacherPage.locator('#teacher-ft-roster')).toContainText('Alex K.');
    await expect(teacherPage.locator('#teacher-ft-roster')).toContainText('Waiting');
    await expect(teacherPage.locator('#teacher-ft-roster')).toContainText('No recorded activity');

    // 4. Start for class -> Student A transitions automatically without page refresh; keys frozen
    await teacherPage.locator('#ft-start-for-class-btn').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]')).toContainText('Questions & marking key frozen');
    await expect(studentAPage.locator('[data-ft-student-live]')).toBeVisible();
    await expect(studentAPage.locator('[data-ft-student-question]')).toHaveCount(2);
    await expect(studentAPage.locator('[data-ft-student-countdown]')).toHaveText(/0[12]:\d\d/);
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Alex K.' })).toContainText('Taking test');

    // Verify Student C (late joiner + skewed local clock +45m) also gets live session with ~2m server countdown
    await studentCPage.goto('/my-classes.html');
    await expect(studentCPage.locator('[data-ft-student-live]')).toBeVisible();
    const countdownC = await studentCPage.locator('[data-ft-student-countdown]').textContent();
    expect(countdownC).toMatch(/^0[12]:\d\d$/);
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Jordan T.' })).toContainText('Taking test');

    // 5. Scoped copy/paste/drop blocking inside live student written input + typing works
    const writtenBoxA = studentAPage.locator('[data-ft-written-input]').first();
    const pasteBlocked = await writtenBoxA.evaluate((el) => {
      const evt = new Event('paste', { cancelable: true, bubbles: true });
      el.dispatchEvent(evt);
      return evt.defaultPrevented;
    });
    expect(pasteBlocked).toBe(true);
    await expect(studentAPage.locator('[data-ft-clipboard-hint]')).toContainText('disabled while answering');

    const copyBlocked = await writtenBoxA.evaluate((el) => {
      const evt = new Event('copy', { cancelable: true, bubbles: true });
      el.dispatchEvent(evt);
      return evt.defaultPrevented;
    });
    expect(copyBlocked).toBe(true);

    // Ordinary typing & MCQ selection work & autosave
    await studentAPage.locator('[data-ft-mcq-input]').first().check();
    // Hold the written-answer write until a visibility event queues behind it.
    await studentAPage.evaluate(() => {
      const commit = window.__vf_commitOps;
      window.__vf_commitOps = async ops => {
        const savingWritten = ops.some(op => Object.values(op.data?.answers || {}).some(a => a.text));
        if (savingWritten && !window.releaseAnswerWrite) {
          await new Promise(resolve => { window.releaseAnswerWrite = resolve; });
        }
        return commit(ops);
      };
    });
    await writtenBoxA.fill('Same electron shells and valence count');
    await writtenBoxA.blur();
    await studentAPage.waitForFunction(() => Boolean(window.releaseAnswerWrite));
    await studentAPage.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.releaseAnswerWrite();
    });
    await expect(studentAPage.locator('[data-ft-save-status]')).toContainText('Saved');

    // Refresh recovery preserves Student A answers cleanly
    await studentAPage.reload();
    await expect(studentAPage.locator('[data-ft-student-live]')).toBeVisible();
    await expect(studentAPage.locator('[data-ft-mcq-input]').first()).toBeChecked();
    await expect(studentAPage.locator('[data-ft-written-input]').first()).toHaveValue('Same electron shells and valence count');

    // 6. Page Visibility tracking: Student A hides & returns to tab
    await studentAPage.evaluate(() => {
      let stateVal = 'hidden';
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => stateVal });
      document.dispatchEvent(new Event('visibilitychange'));
      setTimeout(() => {
        stateVal = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
      }, 60);
    });
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Alex K.' })).toContainText('1 departure');

    // Advance virtual server clock by 50s -> Student C heartbeat is now >45s old => roster shows Unknown (still live since duration=2m)
    harness.advanceTime(50_000);
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Jordan T.' })).toContainText('Unknown');

    // 7. Student A explicitly submits (inline confirmation)
    await studentAPage.locator('#ft-student-submit-btn').click();
    await studentAPage.locator('#ft-student-confirm-submit-btn').click();
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Submitted');
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Alex K.' })).toContainText('Submitted');

    // 8. Student C saves Q1 wrong option, then goes offline, types local Q2 edit, and Teacher ends for everyone
    await studentCPage.locator('[data-ft-mcq-input]').nth(1).check();
    await expect(studentCPage.locator('[data-ft-save-status]')).toContainText('Saved');

    const studentCUid = `uid-${shaHex('student-c@pilot.test').slice(0, 12)}`;
    harness.setOfflineForUid(studentCUid, true);
    await studentCPage.locator('[data-ft-written-input]').first().fill('Unsaved offline draft');
    await expect(studentCPage.locator('[data-ft-save-status]')).toContainText('Couldn’t save');

    await teacherPage.locator('#ft-end-for-everyone-btn').click();
    await teacherPage.locator('#ft-confirm-end-btn').click();

    await expect(studentCPage.locator('#student-formative-mount')).toContainText('Session ended — Locked');
    await expect(studentCPage.locator('#student-formative-mount')).toContainText('Saved on server');
    await expect(studentCPage.locator('#student-formative-mount')).toContainText('Not saved to server before cut-off');
    await expect(studentCPage.locator('#student-formative-mount')).toContainText('Unsaved offline draft');

    // Results MUST stay hidden from students until deliberate release
    await expect(studentAPage.locator('[data-ft-released-result]')).toHaveCount(0);

    // 9. Teacher switches to By Question analytics (checks MCQ distractor split & jumps to student), marks written responses, and releases
    await teacherPage.getByRole('button', { name: 'Mark & release results' }).click();
    await teacherPage.locator('[data-ft-marking-tab="question"]').click();
    await expect(teacherPage.locator('[data-ft-question-analytics]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-question-row]').first()).toContainText('Number of protons');
    await expect(teacherPage.locator('[data-ft-question-row]').first()).toContainText('1 (50%)');
    await teacherPage.locator('[data-ft-toggle-q-detail]').nth(1).click();
    await expect(teacherPage.locator('.ft-q-student-drawer')).toContainText('Same electron shells and valence count');
    await teacherPage.locator('[data-ft-jump-student-mark]').first().click();

    await expect(teacherPage.locator('[data-ft-mark-total]')).toContainText('Total: 1 / 3');
    await teacherPage.locator('[data-ft-mark-input]').first().fill('2');
    await teacherPage.locator('[data-ft-feedback-input]').nth(1).fill('Exact valence explanation.');
    await teacherPage.locator('#ft-overall-feedback').fill('Well done Alex.');
    await teacherPage.locator('#ft-marking-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]').getByRole('status')).toContainText('Saved marks privately');

    // Still hidden before release
    await studentAPage.reload();
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Submitted');
    await expect(studentAPage.locator('[data-ft-released-result]')).toHaveCount(0);

    // Release results
    await teacherPage.locator('#ft-release-results-btn').click();
    await teacherPage.locator('#ft-confirm-release-btn').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]').getByRole('status')).toContainText('Results released to students');

    await expect(studentAPage.locator('[data-ft-released-result]')).toBeVisible();
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('Score: 3 / 3');
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('Well done Alex.');
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('Exact valence explanation.');
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('Same electron shells and valence count');
    // Private marking guide must NEVER appear in released student view
    await expect(studentAPage.locator('[data-ft-released-result]')).not.toContainText('Identical electron arrangement in valence shell');

    await expect(studentCPage.locator('[data-ft-released-result]')).toContainText('Score: 0 / 3');
    await expect(studentBPage.locator('[data-ft-released-result]')).toHaveCount(0);

    // 10. Reloading after test has ended/released collapses past test behind quiet bar + "View answers" toggle
    harness.setOfflineForUid(studentCUid, false);
    await studentCPage.reload();
    await expect(studentCPage.locator('#student-overview-panel')).toBeVisible();
    await expect(studentCPage.locator('#student-formative-mount .ft-quiet-strip')).toContainText('1 past formative test');
    await expect(studentCPage.locator('[data-ft-released-result]')).toHaveCount(0);

    // Clicking "View answers" opens Formative Tests tab with question answers expanded
    await studentCPage.locator('[data-ft-open-tests-tab]').first().click();
    await expect(studentCPage.locator('[data-student-tab="tests"]')).toHaveAttribute('aria-selected', 'true');
    await expect(studentCPage.locator('[data-ft-released-result]')).toBeVisible();
    await expect(studentCPage.locator('[data-ft-released-result] .ft-question-card')).toHaveCount(2);

    // "Hide answers" collapses the released question sheet cleanly while keeping score visible
    await studentCPage.locator('[data-ft-toggle-answers]').click();
    await expect(studentCPage.locator('[data-ft-released-result]')).toContainText('Score: 0 / 3');
    await expect(studentCPage.locator('[data-ft-released-result] .ft-question-card')).toHaveCount(0);
  } finally {
    await Promise.all([
      teacherPage.close(),
      studentAPage.close(),
      studentCContext.close(),
      studentBPage.close(),
    ]);
  }
});

test('Phase 4 natural deadline expiry works with teacher offline, and formative errors isolate cleanly from Available class work', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentPage = await browser.newPage({ baseURL });

  try {
    await mountVirtualFirebase(teacherPage, harness);
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('[data-pilot-tab="admin"]').click();
    await teacherPage.locator('#admin-direct-uid').fill(`uid-${shaHex('teacher1@pilot.test').slice(0, 12)}`);
    await teacherPage.locator('#admin-direct-email').fill('teacher1@pilot.test');
    await teacherPage.locator('#admin-direct-name').fill('Ms Patel');
    await teacherPage.locator('#admin-grant-teacher-form button[type="submit"]').click();

    await teacherPage.locator('#pilot-signout').click();
    await teacherPage.locator('#pilot-auth-email').fill('teacher1@pilot.test');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await teacherPage.locator('#new-class-name').fill('8A Timer Test');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-a@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Alex K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('student-a@pilot.test');
    await teacherPage.locator('[data-teacher-tab="timeline"]').click();
    await teacherPage.locator('[data-tl-open-drawer="releases"]').click();
    await teacherPage.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-1');
    await teacherPage.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-timeline-root]').getByRole('status')).toContainText('Saved assignment');

    await mountVirtualFirebase(studentPage, harness);
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-a@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();

    // Create 1-minute live test and immediately close Teacher browser
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-draft-title').fill('1-Minute Exit Check');
    await teacherPage.locator('#ft-draft-duration').fill('1');
    await teacherPage.locator('[data-ft-q-prompt="0"]').fill('Symbol for sodium?');
    await teacherPage.locator('[data-ft-q-opt="0:0"]').fill('Na');
    await teacherPage.locator('[data-ft-q-opt="0:1"]').fill('So');
    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await teacherPage.locator('#ft-start-for-class-btn').click();
    await expect(studentPage.locator('[data-ft-student-live]')).toBeVisible();
    await teacherPage.close();

    // Advance virtual server clock past 1-minute deadline -> student locks cleanly without teacher browser
    await studentPage.locator('[data-ft-mcq-input]').first().check();
    await expect(studentPage.locator('[data-ft-save-status]')).toContainText('Saved');
    harness.advanceTime(65_000);
    await expect(studentPage.locator('#student-formative-mount')).toContainText('Session ended — Locked');

    // Error isolation: formative test query error keeps Available class work usable
    const studentAUid = `uid-${shaHex('student-a@pilot.test').slice(0, 12)}`;
    harness.setFailFormativeQueryForUid(studentAUid, 'Simulated formative index failure');
    await studentPage.reload();
    await expect(studentPage.locator('#student-formative-mount')).toContainText('Could not check live formative tests right now');
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await expect(studentPage.locator('[data-student-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();
  } finally {
    await studentPage.close();
  }
});

test('Phase 4 permission-denied errors show actionable teacher & student guidance and recover cleanly', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentPage = await browser.newPage({ baseURL });

  try {
    await mountVirtualFirebase(teacherPage, harness);
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();

    await teacherPage.locator('#new-class-name').fill('8ADVSC');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8ADVSC');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-a@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Alex K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await teacherPage.locator('[data-teacher-tab="timeline"]').click();
    await teacherPage.locator('[data-tl-open-drawer="releases"]').click();
    await teacherPage.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-1');
    await teacherPage.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();

    await mountVirtualFirebase(studentPage, harness);
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-a@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await expect(studentPage.locator('[data-student-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();

    // Simulate missing/undeployed rules for teacher & student formativeTests queries
    harness.setFailFormativeQueryForUid('owner-uid', 'Missing or insufficient permissions.');
    const studentAUid = `uid-${shaHex('student-a@pilot.test').slice(0, 12)}`;
    harness.setFailFormativeQueryForUid(studentAUid, 'Missing or insufficient permissions.');

    await teacherPage.reload();
    await teacherPage.locator('[data-teacher-tab="timeline"]').click();
    await teacherPage.locator('[data-tl-open-drawer="releases"]').click();
    await expect(teacherPage.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section] [role="alert"]')).toContainText(
      'Permission denied for Formative tests in this class'
    );
    await expect(teacherPage.locator('[data-teacher-formative-section] [role="alert"]')).toContainText(
      'Firestore security rules are deployed'
    );
    await expect(teacherPage.locator('[data-teacher-formative-section]')).not.toContainText('Missing or insufficient permissions.');

    await studentPage.reload();
    await expect(studentPage.locator('#student-formative-mount [role="alert"]')).toContainText(
      'Could not check live formative tests right now because your account does not have active access for this class'
    );
    await studentPage.locator('[data-student-tab="lessons"]').click();
    await expect(studentPage.locator('[data-student-assignment="elements-and-compounds__lesson-1"]')).toBeVisible();

    // Restoring rules clears the teacher & student error banners cleanly
    harness.setFailFormativeQueryForUid('owner-uid', null);
    harness.setFailFormativeQueryForUid(studentAUid, null);
    await expect(teacherPage.locator('[data-teacher-formative-section] [role="alert"]')).toHaveCount(0);
    await expect(studentPage.locator('#student-formative-mount [role="alert"]')).toHaveCount(0);
  } finally {
    await Promise.all([teacherPage.close(), studentPage.close()]);
  }
});

test('Phase 4 teacher can load, preview, and launch the Lessons 1–4 sample formative test', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentPage = await browser.newPage({ baseURL });

  try {
    await mountVirtualFirebase(teacherPage, harness);
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();

    await teacherPage.locator('#new-class-name').fill('8ADVSC');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('8ADVSC');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-a@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Alex K.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();

    await mountVirtualFirebase(studentPage, harness);
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-a@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();

    // Load the built-in Lessons 1–4 sample test
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await teacherPage.locator('#ft-load-sample-btn').click();
    await expect(teacherPage.locator('#ft-draft-title')).toHaveValue(
      'Lessons 1–4 Check: Elements, Atoms, Origins & Radiation (Sample)'
    );
    await expect(teacherPage.locator('#ft-draft-duration')).toHaveValue('10');
    await expect(teacherPage.locator('.ft-builder-card')).toHaveCount(8);

    // Preview hides private marking notes while showing 8 questions / 12 marks
    await teacherPage.locator('[data-ft-action="preview-draft"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]')).toContainText('8 questions · 12 marks');
    await expect(teacherPage.locator('[data-teacher-formative-section]')).not.toContainText('Strong nuclear force (aided by neutrons)');

    // Save & open waiting room -> student sees waiting room with 10 minutes / 8 questions / 12 marks
    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await expect(teacherPage.locator('#ft-start-for-class-btn')).toBeVisible();
    await expect(studentPage.locator('#student-formative-mount')).toContainText('Waiting room open');
    await expect(studentPage.locator('#student-formative-mount')).toContainText('10 minutes · 8 questions (12 marks)');
    await expect(studentPage.locator('#student-formative-mount')).not.toContainText('Uranium-238');
  } finally {
    await Promise.all([teacherPage.close(), studentPage.close()]);
  }
});

test('Phase 4 multi-part SAQ (3+ marks): enforces sub-parts on save, renders separate sub-part inputs, sums per-part marks, and displays breakdown safely', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentPage = await browser.newPage({ baseURL });

  try {
    await mountVirtualFirebase(teacherPage, harness);
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();

    await teacherPage.locator('#new-class-name').fill('8ADV Multi-Part SAQ');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-mp@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Maya L.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();

    await mountVirtualFirebase(studentPage, harness);
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-mp@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();

    // Teacher creates a 3-mark unsplit SAQ -> save blocked with clear validation error
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-draft-title').fill('Alpha Radiation Multi-Part');
    await teacherPage.locator('#ft-draft-duration').fill('5');
    await teacherPage.locator('[data-ft-q-type="0"]').selectOption('written');
    await teacherPage.locator('[data-ft-q-marks="0"]').fill('3');
    await teacherPage.locator('[data-ft-q-prompt="0"]').fill('Explain how alpha decay affects nucleus mass and penetration.');
    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section] [role="alert"]')).toContainText('sub-parts');

    // Add structured sub-parts (initial click seeds (a) and (b); set a: 2m, b: 1m -> auto-sums to 3 marks) and launch
    await teacherPage.locator('[data-ft-add-q-part="0"]').click();
    await teacherPage.locator('[data-ft-q-part-marks="0:0"]').selectOption('2');
    await teacherPage.locator('[data-ft-q-part-prompt="0:0"]').fill('Describe the change in mass number and atomic number.');
    await teacherPage.locator('[data-ft-q-part-guide="0:0"]').fill('SECRET_GUIDE_A: 1m A-4, 1m Z-2');
    await teacherPage.locator('[data-ft-q-part-prompt="0:1"]').fill('Name one material that stops alpha particles.');
    await teacherPage.locator('[data-ft-q-part-guide="0:1"]').fill('SECRET_GUIDE_B: Paper or skin');
    await expect(teacherPage.locator('[data-ft-q-marks="0"]')).toHaveValue('3');

    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await teacherPage.locator('#ft-start-for-class-btn').click();

    // Student sees separate sub-part textareas, fills both, refreshes to verify persistence, and submits
    await expect(studentPage.locator('[data-ft-written-part]')).toHaveCount(2);
    await studentPage.locator('[data-ft-written-part]').nth(0).fill('Mass drops by 4 and protons drop by 2.');
    await studentPage.locator('[data-ft-written-part]').nth(1).fill('A sheet of paper stops alpha.');
    await studentPage.locator('[data-ft-written-part]').nth(1).blur();
    await expect(studentPage.locator('[data-ft-save-status]')).toContainText('Saved');

    await studentPage.reload();
    await expect(studentPage.locator('[data-ft-written-part]').nth(0)).toHaveValue('Mass drops by 4 and protons drop by 2.');
    await expect(studentPage.locator('[data-ft-written-part]').nth(1)).toHaveValue('A sheet of paper stops alpha.');

    await studentPage.locator('#ft-student-submit-btn').click();
    await studentPage.locator('#ft-student-confirm-submit-btn').click();
    await expect(studentPage.locator('#student-formative-mount')).toContainText('Submitted');

    // Teacher ends live session, then marks per-part inputs (1.5 + 1 = 2.5 auto-summed into [data-ft-mark-input]) and releases
    await teacherPage.locator('#ft-end-for-everyone-btn').click();
    await teacherPage.locator('#ft-confirm-end-btn').click();
    await teacherPage.getByRole('button', { name: 'Mark & release results' }).click();
    await expect(teacherPage.locator('[data-ft-mark-part]')).toHaveCount(2);
    await teacherPage.locator('[data-ft-mark-part]').nth(0).fill('1.5');
    await teacherPage.locator('[data-ft-mark-part]').nth(1).fill('1');
    await expect(teacherPage.locator('[data-ft-mark-input]').first()).toHaveValue('2.5');
    await teacherPage.locator('#ft-marking-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]').getByRole('status')).toContainText('Saved marks privately');

    await teacherPage.locator('#ft-release-results-btn').click();
    await teacherPage.locator('#ft-confirm-release-btn').click();

    await expect(studentPage.locator('[data-ft-released-result]')).toContainText('Score: 2.5 / 3');
    await expect(studentPage.locator('[data-ft-released-result]')).toContainText('Mass drops by 4 and protons drop by 2.');
    await expect(studentPage.locator('[data-ft-released-result]')).toContainText('A sheet of paper stops alpha.');
    await expect(studentPage.locator('[data-ft-released-result]')).not.toContainText('SECRET_GUIDE_A');
    await expect(studentPage.locator('[data-ft-released-result]')).not.toContainText('SECRET_GUIDE_B');
  } finally {
    await Promise.all([teacherPage.close(), studentPage.close()]);
  }
});
