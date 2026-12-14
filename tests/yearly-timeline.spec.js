import { test, expect } from '@playwright/test';
import { createVirtualFirebaseHarness, mountVirtualFirebase, shaHex } from './helpers/virtual-firebase.mjs';

test('Yearly Timeline: Week A/B timetable, outline paste with unit buffers, missed-class shift, pinned CAT immutability, private teacher notes, and Student View roadmap', async ({ page, browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  // 1. Admin creates teacher & student accounts and class
  await mountVirtualFirebase(page, harness);
  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/my-classes\.html$/);

  await page.locator('#pilot-tab-teacher, [data-pilot-tab="teacher"]').first().click();

  // Verify existing Teach rail group labels remain strictly preserved
  const teacherGroupLabels = await page.locator('#teacherLeftRail .tcd-rail-group-label').allTextContents();
  expect(teacherGroupLabels).toEqual(['Teach', 'Curriculum', 'Diagnose', 'Manage']);

  // Create class
  await page.locator('#new-class-name').fill('8A Yearly Timeline Class');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8A Yearly Timeline Class');

  // Invite student to the class
  await page.locator('[data-teacher-tab="roster"]').click();
  await page.locator('#invite-student-email').fill('student-tl@pilot.test');
  await page.locator('#invite-student-alias').fill('Sam Taylor');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Invitation ready');

  // Open Yearly Timeline and verify 2027 08ADVSCA baseline (L1-L4 2026 Step Up -> L5 next, reordered 6 pre-exam units, inline auto-cancelled events)
  await page.locator('[data-teacher-tab="timeline"]').click();
  const tlRoot = page.locator('[data-teacher-timeline-root]');
  await expect(tlRoot).toBeVisible();
  await expect(tlRoot).toContainText('Unit 1: Elements & Compounds');
  await expect(tlRoot).toContainText('Unit 2: Energy & Scientific Investigations (Draft)');
  await expect(tlRoot).toContainText('Unit 3: Electromagnetism & Sem 1 Exam (Draft)');
  await expect(tlRoot).toContainText('Unit 4: Cells (Draft)');
  await expect(tlRoot).toContainText('Unit 5: Body Systems (Draft)');
  await expect(tlRoot).toContainText('Unit 6: Plate Tectonics & Sem 2 Exam (Draft)');
  await expect(tlRoot.locator('[role="alert"]')).toHaveCount(0);

  // L1-L4 completed in Nov-Dec 2026 Step Up, so Next Scheduled Class starts at L5 on Mon 1 Feb
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('L5: Nuclear Fission');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('Mon, 1 Feb');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('Open Lesson Slots');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('37');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('+18 post-exam');

  const baseU1Card = tlRoot.locator('[data-tl-unit-id="u1-elements"]');
  await expect(baseU1Card).toContainText('24 Nov 2026');
  await expect(baseU1Card).toContainText('27 Nov 2026');
  await expect(baseU1Card).toContainText('30 Nov 2026');
  await expect(baseU1Card).toContainText('4 Dec 2026');
  await expect(baseU1Card).toContainText('Completed · 2026 Step Up');
  await expect(baseU1Card).toContainText('6 lessons to fill');
  await expect(baseU1Card).toContainText('Open Lesson Slot (1/6)');
  await expect(baseU1Card).toContainText('Auto-Cancelled · Non-school day');
  await expect(baseU1Card).toContainText('Auto-Cancelled · Whole school event');
  await expect(baseU1Card).toContainText('Buffer 3/3p remaining');

  await expect(tlRoot).toContainText('14:10');
  await expect(tlRoot).toContainText('11:10');
  await expect(tlRoot).toContainText('09:00');
  await expect(tlRoot).toContainText('08:45');

  const baseU2Card = tlRoot.locator('[data-tl-unit-id="u2-energy"]');
  await expect(baseU2Card).toContainText('CAT 2: Bouncing Balls Investigation & Poster');
  await expect(baseU2Card).toContainText('Session 1/4');
  await expect(baseU2Card).toContainText('Session 4/4');

  const baseU4Card = tlRoot.locator('[data-tl-unit-id="u4-cells"]');
  await expect(baseU4Card).toContainText('Year 8 Camp');
  await expect(baseU4Card).toContainText('Auto-Cancelled · Year 8 Camp');
  await expect(baseU4Card).toContainText('Buffer 3/3p remaining');
  await expect(baseU4Card).toContainText('CAT 4: Microscopic Cell Adventure Project');
  await expect(baseU4Card).toContainText('Session 1/3');
  await expect(baseU4Card).toContainText('Session 3/3');

  const baseU6Card = tlRoot.locator('[data-tl-unit-id="u6-plate-tectonics"]');
  await expect(baseU6Card).toContainText('CAT 6: Plate Tectonics & Seismic Investigation');
  await expect(baseU6Card).toContainText('12 Nov');

  const basePostExam = tlRoot.locator('[data-tl-post-exam-section]');
  await expect(basePostExam).toContainText('Post-Exam / Step-Up Open Slots (Term 4)');
  await expect(basePostExam).toContainText('18 post-exam periods available');

  // Open Timetable & Terms drawer, test SOC Key Dates CSV parser, and add an extra Week A slot
  await tlRoot.getByRole('button', { name: /Timetable & Terms/i }).click();
  await page.locator('#tl-keydates-csv').fill(
    `Term,Week,Date,Day,Week_Note,Event,Category
Term 1,1,2027-02-01,Monday,,Yr 8 classes begin,School day
Term 1,3,2027-02-12,Friday,,Science Showcase Day,"Whole school event, no classes"`
  );
  await tlRoot.locator('[data-tl-import-csv]').click();
  await expect(tlRoot.locator('[role="status"]')).toContainText('Parsed 2 CSV rows');

  await page.locator('#tl-new-slot-period').fill('P6');
  await tlRoot.locator('[data-tl-add-slot]').click();
  await tlRoot.locator('#tl-timetable-form button[type="submit"]').click();
  await expect(tlRoot.locator('[role="status"]')).toContainText('Updated Week A / Week B timetable');

  // Open Paste Last Year's Outline drawer, preview & apply custom 2027 rough-draft sequence
  await tlRoot.getByRole('button', { name: /Paste Last Year's Outline/i }).click();
  await page.locator('#tl-paste-input').fill(
    `Unit 1: Elements & Compounds (Term 1)
- L1: What is an Element? (1p)
- L2: Inside the Atom & Fundamental Forces (1p)
- L3: Decay & Radiation (1p)
- CAT 1: Term 1 Chemistry Test [pinned: 2027-02-19]
Buffer: 1 periods

Unit 2: Cells & Body Systems (Term 2)
- L1: Microscopes & Cells (2p)
- CAT 2: Biology Practical [pinned: 2027-05-14]`
  );
  await tlRoot.locator('[data-tl-preview-paste]').click();
  await expect(tlRoot.locator('.tl-paste-preview')).toContainText('Detected 2 unit(s)');
  await tlRoot.locator('[data-tl-apply-paste]').click();
  await expect(tlRoot.locator('[role="status"]')).toContainText('Seeded 6 lessons/CATs across 2 units');

  // Verify pinned CAT date is fixed & L1 has public link
  const u1Card = tlRoot.locator('[data-tl-unit-id]', { hasText: 'Unit 1: Elements & Compounds' });
  await expect(u1Card).toContainText('CAT 1: Term 1 Chemistry Test');
  await expect(u1Card).toContainText('19 Feb');
  await expect(u1Card).toContainText('Buffer 1/1p remaining');

  // Capture initial L2 date before marking L1 missed
  const l2Row = u1Card.locator('.tl-row-lesson', { hasText: 'Inside the Atom' });
  const initialL2Meta = await l2Row.locator('.tl-row-meta').textContent();

  // Add a private teacher note to L1
  const l1Row = u1Card.locator('.tl-row-lesson', { hasText: 'What is an Element' });
  await l1Row.locator('[data-tl-edit-note]').click();
  await l1Row.locator('[data-tl-note-form] input[name="noteText"]').fill('Check Period 2 fume hood key before demo');
  await l1Row.locator('[data-tl-note-form] button[type="submit"]').click();
  await expect(u1Card).toContainText('Check Period 2 fume hood key before demo');

  // Mark slot 1 missed -> L2 shifts forward, buffer drops to 0/1p remaining, CAT stays fixed on 19 Feb
  await u1Card.locator('.tl-row-lesson', { hasText: 'What is an Element' }).locator('[data-tl-open-missed]').click();
  await u1Card.locator('[data-tl-missed-form] select[name="reason"]').selectOption('excursion');
  await u1Card.locator('[data-tl-missed-form] input[name="note"]').fill('Swimming Carnival');
  await u1Card.locator('[data-tl-missed-form] button[type="submit"]').click();

  await expect(u1Card).toContainText('Swimming Carnival');
  await expect(u1Card).toContainText('Buffer 0/1p remaining');
  const shiftedL2Meta = await u1Card.locator('.tl-row-lesson', { hasText: 'Inside the Atom' }).locator('.tl-row-meta').textContent();
  expect(shiftedL2Meta).not.toBe(initialL2Meta);
  await expect(u1Card.locator('.tl-row-pinned')).toContainText('19 Feb');

  // Mark another missed slot -> exceeds 1p buffer -> triggers Buffer Overflow warning!
  await u1Card.locator('.tl-row-lesson', { hasText: 'What is an Element' }).locator('[data-tl-open-missed]').click();
  await u1Card.locator('[data-tl-missed-form] button[type="submit"]').click();
  await expect(tlRoot.locator('[role="alert"]')).toContainText('exceeded its 1-period buffer');
  await expect(u1Card.locator('.tl-row-pinned')).toContainText('19 Feb');

  // Check Teacher Preview Sandbox Student View keeps rail labels intact & exposes Yearly Timeline
  await page.locator('[data-pilot-tab="student"]').click();
  await expect(page.locator('#sandboxLeftRail .tcd-rail-group-label')).toHaveText(['Practice', 'Curriculum']);
  await page.locator('[data-sandbox-section="timeline"]').click();
  const sandboxTl = page.locator('[data-sandbox-timeline-slot] [data-student-timeline-root]');
  await expect(sandboxTl).toBeVisible();
  await expect(sandboxTl).toContainText('Part 1/2');

  // 2. Enrolled Student joins in a separate browser context and checks Student View Yearly Timeline
  const studentCtx = await browser.newContext({ baseURL });
  const studentPage = await studentCtx.newPage();
  const sUid = `uid-${shaHex('student-tl@pilot.test').slice(0, 12)}`;
  await mountVirtualFirebase(studentPage, harness, {
    uid: sUid,
    email: 'student-tl@pilot.test',
    displayName: 'Sam Taylor',
    emailVerified: true,
  });
  await studentPage.goto('/my-classes.html');
  await studentPage.getByRole('button', { name: 'Accept invite' }).click();
  await expect(studentPage.getByRole('status')).toContainText('Joined 8A Yearly Timeline Class');

  await expect(studentPage.locator('#studentLeftRail .tcd-rail-group-label')).toHaveText(['Classroom', 'Practice', 'Curriculum']);

  await studentPage.locator('[data-student-tab="timeline"]').click();
  const studentTl = studentPage.locator('[data-student-timeline-root]');
  await expect(studentTl).toBeVisible();
  await expect(studentTl).toContainText('CAT 1: Term 1 Chemistry Test');
  await expect(studentTl).toContainText('Pinned Assessment · Fixed date');
  await expect(studentTl).toContainText('Planned (Draft)');
  await expect(studentTl).toContainText('No class — Excursion / Camp');
  // Student must NEVER see private teacher notes
  await expect(studentTl).not.toContainText('fume hood key');

  await studentCtx.close();

  // 3. Teacher returns, loads 08ADVSCA 2027 Preset, fills an Open Lesson Slot in Unit 1, and checks Student Sandbox
  await page.locator('[data-pilot-tab="teacher"]').click();
  await page.locator('[data-teacher-tab="timeline"]').click();
  await tlRoot.locator('[data-tl-open-drawer="preset-confirm"]').click();
  await tlRoot.locator('[data-tl-confirm-preset]').click();
  await expect(tlRoot.locator('[role="status"]')).toContainText('08ADVSCA 2027');
  await expect(tlRoot).toContainText('Unit 6: Plate Tectonics & Sem 2 Exam (Draft)');
  await expect(tlRoot.locator('[role="alert"]')).toHaveCount(0);

  // Fill one Open Lesson Slot in Unit 1 -> drops 6 lessons to fill -> 5 lessons to fill while preserving Buffer 3/3p and CAT 1 on 4 Mar
  await baseU1Card.locator('[data-tl-fill-slot="u1-elements"]').first().click();
  await page.locator('#tl-add-item-form input[name="title"]').fill('L10: Balancing Simple Chemical Equations');
  await page.locator('#tl-add-item-form button[type="submit"]').click();
  await expect(baseU1Card).toContainText('5 lessons to fill');
  await expect(baseU1Card).toContainText('Buffer 3/3p remaining');
  await expect(baseU1Card).toContainText('L10: Balancing Simple Chemical Equations');
  await expect(baseU1Card.locator('.tl-row-pinned')).toContainText('4 Mar');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('36');

  await page.locator('[data-pilot-tab="student"]').click();
  await page.locator('[data-sandbox-section="timeline"]').click();
  await expect(sandboxTl.locator('.tl-kpi-strip')).toContainText('L5: Nuclear Fission');
  await expect(sandboxTl).toContainText('Completed · 2026 Step Up');
  await expect(sandboxTl).toContainText('Auto-Cancelled · Year 8 Camp');
  await expect(sandboxTl).toContainText('To Be Announced · Open Lesson Slot');
  await expect(sandboxTl.locator('[data-stl-post-exam-section]')).toContainText('Post-Exam / Step-Up Open Slots (Term 4)');
  await expect(sandboxTl).toContainText('CAT 4: Microscopic Cell Adventure Project');
  await expect(sandboxTl).toContainText('Part 1/3');
});

test('Yearly Timeline: auto-upgrades saved legacy schemaVersion 1 preset plans on Teacher load and persists schemaVersion 2', async ({ page, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  await mountVirtualFirebase(page, harness);
  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page).toHaveURL(/my-classes\.html$/);

  await page.locator('#pilot-tab-teacher, [data-pilot-tab="teacher"]').first().click();
  await page.locator('#new-class-name').fill('8ADVSC Legacy AutoUpgrade');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8ADVSC Legacy AutoUpgrade');

  // Locate created classId from harness state and seed a legacy schemaVersion 1 preset doc (wrong unit order, 2p lessons, 1 missed slot)
  const createdClass = harness.getState().classes.find((c) => c.name === '8ADVSC Legacy AutoUpgrade') || harness.getState().classes[0];
  const classId = createdClass?.id;
  expect(classId).toBeTruthy();

  harness.seedSubDoc(`classes/${classId}/timeline/plan`, {
    classId,
    schemaVersion: 1,
    schoolYear: 2027,
    timezone: 'Australia/Melbourne',
    terms: [
      { id: 't1', name: 'Term 1', startDate: '2027-01-25', endDate: '2027-03-25', startCycle: 'A' },
      { id: 't2', name: 'Term 2', startDate: '2027-04-12', endDate: '2027-06-25', startCycle: 'A' },
      { id: 't3', name: 'Term 3', startDate: '2027-07-12', endDate: '2027-09-17', startCycle: 'A' },
      { id: 't4', name: 'Term 4', startDate: '2027-10-04', endDate: '2027-12-17', startCycle: 'A' },
    ],
    timetableSlots: [
      { id: 'a-mon-p5', cycle: 'A', weekday: 1, periodLabel: 'P5', startTime: '14:10', weight: 1 },
    ],
    holidays: [],
    missedSlots: [
      { slotKey: '2027-02-08__a-mon-p5', date: '2027-02-08', slotId: 'a-mon-p5', periodLabel: 'P5', reason: 'excursion', note: 'Preserved excursion' },
    ],
    units: [
      { id: 'u1-elements', title: 'Unit 1: Elements & Compounds', order: 1, preferredTermId: 't1', bufferPeriods: 3 },
      { id: 'u2-cells', title: 'Unit 2: Cells (Legacy Order)', order: 2, preferredTermId: 't2', bufferPeriods: 3 },
    ],
    items: [
      { id: 'legacy-l1', unitId: 'u1-elements', order: 1, title: 'L1: What is an Element?', kind: 'lesson', periodsNeeded: 2, status: 'draft' },
    ],
  });

  // Opening Yearly Timeline auto-upgrades the legacy preset doc to schemaVersion 2 on load
  await page.locator('[data-teacher-tab="timeline"]').click();
  const tlRoot = page.locator('[data-teacher-timeline-root]');
  await expect(tlRoot).toBeVisible();
  await expect(tlRoot.locator('[role="status"]')).toContainText('Auto-upgraded class timeline');

  // Assert exact 6-unit order & L5 up next on Mon 1 Feb
  const unitHeadings = await tlRoot.locator('.tl-unit-card h3').allTextContents();
  expect(unitHeadings.slice(0, 6)).toEqual([
    'Unit 1: Elements & Compounds',
    'Unit 2: Energy & Scientific Investigations (Draft)',
    'Unit 3: Electromagnetism & Sem 1 Exam (Draft)',
    'Unit 4: Cells (Draft)',
    'Unit 5: Body Systems (Draft)',
    'Unit 6: Plate Tectonics & Sem 2 Exam (Draft)',
  ]);
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('L5: Nuclear Fission');
  await expect(tlRoot.locator('.tl-kpi-strip')).toContainText('Mon, 1 Feb');
  await expect(tlRoot).toContainText('Preserved excursion');

  // Verify persisted plan in VirtualFirebaseHarness is upgraded to schemaVersion 2 and keeps the missed slot
  await expect.poll(() => harness.getState().subDocs.get(`classes/${classId}/timeline/plan`)?.schemaVersion).toBe(2);
  const persisted = harness.getState().subDocs.get(`classes/${classId}/timeline/plan`);
  expect(persisted.missedSlots).toHaveLength(1);
  expect(persisted.missedSlots[0].note).toBe('Preserved excursion');
});
