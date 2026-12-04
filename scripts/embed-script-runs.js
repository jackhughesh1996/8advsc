import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const unit = new URL('../elements-and-compounds/', import.meta.url);
const begin = '  <!-- BEGIN GENERATED SCRIPT RUNS -->';
const end = '  <!-- END GENERATED SCRIPT RUNS -->';
const block = new RegExp(`${begin}[\\s\\S]*?${end}`);
const { outputFiles: [bundle] } = buildSync({
  entryPoints: [fileURLToPath(new URL('assets/script-runs.js', unit))],
  bundle: true,
  format: 'iife',
  globalName: 'ScriptRuns',
  minify: true,
  write: false,
});
const simulations = ['l4-sim-stability', 'l4-sim-decay-explorer', 'l6-sim-ionic-transfer', 'l6-sim-metallic-sea'];
for (const name of simulations) {
  const file = new URL(`sims/${name}.html`, unit);
  const old = readFileSync(file, 'utf8');
  if (!block.test(old)) throw new Error(`Missing script-run markers in ${name}`);
  const updated = old.replace(block, () => `${begin}\n  <script>\n${bundle.text}  </script>\n${end}`);
  if (old === updated) continue;
  if (process.argv.includes('--check')) {
    process.exitCode = 1;
    console.error(`${name} needs bun run generate:script-runs`);
  } else {
    writeFileSync(file, updated);
  }
}
