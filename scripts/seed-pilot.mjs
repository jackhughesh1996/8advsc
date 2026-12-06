/**
 * Repeatable Pilot Emulator Seeder
 * Usage:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed-pilot.mjs
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { PILOT_PRIVATE_LESSON_FIXTURE } from './pilot-seed-data.mjs';

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(emulatorHost)) {
  throw new Error('Refusing to seed without FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> set.');
}

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const [host, portStr] = emulatorHost.split(':');
const app = initializeApp({ projectId: config.projectId || 'demo-elements-compounds' });
const db = getFirestore(app);
connectFirestoreEmulator(db, host, Number.parseInt(portStr, 10));

function hashPrefix(text, len) {
  return createHash('sha256').update(text.trim().toLowerCase()).digest('hex').slice(0, len);
}

const now = Timestamp.now();
const future = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);

async function main() {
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

  const invBId = `class-8b__${hashPrefix('student-b@pilot.test', 24)}`;
  await setDoc(doc(db, 'classInvites', invBId), {
    inviteId: invBId,
    classId: 'class-8b',
    className: '8B Advanced Science',
    teacherUid: 'pilot-teacher-2',
    teacherName: 'Mr Okafor',
    emailLower: 'student-b@pilot.test',
    initialDisplayName: 'Samira R.',
    status: 'claimed',
    claimedByUid: 'pilot-student-b',
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'classMemberships', 'class-8b__pilot-student-b'), {
    membershipId: 'class-8b__pilot-student-b',
    classId: 'class-8b',
    className: '8B Advanced Science',
    teacherUid: 'pilot-teacher-2',
    studentUid: 'pilot-student-b',
    studentEmail: 'student-b@pilot.test',
    displayName: 'Samira R. (8B)',
    status: 'active',
    sourceInviteId: invBId,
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
