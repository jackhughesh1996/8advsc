import { renderMedia, validMedia, youtubeId } from './slide-media.js';

export function editMedia(host, slide, state, store) {
  if (host.querySelector('.media-editor')) return;
  const id = slide.dataset.slideId;
  const previous = state.records.get(id);
  const dialog = document.createElement('dialog');
  dialog.className = 'media-editor';
  dialog.setAttribute('aria-label', 'Slide media');
  dialog.innerHTML = `
    <div class="media-fields"><h2>Slide media</h2>
    <label>Media type<select name="kind"><option value="image">Image</option><option value="video">YouTube video</option></select></label>
    <label>Image or YouTube URL<input name="url" type="url"></label>
    <label>Upload image (up to 8 MiB)<input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
    <label>Image description<input name="alt" maxlength="500"></label>
    <label>Caption or credit<input name="caption" maxlength="1000"></label>
    <label>Layout<select name="layout"><option value="beside">Beside text</option><option value="below">Below text</option><option value="centred">Large centred</option></select></label></div>
    <p role="status"></p><button data-action="preview">Preview</button><button data-action="save">Publish media</button>
    <button data-action="remove">Remove media</button><button data-action="cancel">Cancel</button>`;
  const field = name => dialog.querySelector('[name="' + name + '"]');
  const action = name => dialog.querySelector('[data-action="' + name + '"]');
  const status = dialog.querySelector('[role="status"]');
  if (validMedia(previous)) {
    for (const key of ['kind','alt','caption','layout']) field(key).value = previous[key];
    field('url').value = previous.kind === 'video' ? 'https://youtu.be/' + previous.src : previous.src;
  }
  let objectUrl;
  let busy = false;
  const release = () => { if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = null; };
  function draft() {
    release();
    const kind = field('kind').value;
    const file = kind === 'image' && field('file').files[0];
    let src = field('url').value.trim();
    if (file) {
      if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type) || file.size > 8 * 1024 ** 2)
        throw Error('Choose a PNG, JPEG, WebP or GIF of up to 8 MiB.');
      src = objectUrl = URL.createObjectURL(file);
    }
    if (kind === 'video') src = youtubeId(src);
    const item = {kind, src, alt: field('alt').value.trim(), caption: field('caption').value.trim(), layout: field('layout').value};
    if (!validMedia(item, Boolean(file))) throw Error('Enter a valid HTTPS image URL and description, or a supported YouTube URL.');
    return { item, file };
  }
  function close() {
    renderMedia(slide, state.records.get(id));
    release();
    dialog.close();
    dialog.remove();
  }
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (!busy) close(); });
  action('cancel').onclick = close;
  action('preview').onclick = () => {
    try {
      if (dialog.classList.contains('previewing')) {
        dialog.classList.remove('previewing');
        action('preview').textContent = 'Preview';
      } else {
        renderMedia(slide, draft().item, true);
        dialog.classList.add('previewing');
        action('preview').textContent = 'Adjust media';
      }
      status.textContent = '';
    } catch (e) { status.textContent = e.message; }
  };
  async function publish(remove) {
    if (busy) return;
    busy = true;
    dialog.querySelectorAll('button,input,select').forEach(el => el.disabled = true);
    try {
      const {item, file} = remove ? {item:{kind:'removed'}} : draft();
      if (file) {
        const {uploadImage} = await import('../elements-and-compounds/assets/media-upload.js');
        item.src = await uploadImage(store.auth.app, file, state.unit, state.content);
      }
      const dest = store.doc(store.db, 'courseMedia', state.unit, 'decks', state.content, 'slides', id);
      await store.setDoc(dest, item);
      state.records.set(id, item);
      close();
    } catch (e) {
      renderMedia(slide, previous);
      status.textContent = 'Could not publish. ' + e.message;
      dialog.classList.remove('previewing');
      action('preview').textContent = 'Preview';
    } finally {
      busy = false;
      dialog.querySelectorAll('button,input,select').forEach(el => el.disabled = false);
    }
  }
  action('remove').onclick = () => publish(true);
  action('save').onclick = () => publish(false);
  host.append(dialog);
  dialog.showModal();
}
