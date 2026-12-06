import { resolveUnitForDocument } from '../../assets/course.js';
import { wireModalClose, escapeHtml, formatChemHtml } from './modal.js';

function getActiveUnit() {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return resolveUnitForDocument(undefined, undefined);
  }
  return resolveUnitForDocument(document, window.location);
}

function getPublishedLessons(unit = getActiveUnit()) {
  return (unit.lessons || []).filter((lesson) => lesson.status === 'published');
}

function isAiStudioHostUrl(rawUrl) {
  try {
    const { hostname } = new URL(String(rawUrl || ''));
    const host = hostname.toLowerCase();
    return (
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host.endsWith('.run.app') ||
      host.includes('aistudio')
    );
  } catch {
    return false;
  }
}

function getDefaultCompassBaseUrl(unit = getActiveUnit()) {
  return unit.githubPagesBaseUrl || 'https://jackhughesh1996.github.io/8advsc/elements-and-compounds/';
}

function normalizeCompassBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.pathname.endsWith('.html')) {
      parsed.pathname = parsed.pathname.slice(0, parsed.pathname.lastIndexOf('/') + 1);
    } else if (!parsed.pathname.endsWith('/')) {
      parsed.pathname += '/';
    }
    parsed.search = '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
}

function getCompassBaseUrl(unit = getActiveUnit()) {
  const storageKey = unit.compassUrlKey || 'elements_compounds_compass_base_url_v1';
  const defaultUrl = getDefaultCompassBaseUrl(unit);
  try {
    const saved = window.localStorage.getItem(storageKey);
    const normalized = normalizeCompassBaseUrl(saved);
    if (normalized) {
      if (isAiStudioHostUrl(normalized)) {
        saveCompassBaseUrl(defaultUrl, unit);
        return defaultUrl;
      }
      return normalized;
    }
  } catch {
    // Ignore storage access errors
  }
  return defaultUrl;
}

function saveCompassBaseUrl(url, unit = getActiveUnit()) {
  const storageKey = unit.compassUrlKey || 'elements_compounds_compass_base_url_v1';
  const normalized = normalizeCompassBaseUrl(url);
  if (!normalized) return null;
  try {
    window.localStorage.setItem(storageKey, normalized);
  } catch {
    // Ignore storage access errors
  }
  return normalized;
}

function resolveLessonSlidesUrl(lesson, baseUrl, unit = getActiveUnit()) {
  const safeBase = normalizeCompassBaseUrl(baseUrl) || getDefaultCompassBaseUrl(unit);
  const relativeHref = lesson.href;
  return new URL(relativeHref, safeBase).href;
}

