import {test, expect, allowStaffResources} from './resource-test.js';
import {youtubeId} from '../assets/slide-media.js';

test('YouTube links use recognised providers and video identifiers', () => {
  for (const url of ['youtu.be/abcdefghijk','www.youtube.com/shorts/abcdefghijk','youtube.com/embed/abcdefghijk','youtube.com/watch?v=abcdefghijk'])
    expect(youtubeId('https://' + url)).toBe('abcdefghijk');
  expect(youtubeId('https://example.com/watch?v=abcdefghijk')).toBeNull();
});

test('course registry links to published lessons and isolates the second unit', {tag:'@core'}, async ({page}) => {
  await page.route('https://**', route => route.abort());
  await page.goto('/course.html');
  await expect(page.locator('.course-unit-card')).toHaveCount(1);
  await expect(page.locator('.storyline-strip')).toHaveCount(0);
  await expect(page.locator('.course-unit-card .course-primary')).toHaveCount(1);
  await expect(page.locator('.course-lesson-link')).toHaveCount(8);
  const crestSvg = page.locator('.brand-crest-svg').first();
  await expect(crestSvg).toBeVisible();
  const crestBox = await crestSvg.boundingBox();
  expect(crestBox && crestBox.width > 0 && crestBox.height > 0).toBe(true);
  await page.getByRole('link', {name:/^Open unit hub/}).click();
  await expect(page.locator('.hub-back-link')).toHaveAttribute('href', '../course.html');
  await expect(page.locator('#topBar a.brand-link')).toHaveAttribute('href', '../course.html');
  await page.goto('/fixtures/second-unit/');
  await page.locator('a[href="./balanced-forces.html"]').first().click();
  await expect(page.locator('.slide.is-active')).toContainText('Do Now');
  await expect(page.locator('[data-open-periodic-table]:visible')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => localStorage.getItem('unit_forces_motion_fixture_v1'))).toBeTruthy();
  await page.goto('/fixtures/second-unit/lesson-1-worksheet.html');
  await expect(page.getByRole('heading')).toHaveText('Force diagrams');
});

