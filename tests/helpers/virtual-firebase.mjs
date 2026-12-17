import { advanceSession } from '../../worker/session.js';
import { createHash } from 'node:crypto';

export function shaHex(str) {
  return createHash('sha256').update(String(str).trim().toLowerCase()).digest('hex');
}

/**
 * Shared stateful Firebase mock enforcing server-side rules logic across Phase 1-4
 * (RBAC, verified email, cross-class isolation, request.time gating, live test deadlines,
 * answer key isolation, monotonic visibility counters, and real-time multi-tab snapshots).
 */
export function createVirtualFirebaseHarness({ initialNowMs = Date.now() } = {}) {
  const cols = {
    admins: new Map([['admin-uid', { email: 'admin@pilot.test' }]]),
    teachers: new Map(),
    teacherInvites: new Map(),
    classes: new Map(),
    classInvites: new Map(),
    classMemberships: new Map(),
    privateLessonCatalog: new Map(),
    privateLessons: new Map(),
    clockSync: new Map(),
    liveGameCodes: new Map(),
  };
  const subDocs = new Map();
  let nowMs = initialNowMs;
  const pageHooks = new Map(); // page -> { getUser, setUser, notifySnapshots }
  const offlineUids = new Set();
  const forceFailQueryForUid = new Map(); // uid -> errorMsg

  const permError = (msg = 'Missing or insufficient permissions.') => {
    const e = new Error(msg);
    e.code = 'permission-denied';
    return e;
  };

  function assertNoNestedArrays(value, path = '') {
    if (value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const el = value[i];
        if (Array.isArray(el)) {
          throw new Error(
            `Function WriteBatch.set() called with invalid data. Nested arrays are not supported (found in field ${path || '<root>'}[${i}])`
          );
        }
        assertNoNestedArrays(el, `${path}[${i}]`);
      }
      return;
    }
    for (const [k, v] of Object.entries(value)) {
      assertNoNestedArrays(v, path ? `${path}.${k}` : k);
    }
  }

  function resolveMarkers(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj.__type === 'serverTimestamp') {
      return { seconds: Math.floor(nowMs / 1000), nanoseconds: (nowMs % 1000) * 1e6, __ts: nowMs };
    }
    if (obj.__type === 'timestamp') {
      return { seconds: Math.floor(obj.ms / 1000), nanoseconds: (obj.ms % 1000) * 1e6, __ts: obj.ms };
    }
    if (Array.isArray(obj)) return obj.map(resolveMarkers);
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = resolveMarkers(v);
    return out;
  }

  function toMs(val) {
    if (!val) return null;
    if (typeof val.__ts === 'number') return val.__ts;
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    return null;
  }

  function roleHelpers(user) {
    const isVerified = Boolean(user && user.emailVerified && user.email);
    const callerEmail = String(user?.email || '').trim().toLowerCase();
    const isAdmin = isVerified && (callerEmail === 'jackhughes.h@gmail.com' || cols.admins.has(user.uid));
    const isTeacher = isVerified && (isAdmin || cols.teachers.has(user.uid));
    const isClassOwner = (classId) => cols.classes.get(classId)?.teacherUid === user?.uid;
    const isActiveMember = (classId, uid = user?.uid) =>
      cols.classMemberships.get(`${classId}__${uid}`)?.status === 'active';
    return { isVerified, callerEmail, isAdmin, isTeacher, isClassOwner, isActiveMember };
  }

  function testDeadlineMs(test) {
    const s = toMs(test?.startedAt);
    const dur = Number(test?.durationMinutes || 0);
    if (s === null || !dur) return null;
    return s + dur * 60_000;
  }

  function getDocSync(user, pathStr) {
    const { isVerified, callerEmail, isAdmin, isTeacher, isClassOwner, isActiveMember } = roleHelpers(user);
    const parts = pathStr.split('/');

    if (parts.length === 2) {
      const [col, id] = parts;
      if (col === 'test' && id === 'connection') return { ok: true };
      if (col === 'admins') {
        if (!user || user.uid !== id) throw permError();
        return cols.admins.get(id) ?? null;
      }
      if (col === 'clockSync') {
        if (!user || user.uid !== id) throw permError();
        return cols.clockSync.get(id) ?? null;
      }
      if (col === 'teachers') {
        if (!isVerified || (user.uid !== id && !isAdmin)) throw permError();
        return cols.teachers.get(id) ?? null;
      }
      if (col === 'teacherInvites') {
        const docData = cols.teacherInvites.get(id) ?? null;
        if (!isVerified) throw permError();
        if (docData && !isAdmin && !(docData.emailLower === callerEmail && docData.status === 'pending')) throw permError();
        return docData;
      }
      if (col === 'classes') {
        const docData = cols.classes.get(id) ?? null;
        if (!isVerified) throw permError();
        if (docData && !isAdmin && docData.teacherUid !== user.uid && !isActiveMember(id)) {
          throw permError();
        }
        return docData;
      }
      if (col === 'classInvites') {
        const docData = cols.classInvites.get(id) ?? null;
        if (!isVerified) throw permError();
        if (docData && !isAdmin && docData.teacherUid !== user.uid && !(docData.emailLower === callerEmail && docData.status === 'pending')) {
          throw permError();
        }
        return docData;
      }
      if (col === 'classMemberships') {
        const docData = cols.classMemberships.get(id) ?? null;
        if (!isVerified) throw permError();
        if (docData && !isAdmin && docData.teacherUid !== user.uid && !(docData.studentUid === user.uid && docData.status === 'active')) {
          throw permError();
        }
        return docData;
      }
      if (col === 'privateLessonCatalog' || col === 'privateLessons') {
        if (!isTeacher) throw permError();
        return cols[col].get(id) ?? null;
      }
      if (col === 'liveGameCodes') {
        if (!isVerified) throw permError();
        return cols.liveGameCodes.get(id) ?? null;
      }
      throw permError();
    }

    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'assignments') {
      const classId = parts[1];
      const data = subDocs.get(pathStr) ?? null;
      if (!isVerified) throw permError();
      if (isAdmin || (isTeacher && isClassOwner(classId))) return data;
      if (!isActiveMember(classId)) throw permError();
      if (!data) return null;
      const rMs = toMs(data.releaseAt);
      if (data.status !== 'active' || (rMs !== null && rMs > nowMs)) throw permError();
      return data;
    }

    if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'assignments' && parts[4] === 'payload') {
      const classId = parts[1];
      const assignData = subDocs.get(`classes/${classId}/assignments/${parts[3]}`) ?? null;
      if (!isVerified) throw permError();
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) {
        if (!isActiveMember(classId) || !assignData) throw permError();
        const rMs = toMs(assignData.releaseAt);
        if (assignData.status !== 'active' || (rMs !== null && rMs > nowMs)) throw permError();
      }
      return subDocs.get(pathStr) ?? null;
    }

    // Phase 4 formative test document
    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'formativeTests') {
      const classId = parts[1];
      const data = subDocs.get(pathStr) ?? null;
      if (!isVerified) throw permError();
      if (isAdmin || (isTeacher && isClassOwner(classId))) return data;
      if (!isActiveMember(classId) || !data) throw permError();
      if (!['waiting', 'live', 'ended', 'released'].includes(data.status)) throw permError();
      return data;
    }

    // Phase 5 spaced practice config & progress
    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceConfig' && parts[3] === 'settings') {
      const classId = parts[1];
      if (!isVerified) throw permError();
      if (!(isAdmin || (isTeacher && isClassOwner(classId)) || isActiveMember(classId))) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceProgress') {
      const classId = parts[1];
      const studentUid = parts[3];
      if (!isVerified) throw permError();
      if (isAdmin || (isTeacher && isClassOwner(classId))) return subDocs.get(pathStr) ?? null;
      if (user.uid !== studentUid || !isActiveMember(classId)) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceGoalContrib') {
      const classId = parts[1];
      if (!isVerified) throw permError();
      if (!(isAdmin || (isTeacher && isClassOwner(classId)) || isActiveMember(classId))) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'timeline' && (parts[3] === 'plan' || parts[3] === 'notes')) {
      const classId = parts[1];
      const docId = parts[3];
      if (!isVerified) throw permError();
      if (docId === 'plan') {
        if (!(isAdmin || (isTeacher && isClassOwner(classId)) || isActiveMember(classId))) throw permError();
      } else {
        if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      }
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 4 && parts[0] === 'classes' && (parts[2] === 'lessonLogs' || parts[2] === 'reportDrafts' || parts[2] === 'catAssessments' || parts[2] === 'catMarkbooks')) {
      const classId = parts[1];
      if (!isVerified) throw permError();
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    // Unified slide-grounded question bank reviews & audit notes (teacher/admin only) & student-safe approvedBank
    if (parts.length === 4 && parts[0] === 'units' && (parts[2] === 'questionReviews' || parts[2] === 'auditNotes')) {
      if (!isVerified || !isTeacher) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 4 && parts[0] === 'units' && parts[2] === 'approvedBank') {
      if (!isVerified) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    // Phase 4 formative test subcollections
    if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'formativeTests') {
      const classId = parts[1];
      const testId = parts[3];
      const subCol = parts[4];
      const docId = parts[5];
      const test = subDocs.get(`classes/${classId}/formativeTests/${testId}`) ?? null;
      if (!isVerified) throw permError();

      if (subCol === 'content' && (docId === 'questions' || docId === 'adaptiveBank')) {
        if (isAdmin || (isTeacher && isClassOwner(classId))) return subDocs.get(pathStr) ?? null;
        if (docId === 'adaptiveBank' || !isActiveMember(classId) || !test || !['live', 'ended', 'released'].includes(test.status)) {
          throw permError();
        }
        return subDocs.get(pathStr) ?? null;
      }

      if (subCol === 'private' && docId === 'answerKey') {
        if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
        return subDocs.get(pathStr) ?? null;
      }

      if (subCol === 'attempts') {
        if (isAdmin || (isTeacher && isClassOwner(classId))) return subDocs.get(pathStr) ?? null;
        if (user.uid !== docId || !isActiveMember(classId)) throw permError();
        return subDocs.get(pathStr) ?? null;
      }

      if (subCol === 'marks') {
        if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
        return subDocs.get(pathStr) ?? null;
      }

      if (subCol === 'results') {
        if (isAdmin || (isTeacher && isClassOwner(classId))) return subDocs.get(pathStr) ?? null;
        if (user.uid !== docId || !isActiveMember(classId) || !test || !test.resultsReleased || test.status !== 'released') {
          throw permError();
        }
        return subDocs.get(pathStr) ?? null;
      }
    }

    // Live Games
    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'liveGames') {
      const classId = parts[1];
      if (!isVerified) throw permError();
      if (!(isAdmin || (isTeacher && isClassOwner(classId)) || isActiveMember(classId))) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'players') {
      const classId = parts[1];
      const studentUid = parts[5];
      if (!isVerified) throw permError();
      if (isAdmin || (isTeacher && isClassOwner(classId))) return subDocs.get(pathStr) ?? null;
      if (user.uid !== studentUid || !isActiveMember(classId)) throw permError();
      return subDocs.get(pathStr) ?? null;
    }

    if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'actions') {
      const classId = parts[1];
      const data = subDocs.get(pathStr) ?? null;
      if (!isVerified) throw permError();
      if (isAdmin || (isTeacher && isClassOwner(classId))) return data;
      if (!isActiveMember(classId) || !data || data.actorUid !== user.uid) throw permError();
      return data;
    }

    throw permError();
  }

  function listSync(user, colPath, filters) {
    const { isVerified, callerEmail, isAdmin, isTeacher, isClassOwner, isActiveMember } = roleHelpers(user);
    if (!isVerified) throw permError();
    const parts = colPath.split('/');
    let docs = [];

    if (parts.length === 1) {
      const col = parts[0];
      if (col === 'teachers') {
        if (!isAdmin && !filters.some((f) => f.field === 'uid' && f.value === user.uid)) throw permError();
        docs = [...cols.teachers.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'teacherInvites') {
        const matchesOwn = filters.some((f) => f.field === 'emailLower' && f.value === callerEmail)
          && filters.some((f) => f.field === 'status' && f.value === 'pending');
        if (!isAdmin && !matchesOwn) throw permError();
        docs = [...cols.teacherInvites.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classes') {
        const ownsQuery = filters.some((f) => f.field === 'teacherUid' && f.value === user.uid);
        if (!isAdmin && !ownsQuery) throw permError();
        docs = [...cols.classes.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classInvites') {
        const teacherQ = filters.some((f) => f.field === 'teacherUid' && f.value === user.uid);
        const studentQ = filters.some((f) => f.field === 'emailLower' && f.value === callerEmail)
          && filters.some((f) => f.field === 'status' && f.value === 'pending');
        if (!isAdmin && !teacherQ && !studentQ) throw permError();
        docs = [...cols.classInvites.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classMemberships') {
        const teacherQ = filters.some((f) => f.field === 'teacherUid' && f.value === user.uid);
        const studentQ = filters.some((f) => f.field === 'studentUid' && f.value === user.uid)
          && filters.some((f) => f.field === 'status' && f.value === 'active');
        if (!isAdmin && !teacherQ && !studentQ) throw permError();
        docs = [...cols.classMemberships.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'privateLessonCatalog') {
        if (!isTeacher) throw permError();
        docs = [...cols.privateLessonCatalog.entries()].map(([id, data]) => ({ id, data }));
      } else {
        throw permError();
      }
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'assignments') {
      const classId = parts[1];
      const prefix = `${colPath}/`;
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) {
        if (!isActiveMember(classId)) throw permError();
        const activeFilter = filters.some((f) => f.field === 'status' && f.value === 'active');
        const relFilter = filters.find((f) => f.field === 'releaseAt');
        if (!activeFilter || !relFilter) throw permError();
        if (relFilter.op === '<=' && toMs(relFilter.value) > nowMs) throw permError();
      }
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'formativeTests') {
      const classId = parts[1];
      if (forceFailQueryForUid.has(user.uid)) {
        throw permError(forceFailQueryForUid.get(user.uid));
      }
      const prefix = `${colPath}/`;
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) {
        if (!isActiveMember(classId)) throw permError();
        const statusInFilter = filters.find((f) => f.field === 'status' && f.op === 'in');
        const allowedStatuses = new Set(['waiting', 'live', 'ended', 'released']);
        if (!statusInFilter || !Array.isArray(statusInFilter.value) || !statusInFilter.value.every((s) => allowedStatuses.has(s))) {
          throw permError();
        }
      }
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (
      parts.length === 5 &&
      parts[0] === 'classes' &&
      parts[2] === 'formativeTests' &&
      ['attempts', 'marks', 'results'].includes(parts[4])
    ) {
      const classId = parts[1];
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'practiceProgress') {
      const classId = parts[1];
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'practiceGoalContrib') {
      const classId = parts[1];
      if (!(isAdmin || (isTeacher && isClassOwner(classId)) || isActiveMember(classId))) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'classes' && (parts[2] === 'lessonLogs' || parts[2] === 'reportDrafts' || parts[2] === 'catAssessments' || parts[2] === 'catMarkbooks')) {
      const classId = parts[1];
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'units' && (parts[2] === 'questionReviews' || parts[2] === 'auditNotes')) {
      if (!isTeacher) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'units' && parts[2] === 'approvedBank') {
      if (!isVerified) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'liveGames') {
      const classId = parts[1];
      const prefix = `${colPath}/`;
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) {
        if (!isActiveMember(classId)) throw permError();
        const statusFilter = filters.find((f) => f.field === 'status' && f.op === 'in');
        const allowed = new Set(['lobby', 'live', 'paused']);
        if (!statusFilter || !Array.isArray(statusFilter.value) || !statusFilter.value.every((s) => allowed.has(s))) {
          throw permError();
        }
      }
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 5 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'players') {
      const classId = parts[1];
      if (!(isAdmin || (isTeacher && isClassOwner(classId)))) throw permError();
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else if (parts.length === 5 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'actions') {
      const classId = parts[1];
      const isTeacherOwner = isAdmin || (isTeacher && isClassOwner(classId));
      if (!isTeacherOwner) {
        if (!isActiveMember(classId) || !filters.some((f) => f.field === 'actorUid' && f.value === user.uid)) {
          throw permError();
        }
      }
      const prefix = `${colPath}/`;
      docs = [...subDocs.entries()]
        .filter(([p]) => p.startsWith(prefix) && p.slice(prefix.length).indexOf('/') === -1)
        .map(([p, data]) => ({ id: p.split('/').pop(), data }));
    } else {
      throw permError();
    }

    return docs.filter(({ data }) =>
      filters.every((f) => {
        const v = data[f.field];
        if (f.op === '==') return v === f.value;
        if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(v);
        if (f.op === '<=') {
          const vm = toMs(v);
          const fm = toMs(f.value);
          return vm !== null && fm !== null && vm <= fm;
        }
        return true;
      })
    );
  }

  function applyOps(user, ops) {
    const { isVerified, callerEmail, isAdmin, isTeacher, isClassOwner, isActiveMember } = roleHelpers(user);
    if (!isVerified) throw permError();
    if (offlineUids.has(user.uid)) {
      const err = new Error('Simulated offline network failure');
      err.code = 'unavailable';
      throw err;
    }

    const resolvedOps = ops.map((op) => {
      if (op.type !== 'delete') assertNoNestedArrays(op.data);
      return { ...op, data: resolveMarkers(op.data) };
    });

    // Simulate getAfter for formative test batched creation & results release
    const plannedTests = new Map();
    for (const op of resolvedOps) {
      const p = op.path.split('/');
      if (p.length === 4 && p[0] === 'classes' && p[2] === 'formativeTests') {
        const prev = subDocs.get(op.path);
        plannedTests.set(op.path, op.type === 'update' ? { ...prev, ...op.data } : op.data);
      }
    }

    const isClaimTeacher = resolvedOps.some((o) => o.path.startsWith('teachers/') && o.type === 'set');
    if (isClaimTeacher && !isAdmin) {
      const tOp = resolvedOps.find((o) => o.path.startsWith('teachers/'));
      const invOp = resolvedOps.find((o) => o.path.startsWith('teacherInvites/'));
      const invExisting = invOp && cols.teacherInvites.get(invOp.path.split('/')[1]);
      if (!tOp || !invOp || !invExisting || invExisting.status !== 'pending' || invExisting.emailLower !== callerEmail) {
        throw permError('Invalid teacher invite claim.');
      }
    }

    for (const op of resolvedOps) {
      const parts = op.path.split('/');
      if (parts.length === 2) {
        const [col, id] = parts;
        if (col === 'clockSync') {
          if (user.uid !== id) throw permError();
          cols.clockSync.set(id, op.data);
          continue;
        }
        if (col === 'teachers') {
          if (op.type === 'delete') {
            if (!isAdmin) throw permError();
            cols.teachers.delete(id);
            continue;
          }
          if (!isAdmin && !(user.uid === id && op.data.claimedInviteId)) throw permError();
          cols.teachers.set(id, op.type === 'update' ? { ...cols.teachers.get(id), ...op.data } : op.data);
          continue;
        }
        if (col === 'teacherInvites') {
          const prev = cols.teacherInvites.get(id);
          if (!isAdmin) {
            if (!prev || prev.status !== 'pending' || prev.emailLower !== callerEmail || op.data.status !== 'claimed') {
              throw permError();
            }
          }
          cols.teacherInvites.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'privateLessonCatalog' || col === 'privateLessons') {
          if (!isAdmin) throw permError();
          cols[col].set(id, op.data);
          continue;
        }
        if (col === 'classes') {
          if (!isTeacher) throw permError();
          const prev = cols.classes.get(id);
          if (prev && !isAdmin && prev.teacherUid !== user.uid) throw permError();
          if (op.type === 'delete') cols.classes.delete(id);
          else cols.classes.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'classInvites') {
          const prev = cols.classInvites.get(id);
          if (op.type === 'update' && op.data.status === 'claimed') {
            if (!prev || prev.status !== 'pending' || prev.emailLower !== callerEmail) throw permError();
            const mOp = resolvedOps.find((m) => m.path === `classMemberships/${prev.classId}__${user.uid}`);
            if (!mOp || mOp.data.status !== 'active') throw permError();
            cols.classInvites.set(id, { ...prev, ...op.data });
            continue;
          }
          if (!isTeacher) throw permError();
          const cId = prev?.classId || op.data?.classId;
          if (!isAdmin && !isClassOwner(cId)) throw permError();
          cols.classInvites.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'classMemberships') {
          const prev = cols.classMemberships.get(id);
          if (op.type === 'set' && !prev) {
            const inv = cols.classInvites.get(op.data.sourceInviteId);
            if (!inv || inv.status !== 'pending' || inv.emailLower !== callerEmail || op.data.studentUid !== user.uid) {
              throw permError();
            }
            cols.classMemberships.set(id, op.data);
            continue;
          }
          if (!isTeacher) throw permError();
          const cId = prev?.classId || op.data?.classId;
          if (!isAdmin && !isClassOwner(cId)) throw permError();
          if (op.type === 'delete') cols.classMemberships.delete(id);
          else cols.classMemberships.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'liveGameCodes') {
          if (!isTeacher) throw permError();
          const prev = cols.liveGameCodes.get(id);
          const targetClassId = prev?.classId || op.data?.classId;
          if (!isAdmin && (!isClassOwner(targetClassId) || (prev && prev.teacherUid !== user.uid))) {
            throw permError();
          }
          if (op.type === 'delete') cols.liveGameCodes.delete(id);
          else cols.liveGameCodes.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'assignments') {
        if (!isTeacher || (!isAdmin && !isClassOwner(parts[1]))) throw permError();
        const prev = subDocs.get(op.path);
        subDocs.set(op.path, op.type === 'update' ? { ...prev, ...op.data } : op.data);
        continue;
      } else if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'assignments' && parts[4] === 'payload') {
        if (!isTeacher || (!isAdmin && !isClassOwner(parts[1]))) throw permError();
        subDocs.set(op.path, op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceConfig' && parts[3] === 'settings') {
        if (!isTeacher || (!isAdmin && !isClassOwner(parts[1]))) throw permError();
        if (op.data && 'classGoal' in op.data) {
          const g = op.data.classGoal;
          const validGoal =
            g &&
            typeof g === 'object' &&
            !Array.isArray(g) &&
            typeof g.enabled === 'boolean' &&
            Number.isInteger(g.targetReviews) &&
            g.targetReviews >= 20 &&
            g.targetReviews <= 5000 &&
            typeof g.rewardLabel === 'string' &&
            g.rewardLabel.length <= 80;
          if (!validGoal) throw permError('Invalid classGoal on practiceConfig.');
        }
        subDocs.set(op.path, op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceProgress') {
        const classId = parts[1];
        const studentUid = parts[3];
        if (op.type === 'delete') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          subDocs.delete(op.path);
          continue;
        }
        if (user.uid !== studentUid || !isActiveMember(classId)) throw permError();
        subDocs.set(op.path, op.type === 'update' ? { ...subDocs.get(op.path), ...op.data } : op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'practiceGoalContrib') {
        const classId = parts[1];
        const studentUid = parts[3];
        if (op.type === 'delete') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          subDocs.delete(op.path);
          continue;
        }
        if (user.uid !== studentUid || !isActiveMember(classId)) throw permError();
        const prev = subDocs.get(op.path) || null;
        const incoming = op.type === 'update' ? { ...(prev || {}), ...op.data } : op.data;
        const keys = incoming && typeof incoming === 'object' ? Object.keys(incoming) : [];
        const allowedKeys = ['classId', 'studentUid', 'weekKey', 'reviewCount', 'dailyGoalsHit', 'updatedAt'];
        const hasExactKeys =
          keys.length === allowedKeys.length && allowedKeys.every((k) => keys.includes(k));
        if (
          !hasExactKeys ||
          incoming.classId !== classId ||
          incoming.studentUid !== studentUid ||
          !/^\d{4}-W\d{2}$/.test(String(incoming.weekKey || '')) ||
          !Number.isInteger(incoming.reviewCount) ||
          incoming.reviewCount < 0 ||
          incoming.reviewCount > 2000 ||
          !Number.isInteger(incoming.dailyGoalsHit) ||
          incoming.dailyGoalsHit < 0 ||
          incoming.dailyGoalsHit > 7
        ) {
          throw permError('Invalid practiceGoalContrib payload.');
        }
        if (!prev) {
          if (incoming.reviewCount > 25 || incoming.dailyGoalsHit > 1) {
            throw permError('Initial practiceGoalContrib exceeds per-session cap.');
          }
        } else if (incoming.weekKey === prev.weekKey) {
          if (
            incoming.reviewCount < prev.reviewCount ||
            incoming.reviewCount > prev.reviewCount + 25 ||
            incoming.dailyGoalsHit < prev.dailyGoalsHit ||
            incoming.dailyGoalsHit > prev.dailyGoalsHit + 1
          ) {
            throw permError('Same-week practiceGoalContrib delta out of bounds.');
          }
        } else if (incoming.weekKey > prev.weekKey) {
          if (incoming.reviewCount > 25 || incoming.dailyGoalsHit > 1) {
            throw permError('New-week practiceGoalContrib reset exceeds cap.');
          }
        } else {
          throw permError('Cannot decrement practiceGoalContrib weekKey.');
        }
        subDocs.set(op.path, incoming);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'timeline' && (parts[3] === 'plan' || parts[3] === 'notes')) {
        const classId = parts[1];
        if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
        if (op.type === 'delete') subDocs.delete(op.path);
        else subDocs.set(op.path, op.type === 'update' ? { ...subDocs.get(op.path), ...op.data } : op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && (parts[2] === 'lessonLogs' || parts[2] === 'reportDrafts' || parts[2] === 'catAssessments' || parts[2] === 'catMarkbooks')) {
        const classId = parts[1];
        if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
        if (parts[2] === 'reportDrafts' && !['t1', 'sem1', 't3', 'sem2', 'year'].includes(parts[3])) {
          throw permError('Invalid report periodId.');
        }
        if (op.type === 'delete') subDocs.delete(op.path);
        else subDocs.set(op.path, op.type === 'update' ? { ...subDocs.get(op.path), ...op.data } : op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'units' && (parts[2] === 'questionReviews' || parts[2] === 'auditNotes' || parts[2] === 'approvedBank')) {
        if (!isTeacher) throw permError();
        if (parts[2] === 'approvedBank' && op.data?.itemPayload && 'markingGuide' in op.data.itemPayload) {
          throw permError('markingGuide is not allowed inside student-readable approvedBank.');
        }
        if (op.type === 'delete') subDocs.delete(op.path);
        else subDocs.set(op.path, op.type === 'update' ? { ...subDocs.get(op.path), ...op.data } : op.data);
        continue;
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'formativeTests') {
        const classId = parts[1];
        if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
        const prev = subDocs.get(op.path);
        const next = op.type === 'update' ? { ...prev, ...op.data } : op.data;
        if (prev && prev.status === 'live' && op.data.status === 'ended') {
          // early close
        } else if (prev && !['draft', 'waiting'].includes(prev.status) && op.data.status !== 'released' && op.data.status !== 'ended') {
          throw permError('Test session cannot return to draft after starting.');
        }
        if (prev && ['draft', 'waiting'].includes(prev.status) && next.status === 'live') {
          if (next.questionCount < 1 || next.totalMarks < 1) throw permError();
          const mode = next.mode || 'fixed';
          const contentPath =
            mode === 'adaptive'
              ? `${op.path}/content/adaptiveBank`
              : `${op.path}/content/questions`;
          if (!subDocs.has(contentPath) || !subDocs.has(`${op.path}/private/answerKey`)) {
            throw permError('Questions/bank and answer key required before start.');
          }
        }
        if (next.status === 'released' && prev) {
          const dl = testDeadlineMs(prev);
          if (!['ended', 'released'].includes(prev.status) && !(prev.status === 'live' && dl !== null && nowMs > dl)) {
            throw permError('Cannot release results before session ends.');
          }
        }
        subDocs.set(op.path, next);
        continue;
      } else if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'formativeTests') {
        const classId = parts[1];
        const testId = parts[3];
        const subCol = parts[4];
        const docId = parts[5];
        const testPath = `classes/${classId}/formativeTests/${testId}`;
        const afterTest = plannedTests.get(testPath) || subDocs.get(testPath);
        const curTest = subDocs.get(testPath);

        if ((subCol === 'content' && (docId === 'questions' || docId === 'adaptiveBank')) || (subCol === 'private' && docId === 'answerKey')) {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          if (!afterTest || !['draft', 'waiting'].includes(afterTest.status)) {
            throw permError('Questions and answer keys are frozen once live.');
          }
          subDocs.set(op.path, op.data);
          continue;
        }

        if (subCol === 'attempts') {
          if (user.uid !== docId || !isActiveMember(classId) || !curTest) throw permError();
          const prev = subDocs.get(op.path);
          if (prev && (prev.submittedAt !== null || prev.status === 'submitted')) {
            throw permError('Submitted attempts are locked.');
          }
          const next = op.type === 'update' ? { ...prev, ...op.data } : op.data;
          if (curTest.status === 'waiting') {
            if (next.status !== 'waiting' || Object.keys(next.answers || {}).length > 0 || next.adaptive !== undefined) {
              throw permError('Cannot write answers during waiting room.');
            }
          } else if (curTest.status === 'live') {
            const dl = testDeadlineMs(curTest);
            if (dl === null || nowMs > dl) throw permError('Formative test timer expired.');
            if (prev && (next.tabHiddenCount < prev.tabHiddenCount || next.tabHiddenMs < prev.tabHiddenMs)) {
              throw permError('Visibility counters cannot decrease.');
            }
            if (
              prev?.adaptive &&
              (!next.adaptive || (next.adaptive.turnHistory?.length || 0) < (prev.adaptive.turnHistory?.length || 0))
            ) {
              throw permError('Adaptive turn history is append-only.');
            }
          } else {
            throw permError('Formative test is closed.');
          }
          subDocs.set(op.path, next);
          continue;
        }

        if (subCol === 'marks') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          subDocs.set(op.path, op.data);
          continue;
        }

        if (subCol === 'results') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          if (!afterTest || !afterTest.resultsReleased) throw permError('Results not released.');
          subDocs.set(op.path, op.data);
          continue;
        }
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'liveGames') {
        const classId = parts[1];
        if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
        if (op.type === 'delete') {
          subDocs.delete(op.path);
        } else {
          const prev = subDocs.get(op.path);
          if (prev && prev.status === 'ended' && !isAdmin) throw permError('Ended live game is locked.');
          subDocs.set(op.path, op.type === 'update' ? { ...prev, ...op.data } : op.data);
        }
        continue;
      } else if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'players') {
        const classId = parts[1];
        const gameId = parts[3];
        const studentUid = parts[5];
        const gamePath = `classes/${classId}/liveGames/${gameId}`;
        const curGame = subDocs.get(gamePath);
        if (op.type === 'delete') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          subDocs.delete(op.path);
          continue;
        }
        const prev = subDocs.get(op.path);
        const next = op.type === 'update' ? { ...prev, ...op.data } : op.data;
        if (isTeacher && (isAdmin || isClassOwner(classId))) {
          subDocs.set(op.path, next);
          continue;
        }
        if (user.uid !== studentUid || !isActiveMember(classId) || !curGame) throw permError();
        if (prev?.kicked || next.kicked) throw permError('Removed from live game.');
        if (prev && (next.answeredCount < prev.answeredCount || next.correctCount < prev.correctCount || next.bestStreak < prev.bestStreak)) {
          throw permError('Student counters cannot decrease.');
        }
        if (op.type === 'set' && !prev && !['lobby', 'live', 'paused'].includes(curGame.status)) {
          throw permError('Game already ended.');
        }
        subDocs.set(op.path, next);
        continue;
      } else if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'liveGames' && parts[4] === 'actions') {
        const classId = parts[1];
        const gameId = parts[3];
        const curGame = subDocs.get(`classes/${classId}/liveGames/${gameId}`);
        if (op.type === 'delete') {
          if (!isTeacher || (!isAdmin && !isClassOwner(classId))) throw permError();
          subDocs.delete(op.path);
          continue;
        }
        const prev = subDocs.get(op.path);
        const next = op.type === 'update' ? { ...prev, ...op.data } : op.data;
        if (op.type === 'set' && !prev) {
          if (!isActiveMember(classId) || next.actorUid !== user.uid || next.targetUid === user.uid || next.status !== 'pending' || curGame?.status !== 'live') {
            throw permError();
          }
          subDocs.set(op.path, next);
          continue;
        }
        if (!isTeacher || (!isAdmin && !isClassOwner(classId)) || !prev || prev.status !== 'pending') {
          throw permError();
        }
        subDocs.set(op.path, next);
        continue;
      }

      throw permError(`Unsupported write path: ${op.path}`);
    }

    notifyAllPages();
  }

  function notifyAllPages(perfDeltaMs = 0) {
    for (const [page] of pageHooks.entries()) {
      page
        .evaluate((delta) => {
          if (delta) {
            window.__vf_perfShiftMs = (window.__vf_perfShiftMs || 0) + delta;
          }
          return window.__vf_notifySnapshots?.();
        }, perfDeltaMs)
        .catch(() => {});
    }
  }

  return {
    adaptiveTurn(user, command) {
      const {classId, testId, action} = command;
      const uid = user.uid;
      if (offlineUids.has(uid)) throw new Error('Offline');
      const base = 'classes/'+classId+'/formativeTests/'+testId;
      const test = subDocs.get(base);
      const remainingMs = testDeadlineMs(test) - nowMs;
      if (!roleHelpers(user).isActiveMember(classId) || test.status !== 'live' || remainingMs <= 0) throw permError();
      const path = base+'/attempts/'+uid;
      const attempt = subDocs.get(path);
      const adaptive = advanceSession({test,bank:subDocs.get(base+'/content/adaptiveBank'),uid,attempt,command,remainingMs});
      const stamp = resolveMarkers({__type:'serverTimestamp'});
      subDocs.set(path,{...attempt, classId,testId, studentUid:uid, adaptive, status:'in-progress', startedAt:attempt?.startedAt || stamp,
        answers:{}, lastSavedAt: ['draft','advance'].includes(action) ? stamp : attempt?.lastSavedAt || null,
        updatedAt:stamp,lastSeenAt:stamp, visibilityStatus:command.visibilityStatus, tabHiddenCount:command.tabHiddenCount,tabHiddenMs:command.tabHiddenMs});
      notifyAllPages();
    },
    seedTestHistory(classId, count) {
      for (let i = 0; i < count; i++) {
        const testId = 'archived-'+i;
        subDocs.set('classes/'+classId+'/formativeTests/'+testId, {
          classId, testId, title:'Archived test '+i, status:'ended', durationMinutes:5, updatedAt:{__ts:nowMs-i*1000}
        });
      }
      notifyAllPages();
    },
    seedSubDoc(path, data) {
      subDocs.set(String(path), resolveMarkers(data));
      notifyAllPages();
    },
    registerPage(page, hooks) {
      pageHooks.set(page, hooks);
      return () => pageHooks.delete(page);
    },
    advanceTime(ms) {
      nowMs += ms;
      notifyAllPages(ms);
    },
    getNowMs() {
      return nowMs;
    },
    setOfflineForUid(uid, offline) {
      if (offline) offlineUids.add(uid);
      else offlineUids.delete(uid);
    },
    setFailFormativeQueryForUid(uid, message) {
      if (message) forceFailQueryForUid.set(uid, message);
      else forceFailQueryForUid.delete(uid);
      notifyAllPages(0);
    },
    recordPasswordReset(email) {
      if (!Array.isArray(cols.passwordResets)) cols.passwordResets = [];
      cols.passwordResets.push(String(email || '').trim().toLowerCase());
    },
    getState() {
      return {
        classes: [...cols.classes.entries()].map(([id, data]) => ({ id, ...data })),
        memberships: [...cols.classMemberships.values()],
        invites: [...cols.classInvites.values()],
        teachers: [...cols.teachers.values()],
        subDocs: new Map(subDocs),
        passwordResets: Array.isArray(cols.passwordResets) ? [...cols.passwordResets] : [],
      };
    },
    getDocSync,
    listSync,
    applyOps,
  };
}

