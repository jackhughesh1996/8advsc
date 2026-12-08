import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

async function setupClassWithTwoStudents(teacherPage, studentAPage, studentBPage, harness) {
  await mountVirtualFirebase(teacherPage, harness);
  await teacherPage.goto('/my-classes.html');
  await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
  await teacherPage.locator('#pilot-email-submit').click();

  await teacherPage.locator('#new-class-name').fill('8A Adaptive Chemistry');
  await teacherPage.locator('#create-class-form button[type="submit"]').click();
  await expect(teacherPage.locator('#active-class-heading')).toHaveText('8A Adaptive Chemistry');

  await teacherPage.locator('#invite-student-email').fill('student-a@pilot.test');
  await teacherPage.locator('#invite-student-alias').fill('Alex K.');
  await teacherPage.locator('#invite-student-form button[type="submit"]').click();
  await expect(teacherPage.getByRole('status')).toContainText('student-a@pilot.test');

  await teacherPage.locator('#invite-student-email').fill('student-b@pilot.test');
  await teacherPage.locator('#invite-student-alias').fill('Priya N.');
  await teacherPage.locator('#invite-student-form button[type="submit"]').click();
  await expect(teacherPage.getByRole('status')).toContainText('student-b@pilot.test');

  await mountVirtualFirebase(studentAPage, harness);
  await studentAPage.goto('/my-classes.html');
  await studentAPage.locator('#pilot-auth-email').fill('student-a@pilot.test');
  await studentAPage.locator('#pilot-auth-password').fill('pilot-pass');
  await studentAPage.locator('#pilot-email-submit').click();
  await studentAPage.getByRole('button', { name: 'Accept invite' }).click();
  await expect(studentAPage.getByRole('status')).toContainText('Joined 8A Adaptive Chemistry');

  await mountVirtualFirebase(studentBPage, harness);
  await studentBPage.goto('/my-classes.html');
  await studentBPage.locator('#pilot-auth-email').fill('student-b@pilot.test');
  await studentBPage.locator('#pilot-auth-password').fill('pilot-pass');
  await studentBPage.locator('#pilot-email-submit').click();
  await studentBPage.getByRole('button', { name: 'Accept invite' }).click();
  await expect(studentBPage.getByRole('status')).toContainText('Joined 8A Adaptive Chemistry');
}

