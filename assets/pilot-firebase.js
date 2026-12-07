import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
  reload,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  connectFirestoreEmulator,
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
  limit,
  onSnapshot,
  writeBatch,
  Timestamp,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

// The emulator runs on a dedicated loopback preview port with a demo-only project.
const localPilot = location.hostname === '127.0.0.1' && location.port === '4175';
const app = localPilot
  ? initializeApp({ projectId: 'demo-elements-compounds', apiKey: 'local-pilot' }, 'local-class-pilot')
  : (getApps().length ? getApp() : initializeApp(firebaseConfig));
const db = localPilot ? getFirestore(app) : getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Firestore request failed', { code: error?.code, operationType, collection: path.split('/')[0] });
  const wrapped = new Error(message);
  wrapped.code = error?.code;
  wrapped.cause = error;
  throw wrapped;
}

export default {
  app,
  auth,
  db,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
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
  limit,
  onSnapshot,
  writeBatch,
  Timestamp,
  serverTimestamp,
  testConnection,
  handleFirestoreError,
  OperationType,
};
