import { test, expect } from './resource-test.js';
import { PDFDocument } from 'pdf-lib';
import { LESSONS } from '../elements-and-compounds/assets/lessons.js';

const unit = '/elements-and-compounds/';

for (const lesson of LESSONS.filter((entry) => entry.planHref)) {
  test(`Lesson ${lesson.number} classroom resources fit A4`, async ({ page }) => {
    async function expectPages(count) {
      await page.evaluate(() => document.fonts.ready);
      const pdf = await PDFDocument.load(await page.pdf({ format: 'A4', preferCSSPageSize: true }));
      expect(pdf.getPageCount()).toBe(count);
    }
    await page.goto(unit + lesson.planHref);
    await expectPages(1);
    if (lesson.worksheetHref) {
      await page.goto(unit + lesson.worksheetHref);
      await expectPages(2);
      await page.locator('[data-ws-mode="key"]').click();
      await expect(page.locator('body')).toHaveAttribute('data-worksheet-mode', 'key');
      await expectPages(2);
    }
  });
}

test('previously distributed lesson links keep their topic and slide', { tag: '@core' }, async ({ page }) => {
  for (const [oldNumber, topic] of [['6', 'periodic-trends'], ['7', 'chemical-bonding'], ['5b', 'half-life-random-decay']]) {
    await page.goto(unit + 'lesson-' + oldNumber + '.html#slide-2');
    await expect(page).toHaveURL(new RegExp(topic + '\\.html#slide-2$'));
    await expect(page.locator('.slide').nth(1)).toHaveClass(/is-active/);
  }
});

test('a Firebase outage preserves keyboard navigation and answer reveal', { tag: '@core' }, async ({ page }) => {
  await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, route => route.abort());
  await page.goto(unit + 'what-is-an-element.html');
  const slide = page.locator('.slide').first();
  const reveal = slide.locator('[data-reveal-step]').first();
  await expect(reveal).toHaveClass(/is-reveal-hidden/);
  await page.keyboard.press('ArrowRight');
  await expect(reveal).not.toHaveClass(/is-reveal-hidden/);
  await page.locator('.slide-num-btn[data-slide-idx="1"]').click();
  await expect(page.locator('.slide').nth(1)).toHaveClass(/is-active/);
});

test('Lesson 5 images load directly in both serving modes', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.goto(unit + 'fission-fusion-binding.html');
  for (const file of ['einstein-portrait', 'tokamak', 'fission-reactor-core']) {
    const img = page.locator(`img[src*="${file}"]`);
    await expect(img).toHaveCount(1);
    await expect.poll(() => img.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    await expect(img).not.toHaveAttribute('onerror');
  }
});

test('published corrections load without requesting teacher authentication', { tag: '@core' }, async ({ page }) => {
  const teacherRequests = [];
  await page.route("https://**", route => route.abort());
  page.on('request', (request) => {
    if (/firebase-(?:store|auth)|teacher-editor/.test(request.url())) teacherRequests.push(request.url());
  });
  await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function readPublishedOverrides() {
      return { 'title-success-criteria:what-is-an-element': 'Published classroom correction' };
    }`,
  }));
  await page.goto(unit + 'what-is-an-element.html#slide-2');
  await expect(page.locator('.slide.is-active h1')).toHaveText('Published classroom correction');
  await expect(page.locator('#proj-edit-toggle')).toBeVisible();
  await expect(page.locator('#slide-edit-toolbar')).toHaveCount(0);
  expect(teacherRequests).toEqual([]);
});

test('optional activities are fetched only when mounted', { tag: '@core' }, async ({ page }) => {
  let optionalRequests = 0;
  page.on('request', (request) => {
    if (/\/optional-activities(?:-[\w-]+)?\.js$/.test(request.url())) optionalRequests += 1;
  });
  await page.goto(unit + 'what-is-an-element.html');
  await expect(page.locator('#proj-next-slide')).toBeVisible();
  expect(optionalRequests).toBe(0);
  await page.route('**/what-is-an-element.html', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('</body>', `
      <div data-activity="particle-match" data-activity-id="optional-test">
        <div data-particle-card="one" data-answer="element">
          <button data-choice="element">Element</button>
        </div>
        <button data-particle-check>Check</button>
        <p class="activity-feedback"></p>
      </div></body>`);
    await route.fulfill({ response, body });
  });
  await page.reload();
  const choice = page.locator('[data-choice="element"]');
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  expect(optionalRequests).toBe(1);
});

test('teacher changes can be saved, read and reset through the editor storage interface', async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function readPublishedOverrides() {
      return JSON.parse(sessionStorage.getItem('published-test-blocks'));
    }`,
  }));
  await page.route(/\/firebase-store(?:-[\w-]+)?\.js$/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `export default {
      auth: { currentUser: { uid: 'teacher', emailVerified: true }, async authStateReady() {} },
      onAuthStateChanged() {}, db: {}, doc: (_, ...path) => path.join('/'),
      async getDoc() { return { exists: () => true }; },
      async setDoc(_, data) { sessionStorage.setItem('published-test-blocks', JSON.stringify(data.blocks)); },
      serverTimestamp() {}
    };`,
  }));
  await page.goto(unit + 'what-is-an-element.html#slide-2');
  await expect(page.locator('#slide-edit-toolbar')).toHaveCount(0);
  await page.locator('#proj-edit-toggle').click();
  const title = page.locator('.slide.is-active h1');
  await expect(title).toHaveAttribute('contenteditable', 'true');
  await title.fill('Teacher correction');
  await page.locator('#edit-save-btn').click();
  await expect(page.locator('#edit-status-text')).toHaveText('Saved to live website');
  await page.reload();
  await expect(title).toHaveText('Teacher correction');
  await page.locator('#proj-edit-toggle').click();
  await page.locator('#edit-revert-block-btn').waitFor();
  await title.focus();
  await page.locator('#edit-revert-block-btn').click();
  await page.locator('#edit-save-btn').click();
  await expect(page.locator('#edit-status-text')).toHaveText('Saved to live website');
  await page.reload();
  await expect(title).toHaveText('What is an Element?');
});