function buildCompassHtml(lesson, baseUrl, unit = getActiveUnit()) {
  const targetUrl = resolveLessonSlidesUrl(lesson, baseUrl, unit);
  const unitTitle = unit.title || 'Elements and Compounds';
  const safeTitle = escapeHtml(`Lesson ${lesson.number}: ${lesson.title}`);
  const safeSummary = formatChemHtml(lesson.summary || 'Open the interactive classroom lesson slides.');
  const safeUrlAttr = escapeHtml(targetUrl);
  const safeJsUrl = JSON.stringify(targetUrl).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} — ${escapeHtml(unitTitle)}</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 20px;
        background: #f8fafc;
        color: #1e293b;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.55;
      }
      .card {
        width: 100%;
        max-width: 520px;
        padding: 28px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-top: 4px solid #c93336;
        border-radius: 12px;
        box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
      }
      .kicker {
        margin: 0 0 6px;
        font-size: 13px;
        font-weight: 600;
        color: #64748b;
      }
      h1 {
        margin: 0 0 10px;
        font-size: 22px;
        line-height: 1.25;
        color: #0f172a;
      }
      .summary {
        margin: 0 0 18px;
        font-size: 15px;
        color: #334155;
      }
      .btn {
        display: inline-block;
        padding: 11px 18px;
        background: #c93336;
        color: #ffffff;
        text-decoration: none;
        font-size: 15px;
        font-weight: 600;
        border-radius: 6px;
      }
      .btn:hover { background: #ad2629; }
      .note {
        margin: 14px 0 0;
        font-size: 13px;
        color: #64748b;
      }
    </style>
    <script>
      (function () {
        var target = ${safeJsUrl};
        var inFrame = false;
        try {
          inFrame = window.self !== window.top;
        } catch (err) {
          inFrame = true;
        }
        if (!inFrame) {
          window.location.replace(target);
        }
      })();
    </script>
  </head>
  <body>
    <main class="card">
      <p class="kicker">${escapeHtml(unitTitle)} · Lesson ${String(lesson.number).padStart(2, '0')}</p>
      <h1>${safeTitle}</h1>
      <p class="summary">${safeSummary}</p>
      <a class="btn" href="${safeUrlAttr}" target="_blank" rel="noopener noreferrer">Open Lesson Slides</a>
      <p class="note">Internet connection required. If the slides do not open automatically, select the button above.</p>
      <noscript>
        <p class="note">JavaScript is turned off. Use the Open Lesson Slides button above to launch the lesson.</p>
      </noscript>
    </main>
  </body>
</html>
`;
}

function triggerFileDownload(filename, data, mimeType) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadLessonCompassHtml(lesson, customBaseUrl, unit = getActiveUnit()) {
  const baseUrl = customBaseUrl || getCompassBaseUrl(unit);
  const html = buildCompassHtml(lesson, baseUrl, unit);
  triggerFileDownload(`lesson-${lesson.number}-compass.html`, html, 'text/html;charset=utf-8');
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  entries.forEach(({ name, content }) => {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  });

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  [...localParts, ...centralParts, eocd].forEach((chunk) => {
    output.set(chunk, cursor);
    cursor += chunk.length;
  });
  return output;
}

export function ensureCompassExportModal(unit = getActiveUnit()) {
  const publishedLessons = getPublishedLessons(unit);
  let modal = document.getElementById('compass-export-modal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'compass-export-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'compass-modal-title');

  const defaultUrl = getDefaultCompassBaseUrl(unit);

  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header">
        <div>
          <h2 id="compass-modal-title">Compass HTML Launcher Export</h2>
          <p class="meta-line">Download lightweight student-facing HTML files to upload to Compass. Each file redirects straight to the live slides with a fallback launch button.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal="compass-export-modal">
          Close
        </button>
      </div>
      <div class="modal-body">
        <div class="compass-url-panel">
          <label for="compass-base-url-input" class="ai-prompt-label">Live Unit Base URL (where your slides are hosted)</label>
          <div class="compass-url-row">
            <input
              id="compass-base-url-input"
              class="compass-url-input"
              type="url"
              spellcheck="false"
              autocomplete="off"
              placeholder="${escapeHtml(defaultUrl)}"
            />
            <button type="button" class="btn btn-secondary btn-sm" id="compass-reset-url-btn">Use GitHub Pages URL</button>
          </div>
          <p class="compass-preview-line" id="compass-url-preview"></p>
          <p class="compass-url-warning" id="compass-url-warning" hidden>
            This looks like an AI Studio preview URL (<code>ais-</code> / <code>run.app</code>), which students cannot access at school. Select <strong>Use GitHub Pages URL</strong> above so Compass links open the public GitHub Pages site.
          </p>
          <p class="compass-url-error" id="compass-url-error" hidden>
            Please enter a valid web address starting with <code>https://</code> or <code>http://</code>.
          </p>
        </div>

        <div class="compass-lesson-list" id="compass-lesson-list"></div>
      </div>
      <div class="modal-footer">
        <span class="ai-copy-status" id="compass-export-status" aria-live="polite" style="margin-right: auto;"></span>
        <button type="button" class="btn btn-primary" id="compass-download-all-btn">
          Download All (${publishedLessons.length} Files as ZIP)
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const urlInput = modal.querySelector('#compass-base-url-input');
  const resetBtn = modal.querySelector('#compass-reset-url-btn');
  const previewEl = modal.querySelector('#compass-url-preview');
  const warningEl = modal.querySelector('#compass-url-warning');
  const errorEl = modal.querySelector('#compass-url-error');
  const listEl = modal.querySelector('#compass-lesson-list');
  const downloadAllBtn = modal.querySelector('#compass-download-all-btn');
  const statusEl = modal.querySelector('#compass-export-status');

  function syncUrlState() {
    const normalized = normalizeCompassBaseUrl(urlInput?.value);
    const valid = Boolean(normalized);

    if (errorEl) errorEl.hidden = valid;
    if (downloadAllBtn) downloadAllBtn.disabled = !valid || !publishedLessons.length;

    if (valid && normalized) {
      const aiStudioHost = isAiStudioHostUrl(normalized);
      if (!aiStudioHost) {
        saveCompassBaseUrl(normalized, unit);
      }
      if (previewEl && publishedLessons.length) {
        previewEl.innerHTML = `Lesson ${publishedLessons[0].number} link: <code class="tabular-nums">${escapeHtml(resolveLessonSlidesUrl(publishedLessons[0], normalized, unit))}</code>`;
      }
      if (warningEl) {
        warningEl.hidden = !aiStudioHost;
      }
    } else if (previewEl) {
      previewEl.textContent = 'Enter a valid http:// or https:// base URL to preview lesson links.';
      if (warningEl) warningEl.hidden = true;
    }

    listEl?.querySelectorAll('[data-compass-modal-download]').forEach((btn) => {
      btn.disabled = !valid;
    });
  }

  if (listEl) {
    listEl.innerHTML = publishedLessons.map(
      (lesson) => `
      <div class="compass-lesson-row">
        <div class="compass-lesson-info">
          <span class="compass-lesson-num tabular-nums">Lesson ${String(lesson.number).padStart(2, '0')}</span>
          <strong>${escapeHtml(lesson.title)}</strong>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-compass-modal-download="${lesson.id}">
          Download lesson-${lesson.number}-compass.html
        </button>
      </div>
    `
    ).join('');

    listEl.querySelectorAll('[data-compass-modal-download]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const normalized = normalizeCompassBaseUrl(urlInput?.value);
        if (!normalized) {
          syncUrlState();
          return;
        }
        const lesson = publishedLessons.find((l) => l.id === btn.dataset.compassModalDownload);
        if (!lesson) return;
        downloadLessonCompassHtml(lesson, normalized, unit);
        if (statusEl) {
          statusEl.textContent = `Downloaded lesson-${lesson.number}-compass.html`;
        }
      });
    });
  }

  if (urlInput) {
    urlInput.value = getCompassBaseUrl(unit);
    urlInput.addEventListener('input', syncUrlState);
  }

  resetBtn?.addEventListener('click', () => {
    if (!urlInput) return;
    urlInput.value = getDefaultCompassBaseUrl(unit);
    syncUrlState();
    if (statusEl) statusEl.textContent = 'Reset to GitHub Pages URL.';
  });

  downloadAllBtn?.addEventListener('click', () => {
    const normalized = normalizeCompassBaseUrl(urlInput?.value);
    if (!normalized) {
      syncUrlState();
      return;
    }
    const entries = publishedLessons.map((lesson) => ({
      name: `lesson-${lesson.number}-compass.html`,
      content: buildCompassHtml(lesson, normalized, unit),
    }));
    const zipBytes = buildStoreZip(entries);
    triggerFileDownload(`${unit.id}-compass-html.zip`, zipBytes, 'application/zip');
    if (statusEl) {
      statusEl.textContent = `Downloaded ZIP with all ${publishedLessons.length} student Compass HTML files.`;
    }
  });

  syncUrlState();
  wireModalClose(modal);
  return modal;
}