function buildVirtualFirebaseMockModuleBody() {
  return `
    let tokenVerified = false;
    function attachToken(user) {
      tokenVerified = Boolean(user?.emailVerified && user.email !== 'student-a@pilot.test');
      if (user) user.getIdTokenResult = async (forceRefresh) => {
        if (forceRefresh) tokenVerified = user.emailVerified;
        return { claims: { email_verified: tokenVerified } };
      };
      return user;
    }
    function requireFreshToken(path) {
      if (current?.emailVerified && !tokenVerified && path !== 'admins/' + current.uid) {
        throw Object.assign(new Error('Stale verification token'), { code: 'permission-denied' });
      }
    }
    let current = attachToken(await window.__vf_getUser());
    const listeners = new Set();
    const snapshotSubs = new Set();

    window.__vf_notifySnapshots = async () => {
      for (const sub of [...snapshotSubs]) {
        await sub.run();
      }
    };

    const auth = {
      get currentUser() { return current; },
      async authStateReady() {},
    };
    async function notify() {
      for (const cb of listeners) await cb(current);
    }
    class GoogleAuthProvider { setCustomParameters() {} }
    function onAuthStateChanged(_auth, cb) {
      listeners.add(cb);
      Promise.resolve().then(() => cb(current));
      return () => listeners.delete(cb);
    }
    async function signInWithEmailAndPassword(_auth, email) {
      current = attachToken(await window.__vf_signInEmail(email));
      await notify();
      return { user: current };
    }
    async function signOut() {
      current = null;
      await window.__vf_signOut();
      await notify();
    }
    const db = {};
    const collection = (_db, ...segs) => ({ __kind: 'col', path: segs.join('/') });
    const doc = (_target, ...segs) => ({
      __kind: 'doc',
      path: _target && _target.__kind === 'col' ? _target.path + '/' + segs.join('/') : segs.join('/'),
    });
    const where = (field, op, value) => ({ __kind: 'where', field, op, value });
    const orderBy = (field, dir = 'asc') => ({ __kind: 'orderBy', field, dir });
    const limit = size => ({ __kind: 'limit', size });
    const query = (col, ...constraints) => ({
      __kind: 'query',
      path: col.path,
      limit: constraints.find(c => c.__kind === 'limit')?.size,
      orders: constraints.filter((c) => c && c.__kind === 'orderBy'),
      filters: constraints.filter((c) => c && c.__kind === 'where'),
    });
    const serverTimestamp = () => ({ __type: 'serverTimestamp' });
    const Timestamp = {
      now: () => ({ seconds: Math.floor(Date.now() / 1000), nanoseconds: 0, __ts: Date.now() }),
      fromDate: (d) => ({ seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0, __ts: d.getTime() }),
    };
    async function getDoc(ref) {
      requireFreshToken(ref.path);
      const data = await window.__vf_getDoc(ref.path);
      return {
        id: ref.path.split('/').pop(),
        exists: () => data !== null && data !== undefined,
        data: () => data,
      };
    }
    const getDocFromServer = getDoc;
    function orderVal(v) {
      if (v === null || v === undefined) return 0;
      if (typeof v === 'number') return v;
      if (typeof v?.__ts === 'number') return v.__ts;
      if (typeof v?.seconds === 'number') return v.seconds * 1000;
      return String(v);
    }
    async function getDocs(q) {
      const pathStr = q.path;
      requireFreshToken(pathStr);
      const filters = q.__kind === 'query' ? q.filters : [];
      let rows = await window.__vf_listDocs(pathStr, filters);
      const orders = q.__kind === 'query' && Array.isArray(q.orders) ? q.orders : [];
      if (orders.length > 0) {
        rows = [...rows].sort((a, b) => {
          for (const ord of orders) {
            const av = orderVal(a.data?.[ord.field]);
            const bv = orderVal(b.data?.[ord.field]);
            if (av !== bv) {
              const cmp = av < bv ? -1 : 1;
              return ord.dir === 'desc' ? -cmp : cmp;
            }
          }
          return 0;
        });
      }
      if (q.limit) rows = rows.slice(0,q.limit);
      return {
        docs: rows.map((r) => ({ id: r.id, exists: () => true, data: () => r.data })),
      };
    }
    function onSnapshot(target, onNext, onError) {
      let active = true;
      let lastJson = null;
      const run = async () => {
        if (!active) return;
        try {
          if (target.__kind === 'doc') {
            const snap = await getDoc(target);
            if (!active) return;
            const json = JSON.stringify(snap.data());
            if (json !== lastJson) {
              lastJson = json;
              onNext(snap);
            }
          } else {
            const snap = await getDocs(target);
            if (!active) return;
            const json = JSON.stringify(snap.docs.map((d) => [d.id, d.data()]));
            if (json !== lastJson) {
              lastJson = json;
              onNext(snap);
            }
          }
        } catch (err) {
          if (active && typeof onError === 'function') onError(err);
        }
      };
      const entry = { run };
      snapshotSubs.add(entry);
      Promise.resolve().then(run);
      return () => {
        active = false;
        snapshotSubs.delete(entry);
      };
    }
    function assertClientNoNestedArrays(value, fnName, path = '') {
      if (value === null || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
          const el = value[i];
          if (Array.isArray(el)) {
            throw new Error(
              'Function ' + fnName + '() called with invalid data. Nested arrays are not supported (found in field ' + (path || '<root>') + '[' + i + '])'
            );
          }
          assertClientNoNestedArrays(el, fnName, path + '[' + i + ']');
        }
        return;
      }
      for (const [k, v] of Object.entries(value)) {
        assertClientNoNestedArrays(v, fnName, path ? path + '.' + k : k);
      }
    }
    async function setDoc(ref, data) {
      assertClientNoNestedArrays(data, 'setDoc');
      await window.__vf_commitOps([{ type: 'set', path: ref.path, data }]);
    }
    async function updateDoc(ref, data) {
      assertClientNoNestedArrays(data, 'updateDoc');
      await window.__vf_commitOps([{ type: 'update', path: ref.path, data }]);
    }
    async function deleteDoc(ref) {
      await window.__vf_commitOps([{ type: 'delete', path: ref.path }]);
    }
    function writeBatch() {
      const ops = [];
      return {
        set: (ref, data) => {
          assertClientNoNestedArrays(data, 'WriteBatch.set');
          ops.push({ type: 'set', path: ref.path, data });
        },
        update: (ref, data) => {
          assertClientNoNestedArrays(data, 'WriteBatch.update');
          ops.push({ type: 'update', path: ref.path, data });
        },
        delete: (ref) => ops.push({ type: 'delete', path: ref.path }),
        commit: () => window.__vf_commitOps(ops),
      };
    }
    async function runTransaction(_db, updateFunction) {
      const ops = [];
      const tx = {
        get: (ref) => getDoc(ref),
        set: (ref, data) => {
          assertClientNoNestedArrays(data, 'Transaction.set');
          ops.push({ type: 'set', path: ref.path, data });
        },
        update: (ref, data) => {
          assertClientNoNestedArrays(data, 'Transaction.update');
          ops.push({ type: 'update', path: ref.path, data });
        },
        delete: (ref) => ops.push({ type: 'delete', path: ref.path }),
      };
      const res = await updateFunction(tx);
      if (ops.length > 0) {
        await window.__vf_commitOps(ops);
      }
      return res;
    }
    const OperationType = { CREATE:'create', UPDATE:'update', DELETE:'delete', LIST:'list', GET:'get', WRITE:'write' };
    function handleFirestoreError(err, operationType, path) {
      if (operationType && path) {
        console.error('Firestore Error: ', JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
          operationType,
          path,
          authInfo: { userId: current?.uid ?? null, email: current?.email ?? null, emailVerified: current?.emailVerified ?? null }
        }));
      }
      throw err;
    }
    async function testConnection() { return null; }
    export { testConnection, handleFirestoreError, OperationType };
    export default {
      adaptiveTurn: window.__vf_adaptiveTurn, app: {}, auth, db, GoogleAuthProvider,
      signInWithPopup: async () => { throw new Error('Use email sign-in in test harness'); },
      signInWithEmailAndPassword,
      createUserWithEmailAndPassword: signInWithEmailAndPassword,
      sendPasswordResetEmail: async (_auth, email) => {
        await window.__vf_sendPasswordReset(email);
      },
      sendEmailVerification: async () => {},
      updateProfile: async () => {},
      reload: async () => {},
      signOut, onAuthStateChanged, onSnapshot,
      collection, doc, getDoc, getDocFromServer, getDocs, setDoc, updateDoc, deleteDoc,
      query, where, orderBy, limit, writeBatch, runTransaction, Timestamp, serverTimestamp,
      testConnection, handleFirestoreError, OperationType,
    };
  `;
}

