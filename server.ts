import { createServer } from 'node:http';
import next from 'next';
import { Server as SocketIOServer } from 'socket.io';
import { RoomManager } from './src/server/roomManager';
import { attachSocketHandlers } from './src/server/socketHandlers';
import { cleanupExpiredShares } from './src/lib/shareStore';

const ROOM_SWEEP_INTERVAL_MS = 60 * 1000;
const SHARE_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const MAX_SOCKETS_PER_IP = 20;

function isOriginAllowed(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  allowedOrigins: string[]
): boolean {
  // Non-browser or same-origin requests without an Origin header are allowed
  if (!originHeader) return true;
  if (allowedOrigins.length > 0) {
    return allowedOrigins.includes(originHeader);
  }
  if (!hostHeader) return false;
  try {
    return new URL(originHeader).host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}

function getSocketClientIp(
  headers: Record<string, string | string[] | undefined>,
  remoteAddress: string | undefined
): string {
  if (process.env.TRUST_PROXY === '1') {
    const raw = headers['x-forwarded-for'];
    const forwarded = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    if (forwarded) {
      const parts = forwarded
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rightmost = parts[parts.length - 1];
      if (rightmost) return rightmost;
    }
  }
  return remoteAddress || 'unknown';
}

async function main(): Promise<void> {
  const dev = process.env.NODE_ENV !== 'production';
  const hostname = process.env.HOSTNAME || '0.0.0.0';
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();
  const upgradeHandler = app.getUpgradeHandler();

  const httpServer = createServer((req, res) => {
    // Always overwrite internal client IP header from TCP socket so callers cannot spoof it.
    req.headers['x-koma-client-ip'] = req.socket.remoteAddress || '';
    void handle(req, res);
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/socket.io')) return;
    void upgradeHandler(req, socket, head);
  });

  const allowedOrigins = (process.env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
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
      const ip = getSocketClientIp(req.headers, req.socket.remoteAddress);
      if ((socketsByIp.get(ip) ?? 0) >= MAX_SOCKETS_PER_IP) {
        callback('Too many connections from this IP', false);
        return;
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
