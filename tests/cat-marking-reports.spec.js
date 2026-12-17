import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

test('Marking & Reports: unified CAT & formative overview, spreadsheet question marking, direct rubric CATs, instant Compass comments, CSV export, and teacher privacy', async ({ page, browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  await mountVirtualFirebase(page, harness);
  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/my-classes\.html$/);

  await page.locator('#pilot-tab-teacher, [data-pilot-tab="teacher"]').first().click();
  await page.locator('#new-class-name').fill('8C Marking Hub');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8C Marking Hub');

  const createdClass = harness.getState().classes.find((c) => c.name === '8C Marking Hub');
  const classId = createdClass?.id;
  expect(classId).toBeTruthy();

  // Verify sidebar link is renamed to Marking & Reports
  const reportsTabBtn = page.locator('#teacherLeftRail [data-teacher-tab="reports"]');
  await expect(reportsTabBtn).toContainText('Marking & Reports');

  // Enrol two students
  await page.locator('[data-teacher-tab="roster"]').click();
  await page.locator('#invite-student-email').fill('alice-cat@pilot.test');
  await page.locator('#invite-student-alias').fill('Alice Chen');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Invitation ready');

  await page.locator('#invite-student-email').fill('ben-cat@pilot.test');
  await page.locator('#invite-student-alias').fill('Ben Ortiz');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Invitation ready');

  const aliceUid = `uid-${shaHex('alice-cat@pilot.test').slice(0, 12)}`;
  const benUid = `uid-${shaHex('ben-cat@pilot.test').slice(0, 12)}`;

  const aliceCtx = await browser.newContext({ baseURL });
  const alicePage = await aliceCtx.newPage();
  await mountVirtualFirebase(alicePage, harness, {
    uid: aliceUid,
    email: 'alice-cat@pilot.test',
    displayName: 'Alice Chen',
    emailVerified: true,
  });

  const benCtx = await browser.newContext({ baseURL });
  const benPage = await benCtx.newPage();
  await mountVirtualFirebase(benPage, harness, {
    uid: benUid,
    email: 'ben-cat@pilot.test',
    displayName: 'Ben Ortiz',
    emailVerified: true,
  });

  try {
    await alicePage.goto('/my-classes.html');
    await alicePage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(alicePage.getByRole('status')).toContainText('Joined 8C Marking Hub');

    await benPage.goto('/my-classes.html');
    await benPage.getByRole('button', { name: 'Accept invite' }).click();
    await expect(benPage.getByRole('status')).toContainText('Joined 8C Marking Hub');

    await page.getByRole('button', { name: 'Refresh classes' }).click();

    // Visit Yearly Timeline once so the 2027 timetable & assessment items are seeded
    await page.locator('[data-teacher-tab="timeline"]').click();
    await expect(page.locator('[data-teacher-timeline-root]')).toContainText('Unit 1: Elements & Compounds');

    // Seed a closed Formative Test + marks for Alice and Ben through the teacher Firestore connection
    await page.evaluate(async ({ cId, aUid, bUid }) => {
      const store = (await import('/assets/pilot-firebase.js')).default;
      await store.setDoc(store.doc(store.db, 'classes', cId, 'formativeTests', 'ft-atoms-check'), {
        title: 'Atoms Quick Check',
        status: 'closed',
        mode: 'standard',
        totalMarks: 20,
        updatedAt: store.serverTimestamp(),
      });
      await store.setDoc(
        store.doc(store.db, 'classes', cId, 'formativeTests', 'ft-atoms-check', 'marks', aUid),
        { totalEarnedMarks: 17, totalMaxMarks: 20 },
      );
      await store.setDoc(
        store.doc(store.db, 'classes', cId, 'formativeTests', 'ft-atoms-check', 'marks', bUid),
        { totalEarnedMarks: 11, totalMaxMarks: 20 },
      );
    }, { cId: classId, aUid: aliceUid, bUid: benUid });

    // 1. Open Marking & Reports -> Overview (default view)
    await reportsTabBtn.click();
    const repRoot = page.locator('[data-teacher-reports-root]');
    await expect(repRoot).toBeVisible();
    await expect(repRoot.locator('[data-rep-subtab="overview"]')).toHaveAttribute('aria-selected', 'true');

    // Overview shows Formative Test results alongside students and Yearly Timeline CAT sync chips
    const overviewSection = repRoot.locator('[data-rep-overview-section]');
    await expect(overviewSection).toContainText('Atoms Quick Check');
    await expect(overviewSection.locator(`[data-rep-overview-row="${aliceUid}"]`)).toContainText('17/20 (85%)');
    await expect(overviewSection.locator(`[data-rep-overview-row="${benUid}"]`)).toContainText('11/20 (55%)');
    await expect(overviewSection).toContainText('Synced from Yearly Timeline');

    // 2. One-click set up first Timeline CAT (Term 1 CAT 1)
    const initBtn = overviewSection.locator('[data-rep-init-timeline-cat]').first();
    const initBtnText = await initBtn.textContent();
    await initBtn.click();

    await expect(repRoot.locator('[data-rep-subtab="cats"]')).toHaveAttribute('aria-selected', 'true');
    const cfgPanel = repRoot.locator('[data-cat-config-panel]');
    await expect(cfgPanel).toBeVisible();

    // Configure questions to 2 focused questions: Q1 Knowledge (/5, "Subatomic particles") and Q2 Application (/5, "Isotope calculations")
    while ((await cfgPanel.locator('[data-cat-cfg-remove-q]').count()) > 2) {
      await cfgPanel.locator('[data-cat-cfg-remove-q]').last().click();
    }
    const qMaxInputs = cfgPanel.locator('[data-cat-q-prop$=":maxMarks"]');
    await qMaxInputs.nth(0).fill('5');
    await qMaxInputs.nth(1).fill('5');
    const qCritSelects = cfgPanel.locator('[data-cat-q-prop$=":criterionId"]');
    const critOptions = await qCritSelects.nth(0).locator('option').allTextContents();
    expect(critOptions.length).toBeGreaterThanOrEqual(2);
    await qCritSelects.nth(1).selectOption({ index: 1 });
    const qTopicInputs = cfgPanel.locator('[data-cat-q-prop$=":topic"]');
    await qTopicInputs.nth(0).fill('Subatomic particles');
    await qTopicInputs.nth(1).fill('Isotope calculations');

    await cfgPanel.locator('[data-cat-cfg-save]').click();
    await expect(repRoot.locator('[role="status"]')).toContainText('Saved configuration');
    await expect(cfgPanel).toHaveCount(0);

    // 3. Mark via spreadsheet inputs + keyboard Enter vertical move
    // Alice: Q1 = 5 (100% -> 5 Exceeding), Q2 = 4 (80% -> 4 Highly Developed) => Total 9/10 (90%) -> Overall round((5+4)/2)=5 Exceeding
    // Ben: Q1 = 2 (40% -> 2 Developing), Q2 = 0 (0% -> 1 Requires Support) => Total 2/10 (20%) -> Overall round((2+1)/2)=2 Developing
    const firstRowQ1 = repRoot.locator(`[data-cat-q-input][data-student-uid="${aliceUid}"][data-col-idx="0"]`);
    await firstRowQ1.click();
    await firstRowQ1.fill('5');
    await firstRowQ1.press('Enter');
    const benQ1 = repRoot.locator(`[data-cat-q-input][data-student-uid="${benUid}"][data-col-idx="0"]`);
    await expect(benQ1).toBeFocused();
    await benQ1.fill('2');

    await repRoot.locator(`[data-cat-q-input][data-student-uid="${aliceUid}"][data-col-idx="1"]`).fill('4');
    await repRoot.locator(`[data-cat-q-input][data-student-uid="${benUid}"][data-col-idx="1"]`).fill('0');

    await expect(repRoot.locator(`[data-cat-total-cell="${aliceUid}"]`)).toContainText('9/10');
    await expect(repRoot.locator(`[data-cat-total-cell="${aliceUid}"]`)).toContainText('90%');
    await expect(repRoot.locator(`[data-cat-overall-badge="${aliceUid}"]`)).toContainText('5 · Exceeding');

    await expect(repRoot.locator(`[data-cat-total-cell="${benUid}"]`)).toContainText('2/10');
    await expect(repRoot.locator(`[data-cat-total-cell="${benUid}"]`)).toContainText('20%');
    await expect(repRoot.locator(`[data-cat-overall-badge="${benUid}"]`)).toContainText('2 · Developing');

    // Verify Q2 class avg = (4+0)/2 = 2/5 = 40% (<50% triggers .is-low-perf)
    const analyticsRow = repRoot.locator('[data-cat-analytics-row]');
    await expect(analyticsRow).toContainText('40%');
    await expect(analyticsRow.locator('.is-low-perf')).toHaveCount(1);

    // Override Ben's Overall Compass band to 1 (Requires Support) then batch generate Compass drafts
    await repRoot.locator(`[data-cat-overall-override="${benUid}"]`).selectOption('1');
    await expect(repRoot.locator(`[data-cat-overall-badge="${benUid}"]`)).toContainText('1 · Requires Support');

    await repRoot.locator('[data-cat-batch-comments]').click();
    await expect(repRoot.locator('[role="status"]')).toContainText('Generated Compass draft comment(s) for 2 marked students');

    // Open Alice's Compass Comment Studio drawer, inspect generated draft, tweak note, regenerate, save marks
    await repRoot.locator(`[data-cat-open-comment="${aliceUid}"]`).click();
    const drawer = repRoot.locator(`[data-cat-comment-drawer="${aliceUid}"]`);
    await expect(drawer).toBeVisible();
    const aliceComment = await drawer.locator(`[data-cat-comment-text="${aliceUid}"]`).inputValue();
    expect(aliceComment).toContain('Alice');
    expect(aliceComment).toContain('Exceeding');
    expect(aliceComment).toContain('Subatomic particles');

    await drawer.locator(`[data-cat-teacher-note="${aliceUid}"]`).fill('Excellent lab focus during atomic model work');
    await drawer.locator(`[data-cat-gen-comment="${aliceUid}"]`).click();
    const updatedAliceComment = await drawer.locator(`[data-cat-comment-text="${aliceUid}"]`).inputValue();
    expect(updatedAliceComment).toContain('Excellent lab focus during atomic model work');
    await drawer.locator(`[data-cat-finalised="${aliceUid}"]`).check();

    await drawer.locator('[data-cat-save-markbook]').click();
    await expect(repRoot.locator('[role="status"]')).toContainText('Saved marks & Compass drafts');

    await drawer.locator(`[data-cat-copy-comment="${aliceUid}"]`).click();
    await expect(drawer.locator(`[data-cat-copy-comment="${aliceUid}"]`)).toHaveText('Copied!');

    // Export CAT Compass CSV
    const [catDownload] = await Promise.all([
      page.waitForEvent('download'),
      repRoot.locator('[data-cat-export-csv]').click(),
    ]);
    expect(catDownload.suggestedFilename()).toMatch(/-compass\.csv$/);
    const catChunks = [];
    for await (const ch of await catDownload.createReadStream()) catChunks.push(ch);
    const catCsv = Buffer.concat(catChunks).toString('utf8');
    expect(catCsv).toContain('Overall Compass Band');
    expect(catCsv).toContain('Alice Chen');
    expect(catCsv).toContain('Exceeding');
    expect(catCsv).toContain('Ben Ortiz');
    expect(catCsv).toContain('Requires Support');

    // 4. Create a Custom Direct Rubric CAT ("Term 1 Practical Report") and score 1-5 criteria directly
    await repRoot.locator('[data-rep-toggle-custom-cat]').click();
    await repRoot.locator('[data-cat-new-title]').fill('Term 1 Practical Report');
    await repRoot.locator('[data-cat-new-term]').selectOption('t1');
    await repRoot.locator('[data-cat-new-mode]').selectOption('direct_rubric');
    await repRoot.locator('[data-rep-create-custom-cat]').click();
    await expect(repRoot.locator('[role="status"]')).toContainText('Created "Term 1 Practical Report" markbook');
    await repRoot.locator('[data-cat-cfg-cancel]').click();

    const directRow = repRoot.locator(`[data-cat-student-row="${aliceUid}"]`);
    const aliceCritSelects = directRow.locator('[data-cat-crit-override]');
    expect(await aliceCritSelects.count()).toBe(3);
    await aliceCritSelects.nth(0).selectOption('4');
    await aliceCritSelects.nth(1).selectOption('3');
    await aliceCritSelects.nth(2).selectOption('4');
    await expect(repRoot.locator(`[data-cat-overall-badge="${aliceUid}"]`)).toContainText('4 · Highly Developed');
    await repRoot.locator('[data-cat-save-markbook]').first().click();
    await expect(repRoot.locator('[role="status"]')).toContainText('Saved marks & Compass drafts');

    // 5. Switch back to Overview Matrix and verify all CATs + Formative + Profile Drawer + Unified CSV
    await repRoot.locator('[data-rep-subtab="overview"]').click();
    const overviewAfter = repRoot.locator('[data-rep-overview-section]');
    await expect(overviewAfter).toContainText('Term 1 Practical Report');
    if (initBtnText) {
      await expect(overviewAfter.locator(`[data-rep-overview-row="${aliceUid}"]`)).toContainText('5 · Exc');
    }
    await expect(overviewAfter.locator(`[data-rep-overview-row="${aliceUid}"]`)).toContainText('4 · High Dev.');
    await expect(overviewAfter.locator(`[data-rep-overview-row="${aliceUid}"]`)).toContainText('17/20 (85%)');

    // Open Student Assessment Profile drawer
    await overviewAfter.locator(`[data-rep-open-overview-student="${aliceUid}"]`).last().click();
    const profileDrawer = overviewAfter.locator(`[data-rep-overview-drawer="${aliceUid}"]`);
    await expect(profileDrawer).toBeVisible();
    await expect(profileDrawer).toContainText('CAT Performance & Compass Bands');
    await expect(profileDrawer).toContainText('Atoms Quick Check');
    await expect(profileDrawer).toContainText('Mid-Semester 5×5 Behaviour Summary');

    // Export Unified Overview CSV
    const [overviewDownload] = await Promise.all([
      page.waitForEvent('download'),
      overviewAfter.locator('[data-rep-export-overview-csv]').click(),
    ]);
    expect(overviewDownload.suggestedFilename()).toMatch(/-marking-overview\.csv$/);
    const ovChunks = [];
    for await (const ch of await overviewDownload.createReadStream()) ovChunks.push(ch);
    const ovCsv = Buffer.concat(ovChunks).toString('utf8');
    expect(ovCsv).toContain('Atoms Quick Check (Formative)');
    expect(ovCsv).toContain('Term 1 Practical Report Compass Band');
    expect(ovCsv).toContain('Alice Chen');

    // 6. Verify enrolled student receives PERMISSION_DENIED on catAssessments & catMarkbooks
    const catList = await page.evaluate(async (cId) => {
      const store = (await import('/assets/pilot-firebase.js')).default;
      const snap = await store.getDocs(store.collection(store.db, 'classes', cId, 'catAssessments'));
      return snap.docs.map((d) => d.id);
    }, classId);
    expect(catList.length).toBeGreaterThanOrEqual(2);
    const firstCatId = catList[0];

    const privacyProbe = await alicePage.evaluate(async ({ cId, catId }) => {
      const store = (await import('/assets/pilot-firebase.js')).default;
      const results = {};
      try {
        await store.getDoc(store.doc(store.db, 'classes', cId, 'catAssessments', catId));
        results.readCat = 'ALLOWED';
      } catch (e) {
        results.readCat = String(e?.code || e?.message || 'denied');
      }
      try {
        await store.getDocs(store.collection(store.db, 'classes', cId, 'catAssessments'));
        results.listCats = 'ALLOWED';
      } catch (e) {
        results.listCats = String(e?.code || e?.message || 'denied');
      }
      try {
        await store.getDoc(store.doc(store.db, 'classes', cId, 'catMarkbooks', catId));
        results.readMarkbook = 'ALLOWED';
      } catch (e) {
        results.readMarkbook = String(e?.code || e?.message || 'denied');
      }
      try {
        await store.setDoc(store.doc(store.db, 'classes', cId, 'catMarkbooks', catId), {
          catId,
          classId: cId,
          students: {},
        });
        results.writeMarkbook = 'ALLOWED';
      } catch (e) {
        results.writeMarkbook = String(e?.code || e?.message || 'denied');
      }
      return results;
    }, { cId: classId, catId: firstCatId });

    expect(privacyProbe.readCat).toContain('permissions');
    expect(privacyProbe.listCats).toContain('permissions');
    expect(privacyProbe.readMarkbook).toContain('permissions');
    expect(privacyProbe.writeMarkbook).toContain('permissions');
  } finally {
    await aliceCtx.close();
    await benCtx.close();
  }
});
