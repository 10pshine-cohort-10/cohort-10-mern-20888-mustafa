import { createServer, type Server } from 'node:http';
import { app } from './app';
import { connectDb, disconnectDb } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { Note } from './models/Note';
import { User } from './models/User';
import { closeSocketServer, dropSocketConnections, initSocketServer } from './realtime/socket';

// how long running requests get to finish before their connections are cut
const SHUTDOWN_TIMEOUT_MS = 10_000;

let shuttingDown = false;

function shutdown(server: Server, signal: NodeJS.Signals): void {
  // a second signal while shutting down must not start a second shutdown
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');

  // open WebSockets would keep server.close() waiting forever, so end them first
  dropSocketConnections();

  // fallback: if requests do not finish in time, cut their connections so the process can end
  const forceTimer = setTimeout(() => {
    logger.error('Shutdown timed out, closing the remaining connections');
    process.exitCode = 1;
    dropSocketConnections();
    server.closeAllConnections();
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  // a connection that was busy becomes idle once its response is sent, so close it then
  const sweep = setInterval(() => server.closeIdleConnections(), 250);
  sweep.unref();

  // stop accepting new connections; the callback runs when the last request has finished
  server.close((closeError) => {
    clearInterval(sweep);
    if (closeError) {
      logger.error({ err: closeError }, 'Failed to close the server');
      process.exitCode = 1;
    }
    void closeSocketServer()
      .then(() => disconnectDb())
      .then(() => {
        // keep the fallback armed until socket and database cleanup are done
        clearTimeout(forceTimer);
        logger.info('Shutdown complete');
      })
      .catch((err: unknown) => {
        clearTimeout(forceTimer);
        logger.error({ err }, 'Failed to close the database connection');
        process.exitCode = 1;
      });
  });
}

async function start(): Promise<void> {
  try {
    await connectDb();
  } catch (err) {
    logger.error({ err }, 'Failed to connect to MongoDB');
    process.exitCode = 1;
    return;
  }

  try {
    await Promise.all([User.init(), Note.init()]);
  } catch (err) {
    logger.error({ err }, 'Failed to initialize database indexes');
    process.exitCode = 1;
    try {
      await disconnectDb();
    } catch (closeErr) {
      logger.error({ err: closeErr }, 'Failed to close the database connection');
    }
    return;
  }

  const server = createServer(app);
  initSocketServer(server);

  // http.Server reports bind failures (e.g. port in use) as an 'error' event,
  // not through the listen callback, so handle them here.
  server.once('error', (error: Error) => {
    logger.error({ err: error }, 'Failed to start listening');
    // set the exit code and close the socket server and database, so nothing keeps the process alive
    process.exitCode = 1;
    void closeSocketServer()
      .then(() => disconnectDb())
      .catch((err: unknown) => {
        logger.error({ err }, 'Failed to close the database connection');
      });
  });

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'API listening');
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.on(signal, () => shutdown(server, signal));
    }
  });
}

void start();
