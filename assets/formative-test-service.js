import { toDateValue } from './pilot-time.js';
import { syncServerClock } from './pilot-service.js';
import {
  DEFAULT_ADAPTIVE_CONFIG,
  DEFAULT_RUBRIC_LEVELS,
  evaluateAdaptiveOutcome,
  materializeAdaptiveTurn,
  evaluateTurnResponse,
} from './adaptive-engine.js';
import { encodeStimulusForFirestore } from './question-stimulus-renderer.js';

function cleanOptionalStimulus(raw) {
  return encodeStimulusForFirestore(raw);
}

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

export function formatFormativeErrorMessage(err, fallback = 'Could not complete formative test request.', role = 'teacher') {
  if (isPermissionOrCutoffError(err)) {
    if (role === 'student') {
      return `${fallback} Check that you are signed in with your enrolled account, or refresh and ask your teacher to confirm your class enrolment.`;
    }
    return 'Permission denied for Formative tests in this class. Check that you are signed in with a verified teacher or admin email and that the latest Firestore security rules are deployed to your Firebase database.';
  }
  return err?.message || fallback;
}

function captureFirestoreError(store, err, operationType, path) {
  if (typeof store?.handleFirestoreError !== 'function') return err;
  try {
    store.handleFirestoreError(err, operationType, path);
  } catch (wrapped) {
    return wrapped;
  }
  return err;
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

function normalizeWrittenParts(rawParts, maxMarks, labelPrefix) {
  const arr = Array.isArray(rawParts) ? rawParts : [];
  if (arr.length === 0) {
    if (maxMarks >= 3) {
      throw new Error(
        `${labelPrefix} (written SAQ worth ${maxMarks} marks) must be split into structured sub-parts (1–2 marks each) summing to ${maxMarks}.`
      );
    }
    return { studentParts: [], keyParts: [], combinedMarkingGuide: '' };
  }
  if (maxMarks >= 3 && arr.length < 2) {
    throw new Error(
      `${labelPrefix} (written SAQ worth ${maxMarks} marks) must define at least 2 structured sub-parts (1–2 marks each).`
    );
  }
  const seenLabels = new Set();
  const studentParts = [];
  const keyParts = [];
  let partSum = 0;

  arr.forEach((rawPart, pIdx) => {
    const label =
      String(rawPart?.label || String.fromCharCode(97 + pIdx))
        .trim()
        .toLowerCase()
        .slice(0, 8) || String.fromCharCode(97 + pIdx);
    if (seenLabels.has(label)) {
      throw new Error(`${labelPrefix} has duplicate sub-part label "(${label})".`);
    }
    seenLabels.add(label);

    const prompt = String(rawPart?.prompt || '').trim().slice(0, 600);
    if (!prompt) {
      throw new Error(`${labelPrefix} sub-part (${label}) requires prompt text.`);
    }
    const pMarks = Number.parseInt(String(rawPart?.maxMarks ?? 1), 10);
    if (!Number.isInteger(pMarks) || pMarks < 1 || pMarks > 2) {
      throw new Error(`${labelPrefix} sub-part (${label}) marks must be 1 or 2.`);
    }
    const markingGuide = String(rawPart?.markingGuide || '').trim().slice(0, 500);
    partSum += pMarks;

    studentParts.push({ label, prompt, maxMarks: pMarks });
    keyParts.push({ label, prompt, maxMarks: pMarks, markingGuide });
  });

  if (partSum !== maxMarks) {
    throw new Error(
      `${labelPrefix} sub-part marks sum to ${partSum}, which does not match question marks (${maxMarks}).`
    );
  }

  const combinedMarkingGuide = keyParts
    .map((p) => `(${p.label}) [${p.maxMarks}m]: ${p.markingGuide || '—'}`)
    .join(' | ')
    .slice(0, 1000);

  return { studentParts, keyParts, combinedMarkingGuide };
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

    let studentParts = [];
    let keyParts = [];
    let markingGuide = String(raw?.markingGuide || '').trim().slice(0, 1000);
    if (type === 'written') {
      const normalizedParts = normalizeWrittenParts(raw?.parts, maxMarks, `Question ${order}`);
      studentParts = normalizedParts.studentParts;
      keyParts = normalizedParts.keyParts;
      if (keyParts.length > 0 && !markingGuide) {
        markingGuide = normalizedParts.combinedMarkingGuide;
      }
    }

    totalMarks += maxMarks;

    const cleanStimulus = cleanOptionalStimulus(raw?.stimulus);
    sanitizedQuestions.push({
      id,
      order,
      type,
      prompt,
      ...(cleanStimulus ? { stimulus: cleanStimulus } : {}),
      maxMarks,
      options,
      ...(studentParts.length > 0 ? { parts: studentParts } : {}),
    });

    answerKeyItems.push({
      questionId: id,
      order,
      type,
      maxMarks,
      correctOptionIndex,
      markingGuide,
      ...(keyParts.length > 0 ? { parts: keyParts } : {}),
    });
  });

  return {
    sanitizedQuestions,
    answerKeyItems,
    questionCount: sanitizedQuestions.length,
    totalMarks,
  };
}

/**
 * Validate and normalize an adaptive formative test bank, isolating written marking guides into answerKey.
 */
