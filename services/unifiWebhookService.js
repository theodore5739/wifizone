'use strict';

const crypto = require('node:crypto');
const { unifi } = require('../config');

const signatureToleranceSeconds = 300;

function verifySignature(rawBody, signatureHeader, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!unifi.webhookSecret || !Buffer.isBuffer(rawBody) || typeof signatureHeader !== 'string') return false;

  const fields = new Map();
  for (const part of signatureHeader.split(',')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    fields.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }

  const timestampText = fields.get('t');
  const signatureHex = fields.get('v1');
  if (!timestampText || !/^\d+$/.test(timestampText) || !signatureHex || !/^[\da-f]{64}$/i.test(signatureHex)) return false;

  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > signatureToleranceSeconds) return false;

  const expected = crypto.createHmac('sha256', unifi.webhookSecret)
    .update(`${timestampText}.`)
    .update(rawBody)
    .digest();
  const received = Buffer.from(signatureHex, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

module.exports = { verifySignature };
