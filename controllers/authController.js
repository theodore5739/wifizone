'use strict';

const studentService = require('../services/studentService');
const unifiService = require('../services/unifiService');
const unifiWebhookService = require('../services/unifiWebhookService');
const { unifi } = require('../config');

const macPattern = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
const invalidCredentialsMessage = 'Matricule ou mot de passe incorrect, ou compte désactivé.';

function logAuthEvent({ mode, result, matricule = '', mac = '', reason = '' }) {
  const safeMatricule = matricule && studentService.isValidMatricule(matricule) ? matricule : undefined;
  const safeMac = mac && macPattern.test(mac) ? mac.toUpperCase() : undefined;
  console.info(JSON.stringify({
    type: 'wifi_auth_audit',
    timestamp: new Date().toISOString(),
    mode,
    result,
    ...(safeMatricule ? { matricule: safeMatricule } : {}),
    ...(safeMac ? { mac: safeMac } : {}),
    ...(reason ? { reason } : {})
  }));
}

function submittedMatricule(customFields, configuredFieldName = unifi.matriculeField) {
  if (!customFields || typeof customFields !== 'object' || Array.isArray(customFields)) return '';
  const entries = Object.entries(customFields).filter(([, value]) => typeof value === 'string');
  const validValues = (items) => [...new Set(items
    .map(([, value]) => studentService.normalizeMatricule(value))
    .filter((value) => studentService.isValidMatricule(value)))];

  const targetField = typeof configuredFieldName === 'string' ? configuredFieldName.trim().toLowerCase() : '';
  const matchedEntries = targetField
    ? entries.filter(([fieldId]) => fieldId.trim().toLowerCase() === targetField)
    : entries.filter(([fieldId]) => /matricule|student.?id/i.test(fieldId));

  const values = validValues(matchedEntries);
  return values.length === 1 ? values[0] : '';
}

async function handleExternalAuthorization(req, res, next) {
  if (!unifi.webhookSecret) {
    return res.status(503).json({ ok: false, message: 'Secret de signature UniFi non configuré.' });
  }
  if (!unifiWebhookService.verifySignature(req.rawBody, req.get('X-UniFi-Signature'))) {
    logAuthEvent({ mode: 'webhook', result: 'denied', reason: 'invalid_signature' });
    return res.status(401).json({ ok: false, message: 'Signature UniFi invalide.' });
  }

  const event = req.body && req.body.event;
  const eventHeader = req.get('X-UniFi-Event');
  if (eventHeader && eventHeader !== event) {
    return res.status(400).json({ ok: false, message: 'Événement UniFi incohérent.' });
  }
  if (event === 'test' || (event && event !== 'guest.verify')) {
    return res.status(200).json({ ok: true });
  }
  if (event !== 'guest.verify') {
    return res.status(400).json({ ok: false, message: 'Événement UniFi manquant ou invalide.' });
  }

  const guest = req.body.guest;
  const matricule = submittedMatricule(guest && guest.custom_fields);
  const mac = guest && typeof guest.mac === 'string' ? guest.mac.trim() : '';
  const macValid = macPattern.test(mac);
  const requestMatchesSite = req.body.site_id === unifi.siteId;
  if (!requestMatchesSite || !macValid || !matricule) {
    logAuthEvent({
      mode: 'webhook',
      result: 'denied',
      matricule,
      mac,
      reason: !requestMatchesSite ? 'site_mismatch' : (!macValid ? 'invalid_mac' : 'missing_or_invalid_matricule')
    });
    return res.status(200).json({ approved: false });
  }

  try {
    const approved = await studentService.verifyCredentials(matricule, matricule);
    logAuthEvent({
      mode: 'webhook',
      result: approved ? 'approved' : 'denied',
      matricule,
      mac,
      reason: approved ? '' : 'invalid_or_inactive_account'
    });
    return res.status(200).json({ approved });
  } catch (error) {
    return next(error);
  }
}

async function authenticatePortal(req, res, next) {
  const matricule = studentService.normalizeMatricule(req.body.matricule);
  const mac = typeof req.body.mac === 'string' ? req.body.mac.trim().toUpperCase() : '';
  // Les clients API historiques peuvent encore fournir mot_de_passe. Le portail, lui, n'envoie que le matricule.
  const password = req.body.mot_de_passe === undefined ? matricule : req.body.mot_de_passe;

  if (!macPattern.test(mac)) {
    return res.status(400).json({ ok: false, message: 'Adresse MAC invalide.' });
  }
  if (!studentService.isValidMatricule(matricule) || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > studentService.passwordMaxBytes) {
    logAuthEvent({ mode: 'portal', result: 'denied', mac, reason: 'invalid_input' });
    return res.status(401).json({ ok: false, message: invalidCredentialsMessage });
  }

  try {
    const authenticated = await studentService.verifyCredentials(matricule, password);
    if (!authenticated) {
      logAuthEvent({ mode: 'portal', result: 'denied', matricule, mac, reason: 'invalid_or_inactive_account' });
      return res.status(401).json({ ok: false, message: invalidCredentialsMessage });
    }

    try {
      const authorization = await unifiService.authorizeClient(mac);
      logAuthEvent({
        mode: 'portal',
        result: authorization.alreadyAuthorized ? 'already_authorized' : 'approved',
        matricule,
        mac
      });
      return res.json({
        ok: true,
        alreadyAuthorized: authorization.alreadyAuthorized,
        message: authorization.alreadyAuthorized ? 'Votre appareil est déjà connecté.' : 'Connexion Wi-Fi autorisée.'
      });
    } catch (error) {
      if (error.code === 'UNIFI_CLIENT_NOT_FOUND') {
        logAuthEvent({ mode: 'portal', result: 'error', matricule, mac, reason: 'unifi_client_not_found' });
        return res.status(409).json({ ok: false, message: error.message });
      }
      if (error.code === 'UNIFI_CLIENT_NOT_GUEST') {
        logAuthEvent({ mode: 'portal', result: 'denied', matricule, mac, reason: 'unifi_client_not_guest' });
        return res.status(403).json({ ok: false, message: error.message });
      }
      console.error('Échec de l’autorisation UniFi :', error.message);
      logAuthEvent({ mode: 'portal', result: 'error', matricule, mac, reason: 'unifi_unavailable' });
      return res.status(502).json({ ok: false, message: 'Le contrôleur Wi-Fi ne répond pas. Réessayez plus tard.' });
    }
  } catch (error) {
    return next(error);
  }
}

async function authenticate(req, res, next) {
  if ((req.body && typeof req.body.event === 'string') || req.get('X-UniFi-Signature')) {
    return handleExternalAuthorization(req, res, next);
  }
  return authenticatePortal(req, res, next);
}

module.exports = { authenticate, submittedMatricule };
