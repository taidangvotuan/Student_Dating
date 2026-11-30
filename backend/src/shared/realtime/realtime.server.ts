import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server, type Server as SocketServer } from 'socket.io';
import { z } from 'zod';
import { logger } from '../logger/logger.js';
import { connectRedisClients } from '../../redis/redis.client.js';
import { AppError } from '../errors/AppError.js';
import {
  verifySupabaseAccessToken,
  type AccessTokenVerifier,
} from '../auth/access-token.js';
import {
  assertAccountUsable,
  getAccountAccess,
} from '../auth/account-access.service.js';
import type { RealtimeEvent, RealtimePublisher } from './realtime.events.js';
import type { RealtimeSessionControl } from './realtime.session.js';

const SocketAuthSchema = z.object({
  accessToken: z.string().min(1).max(8192),
});

interface SocketData {
  userId: string;
}

interface ServerToClientEvents {
  'chat.message.created': (payload: Extract<RealtimeEvent, { name: 'chat.message.created' }>['payload']) => void;
  'chat.message.deleted': (payload: Extract<RealtimeEvent, { name: 'chat.message.deleted' }>['payload']) => void;
  'chat.conversation.read': (payload: Extract<RealtimeEvent, { name: 'chat.conversation.read' }>['payload']) => void;
  'matching.match.created': (payload: Extract<RealtimeEvent, { name: 'matching.match.created' }>['payload']) => void;
  'matching.match.cancelled': (payload: Extract<RealtimeEvent, { name: 'matching.match.cancelled' }>['payload']) => void;
}

type ClientToServerEvents = Record<never, never>;
type InterServerEvents = Record<never, never>;
type RealtimeSocketServer = SocketServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export type { AccessTokenVerifier };

/** C1: ném AppError nếu tài khoản không được dùng realtime (khóa, chờ xác nhận email...). */
export type SocketAccountGuard = (userId: string) => Promise<void>;

export async function assertSocketAccountUsable(userId: string): Promise<void> {
  assertAccountUsable(await getAccountAccess(userId));
}

function socketError(message: string, code: string): Error {
  // Socket.IO gửi err.data kèm connect_error cho client.
  return Object.assign(new Error(message), { data: { code } });
}

export interface RealtimeRuntime {
  readonly publisher: RealtimePublisher;
  readonly sessions: RealtimeSessionControl;
  close(): Promise<void>;
}

function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function registerRealtimeHandlers(
  io: RealtimeSocketServer,
  verifyAccessToken: AccessTokenVerifier,
  guardAccount: SocketAccountGuard
): RealtimePublisher {
  io.use(async (socket, next) => {
    const auth = SocketAuthSchema.safeParse(socket.handshake.auth);
    if (!auth.success) {
      next(socketError('Unauthorized', 'AUTH_TOKEN_MISSING'));
      return;
    }

    let userId: string | null;
    try {
      userId = await verifyAccessToken(auth.data.accessToken);
    } catch {
      next(socketError('Unauthorized', 'AUTH_TOKEN_INVALID'));
      return;
    }
    if (!userId || !z.string().uuid().safeParse(userId).success) {
      next(socketError('Unauthorized', 'AUTH_TOKEN_INVALID'));
      return;
    }

    try {
      await guardAccount(userId);
    } catch (error: unknown) {
      if (error instanceof AppError && error.statusCode === 403) {
        next(socketError('Forbidden', error.code ?? 'FORBIDDEN'));
        return;
      }
      logger.error('[Realtime] Account check failed', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      next(socketError('Service unavailable', 'ACCOUNT_CHECK_FAILED'));
      return;
    }

    socket.data.userId = userId;
    next();
  });

  io.on('connection', (socket) => {
    void Promise.resolve(socket.join(userRoom(socket.data.userId))).catch((error: unknown) => {
      logger.error('[Realtime] Failed to join authenticated user room', {
        userId: socket.data.userId,
        error: error instanceof Error ? error.message : String(error),
      });
      socket.disconnect(true);
    });
  });

  return {
    publishToUsers(userIds, event) {
      if (userIds.length === 0) return;
      const destination = io.to(userIds.map(userRoom));
      switch (event.name) {
        case 'chat.message.created':
          destination.emit(event.name, event.payload);
          break;
        case 'chat.message.deleted':
          destination.emit(event.name, event.payload);
          break;
        case 'chat.conversation.read':
          destination.emit(event.name, event.payload);
          break;
        case 'matching.match.created':
          destination.emit(event.name, event.payload);
          break;
        case 'matching.match.cancelled':
          destination.emit(event.name, event.payload);
          break;
      }
    },
  };
}

/**
 * C1: ngắt socket của các tài khoản vừa bị khóa. Với Redis adapter, lệnh lan tới mọi instance.
 */
export function createRealtimeSessionControl(io: RealtimeSocketServer): RealtimeSessionControl {
  return {
    disconnectUsers(userIds) {
      if (userIds.length === 0) return;
      io.in(userIds.map(userRoom)).disconnectSockets(true);
    },
  };
}

export async function createRealtimeRuntime(
  httpServer: HttpServer,
  redisUrl: string,
  verifyAccessToken: AccessTokenVerifier = verifySupabaseAccessToken,
  guardAccount: SocketAccountGuard = assertSocketAccountUsable
): Promise<RealtimeRuntime> {
  const redisClients = await connectRedisClients(redisUrl);

  const io: RealtimeSocketServer = new Server(httpServer, {
    cors: { origin: '*' },
    maxHttpBufferSize: 16 * 1024,
  });
  io.adapter(createAdapter(redisClients.publisher, redisClients.subscriber));
  const publisher = registerRealtimeHandlers(io, verifyAccessToken, guardAccount);

  return {
    publisher,
    sessions: createRealtimeSessionControl(io),
    async close() {
      await new Promise<void>((resolve, reject) => {
        io.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      await redisClients.close();
    },
  };
}

export function createRealtimeTestServer(
  httpServer: HttpServer,
  verifyAccessToken: AccessTokenVerifier,
  guardAccount: SocketAccountGuard
): { readonly io: RealtimeSocketServer; readonly publisher: RealtimePublisher } {
  const io: RealtimeSocketServer = new Server(httpServer, {
    cors: { origin: '*' },
    maxHttpBufferSize: 16 * 1024,
  });
  return { io, publisher: registerRealtimeHandlers(io, verifyAccessToken, guardAccount) };
}
