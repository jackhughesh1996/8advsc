import { LESSONS } from './elements-and-compounds/assets/lessons.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
    alias: Object.fromEntries(['app', 'auth', 'firestore'].map((module) => [
      `https://www.gstatic.com/firebasejs/13.4.0/firebase-${module}.js`,
      `firebase/${module}`,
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
