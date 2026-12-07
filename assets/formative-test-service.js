import { toDateValue } from './pilot-time.js';
import { syncServerClock } from './pilot-service.js';

let storePromise = null;
async function getStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

export function isPermissionOrCutoffError(err) {
  const code = String(err?.code || err?.message || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    code.includes('permission_denied') ||
    code.includes('missing or insufficient permissions')
  );
}

export function makeFormativeTestId(title) {
  const base = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = crypto.getRandomValues(new Uint8Array(4));
  const suffix = Array.from(rand)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `ft-${base || 'check'}-${suffix}`;
}

/**
 * Calibrate client monotonic timer against Firestore server request.time.
 * Immune to device clock offsets and mid-test local clock jumps.
 */
export async function calibrateServerClock(uid) {
  const t0 = Date.now();
  const perf0 = performance.now();
  const syncedAt = await syncServerClock(uid);
  const t1 = Date.now();
  const perf1 = performance.now();
  const serverMs = toDateValue(syncedAt)?.getTime();
  if (!serverMs) throw new Error('Could not verify server clock.');
  const wallMid = Math.round((t0 + t1) / 2);
  const perfAnchor = (perf0 + perf1) / 2;
  return {
    serverMs,
    perfAnchor,
    serverOffsetMs: serverMs - wallMid,
  };
}

export function estimateServerNowMs(clockState) {
  if (!clockState || typeof clockState.serverMs !== 'number') return Date.now();
  return Math.round(clockState.serverMs + Math.max(0, performance.now() - clockState.perfAnchor));
}

export function getTestDeadlineMs(test) {
  const startedMs = toDateValue(test?.startedAt)?.getTime();
  const durationMinutes = Number(test?.durationMinutes || 0);
  if (startedMs === null || startedMs === undefined || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return null;
  }
  return startedMs + durationMinutes * 60_000;
}

export function getEffectiveTestEndMs(test) {
  const deadlineMs = getTestDeadlineMs(test);
  const endedMs = toDateValue(test?.endedAt)?.getTime() ?? null;
  if (endedMs !== null && deadlineMs !== null) return Math.min(endedMs, deadlineMs);
  return endedMs ?? deadlineMs;
}

export function isTestEndedByClock(test, serverNowMs) {
  if (!test) return false;
  if (test.status === 'ended' || test.status === 'released') return true;
  if (test.status === 'live') {
    const deadlineMs = getTestDeadlineMs(test);
    return deadlineMs !== null && serverNowMs >= deadlineMs;
  }
  return false;
}

export function formatCountdownMmSs(remainingMs) {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatObservedAwayDuration(ms) {
  const totalSec = Math.max(0, Math.round(Number(ms || 0) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const rem = totalSec % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

/**
 * Validate and split authored questions into student-safe questions and teacher-only answer keys.
 */
export function normalizeAndSplitQuestions(rawQuestions) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw new Error('Add at least one question before saving.');
  }
  if (rawQuestions.length > 50) {
    throw new Error('Formative tests support up to 50 questions.');
  }

  const sanitizedQuestions = [];
  const answerKeyItems = [];
  let totalMarks = 0;

  rawQuestions.forEach((raw, idx) => {
    const order = idx + 1;
    const type = raw?.type === 'written' ? 'written' : 'mcq';
    const prompt = String(raw?.prompt || '').trim().slice(0, 1000);
    if (!prompt) {
      throw new Error(`Question ${order} requires prompt text.`);
    }

    const maxMarks = Number.parseInt(String(raw?.maxMarks ?? 1), 10);
    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 50) {
      throw new Error(`Question ${order} marks must be a whole number from 1 to 50.`);
    }

    const rawId = String(raw?.id || '').trim();
    const id = /^[a-zA-Z0-9_-]{1,32}$/.test(rawId) ? rawId : `q${order}`;

    let options = [];
    let correctOptionIndex = null;
    if (type === 'mcq') {
      const cleaned = Array.isArray(raw?.options)
        ? raw.options.map((opt) => String(opt || '').trim().slice(0, 300)).filter(Boolean)
        : [];
      if (cleaned.length < 2 || cleaned.length > 6) {
        throw new Error(`Question ${order} (multiple choice) needs 2 to 6 non-empty answer options.`);
      }
      const chosen = Number.parseInt(String(raw?.correctOptionIndex ?? 0), 10);
      if (!Number.isInteger(chosen) || chosen < 0 || chosen >= cleaned.length) {
        throw new Error(`Question ${order} needs one valid correct answer option selected.`);
      }
      options = cleaned;
      correctOptionIndex = chosen;
    }

    const markingGuide = String(raw?.markingGuide || '').trim().slice(0, 500);
    totalMarks += maxMarks;

    sanitizedQuestions.push({
      id,
      order,
      type,
      prompt,
      maxMarks,
      options,
    });

    answerKeyItems.push({
      questionId: id,
      order,
      type,
      maxMarks,
      correctOptionIndex,
      markingGuide,
    });
  });

  return {
    sanitizedQuestions,
    answerKeyItems,
    questionCount: sanitizedQuestions.length,
    totalMarks,
  };
}

/* ==========================================================================
   Teacher Formative Test Authoring, Live Session & Marking Operations
   ========================================================================== */

export function subscribeClassFormativeTests(classId, onData, onError) {
  let active = true;
  let unsub = null;

  getStore()
    .then((store) => {
      if (!active || !classId) return;
      const q = store.query(
        store.collection(store.db, 'classes', classId, 'formativeTests'),
        store.limit(50)
      );
      unsub = store.onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => {
              const aMs = toDateValue(a.updatedAt)?.getTime() ?? toDateValue(a.createdAt)?.getTime() ?? 0;
              const bMs = toDateValue(b.updatedAt)?.getTime() ?? toDateValue(b.createdAt)?.getTime() ?? 0;
              return bMs - aMs;
            });
          onData(items);
        },
        (err) => {
          if (active) onError?.(err);
        }
      );
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    if (typeof unsub === 'function') unsub();
  };
}