export function normalizeAdaptiveBank({ adaptiveConfig, rubricLevels, microSkills, items, misconceptions }) {
  const cfg = {
    minTotalAutoChecks: Math.max(2, Math.min(40, Number.parseInt(String(adaptiveConfig?.minTotalAutoChecks ?? DEFAULT_ADAPTIVE_CONFIG.minTotalAutoChecks), 10) || 6)),
    minChecksPerSkill: Math.max(1, Math.min(5, Number.parseInt(String(adaptiveConfig?.minChecksPerSkill ?? DEFAULT_ADAPTIVE_CONFIG.minChecksPerSkill), 10) || 1)),
    minAutoGateForWritten: Math.max(1, Math.min(40, Number.parseInt(String(adaptiveConfig?.minAutoGateForWritten ?? DEFAULT_ADAPTIVE_CONFIG.minAutoGateForWritten), 10) || 6)),
    writtenMinRemainingSec: Math.max(30, Math.min(600, Number.parseInt(String(adaptiveConfig?.writtenMinRemainingSec ?? DEFAULT_ADAPTIVE_CONFIG.writtenMinRemainingSec), 10) || 90)),
    showDiagnosticAtEnd: adaptiveConfig?.showDiagnosticAtEnd !== false,
  };

  const cleanRubric = (Array.isArray(rubricLevels) && rubricLevels.length > 0 ? rubricLevels : DEFAULT_RUBRIC_LEVELS)
    .slice(0, 6)
    .map((lvl, idx) => ({
      id: String(lvl?.id || `level_${idx + 1}`).trim().slice(0, 32) || `level_${idx + 1}`,
      level: Number.isInteger(Number(lvl?.level)) ? Number(lvl.level) : idx + 1,
      label: String(lvl?.label || `Level ${idx + 1}`).trim().slice(0, 60) || `Level ${idx + 1}`,
      minAccuracyPct: Math.max(0, Math.min(100, Number(lvl?.minAccuracyPct ?? 0))),
      minAvgTier: Math.max(1, Math.min(3, Number(lvl?.minAvgTier ?? 1))),
      requireAllSkillsMet: Boolean(lvl?.requireAllSkillsMet),
      description: String(lvl?.description || '').trim().slice(0, 400),
    }))
    .sort((a, b) => a.level - b.level);

  if (!Array.isArray(microSkills) || microSkills.length === 0) {
    throw new Error('Define at least one micro-skill before saving an adaptive test.');
  }
  const cleanSkills = microSkills.slice(0, 60).map((sk, idx) => {
    const rawId = String(sk?.skillId || `skill-${idx + 1}`).trim();
    const skillId = /^[a-zA-Z0-9_-]{1,40}$/.test(rawId) ? rawId : `skill-${idx + 1}`;
    const label = String(sk?.label || '').trim().slice(0, 120);
    if (!label) throw new Error(`Micro-skill ${idx + 1} requires a label.`);
    const parsedLvl = Number.parseInt(String(sk?.level ?? ''), 10);
    return {
      skillId,
      lessonRef: String(sk?.lessonRef || '').trim().slice(0, 40),
      ...(sk?.lessonId ? { lessonId: String(sk.lessonId).trim().slice(0, 40) } : {}),
      ...(sk?.scId ? { scId: String(sk.scId).trim().slice(0, 40) } : {}),
      ...(Number.isInteger(parsedLvl) && parsedLvl >= 1 ? { level: parsedLvl } : {}),
      ...(sk?.levelLabel ? { levelLabel: String(sk.levelLabel).trim().slice(0, 60) } : {}),
      ...(sk?.canDo ? { canDo: String(sk.canDo).trim().slice(0, 320) } : {}),
      label,
      minChecks: Math.max(1, Math.min(5, Number.parseInt(String(sk?.minChecks ?? cfg.minChecksPerSkill), 10) || cfg.minChecksPerSkill)),
    };
  });
  const validSkillIds = new Set(cleanSkills.map((s) => s.skillId));

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Add at least one adaptive question or parametric template before saving.');
  }
  if (items.length > 120) {
    throw new Error('Adaptive banks support up to 120 items.');
  }

  const sanitizedItems = [];
  const writtenAnswerKeys = [];
  let autoItemCount = 0;
  let totalWrittenMarks = 0;

  items.forEach((raw, idx) => {
    const order = idx + 1;
    const rawId = String(raw?.itemId || raw?.id || `item_${order}`).trim();
    const itemId = /^[a-zA-Z0-9_-]{1,40}$/.test(rawId) ? rawId : `item_${order}`;
    const skillId = validSkillIds.has(raw?.skillId) ? raw.skillId : cleanSkills[0].skillId;
    const tier = Math.max(1, Math.min(3, Number.parseInt(String(raw?.tier ?? 1), 10) || 1));
    const kind = ['static_mcq', 'short_clozes', 'parametric_mcq', 'parametric_structured', 'written_synthesis'].includes(raw?.kind)
      ? raw.kind
      : 'static_mcq';
    const cleanStimulus = cleanOptionalStimulus(raw?.stimulus);

    if (kind === 'written_synthesis') {
      const templateKey = String(raw?.templateKey || '').trim().slice(0, 64);
      const prompt = String(raw?.prompt || '').trim().slice(0, 1000);
      if (!templateKey && !prompt) {
        throw new Error(`Adaptive item ${order} (written synthesis) requires prompt text or a parametric template.`);
      }
      const maxMarks = Math.max(1, Math.min(20, Number.parseInt(String(raw?.maxMarks ?? 2), 10) || 2));
      let studentParts = [];
      let keyParts = [];
      let markingGuide = String(raw?.markingGuide || '').trim().slice(0, 1000);

      if (!templateKey) {
        const normalizedParts = normalizeWrittenParts(raw?.parts, maxMarks, `Adaptive item ${order}`);
        studentParts = normalizedParts.studentParts;
        keyParts = normalizedParts.keyParts;
        if (keyParts.length > 0 && !markingGuide) {
          markingGuide = normalizedParts.combinedMarkingGuide;
        }
      }

      totalWrittenMarks += maxMarks;
      sanitizedItems.push({
        itemId,
        skillId,
        tier,
        kind,
        ...(templateKey ? { templateKey } : {}),
        ...(prompt ? { prompt } : {}),
        ...(cleanStimulus ? { stimulus: cleanStimulus } : {}),
        ...(studentParts.length > 0 ? { parts: studentParts } : {}),
        maxMarks,
      });
      writtenAnswerKeys.push({
        questionId: itemId,
        order,
        type: 'written',
        maxMarks,
        correctOptionIndex: null,
        markingGuide,
        ...(keyParts.length > 0 ? { parts: keyParts } : {}),
      });
      return;
    }

    autoItemCount += 1;

    if (kind === 'short_clozes') {
      const prompt = String(raw?.prompt || '').trim().slice(0, 1000);
      const fields = Array.isArray(raw?.fields) ? raw.fields.slice(0, 6).filter((f) => f && f.key) : [];
      if (!prompt || fields.length === 0) {
        throw new Error(`Adaptive item ${order} (short_clozes) requires prompt text and at least one blank field.`);
      }
      sanitizedItems.push({
        itemId,
        skillId,
        tier,
        kind: 'short_clozes',
        prompt,
        fields,
        ...(cleanStimulus ? { stimulus: cleanStimulus } : {}),
        misconceptionId: raw?.misconceptionId ? String(raw.misconceptionId).trim().slice(0, 64) : null,
        explanation: String(raw?.explanation || '').trim().slice(0, 800),
      });
      return;
    }

    if (kind === 'parametric_mcq' || kind === 'parametric_structured') {
      const templateKey = String(raw?.templateKey || '').trim().slice(0, 64);
      const customVariants = Array.isArray(raw?.customVariants)
        ? raw.customVariants.slice(0, 12).map((v, vIdx) => ({
            variantKey: String(v?.variantKey || `v${vIdx + 1}`).slice(0, 40),
            prompt: String(v?.prompt || '').trim().slice(0, 800),
            options: Array.isArray(v?.options) ? v.options.map((o) => String(o || '').trim().slice(0, 300)).filter(Boolean) : [],
            correctOptionIndex: Math.max(0, Number.parseInt(String(v?.correctOptionIndex ?? 0), 10) || 0),
            optionMisconceptions: Array.isArray(v?.optionMisconceptions)
              ? v.optionMisconceptions.map((m) => (m ? String(m).trim().slice(0, 64) : null))
              : [],
          })).filter((v) => v.prompt && v.options.length >= 2)
        : [];
      if (!templateKey && customVariants.length === 0) {
        throw new Error(`Adaptive item ${order} requires a parametric template or variant list.`);
      }
      sanitizedItems.push({
        itemId,
        skillId,
        tier,
        kind,
        templateKey,
        ...(cleanStimulus ? { stimulus: cleanStimulus } : {}),
        ...(customVariants.length > 0 ? { customVariants } : {}),
      });
      return;
    }

    // static_mcq
    const prompt = String(raw?.prompt || '').trim().slice(0, 1000);
    if (!prompt) throw new Error(`Adaptive item ${order} requires prompt text.`);
    const cleanedOpts = Array.isArray(raw?.options)
      ? raw.options.map((opt) => String(opt || '').trim().slice(0, 300)).filter(Boolean)
      : [];
    if (cleanedOpts.length < 2 || cleanedOpts.length > 6) {
      throw new Error(`Adaptive item ${order} needs 2 to 6 non-empty answer options.`);
    }
    const chosen = Number.parseInt(String(raw?.correctOptionIndex ?? 0), 10);
    if (!Number.isInteger(chosen) || chosen < 0 || chosen >= cleanedOpts.length) {
      throw new Error(`Adaptive item ${order} needs one valid correct answer option selected.`);
    }
    const optionMisconceptions = cleanedOpts.map((_, optIdx) => {
      const tag = Array.isArray(raw?.optionMisconceptions) ? raw.optionMisconceptions[optIdx] : null;
      return optIdx !== chosen && tag ? String(tag).trim().slice(0, 64) : null;
    });

    sanitizedItems.push({
      itemId,
      skillId,
      tier,
      kind: 'static_mcq',
      prompt,
      ...(cleanStimulus ? { stimulus: cleanStimulus } : {}),
      options: cleanedOpts,
      correctOptionIndex: chosen,
      optionMisconceptions,
      shuffleOptions: raw?.shuffleOptions !== false,
    });
  });

  if (autoItemCount < 1) {
    throw new Error('Adaptive tests need at least one auto-marked question or parametric template.');
  }

  const cleanMisconceptions = {};
  for (const [mId, meta] of Object.entries(misconceptions || {})) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(mId) || !meta || typeof meta !== 'object') continue;
    cleanMisconceptions[mId] = {
      title: String(meta.title || mId).trim().slice(0, 140),
      explanation: String(meta.explanation || '').trim().slice(0, 500),
      tip: String(meta.tip || '').trim().slice(0, 300),
    };
  }

  return {
    adaptiveConfig: cfg,
    rubricLevels: cleanRubric,
    microSkills: cleanSkills,
    items: sanitizedItems,
    misconceptions: cleanMisconceptions,
    writtenAnswerKeys,
    itemCount: sanitizedItems.length,
    totalMarks: Math.max(1, autoItemCount + totalWrittenMarks),
  };
}

