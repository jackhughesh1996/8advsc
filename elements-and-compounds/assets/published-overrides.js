import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore-lite.js';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export async function readPublishedOverrides(contentId) {
  const snapshot = await getDoc(doc(db, 'lessonOverrides', contentId));
  return snapshot.exists() ? snapshot.data().blocks ?? {} : null;
}
