'use strict';

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

function isUniFiWebhook(req) {
  return Boolean(req.get('X-UniFi-Signature') || (req.body && typeof req.body.event === 'string'));
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Trop de tentatives de connexion. Réessayez dans quelques minutes.'
});

// Tous les callbacks d'Autorisation externe proviennent de l'IP du contrôleur UniFi.
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => !isUniFiWebhook(req),
  message: { ok: false, message: 'Trop de callbacks UniFi reçus. Réessayez dans une minute.' }
});

// Plafond par IP relevé pour tolérer le NAT campus lors des pics de connexion.
const portalIpLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: isUniFiWebhook,
  message: { ok: false, message: 'Trop de tentatives depuis ce réseau. Réessayez dans une minute.' }
});

// Limite ciblée par couple IP + matricule pour freiner le brute-force sans bloquer les autres étudiants.
const portalMatriculeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: isUniFiWebhook,
  keyGenerator: (req) => {
    const ipKey = ipKeyGenerator(req.ip || '');
    const rawMatricule = req.body && typeof req.body.matricule === 'string'
      ? req.body.matricule.trim().toUpperCase().slice(0, 64)
      : '';
    return rawMatricule ? `${ipKey}:${rawMatricule}` : ipKey;
  },
  message: { ok: false, message: 'Trop de tentatives pour ce matricule. Réessayez dans une minute.' }
});

module.exports = {
  loginLimiter,
  webhookLimiter,
  portalIpLimiter,
  portalMatriculeLimiter,
  apiLimiter: portalIpLimiter
};
