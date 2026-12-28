'use strict';

const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const etudiantModel = require('../models/etudiantModel');

const matriculePattern = /^[A-Z0-9][A-Z0-9._/-]{1,63}$/;
const passwordMaxBytes = 72;
const bcryptRounds = 12;
const dummyStudentPasswordHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), bcryptRounds);

function normalizeMatricule(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function isValidMatricule(value) {
  return matriculePattern.test(value);
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validateNewStudent({ nom, matricule }) {
  const cleanName = typeof nom === 'string' ? nom.trim() : '';
  const cleanMatricule = normalizeMatricule(matricule);
  if (cleanName.length < 2 || cleanName.length > 120) {
    return { error: 'Le nom doit contenir entre 2 et 120 caractères.' };
  }
  if (!isValidMatricule(cleanMatricule)) {
    return { error: 'Le matricule doit contenir de 2 à 64 caractères alphanumériques, . _ / ou -.' };
  }
  return { nom: cleanName, matricule: cleanMatricule };
}

async function addStudent({ nom, matricule }) {
  const passwordHash = await bcrypt.hash(matricule, bcryptRounds);
  return etudiantModel.create({ matricule, nom, passwordHash });
}

async function verifyCredentials(matricule, password) {
  const student = await etudiantModel.findByMatricule(matricule);
  const hashToCheck = student ? student.mot_de_passe : dummyStudentPasswordHash;
  const passwordMatches = await bcrypt.compare(password, hashToCheck);
  return Boolean(student && Number(student.actif) === 1 && passwordMatches);
}

async function hashPassword(password) {
  return bcrypt.hash(password, bcryptRounds);
}

module.exports = {
  normalizeMatricule,
  isValidMatricule,
  validId,
  validateNewStudent,
  addStudent,
  verifyCredentials,
  hashPassword,
  passwordMaxBytes
};