export function subscribeClassRosterMemberships(classId, teacherUid, isAdmin, onData, onError) {
  let active = true;
  let unsub = null;

  getStore()
    .then((store) => {
      if (!active || !classId) return;
      const q = isAdmin
        ? store.query(
            store.collection(store.db, 'classMemberships'),
            store.where('classId', '==', classId),
            store.limit(150)
          )
        : store.query(
            store.collection(store.db, 'classMemberships'),
            store.where('teacherUid', '==', teacherUid),
            store.where('classId', '==', classId),
            store.limit(150)
          );
      unsub = store.onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        },
        (err) => {
          if (active) onError?.(err);
        }
      );
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    if (typeof unsub === 'function') unsub();
  };
}

export function subscribeTestAttempts(classId, testId, onData, onError) {
  let active = true;
  let unsub = null;

  getStore()
    .then((store) => {
      if (!active || !classId || !testId) return;
      const q = store.query(
        store.collection(store.db, 'classes', classId, 'formativeTests', testId, 'attempts'),
        store.limit(150)
      );
      unsub = store.onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        },
        (err) => {
          if (active) onError?.(err);
        }
      );
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    if (typeof unsub === 'function') unsub();
  };
}

export async function loadTeacherTestDetails(classId, testId) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  const readDocs = store.getDocsFromServer || store.getDocs;
  const basePath = ['classes', classId, 'formativeTests', testId];

  const [testSnap, qSnap, keySnap, attemptsSnap, marksSnap, resultsSnap] = await Promise.all([
    readDoc(store.doc(store.db, ...basePath)),
    readDoc(store.doc(store.db, ...basePath, 'content', 'questions')).catch(() => null),
    readDoc(store.doc(store.db, ...basePath, 'private', 'answerKey')).catch(() => null),
    readDocs(store.query(store.collection(store.db, ...basePath, 'attempts'), store.limit(150))).catch(() => null),
    readDocs(store.query(store.collection(store.db, ...basePath, 'marks'), store.limit(150))).catch(() => null),
    readDocs(store.query(store.collection(store.db, ...basePath, 'results'), store.limit(150))).catch(() => null),
  ]);

  if (!testSnap?.exists()) {
    throw new Error('Formative test could not be found.');
  }

  return {
    test: { id: testSnap.id, ...testSnap.data() },
    questions: qSnap?.exists() ? qSnap.data().questions || [] : [],
    answerKey: keySnap?.exists() ? keySnap.data().items || [] : [],
    attempts: attemptsSnap ? attemptsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    marks: marksSnap ? marksSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    results: resultsSnap ? resultsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
  };
}

