import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
  Timestamp,
  serverTimestamp,
} from 'firebase/firestore';

// Never execute against the live classroom project.
const projectId = 'demo-elements-compounds';
if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('This test requires a local Firestore emulator.');
}
const rules = existsSync(new URL('./firestore.rules', import.meta.url))
  ? readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8')
  : readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

const env = await initializeTestEnvironment({ projectId, firestore: { rules } });

function shaPrefix(str, len) {
  return createHash('sha256').update(str.trim().toLowerCase()).digest('hex').slice(0, len);
}

const ownerEmail = 'jackhughes.h@gmail.com';
const owner = env.authenticatedContext('owner-uid', { email: ownerEmail, email_verified: true }).firestore();
const unverified = env.authenticatedContext('unverified', { email: ownerEmail, email_verified: false }).firestore();

const adminEmail = 'admin@example.test';
const admin = env.authenticatedContext('allowed-admin', { email: adminEmail, email_verified: true }).firestore();

const teacher1Email = 'teacher1@pilot.test';
const teacher1 = env.authenticatedContext('teacher-1', { email: teacher1Email, email_verified: true }).firestore();
const teacher2Email = 'teacher2@pilot.test';
const teacher2 = env.authenticatedContext('teacher-2', { email: teacher2Email, email_verified: true }).firestore();

const studentAEmail = 'student-a@pilot.test';
const studentA = env.authenticatedContext('student-a', { email: studentAEmail, email_verified: true }).firestore();
const studentBEmail = 'student-b@pilot.test';
const studentB = env.authenticatedContext('student-b', { email: studentBEmail, email_verified: true }).firestore();
const studentOutEmail = 'outside@pilot.test';
const studentOut = env.authenticatedContext('student-outside', { email: studentOutEmail, email_verified: true }).firestore();

const anonymous = env.unauthenticatedContext().firestore();

const lessonId = 'what-is-an-element';
const lesson = (db) => doc(db, 'lessonOverrides', lessonId);
const payload = (email, blocks = { 'title-success-criteria:what-is-an-element': 'Teacher correction' }) => ({
  lessonId,
  blocks,
  updatedBy: email,
  updatedAt: serverTimestamp(),
});

const sampleDeck = {
  resourceId: 'isotopes-private',
  unitId: 'elements-and-compounds',
  lessonNumber: 'P1',
  canonicalTitle: 'Isotopes & Ions Practice',
  summary: 'Private lesson fixture',
  learningIntention: 'Distinguish isotopes and ions',
  successCriteria: [{ id: 'sc-1', label: 'Isotopes', text: 'I can identify isotopes.' }],
  tools: { periodicTable: false, timer: true },
  slides: [
    { slideId: 'do-now', kind: 'do-now', kicker: 'Slide 01', title: 'Do Now', blocks: [] },
    { slideId: 'title-li-sc', kind: 'title-li-sc', kicker: 'Slide 02', title: 'Overview', blocks: [] },
  ],
};

