import {test, expect} from '@playwright/test';
import {youtubeId} from '../assets/slide-media.js';

test('YouTube links use recognised providers and video identifiers', () => {
  for (const url of ['youtu.be/abcdefghijk','www.youtube.com/shorts/abcdefghijk','youtube.com/embed/abcdefghijk','youtube.com/watch?v=abcdefghijk'])
    expect(youtubeId('https://' + url)).toBe('abcdefghijk');
  expect(youtubeId('https://example.com/watch?v=abcdefghijk')).toBeNull();
});

test('course registry links to published lessons and isolates the second unit', {tag:'@core'}, async ({page}) => {
  await page.goto('/');
  await expect(page.locator('.course-unit-card')).toHaveCount(1);
  await page.getByText('Open Unit Hub', {exact:true}).click();
  await expect(page.getByRole('link', {name:'Year 8 Advanced Science'})).toBeVisible();
  await page.goto('/fixtures/second-unit/');
  await page.locator('a[href="./balanced-forces.html"]').first().click();
  await expect(page.locator('.slide.is-active')).toContainText('Do Now');
  await expect(page.locator('[data-open-periodic-table]:visible')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => localStorage.getItem('unit_forces_motion_fixture_v1'))).toBeTruthy();
  await page.goto('/fixtures/second-unit/lesson-1-worksheet.html');
  await expect(page.getByRole('heading')).toHaveText('Force diagrams');
});

test('teacher previews, publishes, replaces and removes slide media across browsers', {tag:'@core'}, async ({page,browser,baseURL}) => {
  const records = new Map();
  let fail = false;
  const path = '/elements-and-compounds/what-is-an-element.html#slide-3';
  const picture = 'https://example.org/atom.png';
  async function adapters(p) {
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
