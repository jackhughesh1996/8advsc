import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cssDir = path.join(rootDir, 'assets', 'css');

if (!fs.existsSync(cssDir)) {
  console.error('Missing shared stylesheet directory: assets/css');
  process.exit(1);
}

const cssFiles = fs
  .readdirSync(cssDir)
  .filter((name) => name.endsWith('.css'))
  .sort();

const classToSheets = new Map();
for (const file of cssFiles) {
  const source = fs.readFileSync(path.join(cssDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectorsOnly = source.replace(/\{[^{}]*\}/g, ' ');
  for (const match of selectorsOnly.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
    const cls = match[1];
    if (!classToSheets.has(cls)) classToSheets.set(cls, new Set());
    classToSheets.get(cls).add(file);
  }
}

const htmlPages = ['index.html', 'course.html', 'my-classes.html', 'class-lesson.html', 'live-game.html'].filter((rel) =>
  fs.existsSync(path.join(rootDir, rel))
);
const unitDir = path.join(rootDir, 'elements-and-compounds');
if (fs.existsSync(unitDir)) {
  for (const name of fs.readdirSync(unitDir).sort()) {
    if (name.endsWith('.html')) {
      htmlPages.push(`elements-and-compounds/${name}`);
    }
  }
}

const failures = [];

for (const relPage of htmlPages) {
  const html = fs.readFileSync(path.join(rootDir, relPage), 'utf8');
  if (html.includes('http-equiv="refresh"')) continue;

  const loadedSheets = new Set();
  for (const match of html.matchAll(/href="([^"]*assets\/css\/([a-z-]+\.css))"/g)) {
    const relTarget = match[1];
    const sheetName = match[2];
    const resolved = path.resolve(path.dirname(path.join(rootDir, relPage)), relTarget);
    if (!fs.existsSync(resolved)) {
      failures.push(`${relPage}: broken stylesheet link "${relTarget}"`);
    } else {
      loadedSheets.add(sheetName);
    }
  }

  if (loadedSheets.size > 0) {
    const pageMissingClasses = new Set();
    for (const match of html.matchAll(/class="([^"]+)"/g)) {
      for (const cls of match[1].split(/\s+/).filter(Boolean)) {
        const definingSheets = classToSheets.get(cls);
        if (!definingSheets) continue;
        const isLoaded = [...definingSheets].some((sheet) => loadedSheets.has(sheet));
        if (!isLoaded) {
          pageMissingClasses.add(`${cls} (in ${[...definingSheets].sort().join(', ')})`);
        }
      }
    }
    for (const entry of [...pageMissingClasses].sort()) {
      failures.push(`${relPage}: uses class .${entry} without loading a defining stylesheet`);
    }
  }

  const usesCourseGate =
    html.includes('checking-class-access') &&
    html.includes('assets/course-access.js') &&
    !html.includes('data-require-signed-in="true"');
  if (usesCourseGate && !html.includes("classList.remove('checking-class-access')")) {
    failures.push(`${relPage}: public page uses course-access.js without the inline <head> unlock gate`);
  }
}

if (failures.length > 0) {
  console.error('CSS layer / access-gate verification failed:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
