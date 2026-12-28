'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const helmet = require('helmet');
const config = require('./config');
const pool = require('./db/pool');

const app = express();

function ensureSessionDirectory() {
  fs.mkdirSync(config.sessionDirectory, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(config.sessionDirectory, 0o700);
  } catch (error) {
    throw new Error(`Impossible de sécuriser le répertoire des sessions : ${error.message}`);
  }
}

function configureApp() {
  ensureSessionDirectory();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(config.appRoot, 'views'));

  app.use(helmet());
  app.use(express.static(path.join(config.appRoot, 'public'), {
    index: false,
    dotfiles: 'deny',
    maxAge: config.isProduction ? '1h' : 0
  }));
  app.use(express.json({
    limit: '10kb',
    verify(req, res, buffer) {
      const requestPath = req.originalUrl.split('?')[0];
      if (requestPath === '/api/auth' || requestPath === '/api/auth/') req.rawBody = Buffer.from(buffer);
    }
  }));
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));
  app.use((req, res, next) => {
    if (!req.body || typeof req.body !== 'object') req.body = {};
    next();
  });
  app.use(session({
    name: 'wifi_admin.sid',
    secret: config.sessionSecret,
    store: new FileStore({
      path: config.sessionDirectory,
      ttl: 8 * 60 * 60,
      retries: 0,
      reapInterval: 60 * 60
    }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'lax',
      maxAge: 8 * 60 * 60 * 1000
    }
  }));

  app.use('/', require('./routes/portalRoutes'));
  app.use('/api', require('./routes/authRoutes'));
  app.use('/wifi-admin', require('./routes/adminRoutes'));

  app.use((req, res) => res.status(404).send('Page introuvable.'));
  app.use((error, req, res, next) => {
    console.error('Erreur serveur :', error.message);
    if (res.headersSent) return next(error);
    if (req.path === '/api/auth' || req.path === '/api/auth/') {
      return res.status(500).json({ ok: false, message: 'Une erreur serveur est survenue.' });
    }
    return res.status(500).send('Une erreur serveur est survenue.');
  });
}

configureApp();

async function start() {
  await pool.query('SELECT 1');
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(config.port, config.host, () => resolve(listener));
    listener.once('error', reject);
  });
  console.log(`Portail Wi-Fi en écoute sur http://${config.host}:${config.port}`);

  async function shutdown(signal) {
    console.log(`${signal} reçu, arrêt du portail Wi-Fi.`);
    const forceExit = setTimeout(() => process.exit(1), 10000);
    forceExit.unref();
    server.close(async () => {
      clearTimeout(forceExit);
      try {
        await pool.end();
        process.exit(0);
      } catch (error) {
        console.error('Erreur pendant la fermeture de MySQL :', error.message);
        process.exit(1);
      }
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return server;
}

module.exports = { app, start };

// Permet aussi le lancement direct avec `node server.js`.
if (require.main === module) {
  start().catch((error) => {
    console.error('Démarrage impossible :', error.message);
    process.exit(1);
  });
}
