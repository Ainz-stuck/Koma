import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { nanoid } from 'nanoid';
import type {
  BoothStyleId,
  CapturedShot,
  EditorState,
  SavedStripRecord,
} from '@/types/booth';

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
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

async function saveStrip(record: SavedStripRecord): Promise<void> {
  const promise = getDb();
  if (!promise) return;
  const db = await promise;
  await db.put(STORE_NAME, record);
}

export async function saveStripSnapshot(input: {
  id?: string | null;
  mode: 'solo' | 'duo' | 'upload';
  boothStyle: BoothStyleId;
  shots: CapturedShot[];
  selectedIndices: number[];
  editor: EditorState;
}): Promise<string> {
  // Dynamic import keeps canvas renderer, presets, and gifenc out of Home & Gallery read paths.
  const { getLayoutSpec, hasAnyLiveFrames, renderStripToCanvas } = await import(
    '@/lib/stripRenderer'
  );
  const spec = getLayoutSpec(input.editor.layout);
  const thumbScale = Math.min(0.4, 420 / Math.max(spec.width, spec.height));
  const canvas = document.createElement('canvas');
  await renderStripToCanvas(canvas, input.editor, input.shots, {
    scale: thumbScale,
    selectedIndices: input.selectedIndices,
  });

  const id = input.id || `strip_${nanoid(10)}`;
  await saveStrip({
    id,
    createdAt: Date.now(),
    mode: input.mode,
    boothStyle: input.boothStyle,
    shots: input.shots,
    selectedIndices: input.selectedIndices,
    editor: input.editor,
    thumbnailDataUrl: canvas.toDataURL('image/jpeg', 0.84),
    hasLiveClips: hasAnyLiveFrames(
      input.editor,
      input.shots,
      input.selectedIndices
    ),
  });
  return id;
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