async function submitCorrectOrTargetedAnswerOnTurn(page, { wrongOnNegativeIon = false, forceWrong = false } = {}) {
  const card = page.locator('.ft-adaptive-turn-card');
  await expect(card).toBeVisible();
  const itemId = await card.getAttribute('data-ft-adaptive-item-id');
  const promptText = (await card.locator('.ft-question-prompt').textContent()) || '';

  const radioInputs = card.locator('[data-ft-ad-mcq-input]');
  const radioCount = await radioInputs.count();
  const textInput = card.locator('[data-ft-ad-text-input]');

  if (radioCount > 0) {
    const labels = await card.locator('.ft-mcq-option span').allTextContents();
    let pickIdx = 0;

    if (forceWrong) {
      // Deliberately pick a wrong distractor based on prompt content
      pickIdx = labels.findIndex((t) => /−1|−2|mixture|P$|A = 238, Z = 93/i.test(t));
      if (pickIdx < 0) pickIdx = 1;
    } else if (wrongOnNegativeIon && /loses 1 electron/i.test(promptText)) {
      const negIdx = labels.findIndex((t) => t.trim() === '−1' || t.trim() === '-1');
      pickIdx = negIdx >= 0 ? negIdx : 0;
    } else if (/loses 1 electron/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === '+1');
    } else if (/loses 2/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === '+2');
    } else if (/gains 1 electron/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === '−1' || t.trim() === '-1');
    } else if (/potassium|kalium/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'K');
    } else if (/sodium/i.test(promptText) && /symbol/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'Na');
    } else if (/magnesium/i.test(promptText) && /symbol/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'Mg');
    } else if (/phosphorus/i.test(promptText) && /symbol/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'P');
    } else if (/silicon/i.test(promptText) && /symbol/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'Si');
    } else if (/sulfur/i.test(promptText) && /symbol/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => t.trim() === 'S');
    } else if (/O₂ molecules and H₂O|CO₂ molecules and N₂/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /mixture/i.test(t));
    } else if (/CH₄ molecules/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /pure molecular compound/i.test(t));
    } else if (/helium/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /monatomic element/i.test(t));
    } else if (/Earth’s crust rich/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /gravity could not retain/i.test(t));
    } else if (/heavier than iron/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /Core fusion stops/i.test(t));
    } else if (/alpha \(α\) decay/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /Thorium-234|Radon-222|Lead-206|Radium-228/.test(t));
    } else if (/beta-minus/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /Nitrogen-14|Sulfur-32|Xenon-131|Nickel-60/.test(t));
    } else if (/inhaled alpha/i.test(promptText)) {
      pickIdx = labels.findIndex((t) => /living cells and deposit/i.test(t));
    } else if (/shell-filling|electron arrangement|2, 8, 8, 2 pattern/i.test(promptText)) {
      const shellMap = [
        [/Z = 5\b/, '2, 3'],
        [/Z = 7\b/, '2, 5'],
        [/Z = 11\b/, '2, 8, 1'],
        [/Z = 12\b/, '2, 8, 2'],
        [/Z = 15\b/, '2, 8, 5'],
        [/Z = 17\b/, '2, 8, 7'],
        [/Z = 19\b/, '2, 8, 8, 1'],
        [/Z = 20\b/, '2, 8, 8, 2'],
      ];
      const match = shellMap.find(([rx]) => rx.test(promptText));
      const expected = match ? match[1] : '2, 8, 8, 2';
      pickIdx = labels.findIndex((t) => t.trim() === expected);
    }

    if (pickIdx < 0) pickIdx = 0;
    await radioInputs.nth(pickIdx).check();
  } else if ((await textInput.count()) > 0) {
    if (/loses 1 electron/i.test(promptText)) {
      await textInput.fill(wrongOnNegativeIon || forceWrong ? '-1' : '+1');
    } else if (/loses 2/i.test(promptText)) {
      await textInput.fill(forceWrong ? '-2' : '+2');
    } else if (/gains 1 electron/i.test(promptText)) {
      await textInput.fill(forceWrong ? '+1' : '-1');
    } else if (/Z = 5\b/.test(promptText)) {
      await textInput.fill('2, 3');
    } else if (/Z = 7\b/.test(promptText)) {
      await textInput.fill('2, 5');
    } else if (/Z = 11\b/.test(promptText)) {
      await textInput.fill('2, 8, 1');
    } else if (/Z = 12\b/.test(promptText)) {
      await textInput.fill('2, 8, 2');
    } else if (/Z = 15\b/.test(promptText)) {
      await textInput.fill('2, 8, 5');
    } else if (/Z = 17\b/.test(promptText)) {
      await textInput.fill('2, 8, 7');
    } else if (/Z = 19\b/.test(promptText)) {
      await textInput.fill('2, 8, 8, 1');
    } else if (/Z = 20\b/.test(promptText)) {
      await textInput.fill('2, 8, 8, 2');
    } else {
      await textInput.fill(
        'Protons carry +1 and electrons carry -1, so losing 2 electrons gives +2 while gaining 1 electron gives -1.'
      );
    }
  }

  await page.locator('#ft-ad-next-btn').click();
  return itemId;
}