test('course homepage fits above the fold at 1366x768, wraps at 390px, resolves all links, and supports a second live unit', {tag:'@core'}, async ({page}) => {
  await page.route('https://**', route => route.abort());
  await page.setViewportSize({width:1366,height:768});
  await page.goto('/course.html');

  await expect(page.getByRole('heading', {name:'Year 8 Advanced Science'})).toBeVisible();
  const unitHubBtn = page.getByRole('link', {name:/^Open unit hub/});
  await expect(unitHubBtn).toBeVisible();
  const lessonLinks = page.locator('.course-lesson-link');
  await expect(lessonLinks).toHaveCount(8);

  const desktopMetrics = await page.evaluate(() => {
    const titleRect = document.getElementById('course-title').getBoundingClientRect();
    const hubRect = document.querySelector('.course-primary').getBoundingClientRect();
    const rows = [...document.querySelectorAll('.course-lesson-link')].map(el => el.getBoundingClientRect());
    const lastRow = rows[rows.length - 1];
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      titleTop: titleRect.top,
      hubBottom: hubRect.bottom,
      lastRowBottom: lastRow.bottom,
      col1Left: rows[0].left,
      col2Left: rows[1].left,
      row1Top: rows[0].top,
      row2Top: rows[1].top,
      row3Top: rows[2].top,
    };
  });
  expect(desktopMetrics.overflowX).toBe(false);
  expect(desktopMetrics.titleTop).toBeGreaterThanOrEqual(0);
  expect(desktopMetrics.hubBottom).toBeLessThanOrEqual(768);
  expect(desktopMetrics.lastRowBottom).toBeLessThanOrEqual(768);
  expect(desktopMetrics.col2Left).toBeGreaterThan(desktopMetrics.col1Left + 100);
  expect(Math.abs(desktopMetrics.row1Top - desktopMetrics.row2Top)).toBeLessThan(2);
  expect(desktopMetrics.row3Top).toBeGreaterThan(desktopMetrics.row1Top + 30);

  const hrefs = await page.evaluate(() => [
    document.querySelector('.course-primary').getAttribute('href'),
    ...[...document.querySelectorAll('.course-lesson-link')].map(a => a.getAttribute('href')),
  ]);
  for (const href of hrefs) {
    const res = await page.request.get(href);
    expect(res.ok(), href).toBe(true);
  }

  await page.setViewportSize({width:390,height:844});
  const mobileMetrics = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.course-lesson-link')].map(el => el.getBoundingClientRect());
    const names = [...document.querySelectorAll('.course-lesson-name')].map(el => ({
      text: el.textContent,
      height: el.getBoundingClientRect().height,
    }));
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      firstLeft: rows[0].left,
      secondLeft: rows[1].left,
      firstBottom: rows[0].bottom,
      secondTop: rows[1].top,
      names,
    };
  });
  expect(mobileMetrics.overflowX).toBe(false);
  expect(Math.abs(mobileMetrics.firstLeft - mobileMetrics.secondLeft)).toBeLessThan(2);
  expect(mobileMetrics.secondTop).toBeGreaterThanOrEqual(mobileMetrics.firstBottom);
  expect(mobileMetrics.names.find(n => n.text.includes('Nuclear Fission')).height).toBeGreaterThan(22);

  // Course Hub sidebar drawer works on mobile
  await page.locator('[data-portal-drawer-open]').click();
  await expect(page.locator('[data-portal-sidebar]')).toHaveClass(/is-open/);
  await page.locator('[data-portal-drawer-close]').click();
  await expect(page.locator('[data-portal-sidebar]')).not.toHaveClass(/is-open/);

  // Unit Hub mobile drawer & zero horizontal overflow
  await page.goto('/elements-and-compounds/');
  await page.locator('[data-portal-drawer-open]').click();
  await expect(page.locator('[data-portal-sidebar]')).toHaveClass(/is-open/);
  await page.locator('[data-portal-drawer-close]').click();
  await expect(page.locator('[data-portal-sidebar]')).not.toHaveClass(/is-open/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.goto('/course.html');
  await page.setViewportSize({width:1366,height:768});

  await page.evaluate(() => {
    const container = document.getElementById('course-units-container');
    window.CourseHub.renderCourseHub(container, [
      {...window.CourseHub.LIVE_UNITS[0], term:'Term 1'},
      {
        id:'forces-motion-live',
        title:'Forces and Motion',
        eyebrow:'Physical Sciences',
        status:'live',
        term:'Term 2',
        href:'./fixtures/second-unit/',
        summary:'Model balanced and unbalanced forces, acceleration and motion graphs.',
        lessons:[
          {id:'l1',number:1,status:'published',title:'Balanced and Unbalanced Forces',href:'./balanced-forces.html'},
          {id:'l2',number:2,status:'draft',title:'Draft Momentum Deck',href:'./draft.html'},
        ],
      },
      {
        id:'hidden-fixture',
        title:'Hidden Fixture Unit',
        status:'fixture',
        href:'./fixtures/second-unit/',
        summary:'Should remain hidden.',
        lessons:[{id:'l1',number:1,status:'published',title:'Hidden',href:'./balanced-forces.html'}],
      },
    ]);
  });
  await expect(page.locator('.course-unit-card')).toHaveCount(2);
  await expect(page.locator('.course-term-heading')).toHaveText(['Term 1', 'Term 2']);
  await expect(page.locator('[data-unit-id="hidden-fixture"]')).toHaveCount(0);
  await expect(page.locator('[data-unit-id="forces-motion-live"] .course-lesson-link')).toHaveCount(1);
});

