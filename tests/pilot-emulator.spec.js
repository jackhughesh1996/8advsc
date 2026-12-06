import { test, expect } from '@playwright/test';

test('seeded pilot uses real Firebase Auth and Firestore class permissions', async ({ browser }, testInfo) => {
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
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
});