/* ==========================================================================
   Teacher Formative Test Authoring, Live Session & Marking Operations
   ========================================================================== */

function subscribeTestList(classId, activeStatuses, onData, onError) {
  let closed = false;
  let historySize = 25;
  let unsubscribe;
  let rows = [];
  function publish() {
    const current = rows.filter(test => activeStatuses.includes(test.status));
    const history = rows.filter(test => !activeStatuses.includes(test.status));
    onData([...current, ...history.slice(0, historySize)], history.length > historySize);
  }
  getStore().then(store => {
    if (closed) return;
    const ref = store.collection(store.db, 'classes', classId, 'formativeTests');
    // One snapshot keeps the selected attempt mounted as it moves from live to ended.
    const q = store.query(ref, store.where('status','in',[...activeStatuses, 'ended', 'released']));
    unsubscribe = store.onSnapshot(q, snap => {
      rows = snap.docs.map(doc => ({id:doc.id, ...doc.data()})).sort((a,b) =>
        (toDateValue(b.updatedAt)?.getTime() || 0) - (toDateValue(a.updatedAt)?.getTime() || 0));
      if (!closed) publish();
    }, err => {
      if (!closed) onError?.(captureFirestoreError(store, err, store.OperationType.LIST, 'classes/'+classId+'/formativeTests'));
    });
  }).catch(err => { if (!closed) onError?.(err); });
  function stop() { closed = true; unsubscribe?.(); }
  stop.loadOlder = () => { historySize += 25; if (!closed) publish(); };
  return stop;
}

