'use strict';

const crypto = require('node:crypto');

function issueCsrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

function verifyCsrf(req, res, next) {
  const expected = req.session.csrfToken;
  const received = req.body && req.body._csrf;
  if (typeof expected !== 'string' || typeof received !== 'string') {
    return res.status(403).send('Requête refusée. Rechargez la page et réessayez.');
  }

  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  if (expectedBuffer.length !== receivedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)) {
    return res.status(403).send('Requête refusée. Rechargez la page et réessayez.');
  }
  return next();
}

module.exports = { issueCsrfToken, verifyCsrf };
