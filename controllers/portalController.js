'use strict';

const macPattern = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

function renderPortal(req, res) {
  const mac = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  const validMac = macPattern.test(mac);
  const message = validMac ? '' : 'Adresse MAC UniFi absente ou invalide. Ouvrez cette page depuis la redirection du Wi-Fi invité.';
  return res.render('portal', { mac: validMac ? mac.toUpperCase() : '', message });
}

module.exports = { renderPortal };
