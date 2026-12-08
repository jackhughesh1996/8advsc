import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

function checkJavaAvailable() {
  const res = spawnSync('java', ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
    } catch {
      // retry until preview listens
    }
    await delay(300);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function main() {
  if (!checkJavaAvailable()) {
    console.error(
      'Java runtime not found. Install Java 21+ to start local Firebase Auth and Firestore emulators (firebase emulators:exec).'
    );
    process.exit(1);
  }

  if (!existsSync('dist')) {
    const buildRes = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
    if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);
  }

  const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4175', '--strictPort'], {
    stdio: 'inherit',
  });

  const worker = spawn(process.execPath, ['scripts/serve-adaptive-pilot.mjs'], { stdio: 'inherit' });
  try {
    await waitForServer('http://127.0.0.1:4175/');
    const emulatorCmd =
      'node scripts/check-firestore-rules.mjs && node scripts/seed-pilot.mjs && node scripts/check-adaptive-emulator.mjs && RUN_PILOT_EMULATOR=1 npx playwright test tests/pilot-emulator.spec.js --project="production build"';

    const emu = spawnSync(
      'npx',
      [
        'firebase',
        'emulators:exec',
        '--config',
        'firebase.pilot.json',
        '--project',
        'demo-elements-compounds',
        '--only',
        'auth,firestore',
        emulatorCmd,
      ],
      { stdio: 'inherit' }
    );
    process.exitCode = emu.status ?? 1;
  } finally {
    preview.kill('SIGTERM');
    worker.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
