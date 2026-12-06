// A slide owns one optional media slot. A published removal masks authored media.
export function youtubeId(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/');
  let id;
  if (host === 'youtu.be') id = parts[1];
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else if (['embed', 'shorts'].includes(parts[1])) id = parts[2];
  }
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}

export function validMedia(item, preview = false) {
  if (!item || !['beside', 'below', 'centred'].includes(item.layout)) return false;
  if (typeof item.alt !== 'string' || item.alt.length > 500 ||
      typeof item.caption !== 'string' || item.caption.length > 1000) return false;
  if (typeof item.src !== 'string') return false;
  if (item.kind === 'video') return /^[\w-]{11}$/.test(item.src);
  if (item.kind !== 'image' || !item.alt.trim()) return false;
  try {
    const url = new URL(item.src);
    return item.src.length <= 4096 && (url.protocol === 'https:' || (preview && url.protocol === 'blob:'));
  } catch { return false; }
}

export function renderMedia(slide, item, preview = false) {
  slide.querySelector(':scope > .lesson-media')?.remove();
  delete slide.dataset.mediaLayout;
  if (!validMedia(item, preview)) return;
  const figure = document.createElement('figure');
  figure.className = 'lesson-media';
  slide.dataset.mediaLayout = item.layout;
  if (item.kind === 'image') {
    const img = document.createElement('img');
    img.alt = item.alt;
    img.src = item.src;
    figure.append(img);
  } else {
    const play = document.createElement('button');
    play.textContent = 'Play video';
    play.className = 'btn btn-primary';
    play.onclick = () => {
      const player = document.createElement('iframe');
      player.title = item.caption || 'Lesson video';
      player.allow = 'autoplay; encrypted-media';
      player.src = 'https://www.youtube-nocookie.com/embed/' + item.src + '?autoplay=1';
      play.replaceWith(player);
    };
    const link = document.createElement('a');
    link.href = 'https://www.youtube.com/watch?v=' + item.src;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Open video';
    figure.append(play, link);
  }
  if (item.caption) {
    const caption = document.createElement('figcaption');
    caption.textContent = item.caption;
    figure.append(caption);
  }
  slide.append(figure);
}

export function initMedia(slides, unit, content) {
  const records = new Map();
  for (const slide of slides) {
    const source = slide.querySelector('script[type="application/json"][data-slide-media]');
    if (source) {
      try { records.set(slide.dataset.slideId, JSON.parse(source.textContent)); }
      catch { console.warn('Invalid authored media', slide.dataset.slideId); }
      renderMedia(slide, records.get(slide.dataset.slideId));
    }
  }
  const ready = import('../elements-and-compounds/assets/published-media.js')
    .then(async ({ readMedia }) => {
      for (const [id, item] of await readMedia(unit, content)) {
        records.set(id, item);
        const slide = slides.find(el => el.dataset.slideId === id);
        if (slide) renderMedia(slide, item);
      }
      return true;
    }).catch(() => false);
  return { records, ready, unit, content };
}