export async function saveTeacherDraftTest({
  classObj,
  testId = null,
  title,
  durationMinutes,
  questions,
}) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher sign-in required.');

  const cleanTitle = String(title || '').trim().slice(0, 160);
  if (!cleanTitle) throw new Error('Test title is required.');
  const cleanDuration = Number.parseInt(String(durationMinutes ?? ''), 10);
  if (!Number.isInteger(cleanDuration) || cleanDuration < 1 || cleanDuration > 180) {
    throw new Error('Duration must be a whole number between 1 and 180 minutes.');
  }

  const { sanitizedQuestions, answerKeyItems, questionCount, totalMarks } =
    normalizeAndSplitQuestions(questions);

  const id = testId || makeFormativeTestId(cleanTitle);
  const testRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id);
  const qRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id, 'content', 'questions');
  const keyRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id, 'private', 'answerKey');

  try {
    const existingSnap = testId ? await (store.getDocFromServer || store.getDoc)(testRef) : null;
    if (existingSnap?.exists()) {
      const existing = existingSnap.data();
      if (!['draft', 'waiting'].includes(existing.status)) {
        throw new Error('Questions and marking key are frozen once a session starts.');
      }
    }

    const batch = store.writeBatch(store.db);
    if (existingSnap?.exists()) {
      batch.update(testRef, {
        className: classObj.name,
        title: cleanTitle,
        durationMinutes: cleanDuration,
        questionCount,
        totalMarks,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      batch.set(testRef, {
        testId: id,
        classId: classObj.id,
        className: classObj.name,
        teacherUid: classObj.teacherUid,
        title: cleanTitle,
        durationMinutes: cleanDuration,
        status: 'draft',
        questionCount,
        totalMarks,
        startedAt: null,
        endedAt: null,
        resultsReleased: false,
        releasedAt: null,
        createdAt: store.serverTimestamp(),
        updatedAt: store.serverTimestamp(),
      });
    }

    batch.set(qRef, {
      testId: id,
      classId: classObj.id,
      questions: sanitizedQuestions,
      updatedAt: store.serverTimestamp(),
    });
    batch.set(keyRef, {
      testId: id,
      classId: classObj.id,
      items: answerKeyItems,
      updatedAt: store.serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classes/${classObj.id}/formativeTests/${id}`);
  }
}

export async function setFormativeTestWaitingRoom(classId, testId, open = true) {
  const store = await getStore();
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId);
  try {
    const snap = await (store.getDocFromServer || store.getDoc)(ref);
    if (!snap.exists()) throw new Error('Formative test could not be found.');
    const current = snap.data();
    if (open && current.status === 'waiting') return current;
    if (!open && current.status === 'draft') return current;
    if (!['draft', 'waiting'].includes(current.status)) {
      throw new Error('Only draft or waiting tests can change waiting-room state.');
    }
    if (open && (!current.questionCount || current.questionCount < 1)) {
      throw new Error('Add and save at least one question before opening the waiting room.');
    }
    await store.updateDoc(ref, {
      status: open ? 'waiting' : 'draft',
      updatedAt: store.serverTimestamp(),
    });
    return { ...current, status: open ? 'waiting' : 'draft' };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/formativeTests/${testId}`);
  }
}

export async function startFormativeTestForClass(classId, testId) {
  const store = await getStore();
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId);
  try {
    const snap = await (store.getDocFromServer || store.getDoc)(ref);
    if (!snap.exists()) throw new Error('Formative test could not be found.');
    const current = snap.data();
    if (current.status === 'live') {
      return { alreadyLive: true, test: { id: snap.id, ...current } };
    }
    if (!['draft', 'waiting'].includes(current.status)) {
      throw new Error('This formative test has already finished.');
    }
    await store.updateDoc(ref, {
      status: 'live',
      startedAt: store.serverTimestamp(),
      endedAt: null,
      resultsReleased: false,
      releasedAt: null,
      updatedAt: store.serverTimestamp(),
    });
    const updatedSnap = await (store.getDocFromServer || store.getDoc)(ref);
    return {
      alreadyLive: false,
      test: updatedSnap.exists() ? { id: updatedSnap.id, ...updatedSnap.data() } : null,
    };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/formativeTests/${testId}`);
  }
}

export async function endFormativeTestForEveryone(classId, testId) {
  const store = await getStore();
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId);
  try {
    const snap = await (store.getDocFromServer || store.getDoc)(ref);
    if (!snap.exists()) throw new Error('Formative test could not be found.');
    const current = snap.data();
    if (current.status === 'ended' || current.status === 'released') {
      return { alreadyEnded: true, test: { id: snap.id, ...current } };
    }
    if (current.status !== 'live') {
      throw new Error('Only live formative tests can be ended.');
    }
    await store.updateDoc(ref, {
      status: 'ended',
      endedAt: store.serverTimestamp(),
      updatedAt: store.serverTimestamp(),
    });
    const updatedSnap = await (store.getDocFromServer || store.getDoc)(ref);
    return {
      alreadyEnded: false,
      test: updatedSnap.exists() ? { id: updatedSnap.id, ...updatedSnap.data() } : null,
    };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/formativeTests/${testId}`);
  }
}

