import { test, expect } from './resource-test.js';
import {
  createNucleus, prepareDecay, projectNucleus, nucleusSvg, paintNucleon,
} from '../elements-and-compounds/assets/nucleus-toolkit.js';

test('canonical nuclei and decay preserve exact counts and particle identities', () => {
  for (const [z, n] of [[0, 0], [1, 0], [0, 2], [2, 2], [6, 8], [92, 146]]) {
    const model = createNucleus(z, n);
    expect(model.filter(p => p.isProton)).toHaveLength(z);
    expect(model.filter(p => !p.isProton)).toHaveLength(n);
    expect(new Set(model.map(p => p.id)).size).toBe(z + n);
    expect(model.every(p => [p.x, p.y, p.z].every(Number.isFinite))).toBe(true);
    expect(createNucleus(z, n)).toEqual(model);
  }
  expect(() => createNucleus(2, -1)).toThrow(RangeError);
  const uranium = createNucleus(92, 146);
  const { daughter, ids, cluster } = prepareDecay(uranium, 'alpha');
  expect(daughter).toEqual(uranium.filter(p => !ids.has(p.id)));
  expect(daughter.filter(p => p.isProton)).toHaveLength(90);
  expect(daughter.filter(p => !p.isProton)).toHaveLength(144);
  expect(cluster.filter(p => p.isProton)).toHaveLength(2);
  expect(cluster.filter(p => !p.isProton)).toHaveLength(2);
  expect(new Set(cluster.map(p => p.id))).toEqual(ids);
  const departing = uranium.filter(p => ids.has(p.id));
  expect(Math.max(...departing.flatMap(a => departing.map(b => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))))).toBeLessThan(3);
  for (const [n, mode] of [[8, 'betaMinus'], [5, 'betaPlus']]) {
    const parent = createNucleus(6, n);
    const result = prepareDecay(parent, mode);
    const changed = result.daughter.filter((p, i) => p !== parent[i]);
    expect(changed).toHaveLength(1);
    const before = parent.find(p => p.id === changed[0].id);
    expect(changed[0]).toEqual({ ...before, isProton: !before.isProton });
  }
  const nickel = createNucleus(28, 32);
  expect(prepareDecay(nickel, 'gamma').daughter).toEqual(nickel);
});

test('SVG and Canvas use the same depth-sorted projection', () => {
  const model = createNucleus(6, 8);
  const view = { x: 110, y: 102, scale: 14 };
  const projected = projectNucleus(model, view);
  const arcs = [];
  const ctx = {
    arc(x, y, r) { arcs.push([x, y, r]); },
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() {}, fill() {}, stroke() {},
    moveTo() {}, lineTo() {},
  };
  projected.forEach(p => paintNucleon(ctx, p));
  const svg = nucleusSvg(model, view);
  const circles = [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)];
  expect(circles.map(c => c.slice(1).map(Number))).toEqual(arcs);
  expect(arcs).toHaveLength(14);
});

test('the stability simulation corrects named pathways and preserves preset reset', { tag: '@core' }, async ({ page }) => {
  await page.route('https://**', route => route.abort());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/elements-and-compounds/sims/l4-sim-stability.html');
  await page.getByRole('button', { name: /Carbon-11/ }).click();
  await expect(page.locator('#decayBtn')).toHaveText(/Beta-Plus/);
  await page.locator('#decayBtn').click();
  await expect(page.locator('#nucleusCanvas')).toHaveAccessibleName(/Boron-11/);

  for (const [selector, value] of [['#protonSlider', '4'], ['#neutronSlider', '3']]) {
    await page.locator(selector).fill(value);
  }
  await expect(page.locator('#decayBtn')).toBeDisabled();
  await expect(page.locator('#decayBtn')).toHaveText(/Electron capture/);

  await page.getByRole('button', { name: /U-238/ }).click();
  await expect(page.locator('#nucleusCanvas')).toHaveAccessibleName(/92 protons and 146 neutrons/);
  await page.locator('#decayBtn').click();
  await expect(page.locator('#nucleusCanvas')).toHaveAccessibleName(/Thorium-234.*90 protons and 144 neutrons/);
  await page.getByRole('button', { name: /U-238/ }).click();
  await expect(page.locator('#nucleusCanvas')).toHaveAccessibleName(/Uranium-238/);
  expect(errors).toEqual([]);
});
