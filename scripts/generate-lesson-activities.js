import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { LESSONS } from '../elements-and-compounds/assets/lessons.js';
import { UNITS } from '../assets/course.js';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const unitDir = fileURLToPath(new URL('../elements-and-compounds/', import.meta.url));
const simsDir = path.join(unitDir, 'sims');
const output = path.join(unitDir, 'assets/lesson-activity-ids.js');
const publishedLessons = LESSONS.filter((lesson) => lesson.status === 'published');
const publishedIds = new Set(publishedLessons.map((lesson) => lesson.id));

function publishedActivityIds() {
  return Object.fromEntries(publishedLessons.map((lesson) => {
    if (!lesson.href) {
      throw new Error(`Published lesson "${lesson.id}" must declare an href to its slideshow HTML file.`);
    }
    const source = path.resolve(unitDir, lesson.href);
    if (!fs.existsSync(source)) {
      throw new Error(`Published lesson "${lesson.id}" is missing slideshow HTML file: ${lesson.href}`);
    }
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
          const requiresFile = Boolean(src) || publishedIds.has(lesson.id);
          if (requiresFile && (!simPath || path.dirname(simPath) !== simsDir || !simPath.endsWith('.html') || !fs.existsSync(simPath))) {
            throw new Error(`${path.basename(source)}: simulation ${id} must link to a built HTML file in sims/`);
          }
        }
        ids.add(id);
      }
      node.childNodes?.forEach(visit);
    }

    visit(doc);
    return [lesson.id, [...ids]];
  }));
}

const ALL_LESSON_DECKS = UNITS.flatMap((unit) => {
  const dir = path.resolve(rootDir, unit.dir);
  return (unit.lessons || [])
    .filter((lesson) => lesson.href)
    .map((lesson) => path.resolve(dir, lesson.href))
    .filter((deckPath) => fs.existsSync(deckPath));
});

const NON_LEAF_EDIT_TAGS = new Set(['ul', 'ol', 'table', 'tbody', 'thead', 'tr', 'svg', 'iframe', 'section']);
const NON_LEAF_DESCENDANT_TAGS = new Set(['svg', 'iframe', 'ul', 'ol', 'table', 'p', 'div', 'button', 'input', 'select', 'textarea']);
const NON_EDITABLE_WRAPPER_CLASSES = new Set([
  'reveal-answer-box',
  'definition-callout',
  'slide-panel',
  'l6-pt-trend',
  'l6-mistake-chip',
  'force-bullet-list',
  'criteria-block',
  'criteria-list',
  'exit-ticket-card',
  'photo-frame',
  'binding-curve-panel',
]);
const FLEX_COLUMN_PROSE_CONTAINERS = new Set([
  'reveal-answer-box',
  'definition-callout',
  'force-bullet-list',
  'slide-panel',
  'criteria-list',
  'reveal-diagram-card',
  'l6-zone-card',
  'l6-pt-panel',
  'l6-cond-obs-card',
  'l6-synth-pair',
  'photo-frame',
  'photo-frame-stage',
]);

function hasDescendantTag(node, tagSet) {
  return (node.childNodes || []).some((child) => tagSet.has(child.tagName) || hasDescendantTag(child, tagSet));
}

function validateLessonDomContracts() {
  const errors = [];

  for (const filePath of ALL_LESSON_DECKS) {
    const fileName = path.relative(rootDir, filePath);
    const doc = parse(fs.readFileSync(filePath, 'utf8'));

    function walk(node, insideSvg = false) {
      if (node.tagName) {
        const attrs = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
        const classes = (attrs.class || '').split(/\s+/).filter(Boolean);

        if ('data-edit-id' in attrs && !(insideSvg && node.tagName === 'text')) {
          const id = attrs['data-edit-id'];
          const badClass = classes.find((c) => NON_EDITABLE_WRAPPER_CLASSES.has(c));
          if (NON_LEAF_EDIT_TAGS.has(node.tagName) || badClass || hasDescendantTag(node, NON_LEAF_DESCENDANT_TAGS)) {
            errors.push(
              `${fileName}: data-edit-id="${id}" must sit on a leaf text element, not <${node.tagName}${classes.length ? `.${classes.join('.')}` : ''}>`
            );
          }
        }

        if (classes.some((c) => FLEX_COLUMN_PROSE_CONTAINERS.has(c))) {
          const directText = (node.childNodes || []).some(
            (child) => child.nodeName === '#text' && child.value.trim().length > 0
          );
          if (directText) {
            errors.push(
              `${fileName}: flex-column container <${node.tagName}.${classes.join('.')}> contains direct bare text instead of a <p>, <li>, or <span> wrapper`
            );
          }
        }
      }

      const nextInsideSvg = insideSvg || node.tagName === 'svg';
      (node.childNodes || []).forEach((child) => walk(child, nextInsideSvg));
    }

    walk(doc);
  }

  if (errors.length > 0) {
    throw new Error(`Lesson HTML DOM contract violations:\n- ${errors.join('\n- ')}`);
  }
}

validateLessonDomContracts();

const content = '// Generated by bun run generate:activity-manifest.\n'
  + `export default ${JSON.stringify(publishedActivityIds(), null, 2)};\n`;

if (process.argv.includes('--check')) {
  if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== content) {
    throw new Error('The activity manifest is out of date. Run bun run generate:activity-manifest and commit the result.');
  }
} else {
  fs.writeFileSync(output, content);
}
