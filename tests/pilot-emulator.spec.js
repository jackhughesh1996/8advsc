import { test, expect } from '@playwright/test';

test('seeded pilot uses real Firebase Auth and Firestore class permissions', async ({ browser, request }, testInfo) => {
  test.skip(process.env.RUN_PILOT_EMULATOR !== '1' || testInfo.project.name !== 'production build',
    'Run against the seeded Firebase emulators and the preview on port 4175.');
  const site = 'http://127.0.0.1:4175';
  const pages = [];
  async function signIn(name) {
    const page = await browser.newPage();
    pages.push(page);
    await page.goto(site + '/my-classes.html');
    await page.locator('#pilot-auth-email').fill(name + '@pilot.test');
    await page.locator('#pilot-auth-password').fill('Pilot-only-2026');
    await page.locator('#pilot-email-submit').click();
    return page;
  }
  try {
    const teacher = await signIn('teacher1');
    await expect(teacher.getByText('8A Advanced Science', { exact: true }).first()).toBeVisible();
    await expect(teacher.getByText('8B Advanced Science', { exact: true })).toHaveCount(0);

    const studentA = await signIn('student-a');
    await studentA.locator('[data-student-tab="lessons"]').click();
    const privateAssignment = studentA.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"]');
    await expect(privateAssignment).toBeVisible();
    await privateAssignment.getByRole('link').first().click();
    await expect(studentA.locator('.slide.is-active h2')).toHaveText('Do Now');
    const protectedUrl = studentA.url();

    const studentB = await signIn('student-b');
    await expect(studentB.getByText('8B Advanced Science', { exact: true }).first()).toBeVisible();
    await expect(studentB.locator('[data-student-assignment]')).toHaveCount(0);
    await studentB.goto(protectedUrl);
    await expect(studentB.getByRole('heading', { name: 'Lesson unavailable' })).toBeVisible();
    await expect(studentB.locator('.slide')).toHaveCount(0);

    await teacher.locator('[data-teacher-tab="roster"]').click();
    await teacher.locator('#invite-student-email').fill('student-b@pilot.test');
    await teacher.locator("#invite-student-alias").fill("Samira R.");
    await teacher.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher.getByRole('status')).toContainText('Invitation ready');
    await studentB.goto(site + '/my-classes.html');
    await studentB.getByRole('button', { name: 'Accept invite' }).click();
    await studentB.locator('[data-student-tab="lessons"]').click();
    await expect(studentB.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toBeVisible();

    // Exercise the email-verification path with a local account and no external inbox.
    const signup = await browser.newPage();
    pages.push(signup);
    const email = 'new-student-' + Date.now() + '@pilot.test';
    await teacher.locator('#invite-student-email').fill(email);
    await teacher.locator('#invite-student-alias').fill('New student');
    await teacher.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher.getByRole('status')).toContainText(email);
    await teacher.locator('[data-teacher-tab="timeline"]').click();
    await teacher.locator('[data-tl-open-drawer="releases"]').click();
    await teacher.locator('#catalog-resource-select').selectOption('public:elements-and-compounds:lesson-2');
    await teacher.locator('#assign-resource-form button[type="submit"]').click();
    await expect(teacher.locator('[data-teacher-assignment="elements-and-compounds__lesson-2"]')).toBeVisible();

    await signup.goto(site + '/');
    await signup.locator('#pilot-auth-mode-toggle').click();
    await signup.locator('#pilot-auth-name').fill('New student');
    await signup.locator('#pilot-auth-email').fill(email);
    await signup.locator('#pilot-auth-password').fill('Pilot-only-2026');
    await signup.locator('#pilot-email-submit').click();
    await expect(signup.locator('#pilot-refresh-verify')).toBeVisible();

    const authEmulator = 'http://127.0.0.1:9099';
    let code;
    await expect.poll(async () => {
      const response = await request.get(authEmulator + '/emulator/v1/projects/demo-elements-compounds/oobCodes');
      code = (await response.json()).oobCodes.find((item) => item.email === email && item.requestType === 'VERIFY_EMAIL')?.oobCode;
      return Boolean(code);
    }).toBe(true);
    const verified = await request.post(authEmulator + '/identitytoolkit.googleapis.com/v1/accounts:update?key=local-pilot', {
      data: { oobCode: code },
    });
    expect(verified.ok()).toBe(true);
    await signup.locator('#pilot-refresh-verify').click();
    await expect(signup).toHaveURL(/my-classes\.html$/);
    await signup.getByRole('button', { name: 'Accept invite' }).click();
    await signup.locator('[data-student-tab="lessons"]').click();
    await signup.locator('[data-student-assignment="elements-and-compounds__lesson-2"]').getByRole('link', { name: 'Worksheet' }).click();
    await expect(signup).toHaveURL(/lesson-2-worksheet\.html\?classId=/);
    await expect(signup.locator('.worksheet-page')).toBeVisible();
    await expect(signup.locator('.ws-mode-switch')).toBeHidden();
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
});

