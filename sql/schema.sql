CREATE TABLE IF NOT EXISTS etudiants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  matricule VARCHAR(64) NOT NULL,
  nom VARCHAR(120) NOT NULL,
  mot_de_passe VARCHAR(60) NOT NULL COMMENT 'Hash bcrypt du mot de passe étudiant (matricule à la création)',
  actif TINYINT(1) NOT NULL DEFAULT 1,
  date_creation DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_etudiants_matricule (matricule),
  KEY ix_etudiants_nom (nom),
  KEY ix_etudiants_actif (actif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Comptes étudiants du portail Wi-Fi';
