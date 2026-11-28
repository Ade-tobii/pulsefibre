import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/index.js';
import * as mw from './middlewares/index.js';
import routes from './modules/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Caddy/Nginx in production, so rate limits see the real IP
  app.disable('x-powered-by');

  app.use(mw.requestId); // 1. correlation id before anything logs
  app.use(mw.requestLogger); // 2. every request logged with that id
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, exposedHeaders: ['x-request-id'] }));
  app.use(express.json({ limit: '100kb' }));
  app.use(mw.rateLimit); // 3. before routes so abuse never reaches handlers
  app.use('/api/v1', routes); // 4. modules attach auth + validation per route
  app.use(mw.notFound); // 5. anything unmatched
  app.use(mw.errorHandler); // 6. must be last
  return app;
}
