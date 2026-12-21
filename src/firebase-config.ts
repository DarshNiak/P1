// Firebase web config for cloud sync (PRD §8.4). Public by design: it ships inside the website, and the
// Firestore rules (firestore.rules) plus end-to-end encryption are what protect the data.
// Fill this in from Firebase console → Project settings → Your apps → Web app → "SDK setup and configuration".
// While it is null, the app works fully offline and Settings explains how to turn cloud sync on.
import type { CloudConfig } from './core/sync/firestore';

// Project teamp1-b6949 (Spark plan) · Auth: Email/Password · Firestore: (default), production mode.
const PROJECT: CloudConfig | null = { apiKey: 'AIzaSyBjl6MkGHF9kJPehxGPChqlJH_eY5thmbk', projectId: 'teamp1-b6949' };

/** Local Firebase emulators, used only by builds made with VITE_EMULATOR=1 (browser tests). */
const EMULATOR: CloudConfig = {
  apiKey: 'AIzaSyBjl6MkGHF9kJPehxGPChqlJH_eY5thmbk', projectId: 'teamp1-b6949',
  authUrl: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1',
  tokenUrl: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1',
  firestoreUrl: 'http://127.0.0.1:8080/v1',
};

export const FIREBASE_CONFIG: CloudConfig | null = import.meta.env.VITE_EMULATOR ? EMULATOR : PROJECT;
