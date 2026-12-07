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

interface SocketData {
  userId?: string;
}

let ioInstance: SocketIOServer | null = null;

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
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function verifySocketToken(token: string | undefined): string | undefined {
  if (!token) {
    return undefined;
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string') return undefined;
    const { sub } = payload;
    return typeof sub === 'string' && /^[0-9a-f]{24}$/i.test(sub) ? sub : undefined;
  } catch {
    return undefined;
  }
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = readCookieValue(socket.handshake.headers.cookie, COOKIE_NAME);
    const userId = verifySocketToken(token);
    if (!userId) {
      next(new Error('Unauthorized'));
      return;
    }

    User.exists({ _id: userId })
      .then((exists) => {
        if (!exists) {
          next(new Error('Unauthorized'));
          return;
        }
        (socket.data as SocketData).userId = userId;
        next();
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'Socket auth check failed');
        next(new Error('Unauthorized'));
      });
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data as SocketData;
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    void socket.join(userRoom(userId));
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

export function disconnectUserSockets(userId: string): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.in(userRoom(userId)).disconnectSockets(true);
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
