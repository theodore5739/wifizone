'use strict';

const mysql = require('mysql2/promise');
const fs = require('node:fs');
const { database } = require('../config');

// Pool privé de l'application : l'utilisateur SQL configuré ne doit accéder qu'à sa base.
module.exports = mysql.createPool({
  host: database.host,
  port: database.port,
  database: database.name,
  user: database.user,
  password: database.password,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  allowPublicKeyRetrieval: database.allowPublicKeyRetrieval,
  ...(database.sslCa ? {
    ssl: {
      ca: fs.readFileSync(database.sslCa, 'utf8'),
      rejectUnauthorized: true
    }
  } : {})
});
