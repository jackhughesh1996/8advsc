import { defineConfig } from '@playwright/test';

const buildURL = 'http://127.0.0.1:4173';
const sourceURL = 'http://127.0.0.1:4174';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './tests',
  use: { launchOptions: executablePath ? { executablePath } : {} },
  projects: [
    { name: 'production build', use: { baseURL: buildURL } },
    { name: 'GitHub Pages source', use: { baseURL: sourceURL }, grep: /@core/ },
  ],
  webServer: process.env.RUN_PILOT_EMULATOR === '1' ? [] : [
    { command: 'npm run preview -- --host 127.0.0.1 --strictPort', url: buildURL },
    { command: 'python3 -m http.server 4174 --bind 127.0.0.1', url: sourceURL },
  ],
});
