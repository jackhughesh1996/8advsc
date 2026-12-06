import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

// Never execute against the live classroom project.
const projectId = 'demo-elements-compounds';
if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('This test requires a local Firestore emulator.');
}
const rules = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });
const teacherEmail = 'jackhughes.h@gmail.com';
const teacher = env.authenticatedContext('teacher', { email: teacherEmail, email_verified: true }).firestore();
const unverified = env.authenticatedContext('unverified', { email: teacherEmail, email_verified: false }).firestore();
const studentEmail = 'student@example.test';
const student = env.authenticatedContext('student', { email: studentEmail, email_verified: true }).firestore();
const adminEmail = 'admin@example.test';
const admin = env.authenticatedContext('allowed-admin', { email: adminEmail, email_verified: true }).firestore();
const anonymous = env.unauthenticatedContext().firestore();
const lessonId = 'what-is-an-element';
const lesson = db => doc(db, 'lessonOverrides', lessonId);
const payload = (email, blocks = { 'title-success-criteria:what-is-an-element': 'Teacher correction' }) => ({
  lessonId, blocks, updatedBy: email, updatedAt: serverTimestamp(),
});

try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', 'allowed-admin'), { enabled: true });
    await setDoc(doc(db, 'private', 'document'), { private: true });
  });

  const slot = db => doc(db, 'courseMedia/elements-and-compounds/decks/what-is-an-element/slides/example');
  const image = {kind:'image', layout:'below', src:'https://example.org/diagram.png', alt:'Labelled atom', caption:''};
  await assertSucceeds(setDoc(slot(teacher), image));
  await assertSucceeds(getDoc(slot(anonymous)));
  await assertFails(setDoc(slot(student), image));
  await assertFails(setDoc(slot(anonymous), {kind:'removed'}));
  await assertFails(setDoc(slot(teacher), {...image, src:'javascript:void(0)'}));
  await assertSucceeds(setDoc(slot(admin), {kind:'removed'}));

  // Anonymous and signed-in students may read a valid document, but not list overrides.
  await assertSucceeds(setDoc(lesson(teacher), payload(teacherEmail)));
  const published = await assertSucceeds(getDoc(lesson(anonymous)));
  assert.equal(published.data().blocks['title-success-criteria:what-is-an-element'], 'Teacher correction');
  await assertSucceeds(getDoc(lesson(student)));
  await assertFails(getDocs(collection(anonymous, 'lessonOverrides')));
  await assertFails(getDocs(collection(student, 'lessonOverrides')));
  await assertFails(getDoc(doc(anonymous, 'lessonOverrides', 'INVALID')));
  await assertFails(getDoc(doc(anonymous, 'private', 'document')));

  // Unauthorized or unverified clients may neither publish nor reset.
  for (const [db, email] of [[student, studentEmail], [unverified, teacherEmail]]) {
    await assertFails(setDoc(lesson(db), payload(email)));
    await assertFails(updateDoc(lesson(db), { blocks: {}, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(lesson(db)));
  }
  await assertFails(setDoc(lesson(anonymous), payload(studentEmail)));
  await assertFails(deleteDoc(lesson(anonymous)));

  // Valid teacher writes, schema constraints and legacy-compatible empty overrides.
  await assertFails(setDoc(lesson(teacher), { ...payload(teacherEmail), lessonId: 'other-lesson' }));
  await assertFails(setDoc(lesson(teacher), payload(studentEmail)));
  await assertFails(setDoc(lesson(teacher), { ...payload(teacherEmail), extra: true }));
  await assertFails(setDoc(lesson(teacher), payload(teacherEmail, Object.fromEntries(Array.from({ length: 151 }, (_, i) => ['block-' + i, 'text'])))));
  await assertSucceeds(setDoc(lesson(teacher), payload(teacherEmail, {})));
  assert.deepEqual((await getDoc(lesson(anonymous))).data().blocks, {});

  // Allowlisted teacher accounts and self-only access to the allowlist.
  await assertSucceeds(getDoc(doc(admin, 'admins', 'allowed-admin')));
  await assertFails(getDoc(doc(student, 'admins', 'allowed-admin')));
  await assertFails(setDoc(doc(student, 'admins', 'student'), { enabled: true }));
  await assertSucceeds(setDoc(lesson(admin), payload(adminEmail)));
  await assertSucceeds(deleteDoc(lesson(teacher)));
  assert.equal((await getDoc(lesson(anonymous))).exists(), false);
  console.log('Firestore emulator: published reads, teacher writes, reset, deny-by-default and allowlist checks passed.');
} finally {
  await env.cleanup();
}
