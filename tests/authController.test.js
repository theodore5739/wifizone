'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const configPath = path.resolve(__dirname, '../config/index.js');
const studentServicePath = path.resolve(__dirname, '../services/studentService.js');
const unifiServicePath = path.resolve(__dirname, '../services/unifiService.js');
const webhookServicePath = path.resolve(__dirname, '../services/unifiWebhookService.js');
const controllerPath = path.resolve(__dirname, '../controllers/authController.js');

const matriculePattern = /^[A-Z0-9][A-Z0-9._/-]{1,63}$/;

function stubModule(modulePath, exports) {
  require.cache[modulePath] = { id: modulePath, filename: modulePath, loaded: true, exports };
}

function loadController({
  webhookSecret = 'whsec_test_1234',
  siteId = 'site-infas',
  matriculeField = '',
  verifySignature = () => true,
  verifyCredentials = async () => true,
  authorizeClient = async () => ({ alreadyAuthorized: false })
} = {}) {
  delete require.cache[controllerPath];
  stubModule(configPath, {
    unifi: { webhookSecret, siteId, matriculeField }
  });
  stubModule(studentServicePath, {
    normalizeMatricule: (value) => (typeof value === 'string' ? value.trim().toUpperCase() : ''),
    isValidMatricule: (value) => matriculePattern.test(value),
    verifyCredentials,
    passwordMaxBytes: 72
  });
  stubModule(unifiServicePath, { authorizeClient });
  stubModule(webhookServicePath, { verifySignature });
  return require(controllerPath);
}

function createMockRes() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    }
  };
}

function createMockReq({ body = {}, headers = {}, rawBody = Buffer.from('{}') } = {}) {
  const normalized = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    body,
    rawBody,
    get(name) {
      return normalized[name.toLowerCase()];
    }
  };
}

test('submittedMatricule extracts only explicitly named matricule field and never falls back to unrelated fields', () => {
  const { submittedMatricule } = loadController();

  assert.equal(submittedMatricule({ MATRICULE: 'infas-2026-001', telephone: '0700000000' }), 'INFAS-2026-001');
  assert.equal(submittedMatricule({ student_id: 'ETU-42' }), 'ETU-42');
  assert.equal(submittedMatricule({ telephone: '0700000000' }), '');
  assert.equal(submittedMatricule({ MATRICULE: 'a', telephone: '0700000000' }), '');
  assert.equal(submittedMatricule({ matricule: 'ETU-1', student_id: 'ETU-2' }), '');
});

test('submittedMatricule honors configured UNIFI_MATRICULE_FIELD strictly', () => {
  const { submittedMatricule } = loadController({ matriculeField: 'code_etudiant' });

  assert.equal(submittedMatricule({ code_etudiant: 'infas-99', matricule: 'OTHER-1' }), 'INFAS-99');
  assert.equal(submittedMatricule({ matricule: 'INFAS-99' }), '');
});

test('authenticate handles UniFi guest.verify approval, denial, invalid signature, and site mismatch without leaking siteId', async () => {
  const logged = [];
  const originalInfo = console.info;
  console.info = (entry) => logged.push(entry);

  try {
    const controller = loadController({
      verifyCredentials: async (m) => m === 'INFAS-2026-001'
    });

    const okRes = createMockRes();
    await controller.authenticate(createMockReq({
      headers: { 'X-UniFi-Signature': 't=1,v1=abc', 'X-UniFi-Event': 'guest.verify' },
      body: {
        event: 'guest.verify',
        site_id: 'site-infas',
        guest: { mac: 'AA:BB:CC:DD:EE:FF', custom_fields: { MATRICULE: 'infas-2026-001' } }
      }
    }), okRes, (err) => { throw err; });
    assert.equal(okRes.statusCode, 200);
    assert.deepEqual(okRes.payload, { approved: true });

    const mismatchRes = createMockRes();
    await controller.authenticate(createMockReq({
      headers: { 'X-UniFi-Signature': 't=1,v1=abc' },
      body: {
        event: 'guest.verify',
        site_id: 'wrong-site',
        guest: { mac: 'AA:BB:CC:DD:EE:FF', custom_fields: { MATRICULE: 'infas-2026-001' } }
      }
    }), mismatchRes, (err) => { throw err; });
    assert.equal(mismatchRes.statusCode, 200);
    assert.deepEqual(mismatchRes.payload, { approved: false });
    assert.equal(logged.some((line) => line.includes('site-infas')), false);
    assert.equal(logged.some((line) => line.includes('wrong-site')), false);

    const badSigController = loadController({ verifySignature: () => false });
    const badSigRes = createMockRes();
    await badSigController.authenticate(createMockReq({
      headers: { 'X-UniFi-Signature': 't=1,v1=bad' },
      body: { event: 'guest.verify' }
    }), badSigRes, (err) => { throw err; });
    assert.equal(badSigRes.statusCode, 401);
  } finally {
    console.info = originalInfo;
  }
});

test('authenticate handles portal matricule-only login and UniFi authorization responses', async () => {
  const originalInfo = console.info;
  console.info = () => {};

  try {
    const controller = loadController({
      verifyCredentials: async (m, p) => m === 'INFAS-01' && p === 'INFAS-01',
      authorizeClient: async () => ({ alreadyAuthorized: true })
    });

    const badMacRes = createMockRes();
    await controller.authenticate(createMockReq({
      body: { matricule: 'INFAS-01', mac: 'not-a-mac' }
    }), badMacRes, (err) => { throw err; });
    assert.equal(badMacRes.statusCode, 400);

    const okRes = createMockRes();
    await controller.authenticate(createMockReq({
      body: { matricule: 'infas-01', mac: 'aa:bb:cc:dd:ee:ff' }
    }), okRes, (err) => { throw err; });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.payload.ok, true);
    assert.equal(okRes.payload.alreadyAuthorized, true);
  } finally {
    console.info = originalInfo;
  }
});
