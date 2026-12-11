import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './src/db/index.ts';
import { workspaces } from './src/db/schema.ts';
import { syncWorkspaceReminders } from './src/server/reminders.ts';
import { apiRouter } from './src/server/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  app.set('trust proxy', true);

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Health endpoint (does not eagerly probe DB on startup)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'clientflow-ai' });
  });

  // Mount API routes
  app.use('/api', apiRouter);

  // Serve Vite dev middleware in development or built static assets in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ClientFlow AI server listening on http://0.0.0.0:${port}`);
  });

  // Scheduled background reminder sweep every 15 minutes (lazy: starts after boot, never on module load)
  const REMINDER_INTERVAL_MS = 15 * 60 * 1000;
  setInterval(async () => {
    try {
      const allWorkspaces = await db.select({ id: workspaces.id }).from(workspaces);
      for (const ws of allWorkspaces) {
        await syncWorkspaceReminders(ws.id);
      }
    } catch (err) {
      console.error('Scheduled reminder sweep skipped:', err);
    }
  }, REMINDER_INTERVAL_MS);
}

startServer().catch((err) => {
  console.error('Failed to start ClientFlow AI server:', err);
  process.exit(1);
});
