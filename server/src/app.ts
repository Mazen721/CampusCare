import cors, { type CorsOptions } from 'cors';
import express from 'express';
import helmet from 'helmet';
import { connectToDatabase } from './config/db';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './shared/middleware/errorHandler';
import { languageMiddleware } from './shared/middleware/language';
import { createMaintenanceModeMiddleware } from './shared/middleware/maintenanceMode';
import { LOCAL_UPLOADS_DIR } from './shared/services/upload.service';
import { apiRouter } from './routes';

const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Same-origin requests, curl and server health checks have no Origin header.
    if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language'],
  credentials: false,
  maxAge: 86_400,
};

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(languageMiddleware);

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', maintenance: env.MAINTENANCE_MODE });
});

// Serverless (Vercel) has no boot step that connects to MongoDB before
// listening, so connect lazily on the first request and reuse the cached
// connection across warm invocations. Local dev and tests manage their own
// connection in server.ts / test setup, so this only runs on Vercel.
if (process.env.VERCEL) {
  app.use((_req, _res, next) => {
    connectToDatabase().then(
      () => next(),
      (error: unknown) => next(error),
    );
  });
}

// Local development fallback for image uploads when Cloudinary is not configured.
if (!env.IS_PRODUCTION && !env.CLOUDINARY_CONFIGURED) {
  app.use(
    '/uploads',
    (_req, res, next) => {
      // Images are rendered by the SPA on a different origin in development and
      // production deployments (Vercel + Render), so helmet's same-origin default
      // would make every uploaded preview fail to load.
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    },
    express.static(LOCAL_UPLOADS_DIR, { fallthrough: true }),
  );
}

app.use('/api/v1', createMaintenanceModeMiddleware(env.MAINTENANCE_MODE), apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);
