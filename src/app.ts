import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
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

dotenv.config({ path: `.env.${process.env['NODE_ENV']}` });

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
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Only profile assets are public. Encrypted message media lives under
// uploads/media and is streamed through the authenticated /api/media route.
app.use('/uploads/profile', express.static('uploads/profile'));

// API Routes — all under /api prefix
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

// Socket.io (auth + messages + typing)
initSockets(io);

// 404 handler — return 404 instead of falling through to 500 error handler
app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
    error: process.env['NODE_ENV'] === 'development' ? err : {},
  });
});

// Start server and then initialize the cleanup job. The bootstrap admin from
// ADMIN_USERNAME / ADMIN_PASSWORD is created/updated before accepting requests.
async function startServer(): Promise<void> {
  try {
    await ensureBootstrapAdmin();
  } catch (error) {
    console.error('[admin] Failed to initialize bootstrap admin:', error);
  }

  httpServer.listen(PORT, async () => {
    console.log(`kryptic backend is running on port ${PORT}`);
    console.log(`cors origin: ${process.env['CORS_ORIGIN']}`);

    try {
      await startMessageCleanupJob();
    } catch (error) {
      console.error('[job] Failed to start message cleanup job:', error);
    }
  });
}

void startServer();
