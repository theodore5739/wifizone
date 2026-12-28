'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const poolPath = path.resolve(__dirname, '../db/pool.js');
const modelPath = path.resolve(__dirname, '../models/etudiantModel.js');

function loadModelWithMockPool(calls) {
  delete require.cache[modelPath];
  require.cache[poolPath] = {
    id: poolPath,
    filename: poolPath,
    loaded: true,
    exports: {
      async execute(sql, params) {
        calls.push({ sql, params });
        return [[]];
      }
    }
  };
  return require(modelPath);
}

test('etudiantModel.list clamps LIMIT and OFFSET as safe integers instead of binding them as prepared params', async () => {
  const calls = [];
  const model = loadModelWithMockPool(calls);

  await model.list({ search: 'Aïcha', limit: 999, offset: -10 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /LIMIT 100 OFFSET 0$/);
  assert.deepEqual(calls[0].params, ['%Aïcha%', '%Aïcha%']);

  await model.list({ limit: '25; DROP TABLE etudiants;--', offset: '50' });
  assert.equal(calls.length, 2);
  assert.match(calls[1].sql, /LIMIT 25 OFFSET 50$/);
  assert.equal(calls[1].params, undefined);
});
