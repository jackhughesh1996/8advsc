import { UNITS } from './assets/course.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseVersion = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url))).dependencies.firebase;
const sdkModules = {
  app: 'app',
  auth: 'auth',
  firestore: 'firestore',
  'firestore-lite': 'firestore/lite',
  storage: 'storage',
};
const installedVersion = JSON.parse(fs.readFileSync(new URL('./node_modules/firebase/package.json', import.meta.url))).version;
if (installedVersion !== firebaseVersion) throw new Error('Firebase must be pinned to its installed version in package.json.');
for (const relPath of ['elements-and-compounds/assets/firebase-store.js', 'elements-and-compounds/assets/published-overrides.js', 'assets/pilot-firebase.js']) {
  const source = fs.readFileSync(new URL(`./${relPath}`, import.meta.url), 'utf8');
  for (const [, version, module] of source.matchAll(/gstatic\.com\/firebasejs\/([^/]+)\/firebase-([\w-]+)\.js/g)) {
    if (version !== firebaseVersion || !Object.hasOwn(sdkModules, module)) {
      throw new Error(`Update Firebase CDN imports in ${relPath} to match ${firebaseVersion} and the Vite aliases.`);
    }
  }
}

export function collectUnitInputs(unit, baseDir = __dirname) {
  const unitDir = path.resolve(baseDir, unit.dir);
  const entries = [];

  if (unit.hubPage) {
    const hubPath = path.resolve(baseDir, unit.hubPage);
    if (fs.existsSync(hubPath)) {
      entries.push([`${unit.id}__hub`, hubPath]);
    }
  }

  for (const lesson of unit.lessons || []) {
    const isPublished = lesson.status === 'published';
    if (isPublished && !lesson.href) {
      throw new Error(`Published lesson "${lesson.id}" in unit "${unit.id}" must declare href.`);
    }
    for (const key of ['href', 'planHref', 'worksheetHref']) {
      if (!lesson[key]) continue;
      const targetPath = path.resolve(unitDir, lesson[key]);
      if (!fs.existsSync(targetPath)) {
        if (!isPublished) continue;
        if (key === 'href') {
          throw new Error(`Published lesson "${lesson.id}" in unit "${unit.id}" is missing deck file: ${lesson[key]}`);
        }
        continue;
      }
      entries.push([`${unit.id}__${lesson.id}-${key}`, targetPath]);
    }
  }

  if (unit.legacyDeckPattern && fs.existsSync(unitDir)) {
    const legacyRegex = new RegExp(unit.legacyDeckPattern);
    for (const name of fs.readdirSync(unitDir)) {
      if (legacyRegex.test(name)) {
        entries.push([`${unit.id}__legacy-${name}`, path.resolve(unitDir, name)]);
      }
    }
  }

  for (const extraRel of unit.extraPages || []) {
    const extraPath = path.resolve(baseDir, extraRel);
    if (fs.existsSync(extraPath)) {
      entries.push([`${unit.id}__extra-${path.basename(extraRel, '.html')}`, extraPath]);
    }
  }

  if (unit.simsDir) {
    const simsDir = path.resolve(baseDir, unit.simsDir);
    if (fs.existsSync(simsDir)) {
      for (const file of fs.readdirSync(simsDir)) {
        if (file.endsWith('.html')) {
          const safeName = file.replace(/\.html$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
          entries.push([`${unit.id}__sim_${safeName}`, path.resolve(simsDir, file)]);
        }
      }
    }
  }

  return entries;
}

const unitInputs = Object.fromEntries(UNITS.flatMap((unit) => collectUnitInputs(unit)));

export default defineConfig({
  base: './',
  resolve: {
    // GitHub Pages uses native browser modules. Vite builds use the locked SDK.
    alias: Object.fromEntries(Object.entries(sdkModules).map(([module, alias]) => [
      `https://www.gstatic.com/firebasejs/${firebaseVersion}/firebase-${module}.js`,
      `firebase/${alias}`,
    ])),
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        course: path.resolve(__dirname, 'course.html'),
        myClasses: path.resolve(__dirname, 'my-classes.html'),
        classLesson: path.resolve(__dirname, 'class-lesson.html'),
        liveGame: path.resolve(__dirname, 'live-game.html'),
        notFound: path.resolve(__dirname, '404.html'),
        ...unitInputs,
      },
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
