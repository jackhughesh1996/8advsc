import { LIVE_UNITS } from './course.js';
import { toDateValue } from './pilot-time.js';
import { validatePrivateLessonPayload } from './private-lesson-schema.js';

let storePromise = null;
async function getStore() {
  if (!storePromise) {
    storePromise = import('./pilot-firebase.js').then((mod) => mod.default);
  }
  return storePromise;
}

export const OWNER_ADMIN_EMAIL = 'jackhughes.h@gmail.com';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function makeTeacherInviteId(email) {
  const hash = await sha256Hex(normalizeEmail(email));
  return `ti_${hash.slice(0, 48)}`;
}

export async function makeClassInviteId(classId, email) {
  const hash = await sha256Hex(normalizeEmail(email));
  return `${classId}__${hash.slice(0, 24)}`;
}

export function makeMembershipId(classId, studentUid) {
  return `${classId}__${studentUid}`;
}

export function makeAssignmentId(unitId, resourceId) {
  return `${unitId}__${resourceId}`;
}

export function slugifyClassId(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const rand = crypto.getRandomValues(new Uint8Array(4));
  const suffix = Array.from(rand)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${base || 'class'}-${suffix}`;
}

function isPermissionDenied(err) {
  const code = String(err?.code || err?.message || '').toLowerCase();
  return code.includes('permission-denied') || code.includes('permission_denied') || code.includes('missing or insufficient permissions');
}

export async function initPilotConnection() {
  const store = await getStore();
  return store.testConnection();
}

let cachedSessionUid = null;
const staffRoleCache = new Map();
const staffRoleInFlight = new Map();
const clockSyncCache = new Map();
const clockSyncInFlight = new Map();

const STAFF_ROLE_TTL_MS = 60_000;
const CLOCK_SYNC_TTL_MS = 5_000;

export function invalidatePilotCaches(uid = null) {
  if (uid) {
    staffRoleCache.delete(uid);
    staffRoleInFlight.delete(uid);
    clockSyncCache.delete(uid);
    clockSyncInFlight.delete(uid);
    return;
  }
  staffRoleCache.clear();
  staffRoleInFlight.clear();
  clockSyncCache.clear();
  clockSyncInFlight.clear();
}

function syncCachesWithUid(uid) {
  const nextUid = uid || null;
  if (nextUid !== cachedSessionUid) {
    invalidatePilotCaches();
    cachedSessionUid = nextUid;
  }
}

export function onPilotAuthChanged(cb, onError) {
  let active = true;
  let unsub = null;
  getStore()
    .then((store) => {
      if (!active) return;
      unsub = store.onAuthStateChanged(store.auth, (user) => {
        syncCachesWithUid(user?.uid || null);
        cb(user);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize auth listener', err);
      if (active) onError?.(err);
    });
  return () => {
    active = false;
    if (typeof unsub === 'function') unsub();
  };
}

export async function signInWithGoogle() {
  const store = await getStore();
  const provider = new store.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await store.signInWithPopup(store.auth, provider);
  return cred.user;
}

export async function signInWithEmail(email, password) {
  const store = await getStore();
  const cred = await store.signInWithEmailAndPassword(store.auth, normalizeEmail(email), password);
  return cred.user;
}

export async function registerWithEmail({ email, password, displayName }) {
  const store = await getStore();
  const cred = await store.createUserWithEmailAndPassword(store.auth, normalizeEmail(email), password);
  if (displayName && store.updateProfile) {
    await store.updateProfile(cred.user, { displayName: String(displayName).trim().slice(0, 120) });
  }
  if (store.sendEmailVerification && !cred.user.emailVerified) {
    await store.sendEmailVerification(cred.user);
  }
  return cred.user;
}

export async function resendVerification() {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user) throw new Error('Sign in first.');
  await store.sendEmailVerification(user);
}

export async function requestPasswordReset(email) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 254) {
    throw new Error('Enter a valid email address.');
  }
  const store = await getStore();
  if (!store.sendPasswordResetEmail) {
    throw new Error('Password reset is unavailable right now.');
  }
  await store.sendPasswordResetEmail(store.auth, cleanEmail);
}

export async function refreshAuthUser() {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user) return null;
  if (store.reload) await store.reload(user);
  const currentUser = store.auth.currentUser;
  if (currentUser?.emailVerified) await currentUser.getIdToken?.(true);
  invalidatePilotCaches(currentUser?.uid || null);
  return currentUser;
}

export async function signOutPilot() {
  invalidatePilotCaches();
  cachedSessionUid = null;
  const store = await getStore();
  await store.signOut(store.auth);
}

export async function ensureVerifiedToken(user) {
  if (!user?.emailVerified || !user.getIdTokenResult) return;
  const token = await user.getIdTokenResult();
  if (token.claims.email_verified !== true) {
    const refreshed = await user.getIdTokenResult(true);
    if (refreshed.claims.email_verified !== true) {
      throw new Error('Your verification has not reached the sign-in session. Sign out and sign in again.');
    }
  }
}

export async function getPilotUser() {
  const store = await getStore();
  await store.auth.authStateReady?.();
  return store.auth.currentUser;
}

async function readDocServerFirst(store, ref) {
  if (!store.getDocFromServer) return store.getDoc(ref);
  try {
    return await store.getDocFromServer(ref);
  } catch (err) {
    if (isTransientServerFetchError(err)) {
      return store.getDoc(ref);
    }
    throw err;
  }
}

export async function getStaffRole(user, { force = false } = {}) {
  syncCachesWithUid(user?.uid || null);
  if (!user?.emailVerified) return { isAdmin: false, hasTeacherRecord: false, isTeacher: false };
  const uid = user.uid;
  if (!force) {
    const cached = staffRoleCache.get(uid);
    if (cached && Date.now() - cached.fetchedAt < STAFF_ROLE_TTL_MS) {
      return cached.role;
    }
  }
  if (!force && staffRoleInFlight.has(uid)) {
    return staffRoleInFlight.get(uid);
  }

  const task = (async () => {
    await ensureVerifiedToken(user);
    const store = await getStore();
    const isOwner = normalizeEmail(user.email) === OWNER_ADMIN_EMAIL;
    const [isAdmin, hasTeacherRecord] = await Promise.all([
      isOwner
        ? Promise.resolve(true)
        : readDocServerFirst(store, store.doc(store.db, 'admins', uid)).then((snap) => snap.exists()),
      readDocServerFirst(store, store.doc(store.db, 'teachers', uid)).then((snap) => snap.exists()),
    ]);
    const role = { isAdmin, hasTeacherRecord, isTeacher: isAdmin || hasTeacherRecord };
    staffRoleCache.set(uid, { role, fetchedAt: Date.now() });
    return role;
  })().finally(() => {
    staffRoleInFlight.delete(uid);
  });

  staffRoleInFlight.set(uid, task);
  return task;
}

/**
 * Resolve verified identity, Admin/Teacher privileges, and claimable pending invites.
 */
export async function resolveUserContext(user) {
  if (!user) {
    return {
      user: null,
      verified: false,
      isAdmin: false,
      isTeacher: false,
      hasTeacherRecord: false,
      roleLabel: 'Signed out',
      pendingTeacherInvites: [],
      pendingClassInvites: [],
    };
  }

  const emailLower = normalizeEmail(user.email);
  const verified = Boolean(user.emailVerified && emailLower);
  if (!verified) {
    return {
      user,
      verified: false,
      isAdmin: false,
      isTeacher: false,
      hasTeacherRecord: false,
      roleLabel: 'Verification pending',
      pendingTeacherInvites: [],
      pendingClassInvites: [],
    };
  }

  await ensureVerifiedToken(user);
  const store = await getStore();
  const skipTeacherInviteLookup = emailLower === OWNER_ADMIN_EMAIL;
  const readDocs = store.getDocsFromServer || store.getDocs;

  const [role, teacherInviteResult, classInviteResult] = await Promise.all([
    getStaffRole(user),
    skipTeacherInviteLookup
      ? Promise.resolve({ invites: [], failed: false })
      : readDocs(
          store.query(
            store.collection(store.db, 'teacherInvites'),
            store.where('emailLower', '==', emailLower),
            store.where('status', '==', 'pending'),
            store.limit(10)
          )
        )
          .then((snap) => ({ invites: snap.docs.map((d) => ({ id: d.id, ...d.data() })), failed: false }))
          .catch(() => ({ invites: [], failed: true })),
    readDocs(
      store.query(
        store.collection(store.db, 'classInvites'),
        store.where('emailLower', '==', emailLower),
        store.where('status', '==', 'pending'),
        store.limit(25)
      )
    )
      .then((snap) => ({ invites: snap.docs.map((d) => ({ id: d.id, ...d.data() })), failed: false }))
      .catch(() => ({ invites: [], failed: true })),
  ]);

  const { isAdmin, hasTeacherRecord, isTeacher } = role;
  const pendingTeacherInvites = isTeacher ? [] : teacherInviteResult.invites;
  const pendingClassInvites = classInviteResult.invites;
  const invitationLoadFailed = (!isTeacher && teacherInviteResult.failed) || classInviteResult.failed;

  const roleLabel = isAdmin ? 'Admin' : isTeacher ? 'Teacher' : 'Student';
  return {
    user,
    verified: true,
    emailLower,
    isAdmin,
    isTeacher,
    hasTeacherRecord,
    roleLabel,
    invitationLoadFailed,
    pendingTeacherInvites,
    pendingClassInvites,
  };
}

function isTransientServerFetchError(err) {
  if (isPermissionDenied(err)) return false;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('failed to get document from server') ||
    msg.includes('client is offline') ||
    msg.includes('unavailable')
  );
}

/**
 * Anchor queries on server request.time via self-owned clockSync document.
 */
export async function syncServerClock(uid, { force = false } = {}) {
  if (!uid) throw new Error('User ID is required for clock sync.');
  syncCachesWithUid(uid);

  const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;
  if (!force) {
    const cached = clockSyncCache.get(uid);
    if (cached && nowPerf >= cached.perfAt && nowPerf - cached.perfAt < CLOCK_SYNC_TTL_MS) {
      return cached.value;
    }
    if (clockSyncInFlight.has(uid)) {
      return clockSyncInFlight.get(uid);
    }
  }

  const task = (async () => {
    const store = await getStore();
    const ref = store.doc(store.db, 'clockSync', uid);
    const path = `clockSync/${uid}`;

    try {
      await store.setDoc(ref, { uid, syncedAt: store.serverTimestamp() });
    } catch (err) {
      if (isPermissionDenied(err)) {
        store.handleFirestoreError(err, store.OperationType.WRITE, path);
      }
      if (isTransientServerFetchError(err)) {
        try {
          const cachedSnap = await store.getDoc(ref);
          const cachedAt = cachedSnap.data()?.syncedAt;
          if (cachedAt) return cachedAt;
        } catch {
          // Ignore cache fallback read error
        }
      }
      throw err;
    }

    let snap = null;
    if (store.getDocFromServer) {
      try {
        snap = await store.getDocFromServer(ref);
      } catch (err) {
        if (isPermissionDenied(err)) {
          store.handleFirestoreError(err, store.OperationType.GET, path);
        }
        if (isTransientServerFetchError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          try {
            snap = await store.getDocFromServer(ref);
          } catch (retryErr) {
            if (isPermissionDenied(retryErr)) {
              store.handleFirestoreError(retryErr, store.OperationType.GET, path);
            }
            if (!isTransientServerFetchError(retryErr)) throw retryErr;
            snap = await store.getDoc(ref);
          }
        } else {
          throw err;
        }
      }
    } else {
      snap = await store.getDoc(ref);
    }

    const syncedAt = snap?.data()?.syncedAt;
    if (syncedAt) {
      clockSyncCache.set(uid, {
        value: syncedAt,
        perfAt: typeof performance !== 'undefined' ? performance.now() : 0,
      });
      return syncedAt;
    }
    throw new Error('Could not verify the server time.');
  })().finally(() => {
    if (clockSyncInFlight.get(uid) === task) {
      clockSyncInFlight.delete(uid);
    }
  });

  if (!force) {
    clockSyncInFlight.set(uid, task);
  }
  return task;
}

/* ==========================================================================
   Admin: Provisioning & Revoking Teacher Access + Seeding Private Lessons
   ========================================================================== */

export async function listTeachersAndInvites() {
  const store = await getStore();
  try {
    const [tSnap, iSnap] = await Promise.all([
      store.getDocs(store.query(store.collection(store.db, 'teachers'), store.limit(100))),
      store.getDocs(store.query(store.collection(store.db, 'teacherInvites'), store.limit(100))),
    ]);
    return {
      teachers: tSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      invites: iSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, 'teachers');
  }
}

export async function inviteTeacherByEmail({ email, displayName }) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const emailLower = normalizeEmail(email);
  if (!emailLower || !emailLower.includes('@')) throw new Error('Enter a valid teacher email address.');
  const cleanName = String(displayName || emailLower.split('@')[0]).trim().slice(0, 120);
  const inviteId = await makeTeacherInviteId(emailLower);
  const ref = store.doc(store.db, 'teacherInvites', inviteId);

  try {
    const existingSnap = await store.getDoc(ref);
    if (existingSnap.exists()) {
      await store.updateDoc(ref, {
        displayName: cleanName,
        status: 'pending',
        claimedByUid: null,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      await store.setDoc(ref, {
        inviteId,
        emailLower,
        displayName: cleanName,
        status: 'pending',
        createdByUid: user.uid,
        claimedByUid: null,
        createdAt: store.serverTimestamp(),
        updatedAt: store.serverTimestamp(),
      });
    }
    return { inviteId, emailLower };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `teacherInvites/${inviteId}`);
  }
}

export async function grantTeacherDirect({ uid, email, displayName }) {
  const store = await getStore();
  const adminUser = store.auth.currentUser;
  if (!adminUser) throw new Error('Sign in required.');
  const cleanUid = String(uid || '').trim();
  const emailLower = normalizeEmail(email);
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanUid)) throw new Error('Enter a valid Firebase UID.');
  if (!emailLower || !emailLower.includes('@')) throw new Error('Enter a valid email address.');
  const cleanName = String(displayName || emailLower.split('@')[0]).trim().slice(0, 120);
  const ref = store.doc(store.db, 'teachers', cleanUid);

  try {
    const existingSnap = await store.getDoc(ref);
    if (existingSnap.exists()) {
      await store.updateDoc(ref, {
        emailLower,
        displayName: cleanName,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      await store.setDoc(ref, {
        uid: cleanUid,
        emailLower,
        displayName: cleanName,
        grantedByUid: adminUser.uid,
        claimedInviteId: null,
        createdAt: store.serverTimestamp(),
        updatedAt: store.serverTimestamp(),
      });
    }
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `teachers/${cleanUid}`);
  }
}

export async function revokeTeacherAccess({ teacherUid, inviteId }) {
  const store = await getStore();
  try {
    if (teacherUid) {
      await store.deleteDoc(store.doc(store.db, 'teachers', teacherUid));
    }
    if (inviteId) {
      const invRef = store.doc(store.db, 'teacherInvites', inviteId);
      const invSnap = await store.getDoc(invRef);
      if (invSnap.exists()) {
        await store.updateDoc(invRef, {
          status: 'revoked',
          updatedAt: store.serverTimestamp(),
        });
      }
    }
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.DELETE, `teachers/${teacherUid || inviteId}`);
  }
}

export async function claimTeacherInvite(invite) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('A verified account is required.');
  const emailLower = normalizeEmail(user.email);
  if (emailLower !== normalizeEmail(invite.emailLower)) {
    throw new Error('This teacher invitation belongs to a different email address.');
  }

  const batch = store.writeBatch(store.db);
  const teacherRef = store.doc(store.db, 'teachers', user.uid);
  const inviteRef = store.doc(store.db, 'teacherInvites', invite.inviteId);

  batch.set(teacherRef, {
    uid: user.uid,
    emailLower,
    displayName: String(user.displayName || invite.displayName || emailLower.split('@')[0]).trim().slice(0, 120),
    grantedByUid: invite.createdByUid,
    claimedInviteId: invite.inviteId,
    createdAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  });
  batch.update(inviteRef, {
    status: 'claimed',
    claimedByUid: user.uid,
    updatedAt: store.serverTimestamp(),
  });

  try {
    await batch.commit();
    invalidatePilotCaches(user.uid);
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `teacherInvites/${invite.inviteId}`);
  }
}

export async function publishPrivateMasterLesson(masterPayload) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified Admin sign-in is required.');
  const check = validatePrivateLessonPayload(masterPayload);
  if (!check.ok) throw new Error(check.error);
  const lesson = check.lesson;

  const batch = store.writeBatch(store.db);
  batch.set(store.doc(store.db, 'privateLessonCatalog', lesson.resourceId), {
    resourceId: lesson.resourceId,
    unitId: lesson.unitId,
    lessonNumber: String(lesson.lessonNumber),
    canonicalTitle: lesson.canonicalTitle,
    summary: lesson.summary,
    slideCount: lesson.slides.length,
    visibility: 'private',
    updatedAt: store.serverTimestamp(),
  });
  batch.set(store.doc(store.db, 'privateLessons', lesson.resourceId), {
    resourceId: lesson.resourceId,
    unitId: lesson.unitId,
    lessonNumber: String(lesson.lessonNumber),
    canonicalTitle: lesson.canonicalTitle,
    summary: lesson.summary,
    learningIntention: lesson.learningIntention,
    successCriteria: lesson.successCriteria,
    tools: lesson.tools || { periodicTable: false, timer: true },
    slides: lesson.slides,
    updatedByUid: user.uid,
    updatedAt: store.serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `privateLessons/${lesson.resourceId}`);
  }
}

/* ==========================================================================
   Teacher: Classes, Rosters, Email Invites, Catalogue & Assignments
   ========================================================================== */

export async function listTeacherClasses(uid, isAdmin = false) {
  const store = await getStore();
  try {
    const q = isAdmin
      ? store.query(store.collection(store.db, 'classes'), store.limit(100))
      : store.query(store.collection(store.db, 'classes'), store.where('teacherUid', '==', uid), store.limit(100));
    const snap = await store.getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, 'classes');
  }
}

export async function createPilotClass({ name, description = '', teacherName }) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher account required.');
  const cleanName = String(name || '').trim().slice(0, 100);
  if (!cleanName) throw new Error('Class name is required.');
  const classId = slugifyClassId(cleanName);
  const emailLower = normalizeEmail(user.email);
  const cleanTeacherName = String(teacherName || user.displayName || emailLower.split('@')[0]).trim().slice(0, 120);

  const docData = {
    id: classId,
    name: cleanName,
    description: String(description || '').trim().slice(0, 300),
    teacherUid: user.uid,
    teacherEmail: emailLower,
    teacherName: cleanTeacherName,
    archived: false,
    createdAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  };

  try {
    await store.setDoc(store.doc(store.db, 'classes', classId), docData);
    return { ...docData, id: classId };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.CREATE, `classes/${classId}`);
  }
}

export async function listClassRosterAndInvites(classId, teacherUid, isAdmin = false) {
  const store = await getStore();
  try {
    const mQuery = isAdmin
      ? store.query(store.collection(store.db, 'classMemberships'), store.where('classId', '==', classId), store.limit(150))
      : store.query(
          store.collection(store.db, 'classMemberships'),
          store.where('teacherUid', '==', teacherUid),
          store.where('classId', '==', classId),
          store.limit(150)
        );
    const iQuery = isAdmin
      ? store.query(store.collection(store.db, 'classInvites'), store.where('classId', '==', classId), store.limit(150))
      : store.query(
          store.collection(store.db, 'classInvites'),
          store.where('teacherUid', '==', teacherUid),
          store.where('classId', '==', classId),
          store.limit(150)
        );
    const [mSnap, iSnap] = await Promise.all([store.getDocs(mQuery), store.getDocs(iQuery)]);
    return {
      memberships: mSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      invites: iSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, `classMemberships/${classId}`);
  }
}

export async function inviteStudentToClass(classObj, { email, initialDisplayName }) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher sign-in required.');
  const emailLower = normalizeEmail(email);
  if (!emailLower || !emailLower.includes('@')) throw new Error('Enter a valid student email address.');
  const cleanAlias = String(initialDisplayName || emailLower.split('@')[0]).trim().slice(0, 120);
  const inviteId = await makeClassInviteId(classObj.id, emailLower);

  try {
    // Check existing memberships in this class to prevent duplicates & support clean re-invite after removal
    const mSnap = await store.getDocs(
      store.query(
        store.collection(store.db, 'classMemberships'),
        store.where('teacherUid', '==', classObj.teacherUid),
        store.where('classId', '==', classObj.id),
        store.limit(150)
      )
    );
    const matchedMemberships = mSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => normalizeEmail(m.studentEmail) === emailLower);

    if (matchedMemberships.some((m) => m.status === 'active')) {
      return { status: 'already-active', inviteId };
    }

    const batch = store.writeBatch(store.db);
    // Clean up any stale removed membership so student re-claiming performs a clean create without duplicates
    for (const stale of matchedMemberships) {
      if (stale.status === 'removed') {
        batch.delete(store.doc(store.db, 'classMemberships', stale.membershipId));
      }
    }

    const inviteRef = store.doc(store.db, 'classInvites', inviteId);
    const existingInvite = await store.getDoc(inviteRef);
    if (existingInvite.exists()) {
      batch.update(inviteRef, {
        className: classObj.name,
        teacherName: classObj.teacherName,
        initialDisplayName: cleanAlias,
        status: 'pending',
        claimedByUid: null,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      batch.set(inviteRef, {
        inviteId,
        classId: classObj.id,
        className: classObj.name,
        teacherUid: classObj.teacherUid,
        teacherName: classObj.teacherName,
        emailLower,
        initialDisplayName: cleanAlias,
        status: 'pending',
        claimedByUid: null,
        createdAt: store.serverTimestamp(),
        updatedAt: store.serverTimestamp(),
      });
    }

    await batch.commit();
    return { status: 'invited', inviteId };
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classInvites/${inviteId}`);
  }
}

