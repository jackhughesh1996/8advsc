import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const root = new URL('../elements-and-compounds/', import.meta.url);
const check = process.argv.includes('--check');
const begin = '  <!-- BEGIN GENERATED NUCLEUS TOOLKIT -->';
const end = '  <!-- END GENERATED NUCLEUS TOOLKIT -->';
const block = new RegExp(`${begin}[\\s\\S]*?${end}`);
const { outputFiles: [bundle] } = buildSync({
  entryPoints: [fileURLToPath(new URL('assets/nucleus-toolkit.js', root))],
  bundle: true,
  format: 'iife',
  globalName: 'NucleusToolkit',
  minify: true,
  legalComments: 'none',
  write: false,
});

for (const name of ['l4-sim-stability.html', 'l4-sim-decay-explorer.html', 'l5-sim-fusion-barrier.html', 'l5-sim-fission-chain.html']) {
  const file = new URL(`sims/${name}`, root);
  const old = readFileSync(file, 'utf8');
  if (!block.test(old)) throw new Error(`Missing toolkit markers in ${name}`);
  const updated = old.replace(block, () => `${begin}\n  <script>\n${bundle.text}  </script>\n${end}`);
  if (old === updated) continue;
  if (check) {
    process.exitCode = 1;
    console.error(`${name} needs npm run generate:nucleus-toolkit`);
  } else {
    writeFileSync(file, updated);
  }
}
