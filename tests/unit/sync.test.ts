import { describe } from 'vitest';
import { FakeFirebase } from '../sync/fakeFirebase';
import { lostDocScenario, scenarios } from '../sync/scenarios';

describe('sync (fake Firebase)', () => {
  const fake = new FakeFirebase();
  let n = 0;
  const env = { cfg: { apiKey: 'test', projectId: 'demo-tc', authUrl: 'https://auth.test/v1', tokenUrl: 'https://token.test/v1', firestoreUrl: 'https://fs.test/v1' }, fetch: fake.fetch, email: () => `user${++n}@test.dev` };
  scenarios(env);
  lostDocScenario(env, async (uid, id) => { fake.docs.delete(`users/${uid}/r/${id}`); });
});
