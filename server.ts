import { createServer } from 'node:http';
import next from 'next';
import { Server as SocketIOServer } from 'socket.io';
import { RoomManager } from './src/server/roomManager';
import { attachSocketHandlers } from './src/server/socketHandlers';
import { cleanupExpiredShares } from './src/lib/shareStore';

const ROOM_SWEEP_INTERVAL_MS = 60 * 1000;
const SHARE_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function main(): Promise<void> {
  const dev = process.env.NODE_ENV !== 'production';
  const hostname = process.env.HOSTNAME || '0.0.0.0';
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const upgradeHandler = app.getUpgradeHandler();

  const httpServer = createServer((req, res) => {
    void handle(req, res);
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/socket.io')) return;
    void upgradeHandler(req, socket, head);
  });

  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: 15e6,
    ...(allowedOrigin
      ? { cors: { origin: allowedOrigin, credentials: true } }
      : {}),
  });

  const roomManager = new RoomManager();
  attachSocketHandlers(io, roomManager);

  const roomSweepTimer = setInterval(() => {
    roomManager.cleanupStaleRooms();
    roomManager.cleanupDisconnectedRooms();
  }, ROOM_SWEEP_INTERVAL_MS);
  roomSweepTimer.unref();

  const shareSweepTimer = setInterval(() => {
    void cleanupExpiredShares().catch((err) => {
      console.error('[koma] Share cleanup failed:', err);
    });
  }, SHARE_SWEEP_INTERVAL_MS);
  shareSweepTimer.unref();

  // Initial opportunistic cleanup on startup.
  void cleanupExpiredShares().catch(() => {});

  httpServer.listen(port, hostname, () => {
    console.log(`[koma] Ready on http://localhost:${port} (${dev ? 'dev' : 'prod'})`);
  });
}

main().catch((err) => {
  console.error('[koma] Server startup failed:', err);
  process.exit(1);
});
