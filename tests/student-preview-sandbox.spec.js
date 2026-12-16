import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase } from './helpers/virtual-firebase.mjs';

test('Teacher Student Preview Sandbox E2E: local-only progress, time travel, Approved vs Drafts toggle, Science Arcade, Reset, and student isolation', async ({ browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  test.setTimeout(60_000);

  const initialNowMs = Date.UTC(2026, 4, 10, 9, 0, 0);
  const harness = createVirtualFirebaseHarness({ initialNowMs });
  // Seed deterministic L5 SC-3 pool (1 approved + 1 draft) in virtual Firestore independent of canonical bank approvals
  harness.applyOps(
    { uid: 'admin-uid', email: 'jackhughes.h@gmail.com', emailVerified: true },
    [
      ['qb_l5_sc3_balance_fission_draft', 'draft'],
      ['sp_l5_sc3_fusion_az_param', 'archived'],
      ['sp_l5_sc3_fission_daughter_param', 'archived'],
    ].flatMap(([itemId, status]) => [
      {
        type: 'set',
        path: `units/elements-and-compounds/questionReviews/${itemId}`,
        data: {
          unitId: 'elements-and-compounds',
          itemId,
          status,
          overrides: {},
          approvedSlideHashes: {},
        },
      },
      {
        type: 'set',
        path: `units/elements-and-compounds/approvedBank/${itemId}`,
        data: {
          unitId: 'elements-and-compounds',
          itemId,
          status,
          spacedPractice: false,
          itemPayload: null,
        },
      },
    ])
  );

  const teacherCtx = await browser.newContext({ baseURL });
  const studentCtx = await browser.newContext({ baseURL });
  const teacherPage = await teacherCtx.newPage();
  const studentPage = await studentCtx.newPage();

  try {
    for (const p of [teacherPage, studentPage]) {
      p.setDefaultTimeout(10_000);
      await mountVirtualFirebase(p, harness);
    }

    // 1. Teacher signs in (with zero classes and zero student enrollments)
    await teacherPage.goto('/my-classes.html');
    await teacherPage.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
    await teacherPage.locator('#pilot-auth-password').fill('pilot-pass');
    await teacherPage.locator('#pilot-email-submit').click();
    await expect(teacherPage.locator('#create-class-form')).toBeVisible();

    // Create a class & invite a student (to verify student isolation later + class scope selector)
    await teacherPage.locator('#new-class-name').fill('10S Sandbox Pilot');
    await teacherPage.locator('#create-class-form button[type="submit"]').click();
    await expect(teacherPage.locator('#active-class-heading')).toHaveText('10S Sandbox Pilot');

    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await teacherPage.locator('#invite-student-email').fill('student-sandbox@pilot.test');
    await teacherPage.locator('#invite-student-alias').fill('Sam T.');
    await teacherPage.locator('#invite-student-form button[type="submit"]').click();

    // 2. Jump from Question Bank & Review Studio via "Preview as Student" shortcut
    await teacherPage.locator('[data-teacher-tab="bank"]').click();
    await expect(teacherPage.locator('#qb-preview-student-btn')).toBeVisible();
    await teacherPage.locator('#qb-preview-student-btn').click();

    // Verify top bar is a pure role switcher (Teacher View, Student View, Admin View)
    await expect(teacherPage.locator('.top-bar [data-pilot-tab="teacher"]')).toHaveText('Teacher View');
    await expect(teacherPage.locator('.top-bar [data-pilot-tab="student"]')).toHaveText('Student View');
    await expect(teacherPage.locator('.top-bar [data-pilot-tab="admin"]')).toHaveText('Admin View');
    await expect(teacherPage.locator('.top-bar .top-nav a.top-nav-btn')).toHaveCount(0);

    const sandbox = teacherPage.locator('[data-student-preview-sandbox]');
    await expect(sandbox).toBeVisible();
    await expect(sandbox.locator('#sandboxLeftRail[data-portal-sidebar]')).toBeVisible();
    await expect(sandbox.locator('#sandboxLeftRail .tcd-rail-group-label')).toHaveText(['Practice', 'Curriculum']);
    await expect(sandbox.locator('#sandboxLeftRail .sn-rail-footer-links')).toHaveCount(0);
    await expect(sandbox.locator('#sandboxLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]')).toBeVisible();
    await expect(sandbox.locator('#sandboxLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]')).toContainText('8 lessons');
    await expect(sandbox.locator('#sandboxLeftRail .sn-rail-curriculum a[href="./course.html"]')).toBeVisible();
    await expect(sandbox.locator('[data-sandbox-streak-host]')).toContainText('21-Day Activity');
    await expect(sandbox.locator('[data-sandbox-day-readout]')).toContainText('Day +0');
    await expect(sandbox.locator('[data-sandbox-pool-readout]')).toContainText('approved items');

    // Left-rail Scope Switcher card + toolbar dropdown include All Unit Sub-Skills + teacher's class
    await expect(sandbox.locator('[data-sandbox-scope]')).toContainText('All Unit Sub-Skills (L1–L8)');
    await expect(sandbox.locator('[data-sandbox-scope]')).toContainText('Class: 10S Sandbox Pilot');
    await sandbox.locator('[data-sandbox-scope-toggle]').click();
    await expect(sandbox.locator('[data-sandbox-scope-drawer]')).toBeVisible();
    await expect(sandbox.locator('[data-sandbox-scope-opt="all"]')).toBeVisible();
    await expect(sandbox.locator('[data-sandbox-scope-opt]').filter({ hasText: '10S Sandbox Pilot' })).toBeVisible();
    await sandbox.locator('[data-sandbox-scope-toggle]').click();

    // Switch to Mastery & Review tab in Sandbox left rail to verify SC Sub-Skill Progress Checklist
    await sandbox.locator('[data-sandbox-section="mastery"]').click();
    await expect(sandbox.locator('[data-sp-sc-checklist]')).toBeVisible();

    // 3. Open Lesson 5 details & launch "Practise this SC" for Lesson 5 SC 3 (Approved-only mode)
    const l5Details = sandbox.locator('[data-sp-lesson-group="lesson-5"]');
    if ((await l5Details.getAttribute('open')) === null) {
      await l5Details.locator('summary').click();
    }
    const l5Sc3Btn = sandbox.locator('[data-sp-practice-sc="lesson-5::sc-3"]');
    await expect(l5Sc3Btn).toBeVisible();
    await l5Sc3Btn.click();

    // Should be on an approved L5 SC3 item (never the draft item in Approved-only mode)
    const activeSession = sandbox.locator('[data-sp-active-mode="plain"]');
    await expect(activeSession).toBeVisible();
    await expect(activeSession).not.toHaveAttribute('data-sp-item-id', 'qb_l5_sc3_balance_fission_draft');
    await expect(activeSession.locator('[data-sp-draft-indicator]')).toHaveCount(0);

    // Helper to answer the currently rendered item correctly (handles multi_blank, structured, and mcq)
    const answerCurrentCorrectly = async () => {
      const itemId = await sandbox.locator('[data-sp-active-mode]').getAttribute('data-sp-item-id');
      if (itemId === 'sp_l5_fission_vs_fusion') {
        await expect(sandbox.locator('[data-stimulus-kind="nuclide_equation"]')).toBeVisible();
        await sandbox.locator('#sp-structured-input').fill('fusion');
      } else if (itemId === 'qb_l5_sc3_balance_fission_draft') {
        const prompt = (await sandbox.locator('.ft-question-prompt').textContent()) || '';
        await sandbox.locator('#sp-structured-input').fill(/Ba-141|Te-137/.test(prompt) ? '3' : '2');
      } else if (await sandbox.locator('[data-sp-mcq]').count() > 0) {
        await sandbox.locator('[data-sp-mcq="0"]').check();
      } else if (await sandbox.locator('#sp-structured-input').count() > 0) {
        await sandbox.locator('#sp-structured-input').fill('fusion');
      }
      await sandbox.locator('#sp-check-btn').click();
      await expect(sandbox.locator('[data-sp-feedback]')).toBeVisible();
    };

    await answerCurrentCorrectly();
    await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Correct!');
    await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Due again in 1 day');

    // End session cleanly and return to overview
    await sandbox.locator('#sp-exit-session-btn').click();
    await expect(sandbox.locator('[data-sp-session-summary="plain"]')).toContainText('local sandbox');
    await sandbox.locator('#sp-back-overview-btn').click();

    // Verify ZERO Firestore writes occurred to any practiceProgress collection!
    const firestoreProgressDocs = [...harness.getState().subDocs.keys()].filter((p) => p.includes('practiceProgress'));
    expect(firestoreProgressDocs).toEqual([]);

    // Verify KPI & SC checklist updated locally
    await expect(sandbox.locator('[data-sp-science-accuracy]')).toContainText('100%');
    await expect(sandbox.locator('[data-sp-subskill="l5-fission-fusion"]')).toHaveAttribute('data-sp-stage', 'building');
    await sandbox.locator('[data-sandbox-section="practice"]').click();
    await expect(sandbox.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('0');

    // 4. Simulate +1 day passing -> card becomes Due for review immediately!
    await sandbox.locator('[data-sandbox-advance-days="1"]').click();
    await expect(sandbox.locator('[data-sandbox-day-readout]')).toContainText('Day +1');
    await expect(sandbox.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('1');
    await sandbox.locator('[data-sandbox-section="mastery"]').click();
    await expect(sandbox.locator('[data-sp-subskill="l5-fission-fusion"]')).toHaveAttribute('data-sp-stage', 'due');

    // Answer the due card correctly again on Day +1 -> extends interval to 3 days (Mastered!)
    const l5DetailsDay1 = sandbox.locator('[data-sp-lesson-group="lesson-5"]');
    if ((await l5DetailsDay1.getAttribute('open')) === null) {
      await l5DetailsDay1.locator('summary').click();
    }
    await sandbox.locator('[data-sp-practice-sc="lesson-5::sc-3"]').click();
    await expect(sandbox.locator('[data-sp-queue-reason="due"]')).toBeVisible();
    await answerCurrentCorrectly();
    await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Due again in 3 days');
    await sandbox.locator('#sp-exit-session-btn').click();
    await sandbox.locator('#sp-back-overview-btn').click();

    await expect(sandbox.locator('[data-sp-subskill="l5-fission-fusion"]')).toHaveAttribute('data-sp-stage', 'mastered');
    await sandbox.locator('[data-sandbox-section="practice"]').click();
    await expect(sandbox.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('0');

    // Advance +3 days -> Day +4, card becomes due again!
    await sandbox.locator('[data-sandbox-advance-days="3"]').click();
    await expect(sandbox.locator('[data-sandbox-day-readout]')).toContainText('Day +4');
    await expect(sandbox.locator('[data-sp-due-count] .sp-kpi-val')).toHaveText('1');

    // 5. Toggle "Include Drafts" -> draft item appears with inline Draft marker
    await sandbox.locator('[data-sandbox-pool="drafts"]').click();
    await expect(sandbox.locator('[data-sandbox-pool-readout]')).toContainText('draft');
    await expect(sandbox.locator('[data-sandbox-pool="drafts"]')).toHaveAttribute('aria-pressed', 'true');

    // Reset progress first so all L5 SC3 cards are fresh, then step through L5 SC3 to confirm draft item is in queue
    await sandbox.locator('[data-sandbox-reset-all]').click();
    await expect(sandbox.locator('[data-sandbox-day-readout]')).toContainText('Day +0');
    await expect(sandbox.locator('[data-sp-science-accuracy]')).toContainText('—');
    await sandbox.locator('[data-sandbox-section="mastery"]').click();
    await expect(sandbox.locator('[data-sp-subskill="l5-fission-fusion"]')).toHaveAttribute('data-sp-stage', 'not_started');

    const l5DetailsDraft = sandbox.locator('[data-sp-lesson-group="lesson-5"]');
    if ((await l5DetailsDraft.getAttribute('open')) === null) {
      await l5DetailsDraft.locator('summary').click();
    }
    await sandbox.locator('[data-sp-practice-sc="lesson-5::sc-3"]').click();

    // Find the draft item within this SC session (2 items in L5 SC3 when drafts are enabled)
    let sawDraftItem = false;
    for (let step = 0; step < 3; step += 1) {
      const id = await sandbox.locator('[data-sp-active-mode]').getAttribute('data-sp-item-id');
      if (id === 'qb_l5_sc3_balance_fission_draft') {
        sawDraftItem = true;
        await expect(sandbox.locator('[data-sp-draft-indicator]')).toContainText('Draft');
        await answerCurrentCorrectly();
        await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Correct!');
        break;
      }
      await answerCurrentCorrectly();
      const nextBtn = sandbox.locator('#sp-next-btn');
      if (await nextBtn.isVisible()) {
        await nextBtn.click();
      } else {
        break;
      }
    }
    expect(sawDraftItem).toBe(true);
    await sandbox.locator('#sp-exit-session-btn').click();
    await sandbox.locator('#sp-back-overview-btn').click();

    // 6. Test Science Arcade (Quick Drill) in Sandbox + Focus Mode + Periodic Table modal Escape stacking + zero Firestore writes
    await sandbox.locator('[data-sandbox-section="arcade"]').click();
    await sandbox.locator('#sp-start-game-btn').click();
    await expect(sandbox.locator('[data-sp-active-mode="game"]')).toBeVisible();
    await expect(teacherPage.locator('body')).toHaveClass(/is-arcade-focus-open/);
    await expect(sandbox.locator('[data-arcade-stage]')).toBeVisible();
    await sandbox.locator('[data-sp-active-mode="game"] [data-sp-open-pt]').click();
    await expect(teacherPage.locator('#periodic-table-modal')).toHaveClass(/is-open/);
    await teacherPage.keyboard.press('Escape');
    await expect(teacherPage.locator('#periodic-table-modal')).not.toHaveClass(/is-open/);
    await expect(sandbox.locator('[data-sp-active-mode="game"]')).toBeVisible();
    await sandbox.locator('[data-sp-terminal-end-run]').click();
    await expect(teacherPage.locator('body')).not.toHaveClass(/is-arcade-focus-open/);
    await sandbox.locator('#sp-back-overview-btn').click();

    // 6b. Verify inline table inputs & accurate multi_blank grading in Sandbox (pure table + mixed table/below)
    await sandbox.locator('[data-sandbox-pool="approved"]').click();
    await sandbox.locator('[data-sandbox-section="mastery"]').click();
    const l6Details = sandbox.locator('[data-sp-lesson-group="lesson-6"]');
    if ((await l6Details.getAttribute('open')) === null) {
      await l6Details.locator('summary').click();
    }
    await sandbox.locator('[data-sp-practice-sc="lesson-6::sc-1"]').click();
    let sawPureTableCloze = false;
    for (let step = 0; step < 3; step += 1) {
      const id = await sandbox.locator('[data-sp-active-mode]').getAttribute('data-sp-item-id');
      if (id === 'sp_l6_sc1_conservation_clozes') {
        sawPureTableCloze = true;
        // Both blanks render directly inside the data table with zero extra boxes below
        const tableParentInput = sandbox.locator('.qb-stim-table [data-sp-blank-key="parent"]');
        const tableDaughterInput = sandbox.locator('.qb-stim-table [data-sp-blank-key="daughter"]');
        await expect(tableParentInput).toBeVisible();
        await expect(tableDaughterInput).toBeVisible();
        await expect(sandbox.locator('[data-sp-multi-blank]')).toHaveCount(0);
        await tableParentInput.fill('100');
        await tableParentInput.press('Enter');
        await expect(tableDaughterInput).toBeFocused();
        await tableDaughterInput.fill('300');
        await tableDaughterInput.press('Enter');
        await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Correct!');
        await expect(sandbox.locator('.qb-stim-table .qb-table-cell-result.is-ok')).toHaveCount(2);
        break;
      }
      if ((await sandbox.locator('[data-sp-mcq]').count()) > 0) {
        await sandbox.locator('[data-sp-mcq="0"]').check();
      } else if ((await sandbox.locator('#sp-structured-input').count()) > 0) {
        await sandbox.locator('#sp-structured-input').fill('1');
      } else {
        const blanks = sandbox.locator('[data-sp-blank-key]');
        const blankCount = await blanks.count();
        for (let b = 0; b < blankCount; b += 1) await blanks.nth(b).fill('1');
      }
      await sandbox.locator('#sp-check-btn').click();
      await sandbox.locator('#sp-next-btn').click();
    }
    expect(sawPureTableCloze).toBe(true);
    await sandbox.locator('#sp-exit-session-btn').click();
    await sandbox.locator('#sp-back-overview-btn').click();

    // Mixed table + extra follow-up blank: Lesson 4 SC 1 (neutrons inside table, ratio below table)
    const l4Details = sandbox.locator('[data-sp-lesson-group="lesson-4"]');
    if ((await l4Details.getAttribute('open')) === null) {
      await l4Details.locator('summary').click();
    }
    await expect(l4Details).toContainText('Level 0 of 3');
    await expect(l4Details.locator('.sp-subskill-level').first()).toContainText('L1');
    await sandbox.locator('[data-sp-practice-sc="lesson-4::sc-1"]').click();
    let sawMixedTableCloze = false;
    for (let step = 0; step < 3; step += 1) {
      const id = await sandbox.locator('[data-sp-active-mode]').getAttribute('data-sp-item-id');
      if (id === 'sp_l4_sc1_stability_clozes') {
        sawMixedTableCloze = true;
        const tableNeutronsInput = sandbox.locator('.qb-stim-table [data-sp-blank-key="neutrons"]');
        const belowRatioInput = sandbox.locator('[data-sp-multi-blank] [data-sp-blank-key="ratio"]');
        await expect(tableNeutronsInput).toBeVisible();
        await expect(belowRatioInput).toBeVisible();
        await expect(sandbox.locator('.qb-stim-table [data-sp-blank-key]')).toHaveCount(1);
        await expect(sandbox.locator('[data-sp-multi-blank] [data-sp-blank-key]')).toHaveCount(1);
        await tableNeutronsInput.fill('8');
        await belowRatioInput.fill('greater than 1');
        await sandbox.locator('#sp-check-btn').click();
        await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Correct!');
        break;
      }
      if ((await sandbox.locator('[data-sp-mcq]').count()) > 0) {
        await sandbox.locator('[data-sp-mcq="0"]').check();
      } else if ((await sandbox.locator('#sp-structured-input').count()) > 0) {
        await sandbox.locator('#sp-structured-input').fill('1');
      } else {
        const blanks = sandbox.locator('[data-sp-blank-key]');
        const blankCount = await blanks.count();
        for (let b = 0; b < blankCount; b += 1) await blanks.nth(b).fill('1');
      }
      await sandbox.locator('#sp-check-btn').click();
      await sandbox.locator('#sp-next-btn').click();
    }
    expect(sawMixedTableCloze).toBe(true);
    await sandbox.locator('#sp-exit-session-btn').click();
    await sandbox.locator('#sp-back-overview-btn').click();

    // 6b-bis. Phase 3 Sandbox: Element Synthesis Grid, Desk Habit Bar & Lab Locker stay 100% local
    await expect(sandbox.locator('[data-sp-element-grid]')).toBeVisible();
    const l2Tile = sandbox.locator('[data-sp-tile-sc="lesson-2::sc-1"]');
    await l2Tile.click();
    await expect(sandbox.locator('[data-sp-lesson-group="lesson-2"]')).toHaveAttribute('open', '');
    await expect(sandbox.locator('[data-sp-sc-card="lesson-2::sc-1"]')).toHaveClass(/is-highlighted/);

    await sandbox.locator('[data-sandbox-section="overview"]').click();
    await expect(sandbox.locator('[data-desk-habit-bar]')).toBeVisible();
    const sandboxReactor = sandbox.locator('[data-class-reactor][data-class-reactor-preview="sandbox"]');
    await expect(sandboxReactor).toBeVisible();
    await expect(sandboxReactor).toContainText(/Sandbox Preview/i);
    await expect(sandbox.locator('[data-desk-synthesis-shortcut]')).toBeVisible();
    await sandbox.locator('[data-focus-open-locker]').click();
    const sandboxLocker = teacherPage.locator('dialog.sp-locker-dialog');
    await expect(sandboxLocker).toHaveJSProperty('open', true);
    await sandboxLocker.locator('[data-sp-equip-avatar="flask"]').click();
    await expect(sandboxLocker.locator('[data-sp-equip-avatar="flask"]')).toHaveAttribute('aria-pressed', 'true');
    await sandboxLocker.getByRole('button', { name: 'Close' }).click();
    await expect(sandboxLocker).toHaveJSProperty('open', false);
    expect([...harness.getState().subDocs.keys()].filter((p) => p.includes('practiceProgress'))).toEqual([]);
    expect(
      [...harness.getState().subDocs.keys()].filter(
        (p) => p.includes('__teacher_sandbox__') && (p.includes('practiceGoalContrib') || p.includes('practiceConfig'))
      )
    ).toEqual([]);
    await sandbox.locator('[data-sandbox-section="overview"]').click();
    await sandbox.locator('[data-focus-open-synthesis]').click();
    await expect(sandbox.locator('[data-sp-element-grid]')).toBeVisible();

    // 6c. Answer pure table item partially wrong, inspect in Summary & Hub Review Log, and practise in Revision mode
    await sandbox.locator('[data-sandbox-reset-all]').click();
    const l6RevDetails = sandbox.locator('[data-sp-lesson-group="lesson-6"]');
    if ((await l6RevDetails.getAttribute('open')) === null) {
      await l6RevDetails.locator('summary').click();
    }
    await sandbox.locator('[data-sp-practice-sc="lesson-6::sc-1"]').click();
    let hitTableForMistake = false;
    for (let step = 0; step < 3; step += 1) {
      const id = await sandbox.locator('[data-sp-active-mode]').getAttribute('data-sp-item-id');
      if (id === 'sp_l6_sc1_conservation_clozes') {
        hitTableForMistake = true;
        await sandbox.locator('.qb-stim-table [data-sp-blank-key="parent"]').fill('100');
        await sandbox.locator('.qb-stim-table [data-sp-blank-key="daughter"]').fill('250');
        await sandbox.locator('#sp-check-btn').click();
        await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Not quite yet');
        break;
      }
      if ((await sandbox.locator('[data-sp-mcq]').count()) > 0) {
        await sandbox.locator('[data-sp-mcq="0"]').check();
      } else if ((await sandbox.locator('#sp-structured-input').count()) > 0) {
        await sandbox.locator('#sp-structured-input').fill('1');
      } else {
        const blanks = sandbox.locator('[data-sp-blank-key]');
        const blankCount = await blanks.count();
        for (let b = 0; b < blankCount; b += 1) await blanks.nth(b).fill('1');
      }
      await sandbox.locator('#sp-check-btn').click();
      await sandbox.locator('#sp-next-btn').click();
    }
    expect(hitTableForMistake).toBe(true);

    // Summary renders inline table cells (1 correct, 1 wrong) with disabled inputs
    await sandbox.locator('#sp-exit-session-btn').click();
    const summaryTableCard = sandbox.locator('[data-sp-summary-item="sp_l6_sc1_conservation_clozes"]');
    await expect(summaryTableCard).toHaveAttribute('data-sp-summary-correct', 'false');
    await expect(summaryTableCard.locator('.qb-stim-table .qb-table-blank-wrap.is-blank-correct input')).toHaveValue('100');
    await expect(summaryTableCard.locator('.qb-stim-table .qb-table-blank-wrap.is-blank-wrong input')).toHaveValue('250');
    await expect(summaryTableCard.locator('.qb-stim-table .qb-table-blank-wrap.is-blank-wrong input')).toBeDisabled();
    await sandbox.locator('#sp-back-overview-btn').click();

    // Hub Reviewed Questions & Mistakes section shows the table item under Needs revision
    await sandbox.locator('[data-sp-mastery-tab="history"]').click();
    const sandboxRevSection = sandbox.locator('[data-sp-reviewed-section]');
    await expect(sandboxRevSection).toContainText('Needs revision (1)');
    const tableRevRow = sandboxRevSection.locator('[data-sp-reviewed-item="sp_l6_sc1_conservation_clozes"]');
    await tableRevRow.locator('summary').click();
    await expect(tableRevRow.locator('.qb-stim-table .qb-table-blank-wrap.is-blank-correct input')).toHaveValue('100');
    await expect(tableRevRow.locator('.qb-stim-table .qb-table-blank-wrap.is-blank-wrong input')).toHaveValue('250');

    // Single-question practice-only revision from the row does not mutate due dates or status
    await tableRevRow.locator('[data-sp-revise-item="sp_l6_sc1_conservation_clozes"]').click();
    await expect(sandbox.locator('[data-sp-active-mode="revision"]')).toBeVisible();
    await sandbox.locator('.qb-stim-table [data-sp-blank-key="parent"]').fill('100');
    await sandbox.locator('.qb-stim-table [data-sp-blank-key="daughter"]').fill('300');
    await sandbox.locator('#sp-check-btn').click();
    await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Correct!');
    await expect(sandbox.locator('[data-sp-feedback]')).toContainText('Practice only · Due date unchanged');
    await sandbox.locator('#sp-next-btn').click();
    await sandbox.locator('#sp-back-overview-btn').click();
    await expect(sandbox.locator('[data-sp-reviewed-section]')).toContainText('Needs revision (1)');

    expect([...harness.getState().subDocs.keys()].filter((p) => p.includes('practiceProgress'))).toEqual([]);

    // 6d. Verify 390px mobile drawer on Sandbox and Teacher Command Desk (zero horizontal overflow)
    await teacherPage.setViewportSize({ width: 390, height: 844 });
    const sandboxMenuBtn = teacherPage.locator('[data-portal-drawer-open]');
    await expect(sandboxMenuBtn).toBeVisible();
    await sandboxMenuBtn.click();
    await expect(sandbox.locator('#sandboxLeftRail')).toHaveClass(/is-open/);
    await sandbox.locator('[data-sandbox-section="practice"]').click();
    await expect(sandbox.locator('#sandboxLeftRail')).not.toHaveClass(/is-open/);
    const sandboxMobileOverflow = await teacherPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(sandboxMobileOverflow).toBe(false);

    await sandboxMenuBtn.click();
    await sandbox.locator('[data-sandbox-back-teacher]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).toBeVisible();
    await teacherPage.locator('[data-portal-drawer-open]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).toHaveClass(/is-open/);
    await teacherPage.locator('[data-teacher-tab="roster"]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).not.toHaveClass(/is-open/);
    const teacherMobileOverflow = await teacherPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(teacherMobileOverflow).toBe(false);

    // Verify 390px Admin View left-rail drawer opens, switches tabs, closes drawer, and has zero horizontal overflow
    await teacherPage.locator('[data-portal-drawer-open]').click();
    await teacherPage.locator('#teacherLeftRail [data-mobile-pilot-tab="admin"]').click();
    await expect(teacherPage.locator('#adminLeftRail[data-portal-sidebar]')).toBeVisible();
    await teacherPage.locator('[data-portal-drawer-open]').click();
    await expect(teacherPage.locator('#adminLeftRail')).toHaveClass(/is-open/);
    await teacherPage.locator('#adminLeftRail [data-admin-tab="private-lessons"]').click();
    await expect(teacherPage.locator('#adminLeftRail')).not.toHaveClass(/is-open/);
    await expect(teacherPage.locator('[data-admin-panel="private-lessons"]')).toBeVisible();
    const adminMobileOverflow = await teacherPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(adminMobileOverflow).toBe(false);

    await teacherPage.setViewportSize({ width: 1280, height: 800 });

    // 7. Navigate from Admin/Teacher/Student sidebar Curriculum group to Unit Hub & Course Catalogue with perspective-matched left rail + compact progress strip + ?view=&tab= routing
    await teacherPage.locator('#adminLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]').click();
    await expect(teacherPage).toHaveURL(/\/elements-and-compounds\/$/);
    await expect(teacherPage.locator('#topBar[data-signed-in-bar="true"]')).toBeVisible();
    await expect(teacherPage.locator('#topBar .top-nav a[href$="my-classes.html?view=admin"]')).toHaveClass(/is-active/);
    await expect(teacherPage.locator('#topBar .top-bar-right [data-open-periodic-table]')).toBeVisible();
    await expect(teacherPage.locator('.hub-back-link')).toBeVisible();
    await expect(teacherPage.locator('.utility-rail')).toHaveCount(0);
    await expect(teacherPage.locator('.hub-progress-strip.hub-progress-panel')).toBeVisible();
    await expect(teacherPage.locator('#curriculumLeftRail[data-portal-sidebar]')).toBeVisible();
    await expect(teacherPage.locator('#curriculumLeftRail')).toHaveAttribute('data-perspective', 'admin');
    await expect(teacherPage.locator('#curriculumLeftRail .sn-rail-curriculum a[aria-current="page"]')).toContainText('Unit Hub');

    // Mobile left-rail drawer on signed-in Unit Hub has zero overflow
    await teacherPage.setViewportSize({ width: 390, height: 844 });
    await teacherPage.locator('[data-portal-drawer-open]').click();
    await expect(teacherPage.locator('#curriculumLeftRail[data-portal-sidebar]')).toHaveClass(/is-open/);
    await teacherPage.locator('[data-portal-drawer-close]').click();
    await expect(teacherPage.locator('#curriculumLeftRail[data-portal-sidebar]')).not.toHaveClass(/is-open/);
    expect(await teacherPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await teacherPage.setViewportSize({ width: 1280, height: 800 });

    // Clicking Private Lessons in Admin sidebar on Unit Hub routes directly to Admin View -> Private Lessons tab
    await teacherPage.locator('#curriculumLeftRail a', { hasText: 'Private Lessons' }).click();
    await expect(teacherPage).toHaveURL(/\/my-classes\.html\?view=admin&tab=private-lessons$/);
    await expect(teacherPage.locator('#adminLeftRail')).toBeVisible();
    await expect(teacherPage.locator('[data-admin-panel="private-lessons"]')).toBeVisible();

    // Switching to Student View -> Course Catalogue displays the 4-item Student Preview Sandbox left rail (Today's Desk + Spaced Practice + Arcade + Mastery, excluding Class Lessons/Formative Tests) and deep-links to Science Arcade
    await teacherPage.locator('[data-pilot-tab="student"]').click();
    await expect(teacherPage.locator('[data-student-preview-sandbox]')).toBeVisible();
    await teacherPage.locator('#sandboxLeftRail .sn-rail-curriculum a[href="./course.html"]').click();
    await expect(teacherPage).toHaveURL(/\/course\.html$/);
    await expect(teacherPage.locator('#topBar[data-signed-in-bar="true"]')).toBeVisible();
    await expect(teacherPage.locator('#curriculumLeftRail')).toHaveAttribute('data-perspective', 'student');
    await expect(teacherPage.locator('#curriculumLeftRail .tcd-rail-group-label')).toHaveText(['Practice', 'Curriculum']);
    await expect(teacherPage.locator('#curriculumLeftRail .sn-rail-curriculum a[aria-current="page"]')).toContainText('Course Catalogue');
    await expect(teacherPage.locator('#curriculumLeftRail')).toContainText("Today’s Desk");
    await expect(teacherPage.locator('#curriculumLeftRail')).toContainText('Spaced Practice');
    await expect(teacherPage.locator('#curriculumLeftRail')).toContainText('Science Arcade');
    await expect(teacherPage.locator('#curriculumLeftRail')).toContainText('Mastery & Review');
    await expect(teacherPage.locator('#curriculumLeftRail')).not.toContainText('Class Lessons');
    await expect(teacherPage.locator('#curriculumLeftRail')).not.toContainText('Formative Tests');

    // Clicking Science Arcade from Course Catalogue lands directly on Science Arcade in Student Preview Sandbox (not Spaced Practice)
    await teacherPage.locator('#curriculumLeftRail a', { hasText: 'Science Arcade' }).click();
    await expect(teacherPage).toHaveURL(/\/my-classes\.html\?view=student&tab=arcade$/);
    await expect(teacherPage.locator('#sandboxLeftRail [data-sandbox-section="arcade"]')).toHaveClass(/is-active/);
    await expect(teacherPage.locator('[data-student-preview-sandbox]')).toContainText('Arcade');

    // Switching to Teacher View -> Unit Hub displays Teacher perspective left rail with Teach -> Curriculum -> Diagnose -> Manage and routes Question Bank & Review directly
    await teacherPage.locator('[data-pilot-tab="teacher"]').click();
    await expect(teacherPage.locator('#teacherLeftRail')).toBeVisible();
    await teacherPage.locator('#teacherLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]').click();
    await expect(teacherPage).toHaveURL(/\/elements-and-compounds\/$/);
    await expect(teacherPage.locator('#curriculumLeftRail')).toHaveAttribute('data-perspective', 'teacher');
    await expect(teacherPage.locator('#curriculumLeftRail .tcd-rail-group-label')).toHaveText(['Teach', 'Curriculum', 'Diagnose', 'Manage']);
    await expect(teacherPage.locator('#curriculumLeftRail .sn-rail-curriculum a[aria-current="page"]')).toContainText('Unit Hub');
    await teacherPage.locator('#curriculumLeftRail .sn-rail-curriculum a', { hasText: 'Question Bank & Review' }).click();
    await expect(teacherPage).toHaveURL(/\/my-classes\.html\?view=teacher&tab=bank$/);
    await expect(teacherPage.locator('#teacherLeftRail [data-teacher-tab="bank"]')).toHaveClass(/is-active/);
    await expect(teacherPage.locator('[data-teacher-panel="bank"]')).toBeVisible();

    // 8. Student role isolation: student-only account never sees Sandbox, Draft toggle, or Teacher/Admin views, sees Student sidebar on Curriculum pages, and Sign out redirects to sign-in
    await studentPage.goto('/my-classes.html');
    await studentPage.locator('#pilot-auth-email').fill('student-sandbox@pilot.test');
    await studentPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentPage.locator('#pilot-email-submit').click();
    await expect(studentPage.locator('[data-claim-class]')).toBeVisible();
    await studentPage.locator('[data-claim-class]').click();
    await expect(studentPage.locator('.top-bar .top-nav')).toHaveCount(0);
    await expect(studentPage.locator('#studentLeftRail .sn-rail-footer-links')).toHaveCount(0);
    await expect(studentPage.locator('#studentLeftRail .tcd-rail-group-label')).toHaveText(['Classroom', 'Practice', 'Curriculum']);
    await expect(studentPage.locator('#studentLeftRail .sn-rail-curriculum a[href="./course.html"]')).toBeVisible();
    await expect(studentPage.locator('#studentLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]')).toBeVisible();
    await studentPage.locator('[data-student-tab="practice"]').click();
    await expect(studentPage.locator('#student-practice-mount')).toContainText('Spaced Practice');
    await expect(studentPage.locator('[data-student-preview-sandbox]')).toHaveCount(0);
    await expect(studentPage.locator('[data-sandbox-pool="drafts"]')).toHaveCount(0);

    // Signed-in Student visiting Unit Hub gets Student sidebar + Student View unified top bar, deep-links back to Spaced Practice, and Sign out redirects to sign-in screen
    await studentPage.locator('#studentLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]').click();
    await expect(studentPage).toHaveURL(/\/elements-and-compounds\/$/);
    await expect(studentPage.locator('#topBar[data-signed-in-bar="true"]')).toBeVisible();
    await expect(studentPage.locator('#topBar .top-nav a[href$="my-classes.html?view=student"]')).toBeVisible();
    await expect(studentPage.locator('#topBar .top-nav a[href*="view=teacher"]')).toHaveCount(0);
    await expect(studentPage.locator('#topBar .top-nav a[href*="view=admin"]')).toHaveCount(0);
    await expect(studentPage.locator('#curriculumLeftRail')).toHaveAttribute('data-perspective', 'student');
    await expect(studentPage.locator('#curriculumLeftRail .tcd-rail-group-label')).toHaveText(['Classroom', 'Practice', 'Curriculum']);
    await expect(studentPage.locator('#curriculumLeftRail .sn-rail-curriculum a[aria-current="page"]')).toContainText('Unit Hub');
    await studentPage.locator('#curriculumLeftRail a', { hasText: 'Spaced Practice' }).click();
    await expect(studentPage).toHaveURL(/\/my-classes\.html\?view=student&tab=practice$/);
    await expect(studentPage.locator('#studentLeftRail [data-student-tab="practice"]')).toHaveClass(/is-active/);

    await studentPage.locator('#studentLeftRail .sn-rail-curriculum a[href="./elements-and-compounds/"]').click();
    await expect(studentPage).toHaveURL(/\/elements-and-compounds\/$/);
    await studentPage.locator('#topBar #pilot-signout').click();
    await expect(studentPage).toHaveURL(/\/(?:index\.html)?$/);
    await expect(studentPage.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  } finally {
    await teacherCtx.close();
    await studentCtx.close();
  }
});
