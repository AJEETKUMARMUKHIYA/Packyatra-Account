import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import http from 'http';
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
import { expensesRouter } from './src/routes/expensesRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveListenPort(isBackendOnly: boolean): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }

  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (!isBackendOnly && Number.isFinite(defaultAppPort) && defaultAppPort > 0) {
    return defaultAppPort;
  }

  return isBackendOnly ? 5050 : 3000;
}

async function startServer() {
  const app = express();
  const isBackendOnly =
    process.argv.includes('--backend-only') || process.env.BACKEND_ONLY === 'true';
  const PORT = resolveListenPort(isBackendOnly);

  const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const defaultDevOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5050',
    'http://127.0.0.1:5050',
  ];
  const allowedOrigins = new Set(
    configuredOrigins.length > 0 ? configuredOrigins : defaultDevOrigins,
  );

  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    }),
  );
  app.use(express.json({ limit: '5mb' }));

  // Public health check (does not eagerly probe DB on startup)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: isBackendOnly ? 'backend-only' : 'fullstack',
      port: PORT,
      service: 'PackYatra Accounting System API',
    });
  });

  // Role-based login & session auth endpoints (/setup-status, /setup-admin, /login, /me, /change-password)
  app.use('/api/auth', authRouter);

  // Protected API routes (Cookie session + Role-Based Authorization, no JWT Bearer)
  app.use('/api/bookings', requireAuth, bookingsRouter);
  app.use('/api/vendors', requireAuth, vendorsRouter);
  app.use('/api/expenses', requireAuth, expensesRouter);
  app.use('/api', requireAuth, paymentsRouter);
  app.use('/api', requireAuth, taxReportsRouter);
  app.use('/api', requireAuth, adminRouter);

  // Ensure unmatched /api/* routes always return JSON rather than SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  if (!isBackendOnly) {
    if (process.env.NODE_ENV === 'production') {
      const distDir = path.resolve(__dirname, 'dist');
      app.get('/env-config.js', (_req, res) => {
        const runtimeApiUrl = (process.env.VITE_API_URL || process.env.VITE_BACKEND_URL || '').trim();
        res.type('application/javascript');
        res.send(
          `window.__APP_CONFIG__ = ${JSON.stringify(runtimeApiUrl ? { API_URL: runtimeApiUrl } : {})};`,
        );
      });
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
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${PORT} is already in use. Stop the existing process or run with a different PORT (e.g. PORT=5051).`,
      );
      process.exit(1);
    }
    throw err;
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `PackYatra Accounting System ${isBackendOnly ? 'API ' : ''}server running on http://localhost:${PORT} (0.0.0.0:${PORT})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
