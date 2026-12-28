'use strict';

const pool = require('../db/pool');

async function findByMatricule(matricule) {
  const [rows] = await pool.execute(
    'SELECT id, matricule, mot_de_passe, actif FROM etudiants WHERE matricule = ? LIMIT 1',
    [matricule]
  );
  return rows[0] || null;
}

function safePaginationBounds(limit, offset) {
  const parsedLimit = Number.parseInt(limit, 10);
  const parsedOffset = Number.parseInt(offset, 10);
  const safeLimit = Number.isSafeInteger(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 25;
  const safeOffset = Number.isSafeInteger(parsedOffset) ? Math.max(parsedOffset, 0) : 0;
  return { safeLimit, safeOffset };
}

async function list({ search = '', limit = 25, offset = 0 } = {}) {
  const { safeLimit, safeOffset } = safePaginationBounds(limit, offset);
  // Entiers strictement bornés : évite les erreurs ER_WRONG_ARGUMENTS de LIMIT/OFFSET en prepared statement.
  if (search) {
    const like = `%${search}%`;
    const [rows] = await pool.execute(
      `SELECT id, matricule, nom, actif, DATE_FORMAT(date_creation, '%d/%m/%Y %H:%i') AS date_creation_fr
       FROM etudiants WHERE nom LIKE ? OR matricule LIKE ? ORDER BY date_creation DESC, id DESC
       LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      [like, like]
    );
    return rows;
  }

  const [rows] = await pool.execute(
    `SELECT id, matricule, nom, actif, DATE_FORMAT(date_creation, '%d/%m/%Y %H:%i') AS date_creation_fr
     FROM etudiants ORDER BY date_creation DESC, id DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`
  );
  return rows;
}

async function count({ search = '' } = {}) {
  if (search) {
    const like = `%${search}%`;
    const [rows] = await pool.execute(
      'SELECT COUNT(*) AS total FROM etudiants WHERE nom LIKE ? OR matricule LIKE ?',
      [like, like]
    );
    return Number(rows[0].total);
  }
  const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM etudiants');
  return Number(rows[0].total);
}

async function getStats() {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(actif = 1), 0) AS actifs,
            COALESCE(SUM(actif = 0), 0) AS inactifs
     FROM etudiants`
  );
  return {
    total: Number(rows[0].total),
    actifs: Number(rows[0].actifs),
    inactifs: Number(rows[0].inactifs)
  };
}

async function findById(id) {
  const [rows] = await pool.execute(
    'SELECT id, matricule, nom FROM etudiants WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
}

async function create({ matricule, nom, passwordHash }) {
  return pool.execute(
    'INSERT INTO etudiants (matricule, nom, mot_de_passe, actif) VALUES (?, ?, ?, 1)',
    [matricule, nom, passwordHash]
  );
}

async function updatePassword(id, passwordHash) {
  return pool.execute('UPDATE etudiants SET mot_de_passe = ? WHERE id = ?', [passwordHash, id]);
}

async function updateDetails(id, { matricule, nom, passwordHash }) {
  if (passwordHash) {
    return pool.execute(
      'UPDATE etudiants SET matricule = ?, nom = ?, mot_de_passe = ? WHERE id = ?',
      [matricule, nom, passwordHash, id]
    );
  }
  return pool.execute(
    'UPDATE etudiants SET matricule = ?, nom = ? WHERE id = ?',
    [matricule, nom, id]
  );
}

async function findMatriculeById(id) {
  const [rows] = await pool.execute('SELECT matricule FROM etudiants WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? rows[0].matricule : null;
}

async function toggleActive(id) {
  return pool.execute('UPDATE etudiants SET actif = IF(actif = 1, 0, 1) WHERE id = ?', [id]);
}

async function remove(id) {
  return pool.execute('DELETE FROM etudiants WHERE id = ?', [id]);
}

module.exports = {
  findByMatricule,
  findById,
  findMatriculeById,
  list,
  count,
  getStats,
  create,
  updateDetails,
  updatePassword,
  toggleActive,
  remove
};
