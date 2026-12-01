import express from 'express';
import { createAuthRouter } from './authRoutes.ts';
import { getAuthDb } from './authDb.ts';

export function createAuthApp() {
  getAuthDb();

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'auth' });
  });

  app.use('/api/auth', createAuthRouter());

  return app;
}

const app = createAuthApp();
export default app;
