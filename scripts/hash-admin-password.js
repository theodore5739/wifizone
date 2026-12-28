'use strict';

const bcrypt = require('bcrypt');

if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
  console.error('Lancez cette commande depuis un terminal interactif.');
  process.exit(1);
}

const input = process.stdin;
let password = '';
let busy = false;

process.stdout.write('Mot de passe administrateur (saisie masquée) : ');
input.setRawMode(true);
input.setEncoding('utf8');
input.resume();

input.on('data', async (chunk) => {
  if (busy) return;
  for (const character of chunk) {
    if (character === '\u0003' || character === '\u0004') {
      password = '';
      process.stdout.write('\nAnnulé.\n');
      process.exit(130);
    }
    if (character === '\r' || character === '\n') {
      busy = true;
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
        password = '';
        console.error('Le mot de passe doit contenir au moins 12 caractères et au plus 72 octets UTF-8.');
        process.exit(1);
      }
      try {
        const hash = await bcrypt.hash(password, 12);
        password = '';
        console.log(hash);
      } catch (error) {
        password = '';
        console.error('Impossible de créer le hash bcrypt :', error.message);
        process.exitCode = 1;
      }
      return;
    }
    if (character === '\u007f' || character === '\b') {
      password = Array.from(password).slice(0, -1).join('');
    } else if (character >= ' ') {
      password += character;
    }
  }
});
