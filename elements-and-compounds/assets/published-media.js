import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, collection, getDocs } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore-lite.js';
import config from '../../firebase-applet-config.json' with { type: 'json' };

export async function readMedia(unit, content) {
  const app = getApps().length ? getApp() : initializeApp(config);
  const db = getFirestore(app, config.firestoreDatabaseId);
  const snapshot = await getDocs(collection(db, 'courseMedia', unit, 'decks', content, 'slides'));
  return snapshot.docs.map(doc => [doc.id, doc.data()]);
}
