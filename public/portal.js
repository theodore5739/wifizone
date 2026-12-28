'use strict';

const form = document.querySelector('#portal-form');
const message = document.querySelector('#portal-message');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  message.textContent = 'Vérification en cours…';
  message.className = 'message';

  try {
    const response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matricule: form.elements.matricule.value,
        mac: form.elements.mac.value
      })
    });
    const result = await response.json();
    message.textContent = result.message || 'Impossible de vérifier vos identifiants.';
    message.className = response.ok ? 'message message-success' : 'message message-error';
    if (response.ok) form.elements.matricule.value = '';
  } catch (error) {
    message.textContent = 'Le portail est temporairement indisponible. Réessayez.';
    message.className = 'message message-error';
  } finally {
    submitButton.disabled = false;
  }
});
