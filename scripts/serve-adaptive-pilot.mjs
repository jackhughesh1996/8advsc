import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createAdaptiveWorker } from '../worker/index.js';

const worker = createAdaptiveWorker({
  identityOrigin: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com',
  firestoreOrigin: 'http://127.0.0.1:8080',
  projectId: 'demo-elements-compounds',
  databaseId: '(default)',
  apiKey: 'local',
});
const env = {
  SITE_ORIGIN: 'http://127.0.0.1:4175',
  ADAPTIVE_FIREBASE_EMAIL: 'adaptive-worker@pilot.test',
  ADAPTIVE_FIREBASE_PASSWORD: 'Pilot-only-2026',
};

createServer(async (req, res) => {
  const request = new Request(`http://127.0.0.1:4176${req.url}`, {
    method: req.method,
    headers: req.headers,
    ...(req.method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
  });
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(4176, '127.0.0.1');
