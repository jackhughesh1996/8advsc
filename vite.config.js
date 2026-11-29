import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { defineConfig } from 'vite';
import { PUBLISHED_LESSONS } from './elements-and-compounds/assets/lessons.js';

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

const deckPaths = new Map(PUBLISHED_LESSONS.map((lesson) => [
  lesson.id, path.resolve(__dirname, 'elements-and-compounds', lesson.href),
]));

function publishedActivityIds() {
  return Object.fromEntries(Array.from(deckPaths, ([lessonId, source]) => {
    const doc = parse(fs.readFileSync(source, 'utf8'));
    const ids = new Set();

    function visit(node) {
      const attrs = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
      if (attrs['data-activity']) {
        const id = attrs['data-activity-id'];
        if (!id || ids.has(id)) {
          throw new Error(`${path.basename(source)}: missing or duplicate activity ID (${id || 'empty'})`);
        }
        if (attrs['data-activity'] === 'sim-slot') {
          const src = attrs['data-sim-src'];
          const simPath = src && path.resolve(path.dirname(source), src);
          if (!simPath || !Object.values(simInputs).includes(simPath)) {
            throw new Error(`${path.basename(source)}: simulation ${id} must link to a built HTML file in sims/`);
          }
        }
        ids.add(id);
      }
      node.childNodes?.forEach(visit);
    }

    visit(doc);
    return [lessonId, [...ids]];
  }));
}

const activityManifestId = '\0virtual:lesson-activity-ids';
const activityManifest = {
  name: 'lesson-activity-manifest',
  resolveId(id) {
    if (id === 'virtual:lesson-activity-ids') return activityManifestId;
  },
  load(id) {
    if (id !== activityManifestId) return;
    for (const source of deckPaths.values()) this.addWatchFile(source);
    return `export default ${JSON.stringify(publishedActivityIds())};`;
  },
  handleHotUpdate({ file, server, modules }) {
    if (![...deckPaths.values()].includes(file)) return;
    const manifest = server.moduleGraph.getModuleById(activityManifestId);
    if (manifest) return [...modules, manifest];
  },
};

export default defineConfig({
  base: './',
  plugins: [activityManifest],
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
        lesson5: path.resolve(__dirname, 'elements-and-compounds/lesson-5.html'),
        lesson6: path.resolve(__dirname, 'elements-and-compounds/lesson-6.html'),
        lesson7: path.resolve(__dirname, 'elements-and-compounds/lesson-7.html'),
        lesson8: path.resolve(__dirname, 'elements-and-compounds/lesson-8.html'),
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
