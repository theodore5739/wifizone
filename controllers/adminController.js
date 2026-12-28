'use strict';

const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { adminUsername, adminPasswordHash, isProduction } = require('../config');
const etudiantModel = require('../models/etudiantModel');
const studentService = require('../services/studentService');
const { issueCsrfToken } = require('../middlewares/csrf');
const { setFlash, takeFlash } = require('../utils/flash');

const pageSize = 25;

function adminRedirectUrl(req, { preserveState = true } = {}) {
  const params = new URLSearchParams();
  if (preserveState && req.body) {
    const search = typeof req.body.return_q === 'string' ? req.body.return_q.trim().slice(0, 100) : '';
    const page = Number.parseInt(req.body.return_page, 10);
    if (search) params.set('q', search);
    if (Number.isSafeInteger(page) && page > 1) params.set('page', String(page));
  }
  const query = params.toString();
  return `/wifi-admin${query ? `?${query}` : ''}#comptes-etudiants`;
}

async function dashboard(req, res, next) {
  if (req.session.admin !== true) {
    return res.render('admin/login', { csrfToken: issueCsrfToken(req), error: '' });
  }

  const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const requestedPage = Number.parseInt(req.query.page, 10);
  const safePage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  try {
    const [totalItems, stats] = await Promise.all([
      etudiantModel.count({ search }),
      etudiantModel.getStats()
    ]);
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const currentPage = Math.min(safePage, totalPages);
    const etudiants = await etudiantModel.list({
      search,
      limit: pageSize,
      offset: (currentPage - 1) * pageSize
    });
    return res.render('admin/dashboard', {
      csrfToken: issueCsrfToken(req),
      etudiants,
      search,
      notice: takeFlash(req),
      stats,
      page: {
        current: currentPage,
        total: totalPages,
        totalItems,
        from: totalItems ? (currentPage - 1) * pageSize + 1 : 0,
        to: Math.min(currentPage * pageSize, totalItems)
      }
    });
  } catch (error) {
    return next(error);
  }
}

function loginPage(req, res) {
  return res.redirect('/wifi-admin');
}

async function login(req, res, next) {
  const username = typeof req.body.username === 'string' ? req.body.username : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  let passwordMatches = false;
  try {
    if (Buffer.byteLength(password, 'utf8') <= studentService.passwordMaxBytes) {
      passwordMatches = await bcrypt.compare(password, adminPasswordHash);
    }
  } catch (error) {
    return next(error);
  }

  if (username !== adminUsername || !passwordMatches) {
    return res.status(401).render('admin/login', {
      csrfToken: issueCsrfToken(req),
      error: 'Identifiant ou mot de passe incorrect.'
    });
  }

  return req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.admin = true;
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    return res.redirect('/wifi-admin');
  });
}

function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('wifi_admin.sid', { httpOnly: true, secure: isProduction, sameSite: 'lax' });
    return res.redirect('/wifi-admin');
  });
}

async function createStudent(req, res, next) {
  const fields = studentService.validateNewStudent({ nom: req.body.nom, matricule: req.body.matricule });
  if (fields.error) {
    setFlash(req, 'error', fields.error);
    return res.redirect('/wifi-admin#ajouter-etudiant');
  }

  try {
    await studentService.addStudent(fields);
    setFlash(req, 'success', 'Étudiant ajouté. Son mot de passe est son matricule.');
    return res.redirect(adminRedirectUrl(req, { preserveState: false }));
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      setFlash(req, 'error', 'Ce matricule existe déjà.');
      return res.redirect('/wifi-admin#ajouter-etudiant');
    }
    return next(error);
  }
}

async function updateStudentDetails(req, res, next) {
  const redirectUrl = adminRedirectUrl(req);
  const id = studentService.validId(req.params.id);
  const fields = studentService.validateNewStudent({ nom: req.body.nom, matricule: req.body.matricule });
  if (!id || fields.error) {
    setFlash(req, 'error', fields.error || 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  }

  try {
    const existing = await etudiantModel.findById(id);
    if (!existing) {
      setFlash(req, 'error', 'Étudiant introuvable.');
      return res.redirect(redirectUrl);
    }
    const matriculeChanged = existing.matricule !== fields.matricule;
    const passwordHash = matriculeChanged ? await studentService.hashPassword(fields.matricule) : null;
    await etudiantModel.updateDetails(id, { ...fields, passwordHash });
    setFlash(
      req,
      'success',
      matriculeChanged
        ? 'Étudiant modifié. Son nouveau matricule est aussi son mot de passe.'
        : 'Informations de l’étudiant modifiées.'
    );
    return res.redirect(redirectUrl);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      setFlash(req, 'error', 'Ce matricule existe déjà.');
      return res.redirect(redirectUrl);
    }
    return next(error);
  }
}

async function resetStudentPasswordToMatricule(req, res, next) {
  const redirectUrl = adminRedirectUrl(req);
  const id = studentService.validId(req.params.id);
  if (!id) {
    setFlash(req, 'error', 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  }

  try {
    const matricule = await etudiantModel.findMatriculeById(id);
    if (!matricule) {
      setFlash(req, 'error', 'Étudiant introuvable.');
      return res.redirect(redirectUrl);
    }
    const passwordHash = await studentService.hashPassword(studentService.normalizeMatricule(matricule));
    const [result] = await etudiantModel.updatePassword(id, passwordHash);
    setFlash(req, result.affectedRows ? 'success' : 'error', result.affectedRows ? 'Mot de passe réinitialisé au matricule.' : 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  } catch (error) {
    return next(error);
  }
}

async function toggleStudent(req, res, next) {
  const redirectUrl = adminRedirectUrl(req);
  const id = studentService.validId(req.params.id);
  if (!id) {
    setFlash(req, 'error', 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  }

  try {
    const [result] = await etudiantModel.toggleActive(id);
    setFlash(req, result.affectedRows ? 'success' : 'error', result.affectedRows ? 'Statut du compte modifié.' : 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  } catch (error) {
    return next(error);
  }
}

async function deleteStudent(req, res, next) {
  const redirectUrl = adminRedirectUrl(req);
  const id = studentService.validId(req.params.id);
  if (!id) {
    setFlash(req, 'error', 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  }

  try {
    const [result] = await etudiantModel.remove(id);
    setFlash(req, result.affectedRows ? 'success' : 'error', result.affectedRows ? 'Étudiant supprimé.' : 'Étudiant introuvable.');
    return res.redirect(redirectUrl);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  dashboard,
  loginPage,
  login,
  logout,
  createStudent,
  updateStudentDetails,
  resetStudentPasswordToMatricule,
  toggleStudent,
  deleteStudent
};