try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'allowed-admin'), { email: adminEmail, enabled: true });
    await setDoc(doc(db, 'private', 'document'), { private: true });
  });

  // -------------------------------------------------------------------------
  // Phase 1 & 2 Preservation Checks (lessonOverrides, courseMedia, admins)
  // -------------------------------------------------------------------------
  const slot = (db) => doc(db, 'courseMedia/elements-and-compounds/decks/what-is-an-element/slides/example');
  const image = { kind: 'image', layout: 'below', src: 'https://example.org/diagram.png', alt: 'Labelled atom', caption: '' };
  await assertSucceeds(setDoc(slot(owner), image));
  await assertSucceeds(getDoc(slot(anonymous)));
  await assertFails(setDoc(slot(studentA), image));
  await assertFails(setDoc(slot(anonymous), { kind: 'removed' }));
  await assertFails(setDoc(slot(owner), { ...image, src: 'javascript:void(0)' }));
  await assertSucceeds(setDoc(slot(admin), { kind: 'removed' }));

  await assertSucceeds(setDoc(lesson(owner), payload(ownerEmail)));
  const published = await assertSucceeds(getDoc(lesson(anonymous)));
  assert.equal(published.data().blocks['title-success-criteria:what-is-an-element'], 'Teacher correction');
  await assertSucceeds(getDoc(lesson(studentA)));
  await assertFails(getDocs(collection(anonymous, 'lessonOverrides')));
  await assertFails(getDocs(collection(studentA, 'lessonOverrides')));
  await assertFails(getDoc(doc(anonymous, 'lessonOverrides', 'INVALID')));
  await assertFails(getDoc(doc(anonymous, 'private', 'document')));

  for (const [db, email] of [
    [studentA, studentAEmail],
    [unverified, ownerEmail],
  ]) {
    await assertFails(setDoc(lesson(db), payload(email)));
    await assertFails(updateDoc(lesson(db), { blocks: {}, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(lesson(db)));
  }
  await assertFails(setDoc(lesson(anonymous), payload(studentAEmail)));
  await assertFails(deleteDoc(lesson(anonymous)));

  await assertFails(setDoc(lesson(owner), { ...payload(ownerEmail), lessonId: 'other-lesson' }));
  await assertFails(setDoc(lesson(owner), payload(studentAEmail)));
  await assertFails(setDoc(lesson(owner), { ...payload(ownerEmail), extra: true }));
  await assertFails(
    setDoc(lesson(owner), payload(ownerEmail, Object.fromEntries(Array.from({ length: 151 }, (_, i) => ['block-' + i, 'text']))))
  );
  await assertSucceeds(setDoc(lesson(owner), payload(ownerEmail, {})));
  assert.deepEqual((await getDoc(lesson(anonymous))).data().blocks, {});

  await assertSucceeds(getDoc(doc(admin, 'admins', 'allowed-admin')));
  await assertFails(getDoc(doc(studentA, 'admins', 'allowed-admin')));
  await assertFails(setDoc(doc(studentA, 'admins', 'student-a'), { email: studentAEmail }));
  await assertSucceeds(setDoc(lesson(admin), payload(adminEmail)));
  await assertSucceeds(deleteDoc(lesson(owner)));

  // -------------------------------------------------------------------------
  // Phase 3 Role Separation, Provisioning & Revocation Checks
  // -------------------------------------------------------------------------
  // Student cannot self-escalate to teacher or read private catalogue
  await assertFails(
    setDoc(doc(studentA, 'teachers', 'student-a'), {
      uid: 'student-a',
      emailLower: studentAEmail,
      displayName: 'Fake Teacher',
      grantedByUid: 'student-a',
      claimedInviteId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Admin invites Teacher 1 via teacherInvites & grants Teacher 2 directly
  const t1InviteId = `ti_${shaPrefix(teacher1Email, 48)}`;
  await assertSucceeds(
    setDoc(doc(admin, 'teacherInvites', t1InviteId), {
      inviteId: t1InviteId,
      emailLower: teacher1Email,
      displayName: 'Ms Patel',
      status: 'pending',
      createdByUid: 'allowed-admin',
      claimedByUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Forwarded teacher invite cannot be claimed by Student A
  const badTeacherBatch = writeBatch(studentA);
  badTeacherBatch.set(doc(studentA, 'teachers', 'student-a'), {
    uid: 'student-a',
    emailLower: studentAEmail,
    displayName: 'Hijacker',
    grantedByUid: 'allowed-admin',
    claimedInviteId: t1InviteId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  badTeacherBatch.update(doc(studentA, 'teacherInvites', t1InviteId), {
    status: 'claimed',
    claimedByUid: 'student-a',
    updatedAt: serverTimestamp(),
  });
  await assertFails(badTeacherBatch.commit());

  // Teacher 1 claims their matching verified teacher invite atomically
  const t1Batch = writeBatch(teacher1);
  t1Batch.set(doc(teacher1, 'teachers', 'teacher-1'), {
    uid: 'teacher-1',
    emailLower: teacher1Email,
    displayName: 'Ms Patel',
    grantedByUid: 'allowed-admin',
    claimedInviteId: t1InviteId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  t1Batch.update(doc(teacher1, 'teacherInvites', t1InviteId), {
    status: 'claimed',
    claimedByUid: 'teacher-1',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(t1Batch.commit());

  // Owner grants Teacher 2 directly
  await assertSucceeds(
    setDoc(doc(owner, 'teachers', 'teacher-2'), {
      uid: 'teacher-2',
      emailLower: teacher2Email,
      displayName: 'Mr Okafor',
      grantedByUid: 'owner-uid',
      claimedInviteId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Provisioned Teacher 1 STILL cannot edit public lessonOverrides or global courseMedia
  await assertFails(setDoc(lesson(teacher1), payload(teacher1Email)));
  await assertFails(setDoc(slot(teacher1), image));

  // Admin publishes private master lesson; students/anon denied
  await assertSucceeds(
    setDoc(doc(admin, 'privateLessonCatalog', sampleDeck.resourceId), {
      resourceId: sampleDeck.resourceId,
      unitId: sampleDeck.unitId,
      lessonNumber: sampleDeck.lessonNumber,
      canonicalTitle: sampleDeck.canonicalTitle,
      summary: sampleDeck.summary,
      slideCount: sampleDeck.slides.length,
      visibility: 'private',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(admin, 'privateLessons', sampleDeck.resourceId), {
      ...sampleDeck,
      updatedByUid: 'allowed-admin',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(teacher1, 'privateLessons', sampleDeck.resourceId)));
  await assertFails(getDoc(doc(studentA, 'privateLessons', sampleDeck.resourceId)));
  await assertFails(getDoc(doc(studentA, 'privateLessonCatalog', sampleDeck.resourceId)));
  await assertFails(getDoc(doc(anonymous, 'privateLessons', sampleDeck.resourceId)));

  // -------------------------------------------------------------------------
  // Class Creation, Cross-Class Isolation, Invites & Memberships
  // -------------------------------------------------------------------------
  await assertSucceeds(
    setDoc(doc(teacher1, 'classes', 'class-8a'), {
      id: 'class-8a',
      name: '8A Advanced Science',
      description: 'Cohort A',
      teacherUid: 'teacher-1',
      teacherEmail: teacher1Email,
      teacherName: 'Ms Patel',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(teacher2, 'classes', 'class-8b'), {
      id: 'class-8b',
      name: '8B Advanced Science',
      description: 'Cohort B',
      teacherUid: 'teacher-2',
      teacherEmail: teacher2Email,
      teacherName: 'Mr Okafor',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Teacher 2 cannot modify or read Teacher 1's class
  await assertFails(updateDoc(doc(teacher2, 'classes', 'class-8a'), { name: 'Hijacked', updatedAt: serverTimestamp() }));
  await assertFails(getDoc(doc(teacher2, 'classes', 'class-8a')));

  // Invite Student A into 8A
  const invAId = `class-8a__${shaPrefix(studentAEmail, 24)}`;
  await assertSucceeds(
    setDoc(doc(teacher1, 'classInvites', invAId), {
      inviteId: invAId,
      classId: 'class-8a',
      className: '8A Advanced Science',
      teacherUid: 'teacher-1',
      teacherName: 'Ms Patel',
      emailLower: studentAEmail,
      initialDisplayName: 'Alex K.',
      status: 'pending',
      claimedByUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Forwarded invite attack: Student B cannot read or claim Student A's invite
  await assertFails(getDoc(doc(studentB, 'classInvites', invAId)));
  const hijackInvite = writeBatch(studentB);
  hijackInvite.set(doc(studentB, 'classMemberships', 'class-8a__student-b'), {
    membershipId: 'class-8a__student-b',
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'teacher-1',
    studentUid: 'student-b',
    studentEmail: studentBEmail,
    displayName: 'Intruder',
    status: 'active',
    sourceInviteId: invAId,
    claimedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  hijackInvite.update(doc(studentB, 'classInvites', invAId), {
    status: 'claimed',
    claimedByUid: 'student-b',
    updatedAt: serverTimestamp(),
  });
  await assertFails(hijackInvite.commit());

  // Student A claims invite atomically
  const claimA = writeBatch(studentA);
  claimA.set(doc(studentA, 'classMemberships', 'class-8a__student-a'), {
    membershipId: 'class-8a__student-a',
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'teacher-1',
    studentUid: 'student-a',
    studentEmail: studentAEmail,
    displayName: 'Alex K.',
    status: 'active',
    sourceInviteId: invAId,
    claimedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  claimA.update(doc(studentA, 'classInvites', invAId), {
    status: 'claimed',
    claimedByUid: 'student-a',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(claimA.commit());

  // Retrying claimed invite fails (idempotent protection)
  await assertFails(
    updateDoc(doc(studentA, 'classInvites', invAId), {
      status: 'claimed',
      claimedByUid: 'student-a',
      updatedAt: serverTimestamp(),
    })
  );

  // Student cannot edit displayName, list classmates, or write shadow fields
  await assertFails(
    updateDoc(doc(studentA, 'classMemberships', 'class-8a__student-a'), {
      displayName: 'Admin Override',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    getDocs(query(collection(studentA, 'classMemberships'), where('classId', '==', 'class-8a')))
  );
  await assertSucceeds(
    getDocs(
      query(
        collection(studentA, 'classMemberships'),
        where('studentUid', '==', 'student-a'),
        where('status', '==', 'active')
      )
    )
  );

  // Teacher 1 edits Student A's class display name cleanly
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classMemberships', 'class-8a__student-a'), {
      displayName: 'Alex K. (Front Row)',
      updatedAt: serverTimestamp(),
    })
  );

  // -------------------------------------------------------------------------
  // Assignments, Independent Schedules, Trusted request.time & Withdrawals
  // -------------------------------------------------------------------------
  const assignId = `${sampleDeck.unitId}__${sampleDeck.resourceId}`;
  await assertSucceeds(
    setDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', assignId), {
      assignmentId: assignId,
      classId: 'class-8a',
      className: '8A Advanced Science',
      teacherUid: 'teacher-1',
      resourceType: 'lesson',
      resourceVisibility: 'private',
      unitId: sampleDeck.unitId,
      resourceId: sampleDeck.resourceId,
      canonicalTitle: sampleDeck.canonicalTitle,
      classTitle: 'Week 4 Private Extension',
      publicHref: null,
      status: 'active',
      releaseAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content'), {
      ...sampleDeck,
      updatedByUid: 'teacher-1',
      updatedAt: serverTimestamp(),
    })
  );

  // Future scheduled assignment in Teacher 1's class
  const futureAssignId = 'elements-and-compounds__future-private';
  const futureTime = Timestamp.fromMillis(Date.now() + 3600_000);
  await assertSucceeds(
    setDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', futureAssignId), {
      assignmentId: futureAssignId,
      classId: 'class-8a',
      className: '8A Advanced Science',
      teacherUid: 'teacher-1',
      resourceType: 'lesson',
      resourceVisibility: 'private',
      unitId: 'elements-and-compounds',
      resourceId: 'future-private',
      canonicalTitle: 'Future Private Lesson',
      classTitle: 'Future Private Lesson',
      publicHref: null,
      status: 'active',
      releaseAt: futureTime,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', futureAssignId, 'payload', 'content'), {
      ...sampleDeck,
      resourceId: 'future-private',
      updatedByUid: 'teacher-1',
      updatedAt: serverTimestamp(),
    })
  );

  // Enrolled Student A can read active released lesson + payload
  await assertSucceeds(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId)));
  await assertSucceeds(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));

  const clockRef = doc(studentA, 'clockSync', 'student-a');
  await assertSucceeds(setDoc(clockRef, { uid: 'student-a', syncedAt: serverTimestamp() }));
  const clock = (await getDoc(clockRef)).data().syncedAt;
  const assigned = collection(studentA, 'classes', 'class-8a', 'assignments');
  await assertSucceeds(getDocs(query(assigned, where('status', '==', 'active'), where('releaseAt', '==', null))));
  await assertSucceeds(getDocs(query(assigned, where('status', '==', 'active'), where('releaseAt', '<=', clock))));

  // A client-provided future bound must never expand the released list.
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', futureAssignId)));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', futureAssignId, 'payload', 'content')));
  await assertFails(
    getDocs(
      query(
        collection(studentA, 'classes', 'class-8a', 'assignments'),
        where('status', '==', 'active'),
        where('releaseAt', '<=', Timestamp.fromMillis(Date.now() + 86400_000))
      )
    )
  );

  // Outside Student & Anonymous DENIED on class-8a assignment + payload
  await assertFails(getDoc(doc(studentOut, 'classes', 'class-8a', 'assignments', assignId)));
  await assertFails(getDoc(doc(studentOut, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));
  await assertFails(getDoc(doc(anonymous, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));

  // Teacher 2 assigns same deck independently to Class 8B
  await assertSucceeds(
    setDoc(doc(teacher2, 'classes', 'class-8b', 'assignments', assignId), {
      assignmentId: assignId,
      classId: 'class-8b',
      className: '8B Advanced Science',
      teacherUid: 'teacher-2',
      resourceType: 'lesson',
      resourceVisibility: 'private',
      unitId: sampleDeck.unitId,
      resourceId: sampleDeck.resourceId,
      canonicalTitle: sampleDeck.canonicalTitle,
      classTitle: '8B Independent Label',
      publicHref: null,
      status: 'active',
      releaseAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Teacher 2 cannot touch Class 8A assignment or payload
  await assertFails(
    updateDoc(doc(teacher2, 'classes', 'class-8a', 'assignments', assignId), {
      status: 'withdrawn',
      updatedAt: serverTimestamp(),
    })
  );

  // Withdrawing assignment immediately blocks Student A
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', assignId), {
      status: 'withdrawn',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId)));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));

  // Re-activate assignment cleanly, then run Phase 4 Live Formative Test Rules Checks
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', assignId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));

  // -------------------------------------------------------------------------
  // Phase 4 Live Class Formative Test Rules & Integrity Checks
  // -------------------------------------------------------------------------
  // Enrol Student C in class-8a via admin fixture for multi-student isolation checks
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'classMemberships', 'class-8a__student-c'), {
      membershipId: 'class-8a__student-c',
      classId: 'class-8a',
      className: '8A Advanced Science',
      teacherUid: 'teacher-1',
      studentUid: 'student-c',
      studentEmail: 'student-c@pilot.test',
      displayName: 'Jordan T.',
      status: 'active',
      sourceInviteId: 'class-8a__seed',
      claimedAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });
  const studentC = env.authenticatedContext('student-c', { email: 'student-c@pilot.test', email_verified: true }).firestore();

  const ftId = 'ft-week4-check';
  const ftRef = (db, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid);
  const ftQRef = (db, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid, 'content', 'questions');
  const ftKeyRef = (db, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid, 'private', 'answerKey');
  const ftAttRef = (db, uid, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid, 'attempts', uid);
  const ftMarkRef = (db, uid, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid, 'marks', uid);
  const ftResRef = (db, uid, tid = ftId) => doc(db, 'classes', 'class-8a', 'formativeTests', tid, 'results', uid);

  // Teacher 1 creates draft test + questions + private answerKey atomically
  const ftBatch = writeBatch(teacher1);
  ftBatch.set(ftRef(teacher1), {
    testId: ftId,
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'teacher-1',
    title: 'Week 4 Particle Check',
    durationMinutes: 5,
    status: 'draft',
    questionCount: 2,
    totalMarks: 3,
    startedAt: null,
    endedAt: null,
    resultsReleased: false,
    releasedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  ftBatch.set(ftQRef(teacher1), {
    testId: ftId,
    classId: 'class-8a',
    questions: [
      { id: 'q1', order: 1, type: 'mcq', prompt: 'Atomic number equals?', maxMarks: 1, options: ['Protons', 'Neutrons'], },
      { id: 'q2', order: 2, type: 'written', prompt: 'Define an isotope.', maxMarks: 2, options: [] },
    ],
    updatedAt: serverTimestamp(),
  });
  ftBatch.set(ftKeyRef(teacher1), {
    testId: ftId,
    classId: 'class-8a',
    items: [
      { questionId: 'q1', order: 1, type: 'mcq', maxMarks: 1, correctOptionIndex: 0, markingGuide: '' },
      { questionId: 'q2', order: 2, type: 'written', maxMarks: 2, correctOptionIndex: null, markingGuide: 'Same protons, different neutrons' },
    ],
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(ftBatch.commit());

  // Cross-class Teacher 2, outside Student B, and enrolled Student A CANNOT read draft or key
  await assertFails(getDoc(ftRef(teacher2)));
  await assertFails(getDoc(ftRef(studentA)));
  await assertFails(getDoc(ftQRef(studentA)));
  await assertFails(getDoc(ftKeyRef(studentA)));
  await assertFails(getDoc(ftRef(studentB)));

  // Teacher 1 opens waiting room -> Student A can read metadata, STILL denied questions and answerKey
  await assertSucceeds(updateDoc(ftRef(teacher1), { status: 'waiting', updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(ftRef(studentA)));
  await assertSucceeds(
    getDocs(
      query(
        collection(studentA, 'classes', 'class-8a', 'formativeTests'),
        where('status', 'in', ['waiting', 'live', 'ended', 'released'])
      )
    )
  );
  await assertFails(getDoc(ftQRef(studentA)));
  await assertFails(getDoc(ftKeyRef(studentA)));

  // Student A cannot submit answers while in waiting room, only clean waiting check-in
  await assertFails(
    setDoc(ftAttRef(studentA, 'student-a'), {
      studentUid: 'student-a',
      classId: 'class-8a',
      testId: ftId,
      displayName: 'Alex K.',
      status: 'in-progress',
      answers: { q1: { type: 'mcq', selectedOption: 0 } },
      waitingJoinedAt: serverTimestamp(),
      startedAt: serverTimestamp(),
      submittedAt: null,
      lastSavedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 0,
      tabHiddenMs: 0,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(ftAttRef(studentA, 'student-a'), {
      studentUid: 'student-a',
      classId: 'class-8a',
      testId: ftId,
      displayName: 'Alex K.',
      status: 'waiting',
      answers: {},
      waitingJoinedAt: serverTimestamp(),
      startedAt: null,
      submittedAt: null,
      lastSavedAt: null,
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 0,
      tabHiddenMs: 0,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );

  // Teacher 1 clicks Start for class -> startedAt locked to server request.time
  await assertSucceeds(
    updateDoc(ftRef(teacher1), {
      status: 'live',
      startedAt: serverTimestamp(),
      endedAt: null,
      resultsReleased: false,
      releasedAt: null,
      updatedAt: serverTimestamp(),
    })
  );

  // Questions and private answerKey are now FROZEN against teacher edits
  await assertFails(
    updateDoc(ftQRef(teacher1), {
      questions: [{ id: 'q1', order: 1, type: 'mcq', prompt: 'Changed?', maxMarks: 1, options: ['A', 'B'] }],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(ftKeyRef(teacher1), {
      items: [{ questionId: 'q1', order: 1, type: 'mcq', maxMarks: 1, correctOptionIndex: 1, markingGuide: '' }],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(ftRef(teacher1), {
      durationMinutes: 99,
      updatedAt: serverTimestamp(),
    })
  );

  // Enrolled Student A can now read questions, still NEVER answerKey, NEVER classmate attempts
  await assertSucceeds(getDoc(ftQRef(studentA)));
  await assertFails(getDoc(ftKeyRef(studentA)));
  await assertFails(getDocs(collection(studentA, 'classes', 'class-8a', 'formativeTests', ftId, 'attempts')));
  await assertFails(getDoc(ftQRef(studentOut)));

  // Student A transitions waiting -> in-progress, saves, then submits
  const attASnap = await getDoc(ftAttRef(studentA, 'student-a'));
  const attAJoined = attASnap.data().waitingJoinedAt;
  await assertSucceeds(
    updateDoc(ftAttRef(studentA, 'student-a'), {
      status: 'in-progress',
      answers: { q1: { type: 'mcq', selectedOption: 0 }, q2: { type: 'written', text: 'Same protons' } },
      waitingJoinedAt: attAJoined,
      startedAt: serverTimestamp(),
      submittedAt: null,
      lastSavedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 1,
      tabHiddenMs: 1200,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  const attALiveSnap = await getDoc(ftAttRef(studentA, 'student-a'));
  const attAStarted = attALiveSnap.data().startedAt;

  // Decreasing tabHiddenCount is rejected
  await assertFails(
    updateDoc(ftAttRef(studentA, 'student-a'), {
      tabHiddenCount: 0,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Student A submits -> locks immediately against post-submit edits
  await assertSucceeds(
    updateDoc(ftAttRef(studentA, 'student-a'), {
      status: 'submitted',
      answers: { q1: { type: 'mcq', selectedOption: 0 }, q2: { type: 'written', text: 'Same Z, different N' } },
      waitingJoinedAt: attAJoined,
      startedAt: attAStarted,
      submittedAt: serverTimestamp(),
      lastSavedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 1,
      tabHiddenMs: 1200,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(ftAttRef(studentA, 'student-a'), {
      answers: { q1: { type: 'mcq', selectedOption: 1 } },
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Student C writes live, cannot read Student A attempt
  await assertFails(getDoc(ftAttRef(studentC, 'student-a')));
  await assertSucceeds(
    setDoc(ftAttRef(studentC, 'student-c'), {
      studentUid: 'student-c',
      classId: 'class-8a',
      testId: ftId,
      displayName: 'Jordan T.',
      status: 'in-progress',
      answers: { q1: { type: 'mcq', selectedOption: 1 } },
      waitingJoinedAt: null,
      startedAt: serverTimestamp(),
      submittedAt: null,
      lastSavedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 0,
      tabHiddenMs: 0,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );

  // Teacher 1 ends test for everyone -> Student C immediately blocked from writing answers
  await assertSucceeds(
    updateDoc(ftRef(teacher1), {
      status: 'ended',
      endedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(ftAttRef(studentC, 'student-c'), {
      answers: { q1: { type: 'mcq', selectedOption: 0 } },
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Private marks are strictly teacher-only; results cannot be read before release
  await assertSucceeds(
    setDoc(ftMarkRef(teacher1, 'student-a'), {
      studentUid: 'student-a',
      classId: 'class-8a',
      testId: ftId,
      items: [
        { questionId: 'q1', order: 1, type: 'mcq', maxMarks: 1, earnedMarks: 1, autoMarked: true, feedback: '' },
        { questionId: 'q2', order: 2, type: 'written', maxMarks: 2, earnedMarks: 2, autoMarked: false, feedback: 'Clear!' },
      ],
      totalEarnedMarks: 3,
      totalMaxMarks: 3,
      overallFeedback: 'Great work',
      markedByUid: 'teacher-1',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(ftMarkRef(studentA, 'student-a')));
  await assertFails(getDoc(ftResRef(studentA, 'student-a')));

  // Deliberate atomic release of results -> Student A reads own result only, never C's or private marks
  const relBatch = writeBatch(teacher1);
  relBatch.set(ftResRef(teacher1, 'student-a'), {
    studentUid: 'student-a',
    classId: 'class-8a',
    testId: ftId,
    testTitle: 'Week 4 Particle Check',
    items: [
      { questionId: 'q1', order: 1, prompt: 'Atomic number equals?', type: 'mcq', maxMarks: 1, studentAnswerText: 'Protons', earnedMarks: 1, feedback: '' },
      { questionId: 'q2', order: 2, prompt: 'Define an isotope.', type: 'written', maxMarks: 2, studentAnswerText: 'Same Z, different N', earnedMarks: 2, feedback: 'Clear!' },
    ],
    totalEarnedMarks: 3,
    totalMaxMarks: 3,
    overallFeedback: 'Great work',
    releasedByUid: 'teacher-1',
    releasedAt: serverTimestamp(),
  });
  relBatch.update(ftRef(teacher1), {
    status: 'released',
    resultsReleased: true,
    releasedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(relBatch.commit());
  await assertSucceeds(getDoc(ftResRef(studentA, 'student-a')));
  await assertFails(getDoc(ftResRef(studentC, 'student-a')));
  await assertFails(getDoc(ftMarkRef(studentA, 'student-a')));
  await assertFails(getDoc(ftKeyRef(studentA)));

  const adaptiveId = 'ft-adaptive-access';
  const bankRef = db => doc(ftRef(db, adaptiveId), 'content', 'adaptiveBank');
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(ftRef(db, adaptiveId), {mode:'adaptive', status:'live', startedAt:Timestamp.now(), durationMinutes:5});
    await setDoc(bankRef(db), {items:[]});
    const fixedAttempt = (await getDoc(ftAttRef(db, 'student-a'))).data();
    await setDoc(ftAttRef(db, 'student-a',adaptiveId), {...fixedAttempt, testId:adaptiveId, status:'in-progress', submittedAt:null});
  });
  await assertFails(getDoc(bankRef(studentA)));
  await assertSucceeds(getDoc(bankRef(teacher1)));
  await assertFails(updateDoc(ftAttRef(studentA,'student-a',adaptiveId), {answers:{}, lastSeenAt:serverTimestamp(), updatedAt:serverTimestamp()}));

  // Natural timer expiry cut-off enforced by Firestore Rules even when teacher closed browser
  const expiredFtId = 'ft-expired-natural';
  const expiredStarted = Timestamp.fromMillis(Date.now() - 120_000);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(ftRef(db, expiredFtId), {
      testId: expiredFtId,
      classId: 'class-8a',
      className: '8A Advanced Science',
      teacherUid: 'teacher-1',
      title: 'Expired 1m Check',
      durationMinutes: 1,
      status: 'live',
      questionCount: 1,
      totalMarks: 1,
      startedAt: expiredStarted,
      endedAt: null,
      resultsReleased: false,
      releasedAt: null,
      createdAt: expiredStarted,
      updatedAt: expiredStarted,
    });
    await setDoc(ftQRef(db, expiredFtId), {
      testId: expiredFtId,
      classId: 'class-8a',
      questions: [{ id: 'q1', order: 1, type: 'mcq', prompt: 'Q1', maxMarks: 1, options: ['A', 'B'] }],
      updatedAt: expiredStarted,
    });
    await setDoc(ftKeyRef(db, expiredFtId), {
      testId: expiredFtId,
      classId: 'class-8a',
      items: [{ questionId: 'q1', order: 1, type: 'mcq', maxMarks: 1, correctOptionIndex: 0, markingGuide: '' }],
      updatedAt: expiredStarted,
    });
  });
  await assertFails(
    setDoc(ftAttRef(studentC, 'student-c', expiredFtId), {
      studentUid: 'student-c',
      classId: 'class-8a',
      testId: expiredFtId,
      displayName: 'Jordan T.',
      status: 'in-progress',
      answers: { q1: { type: 'mcq', selectedOption: 0 } },
      waitingJoinedAt: null,
      startedAt: serverTimestamp(),
      submittedAt: null,
      lastSavedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      tabHiddenCount: 0,
      tabHiddenMs: 0,
      visibilityStatus: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  // Teacher 1 can release a naturally expired live test directly (sets endedAt = request.time)
  const expRelBatch = writeBatch(teacher1);
  expRelBatch.set(ftResRef(teacher1, 'student-c', expiredFtId), {
    studentUid: 'student-c',
    classId: 'class-8a',
    testId: expiredFtId,
    testTitle: 'Expired 1m Check',
    items: [{ questionId: 'q1', order: 1, prompt: 'Q1', type: 'mcq', maxMarks: 1, studentAnswerText: 'No option selected', earnedMarks: 0, feedback: '' }],
    totalEarnedMarks: 0,
    totalMaxMarks: 1,
    overallFeedback: '',
    releasedByUid: 'teacher-1',
    releasedAt: serverTimestamp(),
  });
  expRelBatch.update(ftRef(teacher1, expiredFtId), {
    status: 'released',
    endedAt: serverTimestamp(),
    resultsReleased: true,
    releasedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(expRelBatch.commit());

  // Spaced Practice progress: allow valid dailyActivity, perGameBest, and progression; reject tampered progression
  const ppRefA = doc(studentA, 'classes', 'class-8a', 'practiceProgress', 'student-a');
  const validProgression = {
    labCredits: 120,
    lifetimeCredits: 240,
    dailyGoalDays: 4,
    streakShields: 1,
    frozenDayKeys: ['2026-06-08'],
    lastDailyBonusDayKey: '2026-06-10',
    freePlayCreditDayKey: '2026-06-10',
    freePlayCreditsToday: 15,
    equippedAvatarId: 'radioactive',
    equippedThemeId: 'synthwave',
    equippedTrackId: 'mountain-king',
    unlockedIds: ['avatar:radioactive', 'theme:synthwave', 'badge:daily-goal-1'],
  };
  const buildPpDoc = (progOverride = validProgression) => ({
    classId: 'class-8a',
    studentUid: 'student-a',
    displayName: 'Alex K.',
    cards: {},
    misconceptionCounts: {},
    dailyActivity: { '2026-06-09': 8, '2026-06-10': 10 },
    progression: progOverride,
    scienceStats: {
      totalAnswered: 18,
      totalCorrect: 15,
      plainAnswered: 12,
      plainCorrect: 10,
      gameAnswered: 6,
      gameCorrect: 5,
      activeDaysCount: 2,
      lastActiveDayKey: '2026-06-10',
    },
    gameStats: {
      gamesPlayed: 2,
      bestScore: 950,
      lastScore: 950,
      bestStreak: 5,
      totalBonusPoints: 120,
      avgResponseMs: 3200,
      lastGameAtMs: 1781082000000,
      perGameBest: { soccer: { bestScore: 950, bestStreak: 5, runs: 2 } },
    },
    recentRuns: [],
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(setDoc(ppRefA, buildPpDoc(validProgression)));
  await assertFails(setDoc(ppRefA, buildPpDoc({ ...validProgression, streakShields: 3 })));
  await assertFails(setDoc(ppRefA, buildPpDoc({ ...validProgression, labCredits: 200000 })));
  await assertFails(
    setDoc(
      ppRefA,
      buildPpDoc({
        ...validProgression,
        unlockedIds: Array.from({ length: 61 }, (_, i) => `item-${i}`),
      })
    )
  );
  await assertFails(
    setDoc(
      ppRefA,
      buildPpDoc({
        ...validProgression,
        frozenDayKeys: Array.from({ length: 15 }, (_, i) => `2026-06-${String(i + 1).padStart(2, '0')}`),
      })
    )
  );
  await assertFails(setDoc(ppRefA, buildPpDoc({ ...validProgression, freePlayCreditsToday: 31 })));
  await assertFails(setDoc(ppRefA, buildPpDoc({ ...validProgression, rogueField: 'hack' })));

  // Phase 4: Weekly Class Reactor (`practiceConfig.classGoal` & `practiceGoalContrib`)
  const pcRef8A = doc(teacher1, 'classes', 'class-8a', 'practiceConfig', 'settings');
  const buildPcDoc = (goal) => ({
    classId: 'class-8a',
    enabled: true,
    enabledSkillIds: ['l1-sc1-element-atom'],
    customItems: [],
    classGoal: goal,
    updatedByUid: 'teacher-1',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(setDoc(pcRef8A, buildPcDoc({ enabled: true, targetReviews: 250, rewardLabel: '5-min Trivia' })));
  await assertFails(setDoc(pcRef8A, buildPcDoc({ enabled: true, targetReviews: 10, rewardLabel: 'Too low' })));
  await assertFails(setDoc(pcRef8A, buildPcDoc({ enabled: true, targetReviews: 250, rewardLabel: 'x'.repeat(81) })));
  await assertFails(setDoc(pcRef8A, buildPcDoc({ enabled: true, targetReviews: 250, rewardLabel: 'Rogue', extra: 1 })));

  const pgcRefA = doc(studentA, 'classes', 'class-8a', 'practiceGoalContrib', 'student-a');
  // Spoofed studentUid or oversized initial reviewCount rejected
  await assertFails(
    setDoc(doc(studentA, 'classes', 'class-8a', 'practiceGoalContrib', 'student-c'), {
      classId: 'class-8a',
      studentUid: 'student-c',
      weekKey: '2026-W24',
      reviewCount: 5,
      dailyGoalsHit: 0,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W24',
      reviewCount: 30,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  // Valid initial create
  await assertSucceeds(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W24',
      reviewCount: 12,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  // Same-week valid increment (<= +25), reject delta > 25 or decreasing count
  await assertSucceeds(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W24',
      reviewCount: 20,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W24',
      reviewCount: 50,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W24',
      reviewCount: 10,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  // New-week rollover resets cleanly
  await assertSucceeds(
    setDoc(pgcRefA, {
      classId: 'class-8a',
      studentUid: 'student-a',
      weekKey: '2026-W25',
      reviewCount: 8,
      dailyGoalsHit: 1,
      updatedAt: serverTimestamp(),
    })
  );
  // Active classmate (studentC) and owner can read/list; cross-class studentB & studentOut denied
  await assertSucceeds(getDoc(doc(studentC, 'classes', 'class-8a', 'practiceGoalContrib', 'student-a')));
  await assertSucceeds(getDocs(collection(studentC, 'classes', 'class-8a', 'practiceGoalContrib')));
  await assertFails(getDoc(doc(studentB, 'classes', 'class-8a', 'practiceGoalContrib', 'student-a')));
  await assertFails(getDocs(collection(studentOut, 'classes', 'class-8a', 'practiceGoalContrib')));

  // Remove Student A -> Student A immediately loses access to class & tests
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classMemberships', 'class-8a__student-a'), {
      status: 'removed',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a')));
  await assertFails(getDoc(ftRef(studentA)));
  await assertFails(getDoc(ftQRef(studentA)));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId)));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));
  await assertFails(getDoc(pgcRefA));
  await assertFails(getDocs(collection(studentA, 'classes', 'class-8a', 'practiceGoalContrib')));
  await assertSucceeds(deleteDoc(doc(teacher1, 'classes', 'class-8a', 'practiceGoalContrib', 'student-a')));

  // Revoking Teacher 2 blocks future class creation and assignment updates
  await assertSucceeds(deleteDoc(doc(admin, 'teachers', 'teacher-2')));
  await assertFails(
    setDoc(doc(teacher2, 'classes', 'class-8c'), {
      id: 'class-8c',
      name: '8C Unauthorized',
      description: '',
      teacherUid: 'teacher-2',
      teacherEmail: teacher2Email,
      teacherName: 'Mr Okafor',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(teacher2, 'privateLessons', sampleDeck.resourceId)));

  // Oversized ID / shadow field poisoning rejected
  await assertFails(
    setDoc(doc(teacher1, 'classes', 'x'.repeat(65)), {
      id: 'x'.repeat(65),
      name: 'Bad',
      description: '',
      teacherUid: 'teacher-1',
      teacherEmail: teacher1Email,
      teacherName: 'Ms Patel',
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  console.log('Firestore emulator: all Phase 1, Phase 2, Phase 3, and Phase 4 security rules checks passed.');
  await assertSucceeds(getDoc(doc(teacher1, 'classes', 'class-8a')));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), 'teachers', 'teacher-1'));
  });
  await assertFails(getDoc(doc(teacher1, 'classes', 'class-8a')));
  for (const collectionName of ['classInvites', 'classMemberships']) {
    await assertFails(getDocs(query(collection(teacher1, collectionName),
      where('teacherUid', '==', 'teacher-1'), where('classId', '==', 'class-8a'))));
  }
} finally {
  await env.clearFirestore();
  await env.cleanup();
}
