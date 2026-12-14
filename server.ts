import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth } from './src/middleware/auth.ts';
import { authRouter } from './src/routes/authRouter.ts';
import { bookingsRouter } from './src/routes/bookingsRouter.ts';
import { vendorsRouter } from './src/routes/vendorsRouter.ts';
import { paymentsRouter } from './src/routes/paymentsRouter.ts';
import { taxReportsRouter } from './src/routes/taxReportsRouter.ts';
import { adminRouter } from './src/routes/adminRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  // Public health check (does not eagerly probe DB on startup)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'PackYatra Accounting System API' });
  });

  // Role-based login & session auth endpoints (/setup-status, /setup-admin, /login, /me, /change-password)
  app.use('/api/auth', authRouter);

  // Protected API routes (PackYatra JWT or Firebase Auth ID Token + Role-Based Authorization)
  app.use('/api/bookings', requireAuth, bookingsRouter);
  app.use('/api/vendors', requireAuth, vendorsRouter);
  app.use('/api', requireAuth, paymentsRouter);
  app.use('/api', requireAuth, taxReportsRouter);
  app.use('/api', requireAuth, adminRouter);

  // Ensure unmatched /api/* routes always return JSON rather than SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PackYatra Accounting System server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
