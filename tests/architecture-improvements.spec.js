import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('404 page renders branded error state and recovery navigation', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.goto('/404.html');
  await expect(page.getByRole('heading', { name: /couldn.t find that page/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Portal Sign In/i })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: /Course Catalogue/i })).toHaveAttribute('href', '/course.html');
  await expect(page.getByRole('link', { name: /Elements & Compounds Hub/i })).toHaveAttribute('href', '/elements-and-compounds/');
});

test('legacy numbered plan and worksheet redirects preserve query strings and hashes', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', (route) => route.abort());

  const expectedRedirects = [
    ['lesson-1-plan.html', 'what-is-an-element-plan.html', '.lp-sheet'],
    ['lesson-2-plan.html', 'inside-the-atom-plan.html', '.lp-sheet'],
    ['lesson-2-worksheet.html', 'inside-the-atom-worksheet.html', '.worksheet-page'],
    ['lesson-3-plan.html', 'origins-of-elements-plan.html', '.lp-sheet'],
    ['lesson-3-worksheet.html', 'origins-of-elements-worksheet.html', '.worksheet-page'],
    ['lesson-4-plan.html', 'decay-radiation-health-plan.html', '.lp-sheet'],
    ['lesson-4-worksheet.html', 'decay-radiation-health-worksheet.html', '.worksheet-page'],
    ['lesson-5-plan.html', 'fission-fusion-binding-plan.html', '.lp-sheet'],
    ['lesson-5-worksheet.html', 'fission-fusion-binding-worksheet.html', '.worksheet-page'],
    ['lesson-6-plan.html', 'half-life-random-decay-plan.html', '.lp-sheet'],
    ['lesson-6-worksheet.html', 'half-life-random-decay-worksheet.html', '.worksheet-page'],
    ['lesson-8-plan.html', 'chemical-bonding-plan.html', '.lp-sheet'],
    ['lesson-8-worksheet.html', 'chemical-bonding-worksheet.html', '.worksheet-page'],
  ];

  for (const [legacyFile, slugFile, markerSelector] of expectedRedirects) {
    await page.goto(`/elements-and-compounds/${legacyFile}?ref=bookmark#top`);
    await expect(page).toHaveURL(new RegExp(`/elements-and-compounds/${slugFile.replace('.', '\\.')}\\?ref=bookmark#top$`));
    await expect(page.locator(markerSelector)).toBeVisible();
  }
});

test('unit hub accurately reports published and draft lesson counts without stale 10-lesson copy', { tag: '@core' }, async ({ page }) => {
  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);

  await page.goto('/my-classes.html');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page.locator('#create-class-form')).toBeVisible();

  await page.goto('/elements-and-compounds/index.html');
  await expect(page.locator('#hub-unit-count')).toHaveText('8 Published · 8 Drafts');
  await expect(page.locator('body')).not.toContainText('10-Lesson Classroom Unit');
});

test('password reset flow toggles cleanly, prefills email, and shows neutral anti-enumeration feedback', { tag: '@core' }, async ({ page }) => {
  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);

  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('student-reset@pilot.test');
  await page.locator('#pilot-forgot-password-btn').click();

  await expect(page.locator('#pilot-reset-form')).toBeVisible();
  await expect(page.locator('#pilot-reset-email')).toHaveValue('student-reset@pilot.test');
  await page.locator('#pilot-reset-submit').click();

  await expect(page.getByRole('status')).toContainText('If an account exists for that email');
  expect(harness.getState().passwordResets).toEqual(['student-reset@pilot.test']);

  await page.locator('#pilot-auth-back-signin').click();
  await expect(page.locator('#pilot-email-form')).toBeVisible();
});

test('sign-in preserves safe returnTo destinations and rejects open redirect payloads', { tag: '@core' }, async ({ page }) => {
  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);

  // Safe return-to round-trip from Unit Hub
  await page.goto('/elements-and-compounds/index.html?from=bookmark#lessons-section');
  await expect(page).toHaveURL(/\/(?:index\.html)?\?returnTo=elements-and-compounds%2Findex\.html%3Ffrom%3Dbookmark%23lessons-section$/);
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/\/elements-and-compounds\/index\.html\?from=bookmark#lessons-section$/);

  // Verify open-redirect payloads are rejected cleanly and fall back to portal
  await page.locator('#topBar #pilot-signout').click();
  await page.goto('/?returnTo=https%3A%2F%2Fevil.example%2Fphish');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/\/my-classes\.html/);
  expect(page.url()).not.toContain('evil.example');

  await page.locator('#pilot-signout').click();
  await page.goto('/?returnTo=%2F%2Fevil.example%2Fphish');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/\/my-classes\.html/);
  expect(page.url()).not.toContain('evil.example');
});

test('portal tabs sync URL state with Back/Forward navigation, support legacy aliases, and unify teacher & student rails', { tag: '@core' }, async ({ page }) => {
  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);

  await page.goto('/my-classes.html');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page.locator('#create-class-form')).toBeVisible();

  await page.locator('#new-class-name').fill('8A Nav Test');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8A Nav Test');

  // Streamlined Teacher rail: 8 tabs (including Live Games), no standalone mastery/misconceptions/settings, and non-empty SVG icons
  await expect(page.locator('#teacherLeftRail [data-teacher-tab]')).toHaveCount(8);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="mastery"]')).toHaveCount(0);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="misconceptions"]')).toHaveCount(0);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="settings"]')).toHaveCount(0);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="live-games"] svg')).toHaveCount(1);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="timeline"] svg')).toHaveCount(1);
  await expect(page.locator('#teacherLeftRail [data-teacher-tab="reports"] svg')).toHaveCount(1);

  // Tab clicks push URL history and browser Back/Forward restores tabs
  await page.locator('[data-teacher-tab="practice-insights"]').click();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights/);
  await page.locator('[data-sp-teacher-tab="misconceptions"]').click();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=misconceptions/);
  await expect(page.locator('[data-teacher-misconceptions]')).toBeVisible();

  await page.locator('[data-sp-teacher-tab="settings"]').click();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=settings/);
  await expect(page.locator('[data-teacher-bank-settings]')).toBeVisible();

  await page.locator('[data-teacher-tab="bank"]').click();
  await expect(page).toHaveURL(/view=teacher&tab=bank$/);
  await expect(page.locator('[data-bank-subtab]')).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=settings/);
  await expect(page.locator('[data-teacher-bank-settings]')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=misconceptions/);
  await expect(page.locator('[data-teacher-misconceptions]')).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=settings/);

  // Legacy URL aliases resolve cleanly
  await page.goto('/my-classes.html?view=teacher&tab=settings');
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=settings/);
  await expect(page.locator('[data-teacher-bank-settings]')).toBeVisible();

  await page.goto('/my-classes.html?view=teacher&tab=bank&sub=class-settings');
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=settings/);
  await expect(page.locator('[data-teacher-bank-settings]')).toBeVisible();

  await page.goto('/my-classes.html?view=teacher&tab=misconceptions');
  await expect(page).toHaveURL(/view=teacher&tab=practice-insights&sub=misconceptions/);
  await expect(page.locator('[data-teacher-misconceptions]')).toBeVisible();

  // Curriculum rail parity for Student perspective includes Yearly Timeline
  await page.goto('/course.html');
  await page.locator('#topBar .top-nav a[href$="my-classes.html?view=student"]').evaluate(() => {
    window.localStorage.setItem('soc_pilot_perspective_v1', 'student');
  });
  await page.reload();
  await expect(page.locator('#curriculumLeftRail a[href*="tab=timeline"]')).toBeVisible();
});
