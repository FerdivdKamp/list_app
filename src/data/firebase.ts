import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, GoogleAuthProvider,
  initializeAuth, browserPopupRedirectResolver, onAuthStateChanged, setPersistence, signInWithPopup, signOut,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, memoryLocalCache,
  persistentLocalCache, persistentMultipleTabManager, terminate,
} from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';

const env = import.meta.env;
export const useEmulators = env.VITE_USE_EMULATORS === 'true' || (env.DEV && !env.VITE_FIREBASE_PROJECT_ID);
const projectId = useEmulators ? 'demo-personal-todo' : env.VITE_FIREBASE_PROJECT_ID;
const app = initializeApp({
  apiKey: useEmulators ? 'demo-api-key' : env.VITE_FIREBASE_API_KEY,
  authDomain: useEmulators ? 'demo-personal-todo.firebaseapp.com' : env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId,
  appId: useEmulators ? 'demo-app' : env.VITE_FIREBASE_APP_ID,
});
const trustKey = `todo-trusted-${projectId}`;

export function trustedDevice() {
  try { return localStorage.getItem(trustKey) === 'true'; } catch { return false; }
}

export function rememberDevice(trusted: boolean) {
  if (trusted) localStorage.setItem(trustKey, 'true');
  else {
    try { localStorage.removeItem(trustKey); } catch { /* Memory-only browsers have no saved setting. */ }
  }
}

const auth = initializeAuth(app, {
  persistence: trustedDevice() ? [browserLocalPersistence, browserSessionPersistence] : browserSessionPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
});
if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

export const authService = {
  observe: (next: Parameters<typeof onAuthStateChanged>[1]) => onAuthStateChanged(auth, next),
  async signIn(trusted: boolean) {
    if (trusted !== trustedDevice()) {
      rememberDevice(trusted);
      try {
        await setPersistence(auth, trusted ? browserLocalPersistence : browserSessionPersistence);
      } catch {
        rememberDevice(false);
        await setPersistence(auth, browserSessionPersistence);
      }
    }
    await signInWithPopup(auth, new GoogleAuthProvider());
  },
  async signOut() { await signOut(auth); },
  async reset() {
    await signOut(auth);
    const database = firestore();
    await terminate(database);
    try {
      await clearIndexedDbPersistence(database);
      rememberDevice(false);
    } catch {
      sessionStorage.setItem('todo-reset-error', 'Close the other tabs running Todo, then choose Clear local data again.');
    } finally {
      location.reload();
    }
  },
};

let db: Firestore | undefined;
export function firestore() {
  if (!db) {
    // The SDK falls back to memory if IndexedDB fails to open.
    db = initializeFirestore(app, {
      localCache: trustedDevice() && globalThis.indexedDB
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        : memoryLocalCache(),
    });
    if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return db;
}
