import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SavedStripRecord } from '@/types/booth';

const DB_NAME = 'koma-film-roll';
const DB_VERSION = 1;
const STORE_NAME = 'strips';

interface KomaFilmRollDB extends DBSchema {
  strips: {
    key: string;
    value: SavedStripRecord;
    indexes: { 'by-createdAt': number };
  };
}

let dbPromise: Promise<IDBPDatabase<KomaFilmRollDB>> | null = null;

function getDb(): Promise<IDBPDatabase<KomaFilmRollDB>> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<KomaFilmRollDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('by-createdAt', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveStrip(record: SavedStripRecord): Promise<void> {
  const promise = getDb();
  if (!promise) return;
  const db = await promise;
  await db.put(STORE_NAME, record);
}

export async function listStrips(): Promise<SavedStripRecord[]> {
  const promise = getDb();
  if (!promise) return [];
  const db = await promise;
  const records = await db.getAllFromIndex(STORE_NAME, 'by-createdAt');
  return records.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getStrip(id: string): Promise<SavedStripRecord | undefined> {
  const promise = getDb();
  if (!promise) return undefined;
  const db = await promise;
  return db.get(STORE_NAME, id);
}

export async function deleteStrip(id: string): Promise<void> {
  const promise = getDb();
  if (!promise) return;
  const db = await promise;
  await db.delete(STORE_NAME, id);
}
