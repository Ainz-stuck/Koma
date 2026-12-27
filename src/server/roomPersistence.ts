import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getSharesDir } from '@/lib/shareStore';
import type { RoomManager } from '@/server/roomManager';

const SNAPSHOT_FILENAME = 'rooms-snapshot.json';

export function getRoomsSnapshotPath(customPath?: string): string {
  if (customPath) return path.resolve(customPath);
  return path.join(getSharesDir(), SNAPSHOT_FILENAME);
}

/**
 * Loads non-expired room metadata snapshots from disk on server startup.
 * Missing or corrupt files are ignored safely so startup is never blocked.
 */
export async function loadRoomSnapshots(
  rooms: RoomManager,
  filePath?: string
): Promise<number> {
  const target = getRoomsSnapshotPath(filePath);
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ target, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return rooms.hydrateRecoverableRooms(parsed);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return 0;
    }
    return 0;
  }
}

export interface RoomSnapshotSaver {
  schedule: () => void;
  flush: () => Promise<void>;
  cancel: () => void;
}

/**
 * Debounced atomic disk persistence for active Duo room metadata.
 */
export function createRoomSnapshotSaver(
  rooms: RoomManager,
  options: { filePath?: string; debounceMs?: number } = {}
): RoomSnapshotSaver {
  const target = getRoomsSnapshotPath(options.filePath);
  const debounceMs = options.debounceMs ?? 1500;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writeChain: Promise<void> = Promise.resolve();

  const writeNow = async () => {
    const dir = path.dirname(target);
    const tmp = `${target}.tmp`;
    const payload = JSON.stringify(rooms.exportRecoverableRooms());
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ tmp, payload, 'utf8');
    await fs.rename(/*turbopackIgnore: true*/ tmp, target);
  };

  const flush = (): Promise<void> => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const next = writeChain.then(writeNow, writeNow);
    writeChain = next.catch(() => {});
    return next;
  };

  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      void flush().catch(() => {});
    }, debounceMs);
    timer.unref();
  };

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return { schedule, flush, cancel };
}