/**
 * Build deterministic auto-marked + teacher-editable marking items for one student.
 */
export function buildStudentMarkingSheet({ questions, answerKey, attempt, existingMark }) {
  const keyById = new Map((answerKey || []).map((k) => [k.questionId, k]));
  const existingById = new Map((existingMark?.items || []).map((it) => [it.questionId, it]));
  const savedAnswers = attempt?.answers || {};

  let totalEarnedMarks = 0;
  let totalMaxMarks = 0;

  const items = (questions || []).map((q, idx) => {
    const key = keyById.get(q.id);
    const ans = savedAnswers[q.id];
    const prev = existingById.get(q.id);
    const maxMarks = Number(q.maxMarks || 1);
    totalMaxMarks += maxMarks;

    if (q.type === 'mcq') {
      const selectedIdx = Number.isInteger(ans?.selectedOption) ? ans.selectedOption : null;
      const correctIdx = Number.isInteger(key?.correctOptionIndex) ? key.correctOptionIndex : null;
      const studentAnswerText =
        selectedIdx !== null && Array.isArray(q.options) && q.options[selectedIdx] !== undefined
          ? q.options[selectedIdx]
          : 'No option selected';
      const correctAnswerText =
        correctIdx !== null && Array.isArray(q.options) && q.options[correctIdx] !== undefined
          ? q.options[correctIdx]
          : '';
      const isCorrect = selectedIdx !== null && correctIdx !== null && selectedIdx === correctIdx;
      const earnedMarks = isCorrect ? maxMarks : 0;
      totalEarnedMarks += earnedMarks;
      return {
        questionId: q.id,
        order: q.order || idx + 1,
        type: 'mcq',
        prompt: q.prompt,
        maxMarks,
        studentOptionIndex: selectedIdx,
        correctOptionIndex: correctIdx,
        correctAnswerText,
        studentAnswerText,
        earnedMarks,
        autoMarked: true,
        feedback: String(prev?.feedback || '').slice(0, 500),
      };
    }

    const writtenText = String(ans?.text || '').trim();
    const rawEarned = prev && Number.isFinite(Number(prev.earnedMarks)) ? Number(prev.earnedMarks) : 0;
    const earnedMarks = Math.max(0, Math.min(maxMarks, rawEarned));
    totalEarnedMarks += earnedMarks;
    return {
      questionId: q.id,
      order: q.order || idx + 1,
      type: 'written',
      prompt: q.prompt,
      maxMarks,
      studentAnswerText: writtenText || 'No written answer submitted',
      hasResponse: Boolean(writtenText),
      markingGuide: key?.markingGuide || '',
      earnedMarks,
      autoMarked: false,
      feedback: String(prev?.feedback || '').slice(0, 500),
    };
  });

  return {
    items,
    totalEarnedMarks,
    totalMaxMarks: Math.max(1, totalMaxMarks),
    overallFeedback: String(existingMark?.overallFeedback || '').slice(0, 1000),
  };
}

