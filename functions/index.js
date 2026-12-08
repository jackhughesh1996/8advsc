import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { advanceSession } from './session.js';
initializeApp();
export const adaptiveTurn = onCall(async ({ auth, data }) => {
  if (!auth?.token.email_verified) throw new HttpsError('permission-denied', 'Verified sign-in required.');
  const { classId, testId, action } = data;
  if (
    ![classId, testId].every((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(id)) ||
    !['start', 'advance', 'draft', 'presence'].includes(action)
  )
    throw new HttpsError('invalid-argument', 'Invalid test action.');
  const db = process.env.FUNCTIONS_EMULATOR
    ? getFirestore()
    : getFirestore('ai-studio-elementsandcompo-2127b7e1-3959-4d9a-8010-1a4a876e5e8c');
  const uid = auth.uid;
  const ref = db.doc('classes/' + classId + '/formativeTests/' + testId);
  const attemptRef = ref.collection('attempts').doc(uid);
  await db.runTransaction(async (tx) => {
    const [membership, session, snapshot] = await tx.getAll(
      db.doc('classMemberships/' + classId + '__' + uid),
      ref,
      attemptRef,
    );
    const member = membership.data(),
      test = session.data(),
      attempt = snapshot.data();
    const remainingMs =
      (test?.startedAt?.toMillis() || 0) + (test?.durationMinutes || 0) * 60000 - Date.now();
    if (
      member?.status !== 'active' ||
      test?.mode !== 'adaptive' ||
      test.status !== 'live' ||
      remainingMs <= 0 ||
      attempt?.status === 'submitted'
    )
      throw new HttpsError('permission-denied', 'Session closed or unavailable.');
    const stamp = FieldValue.serverTimestamp();
    const presence = {
      updatedAt: stamp,
      lastSeenAt: stamp,
      visibilityStatus: ['active', 'hidden', 'unknown'].includes(data.visibilityStatus)
        ? data.visibilityStatus
        : 'unknown',
    };
    for (const [key, max] of [
      ['tabHiddenCount', 10000],
      ['tabHiddenMs', 86400000],
    ]) {
      presence[key] = Math.max(
        attempt?.[key] || 0,
        Math.min(max, Math.max(0, Math.floor(Number(data[key]) || 0))),
      );
    }
    if (action === 'presence' && attempt?.adaptive) {
      tx.update(attemptRef, presence);
      return;
    }
    const bank = (await tx.get(ref.collection('content').doc('adaptiveBank'))).data();
    if (!bank) throw new HttpsError('failed-precondition', 'Teacher must save a question bank.');
    let adaptive;
    try {
      adaptive = advanceSession({ test, bank, uid, attempt, command: data, remainingMs });
    } catch (error) {
      throw new HttpsError('failed-precondition', error.message);
    }
    tx.set(attemptRef, {
      ...presence,
      studentUid: uid,
      classId,
      testId,
      displayName: member.displayName || 'Student',
      status: 'in-progress',
      answers: attempt?.answers || {},
      adaptive,
      waitingJoinedAt: attempt?.waitingJoinedAt || null,
      startedAt: attempt?.startedAt || stamp,
      submittedAt: null,
      lastSavedAt: ['draft', 'advance'].includes(action) ? stamp : attempt?.lastSavedAt || null,
    });
  });
  return { ok: true };
});
