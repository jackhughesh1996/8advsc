import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  reload,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  runTransaction,
  Timestamp,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

// The emulator runs on a dedicated loopback preview port with a demo-only project.
const localPilot = location.hostname === '127.0.0.1' && location.port === '4175';
const app = localPilot
  ? initializeApp({ projectId: 'demo-elements-compounds', apiKey: 'local-pilot' }, 'local-class-pilot')
  : (getApps().length ? getApp() : initializeApp(firebaseConfig));

function resolveCloudFirestore(firebaseApp, databaseId) {
  try {
    // Workaround for Firebase 13.4 internal Fetch-stream transport errors in proxied/iframe browsers
    // (auto-detect long-polling is already on by default since v9.22.0; re-test when upgrading Firebase).
    return initializeFirestore(
      firebaseApp,
      { useFetchStreams: false },
      databaseId
    );
  } catch {
    return getFirestore(firebaseApp, databaseId);
  }
}

const db = localPilot ? getFirestore(app) : resolveCloudFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);
if (localPilot) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

let connectionPromise = null;

export function testConnection() {
  if (!connectionPromise) {
    connectionPromise = getDocFromServer(doc(db, 'test', 'connection')).catch((error) => {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
      return null;
    });
  }
  return connectionPromise;
}

if (typeof window !== 'undefined') {
  testConnection();
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function buildFirestoreErrorInfo(error, operationType, path) {
  const user = auth?.currentUser;
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path: path || null,
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo: Array.isArray(user?.providerData)
        ? user.providerData.map((provider) => ({
            providerId: provider.providerId ?? null,
            email: provider.email ?? null,
          }))
        : [],
    },
  };
}

export function handleFirestoreError(error, operationType, path) {
  const message = error instanceof Error ? error.message : String(error);
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const wrapped = new Error(message);
  wrapped.code = error?.code;
  wrapped.cause = error;
  wrapped.firestoreErrorInfo = errInfo;
  throw wrapped;
}

let adaptiveEndpoint;
async function adaptiveTurn(command) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to open the test.');
  if (!adaptiveEndpoint) {
    const settings = await getDocFromServer(doc(db, 'adaptiveService', 'settings'));
    const endpoint = settings.data()?.endpoint;
    const url = endpoint ? new URL(endpoint) : null;
    const supported = url && (localPilot ? url.origin === 'http://127.0.0.1:4176' : url.protocol === 'https:');
    if (!supported || url.pathname !== '/adaptive-turn' || url.username || url.password) {
      throw new Error('Adaptive testing has not been configured. Ask your teacher to check the service setup.');
    }
    adaptiveEndpoint = url.href;
  }
  const response = await fetch(adaptiveEndpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Object.assign(new Error(error.message || 'Could not reach the adaptive test service.'), {
      code: error.code || 'unavailable',
    });
  }
}

export default {
  adaptiveTurn,
  app,
  auth,
  db,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  reload,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  runTransaction,
  Timestamp,
  serverTimestamp,
  testConnection,
  handleFirestoreError,
  OperationType,
};
