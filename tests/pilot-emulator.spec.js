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
    const privateAssignment = studentA.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"]');
    await expect(privateAssignment).toBeVisible();
    await privateAssignment.getByRole('link').click();
    await expect(studentA.locator('.slide.is-active h2')).toHaveText('Do Now');
    const protectedUrl = studentA.url();

    const studentB = await signIn('student-b');
    await expect(studentB.getByText('8B Advanced Science', { exact: true }).first()).toBeVisible();
    await expect(studentB.locator('[data-student-assignment]')).toHaveCount(0);
    await studentB.goto(protectedUrl);
    await expect(studentB.getByRole('heading', { name: 'Lesson unavailable' })).toBeVisible();
    await expect(studentB.locator('.slide')).toHaveCount(0);

    await teacher.locator('#invite-student-email').fill('student-b@pilot.test');
    await teacher.locator("#invite-student-alias").fill("Samira R.");
    await teacher.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher.getByRole('status')).toContainText('Invitation ready');
    await studentB.goto(site + '/my-classes.html');
    await studentB.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentB.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toBeVisible();

    // Exercise the email-verification path with a local account and no external inbox.
    const signup = await browser.newPage();
    pages.push(signup);
    const email = 'new-student-' + Date.now() + '@pilot.test';
    await teacher.locator('#invite-student-email').fill(email);
    await teacher.locator('#invite-student-alias').fill('New student');
    await teacher.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacher.getByRole('status')).toContainText(email);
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
    await signup.locator('[data-student-assignment="elements-and-compounds__lesson-2"]').getByRole('link', { name: 'Worksheet' }).click();
    await expect(signup).toHaveURL(/lesson-2-worksheet\.html\?classId=/);
    await expect(signup.locator('.worksheet-page')).toBeVisible();
    await expect(signup.locator('.ws-mode-switch')).toBeHidden();
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
});