export async function saveStudentTeacherMarks(classId, testId, studentUid, markSheet) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher sign-in required.');

  const cleanItems = markSheet.items.map((item) => ({
    questionId: item.questionId,
    order: item.order,
    type: item.type,
    maxMarks: item.maxMarks,
    earnedMarks: Math.max(0, Math.min(item.maxMarks, Number(item.earnedMarks || 0))),
    autoMarked: Boolean(item.autoMarked),
    feedback: String(item.feedback || '').trim().slice(0, 500),
  }));
  const totalEarnedMarks = cleanItems.reduce((sum, it) => sum + it.earnedMarks, 0);
  const totalMaxMarks = Math.max(1, cleanItems.reduce((sum, it) => sum + it.maxMarks, 0));

  try {
    await store.setDoc(
      store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'marks', studentUid),
      {
        studentUid,
        classId,
        testId,
        items: cleanItems,
        totalEarnedMarks,
        totalMaxMarks,
        overallFeedback: String(markSheet.overallFeedback || '').trim().slice(0, 1000),
        markedByUid: user.uid,
        updatedAt: store.serverTimestamp(),
      }
    );
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classes/${classId}/formativeTests/${testId}/marks/${studentUid}`);
  }
}

export async function releaseFormativeTestResults({
  classId,
  test,
  studentMarkEntries,
}) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher sign-in required.');

  const testRef = store.doc(store.db, 'classes', classId, 'formativeTests', test.testId);
  try {
    const batch = store.writeBatch(store.db);

    for (const entry of studentMarkEntries) {
      const { studentUid, markSheet } = entry;
      const cleanMarks = markSheet.items.map((item) => ({
        questionId: item.questionId,
        order: item.order,
        type: item.type,
        maxMarks: item.maxMarks,
        earnedMarks: Math.max(0, Math.min(item.maxMarks, Number(item.earnedMarks || 0))),
        autoMarked: Boolean(item.autoMarked),
        feedback: String(item.feedback || '').trim().slice(0, 500),
      }));
      const totalEarnedMarks = cleanMarks.reduce((sum, it) => sum + it.earnedMarks, 0);
      const totalMaxMarks = Math.max(1, cleanMarks.reduce((sum, it) => sum + it.maxMarks, 0));
      const overallFeedback = String(markSheet.overallFeedback || '').trim().slice(0, 1000);

      batch.set(
        store.doc(store.db, 'classes', classId, 'formativeTests', test.testId, 'marks', studentUid),
        {
          studentUid,
          classId,
          testId: test.testId,
          items: cleanMarks,
          totalEarnedMarks,
          totalMaxMarks,
          overallFeedback,
          markedByUid: user.uid,
          updatedAt: store.serverTimestamp(),
        }
      );

      // Student-visible result contains prompts, student answers, marks, and teacher feedback (never private keys).
      const resultItems = markSheet.items.map((item) => ({
        questionId: item.questionId,
        order: item.order,
        prompt: item.prompt,
        type: item.type,
        maxMarks: item.maxMarks,
        studentAnswerText: item.studentAnswerText,
        earnedMarks: Math.max(0, Math.min(item.maxMarks, Number(item.earnedMarks || 0))),
        feedback: String(item.feedback || '').trim().slice(0, 500),
      }));

      batch.set(
        store.doc(store.db, 'classes', classId, 'formativeTests', test.testId, 'results', studentUid),
        {
          studentUid,
          classId,
          testId: test.testId,
          testTitle: test.title,
          items: resultItems,
          totalEarnedMarks,
          totalMaxMarks,
          overallFeedback,
          releasedByUid: user.uid,
          releasedAt: store.serverTimestamp(),
        }
      );
    }

    const testUpdate = {
      status: 'released',
      resultsReleased: true,
      releasedAt: store.serverTimestamp(),
      updatedAt: store.serverTimestamp(),
    };
    if (!test.endedAt) {
      testUpdate.endedAt = store.serverTimestamp();
    }
    batch.update(testRef, testUpdate);

    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classes/${classId}/formativeTests/${test.testId}/results`);
  }
}

/* ==========================================================================
   Student Formative Test Subscriptions, Attempt Persistence & Results
   ========================================================================== */

export function subscribeStudentClassFormativeTests(classId, onData, onError) {
  let active = true;
  let unsub = null;

  getStore()
    .then((store) => {
      if (!active || !classId) return;
      const q = store.query(
        store.collection(store.db, 'classes', classId, 'formativeTests'),
        store.where('status', 'in', ['waiting', 'live', 'ended', 'released']),
        store.limit(25)
      );
      unsub = store.onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => {
              const rank = { live: 4, waiting: 3, ended: 2, released: 1 };
              const rDiff = (rank[b.status] || 0) - (rank[a.status] || 0);
              if (rDiff !== 0) return rDiff;
              const aMs = toDateValue(a.updatedAt)?.getTime() ?? 0;
              const bMs = toDateValue(b.updatedAt)?.getTime() ?? 0;
              return bMs - aMs;
            });
          onData(items);
        },
        (err) => {
          if (active) onError?.(err);
        }
      );
    })
    .catch((err) => {
      if (active) onError?.(err);
    });

  return () => {
    active = false;
    if (typeof unsub === 'function') unsub();
  };
}

export async function loadStudentQuestionSheet(classId, testId) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  const snap = await readDoc(
    store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'content', 'questions')
  );
  if (!snap.exists()) return [];
  return snap.data().questions || [];
}

