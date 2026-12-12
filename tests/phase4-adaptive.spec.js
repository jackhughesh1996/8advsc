import { materializeAdaptiveTurn } from '../worker/adaptive-engine.js';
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

  await teacherPage.locator('[data-teacher-tab="roster"]').click();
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

async function answerTurn(page, harness, email, wrong = false) {
  const card = page.locator('.ft-adaptive-turn-card');
  const turnIndex = Number(await card.getAttribute('data-ft-adaptive-turn'));
  const itemId = await card.getAttribute('data-ft-adaptive-item-id');
  const bank = [...harness.getState().subDocs.entries()].find(([path]) => path.endsWith('/content/adaptiveBank'))[1];
  const turn = materializeAdaptiveTurn({item: bank.items.find(i => i.itemId === itemId), turnIndex,
    studentUid: 'uid-'+shaHex(email).slice(0,12), testId: bank.testId});
  if (turn.renderedKind === 'mcq') {
    const choice = wrong ? turn.evalMeta.optionMisconceptions.findIndex((m,i) => m && i !== turn.evalMeta.correctIndex) : turn.evalMeta.correctIndex;
    expect(choice).toBeGreaterThanOrEqual(0);
    await card.locator('[data-ft-ad-mcq-input]').nth(choice).check();
  } else {
    const text = wrong ? 'incorrect' : String(turn.evalMeta.expectedCharge ?? turn.evalMeta.expectedShells ?? 'Protons and electrons have opposite charges.');
    await card.locator('[data-ft-ad-text-input]').fill(text);
  }
  await page.locator('#ft-ad-next-btn').click();
  await expect(card).toHaveAttribute('data-ft-adaptive-turn',String(turnIndex+1));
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
    await teacherPage.locator('[data-teacher-tab="tests"]').click();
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

    const bank = [...harness.getState().subDocs.entries()].find(([path]) => path.endsWith('/content/adaptiveBank'))[1];
    harness.seedTestHistory(bank.classId,55);
    await expect(studentAPage.locator('[data-ft-select-student-test]')).toHaveCount(26);
    await studentAPage.getByRole('button',{name:'Load older tests'}).click();
    await expect(studentAPage.locator('[data-ft-select-student-test]')).toHaveCount(51);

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
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
    await expect(studentAPage.locator('.ft-adaptive-turn-card')).toContainText('Tier 2');

    // Deliberately answer 1 ion-loss-1e / turn wrong if encountered, or complete remaining 5 turns
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
    await answerTurn(studentAPage,harness,'student-a@pilot.test');

    // Turn 7 should now be the post-gate written_synthesis prompt!
    await expect(studentAPage.locator('#ft-ad-written-input')).toBeVisible();
    // Submit Turn 7 written synthesis prompt cleanly
    await answerTurn(studentAPage,harness,'student-a@pilot.test');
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
    await answerTurn(studentBPage,harness,'student-b@pilot.test',true);
    await answerTurn(studentBPage,harness,'student-b@pilot.test',true);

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

    // 6. Teacher reviews class adaptive diagnostics (including By Question view), marks Alex's written synthesis response, and releases results
    await teacherPage.getByRole('button', { name: /Review diagnostics/ }).click();
    await expect(teacherPage.locator('[data-ft-class-adaptive-summary]')).toContainText('Class rubric distribution');
    await expect(teacherPage.locator('[data-ft-class-adaptive-summary]')).toContainText('Top misconceptions across class');

    await teacherPage.locator('[data-ft-marking-tab="question"]').click();
    await expect(teacherPage.locator('[data-ft-question-analytics]')).toBeVisible();
    await expect(teacherPage.locator('[data-ft-question-row]').first()).toContainText('turns');
    await teacherPage.locator('[data-ft-marking-tab="student"]').click();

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

test('marking includes an accepted written draft at cutoff and recalculates legacy outcomes', async () => {
  const {buildStudentAdaptiveMarkingSheet} = await import('../assets/formative-test-service.js');
  const bank = {microSkills:[{skillId:'charge',label:'Charge'}],items:[
    {itemId:'q1',kind:'static_mcq',skillId:'charge',tier:1,prompt:'Positive?',options:['Proton','Electron'],correctOptionIndex:0,shuffleOptions:false},
    {itemId:'q2',kind:'written_synthesis',skillId:'charge',tier:3,prompt:'Explain.',maxMarks:2}
  ]};
  const attempt = {studentUid:'student',adaptive:{
    turnHistory:[{itemId:'q1',isCorrect:true,studentAnswerDisplay:'Electron'}],
    activeTurn:{itemId:'q2',draftResponse:{text:'My last saved sentence.'}}
  }};
  const sheet = buildStudentAdaptiveMarkingSheet({test:{testId:'test'},adaptiveBank:bank,attempt});
  expect(sheet.items[0].earnedMarks).toBe(0);
  expect(sheet.items[1]).toMatchObject({type:'written',studentAnswerText:'My last saved sentence.',maxMarks:2});
  expect(sheet.items[1].prompt).toContain('Saved at cutoff');
});

test('adaptive worker session and cutoff marking support short_clozes multi_blank table items', async () => {
  const { advanceSession } = await import('../worker/session.js');
  const { buildStudentAdaptiveMarkingSheet } = await import('../assets/formative-test-service.js');
  const clozeItem = {
    itemId: 'sp_l6_sc1_conservation_clozes',
    skillId: 'l6-sc1-random-conservation',
    tier: 1,
    kind: 'short_clozes',
    prompt: 'Complete the missing row in the parent/daughter decay table after 2 half-lives.',
    stimulus: {
      kind: 'data_table',
      headers: ['Half-lives', 'Parent nuclei', 'Daughter nuclei', 'Total nuclei'],
      rows: [['0', '400', '0', '400'], ['1', '200', '200', '400'], ['2', '?', '?', '400']],
    },
    fields: [
      { key: 'parent', label: 'Parent nuclei at n = 2', acceptedAnswers: ['100'], numericAnswer: 100 },
      { key: 'daughter', label: 'Daughter nuclei at n = 2', acceptedAnswers: ['300'], numericAnswer: 300 },
    ],
  };
  const bank = {
    microSkills: [{ skillId: 'l6-sc1-random-conservation', label: 'Decay conservation' }],
    items: [clozeItem],
  };
  const testObj = { testId: 'ad-cloze-1' };

  const started = advanceSession({
    test: testObj,
    bank,
    uid: 'stu-cloze',
    attempt: null,
    command: { action: 'start' },
    remainingMs: 300_000,
  });
  expect(started.activeTurn.renderedKind).toBe('multi_blank');
  expect(started.activeTurn.stimulus?.kind).toBe('data_table');
  expect(started.activeTurn.fields).toHaveLength(2);
  expect(started.activeTurn.fields[0].acceptedAnswers).toBeUndefined();

  const drafted = advanceSession({
    test: testObj,
    bank,
    uid: 'stu-cloze',
    attempt: { adaptive: started },
    command: { action: 'draft', turnIndex: 1, response: { fields: { parent: '100', daughter: '300' } } },
    remainingMs: 290_000,
  });
  expect(drafted.activeTurn.draftResponse.fields).toEqual({ parent: '100', daughter: '300' });

  // Verify cutoff marking preserves and marks the saved multi_blank draft
  const cutoffSheet = buildStudentAdaptiveMarkingSheet({
    test: testObj,
    adaptiveBank: bank,
    attempt: { studentUid: 'stu-cloze', adaptive: drafted },
  });
  expect(cutoffSheet.items[0].earnedMarks).toBe(1);
  expect(cutoffSheet.items[0].prompt).toContain('Saved at cutoff');

  const advanced = advanceSession({
    test: testObj,
    bank,
    uid: 'stu-cloze',
    attempt: { adaptive: drafted },
    command: { action: 'advance', turnIndex: 1, response: { fields: { parent: '100', daughter: '300' } } },
    remainingMs: 280_000,
  });
  expect(advanced.turnHistory[0].isCorrect).toBe(true);
  expect(advanced.turnHistory[0].fieldResults.parent.isCorrect).toBe(true);
  expect(advanced.turnHistory[0].fieldResults.daughter.isCorrect).toBe(true);
});

test('adaptive builder derives variable-depth rubrics from Sub-SCs and preserves 1..6 bands', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const { normalizeAdaptiveBank } = await import('../assets/formative-test-service.js');
  const { deriveTestRubric } = await import('../assets/lesson-criteria.js');

  // Verify normalizeAdaptiveBank preserves 2-band and 5-band rubrics without clamping to 4
  const twoBand = deriveTestRubric([
    { skillId: 'l1-symbol-identify', level: 1, levelLabel: 'Core', canDo: 'Match common element symbols' },
    { skillId: 'l1-symbol-latin', level: 2, levelLabel: 'Proficient', canDo: 'Recall Latin symbols' },
  ]);
  const fiveBand = [1, 2, 3, 4, 5].map((lvl) => ({
    level: lvl,
    label: `Band ${lvl}`,
    minAccuracyPct: lvl * 15,
    minAvgTier: 1,
    requireAllSkillsMet: lvl > 1,
    description: `Level ${lvl} mastery`,
  }));
  const sampleItem = { itemId: 'it1', skillId: 'l1-symbol-identify', tier: 1, kind: 'static_mcq', prompt: 'Symbol for Gold?', options: ['Au', 'Ag'], correctOptionIndex: 0 };
  const norm2 = normalizeAdaptiveBank({
    rubricLevels: twoBand,
    microSkills: [{ skillId: 'l1-symbol-identify', label: 'Standard symbols', level: 1 }],
    items: [sampleItem],
  });
  expect(norm2.rubricLevels).toHaveLength(2);
  const norm5 = normalizeAdaptiveBank({
    rubricLevels: fiveBand,
    microSkills: [{ skillId: 'l1-symbol-identify', label: 'Standard symbols', level: 1 }],
    items: [sampleItem],
  });
  expect(norm5.rubricLevels).toHaveLength(5);

  const harness = createVirtualFirebaseHarness();
  await mountVirtualFirebase(page, harness);
  await page.goto('/my-classes.html');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await page.locator('#new-class-name').fill('8B Rubric Depth Test');
  await page.locator('#create-class-form button[type="submit"]').click();

  await page.locator('[data-teacher-tab="tests"]').click();
  await page.locator('#ft-load-adaptive-sample-btn').click();
  await expect(page.locator('.ft-rubric-tier-box')).toHaveCount(4);

  // Lessons 1–4 adaptive sample spans Levels 1, 2, 3 -> Generate Rubric from Sub-SCs yields natural K=3 bands
  await page.locator('#ft-generate-subsc-rubric-btn').click();
  await expect(page.locator('.ft-rubric-tier-box')).toHaveCount(3);
  await expect(page.locator('#ft-generate-rubric-status')).toContainText('3 levels');

  await page.locator('#ft-add-rubric-band-btn').click();
  await page.locator('#ft-add-rubric-band-btn').click();
  await expect(page.locator('.ft-rubric-tier-box')).toHaveCount(5);
  await expect(page.locator('#ft-generate-rubric-status')).toContainText('5 levels');

  await page.locator('[data-ft-remove-rubric="4"]').click();
  await page.locator('[data-ft-remove-rubric="3"]').click();
  await page.locator('[data-ft-remove-rubric="2"]').click();
  await expect(page.locator('.ft-rubric-tier-box')).toHaveCount(2);
});

