import { createServer } from 'node:http';
import next from 'next';
import { Server as SocketIOServer } from 'socket.io';
import { RoomManager } from './src/server/roomManager';
import {
  createRoomSnapshotSaver,
  loadRoomSnapshots,
} from './src/server/roomPersistence';
import {
  attachSocketHandlers,
  getSocketClientIp,
  isNewSocketSessionRequest,
  isOriginAllowed,
  normalizeAllowedOrigins,
} from './src/server/socketHandlers';
import { cleanupExpiredShares } from './src/lib/shareStore';

const ROOM_SWEEP_INTERVAL_MS = 60 * 1000;
const SHARE_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const MAX_SOCKETS_PER_IP = 20;

async function main(): Promise<void> {
  const dev = process.env.NODE_ENV !== 'production';
  // Ignore Docker/Railway's OS HOSTNAME env var so the server always listens on 0.0.0.0:$PORT.
  const hostname = process.env.KOMA_HOST || '0.0.0.0';
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const upgradeHandler = app.getUpgradeHandler();

  const roomManager = new RoomManager();
  const snapshotSaver = createRoomSnapshotSaver(roomManager);
  await loadRoomSnapshots(roomManager).catch(() => 0);
  let shuttingDown = false;

  const httpServer = createServer((req, res) => {
    const pathname = req.url?.split('?')[0];
    if (
      pathname === '/api/health' &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      const body = JSON.stringify(
        shuttingDown
          ? { ok: false, shuttingDown: true }
          : {
              ok: true,
              uptimeSec: Math.floor(process.uptime()),
              rooms: roomManager.getRoomCount(),
            }
      );
      res.statusCode = shuttingDown ? 503 : 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    // Always overwrite internal client IP header from TCP socket so callers cannot spoof it.
    req.headers['x-koma-client-ip'] = req.socket.remoteAddress || '';
    void handle(req, res);
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/socket.io')) return;
    void upgradeHandler(req, socket, head);
  });

  const allowedOrigins = normalizeAllowedOrigins(process.env.ALLOWED_ORIGIN);
  const socketsByIp = new Map<string, number>();

  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: 15e6,
    ...(allowedOrigins.length > 0
      ? {
          cors: {
            origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
            credentials: true,
          },
        }
      : {}),
    allowRequest: (req, callback) => {
      if (
        !isOriginAllowed(
          req.headers.origin,
          req.headers.host,
          allowedOrigins
        )
      ) {
        callback('Origin not allowed', false);
        return;
      }
      if (isNewSocketSessionRequest(req.url)) {
        const ip = getSocketClientIp(req.headers, req.socket.remoteAddress);
        if ((socketsByIp.get(ip) ?? 0) >= MAX_SOCKETS_PER_IP) {
          callback('Too many connections from this IP', false);
          return;
        }
      }
      callback(null, true);
    },
  });

  io.on('connection', (socket) => {
    const ip = getSocketClientIp(
      socket.handshake.headers,
      socket.handshake.address
    );
    socketsByIp.set(ip, (socketsByIp.get(ip) ?? 0) + 1);
    socket.once('disconnect', () => {
      const next = (socketsByIp.get(ip) ?? 1) - 1;
      if (next <= 0) socketsByIp.delete(ip);
      else socketsByIp.set(ip, next);
    });
  });

  const socketHandlers = attachSocketHandlers(io, roomManager, {
    onRoomsMutated: () => snapshotSaver.schedule(),
  });

  const roomSweepTimer = setInterval(() => {
    const stale = roomManager.cleanupStaleRooms();
    const disconnected = roomManager.cleanupDisconnectedRooms();
    if (stale.length > 0 || disconnected.length > 0) {
      snapshotSaver.schedule();
    }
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

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[koma] Received ${signal}, shutting down...`);
    clearInterval(roomSweepTimer);
    clearInterval(shareSweepTimer);
    socketHandlers.clearTimers();

    const forceTimer = setTimeout(() => {
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    const finish = () => {
      void snapshotSaver
        .flush()
        .catch(() => {})
        .finally(() => {
          void app
            .close()
            .catch(() => {})
            .finally(() => {
              clearTimeout(forceTimer);
              process.exit(0);
            });
        });
    };

    io.close(() => finish());
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(port, hostname, () => {
    console.log(`[koma] Ready on http://localhost:${port} (${dev ? 'dev' : 'prod'})`);
  });
}

main().catch((err) => {
  console.error('[koma] Server startup failed:', err);
  process.exit(1);
});
