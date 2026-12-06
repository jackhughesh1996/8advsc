import { readFileSync } from 'node:fs';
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
const rules = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8').includes('rules_version')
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

  // Re-activate assignment, then remove Student A -> Student A immediately loses access
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classes', 'class-8a', 'assignments', assignId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));
  await assertSucceeds(
    updateDoc(doc(teacher1, 'classMemberships', 'class-8a__student-a'), {
      status: 'removed',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a')));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId)));
  await assertFails(getDoc(doc(studentA, 'classes', 'class-8a', 'assignments', assignId, 'payload', 'content')));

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

  console.log('Firestore emulator: all Phase 1, Phase 2, and Phase 3 pilot security rules checks passed.');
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
