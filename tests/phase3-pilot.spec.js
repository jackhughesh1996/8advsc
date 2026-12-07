import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { PILOT_PRIVATE_LESSON_FIXTURE } from '../scripts/pilot-seed-data.mjs';

function shaHex(str) {
  return createHash('sha256').update(String(str).trim().toLowerCase()).digest('hex');
}

/**
 * Shared stateful Firebase mock enforcing server-side rules logic (RBAC, verified email,
 * cross-class isolation, deterministic IDs, request.time gating, and withdrawal denial).
 */
function createVirtualFirebaseHarness() {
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
  };
  // subcollections: assignments & payloads keyed by full path
  const subDocs = new Map();
  let nowMs = Date.now();
  let currentUser = null;

  const isVerified = () => Boolean(currentUser && currentUser.emailVerified && currentUser.email);
  const callerEmail = () => String(currentUser?.email || '').trim().toLowerCase();
  const isAdmin = () =>
    isVerified() && (callerEmail() === 'jackhughes.h@gmail.com' || cols.admins.has(currentUser.uid));
  const isTeacher = () => isVerified() && (isAdmin() || cols.teachers.has(currentUser.uid));
  const isClassOwner = (classId) => cols.classes.get(classId)?.teacherUid === currentUser?.uid;
  const isActiveMember = (classId, uid) =>
    cols.classMemberships.get(`${classId}__${uid}`)?.status === 'active';

  function resolveMarkers(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj.__type === 'serverTimestamp') return { seconds: Math.floor(nowMs / 1000), nanoseconds: (nowMs % 1000) * 1e6, __ts: nowMs };
    if (obj.__type === 'timestamp') return { seconds: Math.floor(obj.ms / 1000), nanoseconds: (obj.ms % 1000) * 1e6, __ts: obj.ms };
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

  function permError(msg = 'Missing or insufficient permissions.') {
    const e = new Error(msg);
    e.code = 'permission-denied';
    return e;
  }

  function getDocSync(pathStr) {
    const parts = pathStr.split('/');
    if (parts.length === 2) {
      const [col, id] = parts;
      if (col === 'test' && id === 'connection') return { ok: true };
      if (col === 'admins') {
        if (!currentUser || currentUser.uid !== id) throw permError();
        return cols.admins.get(id) ?? null;
      }
      if (col === 'clockSync') {
        if (!currentUser || currentUser.uid !== id) throw permError();
        return cols.clockSync.get(id) ?? null;
      }
      if (col === 'teachers') {
        if (!isVerified() || (currentUser.uid !== id && !isAdmin())) throw permError();
        return cols.teachers.get(id) ?? null;
      }
      if (col === 'teacherInvites') {
        const docData = cols.teacherInvites.get(id) ?? null;
        if (!isVerified()) throw permError();
        if (docData && !isAdmin() && !(docData.emailLower === callerEmail() && docData.status === 'pending')) throw permError();
        return docData;
      }
      if (col === 'classes') {
        const docData = cols.classes.get(id) ?? null;
        if (!isVerified()) throw permError();
        if (docData && !isAdmin() && docData.teacherUid !== currentUser.uid && !isActiveMember(id, currentUser.uid)) {
          throw permError();
        }
        return docData;
      }
      if (col === 'classInvites') {
        const docData = cols.classInvites.get(id) ?? null;
        if (!isVerified()) throw permError();
        if (docData && !isAdmin() && docData.teacherUid !== currentUser.uid && !(docData.emailLower === callerEmail() && docData.status === 'pending')) {
          throw permError();
        }
        return docData;
      }
      if (col === 'classMemberships') {
        const docData = cols.classMemberships.get(id) ?? null;
        if (!isVerified()) throw permError();
        if (docData && !isAdmin() && docData.teacherUid !== currentUser.uid && !(docData.studentUid === currentUser.uid && docData.status === 'active')) {
          throw permError();
        }
        return docData;
      }
      if (col === 'privateLessonCatalog' || col === 'privateLessons') {
        if (!isTeacher()) throw permError();
        return cols[col].get(id) ?? null;
      }
      throw permError();
    }

    if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'assignments') {
      const classId = parts[1];
      const data = subDocs.get(pathStr) ?? null;
      if (!isVerified()) throw permError();
      if (isAdmin() || (isTeacher() && isClassOwner(classId))) return data;
      if (!isActiveMember(classId, currentUser.uid)) throw permError();
      if (!data) return null;
      const rMs = toMs(data.releaseAt);
      if (data.status !== 'active' || (rMs !== null && rMs > nowMs)) throw permError();
      return data;
    }

    if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'assignments' && parts[4] === 'payload') {
      const classId = parts[1];
      const assignPath = `classes/${classId}/assignments/${parts[3]}`;
      const assignData = subDocs.get(assignPath) ?? null;
      if (!isVerified()) throw permError();
      if (!(isAdmin() || (isTeacher() && isClassOwner(classId)))) {
        if (!isActiveMember(classId, currentUser.uid) || !assignData) throw permError();
        const rMs = toMs(assignData.releaseAt);
        if (assignData.status !== 'active' || (rMs !== null && rMs > nowMs)) throw permError();
      }
      return subDocs.get(pathStr) ?? null;
    }

    throw permError();
  }

  function listSync(colPath, filters) {
    if (!isVerified()) throw permError();
    const parts = colPath.split('/');
    let docs = [];

    if (parts.length === 1) {
      const col = parts[0];
      if (col === 'teachers') {
        if (!isAdmin() && !filters.some((f) => f.field === 'uid' && f.value === currentUser.uid)) throw permError();
        docs = [...cols.teachers.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'teacherInvites') {
        const matchesOwn = filters.some((f) => f.field === 'emailLower' && f.value === callerEmail())
          && filters.some((f) => f.field === 'status' && f.value === 'pending');
        if (!isAdmin() && !matchesOwn) throw permError();
        docs = [...cols.teacherInvites.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classes') {
        const ownsQuery = filters.some((f) => f.field === 'teacherUid' && f.value === currentUser.uid);
        if (!isAdmin() && !ownsQuery) throw permError();
        docs = [...cols.classes.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classInvites') {
        const teacherQ = filters.some((f) => f.field === 'teacherUid' && f.value === currentUser.uid);
        const studentQ = filters.some((f) => f.field === 'emailLower' && f.value === callerEmail())
          && filters.some((f) => f.field === 'status' && f.value === 'pending');
        if (!isAdmin() && !teacherQ && !studentQ) throw permError();
        docs = [...cols.classInvites.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'classMemberships') {
        const teacherQ = filters.some((f) => f.field === 'teacherUid' && f.value === currentUser.uid);
        const studentQ = filters.some((f) => f.field === 'studentUid' && f.value === currentUser.uid)
          && filters.some((f) => f.field === 'status' && f.value === 'active');
        if (!isAdmin() && !teacherQ && !studentQ) throw permError();
        docs = [...cols.classMemberships.entries()].map(([id, data]) => ({ id, data }));
      } else if (col === 'privateLessonCatalog') {
        if (!isTeacher()) throw permError();
        docs = [...cols.privateLessonCatalog.entries()].map(([id, data]) => ({ id, data }));
      } else {
        throw permError();
      }
    } else if (parts.length === 3 && parts[0] === 'classes' && parts[2] === 'assignments') {
      const classId = parts[1];
      const prefix = `${colPath}/`;
      if (!(isAdmin() || (isTeacher() && isClassOwner(classId)))) {
        if (!isActiveMember(classId, currentUser.uid)) throw permError();
        const activeFilter = filters.some((f) => f.field === 'status' && f.value === 'active');
        const relFilter = filters.find((f) => f.field === 'releaseAt');
        if (!activeFilter || !relFilter) throw permError();
        if (relFilter.op === '<=' && toMs(relFilter.value) > nowMs) throw permError();
      }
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
        if (f.op === '<=') {
          const vm = toMs(v);
          const fm = toMs(f.value);
          return vm !== null && fm !== null && vm <= fm;
        }
        return true;
      })
    );
  }

  function applyOps(ops) {
    if (!isVerified()) throw permError();
    const resolvedOps = ops.map((op) => ({ ...op, data: resolveMarkers(op.data) }));

    // Check atomicity pairs for invite claims
    const isClaimTeacher = resolvedOps.some((o) => o.path.startsWith('teachers/') && o.type === 'set');
    if (isClaimTeacher && !isAdmin()) {
      const tOp = resolvedOps.find((o) => o.path.startsWith('teachers/'));
      const invOp = resolvedOps.find((o) => o.path.startsWith('teacherInvites/'));
      const invExisting = invOp && cols.teacherInvites.get(invOp.path.split('/')[1]);
      if (!tOp || !invOp || !invExisting || invExisting.status !== 'pending' || invExisting.emailLower !== callerEmail()) {
        throw permError('Invalid teacher invite claim.');
      }
    }

    for (const op of resolvedOps) {
      const parts = op.path.split('/');
      if (parts.length === 2) {
        const [col, id] = parts;
        if (col === 'clockSync') {
          if (currentUser.uid !== id) throw permError();
          cols.clockSync.set(id, op.data);
          continue;
        }
        if (col === 'teachers') {
          if (op.type === 'delete') {
            if (!isAdmin()) throw permError();
            cols.teachers.delete(id);
            continue;
          }
          if (!isAdmin() && !(currentUser.uid === id && op.data.claimedInviteId)) throw permError();
          cols.teachers.set(id, op.type === 'update' ? { ...cols.teachers.get(id), ...op.data } : op.data);
          continue;
        }
        if (col === 'teacherInvites') {
          const prev = cols.teacherInvites.get(id);
          if (!isAdmin()) {
            if (!prev || prev.status !== 'pending' || prev.emailLower !== callerEmail() || op.data.status !== 'claimed') {
              throw permError();
            }
          }
          cols.teacherInvites.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'privateLessonCatalog' || col === 'privateLessons') {
          if (!isAdmin()) throw permError();
          cols[col].set(id, op.data);
          continue;
        }
        if (col === 'classes') {
          if (!isTeacher()) throw permError();
          const prev = cols.classes.get(id);
          if (prev && !isAdmin() && prev.teacherUid !== currentUser.uid) throw permError();
          if (op.type === 'delete') cols.classes.delete(id);
          else cols.classes.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'classInvites') {
          const prev = cols.classInvites.get(id);
          if (op.type === 'update' && op.data.status === 'claimed') {
            if (!prev || prev.status !== 'pending' || prev.emailLower !== callerEmail()) throw permError();
            const mOp = resolvedOps.find((m) => m.path === `classMemberships/${prev.classId}__${currentUser.uid}`);
            if (!mOp || mOp.data.status !== 'active') throw permError();
            cols.classInvites.set(id, { ...prev, ...op.data });
            continue;
          }
          if (!isTeacher()) throw permError();
          const cId = prev?.classId || op.data?.classId;
          if (!isAdmin() && !isClassOwner(cId)) throw permError();
          cols.classInvites.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
        if (col === 'classMemberships') {
          const prev = cols.classMemberships.get(id);
          if (op.type === 'set' && !prev) {
            const inv = cols.classInvites.get(op.data.sourceInviteId);
            if (!inv || inv.status !== 'pending' || inv.emailLower !== callerEmail() || op.data.studentUid !== currentUser.uid) {
              throw permError();
            }
            cols.classMemberships.set(id, op.data);
            continue;
          }
          if (!isTeacher()) throw permError();
          const cId = prev?.classId || op.data?.classId;
          if (!isAdmin() && !isClassOwner(cId)) throw permError();
          if (op.type === 'delete') cols.classMemberships.delete(id);
          else cols.classMemberships.set(id, op.type === 'update' ? { ...prev, ...op.data } : op.data);
          continue;
        }
      } else if (parts.length === 4 && parts[0] === 'classes' && parts[2] === 'assignments') {
        if (!isTeacher() || (!isAdmin() && !isClassOwner(parts[1]))) throw permError();
        const prev = subDocs.get(op.path);
        subDocs.set(op.path, op.type === 'update' ? { ...prev, ...op.data } : op.data);
        continue;
      } else if (parts.length === 6 && parts[0] === 'classes' && parts[2] === 'assignments' && parts[4] === 'payload') {
        if (!isTeacher() || (!isAdmin() && !isClassOwner(parts[1]))) throw permError();
        subDocs.set(op.path, op.data);
        continue;
      }
      throw permError(`Unsupported write path: ${op.path}`);
    }
  }

  return {
    setUser(user) {
      currentUser = user;
    },
    getUser() {
      return currentUser;
    },
    advanceTime(ms) {
      nowMs += ms;
    },
    getState() {
      return {
        memberships: [...cols.classMemberships.values()],
        invites: [...cols.classInvites.values()],
        teachers: [...cols.teachers.values()],
      };
    },
    getDocSync,
    listSync,
    applyOps,
  };
}

async function mountVirtualFirebase(page, harness, initialUser = null) {
  harness.setUser(initialUser);
  await page.route('https://**', (route) => route.abort());

  await page.exposeFunction('__vf_getUser', () => harness.getUser());
  await page.exposeFunction('__vf_signInEmail', (email) => {
    const clean = String(email || '').trim().toLowerCase();
    const uid =
      clean === 'jackhughes.h@gmail.com'
        ? 'owner-uid'
        : `uid-${shaHex(clean).slice(0, 12)}`;
    const user = { uid, email: clean, emailVerified: true, displayName: clean.split('@')[0], providerData: [] };
    harness.setUser(user);
    return user;
  });
  await page.exposeFunction('__vf_signOut', () => {
    harness.setUser(null);
  });
  await page.exposeFunction('__vf_getDoc', (pathStr) => harness.getDocSync(pathStr));
  await page.exposeFunction('__vf_listDocs', (colPath, filters) => harness.listSync(colPath, filters));
  await page.exposeFunction('__vf_commitOps', (ops) => harness.applyOps(ops));

  const mockModuleBody = `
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
    const limit = () => ({ __kind: 'limit' });
    const query = (col, ...constraints) => ({
      __kind: 'query',
      path: col.path,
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
    async function getDocs(q) {
      const pathStr = q.path;
      requireFreshToken(pathStr);
      const filters = q.__kind === 'query' ? q.filters : [];
      const rows = await window.__vf_listDocs(pathStr, filters);
      return {
        docs: rows.map((r) => ({ id: r.id, exists: () => true, data: () => r.data })),
      };
    }
    async function setDoc(ref, data) {
      await window.__vf_commitOps([{ type: 'set', path: ref.path, data }]);
    }
    async function updateDoc(ref, data) {
      await window.__vf_commitOps([{ type: 'update', path: ref.path, data }]);
    }
    async function deleteDoc(ref) {
      await window.__vf_commitOps([{ type: 'delete', path: ref.path }]);
    }
    function writeBatch() {
      const ops = [];
      return {
        set: (ref, data) => ops.push({ type: 'set', path: ref.path, data }),
        update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
        delete: (ref) => ops.push({ type: 'delete', path: ref.path }),
        commit: () => window.__vf_commitOps(ops),
      };
    }
    const OperationType = { CREATE:'create', UPDATE:'update', DELETE:'delete', LIST:'list', GET:'get', WRITE:'write' };
    function handleFirestoreError(err) { throw err; }
    async function testConnection() { return null; }
    export { testConnection, handleFirestoreError, OperationType };
    export default {
      app: {}, auth, db, GoogleAuthProvider,
      signInWithPopup: async () => { throw new Error('Use email sign-in in test harness'); },
      signInWithEmailAndPassword,
      createUserWithEmailAndPassword: signInWithEmailAndPassword,
      sendEmailVerification: async () => {},
      updateProfile: async () => {},
      reload: async () => {},
      signOut, onAuthStateChanged,
      collection, doc, getDoc, getDocFromServer, getDocs, setDoc, updateDoc, deleteDoc,
      query, where, limit, writeBatch, Timestamp, serverTimestamp,
      testConnection, handleFirestoreError, OperationType,
    };
  `;

  await page.route(/\/pilot-firebase[^/]*\.js(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: mockModuleBody })
  );
}

test('signed-out visitors start at sign-in and direct resource links return there', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.route(/\/pilot-firebase[^/]*\.js(?:\?.*)?$/, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: 'export default { auth: { currentUser: null }, testConnection() {}, onAuthStateChanged(_, callback) { callback(null); } };',
  }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.locator('.course-unit-card')).toHaveCount(0);

  for (const url of ['/course.html', '/elements-and-compounds/what-is-an-element.html', '/elements-and-compounds/lesson-2-worksheet.html']) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/(?:index\.html)?$/);
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  }
});