export function subscribeClassFormativeTests(classId, onData, onError) {
  return subscribeTestList(classId, ['draft','waiting','live'], onData, onError);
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
          if (!active) return;
          onError?.(captureFirestoreError(store, err, store.OperationType.LIST, 'classMemberships'));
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
          if (!active) return;
          onError?.(
            captureFirestoreError(
              store,
              err,
              store.OperationType.LIST,
              `classes/${classId}/formativeTests/${testId}/attempts`
            )
          );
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
  const basePathStr = basePath.join('/');

  let testSnap;
  try {
    testSnap = await readDoc(store.doc(store.db, ...basePath));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, basePathStr);
  }

  const [qSnap, bankSnap, keySnap, attemptsSnap, marksSnap, resultsSnap] = await Promise.all([
    readDoc(store.doc(store.db, ...basePath, 'content', 'questions')).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.GET, `${basePathStr}/content/questions`);
      return null;
    }),
    readDoc(store.doc(store.db, ...basePath, 'content', 'adaptiveBank')).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.GET, `${basePathStr}/content/adaptiveBank`);
      return null;
    }),
    readDoc(store.doc(store.db, ...basePath, 'private', 'answerKey')).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.GET, `${basePathStr}/private/answerKey`);
      return null;
    }),
    readDocs(store.query(store.collection(store.db, ...basePath, 'attempts'), store.limit(150))).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.LIST, `${basePathStr}/attempts`);
      return null;
    }),
    readDocs(store.query(store.collection(store.db, ...basePath, 'marks'), store.limit(150))).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.LIST, `${basePathStr}/marks`);
      return null;
    }),
    readDocs(store.query(store.collection(store.db, ...basePath, 'results'), store.limit(150))).catch((err) => {
      captureFirestoreError(store, err, store.OperationType.LIST, `${basePathStr}/results`);
      return null;
    }),
  ]);

  if (!testSnap?.exists()) {
    throw new Error('Formative test could not be found.');
  }

  return {
    test: { id: testSnap.id, ...testSnap.data() },
    questions: qSnap?.exists() ? qSnap.data().questions || [] : [],
    adaptiveBank: bankSnap?.exists() ? bankSnap.data() : null,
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
        mode: 'fixed',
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
        mode: 'fixed',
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

export async function saveAdaptiveTeacherDraftTest({
  classObj,
  testId = null,
  title,
  durationMinutes,
  adaptiveConfig,
  rubricLevels,
  microSkills,
  items,
  misconceptions,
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

  const normalized = normalizeAdaptiveBank({
    adaptiveConfig,
    rubricLevels,
    microSkills,
    items,
    misconceptions,
  });

  const id = testId || makeFormativeTestId(cleanTitle);
  const testRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id);
  const bankRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id, 'content', 'adaptiveBank');
  const keyRef = store.doc(store.db, 'classes', classObj.id, 'formativeTests', id, 'private', 'answerKey');

  try {
    const existingSnap = testId ? await (store.getDocFromServer || store.getDoc)(testRef) : null;
    if (existingSnap?.exists()) {
      const existing = existingSnap.data();
      if (!['draft', 'waiting'].includes(existing.status)) {
        throw new Error('Adaptive bank and rubric are frozen once a session starts.');
      }
    }

    const batch = store.writeBatch(store.db);
    if (existingSnap?.exists()) {
      batch.update(testRef, {
        className: classObj.name,
        title: cleanTitle,
        mode: 'adaptive',
        durationMinutes: cleanDuration,
        questionCount: normalized.itemCount,
        totalMarks: normalized.totalMarks,
        adaptiveConfig: normalized.adaptiveConfig,
        rubricLevels: normalized.rubricLevels,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      batch.set(testRef, {
        testId: id,
        classId: classObj.id,
        className: classObj.name,
        teacherUid: classObj.teacherUid,
        title: cleanTitle,
        mode: 'adaptive',
        durationMinutes: cleanDuration,
        status: 'draft',
        questionCount: normalized.itemCount,
        totalMarks: normalized.totalMarks,
        adaptiveConfig: normalized.adaptiveConfig,
        rubricLevels: normalized.rubricLevels,
        startedAt: null,
        endedAt: null,
        resultsReleased: false,
        releasedAt: null,
        createdAt: store.serverTimestamp(),
        updatedAt: store.serverTimestamp(),
      });
    }

    batch.set(bankRef, {
      testId: id,
      classId: classObj.id,
      microSkills: normalized.microSkills,
      items: normalized.items,
      misconceptions: normalized.misconceptions,
      updatedAt: store.serverTimestamp(),
    });

    const keyItems =
      normalized.writtenAnswerKeys.length > 0
        ? normalized.writtenAnswerKeys
        : [{ questionId: '__adaptive_auto__', order: 0, type: 'adaptive', maxMarks: 1, correctOptionIndex: null, markingGuide: '' }];

    batch.set(keyRef, {
      testId: id,
      classId: classObj.id,
      items: keyItems,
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
    const savedPartTexts = ans?.partTexts && typeof ans.partTexts === 'object' ? ans.partTexts : null;
    const rawParts = Array.isArray(q.parts) && q.parts.length > 0 ? q.parts : Array.isArray(key?.parts) ? key.parts : [];
    const keyPartsByLabel = new Map((Array.isArray(key?.parts) ? key.parts : []).map((kp) => [kp.label, kp]));
    const prevPartMarks = prev?.partMarks && typeof prev.partMarks === 'object' ? prev.partMarks : null;

    if (rawParts.length > 0) {
      const parts = rawParts.map((p, pIdx) => {
        const lbl = String(p?.label || String.fromCharCode(97 + pIdx)).trim().toLowerCase();
        const kp = keyPartsByLabel.get(lbl);
        const pMax = Number(p?.maxMarks || kp?.maxMarks || 1);
        const pText = String(savedPartTexts?.[lbl] || '').trim();
        const rawP = prevPartMarks && Number.isFinite(Number(prevPartMarks[lbl])) ? Number(prevPartMarks[lbl]) : 0;
        const pEarned = Math.max(0, Math.min(pMax, rawP));
        return {
          label: lbl,
          prompt: p?.prompt || kp?.prompt || '',
          maxMarks: pMax,
          markingGuide: kp?.markingGuide || p?.markingGuide || '',
          studentAnswerText: pText || 'No answer submitted',
          hasResponse: Boolean(pText),
          earnedMarks: pEarned,
        };
      });
      const partMarks = Object.fromEntries(parts.map((p) => [p.label, p.earnedMarks]));
      const hasPrevPartMarks = prevPartMarks && Object.keys(prevPartMarks).length > 0;
      const rawEarned = hasPrevPartMarks
        ? parts.reduce((sum, p) => sum + p.earnedMarks, 0)
        : prev && Number.isFinite(Number(prev.earnedMarks))
          ? Number(prev.earnedMarks)
          : 0;
      const earnedMarks = Math.max(0, Math.min(maxMarks, rawEarned));
      totalEarnedMarks += earnedMarks;
      const hasAnyPartResponse = parts.some((p) => p.hasResponse);
      return {
        questionId: q.id,
        order: q.order || idx + 1,
        type: 'written',
        prompt: q.prompt,
        maxMarks,
        parts,
        partMarks,
        studentAnswerText: hasAnyPartResponse
          ? parts.map((p) => `(${p.label}) ${p.studentAnswerText}`).join('\n')
          : 'No written answer submitted',
        hasResponse: hasAnyPartResponse,
        markingGuide: key?.markingGuide || '',
        earnedMarks,
        autoMarked: false,
        feedback: String(prev?.feedback || '').slice(0, 500),
      };
    }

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

  const cleanItems = markSheet.items.map((item) => {
    const cleanPartMarks =
      item.partMarks && typeof item.partMarks === 'object'
        ? Object.fromEntries(
            Object.entries(item.partMarks).map(([k, v]) => [k, Math.max(0, Number(v || 0))])
          )
        : null;
    return {
      questionId: item.questionId,
      order: item.order,
      type: item.type,
      maxMarks: item.maxMarks,
      earnedMarks: Math.max(0, Math.min(item.maxMarks, Number(item.earnedMarks || 0))),
      ...(cleanPartMarks ? { partMarks: cleanPartMarks } : {}),
      autoMarked: Boolean(item.autoMarked),
      feedback: String(item.feedback || '').trim().slice(0, 500),
    };
  });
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
      const cleanMarks = markSheet.items.map((item) => {
        const cleanPartMarks =
          item.partMarks && typeof item.partMarks === 'object'
            ? Object.fromEntries(
                Object.entries(item.partMarks).map(([k, v]) => [k, Math.max(0, Number(v || 0))])
              )
            : null;
        return {
          questionId: item.questionId,
          order: item.order,
          type: item.type,
          maxMarks: item.maxMarks,
          earnedMarks: Math.max(0, Math.min(item.maxMarks, Number(item.earnedMarks || 0))),
          ...(cleanPartMarks ? { partMarks: cleanPartMarks } : {}),
          autoMarked: Boolean(item.autoMarked),
          feedback: String(item.feedback || '').trim().slice(0, 500),
        };
      });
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

      // Student-visible result contains prompts, student answers, marks, and teacher feedback (never private keys or markingGuide).
      const resultItems = markSheet.items.map((item) => ({
        questionId: item.questionId,
        order: item.order,
        prompt: item.prompt,
        type: item.type,
        maxMarks: item.maxMarks,
        ...(Array.isArray(item.parts) && item.parts.length > 0
          ? {
              parts: item.parts.map((p) => ({
                label: p.label,
                prompt: p.prompt,
                maxMarks: p.maxMarks,
                studentAnswerText: p.studentAnswerText,
                earnedMarks: Math.max(0, Math.min(p.maxMarks, Number(p.earnedMarks || 0))),
              })),
            }
          : {}),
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
          ...(test.mode === 'adaptive' ? { mode: 'adaptive' } : {}),
          items: resultItems,
          totalEarnedMarks,
          totalMaxMarks,
          overallFeedback,
          ...(entry.adaptiveSummary ? { adaptiveSummary: entry.adaptiveSummary } : {}),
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

export function buildStudentAdaptiveMarkingSheet({ test, adaptiveBank, answerKey, attempt, existingMark }) {
  const adaptive = attempt?.adaptive || {};
  const records = [...(adaptive.turnHistory || [])];
  const active = adaptive.activeTurn;
  const activeFieldDrafts = active?.draftResponse?.fields || active?.draftResponse?.blanks;
  const hasFieldDraft =
    activeFieldDrafts &&
    typeof activeFieldDrafts === 'object' &&
    Object.values(activeFieldDrafts).some((v) => String(v || '').trim());
  const activePartDrafts = active?.draftResponse?.partTexts;
  const hasPartTextDraft =
    activePartDrafts &&
    typeof activePartDrafts === 'object' &&
    Object.values(activePartDrafts).some((v) => String(v || '').trim());
  if (
    active?.draftResponse &&
    (Number.isInteger(active.draftResponse.selectedOption) ||
      active.draftResponse.text?.trim() ||
      hasFieldDraft ||
      hasPartTextDraft)
  ) {
    records.push({ itemId: active.itemId, response: active.draftResponse, atCutoff: true });
  }
  const turnHistory = records.flatMap((record, index) => {
    const item = adaptiveBank?.items?.find(entry => entry.itemId === record.itemId);
    if (!item) return [];
    const turn = materializeAdaptiveTurn({item, turnIndex: index + 1, studentUid: attempt.studentUid, testId: test.testId});
    const response = record.response || (turn.renderedKind === 'mcq'
      ? {selectedOption: turn.renderedOptions.indexOf(record.studentAnswerDisplay)}
      : {text: record.studentAnswerDisplay});
    return [{
      ...turn,
      renderedPrompt: turn.renderedPrompt + (record.atCutoff ? ' (Saved at cutoff)' : ''),
      studentPartTexts: record.response?.partTexts || record.partTexts || null,
      ...evaluateTurnResponse(turn, response),
    }];
  });
  const keyById = new Map((answerKey || []).map((k) => [k.questionId, k]));
  const existingById = new Map((existingMark?.items || []).map((it) => [it.questionId, it]));

  const summary = evaluateAdaptiveOutcome({
    bank: adaptiveBank,
    adaptiveConfig: test?.adaptiveConfig,
    rubricLevels: test?.rubricLevels,
    turnHistory,
  });

  let totalEarnedMarks = 0;
  let totalMaxMarks = 0;

  const items = turnHistory.map((turn, idx) => {
    const prev = existingById.get(`${turn.itemId}#${turn.turnIndex}`) || existingById.get(turn.itemId);
    if (turn.kind === 'written_synthesis' || turn.isAutoMarked === false) {
      const key = keyById.get(turn.itemId);
      const maxMarks = Number(turn.maxMarks || key?.maxMarks || 2);
      totalMaxMarks += maxMarks;
      const rawParts =
        Array.isArray(turn.parts) && turn.parts.length > 0
          ? turn.parts
          : Array.isArray(key?.parts)
            ? key.parts
            : [];
      const keyPartsByLabel = new Map((Array.isArray(key?.parts) ? key.parts : []).map((kp) => [kp.label, kp]));
      const prevPartMarks = prev?.partMarks && typeof prev.partMarks === 'object' ? prev.partMarks : null;

      if (rawParts.length > 0) {
        const partTexts = turn.studentPartTexts || {};
        const parts = rawParts.map((p, pIdx) => {
          const lbl = String(p?.label || String.fromCharCode(97 + pIdx)).trim().toLowerCase();
          const kp = keyPartsByLabel.get(lbl);
          const pMax = Number(p?.maxMarks || kp?.maxMarks || 1);
          const pText = String(partTexts?.[lbl] || '').trim();
          const rawP = prevPartMarks && Number.isFinite(Number(prevPartMarks[lbl])) ? Number(prevPartMarks[lbl]) : 0;
          const pEarned = Math.max(0, Math.min(pMax, rawP));
          return {
            label: lbl,
            prompt: p?.prompt || kp?.prompt || '',
            maxMarks: pMax,
            markingGuide: kp?.markingGuide || p?.markingGuide || '',
            studentAnswerText: pText || 'No answer submitted',
            hasResponse: Boolean(pText),
            earnedMarks: pEarned,
          };
        });
        const partMarks = Object.fromEntries(parts.map((p) => [p.label, p.earnedMarks]));
        const hasPrevPartMarks = prevPartMarks && Object.keys(prevPartMarks).length > 0;
        const rawEarned = hasPrevPartMarks
          ? parts.reduce((sum, p) => sum + p.earnedMarks, 0)
          : prev && Number.isFinite(Number(prev.earnedMarks))
            ? Number(prev.earnedMarks)
            : 0;
        const earnedMarks = Math.max(0, Math.min(maxMarks, rawEarned));
        totalEarnedMarks += earnedMarks;
        return {
          questionId: `${turn.itemId}#${turn.turnIndex}`,
          rawItemId: turn.itemId,
          order: idx + 1,
          type: 'written',
          tier: Number(turn.tier || 3),
          skillId: turn.skillId || '',
          prompt: turn.renderedPrompt || '',
          maxMarks,
          parts,
          partMarks,
          studentPartTexts: partTexts,
          studentAnswerText:
            parts.some((p) => p.hasResponse)
              ? parts.map((p) => `(${p.label}) ${p.studentAnswerText}`).join('\n')
              : turn.studentAnswerDisplay || 'No written answer submitted',
          markingGuide: turn.markingGuide || key?.markingGuide || '',
          earnedMarks,
          autoMarked: false,
          feedback: String(prev?.feedback || '').slice(0, 500),
        };
      }

      const rawEarned = prev && Number.isFinite(Number(prev.earnedMarks)) ? Number(prev.earnedMarks) : 0;
      const earnedMarks = Math.max(0, Math.min(maxMarks, rawEarned));
      totalEarnedMarks += earnedMarks;
      return {
        questionId: `${turn.itemId}#${turn.turnIndex}`,
        rawItemId: turn.itemId,
        order: idx + 1,
        type: 'written',
        tier: Number(turn.tier || 3),
        skillId: turn.skillId || '',
        prompt: turn.renderedPrompt || '',
        maxMarks,
        studentAnswerText: turn.studentAnswerDisplay || 'No written answer submitted',
        markingGuide: turn.markingGuide || key?.markingGuide || '',
        earnedMarks,
        autoMarked: false,
        feedback: String(prev?.feedback || '').slice(0, 500),
      };
    }

    const maxMarks = 1;
    totalMaxMarks += maxMarks;
    const earnedMarks = turn.isCorrect ? 1 : 0;
    totalEarnedMarks += earnedMarks;
    return {
      questionId: `${turn.itemId}#${turn.turnIndex}`,
      rawItemId: turn.itemId,
      order: idx + 1,
      type: 'adaptive_auto',
      tier: Number(turn.tier || 1),
      skillId: turn.skillId || '',
      prompt: turn.renderedPrompt || '',
      maxMarks,
      studentAnswerText: turn.studentAnswerDisplay || 'No answer recorded',
      correctAnswerText: turn.expectedDisplay || '',
      misconceptionId: turn.misconceptionId || null,
      earnedMarks,
      autoMarked: true,
      feedback: String(prev?.feedback || '').slice(0, 500),
    };
  });

  if (items.length === 0) {
    items.push({
      questionId: '__no_turns__',
      order: 1,
      type: 'adaptive_auto',
      tier: 1,
      skillId: '',
      prompt: 'No adaptive turns completed during the live window.',
      maxMarks: 1,
      studentAnswerText: 'No recorded activity',
      earnedMarks: 0,
      autoMarked: true,
      feedback: '',
    });
    totalMaxMarks = 1;
  }

  return {
    items,
    totalEarnedMarks,
    totalMaxMarks: Math.max(1, totalMaxMarks),
    overallFeedback: String(existingMark?.overallFeedback || '').slice(0, 1000),
    adaptiveSummary: summary,
  };
}

/* ==========================================================================
   Student Formative Test Subscriptions, Attempt Persistence & Results
   ========================================================================== */

export function subscribeStudentClassFormativeTests(classId, onData, onError) {
  return subscribeTestList(classId, ['waiting','live'], onData, onError);
}

export async function loadStudentQuestionSheet(classId, testId) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  try {
    const snap = await readDoc(
      store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'content', 'questions')
    );
    if (!snap.exists()) return [];
    return snap.data().questions || [];
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, `classes/${classId}/formativeTests/${testId}/content/questions`);
  }
}

export async function loadStudentAttempt(classId, testId, studentUid) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  try {
    const snap = await readDoc(
      store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'attempts', studentUid)
    );
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, `classes/${classId}/formativeTests/${testId}/attempts/${studentUid}`);
  }
}

export async function loadStudentReleasedResult(classId, testId, studentUid) {
  const store = await getStore();
  const readDoc = store.getDocFromServer || store.getDoc;
  try {
    const snap = await readDoc(
      store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'results', studentUid)
    );
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.GET, `classes/${classId}/formativeTests/${testId}/results/${studentUid}`);
  }
}

export async function recordWaitingRoomCheckIn({ classId, testId, studentUid, displayName }) {
  const store = await getStore();
  const path = `classes/${classId}/formativeTests/${testId}/attempts/${studentUid}`;
  const ref = store.doc(store.db, 'classes', classId, 'formativeTests', testId, 'attempts', studentUid);
  const existing = await loadStudentAttempt(classId, testId, studentUid);
  if (existing && (existing.status === 'in-progress' || existing.status === 'submitted')) {
    return existing;
  }

  const cleanName = String(displayName || 'Student').trim().slice(0, 120) || 'Student';
  try {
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
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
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
  const path = `classes/${classId}/formativeTests/${testId}/attempts/${studentUid}`;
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
      const cleanPartTexts =
        val.partTexts && typeof val.partTexts === 'object'
          ? Object.fromEntries(
              Object.entries(val.partTexts).map(([k, v]) => [String(k).slice(0, 12), String(v || '').slice(0, 2000)])
            )
          : null;
      sanitizedAnswers[qId] = {
        type: 'written',
        text: String(val.text || '').slice(0, 2000),
        ...(cleanPartTexts ? { partTexts: cleanPartTexts } : {}),
      };
    }
  }

  const nextStatus = submit ? 'submitted' : 'in-progress';
  const hasAnyAnswers = Object.keys(sanitizedAnswers).length > 0;

  try {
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
      const presence = {
        lastSeenAt: store.serverTimestamp(), updatedAt: store.serverTimestamp(), visibilityStatus,
        tabHiddenCount: Math.max(Number(existingAttempt.tabHiddenCount || 0), cleanCount),
        tabHiddenMs: Math.max(Number(existingAttempt.tabHiddenMs || 0), cleanMs),
      };
      if (!submit && !answersUpdated && existingAttempt.status === 'in-progress') {
        await store.updateDoc(ref, presence);
        return loadStudentAttempt(classId, testId, studentUid);
      }
      const patch = {
        displayName: cleanName,
        status: nextStatus,
        ...(answersUpdated || submit ? { answers: sanitizedAnswers } : {}),
        waitingJoinedAt: existingAttempt.waitingJoinedAt ?? null,
        startedAt: existingAttempt.startedAt ?? store.serverTimestamp(),
        submittedAt: submit ? store.serverTimestamp() : null,
        ...(answersUpdated || submit ? { lastSavedAt: store.serverTimestamp() } : {}),
        ...presence,
      };
      await store.updateDoc(ref, patch);
    }
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, path);
  }

  return loadStudentAttempt(classId, testId, studentUid);
}