test('Phase 4 live class formative test runs against real Firebase Auth and Firestore emulators', async ({ browser }, testInfo) => {
  test.skip(
    process.env.RUN_PILOT_EMULATOR !== '1' || testInfo.project.name !== 'production build',
    'Run against the seeded Firebase emulators and the preview on port 4175.'
  );
  const site = 'http://127.0.0.1:4175';
  const pages = [];
  async function signIn(name) {
    const page = await browser.newPage();
    pages.push(page);
    await page.goto(site + '/my-classes.html');
    await page.locator('#pilot-auth-email').fill(name + '@pilot.test');
    await page.locator('#pilot-auth-password').fill('Pilot-only-2026');
    await page.locator('#pilot-email-submit').click();
    return page;
  }

  try {
    const teacher = await signIn('teacher1');
    const studentA = await signIn('student-a');
    const studentC = await signIn('student-c');
    const studentB = await signIn('student-d');

    await teacher.locator('[data-teacher-tab="tests"]').click();
    await expect(teacher.locator('#ft-new-test-btn')).toBeVisible();
    await expect(studentA.locator('#student-formative-mount')).toBeVisible();
    await expect(studentC.locator('#student-formative-mount')).toBeVisible();
    await expect(studentB.locator('#student-formative-mount')).toContainText('No live or waiting formative tests right now');

    await teacher.locator('#ft-new-test-btn').click();
    await teacher.locator('#ft-draft-title').fill('Emulator Live Check');
    await teacher.locator('#ft-draft-duration').fill('2');
    await teacher.locator('[data-ft-q-prompt="0"]').fill('Which subatomic particle carries a positive charge?');
    await teacher.locator('[data-ft-q-opt="0:0"]').fill('Proton');
    await teacher.locator('[data-ft-q-opt="0:1"]').fill('Neutron');
    await teacher.locator('[data-ft-action="add-written"]').click();
    await teacher.locator('[data-ft-q-marks="1"]').fill('2');
    await teacher.locator('[data-ft-q-prompt="1"]').fill('Define atomic number in one sentence.');
    await teacher.locator('[data-ft-action="save-and-open-waiting"]').click();

    await expect(studentA.locator('#student-formative-mount')).toContainText('Waiting room open');
    await expect(studentA.locator('#student-formative-mount')).not.toContainText('Which subatomic particle');
    await expect(teacher.locator('#teacher-ft-roster')).toContainText('Waiting');

    await teacher.locator('#ft-start-for-class-btn').click();
    await expect(studentA.locator('[data-ft-student-live]')).toBeVisible();
    await expect(studentC.locator('[data-ft-student-live]')).toBeVisible();
    await expect(studentB.locator('#student-formative-mount')).toContainText('No live or waiting formative tests right now');

    await studentA.locator('[data-ft-mcq-input]').first().check();
    await studentA.locator('[data-ft-written-input]').first().fill('Number of protons in the nucleus.');
    await studentA.locator('[data-ft-written-input]').first().blur();
    await expect(studentA.locator('[data-ft-save-status]')).toContainText('Saved');

    await studentC.locator('[data-ft-mcq-input]').nth(1).check();
    await expect(studentC.locator('[data-ft-save-status]')).toContainText('Saved');

    await studentA.locator('#ft-student-submit-btn').click();
    await studentA.locator('#ft-student-confirm-submit-btn').click();
    await expect(teacher.locator('[data-ft-roster-student]').filter({ hasText: 'Alex K.' })).toContainText('Submitted');

    await teacher.locator('#ft-end-for-everyone-btn').click();
    await teacher.locator('#ft-confirm-end-btn').click();
    await expect(studentC.locator('#student-formative-mount')).toContainText('Session ended — Locked');

    await teacher.getByRole('button', { name: 'Mark & release results' }).click();
    await teacher.locator('[data-ft-mark-student]').filter({hasText: 'Alex K.'}).click();
    await teacher.locator('[data-ft-mark-input]').first().fill('2');
    await teacher.locator('#ft-overall-feedback').fill('Clear definition.');
    await teacher.locator('#ft-release-results-btn').click();
    await teacher.locator('#ft-confirm-release-btn').click();

    await expect(studentA.locator('[data-ft-released-result]')).toContainText('Score: 3 / 3');
    await expect(studentA.locator('[data-ft-released-result]')).toContainText('Clear definition.');
    await expect(studentB.locator('[data-ft-released-result]')).toHaveCount(0);
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
});

test('adaptive browser issues, saves and marks a turn through the Worker', async ({browser}, testInfo) => {
  test.skip(process.env.RUN_PILOT_EMULATOR !== '1' || testInfo.project.name !== 'production build');
  const pages = [];
  async function signIn(name) {
    const page = await browser.newPage();
    pages.push(page);
    await page.goto('http://127.0.0.1:4175/my-classes.html');
    await page.locator('#pilot-auth-email').fill(name+'@pilot.test');
    await page.locator('#pilot-auth-password').fill('Pilot-only-2026');
    await page.locator('#pilot-email-submit').click();
    return page;
  }
  try {
    const teacher = await signIn('teacher1');
    const student = await signIn('student-a');
    await teacher.locator('#ft-load-adaptive-sample-btn').click();
    await teacher.locator('[data-ft-action="save-and-open-waiting"]').click();
    await expect(student.locator('#student-formative-mount')).toContainText('Waiting room open');
    await teacher.locator('#ft-start-for-class-btn').click();
    const turn = student.locator('.ft-adaptive-turn-card');
    await expect(turn).toHaveAttribute('data-ft-adaptive-turn','1');
    if (await turn.locator('[data-ft-ad-mcq-input]').count()) {
      await turn.locator('[data-ft-ad-mcq-input]').first().check();
    } else {
      await turn.locator('[data-ft-ad-text-input]').fill('1');
    }
    await expect(student.locator('[data-ft-save-status]')).toContainText('Saved');
    await student.reload();
    await expect(student.locator('.ft-adaptive-turn-card')).toBeVisible();
    await teacher.locator('#ft-end-for-everyone-btn').click();
    await teacher.locator('#ft-confirm-end-btn').click();
    await expect(student.locator('#student-formative-mount')).toContainText('Saved at cutoff');
    await teacher.getByRole('button',{name:/Review diagnostics/}).click();
    await teacher.locator('[data-ft-mark-student]').filter({hasText:'Alex K.'}).click();
    await expect(teacher.locator('[data-teacher-formative-section]')).toContainText('Saved at cutoff');
  } finally {
    await Promise.all(pages.map(page => page.close()));
  }
});
