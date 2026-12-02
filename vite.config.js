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
        lesson1: path.resolve(__dirname, 'elements-and-compounds/lesson-1.html'),
        lesson1Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-1-plan.html'),
        lesson2: path.resolve(__dirname, 'elements-and-compounds/lesson-2.html'),
        lesson2Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-2-plan.html'),
        lesson2Worksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-2-worksheet.html'),
        lesson3: path.resolve(__dirname, 'elements-and-compounds/lesson-3.html'),
        lesson3Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-3-plan.html'),
        lesson3Worksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-3-worksheet.html'),
        lesson4: path.resolve(__dirname, 'elements-and-compounds/lesson-4.html'),
        lesson4Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-4-plan.html'),
        lesson4Worksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-4-worksheet.html'),
        lesson5: path.resolve(__dirname, 'elements-and-compounds/lesson-5.html'),
        lesson5Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-5-plan.html'),
        lesson5Worksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-5-worksheet.html'),
        lesson5b: path.resolve(__dirname, 'elements-and-compounds/lesson-5b.html'),
        lesson5bPlan: path.resolve(__dirname, 'elements-and-compounds/lesson-5b-plan.html'),
        lesson5bWorksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-5b-worksheet.html'),
        lesson6: path.resolve(__dirname, 'elements-and-compounds/lesson-6.html'),
        lesson7: path.resolve(__dirname, 'elements-and-compounds/lesson-7.html'),
        lesson7Plan: path.resolve(__dirname, 'elements-and-compounds/lesson-7-plan.html'),
        lesson7Worksheet: path.resolve(__dirname, 'elements-and-compounds/lesson-7-worksheet.html'),
        lesson8: path.resolve(__dirname, 'elements-and-compounds/lesson-8.html'),
        lesson9: path.resolve(__dirname, 'elements-and-compounds/lesson-9.html'),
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
