'use strict';

const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith('REMPLACER_')) {
    throw new Error(`Variable d'environnement requise : ${name}`);
  }
  return value;
}

function integer(name, fallback, min, max) {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} doit être un entier compris entre ${min} et ${max}.`);
  }
  return value;
}

function isLoopbackHost(host) {
  const normalized = host.toLowerCase();
  if (normalized === 'localhost' || normalized === '::1') return true;
  const octets = normalized.split('.').map(Number);
  return octets.length === 4 && octets[0] === 127 && octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255);
}

const unifiBaseUrl = required('UNIFI_API_BASE_URL').replace(/\/+$/, '');
let parsedUniFiUrl;
try {
  parsedUniFiUrl = new URL(unifiBaseUrl);
} catch {
  throw new Error('UNIFI_API_BASE_URL doit être une URL HTTPS valide.');
}
if (parsedUniFiUrl.protocol !== 'https:' || parsedUniFiUrl.username || parsedUniFiUrl.password || parsedUniFiUrl.search || parsedUniFiUrl.hash) {
  throw new Error('UNIFI_API_BASE_URL doit être une URL HTTPS sans identifiants, requête ni fragment.');
}

const sessionSecret = required('SESSION_SECRET');
if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET doit contenir au moins 32 caractères.');
}

const adminPasswordHash = required('ADMIN_PASSWORD_HASH');
if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(adminPasswordHash)) {
  throw new Error('ADMIN_PASSWORD_HASH doit être un hash bcrypt valide.');
}

const databaseHost = process.env.DB_HOST || '127.0.0.1';
const databaseSslCa = process.env.DB_SSL_CA ? path.resolve(process.env.DB_SSL_CA) : null;
const unifiWebhookSecret = process.env.UNIFI_WEBHOOK_SECRET && !process.env.UNIFI_WEBHOOK_SECRET.startsWith('REMPLACER_')
  ? process.env.UNIFI_WEBHOOK_SECRET
  : '';
if (unifiWebhookSecret && !unifiWebhookSecret.startsWith('whsec_')) {
  throw new Error('UNIFI_WEBHOOK_SECRET doit être le secret de signature UniFi commençant par whsec_.');
}

module.exports = Object.freeze({
  appRoot: path.join(__dirname, '..'),
  host: process.env.HOST || '127.0.0.1',
  port: integer('PORT', 3187, 1, 65535),
  isProduction: process.env.NODE_ENV === 'production',
  sessionSecret,
  sessionDirectory: path.join(__dirname, '..', 'data', 'sessions'),
  adminUsername: required('ADMIN_USERNAME'),
  adminPasswordHash,
  database: Object.freeze({
    host: databaseHost,
    port: integer('DB_PORT', 3306, 1, 65535),
    name: required('DB_NAME'),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    sslCa: databaseSslCa,
    // Récupération RSA autorisée uniquement sur la boucle locale si TLS n'est pas configuré.
    allowPublicKeyRetrieval: !databaseSslCa && isLoopbackHost(databaseHost)
  }),
  unifi: Object.freeze({
    baseUrl: unifiBaseUrl,
    apiKey: required('UNIFI_API_KEY'),
    siteId: required('UNIFI_SITE_ID'),
    webhookSecret: unifiWebhookSecret,
    matriculeField: typeof process.env.UNIFI_MATRICULE_FIELD === 'string' ? process.env.UNIFI_MATRICULE_FIELD.trim() : '',
    timeLimitMinutes: integer('UNIFI_TIME_LIMIT_MINUTES', 480, 1, 10080)
  })
});
