'use strict';

const { unifi } = require('../config');

async function fetchJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'X-API-Key': unifi.apiKey,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      },
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    throw new Error(`UniFi indisponible : ${error.message}`);
  }

  if (!response.ok) throw new Error(`UniFi a répondu avec le statut HTTP ${response.status}.`);
  if (response.status === 204) return null;
  const responseText = await response.text();
  return responseText ? JSON.parse(responseText) : null;
}

function sitePath(suffix) {
  return `${unifi.baseUrl}/sites/${encodeURIComponent(unifi.siteId)}${suffix}`;
}

async function authorizeClient(macAddress) {
  const clientUrl = new URL(sitePath('/clients'));
  clientUrl.searchParams.set('filter', `macAddress.eq('${macAddress}')`);
  clientUrl.searchParams.set('limit', '25');

  const clientResponse = await fetchJson(clientUrl);
  const clients = Array.isArray(clientResponse) ? clientResponse : clientResponse && clientResponse.data;
  if (!Array.isArray(clients)) throw new Error('Réponse UniFi invalide lors de la recherche du client.');

  const client = clients.find((candidate) =>
    typeof candidate.macAddress === 'string' && candidate.macAddress.toLowerCase() === macAddress.toLowerCase()
  );
  if (!client) {
    const error = new Error('Appareil non détecté par UniFi. Reconnectez-vous au Wi-Fi et réessayez.');
    error.code = 'UNIFI_CLIENT_NOT_FOUND';
    throw error;
  }
  if (!client.id || !client.access || client.access.type !== 'GUEST') {
    const error = new Error('Cet appareil ne figure pas sur le réseau invité UniFi.');
    error.code = 'UNIFI_CLIENT_NOT_GUEST';
    throw error;
  }
  if (client.access.authorized === true) return { alreadyAuthorized: true };

  await fetchJson(sitePath(`/clients/${encodeURIComponent(client.id)}/actions`), {
    method: 'POST',
    body: JSON.stringify({
      action: 'AUTHORIZE_GUEST_ACCESS',
      timeLimitMinutes: unifi.timeLimitMinutes
    })
  });
  return { alreadyAuthorized: false };
}

module.exports = { authorizeClient };
