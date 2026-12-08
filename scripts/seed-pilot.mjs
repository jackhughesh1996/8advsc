/**
 * Repeatable Pilot Emulator Seeder
 * Usage:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed-pilot.mjs
 */
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { PILOT_PRIVATE_LESSON_FIXTURE } from './pilot-seed-data.mjs';

const loopback = /^(?:127\.0\.0\.1|localhost):\d+$/;
if (![process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST]
  .every((host) => loopback.test(host || ''))) {
  throw new Error('Both Firebase emulators must be on loopback.');
}
const app = initializeApp({ projectId: 'demo-elements-compounds' });
const db = getFirestore(app);
const auth = getAuth(app);
const doc = (database, ...path) => database.doc(path.join('/'));
const setDoc = (ref, data) => ref.set(data);

async function seedUsers() {
  const accounts = {
    'pilot-admin': 'admin',
    'pilot-adaptive-worker': 'adaptive-worker',
    'pilot-teacher-1': 'teacher1',
    'pilot-teacher-2': 'teacher2',
    'pilot-student-a': 'student-a',
    'pilot-student-b': 'student-b',
    'pilot-student-d': 'student-d',
    'pilot-student-c': 'student-c',
  };
  for (const [uid, name] of Object.entries(accounts)) {
    const account = { email: name + '@pilot.test', password: 'Pilot-only-2026', emailVerified: true };
    try {
      await auth.createUser({ uid, ...account });
    } catch (error) {
      if (error.code !== 'auth/uid-already-exists') throw error;
      await auth.updateUser(uid, account);
    }
  }
}

function hashPrefix(text, len) {
  return createHash('sha256').update(text.trim().toLowerCase()).digest('hex').slice(0, len);
}

const now = Timestamp.now();
const future = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);

