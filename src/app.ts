import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import messageRoute from './routes/message.route.js';
import userRoute from './routes/user.route.js';
import mediaRoute from './routes/media.route.js';
import { MessageSocket } from './sockets/message.socket.js';
import { TypingSocket } from './sockets/typing.socket.js';

dotenv.config({ path: `.env.${process.env['NODE_ENV']}` });

const corsOption = {
  origin: process.env['CORS_ORIGIN'],
  methods: ['GET', 'POST'],
  credentials: true,
};

const app = express();
const httpServer = createServer(app);

const io = new SocketServer(httpServer, {
  cors: corsOption,
});

app.use(helmet());
app.use(cors(corsOption));
app.use(compression());
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use('/uploads', express.static('uploads'));

// Routes
app.use('/messages', messageRoute);
app.use('/users', userRoute);
app.use('/media', mediaRoute);

app.get('/', (_req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'kryptic backend is running',
    timeStamp: new Date().toISOString(),
  });
});

// Socket.io real-time namespaces
const messageSocket = new MessageSocket(io);
messageSocket.connect();

const typingSocket = new TypingSocket(io);
typingSocket.connect();

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
    error: process.env['NODE_ENV'] === 'development' ? err : {},
  });
});

const PORT = process.env['PORT'] || 3000;
httpServer.listen(PORT, () => {
  console.log(`kryptic backend is running on port ${PORT}`);
  console.log(`cors origin: ${process.env['CORS_ORIGIN']}`);
});
