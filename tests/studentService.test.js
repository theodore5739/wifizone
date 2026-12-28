'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const poolPath = path.resolve(__dirname, '../db/pool.js');
const modelPath = path.resolve(__dirname, '../models/etudiantModel.js');
const servicePath = path.resolve(__dirname, '../services/studentService.js');

let bcryptAvailable = true;
try {
  require.resolve('bcrypt');
} catch {
  bcryptAvailable = false;
}

test('studentService validates, normalizes, and verifies matricule-only credentials', { skip: !bcryptAvailable && 'bcrypt not installed (run npm/pnpm install first)' }, async () => {
  const students = new Map();
  require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: {} };
  require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: {
      async findByMatricule(matricule) {
        return students.get(matricule) || null;
      },
      async create({ matricule, nom, passwordHash }) {
        students.set(matricule, { id: 1, matricule, nom, mot_de_passe: passwordHash, actif: 1 });
      }
    }
  };
  delete require.cache[servicePath];
  const studentService = require(servicePath);

  assert.equal(studentService.normalizeMatricule('  infas-01 '), 'INFAS-01');
  assert.equal(studentService.isValidMatricule('INFAS2026-001'), true);
  assert.equal(studentService.isValidMatricule('bad matricule!'), false);
  assert.equal(studentService.validId('42'), 42);
  assert.equal(studentService.validId('0'), null);
  assert.equal(studentService.validateNewStudent({ nom: 'A', matricule: 'ETU-01' }).error !== undefined, true);

  const valid = studentService.validateNewStudent({ nom: ' Aïcha Kouassi ', matricule: 'infas-2026/01' });
  assert.deepEqual(valid, { nom: 'Aïcha Kouassi', matricule: 'INFAS-2026/01' });

  await studentService.addStudent(valid);
  assert.equal(await studentService.verifyCredentials('INFAS-2026/01', 'INFAS-2026/01'), true);
  assert.equal(await studentService.verifyCredentials('INFAS-2026/01', 'WRONG'), false);
  assert.equal(await studentService.verifyCredentials('UNKNOWN-01', 'UNKNOWN-01'), false);

  students.get('INFAS-2026/01').actif = 0;
  assert.equal(await studentService.verifyCredentials('INFAS-2026/01', 'INFAS-2026/01'), false);
});
