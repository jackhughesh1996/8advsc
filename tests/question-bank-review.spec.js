import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import {
  extractUnitSlideIndex,
  validateQuestionBank,
} from '../scripts/verify-question-bank.js';
import {
  resolveUnifiedQuestionBank,
  materializeUnifiedItemTurn,
  evaluateUnifiedItemResponse,
} from '../assets/question-bank-engine.js';
import { UNITS } from '../assets/course.js';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Build validator enforces slide grounding, 100% SC coverage, written eligibility, drift detection, and short_auto grading', () => {
  const unit = UNITS.find((u) => u.id === 'elements-and-compounds');
  expect(unit).toBeTruthy();

  const slideIndex = extractUnitSlideIndex(unit);
  const bankPath = resolve(process.cwd(), unit.dir, 'assets/question-bank.json');
  const canonicalBank = JSON.parse(readFileSync(bankPath, 'utf8'));

  // 1. Canonical bank passes cleanly
  const validResult = validateQuestionBank({ unit, bank: canonicalBank, slideIndex });
  expect(validResult.ok).toBe(true);
  expect(validResult.errors).toEqual([]);
  expect(Object.values(slideIndex).filter((l) => l.status === 'published').length).toBe(8);
  expect(validResult.normalizedBank.items.length).toBeGreaterThanOrEqual(30);

  // 2. Rejects non-existent sourceSlideIds
  const badSlideBank = structuredClone(canonicalBank);
  badSlideBank.items[0].grounding.sourceSlideIds = ['does-not-exist-slide'];
  const badSlideRes = validateQuestionBank({ unit, bank: badSlideBank, slideIndex });
  expect(badSlideRes.ok).toBe(false);
  expect(badSlideRes.errors.some((e) => e.includes('does not exist'))).toBe(true);

  // 3. Rejects slide whose data-sc-ids does not match item.scId
  const mismatchScBank = structuredClone(canonicalBank);
  const l5Item = mismatchScBank.items.find((i) => i.itemId === 'qb_l5_sc3_balance_fission_draft');
  const l5Sc1Slide = slideIndex['lesson-5'].slides.find((s) => s.scIds.includes('sc-1') && !s.scIds.includes('sc-3'));
  expect(l5Sc1Slide).toBeTruthy();
  l5Item.grounding.sourceSlideIds = [l5Sc1Slide.slideId];
  const mismatchRes = validateQuestionBank({ unit, bank: mismatchScBank, slideIndex });
  expect(mismatchRes.ok).toBe(false);
  expect(mismatchRes.errors.some((e) => e.includes('none of its cited slides'))).toBe(true);

  // 4. Rejects missing SC coverage on any published lesson
  const uncoveredScBank = structuredClone(canonicalBank);
  uncoveredScBank.items = uncoveredScBank.items.filter((i) => !(i.lessonId === 'lesson-8' && i.scId === 'sc-3'));
  const uncoveredRes = validateQuestionBank({ unit, bank: uncoveredScBank, slideIndex });
  expect(uncoveredRes.ok).toBe(false);
  expect(uncoveredRes.errors.some((e) => e.includes('lesson-8 sc-3'))).toBe(true);

  // 5. Rejects written_synthesis marked eligible for spacedPractice
  const badWrittenBank = structuredClone(canonicalBank);
  const writtenItem = badWrittenBank.items.find((i) => i.kind === 'written_synthesis');
  writtenItem.eligibility.spacedPractice = true;
  const badWrittenRes = validateQuestionBank({ unit, bank: badWrittenBank, slideIndex });
  expect(badWrittenRes.ok).toBe(false);
  expect(badWrittenRes.errors.some((e) => e.includes('eligibility.spacedPractice must be false'))).toBe(true);

  // 6. Slide drift detection flags previously approved items when slide hash changes
  const spL5 = canonicalBank.items.find((i) => i.itemId === 'sp_l5_fission_vs_fusion');
  const citedSlideId = spL5.grounding.sourceSlideIds[0];
  const drifted = resolveUnifiedQuestionBank({
    unitId: 'elements-and-compounds',
    reviewOverlays: [
      {
        itemId: 'sp_l5_fission_vs_fusion',
        status: 'approved',
        approvedSlideHashes: { [citedSlideId]: 'stale0000000' },
      },
    ],
    includeUnapproved: true,
  });
  const driftedItem = drifted.allBankItems.find((i) => i.itemId === 'sp_l5_fission_vs_fusion');
  expect(driftedItem.needsRecheck).toBe(true);
  expect(driftedItem.groundingMeta.changedSlideIds).toContain(citedSlideId);

  // 7. short_auto materialization & evaluation normalizes subscripts, case, and numeric tolerance
  const shortItem = canonicalBank.items.find((i) => i.itemId === 'qb_l5_sc3_balance_fission_draft');
  const turn = materializeUnifiedItemTurn({ item: shortItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(turn.renderedKind).toBe('structured');
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '3' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '3 neutrons' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn, response: { text: '2' }, bank: canonicalBank }).isCorrect).toBe(false);

  const formulaItem = canonicalBank.items.find((i) => i.kind === 'short_auto' && i.lessonId === 'lesson-8');
  expect(formulaItem).toBeTruthy();
  const formulaTurn = materializeUnifiedItemTurn({ item: formulaItem, studentUid: 'stu-1', reviewNumber: 1 });
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'MgCl₂' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'MgCl2' }, bank: canonicalBank }).isCorrect).toBe(true);
  expect(evaluateUnifiedItemResponse({ turn: formulaTurn, response: { text: 'mgcl2' }, bank: canonicalBank }).isCorrect).toBe(false);
});

