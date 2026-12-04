import { LESSONS } from './elements-and-compounds/assets/lessons.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseVersion = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url))).dependencies.firebase;
const sdkModules = { app: 'app', auth: 'auth', firestore: 'firestore', 'firestore-lite': 'firestore/lite' };
const installedVersion = JSON.parse(fs.readFileSync(new URL('./node_modules/firebase/package.json', import.meta.url))).version;
if (installedVersion !== firebaseVersion) throw new Error('Firebase must be pinned to its installed version in package.json.');
for (const name of ['firebase-store.js', 'published-overrides.js']) {
  const source = fs.readFileSync(new URL(`./elements-and-compounds/assets/${name}`, import.meta.url), 'utf8');
  for (const [, version, module] of source.matchAll(/gstatic\.com\/firebasejs\/([^/]+)\/firebase-([\w-]+)\.js/g)) {
    if (version !== firebaseVersion || !Object.hasOwn(sdkModules, module)) {
      throw new Error(`Update Firebase CDN imports in ${name} to match ${firebaseVersion} and the Vite aliases.`);
    }
  }
}

const simsDir = path.resolve(__dirname, 'elements-and-compounds/sims');
const simInputs = fs.existsSync(simsDir)
  ? Object.fromEntries(
      fs
        .readdirSync(simsDir)
        .filter((file) => file.endsWith('.html'))
        .map((file) => [
          `sim_${file.replace(/\.html$/, '').replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          path.resolve(simsDir, file),
        ])
    )
  : {};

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
        unitHub: path.resolve(__dirname, 'elements-and-compounds/index.html'),
        ...Object.fromEntries(LESSONS.flatMap((lesson) =>
          ['href', 'planHref', 'worksheetHref'].filter((key) => lesson[key]).map((key) =>
            [lesson.id + '-' + key, path.resolve(simsDir, '..', lesson[key])]
          )
        )),
        ...Object.fromEntries(fs.readdirSync(path.dirname(simsDir))
          .filter((name) => /^lesson-\d+b?\.html$/.test(name))
          .map((name) => ['legacy-' + name, path.resolve(simsDir, '..', name)])),
        lessonTemplate: path.resolve(__dirname, 'elements-and-compounds/lesson-template.html'),
        lessonTemplatePlan: path.resolve(__dirname, 'elements-and-compounds/lesson-template-plan.html'),
        ...simInputs,
      },
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