test('public build dist and registries exclude private pilot lessons and answers', async ({ baseURL }) => {
  const courseSource = fs.readFileSync(path.resolve('assets/course.js'), 'utf8');
  const lessonsSource = fs.readFileSync(path.resolve('elements-and-compounds/assets/lessons.js'), 'utf8');
  expect(courseSource).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);
  expect(lessonsSource).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);

  if (baseURL?.includes(':4173') && fs.existsSync(path.resolve('dist'))) {
    const walkFiles = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walkFiles(full) : [full];
      });
    for (const file of walkFiles(path.resolve('dist'))) {
      if (/\.(html|js)$/.test(file)) {
        const contents = fs.readFileSync(file, 'utf8');
        expect(contents, file).not.toContain(PILOT_PRIVATE_LESSON_FIXTURE.resourceId);
        expect(contents, file).not.toContain('Isotopes, Ions & Mass Number Practice (Pilot Private)');
      }
    }
  }
});

test('full Phase 3 pilot lifecycle: admin provisioning, 2 teachers, 2 classes, rosters, time-gated private & public assignments, and presenter delivery', async ({ page, browser, baseURL }) => {
  test.skip(!baseURL?.includes(':4173'), 'Runs full bundle verification on production build');
  const harness = createVirtualFirebaseHarness();

  // 1. Admin signs in, provisions Teacher 1 (email invite) & Teacher 2 (direct UID), and seeds private lesson
  await mountVirtualFirebase(page, harness);
  await page.goto('/');
  await page.locator('#pilot-auth-email').fill('jackhughes.h@gmail.com');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await expect(page).toHaveURL(/my-classes\.html$/);
  await expect(page.getByText('Admin', { exact: true }).first()).toBeVisible();
  await page.getByRole('tab', { name: /Admin Access/ }).click();

  await page.locator('#admin-teacher-email').fill('teacher1@pilot.test');
  await page.locator('#admin-teacher-name').fill('Ms Patel');
  await page.locator('#admin-invite-teacher-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Sent teacher invitation');

  const t2Uid = `uid-${shaHex('teacher2@pilot.test').slice(0, 12)}`;
  await page.locator('#admin-direct-uid').fill(t2Uid);
  await page.locator('#admin-direct-email').fill('teacher2@pilot.test');
  await page.locator('#admin-direct-name').fill('Mr Okafor');
  await page.locator('#admin-grant-teacher-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Granted teacher access');

  await page.locator('#admin-lesson-json').fill(JSON.stringify(PILOT_PRIVATE_LESSON_FIXTURE));
  await page.locator('#admin-import-lesson-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Published private master lesson');

  // 2. Teacher 1 signs in, claims teacher invite, creates 8A, invites student-a twice idempotently, assigns public & private lessons
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('teacher1@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await page.getByRole('button', { name: 'Claim teacher access' }).click();
  await expect(page.getByRole('status')).toContainText('Teacher access activated');

  await page.locator('#new-class-name').fill('8A Advanced Science');
  await page.locator('#new-class-desc').fill('Cohort A Pilot');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8A Advanced Science');

  // Invite student-a
  await page.locator('#invite-student-email').fill('student-a@pilot.test');
  await page.locator('#invite-student-alias').fill('Alex K.');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('Invitation ready');

  // Assign public lesson (with class-facing title)
  const catalogSelect = page.locator('#catalog-resource-select');
  await catalogSelect.selectOption('public:elements-and-compounds:lesson-1');
  await page.locator('#assign-class-title').fill('Class 8A: Elements Kickoff');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toContainText('Class 8A: Elements Kickoff');

  // Assign private lesson immediately
  await catalogSelect.selectOption('private:elements-and-compounds:isotopes-and-ions-private');
  await page.locator('#assign-class-title').fill('Week 4 Private Extension');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toContainText('Week 4 Private Extension');

  // 3. Teacher 2 signs in, sees NO Teacher 1 classes, creates 8B, schedules same private lesson in the future (Australia/Melbourne)
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('teacher2@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await expect(page.locator('[data-select-class]')).toHaveCount(0);
  await page.locator('#new-class-name').fill('8B Advanced Science');
  await page.locator('#create-class-form button[type="submit"]').click();
  await expect(page.locator('#active-class-heading')).toHaveText('8B Advanced Science');

  await page.locator('#invite-student-email').fill('student-b@pilot.test');
  await page.locator('#invite-student-alias').fill('Samira R.');
  await page.locator('#invite-student-form button[type="submit"]').click();

  await page.locator('#catalog-resource-select').selectOption('private:elements-and-compounds:isotopes-and-ions-private');
  await page.locator('#assign-class-title').fill('8B Scheduled Isotopes');
  await page.locator('#assign-schedule-mode').selectOption('scheduled');
  await page.locator('#assign-release-dt').fill('2099-05-01T09:00');
  await page.locator('#assign-resource-form button[type="submit"]').click();
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__isotopes-and-ions-private"]')).toContainText('Scheduled');

  // 4. Student A claims invite, opens private lesson in presenter, verifies Do Now, LI/SC, reveals, SC labels & timer
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('student-a@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await page.getByRole('button', { name: 'Accept invite' }).click();
  await expect(page.getByRole('status')).toContainText('Joined 8A Advanced Science');

  await expect(page.locator('[data-student-assignment]')).toHaveCount(2);
  await page.locator('[data-student-assignment="elements-and-compounds__lesson-1"] a').click();
  await expect(page).toHaveURL(/what-is-an-element\.html\?classId=/);
  await expect(page.locator('.slide.is-active')).toBeVisible();
  await page.goto('/elements-and-compounds/inside-the-atom.html');
  await expect(page).toHaveURL(/my-classes\.html$/);

  await page.locator('[data-student-assignment="elements-and-compounds__isotopes-and-ions-private"] a').click();
  await expect(page).toHaveURL(/class-lesson\.html\?/);

  // Slide 01 Do Now -> reveal answers -> advance to Slide 02 -> Slide 03
  await expect(page.locator('.slide.is-active h2')).toHaveText('Do Now');
  const firstReveal = page.locator('.slide.is-active [data-reveal-step]').first();
  await expect(firstReveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(firstReveal).not.toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight'); // reveals Q2
  await page.keyboard.press('ArrowRight'); // advances to Slide 02
  await expect(page.locator('.slide.is-active h1')).toHaveText('Week 4 Private Extension');
  await expect(page.locator('.slide.is-active')).toContainText('Canonical lesson: Isotopes, Ions & Mass Number Practice');

  await page.locator('.slide-num-btn[data-slide-idx="2"]').click();
  await expect(page.locator('.slide.is-active .slide-section-badge')).toContainText('SC 1 + 2');
  await expect(page.locator('.slide.is-active figure.slide-panel svg')).toHaveCount(1);

  await page.locator('#proj-timer-toggle').click();
  await expect(page.locator('#timer-popover')).toHaveClass(/is-open/);

  const privateLessonUrl = page.url();

  // 5. Unrelated Student B cannot see Class 8A or open Student A's direct private lesson bookmark
  const studentBPage = await browser.newPage({ baseURL });
  try {
    await mountVirtualFirebase(studentBPage, harness);
    await studentBPage.goto('/my-classes.html');
    await studentBPage.locator('#pilot-auth-email').fill('student-b@pilot.test');
    await studentBPage.locator('#pilot-auth-password').fill('pilot-pass');
    await studentBPage.locator('#pilot-email-submit').click();
    await studentBPage.getByRole('button', { name: 'Accept invite' }).click();

    // Scheduled 8B assignment is hidden until release time!
    await expect(studentBPage.locator('[data-student-assignment]')).toHaveCount(0);

    // Direct bookmark to Class 8A's private lesson is denied
    await studentBPage.goto(privateLessonUrl);
    await expect(studentBPage.locator('#private-lesson-gate')).toBeVisible();
    await expect(studentBPage.locator('#private-lesson-gate')).toContainText('Lesson unavailable');
    await expect(studentBPage.locator('#slideshow-stage')).toBeEmpty();
  } finally {
    await studentBPage.close();
    harness.setUser(null);
  }

  // 6. Teacher 1 edits Student A class display name, retries invite (idempotent), withdraws both assignments
  await page.goto('/my-classes.html');
  await page.locator('#pilot-auth-email').fill('teacher1@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();

  await page.locator('#invite-student-email').fill('student-a@pilot.test');
  await page.locator('#invite-student-alias').fill('Alex K.');
  await page.locator('#invite-student-form button[type="submit"]').click();
  await expect(page.getByRole('status')).toContainText('already enrolled');
  expect(harness.getState().memberships.filter((m) => m.studentEmail === 'student-a@pilot.test')).toHaveLength(1);

  await page.locator('[data-edit-alias]').first().click();
  await page.locator('[data-save-alias-form] input[name="displayName"]').fill('Alex K. (Front Row)');
  await page.locator('[data-save-alias-form] button[type="submit"]').click();
  await expect(page.getByText('Alex K. (Front Row)')).toBeVisible();
  await expect(page.getByText('student-a@pilot.test').first()).toBeVisible();

  await page.getByRole('link', { name: 'Course catalogue' }).click();
  await expect(page.getByRole('button', { name: 'Manage class lessons' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Manage class lessons' }).click();
  const manager = page.getByRole('dialog', { name: 'Manage class lessons' });
  await expect(manager.getByLabel('Class', { exact: true })).toHaveText('8A Advanced Science');
  const lesson1 = manager.getByRole('checkbox', { name: /^1\./ });
  const lesson2 = manager.getByRole('checkbox', { name: /^2\./ });
  const lesson3 = manager.getByRole('checkbox', { name: /^3\./ });
  await expect(lesson1).toBeChecked();
  await expect(lesson2).not.toBeChecked();
  await lesson2.check();
  await lesson3.check();
  await expect(manager.getByRole('status')).toHaveText('2 unsaved changes');
  await manager.getByRole('button', { name: 'Save changes' }).click();
  await expect(manager.getByRole('status')).toHaveText('Saved 2 changes.');
  await manager.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('link', { name: 'Open unit hub' }).click();
  await expect(page.locator('.lesson-card button[data-quick-lesson]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Manage class lessons' }).click();
  await expect(lesson2).toBeChecked();
  await expect(lesson3).toBeChecked();
  await manager.getByRole('button', { name: 'Uncheck all', exact: true }).click();
  await manager.getByRole('button', { name: 'Save changes' }).click();
  await expect(manager.getByRole('status')).toHaveText('Saved 3 changes.');
  await lesson1.check();
  await manager.getByRole('button', { name: 'Save changes' }).click();
  await expect(manager.getByRole('status')).toHaveText('Saved 1 change.');
  await page.goto('/my-classes.html');
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-1"]')).toContainText('Class 8A: Elements Kickoff');
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-2"]')).toContainText('Withdrawn');
  await expect(page.locator('[data-teacher-assignment="elements-and-compounds__lesson-3"]')).toContainText('Withdrawn');

  await page.locator('[data-withdraw-assign="elements-and-compounds__lesson-1"]').click();
  await page.locator('[data-withdraw-assign="elements-and-compounds__isotopes-and-ions-private"]').click();

  // Public URL stays open even when withdrawn from class; private bookmark is blocked for Student A
  await page.locator('#pilot-signout').click();
  await page.locator('#pilot-auth-email').fill('student-a@pilot.test');
  await page.locator('#pilot-auth-password').fill('pilot-pass');
  await page.locator('#pilot-email-submit').click();
  await expect(page.locator('[data-student-assignment]')).toHaveCount(0);

  await page.goto(privateLessonUrl);
  await expect(page.locator('#private-lesson-gate')).toContainText('Lesson unavailable');
  await page.goto('/elements-and-compounds/what-is-an-element.html');
  await expect(page.locator('.slide.is-active')).toContainText('Do Now');
});