test('Slide deep-link (#slide=<slideId>) opens lesson deck directly on the referenced slide', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/elements-and-compounds/fission-fusion-binding.html#slide=nuclear-fission`);
  const activeSlide = page.locator('section.slide.is-active');
  await expect(activeSlide).toHaveAttribute('data-slide-id', 'nuclear-fission');
});

test('Question Bank Review Studio E2E: Draft-to-Approved gate, side-by-side slide grounding, Formative Test picker, and live Spaced Practice sync', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 10, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    for (const p of [teacherPage, studentPage]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // 1. Teacher signs in, creates class, invites Student, and filters Spaced Practice to l5-fission-fusion
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    await teacherPage.locator('#new-class-name').fill('10S Question Bank Pilot');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('10S Question Bank Pilot');

    await teacherPage.locator('#invite-student-email').fill('student-qb@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Jordan P.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();
    await expect(teacherPage.getByRole('status')).toContainText('Invitation ready');

    // Filter class Spaced Practice bank to ONLY l5-fission-fusion (1 approved item + 1 draft item)
    await teacherPage.locator('#sp-toggle-config-btn').click();
    await expect(teacherPage.locator('[data-sp-config-panel]')).toBeVisible();
    const skillBoxes = teacherPage.locator('#sp-config-form input[name="skillId"]');
    const count = await skillBoxes.count();
    for (let i = 0; i < count; i += 1) {
      const box = skillBoxes.nth(i);
      const val = await box.getAttribute('value');
      if (val === 'l5-fission-fusion') await box.check();
      else await box.uncheck();
    }
    await teacherPage.locator('#sp-config-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-spaced-practice] [role="status"]')).toContainText('Saved class spaced practice bank');

    // 2. Student signs in, accepts invite, and checks Spaced Practice: Draft item MUST NOT appear yet!
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-qb@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await studentPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(studentPage.locator('#student-practice-mount')).toContainText('Spaced Practice');
    await expect(studentPage.locator('[data-sp-due-count]')).toContainText('1 new');

    // Verify RBAC: Student cannot list teacher-only questionReviews collection
    const studentUser = { uid: 'uid-stu-qb', email: 'student-qb@pilot.test', emailVerified: true };
    let deniedReviews = false;
    try {
      harness.listSync(studentUser, 'units/elements-and-compounds/questionReviews', []);
    } catch (err) {
      deniedReviews = err?.code === 'permission-denied';
    }
    expect(deniedReviews).toBe(true);

    // 3. Teacher opens "Question Bank & Review" tab
    await teacherPage.locator('[data-pilot-tab="bank"]').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L1');
    await expect(teacherPage.locator('[data-qb-coverage-matrix]')).toContainText('L8');

    // Verify live parametric sample rolling
    await teacherPage.locator('#qb-kind-filter').selectOption('parametric');
    await expect(teacherPage.locator('#qb-roll-variant-btn')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #1');
    await teacherPage.locator('#qb-roll-variant-btn').click();
    await expect(teacherPage.locator('[data-qb-inspector]')).toContainText('Sample variant #2');
    await teacherPage.locator('#qb-reset-filters-btn').click();

    // Filter to Draft items and inspect qb_l5_sc3_balance_fission_draft side-by-side with its slide excerpt
    await teacherPage.locator('[data-qb-status-filter="draft"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-qb-inspector="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Nuclear Fission & Chain Reactions');
    await expect(teacherPage.locator('[data-qb-grounding-pane]')).toContainText('Uranium-235 Fission Equation');
    const openSlideHref = await teacherPage.locator('[data-qb-grounding-pane] a[href*="#slide=nuclear-fission"]').getAttribute('href');
    expect(openSlideHref).toContain('fission-fusion-binding.html#slide=nuclear-fission');

    // Approve qb_l5_sc3_balance_fission_draft
    await teacherPage.locator('#qb-review-note-input').fill('Verified against Lesson 5 Slide 08 U-235 equation.');
    await teacherPage.locator('#qb-approve-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Approved "qb_l5_sc3_balance_fission_draft"');

    // 4. Teacher opens Formative Test composer and verifies "Add from Approved Bank" shows approved item & hides still-draft items
    await teacherPage.locator('[data-pilot-tab="teacher"]').click();
    await teacherPage.locator('#ft-new-test-btn').click();
    await teacherPage.locator('#ft-toggle-bank-picker-btn').click();
    await expect(teacherPage.locator('[data-ft-bank-drawer]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="qb_l5_sc3_balance_fission_draft"]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-bank-item="qb_l6_sc2_age_draft_short"]')).toHaveCount(0);

    // Insert approved item into the Formative Test draft
    await teacherPage.locator('[data-ft-bank-add="qb_l5_sc3_balance_fission_draft"]').click();
    await expect(teacherPage.locator('[data-ft-q-prompt="0"]')).toHaveValue(/Uranium-235/);

    // 5. Student refreshes Spaced Practice -> newly approved short_auto item now appears (2 new items!) and auto-marks "3"
    await studentPage.reload();
    await expect(studentPage.locator('[data-sp-due-count]')).toContainText('2 new');
    await studentPage.locator('#sp-start-plain-btn').click();

    let sawShortAuto = false;
    for (let step = 0; step < 2; step += 1) {
      const structInput = studentPage.locator('#sp-structured-input');
      if (await structInput.isVisible()) {
        sawShortAuto = true;
        await structInput.fill('3');
        await studentPage.locator('#sp-check-btn').click();
        await expect(studentPage.locator('[data-sp-feedback]')).toContainText('Correct!');
      } else {
        await studentPage.locator('.ft-mcq-option', { hasText: 'Nuclear fusion' }).first().click();
        await studentPage.locator('#sp-check-btn').click();
        await expect(studentPage.locator('[data-sp-feedback]')).toContainText('Correct!');
      }
      await studentPage.locator('#sp-next-btn').click();
    }
    expect(sawShortAuto).toBe(true);
    await expect(studentPage.locator('[data-sp-session-summary="plain"]')).toContainText('100%');

    // 6. Teacher reverts qb_l5_sc3_balance_fission_draft back to Draft -> immediately hidden from Student bank again
    await teacherPage.locator('[data-pilot-tab="bank"]').click();
    await teacherPage.locator('[data-qb-status-filter="approved"]').click();
    await teacherPage.locator('[data-qb-select-item="qb_l5_sc3_balance_fission_draft"]').click();
    await teacherPage.locator('#qb-revert-draft-btn').click();
    await expect(teacherPage.locator('[data-qb-studio]')).toContainText('Saved "qb_l5_sc3_balance_fission_draft" as Draft');

    // Advance clock 2 days so answered cards become due again; only 1 approved item (sp_l5_fission_vs_fusion) should appear!
    harness.advanceTime(2 * 24 * 60 * 60 * 1000);
    await studentPage.reload();
    await expect(studentPage.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('1');
  } finally {
    await teacherCtx.close();
    await studentCtx.close();
  }
});
