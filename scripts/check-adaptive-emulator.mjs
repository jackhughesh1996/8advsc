import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const projectId = 'demo-elements-compounds';
for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  assert.match(process.env[name] || '', /^(localhost|127\.0\.0\.1):\d+$/);
}
const db = getFirestore(initializeApp({ projectId }));
const classId = 'class-8a';
const testId = 'adaptive-emulator-check';
const ref = db.doc('classes/' + classId + '/formativeTests/' + testId);
const bank = {
  microSkills: [{ skillId: 'particles', label: 'Particles' }],
  misconceptions: {},
  items: [
    {
      itemId: 'charge',
      kind: 'static_mcq',
      skillId: 'particles',
      tier: 1,
      prompt: 'Positive particle?',
      options: ['Proton', 'Electron'],
      correctOptionIndex: 0,
      shuffleOptions: false,
    },
    {
      itemId: 'explain',
      kind: 'written_synthesis',
      skillId: 'particles',
      tier: 3,
      prompt: 'Explain your answer.',
      maxMarks: 2,
    },
  ],
};
const test = {
  classId,
  testId,
  mode: 'adaptive',
  status: 'live',
  startedAt: Timestamp.now(),
  durationMinutes: 10,
  adaptiveConfig: { minAutoGateForWritten: 1 },
};
const uid = 'pilot-student-a';
const attemptRef = ref.collection('attempts').doc(uid);
async function token(name) {
  const url =
    'http://' +
    process.env.FIREBASE_AUTH_EMULATOR_HOST +
    '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local';
  const result = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: name + '@pilot.test',
      password: 'Pilot-only-2026',
      returnSecureToken: true,
    }),
  });
  assert.equal(result.status, 200);
  return (await result.json()).idToken;
}
async function call(idToken, command, status = 200) {
  const res = await fetch('http://127.0.0.1:5001/' + projectId + '/us-central1/adaptiveTurn', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { classId, testId, ...command } }),
  });
  assert.equal(res.status, status, await res.text());
}
try {
  await ref.set(test);
  await ref.collection('content').doc('adaptiveBank').set(bank);
  const student = await token('student-a');
  await call(await token('student-b'), { action: 'start' }, 403);
  await call(student, { action: 'start' });
  const turn = (await attemptRef.get()).data().adaptive.activeTurn;
  assert.equal(turn.evalMeta, undefined);
  assert.equal(turn.variantKey, undefined);
  await call(student, { action: 'advance', turnIndex: 1, response: { selectedOption: 1 } });
  let saved = (await attemptRef.get()).data().adaptive;
  assert.equal(saved.turnHistory[0].isCorrect, false);
  assert.equal(saved.activeTurn.itemId, 'explain');
  await call(student, { action: 'advance', turnIndex: 1, response: { selectedOption: 1 } });
  await call(student, { action: 'draft', turnIndex: 2, response: { text: 'Saved before cutoff' } });
  await call(student, { action: 'presence' });
  await ref.update({ status: 'ended' });
  await call(student, { action: 'advance', turnIndex: 2, response: { text: 'late' } }, 403);
  saved = (await attemptRef.get()).data().adaptive;
  assert.equal(saved.activeTurn.draftResponse.text, 'Saved before cutoff');
  await ref.update({ status: 'live', startedAt: Timestamp.fromMillis(Date.now() - 700000) });
  await call(student, { action: 'draft', turnIndex: 2, response: { text: 'expired' } }, 403);
  console.log('Adaptive callable checks passed.');
} finally {
  await db.recursiveDelete(ref);
  await db.terminate();
}
