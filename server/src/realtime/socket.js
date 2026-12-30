import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { userFromToken } from '../middleware/index.js';

let io;

export function attachSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.corsOrigins }, serveClient: false });

  io.use(async (socket, next) => {
    try {
      socket.data.user = await userFromToken(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    // The server picks the rooms from the verified token. Clients cannot ask to join one.
    const { user } = socket.data;
    socket.join(`user:${user.id}`);
    if (user.role === 'admin') socket.join('admins');
  });
  logger.info('Socket.IO ready');
  return io;
}

export const closeSocket = () => io?.close();
/** Events carry ids and statuses only. The client refetches over REST, where access is checked again. */
export const emitToUser = (userId, event, payload) => io?.to(`user:${userId}`).emit(event, payload);
export const emitToAdmins = (event, payload) => io?.to('admins').emit(event, payload);
export const disconnectUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
