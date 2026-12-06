import { expect, test } from './resource-test.js';
import { parseScriptRuns } from '../elements-and-compounds/assets/script-runs.js';

test('shared notation parser preserves stacked nuclides and standalone scripts', () => {
  expect(parseScriptRuns('<sup>14</sup><sub>6</sub>C', { stack: true })).toEqual([
    { type: 'stack', sup: '14', sub: '6' }, { type: 'text', text: 'C' },
  ]);
  expect(parseScriptRuns('O<sub>2</sub><sup>−</sup>')).toEqual([
    { type: 'text', text: 'O' }, { type: 'sub', text: '2' }, { type: 'sup', text: '−' },
  ]);
  expect(parseScriptRuns('Na<sup>+</sup>', { superscriptsOnly: true })).toEqual([
    { type: 'text', text: 'Na' }, { type: 'sup', text: '+' },
  ]);
});
