import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import authRoute from './routes/auth.route.js';
import messageRoute from './routes/message.route.js';
import userRoute from './routes/user.route.js';
import mediaRoute from './routes/media.route.js';
import adminRoute from './routes/admin.route.js';
import { initSockets } from './sockets/index.js';
import { startMessageCleanupJob } from './jobs/message-cleanup.job.js';
import { ensureBootstrapAdmin } from './services/admin.service.js';
import { sendError, toErrorPayload } from './utils/api-error.js';

dotenv.config({ path: `.env.${process.env['NODE_ENV']}` });

process.on('uncaughtException', (error) => {
  console.error('[crash] Uncaught exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('[crash] Unhandled rejection:', reason);
  process.exit(1);
});

const corsOption = {
  origin: process.env['CORS_ORIGIN'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true,
};

const app = express();
const httpServer = createServer(app);

const PORT = process.env['PORT'] || 3000;

const io = new SocketServer(httpServer, {
  cors: corsOption,
});

app.use(helmet());
app.use(cors(corsOption));
app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use('/uploads/profile', express.static('uploads/profile'));

app.use('/api/auth', authRoute);
app.use('/api/messages', messageRoute);
app.use('/api/users', userRoute);
app.use('/api/media', mediaRoute);
app.use('/api/admin', adminRoute);

app.get('/', (_req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'kryptic backend is running',
    timeStamp: new Date().toISOString(),
  });
});

initSockets(io);

app.use((_req, res) => {
  sendError(res, 404, 'ROUTE_NOT_FOUND', 'Route not found');
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[error]', err);
  const payload = toErrorPayload(err);
  sendError(res, payload.status, payload.code, payload.message);
});

async function startServer(): Promise<void> {
  try {
    await ensureBootstrapAdmin();
  } catch (error) {
    console.error('[admin] Failed to initialize bootstrap admin:', error);
  }

  httpServer.listen(PORT, async () => {
    try {
      await startMessageCleanupJob();
    } catch (error) {
      console.error('[job] Failed to start message cleanup job:', error);
    }
  });
}

void startServer();