async function main() {
  await seedUsers();
  await setDoc(doc(db, 'adaptiveServiceAccounts', 'pilot-adaptive-worker'), {});
  await setDoc(doc(db, 'adaptiveService', 'settings'), { endpoint: 'http://127.0.0.1:4176/adaptive-turn' });
  // 1. Seed Admin, Teachers, Classes
  await setDoc(doc(db, 'admins', 'pilot-admin'), { email: 'admin@pilot.test' });
  await setDoc(doc(db, 'teachers', 'pilot-teacher-1'), {
    uid: 'pilot-teacher-1',
    emailLower: 'teacher1@pilot.test',
    displayName: 'Ms Patel',
    grantedByUid: 'pilot-admin',
    claimedInviteId: null,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'teachers', 'pilot-teacher-2'), {
    uid: 'pilot-teacher-2',
    emailLower: 'teacher2@pilot.test',
    displayName: 'Mr Okafor',
    grantedByUid: 'pilot-admin',
    claimedInviteId: null,
    createdAt: now,
    updatedAt: now,
  });

  // 2. Seed Private Master Catalogue + Deck
  await setDoc(doc(db, 'privateLessonCatalog', PILOT_PRIVATE_LESSON_FIXTURE.resourceId), {
    resourceId: PILOT_PRIVATE_LESSON_FIXTURE.resourceId,
    unitId: PILOT_PRIVATE_LESSON_FIXTURE.unitId,
    lessonNumber: PILOT_PRIVATE_LESSON_FIXTURE.lessonNumber,
    canonicalTitle: PILOT_PRIVATE_LESSON_FIXTURE.canonicalTitle,
    summary: PILOT_PRIVATE_LESSON_FIXTURE.summary,
    slideCount: PILOT_PRIVATE_LESSON_FIXTURE.slides.length,
    visibility: 'private',
    updatedAt: now,
  });
  await setDoc(doc(db, 'privateLessons', PILOT_PRIVATE_LESSON_FIXTURE.resourceId), {
    ...PILOT_PRIVATE_LESSON_FIXTURE,
    updatedByUid: 'pilot-admin',
    updatedAt: now,
  });

  // 3. Seed Classes (8A taught by Teacher 1, 8B taught by Teacher 2)
  await setDoc(doc(db, 'classes', 'class-8a'), {
    id: 'class-8a',
    name: '8A Advanced Science',
    description: 'Pilot Cohort A',
    teacherUid: 'pilot-teacher-1',
    teacherEmail: 'teacher1@pilot.test',
    teacherName: 'Ms Patel',
    archived: false,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classes', 'class-8b'), {
    id: 'class-8b',
    name: '8B Advanced Science',
    description: 'Pilot Cohort B',
    teacherUid: 'pilot-teacher-2',
    teacherEmail: 'teacher2@pilot.test',
    teacherName: 'Mr Okafor',
    archived: false,
    createdAt: now,
    updatedAt: now,
  });

  // 4. Seed Student Memberships & Invites
  const invAId = `class-8a__${hashPrefix('student-a@pilot.test', 24)}`;
  await setDoc(doc(db, 'classInvites', invAId), {
    inviteId: invAId,
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'pilot-teacher-1',
    teacherName: 'Ms Patel',
    emailLower: 'student-a@pilot.test',
    initialDisplayName: 'Alex K.',
    status: 'claimed',
    claimedByUid: 'pilot-student-a',
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classMemberships', 'class-8a__pilot-student-a'), {
    membershipId: 'class-8a__pilot-student-a',
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'pilot-teacher-1',
    studentUid: 'pilot-student-a',
    studentEmail: 'student-a@pilot.test',
    displayName: 'Alex K. (8A)',
    status: 'active',
    sourceInviteId: invAId,
    claimedAt: now,
    updatedAt: now,
  });

  for (const [name, displayName] of [['student-b','Samira R. (8B)'],['student-d','Robin D. (8B)']]) {
    const email = name+'@pilot.test';
    const uid = 'pilot-'+name;
    const membershipId = 'class-8b__'+uid;
    const invBId = `class-8b__${hashPrefix(email, 24)}`;
    await setDoc(doc(db, 'classInvites', invBId), {
      inviteId: invBId,
      classId: 'class-8b',
      className: '8B Advanced Science',
      teacherUid: 'pilot-teacher-2',
      teacherName: 'Mr Okafor',
      emailLower: email,
      initialDisplayName: displayName,
      status: 'claimed',
      claimedByUid: uid,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, 'classMemberships', membershipId), {
      membershipId: membershipId,
      classId: 'class-8b',
      className: '8B Advanced Science',
      teacherUid: 'pilot-teacher-2',
      studentUid: uid,
      studentEmail: email,
      displayName: displayName,
      status: 'active',
      sourceInviteId: invBId,
      claimedAt: now,
      updatedAt: now,
    });
  }

  const invCId = `class-8a__${hashPrefix('student-c@pilot.test', 24)}`;
  await setDoc(doc(db, 'classInvites', invCId), {
    inviteId: invCId,
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'pilot-teacher-1',
    teacherName: 'Ms Patel',
    emailLower: 'student-c@pilot.test',
    initialDisplayName: 'Jordan T.',
    status: 'claimed',
    claimedByUid: 'pilot-student-c',
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classMemberships', 'class-8a__pilot-student-c'), {
    membershipId: 'class-8a__pilot-student-c',
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'pilot-teacher-1',
    studentUid: 'pilot-student-c',
    studentEmail: 'student-c@pilot.test',
    displayName: 'Jordan T. (8A)',
    status: 'active',
    sourceInviteId: invCId,
    claimedAt: now,
    updatedAt: now,
  });

  // 5. Seed Independent Assignments Across Classes (Active vs Future Scheduled)
  const privAssignId = `${PILOT_PRIVATE_LESSON_FIXTURE.unitId}__${PILOT_PRIVATE_LESSON_FIXTURE.resourceId}`;
  await setDoc(doc(db, 'classes', 'class-8a', 'assignments', privAssignId), {
    assignmentId: privAssignId,
    classId: 'class-8a',
    className: '8A Advanced Science',
    teacherUid: 'pilot-teacher-1',
    resourceType: 'lesson',
    resourceVisibility: 'private',
    unitId: PILOT_PRIVATE_LESSON_FIXTURE.unitId,
    resourceId: PILOT_PRIVATE_LESSON_FIXTURE.resourceId,
    canonicalTitle: PILOT_PRIVATE_LESSON_FIXTURE.canonicalTitle,
    classTitle: 'Week 4 Extension: Isotopes & Ions',
    publicHref: null,
    status: 'active',
    releaseAt: null,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classes', 'class-8a', 'assignments', privAssignId, 'payload', 'content'), {
    ...PILOT_PRIVATE_LESSON_FIXTURE,
    updatedByUid: 'pilot-teacher-1',
    updatedAt: now,
  });

  await setDoc(doc(db, 'classes', 'class-8b', 'assignments', privAssignId), {
    assignmentId: privAssignId,
    classId: 'class-8b',
    className: '8B Advanced Science',
    teacherUid: 'pilot-teacher-2',
    resourceType: 'lesson',
    resourceVisibility: 'private',
    unitId: PILOT_PRIVATE_LESSON_FIXTURE.unitId,
    resourceId: PILOT_PRIVATE_LESSON_FIXTURE.resourceId,
    canonicalTitle: PILOT_PRIVATE_LESSON_FIXTURE.canonicalTitle,
    classTitle: 'Term 3 Preview: Isotopes & Ions',
    publicHref: null,
    status: 'active',
    releaseAt: future,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classes', 'class-8b', 'assignments', privAssignId, 'payload', 'content'), {
    ...PILOT_PRIVATE_LESSON_FIXTURE,
    updatedByUid: 'pilot-teacher-2',
    updatedAt: now,
  });

  console.log('Seeded Phase 3 pilot emulator data cleanly.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