test('adaptive worker session and marking sheet support multi-part written_synthesis (partTexts)', async () => {
  const { advanceSession } = await import('../worker/session.js');
  const { buildStudentAdaptiveMarkingSheet } = await import('../assets/formative-test-service.js');

  const multiPartWritten = {
    itemId: 'ad_written_mp',
    skillId: 'l4-decay-alpha',
    tier: 3,
    kind: 'written_synthesis',
    prompt: 'Explain alpha decay of polonium-210.',
    maxMarks: 3,
    parts: [
      { label: 'a', prompt: 'Give the mass and atomic number change.', maxMarks: 2, markingGuide: '1m A-4; 1m Z-2.' },
      { label: 'b', prompt: 'Identify a shielding barrier.', maxMarks: 1, markingGuide: '1m Paper or skin.' },
    ],
  };
  const bank = {
    microSkills: [{ skillId: 'l4-decay-alpha', label: 'Alpha decay' }],
    items: [multiPartWritten],
  };
  const testObj = { testId: 'ad-mp-1' };

  const started = advanceSession({
    test: testObj,
    bank,
    uid: 'stu-mp',
    attempt: null,
    command: { action: 'start' },
    remainingMs: 300_000,
  });
  expect(started.activeTurn.renderedKind).toBe('written');
  expect(started.activeTurn.parts).toHaveLength(2);
  expect(started.activeTurn.parts[0].markingGuide).toBeUndefined();

  const advanced = advanceSession({
    test: testObj,
    bank,
    uid: 'stu-mp',
    attempt: { adaptive: started },
    command: {
      action: 'advance',
      turnIndex: 1,
      response: { partTexts: { a: 'A decreases by 4, Z by 2.', b: 'Stopped by paper.' } },
    },
    remainingMs: 280_000,
  });
  expect(advanced.turnHistory[0].studentPartTexts).toEqual({
    a: 'A decreases by 4, Z by 2.',
    b: 'Stopped by paper.',
  });
  expect(advanced.turnHistory[0].studentAnswerDisplay).toContain('(a) A decreases by 4, Z by 2.');
  expect(advanced.turnHistory[0].studentAnswerDisplay).toContain('(b) Stopped by paper.');

  const sheet = buildStudentAdaptiveMarkingSheet({
    test: testObj,
    adaptiveBank: bank,
    attempt: { studentUid: 'stu-mp', adaptive: advanced },
  });
  expect(sheet.items[0].parts).toHaveLength(2);
  expect(sheet.items[0].studentPartTexts).toEqual({
    a: 'A decreases by 4, Z by 2.',
    b: 'Stopped by paper.',
  });
  expect(sheet.items[0].maxMarks).toBe(3);
});