export async function loadStudentAttempt(classId, testId, studentUid) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  const snap = await readDoc(
    store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'attempts', studentUid)
  );
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function loadStudentReleasedResult(classId, testId, studentUid) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  const snap = await readDoc(
    store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'results', studentUid)
  );
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function recordWaitingRoomCheckIn({ classId, testId, studentUid, displayName }) {
  const store = await getStore();
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'attempts', studentUid);
  const existing = await loadStudentAttempt(classId, testId, studentUid);
  if (existing && (existing.status === 'in-progress' || existing.status === 'submitted')) {
    return existing;
  }

  const cleanName = String(displayName || 'Student').trim().slice(0, 120) || 'Student';
  if (!existing) {
    await store.setDoc(ref, {
      studentUid,
      classId,
      testId,
      displayName: cleanName,
      status: 'waiting',
      answers: {},
      waitingJoinedAt: store.serverTimestamp(),
      startedAt: null,
      submittedAt: null,
      lastSavedAt: null,
      lastSeenAt: store.serverTimestamp(),
      tabHiddenCount: 0,
      tabHiddenMs: 0,
      visibilityStatus: document.visibilityState === 'hidden' ? 'hidden' : 'active',
      updatedAt: store.serverTimestamp(),
    });
  } else {
    await store.updateDoc(ref, {
      displayName: cleanName,
      status: 'waiting',
      lastSeenAt: store.serverTimestamp(),
      visibilityStatus: document.visibilityState === 'hidden' ? 'hidden' : 'active',
      updatedAt: store.serverTimestamp(),
    });
  }
  return loadStudentAttempt(classId, testId, studentUid);
}

export async function persistStudentLiveAttempt({
  classId,
  testId,
  studentUid,
  displayName,
  existingAttempt,
  answers,
  submit = false,
  tabHiddenCount = 0,
  tabHiddenMs = 0,
  visibilityStatus = 'active',
  answersUpdated = false,
}) {
  const store = await getStore();
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'attempts', studentUid);
  const cleanName = String(displayName || existingAttempt?.displayName || 'Student').trim().slice(0, 120) || 'Student';
  const cleanCount = Math.max(0, Math.min(10000, Math.floor(Number(tabHiddenCount || 0))));
  const cleanMs = Math.max(0, Math.min(86400000, Math.floor(Number(tabHiddenMs || 0))));

  const sanitizedAnswers = {};
  for (const [qId, val] of Object.entries(answers || {})) {
    if (!val || typeof val !== 'object') continue;
    if (val.type === 'mcq') {
      sanitizedAnswers[qId] = {
        type: 'mcq',
        selectedOption: Number.isInteger(val.selectedOption) ? val.selectedOption : null,
      };
    } else if (val.type === 'written') {
      sanitizedAnswers[qId] = {
        type: 'written',
        text: String(val.text || '').slice(0, 2000),
      };
    }
  }

  const nextStatus = submit ? 'submitted' : 'in-progress';
  const hasAnyAnswers = Object.keys(sanitizedAnswers).length > 0;

  if (!existingAttempt) {
    await store.setDoc(ref, {
      studentUid,
      classId,
      testId,
      displayName: cleanName,
      status: nextStatus,
      answers: sanitizedAnswers,
      waitingJoinedAt: null,
      startedAt: store.serverTimestamp(),
      submittedAt: submit ? store.serverTimestamp() : null,
      lastSavedAt: hasAnyAnswers ? store.serverTimestamp() : null,
      lastSeenAt: store.serverTimestamp(),
      tabHiddenCount: cleanCount,
      tabHiddenMs: cleanMs,
      visibilityStatus,
      updatedAt: store.serverTimestamp(),
    });
  } else {
    const patch = {
      displayName: cleanName,
      status: nextStatus,
      answers: sanitizedAnswers,
      waitingJoinedAt: existingAttempt.waitingJoinedAt ?? null,
      startedAt: existingAttempt.startedAt ?? store.serverTimestamp(),
      submittedAt: submit ? store.serverTimestamp() : null,
      lastSavedAt: answersUpdated
        ? store.serverTimestamp()
        : existingAttempt.lastSavedAt ?? (hasAnyAnswers ? store.serverTimestamp() : null),
      lastSeenAt: store.serverTimestamp(),
      tabHiddenCount: Math.max(Number(existingAttempt.tabHiddenCount || 0), cleanCount),
      tabHiddenMs: Math.max(Number(existingAttempt.tabHiddenMs || 0), cleanMs),
      visibilityStatus,
      updatedAt: store.serverTimestamp(),
    };
    await store.updateDoc(ref, patch);
  }

  return loadStudentAttempt(classId, testId, studentUid);
}
