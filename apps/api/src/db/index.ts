import { env } from '../config/env.js';
import { getFirebaseFirestore } from '../config/firebase.js';
import { FirestoreStore } from './firestoreStore.js';
import { LocalFileStore } from './localStore.js';
import type { DataStore } from './repository.js';

let activeStore: DataStore | null = null;

export function getStore(): DataStore {
  if (activeStore) return activeStore;

  if (env.dataStoreMode !== 'local') {
    const fsDb = getFirebaseFirestore();
    if (fsDb) {
      activeStore = new FirestoreStore(fsDb);
      return activeStore;
    }
    if (env.dataStoreMode === 'firestore') {
      throw new Error(
        'DATA_STORE_MODE=firestore requires valid Firebase Admin credentials in environment variables.',
      );
    }
  }

  activeStore = new LocalFileStore(env.localDataDir, { inMemory: env.isTest });
  return activeStore;
}

export function setStore(store: DataStore | null): void {
  activeStore = store;
}

export type { DataStore };