test('teacher previews, publishes, replaces and removes slide media across browsers', {tag:'@core'}, async ({page,browser,baseURL}) => {
  const records = new Map();
  let fail = false;
  const path = '/elements-and-compounds/what-is-an-element.html#slide-3';
  const picture = 'https://example.org/atom.png';
  async function adapters(p) {
    await allowStaffResources(p);
    await p.route('https://**', route => route.abort());
    await p.route(picture, route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><text x="30" y="40">Nucleus</text></svg>'}));
    const module = (re, body) => p.route(re, route => route.fulfill({contentType:'text/javascript',body}));
    await p.exposeFunction('readSlots', () => [...records]);
    await p.exposeFunction('saveSlot', (key,item) => {
      if (fail) throw Error('Test network interruption');
      expect(key).toContain('courseMedia/elements-and-compounds/decks/what-is-an-element/slides/');
      records.set(key.split('/').pop(), item);
    });
    await module(/\/published-media(?:-[\w-]+)?\.js$/, 'export const readMedia = window.readSlots');
    await module(/\/published-overrides(?:-[\w-]+)?\.js$/, 'export async function readPublishedOverrides(){return {}}');
    await module(/\/firebase-store(?:-[\w-]+)?\.js$/, `export default {
      auth:{currentUser:{uid:'teacher',emailVerified:true},async authStateReady(){}},
      onAuthStateChanged(){},db:{},doc:(_, ...parts)=>parts.join('/'), async getDoc(){return {exists:()=>true}},
      setDoc:window.saveSlot
    }`);
    await module(/\/media-upload(?:-[\w-]+)?\.js$/, 'export async function uploadImage(){ return "https://example.org/atom.png" }');
  }
  await adapters(page);
  await page.goto(path);
  await page.locator('#proj-edit-toggle').click();
  const edit = page.locator('#edit-media');
  await edit.click();
  const dialog = page.locator('.media-editor');
  await dialog.getByRole('button',{name:'Preview'}).click();
  await expect(dialog.getByRole('status')).toContainText('valid HTTPS');
  await dialog.getByLabel('Upload image').setInputFiles({name:'atom.png',mimeType:'image/png',buffer:Buffer.from('test')});
  await dialog.getByLabel('Image description').fill('Labelled nucleus');
  await dialog.getByRole('button',{name:'Preview'}).click();
  await expect(page.getByAltText('Labelled nucleus')).toHaveAttribute('src',/^blob:/);
  await dialog.getByText('Cancel').click();
  await expect(page.locator('.lesson-media')).toHaveCount(0);
  await edit.click();
  await dialog.getByLabel('Upload image').setInputFiles({name:'atom.png',mimeType:'image/png',buffer:Buffer.from('test')});
  await dialog.getByLabel('Image description').fill('Labelled nucleus');
  await dialog.getByText('Publish media').click();
  await expect(dialog).toHaveCount(0);
  const student = await browser.newPage({baseURL});
  try {
    await adapters(student);
    await student.goto(path);
    for (const [width,height] of [[1366,768],[1920,1080]]) {
      await student.setViewportSize({width,height});
      const img = student.getByAltText('Labelled nucleus');
      await expect(img).toBeVisible();
      expect(await img.evaluate(el => el.getBoundingClientRect().right <= innerWidth && getComputedStyle(el).objectFit === 'contain')).toBe(true);
    }
    await edit.click();
    await dialog.getByLabel('Image or YouTube URL').fill(picture);
    fail = true;
    await dialog.getByText('Publish media').click();
    await expect(dialog.getByRole('status')).toContainText('Could not publish');
    fail = false;
    await dialog.getByLabel('Media type').selectOption('video');
    await dialog.getByLabel('Image or YouTube URL').fill('https://youtu.be/abcdefghijk');
    await dialog.getByText('Publish media').click();
    await expect(dialog).toHaveCount(0);
    await student.reload();
    await student.getByRole('button',{name:'Play video'}).click();
    await expect(student.locator('.lesson-media iframe')).toBeVisible();
    await student.locator('#proj-timer-toggle').click();
    await expect(student.locator('#timer-readout')).toBeVisible();
    await edit.click();
    await dialog.getByText('Remove media').click();
    await expect(dialog).toHaveCount(0);
    await student.reload();
    await expect(student.getByText('Open video',{exact:true})).toHaveCount(0);
    expect([...records.values()]).toEqual([{kind:'removed'}]);
  } finally { await student.close(); }
});
