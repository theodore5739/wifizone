'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

const configPath = path.resolve(__dirname, '../config/index.js');
const servicePath = path.resolve(__dirname, '../services/unifiWebhookService.js');

function loadService(webhookSecret) {
  delete require.cache[servicePath];
  require.cache[configPath] = {
    id: configPath,
    filename: configPath,
    loaded: true,
    exports: { unifi: { webhookSecret } }
  };
  return require(servicePath);
}

function sign(secret, timestamp, rawBody) {
  const digest = crypto.createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

test('verifySignature accepts a valid recent HMAC signature', () => {
  const secret = 'whsec_test_secret_123456';
  const { verifySignature } = loadService(secret);
  const now = 1_700_000_000;
  const rawBody = Buffer.from(JSON.stringify({ event: 'guest.verify' }));
  const header = sign(secret, now - 30, rawBody);

  assert.equal(verifySignature(rawBody, header, now), true);
});

test('verifySignature rejects tampered payload, wrong secret, missing header, and expired timestamp', () => {
  const secret = 'whsec_test_secret_123456';
  const { verifySignature } = loadService(secret);
  const now = 1_700_000_000;
  const rawBody = Buffer.from(JSON.stringify({ event: 'guest.verify' }));

  const validHeader = sign(secret, now, rawBody);
  assert.equal(verifySignature(Buffer.from('{"event":"test"}'), validHeader, now), false);
  assert.equal(verifySignature(rawBody, sign('whsec_wrong_secret', now, rawBody), now), false);
  assert.equal(verifySignature(rawBody, undefined, now), false);
  assert.equal(verifySignature(rawBody, sign(secret, now - 301, rawBody), now), false);
  assert.equal(verifySignature(rawBody, sign(secret, now + 301, rawBody), now), false);
});

test('verifySignature rejects when webhookSecret is empty', () => {
  const { verifySignature } = loadService('');
  const rawBody = Buffer.from('{}');
  assert.equal(verifySignature(rawBody, sign('whsec_any', 1_700_000_000, rawBody), 1_700_000_000), false);
});
