'use strict';

function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

function takeFlash(req) {
  const notice = req.session.flash || null;
  delete req.session.flash;
  return notice;
}

module.exports = { setFlash, takeFlash };