test('cached corrections are sanitized and remain usable when public reads fail', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, route => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('elements_compounds_slide_overrides_v1:what-is-an-element', JSON.stringify({
      'title-success-criteria:what-is-an-element': '<strong>Cached correction</strong><script>throw new Error("unsafe")</script><img src=x onerror="throw new Error(1)">',
    }));
  });
  await page.goto(unit + 'what-is-an-element.html#slide-2');
  const title = page.locator('.slide.is-active h1');
  await expect(title).toHaveText('Cached correction');
  await expect(title.locator('strong')).toHaveText('Cached correction');
  await expect(title.locator('script, img')).toHaveCount(0);
});

test('teacher editing waits for published hydration and rejected saves preserve the working copy', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.route(/\/published-overrides(?:-[\w-]+)?\.js$/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function readPublishedOverrides() {
      await new Promise(resolve => { window.releasePublishedRead = resolve; });
      return { 'title-success-criteria:what-is-an-element': 'Existing published correction' };
    }`,
  }));
  await page.route(/\/firebase-store(?:-[\w-]+)?\.js$/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `export default {
      auth: { currentUser: { uid: 'teacher', emailVerified: true }, async authStateReady() {} },
      onAuthStateChanged() {}, db: {}, doc: (_, ...path) => path.join('/'),
      async getDoc() { return { exists: () => true }; },
      async setDoc(_, data) {
        if (!window.allowTestSave) throw new Error('permission-denied');
        sessionStorage.setItem('published-test-blocks', JSON.stringify(data.blocks));
      },
      serverTimestamp() {}
    };`,
  }));
  await page.goto(unit + 'what-is-an-element.html#slide-2');
  await page.waitForFunction(() => typeof window.releasePublishedRead === 'function');
  const title = page.locator('.slide.is-active h1');
  const edit = page.locator('#proj-edit-toggle');
  await edit.click();
  await expect(edit).toBeDisabled();
  await expect(title).not.toHaveAttribute('contenteditable', 'true');
  await page.evaluate(() => window.releasePublishedRead());
  await expect(title).toHaveAttribute('contenteditable', 'true');
  await expect(title).toHaveText('Existing published correction');
  await title.fill('Unsaved correction');
  const save = page.locator('#edit-save-btn');
  await save.click();
  await expect(page.locator('#edit-status-text')).toContainText('Save failed');
  await expect(title).toHaveText('Unsaved correction');
  await expect(save).toBeEnabled();
  const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('elements_compounds_slide_overrides_v1:what-is-an-element')));
  expect(cached['title-success-criteria:what-is-an-element']).toBe('Existing published correction');
  await page.evaluate(() => { window.allowTestSave = true; });
  await save.click();
  await expect(page.locator('#edit-status-text')).toHaveText('Saved to live website');
  const published = await page.evaluate(() => JSON.parse(sessionStorage.getItem('published-test-blocks')));
  expect(published['title-success-criteria:what-is-an-element']).toBe('Unsaved correction');
});

test('bare public pages unlock via inline gate without loading pilot-service or portal-shell', { tag: '@core' }, async ({ page }) => {
  const unwanted = [];
  page.on('request', (request) => {
    if (/\/(?:pilot-service|portal-shell)(?:-[\w-]+)?\.js(?:\?|$)/.test(request.url())) {
      unwanted.push(request.url());
    }
  });
  const publicPaths = LESSONS.filter((entry) => entry.status === 'published').flatMap((entry) =>
    [entry.href, entry.planHref, entry.worksheetHref].filter(Boolean)
  );
  for (const relPath of publicPaths) {
    await page.goto(unit + relPath);
    await expect(page.locator('html'), relPath).not.toHaveClass(/checking-class-access/);
  }
  expect(unwanted).toEqual([]);
});

