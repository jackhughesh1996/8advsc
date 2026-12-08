import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { advanceSession } from './session.js';
import { firestore } from './firestore.js';

const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
const actions = ['start', 'advance', 'draft', 'presence'];

function reject(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

export function createAdaptiveWorker({
  identityOrigin = 'https://identitytoolkit.googleapis.com',
  firestoreOrigin = 'https://firestore.googleapis.com',
  projectId = firebaseConfig.projectId,
  databaseId = firebaseConfig.firestoreDatabaseId,
  apiKey = firebaseConfig.apiKey,
} = {}) {
  let operatorSession;

  async function auth(action, data) {
    const response = await fetch(`${identityOrigin}/v1/accounts:${action}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) return null;
    return response.json();
  }

  async function operatorToken(env) {
    if (!operatorSession || operatorSession.expiresAt <= Date.now()) {
      const session = await auth('signInWithPassword', {
        email: env.ADAPTIVE_FIREBASE_EMAIL,
        password: env.ADAPTIVE_FIREBASE_PASSWORD,
        returnSecureToken: true,
      });
      if (!session?.idToken) throw reject(503, 'unavailable', 'Adaptive test service is unavailable.');
      operatorSession = {
        token: session.idToken,
        expiresAt: Date.now() + (Number(session.expiresIn) - 60) * 1000,
      };
    }
    return operatorSession.token;
  }

  return {
    async fetch(request, env) {
      const origin = request.headers.get('Origin');
      const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
      if (origin === env.SITE_ORIGIN) headers['Access-Control-Allow-Origin'] = origin;
      const json = (body, status = 200) => Response.json(body, { status, headers });
      if (origin !== env.SITE_ORIGIN || new URL(request.url).pathname !== '/adaptive-turn') {
        return json({ code: 'not-found', message: 'Unknown endpoint.' }, 404);
      }
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            ...headers,
            'Access-Control-Allow-Methods': 'POST',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          },
        });
      }
      if (request.method !== 'POST') return json({ code: 'invalid-argument', message: 'Use POST.' }, 405);

      try {
        const idToken = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (!idToken) throw reject(401, 'unauthenticated', 'Sign in to open the test.');
        const raw = await request.text();
        if (raw.length > 16000) throw reject(400, 'invalid-argument', 'Response is too long.');
        let command;
        try {
          command = JSON.parse(raw);
        } catch {
          throw reject(400, 'invalid-argument', 'Invalid test request.');
        }
        const { classId, testId, action } = command || {};
        if (!validId(classId) || !validId(testId) || !actions.includes(action)) {
          throw reject(400, 'invalid-argument', 'Invalid test action.');
        }
        const account = (await auth('lookup', { idToken }))?.users?.[0];
        const uid = account?.localId;
        if (!validId(uid) || !account.emailVerified || account.disabled) {
          throw reject(403, 'permission-denied', 'Verified sign-in required.');
        }

        const base = `classes/${classId}/formativeTests/${testId}`;
        const path = `${base}/attempts/${uid}`;
        const db = firestore({
          origin: firestoreOrigin,
          projectId,
          databaseId,
          token: await operatorToken(env),
        });
        await db.transaction(async (read) => {
          const [member, test, attempt] = await read([`classMemberships/${classId}__${uid}`, base, path]);
          const remainingMs =
            (test?.startedAt?.getTime() || 0) + (test?.durationMinutes || 0) * 60000 - Date.now();
          if (
            member?.status !== 'active' ||
            member.studentUid !== uid ||
            test?.mode !== 'adaptive' ||
            test.status !== 'live' ||
            remainingMs <= 0 ||
            attempt?.status === 'submitted'
          ) {
            throw reject(403, 'permission-denied', 'Session closed or unavailable.');
          }

          const fields = {
            visibilityStatus: ['active', 'hidden', 'unknown'].includes(command.visibilityStatus)
              ? command.visibilityStatus
              : 'unknown',
          };
          for (const [key, max] of [
            ['tabHiddenCount', 10000],
            ['tabHiddenMs', 86400000],
          ]) {
            fields[key] = Math.max(
              attempt?.[key] || 0,
              Math.min(max, Math.max(0, Math.floor(Number(command[key]) || 0))),
            );
          }
          const timestampFields = ['updatedAt', 'lastSeenAt'];
          if (action === 'presence' && attempt?.adaptive)
            return { path, fields, timestampFields, partial: true };

          const [bank] = await read([`${base}/content/adaptiveBank`]);
          if (!bank) throw reject(409, 'failed-precondition', 'Teacher must save a question bank.');
          let adaptive;
          try {
            adaptive = advanceSession({ test, bank, uid, attempt, command, remainingMs });
          } catch (error) {
            throw reject(409, 'failed-precondition', error.message);
          }

          Object.assign(fields, {
            studentUid: uid,
            classId,
            testId,
            displayName: member.displayName || 'Student',
            status: 'in-progress',
            answers: {},
            adaptive,
            submittedAt: null,
          });
          if (!attempt) fields.waitingJoinedAt = null;
          if (!attempt?.startedAt) timestampFields.push('startedAt');
          if (action === 'draft' || action === 'advance') timestampFields.push('lastSavedAt');
          else if (!attempt) fields.lastSavedAt = null;
          return { path, fields, timestampFields, partial: Boolean(attempt) };
        });
        return json({ ok: true });
      } catch (error) {
        if (error.status) return json({ code: error.code, message: error.message }, error.status);
        if (error.code === 'PERMISSION_DENIED') {
          return json(
            {
              code: 'permission-denied',
              message: 'Session closed or adaptive service access is unavailable.',
            },
            403,
          );
        }
        return json(
          { code: 'unavailable', message: 'Adaptive test service is unavailable. Try again shortly.' },
          503,
        );
      }
    },
  };
}

export default createAdaptiveWorker();
