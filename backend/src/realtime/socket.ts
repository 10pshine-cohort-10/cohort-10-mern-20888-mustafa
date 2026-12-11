import { createHash } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { User } from '../models/User';
import { COOKIE_NAME } from '../utils/token';

export type NotesChangeAction = 'created' | 'updated' | 'deleted' | 'imported';

export interface NotesChangedEvent {
  action: NotesChangeAction;
}

interface ServerToClientEvents {
  'notes:changed': (event: NotesChangedEvent) => void;
}

type ClientToServerEvents = Record<string, never>;
type InterServerEvents = Record<string, never>;

interface SocketData {
  userId: string;
  sessionRoom: string;
  expiresAtMs: number;
}

type NotesSocketServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

interface VerifiedSession {
  userId: string;
  expiresAtMs: number;
}

// setTimeout can't wait longer than ~24.8 days.
const MAX_TIMER_MS = 2_147_483_647;

let ioInstance: NotesSocketServer | null = null;

function readCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      // A malformed value (e.g. a lone "%") must reject the handshake, not crash the process.
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function verifySession(token: string | undefined): VerifiedSession | undefined {
  if (!token) {
    return undefined;
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string') return undefined;
    const { sub, exp } = payload;
    if (typeof sub !== 'string' || !/^[0-9a-f]{24}$/i.test(sub) || typeof exp !== 'number') {
      return undefined;
    }
    return { userId: sub, expiresAtMs: exp * 1000 };
  } catch {
    return undefined;
  }
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

// One room per login cookie, so logout can disconnect just that browser session.
function sessionRoom(token: string): string {
  return `session:${createHash('sha256').update(token).digest('hex')}`;
}

export function initSocketServer(httpServer: HttpServer): NotesSocketServer {
  const io: NotesSocketServer = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = readCookieValue(socket.handshake.headers.cookie, COOKIE_NAME);
    const session = verifySession(token);
    if (!token || !session || session.expiresAtMs <= Date.now()) {
      next(new Error('Unauthorized'));
      return;
    }
    const { userId } = session;

    User.exists({ _id: userId })
      .then((exists) => {
        if (!exists) {
          next(new Error('Unauthorized'));
          return;
        }
        socket.data.userId = userId;
        socket.data.sessionRoom = sessionRoom(token);
        socket.data.expiresAtMs = session.expiresAtMs;
        next();
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'Socket auth check failed');
        next(new Error('Unauthorized'));
      });
  });

  io.on('connection', (socket) => {
    const { userId, sessionRoom: room, expiresAtMs } = socket.data;
    void socket.join([userRoom(userId), room]);

    // Stop delivering events once the login token expires.
    const expiryTimer = setTimeout(
      () => {
        socket.disconnect(true);
      },
      Math.min(Math.max(expiresAtMs - Date.now(), 0), MAX_TIMER_MS),
    );
    expiryTimer.unref();
    socket.on('disconnect', () => {
      clearTimeout(expiryTimer);
    });
  });

  ioInstance = io;
  return io;
}

export function emitNotesChanged(userId: string, event: NotesChangedEvent): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.to(userRoom(userId)).emit('notes:changed', event);
}

/** Disconnects only the sockets opened with this login cookie (one browser session). */
export function disconnectSessionSockets(token: string): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.in(sessionRoom(token)).disconnectSockets(true);
}

/**
 * Drops every live connection at the transport level, so upgraded WebSockets can't
 * keep the server open at shutdown. Clients see a lost connection (not a server
 * disconnect) and reconnect on their own once the API is back.
 */
export function dropSocketConnections(): void {
  ioInstance?.engine.close();
}

export async function closeSocketServer(): Promise<void> {
  if (!ioInstance) {
    return;
  }
  const current = ioInstance;
  ioInstance = null;
  await new Promise<void>((resolve) => {
    void current.close(() => resolve());
  });
}
