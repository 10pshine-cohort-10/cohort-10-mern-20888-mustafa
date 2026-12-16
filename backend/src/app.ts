import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { httpLogger } from './middleware/httpLogger';
import { notFound } from './middleware/notFound';
import { authRouter } from './routes/auth';
import { notesRouter } from './routes/notes';

export const app = express();

app.use(httpLogger);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
// Import batches can be larger than other requests; this parser runs first, and
// the global parser skips bodies that are already parsed.
app.use('/api/notes/import', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api/notes', notesRouter);

app.use(notFound);
app.use(errorHandler);
