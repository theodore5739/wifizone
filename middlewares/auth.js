'use strict';

function requireAdmin(req, res, next) {
  if (req.session.admin === true) return next();
  return res.redirect('/wifi-admin');
}

module.exports = { requireAdmin };