export async function updateStudentClassDisplayName(membershipId, displayName) {
  const store = await getStore();
  const cleanName = String(displayName || '').trim().slice(0, 120);
  if (!cleanName) throw new Error('Display name cannot be empty.');
  try {
    await store.updateDoc(store.doc(store.db, 'classMemberships', membershipId), {
      displayName: cleanName,
      updatedAt: store.serverTimestamp(),
    });
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classMemberships/${membershipId}`);
  }
}

export async function removeStudentFromClass(membership) {
  const store = await getStore();
  try {
    const batch = store.writeBatch(store.db);
    batch.update(store.doc(store.db, 'classMemberships', membership.membershipId), {
      status: 'removed',
      updatedAt: store.serverTimestamp(),
    });
    if (membership.sourceInviteId) {
      const invRef = store.doc(store.db, 'classInvites', membership.sourceInviteId);
      const invSnap = await store.getDoc(invRef);
      if (invSnap.exists()) {
        batch.update(invRef, {
          status: 'revoked',
          updatedAt: store.serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classMemberships/${membership.membershipId}`);
  }
}

export async function revokeClassInvite(inviteId) {
  const store = await getStore();
  try {
    await store.updateDoc(store.doc(store.db, 'classInvites', inviteId), {
      status: 'revoked',
      updatedAt: store.serverTimestamp(),
    });
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classInvites/${inviteId}`);
  }
}

export function publicLessonHref(unitId, resourceId, kind = 'href') {
  const unit = LIVE_UNITS.find((entry) => entry.id === unitId);
  const lesson = unit?.lessons.find((entry) => entry.id === resourceId && entry.status === 'published');
  if (!lesson?.[kind]) return null;
  const base = unit.href.endsWith('/') ? unit.href : unit.href + '/';
  return base + lesson[kind].replace(/^\.\//, '');
}

export async function listTeacherResourceCatalog() {
  const store = await getStore();
  const publicLessons = [];
  for (const unit of LIVE_UNITS) {
    for (const lesson of unit.lessons || []) {
      if (lesson.status !== 'published') continue;
      publicLessons.push({
        resourceType: 'lesson',
        visibility: 'public',
        unitId: unit.id,
        unitTitle: unit.title,
        resourceId: lesson.id,
        lessonNumber: String(lesson.number),
        canonicalTitle: lesson.title,
        summary: lesson.summary || '',
        publicHref: publicLessonHref(unit.id, lesson.id),
      });
    }
  }

  let privateLessons = [];
  try {
    const snap = await store.getDocs(
      store.query(store.collection(store.db, 'privateLessonCatalog'), store.limit(50))
    );
    privateLessons = snap.docs.map((d) => {
      const data = d.data();
      return {
        resourceType: 'lesson',
        visibility: 'private',
        unitId: data.unitId,
        unitTitle: 'Private Class Resources',
        resourceId: data.resourceId,
        lessonNumber: String(data.lessonNumber || 'P1'),
        canonicalTitle: data.canonicalTitle,
        summary: data.summary || '',
        slideCount: data.slideCount || 0,
        publicHref: null,
      };
    });
  } catch (err) {
    if (!isPermissionDenied(err)) throw err;
  }

  return { publicLessons, privateLessons };
}

export async function listClassAssignments(classId, { all = false } = {}) {
  const store = await getStore();
  try {
    const assignments = store.collection(store.db, 'classes', classId, 'assignments');
    const snap = await (store.getDocsFromServer || store.getDocs)(
      all ? assignments : store.query(assignments, store.limit(100))
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, `classes/${classId}/assignments`);
  }
}

function newAssignment(classObj, resource, { classTitle, releaseAt, publicHref, status, timestamp }) {
  return {
    assignmentId: makeAssignmentId(resource.unitId, resource.resourceId),
    classId: classObj.id,
    className: classObj.name,
    teacherUid: classObj.teacherUid,
    resourceType: resource.resourceType || 'lesson',
    resourceVisibility: resource.visibility,
    unitId: resource.unitId,
    resourceId: resource.resourceId,
    canonicalTitle: resource.canonicalTitle,
    classTitle,
    publicHref,
    status,
    releaseAt,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export async function saveCourseLessonVisibility(classObj, changes) {
  if (changes.length === 0) return;
  const store = await getStore();
  const batch = store.writeBatch(store.db);
  const timestamp = store.serverTimestamp();

  for (const { resource, existing, visible } of changes) {
    const publicHref = publicLessonHref(resource.unitId, resource.resourceId);
    if (!publicHref) throw new Error('Choose a published course lesson.');
    const id = makeAssignmentId(resource.unitId, resource.resourceId);
    const ref = store.doc(store.db, 'classes', classObj.id, 'assignments', id);
    if (existing) {
      batch.update(ref, { status: visible ? 'active' : 'withdrawn', updatedAt: timestamp });
    } else if (visible) {
      batch.set(ref, newAssignment(classObj, resource, {
        classTitle: resource.canonicalTitle.slice(0, 160),
        releaseAt: null,
        publicHref,
        status: 'active',
        timestamp,
      }));
    }
  }

  await batch.commit();
}

export async function assignResourceToClass({ classObj, resource, classTitle, releaseAtDate = null, status = 'active' }) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified teacher sign-in required.');

  const publicHref = resource.visibility === 'public' ? publicLessonHref(resource.unitId, resource.resourceId) : null;
  if (resource.visibility === 'public' && !publicHref) throw new Error('Choose a published course lesson.');
  const assignmentId = makeAssignmentId(resource.unitId, resource.resourceId);
  const assignRef = store.doc(store.db, 'classes', classObj.id, 'assignments', assignmentId);
  const cleanTitle = String(classTitle || resource.canonicalTitle).trim().slice(0, 160);
  const releaseTs = releaseAtDate instanceof Date && !Number.isNaN(releaseAtDate.getTime())
    ? store.Timestamp.fromDate(releaseAtDate)
    : null;

  try {
    let privateDeck = null;
    if (resource.visibility === 'private') {
      const masterSnap = await store.getDoc(store.doc(store.db, 'privateLessons', resource.resourceId));
      if (!masterSnap.exists()) {
        throw new Error('Private master lesson could not be found.');
      }
      const checked = validatePrivateLessonPayload(masterSnap.data());
      if (!checked.ok) throw new Error(checked.error);
      privateDeck = checked.lesson;
    }

    const existingSnap = await store.getDoc(assignRef);
    const batch = store.writeBatch(store.db);

    if (existingSnap.exists()) {
      batch.update(assignRef, {
        className: classObj.name,
        classTitle: cleanTitle,
        status,
        releaseAt: releaseTs,
        publicHref,
        updatedAt: store.serverTimestamp(),
      });
    } else {
      batch.set(assignRef, newAssignment(classObj, resource, {
        classTitle: cleanTitle,
        releaseAt: releaseTs,
        publicHref,
        status,
        timestamp: store.serverTimestamp(),
      }));
    }

    if (privateDeck) {
      batch.set(store.doc(store.db, 'classes', classObj.id, 'assignments', assignmentId, 'payload', 'content'), {
        resourceId: privateDeck.resourceId,
        unitId: privateDeck.unitId,
        lessonNumber: String(privateDeck.lessonNumber),
        canonicalTitle: privateDeck.canonicalTitle,
        summary: privateDeck.summary,
        learningIntention: privateDeck.learningIntention,
        successCriteria: privateDeck.successCriteria,
        tools: privateDeck.tools || { periodicTable: false, timer: true },
        slides: privateDeck.slides,
        updatedByUid: user.uid,
        updatedAt: store.serverTimestamp(),
      });
    }

    await batch.commit();
    return assignmentId;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classes/${classObj.id}/assignments/${assignmentId}`);
  }
}