test('Phase 4 Timed Adaptive formative test: parametric variants, branching tiers, refresh stability, post-gate synthesis, server cutoff diagnostics, provisional evidence, and class misconception release', async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);
  const harness = createVirtualFirebaseHarness();

  const teacherPage = await browser.newPage({ baseURL });
  const studentAPage = await browser.newPage({ baseURL });
  const studentBPage = await browser.newPage({ baseURL });

  try {
    await setupClassWithTwoStudents(teacherPage, studentAPage, studentBPage, harness);

    // 1. Teacher loads Lessons 1–4 Adaptive sample, verifies micro-skills & parametric preview, tests interactive branching preview
    await teacherPage.locator('#ft-load-adaptive-sample-btn').click();
    await expect(teacherPage.locator('#ft-draft-title')).toHaveValue(
      'Lessons 1–4 Adaptive Check: Elements, Atoms, Ions & Decay'
    );
    await expect(teacherPage.locator('.ft-skill-edit-row')).toHaveCount(9);

    // Preview 3 variants on the parametric ion generator item
    await teacherPage.locator('[data-ft-test-variants]').first().click();
    await expect(teacherPage.locator('.ft-variant-preview-list li')).toHaveCount(3);

    // Open interactive adaptive preview and simulate right -> wrong tier movement
    await teacherPage.locator('[data-ft-action="preview-draft"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]')).toContainText('Adaptive Preview — Test Branching & Variants');
    await expect(teacherPage.locator('[data-ft-preview-turn]')).toContainText('Tier 1');
    await teacherPage.locator('#ft-preview-sim-right').click();
    await expect(teacherPage.locator('[data-ft-preview-turn]')).toContainText('Tier 2');
    await teacherPage.locator('#ft-preview-sim-wrong').click();
    await expect(teacherPage.locator('[data-ft-preview-turn]')).toContainText('Tier 1');

    // 2. Open waiting room -> students see waiting room without bank items
    await teacherPage.locator('[data-ft-action="save-and-open-waiting"]').click();
    await expect(teacherPage.locator('#ft-start-for-class-btn')).toBeVisible();
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Waiting room open');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Timed adaptive');
    await expect(studentAPage.locator('#student-formative-mount')).not.toContainText('Uranium-238');

    // 3. Start for class -> both students transition to live Turn 1 (NO early submit button in adaptive mode)
    await teacherPage.locator('#ft-start-for-class-btn').click();
    await expect(studentAPage.locator('[data-ft-adaptive-live="true"]')).toBeVisible();
    await expect(studentAPage.locator('#ft-student-submit-btn')).toHaveCount(0);
    await expect(studentBPage.locator('[data-ft-adaptive-live="true"]')).toBeVisible();

    // Verify copy/paste is blocked in adaptive answer area
    const turnCardA = studentAPage.locator('.ft-adaptive-turn-card');
    const copyBlocked = await turnCardA.evaluate((el) => {
      const evt = new Event('copy', { cancelable: true, bubbles: true });
      el.dispatchEvent(evt);
      return evt.defaultPrevented;
    });
    expect(copyBlocked).toBe(true);

    // Refresh recovery preserves Turn 1 exact item & parametric variant prompt
    const promptBeforeReload = await turnCardA.locator('.ft-question-prompt').textContent();
    const itemIdBeforeReload = await turnCardA.getAttribute('data-ft-adaptive-item-id');
    const variantBeforeReload = await turnCardA.getAttribute('data-ft-adaptive-variant');

    await studentAPage.reload();
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toBeVisible();
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toHaveAttribute('data-ft-adaptive-item-id', itemIdBeforeReload);
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toHaveAttribute('data-ft-adaptive-variant', variantBeforeReload);
    await expect(studentAPage.locator('.ft-question-prompt')).toHaveText(promptBeforeReload);

    // 4. Student A answers 6 auto-marked turns accurately, stepping up tiers, and unlocks the Tier 3 written synthesis prompt
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toContainText('Tier 1');
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toContainText('Tier 2');

    // Deliberately answer 1 ion-loss-1e / turn wrong if encountered, or complete remaining 5 turns
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);

    // Turn 7 should now be the post-gate written_synthesis prompt!
    await expect(studentAPage.locator('#ft-ad-written-input')).toBeVisible();
    // Submit Turn 7 written synthesis prompt cleanly
    await submitCorrectOrTargetedAnswerOnTurn(studentAPage);
    await expect(studentAPage.locator('.ft-inline-meta')).toContainText('Turn 8');

    // On Turn 8, type/choose something unsubmitted while offline to test cut-off distinction
    const studentAUid = `uid-${shaHex('student-a@pilot.test').slice(0, 12)}`;
    harness.setOfflineForUid(studentAUid, true);
    const turn8Radio = studentAPage.locator('[data-ft-ad-mcq-input]').first();
    const turn8Text = studentAPage.locator('[data-ft-ad-text-input]');
    if ((await turn8Radio.count()) > 0) {
      await turn8Radio.check();
    } else if ((await turn8Text.count()) > 0) {
      await turn8Text.fill('Unsubmitted offline turn 8 answer');
    }

    // Student B only completes 2 wrong answers (so evidence < 6 => Provisional + Misconception detected!)
    await submitCorrectOrTargetedAnswerOnTurn(studentBPage, { forceWrong: true });
    await submitCorrectOrTargetedAnswerOnTurn(studentBPage, { forceWrong: true });

    // Teacher live roster displays adaptive tier & checks progress
    await expect(teacherPage.locator('[data-ft-roster-student]').filter({ hasText: 'Alex K.' })).toContainText('checks');

    // 5. Advance virtual server clock past 10-minute deadline -> locks both students naturally!
    harness.setOfflineForUid(studentAUid, false);
    harness.advanceTime(10 * 60_000 + 5_000);

    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Session ended — Locked');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Not saved to server before cut-off');
    await expect(studentAPage.locator('[data-ft-adaptive-outcome]')).toContainText('Rubric Mastery Tier');
    await expect(studentAPage.locator('[data-ft-adaptive-outcome]')).toContainText('Micro-skill evidence breakdown');
    await expect(studentAPage.locator('#student-formative-mount')).toContainText('Saved · awaiting teacher review');

    // Student B completed only 2 wrong checks -> Provisional label + flagged misconception feedback
    await expect(studentBPage.locator('#student-formative-mount')).toContainText('Session ended — Locked');
    await expect(studentBPage.locator('[data-ft-adaptive-outcome]')).toContainText('Provisional');
    await expect(studentBPage.locator('[data-ft-misconception-feedback]')).not.toContainText('No recurring misconception patterns');

    // 6. Teacher reviews class adaptive diagnostics, marks Alex's written synthesis response, and releases results
    await teacherPage.getByRole('button', { name: /Review diagnostics/ }).click();
    await expect(teacherPage.locator('[data-ft-class-adaptive-summary]')).toContainText('Class rubric distribution');
    await expect(teacherPage.locator('[data-ft-class-adaptive-summary]')).toContainText('Top misconceptions across class');

    // Select Alex K. and score the written synthesis prompt (2 marks)
    await teacherPage.locator('[data-ft-mark-student]').filter({ hasText: 'Alex K.' }).click();
    await teacherPage.locator('[data-ft-mark-input]').first().fill('2');
    await teacherPage.locator('#ft-overall-feedback').fill('Strong progression into Tier 3 checks.');
    await teacherPage.locator('#ft-marking-form button[type="submit"]').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]').getByRole('status')).toContainText('Saved marks privately');

    await teacherPage.locator('#ft-release-results-btn').click();
    await teacherPage.locator('#ft-confirm-release-btn').click();
    await expect(teacherPage.locator('[data-teacher-formative-section]').getByRole('status')).toContainText('Results released to students');

    await expect(studentAPage.locator('[data-ft-released-result]')).toBeVisible();
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('Strong progression into Tier 3 checks.');
    await expect(studentAPage.locator('[data-ft-released-result]')).toContainText('2 / 2 marks');
  } finally {
    await Promise.all([
      teacherPage.close(),
      studentAPage.close(),
      studentBPage.close(),
    ]);
  }
});