function makePerfShiftInitScript() {
  return () => {
    const origPerfNow = performance.now.bind(performance);
    window.__vf_perfShiftMs = 0;
    Object.defineProperty(performance, 'now', {
      configurable: true,
      value: () => origPerfNow() + (window.__vf_perfShiftMs || 0),
    });
  };
}

async function attachVirtualFirebaseBindings(target, harness, getUser, setUser) {
  await target.addInitScript(makePerfShiftInitScript());
  await target.route('https://**', (route) => route.abort());

  await target.exposeFunction('__vf_adaptiveTurn', (command) => harness.adaptiveTurn(getUser(), command));
  await target.exposeFunction('__vf_getUser', () => getUser());
  await target.exposeFunction('__vf_signInEmail', (email) => {
    const clean = String(email || '').trim().toLowerCase();
    const uid =
      clean === 'jackhughes.h@gmail.com'
        ? 'owner-uid'
        : `uid-${shaHex(clean).slice(0, 12)}`;
    const user = { uid, email: clean, emailVerified: true, displayName: clean.split('@')[0], providerData: [] };
    setUser(user);
    return user;
  });
  await target.exposeFunction('__vf_signOut', () => {
    setUser(null);
  });
  await target.exposeFunction('__vf_sendPasswordReset', (email) => {
    harness.recordPasswordReset(email);
  });
  await target.exposeFunction('__vf_getDoc', (pathStr) => harness.getDocSync(getUser(), pathStr));
  await target.exposeFunction('__vf_listDocs', (colPath, filters) => harness.listSync(getUser(), colPath, filters));
  await target.exposeFunction('__vf_commitOps', (ops) => harness.applyOps(getUser(), ops));

  const mockModuleBody = buildVirtualFirebaseMockModuleBody();
  await target.route(/\/pilot-firebase[^/]*\.js(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: mockModuleBody })
  );
}

export async function mountVirtualFirebase(page, harness, initialUser = null) {
  let pageUser = initialUser;
  const disposeHook = harness.registerPage(page, {
    getUser: () => pageUser,
    setUser: (u) => { pageUser = u; },
  });
  page.on('close', disposeHook);

  await attachVirtualFirebaseBindings(
    page,
    harness,
    () => pageUser,
    (u) => { pageUser = u; }
  );
}

export async function mountVirtualFirebaseContext(context, harness, initialUser = null) {
  let ctxUser = initialUser;
  const registerPage = (pg) => {
    const disposeHook = harness.registerPage(pg, {
      getUser: () => ctxUser,
      setUser: (u) => { ctxUser = u; },
    });
    pg.on('close', disposeHook);
  };
  for (const existingPage of context.pages()) {
    registerPage(existingPage);
  }
  context.on('page', registerPage);

  await attachVirtualFirebaseBindings(
    context,
    harness,
    () => ctxUser,
    (u) => { ctxUser = u; }
  );
}