export async function persistStudentAdaptiveAttempt(command) {
  const store = await getStore();
  await store.adaptiveTurn(command);
  return loadStudentAttempt(command.classId, command.testId, store.auth.currentUser.uid);
}

/**
 * Aggregate Fixed or Adaptive formative test results by question/bank item
 * directly from loaded questions, answer keys, attempts, and live marking drafts.
 */
export function buildFormativeQuestionAnalytics({
  test,
  questions = [],
  adaptiveBank = null,
  answerKey = [],
  studentList = [],
  markingDrafts = new Map(),
  existingMarksByUid = new Map(),
} = {}) {
  const isAdaptive = test?.mode === 'adaptive';

  if (isAdaptive) {
    const skillsById = new Map((adaptiveBank?.microSkills || []).map((s) => [s.skillId, s]));
    const miscReg = adaptiveBank?.misconceptions || {};
    const bankItems = Array.isArray(adaptiveBank?.items) ? adaptiveBank.items : [];
    const byItemId = new Map();

    bankItems.forEach((it, idx) => {
      const sk = skillsById.get(it.skillId) || null;
      byItemId.set(it.itemId, {
        order: idx + 1,
        questionId: it.itemId,
        type: it.kind === 'written_synthesis' || it.isAutoMarked === false ? 'written' : 'adaptive_auto',
        kind: it.kind || 'static_mcq',
        tier: Number(it.tier || 1),
        skillId: it.skillId || '',
        skillLabel: sk?.label || it.skillId || '',
        prompt: it.prompt || `Adaptive item (${it.templateKey || it.itemId})`,
        maxMarks: Number(it.maxMarks || 1),
        timesServed: 0,
        distinctStudents: 0,
        earnedSum: 0,
        maxSum: 0,
        avgPct: null,
        avgMark: null,
        miscCounts: new Map(),
        studentInstances: [],
        seenUids: new Set(),
      });
    });

    for (const st of studentList) {
      const sheet = markingDrafts.get(st.uid);
      if (!sheet || !Array.isArray(sheet.items)) continue;
      for (const item of sheet.items) {
        const rawId = item.rawItemId || item.questionId;
        if (!rawId || rawId === '__no_turns__') continue;
        if (!byItemId.has(rawId)) {
          const sk = skillsById.get(item.skillId) || null;
          byItemId.set(rawId, {
            order: byItemId.size + 1,
            questionId: rawId,
            type: item.type || 'adaptive_auto',
            kind: item.type || 'adaptive_auto',
            tier: Number(item.tier || 1),
            skillId: item.skillId || '',
            skillLabel: sk?.label || item.skillId || '',
            prompt: item.prompt || rawId,
            maxMarks: Number(item.maxMarks || 1),
            timesServed: 0,
            distinctStudents: 0,
            earnedSum: 0,
            maxSum: 0,
            avgPct: null,
            avgMark: null,
            miscCounts: new Map(),
            studentInstances: [],
            seenUids: new Set(),
          });
        }
        const bucket = byItemId.get(rawId);
        bucket.timesServed += 1;
        bucket.seenUids.add(st.uid);
        bucket.earnedSum += Number(item.earnedMarks || 0);
        bucket.maxSum += Number(item.maxMarks || 1);
        if (item.misconceptionId) {
          bucket.miscCounts.set(item.misconceptionId, (bucket.miscCounts.get(item.misconceptionId) || 0) + 1);
        }
        bucket.studentInstances.push({
          uid: st.uid,
          displayName: st.displayName,
          earnedMarks: Number(item.earnedMarks || 0),
          maxMarks: Number(item.maxMarks || 1),
          studentAnswerText: item.studentAnswerText || '',
        });
      }
    }

    const rows = [...byItemId.values()].map((b) => {
      const distinctStudents = b.seenUids.size;
      const avgPct = b.maxSum > 0 ? Math.round((b.earnedSum / b.maxSum) * 100) : null;
      const avgMark = b.timesServed > 0 ? Number((b.earnedSum / b.timesServed).toFixed(2)) : null;
      const topMisconceptions = [...b.miscCounts.entries()]
        .sort((a, b2) => b2[1] - a[1])
        .slice(0, 3)
        .map(([id, count]) => ({
          id,
          count,
          title: miscReg[id]?.title || id,
        }));
      return {
        order: b.order,
        questionId: b.questionId,
        type: b.type,
        kind: b.kind,
        tier: b.tier,
        skillId: b.skillId,
        skillLabel: b.skillLabel,
        prompt: b.prompt,
        maxMarks: b.maxMarks,
        attemptedCount: b.timesServed,
        distinctStudents,
        avgPct,
        avgMark,
        topMisconceptions,
        studentInstances: b.studentInstances,
      };
    });

    rows.sort((a, b) => {
      const aServed = a.attemptedCount > 0 ? 0 : 1;
      const bServed = b.attemptedCount > 0 ? 0 : 1;
      if (aServed !== bServed) return aServed - bServed;
      if (aServed === 0 && (a.avgPct ?? 100) !== (b.avgPct ?? 100)) {
        return (a.avgPct ?? 100) - (b.avgPct ?? 100);
      }
      return a.order - b.order;
    });

    return {
      mode: 'adaptive',
      totalStudents: studentList.length,
      totalQuestions: rows.length,
      attemptedQuestions: rows.filter((r) => r.attemptedCount > 0).length,
      rows,
    };
  }

  // Fixed-order formative test
  const keyById = new Map((answerKey || []).map((k) => [k.questionId, k]));
  const rows = (questions || []).map((q, idx) => {
    const maxMarks = Number(q.maxMarks || 1);
    const key = keyById.get(q.id);
    const isMcq = q.type === 'mcq';
    const options = Array.isArray(q.options) ? q.options : [];
    const correctIdx = Number.isInteger(key?.correctOptionIndex) ? key.correctOptionIndex : null;
    const optionCounts = isMcq ? options.map(() => 0) : [];

    let attemptedCount = 0;
    let correctCount = 0;
    let earnedSum = 0;
    let needsMarkingCount = 0;
    const studentInstances = [];

    for (const st of studentList) {
      const sheet = markingDrafts.get(st.uid);
      const item = sheet?.items?.find((it) => it.questionId === q.id) || null;
      if (!item) continue;

      if (isMcq) {
        const sel = Number.isInteger(item.studentOptionIndex) ? item.studentOptionIndex : null;
        if (sel !== null && sel >= 0 && sel < options.length) {
          attemptedCount += 1;
          optionCounts[sel] += 1;
          if (correctIdx !== null && sel === correctIdx) correctCount += 1;
          earnedSum += Number(item.earnedMarks || 0);
        }
        studentInstances.push({
          uid: st.uid,
          displayName: st.displayName,
          responded: sel !== null,
          earnedMarks: Number(item.earnedMarks || 0),
          maxMarks,
          studentAnswerText: item.studentAnswerText || 'No option selected',
        });
      } else {
        const hasResp = Boolean(item.hasResponse);
        const earned = Number(item.earnedMarks || 0);
        if (hasResp || earned > 0) {
          attemptedCount += 1;
          earnedSum += earned;
          if (earned === maxMarks) correctCount += 1;
          const savedMark = existingMarksByUid?.get(st.uid);
          if (hasResp && !savedMark && earned === 0) {
            needsMarkingCount += 1;
          }
        }
        studentInstances.push({
          uid: st.uid,
          displayName: st.displayName,
          responded: hasResp,
          earnedMarks: earned,
          maxMarks,
          studentAnswerText: item.studentAnswerText || 'No written answer submitted',
        });
      }
    }

    const avgPct =
      attemptedCount > 0 && maxMarks > 0
        ? Math.round((earnedSum / (maxMarks * attemptedCount)) * 100)
        : null;
    const avgMark = attemptedCount > 0 ? Number((earnedSum / attemptedCount).toFixed(2)) : null;

    const optionBreakdown = isMcq
      ? options.map((optText, oIdx) => ({
          index: oIdx,
          letter: String.fromCharCode(65 + oIdx),
          text: optText,
          count: optionCounts[oIdx] || 0,
          pct: attemptedCount > 0 ? Math.round(((optionCounts[oIdx] || 0) / attemptedCount) * 100) : 0,
          isCorrect: correctIdx === oIdx,
        }))
      : [];

    return {
      order: q.order || idx + 1,
      questionId: q.id,
      type: q.type || 'mcq',
      prompt: q.prompt || '',
      maxMarks,
      attemptedCount,
      unansweredCount: Math.max(0, studentList.length - attemptedCount),
      correctCount,
      avgPct,
      avgMark,
      needsMarkingCount,
      optionBreakdown,
      studentInstances,
    };
  });

  return {
    mode: 'fixed',
    totalStudents: studentList.length,
    totalQuestions: rows.length,
    attemptedQuestions: rows.filter((r) => r.attemptedCount > 0).length,
    rows,
  };
}

