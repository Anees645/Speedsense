import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { installAccounts } from './accounts.js';
import api from './routes.js';
import { AppError } from './validation.js';

const root = path.resolve(import.meta.dirname, '..');
export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({
    strictTransportSecurity: false,
    contentSecurityPolicy: { directives: {
      'upgrade-insecure-requests': null, 'script-src': ["'self'"], 'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:'], 'font-src': ["'self'"], 'connect-src': ["'self'"]
    } }
  }));
  const assets = {
    'chart.js': 'chart.js/dist/chart.umd.min.js', 'icons.js': 'lucide/dist/umd/lucide.min.js',
    'dm.woff2': '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
    'manrope.woff2': '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'
  };
  for (const [name, local] of Object.entries(assets)) {
    app.get('/assets/' + name, (req, res) => res.sendFile(path.join(root, 'node_modules', local)));
  }
  app.use(express.static(path.join(root, 'public')));
  app.use('/api', express.json({ limit: '24kb' }), (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && (!req.is('application/json') ||
        (req.get('sec-fetch-site') && !['same-origin', 'none'].includes(req.get('sec-fetch-site'))))) {
      return res.status(403).json({ error: 'Use the SpendSense app to make changes.' });
    }
    if (!req.body) req.body = {};
    next();
  });
  installAccounts(app, config);
  app.use('/api', api);
  app.use((req, res) => res.status(404).json({ error: 'Page not found.' }));
  app.use((err, req, res, next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
    if (err.code === 11000) {
      const message = err.keyPattern?.scenarioName ? 'Choose a different scenario name for this month.' :
        err.keyPattern?.challengeType ? 'You already joined this challenge for that period.' :
        err.keyPattern?.billId || err.keyPattern?.wishlistId ? 'This expense is already recorded.' :
        'That email, category or monthly budget already exists.';
      return res.status(409).json({ error:message });
    }
    if (err.name === 'ValidationError' || err.name === 'CastError' || err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Check the values and try again.' });
    }
    if (err.status === 413) return res.status(413).json({ error: 'This entry is too large.' });
    console.error('Request failed:', err.name, err.code ?? '', req.method, req.path);
    res.status(500).json({ error: 'Could not complete the request. Check your database connection.' });
  });
  return app;
}
