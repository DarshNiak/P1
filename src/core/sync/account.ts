// Connecting a device to the cloud account: sign in (or create the account), then get the data key.
import { CloudError, type FirestoreClient, type Session } from './firestore';
import { authPassword, newCryptoMeta, normEmail, unlockKey, type CryptoMeta } from './keys';
import { createCryptoMeta, readCryptoMeta } from './engine';

export interface Connected { session: Session; key: CryptoKey; meta: CryptoMeta; createdAccount: boolean }

export async function connectAccount(
  client: FirestoreClient, emailIn: string, passphrase: string, mode: 'create' | 'signin', iterations: number,
): Promise<Connected> {
  const email = normEmail(emailIn);
  const password = await authPassword(email, passphrase, iterations);
  const session = mode === 'create' ? await client.signUp(email, password) : await client.signIn(email, password);
  let meta = await readCryptoMeta(client, session.uid);
  if (!meta) {
    const made = await newCryptoMeta(passphrase, iterations);
    if (await createCryptoMeta(client, session.uid, made.meta)) return { session, key: made.key, meta: made.meta, createdAccount: mode === 'create' };
    meta = await readCryptoMeta(client, session.uid); // another device was faster
    if (!meta) throw new CloudError('server', 'Could not read the cloud set-up. Try again.');
  }
  const key = await unlockKey(passphrase, meta);
  if (!key) throw new CloudError('wrong-login', 'This passphrase does not open the data in this cloud account.');
  return { session, key, meta, createdAccount: false };
}

/** Unlock the data key again on a signed-in device (after "forget key on this device"). */
export async function unlockWithPassphrase(client: FirestoreClient, uid: string, passphrase: string): Promise<{ key: CryptoKey; meta: CryptoMeta } | null> {
  const meta = await readCryptoMeta(client, uid);
  if (!meta) throw new CloudError('server', 'The cloud account is not set up yet.');
  const key = await unlockKey(passphrase, meta);
  return key ? { key, meta } : null;
}
