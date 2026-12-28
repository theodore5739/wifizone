'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline/promises');
const bcrypt = require('bcrypt');

const envPath = path.join(__dirname, '..', '.env');

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let value = '';
    let settled = false;

    const finish = (error) => {
      if (settled) return;
      settled = true;
      input.off('data', onData);
      input.off('end', onEnd);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onEnd = () => finish(new Error('Saisie interrompue.'));
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003' || character === '\u0004') {
          value = '';
          return finish(new Error('Opération annulée.'));
        }
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
        } else if (character >= ' ') {
          value += character;
        }
      }
    };

    process.stdout.write(prompt);
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.on('data', onData);
    input.once('end', onEnd);
    input.resume();
  });
}

function updateEnv(contents, name, value) {
  const lines = contents.split(/\r?\n/);
  const assignment = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`);
  let replaced = false;
  const updated = [];

  for (const line of lines) {
    if (!assignment.test(line)) {
      updated.push(line);
    } else if (!replaced) {
      updated.push(`${name}=${value}`);
      replaced = true;
    }
  }

  if (!replaced) updated.push(`${name}=${value}`);
  return updated.join('\n').replace(/\n*$/, '\n');
}

async function saveCredentials(username, passwordHash) {
  let contents;
  try {
    contents = await fs.readFile(envPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('Le fichier .env est absent. Créez-le depuis .env.example avant de continuer.');
    }
    throw error;
  }

  const updated = updateEnv(
    updateEnv(contents, 'ADMIN_USERNAME', username),
    'ADMIN_PASSWORD_HASH',
    passwordHash
  );
  const temporaryPath = `${envPath}.${process.pid}.tmp`;

  try {
    await fs.writeFile(temporaryPath, updated, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await fs.rename(temporaryPath, envPath);
    await fs.chmod(envPath, 0o600);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function main() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Lancez cette commande depuis un terminal interactif.');
  }

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const username = (await prompt.question('Identifiant administrateur (3 à 64 caractères) : ')).trim();
  prompt.close();

  if (!/^[A-Za-z0-9._-]{3,64}$/.test(username)) {
    throw new Error('Identifiant invalide. Utilisez 3 à 64 lettres, chiffres, points, tirets ou tirets bas.');
  }

  let password = await readHidden('Nouveau mot de passe admin (saisie masquée) : ');
  const confirmation = await readHidden('Confirmez le mot de passe : ');
  if (password !== confirmation) {
    password = '';
    throw new Error('Les mots de passe ne correspondent pas.');
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    password = '';
    throw new Error('Le mot de passe doit contenir au moins 12 caractères et au plus 72 octets UTF-8.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  password = '';
  await saveCredentials(username, passwordHash);
  console.log(`Compte administrateur « ${username} » enregistré dans .env.`);
  console.log('Redémarrez l’application pour appliquer les nouveaux identifiants.');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
