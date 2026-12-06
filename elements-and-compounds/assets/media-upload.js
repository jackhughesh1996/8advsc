import { getStorage, ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js';

export async function uploadImage(app, file, unit, content) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  const target = ref(getStorage(app), ['course-media', unit, content, hash].join('/'));
  try { return await getDownloadURL(target); }
  catch (error) { if (error.code !== 'storage/object-not-found') throw error; }
  await uploadBytes(target, file, { contentType: file.type });
  return getDownloadURL(target);
}
