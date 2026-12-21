// Runs the sync scenarios against the real Firebase Auth + Firestore emulators with firestore.rules.
// Start them first:  npx firebase emulators:start --only auth,firestore --project demo-tc
import { describe } from 'vitest';
import { lostDocScenario, scenarios } from '../sync/scenarios';

describe('sync (Firebase emulators)', () => {
  const run = Date.now().toString(36);
  let n = 0;
  const env = {
    cfg: {
      apiKey: 'fake-api-key', projectId: 'demo-tc',
      authUrl: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1',
      tokenUrl: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1',
      firestoreUrl: 'http://127.0.0.1:8080/v1',
    },
    fetch: (u: string, i?: RequestInit) => fetch(u, i),
    email: () => `u${run}${++n}@test.dev`,
  };
  scenarios(env);
  // the emulator's admin endpoint (owner token) deletes a document behind the app's back
  lostDocScenario(env, async (uid, id) => {
    await fetch(`http://127.0.0.1:8080/v1/projects/demo-tc/databases/(default)/documents/users/${uid}/r/${id}`, { method: 'DELETE', headers: { authorization: 'Bearer owner' } });
  });
});