export async function updateAssignmentSettings(classId, assignmentId, { classTitle, releaseAtDate, status }) {
  const store = await getStore();
  const cleanTitle = String(classTitle || '').trim().slice(0, 160);
  if (!cleanTitle) throw new Error('Class-facing title cannot be empty.');
  const releaseTs = releaseAtDate instanceof Date && !Number.isNaN(releaseAtDate.getTime())
    ? store.Timestamp.fromDate(releaseAtDate)
    : null;

  try {
    await store.updateDoc(store.doc(store.db, 'classes', classId, 'assignments', assignmentId), {
      classTitle: cleanTitle,
      status: status === 'withdrawn' ? 'withdrawn' : 'active',
      releaseAt: releaseTs,
      updatedAt: store.serverTimestamp(),
    });
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/assignments/${assignmentId}`);
  }
}

export async function withdrawAssignment(classId, assignmentId) {
  const store = await getStore();
  try {
    await store.updateDoc(store.doc(store.db, 'classes', classId, 'assignments', assignmentId), {
      status: 'withdrawn',
      updatedAt: store.serverTimestamp(),
    });
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.UPDATE, `classes/${classId}/assignments/${assignmentId}`);
  }
}

/* ==========================================================================
   Student: Invite Claiming & Trusted Time-Gated Available Assignments
   ========================================================================== */

export async function claimStudentInvite(invite) {
  const store = await getStore();
  const user = store.auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Verified sign-in is required to claim a class invite.');
  const emailLower = normalizeEmail(user.email);
  if (emailLower !== normalizeEmail(invite.emailLower)) {
    throw new Error('This invitation was sent to a different email address.');
  }

  const membershipId = makeMembershipId(invite.classId, user.uid);
  const membershipRef = store.doc(store.db, 'classMemberships', membershipId);
  const inviteRef = store.doc(store.db, 'classInvites', invite.inviteId);

  const batch = store.writeBatch(store.db);
  batch.set(membershipRef, {
    membershipId,
    classId: invite.classId,
    className: invite.className,
    teacherUid: invite.teacherUid,
    studentUid: user.uid,
    studentEmail: emailLower,
    displayName: String(invite.initialDisplayName || user.displayName || emailLower.split('@')[0]).trim().slice(0, 120),
    status: 'active',
    sourceInviteId: invite.inviteId,
    claimedAt: store.serverTimestamp(),
    updatedAt: store.serverTimestamp(),
  });
  batch.update(inviteRef, {
    status: 'claimed',
    claimedByUid: user.uid,
    updatedAt: store.serverTimestamp(),
  });

  try {
    await batch.commit();
    return membershipId;
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.WRITE, `classMemberships/${membershipId}`);
  }
}

export async function loadStudentWork(uid) {
  if (!uid) return { serverNow: null, classes: [], assignments: [] };
  const store = await getStore();
  let memberships = [];
  try {
    const mSnap = await (store.getDocsFromServer || store.getDocs)(
      store.query(
        store.collection(store.db, 'classMemberships'),
        store.where('studentUid', '==', uid),
        store.where('status', '==', 'active'),
        store.limit(50)
      )
    );
    memberships = mSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    store.handleFirestoreError(err, store.OperationType.LIST, 'classMemberships');
  }

  if (!memberships.length) return { serverNow: null, classes: [], assignments: [] };
  const serverNow = await syncServerClock(uid);
  const readDoc = store.getDocFromServer || store.getDoc;
  const readDocs = store.getDocsFromServer || store.getDocs;

  const perClassResults = await Promise.all(
    memberships.map(async (membership) => {
      let classData = {
        id: membership.classId,
        name: membership.className,
        teacherUid: membership.teacherUid,
        teacherName: '',
        description: '',
        displayName: membership.displayName,
      };
      const assignCol = store.collection(store.db, 'classes', membership.classId, 'assignments');
      const [cResult, immSnap, schedSnap] = await Promise.all([
        readDoc(store.doc(store.db, 'classes', membership.classId)).catch(() => null),
        readDocs(
          store.query(
            assignCol,
            store.where('status', '==', 'active'),
            store.where('releaseAt', '==', null),
            store.limit(50)
          )
        ),
        readDocs(
          store.query(
            assignCol,
            store.where('status', '==', 'active'),
            store.where('releaseAt', '<=', serverNow),
            store.limit(50)
          )
        ),
      ]);

      if (cResult?.exists()) {
        classData = { ...classData, ...cResult.data(), displayName: membership.displayName };
      }
      if (classData.archived) return null;

      const merged = new Map();
      for (const d of [...immSnap.docs, ...schedSnap.docs]) {
        merged.set(d.id, { id: d.id, ...d.data(), studentDisplayName: membership.displayName });
      }
      return { classData, assignments: [...merged.values()] };
    })
  );

  const classes = [];
  const assignments = [];
  for (const entry of perClassResults) {
    if (!entry) continue;
    classes.push(entry.classData);
    assignments.push(...entry.assignments);
  }

  return { serverNow, classes, assignments };
}

/* ==========================================================================
   Protected Private Lesson Loader (Enforces Auth, Membership, Schedule & Payload Validation)
   ========================================================================== */

export async function loadProtectedAssignmentLesson(classId, assignmentId) {
  const store = await getStore();
  await store.auth.authStateReady?.();
  const user = store.auth.currentUser;
  if (!user) {
    return {
      status: 'signed-out',
      message: 'Sign in with your class account to view this protected lesson.',
    };
  }
  if (!user.emailVerified) {
    return {
      status: 'unverified',
      message: 'Please verify your email address before opening class lessons.',
    };
  }
  if (!classId || !assignmentId) {
    return {
      status: 'unavailable',
      message: 'This class lesson link is missing a class or assignment reference.',
    };
  }

  const ctx = await getStaffRole(user);

  let assignmentSnap;
  try {
    assignmentSnap = await (store.getDocFromServer || store.getDoc)(store.doc(store.db, 'classes', classId, 'assignments', assignmentId));
  } catch (err) {
    if (isPermissionDenied(err)) {
      let enrolled = false;
      try {
        const mSnap = await (store.getDocFromServer || store.getDoc)(store.doc(store.db, 'classMemberships', makeMembershipId(classId, user.uid)));
        enrolled = mSnap.exists() && mSnap.data()?.status === 'active';
      } catch {
        enrolled = false;
      }
      return {
        status: 'unavailable',
        message: enrolled
          ? 'This assignment is not currently available. It may be scheduled for a future time or withdrawn by your teacher.'
          : 'You do not have access to this class assignment.',
      };
    }
    throw err;
  }

  if (!assignmentSnap.exists()) {
    return { status: 'unavailable', message: 'This assignment could not be found.' };
  }

  const assignment = assignmentSnap.data();
  const isClassOwnerOrAdmin = ctx.isAdmin || (ctx.isTeacher && assignment.teacherUid === user.uid);

  if (!isClassOwnerOrAdmin) {
    if (assignment.status !== 'active') {
      return {
        status: 'withdrawn',
        message: 'This assignment has been withdrawn from your class.',
      };
    }

  }

  if (assignment.resourceVisibility === 'public') {
    const publicHref = publicLessonHref(assignment.unitId, assignment.resourceId);
    return publicHref
      ? { status: 'public-redirect', assignment, publicHref }
      : { status: 'unavailable', message: 'This published course lesson could not be found.' };
  }

  let payloadSnap;
  try {
    payloadSnap = await (store.getDocFromServer || store.getDoc)(
      store.doc(store.db, 'classes', classId, 'assignments', assignmentId, 'payload', 'content')
    );
  } catch (err) {
    if (isPermissionDenied(err)) {
      return {
        status: 'unavailable',
        message: 'Access to this private lesson was denied.',
      };
    }
    throw err;
  }

  if (!payloadSnap.exists()) {
    return { status: 'unavailable', message: 'Protected lesson content is not available.' };
  }

  const validated = validatePrivateLessonPayload(payloadSnap.data());
  if (!validated.ok) {
    return { status: 'invalid', message: `Lesson content failed validation: ${validated.error}` };
  }

  return {
    status: 'ok',
    assignment,
    lesson: validated.lesson,
    isTeacherPreview: isClassOwnerOrAdmin && (assignment.status !== 'active' || ((toDateValue(assignment.releaseAt)?.getTime() ?? 0) > Date.now())),
  };
}
